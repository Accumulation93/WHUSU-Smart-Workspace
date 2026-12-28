const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { PDFDocument, degrees } = require('pdf-lib');
const { embedApprovalPng } = require('./approvalPng');
const { hashFile } = require('./hashChain');
const { signatureGeometry } = require('./auditSignatureGeometry');
const { displayedPdfPageSize, uprightImageOptions } = require('./auditPageGeometry');

function clamp01(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

function clampNumber(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function getImageBuffer(imageData) {
  if (!imageData || typeof imageData !== 'string') return null;
  const base64Data = imageData.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');
  if (!base64Data) return null;
  return Buffer.from(base64Data, 'base64');
}

async function buildSignaturePng(sig, targetWidth) {
  const sigBuffer = getImageBuffer(sig.imageData);
  if (!sigBuffer) return null;
  return sharp(sigBuffer)
    .resize({ width: targetWidth, fit: 'inside', withoutEnlargement: true })
    .png()
    .toBuffer();
}

async function overlayOnImageBuffer(sourceBuffer, signatures) {
  // JPEG 的 EXIF 方向先归一化，后续落点与新预览使用同一坐标系。
  const image = sharp(sourceBuffer).autoOrient();
  const metadata = await image.metadata();
  const imgWidth = metadata.width || 800;
  const imgHeight = metadata.height || 600;
  const composites = [];

  for (const sig of signatures) {
    if (sig.widthRatio != null) {
      const source = getImageBuffer(sig.imageData);
      if (!source) continue;
      const dimensions = await sharp(source).metadata();
      const geometry = signatureGeometry(sig, imgWidth, imgHeight, dimensions.width, dimensions.height, false);
      let ink = await sharp(source).resize({ width: Math.max(1, Math.round(geometry.width)) }).png().toBuffer();
      if (sig.rotation) ink = await sharp(ink).rotate(sig.rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
      const inkSize = await sharp(ink).metadata();
      composites.push({ input: ink, left: Math.max(0, Math.min(imgWidth - inkSize.width, Math.round(geometry.centerX - inkSize.width / 2))),
        top: Math.max(0, Math.min(imgHeight - inkSize.height, Math.round(geometry.centerY - inkSize.height / 2))) });
      continue;
    }
    const size = clampNumber(sig.size || sig.signatureSize, 1, 0.5, 2.2);
    const rotation = clampNumber(sig.rotation, 0, -180, 180);
    const targetSigWidth = Math.max(48, Math.min(Math.round(imgWidth * 0.18 * size), Math.round(imgWidth * 0.55), 520));
    let sigPng = await buildSignaturePng(sig, targetSigWidth);
    if (!sigPng) continue;
    if (rotation) {
      sigPng = await sharp(sigPng).rotate(rotation, { background: { r: 255, g: 255, b: 255, alpha: 0 } }).png().toBuffer();
    }

    const sigMeta = await sharp(sigPng).metadata();
    const sigWidth = sigMeta.width || targetSigWidth;
    const sigHeight = sigMeta.height || Math.round(targetSigWidth * 0.45);
    const posX = clamp01(sig.positionX, 0.5) * imgWidth;
    const posY = clamp01(sig.positionY, 0.5) * imgHeight;

    composites.push({
      input: sigPng,
      left: Math.max(0, Math.min(imgWidth - sigWidth, Math.round(posX - sigWidth / 2))),
      top: Math.max(0, Math.min(imgHeight - sigHeight, Math.round(posY - sigHeight / 2)))
    });
  }

  if (!composites.length) return null;
  return image.composite(composites).png().toBuffer();
}

async function overlayOnPdfBuffer(sourceBuffer, signatures, parsedDocument) {
  const pdfDoc = parsedDocument || await PDFDocument.load(sourceBuffer);
  const pages = pdfDoc.getPages();
  if (!pages.length) return null;

  let applied = 0;
  for (const sig of signatures) {
    const sigBuffer = getImageBuffer(sig.imageData);
    if (!sigBuffer) continue;

    const pageNum = sig.page == null || sig.page === '' ? 1 : Number(sig.page);
    if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > pages.length) return null;
    const pageIndex = pageNum - 1;
    const page = pages[pageIndex];
    const pageSize = displayedPdfPageSize(page);
    const size = clampNumber(sig.size || sig.signatureSize, 1, 0.5, 2.2);
    const rotation = clampNumber(sig.rotation, 0, -180, 180);
    if (sig.widthRatio != null) {
      const sourceSize = await sharp(sigBuffer).metadata();
      const geometry = Object.assign(signatureGeometry(sig, pageSize.width, pageSize.height, sourceSize.width, sourceSize.height, true),
        { frameWidth: pageSize.width, frameHeight: pageSize.height });
      const rotated = rotation ? await sharp(sigBuffer).rotate(rotation, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer() : sigBuffer;
      const image = await embedApprovalPng(pdfDoc, rotated);
      const placement = uprightImageOptions(page, { ...geometry, width: geometry.rotatedWidth, height: geometry.rotatedHeight });
      page.drawImage(image, { x: placement.x, y: placement.y, width: placement.width, height: placement.height,
        rotate: degrees(-placement.rotation), opacity: 1 });
      applied += 1;
      continue;
    }
    const embedBuffer = rotation
      ? await sharp(sigBuffer).rotate(rotation, { background: { r: 255, g: 255, b: 255, alpha: 0 } }).png().toBuffer()
      : sigBuffer;

    let pdfImage;
    try {
      pdfImage = await embedApprovalPng(pdfDoc, embedBuffer);
    } catch (_) {
      const jpegBuffer = await sharp(embedBuffer).jpeg().toBuffer();
      pdfImage = await pdfDoc.embedJpg(jpegBuffer);
    }

    const sigWidth = Math.max(48, Math.min(pageSize.width * 0.18 * size, pageSize.width * 0.55, 300));
    const sigHeight = (pdfImage.height / pdfImage.width) * sigWidth;
    const placement = uprightImageOptions(page, { width: sigWidth, height: sigHeight,
      centerX: clamp01(sig.positionX, 0.5) * pageSize.width,
      centerY: clamp01(sig.positionY, 0.5) * pageSize.height,
      frameWidth: pageSize.width, frameHeight: pageSize.height });
    page.drawImage(pdfImage, { x: placement.x, y: placement.y, width: placement.width, height: placement.height,
      rotate: degrees(-placement.rotation), opacity: sig.signatureType === 'stamp' ? 0.9 : 0.95 });
    applied += 1;
  }

  if (!applied) return null;
  return Buffer.from(await pdfDoc.save());
}

async function overlaySignaturesOnFile(file, signatures) {
  const usable = signatures.filter((sig) => sig && sig.imageData);
  if (!file || !file.file_path || !fs.existsSync(file.file_path) || !usable.length) {
    return null;
  }

  const sourceBuffer = fs.readFileSync(file.file_path);
  const result = await overlaySignaturesOnBuffer(file, sourceBuffer, usable);
  if (!result) return null;

  fs.writeFileSync(file.file_path, result.buffer);
  return {
    filePath: file.file_path,
    fileName: file.file_name || path.basename(file.file_path),
    mimeType: result.mimeType,
    fileSize: result.buffer.length,
    fileHash: result.fileHash
  };
}

async function overlaySignaturesOnBuffer(file, sourceBuffer, signatures) {
  const usable = (Array.isArray(signatures) ? signatures : []).filter((sig) => sig && sig.imageData);
  if (!file || !Buffer.isBuffer(sourceBuffer) || !sourceBuffer.length || !usable.length) return null;
  const mimeType = file.mime_type || '';
  let buffer = null;
  let outputMimeType = mimeType;
  if (mimeType.startsWith('image/')) {
    buffer = await overlayOnImageBuffer(sourceBuffer, usable);
    outputMimeType = 'image/png';
  } else if (mimeType === 'application/pdf') {
    const parsed = file.approval_source_buffer === sourceBuffer ? file.approval_pdf : null;
    delete file.approval_pdf;
    buffer = await overlayOnPdfBuffer(sourceBuffer, usable, parsed);
    outputMimeType = 'application/pdf';
  }
  if (!buffer) return null;
  return {
    buffer,
    mimeType: outputMimeType,
    fileSize: buffer.length,
    fileHash: hashFile(buffer)
  };
}

module.exports = {
  overlayOnPdfBuffer,
  overlaySignaturesOnFile,
  overlaySignaturesOnBuffer
};
