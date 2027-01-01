// Gets the picture behind a link someone pasted: a picture, or a web page that has a preview picture.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import type { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { isPublicAddress } from './address.js';

const MAX_PICTURE = 30 * 1024 * 1024;
/** The preview is named at the top of a page, so the rest isn't read. */
const MAX_PAGE = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 20_000;
// Says what it is without saying whose.
const USER_AGENT = 'Mozilla/5.0 (compatible; LinkPreview/1.0)';

/** The link gave no picture we can use, whatever the reason. The message is for the log. */
export class LinkError extends Error {}

export interface FetchOptions {
  /** Only tests change these. */
  resolve?: (host: string) => Promise<{ address: string; family: number }[]>;
  isAllowed?: (address: string) => boolean;
  ports?: string[] | 'any';
  timeoutMs?: number;
}

const resolveAll = (host: string) => dns.promises.lookup(host, { all: true });

/**
 * Turns a host into addresses, all checked. The connection then goes to exactly these, so the name can't
 * point somewhere else a moment later.
 */
async function checkedAddresses(host: string, { resolve = resolveAll, isAllowed = isPublicAddress }: FetchOptions) {
  const literal = host.replace(/^\[|\]$/g, '');
  const family = isIP(literal);
  const addresses = family ? [{ address: literal, family }] : await resolve(literal);
  if (!addresses.length || !addresses.every((a) => isAllowed(a.address))) throw new LinkError(`${host} is not a public address`);
  return addresses;
}

async function request(url: URL, signal: AbortSignal, options: FetchOptions): Promise<http.IncomingMessage> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new LinkError(`${url.protocol} is not allowed`);
  if (options.ports !== 'any' && !(options.ports ?? ['', '80', '443']).includes(url.port)) throw new LinkError(`port ${url.port} is not allowed`);
  const addresses = await checkedAddresses(url.hostname, options);
  const pinned: LookupFunction = (_host, opts, callback) =>
    opts.all ? callback(null, addresses) : callback(null, addresses[0]!.address, addresses[0]!.family);
  return new Promise((resolve, reject) => {
    const req = (url.protocol === 'https:' ? https : http).get(
      url,
      {
        agent: false,
        auth: undefined,
        lookup: pinned,
        signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'image/avif,image/webp,image/jpeg,image/png,image/*;q=0.9,text/html;q=0.8,*/*;q=0.5',
          'Accept-Language': 'fr,en;q=0.8',
          'Accept-Encoding': 'gzip, br',
        },
      },
      resolve,
    );
    req.on('error', reject);
  });
}

/** Follows redirects, checking each stop like the first. */
async function open(start: URL, signal: AbortSignal, options: FetchOptions): Promise<{ url: URL; res: http.IncomingMessage }> {
  let url = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await request(url, signal, options);
    const { location } = res.headers;
    const status = res.statusCode ?? 0;
    if (status >= 300 && status < 400 && location) {
      res.destroy();
      if (!URL.canParse(location, url.href)) throw new LinkError('broken redirect');
      url = new URL(location, url);
      continue;
    }
    if (status !== 200) {
      res.destroy();
      throw new LinkError(`answered ${status}`);
    }
    return { url, res };
  }
  throw new LinkError('too many redirects');
}

/** The body, unpacked. The cap counts unpacked bytes, so a tiny file can't grow without end. */
async function body(res: http.IncomingMessage, signal: AbortSignal, max: number, tooBig: 'fail' | 'cut'): Promise<Buffer> {
  const encoding = res.headers['content-encoding']?.trim().toLowerCase() ?? 'identity';
  let stream: Readable = res;
  if (encoding === 'gzip' || encoding === 'x-gzip') stream = res.pipe(zlib.createGunzip());
  else if (encoding === 'br') stream = res.pipe(zlib.createBrotliDecompress());
  else if (encoding !== 'identity' && encoding !== '') throw new LinkError(`unknown encoding ${encoding}`);
  if (stream !== res) res.on('error', (e) => stream.destroy(e));
  const abort = () => stream.destroy(new LinkError('took too long'));
  signal.addEventListener('abort', abort, { once: true });
  const chunks: Buffer[] = [];
  let size = 0;
  try {
    for await (const chunk of stream as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > max) {
        if (tooBig === 'cut') break;
        throw new LinkError('too big');
      }
      chunks.push(chunk);
    }
  } finally {
    signal.removeEventListener('abort', abort);
    res.destroy();
  }
  return Buffer.concat(chunks);
}

const ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };
const unescape = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (all, hex?: string, dec?: string, name?: string) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

/** The picture a page shows when it's shared, or null. */
export function previewImage(html: string, page: URL): URL | null {
  const found = new Map<string, string>();
  for (const [tag] of html.matchAll(/<(?:meta|link)\b[^>]{0,5000}>/gi)) {
    const attrs: Record<string, string> = {};
    for (const [, name, a, b, c] of tag.matchAll(/([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi))
      attrs[name!.toLowerCase()] ??= unescape((a ?? b ?? c ?? '').trim());
    const key = (attrs.property ?? attrs.name ?? attrs.rel ?? '').toLowerCase();
    const value = attrs.content ?? attrs.href;
    if (key && value && !found.has(key)) found.set(key, value);
  }
  for (const key of ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src', 'image_src']) {
    const value = found.get(key);
    if (value && URL.canParse(value, page.href)) return new URL(value, page);
  }
  return null;
}

const looksLikePage = (type: string, start: Buffer) =>
  /html|xml/.test(type) || /^\s*<(?:!doctype html|html|head|!--)/i.test(start.subarray(0, 200).toString('latin1'));

/** The bytes of the picture. Whether they really are one is for the caller to find out. */
export async function fetchPicture(link: string, options: FetchOptions = {}): Promise<Buffer> {
  const signal = AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS);
  try {
    const first = await open(new URL(link), signal, options);
    const type = first.res.headers['content-type']?.toLowerCase() ?? '';
    const isPage = /html|xml/.test(type) && !/svg/.test(type);
    const bytes = await body(first.res, signal, isPage ? MAX_PAGE : MAX_PICTURE, isPage ? 'cut' : 'fail');
    if (!isPage && !looksLikePage(type, bytes)) return bytes;
    const preview = previewImage(bytes.toString('utf8'), first.url);
    if (!preview) throw new LinkError('the page has no preview picture');
    const second = await open(preview, signal, options);
    return await body(second.res, signal, MAX_PICTURE, 'fail');
  } catch (e) {
    throw e instanceof LinkError ? e : new LinkError(e instanceof Error ? e.message : String(e));
  }
}
