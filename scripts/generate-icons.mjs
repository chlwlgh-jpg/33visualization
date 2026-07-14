import fs from "node:fs";
import sharp from "sharp";

const iconSvg = `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#2a2a2a"/>
  <text x="32" y="43" font-family="Segoe UI, Arial, Helvetica, sans-serif" font-size="32" font-weight="700" fill="#ffd400" text-anchor="middle">33</text>
</svg>
`;

const input = Buffer.from(iconSvg);
const png64 = await sharp(input).resize(64, 64).png().toBuffer();
const header = Buffer.alloc(22);

header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
header.writeUInt8(64, 6);
header.writeUInt8(64, 7);
header.writeUInt8(0, 8);
header.writeUInt8(0, 9);
header.writeUInt16LE(1, 10);
header.writeUInt16LE(32, 12);
header.writeUInt32LE(png64.length, 14);
header.writeUInt32LE(22, 18);

const ico = Buffer.concat([header, png64]);

fs.writeFileSync("src/app/favicon.ico", ico);
fs.writeFileSync("public/favicon.ico", ico);
await sharp(input).resize(180, 180).png().toFile("public/apple-icon.png");
