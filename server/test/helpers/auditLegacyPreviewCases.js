'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { createSigningAssets } = require('../../../shared/auditSigningAssets');

// 使用线上旧协议的请求及真实资源模型，模拟只接受 PNG 的原生图片解码器。
module.exports = async function({ post, admin, root, hashFile, originalPdf, filePath }) {
  const decoded = [];
  const assets = createSigningAssets(post, async src => {
    assert(src.startsWith('data:image/png;base64,'), '旧设备不能解码 WebP，后端必须返回真实 PNG');
    const buffer = Buffer.from(src.split(',')[1], 'base64');
    assert.equal(buffer.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    const meta = await sharp(buffer).metadata();
    decoded.push(meta);
    return { width: meta.width, height: meta.height };
  });
  const draft = { locked: false };
  for (const edge of [2048, 4096]) {
    const result = await assets.preview(draft, { id: 'file-1', fileHash: hashFile(originalPdf) }, 1, false, { edge });
    assert.equal(result.response.previewMime, 'image/png');
    assert.equal(result.image.width, edge);
    assert.equal(result.image.height, edge / 2);
    assert.equal(result.response.pageWidth, 800);
    const explicit = await post('getAuditFilePreview', { fileId: 'file-1', page: 1, previewMaxEdge: edge, previewFormat: 'png' });
    assert.equal(explicit.data, result.response.data, '不同请求格式复用实际 PNG 结果');
  }
  const stamp = await assets.stamp(draft, 'stamp-a', false);
  assert.equal(stamp.response.status, 'success');
  assert.equal(stamp.image.width, 100);
  const photo = await sharp({ create: { width: 2048, height: 1024, channels: 4, background: { r: 20, g: 70, b: 220, alpha: 0.5 } } }).png().toBuffer();
  const photoPath = path.join(root, 'uploads/preview-fixture.png');
  fs.writeFileSync(photoPath, photo);
  await admin.query("INSERT INTO audit_submission_files (id,submission_id,file_name,file_path,file_size,file_hash,mime_type,org_id) VALUES ('preview-image','submission-1','preview.png',?,?,?,'image/png','org-a')", [photoPath, photo.length, hashFile(photo)]);
  try {
    const image = await assets.preview(draft, { id: 'preview-image', fileHash: hashFile(photo) }, 1, false, { edge: 2048 });
    assert.equal(image.image.width, 2048);
    assert.equal(image.image.height, 1024);
    assert.deepEqual(await sharp(Buffer.from(image.response.data, 'base64')).raw().toBuffer(), await sharp(photo).raw().toBuffer(), '颜色和透明度逐像素一致');
    assert.equal(hashFile(fs.readFileSync(photoPath)), hashFile(photo), '预览不能改写图片原件');
  } finally {
    await admin.query("DELETE FROM audit_submission_files WHERE id='preview-image'");
    fs.unlinkSync(photoPath);
  }
  assert.equal(hashFile(fs.readFileSync(filePath)), hashFile(originalPdf), '预览不能改写 PDF 原件');
  assert.equal(decoded.length, 4);
  assets.reset();
  console.log('旧版 PNG 兼容真实 HTTP：PDF 两档、透明图片、印章、旧资源解码与原件保护通过');
};
