'use strict';

const retiredCopy = require('../locales/zh-CN/generated/core/routes/admin');

// 保留已发布客户端的停用响应。这里不读取请求体，也不调用原业务。
function retiredEndpoint(req, res) {
  return res.status(410).json({
    status: 'legacy_api_retired',
    message: retiredCopy.copy_0429e2ed3a
  });
}

module.exports = retiredEndpoint;
