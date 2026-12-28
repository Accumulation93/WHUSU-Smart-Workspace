'use strict';

// 通知和待办展示可打开这条消息的岗位。只核对当前会话目录，不解析原标签。
function createMessageRoleLookup(session) {
  const contexts = new Map();
  for (const row of session && Array.isArray(session.workContexts) ? session.workContexts : []) {
    if (row && row.contextId) contexts.set(row.contextId, contexts.has(row.contextId) ? null : row);
  }
  return function tagsFor(item) {
    const row = contexts.get(item.contextId);
    if (!row || item.identityType !== 'assignment' || item.role !== 'user'
      || row.type !== 'assignment' || row.role !== 'user' || !row.assignmentId
      || !row.organizationId || row.organizationId !== item.organizationId
      || (item.assignmentId && row.assignmentId !== item.assignmentId)
      || row.assignmentLabel !== item.assignmentLabel) return [];
    const tags = [
      { kind: 'identity', text: row.identityCategoryName },
      { kind: 'department', text: row.department }
    ];
    if (row.workGroupId || row.workGroup) tags.push({ kind: 'workGroup', text: row.workGroup });
    if (tags.some(tag => typeof tag.text !== 'string' || !tag.text || tag.text !== tag.text.trim())) return [];
    return tags.map(tag => tag.text).join(' · ') === item.assignmentLabel ? tags : [];
  };
}

module.exports = { createMessageRoleLookup };
