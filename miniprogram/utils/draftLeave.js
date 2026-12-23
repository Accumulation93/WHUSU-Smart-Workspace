'use strict';

// 顶栏和系统返回共用本页的草稿确认，不跨页面传递回调。
const guards = new WeakMap();
function current() {
  const stack = getCurrentPages();
  return stack[stack.length - 1];
}
function attach(guard) {
  const page = current();
  if (!page) return;
  guard._page = page;
  guards.set(page, guard);
}
function detach(guard) {
  if (guards.get(guard._page) === guard) guards.delete(guard._page);
  guard._page = null;
}
function active(guard) {
  return !!guard._page && guard._page === current() && guards.get(guard._page) === guard;
}
function intercept() {
  const guard = guards.get(current());
  if (!guard) return false;
  guard.askToLeave();
  return true;
}
module.exports = { attach, detach, active, intercept };
