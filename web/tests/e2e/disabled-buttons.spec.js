import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const webCss = read('../../src/styles/tokens.css') + read('../../src/styles/components.css') + read('../../src/styles/parity.css');
function readMiniCss(file) {
  const url = new URL(file, import.meta.url);
  return read(url).replace(/@import\s+['"]([^'"]+)['"]\s*;/g, (_, target) => readMiniCss(new URL(target, url)));
}
const miniCss = [
  'app.wxss',
  'subpackages/scoring/pages/admin/admin.wxss', 'subpackages/scoring/pages/score/score.wxss',
  'subpackages/scoring/pages/admin/components/hrTemplateEditor/hrTemplateEditor.wxss',
  'subpackages/venue/pages/venueBooking/venueBooking.wxss'
].map(path => readMiniCss('../../../miniprogram/' + path)).join('\n');

const disabledText = 'rgb(101, 117, 139)';
const viewport = '<meta name="viewport" content="width=device-width, initial-scale=1">';
async function expectDisabledAppearance(element, backgroundColor) {
  const expected = {
    color: disabledText, backgroundColor, backgroundImage: 'none', maskImage: 'none', backdropFilter: 'none',
    boxShadow: 'none', textShadow: 'none', opacity: '1', filter: 'none', transform: 'none', animationName: 'none'
  };
  expect(await element.evaluate((el, keys) => {
    const style = getComputedStyle(el);
    return Object.fromEntries(keys.map(key => [key, style[key]]));
  }, Object.keys(expected))).toEqual(expected);
}

for (const width of [390, 768, 1280]) {
  test(`disabled surfaces remain readable and inert at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.setContent(`${viewport}<style>${webCss}</style><main class="stack">
      ${['btn btn-primary', 'btn btn-secondary', 'btn btn-danger', 'btn-quiet', 'btn-quiet-primary', 'btn-quiet-danger'].map((classes, index) =>
        `<button id="disabled-${index}" class="${classes}" disabled>Unavailable action</button>`).join('')}
      <button id="enabled" class="btn btn-primary">Available action</button></main>`);
    await expect(page.locator('#enabled')).toBeEnabled();
    for (const button of await page.locator('button:disabled').all()) {
      await expect(button).toBeDisabled();
      await button.hover({ force: true });
      await expectDisabledAppearance(button, 'rgb(242, 243, 245)');
    }
    expect(await page.locator('#enabled').evaluate(el => getComputedStyle(el).color)).not.toBe(disabledText);
    const nativeCss = miniCss.replace(/(-?\d+(?:\.\d+)?)rpx\b/g, (_, value) => `${Number(value) * width / 750}px`);
    await page.setContent(`${viewport}<style>${nativeCss}</style><page class="hr-member-tools-actions hr-import-preview-card">
      <button class="primary-btn ui-press-button" disabled>Unavailable</button>
      <button class="secondary-btn" disabled>Unavailable</button><button class="danger-btn" disabled>Unavailable</button>
      ${['action-btn-disabled', 'kb-nav-btn-disabled', 'sort-arrow-disabled', 'order-btn-disabled', 'hr-template-option-move is-disabled', 'hr-member-select is-disabled'].map(classes => `<view class="${classes}">Unavailable</view>`).join('')}
      </page>`);
    for (const element of await page.locator('button, view').all()) {
      await expectDisabledAppearance(element, 'rgb(241, 241, 242)');
    }
  });
}
