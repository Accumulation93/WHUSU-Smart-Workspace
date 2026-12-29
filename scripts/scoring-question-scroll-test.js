'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const test = require('node:test');
const applyScoreData = require('./lib/applyScoreData');
const { walkElements } = require('./lib/wxmlElements');

const filename = path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/score/score.js');
const localRequire = createRequire(filename);
const rect = (top, height, left = 16, right = 359) => ({ top, height, bottom: top + height, left, right });
let animation;
walkElements(fs.readFileSync(filename.replace(/\.js$/, '.wxml'), 'utf8'), node => {
  if (node.attrs.id === 'score-scroll') animation = node.attrs['scroll-with-animation'];
});
function scrollAnimated(data) {
  if (typeof animation === 'string' && animation.startsWith('{{')) {
    return Boolean(vm.runInNewContext(animation.slice(2, -2), { ...data }));
  }
  return animation === true || animation === 'true';
}

function setup() {
  const layout = {
    width: 375, height: 667, nav: 64, scrollTop: 450,
    sticky: rect(26, 38), keyboard: rect(377, 290, 0, 375),
    card: rect(300, 258), display: rect(460, 38), unknown: rect(505, 40)
  };
  const ticks = [], callbacks = [], moves = [], requests = [], messages = [];
  const timers = new Map();
  let nextTimer = 0;
  let page, renderedScrollTop;
  const wx = {
    nextTick(callback) {
      const offset = renderedScrollTop;
      ticks.push(() => {
        renderedScrollTop = offset;
        callback();
        renderedScrollTop = undefined;
      });
    },
    getWindowInfo() { return { windowWidth: layout.width, windowHeight: layout.height }; },
    pageScrollTo() { assert.fail('草稿保护期间不能依赖根页面滚动'); },
    createSelectorQuery() {
      let selector;
      const results = [];
      return {
        select(value) {
          selector = value;
          if (value.startsWith('#question-')) {
            assert.equal(value.split(' ')[0], '#question-' + page.data.currentQuestionIndex, '迟到的滚动不能再测量上一题');
          }
          return this;
        },
        boundingClientRect() {
          const key = selector.startsWith('#question-') ? selector.split(' ')[1] : selector;
          const node = { '.target-sticky': 'sticky', '.target-name-anchor': 'anchor',
            '.ui-question-heading': 'heading',
            '.score-display': 'display', '.unknown-option-row': 'unknown', '.score-warning': 'warning' }[key] || 'card';
          const bottom = layout.keyboard && layout.keyboard.left < layout.card.right
            ? layout.keyboard.top : layout.height;
          const paneTop = layout.paneTop ?? layout.nav;
          let target = node === 'heading' && !layout.heading ? rect(layout.card.top + 12, 32) : layout[node];
          if (target && renderedScrollTop != null && selector.startsWith('#question-')) {
            target = rect(target.top - (renderedScrollTop - layout.scrollTop), target.height, target.left, target.right);
          }
          results.push(key === '#score-scroll' ? rect(paneTop, bottom - paneTop) : target);
          return this;
        },
        scrollOffset() {
          assert.equal(selector, '#score-scroll');
          results.push({ scrollTop: renderedScrollTop ?? layout.scrollTop });
          return this;
        },
        exec(done) { callbacks.push(() => done(results)); }
      };
    }
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    wx, Page(value) { page = value; },
    setTimeout(callback, delay) {
      timers.set(++nextTimer, { callback, delay });
      return nextTimer;
    },
    clearTimeout(handle) { timers.delete(handle); },
    require(id) {
      if (id.endsWith('/orgSession')) return { consume: () => ({ changed: false }) };
      if (id.endsWith('/appToast')) return { showToast: options => messages.push(options) };
      if (id.endsWith('/api')) return { callFunction: options => requests.push(options) };
      if (id.endsWith('/navigationBarMetrics')) return { getNavigationBarMetrics: () => ({ totalHeight: layout.nav }) };
      return localRequire(id);
    }
  }, { filename });
  page.setData = (patch, done) => {
    applyScoreData(page.data, patch);
    if (typeof patch.questionScrollTop === 'number' && patch.questionScrollTop !== layout.scrollTop) {
      moves.push({ scrollTop: patch.questionScrollTop, animated: scrollAnimated(page.data) });
    }
    // setData 完成后，复测取原生层已滚动的题卡位置。每个用例保留原始坐标用于断言。
    if (done) {
      renderedScrollTop = patch.questionScrollTop;
      done();
      renderedScrollTop = undefined;
    }
  };
  page._pageActive = true;
  Object.assign(page.data, { navTopPx: layout.nav, currentQuestionIndex: 0, questionList: [{}, {}, {}], loading: false });
  function flush(settle = true) {
    let turns = 0;
    while (ticks.length || callbacks.length || (settle && timers.size)) {
      assert.ok(++turns < 100, '跳题不应反复触发滚动测量');
      if (ticks.length) ticks.shift()();
      else if (callbacks.length) callbacks.shift()();
      else {
        const [handle, timer] = Array.from(timers).sort((a, b) => a[1].delay - b[1].delay)[0];
        timers.delete(handle);
        renderedScrollTop = page.data.questionScrollTop;
        timer.callback();
        renderedScrollTop = undefined;
      }
    }
    return moves.length ? moves.at(-1).scrollTop - layout.scrollTop : 0;
  }
  return { page, layout, ticks, callbacks, moves, requests, messages, timers, flush };
}

test('long decimal choices keep their order in one grid, then reset on a regular question', () => {
  const { page } = setup();
  const quickScores = Array.from({ length: 25 }, (_, i) => (-99 + i * 0.125).toFixed(3));
  const integers = Array.from({ length: 11 }, (_, i) => String(i));
  page.data.questionList = [{ quickScores }, { quickScores: integers }, { isDiscrete: true }];
  page.syncCurrentQuestion(0);
  assert.equal(page.data.quickScoreDigits, 7);
  assert.equal(page.data.quickScoreRows.length, 1);
  assert.deepEqual(Array.from(page.data.quickScoreRows[0]), quickScores);
  page.syncCurrentQuestion(1);
  assert.equal(page.data.quickScoreDigits, 0);
  assert.deepEqual(Array.from(page.data.quickScoreRows, row => row.length), [4, 4, 3]);
  page.syncCurrentQuestion(2);
  assert.equal(page.data.quickScoreRows.length, 0);
  assert.equal(page.data.quickScoreDigits, 0);
});

test('zero replaces an unknown answer regardless of the native dataset type', () => {
  const { page } = setup();
  page.data.questionList[0] = { isDiscrete: true, isUnknown: true, score: '' };
  page.updateQuestion = (index, patch) => Object.assign(page.data.questionList[index], patch);
  page.syncCurrentQuestion = () => {};
  for (const value of [0, '0']) {
    const question = page.data.questionList[0];
    Object.assign(question, { isUnknown: true, score: '' });
    page.onDiscreteScoreTap({ currentTarget: { dataset: { index: 0, value } } });
    assert.equal(question.score, '0');
    assert.equal(question.isUnknown, false);
  }
});

test('dirty, reset and manual scrolling keep the same pane and cancel pending positions', () => {
  const { page, layout, moves, callbacks, ticks, flush } = setup();
  const source = fs.readFileSync(filename.replace(/\.js$/, '.wxml'), 'utf8');
  assert.ok(source.includes('id="score-scroll"') && source.includes('scroll-top="{{questionScrollTop}}"'));
  assert.ok(source.includes('active="{{scoreDraftDirty}}"'));
  assert.ok(source.indexOf('</scroll-view>') < source.indexOf('class="custom-keyboard'));
  page.data.scoreDraftDirty = true;
  page.goToNext();
  flush();
  const destination = page.data.questionScrollTop;
  assert.ok(destination > layout.scrollTop);
  page.data.scoreDraftDirty = false;
  page.scrollToQuestion(1);
  flush();
  assert.equal(moves.length, 2);
  assert.equal(moves[1].scrollTop, destination);
  page.goToNext();
  ticks.shift()();
  page.onQuestionTouchStart();
  callbacks.shift()();
  assert.equal(moves.length, 2);
});

test('next and last question fit between the target strip and the measured keyboard', () => {
  const { page, layout, flush, moves } = setup();
  page.goToNext();
  assert.equal(moves.length, 0);
  const delta = flush();
  assert.equal(layout.card.top - delta, 110);
  assert.equal(layout.keyboard.top - layout.card.bottom + delta, 9);
  page.goToNext();
  flush();
  assert.equal(page.data.currentQuestionIndex, 2);
  page.goToNext();
  flush();
  assert.equal(moves.length, 2);
});

test('landscape keyboard sits beside the card, portrait rotation remeasures the bottom panel', () => {
  const { page, layout, flush } = setup();
  Object.assign(layout, { width: 1024, height: 768, card: rect(650, 314, 20, 588), sticky: rect(64, 52),
    display: rect(840, 44), unknown: rect(898, 40), keyboard: rect(78, 369, 630, 1010) });
  page.onResize();
  assert.equal(layout.card.top - flush(), 285);
  Object.assign(layout, { width: 768, height: 1024, nav: 70, card: rect(650, 314, 20, 750), keyboard: rect(670, 354, 0, 768) });
  page.onResize();
  assert.equal(layout.card.top - flush(), 239);
});

test('翻到长题从题头阅读，主动点分数框才定位到录分和不了解', () => {
  const { page, layout, flush } = setup();
  layout.card = rect(200, 560);
  layout.heading = rect(213, 56);
  layout.display = rect(550, 44);
  layout.unknown = rect(606, 44);
  page.scrollToQuestion(0);
  assert.equal(layout.heading.top - flush(), 123);
  page.focusQuestion({ currentTarget: { dataset: { index: 0, openKeyboard: true } } });
  const delta = flush();
  assert.equal(layout.unknown.bottom - delta, 369);
  assert.ok(layout.display.top - delta >= 110);
  layout.unknown = rect(860, 44);
  page.scrollToQuestion(0, true);
  assert.equal(layout.display.bottom - flush(), 369);
});

test('吸顶条隐藏、两行姓名、无姓名、顶部安全区变化时，跳题只留一份顶部空间', () => {
  for (const [sticky, paneTop, nav, visibleTop] of [
    [rect(10, 64), 74, 74, 138], [rect(74, 64), 74, 74, 138],
    [rect(74, 40), 60, 74, 114], [rect(83, 36), 83, 74, 119],
    [null, 74, 74, 74]
  ]) {
    const { page, layout, flush } = setup();
    Object.assign(layout, { sticky, paneTop, nav, card: rect(310, 720), heading: rect(323, 68),
      display: rect(885, 48), unknown: rect(954, 46) });
    page.data.navTopPx = nav;
    page.goToNext();
    const delta = flush();
    assert.equal(layout.card.top - delta, visibleTop + 8);
    assert.ok(layout.heading.bottom - delta < layout.keyboard.top);
    page.onResize();
    assert.equal(layout.card.top - flush(), visibleTop + 8);
    page.onQuestionTouchStart();
    page.onResize();
    assert.equal(page._questionScroll.index, undefined);
  }
});

test('题头与录入区刚好能放下时先收紧内边距，放不下时不能从说明中间起读', () => {
  const { page, layout, flush } = setup();
  Object.assign(layout, { heading: rect(312, 56), card: rect(300, 288), display: rect(481, 44), unknown: rect(537, 32) });
  page.goToNext();
  const delta = flush();
  assert.equal(layout.unknown.bottom - delta, 369);
  assertHeadingVisible(layout, delta);
  // 只有再压缩题头上方 3px 才能挤进最后一行，必须优先保证题头的间距。
  layout.unknown = rect(542, 32);
  page.goToPrevious();
  assertHeadingVisible(layout, flush());
  layout.unknown = rect(537, 32);
  page.goToNext();
  flush();
  layout.warning = rect(580, 36);
  layout.card = rect(300, 330);
  page.goToNext();
  assert.equal(layout.unknown.bottom - flush(), 369);
  layout.unknown = rect(561, 32);
  layout.display = rect(509, 40);
  layout.warning = null;
  page.goToPrevious();
  assert.equal(layout.card.top - flush(), 110);
});

test('已能看到的录分框和取消不了解，题卡上沿略被遮挡也不跳动', () => {
  const { page, layout, moves, flush } = setup();
  Object.assign(layout, { card: rect(100, 230), display: rect(212, 38), unknown: rect(259, 40) });
  page.data.questionList[0] = { allowUnknown: true, isUnknown: true, score: '1', stepValue: 1, minValue: 0, maxValue: 10, startValue: 0 };
  page.syncCurrentQuestion(0);
  page.focusQuestion({ currentTarget: { dataset: { index: 0, openKeyboard: true } } });
  flush();
  page.toggleUnknown({ currentTarget: { dataset: { index: 0 } } });
  flush();
  assert.equal(page.data.questionList[0].isUnknown, false);
  assert.equal(page.data.currentQuestionIndex, 0);
  assert.equal(moves.length, 0);
});

test('快捷分和不了解自动前进、撤销不了解后连翻及点击长题都平滑移到完整题头', () => {
  for (const mode of ['quick', 'unknown', 'cancel', 'tap']) {
    const { page, layout, flush, moves, ticks, callbacks } = setup();
    Object.assign(layout, { card: rect(310, 720), heading: rect(323, 68), display: rect(885, 48), unknown: rect(954, 46) });
    page.data.questionList = [0, 1, 2].map(() => ({ templateId: 'T', score: '', allowUnknown: true,
      minValue: 0, startValue: 0, stepValue: 1, maxValue: 10, quickScores: ['0', '1', '2'] }));
    page.syncCurrentQuestion(0);
    if (mode === 'quick') page.onQuickScoreTap({ currentTarget: { dataset: { questionIndex: 0, value: '1' } } });
    if (mode === 'tap') page.focusQuestion({ currentTarget: { dataset: { index: 1 } } });
    if (mode === 'unknown') {
      page.toggleUnknown({ currentTarget: { dataset: { index: 0 } } });
      assert.equal(page.data.questionList[0].isUnknown, true);
    }
    if (mode === 'cancel') {
      page.toggleUnknown({ currentTarget: { dataset: { index: 0 } } });
      page.toggleUnknown({ currentTarget: { dataset: { index: 0 } } });
      assert.equal(page.data.questionList[0].isUnknown, false);
      assert.equal(page.data.currentQuestionIndex, 0);
      page.goToNext();
      while (ticks.length) ticks.shift()();
      page.goToNext();
      ticks.shift()();
      page.goToPrevious();
      callbacks.pop()();
      assert.equal(moves.length, 0);
    }
    assert.equal(page.data.currentQuestionIndex, 1, mode);
    assert.equal(layout.heading.top - flush(), 123, mode);
    assert.equal(moves.length, 1, mode);
    assert.equal(moves[0].animated, true, mode);
  }
});

test('collapsed, quick and discrete panels use their own real bounds', () => {
  const { page, layout, flush } = setup();
  page.collapseKeyboard();
  layout.keyboard = rect(620, 47, 0, 375);
  page.scrollToQuestion(0);
  assert.equal(layout.card.top - flush(), 110);
  layout.keyboard = rect(462, 205, 0, 375);
  page.expandKeyboard();
  assert.equal(layout.card.top - flush(), 153);
  page.data.questionList[1].isDiscrete = true;
  layout.keyboard = rect(620, 47, 0, 375);
  page.goToNext();
  assert.equal(layout.card.top - flush(), 110);
  assert.equal(page.data.currentQuestion.isDiscrete, true);
});

test('late measurements cannot move another question or a hidden page; visible cards stay put', () => {
  const { page, layout, ticks, callbacks, moves, flush } = setup();
  page.goToNext();
  ticks.shift()();
  page.goToNext();
  callbacks.shift()();
  assert.equal(moves.length, 0);
  ticks.shift()();
  page.collapseKeyboard();
  callbacks.shift()();
  assert.equal(moves.length, 0);
  layout.card = rect(110, 240);
  page.onResize();
  flush();
  assert.equal(moves.length, 0);
  page.goToPrevious();
  ticks.shift()();
  page.onHide();
  flush();
  assert.equal(moves.length, 0);
});

test('large type and short screens leave space for the editing badge, scores and keyboard', () => {
  const styles = fs.readFileSync(path.join(path.dirname(filename), 'score.wxss'), 'utf8');
  const block = selector => {
    const blocks = styles.split('\n' + selector + ' {').slice(1);
    assert.ok(blocks.length, selector);
    return blocks.map(text => text.slice(0, text.indexOf('}'))).join('\n');
  };
  const display = block('.score-display');
  for (const selector of ['.card', '.question-card']) {
    assert.doesNotMatch(block(selector), /animation:\s*glassFadeUp\b/, '入场时题卡和父容器的纵向位移都会改变跳题测量');
  }
  const side = 'minmax(var(--score-indicator-width), 1fr)';
  assert.ok(display.includes('grid-template-columns: ' + side + ' auto ' + side + ';'));
  assert.match(display, /--score-indicator-width:\s*calc\(4 \* var\(--ui-type-caption\) \+ 2 \* var\(--score-indicator-inset\)\)/);
  const copy = localRequire('../../package-resources/locales/zh-CN/generated/subpackages/scoring/pages/score/score');
  for (const text of [copy.copy_ea2892fd15, copy.copy_fa906e8178]) assert.equal(Array.from(text).length, 4);
  // 320px 放大至 150% 时，-99.75 的末位曾被挤到第二行。两侧占位必须跟着角标内边距一起收窄。
  assert.match(styles, /@media\s*\(max-width:\s*369px\)\s*\{\s*\.score-display\s*\{[^}]*--score-indicator-inset:\s*var\(--ui-label-gap\)/);
  // 平板在 520px 和 900px 时每列约 100px，要给放大后的四字标签留出一整行。
  assert.match(styles, /\.score-rule-facts\s*\{[^}]*gap:\s*var\(--ui-label-gap\)/);
  assert.match(styles, /\.score-rule-fact\s*\{[^}]*padding:\s*8px var\(--ui-label-gap\)/);
  // 320px 放大 150% 时，连续英文模板名不能撑宽正文，-100.25 的末位不能落到下一行。
  const template = fs.readFileSync(path.join(path.dirname(filename), 'score.wxml'), 'utf8');
  const badges = fs.readFileSync(path.resolve(__dirname, '../miniprogram/styles/static-badges.wxss'), 'utf8');
  assert.ok(template.includes('class="score-template-title ui-object-name"'));
  assert.ok(template.includes('{{item.templateSortOrder}}. {{item.templateName}}'));
  assert.match(block('.score-template-title'), /max-width:\s*100%;[^}]*overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(block('.score-template-title'), /background|border/);
  assert.doesNotMatch(block('.score-description'), /background|border/);
  assert.match(block('.score-description-text'), /white-space:\s*pre-wrap;[^}]*overflow-wrap:\s*anywhere/);
  assert.ok(template.includes('{{item.scoreLabel}}') && template.includes('{{target.description}}'));
  for (const name of ['ui-static-badge--index', 'ui-static-badge--score', 'ui-static-badge--wrap']) assert.ok(template.includes(name));
  const detail = path.resolve(path.dirname(filename), '../admin/components/scoreRecordDetailDialog/scoreRecordDetailDialog');
  const detailStyle = fs.readFileSync(detail + '.wxss', 'utf8');
  assert.match(detailStyle, /\.score-label-box\s*\{[^}]*white-space:\s*pre-wrap;[^}]*overflow-wrap:\s*anywhere/);
  assert.doesNotMatch(detailStyle, /\.score-label-box\s*\{[^}]*(?:background|border)\b/);
  assert.ok(fs.readFileSync(detail + '.wxml', 'utf8').includes('{{question.scoreLabel}}'));
  assert.match(badges, /\.ui-static-badge\s*\{[^}]*box-sizing:\s*border-box;/);
  assert.match(badges, /\.ui-static-badge--wrap\s*\{[^}]*max-width:\s*100%;[^}]*overflow-wrap:\s*anywhere/);
  const phone = styles.split('@media (max-width: 369px)')[1].split('\n}')[0];
  assert.match(phone, /\.question-card\s*\{[^}]*padding-left:\s*max\(4px, var\(--ui-label-gap\)\);\s*padding-right:\s*max\(4px, var\(--ui-label-gap\)\)/);
  assert.match(block('.score-display-indicator'), /padding:[^;]*var\(--score-indicator-inset\)/);
  assert.match(block('.score-display-placeholder'), /text-wrap:\s*balance/);
  assert.match(block('.score-display-value:only-child'), /grid-column:\s*1 \/ -1/);
  assert.match(block('.score-warning'), /justify-content:\s*center/);
  // 两侧留白等宽，让正文自身居中，感叹号在平板上跟随字号。
  assert.match(block('.score-warning'), /grid-template-columns:\s*(minmax\(var\(--ui-type-body\), 1fr\)) auto \1/);
  assert.match(block('.score-warning-icon'), /width:\s*var\(--ui-type-body\);\s*height:\s*var\(--ui-type-body\)/);
  assert.match(block('.unknown-option.ui-choice'), /font-weight:\s*700/);
  assert.match(block('.kb-nav-display'), /box-sizing:\s*border-box/);
  assert.match(block('.score-warning-text'), /text-align:\s*center/);
  assert.match(block('.score-warning-text'), /overflow-wrap:\s*anywhere/);
  assert.match(block('.score-option-grid'), /flex-wrap:\s*wrap/);
  assert.match(block('.score-option-choice.ui-choice'), /max-width:\s*100%/);
  assert.match(block('.question-card .score-description-text'), /font-size:\s*var\(--ui-type-meta\)/);
  assert.match(block('.question-card'), /margin-bottom:\s*calc\(var\(--ui-list-gap\) \+ var\(--ui-inline-gap\)\)/);
  assert.match(block('.summary-value'), /flex-wrap:\s*wrap/);
  assert.match(block('.summary-value .summary-unknown'), /flex:\s*0 0 auto/);
  assert.match(block('.summary-value .summary-unknown'), /max-width:\s*100%/);
  // 五列快捷分值放大后，-9.25 和 11.25 曾被拆成两行。平板也要保留完整分值的最小宽度。
  assert.match(block('.kb-quick-row'), /flex-wrap:\s*wrap/);
  assert.match(block('.kb-quick-grid'), /display:\s*grid/);
  assert.ok(block('.kb-quick-grid').includes('repeat(auto-fit, minmax('));
  assert.ok(block('.kb-quick-grid').includes('var(--quick-score-digits)'));
  assert.match(block('.kb-quick-btn'), /min-width:\s*min-content/);
  assert.match(block('.kb-quick-btn'), /overflow-wrap:\s*break-word/);
  assert.doesNotMatch(styles, /\.kb-quick-btn\s*\{[^}]*min-width:\s*\d/);
  // 窄横屏的安全区不应侵占底行，翻题栏与末行分值都须完整可见。
  const narrow = styles.slice(styles.indexOf('@media (max-width: 519px) and (max-height: 360px)'));
  const keyboard = narrow.slice(narrow.indexOf('.custom-keyboard {'), narrow.indexOf('}'));
  assert.ok(keyboard.includes('calc(74px + env(safe-area-inset-bottom))'));
  assert.ok(keyboard.includes('calc(128rpx + 4px + env(safe-area-inset-bottom))'));
  const shortPanel = styles.slice(styles.indexOf('@media (max-width: 899px) and (max-height: 400px)'));
  assert.ok(shortPanel.includes('.kb-quick-row:last-child'));
  assert.match(shortPanel, /\.kb-quick-btn\s*\{[^}]*min-height:[^}]*height:\s*auto/);
});

test('极矮横屏的按键单独滚动，翻到末题先显示题头，编辑时能看见分数和不了解', () => {
  const styles = fs.readFileSync(filename.replace(/\.js$/, '.wxss'), 'utf8');
  const start = styles.indexOf('@media (min-width: 520px) and (max-width: 899px) and (max-height: 400px)');
  assert.ok(start >= 0);
  const short = styles.slice(start).split('\n}')[0];
  assert.match(short, /\.custom-keyboard\s*\{[^}]*grid-template-columns:[^;]*minmax\(0,\s*1fr\)/);
  assert.match(short, /\.kb-nav-row:only-child\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  assert.match(short, /\.kb-quick-scroll,\s*\.kb-numpad\s*\{[^}]*grid-column:\s*2[^}]*overflow-y:\s*auto/);

  const { page, layout, flush } = setup();
  Object.assign(layout, { width: 640, height: 320, nav: 64, sticky: rect(64, 34),
    keyboard: rect(210, 110, 0, 640), card: rect(140, 420), display: rect(320, 44), unknown: rect(368, 40) });
  page.goToNext();
  page.goToNext();
  assert.equal(page.data.currentQuestionIndex, 2);
  assert.equal(layout.card.top - flush(), layout.sticky.bottom + 8);
  page.focusQuestion({ currentTarget: { dataset: { index: 2, openKeyboard: true } } });
  const delta = flush();
  assert.ok(layout.display.top - delta >= layout.sticky.bottom + 8);
  assert.ok(layout.unknown.bottom - delta <= layout.keyboard.top - 8);
});

test('已结束的历史评分停在页首，旧翻题事件不能带走正在阅读的位置', () => {
  const { page, requests, moves, flush } = setup();
  page.targetId = 'row';
  page._setupStickyObserver = () => {};
  page._schedule = callback => callback();
  page.loadScoreForm();
  const questions = ['0', ''].map((score, i) => ({
    templateId: 't', questionIndex: i + 1, minValue: 0, maxValue: 10, stepValue: 1, startValue: 0, score
  }));
  requests[0].success({ result: { status: 'success', readOnly: true, existingRecord: { id: 'old' }, templateBundle: { questions } } });
  flush();
  assert.equal(page.data.readOnly, true);
  assert.equal(page.data.currentQuestionIndex, 0);
  assert.equal(moves.length, 0);
  page.goToNext();
  page.goToPrevious();
  flush();
  assert.equal(page.data.currentQuestion, null);
  assert.equal(moves.length, 0);
});

test('长题在提交复核或主动收起后翻页优先看到题头，重新展开后再定位到录分区', () => {
  for (const mode of ['unknown', 'conflict', 'manual']) {
    const { page, layout, flush } = setup();
    if (mode === 'manual') page.collapseKeyboard();
    else page.data.submissionReview = mode;
    layout.card = rect(520, 960);
    layout.display = rect(1330, 42);
    layout.unknown = mode === 'manual' ? rect(1380, 42) : null;
    layout.keyboard = rect(620, 47, 0, 375);
    page.goToNext();
    assert.equal(layout.card.top - flush(), 110, mode);
    assert.equal(page.data.keyboardCollapsed, true);
    if (mode === 'manual') {
      page.expandKeyboard();
      assert.equal(layout.unknown.bottom - flush(), 612);
    } else {
      page.goToPrevious();
      assert.equal(layout.card.top - flush(), 110, mode);
    }
  }
});

test('后台恢复只补一次未完成的翻题，手动滑动、已完成的翻题及过期测量不抢位置', () => {
  for (const phase of ['pending', 'manual', 'done', 'touch-after']) {
    const { page, layout, ticks, callbacks, flush, moves } = setup();
    page.goToNext();
    ticks.shift()();
    if (phase === 'manual') page.onQuestionTouchStart();
    if (phase === 'done') flush();
    page.onHide();
    page.onShow();
    if (phase === 'touch-after') page.onQuestionTouchStart();
    layout.card = rect(460, 200);
    flush();
    assert.equal(moves.length, phase === 'pending' || phase === 'done' ? 1 : 0, phase);
    if (phase === 'pending') assert.equal(moves[0].scrollTop, 800);
    page.onHide();
    page.onShow();
    flush();
    assert.ok(moves.length <= 1);
  }
});

test('按键反馈期间退到后台，回来后不会一直亮着上一题的按键', () => {
  const { page } = setup();
  page.flashKey('next');
  page.onHide();
  page.onShow();
  assert.equal(page.data.physicalKeyActive, '');
  assert.equal(page._clearKeyTimer, null);
});

function assertHeadingVisible(layout, delta) {
  const top = Math.max(layout.paneTop ?? layout.nav, layout.nav);
  const stripBottom = layout.sticky ? Math.max(top + layout.sticky.height, layout.sticky.bottom) : top;
  const bottom = layout.keyboard && layout.keyboard.left < layout.card.right ? layout.keyboard.top : layout.height;
  assert.ok(layout.heading.top - delta >= stripBottom + 8,
    `题号上沿 ${layout.heading.top - delta}，吸顶条底部 ${stripBottom}`);
  assert.ok(layout.heading.bottom - delta <= bottom - 1, '题干最后一行应在按键区上方');
}

test('首次打开、修改既有记录和实体键盘连续翻题都从可见的题头开始', () => {
  for (const existingRecord of [null, { id: 'old', revisionNumber: 2 }]) {
    const { page, layout, requests, flush, moves } = setup();
    page.targetId = 'row';
    page._physicalKeyboardEnabled = true;
    page.flashKey = () => {};
    page._setupStickyObserver = () => {};
    page._schedule = callback => callback();
    page.loadScoreForm();
    const questions = ['0', '', '1'].map((score, i) => ({
      templateId: 't', questionIndex: i + 1, minValue: 0, maxValue: 10, stepValue: 1, startValue: 0, score
    }));
    requests[0].success({ result: { status: 'success', existingRecord, templateBundle: { questions } } });
    Object.assign(layout, { card: rect(520, 960), heading: rect(534, 82), display: rect(1330, 42), unknown: null });
    assert.equal(page.data.currentQuestionIndex, 1);
    assertHeadingVisible(layout, flush());
    for (const [key, shiftKey, expected] of [
      ['ArrowDown', false, 2], ['ArrowUp', false, 1], ['Enter', true, 0], ['Enter', false, 1]
    ]) {
      const before = moves.length;
      const dataset = { questionIndex: page.data.currentQuestionIndex, inputSession: page.data.physicalInputSession };
      const event = { currentTarget: { dataset }, detail: { key, shiftKey } };
      page.onPhysicalInputFocus(event);
      page.onPhysicalKeyDown(event);
      assert.equal(page.data.currentQuestionIndex, expected, key);
      assertHeadingVisible(layout, flush());
      assert.equal(moves.length, before + 1);
    }
  }
});

test('原生滚动完成后姓名条多出一行时，恢复完整题头且不覆盖用户手动滚动', () => {
  for (const manual of [false, true]) {
    const { page, layout, ticks, callbacks, moves, flush } = setup();
    page.data.target = { name: 'A' };
    Object.assign(layout, {
      card: rect(380, 850), heading: rect(394, 68), display: rect(1030, 44), unknown: rect(1082, 42)
    });
    page.goToNext();
    ticks.shift()();
    // 首次测量已经完成。原生层回传的实际位置包含新提示和换行后的姓名条。
    Object.assign(layout, {
      sticky: rect(64, 66), anchor: rect(-50, 20), card: rect(372, 850), heading: rect(386, 68)
    });
    callbacks.shift()();
    assert.equal(moves[0].animated, true);
    flush(false);
    assert.equal(moves.length, 1, '滚动动画还在进行时不应按中间位置校正题头');
    if (manual) page.onQuestionTouchStart();
    const delta = flush();
    if (manual) {
      assert.equal(delta, 270);
      assert.equal(page.data.questionScrollTop, 720);
    } else {
      assertHeadingVisible(layout, delta);
      assert.equal(delta, 248);
      assert.equal(moves[1].animated, false, '短距离纠偏不应再次启动整段动画');
      assert.equal(page.data.showStickyTarget, true);
    }
    assert.equal(moves.length, manual ? 1 : 2);
  }
});

test('不了解自动翻题时的延后复核不能抢回新题、用户手势或已离开的页面', () => {
  for (const interrupt of ['next', 'manual', 'hide']) {
    const { page, layout, timers, requests, moves, flush } = setup();
    page.data.questionList[0] = { allowUnknown: true, minValue: 0, startValue: 0, maxValue: 10, score: '' };
    page.syncCurrentQuestion(0);
    Object.assign(layout, { card: rect(360, 860), heading: rect(373, 64), display: rect(1050, 44) });
    page.toggleUnknown({ currentTarget: { dataset: { index: 0 } } });
    assert.equal(page.data.currentQuestionIndex, 1);
    flush(false);
    assert.equal(moves.length, 1);
    assert.equal(moves[0].animated, true);
    assert.ok(Array.from(timers.values()).some(timer => timer.delay > 0), '滚动后应复查题头');
    // 让前一次跳题的延后测量看到足以触发二次位移的遮挡。
    layout.sticky = rect(64, 76);
    if (interrupt === 'manual') page.onQuestionTouchStart();
    else if (interrupt === 'hide') page.onHide();
    else page.goToNext();
    const delta = flush();
    assert.equal(moves.length, interrupt === 'next' ? 2 : 1);
    assert.equal(page.data.currentQuestionIndex, interrupt === 'next' ? 2 : 1);
    if (interrupt === 'next') assertHeadingVisible(layout, delta);
    assert.equal(requests.length, 0);
    assert.equal(timers.size, 0);
  }
});

test('没有姓名条且首次无需移动时，原生布局变化后仍能移出被盖住的首行', () => {
  const { page, layout, ticks, callbacks, flush, moves } = setup();
  Object.assign(layout, { sticky: null, card: rect(72, 900), heading: rect(84, 56),
    display: rect(800, 40), unknown: null });
  page.goToNext();
  ticks.shift()();
  layout.heading = rect(50, 56);
  callbacks.shift()();
  assertHeadingVisible(layout, flush());
  assert.equal(moves.length, 1);
});

test('收起按键后从页尾提交时露出漏填长题的题头，主动展开按键才转到分数和错误提示', async () => {
  const { page, layout, requests, messages, flush } = setup();
  page.data.questionList = ['0', '', '1'].map((score, i) => ({
    templateId: 't', questionIndex: i + 1, minValue: 0, maxValue: 10, stepValue: 1, startValue: 0, score
  }));
  page.syncCurrentQuestion(2);
  page.collapseKeyboard();
  layout.scrollTop = 2400;
  layout.card = rect(-1760, 1300);
  layout.heading = rect(-1744, 66);
  layout.display = rect(-660, 42);
  layout.unknown = rect(-610, 42);
  layout.warning = rect(-560, 42);
  layout.keyboard = rect(615, 52, 0, 375);
  await page.submitScore({ currentTarget: { dataset: { questionIndex: 2 } } });
  assert.equal(requests.length, 0);
  assert.equal(messages.length, 1);
  assert.equal(page.data.currentQuestionIndex, 1);
  assert.equal(page.data.keyboardCollapsed, true);
  assertHeadingVisible(layout, flush());
  assert.ok(page.data.questionList[1].errorText);
  layout.keyboard = rect(390, 277, 0, 375);
  page.expandKeyboard();
  assert.equal(page.data.keyboardCollapsed, false);
  assert.equal(layout.warning.bottom - flush(), 382);
  layout.keyboard = rect(255, 412, 0, 375);
  layout.warning = rect(-560, 50);
  page.scrollToQuestion(1, true);
  const delta = flush();
  assert.ok(layout.display.top - delta >= layout.nav + layout.sticky.height + 1);
  assert.ok(layout.warning.bottom - delta <= layout.keyboard.top - 1);
  layout.keyboard = rect(390, 277, 0, 375);
  layout.warning = rect(-560, 400);
  page.scrollToQuestion(1, true);
  assert.equal(layout.unknown.bottom - flush(), 382);
});

for (const mode of ['提交按钮', '实体回车', '原生确认', '不了解超限', '离散题漏答', '只遮第一行']) {
  test(`${mode}校验失败时，首个问题的题号、题干和满分必须同时可见`, async () => {
    const { page, layout, requests, messages, moves, flush } = setup();
    const physical = mode === '实体回车' || mode === '原生确认';
    const unknown = mode === '不了解超限';
    const discrete = mode === '离散题漏答';
    page.data.questionList = ['0', '', '1'].map((score, index) => ({
      templateId: 't', templateName: 'T', questionIndex: index + 1, minValue: 0, maxValue: 10, stepValue: 1,
      startValue: 0, score, isDiscrete: index === 1 && discrete, allowUnknown: true, isUnknown: index === 1 && unknown,
      templateUnknownRatioRules: unknown ? [{ scopeType: 'record', maxPercent: 20 }] : []
    }));
    page._physicalKeyboardEnabled = physical;
    page.flashKey = () => {};
    page.syncCurrentQuestion(2);
    Object.assign(layout, {
      scrollTop: 1800, sticky: rect(64, 62), card: rect(-1100, 960), heading: rect(-1085, 77),
      display: rect(-332, 40), unknown: rect(-282, 44), warning: unknown ? null : rect(-224, 64)
    });
    if (discrete) layout.keyboard = rect(615, 52, 0, 375);
    if (mode === '只遮第一行') {
      // 分数框、不了解、提示均已可见，但首行在姓名条下方，提交不能沿用编辑定位。
      Object.assign(layout, { card: rect(91, 285), heading: rect(105, 65),
        display: rect(214, 40), unknown: rect(262, 42), warning: rect(310, 46) });
    }
    const event = { currentTarget: { dataset: { questionIndex: 2, inputSession: page.data.physicalInputSession } },
      detail: { key: 'Enter', keyCode: 13 } };
    if (physical) {
      page.onPhysicalInputFocus(event);
      if (mode === '实体回车') page.onPhysicalKeyDown(event);
      else page.onPhysicalConfirm(event);
    } else await page.submitScore(event);
    assert.equal(requests.length, 0);
    assert.equal(messages.length, 1);
    assert.equal(page.data.currentQuestionIndex, 1);
    assert.equal(page.data.keyboardCollapsed, discrete);
    assertHeadingVisible(layout, flush());
    assert.equal(moves.length, 1);
    assert.equal(moves[0].animated, true);
    if (unknown) assert.ok(!page.data.questionList[1].errorText, '仅超过不了解比例，题目本身仍是有效答案');
    else assert.ok(page.data.questionList[1].errorText);
  });
}

test('加载失败时连点重试只读取一次，迟到的点击不能清空已经输入的分数', () => {
  const { page, requests } = setup();
  page.targetId = 'row';
  page._setupStickyObserver = () => {};
  page._schedule = () => {};
  page.loadScoreForm();
  requests[0].fail();
  assert.equal(page.data.loadFailed, true);
  page.retryLoadScoreForm();
  page.retryLoadScoreForm();
  const result = { status: 'success', templateBundle: { questions: [{
    templateId: 't', questionIndex: 1, minValue: 0, maxValue: 10, stepValue: 1, startValue: 0, score: ''
  }] } };
  requests[1].success({ result });
  page.updateQuestion(0, { score: '7', touched: true });
  assert.equal(page.data.questionList[0].score, '7');
  page.retryLoadScoreForm();
  for (const late of requests.slice(2)) late.success({ result });
  assert.equal(page.data.questionList[0].score, '7');
  assert.equal(requests.length, 2);
});

test('长题撤销不了解后退格与键入时，错误提示跟随分值显示，连续同错不抢滚动', () => {
  const { page, layout, ticks, moves, flush } = setup();
  const tap = dataset => ({ currentTarget: { dataset } });
  page.flashKey = () => {};
  page.data.keyboardMode = 'numpad';
  page.data.questionList = ['0.75', '-0.25', '0.75'].map((score, i) => ({
    templateId: 't', questionIndex: i + 1, minValue: -10.25, maxValue: 11.75,
    stepValue: 1, startValue: -10.25, allowUnknown: true, score
  }));
  page.syncCurrentQuestion(1);
  layout.card = rect(-600, 1060);
  layout.display = rect(257, 48);
  layout.unknown = rect(313, 48);
  layout.warning = null;
  for (let i = 0; i < 6; i++) {
    page.toggleUnknown(tap({index: 1}));
    const check = page.validateAnswers();
    assert.equal(check.ok, true);
    assert.equal(check.answers[1].isUnknown, i % 2 === 0);
    assert.equal(check.answers[1].score, i % 2 === 0 ? 0 : -0.25);
    if (i % 2 === 1) flush();
  }
  assert.equal(moves.length, 0);
  layout.warning = rect(368, 56);
  page.onKeyboardBackspace(tap({questionIndex: 1}));
  assert.equal(page.data.currentQuestion.score, '-0.2');
  assert.ok(page.data.currentQuestion.errorText);
  assert.equal(page.validateAnswers().firstInvalidIndex, 1);
  assert.equal(layout.warning.bottom - flush(), 369);
  page.onKeyboardTap(tap({questionIndex: 1, key: '6'}));
  assert.equal(ticks.length, 0);
  page.onKeyboardBackspace(tap({questionIndex: 1}));
  page.onKeyboardTap(tap({questionIndex: 1, key: '5'}));
  assert.equal(page.validateAnswers().answers[1].score, -0.25);
  assert.equal(ticks.length, 0);
  page.processPhysicalChar('1');
  assert.ok(ticks.length);
  page.goToNext(tap({questionIndex: 1}));
  layout.card = rect(189.5, 100);
  layout.display = rect(200, 36);
  layout.unknown = rect(244, 36);
  layout.warning = null;
  flush();
  assert.equal(page.data.currentQuestionIndex, 2);
  assert.equal(moves.length, 2);
  assert.equal(layout.card.top - (moves[1].scrollTop - layout.scrollTop), 110);
});

test('撤销不了解后立即收起，用新视口补测提示，手动滑动优先', () => {
  for (const manual of [false, true]) {
    const { page, layout, ticks, callbacks, moves, flush } = setup();
    page.data.questionList[0] = {
      templateId: 't', questionIndex: 1, minValue: 0, maxValue: 10,
      stepValue: 1, startValue: 0, allowUnknown: true, isUnknown: true, score: ''
    };
    page.syncCurrentQuestion(0);
    layout.card = rect(-350, 740);
    layout.display = rect(171, 57);
    layout.unknown = rect(232, 40);
    layout.warning = rect(286, 62);
    layout.keyboard = rect(280, 110);
    page.toggleUnknown({ currentTarget: { dataset: { index: 0 } } });
    assert.ok(page.data.currentQuestion.errorText);
    ticks.shift()();
    if (manual) page.onQuestionTouchStart();
    page.collapseKeyboard();
    assert.equal(page.data.keyboardCollapsed, true);
    layout.keyboard = rect(325, 65);
    callbacks.shift()();
    assert.equal(moves.length, 0);
    assert.equal(flush(), manual ? 0 : 31);
    assert.equal(moves.length, manual ? 0 : 1);
  }
});
