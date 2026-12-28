'use strict';

const sharp = require('sharp');
const { PDFImage, PngEmbedder } = require('pdf-lib');
const deflate = require('node:util').promisify(require('node:zlib').deflate);
const pngHeader = Buffer.from('89504e470d0a1a0a', 'hex');

// 与 pdf-lib 相同的 8 位 RGB 图像及独立透明度蒙版。大图交给原生解码和异步压缩，
// 不改变任何像素、颜色、画布尺寸或签章原图。其余 PNG 仍走原解析器。
class NativePngEmbedder extends PngEmbedder {
  async embedIntoContext(context, ref) {
    const { width, height, rgbChannel, alphaChannel } = this.image;
    const params = { Type: 'XObject', Subtype: 'Image', BitsPerComponent: 8,
      Width: width, Height: height, Filter: 'FlateDecode' };
    const [color, mask] = await Promise.all([deflate(rgbChannel), alphaChannel ? deflate(alphaChannel) : null]);
    const SMask = mask && context.register(context.stream(mask, {
      ...params, ColorSpace: 'DeviceGray', Decode: [0, 1]
    }));
    context.assign(ref, context.stream(color, {
      ...params, ColorSpace: 'DeviceRGB', ...(SMask ? { SMask } : {})
    }));
    return ref;
  }
}

async function embedApprovalPng(doc, bytes) {
  const pixels = bytes.length >= 33 ? bytes.readUInt32BE(16) * bytes.readUInt32BE(20) : 0;
  if (pixels < 262144 || pixels > 16000000 || !bytes.subarray(0, 8).equals(pngHeader)
    || bytes[24] !== 8 || bytes[25] !== 6 || bytes.includes('acTL')) {
    return doc.embedPng(bytes);
  }
  const { data, info } = await sharp(bytes, { ignoreIcc: true, limitInputPixels: 16000000 })
    .raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 4 || data.length !== pixels * 4) return doc.embedPng(bytes);

  const rgb = Buffer.allocUnsafe(pixels * 3);
  const alpha = Buffer.allocUnsafe(pixels);
  let opaque = true;
  for (let i = 0, j = 0, k = 0; i < pixels; i++) {
    rgb[j++] = data[k++];
    rgb[j++] = data[k++];
    rgb[j++] = data[k++];
    alpha[i] = data[k++];
    if (alpha[i] !== 255) opaque = false;
  }

  const embedder = new NativePngEmbedder({
    width: info.width, height: info.height, bitsPerComponent: 8,
    rgbChannel: rgb, alphaChannel: opaque ? undefined : alpha
  });
  const image = PDFImage.of(doc.context.nextRef(), doc, embedder);
  await image.embed();
  return image;
}

module.exports = { embedApprovalPng };
