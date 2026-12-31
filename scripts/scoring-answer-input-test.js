'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const test = require('node:test');
const applyScoreData = require('./lib/applyScoreData');
const { walkElements } = require('./lib/wxmlElements');

const source = path.resolve(__dirname, '../miniprogram/subpackages/scoring/pages/score/score.js');
const requireScore = createRequire(source);
const { createScoreSignature } = requireScore('./scoreDraftGuard');
const tap = dataset => ({ currentTarget: { dataset } });
const physical = (page, detail = {}, questionIndex = page.data.currentQuestionIndex) => ({
  ...tap({ questionIndex, inputSession: page.data.physicalInputSession }), detail
});
const input = (page, value) => physical(page, { value });

function setup(physicalEnabled = true) {
  const requests = [], navigation = [], redirects = [], messages = [];
  const session = { changed: false, consume() { return this; }, invalidateRequests() {}, isCurrent() { return !this.changed; } };
  let page;
  vm.runInNewContext(fs.readFileSync(source, 'utf8'), {
    Page(definition) { page = definition; },
    wx: { navigateBack(options) { navigation.push(options); }, redirectTo(options) { redirects.push(options); }, nextTick(fn) { fn(); } },
    require(id) {
      if (id.endsWith('/api')) return { callFunction(options) { requests.push(options); }, showShortToast() {} };
      if (id.endsWith('/orgSession')) return session;
      if (id.endsWith('/appToast')) return { showToast(options) { messages.push(options); }, showModal(options) { messages.push(options); } };
      return requireScore(id);
    }
  }, { filename: source });
  page.setData = patch => applyScoreData(page.data, patch);
  page.selectComponent = () => null;
  page.scrollToQuestion = () => {};
  page.flashKey = () => {};
  page._physicalKeyboardEnabled = physicalEnabled;
  page._pageActive = true;
  page._activeOrgSnapshot = {};
  page.activityId = 'act';
  page.targetId = 'target';
  page.templateConfigSignature = 'signature';
  const questionList = ['8', '10', '5'].map((score, index) => ({
    templateId: 't', index: index + 1, id: 'q' + index, minValue: 0, maxValue: 100, startValue: 0, stepValue: 0.5,
    score, isUnknown: false, allowUnknown: true, quickScores: ['0', '5', '10'],
    scoreOptions: index === 2 ? [0, 5, 10] : [], isDiscrete: index === 2
  }));
  Object.assign(page.data, { loading: false, questionList, target: { assignmentId: 'target' }, scorer: { assignmentId: 'scorer' } });
  page._scoreBaselineSignature = createScoreSignature(questionList);
  page.syncCurrentQuestion(0);
  if (physicalEnabled) page.onPhysicalInputFocus(physical(page));
  return { page, requests, navigation, redirects, messages, session };
}

function confirmed(payload) {
  return {
    status: 'success',
    existingRecord: {
      id: payload.existingRecordId || 'record',
      revisionNumber: payload.existingRecordRevision + 1,
      templateConfigSignature: payload.templateConfigSignature
    },
    currentActivity: { id: payload.activityId },
    rule: { templateConfigSignature: payload.templateConfigSignature },
    scorer: { assignmentId: payload.scorerAssignmentId },
    target: { assignmentId: payload.targetId },
    templateBundle: {
      questions: payload.answers.map(a => ({
        templateId: 't', questionIndex: a.questionIndex, globalQuestionIndex: a.questionIndex,
        score: String(a.score), isUnknown: a.isUnknown
      }))
    }
  };
}

test('连续录分只更新当前题和同一模板末行，跨模板汇总与草稿仍保持一致', () => {
  const { page } = setup(false);
  const base = page.data.questionList[0];
  const questions = Array.from({ length: 100 }, (_, i) => ({
    ...base, id: 'q' + i, index: i + 1, templateId: i < 50 ? 'first' : 'second',
    score: '5', scoreLabel: '示例'.repeat(120)
  }));
  page.data.questionList = questions;
  page._scoreBaselineSignature = createScoreSignature(questions);
  page.updateQuestion(0, { score: '6' });
  const changes = [];
  page.setData = patch => {
    assert.ok(!Object.hasOwn(patch, 'questionList'));
    changes.push(...Object.keys(patch).filter(key => key.startsWith('questionList[')));
    applyScoreData(page.data, patch);
  };
  page.updateQuestion(0, { score: '5' });
  assert.deepEqual(changes.splice(0), ['questionList[0]', 'questionList[49]']);
  assert.equal(page.data.questionList[49].templateFooterScore, 250);
  assert.equal(page.data.pageTotalScore, 500);
  assert.equal(page.data.scoreDraftDirty, false);
  page.updateQuestion(99, { score: '' });
  assert.deepEqual(changes.splice(0), ['questionList[99]']);
  assert.equal(page.data.questionList[99].templateFooterScore, null);
  assert.equal(page.data.pageTotalScore, null);
  assert.equal(page.data.pageTotalMax, 10000);
  page.updateQuestion(99, { isUnknown: true });
  assert.equal(page.data.questionList[99].templateFooterMax, 4900);
  assert.equal(page.data.pageTotalMax, 9900);
  assert.equal(page.data.pageTotalScore, 495);
  assert.equal(page.data.scoreDraftDirty, true);
});

test('提交保留全部答案，已填题不重发，漏填只更新变化字段并定位首个错误', async () => {
  const { page, requests } = setup(false);
  for (const [index, item] of page.data.questionList.entries()) {
    page.updateQuestion(index, { score: item.score, touched: true });
  }
  const changes = [];
  page.setData = patch => {
    changes.push(...Object.keys(patch).filter(key => key.startsWith('questionList')));
    applyScoreData(page.data, patch);
  };
  assert.equal(page.validateAnswers().ok, true);
  assert.deepEqual(changes, []);

  const second = page.data.questionList[1];
  Object.assign(second, { score: '', touched: false });
  await page.submitScore();
  assert.equal(requests.length, 0);
  assert.equal(page.data.currentQuestionIndex, 1);
  assert.ok(second.errorText);
  assert.equal(second.touched, true);
  assert.equal(page.data.questionList[2].templateFooterScore, null);
  assert.ok(changes.includes('questionList[1].errorText'));
  assert.ok(changes.includes('questionList[1].touched'));
  assert.ok(changes.every(key => key.startsWith('questionList[1].') || key.startsWith('questionList[2].templateFooter')));
  changes.length = 0;
  await page.submitScore();
  assert.equal(requests.length, 0);
  assert.deepEqual(changes, []);

  page.updateQuestion(1, { score: '0', touched: true });
  assert.equal(page.data.questionList[1].errorText, '');
  assert.equal(page.data.questionList[2].templateFooterScore, 13);
  changes.length = 0;
  await page.submitScore();
  assert.deepEqual(changes, []);
  assert.equal(requests.length, 1);
  assert.deepEqual(Array.from(requests[0].data.answers, row => [row.questionIndex, row.score, row.isUnknown]),
    [[1, 8, false], [2, 0, false], [3, 5, false]]);
});

test('选择不了解自动前进一题，返回再取消时恢复旧分并停在原题', () => {
  const { page } = setup();
  page.toggleUnknown(tap({ index: 0 }));
  assert.equal(page.data.currentQuestionIndex, 1);
  assert.equal(page.data.scoreDraftDirty, true);
  assert.equal(page.data.physicalInputValue, '10');
  assert.equal(page._physicalBuffer, '10');
  assert.equal(page.validateAnswers().answers[0].isUnknown, true);
  page.goToPrevious();
  assert.equal(page.data.currentQuestion.isUnknown, true);
  assert.equal(page.data.physicalInputValue, '');
  assert.equal(page._physicalBuffer, '');
  page.toggleUnknown(tap({ index: 0 }));
  assert.equal(page.data.currentQuestionIndex, 0);
  assert.equal(page.data.currentQuestion.score, '8');
  assert.equal(page.data.physicalInputValue, '8');
  assert.equal(page._physicalBuffer, '8');
  assert.equal(page.data.scoreDraftDirty, false);
});

test('连点渲染中的不了解只执行一次，重放旧取消事件也不会重新选中或再次跳题', () => {
  const { page, requests } = setup(false);
  let control;
  walkElements(fs.readFileSync(source.replace(/\.js$/, '.wxml'), 'utf8'), node => {
    if (node.attrs.catchtap === 'toggleUnknown') control = node.attrs;
  });
  const event = index => {
    const row = { index, item: page.data.questionList[index] };
    const read = key => vm.runInNewContext(control[key].slice(2, -2), row);
    return tap({ index: read('data-index'), wasUnknown: read('data-was-unknown') });
  };
  const select = event(0);
  page.toggleUnknown(select);
  page.toggleUnknown(select);
  assert.equal(page.data.questionList[0].isUnknown, true);
  assert.equal(page.data.currentQuestionIndex, 1);
  const cancel = event(0);
  page.toggleUnknown(cancel);
  page.toggleUnknown(cancel);
  assert.equal(page.data.questionList[0].isUnknown, false);
  assert.equal(page.data.currentQuestionIndex, 0);
  assert.equal(page.data.questionList[0].score, '8');
  assert.equal(requests.length, 0);
});

test('手动收起时自动进入下一题仍保持收起，直接取消上题的不了解时停在取消题', () => {
  const { page } = setup();
  page.collapseKeyboard();
  for (const [index, expected] of [[0, 1], [0, 0], [1, 2], [1, 1]]) {
    page.toggleUnknown(tap({ index }));
    assert.equal(page.data.currentQuestionIndex, expected);
    if (expected === 2) assert.equal(page.data.currentQuestion.isDiscrete, true);
    else assert.equal(page.data.currentQuestion, null);
    assert.equal(page.data.keyboardCollapsed, true);
    assert.equal(page.data.physicalInputFocus, false);
  }
  page.expandKeyboard();
  assert.equal(page.data.currentQuestion.score, '10');
  assert.equal(page.data.scoreDraftDirty, false);
});

test('不了解可连续跨模板前进，末题不循环、不自动提交，取消末题恢复原来的零分', () => {
  const { page, requests, navigation } = setup(false);
  page.data.questionList[2].templateId = 'second';
  page.data.questionList[2].score = '0';
  const mark = index => page.toggleUnknown(tap({ index }));
  mark(0);
  assert.equal(page.data.currentQuestionIndex, 1);
  mark(1);
  assert.equal(page.data.currentQuestionIndex, 2);
  assert.equal(page.data.currentQuestion.isDiscrete, true);
  mark(2);
  assert.equal(page.data.currentQuestionIndex, 2);
  assert.equal(page.data.pageAllUnknown, true);
  assert.ok(page.validateAnswers().answers.every(answer => answer.isUnknown && answer.score === 0));
  mark(2);
  assert.equal(page.data.currentQuestionIndex, 2);
  assert.equal(page.data.pageAllUnknown, false);
  assert.equal(page.data.currentQuestion.isUnknown, false);
  assert.equal(page.data.currentQuestion.score, '0');
  assert.equal(page.data.submitting, false);
  assert.equal(requests.length, 0);
  assert.equal(navigation.length, 0);
});

test('手动收起跨题保留，选择题自动收起与手动收起独立，只有分数框和展开键重开', () => {
  const { page } = setup();
  page.collapseKeyboard();
  page.toggleUnknown(tap({index:0}));
  assert.equal(page.data.currentQuestionIndex, 1);
  page.goToNext();
  assert.equal(page.data.currentQuestion.isDiscrete,true);
  page.onDiscreteScoreTap(tap({index:2,value:0}));
  page.goToPrevious();
  page.focusQuestion(tap({index:0}));
  page.toggleUnknown(tap({index:0}));
  assert.equal(page.data.keyboardCollapsed,true);
  assert.equal(page.data.currentQuestion,null);
  assert.equal(page.data.physicalInputFocus,false);
  page.focusQuestion(tap({index:1,openKeyboard:true}));
  assert.equal(page.data.currentQuestionIndex,1);
  assert.equal(page.data.keyboardCollapsed,false);
  page.goToNext();
  assert.equal(page.data.keyboardCollapsed,true);
  page.goToPrevious();
  assert.equal(page.data.keyboardCollapsed,false);
  page.collapseKeyboard();
  page.goToPrevious();
  page.expandKeyboard();
  assert.equal(page.data.currentQuestionIndex,0);
  assert.equal(page.data.keyboardCollapsed,false);
});

test('实体键盘失焦、收起或切到后台后迟到确认不翻题、不提交，恢复焦点后可以正常操作', () => {
  const {page,requests}=setup();
  const event=index=>physical(page, {}, index);
  page.onPhysicalInputBlur(event(0));
  page._ensureInputFocus();
  page.onPhysicalConfirm(event(0));
  page.onPhysicalKeyDown({...event(0),detail:{key:'ArrowDown'}});
  assert.equal(page.data.currentQuestionIndex,0);
  page.onPhysicalInputFocus(event(0));
  page.onPhysicalConfirm(event(0));
  assert.equal(page.data.currentQuestionIndex,1);
  page.onPhysicalConfirm(event(0));
  assert.equal(page.data.currentQuestionIndex,1);
  page.collapseKeyboard();
  page.onPhysicalConfirm(event(1));
  assert.equal(page.data.currentQuestionIndex,1);
  page.expandKeyboard();
  page.onHide();
  page.onPhysicalConfirm(event(1));
  assert.equal(page.data.currentQuestionIndex,1);
  page.onShow();
  page.onPhysicalInputFocus(event(1));
  page.onPhysicalKeyDown({...event(1),detail:{key:'ArrowUp'}});
  assert.equal(page.data.currentQuestionIndex,0);
  page.onPhysicalKeyDown({...event(0),detail:{key:'Enter'}});
  page.onPhysicalConfirm(event(1));
  assert.equal(page.data.currentQuestionIndex,1);
  assert.equal(requests.length,0);
  const last=setup();
  last.page.data.questionList.pop();
  last.page.syncCurrentQuestion(1);
  last.page.collapseKeyboard();
  last.page.onPhysicalConfirm(physical(last.page));
  assert.equal(last.requests.length,0);
  last.page.expandKeyboard();
  last.page.onPhysicalInputFocus(physical(last.page));
  last.page.onPhysicalConfirm(physical(last.page));
  assert.equal(last.requests.length,1);
  assert.equal(last.requests[0].name,'submitScoreRecord');
});

test('标记不了解后原输入、退格和确认均失效，新输入可连续替换分数', () => {
  const { page, requests } = setup();
  const old = input(page, '89');
  const oldBackspace = physical(page, { key: 'Backspace' });
  page.toggleUnknown(tap({ index: 0 }));
  assert.equal(page.data.currentQuestionIndex, 1);
  page.goToPrevious();
  page.onPhysicalInputFocus(physical(page));
  page.onPhysicalInput(old);
  page.onPhysicalKeyDown(oldBackspace);
  page.onPhysicalConfirm(old);
  assert.equal(page.data.currentQuestionIndex, 0);
  assert.equal(page.validateAnswers().answers[0].isUnknown, true);
  assert.equal(page.data.currentQuestion.score, '8');
  assert.equal(requests.length, 0);
  const active = input(page, '5');
  page.onPhysicalInput(active);
  page.onPhysicalInput({ ...active, detail: { value: '5.5' } });
  assert.equal(page.validateAnswers().answers[0].score, 5.5);
  assert.equal(page.data.currentQuestion.isUnknown, false);
});

test('切题、回到原题和重开后，原控件的失焦与清空事件不能影响新控件', async () => {
  const { page, requests } = setup();
  const old = input(page, '');
  page.goToNext();
  const second = input(page, '15');
  page.onPhysicalInputFocus(second);
  page.onPhysicalInputBlur(old);
  page.onPhysicalInput(second);
  assert.equal(page.data.currentQuestion.score, '15');
  page.goToPrevious();
  page.onPhysicalInputFocus(physical(page));
  page.onPhysicalInput(old);
  assert.equal(page.data.currentQuestion.score, '8');
  const beforeCollapse = input(page, '89');
  page.collapseKeyboard();
  page.expandKeyboard();
  page.onPhysicalInputFocus(physical(page));
  page.onPhysicalInput(beforeCollapse);
  await page.submitScore();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].data.answers[0].score, 8);
  assert.equal(requests[0].data.answers[1].score, 15);
});

test('失焦回调不得让旧控件抢回输入，隐藏输入框按编辑编号重新挂载', () => {
  const { page } = setup();
  const callbacks = [];
  page.setData = (patch, done) => {
    applyScoreData(page.data, patch);
    if (done) callbacks.push(done);
  };
  const old = input(page, '89');
  page.onPhysicalInputBlur(old);
  callbacks.shift()();
  page.onPhysicalInputFocus(old);
  page.onPhysicalInput(input(page, '2'));
  assert.equal(page.data.currentQuestion.score, '8');
  page.onPhysicalInputFocus(physical(page));
  page.onPhysicalInput(old);
  assert.equal(page.data.currentQuestion.score, '8');
  page.onPhysicalInput(input(page, '4'));
  assert.equal(page.data.currentQuestion.score, '4');
  page.onPhysicalInputBlur(physical(page));
  page.goToNext();
  page.onPhysicalInputFocus(physical(page));
  page.onPhysicalInputBlur(physical(page));
  callbacks.shift()();
  assert.equal(page.data.physicalInputFocus, false);
  callbacks.shift()();
  assert.equal(page.data.physicalInputFocus, true);
  const wxml = fs.readFileSync(path.join(path.dirname(source), 'score.wxml'), 'utf8');
  const start = wxml.indexOf('<input');
  const capture = wxml.slice(start, wxml.indexOf('/>', start));
  for (const attr of ['wx:for="{{[physicalInputSession]}}"', 'wx:for-item="inputSession"', 'wx:key="*this"',
    'data-input-session="{{inputSession}}"', 'data-question-index="{{currentQuestionIndex}}"',
    'bindinput="onPhysicalInput"', 'bindblur="onPhysicalInputBlur"']) assert.ok(capture.includes(attr), attr);
});

test('快捷分值按渲染时的题号写入，防旧事件覆盖下一题且不阻塞正常连续录分', () => {
  const {page}=setup(false);
  const choose=(questionIndex,value)=>page.onQuickScoreTap(tap({questionIndex,value}));
  page.toggleUnknown(tap({index:0}));
  choose(0,0);
  choose(0,0);
  assert.equal(page.data.currentQuestionIndex,1);
  assert.equal(page.data.questionList[1].score,'10');
  page.collapseKeyboard();
  choose(1,5);
  assert.equal(page.data.currentQuestionIndex,1);
  page.expandKeyboard();
  choose(1,5);
  assert.equal(page.data.currentQuestionIndex,2);
  assert.equal(page.data.questionList[1].score,'5');
  const wxml=fs.readFileSync(path.join(path.dirname(source),'score.wxml'),'utf8');
  assert.ok(wxml.includes('data-question-index="{{currentQuestionIndex}}"\n          data-value="{{qs}}"'.replaceAll('\n',wxml.includes('\r\n')?'\r\n':'\n')));
  assert.ok(wxml.includes('data-open-keyboard="{{true}}" catchtap="focusQuestion"'));
  assert.ok(wxml.includes('bindfocus="onPhysicalInputFocus"'));
});

test('numeric keys and decimal input replace the hidden score and preserve subsequent digits', () => {
  const { page } = setup(false);
  page.toggleKeyboardMode();
  page.toggleUnknown(tap({ index: 0 }));
  page.goToPrevious();
  page.onKeyboardTap(tap({ questionIndex: 0, key: '5' }));
  assert.equal(page.data.currentQuestion.score, '5');
  assert.equal(page.data.currentQuestion.isUnknown, false);
  page.onKeyboardTap(tap({ questionIndex: 0, key: 0 }));
  assert.equal(page.data.currentQuestion.score, '50');
  page.toggleUnknown(tap({ index: 0 }));
  page.goToPrevious();
  page.onKeyboardTap(tap({ questionIndex: 0, key: '.' }));
  page.onKeyboardTap(tap({ questionIndex: 0, key: '5' }));
  assert.equal(page.data.currentQuestion.score, '0.5');
  assert.equal(page.validateAnswers().answers[0].score, 0.5);
});

test('负分题键入负号和小数点保留负号，切题和取消不了解后仍提交相同分值', () => {
  const lines = fs.readFileSync(path.join(path.dirname(source), 'score.wxml'), 'utf8').split('\n');
  const minus = lines.find(line => line.includes('data-key="-"'));
  assert.ok(minus.includes('wx:if="{{currentQuestion.minValue < 0 && currentQuestion.startValue < 0}}"'));
  assert.ok(minus.includes('bindtap="onKeyboardTap"'));
  assert.ok(minus.includes('aria-label="{{scoringExtension.scoreKeyboard.toggleSign}}"'));
  assert.ok(minus.includes('{{scoringExtension.scoreKeyboard.signKey}}'));
  for (const physicalEnabled of [false, true]) {
    const { page } = setup(physicalEnabled);
    Object.assign(page.data.questionList[0], { score: '', minValue: -10, startValue: -10, maxValue: 10, stepValue: 0.25 });
    page.syncCurrentQuestion(0);
    if (physicalEnabled) {
      page.onPhysicalInputFocus(physical(page));
      page.onPhysicalInput(input(page, '-.5'));
    } else {
      page.toggleKeyboardMode();
      const key = value => page.onKeyboardTap(tap({ questionIndex: 0, key: value }));
      key('-');
      key('.');
      key('5');
      assert.equal(page.data.currentQuestion.score, '-0.5');
      key('-');
      assert.equal(page.data.currentQuestion.score, '0.5');
      key('-');
    }
    assert.equal(page.data.currentQuestion.score, '-0.5');
    for (let i = 0; i < 2; i++) {
      page.toggleUnknown(tap({ index: 0 }));
      assert.equal(page.validateAnswers().answers[0].isUnknown, true);
      page.toggleUnknown(tap({ index: 0 }));
    }
    page.goToNext(tap({ questionIndex: 0 }));
    assert.equal(page.data.currentQuestionIndex, 1);
    page.goToPrevious(tap({ questionIndex: 1 }));
    assert.equal(page.data.currentQuestionIndex, 0);
    assert.equal(page.validateAnswers().answers[0].score, -0.5);
  }
});

test('数字与退格只操作按下时的题目，快速输入、实体清空和跨题直接点选仍有效', () => {
  const { page } = setup();
  const key = (questionIndex, value) => page.onKeyboardTap(tap({ questionIndex, key:value }));
  page.toggleKeyboardMode(tap({questionIndex:0, mode:'quick'}));
  page.toggleUnknown(tap({ index:0 }));
  page.goToPrevious();
  for (const digit of ['2','2','.','5']) key(0, digit);
  assert.equal(page.data.currentQuestion.score, '22.5');
  page.goToNext(tap({ questionIndex:0 }));
  key(0, '4');
  assert.equal(page.data.currentQuestion.score, '10');
  page.onKeyboardBackspace(tap({ questionIndex:0 }));
  assert.equal(page.data.currentQuestion.score, '10');
  page.onPhysicalInput(physical(page, { value: '' }, 0));
  assert.equal(page.data.currentQuestion.score, '10');
  page.onKeyboardBackspace(tap({ questionIndex:1 }));
  assert.equal(page.data.currentQuestion.score, '1');
  page.onPhysicalInput(input(page, ''));
  assert.equal(page.data.currentQuestion.score, '');
  key(1, '7');
  page.onDiscreteScoreTap(tap({ index:2, value:0 }));
  assert.equal(page.data.currentQuestionIndex, 2);
  assert.equal(page.data.currentQuestion.score, '0');
  page.toggleUnknown(tap({ index:0 }));
  page.toggleUnknown(tap({ index:0 }));
  assert.equal(page.data.currentQuestion.score, '22.5');
  assert.equal(page.data.questionList[1].score, '7');
});

test('切换输入面板、收起或离页后不接收旧数字和退格', () => {
  const { page } = setup(false);
  const old = tap({ questionIndex:0, key:'9' });
  page.toggleKeyboardMode(tap({ questionIndex:0, mode:'quick' }));
  page.collapseKeyboard(tap({ questionIndex:0 }));
  page.onKeyboardTap(old);
  assert.equal(page.data.questionList[0].score, '8');
  page.onKeyboardBackspace(old);
  assert.equal(page.data.questionList[0].score, '8');
  page.expandKeyboard(tap({ questionIndex:0 }));
  page.toggleKeyboardMode(tap({ questionIndex:0, mode:'numpad' }));
  page.onKeyboardTap(old);
  assert.equal(page.data.currentQuestion.score, '8');
  page.toggleKeyboardMode(tap({ questionIndex:0, mode:'quick' }));
  page.onHide();
  page.onKeyboardBackspace(old);
  page.goToNext(old);
  assert.equal(page.data.questionList[0].score, '8');
  assert.equal(page.data.currentQuestionIndex, 0);
});

test('连续翻题以渲染时题号为准，旧题控制栏不能收起、切键盘或提交新题', async () => {
  const { page, requests } = setup(false);
  const event = questionIndex => tap({ questionIndex });
  page.goToNext(event(0));
  page.goToNext(event(0));
  assert.equal(page.data.currentQuestionIndex, 1);
  page.toggleKeyboardMode(tap({questionIndex:0,mode:'quick'}));
  page.collapseKeyboard(event(0));
  assert.equal(page.data.keyboardMode, 'quick');
  assert.equal(page.data.keyboardCollapsed, false);
  await page.submitScore(event(0));
  assert.equal(requests.length, 0);
  page.goToNext(event(1));
  page.goToNext(event(2));
  assert.equal(page.data.currentQuestionIndex, 2);
  assert.equal(requests.length, 0);
  page.goToPrevious(event(2));
  page.goToPrevious(event(2));
  assert.equal(page.data.currentQuestionIndex, 1);
  await page.submitScore(event(1));
  assert.equal(requests.length, 1);
});

test('旧题退格不清空相邻题，切题后旧提交无效，长按回车不会翻到末题后误提交', async () => {
  const { page, requests } = setup();
  page.data.questionList.pop();
  page.toggleKeyboardMode(tap({questionIndex:0,mode:'quick'}));
  const enter = (questionIndex, repeat) => page.onPhysicalKeyDown(physical(page, { key:'Enter', repeat }, questionIndex));
  enter(0, false);
  assert.equal(page.data.currentQuestionIndex, 1);
  enter(1, true);
  assert.equal(requests.length, 0);
  await page.submitScore(tap({ questionIndex:0 }));
  assert.equal(requests.length, 0);
  page.onKeyboardBackspace(tap({ questionIndex:0 }));
  assert.equal(page.data.currentQuestion.score, '10');
  enter(1, false);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].data.answers[1].score, 10);
});

test('按原题号回放旧退格不改变新题，实际按下第二题的退格可以清空', () => {
  const { page } = setup(false);
  page.toggleKeyboardMode(tap({questionIndex:0, mode:'quick'}));
  page.goToNext(tap({ questionIndex:0 }));
  page.onKeyboardBackspace(tap({ questionIndex:0 }));
  assert.equal(page.data.currentQuestion.score, '10');
  page.onKeyboardBackspace(tap({ questionIndex:1 }));
  page.onKeyboardBackspace(tap({ questionIndex:1 }));
  assert.equal(page.data.currentQuestion.score, '');
});

test('提交只认当前题的操作，后台迟到的题卡事件不改分', async () => {
  const { page, requests } = setup(false);
  page.goToNext(tap({ questionIndex:0 }));
  await page.submitScore(tap({ questionIndex:0 }));
  assert.equal(requests.length, 0);
  page.onHide();
  page.toggleUnknown(tap({ index:0 }));
  page.onDiscreteScoreTap(tap({ index:2, value:0 }));
  assert.equal(page.data.currentQuestionIndex, 1);
  assert.equal(page.data.questionList[0].isUnknown, false);
  assert.equal(page.data.questionList[2].score, '5');
});

test('评分键盘实际绑定的每个按键都带有当前题号', () => {
  const lines = fs.readFileSync(path.join(path.dirname(source), 'score.wxml'), 'utf8').split('\n');
  for (const [method, count] of Object.entries({
    onKeyboardTap:12, onKeyboardBackspace:1, goToNext:1, goToPrevious:1,
    toggleKeyboardMode:1, collapseKeyboard:1, expandKeyboard:1, submitScore:3
  })) {
    const matched = lines.filter(line => line.includes('tap="' + method + '"'));
    assert.equal(matched.length, count);
    for (const line of matched) assert.ok(line.includes('data-question-index="{{currentQuestionIndex}}"'), method);
  }
});

test('physical input and both backspace paths cannot restore part of a hidden multi-digit value', () => {
  const { page } = setup();
  function markAndReturn() {
    page.toggleUnknown(tap({ index: 1 }));
    assert.equal(page.data.currentQuestionIndex, 2);
    page.goToPrevious();
    page.onPhysicalInputFocus(physical(page));
  }
  markAndReturn();
  page.onKeyboardBackspace();
  assert.equal(page.data.currentQuestion.score, '');
  assert.equal(page.data.currentQuestion.isUnknown, false);
  assert.equal(page.validateAnswers().firstInvalidIndex, 1);
  page.onPhysicalInput(input(page, '15'));
  markAndReturn();
  page.onPhysicalKeyDown(physical(page, { keyCode: 8, key: 'Backspace' }));
  assert.equal(page.data.currentQuestion.score, '');
  assert.equal(page._physicalBuffer, '');
  page.onPhysicalInput(input(page, '23'));
  markAndReturn();
  page.onPhysicalInput(input(page, 'x'));
  assert.equal(page.data.currentQuestion.isUnknown, true);
  page.onPhysicalInput(input(page, '5'));
  assert.equal(page.data.currentQuestion.score, '5');
  assert.equal(page.data.currentQuestion.isUnknown, false);
  page.onPhysicalInput(input(page, '5.5'));
  assert.equal(page.data.currentQuestion.score, '5.5');
  assert.equal(page.data.physicalInputValue, '5.5');
  page.onPhysicalInput(input(page, '5.'));
  assert.equal(page.data.currentQuestion.score, '5.');
});

test('取消不了解可直接改填数字或字符串零分，快捷键前进，离散选项留在当前题', () => {
  for (const value of [0, '0']) {
    const { page } = setup();
    page.toggleUnknown(tap({ index: 0 }));
    page.goToPrevious();
    page.onQuickScoreTap(tap({ questionIndex: 0, value }));
    assert.equal(page.data.questionList[0].score, '0');
    assert.equal(page.data.questionList[0].isUnknown, false);
    assert.equal(page.data.currentQuestionIndex, 1);
    page.toggleUnknown(tap({ index: 2 }));
    page.onDiscreteScoreTap(tap({ index: 2, value }));
    assert.equal(page.data.currentQuestionIndex, 2);
    assert.equal(page.data.currentQuestion.isUnknown, false);
    assert.equal(page.data.currentQuestion.score, '0');
    const answer = page.validateAnswers().answers[2];
    assert.equal(answer.score, 0);
    assert.equal(answer.isUnknown, false);
  }
});

test('关闭超限提示时只定位本次提交且属于限制范围的不了解题，保留改分草稿', async () => {
  const cases = [
    [{ scopeType: 'record', templateId: 'b' }, 1],
    [{ scopeType: 'scorer_category', templateId: 'a' }, 0],
    [{ scopeType: 'all_scorers', templateId: 'b' }, 1],
    [{ scopeType: 'clause_templates', selectedTemplateIds: ['b'] }, 1, ['Beta']],
    [{ scopeType: 'clause_templates', selectedTemplateIds: ['a', 'b'] }, 0, ['Alpha', 'Beta']],
    [{ scopeType: 'clause_all', selectedTemplateIds: ['a', 'b'] }, 0],
    [{ scopeType: 'scorer_total', templateId: 'a', policyId: 'a', selectedTemplateIds: ['b', 'other'] }, 1],
    [{ scopeType: 'scorer_activity_total', policyId: 'activity' }, 0],
    [{ scopeType: 'clause_templates', selectedTemplateIds: ['b', 'missing'] }, 1, []],
    [{ scopeType: 'clause_templates', selectedTemplateIds: ['b'] }, 1, [], 'Alpha'],
    [{ scopeType: 'clause_templates' }, -1, []],
    [{ scopeType: 'scorer_total', templateId: 'a', policyId: 'a' }, -1],
    [{ scopeType: 'scorer_total', selectedTemplateIds: ['other'] }, -1],
    [{ scopeType: 'record', templateId: 'c' }, -1]
  ];
  for (const [scope, index, expectedNames, secondName = 'Beta'] of cases) {
    const { page, requests, messages } = setup(false);
    Object.assign(page.data, { existingRecordId: 'saved', existingRecordRevision: 3 });
    Object.assign(page.data.questionList[0], { templateId: 'a', templateName: 'Alpha' });
    Object.assign(page.data.questionList[1], { templateId: 'b', templateName: secondName });
    Object.assign(page.data.questionList[2], { templateId: 'c', templateName: 'Gamma', allowUnknown: false });
    page.toggleUnknown(tap({ index: 0 }));
    page.toggleUnknown(tap({ index: 1 }));
    const draft = createScoreSignature(page.data.questionList);
    const positions = [];
    page.scrollToQuestion = i => positions.push(i);
    await page.submitScore();
    requests[0].success({ result: {
      status: 'unknown_ratio_exceeded', templateName: 'Alpha', unknownCount: 2,
      unknownEligibleCount: 3, unknownPercent: 66.667, unknownRatioLimit: 40, ...scope
    } });
    assert.equal(page.data.currentQuestionIndex, 2);
    assert.equal(messages.length, 1);
    if (expectedNames) {
      for (const name of ['Alpha', 'Beta']) assert.equal(messages[0].content.includes(name), expectedNames.includes(name));
    }
    if (messages[0].success) messages[0].success({ confirm: true });
    assert.deepEqual(positions, index < 0 ? [] : [index], JSON.stringify(scope));
    assert.equal(page.data.currentQuestionIndex, index < 0 ? 2 : index);
    assert.equal(createScoreSignature(page.data.questionList), draft);
    assert.equal(page.data.scoreDraftDirty, true);
    assert.equal(page.data.existingRecordRevision, 3);
    assert.equal(requests.length, 1);
  }
});

test('超限后只在受限模板的不了解选择变化时移除旧比例，保留草稿与修订号', async () => {
  for (const scope of [
    { scopeType: 'record', templateId: 'a', templateName: 'Alpha', unknownCount: 1, unknownEligibleCount: 1, unknownPercent: 100 },
    { scopeType: 'scorer_total', templateId: 'b', selectedTemplateIds: ['a', 'c'] },
    { scopeType: 'clause_templates', selectedTemplateIds: ['a', 'c'], unknownCount: 1, unknownEligibleCount: 2, unknownPercent: 50 },
    { scopeType: 'scorer_activity_total' }
  ]) {
    const { page, requests, messages } = setup(false);
    Object.assign(page.data, { existingRecordId: 'saved', existingRecordRevision: 3 });
    page.data.questionList.forEach((q, i) => { q.templateId = ['a', 'b', 'c'][i]; });
    page.toggleUnknown(tap({ index: 0 }));
    await page.submitScore();
    requests[0].success({ result: {
      status: 'unknown_ratio_exceeded', unknownCount: 2,
      unknownEligibleCount: 10, unknownPercent: 20, unknownRatioLimit: 15, ...scope
    } });
    messages[0].success({ confirm: true });
    const notice = messages[0].content;
    assert.ok(notice.includes((scope.unknownPercent || 20) + '%'));
    page.goToNext();
    page.onQuickScoreTap(tap({ questionIndex: 1, value: 5 }));
    assert.equal(page.data.questionList[1].score, '5');
    assert.equal(page.data.submissionNotice, notice);
    if (scope.scopeType !== 'scorer_activity_total') {
      page.toggleUnknown(tap({ index: 1 }));
      assert.equal(page.data.submissionNotice, notice);
      page.toggleUnknown(tap({ index: 1 }));
    }
    if (scope.selectedTemplateIds) page.toggleUnknown(tap({ index: 2 }));
    else page.toggleUnknown(tap({ index: 0 }));
    assert.equal(page.data.submissionNotice, '', scope.scopeType);
    assert.equal(page.data.scoreDraftDirty, true);
    assert.equal(page.data.existingRecordRevision, 3);
    assert.equal(requests.length, 1);
  }
});

test('取消超限选项恢复原值或直接补分后清除旧比例，下一次拒绝仍显示实际原因', async () => {
  for (const mode of ['restore', 'quick', 'physical', 'discrete']) {
    const { page, requests, messages } = setup(mode === 'physical');
    const index = mode === 'discrete' ? 2 : 0;
    Object.assign(page.data, { existingRecordId: 'saved', existingRecordRevision: 3 });
    page.toggleUnknown(tap({ index }));
    await page.submitScore();
    requests[0].success({ result: {
      status: 'unknown_ratio_exceeded', scopeType: 'scorer_activity_total',
      unknownCount: 2, unknownEligibleCount: 10, unknownPercent: 20, unknownRatioLimit: 15
    } });
    messages[0].success({ confirm: true });
    assert.ok(page.data.submissionNotice);
    page.updateQuestion(1, { score: '9' });
    page.updateQuestion(1, { score: '10' });
    assert.equal(page.data.submissionNotice, messages[0].content);
    if (mode === 'physical') {
      page.onPhysicalInputFocus(physical(page));
      page.onPhysicalInput(input(page, '9'));
    } else if (mode === 'quick') page.onQuickScoreTap(tap({ questionIndex: index, value: 9 }));
    else if (mode === 'discrete') page.onDiscreteScoreTap(tap({ index, value: 10 }));
    else page.toggleUnknown(tap({ index }));
    assert.equal(page.data.questionList[index].isUnknown, false, mode);
    assert.equal(page.data.submissionNotice, '', mode);
    assert.equal(page.data.scoreDraftDirty, mode !== 'restore', mode);
    await page.submitScore();
    assert.equal(requests[1].data.answers[index].isUnknown, false);
    requests[1].success({ result: { status: 'forbidden', message: 'denied' } });
    page.toggleUnknown(tap({ index }));
    assert.equal(page.data.submissionNotice, 'denied');
  }
});

test('评分身份切换后关闭旧超限提示不得跳题', async () => {
  const { page, requests, messages, session } = setup(false);
  page.toggleUnknown(tap({ index: 0 }));
  await page.submitScore();
  requests[0].success({ result: {
    status: 'unknown_ratio_exceeded', scopeType: 'scorer_activity_total',
    unknownCount: 2, unknownEligibleCount: 7, unknownPercent: 28.571, unknownRatioLimit: 15
  } });
  session.changed = true;
  messages[0].success({ confirm: true });
  assert.equal(page.data.currentQuestionIndex, 1);
});

test('submission freezes every score edit until the request completes or fails', async () => {
  const { page, requests } = setup();
  page.toggleUnknown(tap({ index: 0 }));
  page.goToPrevious();
  page.onPhysicalInputFocus(physical(page));
  await page.submitScore();
  assert.equal(page.data.submitting, true);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].data.answers[0].isUnknown, true);
  const before = JSON.stringify(page.data.questionList);
  page.toggleUnknown(tap({ index: 0 }));
  page.onKeyboardTap(tap({ key: 0 }));
  page.onKeyboardBackspace();
  page.onQuickScoreTap(tap({ questionIndex: 0, value: 0 }));
  page.onDiscreteScoreTap(tap({ index: 2, value: 0 }));
  page.onPhysicalInput(input(page, '2'));
  page.processPhysicalChar('4');
  page.onPhysicalKeyDown(physical(page, { key: 'Backspace' }));
  page.updateQuestion(0, { score: '1', isUnknown: false });
  assert.equal(JSON.stringify(page.data.questionList), before);
  assert.equal(page.data.currentQuestionIndex, 0);
  assert.equal(page._physicalBuffer, '');
  requests[0].success({ result: { status: 'invalid_answer' } });
  assert.equal(page.data.submitting, false);
  assert.equal(page.data.scoreDraftDirty, true);
  page.onPhysicalInput(input(page, '5'));
  await page.submitScore();
  assert.equal(requests[1].data.answers[0].score, 5);
  assert.equal(requests[1].data.answers[0].isUnknown, false);
  requests[1].success({ result: { status: 'success' } });
  assert.equal(page.data.scoreDraftDirty, false);
});

test('a write confirmed by readback waits for the draft guard before navigating exactly once', async () => {
  const { page, requests, navigation } = setup();
  const timers = [];
  page._schedule = callback => timers.push(callback);
  let afterClose;
  page.selectComponent = selector => {
    assert.equal(selector, '#score-leave-guard');
    return { release(callback) { afterClose = callback; } };
  };
  page.toggleUnknown(tap({ index: 0 }));
  await page.submitScore();
  requests[0].fail();
  timers.shift()();
  assert.deepEqual(requests.map(r => r.name), ['submitScoreRecord', 'getScoreFormData']);
  requests[1].success({ result: confirmed(requests[0].data) });
  assert.equal(page.data.scoreDraftDirty, true);
  assert.equal(page.data.submitting, true);
  assert.equal(navigation.length, 0);
  assert.equal(timers.length, 0);
  afterClose();
  assert.equal(page.data.scoreDraftDirty, false);
  page.onQuickScoreTap(tap({ questionIndex: 0, value: 0 }));
  assert.equal(page.data.questionList[0].isUnknown, true);
  timers.shift()();
  assert.equal(navigation.length, 1);
  assert.equal(requests.length, 2);
});

test('background write success resumes once, including a second hide during release', async () => {
  const { page, requests, navigation, messages } = setup();
  const releases = [];
  page.selectComponent = () => ({ release(next) { releases.push(next); } });
  page.toggleUnknown(tap({ index: 0 }));
  await page.submitScore();
  page.onHide();
  requests[0].success({ result: { status: 'success' } });
  requests[0].complete();
  assert.equal(releases.length, 0);
  assert.equal(messages.length, 0);
  page.onShow();
  assert.equal(releases.length, 1);
  page.onHide();
  page.onShow();
  assert.equal(releases.length, 2);
  releases[0]();
  assert.equal(page.data.scoreDraftDirty, true);
  releases[1]();
  releases[1]();
  page.onShow();
  assert.equal(page.data.scoreDraftDirty, false);
  assert.equal(requests.length, 1);
  assert.equal(messages.length, 1);
  assert.equal(navigation.length, 1);
});

test('suspended readback and return resume without repeating writes, reads or navigation', async () => {
  const { page, requests, navigation, messages } = setup();
  const timers = [];
  page._schedule = callback => timers.push(callback);
  page.data.target = { objectId: 'target' };
  page.toggleUnknown(tap({ index: 0 }));
  await page.submitScore();
  requests[0].fail();
  requests[0].complete();
  page.onHide();
  page.onShow();
  timers.shift()();
  assert.deepEqual(requests.map(r => r.name), ['submitScoreRecord', 'getScoreFormData']);
  const result = confirmed(requests[0].data);
  result.target = { objectId: 'target' };
  page.onHide();
  requests[1].success({ result });
  requests[1].complete();
  assert.equal(messages.length, 0);
  page.onShow();
  assert.equal(page.data.scoreDraftDirty, false);
  assert.equal(navigation.length, 0);
  page.onHide();
  page.onShow();
  timers.shift()();
  assert.equal(navigation.length, 1);
  assert.equal(messages.length, 1);
  assert.equal(requests.length, 2);
});

test('version changes alone never discard answers; repeating an unresolved submission only reads', async () => {
  const { page, requests, navigation, messages } = setup();
  page._schedule = callback => callback();
  Object.assign(page.data, { existingRecordId: 'old', existingRecordRevision: 2 });
  page.toggleUnknown(tap({ index: 0 }));
  page.updateQuestion(1, { score: '0' });
  await page.submitScore();
  const draft = JSON.stringify(page.data.questionList);
  requests[0].fail();
  for (const change of [
    r => { delete r.templateBundle; },
    r => { r.templateBundle.degraded = true; },
    r => { r.existingRecord.id = 'other'; },
    r => { r.existingRecord.revisionNumber = 2; },
    r => { r.existingRecord.templateConfigSignature = 'different'; },
    r => { r.rule.templateConfigSignature = 'different'; },
    r => { r.currentActivity.id = 'other'; },
    r => { r.target.assignmentId = 'other'; },
    r => { r.scorer.assignmentId = 'other'; },
    r => { r.templateBundle.questions.pop(); },
    r => { r.templateBundle.questions[2].templateId = 'other'; },
    r => { r.templateBundle.questions[2].globalQuestionIndex = 1; },
    r => { r.templateBundle.questions[2].questionIndex = 2; },
    r => { r.templateBundle.questions[0].isUnknown = false; },
    r => { r.templateBundle.questions[1].score = ''; },
    r => { r.templateBundle.questions[1].score = null; },
    r => { r.templateBundle.questions[2].score = 10; }
  ]) {
    const result = confirmed(requests[0].data);
    change(result);
    const read = requests[requests.length - 1];
    assert.equal(read.name, 'getScoreFormData');
    read.success({ result });
    read.complete();
    assert.equal(page.data.submitting, false);
    assert.equal(page.data.scoreDraftDirty, true);
    assert.equal(JSON.stringify(page.data.questionList), draft);
    assert.equal(navigation.length, 0);
    assert.equal(messages.at(-1).content, page.data.submissionNotice);
    await page.submitScore();
  }
  requests.at(-1).success({ result: confirmed(requests[0].data) });
  assert.equal(requests.filter(r => r.name === 'submitScoreRecord').length, 1);
  assert.equal(page.data.scoreDraftDirty, false);
  assert.equal(navigation.length, 1);
});

test('revision conflict while hidden keeps the edited answers and leave protection intact', async () => {
  const { page, requests, navigation, messages } = setup();
  page.loadScoreForm = () => assert.fail('conflict must not overwrite the draft');
  page.toggleUnknown(tap({ index: 0 }));
  await page.submitScore();
  page.onHide();
  requests[0].success({ result: { status: 'score_revision_conflict', message: 'stale' } });
  assert.equal(messages.length, 0);
  page.onShow();
  assert.equal(page.data.submitting, false);
  assert.equal(page.data.scoreDraftDirty, true);
  assert.equal(page.data.questionList[0].isUnknown, true);
  assert.equal(messages[0].content, requireScore('../../../../locales/zh-CN/requestFeedback').conflict);
  assert.equal(page.data.submissionReview, 'conflict');
  assert.equal(page.data.submissionActionText, requireScore('../../../../locales/zh-CN/uiNavbar').backAria);
  let asked = 0;
  page.selectComponent = selector => {
    assert.equal(selector, '#score-leave-guard');
    return { askToLeave() { asked++; } };
  };
  page.toggleUnknown(tap({ index: 0 }));
  assert.equal(page.data.questionList[0].isUnknown, true);
  await page.submitScore();
  assert.equal(asked, 1);
  assert.equal(page.data.scoreDraftDirty, true);
  assert.equal(navigation.length, 0);
  assert.equal(requests.length, 1);
});

test('conflicts reported in the HTTP error or in a result code never reload or write twice', async () => {
  for (const conflict of [
    request => request.fail({ statusCode: 409, code: 'score_revision_conflict' }),
    request => request.success({ result: { status: 'error', code: 'score_revision_conflict' } })
  ]) {
    const { page, requests, messages } = setup();
    page.toggleUnknown(tap({ index: 0 }));
    await page.submitScore();
    conflict(requests[0]);
    requests[0].complete();
    assert.equal(page.data.submitting, false);
    assert.equal(page.data.scoreDraftDirty, true);
    assert.equal(messages[0].content, requireScore('../../../../locales/zh-CN/requestFeedback').conflict);
    await page.submitScore();
    assert.equal(requests.length, 1);
  }
});

test('ambiguous responses and read failures keep the draft and allow verification without reposting', async () => {
  for (const fail of [
    request => request.fail({ statusCode: 503 }),
    request => request.fail({ statusCode: 408 }),
    request => request.success({ result: { status: 'error' } }),
    request => request.success({ result: { status: 'request_in_progress' } }),
    request => request.success({ result: { status: 'unrecognized_response' } }),
    request => request.success({ result: {} })
  ]) {
    const { page, requests, messages, navigation } = setup();
    page._schedule = callback => callback();
    page.toggleUnknown(tap({ index: 0 }));
    await page.submitScore();
    fail(requests[0]);
    requests[0].complete();
    assert.equal(requests[1].name, 'getScoreFormData');
    requests[1].fail();
    requests[1].complete();
    assert.equal(page.data.submitting, false);
    assert.equal(page.data.scoreDraftDirty, true);
    assert.equal(messages[0].title, requireScore('../../../../locales/zh-CN/requestFeedback').unknownTitle);
    assert.equal(page.data.submissionReview, 'unknown');
    assert.equal(page.data.submissionActionText, requireScore('../../../../locales/zh-CN/requestFeedback').refreshAction);
    assert.equal(page.data.keyboardCollapsed, true);
    assert.equal(page.data.physicalInputFocus, false);
    const draft = JSON.stringify(page.data.questionList);
    page.toggleUnknown(tap({ index: 0 }));
    page.onKeyboardTap(tap({ key: '4' }));
    page.onQuickScoreTap(tap({ questionIndex: 0, value: 0 }));
    page.onPhysicalInput(input(page, '1'));
    page.onDiscreteScoreTap(tap({ index: 2, value: 0 }));
    page.updateQuestion(1, { score: '7' });
    assert.equal(JSON.stringify(page.data.questionList), draft);
    assert.equal(navigation.length, 0);
    await page.submitScore();
    await page.submitScore();
    assert.equal(page.data.submitting, true);
    requests[2].success({ result: confirmed(requests[0].data) });
    assert.deepEqual(requests.map(r => r.name), ['submitScoreRecord', 'getScoreFormData', 'getScoreFormData']);
    assert.equal(navigation.length, 1);
  }
});

test('readback compares per-template question numbers separately from the global answer order', async () => {
  const { page, requests, navigation } = setup();
  page._schedule = callback => callback();
  Object.assign(page.data.questionList[2], { templateId: 'second', index: 1 });
  page.toggleUnknown(tap({ index: 0 }));
  await page.submitScore();
  requests[0].fail();
  const result = confirmed(requests[0].data);
  Object.assign(result.templateBundle.questions[2], { templateId: 'second', questionIndex: 1 });
  requests[1].success({ result });
  assert.equal(page.data.scoreDraftDirty, false);
  assert.equal(navigation.length, 1);
});

test('an explicit HTTP denial unlocks editing without the uncertain-result workflow', async () => {
  const { page, requests, messages } = setup();
  page.toggleUnknown(tap({ index: 0 }));
  await page.submitScore();
  requests[0].fail({ statusCode: 403, status: 'forbidden', message: 'denied' });
  requests[0].complete();
  assert.equal(page.data.submissionReview, '');
  assert.equal(page.data.submitting, false);
  assert.equal(messages[0].content, 'denied');
  page.toggleUnknown(tap({ index: 0 }));
  assert.equal(page.data.questionList[0].isUnknown, false);
  assert.equal(requests.length, 1);
});

test('unfinished callbacks cannot act after unloading or changing work context', async () => {
  for (const unload of [true, false]) {
    const { page, requests, navigation, messages, session } = setup();
    page.toggleUnknown(tap({ index: 0 }));
    await page.submitScore();
    page.onHide();
    if (unload) page.onUnload();
    else session.changed = true;
    requests[0].success({ result: { status: 'success' } });
    if (!unload) page.onShow();
    assert.equal(messages.length, 0);
    assert.equal(navigation.length, unload ? 0 : 1);
  }
});

test('failed return after a confirmed submission never leaves an editable duplicate or a busy spinner', async () => {
  const { page, requests, navigation, redirects } = setup();
  page.toggleUnknown(tap({ index: 0 }));
  await page.submitScore();
  requests[0].success({ result: { status: 'success' } });
  navigation[0].fail();
  redirects[0].fail();
  assert.equal(page.data.submitting, false);
  assert.equal(page.data.readOnly, true);
  assert.equal(page.data.scoreDraftDirty, false);
  await page.submitScore();
  assert.equal(requests.length, 1);
});

function loadRanges(ranges) {
  const state = setup(false);
  const { page, requests } = state;
  page._schedule = page._setupStickyObserver = () => {};
  page.loadScoreForm();
  const request = requests.shift();
  assert.equal(request.name, 'getScoreFormData');
  request.success({ result: {
    status: 'success', currentActivity: { id: 'act' }, scorer: { assignmentId: 'scorer' }, target: { assignmentId: 'target' },
    rule: { templateConfigSignature: 'signature' }, existingRecord: { id: 'rec', revisionNumber: 3 },
    templateBundle: { questions: ranges.map(([minValue, maxValue, startValue, stepValue, scoreOptions], i) => ({
      id: 'q' + i, templateId: 't', questionIndex: i + 1, minValue, maxValue, startValue, stepValue, scoreOptions, allowUnknown: true, score: '5'
    })) }
  } });
  return state;
}

function editableRevision() {
  const state = loadRanges([[0,10,0,1], [0,10,0,1], [0,10,0,1,[0,5,10]]]);
  const { page } = state;
  const latest = confirmed({
    activityId: 'act', targetId: 'target', scorerAssignmentId: 'scorer', templateConfigSignature: 'signature',
    existingRecordId: 'rec', existingRecordRevision: 3, answers: []
  });
  latest.templateBundle.questions = page.data.questionList.map((q, i) => ({
    ...q, questionIndex: i + 1, globalQuestionIndex: i + 1, score: i ? '5' : '4.00'
  }));
  return { ...state, latest, review: requireScore('../../package-resources/locales/zh-CN/scoringExtension').scoreReview };
}

test('旧页未改或只改末题，手动核对只读且保留另一端的首题', async () => {
  for (const modified of [false, true]) {
    const { page, requests, latest, messages, review } = editableRevision();
    if (modified) page.updateQuestion(2, { score: '0' });
    await page.submitScore();
    assert.equal(requests[0].data.checkRecordRevision, true);
    requests[0].success({ result: { status: 'score_revision_conflict' } });
    assert.equal(requests.length, 1);
    assert.equal(page.data.questionList[0].score, '5');
    assert.equal(page.data.submissionActionText, review.check);
    const check = tap({ review: 'revision', questionIndex: page.data.currentQuestionIndex });
    await page.submitScore(check);
    requests[1].fail();
    assert.equal(messages.at(-1).content, review.failed);
    assert.equal(page.data.existingRecordRevision, 3);
    await page.submitScore(check);
    page.onHide();
    requests[2].success({ result: latest });
    requests[2].complete();
    assert.equal(page.data.existingRecordRevision, 3);
    page.onShow();
    assert.equal(page.data.existingRecordRevision, 4);
    assert.equal(page.data.scoreDraftDirty, modified);
    assert.equal(messages.at(-1).content, modified ? review.ready : review.updated);
    assert.equal(page.data.pageTotalScore, modified ? 9 : 14);
    await page.submitScore(check);
    assert.deepEqual(requests.map(r => r.name), ['submitScoreRecord', 'getScoreFormData', 'getScoreFormData']);
    if (!modified) continue;
    await page.submitScore();
    assert.equal(requests[3].data.existingRecordRevision, 4);
    assert.deepEqual(Array.from(requests[3].data.answers, a => a.score), [4, 5, 0]);
  }
});

test('对象评分核对对象编号和跨模板题号，保留末题草稿与其他端的首题', async () => {
  const { page, requests, latest } = editableRevision();
  page.data.target = latest.target = { targetKind: 'object', assignmentId: '', objectId: 'hall', id: 'hall' };
  page.targetId = 'hall';
  Object.assign(page.data.questionList[2], { templateId: 'extra', index: 1 });
  Object.assign(latest.templateBundle.questions[2], { templateId: 'extra', questionIndex: 1 });
  page.updateQuestion(2, { score: '10' });
  await page.submitScore();
  assert.equal(requests[0].data.targetId, 'hall');
  requests[0].success({ result: { status: 'score_revision_conflict' } });
  await page.submitScore();
  assert.equal(requests[1].name, 'getScoreFormData');
  assert.equal(requests[1].data.targetId, 'hall');
  requests[1].success({ result: latest });
  assert.equal(page.data.templateSummaries.length, 2);
  assert.equal(requests.length, 2);
  await page.submitScore();
  assert.equal(requests[2].data.targetId, 'hall');
  assert.equal(requests[2].data.existingRecordRevision, 4);
  assert.deepEqual(Array.from(requests[2].data.answers, row => [row.questionIndex, row.score]), [[1,4], [2,5], [3,10]]);
});

test('同题分别改成不了解和零分，取消后保留草稿，确认覆盖前再次复核版本', async () => {
  const { page, requests, latest, messages, review } = editableRevision();
  page.updateQuestion(1, { score: '0' });
  await page.submitScore();
  requests[0].fail({ statusCode: 409, code: 'score_revision_conflict' });
  await page.submitScore();
  Object.assign(latest.templateBundle.questions[1], { isUnknown: true, score: 0 });
  requests[1].success({ result: latest });
  const q = page.data.questionList[1];
  assert.equal(q.reviewConflict, true);
  assert.equal(q.reviewLatest, null);
  assert.equal(q.isUnknown, false);
  assert.equal(q.score, '0');
  assert.equal(page.data.currentQuestionIndex, 1);
  for (const confirm of [false, true]) {
    const pending = page.submitScore();
    assert.equal(messages.at(-1).content, review.confirm.replace('{count}', '1'));
    messages.at(-1).success({ confirm });
    await pending;
    assert.equal(requests.length, confirm ? 3 : 2);
    assert.equal(page.data.scoreDraftDirty, true);
  }
  assert.equal(requests[2].data.existingRecordRevision, 4);
  assert.equal(requests[2].data.answers[1].isUnknown, false);
  requests[2].success({ result: { status: 'score_revision_conflict' } });
  await page.submitScore();
  latest.existingRecord.revisionNumber = 5;
  requests[3].success({ result: latest });
  assert.equal(page.data.questionList[1].reviewConflict, true);
  page.updateQuestion(1, { isUnknown: true });
  assert.equal(page.data.questionList[1].reviewConflict, false);
  assert.equal(page.data.scoreDraftDirty, false);
});

test('核对遇到其他目标、记录、模板、题序或旧版本时不允许覆盖', async () => {
  for (const change of [
    result => { result.target.assignmentId = 'other'; },
    result => { result.scorer.assignmentId = 'other'; },
    result => { result.currentActivity.id = 'other'; },
    result => { result.existingRecord.id = 'other'; },
    result => { result.existingRecord.revisionNumber = 3; },
    result => { result.rule.templateConfigSignature = 'other'; },
    result => { result.templateBundle.questions[0].globalQuestionIndex = 2; },
    result => { result.templateBundle.questions[0].score = ''; },
    result => { result.readOnly = true; }
  ]) {
    const { page, requests, latest, messages, review } = editableRevision();
    page.updateQuestion(2, { score: '0' });
    await page.submitScore();
    requests[0].success({ result: { status: 'score_revision_conflict' } });
    await page.submitScore();
    change(latest);
    requests[1].success({ result: latest });
    assert.equal(messages.at(-1).content, review.changed);
    assert.equal(page.data.submissionReview, 'conflict');
    assert.equal(page.data.existingRecordRevision, 3);
    assert.equal(page.data.scoreDraftDirty, true);
    assert.equal(page.data.questionList[2].score, '0');
    await page.submitScore();
    assert.equal(requests.length, 2);
  }
});

test('快捷分值保留首尾、合法零分与原有离散选项，密集区间最多 25 个键', () => {
  const discrete = Array.from({ length: 31 }, (_, i) => i - 15);
  const { page } = loadRanges([
    [0,100,0,1], [0,100,0,0.1], [0,23.5,0,0.5], [-30,29.9,-30,0.3], [0,4,2,0.5],
    [0,10,0.1,0.3], [-15,15,-15,1,discrete], [0,100000,0,0.01], [0,100,100,1]
  ]);
  const keys = page.data.questionList.map(q => Array.from(q.quickScores, Number));
  assert.deepEqual(keys[0], Array.from({ length: 21 }, (_, i) => i * 5));
  assert.deepEqual(keys[1], keys[0]);
  assert.deepEqual(keys[2], [...Array.from({ length: 24 }, (_, i) => i), 23.5]);
  assert.ok(keys[3].includes(0));
  assert.deepEqual(keys[4], [2, 2.5, 3, 3.5, 4]);
  assert.deepEqual(keys[6], discrete);
  assert.deepEqual(keys[8], [100]);
  for (const [index, list] of keys.entries()) {
    const q = page.data.questionList[index];
    if (q.isDiscrete) continue;
    assert.ok(list.length <= 25);
    assert.equal(list[0], q.startValue);
    assert.ok(list[list.length - 1] + q.stepValue > q.maxValue);
    list.forEach((value, i) => {
      assert.ok(value <= q.maxValue && (i === 0 || value > list[i - 1]));
      const offset = (value - q.startValue) / q.stepValue;
      assert.ok(Math.abs(offset - Math.round(offset)) < 1e-8);
    });
  }
});

test('快捷键未列出的分值仍能精确输入，切题和撤销不了解后提交原修订', async () => {
  const { page, requests, navigation } = loadRanges([[0,100,0,0.1], [0,23.5,0,0.5]]);
  assert.ok(!page.data.currentQuestion.quickScores.includes('97.3'));
  page.toggleKeyboardMode(tap({ questionIndex: 0, mode: 'quick' }));
  page.onKeyboardBackspace(tap({ questionIndex: 0 }));
  for (const key of '97.3') page.onKeyboardTap(tap({ questionIndex: 0, key }));
  page.toggleUnknown(tap({ index: 0 }));
  assert.equal(page.data.currentQuestionIndex, 1);
  page.toggleKeyboardMode(tap({ questionIndex: 1, mode: 'numpad' }));
  page.onQuickScoreTap(tap({ questionIndex: 1, value: '23.5' }));
  page.goToPrevious(tap({ questionIndex: 1 }));
  page.toggleUnknown(tap({ index: 0 }));
  await page.submitScore();
  assert.equal(requests.length, 1);
  const payload = requests[0].data;
  assert.equal(payload.existingRecordId, 'rec');
  assert.equal(payload.existingRecordRevision, 3);
  assert.deepEqual(Array.from(payload.answers, a => a.score), [97.3, 23.5]);
  page._schedule = next => next();
  requests[0].fail();
  assert.deepEqual(requests.map(item => item.name), ['submitScoreRecord', 'getScoreFormData']);
  assert.equal(page.data.scoreDraftDirty, true);
  requests[1].success({ result: confirmed(payload) });
  assert.equal(page.data.scoreDraftDirty, false);
  assert.equal(navigation.length, 1);
});

test('修改后取消或切换活动失败均保留答卷与离页提醒，重新切换不重复提交', async () => {
  const { page, session, messages, requests, redirects } = setup(false);
  session.getSnapshot = () => page._activeOrgSnapshot;
  page.data.scoringActivities = [{ id: 'act' }, { id: 'other' }];
  const change = () => page.onScoringActivityChange({ detail: { activityId: 'other' } });
  const releases = [];
  page.selectComponent = () => ({ release(next) { releases.push(next); } });
  page.toggleUnknown(tap({ index: 0 }));
  const cancelled = change();
  messages.shift().success({ confirm: false });
  await cancelled;
  assert.equal(releases.length, 0);
  for (let n = 0; n < 2; n++) {
    const attempt = change();
    messages.shift().success({ confirm: true });
    await attempt;
    assert.equal(redirects.length, n);
    releases.shift()();
    assert.equal(page.data.scoreDraftDirty, false);
    assert.ok(redirects[n].url.endsWith('activityId=other'));
    await page.submitScore();
    if (n === 1) page.onHide();
    redirects[n].fail();
    redirects[n].fail();
    if (n === 1) {
      assert.equal(messages.length, 0);
      page.onShow();
    }
    assert.equal(messages.length, 1);
    const failure = messages.shift();
    assert.equal(failure.showCancel, false);
    assert.ok(failure.content);
    assert.equal(page.data.scoreDraftDirty, true);
    assert.equal(page.data.questionList[0].isUnknown, true);
  }
  assert.equal(requests.length, 0);
  page.toggleUnknown(tap({ index: 0 }));
  assert.equal(page.data.questionList[0].score, '8');
  assert.equal(page.data.scoreDraftDirty, false);
});

test('未修改的答卷切换失败不制造草稿，离页或切换组织后不展示迟到的提示', async () => {
  for (const action of ['stay','unload','switch']) {
    const { page, session, messages, redirects } = setup(false);
    session.getSnapshot = () => page._activeOrgSnapshot;
    page.data.scoringActivities = [{ id: 'other' }];
    await page.onScoringActivityChange({ detail: { activityId: 'other' } });
    if (action === 'unload') page.onUnload();
    if (action === 'switch') session.changed = true;
    redirects[0].fail();
    assert.equal(messages.length, action === 'stay' ? 1 : 0);
    assert.equal(page.data.scoreDraftDirty, false);
  }
});
