import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import vue from '@vitejs/plugin-vue';
import { build } from 'vite';
import copy from '../src/locales/zh-CN/shared/workspaceInsights.js';
import { buildInsights } from '../src/shared/workspaceInsights.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const entry = fileURLToPath(import.meta.url);
const source = `
  import { createApp, h, nextTick, reactive } from 'vue';
  import Board from '@/components/InsightBoard.vue';
  import '@/styles/tokens.css';
  import '@/styles/components.css';
  import '@/styles/parity.css';
  const state = reactive({});
  window.events = [];
  window.update = changes => { Object.assign(state, changes); return nextTick(); };
  createApp({
    render() {
      return h('main', { class:'page' }, h('div', { class:'card stack' }, state.title
        ? [h(Board, { ...state, onChange:value => window.events.push(value) })] : []));
    }
  }).mount('#app');
`;

async function mount(page) {
  const [bundle] = await build({
    root, configFile:false, envFile:false, logLevel:'error',
    define:{ 'process.env.NODE_ENV':'"production"' },
    resolve:{ alias:{ '@':path.join(root, 'src'), vue:path.join(root, 'node_modules/vue/dist/vue.runtime.esm-bundler.js') } },
    plugins:[vue(), {
      name:'insight-render-test', enforce:'pre',
      load(id) { if (path.resolve(id) === entry) return source; }
    }],
    build:{ write:false, lib:{ entry, formats:['iife'], name:'Test' } }
  });
  await page.route('**/*', route => route.abort());
  await page.route('https://board.invalid/icons/chevron-right.svg', route =>
    route.fulfill({ path:path.join(root, 'public/icons/chevron-right.svg') }));
  await page.setContent('<!doctype html><base href="https://board.invalid/"><div id="app"></div>');
  await page.addStyleTag({ content:bundle.output.find(row => row.fileName.endsWith('.css')).source });
  await page.addScriptTag({ content:bundle.output.find(row => row.type === 'chunk').code });
}

function sample(range = 30) {
  const { admin } = copy;
  const statuses = Object.entries(admin.auditStatuses).map(([value, label]) => ({ value, label }));
  const rows = Array.from({ length:60 }, (_, i) => ({
    date:'2026-12-' + String(30 - i % (i < 35 ? 15 : 7)).padStart(2, '0'),
    status:statuses[i % statuses.length].value, type:i % 3 ? admin.template : admin.adHoc
  }));
  const model = buildInsights({
    rows, anchor:'2026-12-30', totalLabel:admin.auditCount, trendLabel:admin.auditTrend,
    ranges:[{ days:7, label:copy.days7 }, { days:30, label:copy.days30 }],
    filters:[{ key:'status', label:admin.status, options:statuses }],
    groups:[{ key:'status', label:admin.status, options:statuses }, { key:'type', label:admin.type }]
  }, { range }, copy);
  model.selection.domain = 'audit';
  model.domains = [
    { value:'audit', label:admin.auditTab(model.total), note:admin.auditBasis },
    { value:'venue', label:admin.venueTab(28), note:admin.venueBasis }
  ];
  return model;
}

test('insight board preserves filter keys, reads daily data and keeps the chart inside the page', async () => {
  const browser = await chromium.launch({ channel:process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  try {
    const page = await browser.newPage({ viewport:{ width:390, height:844 }, reducedMotion:'reduce' });
    page.setDefaultTimeout(3000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await mount(page);
    const update = changes => page.evaluate(value => window.update(value), changes);
    const pop = () => page.evaluate(() => window.events.pop());
    const toggle = page.locator('.insight-toggle');
    const plot = page.locator('.insight-plot');
    const reading = page.locator('.insight-reading');
    await update({ title:copy.admin.title });
    assert.ok((await toggle.boundingBox()).height <= 45);
    assert.equal(await plot.count(), 0);
    await toggle.click();
    assert.deepEqual(await pop(), {});
    const model = sample();
    await update({ model });
    await page.locator('.wrapping-select img').evaluate(image => image.decode());
    const newest = model.trend.points.at(-1);
    assert.equal(await reading.textContent(), copy.point(newest.date, newest.value));
    assert.equal(await plot.evaluate(el => Math.abs(el.scrollWidth - el.clientWidth - el.scrollLeft) <= 1), true);
    assert.equal(await page.locator('.insight-group').count(), 5);
    assert.equal(await plot.locator('.insight-fill').count(), model.trend.points.filter(p => p.value).length);
    const previous = model.trend.points.at(-2);
    const bar = await plot.locator('.insight-column').nth(-2).locator('.insight-fill').boundingBox();
    await page.mouse.click(bar.x + bar.width / 2, bar.y + bar.height / 2);
    assert.equal(await reading.textContent(), copy.point(previous.date, previous.value));
    await page.keyboard.press('ArrowRight');
    assert.equal(await reading.textContent(), copy.point(newest.date, newest.value));
    await page.keyboard.press('Home');
    assert.equal(await reading.textContent(), copy.point(model.trend.start, 0));
    await page.keyboard.press('End');
    assert.equal(await reading.textContent(), copy.point(newest.date, newest.value));
    const peak = model.trend.points.find(point => point.percent === 100);
    await plot.getByRole('button', { name:copy.point(peak.date, peak.value), exact:true }).click();
    assert.equal(await reading.textContent(), copy.peak(peak.date, peak.value));
    assert.equal(await page.locator('.insight-peak').count(), 1);
    await page.getByRole('button', { name:copy.more }).click();
    assert.equal(await page.locator('.insight-group').count(), model.comparison.items.length);
    await page.getByRole('button', { name:copy.less }).click();
    await page.locator('.insight-domains button').last().click();
    assert.deepEqual(await pop(), { ...model.selection, domain:'venue' });
    await page.getByRole('button', { name:copy.days7 }).click();
    assert.deepEqual(await pop(), { ...model.selection, range:7 });
    await page.getByRole('button', { name:copy.admin.type }).click();
    assert.deepEqual(await pop(), { ...model.selection, group:'type' });
    await page.locator('select').selectOption({ index:3 });
    assert.deepEqual(await pop(), { ...model.selection, status:'in_progress' });
    await update({ model:sample(7) });
    assert.equal(await plot.locator('button').count(), 7);
    for (const width of [320, 390, 519, 520, 768, 900, 1280]) {
      await page.setViewportSize({ width, height:850 });
      await page.waitForFunction(() => {
        const plot = document.querySelector('.insight-plot');
        return plot.scrollWidth <= plot.clientWidth + 1;
      });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.equal(await page.locator('.insight-board button').evaluateAll(buttons =>
        buttons.every(b => b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1)), true);
      if (process.env.INSIGHT_BOARD_CAPTURE) await page.screenshot({
        path:path.join(process.env.INSIGHT_BOARD_CAPTURE, 'web-' + width + '.png'), fullPage:true
      });
    }
    await update({ model:{ ...model, selection:{ ...model.selection, range:-30 } } });
    assert.equal(await plot.evaluate(el => el.scrollLeft), 0);
    assert.equal(await reading.textContent(), copy.point(model.trend.start, 0));
    await update({ model:{ ...model, selection:{ ...model.selection, range:0 }, trend:{ ...model.trend, future:true } } });
    assert.equal(await plot.evaluate(el => el.scrollLeft), 0);
    assert.equal(await reading.textContent(), copy.point(model.trend.start, 0));
    const old = buildInsights({
      rows:[{ date:'2026-01-01' }], anchor:'2026-12-30',
      ranges:[{ days:0, label:copy.allTime }], totalLabel:copy.audit.total, trendLabel:copy.audit.trend
    }, {}, copy);
    await update({ model:old });
    assert.equal(await page.locator('.insight-number').textContent(), '1');
    assert.equal(await page.locator('.insight-total .muted, .insight-peak, .insight-fill').count(), 0);
    assert.equal(await reading.textContent(), copy.point('2026-12-30', 0));
    await update({ model:{ ...model, total:0 } });
    assert.equal(await page.getByRole('status').textContent(), copy.empty);
    assert.equal(await plot.count(), 0);
    await update({ model:{ ...model, trend:null, note:copy.hr.multiple }, busy:true });
    assert.ok(await toggle.isDisabled());
    assert.equal(await page.locator('.insight-comparison .panel-note').textContent(), copy.hr.multiple);
    await update({ busy:false });
    await toggle.click();
    assert.equal(await pop(), null);
    await update({ model:null });
    assert.equal(await page.locator('.insight-body').count(), 0);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
