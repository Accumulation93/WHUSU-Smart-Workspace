import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { build } from 'vite';
import vue from '@vitejs/plugin-vue';

const root = fileURLToPath(new URL('../', import.meta.url));
const entry = fileURLToPath(import.meta.url);
const source = `
  import { createApp, h, nextTick, reactive } from 'vue';
  import People from '@/components/PersonnelPicker.vue';
  import Groups from '@/components/DictionaryPicker.vue';
  import AppLoading from '@/components/AppLoading.vue';
  import '@/styles/tokens.css';
  import '@/styles/components.css';
  import '@/styles/parity.css';
  const state = reactive({ mode:'object', options:[], filters:[] });
  window.update = changes => { Object.assign(state, changes); return nextTick(); };
  window.confirmed = [];
  createApp({
    render() {
      const { mode, options, filters, busy } = state;
      return h(mode === 'object' ? Groups : People, {
        key:mode, title:'Test', options, busy, ...(mode === 'object' ? {filters} : {mode}),
        onConfirm: rows => window.confirmed.push(rows.map(r => r.assignmentId || r.id || r))
      });
    }
  }).component('AppLoading', AppLoading).mount('#app');
`;

test('mounted pickers follow department defaults and IDs without replacing a local draft', async () => {
  const [bundle] = await build({
    root, configFile:false, envFile:false, logLevel:'error',
    define: { 'process.env.NODE_ENV': '"production"' },
    resolve: { alias: { '@':path.join(root, 'src'), vue:path.join(root, 'node_modules/vue/dist/vue.runtime.esm-bundler.js') } },
    plugins: [vue(), {
      name: 'picker-refresh',
      enforce: 'pre',
      load(id) { if (path.resolve(id) === entry) return source; }
    }],
    build: { write:false, lib: { entry, formats:['iife'], name:'Test' } }
  });
  const browser = await chromium.launch({ channel:process.env.PLAYWRIGHT_CHANNEL || 'chrome' });
  try {
    const page = await browser.newPage({ viewport:{ width:390, height:844 } });
    await page.route('**/*', route => route.abort());
    await page.setContent('<div id="app"></div>');
    await page.addStyleTag({ content:bundle.output.find(row => row.fileName.endsWith('.css')).source });
    await page.addScriptTag({ content:bundle.output.find(row => row.type === 'chunk').code });
    const update = changes => page.evaluate(value => window.update(value), changes);
    const departments = ['a','b','c'].map(id => ({ id, name:id.toUpperCase() }));
    const groups = departments.map(d => ({ id:'g'+d.id, departmentId:d.id, departmentName:d.name, name:'Group' }));
    const change = (defaultId, options = departments) => update({
      filters:[{ key:'departmentId', label:'Department', options, defaultId }]
    });
    const filters = page.locator('select');
    const cards = page.locator('.selection-option-card');
    const confirm = page.locator('.selection-footer .btn-primary');
    await update({ options:groups });
    await change('a');
    await cards.first().click();
    await change('b');
    assert.equal(await filters.inputValue(), 'b');
    assert.equal(await page.locator('.selection-filter .wrapping-select-value').innerText(), 'B');
    assert.equal(await cards.innerText(), 'Group');
    await change('');
    assert.equal(await cards.count(), 3);
    assert.deepEqual(await cards.locator('.chip-blue').allInnerTexts(), ['A','B','C']);
    await change('b');
    await filters.selectOption('');
    await change('a');
    assert.equal(await cards.count(), 3);
    await filters.selectOption('c');
    await cards.first().click();
    await change('b');
    assert.equal(await filters.inputValue(), 'c');
    await change('a', departments.slice(0, 2));
    assert.equal(await filters.inputValue(), 'a');
    await change('b');
    assert.equal(await filters.inputValue(), 'b');
    await confirm.click();
    for (const mode of ['person', 'assignment']) {
      const roles = groups.map(g => ({
        id:'p'+g.departmentId, assignmentId:'r'+g.departmentId, name:g.departmentName,
        departmentId:g.departmentId, departmentName:g.departmentName, workGroupId:g.id, workGroupName:g.name
      }));
      const options = rows => rows.map(r => mode === 'person' ? { id:r.id, name:r.name, assignments:[r] } : r);
      await update({ mode, options:options(roles) });
      await filters.nth(1).selectOption('A');
      await filters.nth(3).selectOption({ index:1 });
      await cards.first().click();
      const renamed = { ...roles[0], departmentName:'Next' };
      await update({ options:options([roles[1], renamed]) });
      assert.equal(await filters.nth(1).inputValue(), 'Next');
      assert.equal(await cards.count(), 1);
      assert.equal(await cards.getAttribute('aria-pressed'), 'true');
      await update({ busy:true });
      await update({ options:options([roles[1], { ...renamed, departmentId:'z', assignmentId:'rz', id:'pz' }]) });
      await update({ busy:false });
      assert.equal(await filters.nth(1).inputValue(), '');
      assert.equal(await filters.nth(3).inputValue(), '');
      assert.equal(await cards.count(), 2);
      assert.equal(await confirm.isDisabled(), true);
      await update({ options:[] });
      assert.equal(await confirm.isDisabled(), true);
      await update({ options:options(roles) });
      await confirm.click();
    }
    assert.deepEqual(await page.evaluate(() => window.confirmed), [['ga','gc'],['pa'],['ra']]);
  } finally {
    await browser.close();
  }
});
