import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const nativeCopy = createRequire(import.meta.url)(path.join(root, 'shared/locales/zh-CN/generated/subpackages/scoring/pages/admin/admin.js'));
function nativeCss(file, width) {
  return read(file).replace(/@import\s+['"]([^'"]+)['"];?/g, (_, target) => nativeCss(path.join(path.dirname(file), target), width))
    .replace(/(-?\d+(?:\.\d+)?)rpx\b/g, (_, value) => `${Number(value) * width / 750}px`);
}
const nativePages = [
  '', 'subpackages/main/styles/home.wxss', 'subpackages/main/pages/portal/portal.wxss',
  'subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss', 'subpackages/venue/pages/venueManage/venueManage.wxss',
  'subpackages/org/pages/authorization/authorization.wxss', 'subpackages/org/pages/identityCard/identityCard.wxss',
  'subpackages/org/pages/adminPermissions/adminPermissions.wxss', 'subpackages/scoring/pages/score/score.wxss',
  'subpackages/venue/pages/myVenueBookings/myVenueBookings.wxss'
];
for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
  test(`HR export selection actions use readable standard buttons at ${viewport.width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const toolbar = read('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml');
    expect(toolbar).toContain('button-row ui-action-pair hr-profile-export-quick-actions');
    expect(toolbar).toMatch(/<button class="primary-btn ui-motion-button[^\"]*" catchtap="selectAllHrProfileExportColumns"/);
    expect(toolbar).toMatch(/<button class="secondary-btn ui-motion-button[^\"]*" catchtap="clearHrProfileExportColumns"/);
    await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1"><style>page,view{display:block}${nativeCss('miniprogram/app.wxss', viewport.width)}${nativeCss('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss', viewport.width)}</style><page><view class="ui-overlay"><view class="ui-dialog-shell ui-dialog-shell--complex ui-dialog-shell--grid"><view class="ui-dialog-header"><view class="ui-dialog-title">${nativeCopy.copy_b26bdbb604}</view></view><view class="ui-dialog-body ui-dialog-content"><view class="hr-profile-export-toolbar"><span class="hr-profile-export-count">${nativeCopy.copy_801a88e4a1} 28 ${nativeCopy.copy_4a8754e628}</span><view class="button-row ui-action-pair hr-profile-export-quick-actions"><button id="select" class="primary-btn ui-motion-button">${nativeCopy.copy_00c8a8f256}</button><button id="clear" class="secondary-btn ui-motion-button">${nativeCopy.copy_6888d59833}</button></view></view></view></view></view></page>`);
    expect(await page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect(page.locator('#select')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(page.locator('#clear')).toHaveCSS('color', 'rgb(30, 41, 59)');
    const bounds = await page.locator('.hr-profile-export-quick-actions button').evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth,
        align: style.alignItems, justify: style.justifyContent, background: style.backgroundImage };
    }));
    expect(Math.abs(bounds[0].y - bounds[1].y)).toBeLessThan(1);
    for (const box of bounds) {
      expect(box.height).toBeGreaterThanOrEqual(40);
      expect(box.height).toBeLessThanOrEqual(52);
      expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
      expect(box.align).toBe('center');
      expect(box.justify).toBe('center');
      expect(box.background).toContain('linear-gradient');
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    }
    await page.screenshot({ path: testInfo.outputPath('hr-export-buttons.png') });
  });
}
for (const width of [320, 390, 768, 1280]) {
  test(`secondary button colors stay consistent across native pages at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const file of nativePages) {
      await page.setContent(`<style>page,view{display:block}${nativeCss('miniprogram/app.wxss', width)}${file ? nativeCss('miniprogram/' + file, width) : ''}</style><page><view class="page permission-page identity-card"><button id="ordinary" class="secondary-btn identity-card-refresh">Cancel</button><button id="disabled" class="secondary-btn" disabled>Cancel</button><button id="danger" class="danger-btn">Delete</button></view></page>`);
      await expect(page.locator('#ordinary'), file).toHaveCSS('color', 'rgb(30, 41, 59)');
      await expect(page.locator('#disabled'), file).toHaveCSS('color', 'rgb(101, 117, 139)');
      await expect(page.locator('#danger'), file).toHaveCSS('color', 'rgb(255, 255, 255)');
      const extraClass = file.includes('adminWorkbenchStyles') ? 'hr-template-action'
        : file.includes('/score/') ? 'kb-quick-btn'
          : file.includes('/adminPermissions/') ? 'permission-secondary' : '';
      if (extraClass) {
        await page.locator('#ordinary').evaluate((element, value) => { element.className = value; }, extraClass);
        await expect(page.locator('#ordinary'), extraClass).toHaveCSS('color', 'rgb(30, 41, 59)');
      }
      if (file.includes('/myVenueBookings/')) {
        await page.locator('#ordinary').evaluate(element => {
          const link = document.createElement('text');
          link.id = 'navigation'; link.className = 'header-nav-btn'; link.textContent = 'Open';
          element.replaceWith(link);
        });
        await expect(page.locator('#navigation')).toHaveCSS('color', 'rgb(37, 99, 235)');
        await expect(page.locator('#navigation')).toHaveCSS('background-color', 'rgba(219, 234, 254, 0.76)');
      }
    }
  });
  test(`secondary web controls keep disabled and selected colors at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.setContent(`<style>${['tokens', 'components', 'authorization'].map(name => read(`web/src/styles/${name}.css`)).join('\n')}</style><main class="authorization-workspace"><button id="ordinary" class="btn btn-secondary">Cancel</button><button id="disabled" class="btn btn-secondary" disabled>Cancel</button><div class="choice-grid"><button id="selected" class="btn btn-secondary selected">Selected</button></div><button id="danger" class="btn btn-danger">Delete</button></main>`);
    await expect(page.locator('#ordinary')).toHaveCSS('color', 'rgb(30, 41, 59)');
    await expect(page.locator('#disabled')).toHaveCSS('color', 'rgb(101, 117, 139)');
    await expect(page.locator('#selected')).not.toHaveCSS('color', 'rgb(30, 41, 59)');
    await expect(page.locator('#danger')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await page.locator('#ordinary').evaluate(element => { element.className = 'btn-quiet'; });
    await expect(page.locator('#ordinary')).toHaveCSS('color', 'rgb(30, 41, 59)');
    await page.locator('main').evaluate(element => { element.className = ''; });
    await expect(page.locator('#ordinary')).toHaveCSS('color', 'rgb(30, 41, 59)');
  });
}
