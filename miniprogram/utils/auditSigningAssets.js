const { createSigningAssets } = require('./auditSigningAssetsModel');
const previewFiles = require('./auditPreviewFiles');
let surface = null;
let previewSequence = 0;
function decodeImage(src) {
  return new Promise((resolve, reject) => {
    if (!surface) surface = wx.createOffscreenCanvas({ type: '2d', width: 1, height: 1 });
    const image = surface.createImage();
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer); image.onload = null; image.onerror = null;
      if (error) reject(error); else resolve(image);
    };
    const timer = setTimeout(() => finish(new Error('image_timeout')), 15000);
    image.onload = () => finish();
    image.onerror = error => finish(error || new Error('image_decode_failed'));
    try { image.src = src; } catch (error) { finish(error); }
  });
}
async function decodePreview(src) {
  try { return await decodeImage(src); } catch (error) {
    const encoded = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\r\n]+)$/.exec(src || '');
    if (!encoded) throw error;
    // 部分原生画布不支持内存图片，只有实际解码失败才创建可重建副本。
    const extension = encoded[1] === 'jpeg' ? 'jpg' : encoded[1];
    const filePath = wx.env.USER_DATA_PATH + '/audit_canvas_' + Date.now() + '_' + (++previewSequence) + Math.random().toString(36).slice(2) + '.' + extension;
    try {
      await previewFiles.writePreview(filePath, encoded[2]);
      return await decodeImage(filePath);
    } finally {
      await previewFiles.removePreview(filePath);
    }
  }
}
const assets = createSigningAssets((name, data, options) => require('./api').callFunction(Object.assign({ name, data }, options || {})), decodePreview);
// 全应用唯一监听，不随页面重复注册；后台停止启动预取，前台恢复。
if (typeof wx !== 'undefined' && wx.onAppHide) { wx.onAppHide(assets.pause); wx.onAppShow(assets.resume); }
module.exports = assets;
