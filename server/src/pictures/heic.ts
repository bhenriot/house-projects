// iPhone photos. sharp can read their size and colour profile but not their pixels (HEVC is patented), so libheif,
// compiled to WebAssembly, does that. It needs nothing installed. It takes a second or two, hence the separate thread.
import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';

const TIMEOUT_MS = 40_000;

// As text, because it has to run the same from TypeScript in development and from dist in production.
const WORKER = `
const { parentPort, workerData } = require('node:worker_threads');
const lib = require(workerData.lib);
const images = new lib.HeifDecoder().decode(workerData.input);
const image = images.find((i) => i.is_primary()) ?? images[0];
if (!image) throw new Error('no picture in the file');
const width = image.get_width(), height = image.get_height();
if (width * height > workerData.maxPixels) throw new Error('too many pixels');
image.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (out) => {
  if (!out) throw new Error('could not decode');
  parentPort.postMessage({ data: out.data, width, height }, [out.data.buffer]);
});`;

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

/** RGBA pixels, already turned the right way up. */
export function decodeHeic(input: Buffer, maxPixels: number): Promise<Pixels> {
  const lib = createRequire(import.meta.url).resolve('libheif-js/wasm-bundle.js');
  const worker = new Worker(WORKER, { eval: true, workerData: { lib, input, maxPixels }, stdout: true, stderr: true });
  return new Promise<Pixels>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('HEIC took too long')), TIMEOUT_MS);
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('HEIC decoder stopped'));
    });
  }).finally(() => worker.terminate());
}
