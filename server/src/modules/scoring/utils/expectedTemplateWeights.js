'use strict';

const { safeString } = require('../../../utils/helpers');

// 权重按规则和模板共同确定。只有未配置时才使用条款权重，显式的 0 仍有效。
function resolveWeight(ruleId, templateId, fallback, current) {
  const key = safeString(ruleId) + '::' + safeString(templateId);
  const value = current instanceof Map ? current.get(key) : undefined;
  return [key, Number(value === undefined ? fallback : value)];
}

function clauseWeights(ruleId, configs, current) {
  return configs.map(config => resolveWeight(ruleId, config.templateId, config.weight, current));
}

module.exports = { resolveWeight, clauseWeights };
