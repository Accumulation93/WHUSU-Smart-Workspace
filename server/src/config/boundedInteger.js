'use strict';

// 保留旧配置的十进制前缀解析，超出范围时使用调用方的默认值。
function boundedInteger(value, fallback, minimum, maximum) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < minimum || parsed > maximum) return fallback;
  return parsed;
}

module.exports = { boundedInteger };
