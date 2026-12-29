import { mockScoringActivities } from './scoring-fixtures.js';
import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
import { quickScores } from '../../src/runtime/scoringInput.js';

async function setup(page, readOnly = false, override = () => ({})) {
  await mockApi(page);
  await mockScoringActivities(page);
  await page.route('**/api/getScoreFormData', route => route.fulfill({ json: {
    status: 'success', readOnly, currentActivity: { id: 'activity', name: 'Activity' },
    scorer: { id: 'scorer', name: 'Scorer' }, target: { id: 'target', name: 'Target' },
    templateBundle: { questions: Array.from({ length: 8 }, (_, index) => ({
      id: 'q' + index, question: 'Question ' + (index + 1), templateId: 'template', templateName: 'Questions',
      questionWeight: 1, allowUnknown: index % 2 === 0,
      minValue: 0, startValue: 0, maxValue: 10, stepValue: 0.5, score: readOnly ? 5 : '', ...override(index + 1)
    })) }
  } }));
  await page.goto('/web/scoring/fill/target');
  await expect(page.getByRole('heading', { name: 'Target', exact: true })).toBeVisible();
}

test('score keyboard keeps zero, advances to next question, and handles decimal and physical navigation', async ({ page }) => {
  await setup(page);
  const keyboard = page.locator('.score-keyboard');
  const inputs = page.locator('.score-input');
  await keyboard.getByRole('button', { name: '0', exact: true }).click();
  await expect(inputs.nth(0)).toHaveValue('0');
  await expect(inputs.nth(1)).toBeFocused();
  await keyboard.getByRole('switch').click();
  await keyboard.getByRole('button', { name: '.', exact: true }).click();
  await expect(inputs.nth(1)).toHaveValue('0.');
  await keyboard.getByRole('button', { name: '5', exact: true }).click();
  await expect(inputs.nth(1)).toHaveValue('0.5');
  await keyboard.getByRole('button', { name: '⌫', exact: true }).click();
  await expect(inputs.nth(1)).toHaveValue('0.');
  await inputs.nth(1).press('ArrowDown');
  await expect(inputs.nth(2)).toBeFocused();
  await page.keyboard.type('7.5');
  await expect(inputs.nth(2)).toHaveValue('7.5');
  await page.keyboard.press('Shift+Enter');
  await expect(inputs.nth(1)).toBeFocused();
  await expect(inputs.nth(0)).toHaveValue('0');
});

test('signed scores can be entered, changed and reopened without exposing sign keys on other questions', async ({ page }) => {
  let saved;
  await setup(page, false, index => {
    if (index === 1) return { minValue: -5, startValue: -5, maxValue: 5, stepValue: 0.1, score: saved?.score ?? '' };
    if (index === 2) return { minValue: -5, startValue: 0, score: 2 };
    if (index === 3) return { minValue: 0, startValue: -5, score: 3 };
    if (index === 4) return { minValue: -5, startValue: -5, scoreOptions: [-5, 0, 5], score: 5 };
    return { score: 1 };
  });
  await page.route('**/api/getRateTargets', route => route.fulfill({ json: {
    status: 'success', targets: [{ id: 'target', name: 'Target', isScored: true }]
  } }));
  await page.route('**/api/submitScoreRecord', route => {
    saved = route.request().postDataJSON().answers[0];
    return route.fulfill({ json: { status: 'success' } });
  });
  const keyboard = page.locator('.score-controls');
  const sign = keyboard.getByRole('button', { name: extension.scoreKeyboard.toggleSign });
  const key = name => keyboard.getByRole('button', { name, exact: true }).click();
  const inputs = page.locator('.score-input');
  const first = inputs.first();
  const nav = keyboard.locator('.keyboard-navigation button');
  await expect(keyboard.locator('.keyboard-quick')).toBeVisible();
  await expect(sign).toHaveCount(0);
  await keyboard.getByRole('switch').click();
  await expect(sign).toHaveText(extension.scoreKeyboard.signKey);
  await sign.click();
  await key('.');
  await key('5');
  await expect(first).toHaveValue('-0.5');
  await key('⌫');
  await key('⌫');
  await expect(first).toHaveValue('-0');
  await key('1');
  await expect(first).toHaveValue('-1');
  await key('.');
  await key('3');
  await expect(first).toHaveValue('-1.3');
  await first.selectText();
  await sign.click();
  await expect(first).toHaveValue('1.3');
  await sign.click();
  await expect(first).toHaveValue('-1.3');
  await nav.last().click();
  await expect(sign).toHaveCount(0);
  await inputs.nth(1).selectText();
  await page.keyboard.type('-2');
  await expect(inputs.nth(1)).toHaveValue('-2');
  await keyboard.locator('.keyboard-actions .btn-primary').click();
  await expect(inputs.nth(1)).toHaveAttribute('aria-invalid', 'true');
  expect(saved).toBeUndefined();
  await inputs.nth(1).fill('2');
  await nav.last().click();
  await expect(sign).toHaveCount(0);
  await nav.last().click();
  await expect(keyboard.locator('.keyboard-numpad')).toHaveCount(0);
  await nav.first().click();
  await nav.first().click();
  await nav.first().click();
  await expect(first).toHaveValue('-1.3');
  await keyboard.locator('.keyboard-actions .btn-primary').click();
  await page.locator('.target-card').click();
  expect(saved).toEqual({ questionIndex: 1, score: -1.3, isUnknown: false });
  await expect(first).toHaveValue('-1.3');
});

test('unknown answer toggles without losing the numeric draft and updates the record ratio', async ({ page }) => {
  await setup(page, false, () => ({ templateUnknownRatioRules: [{scopeType: 'record', maxPercent: 50}] }));
  const first = page.locator('.score-question').first();
  const input = first.locator('.score-input');
  await input.fill('6');
  const total = page.locator('.score-summary .score-summary-value');
  const pending = max => ui.scoreRatio.replace('{value}', ui.incompleteScore).replace('{max}', max);
  await expect(total).toHaveText(pending(80));
  const geometry = () => first.evaluate(card => {
    const rect = selector => card.querySelector(selector).getBoundingClientRect();
    const row = rect('.score-value-row');
    const value = rect('.score-input, .score-unknown-value');
    const toggle = rect('.unknown-answer-button');
    return [value.left - row.left, row.right - value.right, value.height, toggle.left - row.left, toggle.top - row.top];
  });
  const before = await geometry();
  expect(before.slice(0, 2)).toEqual([0, 0]);
  await first.getByRole('button', { name: extension.unknownRatio.fill.select, exact: true }).click();
  await expect(first.getByText(extension.unknownRatio.fill.selected, { exact: true })).toBeVisible();
  await expect(input).toHaveCount(0);
  await expect(page.locator('.score-question').nth(1).locator('input')).toBeFocused();
  await page.locator('.keyboard-navigation button').first().click();
  await expect(page.locator('.score-keyboard').getByText(extension.unknownRatio.fill.selected, { exact: true })).toBeVisible();
  await expect(page.locator('.unknown-ratio-line').first()).toContainText('1 / 4');
  await expect(page.locator('.unknown-ratio-line').first()).toContainText('25%');
  await expect(total).toHaveText(pending(70) + ui.unknownCountNote(1));
  await expect.poll(geometry).toEqual(before);
  await first.getByRole('button', { name: extension.unknownRatio.fill.cancel, exact: true }).click();
  await expect(input).toHaveValue('6');
  await expect(total).toHaveText(pending(80));
  await expect.poll(geometry).toEqual(before);
});

test('score keyboard stays visible and leaves last question and submit reachable on all layouts', async ({ page }) => {
  await setup(page);
  const keyboard = page.locator('.score-keyboard');
  await expect.poll(() => keyboard.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return rect.top >= 44 && rect.bottom <= innerHeight + 1 && rect.right <= innerWidth;
  })).toBe(true);
  const last = page.locator('.score-input').last();
  await keyboard.getByRole('button', { name: new RegExp(ui.copy_8ec888d575) }).click();
  await last.click();
  await expect(last).toBeFocused();
  await expect.poll(() => page.evaluate(() => {
    const input = document.querySelectorAll('.score-input')[7].getBoundingClientRect();
    const keyboard = document.querySelector('.score-keyboard').getBoundingClientRect();
    return input.top >= 44 && (innerWidth >= 900 ? input.right < keyboard.left : input.bottom < keyboard.top);
  })).toBe(true);
  await keyboard.getByRole('button', { name: new RegExp(ui.copy_8ec888d575) }).click();
  const submit = page.getByRole('button', { name: ui.copy_4d39b37cc5, exact: true });
  await submit.scrollIntoViewIfNeeded();
  await expect(submit).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('historical read only scores keep normal cards and remove all editing controls', async ({ page }) => {
  await setup(page, true);
  await expect(page.locator('.score-question')).toHaveCount(8);
  await expect(page.locator('.score-input')).toHaveCount(0);
  await expect(page.locator('.score-keyboard')).toHaveCount(0);
  await expect(page.getByRole('button', { name: ui.copy_4d39b37cc5 })).toHaveCount(0);
});

test('dense quick scores retain both reachable endpoints and allow full marks', async ({ page }) => {
  const question = { minValue: 0, startValue: 0, maxValue: 100, stepValue: 0.1 };
  const expected = Array.from({ length: 21 }, (_, i) => String(5 * i));
  for (const stepValue of [1, 0.1, 0.001]) expect(quickScores({ ...question, stepValue })).toEqual(expected);
  expect(quickScores({ ...question, minValue: -100, startValue: -100 })).toContain('0');
  const offset = quickScores({ ...question, minValue: 3, startValue: 1, stepValue: 0.7 });
  expect(offset[0]).toBe('3.1');
  expect(offset.at(-1)).toBe('99.7');
  expect(offset).toHaveLength(new Set(offset).size);
  expect(offset.every(value => (Math.round(Number(value) * 10) - 10) % 7 === 0)).toBe(true);
  await setup(page, false, index => index === 2 || index === 3
    ? { ...question, maxValue: index === 2 ? 4 : 9, stepValue: 1 } : question);
  const choices = page.locator('.keyboard-quick');
  const inputs = page.locator('.score-input');
  await expect(choices.locator('button')).toHaveText(expected);
  for (const [index, rows, value] of [[0, 5, '100'], [1, 1, '4'], [2, 2, '9']]) {
    await expect(inputs.nth(index)).toBeFocused();
    await expect(choices.locator('.keyboard-row')).toHaveCount(rows);
    await expect.poll(() => choices.evaluate(node => {
      const keys = node.getBoundingClientRect();
      const rowHeight = Array.from(node.children).reduce((sum, row) => sum + row.getBoundingClientRect().height, 0);
      const board = node.closest('.score-controls').getBoundingClientRect();
      const input = document.activeElement.getBoundingClientRect();
      return Math.abs(rowHeight - keys.height) < 1 && keys.bottom <= innerHeight + 1
        && (input.right <= board.left || input.bottom <= board.top);
    })).toBe(true);
    await choices.getByRole('button', { name: value, exact: true }).click();
    await expect(inputs.nth(index)).toHaveValue(value);
    await expect(inputs.nth(index + 1)).toBeFocused();
  }
});

test('quick scores follow the start and step and remain bounded for dense ranges', () => {
  expect(quickScores({ minValue: 0, startValue: 2, maxValue: 4, stepValue: 0.5 })).toEqual(['2', '2.5', '3', '3.5', '4']);
  const values = quickScores({ minValue: 0, startValue: 0, maxValue: 23.5, stepValue: 0.5 });
  expect(values).toHaveLength(25);
  expect(values.every(value => Number.isFinite(Number(value)))).toBe(true);
  expect(quickScores({ minValue: 0.0004, startValue: 0, maxValue: 1, stepValue: 1e-100 })).toEqual([]);
});


test('selecting unknown slides to the following question, respects reduced motion and never submits the last one', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const writes = [];
  await page.route('**/api/submitScoreRecord', route => {
    writes.push(route.request().postDataJSON());
    return route.abort();
  });
  await setup(page, false, () => ({ allowUnknown: true, score: 5 }));
  const cards = page.locator('.score-question');
  const startTracking = () => page.evaluate(() => {
    window.jumpPositions = new Set([window.scrollY]);
    window.addEventListener('scroll', () => window.jumpPositions.add(window.scrollY));
  });
  const positions = () => page.evaluate(() => window.jumpPositions.size);
  const headingAtTop = async card => {
    await expect.poll(() => card.evaluate(node => {
      const bar = document.querySelector('.shell-bar').getBoundingClientRect();
      const offset = node.querySelector('.ui-question-heading').getBoundingClientRect().top - bar.bottom;
      return offset >= 0 && offset < 50;
    })).toBe(true);
  };
  await headingAtTop(cards.first());
  await startTracking();
  await cards.first().locator('.unknown-answer-button').click();
  await expect(cards.nth(1).locator('input')).toBeFocused();
  await headingAtTop(cards.nth(1));
  await expect.poll(positions).toBeGreaterThan(2);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.keyboard-navigation button').first().click();
  await headingAtTop(cards.first());
  await cards.first().locator('.unknown-answer-button').click();
  await expect(cards.first().locator('input')).toBeFocused();
  await expect(cards.first().locator('input')).toHaveValue('5');
  await page.evaluate(() => { window.jumpPositions = new Set([window.scrollY]); });
  await cards.first().locator('.unknown-answer-button').click();
  await headingAtTop(cards.nth(1));
  await expect.poll(positions).toBe(2);
  const last = cards.last().locator('.unknown-answer-button');
  await last.click();
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.keyboard-navigation button').last()).toBeDisabled();
  await last.click();
  await expect(cards.last().locator('input')).toBeFocused();
  await expect(cards.last().locator('input')).toHaveValue('5');
  expect(writes).toHaveLength(0);
});

test('manual scrolling interrupts a question slide before it can pull the page back', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await setup(page, false, index => ({ scoreLabel: index === 1 ? 'Long question notes. '.repeat(160) : '' }));
  await expect(page.locator('.score-input').first()).toBeFocused();
  const start = await page.evaluate(() => window.scrollY);
  await page.mouse.move(3, 120);
  await page.keyboard.press('ArrowDown');
  await page.waitForFunction(y => window.scrollY > y + 1, start);
  await page.mouse.wheel(0, -148);
  const movement = await page.evaluate(async () => {
    const frame = () => new Promise(done => requestAnimationFrame(done));
    await frame();
    await frame();
    const stopped = window.scrollY;
    for (let index = 0; index < 12; index++) await frame();
    return window.scrollY - stopped;
  });
  expect(movement).toBeLessThanOrEqual(1);
  await page.locator('.keyboard-navigation button').last().click();
  await expect(page.locator('.score-question').nth(2).locator('input')).toBeFocused();
  await expect(page.locator('.score-question').nth(2).locator('.ui-question-title')).toBeInViewport({ ratio: 1 });
});

test('unknown changes the active question before navigation and never appends to a hidden score', async ({ page }) => {
  await setup(page, false, n => n === 5 ? { score: 6 } : {});
  const cards = page.locator('.score-question');
  const fifth = cards.nth(4);
  const input = fifth.locator('input');
  const toggle = fifth.locator('.unknown-answer-button');
  const nav = page.locator('.keyboard-navigation button');
  await cards.last().locator('input').fill('8');
  await expect(nav.last()).toBeDisabled();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(nav.last()).toBeEnabled();
  await expect(cards.nth(5).locator('input')).toBeFocused();
  await nav.first().click();
  await expect(toggle).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(cards.nth(3).locator('input')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(toggle).toBeFocused();
  await toggle.click();
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('6');
  await page.keyboard.type('7');
  await expect(input).toHaveValue('7');
  await toggle.click();
  await expect(cards.nth(5).locator('input')).toBeFocused();
  await nav.first().click();
  await page.keyboard.type('10');
  await expect(input).toHaveValue('10');
  await toggle.click();
  await expect(cards.nth(5).locator('input')).toBeFocused();
  await nav.first().click();
  await page.getByRole('switch').click();
  await page.locator('.keyboard-numpad').getByRole('button', { name: '5', exact: true }).click();
  await expect(input).toHaveValue('5');
  await expect(cards.last().locator('input')).toHaveValue('8');
  await expect(cards.nth(3).locator('input')).toHaveValue('');
});

test('mixed score questions retain navigation and stop accepting changes while saving', async ({ page }, info) => {
  await setup(page, false, n => ({ score: n === 1 ? '' : 3, allowUnknown: true, scoreOptions: [2,3].includes(n) ? [0,3,5] : [] }));
  const writes = [];
  let finish;
  const hold = new Promise(resolve => { finish = resolve; });
  await page.route('**/api/submitScoreRecord', async route => {
    writes.push(route.request().postDataJSON());
    await hold;
    await route.fulfill({ json: { status: 'success' } });
  });
  const cards = page.locator('.score-question');
  const nav = page.locator('.keyboard-navigation button');
  const toggle = cards.nth(2).locator('.unknown-answer-button');
  await page.locator('.keyboard-quick').getByRole('button', { name: '7', exact: true }).click();
  await expect(cards.nth(1).locator('.discrete-score-selected')).toBeFocused();
  await expect(page.locator('.keyboard-quick, .keyboard-numpad')).toHaveCount(0);
  await nav.last().click();
  await toggle.click();
  await expect(cards.nth(3).locator('input')).toBeFocused();
  await expect(toggle).toHaveAttribute('aria-pressed','true');
  await page.keyboard.press('ArrowUp');
  await expect(toggle).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await cards.nth(1).locator('.discrete-score-option').last().click();
  await expect(cards.nth(1).locator('.discrete-score-selected')).toHaveText('5');
  await nav.last().click();
  await expect(toggle).toBeFocused();
  await page.screenshot({path:info.outputPath('mixed-navigation.png'), scale:'css'});
  await nav.last().click();
  const fourth = cards.nth(3).locator('input');
  await expect(fourth).toBeFocused();
  await expect.poll(() => fourth.evaluate(field => {
    const r = field.getBoundingClientRect();
    const keys = document.querySelector('.score-keyboard').getBoundingClientRect();
    return r.top >= 44 && r.bottom <= innerHeight && (r.right < keys.left || r.bottom < keys.top);
  })).toBe(true);
  await expect(writes).toHaveLength(0);
  try {
    await page.locator('.keyboard-actions .btn-primary').click();
    await expect.poll(() => writes.length).toBe(1);
    await expect(toggle).toBeDisabled();
    await expect(fourth).toBeDisabled();
    await expect(nav.last()).toBeDisabled();
    await expect(cards.nth(1).locator('.discrete-score-option').first()).toBeDisabled();
    await expect(page.locator('.keyboard-quick button').first()).toBeDisabled();
    expect(writes[0].answers.slice(0, 3)).toEqual([
      {questionIndex:1,score:7,isUnknown:false}, {questionIndex:2,score:5,isUnknown:false}, {questionIndex:3,score:0,isUnknown:true}
    ]);
  } finally { finish(); }
  await expect(page).toHaveURL(/scoring\/tasks/);
});


test('short scoring layouts retain the active answer and fixed paging after resize and manual scrolling', async ({ page }, info) => {
  const layouts = {
    phone: [[320, 568, 284], [390, 844, 320]],
    tablet: [[568, 320, 300], [768, 1024, 430], [844, 390, 310]],
    computer: [[1280, 800, 320]]
  };
  const controls = page.locator('.score-controls');
  const current = page.locator('.score-question-current');
  const nav = controls.locator('.keyboard-navigation button');
  const toggle = current.locator('.unknown-answer-button');
  async function checkVisible(side) {
    await expect.poll(() => current.evaluate((question, right) => {
      const keyboard = document.querySelector('.score-controls').getBoundingClientRect();
      const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-navbar-height'));
      const answer = question.querySelector('.score-input');
      const option = question.querySelector('.unknown-answer-button');
      const visible = control => {
        const r = control.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return r.top >= top && r.bottom <= innerHeight && control.contains(hit) &&
          (right ? r.right < keyboard.left : r.bottom < keyboard.top);
      };
      const row = question.querySelector('.score-value-row').getBoundingClientRect();
      return row.top >= top && (right ? row.bottom <= innerHeight : row.bottom < keyboard.top) &&
        keyboard.top >= top && keyboard.bottom <= innerHeight + 1 &&
        document.documentElement.scrollWidth <= innerWidth && !!option && visible(option) && (!answer || visible(answer));
    }, side)).toBe(true);
  }
  for (const [width, height, reduced] of layouts[info.project.name]) {
    await page.setViewportSize({ width, height });
    await setup(page, false, i => ({
      allowUnknown: true, question: ('Long question ' + i + ' ').repeat(20), scoreLabel: 'Scoring instructions '.repeat(8)
    }));
    await nav.last().click();
    await current.locator('input').fill('7');
    await toggle.click();
    await expect(current).toContainText('Long question 3');
    await nav.first().click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await toggle.click();
    await expect(current.locator('input')).toHaveValue('7');
    await controls.getByRole('switch').click();
    await page.setViewportSize({ width, height: reduced });
    await checkVisible(width >= 520);
    await controls.locator('.keyboard-numpad button').last().scrollIntoViewIfNeeded();
    await expect(nav.last()).toBeInViewport({ ratio: 1 });
    await nav.last().click();
    await expect(current).toContainText('Long question 3');
    await checkVisible(width >= 520);
    await toggle.click();
    await expect(current).toContainText('Long question 4');
    await nav.first().click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await checkVisible(width >= 520);
    await controls.locator('.keyboard-actions .btn-secondary').last().click();
    await controls.locator('.keyboard-expand').click();
    await checkVisible(width >= 520);
    await toggle.click();
    await checkVisible(width >= 520);
    await page.screenshot({ path: info.outputPath('short-score-' + width + '.png'), scale: 'css' });
    await page.mouse.move(50, 80);
    await page.mouse.wheel(0, -700);
    await expect(current.locator('input')).not.toBeInViewport();
    await page.setViewportSize({ width, height: reduced + 10 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(current.locator('input')).not.toBeInViewport();
    await nav.last().click();
    await checkVisible(width >= 520);
    await page.setViewportSize({ width, height });
    await checkVisible(width === 568 || width >= 844);
  }
});

test('active score fields keep the entire hint visible and restore zero on narrow screens', async ({ page }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 320, height: 568 });
  await setup(page);
  const card = page.locator('.score-question').first();
  const input = card.locator('input');
  const toggle = card.locator('.unknown-answer-button');
  await expect(input).toBeFocused();
  await expect.poll(() => input.evaluate(field => {
    const style = getComputedStyle(field);
    const context = document.createElement('canvas').getContext('2d');
    context.font = style.font;
    const available = field.getBoundingClientRect().width - parseFloat(style.borderLeftWidth) -
      parseFloat(style.borderRightWidth) - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const row = field.parentElement.getBoundingClientRect();
    const keys = document.querySelector('.score-keyboard').getBoundingClientRect();
    return available >= context.measureText(field.placeholder).width && row.top >= 44 &&
      row.bottom <= innerHeight && (row.bottom < keys.top || row.right < keys.left);
  })).toBe(true);
  await page.screenshot({path:info.outputPath('score-hint.png'), scale:'css'});
  await input.fill('0');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.score-question').nth(1).locator('input')).toBeFocused();
  await page.locator('.keyboard-navigation button').first().click();
  await toggle.click();
  await expect(input).toHaveValue('0');
  await expect(input).toBeFocused();
});

test('returning to the same question starts at its heading after the criteria were scrolled', async ({ page }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 320, height: 568 });
  await setup(page, false, index => ({
    score: index === 4 ? '' : 6, allowUnknown: true,
    scoreLabel: index === 4 ? 'Assessment criteria and examples. '.repeat(220) : ''
  }));
  const card = page.locator('.score-question').nth(3);
  const content = card.locator('.list-row-main');
  const submit = page.locator('.keyboard-actions .btn-primary');
  const title = card.locator('.ui-question-title');
  const scrollCriteria = async () => {
    await content.evaluate(node => { node.scrollTop = node.scrollHeight; });
    await expect(title).not.toBeInViewport();
  };
  const checkHeading = async () => {
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect.poll(() => card.evaluate(node => {
      const bar = document.querySelector('.shell-bar').getBoundingClientRect();
      const heading = node.querySelector('.ui-question-heading').getBoundingClientRect();
      const body = node.querySelector('.list-row-main');
      const answer = node.querySelector('.score-value-row').getBoundingClientRect();
      const keyboard = document.querySelector('.score-controls').getBoundingClientRect();
      return body.scrollTop === 0 && heading.top >= bar.bottom &&
        heading.bottom <= body.getBoundingClientRect().bottom &&
        answer.bottom < (answer.right < keyboard.left ? innerHeight : keyboard.top);
    })).toBe(true);
  };
  await expect(card.locator('input')).toBeFocused();
  await scrollCriteria();
  await submit.click();
  await expect(card.getByRole('alert')).toBeVisible();
  await page.screenshot({ path: info.outputPath('submit-same-question.png'), scale: 'css' });
  await checkHeading();
  await scrollCriteria();
  await page.locator('.score-workspace > .btn-primary').click();
  await checkHeading();
  await scrollCriteria();
  await card.locator('.unknown-answer-button').click();
  await expect(page.locator('.score-question').nth(4).locator('input')).toBeFocused();
  await page.locator('.keyboard-navigation button').first().click();
  await checkHeading();
  await scrollCriteria();
  await card.locator('.unknown-answer-button').click();
  await checkHeading();
  await scrollCriteria();
  await page.locator('.keyboard-actions .btn-secondary').last().click();
  await page.locator('.keyboard-expand').click();
  await checkHeading();
});

test('short windows and keyboard focus keep the heading and the active discrete choice in view', async ({ page }, info) => {
  const [width, height] = { phone: [320, 302], tablet: [568, 320], computer: [1024, 300] }[info.project.name];
  await page.setViewportSize({ width, height });
  await setup(page, false, index => ({
    scoreLabel: 'Criteria and examples. '.repeat(90), score: index === 2 ? 49 : '',
    maxValue: index === 2 ? 49 : 10, allowUnknown: true,
    scoreOptions: index === 2 ? Array.from({ length: 50 }, (_, value) => value) : []
  }));
  const cards = page.locator('.score-question');
  const first = cards.first();
  const second = cards.nth(1);
  const options = second.locator('.discrete-score-option');
  const nav = page.locator('.keyboard-navigation button');
  const headingVisible = async card => {
    await expect.poll(() => card.evaluate(node => {
      const heading = node.querySelector('.ui-question-heading').getBoundingClientRect();
      const body = node.querySelector('.list-row-main').getBoundingClientRect();
      const header = document.querySelector('.shell-bar').getBoundingClientRect();
      const controls = document.querySelector('.score-controls').getBoundingClientRect();
      const answer = node.querySelector('.score-value-row').getBoundingClientRect();
      return node.matches('.score-question-current') && heading.top >= header.bottom &&
        heading.top >= body.top && heading.bottom <= body.bottom + 0.5 &&
        answer.bottom < (answer.right < controls.left ? innerHeight : controls.top);
    })).toBe(true);
  };
  await expect(first.locator('input')).toBeFocused();
  await headingVisible(first);
  await page.locator('.keyboard-actions .btn-primary').click();
  await expect(first.getByRole('alert')).toBeVisible();
  await headingVisible(first);
  await page.keyboard.press('Tab');
  await expect(first.locator('.unknown-answer-button')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(options.first()).toBeFocused();
  await headingVisible(second);
  await expect(options.first()).toBeInViewport({ ratio: 1 });
  await nav.first().click();
  await headingVisible(first);
  await nav.last().click();
  await headingVisible(second);
  await expect(options.last()).toBeFocused();
  await expect(options.last()).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: info.outputPath('short-question-options.png'), scale: 'css' });
});

test('first invalid score and feedback stay visible beside the large-text keyboard', async ({ page }, info) => {
  const [width, height] = { phone: [320, 302], tablet: [568, 280], computer: [1024, 300] }[info.project.name];
  await page.setViewportSize({ width, height });
  await setup(page, false, index => ({
    question: ('Question ' + index + ' ').repeat(20), scoreLabel: 'Assessment criteria '.repeat(10),
    allowUnknown: true, score: index === 4 ? '' : 6
  }));
  await page.evaluate(() => {
    const root = document.documentElement;
    for (const role of ['meta', 'label', 'body', 'control', 'value']) {
      const token = '--ui-type-' + role;
      root.style.setProperty(token, parseFloat(getComputedStyle(root).getPropertyValue(token)) * 1.4 + 'px');
    }
  });
  const card = page.locator('.score-question').nth(3);
  const input = card.locator('input');
  const submit = page.locator('.keyboard-actions .btn-primary');
  const exposed = node => {
    const r = node.getBoundingClientRect();
    return [r.top + 2, r.bottom - 2].every(y => node.contains(document.elementFromPoint(r.left + r.width / 2, y)));
  };
  await page.locator('.keyboard-navigation button').last().click();
  for (const value of ['', '11', '1.3']) {
    if (value) await input.fill(value);
    await expect(page.locator('.score-answer-error')).toHaveCount(0);
    await submit.click();
    await expect(input).toBeFocused();
    await expect(card.getByRole('alert')).toBeVisible();
    for (const field of [input, card.getByRole('alert'), card.locator('.unknown-answer-button'), submit]) {
      await expect.poll(() => field.evaluate(exposed)).toBe(true);
    }
  }
  const quick = page.locator('.keyboard-quick button').first();
  await expect.poll(() => quick.evaluate(exposed)).toBe(true);
  await quick.click();
  await expect(page.locator('.score-answer-error')).toHaveCount(0);
  await expect(input).toHaveValue('0');
  await expect(page.locator('.score-question').nth(4).locator('input')).toBeFocused();
});

test('a long discrete choice list and an over-limit record both return to the affected question', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 302 });
  await setup(page, false, index => ({
    score: index === 3 ? '' : 6, allowUnknown: true, isUnknown: index === 1,
    templateUnknownRatioRules: [{ scopeType: 'record', maxPercent: 5 }],
    scoreOptions: index === 3 ? Array.from({ length: 50 }, (_, value) => value) : []
  }));
  const cards = page.locator('.score-question');
  const submit = page.locator('.keyboard-actions .btn-primary');
  const third = cards.nth(2);
  await cards.last().locator('input').fill('5');
  await submit.click();
  await expect(third.locator('.discrete-score-option').first()).toBeFocused();
  await expect.poll(() => third.getByRole('alert').evaluate(node => {
    const r = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(r.left + r.width / 2, r.top + 2));
  })).toBe(true);
  await third.locator('.discrete-score-option').first().click();
  await expect(third.getByRole('alert')).toHaveCount(0);
  await page.locator('.keyboard-navigation button').last().click();
  await submit.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('alert')).toContainText('12.5%');
  await dialog.locator('.dialog-footer button').click();
  await expect(cards.first().locator('.unknown-answer-button')).toBeFocused();
  await expect(cards.first().locator('.unknown-answer-button')).toBeInViewport({ ratio: 1 });
});
