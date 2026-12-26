import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
function css(file, width) {
  return fs.readFileSync(path.join(root, file), 'utf8')
    .replace(/@import\s+['"]([^'"]+)['"];?/g, (_, target) => css(path.join(path.dirname(file), target), width))
    .replace(/(-?\d+(?:\.\d+)?)rpx\b/g, (_, value) => `${Number(value) * width / 750}px`);
}

const groups = {
  view: [ui.saveResultViewRule, ui.newResultViewRule, ui.applySelectedViewRules, ui.generateViewRules],
  merit: [ui.saveMeritDesignationRule, ui.newMeritDesignationRule, ui.applySelectedMeritRules, ui.generateMeritRules],
  category: [ui.saveScorerCategory, ui.createScorerCategory, ui.applyToSelectedScorerCategories, ui.copy_40f8a2873c]
};

for (const width of [375, 768, 1024]) {
  test(`native publication action projection preserves two rows at ${width}px`, async ({ page }, testInfo) => {
    const template = fs.readFileSync(path.join(root,'miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'),'utf8');
    for (const group of ['publication-action-grid','scoring-category-action-grid']) expect(template).toContain('button-row ui-action-pair ' + group);
    await page.setViewportSize({ width, height: 1200 });
    const styles = css('miniprogram/app.wxss', width) + css('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss', width);
    const panels = Object.entries(groups).map(([name, labels]) => `<view class="${name === 'category' ? 'scoring-rules-section' : 'publication-relations'}"><view class="rule-panel"><view class="button-row ui-action-pair ${name === 'category' ? 'scoring-category-action-grid' : 'publication-action-grid'}" data-group="${name}">${labels.map((label, index) => `<button class="${index === 0 ? 'primary-btn' : 'secondary-btn'} ui-motion-button">${label}</button>`).join('')}</view></view></view>`).join('');
    await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view{display:block}button{font:inherit}${styles}</style><page><view class="page"><view class="admin-workbench"><view class="section-stack">${panels}</view></view></view></page>`);
    const measurements = {};
    for (const name of Object.keys(groups)) {
      const buttons = page.locator(`[data-group="${name}"] button`);
      const measure = () => buttons.evaluateAll(nodes => nodes.map(node => {
        const range = document.createRange(); range.selectNodeContents(node);
        const r = node.getBoundingClientRect(), t = range.getBoundingClientRect(), s = getComputedStyle(node);
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height, textHeight: t.height, textWidth: t.width, lineHeight: parseFloat(s.lineHeight), padding: parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) };
      }));
      const rows = await measure();
      measurements[name] = rows;
      expect(rows).toHaveLength(4);
      expect(rows[0].top).toBeCloseTo(rows[1].top, 1);
      expect(rows[2].top).toBeCloseTo(rows[3].top, 1);
      expect(rows[2].top).toBeGreaterThan(rows[0].bottom);
      expect(rows[0].left).toBeCloseTo(rows[2].left, 1);
      expect(rows[1].left).toBeCloseTo(rows[3].left, 1);
      expect(rows[1].left).toBeGreaterThan(rows[0].right);
      for (const item of rows) {
        expect(item.left).toBeGreaterThanOrEqual(0);
        expect(item.right).toBeLessThanOrEqual(width);
        expect(item.width).toBeCloseTo(rows[0].width, 1);
        expect(item.textHeight).toBeLessThanOrEqual(item.lineHeight + 1);
        expect(item.textWidth).toBeLessThanOrEqual(item.width - item.padding + 1);
        expect(item.height).toBeGreaterThanOrEqual(width < 520 ? 38 : 44);
        expect(item.height).toBeLessThanOrEqual(width < 520 ? 56 : 64);
      }
      await buttons.evaluateAll(nodes => nodes.forEach(node => { node.disabled = true; }));
      expect(await measure()).toEqual(rows);
      await buttons.evaluateAll(nodes => nodes.forEach(node => { node.disabled = false; }));
    }
    fs.writeFileSync(testInfo.outputPath(`publication-geometry-${width}.json`), JSON.stringify(measurements, null, 2));
    await page.screenshot({ path: testInfo.outputPath(`publication-actions-${width}.png`), fullPage: true });
  });
}
