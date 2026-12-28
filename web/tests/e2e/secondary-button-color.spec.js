import { test, expect } from '@playwright/test';
import { expectCompactAction, expectSolidAction, expectWhiteGlassAction, nativeActionClasses, nativeActionSamples } from './actionSurface.js';
import scoring from '../../src/locales/zh-CN/shared/scoringExtension.js';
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
const nativeSecondaryFill = 'linear-gradient(135deg, rgba(255, 255, 255, 0.92) 0%, rgba(235, 243, 255, 0.86) 100%)';
async function expectNativeSecondary(button) {
  const surface = await button.evaluate(node => {
    const style = getComputedStyle(node);
    return {
      background: style.backgroundImage, color: style.color, border: style.borderColor,
      visibleEdges: ['Top', 'Right', 'Bottom', 'Left'].every(side =>
        parseFloat(style['border' + side + 'Width']) > 0 && style['border' + side + 'Style'] === 'solid'),
      shadow: style.boxShadow, filter: style.filter, opacity: style.opacity, mask: style.maskImage
    };
  });
  expect(surface).toEqual({
    background: nativeSecondaryFill, color: 'rgb(30, 41, 59)', border: 'rgba(191, 219, 254, 0.8)',
    visibleEdges: true, shadow: 'none', filter: 'none', opacity: '1', mask: 'none'
  });
}
const nativePages = [
  '', 'subpackages/main/styles/home.wxss', 'subpackages/main/pages/portal/portal.wxss',
  'subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss', 'subpackages/venue/pages/venueManage/venueManage.wxss',
  'subpackages/org/pages/authorization/authorization.wxss', 'subpackages/org/pages/identityCard/identityCard.wxss',
  'subpackages/org/pages/adminPermissions/adminPermissions.wxss', 'subpackages/scoring/pages/score/score.wxss',
  'subpackages/venue/pages/myVenueBookings/myVenueBookings.wxss'
];
for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
  test(`mini program pressed actions keep their shared surfaces at ${viewport.width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const samples = nativeActionSamples();
    expect(samples.length).toBeGreaterThan(0);
    const styles = nativeCss('miniprogram/app.wxss', viewport.width);
    await page.setContent(`<style>${styles}*{transition:none!important;animation:none!important}</style><page></page>`);
    const failures = await page.evaluate(rows => {
      const host = document.querySelector('page');
      const buttons = rows.map(({ tag, classes }) => {
        const node = document.createElement(tag);
        node.className = classes.join(' ');
        host.appendChild(node);
        return node;
      });
      return buttons.flatMap((node, index) => {
        const { opacity, boxShadow, filter, backgroundColor, backgroundImage, color } = getComputedStyle(node);
        const primary = node.matches('.primary-btn:not(.ui-choice-mode),.action-btn.primary,.pending-action-link.approve,.ui-action-primary');
        const compact = node.classList.contains('ui-action-compact');
        const danger = node.classList.contains('ui-action-danger');
        const wrongFill = primary && backgroundColor !== 'rgb(42, 97, 220)' ||
          compact && (!backgroundImage.startsWith('linear-gradient(') || color !== (danger ? 'rgb(220, 38, 38)' : 'rgb(37, 99, 235)'));
        if (!wrongFill && opacity === '1' && boxShadow === 'none' && filter === 'none') return [];
        return [{ ...rows[index], opacity, boxShadow, filter, backgroundColor, backgroundImage, color }];
      });
    }, samples);
    expect(failures).toEqual([]);

    const activity = 'subpackages/scoring/pages/admin/components/activityPanel/activityPanel';
    const compact = samples.filter(row => row.source.startsWith(activity + '.wxml:') && row.classes.includes('ui-action-compact'));
    const labels = scoring.activityActions;
    const render = (row, label) => `<${row.tag} class="${nativeActionClasses(row)}" role="button">${label}</${row.tag}>`;
    const lines = read('miniprogram/' + activity + '.wxml').split('\n');
    const sourceLine = row => lines[Number(row.source.split(':').at(-1)) - 1];
    const list = ['setCurrentActivity', 'editActivity', 'toggleActivityPause', 'deleteActivity'].map(handler =>
      compact.find(row => sourceLine(row).includes('bindtap="' + handler + '"')));
    const object = compact.filter(row => sourceLine(row).includes('toggleActivityObjectEditor') || sourceLine(row).includes('removeActivityObject'));
    expect(list.map(row => row.classes.includes('ui-action-danger'))).toEqual([false, false, false, true]);
    expect(object.map(row => row.classes.includes('ui-action-danger'))).toEqual([false, true]);
    const cards = list.map((row, index) => render(row, [labels.current, labels.edit, labels.pause, labels.delete][index])).join('');
    const actions = object.map((row, index) => render(row, index ? scoring.deleteObject : labels.edit)).join('');
    await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1">
      <style>body{margin:0}page,view{display:block}${styles}
      ${nativeCss('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss', viewport.width)}
      ${nativeCss('miniprogram/' + activity + '.wxss', viewport.width)}</style>
      <page><view class="page"><view class="workbench-content"><view class="section-stack">
      <view class="activity-object-card"><view class="activity-object-name">${scoring.object}</view>
      <view class="chip-row"><view class="status-chip">${scoring.customObjects}</view></view>
      <view class="activity-object-actions">${actions}</view></view>
      <view class="list-card"><view class="list-title">${nativeCopy.copy_01e16cdd90}</view>
      <view class="list-item list-item-stacked"><view class="list-main">
      <view class="chip-row"><view class="status-chip">${nativeCopy.copy_52e124d1bc}</view></view>
      <view class="inline-actions list-actions-below card-actions">${cards}</view></view></view></view>
      </view></view></view></page>`);
    const buttons = page.locator('.ui-action-compact');
    await expect(buttons).toHaveCount(6);
    for (const [index, button] of (await buttons.all()).entries()) {
      const danger = index === 1 || index === 5;
      await expect(button).toHaveCSS('background-image', danger
        ? 'linear-gradient(135deg, rgba(254, 242, 242, 0.94), rgba(254, 226, 226, 0.78))'
        : 'linear-gradient(135deg, rgba(239, 246, 255, 0.92), rgba(219, 234, 254, 0.72))');
      await expect(button).toHaveCSS('border-top-color', danger ? 'rgba(252, 165, 165, 0.58)' : 'rgba(147, 197, 253, 0.58)');
      await expect(button).toHaveCSS('box-shadow', /^rgba\(255, 255, 255, 0\.72\) 0px [\d.]+px 0px 0px inset$/);
      await expect(button).toHaveCSS('align-items', 'center');
      await expect(button).toHaveCSS('justify-content', 'center');
      expect(await button.evaluate(node => node.scrollWidth <= node.clientWidth + 1 &&
        node.scrollHeight <= node.clientHeight + 1 && node.getBoundingClientRect().right <= innerWidth + 1)).toBe(true);
    }
    for (const row of await page.locator('.activity-object-actions, .card-actions').all()) {
      const spacing = await row.evaluate(node => {
        const boxes = [...node.children].map(child => child.getBoundingClientRect());
        const tag = node.previousElementSibling.getBoundingClientRect();
        return Math.min(boxes[0].top - tag.bottom, ...boxes.slice(1).map((box, index) =>
          box.top >= boxes[index].bottom ? box.top - boxes[index].bottom : box.left - boxes[index].right));
      });
      expect(spacing).toBeGreaterThanOrEqual(4);
    }
    await page.locator('.section-stack').screenshot({ path: testInfo.outputPath('native-compact-activity.png') });
    await buttons.evaluateAll(nodes => nodes.forEach(node => node.setAttribute('aria-disabled', 'true')));
    for (const button of await buttons.all()) {
      await expect(button).toHaveCSS('background-image', 'none');
      await expect(button).toHaveCSS('background-color', 'rgb(241, 241, 242)');
      await expect(button).toHaveCSS('color', 'rgb(101, 117, 139)');
      await expect(button).toHaveCSS('box-shadow', 'none');
    }
  });

  test(`HR export selection actions use readable standard buttons at ${viewport.width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize(viewport);
    const toolbar = read('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchContent.wxml');
    expect(toolbar).toContain('button-row ui-action-pair hr-profile-export-quick-actions');
    expect(toolbar).toMatch(/<button class="primary-btn ui-motion-button[^\"]*" catchtap="selectAllHrProfileExportColumns"/);
    expect(toolbar).toMatch(/<button class="secondary-btn ui-motion-button[^\"]*" catchtap="clearHrProfileExportColumns"/);
    await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1">
      <style>body{margin:0}page,view,scroll-view{display:block}
      ${nativeCss('miniprogram/app.wxss', viewport.width)}
      ${nativeCss('miniprogram/subpackages/scoring/pages/admin/adminWorkbenchStyles.wxss', viewport.width)}</style>
      <page><view class="modal-mask ui-overlay">
        <view class="modal-card hr-profile-export-modal ui-dialog-shell ui-dialog-shell--complex ui-dialog-shell--grid">
          <view class="modal-header ui-dialog-header">
            <view><view class="modal-title">${nativeCopy.copy_b26bdbb604}</view>
              <view class="hr-profile-export-note">${nativeCopy.copy_b32daeb84f}</view></view>
            <view class="modal-close ui-motion-chip ui-action-close">${nativeCopy.copy_09614cef6c}</view>
          </view>
          <scroll-view class="modal-body hr-profile-export-body ui-dialog-body ui-dialog-content ui-dialog-scroll--fill ui-dialog-scroll--natural">
            <view class="hr-profile-export-content ui-dialog-scroll-content">
              <view class="hr-profile-export-toolbar">
                <text class="hr-profile-export-count">${nativeCopy.copy_801a88e4a1} 28 ${nativeCopy.copy_4a8754e628}</text>
                <view class="button-row ui-action-pair hr-profile-export-quick-actions">
                  <button id="select" class="primary-btn ui-motion-button">${nativeCopy.copy_00c8a8f256}</button>
                  <button id="clear" class="secondary-btn ui-motion-button">${nativeCopy.copy_6888d59833}</button>
                </view>
              </view>
            </view>
          </scroll-view>
          <view class="button-row ui-action-pair hr-profile-export-footer ui-dialog-footer">
            <button id="cancel" class="secondary-btn ui-motion-button">${nativeCopy.copy_06dbb49961}</button>
            <button id="export" class="primary-btn ui-motion-button">${nativeCopy.copy_8bad1e0cda}</button>
          </view>
        </view>
      </view></page>`);
    await expectNativeSecondary(page.locator('#cancel'));
    await expect(page.locator('#export')).toHaveCSS('background-color', 'rgb(48, 107, 236)');
    expect(await page.evaluate(() => window.innerWidth)).toBe(viewport.width);
    await expect(page.locator('#select')).toHaveCSS('color', 'rgb(248, 250, 255)');
    await expect(page.locator('#select')).toHaveCSS('background-color', 'rgb(48, 107, 236)');
    await expectNativeSecondary(page.locator('#clear'));
    await expect(page.locator('#select')).toHaveCSS('background-clip', 'border-box');
    await expect(page.locator('#clear')).toHaveCSS('color', 'rgb(30, 41, 59)');
    const bounds = await page.locator('.hr-profile-export-quick-actions button').evaluateAll(elements => elements.map(element => {
      const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height, scrollWidth: element.scrollWidth, clientWidth: element.clientWidth,
        align: style.alignItems, justify: style.justifyContent, background: style.backgroundImage };
    }));
    expect(Math.abs(bounds[0].y - bounds[1].y)).toBeLessThan(1);
    expect(bounds.map(box => box.background)).toEqual(['none', nativeSecondaryFill]);
    for (const box of bounds) {
      expect(box.height).toBeGreaterThanOrEqual(40);
      expect(box.height).toBeLessThanOrEqual(52);
      expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
      expect(box.align).toBe('center');
      expect(box.justify).toBe('center');
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    }
    await page.screenshot({ path: testInfo.outputPath('hr-export-buttons.png') });
    await page.locator('#clear').evaluate(button => button.classList.add('ui-press-button'));
    await expectNativeSecondary(page.locator('#clear'));
    await page.locator('#clear').evaluate(button => { button.disabled = true; });
    await expect(page.locator('#clear')).toHaveCSS('background-image', 'none');
    await expect(page.locator('#clear')).toHaveCSS('background-color', 'rgb(241, 241, 242)');
    await expect(page.locator('#clear')).toHaveCSS('border-top-color', 'rgb(222, 223, 225)');
    await page.locator('#select').evaluate(button => { button.disabled = true; });
    await expect(page.locator('#select')).toHaveCSS('color', 'rgb(101, 117, 139)');
    await expect(page.locator('#select')).toHaveCSS('background-color', 'rgb(241, 241, 242)');
  });
}
for (const width of [320, 390, 768, 1280]) {
  test(`secondary button colors stay consistent across native pages at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const file of nativePages) {
      await page.setContent(`<style>page,view{display:block}${nativeCss('miniprogram/app.wxss', width)}${file ? nativeCss('miniprogram/' + file, width) : ''}</style><page><view class="page permission-page identity-card"><button id="ordinary" class="secondary-btn identity-card-refresh">Cancel</button><button id="disabled" class="secondary-btn" disabled>Cancel</button><button id="danger" class="danger-btn">Delete</button></view></page>`);
      await expectNativeSecondary(page.locator('#ordinary'));
      await expect(page.locator('#disabled'), file).toHaveCSS('color', 'rgb(101, 117, 139)');
      await expect(page.locator('#disabled'), file).toHaveCSS('background-image', 'none');
      await expect(page.locator('#danger'), file).toHaveCSS('background-color', 'rgb(239, 68, 68)');
      await expect(page.locator('#danger'), file).toHaveCSS('color', 'rgb(255, 255, 255)');
      const extraClass = file.includes('adminWorkbenchStyles') ? 'hr-template-action'
        : file.includes('/score/') ? 'kb-quick-btn'
          : file.includes('/adminPermissions/') ? 'permission-secondary' : '';
      if (extraClass) {
        await page.locator('#ordinary').evaluate((element, value) => { element.className = value; }, extraClass);
        await expectNativeSecondary(page.locator('#ordinary'));
      }
      if (file.includes('/myVenueBookings/')) {
        const navigation = nativeActionSamples().find(row => row.source.startsWith(file.replace('.wxss', '.wxml:')) && row.classes.includes('header-nav-btn'));
        expect(navigation.classes).toContain('ui-action-compact');
        await page.locator('#ordinary').evaluate((element, classes) => {
          const link = document.createElement('text');
          link.id = 'navigation'; link.className = classes; link.textContent = 'Open';
          element.replaceWith(link);
        }, nativeActionClasses(navigation));
        await expect(page.locator('#navigation')).toHaveCSS('color', 'rgb(37, 99, 235)');
        await expect(page.locator('#navigation')).toHaveCSS('background-image', 'linear-gradient(135deg, rgba(239, 246, 255, 0.92), rgba(219, 234, 254, 0.72))');
      }
    }
  });
  test(`secondary web controls keep disabled and selected colors at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.setContent(`<style>${['tokens', 'components', 'authorization'].map(name => read(`web/src/styles/${name}.css`)).join('\n')}</style><main class="authorization-workspace"><button id="ordinary" class="btn btn-secondary">Cancel</button><button id="disabled" class="btn btn-secondary" disabled>Cancel</button><div class="choice-grid"><button id="selected" class="btn btn-secondary selected">Selected</button></div><button id="danger" class="btn btn-danger">Delete</button></main>`);
    await expectWhiteGlassAction(page.locator('#ordinary'));
    await expectSolidAction(page.locator('#disabled'));
    await expect(page.locator('#disabled')).toHaveCSS('color', 'rgb(101, 117, 139)');
    await expect(page.locator('#selected')).not.toHaveCSS('color', 'rgb(30, 41, 59)');
    await expect(page.locator('#danger')).toHaveCSS('color', 'rgb(255, 255, 255)');
    const action = page.locator('#ordinary');
    await action.hover();
    await page.mouse.down();
    try {
      await expectSolidAction(action);
      await expect(action).toHaveCSS('background-color', 'rgb(245, 245, 246)');
    } finally {
      await page.mouse.up();
    }
    await expectWhiteGlassAction(action);
    await action.evaluate(element => { element.className = 'btn-quiet'; });
    await expectCompactAction(action);
    await page.locator('main').evaluate(element => { element.className = ''; });
    await expectCompactAction(action);
    await action.evaluate(element => { element.setAttribute('aria-pressed', 'false'); });
    await expectSolidAction(action);
    await expect(action).toHaveCSS('color', 'rgb(30, 41, 59)');
    await action.evaluate(element => { element.setAttribute('aria-pressed', 'true'); });
    await expect(action).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(action).toHaveCSS('background-image', /linear-gradient/);
  });
}

test('compact actions wrap, drop the highlight on press and return to neutral when disabled', async ({ page }, testInfo) => {
  const styles = ['tokens', 'components', 'parity'].map(name => read(`web/src/styles/${name}.css`)).join('\n');
  await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1"><style>${styles}</style>
    <article class="card" style="max-width: 290px">
      <div class="card-actions">
        <button class="btn-quiet" aria-expanded="false">Edit</button>
        <button class="ui-action-compact ui-action-danger">Delete</button>
        <button class="btn btn-secondary ui-action-compact">${'Action'.repeat(16)}</button>
        <button class="btn btn-secondary btn-small ui-action-danger">${'Remove'.repeat(16)}</button>
      </div>
    </article>`);
  const buttons = page.locator('.card-actions button');
  await expect(buttons).toHaveCount(4);
  for (const [index, button] of (await buttons.all()).entries()) {
    await expectCompactAction(button, index % 2 === 1);
    await button.hover();
    await page.mouse.down();
    try {
      await expectCompactAction(button, index % 2 === 1, true);
    } finally {
      await page.mouse.up();
    }
    expect(await button.evaluate(node => node.scrollWidth <= node.clientWidth + 1 &&
      node.scrollHeight <= node.clientHeight + 1 && node.offsetWidth <= node.parentElement.clientWidth + 1)).toBe(true);
  }
  await page.locator('article').screenshot({ path: testInfo.outputPath('compact-actions.png') });
  await buttons.evaluateAll(nodes => nodes.forEach(node => { node.disabled = true; }));
  for (const button of await buttons.all()) {
    await expectSolidAction(button);
    await expect(button).toHaveCSS('color', 'rgb(101, 117, 139)');
    await expect(button).toHaveCSS('background-color', 'rgb(242, 243, 245)');
  }
});
