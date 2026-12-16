'use strict';

// 旧小程序会请求 WebP，但部分原生 Canvas 无法解码；按实际响应类型读取的旧协议统一使用无损 PNG。
// 文件与印章必须共用此决策，缓存身份也使用实际格式，不按客户端版本或 UA 猜测能力。
function auditPreviewFormat() { return 'png'; }

module.exports = { auditPreviewFormat };
