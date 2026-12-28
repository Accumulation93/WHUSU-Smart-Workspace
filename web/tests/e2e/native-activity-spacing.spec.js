import { expect, test } from '@playwright/test';
import { parse } from 'vue/compiler-sfc';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const require = createRequire(import.meta.url);
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const panel = 'miniprogram/subpackages/scoring/pages/admin/components/activityPanel/activityPanel';
const locales = path.join(root, 'shared/locales/zh-CN');
const localeCopy = require(path.join(locales, 'generated/subpackages/scoring/pages/admin/admin.js'));
const scoringExtension = require(path.join(locales, 'scoringExtension.js'));
const table = 'miniprogram/components/readonly-person-table/readonly-person-table';
const home = require(path.join(locales, 'home.js')).text;

function templateRows(file) {
  const { descriptor, errors } = parse('<template>' + read(file + '.wxml') + '</template>');
  if (errors.length) throw errors[0];
  return descriptor.template.ast.children;
}
const [stack] = templateRows(panel);
const [tableRows, tableEmpty] = templateRows(table);
const attr = (node, key) => node.props?.find(prop => prop.name === key)?.value?.content;
const editor = stack.children.find(node => attr(node, 'id') === 'scoring-activity-editor');

function css(file, width) {
  return read(file)
    .replace(/@import\s+['"]([^'"]+)['"];?/g, (_, target) => css(path.join(path.dirname(file), target), width))
    .replace(/(-?\d+(?:\.\d+)?)rpx\b/g, (_, value) => `${Number(value) * width / 750}px`);
}

function catalogData(count) {
  const rows = Array.from({ length: count }, (_, i) => ({
    name: localeCopy.copy_dbeac75f6f + (i + 1),
    positions: [[
      { kind: 'department', text: scoringExtension.visibilityAssignments.repeat(i === 0 ? 6 : 1) },
      { kind: 'workGroup', text: 'Team' + (i + 1) }
    ]]
  }));
  const activityDisplayList = rows.map((_, i) => ({
    name: count > 1 && i === 0 ? 'WHUSU2026'.repeat(9)
      : i === 1 ? localeCopy.copy_1d3038647e.repeat(10) : localeCopy.copy_1d3038647e + (i + 1),
    description: count > 1 && i === 0 ? 'WHUSU2026'.repeat(9) : '',
    startDateText: '2026-12-01', endDateText: '2026-12-31',
    isCurrent: i === 0, isPaused: i === 1, targetKind: i % 2 ? 'person' : 'object'
  }));
  const options = [
    { name: 'WHUSU2026'.repeat(6), departmentName: scoringExtension.visibilityAssignments.repeat(3), selected: true },
    { name: localeCopy.copy_dbeac75f6f.repeat(5), selected: false }
  ];
  return {
    rows, copy: { name: home.name, workRole: home.regularPosition }, activityDisplayList,
    activityList: activityDisplayList,
    visibilityGroupRows: [{ title: scoringExtension.visibilityConditions, index: 0,
      dimensions: [{ label: scoringExtension.visibilityAssignments, selectedCount: 1, options }] }]
  };
}

// Render the panel and the nested table using the production WXML, including loops.
function markup(targetKind, specified, count, activityListNotice = '') {
  const data = vm.createContext({
    localeCopy, scoringExtension, authorizationEnforced: false, isSuperAdmin: true, activityListNotice,
    activityForm: { targetKind, visibility: { mode: specified ? 'specified' : 'all', assignmentIds: [] },
      objects: [{ name: scoringExtension.objectName, sourceType: 'custom' }] },
    activityObjectExpandedIndex: -1, activitySourceTypes: [], activitySourceLoading: false,
    activityVisibilityLoading: false, activityVisibilityFailed: false, visibilityGroupRows: [], loadingMap: {},
    ...(count === undefined ? {} : catalogData(count))
  });
  const evaluate = expression => vm.runInContext(expression, data);
  function render(node, loop = false) {
    if (node.type === 5) return evaluate(node.content.content);
    if (node.type !== 1) return node.type === 2 ? node.content : '';
    const binding = key => evaluate(attr(node, key).slice(2, -2));
    if (!loop && attr(node, 'wx:for')) {
      const item = attr(node, 'wx:for-item') || 'item';
      const previous = data[item], index = data.index;
      const html = binding('wx:for').map((row, i) => {
        data[item] = row;
        data.index = i;
        return render(node, true);
      }).join('');
      data[item] = previous;
      data.index = index;
      return html;
    }
    if (attr(node, 'wx:if') && !binding('wx:if')) return '';
    if (node.tag === 'person-link') return binding('name');
    if (node.tag === 'readonly-person-table') data.emptyText = binding('empty-text');
    const children = node.tag === 'readonly-person-table'
      ? render(count ? tableRows : tableEmpty) : node.children.map(child => render(child)).join('');
    if (node.tag === 'block') return children;
    const attributes = ['id', 'class', 'bindtap', 'data-field', 'bindchange'].filter(k => attr(node, k))
      .map(key => {
        const value = attr(node, key);
        const i = value.indexOf('{{');
        const resolved = i < 0 ? value : value.slice(0, i) + evaluate(value.slice(i + 2, -2));
        return ` ${key}="${resolved}"`;
      }).join('');
    const vertical = node.props.some(prop => prop.name === 'scroll-y') ? ' scroll-y' : '';
    return `<${node.tag}${attributes}${vertical}>${children}</${node.tag}>`;
  }
  return render(count === undefined ? { ...stack, children: [editor] } : stack);
}

function pageMarkup(entry, width, body) {
  // apply-shared inherits the host page's CSS. Nested components keep private styles.
  const host = entry === 'admin' ? 'scoring/pages/admin/adminWorkbenchStyles' : 'workspace/pages/home/home';
  const sheets = ['miniprogram/app.wxss', 'miniprogram/subpackages/' + host + '.wxss', panel + '.wxss', table + '.wxss'];
  const styles = sheets.map(file => css(file, width)).join('\n');
  return `<meta name="viewport" content="width=device-width,initial-scale=1">
    <style>body{margin:0}page,view,picker,scroll-view,readonly-person-table{display:block}
    ${styles}*{transition:none!important;animation:none!important}</style>
    <page><view class="page"><view class="workbench-content"><view class="admin-workbench">${body}</view></view></view></page>`;
}

const widthsByProject = { phone: [320, 390], tablet: [768], computer: [1280] };
for (const entry of ['admin', 'home']) {
  test(`native scoring activity separates the fields from actions in ${entry}`, async ({ page }, testInfo) => {
    const widths = widthsByProject[testInfo.project.name];
    for (const width of widths) {
      await page.setViewportSize({ width, height: width < 520 ? 844 : 1024 });
      for (const mode of ['person', 'specified', 'object']) {
        const body = markup(mode === 'object' ? 'object' : 'person', mode === 'specified');
        await page.setContent(pageMarkup(entry, width, body));
        if (mode === 'specified') {
          await page.locator('#scoring-activity-editor > .field .status-chip').evaluate(el => {
            el.textContent = el.textContent.repeat(16);
          });
        }
        const actions = ['saveActivity', 'startCreateActivity'];
        if (mode === 'object') actions.push('loadActivitySourceTypes', 'addActivityObject');
        if (mode === 'specified') actions.push('openActivityVisibility');
        for (const action of actions) {
          await page.locator('[bindtap="' + action + '"]').click({ trial: true, timeout: 3000 });
        }
        const result = await page.evaluate(mode => {
          const panel = document.querySelector('#scoring-activity-editor');
          const find = selector => panel.querySelector(selector);
          const rect = selector => find(selector).getBoundingClientRect();
          const gap = (source, action) => rect('[bindtap="' + action + '"]').top - rect(source).bottom;
          const badge = find('.field .status-chip');
          const start = rect('[data-field="startDate"] .picker-value');
          const end = rect('[data-field="endDate"] .picker-value');
          const before = mode === 'object' ? '.field .scoring-guidance' : '.field .status-chip';
          const visibility = find('[bindchange="onActivityVisibilityMode"]').closest('.field');
          const buttons = ['saveActivity', 'startCreateActivity'].map(action => {
            const node = find('[bindtap="' + action + '"]');
            const box = node.getBoundingClientRect(), style = getComputedStyle(node);
            return { x: box.x, y: box.y, right: box.right, height: box.height,
              centered: style.alignItems === 'center' && style.justifyContent === 'center' && style.textAlign === 'center',
              clipped: node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight };
          });
          const token = name => parseFloat(getComputedStyle(panel).getPropertyValue(name));
          return { buttons, action: token('--ui-action-gap'), field: token('--ui-field-gap'), inline: token('--ui-inline-gap'),
            dateGap: end.left - start.right, dateOffset: Math.abs(start.top - end.top),
            saveGap: gap(before, 'saveActivity'),
            wrapped: badge && badge.clientHeight > 2 * parseFloat(getComputedStyle(badge).lineHeight),
            listGap: mode === 'specified' ? gap('.visibility-assignments scroll-view', 'openActivityVisibility') : null,
            sourceGap: mode === 'object' ? gap('[bindchange="onActivityKind"] .picker-value', 'loadActivitySourceTypes') : null,
            nextGap: mode === 'object' ? visibility.getBoundingClientRect().top - rect('[bindtap="addActivityObject"]').bottom : null,
            objectGap: mode === 'object' ? gap('.activity-object-card', 'addActivityObject') : null };
        }, mode);
        const key = entry + '-' + width + '-' + mode;
        await page.screenshot({ path: testInfo.outputPath(key + '.png'), fullPage: true, scale: 'css' });
        fs.writeFileSync(testInfo.outputPath(key + '.json'), JSON.stringify(result, null, 2));
        expect.soft(result.dateGap, key).toBeCloseTo(result.inline, 1);
        expect.soft(result.dateOffset, key).toBeLessThan(1);
        expect.soft(result.action, key).toBeGreaterThanOrEqual(8);
        if (mode === 'specified') expect(result.wrapped, key).toBe(true);
        for (const name of ['saveGap', 'listGap', 'objectGap', 'sourceGap', 'nextGap']) {
          if (result[name] === null) continue;
          const spacing = name === 'nextGap' ? result.field : result.action;
          expect.soft(result[name], key + ' ' + name).toBeCloseTo(spacing, 1);
        }
        const [saveBox, createBox] = result.buttons;
        expect.soft(Math.abs(saveBox.y - createBox.y), key).toBeLessThan(1);
        expect.soft(Math.abs(saveBox.height - createBox.height), key).toBeLessThan(1);
        expect.soft(saveBox.right, key).toBeLessThan(createBox.x);
        for (const box of result.buttons) {
          expect.soft(box.centered, key).toBe(true);
          expect.soft(box.clipped, key).toBe(false);
          expect.soft(box.x, key).toBeGreaterThanOrEqual(0);
          expect.soft(box.right, key).toBeLessThanOrEqual(width);
        }
      }
    }
  });

  test(`native scoring roles and activities scroll independently in ${entry}`, async ({ page }, testInfo) => {
    for (const width of widthsByProject[testInfo.project.name]) {
      const height = width === 320 ? 568 : width === 390 ? 844 : width === 768 ? 1024 : 800;
      const limit = Math.min(height * 0.44, width < 520 ? 360 : width < 900 ? 440 : 400);
      const key = entry + '-' + width;
      await page.setViewportSize({ width, height });
      await page.setContent(pageMarkup(entry, width, markup('person', true, 20)));
      const lists = page.locator('scroll-view[scroll-y].scoring-catalog-scroll');
      await expect(lists).toHaveCount(2);
      const overflow = await page.evaluate(() => {
        const items = document.querySelectorAll('.list-name,.activity-list-description,.selection-option-card,.readonly-person-table-row');
        return [...items].filter(n => n.scrollWidth > n.clientWidth + 1).map(n => n.className);
      });
      expect(overflow, key).toEqual([]);
      for (const [index, row, last] of [
        [0, '.readonly-person-table-row', '.readonly-person-table-row:last-child'],
        [1, '.list-item', '.list-item:last-child .card-actions']
      ]) {
        const list = lists.nth(index);
        await expect(list.locator(row)).toHaveCount(20);
        await list.evaluate(el => el.scrollIntoView({ block: 'center' }));
        const metrics = await list.evaluate((el, last) => {
          const top = window.scrollY;
          el.scrollTop = el.scrollHeight;
          const box = el.getBoundingClientRect(), end = el.querySelector(last).getBoundingClientRect();
          return { height: box.height, distance: el.scrollTop, pageMovement: Math.abs(window.scrollY - top),
            visible: end.top >= Math.max(0, box.top) - 1 && end.bottom <= Math.min(innerHeight, box.bottom) + 1,
            overflow: el.scrollWidth - el.clientWidth };
        }, last);
        const file = key + (index ? '-activities' : '-roles');
        await page.screenshot({ path: testInfo.outputPath(file + '.png'), scale: 'css' });
        fs.writeFileSync(testInfo.outputPath(file + '.json'), JSON.stringify(metrics, null, 2));
        expect.soft(metrics.height, file).toBeCloseTo(limit, 1);
        expect.soft(metrics.distance, file).toBeGreaterThan(0);
        expect.soft(metrics.pageMovement, file).toBe(0);
        expect.soft(metrics.visible, file).toBe(true);
        expect.soft(metrics.overflow, file).toBeLessThanOrEqual(1);
        const action = index ? 'editActivity' : 'openActivityVisibility';
        await page.locator('[bindtap="' + action + '"]').last().click({ trial: true, timeout: 3000 });
        await list.evaluate(el => { el.scrollTop = 0; });
        await expect(list.locator(row).first()).toBeInViewport();
      }
      await page.setContent(pageMarkup(entry, width, markup('person', true, 1)));
      const short = await lists.evaluateAll(nodes => nodes.map(el => el.clientHeight));
      expect(short, key).toHaveLength(2);
      for (const size of short) {
        expect(size, key).toBeGreaterThan(0);
        expect(size, key).toBeLessThan(limit);
      }
      await page.setContent(pageMarkup(entry, width, markup('person', true, 0)));
      const empty = await lists.evaluateAll(nodes => nodes.map(el => el.clientHeight));
      expect(empty[0], key).toBeGreaterThan(0);
      expect(empty[0], key).toBeLessThan(short[0]);
      expect(empty[1], key).toBe(0);
      await page.setContent(pageMarkup(entry, width, markup('person', true, 0, home.noActivity)));
      await expect(lists.last()).toHaveText(home.noActivity);
      const notice = await lists.last().evaluate(el => el.clientHeight);
      expect(notice, key).toBeGreaterThan(0);
      expect(notice, key).toBeLessThan(short[1]);
      fs.writeFileSync(testInfo.outputPath(key + '-short.json'), JSON.stringify({ short, empty, notice }));
    }
  });
}
