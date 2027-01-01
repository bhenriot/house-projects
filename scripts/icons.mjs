// node scripts/icons.mjs: makes the app icons from web/public/icon.svg. Only needed after changing that file.
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import { URL } from 'node:url';
import sharp from 'sharp';

const dir = new URL('../web/public/', import.meta.url);
const svg = fs.readFileSync(new URL('icon.svg', dir), 'utf8');
// iPhones and Android round the corners themselves, so those get a full square.
const square = svg.replace('width="512" height="512" rx="96"', 'width="512" height="512"');
// Android may cut up to a fifth off each side, so the drawing gets smaller on the same blue.
const maskable = square.replace('viewBox="0 0 512 512">', 'viewBox="0 0 512 512"><rect width="512" height="512" fill="#1f3f96"/><g transform="translate(64 64) scale(.75)">').replace('</svg>', '</g></svg>');
const make = (source, size, name) => sharp(Buffer.from(source), { density: 300 }).resize(size, size).png().toFile(new URL(name, dir).pathname);

await make(svg, 192, 'icon-192.png');
await make(svg, 512, 'icon-512.png');
await make(maskable, 512, 'maskable-512.png');
await make(square, 180, 'apple-touch-icon.png');
