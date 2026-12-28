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

test('native scoring tabs, template actions and role choices fit without orphaned text', async ({ page }, testInfo) => {
  const width = page.viewportSize().width;
  const tabs = [ui.copy_5aa4cb13ec, ui.copy_5a49161fd7, ui.copy_9ad6311419, ui.scoringResultsTab || 'Results', ui.scoringPublicationTab || 'Publication'];
  const actions = [ui.copy_9d31093860, ui.copy_47f9d64667, ui.copy_37b2d47dd4, ui.copy_7e4100d002, ui.copy_6888d59833];
  const styles = css('miniprogram/app.wxss', width) + css('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss', width);
  await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view{display:block}button{font:inherit}${styles}</style><page><view class="page"><view class="admin-workbench"><view class="tabs workspace-secondary-tabs scoring-tabs-expanded">${tabs.map(text=>`<view class="tab">${text}</view>`).join('')}</view><view class="edit-box"><view class="button-row scoring-template-actions">${actions.map((text,index)=>`<button class="secondary-btn ${index===0?'scoring-template-add':''}">${text}</button>`).join('')}</view></view><view class="scoring-rules-section"><view class="rule-panel"><view class="selection-options-grid"><view class="selection-option-card">Staff</view><view class="selection-option-card selection-option-card-selected">Member</view></view></view></view></view></view></page>`);
  for (const selector of ['.tab', '.scoring-template-actions button']) {
    const measures = await page.locator(selector).evaluateAll(nodes => nodes.map(node => {
      const range = document.createRange(); range.selectNodeContents(node);
      const rect = node.getBoundingClientRect(), style = getComputedStyle(node), text = range.getBoundingClientRect();
      return { top:rect.top,left:rect.left,right:rect.right,width:rect.width,height:rect.height,textWidth:text.width,textHeight:text.height,lineHeight:parseFloat(style.lineHeight),padding:parseFloat(style.paddingLeft)+parseFloat(style.paddingRight) };
    }));
    if (selector === '.tab') {
      expect(measures).toHaveLength(5);
      for (const metric of measures) {
        expect(Math.abs(metric.top - measures[0].top)).toBeLessThan(1);
        expect(Math.abs(metric.width - measures[0].width)).toBeLessThan(1);
      }
    }
    for (const metric of measures) {
      expect(metric.left).toBeGreaterThanOrEqual(0); expect(metric.right).toBeLessThanOrEqual(width);
      expect(metric.textHeight).toBeLessThanOrEqual(metric.lineHeight+1);
      expect(metric.textWidth, selector + JSON.stringify(metric)).toBeLessThanOrEqual(metric.width-metric.padding+1);
      expect(metric.height).toBeGreaterThanOrEqual(28);
    }
  }
  const choices=page.locator('.selection-option-card');
  await expect(choices.first()).toHaveCSS('border-top-style','solid');
  const boxes=await choices.evaluateAll(nodes=>nodes.map(node=>({top:node.getBoundingClientRect().top,height:node.getBoundingClientRect().height,background:getComputedStyle(node).backgroundImage})));
  expect(boxes[0].top).toBe(boxes[1].top); expect(boxes[0].height).toBeGreaterThan(30); expect(boxes[0].background).not.toBe('none'); expect(boxes[0].background).not.toBe(boxes[1].background);
  await page.screenshot({path:testInfo.outputPath('scoring-controls.png'),fullPage:true});
});

test('native personnel tabs keep all permission sets readable without horizontal scrolling', async ({ page }, testInfo) => {
  const source = fs.readFileSync(path.join(root, 'miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml'), 'utf8');
  const bar = source.slice(source.indexOf('wx:if="{{visibleTabs.length > 1}}"'), source.indexOf('<objective-panel'));
  expect(bar).toContain("hrWorkspace ? 'hr-tabs hr-tabs-' + visibleTabs.length");
  expect(bar).toContain('data-tab="{{tabKey}}" bindtap="switchTab"');
  expect(bar).not.toContain('scroll-view');
  const labels = [ui.copy_166a418985, ui.copy_a0d495faa0, ui.copy_c15260b37c, ui.copy_303b7a8611, ui.hrAssignmentNature, ui.copy_38f7aca35c];
  const sets = [];
  for (let mask = 0; mask < 2 ** labels.length; mask++) {
    const tabs = labels.filter((_, index) => mask & (1 << index));
    if (tabs.length > 1) sets.push(tabs);
  }
  const bars = sets.reverse().map(tabs => `<view class="tabs workspace-secondary-tabs hr-tabs hr-tabs-${tabs.length}">
    ${tabs.map(text => `<view class="tab ${text === ui.hrAssignmentNature ? 'tab-active' : ''}">${text}</view>`).join('')}
  </view>`).join('');
  const widths = { phone: [320, 375, 414, 519], tablet: [520, 768, 899], computer: [900, 1280] };
  for (const width of widths[testInfo.project.name]) {
    await page.setViewportSize({ width, height: 520 });
    const styles = css('miniprogram/app.wxss', width) + css('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss', width);
    await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1">
      <style>body{margin:0}page,view{display:block}${styles}</style>
      <page><view class="page"><view class="admin-workbench">${bars}</view></view></page>`);
    const checks = await page.locator('.hr-tabs').evaluateAll(nodes => nodes.map(node => {
      const frame = node.getBoundingClientRect();
      const rows = new Map();
      let clearance = Infinity, lineCount = 0;
      for (const tab of node.children) {
        const rect = tab.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(tab);
        const text = range.getBoundingClientRect();
        clearance = Math.min(clearance, text.left - rect.left, rect.right - text.right);
        lineCount = Math.max(lineCount, range.getClientRects().length);
        const row = rows.get(rect.top) || [];
        row.push(rect);
        rows.set(rect.top, row);
      }
      const lines = [...rows.values()];
      return {
        count: node.children.length,
        layout: lines.map(row => row.length),
        clearance, lineCount,
        fits: frame.left >= 0 && frame.right <= innerWidth && node.scrollWidth === node.clientWidth,
        even: lines.every(row => Math.abs(row[0].left - frame.left - (frame.right - row[row.length - 1].right)) < 1)
      };
    }));
    expect(checks).toHaveLength(57);
    const layouts = { 4: [2, 2], 5: [3, 2], 6: [3, 3] };
    const invalid = checks.filter(({ count, layout, clearance, lineCount, fits, even }) => {
      const expected = width < 520 && layouts[count] || [count];
      return layout.join() !== expected.join() || clearance < 3 || lineCount !== 1 || !fits || !even;
    });
    expect(invalid, String(width)).toEqual([]);
    await page.screenshot({path:testInfo.outputPath(`personnel-tabs-${width}.png`)});
  }
});
