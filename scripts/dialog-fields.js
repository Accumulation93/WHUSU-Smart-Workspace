'use strict';

// 保留源位置和祖先。属性内的比较符、插值内的标签形文本及 WXS 不参与层级计算。
function skipExpression(source, start) {
  let quote = '';
  for (let i = start + 2; i < source.length; i++) {
    const c = source[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (source.startsWith('}}', i)) return i + 2;
  }
  return source.length;
}

function dialogFields(source) {
  const fields = [];
  const stack = [];
  let i = 0;
  const space = () => { while (i < source.length && /\s/.test(source[i])) i++; };
  const word = () => {
    const begin = i;
    while (i < source.length && /[\w:.-]/.test(source[i])) i++;
    return source.slice(begin, i);
  };
  while (i < source.length) {
    if (source.startsWith('{{', i)) { i = skipExpression(source, i); continue; }
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      i = end < 0 ? source.length : end + 3;
      continue;
    }
    if (source[i++] !== '<') continue;
    const start = i - 1;
    const closing = source[i] === '/';
    if (closing) i++;
    const name = word();
    if (!name) continue;
    const attrs = Object.create(null);
    let single = false;
    while (i < source.length) {
      space();
      if (source[i] === '>') { i++; break; }
      if (source.startsWith('/>', i)) { single = true; i += 2; break; }
      const key = word();
      if (!key) { i++; continue; }
      space();
      attrs[key] = true;
      if (source[i] !== '=') continue;
      i++;
      space();
      const quote = source[i];
      if (quote !== '"' && quote !== "'") continue;
      const begin = ++i;
      while (i < source.length && source[i] !== quote) {
        i = source.startsWith('{{', i) ? skipExpression(source, i) : i + 1;
      }
      attrs[key] = source.slice(begin, i++);
    }
    if (closing) {
      if (stack.length && stack[stack.length - 1].name === name) stack.pop();
      continue;
    }
    if (name === 'wxs' && !single) {
      const end = source.indexOf('</wxs>', i);
      i = end < 0 ? source.length : end + 6;
      continue;
    }
    const node = { name, attrs, start, end: i, classes: String(attrs.class || '').split(/\s+/) };
    if (name === 'input' || name === 'textarea' || name === 'assignment-nature-create') {
      const shell = stack.slice().reverse().find(item => item.classes.includes('ui-dialog-shell') || item.classes.includes('sigpad-settings'));
      if (shell) {
        const ancestors = stack.slice(stack.indexOf(shell));
        const body = ancestors.find(item => item.classes.includes('ui-dialog-body') || item.classes.includes('sigpad-settings-scroll'));
        fields.push({ ...node, shell, body, ancestors, line: source.slice(0, start).split('\n').length });
      }
    }
    if (!single && name !== 'input' && name !== 'image' && name !== 'icon') stack.push(node);
  }
  return fields;
}

module.exports = { dialogFields };
