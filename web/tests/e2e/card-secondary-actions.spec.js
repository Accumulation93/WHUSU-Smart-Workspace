import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ui from '../../src/locales/zh-CN/shared/authorization.js';
import governance from '../../src/locales/zh-CN/shared/adminGovernance.js';
import calendar from '../../src/locales/zh-CN/shared/calendar.js';
import direct from '../../src/locales/zh-CN/shared/approvalDirect.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
function css(file, width) {
  return fs.readFileSync(path.join(root, file), 'utf8')
    .replace(/@import\s+['"]([^'"]+)['"];?/g, (_, target) => css(path.join(path.dirname(file), target), width))
    .replace(/(-?\d+(?:\.\d+)?)rpx\b/g, (_, value) => `${Number(value) * width / 750}px`);
}
const surfaces = [
  { name: 'calendar', style: 'workspace/components/calendar-rules/calendar-rules', host: 'calendar-page', actions: `<view class="link ui-text-action" role="button">${calendar.editAudienceGroup}</view><view class="link ui-text-action" role="button">${calendar.duplicate}</view><view class="link ui-text-action" role="button">${calendar.disabled}</view>` },
  { name: 'audit', style: 'workspace/pages/admin/admin', host: 'page', actions: `<view class="link danger-link audit-record-action ui-text-action" role="button">${governance.deleteConfirm}</view>` },
  { name: 'venue', style: 'venue/pages/venueManage/venueManage', host: 'page venue-manage-page', rowClass: 'booking-secondary-actions', actions: `<button class="secondary-btn link">${direct.directApproveAction}</button><button class="danger-btn link danger">${governance.deleteConfirm}</button>` },
  { name: 'history', style: 'org/pages/authorizationChanges/authorizationChanges', host: 'page permission-page', actions: `<button class="secondary-btn link authorization-compact">${ui.previewRestore}</button>` },
  { name: 'copy', style: 'org/pages/organizationCopy/organizationCopy', host: 'page permission-page copy-page', actions: `<button class="secondary-btn link">${ui.configurationCopy.batch.expand}</button><button class="primary-btn link">${ui.configurationCopy.batch.receive}</button>` }
];

test('native card secondary actions stay compact and right aligned', async ({ page }, testInfo) => {
  const width = page.viewportSize().width;
  for (const surface of surfaces) {
    const styles = css('miniprogram/app.wxss', width) + css('miniprogram/subpackages/' + surface.style + '.wxss', width);
    await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view{display:block}button{font:inherit}${styles}</style><page><view class="${surface.host} calendar-panel"><view class="card permission-card"><view>Example configuration</view><view class="inline-actions list-actions-below card-actions ${surface.rowClass || ''}">${surface.actions}</view></view></view></page>`);
    const row = page.locator('.card-actions');
    const metrics = await row.locator(':scope > *').evaluateAll(nodes => nodes.map(node => {
      const box = node.getBoundingClientRect(), style = getComputedStyle(node);
      return { height: box.height, width: box.width, container: node.parentElement.clientWidth, complete: node.scrollWidth <= node.clientWidth + 1, align: style.alignItems, justify: style.justifyContent };
    }));
    for (const metric of metrics) {
      expect(metric.height, surface.name).toBeGreaterThanOrEqual(26);
      expect(metric.height, surface.name).toBeLessThan(40);
      expect(metric.width, surface.name).toBeLessThan(metric.container * .6);
      expect(metric.complete, surface.name).toBe(true);
      expect(metric.align, surface.name).toBe('center');
      expect(metric.justify, surface.name).toBe('center');
    }
    expect(await row.evaluate(node => {
      const box = node.getBoundingClientRect(), last = node.lastElementChild.getBoundingClientRect();
      return Math.abs(box.right - parseFloat(getComputedStyle(node).paddingRight) - last.right);
    }), surface.name).toBeLessThan(2);
    await page.screenshot({ path: testInfo.outputPath('native-card-' + surface.name + '.png'), fullPage: true, animations: 'disabled' });
    if (['calendar', 'audit'].includes(surface.name)) {
      if (surface.name === 'calendar') await row.evaluate(node => node.classList.add('calendar-actions-disabled'));
      const disabled = row.locator('[role="button"]').first();
      await disabled.evaluate(node => node.setAttribute('aria-disabled', 'true'));
      await expect(disabled).toHaveCSS('opacity', '1');
      await expect(disabled).toHaveCSS('color', 'rgb(101, 117, 139)');
      await expect(disabled).toHaveCSS('background-color', 'rgb(241, 241, 242)');
      await expect(disabled).toHaveCSS('background-image', 'none');
      await expect(disabled).toHaveCSS('box-shadow', 'none');
      await expect(disabled).toHaveCSS('filter', 'none');
    }
  }
});
