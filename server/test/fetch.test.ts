import http from 'node:http';
import type { AddressInfo } from 'node:net';
import zlib from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isPublicAddress } from '../src/pictures/address.js';
import { fetchPicture, type FetchOptions, LinkError, previewImage } from '../src/pictures/fetch.js';

describe('isPublicAddress', () => {
  it.each([
    '127.0.0.1', '127.9.9.9', '0.0.0.0', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '100.100.100.100',
    '100.127.255.255', '224.0.0.1', '255.255.255.255', '::', '::1', 'fe80::1', 'fe80::1%eth0', 'fc00::1', 'fd7a:115c:a1e0::1', 'ff02::1', '::ffff:127.0.0.1',
    '::ffff:192.168.1.1', '::ffff:c0a8:101', '64:ff9b::a00:1', '2002:c0a8:0101::1', '2001:0:1::1', '2001:db8::1', 'not an address', '',
  ])('refuses %s', (a) => expect(isPublicAddress(a)).toBe(false));
  it.each(['1.1.1.1', '100.63.255.255', '100.128.0.1', '172.32.0.1', '192.167.1.1', '2606:4700::1111', '2a01:e0a::1'])('allows %s', (a) =>
    expect(isPublicAddress(a)).toBe(true));
});

describe('previewImage', () => {
  const page = new URL('https://shop.example/a/b');
  it.each([
    ['<meta property="og:image" content="/x.jpg?a=1&amp;b=2">', 'https://shop.example/x.jpg?a=1&b=2'],
    ["<META content='https://cdn.example/y.png' property='og:image'/>", 'https://cdn.example/y.png'],
    ['<meta name=twitter:image content=z.webp>', 'https://shop.example/a/z.webp'],
    ['<meta name="twitter:image" content="t.jpg"><meta property="og:image" content="o.jpg">', 'https://shop.example/a/o.jpg'],
    ['<link rel="image_src" href="//cdn.example/l.jpg">', 'https://cdn.example/l.jpg'],
  ])('%s', (html, url) => expect(previewImage(html, page)?.href).toBe(url));
  it('is null without one', () => expect(previewImage('<meta property="og:title" content="x"><img src="a.jpg">', page)).toBeNull());
});

describe('fetchPicture', () => {
  let server: http.Server;
  let port: number;
  const picture = Buffer.from('the bytes of a picture');
  const hits: string[] = [];
  beforeAll(async () => {
    server = http.createServer((req, res) => {
      hits.push(`${req.socket.localAddress}${req.url}`);
      const go = (to: string) => res.writeHead(302, { location: to }).end();
      const page = (html: string) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
      switch (req.url) {
        case '/pic': return res.writeHead(200, { 'content-type': 'image/jpeg' }).end(picture);
        case '/gzip': return res.writeHead(200, { 'content-type': 'image/jpeg', 'content-encoding': 'gzip' }).end(zlib.gzipSync(picture));
        case '/bomb': return res.writeHead(200, { 'content-type': 'image/jpeg', 'content-encoding': 'gzip' }).end(zlib.gzipSync(Buffer.alloc(40 * 1024 * 1024)));
        case '/page': return page('<head><meta property="og:image" content="/pic"></head>');
        case '/page-private': return page(`<head><meta property="og:image" content="http://127.0.0.2:${port}/pic"></head>`);
        case '/page-long': return page(`<head><meta property="og:image" content="/pic"></head>${'x'.repeat(3 * 1024 * 1024)}`);
        case '/page-none': return page('<p>Nothing here</p>');
        case '/to-pic': return go('/pic');
        case '/to-private': return go(`http://127.0.0.2:${port}/pic`);
        case '/to-file': return go('file:///etc/passwd');
        case '/loop': return go('/loop');
        case '/big': {
          res.writeHead(200, { 'content-type': 'image/jpeg' });
          const more = () => { while (!res.destroyed && res.write(Buffer.alloc(1024 * 1024))); };
          res.on('drain', more);
          return more();
        }
        case '/slow': return res.writeHead(200, { 'content-type': 'image/jpeg' }).write('x');
        case '/ua': return res.writeHead(200, { 'content-type': 'image/jpeg' }).end(req.headers['user-agent']);
        default: return res.writeHead(404).end();
      }
    });
    await new Promise<void>((done) => server.listen(0, '0.0.0.0', done));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => { server.closeAllConnections(); server.close(); });

  // 127.0.0.1 plays the internet, every other address stays forbidden.
  const open: FetchOptions = { isAllowed: (a) => a === '127.0.0.1', ports: 'any' };
  const get = (path: string, more: FetchOptions = {}) => fetchPicture(`http://127.0.0.1:${port}${path}`, { ...open, ...more });

  it('gets a picture, also through a redirect, packed, or as a page’s preview', async () => {
    for (const path of ['/pic', '/to-pic', '/gzip', '/page', '/page-long']) expect((await get(path)).toString()).toBe(picture.toString());
  });

  it('refuses private addresses without connecting: direct, by name, by redirect, as a preview', async () => {
    hits.length = 0;
    await expect(fetchPicture(`http://127.0.0.1:${port}/pic`, { ports: 'any' })).rejects.toThrow(/not a public address/);
    await expect(fetchPicture(`http://[::1]:${port}/pic`, { ports: 'any' })).rejects.toThrow(/not a public address/);
    await expect(fetchPicture(`http://2130706433:${port}/pic`, { ports: 'any' })).rejects.toThrow(/not a public address/); // 127.0.0.1 as one number
    await expect(fetchPicture(`http://localhost:${port}/pic`, { ports: 'any' })).rejects.toThrow(/not a public address/);
    // One private address among public ones is enough to refuse.
    const mixed = async () => [{ address: '1.1.1.1', family: 4 }, { address: '192.168.1.1', family: 4 }];
    await expect(fetchPicture('http://sneaky.example/pic', { resolve: mixed })).rejects.toThrow(/not a public address/);
    expect(hits).toEqual([]);
    for (const path of ['/to-private', '/page-private', '/to-file']) await expect(get(path)).rejects.toThrow(LinkError);
    expect(hits.filter((h) => h.includes('127.0.0.2'))).toEqual([]);
  });

  it('connects to the address it checked, without asking DNS again', async () => {
    let asked = 0;
    const resolve = async () => [{ address: asked++ ? '127.0.0.2' : '127.0.0.1', family: 4 }];
    hits.length = 0;
    await fetchPicture(`http://rebind.example:${port}/pic`, { ...open, resolve });
    expect([asked, hits]).toEqual([1, ['127.0.0.1/pic']]);
  });

  it('gives up on endless redirects, huge or slow answers, unpacking bombs, errors and pages without a picture', async () => {
    for (const path of ['/loop', '/big', '/bomb', '/missing', '/page-none']) await expect(get(path), path).rejects.toThrow(LinkError);
    await expect(get('/slow', { timeoutMs: 300 })).rejects.toThrow(LinkError);
  });

  it('refuses other ports and protocols', async () => {
    await expect(get('/pic', { ports: undefined })).rejects.toThrow(/port/);
    await expect(fetchPicture('ftp://1.1.1.1/x')).rejects.toThrow(LinkError);
  });

  it('doesn’t say who is asking', async () => expect((await get('/ua')).toString()).toBe('Mozilla/5.0 (compatible; LinkPreview/1.0)'));
});
