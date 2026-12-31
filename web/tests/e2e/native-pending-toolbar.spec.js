import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const require = createRequire(import.meta.url);
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const auditSource = read('scripts/ui-audit.js');
const scanner = {};
vm.runInNewContext(auditSource.slice(auditSource.indexOf('function tokenizeWxml('), auditSource.indexOf('function scanWxml(')), scanner);

function fragment(file, className) {
  const source = read(file);
  const tokens = scanner.tokenizeWxml(source);
  const first = tokens.findIndex(token => token.raw.includes(`class="${className}"`));
  if (first < 0) throw new Error(`Missing ${className}: ${file}`);
  let depth = 0;
  for (let index = first; index < tokens.length; index += 1) {
    if (/^<view\b/.test(tokens[index].raw)) depth += 1;
    if (/^<\/view>/.test(tokens[index].raw)) depth -= 1;
    if (!depth) return source.slice(tokens[first].index, tokens[index].index + tokens[index].raw.length);
  }
  throw new Error(`Unclosed ${className}: ${file}`);
}

function css(file, width) {
  return read(file)
    .replace(/@import\s+['"]([^'"]+)['"];?/g, (_, target) => css(path.join(path.dirname(file), target), width))
    .replace(/(-?\d+(?:\.\d+)?)rpx\b/g, (_, value) => `${Number(value) * width / 750}px`);
}

const venue = 'miniprogram/subpackages/venue/';
const audit = 'miniprogram/subpackages/audit/';
const metric = 'miniprogram/components/metric-board/metric-board';
const { buildAuditBoard } = require(path.join(root, 'shared/workflowBoard.js'));
const boardCopy = require(path.join(root, 'shared/locales/zh-CN/workflowBoard.js')).audit;
const cases = [
  { name: 'ordinary', file: `${venue}pages/venueBooking/venueBooking`, locale: 'venue/pages/venueBooking/venueBooking', styles: [] },
  { name: 'management', file: `${venue}components/pendingApprovals/pendingApprovals`, locale: 'venue/pages/pendingVenueApprovals/pendingVenueApprovals', styles: [`${venue}pages/venueManage/venueManage.wxss`] },
  { name: 'audit', file: `${audit}pages/pendingApprovals/pendingApprovals`, locale: 'audit/pages/pendingApprovals/pendingApprovals', styles: [] }
];

async function render(page, size, item, state = {}) {
  const data = {
    localeCopy: require(path.join(root, `shared/locales/zh-CN/generated/subpackages/${item.locale}.js`)),
    pending: [], pendingBoard: null, loadError: '', lastUpdateTime: '', loading: false, hasActiveAssignment: true, canCreateVenueResources: true,
    venueSaving: false, deletingVenue: '', historyAvailable: true,
    ...state
  };
  const interpolate = (source, values) => source.replace(/\{\{([\s\S]*?)\}\}/g, (_, expression) => {
    if (expression.startsWith('pendingBoard.') && !values.pendingBoard) return '';
    return String(vm.runInNewContext(expression, values));
  });
  const markup = interpolate(fragment(`${item.file}.wxml`, item.className || 'pending-toolbar'), data);
  const compact = data.pendingBoard && interpolate(fragment(`${metric}.wxml`, 'metric-board metric-compact'),
    { model: data.pendingBoard, item: {} });
  const sheets = ['miniprogram/app.wxss', ...item.styles, `${item.cssFile || item.file}.wxss`];
  if (compact) sheets.push(`${metric}.wxss`);
  await page.setViewportSize(size);
  await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view{display:block}${sheets.map(file => css(file, size.width)).join('\n')}*{animation:none!important;transition:none!important}</style><page><view class="page"><view class="card">${markup}</view></view></page>`);
  await page.evaluate(content => {
    const board = document.querySelector('metric-board');
    if (board && content) {
      const title = [...board.childNodes];
      board.innerHTML = content;
      board.querySelector('slot').replaceWith(...title);
    }
    for (const node of document.querySelectorAll('*')) {
      const condition = node.getAttribute('wx:if');
      if (condition !== null) {
        if (['false', 'undefined', 'null', '0', ''].includes(condition)) node.remove();
        else if (node.nextElementSibling?.hasAttribute('wx:else')) node.nextElementSibling.remove();
      }
      if (node.getAttribute('disabled') === 'false') node.removeAttribute('disabled');
    }
  }, compact);
}

for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
  for (const item of cases) {
    test(`native ${item.name} empty pending toolbar keeps compact inline actions at ${size.width}px`, async ({ page }) => {
      await render(page, size, item);
      await expect(page.locator('metric-board')).toHaveCount(0);
      const buttons = page.locator('.pending-toolbar-action');
      await expect(buttons).toHaveCount(item.name === 'audit' ? 1 : 2);
      const boxes = await buttons.evaluateAll(nodes => nodes.map(node => {
        const rect = node.getBoundingClientRect();
        return { top: rect.top, right: rect.right, width: rect.width, height: rect.height, disabled: node.disabled };
      }));
      const row = await page.locator('.pending-toolbar').boundingBox();
      for (const box of boxes) {
        expect(box.disabled).toBe(false);
        expect(box.height).toBeGreaterThanOrEqual((size.width < 520 ? 60 * size.width / 750 : size.width < 900 ? 34 : 32) - 1);
        expect(box.height).toBeLessThan(42);
        expect(box.right).toBeLessThanOrEqual(row.x + row.width + 1);
        expect(Math.abs(box.top - boxes[0].top)).toBeLessThan(1);
      }
      const title = await page.locator('.pending-toolbar > .section-title').boundingBox();
      expect(Math.abs(title.y + title.height / 2 - boxes[0].top - boxes[0].height / 2)).toBeLessThan(1);
      await render(page, size, item, { loading: true });
      await expect(page.locator('[bindtap="loadData"], [bindtap="loadPendingData"]')).toBeDisabled();
      if (item.name === 'ordinary') {
        await render(page, size, item, { historyAvailable: false });
        await expect(page.locator('[bindtap="goApprovalHistory"]')).toHaveCount(0);
        await expect(page.locator('[bindtap="loadPendingData"]')).toBeEnabled();
      }
      if (item.name === 'audit') {
        await render(page, size, item, { hasActiveAssignment: false });
        await expect(page.locator('[bindtap="loadData"]')).toBeDisabled();
      }
    });
  }

  test(`native audit totals and refresh share the pending toolbar at ${size.width}px`, async ({ page }) => {
    const item = cases.find(entry => entry.name === 'audit');
    const labels = require(path.join(root, `shared/locales/zh-CN/generated/subpackages/${item.locale}.js`));
    const pending = Array.from({ length: 10 }, (_, index) => ({ round: index < 2 ? 2 : 1 }));
    const pendingBoard = buildAuditBoard(pending, boardCopy, labels);
    await render(page, size, item, { pending, pendingBoard });
    const row = page.locator('.pending-toolbar');
    const refresh = row.locator('[bindtap="loadData"]');
    await expect(refresh).toBeEnabled();
    await expect(row.locator('.section-title')).toHaveText(labels.copy_5aaf844f1e);
    await expect(row.locator('.metric-number')).toHaveText('10');
    await expect(row.locator('.metric-note')).toHaveText(boardCopy.resubmitted(2));
    await expect(row.locator('.metric-legend, .metric-track')).toHaveCount(0);
    const summary = await row.locator('.metric-compact').boundingBox();
    const button = await refresh.boundingBox();
    const toolbar = await row.boundingBox();
    expect(summary.x + summary.width).toBeLessThanOrEqual(button.x);
    expect(button.x + button.width).toBeLessThanOrEqual(toolbar.x + toolbar.width + 1);
    expect(Math.abs(summary.y + summary.height / 2 - button.y - button.height / 2)).toBeLessThan(1);
    await render(page, size, item, { pending, pendingBoard, loading: true });
    await expect(row.locator('metric-board')).toHaveCount(0);
    await expect(refresh).toBeDisabled();
  });

  test(`native venue add leaves space for heading at ${size.width}px`, async ({ page }) => {
    const header = {
      file: `${venue}pages/venueManage/venueManagementContent`,
      cssFile: `${venue}pages/venueManage/venueManage`,
      className: 'panel-head', locale: 'venue/pages/venueManage/venueManage', styles: []
    };
    const edit = {
      canEditVenueResources: true, authorizationEnforced: true,
      actionCapabilities: { 'venue.openRules.update': true, 'venue.approvals.update': true }
    };
    await render(page, size, header, edit);
    await expect(page.locator('.panel-note')).toBeVisible();
    const button = await page.locator('.panel-add-btn').boundingBox();
    const title = await page.locator('.panel-title-group').boundingBox();
    expect(button.height).toBeGreaterThanOrEqual((size.width < 520 ? 82 * size.width / 750 : 44) - 1);
    expect(button.height).toBeLessThan(49);
    expect(button.width).toBeLessThan(150);
    expect(title.width).toBeGreaterThan(button.width);
    expect(title.x + title.width).toBeLessThan(button.x);
    console.log(JSON.stringify({ viewport: size.width, button, title }));
    await render(page, size, header, { ...edit, actionCapabilities: { 'venue.openRules.update': true } });
    await expect(page.locator('.panel-note')).toHaveCount(0);
    await expect(page.locator('.panel-add-btn')).toBeVisible();
    await render(page, size, header, { canEditVenueResources: false, canCreateVenueResources: false });
    await expect(page.locator('.panel-title-group')).toBeVisible();
    await expect(page.locator('.panel-note, .panel-add-btn')).toHaveCount(0);
  });
}

const listPages = [
  `${venue}pages/venueApprovalHistory/venueApprovalHistory`,
  `${venue}pages/myVenueBookings/myVenueBookings`,
  `${venue}pages/pendingVenueApprovals/pendingVenueApprovals`,
  `${audit}pages/myApprovalHistory/myApprovalHistory`,
  `${audit}pages/mySubmissions/mySubmissions`,
  `${audit}pages/pendingApprovals/pendingApprovals`
];

for (const size of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 800 }]) {
  test(`native history and work lists share the full page width at ${size.width}px`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const file of listPages) {
      const token = scanner.tokenizeWxml(read(`${file}.wxml`))
        .find(item => item.raw.startsWith('<view class="page '));
      expect(token).toBeTruthy();
      const className = token.raw.match(/class="([^"]+)"/)[1];
      await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}page,view{display:block}${css('miniprogram/app.wxss', size.width)}</style><page><view class="${className}"><view class="card"></view></view></page>`);
      const layout = await page.locator('.page').evaluate(element => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, width: rect.width, right: rect.right };
      });
      const expectedWidth = size.width < 520 ? size.width : size.width < 900 ? 760 : 1180;
      expect(layout.width).toBeGreaterThanOrEqual(expectedWidth - 1);
      expect(Math.abs(layout.left - (size.width - layout.width) / 2)).toBeLessThan(1);
      expect(layout.right).toBeLessThanOrEqual(size.width + 1);
    }
  });
}

// This checks the WXSS projection. Native keyboard and scroll gestures still need device verification.
test('venue approval long fields fit and the final comment stays reachable above the keyboard', async ({ page }) => {
  const solo = { ...cases[1], styles: [`${venue}pages/pendingVenueApprovals/pendingVenueApprovals.wxss`] };
  for (const item of [cases[0], cases[1], solo]) {
    const copy = require(path.join(root, `shared/locales/zh-CN/generated/subpackages/${item.locale}.js`));
    const source = read(`${item.file}.wxml`);
    const tokens = scanner.tokenizeWxml(source);
    const portal = tokens.findIndex(token => token.raw.startsWith('<viewport-portal ') && token.raw.includes('{{approvalVisible}}'));
    expect(portal).toBeGreaterThanOrEqual(0);
    const dialog = tokens.slice(portal, tokens.findIndex((token, i) => i > portal && token.raw === '</viewport-portal>'));
    const scroll = dialog.findIndex(token => token.raw.startsWith('<scroll-view '));
    const end = dialog.findIndex(token => token.raw === '</scroll-view>');
    const body = source.slice(dialog[scroll].index, dialog[end].index);
    const header = source.slice(dialog[0].index, dialog[scroll].index);
    expect(header).toContain('{{localeCopy.copy_48283f4043}}');
    expect(header).not.toContain('approvalTarget.title');
    expect(body).toContain('{{approvalTarget.title}}');
    expect(body).toContain('bindinput="onApprovalCommentInput"');
    expect(source.slice(dialog[end].index, dialog.at(-1).index)).toContain('catchtap="submitApproval"');

    for (const [width, height, keyboard] of [[320, 284, 0], [320, 568, 240], [390, 844, 300], [768, 1024, 320], [1280, 800, 280]]) {
      const sheets = ['miniprogram/app.wxss', ...item.styles, `${item.file}.wxss`].map(file => css(file, width)).join('\n');
      const title = copy.copy_48283f4043.repeat(25);
      const unbroken = 'W'.repeat(100);
      await page.setViewportSize({ width, height });
      await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>
        body{margin:0}page,view,scroll-view{display:block}${sheets}
        scroll-view{overflow-y:auto!important}*{animation:none!important;transition:none!important}
        </style><page><view class="page"><view class="card">
          <view class="pending-item-main"><view class="pending-item-name">${unbroken}</view>
            <view class="pending-item-meta"><view class="pending-item-step">${unbroken}</view></view></view>
          <view class="history-context">${unbroken}</view>
        </view></view></page>
        <view class="ui-portal-surface ${keyboard ? 'ui-portal-surface--typing' : ''}" style="--ui-navbar-height:64px;--kb-height:${keyboard}px">
          <view class="popup-mask ui-overlay"><view class="popup-card ui-dialog-shell ui-dialog-shell--complex ui-dialog-shell--grid">
            <view class="popup-header ui-dialog-header"><view class="popup-title">${copy.copy_48283f4043}</view><text class="popup-close">${copy.copy_09614cef6c}</text></view>
            <scroll-view class="popup-scroll ui-dialog-body ui-dialog-content ui-dialog-scroll--fill ui-dialog-scroll--natural">
              <view class="detail-body ui-dialog-stack ui-dialog-scroll-content"><view class="detail-title">${title}</view>
                <view class="audit-flow"><view class="flow-info flow-info-expanded"><view class="flow-info-title">${unbroken}</view>
                  <view class="flow-expand-detail"><view class="flow-detail-comment">${unbroken.repeat(10)}</view></view>
                </view></view>
                <view class="approval-action-area"><view class="field field--approval-comment"><textarea class="field-textarea"></textarea></view></view>
              </view>
            </scroll-view>
            <view class="button-row ui-dialog-footer"><button class="secondary-btn">${copy.copy_06dbb49961}</button><button class="primary-btn">${copy.copy_49ef170f0b}</button></view>
          </view></view>
        </view>`);
      const bounds = await page.evaluate(() => {
        const scroll = document.querySelector('scroll-view');
        scroll.scrollTop = scroll.scrollHeight;
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        const body = rect('scroll-view'), field = rect('textarea'), footer = rect('.ui-dialog-footer');
        const extra = [...document.querySelectorAll('scroll-view, .pending-item-main, .history-context, .flow-detail-comment')]
          .map(node => node.scrollWidth - node.clientWidth);
        return { extra: Math.max(...extra), moved: scroll.scrollTop, top: field.top - body.top,
          bottom: body.bottom - field.bottom, gap: footer.top - body.bottom, end: footer.bottom };
      });
      expect(bounds.extra).toBeLessThanOrEqual(1);
      expect(bounds.moved).toBeGreaterThan(0);
      expect(Math.min(bounds.top, bounds.bottom, bounds.gap)).toBeGreaterThanOrEqual(-1);
      expect(bounds.end).toBeLessThanOrEqual(height - keyboard);
      await page.locator('.ui-dialog-footer .primary-btn').click({ trial: true });
    }
  }
});

test('venue week keeps dates and hours visible and the final half-hour reachable', async ({ page }) => {
  const booking = require(path.join(root, 'shared/locales/zh-CN/generated/subpackages/venue/pages/venueBooking/venueBooking.js'));
  const week = booking.weekFrom('2035-10-08');
  for (const name of ['venueBooking', 'venueManage']) {
    const base = `${venue}pages/${name}/`;
    const copy = require(path.join(root, `shared/locales/zh-CN/generated/subpackages/venue/pages/${name}/${name}.js`));
    const source = read(`${base}${name === 'venueManage' ? 'venueManagementContent' : name}.wxml`);
    const tokens = scanner.tokenizeWxml(source);
    const grid = tokens.findIndex(token => token.raw.includes('class="timetable-scroll '));
    const form = tokens.findIndex(token => token.raw.includes(name === 'venueManage' ? 'id="kb-adminBooking"' : 'id="kb-booking"'));
    expect(grid).toBeGreaterThan(0);
    expect(form).toBeGreaterThan(grid);
    expect(tokens[grid + 1].raw).toContain('class="schedule-venue-name"');
    expect(tokens[form + 2].raw).toContain('class="schedule-venue-name"');
    const hours = Array.from({ length: 25 }, (_, n) => `<view class="tt-time-label">${String(n).padStart(2, '0')}:00</view>`).join('');
    const legends = ['copy_eb3a2a30a8', 'copy_1c5bbf664c', 'copy_310d71700e', 'copy_49eedaa56d', 'copy_6a72419c84']
      .map(key => `<view class="tt-leg-item"><view class="tt-dot"></view>${copy[key]}</view>`).join('');
    if (name === 'venueManage') expect(source).toContain('{{scheduleWeekLabel}}');
    for (const [width, height, nav] of [[320, 480, 64], [390, 844, 87], [568, 320, 44], [768, 1024, 65], [900, 320, 44], [1024, 320, 44], [1024, 768, 58], [1280, 320, 44]]) {
      const px = n => n * width / 750 + 'px';
      const columns = Array.from({ length: 7 }, (_, n) => `<view class="tt-col ui-motion-chip">
        <view class="tt-col-header">${copy.copy_92af9d9017}<text class="tt-col-sub">10/${String(8 + n).padStart(2, '0')}</text></view>
        <view class="tt-time-target ui-motion-chip" style="top:${px(58 + 22 + 23 * 64)};height:${px(32)}"></view>
        <view class="tt-time-target ui-motion-chip" style="top:${px(58 + 22 + 23.5 * 64)};height:${px(32)}"></view>
      </view>`).join('');
      await page.setViewportSize({ width, height });
      await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0}page,view,scroll-view{display:block}scroll-view{overflow:auto!important}
        ::-webkit-scrollbar{display:none}*{animation:none!important}${css('miniprogram/app.wxss', width)}${css(base + name + '.wxss', width)}
        page{--ui-navbar-height:${nav}px}</style><page><view class="ui-portal-surface"><view class="popup-mask ui-overlay">
          <view class="ui-overlay-blocker"></view><view class="popup-card timetable-popup ui-dialog-shell ui-dialog-shell--wide ui-data-grid--specialized">
            <view class="popup-header ui-dialog-header"><view class="popup-title">${copy.copy_391b522838}</view><text class="popup-close ui-motion-chip">${copy.copy_09614cef6c}</text></view>
            <view class="schedule-nav"><text class="nav-arrow ui-motion-card">‹</text><text class="nav-label">${week}</text><text class="nav-arrow ui-motion-card">›</text></view>
            <scroll-view class="timetable-scroll ui-dialog-body ui-dialog-content ui-dialog-content--workspace ui-dialog-scroll--both ui-data-grid--specialized">
              <view class="schedule-venue-name">${'A'.repeat(200)}</view>
              <view class="timetable-body"><view class="tt-time-col"><view class="tt-time-header">${copy.copy_4202a27ca6}</view>${hours}</view>
              <view class="tt-col-scroll"><view class="tt-cols-row">${columns}</view></view></view>
            </scroll-view><view class="tt-legend">${legends}</view>
          </view></view></view></page>`);
      const result = await page.evaluate(() => {
        const scroll = document.querySelector('scroll-view');
        const label = document.querySelector('.schedule-venue-name');
        const rect = selector => document.querySelector(selector).getBoundingClientRect();
        scroll.scrollTop = scroll.scrollHeight;
        scroll.scrollLeft = scroll.scrollWidth;
        const bounds = rect('scroll-view'), heading = rect('.tt-col:last-child .tt-col-header');
        const first = rect('.tt-col:last-child .tt-time-target'), last = rect('.tt-col:last-child .tt-time-target:last-child');
        return { extra: label.scrollWidth - label.clientWidth, axis: rect('.tt-time-col').left - bounds.left,
          day: heading.top - bounds.top, start: first.top - heading.bottom, end: bounds.bottom - last.bottom };
      });
      expect(result.extra).toBeLessThanOrEqual(1);
      expect(Math.max(Math.abs(result.axis), Math.abs(result.day))).toBeLessThanOrEqual(2);
      expect(Math.min(result.start, result.end)).toBeGreaterThanOrEqual(-1);
      await page.locator('.tt-col:last-child .tt-time-target:last-child').click({ trial: true });
      await page.locator('.popup-close').click({ trial: true });
    }
  }
});
