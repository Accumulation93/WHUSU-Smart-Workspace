'use strict';

const sharp = require('sharp');

// 仅生成合成像素，用透明背景、部分透明边缘和固定噪声复现大图耗时。
async function material(width, height, rows, red) {
  const pixels = Buffer.alloc(width * height * 4);
  let seed = 17;
  for (let i = width * Math.floor((height - rows) / 2); i < width * Math.floor((height + rows) / 2); i++) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    pixels[4 * i] = red;
    pixels[4 * i + 3] = seed >>> 24;
  }
  const png = await sharp(pixels, { raw: { width, height, channels: 4 } }).png().toBuffer();
  return 'data:image/png;base64,' + png.toString('base64');
}

async function largeSigningMaterials() {
  const stamp = await material(3000, 3000, 300, 201);
  const signature = await material(2146, 1331, 32, 0);
  console.log(JSON.stringify({ stampBytes: stamp.length, signatureBytes: signature.length }));
  return { stamp, signature };
}

module.exports = { largeSigningMaterials };
