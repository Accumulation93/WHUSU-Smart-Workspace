import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mockApi } from './fixtures.js';
import directoryCopy from '../../src/locales/zh-CN/shared/contactDirectory.js';
import commonCopy from '../../src/locales/zh-CN/shared/common.js';
import contextCopy from '../../src/locales/zh-CN/shared/generated/subpackages/org/pages/identitySwitch/identitySwitch.js';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const audit = read('scripts/ui-audit.js');
const scanner = {};
vm.runInNewContext(audit.slice(audit.indexOf('function tokenizeWxml('), audit.indexOf('function scanWxml(')), scanner);
function viewWithClass(wxml, name) {
  const token = scanner.tokenizeWxml(wxml).find(({ raw }) => /^<view\s/.test(raw) &&
    raw.match(/\bclass="([^"]+)"/)?.[1].split(/\s+/).includes(name));
  expect(token, name).toBeTruthy();
  return token.raw;
}
function styles(name, width) {
  return read(name).replace(/@import\s+['"]([^'"]+)['"];?/g, (_, target) => styles(path.join(path.dirname(name), target), width))
    .replace(/(-?\d+(?:\.\d+)?)rpx\b/g, (_, value) => `${Number(value) * width / 750}px`);
}
const home = 'miniprogram/subpackages/workspace/pages/home/home';

test('native navigation balances short titles and keeps the full brand clear of both controls', async ({ page }) => {
  const base = 'miniprogram/components/ui-navbar/ui-navbar';
  const markup = read(base + '.wxml');
  const content = viewWithClass(markup, 'ui-navbar-heading-content');
  const balance = viewWithClass(markup, 'ui-navbar-heading-balance');
  expect(markup.indexOf(balance)).toBeLessThan(markup.indexOf(content));
  const { brandName } = commonCopy;
  let definition;
  vm.runInNewContext(read(base + '.js'), {
    Component: value => { definition = value; },
    require: createRequire(path.join(root, base + '.js'))
  });
  const capsuleInset = 110;
  for (const width of [320, 360, 375, 390, 519, 520, 768, 900, 1280]) {
    await page.setViewportSize({ width, height: 820 });
    const css = styles('miniprogram/app.wxss', width) + styles(base + '.wxss', width);
    const rows = [];
    for (const title of [brandName.slice(-2), contextCopy.navigationTitle, brandName.slice(-4).repeat(2)]) {
      for (const back of [false, true]) {
        const heading = definition.methods.computeHeading.call({ data: { title } }, { windowWidth: width, capsuleInset }, 'back', back);
        rows.push(`<div class="ui-navbar-bar" style="height:44px">
          ${back ? '<div class="ui-navbar-back"></div>' : ''}
          <div class="ui-navbar-heading" style="left:${heading.left}px;right:${capsuleInset}px;--ui-navbar-title-limit:${heading.fit}px">
            <div class="ui-navbar-heading-balance" style="width:${heading.balance}px"></div>
            <div class="ui-navbar-heading-content">
              <span class="ui-navbar-heading-text">${heading.text}</span>
              <span class="ui-navbar-heading-hint">${brandName.slice(-4)}</span>
            </div>
          </div>
        </div>`);
      }
    }
    await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}body{margin:0}page{display:block}</style><page>${rows.join('')}</page>`);
    const positions = await page.locator('.ui-navbar-bar').evaluateAll(bars => bars.map(bar => {
      const text = bar.querySelector('.ui-navbar-heading-text');
      const box = text.getBoundingClientRect();
      const area = bar.getBoundingClientRect();
      return {
        left: box.left, right: box.right, middle: (box.left + box.right) / 2,
        inset: bar.querySelector('.ui-navbar-back')?.getBoundingClientRect().right || 0,
        lines: Math.round(box.height / parseFloat(getComputedStyle(text).lineHeight)),
        clipped: text.scrollWidth > text.clientWidth + 1 || text.scrollHeight > text.clientHeight + 1,
        top: box.top - area.top, bottom: area.bottom - bar.querySelector('.ui-navbar-heading-hint').getBoundingClientRect().bottom
      };
    }));
    for (const [index, pos] of positions.entries()) {
      expect(pos.lines, String(width)).toBe(1);
      expect(pos.clipped, String(width)).toBe(false);
      expect(pos.left).toBeGreaterThanOrEqual(pos.inset + 6);
      expect(pos.right).toBeLessThanOrEqual(width - capsuleInset + 0.5);
      expect(Math.min(pos.top, pos.bottom)).toBeGreaterThanOrEqual(-0.5);
      if (index < 2 && width >= 390) expect(Math.abs(pos.middle - width / 2)).toBeLessThan(0.5);
    }
  }
});

test('native purpose editors preserve the full input and a separate action row', async ({ page }) => {
  const venue = 'miniprogram/subpackages/venue/pages/venueManage/venueManage';
  for (const width of [320, 390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const css = styles('miniprogram/app.wxss', width) + styles(venue + '.wxss', width);
    for (const variant of ['page', 'dialog']) {
      await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view{display:block}${css}</style>
        <page><view class="page"><view class="card"><view class="${variant === 'dialog' ? 'form-body ui-dialog-stack' : 'field'}">
        <view class="purpose-editor"><input class="field-input" value="Meeting purpose with a long editable description" />
        <view class="purpose-editor-actions"><button class="primary-btn purpose-save-btn">Save</button><button class="secondary-btn purpose-cancel-btn">Cancel</button></view>
        </view></view></view></view></page>`);
      const geometry = await page.locator('.purpose-editor').evaluate(element => {
        const outer = element.getBoundingClientRect(), input = element.querySelector('input').getBoundingClientRect();
        const buttons = [...element.querySelectorAll('button')].map(button => button.getBoundingClientRect());
        return { width: outer.width, inputWidth: input.width, inputBottom: input.bottom, right: outer.right,
          buttons: buttons.map(rect => ({ top: rect.top, right: rect.right, width: rect.width, height: rect.height })) };
      });
      expect(Math.abs(geometry.width - geometry.inputWidth)).toBeLessThan(1);
      expect(geometry.inputWidth).toBeGreaterThan(200);
      expect(geometry.buttons[0].top).toBeGreaterThan(geometry.inputBottom);
      expect(Math.abs(geometry.buttons[0].top - geometry.buttons[1].top)).toBeLessThan(1);
      expect(Math.abs(geometry.buttons[0].width - geometry.buttons[1].width)).toBeLessThan(1);
      for (const button of geometry.buttons) expect(button.right).toBeLessThanOrEqual(geometry.right + 1);
    }
  }
});

for (const width of [390, 768, 1280]) {
  test(`native workspace tabs keep document-flow spacing at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const wxml = read(home + '.wxml');
    const opening = viewWithClass(wxml, 'tabs-card');
    const template = opening.match(/class="([^"]+)"/)[1];
    const expanded = "{{userTabs.length > 4 ? 'workspace-tabs-expanded' : ''}}";
    expect(template).toContain(expanded);
    const inline = opening.match(/style="([^"]+)"/)[1].replace('{{navStickyTopPx}}', '104');
    const css = styles('miniprogram/app.wxss', width) + styles(home + '.wxss', width) + styles('miniprogram/components/contact-directory/contact-directory.wxss', width);
    for (const mode of ['profile', 'directory', 'scoring', 'objective', 'results']) {
      const wideList = mode === 'objective';
      const classes = template.replace(expanded, wideList ? 'workspace-tabs-expanded' : '');
      const tabs = (wideList ? ['Scoring', 'Objective', 'Results', 'Merit', 'Manage'] : ['Profile', 'Directory'])
        .map(label => '<view class="feature-tab">' + label + '</view>').join('');
      await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view,workspace-hero,contact-directory{display:block} ${css}</style>
        <page><div style="height:88px"></div><view class="page">
        <workspace-hero class="workspace-hero-host"><view class="hero">Workspace</view></workspace-hero>
        <view id="tabs" class="${classes}" style="${inline}">${tabs}</view>
        ${mode === 'directory' ? '<contact-directory><view class="directory-stack"><view id="content" class="directory-card">Directory</view></view></contact-directory>' : `<view class="panel-active"><view id="content" class="card ${mode}-card">Content</view></view>`}
        <view style="height:1600px"></view></view></page>`);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('#tabs').evaluate(async el => { await Promise.all(el.getAnimations().map(animation => animation.finished)); });
      const rects = await page.evaluate(() => {
        const tabs = document.querySelector('#tabs'), content = document.querySelector('#content');
        const t = tabs.getBoundingClientRect(), c = content.getBoundingClientRect();
        return { gap: c.top - t.bottom, margin: parseFloat(getComputedStyle(tabs).marginBottom), position: getComputedStyle(tabs).position };
      });
      expect(rects.gap).toBeGreaterThanOrEqual(9);
      expect(Math.abs(rects.gap - rects.margin)).toBeLessThan(1);
      expect(rects.position).toBe(width >= 900 ? 'sticky' : 'relative');
      if (mode === 'profile') await page.screenshot({ path: testInfo.outputPath(`native-spacing-${width}.png`) });
      await page.evaluate(() => window.scrollTo(0, 400));
      if (width >= 900) expect(await page.locator('#tabs').evaluate(el => el.getBoundingClientRect().top)).toBe(104);
    }
  });
}

test('short native score panes keep both answer actions and navigation in reach', async ({ page }) => {
  const base = 'miniprogram/subpackages/scoring/pages/score/score';
  const markup = read(base + '.wxml');
  const screen = viewWithClass(markup, 'score-screen').match(/style="([^"]+)"/)[1];
  expect(viewWithClass(markup, 'target-sticky')).not.toContain('top:');
  const sizes = [[320,284,64], [390,320,88], [390,844,88], [519,330,64], [520,340,64],
    [768,430,64], [844,390,48], [768,1024,64], [1280,320,64], [1280,800,64]];
  for (const [width, height, nav] of sizes) {
    await page.setViewportSize({ width, height });
    const css = styles('miniprogram/app.wxss', width) + styles(base + '.wxss', width);
    const name = commonCopy.brandName.slice(-4);
    await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>
      body{margin:0}page,view,scroll-view{display:block}scroll-view{overflow-y:auto}${css}
      .question-card {animation:none;opacity:1;transform:none}</style>
      <page><div style="height:${nav}px"></div>
        <view class="score-screen score-screen-editable" style="${screen.replaceAll('{{navTopPx}}', String(nav))}">
          <view class="target-sticky target-sticky-show">
            <view class="target-sticky-label">${name}</view><view class="target-sticky-name">${name.repeat(22)}</view>
          </view>
          <scroll-view id="score-scroll" class="score-scroll"><view class="page">
            <view class="question-card question-card-current" style="margin-top:120px">
              <view class="score-display">
                <view class="score-display-placeholder">${name.repeat(2)}</view>
                <view class="score-display-indicator">${name}</view>
              </view>
              <view class="unknown-option-row"><view class="unknown-option ui-choice">${name.repeat(2)}</view></view>
            </view><div style="height:1500px"></div>
          </view></scroll-view>
          <view class="custom-keyboard"><view class="kb-nav-row">
            <view class="kb-nav-btn">Prev</view><view class="kb-nav-display">6</view><view class="kb-nav-btn">Next</view>
          </view><div style="height:520px"></div></view>
        </view>
      </page>`);
    const result = await page.evaluate(() => {
      const el = cls => document.querySelector('.' + cls);
      const rect = cls => el(cls).getBoundingClientRect();
      const head = rect('target-sticky');
      const keyboard = el('custom-keyboard');
      keyboard.scrollTop = keyboard.scrollHeight;
      el('score-scroll').scrollTop = rect('score-display').top - head.bottom - 8;
      const keys = rect('custom-keyboard'), field = rect('score-display'), pane = rect('score-scroll');
      const navRow = rect('kb-nav-row'), group = rect('unknown-option-row'), target = el('target-sticky-name');
      target.scrollTop = target.scrollHeight;
      return {
        nameReachable: target.scrollHeight <= target.scrollTop + target.clientHeight + 1,
        headInColumn: head.right <= pane.right + 1 && head.top >= pane.top - 1,
        navReachable: navRow.top >= keys.top - 1 && navRow.bottom <= keys.bottom + 1,
        answerReachable: field.top >= head.bottom - 1 && group.bottom <= pane.bottom + 1,
        keysSeparate: keys.left >= pane.right - 1 || keys.top >= pane.bottom - 1
      };
    });
    for (const [key, ok] of Object.entries(result)) expect(ok, width + 'x' + height + ' ' + key).toBe(true);
  }
});

test('native landscape scoring keyboard stays below the navigation bar', async ({ page }) => {
  const score = 'miniprogram/subpackages/scoring/pages/score/score';
  const source = read(score + '.wxml');
  const inline = viewWithClass(source, 'score-screen').match(/style="([^"]+)"/)[1].replaceAll('{{navTopPx}}', '88');
  expect(source).toContain('id="score-scroll"');
  expect(source).toContain('scroll-top="{{questionScrollTop}}"');
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1280, 900]]) {
    await page.setViewportSize({ width, height });
    const css = styles('miniprogram/app.wxss', width) + styles(score + '.wxss', width);
    await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view,scroll-view{display:block}scroll-view{overflow-y:auto}${css}</style>
      <page><div style="height:88px"></div><view class="score-screen score-screen-editable" style="${inline}">
      <scroll-view id="score-scroll" class="score-scroll"><view class="page">
      <view class="workspace-hero-host">Workspace</view><view class="score-workspace" style="height:2200px">Questions</view>
      <view id="last">Submit</view></view></scroll-view>
      <view class="custom-keyboard"><view style="height:270px">Keyboard</view></view></view></page>`);
    const bounds = await page.evaluate(() => {
      const pane = document.querySelector('#score-scroll');
      const kb = document.querySelector('.custom-keyboard');
      const top = kb.getBoundingClientRect().top;
      pane.scrollTop = pane.scrollHeight;
      const r = kb.getBoundingClientRect(), body = pane.getBoundingClientRect();
      const last = document.querySelector('#last').getBoundingClientRect();
      return { top, after: r.top, bottom: r.bottom, scroll: pane.scrollTop, root: window.scrollY,
        visible: last.top >= body.top && last.bottom <= body.bottom + 1,
        separate: r.left >= body.right - 1 || r.top >= body.bottom - 1 };
    });
    expect(bounds.top).toBeGreaterThanOrEqual(98);
    expect(bounds.after).toBe(bounds.top);
    expect(bounds.bottom).toBeLessThanOrEqual(height);
    expect(bounds.root).toBe(0);
    expect(bounds.scroll).toBeGreaterThan(500);
    expect(bounds.visible).toBe(true);
    expect(bounds.separate).toBe(true);
  }
});

test('web profile and directory retain a card gap below tabs', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/getContactDirectory', route => route.fulfill({ json: { status: 'success', groups: [] } }));
  await page.goto('/web/hr/profile');
  for (const name of [directoryCopy.profile, directoryCopy.title, directoryCopy.profile]) {
    await page.getByRole('button', { name, exact: true }).click();
    const tabs = page.getByRole('tablist').filter({ has: page.getByRole('button', { name: directoryCopy.profile, exact: true }) });
    await expect(tabs).toHaveCount(1);
    const gap = await tabs.evaluate(el => {
      const next = el.nextElementSibling;
      return next.getBoundingClientRect().top - el.getBoundingClientRect().bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(9);
  }
});

test('native scoring keyboard centers all actions without toggle overflow', async ({ page }) => {
  const base = 'miniprogram/subpackages/scoring/pages/score/score';
  const labels = (await import('../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js')).default;
  const wxml = read(base + '.wxml');
  for (const name of ['kb-action-row','kb-toggle-btn','kb-nav-btn-submit','kb-collapse-btn']) viewWithClass(wxml, name);
  for (const width of [310, 390, 519, 520, 768, 900, 1280, 1920]) {
    await page.setViewportSize({ width, height: 680 });
    const css = styles('miniprogram/app.wxss', width) + styles(base+'.wxss', width);
    await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1">
      <style>body{margin:0}page,view,scroll-view{display:block}${css}</style>
      <page><view class="score-screen score-screen-editable" style="height:580px"><scroll-view class="score-scroll"></scroll-view>
      <view class="custom-keyboard"><view class="kb-action-row">
        <view class="kb-toggle-btn ui-motion-chip"><view class="kb-toggle-switch"><view class="kb-toggle-track"><view class="kb-toggle-thumb kb-toggle-thumb-on"></view></view></view><text class="kb-toggle-label">${labels.copy_acc0866449}</text></view>
        <view class="kb-nav-btn kb-nav-btn-submit ui-motion-chip"><text class="kb-nav-label">${labels.copy_e507a2cd28}</text><text class="kb-nav-arrow">✓</text></view>
        <view class="kb-collapse-btn ui-motion-chip"><text class="kb-collapse-icon">▼ ${labels.copy_8ec888d575}</text></view>
      </view></view></view></page>`);
    const metrics = await page.locator('.kb-action-row').evaluate(row => {
      const box = row.getBoundingClientRect();
      return Array.from(row.children, button => {
        const rect = button.getBoundingClientRect();
        const first = button.firstElementChild.getBoundingClientRect(), last = button.lastElementChild.getBoundingClientRect();
        return {
          offset: Math.abs(rect.left + rect.right - box.left - box.right) / 2,
          center: Math.abs(first.left + last.right - rect.left - rect.right) / 2,
          vertical: Math.abs(last.top + last.bottom - rect.top - rect.bottom) / 2,
          contained: first.left >= rect.left && last.right <= rect.right && first.top >= rect.top && first.bottom <= rect.bottom
        };
      });
    });
    expect(metrics[1].offset).toBeLessThan(1);
    for (const metric of metrics) {
      expect(metric.center).toBeLessThan(1);
      expect(metric.vertical).toBeLessThan(1);
      expect(metric.contained).toBe(true);
    }
  }
});

test('short landscape scoring scrolls keys without moving navigation or submit', async ({ page }) => {
  const base = 'miniprogram/subpackages/scoring/pages/score/score';
  const markup = read(base + '.wxml');
  for (const name of ['kb-nav-row', 'kb-action-row', 'kb-quick-row', 'kb-numpad', 'kb-row']) viewWithClass(markup, name);
  expect(markup).toContain('class="kb-quick-scroll"');
  const labels = (await import('../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/score/score.js')).default;
  const screen = viewWithClass(markup, 'score-screen').match(/style="([^"]+)"/)[1];
  for (const [width, height, nav] of [[520, 340, 64], [640, 320, 64], [844, 390, 48], [900, 320, 64], [915, 412, 48]]) {
    await page.setViewportSize({ width, height });
    const css = styles('miniprogram/app.wxss', width) + styles(base + '.wxss', width);
    for (const quick of [true, false]) {
      const rows = Array.from({ length: quick ? 5 : 4 }, (_, i) =>
        `<view class="${quick ? 'kb-quick-row' : 'kb-row'}">${Array.from({ length: quick ? 5 : 3 }, (_, j) =>
          `<view class="${quick ? 'kb-quick-btn' : 'kb-key'}">${quick ? i * 5 + j - 10.25 : (i * 3 + j) % 10}</view>`).join('')}</view>`).join('');
      await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>
        body{margin:0}page,view,scroll-view{display:block}${css}</style><page><div style="height:${nav}px"></div>
        <view class="score-screen score-screen-editable" style="${screen.replaceAll('{{navTopPx}}', String(nav))}">
          <scroll-view class="score-scroll"></scroll-view><view class="custom-keyboard">
            <view class="kb-nav-row"><view class="kb-nav-btn">${labels.copy_e00c90cadd}</view>
              <view class="kb-nav-display">-10.25</view><view class="kb-nav-btn kb-nav-btn-next">${labels.copy_2699b9317a}</view></view>
            <view class="kb-action-row"><view class="kb-toggle-btn">${labels.copy_acc0866449}</view>
              <view class="kb-nav-btn kb-nav-btn-submit">${labels.copy_e507a2cd28}</view><view class="kb-collapse-btn">${labels.copy_8ec888d575}</view></view>
            ${quick ? `<scroll-view class="kb-quick-scroll">${rows}</scroll-view>` : `<view class="kb-numpad">${rows}</view>`}
          </view></view></page>`);
      const result = await page.locator('.custom-keyboard').evaluate(keyboard => {
        const panel = keyboard.lastElementChild;
        const rect = el => el.getBoundingClientRect();
        const nav = keyboard.querySelector('.kb-nav-row'), submit = keyboard.querySelector('.kb-nav-btn-submit');
        const bounds = rect(keyboard), before = rect(nav), action = rect(submit);
        const visible = box => box.top >= bounds.top - 1 && box.bottom <= bounds.bottom + 1;
        const first = visible(rect(panel.firstElementChild.firstElementChild));
        panel.scrollTop = panel.scrollHeight;
        keyboard.scrollTop = keyboard.scrollHeight;
        const hit = el => {
          const box = rect(el);
          return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        };
        return { first, scrolled: panel.scrollTop > 0, last: visible(rect(panel.lastElementChild.lastElementChild)),
          fixed: rect(nav).top === before.top && rect(submit).top === action.top && visible(before) && visible(action),
          separate: window.innerWidth >= 900 ? rect(panel).top >= action.bottom - 1 : rect(panel).left >= before.right - 1,
          reachable: [...keyboard.querySelectorAll('.kb-action-row > view'), panel.lastElementChild.lastElementChild].every(hit) };
      });
      expect(result, [width, height, quick].join('/')).toEqual({ first: true, scrolled: true, last: true, fixed: true, separate: true, reachable: true });
    }
  }
});
