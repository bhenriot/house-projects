// Any picture in, two clean ones out. Nothing of the original file is kept, so no location or camera data either.
import zlib from 'node:zlib';
import sharp from 'sharp';
import { decodeHeic } from './heic.js';

/** Largest iPhone photo is 48 megapixels. Checked before any pixel is read, against small files that unpack huge. */
const MAX_PIXELS = 100_000_000;
const FULL = 2000;
const CARD = { width: 800, height: 670 };

// Only the formats people have. Leaves out SVG, PDF and the like, which can do more than hold a picture.
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({
  operation: ['VipsForeignLoadJpeg', 'VipsForeignLoadPng', 'VipsForeignLoadWebp', 'VipsForeignLoadNsgif', 'VipsForeignLoadHeif', 'VipsForeignLoadTiff'],
});
sharp.cache(false);

export class PictureError extends Error {}

export interface Converted {
  card: Buffer;
  full: Buffer;
  width: number;
  height: number;
}

const options = { limitInputPixels: MAX_PIXELS, failOn: 'error' as const };

/** Adds a colour profile to a PNG: iPhones use wider colours than the web, and raw pixels don't say so. */
function withProfile(png: Buffer, icc: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from('iCCPicc\0\0', 'latin1'), zlib.deflateSync(icc)]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(body.length - 4);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(body));
  const afterHeader = 33;
  return Buffer.concat([png.subarray(0, afterHeader), length, body, crc, png.subarray(afterHeader)]);
}

async function heicToPng(input: Buffer, icc: Buffer | undefined): Promise<Buffer> {
  const { data, width, height } = await decodeHeic(input, MAX_PIXELS);
  const png = await sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { raw: { width, height, channels: 4 } })
    .resize(FULL, FULL, { fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 0 })
    .toBuffer();
  return icc ? withProfile(png, icc) : png;
}

async function convertNow(input: Buffer): Promise<Converted> {
  try {
    const meta = await sharp(input, options).metadata();
    if (meta.width * meta.height > MAX_PIXELS) throw new PictureError('too many pixels');
    const source = meta.format === 'heif' && meta.compression === 'hevc' ? await heicToPng(input, meta.icc) : input;
    const full = await sharp(source, options)
      .autoOrient()
      .resize(FULL, FULL, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#fff' })
      .webp({ quality: 82 })
      .timeout({ seconds: 30 })
      .toBuffer({ resolveWithObject: true });
    const card = await sharp(full.data).resize({ ...CARD, fit: 'outside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
    return { card, full: full.data, width: full.info.width, height: full.info.height };
  } catch (e) {
    throw e instanceof PictureError ? e : new PictureError(e instanceof Error ? e.message : String(e));
  }
}

// One at a time: a 48 megapixel photo takes a few hundred MB while it's open.
let queue: Promise<unknown> = Promise.resolve();
export function convert(input: Buffer): Promise<Converted> {
  const result = queue.then(() => convertNow(input));
  queue = result.catch(() => {});
  return result;
}
