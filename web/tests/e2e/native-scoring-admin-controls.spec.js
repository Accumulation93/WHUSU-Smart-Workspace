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
