import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileStyle, parse } from 'vue/compiler-sfc';

const root = fileURLToPath(new URL('../src/', import.meta.url));
const read = file => readFileSync(path.resolve(root, file), 'utf8');
const library = new Set(['styles/components.css', 'styles/tokens.css', 'styles/parity.css']);
const visualProperty = /^(?:color|background.*|border.*|font.*|outline.*|box-shadow|text-shadow|opacity|filter|backdrop-filter)$/;
const literalClasses = (value = '') => value.match(/[a-zA-Z][\w-]*/g) || [];
const selectorClasses = selector => Array.from(selector.matchAll(/\.([\w-]+)/g), match => match[1]);

// Use the same template and CSS parsers as the Vue build. Never rewrite markup.
function styleRules(source, filename, checkRule) {
  const result = compileStyle({
    filename, source, id: 'shared-button-test',
    postcssPlugins: [{ postcssPlugin: 'inspect-button-rules', Once(tree) { tree.walkRules(checkRule); } }]
  });
  assert.deepEqual(result.errors, [], filename);
}

function auditVue(file, source, publicClasses, issues) {
  const { descriptor, errors } = parse(source, { filename: file });
  assert.deepEqual(errors, [], file);
  const names = new Set();
  let count = 0;
  function visit(node) {
    if (node.type === 1) {
      const props = {};
      for (const prop of node.props) {
        const name = prop.type === 6 ? prop.name : prop.arg?.content;
        const value = prop.type === 6 ? prop.value?.content : prop.exp?.content;
        if (name) props[name] = (props[name] || '') + ' ' + (value || '');
      }
      const button = node.tag === 'button' || /\bbutton\b/.test(props.role || '') ||
        (node.tag === 'input' && /\b(button|reset|submit)\b/.test(props.type || ''));
      if (button || props.click || node.tag === 'a') {
        const classes = literalClasses(props.class);
        for (const name of classes) names.add(name);
        if (button) {
          count++;
          const where = file + ':' + node.loc.start.line;
          if (!classes.some(name => publicClasses.has(name))) issues.push(where + ' unregistered button');
          if (/\b(color|font|background|border|boxShadow|box-shadow|opacity|filter)/i.test(props.style || '')) {
            issues.push(where + ' inline button surface');
          }
        }
      }
    }
    for (const child of node.children || []) visit(child);
  }
  if (descriptor.template) visit(descriptor.template.ast);
  for (const block of descriptor.styles) {
    styleRules(block.content, file, rule => inspectStyle(rule, file, names, issues));
  }
  return count;
}

function inspectStyle(rule, file, names, issues) {
  if (!rule.nodes.some(node => node.prop && visualProperty.test(node.prop))) return;
  for (const selector of rule.selectors) {
    const target = selector.replace(/:deep\(([^)]+)\)/g, '$1').split(/[\s>+~]+/).at(-1);
    if (/\bbutton\b|\.btn\b|\[role=['"]?button/.test(target) || selectorClasses(target).some(name => names.has(name))) {
      issues.push(file + ' local surface ' + rule.selector);
      return;
    }
  }
}

test('actions, interactive rows and switches use the shared button library', () => {
  const issues = [], classes = new Set();
  for (const file of library) {
    styleRules(read(file), file, rule => {
      for (const name of selectorClasses(rule.selector)) classes.add(name);
    });
  }
  let actions = 0, files = 0;
  for (const item of readdirSync(root, { recursive: true })) {
    const file = item.split(path.sep).join('/');
    if (file.endsWith('.vue')) {
      const count = auditVue(file, read(file), classes, issues);
      if (count) files++;
      actions += count;
    } else if (file.endsWith('.css') && !library.has(file)) {
      styleRules(read(file), file, rule => inspectStyle(rule, file, new Set(), issues));
    }
  }
  assert.deepEqual(issues, []);
  assert.ok(actions && files);
  console.log({ actions, files });
});

test('secondary glass and solid actions use the shared surface tokens', () => {
  const expected = {
    '--ui-action-primary-bg': '#306bec',
    '--ui-action-primary-text': '#f8faff',
    '--ui-action-primary-pressed': '#2a61dc',
    '--ui-neutral-control-bg': '#ffffff',
    '--ui-neutral-control-border': '#dce1e9',
    '--ui-action-secondary-bg': 'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(246, 249, 255, 0.88) 100%)',
    '--ui-action-secondary-border': 'rgba(191, 219, 254, 0.86)',
    '--ui-action-secondary-pressed': '#f5f5f6',
    '--ui-disabled-bg': '#f2f3f5',
    '--ui-danger': '#ef4444',
    '--ui-result-revoke-bg': '#fff5f5',
    '--ui-action-primary-shadow': 'none',
    '--ui-action-pressed-shadow': 'none',
    '--ui-action-secondary-shadow': 'none',
    '--ui-result-revoke-shadow': 'none',
    '--ui-disabled-shadow': 'none'
  };
  const found = new Set();
  for (const file of library) {
    styleRules(read(file), file, rule => {
      for (const node of rule.nodes) {
        if (!Object.hasOwn(expected, node.prop)) continue;
        assert.equal(file, 'styles/tokens.css');
        assert.equal(node.value.toLowerCase(), expected[node.prop], rule.selector + ' ' + node.prop);
        found.add(node.prop);
      }
    });
  }
  assert.equal(found.size, Object.keys(expected).length);
});

test('local visual overrides and inline button fills are rejected, sizing remains local', () => {
  const issues = [];
  auditVue('sample.vue', '<template><button class="btn sample" :style="{backgroundColor: color}">A</button><button class="private">B</button></template>' +
    '<style scoped>.sample { width: 50% } .box > .sample:hover { color: red } @media (min-width: 520px) { .private { border-radius: 5px } }</style>',
    new Set(['btn']), issues);
  assert.equal(issues.length, 4);
});
