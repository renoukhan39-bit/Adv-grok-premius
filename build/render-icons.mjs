import { readFileSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";

const svg = readFileSync(new URL("../public/app-icon.svg", import.meta.url));
const cache = new Map();
function png(size) {
  if (!cache.has(size)) {
    const image = new Resvg(svg, { fitTo: { mode: "width", value: size } }).render();
    if (image.height !== size) throw new Error("The application icon must be square");
    cache.set(size, image.asPng());
  }
  return cache.get(size);
}

function write(file, data) {
  writeFileSync(new URL(file, import.meta.url), data);
}

function iconContainer(type, payloads) {
  const length = payloads.reduce((sum, part) => sum + part.length, 8);
  const header = Buffer.alloc(8);
  header.write(type, 0, "ascii");
  header.writeUInt32BE(length, 4);
  return Buffer.concat([header, ...payloads], length);
}

const macIcons = [
  ["icp4", 16], ["ic11", 32], ["icp5", 32], ["ic12", 64],
  ["ic07", 128], ["ic13", 256], ["ic08", 256], ["ic14", 512],
  ["ic09", 512], ["ic10", 1024],
];
write("icon.icns", iconContainer("icns", macIcons.map(([type, size]) => iconContainer(type, [png(size)]))));

const windowsSizes = [16, 32, 48, 64, 128, 256];
const icoHeader = Buffer.alloc(6 + 16 * windowsSizes.length);
icoHeader.writeUInt16LE(1, 2);
icoHeader.writeUInt16LE(windowsSizes.length, 4);
let offset = icoHeader.length;
for (const [index, size] of windowsSizes.entries()) {
  const record = 6 + index * 16;
  // ICO stores 256 px as zero in its one-byte dimension fields.
  icoHeader[record] = icoHeader[record + 1] = size % 256;
  icoHeader.writeUInt16LE(1, record + 4);
  icoHeader.writeUInt16LE(32, record + 6);
  icoHeader.writeUInt32LE(png(size).length, record + 8);
  icoHeader.writeUInt32LE(offset, record + 12);
  offset += png(size).length;
}
write("icon.ico", Buffer.concat([icoHeader, ...windowsSizes.map(png)]));

write("icon.svg", svg);
write("icon-1024.png", png(1024));
write("../electron/resources/app-icon.png", png(1024));
for (const size of [16, 32, 128, 256, 512]) {
  write(`icon.iconset/icon_${size}x${size}.png`, png(size));
  write(`icon.iconset/icon_${size}x${size}@2x.png`, png(size * 2));
}
write("icon.iconset/icon_64x64.png", png(64));
