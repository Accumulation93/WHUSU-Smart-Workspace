import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import { mockScoringActivities } from './scoring-fixtures.js';

async function resizeKeyboard(page, height, offsetTop = 0) {
  await page.evaluate(([height, offsetTop]) => {
    for (const [key, value] of Object.entries({ height, offsetTop })) {
      if (height) Object.defineProperty(visualViewport, key, { configurable: true, value });
      else delete visualViewport[key];
    }
    visualViewport.dispatchEvent(new Event('resize'));
    visualViewport.dispatchEvent(new Event('scroll'));
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, [height, offsetTop]);
}

test('password fields move above the keyboard and restore the original page without losing the draft', async ({ page }) => {
  await mockApi(page, { authenticated: false });
  await page.goto('/web/login');
  const account = page.locator('[name="studentId"]');
  const password = page.locator('[name="passphrase"]');
  const height = Math.floor(page.viewportSize().height * 0.44);
  const visible = input => expect.poll(() => input.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return rect.top >= visualViewport.offsetTop && rect.bottom < visualViewport.offsetTop + visualViewport.height;
  })).toBe(true);
  const geometry = () => page.evaluate(() => [window.scrollY, document.documentElement.scrollHeight]);
  await password.fill('draft');
  const initial = await geometry();
  await resizeKeyboard(page, height);
  await visible(password);
  const switchTo = async input => {
    const { x, y, width, height } = await input.boundingBox();
    const point = [x + width / 2, y + height / 2];
    if (test.info().project.use.hasTouch) await page.touchscreen.tap(...point);
    else await page.mouse.click(...point);
    await expect(input).toBeFocused();
  };
  await switchTo(account);
  await resizeKeyboard(page, height - 30, 40);
  await visible(account);
  await switchTo(password);
  await visible(password);
  await resizeKeyboard(page, 0);
  await expect.poll(geometry).toEqual(initial);
  await resizeKeyboard(page, height);
  await visible(password);
  await password.blur();
  await expect.poll(geometry).toEqual(initial);
  await expect(password).toHaveValue('draft');
});

test('question navigation starts at the number and title and leaves the active answer reachable', async ({ page }, info) => {
  if (info.project.name === 'phone') await page.setViewportSize({ width: 320, height: 568 });
  await mockApi(page);
  await mockScoringActivities(page);
  await page.route('**/api/getScoreFormData', route => route.fulfill({ json: {
    status: 'success', currentActivity: { id: 'activity', name: 'Activity' },
    scorer: { name: 'Scorer' }, target: { name: 'Target' },
    templateBundle: { questions: Array.from({ length: 8 }, (_, i) => ({
      id: 'q' + i, templateId: 'template', templateName: 'Questions', question: 'Question ' + (i + 1),
      allowUnknown: true, minValue: 0, startValue: 0, maxValue: 10, stepValue: 0.5, questionWeight: 1,
      scoreLabel: 'Criteria and examples. '.repeat(i === 1 ? 240 : 1)
    })) }
  } }));
  await page.goto('/web/scoring/fill/target');
  const nav = page.locator('.keyboard-navigation button');
  const card = page.locator('.score-question-current');
  async function check(index) {
    await expect(card.locator('.ui-question-title')).toHaveText('Question ' + index);
    await expect.poll(() => card.evaluate(node => {
      const header = document.querySelector('.shell-bar').getBoundingClientRect();
      const title = node.querySelector('.ui-question-heading').getBoundingClientRect();
      const answer = node.querySelector('.score-value-row').getBoundingClientRect();
      const keys = document.querySelector('.score-controls').getBoundingClientRect();
      return title.top >= header.bottom && title.top < header.bottom + 50 && title.bottom < answer.top &&
        answer.bottom < (answer.right < keys.left ? innerHeight : keys.top);
    })).toBe(true);
  }
  await nav.last().click();
  await check(2);
  const description = card.locator('.list-row-main');
  await description.evaluate(node => { node.scrollTop = node.scrollHeight; });
  expect(await description.evaluate(node => node.scrollTop > 0 && node.querySelector('.score-rule-line').getBoundingClientRect().bottom <= node.getBoundingClientRect().bottom + 1)).toBe(true);
  await nav.last().click();
  await check(3);
  await page.keyboard.press('ArrowUp');
  await check(2);
  await page.locator('.keyboard-quick button').first().click();
  await check(3);
});
