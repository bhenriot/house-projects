import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { convert } from '../src/pictures/convert.js';
import { makeApp, type TestApp } from './helpers.js';

const heic = fs.readFileSync(fileURLToPath(new URL('./fixtures/drawers.heic', import.meta.url)));
/** Left half red, right half blue. */
const jpeg = (width = 60, height = 40) =>
  sharp({ create: { width, height, channels: 3, background: '#00f' } })
    .composite([{ input: { create: { width: width / 2, height, channels: 3, background: '#f00' } }, left: 0, top: 0 }])
    .jpeg({ quality: 100, chromaSubsampling: '4:4:4' });
const pixel = async (image: Buffer, left: number, top: number) => [...(await sharp(image).extract({ left, top, width: 1, height: 1 }).removeAlpha().raw().toBuffer())];

let t: TestApp;
let dir: string;
let site: http.Server | undefined;
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'house-pictures-'));
  t = await makeApp({ DATA_DIR: dir }, { isAllowed: (a) => a === '127.0.0.1', ports: 'any' });
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true });
  site?.close();
  site = undefined;
});
const send = (body: Buffer, type = 'image/jpeg') => t.app.inject({ method: 'POST', url: '/api/pictures', payload: body, headers: { 'content-type': type } });
const staged = async () => (await send(await jpeg().toBuffer())).json().key as string;
const link = (url: string) => t.send('POST', '/api/pictures/link', { url });

describe('convert', () => {
  it('reads an iPhone HEIC, and keeps no location or camera data', async () => {
    expect((await sharp(heic).metadata()).exif).toBeDefined();
    const out = await convert(heic);
    expect([out.width, out.height]).toEqual([640, 427]);
    for (const image of [out.card, out.full]) {
      const meta = await sharp(image).metadata();
      expect(meta).toMatchObject({ format: 'webp' });
      expect([meta.exif, meta.xmp, meta.iptc]).toEqual([undefined, undefined, undefined]);
    }
    const { channels } = await sharp(out.full).stats();
    expect(channels.some((c) => c.stdev > 20)).toBe(true); // a picture, not one flat colour
  });

  it('turns a photo the right way up', async () => {
    const out = await convert(await jpeg().withMetadata({ orientation: 6 }).toBuffer());
    expect([out.width, out.height]).toEqual([40, 60]);
    expect((await pixel(out.full, 20, 5))[0]).toBeGreaterThan(200); // red is on top now
    expect((await pixel(out.full, 20, 55))[2]).toBeGreaterThan(200);
  });

  it('makes it smaller, never bigger', async () => {
    const big = await convert(await jpeg(3000, 2000).toBuffer());
    expect([big.width, big.height]).toEqual([2000, 1333]);
    expect(await sharp(big.card).metadata()).toMatchObject({ width: 1005, height: 670 });
    expect((await convert(await jpeg().toBuffer())).width).toBe(60);
  });

  it('puts see-through pictures on white', async () => {
    const png = await sharp({ create: { width: 10, height: 10, channels: 4, background: '#0000' } }).png().toBuffer();
    expect(await pixel((await convert(png)).full, 5, 5)).toEqual([255, 255, 255]);
  });

  it('refuses a small file that unpacks huge, other formats, and broken files', async () => {
    const bomb = await sharp({ create: { width: 12000, height: 12000, channels: 3, background: '#fff' } }).png().toBuffer();
    await expect(convert(bomb)).rejects.toThrow(/pixel/);
    await expect(convert(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'))).rejects.toThrow();
    await expect(convert(heic.subarray(0, 9000))).rejects.toThrow();
    await expect(convert(Buffer.from('hello'))).rejects.toThrow();
    await expect(convert((await jpeg(600, 400).toBuffer()).subarray(0, 3000))).rejects.toThrow();
  });
});

describe('sending pictures', () => {
  it('shows a sent picture, and gives it to a new project', async () => {
    const res = await send(heic, 'image/heic');
    expect(res.statusCode).toBe(201);
    const { key } = res.json();
    const id = await t.add({ title: 'Drawers', pictures: [key] });
    expect((await t.project(id)).pictures).toMatchObject([{ key, width: 640 }]);
    for (const size of ['card', 'full']) {
      const image = await t.send('GET', `/api/pictures/${key}/${size}`);
      expect([image.statusCode, image.headers['content-type']]).toEqual([200, 'image/webp']);
    }
  });

  it('goes by what the file is, not by what it’s called', async () => {
    expect((await send(await jpeg().png().toBuffer(), 'application/octet-stream')).statusCode).toBe(201);
    for (const body of [Buffer.from('<html>'), Buffer.from('%PDF-1.7')]) expect((await send(body)).json()).toEqual({ error: 'not_a_picture' });
  });

  it('only serves its own files', async () => {
    for (const url of ['/api/pictures/..%2f..%2fetc/card', `/api/pictures/${'a'.repeat(24)}/raw`]) expect((await t.send('GET', url)).statusCode).toBe(400);
    expect((await t.send('GET', `/api/pictures/${'a'.repeat(24)}/card`)).statusCode).toBe(404);
  });

  it('doesn’t save a project whose picture is gone', async () => {
    expect((await t.send('POST', '/api/projects', { title: 'A', pictures: ['nope'] })).json()).toEqual({ error: 'picture_gone' });
    expect(await t.titles()).toEqual([]);
  });

  it('cleans up pictures whose project was never saved', async () => {
    const [old, recent] = [await staged(), await staged()];
    t.db.prepare("UPDATE staged_pictures SET created_at = datetime('now', '-8 days') WHERE file_key = ?").run(old);
    await staged();
    expect((await t.send('GET', `/api/pictures/${old}/card`)).statusCode).toBe(404);
    expect((await t.send('GET', `/api/pictures/${recent}/card`)).statusCode).toBe(200);
  });
});

describe('links', () => {
  it('copies a picture, or a page’s preview picture, and refuses the rest', async () => {
    const picture = await jpeg().toBuffer();
    site = http.createServer((req, res) => {
      if (req.url === '/a.jpg') return res.end(picture);
      if (req.url === '/page') return res.writeHead(200, { 'content-type': 'text/html' }).end('<meta property="og:image" content="/a.jpg">');
      if (req.url === '/fake.jpg') return res.writeHead(200, { 'content-type': 'image/jpeg' }).end('not really');
      return res.writeHead(403).end();
    });
    await new Promise<void>((done) => site!.listen(0, '127.0.0.1', done));
    const at = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
    for (const url of ['/a.jpg', '/page']) expect((await link(at + url)).statusCode, url).toBe(201);
    for (const url of ['/fake.jpg', '/forbidden']) expect((await link(at + url)).json(), url).toEqual({ error: 'link_refused' });
  });

  it('refuses private addresses and things that aren’t links', async () => {
    for (const url of ['http://192.168.1.1/', 'http://100.100.100.100/', 'http://[::1]/', 'http://[fd7a:115c:a1e0::1]/'])
      expect((await link(url)).json(), url).toEqual({ error: 'link_refused' });
    for (const url of ['hello', 'file:///etc/passwd', 'javascript:alert(1)']) expect((await link(url)).statusCode, url).toBe(400);
  });
});

describe('pictures of a project', () => {
  let id: number;
  let keys: string[];
  beforeEach(async () => {
    keys = [await staged(), await staged(), await staged()];
    id = await t.add({ title: 'A', pictures: keys.slice(0, 2) });
    await t.send('POST', `/api/projects/${id}/pictures`, { key: keys[2] });
  });
  const now = async () => (await t.project(id)).pictures.map((p) => keys.indexOf(p.key));
  const idOf = async (n: number) => (await t.project(id)).pictures.find((p) => p.key === keys[n])!.id;
  const main = () => t.db.prepare('SELECT file_key FROM pictures WHERE is_main = 1').pluck().all().map((k) => keys.indexOf(k as string));

  it('adds at the end, once, also when the app tries twice', async () => {
    await t.send('POST', `/api/projects/${id}/pictures`, { key: keys[2] });
    expect([await now(), main()]).toEqual([[0, 1, 2], [0]]);
  });

  it('makes one the main picture, and back', async () => {
    const last = await idOf(2);
    await t.send('POST', `/api/project-pictures/${last}/move`, { number: 1 });
    expect([await now(), main()]).toEqual([[2, 0, 1], [2]]);
    await t.send('POST', `/api/project-pictures/${last}/move`, { number: 3 });
    expect([await now(), main()]).toEqual([[0, 1, 2], [0]]);
  });

  it('removes the main picture, and undoes it', async () => {
    const first = await idOf(0);
    await t.send('DELETE', `/api/project-pictures/${first}`);
    expect([await now(), main()]).toEqual([[1, 2], [1]]);
    expect((await t.send('DELETE', `/api/project-pictures/${first}`)).statusCode).toBe(404);
    await t.send('POST', `/api/project-pictures/${first}/restore`);
    expect([await now(), main()]).toEqual([[0, 1, 2], [0]]);
  });
});
