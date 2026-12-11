import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const source = new URL('../../docs/specs/ui-ux/assets/brand/', import.meta.url);
const output = new URL('../public/', import.meta.url);
mkdirSync(new URL('icons/', output), { recursive: true });
for (const size of [180, 192, 512]) {
  copyFileSync(
    new URL(`1694-symbol-${size}.png`, source),
    new URL(`icons/1694-${size}.png`, output),
  );
}

const frames = [
  [16, '1694-favicon-16.png'],
  [32, '1694-symbol-small-32.png'],
  [48, '1694-symbol-48.png'],
];
const header = Buffer.alloc(6 + frames.length * 16);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(frames.length, 4);
let offset = header.length;
const images = frames.map(([size, name], index) => {
  const png = readFileSync(new URL(name, source));
  const entry = 6 + index * 16;
  header[entry] = size;
  header[entry + 1] = size;
  header.writeUInt16LE(1, entry + 4);
  header.writeUInt16LE(32, entry + 6);
  header.writeUInt32LE(png.length, entry + 8);
  header.writeUInt32LE(offset, entry + 12);
  offset += png.length;
  return png;
});
const favicon = new URL('favicon.ico', output);
writeFileSync(favicon, Buffer.concat([header, ...images]));
console.log(`Generated ${fileURLToPath(favicon)} and 180/192/512 px icons`);
