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

function walkElements(source, visit, { includeWxsHeaders = false } = {}) {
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
    const node = { name, attrs, start, end: i, classes: String(attrs.class || '').split(/\s+/) };
    if (name === 'wxs' && !single) {
      // 模板编译需要外部模块的声明。脚本正文始终跳过，不将字符串中的标签当作节点。
      if (includeWxsHeaders) visit(node, stack);
      const end = source.indexOf('</wxs>', i);
      i = end < 0 ? source.length : end + 6;
      continue;
    }
    visit(node, stack);
    if (!single && name !== 'input' && name !== 'image' && name !== 'icon') stack.push(node);
  }
}

module.exports = { walkElements };
