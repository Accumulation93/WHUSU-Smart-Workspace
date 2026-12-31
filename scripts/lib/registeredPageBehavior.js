'use strict';

const path = require('node:path');
const vm = require('node:vm');

const parser = {};
vm.runInNewContext(process.binding('natives')['internal/deps/acorn/acorn/dist/acorn'], {
  exports: parser, module: { exports: parser }
});

const behaviorLifecycle = new Map([
  ['subpackages/workspace/pages/admin/admin', { binding: 'adminWorkbenchBehavior', source: 'subpackages/workspace/package-resources/subpackages/scoring/pages/admin/adminWorkbenchBehavior', prefix: 'workbench' }],
  ['subpackages/venue/pages/venueManage/venueManage', { binding: 'venueManagementBehavior', source: 'subpackages/venue/pages/venueManage/venueManagementBehavior', prefix: 'management' }]
]);

function requiredModule(page, expression) {
  if (expression?.type !== 'CallExpression' || expression.callee.type !== 'Identifier'
    || expression.callee.name !== 'require' || expression.optional || expression.arguments.length !== 1) return null;
  const specifier = expression.arguments[0];
  if (specifier.type !== 'Literal' || typeof specifier.value !== 'string' || !specifier.value.startsWith('.')) return null;
  return path.posix.join(path.posix.dirname(page), specifier.value);
}

// 只认可顶层 Page 的实际注册。埋点可以与生命周期并列，不能代替它或遮盖别的行为。
function hasRegisteredLifecycle(page, source, behavior) {
  const { body } = parser.parse(source, { ecmaVersion: 'latest', sourceType: 'script' });
  const calls = body.filter(node => node.type === 'ExpressionStatement' && node.expression.type === 'CallExpression'
    && node.expression.callee.type === 'Identifier' && node.expression.callee.name === 'Page');
  if (calls.length !== 1 || calls[0].expression.arguments.length !== 1 || calls[0].expression.optional) return false;
  const options = calls[0].expression.arguments[0];
  if (options.type !== 'ObjectExpression' || options.properties.some(item => item.computed || item.type !== 'Property')) return false;
  const arrays = options.properties.filter(item => (item.key.name || item.key.value) === 'behaviors');
  if (arrays.length !== 1 || arrays[0].value.type !== 'ArrayExpression') return false;
  const imported = body.some(node => node.type === 'VariableDeclaration' && node.kind === 'const'
    && node.end <= calls[0].start && node.declarations.some(entry => entry.id.name === behavior.binding
      && requiredModule(page, entry.init) === behavior.source));
  if (!imported) return false;
  const entries = arrays[0].value.elements;
  const lifecycle = entries.filter(entry => entry?.type === 'Identifier' && entry.name === behavior.binding);
  if (lifecycle.length !== 1) return false;
  if (entries.length === 1) return true;
  if (entries.length !== 2) return false;
  const events = entries.find(entry => entry !== lifecycle[0]);
  return events?.type === 'CallExpression' && !events.optional && events.callee.type === 'MemberExpression'
    && !events.callee.computed && !events.callee.optional && events.callee.property.name === 'use'
    && requiredModule(page, events.callee.object) === 'utils/operationEvents'
    && events.arguments.length === 1 && events.arguments[0].type === 'Literal' && typeof events.arguments[0].value === 'string';
}

module.exports = { behaviorLifecycle, hasRegisteredLifecycle };
