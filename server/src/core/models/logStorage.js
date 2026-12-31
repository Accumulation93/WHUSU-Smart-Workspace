'use strict';

// 部署工具与后台监控只读取数据库实例目录，不查询任何组织的业务数据。
async function databaseVolume(connection, host) {
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) return null;
  const [[row]] = await connection.query('SELECT @@datadir AS directory');
  return row.directory;
}

module.exports = { databaseVolume };
