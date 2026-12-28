'use strict';

const { walkElements } = require('./lib/wxmlElements');

function collectFields(source, page) {
  const fields = [];
  walkElements(source, (node, stack) => {
    const { name, start } = node;
    if (name === 'input' || name === 'textarea' || name === 'assignment-nature-create') {
      const shell = stack.slice().reverse().find(item => item.classes.includes('ui-dialog-shell') || item.classes.includes('sigpad-settings'));
      if (!shell && page && name !== 'assignment-nature-create') {
        fields.push({ ...node, ancestors: stack.slice(), line: source.slice(0, start).split('\n').length });
      } else if (shell && !page) {
        const ancestors = stack.slice(stack.indexOf(shell));
        const body = ancestors.find(item => item.classes.includes('ui-dialog-body') || item.classes.includes('sigpad-settings-scroll'));
        const portal = stack.slice().reverse().find(item => item.name === 'viewport-portal');
        fields.push({ ...node, shell, body, ancestors, portal, line: source.slice(0, start).split('\n').length });
      }
    }
  });
  return fields;
}

function dialogFields(source) { return collectFields(source, false); }
function pageFields(source) { return collectFields(source, true); }

module.exports = { dialogFields, pageFields };
