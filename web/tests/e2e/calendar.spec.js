import {test,expect} from '@playwright/test';
import {expectCompactAction} from './actionSurface.js';
import {mockApi,CURRENT_CONTEXT} from './fixtures.js';
import feedbackCopy from '../../src/locales/zh-CN/shared/requestFeedback.js';
import homeCopy from '../../src/locales/zh-CN/shared/home.js';
import copy from '../../src/locales/zh-CN/shared/calendar.js';
import insights from '../../src/locales/zh-CN/shared/workspaceInsights.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';

test('日程共享 Hero 随工作角色切换配色且只保留一份卡片间距', async ({ page }, testInfo) => {
  await setup(page);
  await page.goto('/web/calendar');
  const hero = page.locator('.workspace-hero');
  const measurements = [];
  const inspect = async role => {
    await expect(page.getByRole('button', { name: copy.ruleManage, exact: true })).toBeVisible();
    if (role === 'admin') await expect(hero).toHaveClass(/workspace-hero-admin/);
    else {
      await expect(hero).not.toHaveClass(/workspace-hero-admin/);
      await expect(hero.locator('.workspace-identity')).toHaveText(CURRENT_CONTEXT.assignmentLabel);
      await expect(hero.locator('.workspace-context-identity')).toHaveText(CURRENT_CONTEXT.assignmentLabel);
    }
    await page.locator('main.page').evaluate(async element => {
      await Promise.all(element.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {})));
    });
    const bounds = await hero.evaluate(element => {
      const heroBox = element.getBoundingClientRect();
      const controlsBox = element.nextElementSibling.getBoundingClientRect();
      return { gap: controlsBox.top - heroBox.bottom, expectedGap: parseFloat(getComputedStyle(element.parentElement).gap), background: getComputedStyle(element).backgroundImage };
    });
    expect(Math.abs(bounds.gap - bounds.expectedGap)).toBeLessThan(1);
    expect(bounds.gap).toBeGreaterThanOrEqual(9);
    measurements.push({ role, width: page.viewportSize().width, ...bounds });
    await page.screenshot({ path: testInfo.outputPath(`calendar-hero-${measurements.length}-${role}.png`) });
  };
  await inspect('user');
  await hero.locator('.workspace-context-card').click();
  await expect(page).toHaveURL(/\/work-role$/);
  await page.locator('.role-row').filter({ hasText: '管理权限' }).click();
  await expect(page).toHaveURL(/\/portal$/);
  await expect(hero).toHaveClass(/workspace-hero-admin/);
  await page.locator('.app-grid-item').filter({ hasText: copy.title }).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await inspect('admin');
  await page.getByRole('button', { name: copy.create, exact: true }).click();
  await expect(page).toHaveURL(/\/calendar$/);
  await expect(page.locator('.calendar-editor')).toBeVisible();
  await expect(hero).toHaveClass(/workspace-hero-admin/);
  await hero.locator('.workspace-context-card').click();
  await page.locator('.role-row').filter({ hasText: '综合事务 · 办公室' }).click();
  await expect(page).toHaveURL(/\/portal$/);
  await expect(hero).not.toHaveClass(/workspace-hero-admin/);
  await page.locator('.app-grid-item').filter({ hasText: copy.title }).click();
  await inspect('user');
  await page.goto('/web/calendar/edit?date=2026-12-27');
  await expect(hero.locator('.workspace-identity')).toHaveText(CURRENT_CONTEXT.assignmentLabel);
  await expect(hero.locator('.workspace-context-identity')).toHaveText(CURRENT_CONTEXT.assignmentLabel);
  await page.goto('/web/workbench?subApp=scoring');
  await expect(hero).toBeVisible();
  await expect(hero).not.toHaveClass(/workspace-hero-admin/);
  await testInfo.attach('calendar-hero-spacing', { body: JSON.stringify(measurements), contentType: 'application/json' });
  console.log(JSON.stringify({ project: testInfo.project.name, measurements }));
});

async function setup(page){
  await mockApi(page);
  const calls=[];
  const config={status:'success',permissions:{manage:true,rules:true},timezoneOffset:480,people:[],departments:[],identities:[],workGroups:[],rules:[]};
  for(const name of ['getCalendarConfiguration','getCalendarRules','getCalendar','saveCalendarEvent','manageCalendarSubscription'])await page.route('**/api/'+name,async route=>{
    const body=route.request().postDataJSON();calls.push({name,body});
    await route.fulfill({json:name==='getCalendar'?{status:'success',items:[]}:name==='saveCalendarEvent'?{status:'success',id:'saved',version:1}:name==='manageCalendarSubscription'?{status:'success',url:'https://example.invalid/calendar',server:'https://example.invalid/calendar',username:'calendar',password:'test-only'}:config});
  });
  return calls;
}

test('calendar monthly insights account for all covered days and count each occurrence only once', async ({page}, info) => {
  await setup(page);
  const event = (id, day, until, sourceKind) => ({
    id, occurrenceDate: day, title: id, sourceKind,
    startAt: day+'T10:00:00+08:00', endAt: until+'T00:00:00+08:00'
  });
  const items = [
    event('off-month', '2026-10-29', '2026-10-31', 'manual'),
    event('meet', '2026-10-31', '2026-11-03', 'manual'),
    event('meet', '2026-11-12', '2026-11-13', 'manual'),
    event('lecture', '2026-11-02', '2026-11-04', 'venue_booking')
  ];
  let reads = 0;
  await page.route('**/api/getCalendar', route => {
    reads++;
    return route.fulfill({ json: { status: 'success', items } });
  });
  await page.goto('/web/calendar?date=2026-11-02');
  const panel = page.getByRole('region', { name: insights.calendar.title, exact: true });
  await panel.getByRole('button', { name: insights.open }).click();
  await expect(panel.locator('.insight-number')).toHaveText('3');
  await expect(panel.locator('.insight-column')).toHaveCount(30);
  await expect(panel).toContainText(insights.calendar.multiple);
  await expect(panel.locator('dd strong')).toHaveText(['2', '1']);
  await panel.getByRole('button', { name: insights.point('2026-11-01', 1) }).click();
  await expect(panel.locator('.insight-reading')).toHaveText(insights.point('2026-11-01', 1));
  await panel.screenshot({ path: info.outputPath('month-insights.png'), animations: 'disabled' });
  await panel.getByRole('button', { name: insights.point('2026-11-30', 0) }).click();
  await expect(panel.locator('.insight-reading')).toHaveText(insights.point('2026-11-30', 0));
  await panel.getByRole('button', { name: copy.manual, exact: true }).click();
  await expect(panel.locator('.insight-number')).toHaveText('2');
  await expect(page.locator('.calendar-event')).toHaveCount(2);
  await page.getByLabel(copy.search).fill('lecture');
  await expect(panel.locator('.insight-number')).toHaveText('1');
  await page.getByLabel(copy.search).clear();
  await expect(panel.locator('.insight-number')).toHaveText('3');
  await panel.getByRole('button', { name: insights.close }).click();
  await expect(panel.locator('.insight-column')).toHaveCount(0);
  expect(reads).toBe(1);
});

test('calendar rejects invalid route dates and keeps navigation working after clearing a date',async({page})=>{
  const calls=await setup(page);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const input=page.getByLabel(copy.startDate,{exact:true});
  const next=page.getByRole('button',{name:copy.next,exact:true});
  for(const date of ['not-a-day','2026-02-29','9999-12-31','2026-02-10&date=2026-03-11']){
    await page.goto('/web/calendar?id=bad-entry&date='+date);
    await expect(page.locator('.calendar-count')).toBeVisible();
    await expect(input).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
    await expect(page.getByRole('alert')).toHaveText(homeCopy.text.selectDate);
    await next.click();
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  await page.goto('/web/calendar?date=2028-01-31');
  await expect(page.locator('.calendar-count')).toBeVisible();
  await input.fill('');
  await expect(input).toHaveValue('2028-01-31');
  await next.click();
  await expect(input).toHaveValue('2028-02-29');
  await page.locator('.calendar-view-tabs').getByRole('button',{name:copy.day,exact:true}).click();
  await input.fill('2028-03-08');
  await next.click();
  await expect(input).toHaveValue('2028-03-09');
  await page.getByRole('button',{name:copy.today,exact:true}).click();
  await expect(input).not.toHaveValue('2028-03-09');
  const reads=calls.filter(row=>row.name==='getCalendar');
  expect(reads.every(row=>!row.body.detailId&&Date.parse(row.body.to)>Date.parse(row.body.from))).toBe(true);
  expect(errors).toEqual([]);
});

test('calendar retry repeats only the failed read and restores configuration and deep-linked detail',async({page})=>{
  await setup(page);
  const item={id:'meeting',occurrenceDate:'2026-12-27',title:'Meeting',sourceKind:'manual',startAt:'2026-12-27T01:00:00Z',endAt:'2026-12-27T02:00:00Z'};
  const reads=[];
  const respond=(route,kind,json)=>{
    reads.push(kind);
    return route.fulfill({json:reads.indexOf(kind)===reads.length-1 ? {status:'error'} : {status:'success',...json}});
  };
  await page.route('**/api/getCalendarConfiguration',route=>respond(route,'config',{permissions:{manage:true,rules:true},timezoneOffset:480}));
  await page.route('**/api/getCalendar',route=>respond(route,route.request().postDataJSON().detailId?'detail':'list',{items:[item]}));
  await page.goto('/web/calendar?date=2026-12-27&id=meeting');
  const retry=page.getByRole('button',{name:copy.retry,exact:true});
  await expect(retry).toBeVisible();
  await page.locator('.calendar-view-tabs').getByRole('button',{name:copy.day,exact:true}).click();
  await expect(retry).toBeVisible();
  expect(reads).toEqual(['config']);
  await retry.click();
  await expect(page.getByRole('button',{name:copy.ruleManage,exact:true})).toBeVisible();
  await expect(page.getByLabel(copy.viewingRange,{exact:true})).toBeVisible();
  await retry.click();
  await expect.poll(()=>reads.length).toBe(5);
  await retry.click();
  await expect(page.getByRole('dialog',{name:item.title})).toBeVisible();
  expect(reads).toEqual(['config','config','list','list','detail','detail']);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('calendar subscription shows unknown outcomes inside the dialog and requires a fresh confirmation',async({page},testInfo)=>{
  await setup(page);
  const writes=[];
  await page.route('**/api/manageCalendarSubscription',route=>{
    writes.push(route.request().postDataJSON().action);
    if(writes.length===1)return route.abort('failed');
    if(writes.length===3)return route.fulfill({json:{status:'error'}});
    return route.fulfill({json:{status:'success',url:'https://example.invalid/feed',server:'https://example.invalid/feed',password:'test-only',username:'test-only'}});
  });
  await page.goto('/web/calendar');
  const button=name=>page.getByRole('button',{name,exact:true});
  const modal=page.getByRole('dialog');
  await button(copy.systemCalendar).click();
  for (const [index,name] of [copy.subscribe,copy.revokeSubscription].entries()){
    await button(name).click();
    await button(copy.save).click();
    await expect(modal.getByRole('alert')).toHaveText(feedbackCopy.writeResultUnknown);
    await expect(modal.getByRole('alert')).toBeInViewport();
    await expect(button(copy.save)).toHaveCount(0);
    await expect(button(copy.retry)).toHaveCount(0);
    await page.screenshot({path:testInfo.outputPath('subscription-notice-'+index+'.png')});
    await modal.locator('.dialog-footer button').click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(button(copy.copyAddress)).toHaveCount(0);
    if(!index){
      expect(writes).toEqual(['create']);
      await button(name).click();
      await expect(modal).toContainText(copy.subscriptionResetConfirm);
      await button(copy.save).click();
      await expect(button(copy.copyAddress)).toBeVisible();
      await expect(page.getByRole('alert')).toHaveCount(0);
    }
  }
  expect(writes).toEqual(['create','create','revoke']);
});

test('calendar week aligns all 24 hour rows with unequal all-day and overlapping long meetings',async({page},testInfo)=>{
  await setup(page);
  const base={sourceKind:'manual',occurrenceDate:'2026-12-27',location:'Conference room A',title:'Long meeting for all departments and participating student groups'};
  const items=[
    {...base,id:'all',title:'All day meeting',allDay:true,startAt:'2026-12-26T16:00:00Z',endAt:'2026-12-27T16:00:00Z'},
    {...base,id:'one',startAt:'2026-12-27T01:25:00Z',endAt:'2026-12-27T03:00:00Z'},
    {...base,id:'two',startAt:'2026-12-27T01:40:00Z',endAt:'2026-12-27T02:00:00Z'},
    {...base,id:'three',startAt:'2026-12-27T02:30:00Z',endAt:'2026-12-27T04:00:00Z'}
  ];
  await page.route('**/api/getCalendar',route=>route.fulfill({json:{status:'success',items}}));
  await page.goto('/web/calendar?date=2026-12-27');
  await page.locator('.calendar-view-tabs').getByRole('button',{name:copy.week,exact:true}).click();
  const grid=page.locator('.calendar-columns');
  const columns=grid.locator('.calendar-column');
  await expect(columns).toHaveCount(7);
  await expect(columns.last().locator('.calendar-event')).toHaveCount(4);
  await expect(columns.last().locator('.calendar-all-day .calendar-event')).toHaveCount(1);
  await expect(columns.last().locator('.calendar-hour').nth(9).locator('.calendar-event')).toHaveCount(2);
  const measure=async()=>{
    const metrics=await grid.evaluate(node=>{
      const days=Array.from(node.querySelectorAll('.calendar-column'),day=>Array.from(day.querySelectorAll('.calendar-hour'),hour=>hour.getBoundingClientRect().top));
      const spread=days[0].map((_,hour)=>days.map(day=>day[hour])).map(values=>Math.max(...values)-Math.min(...values));
      const overflow=Math.max(...Array.from(node.querySelectorAll('.calendar-event'),row=>row.scrollWidth-row.clientWidth));
      return {spread,overflow,pageOverflow:document.documentElement.scrollWidth-innerWidth};
    });
    expect(metrics.spread).toHaveLength(24);
    expect(Math.max(...metrics.spread)).toBeLessThanOrEqual(1);
    expect(metrics.overflow).toBeLessThanOrEqual(1);
    expect(metrics.pageOverflow).toBeLessThanOrEqual(1);
  };
  await measure();
  await columns.last().locator('.calendar-hour').nth(9).scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath('calendar-week-hours.png')});
  await page.addStyleTag({content:'.calendar-columns .calendar-column {display:contents!important}'});
  await measure();
  await columns.last().locator('.calendar-all-day .calendar-event').click();
  await expect(page.getByRole('dialog',{name:items[0].title})).toBeVisible();
});

test('日程四种视图和空状态可用，页面不横向溢出',async({page})=>{
  await setup(page);const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/web/calendar');
  await expect(page.getByRole('button',{name:copy.ruleManage,exact:true})).toBeVisible();
  const actions=await page.locator('.calendar-primary-tabs > button').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {text:n.textContent,x:r.x,y:r.y,width:r.width,height:r.height};}));
  expect(actions.map(item=>item.text)).toEqual([copy.title,copy.ruleManage,copy.systemCalendar]);
  expect(Math.max(...actions.map(item=>item.y))-Math.min(...actions.map(item=>item.y))).toBeLessThan(1);
  expect(Math.max(...actions.map(item=>item.height))-Math.min(...actions.map(item=>item.height))).toBeLessThan(1);
  const controls=await page.locator('.calendar-navigation').evaluate(element=>Array.from(element.children).map(child=>child.getBoundingClientRect().top));
  expect(Math.max(...controls)-Math.min(...controls)).toBeLessThan(2);
  const search=await page.locator('.search-field').evaluate(element=>{const icon=element.querySelector('svg,img'),input=element.querySelector('input');return icon ? Math.abs((icon.getBoundingClientRect().top+icon.getBoundingClientRect().height/2)-(input.getBoundingClientRect().top+input.getBoundingClientRect().height/2)) : 999;});
  expect(search).toBeLessThan(2);
  for(const mode of ['month','week','day','list']){
    await page.locator('.calendar-view-tabs').getByRole('button',{name:copy[mode],exact:true}).click();
    await expect(page.locator('.calendar-view-tabs .tab-active')).toHaveText(copy[mode]);
  }
  await expect(page.getByText(copy.empty,{exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});
test('calendar empty results distinguish search and source from the viewing scope', async ({page}) => {
  await setup(page);
  await page.goto('/web/calendar');
  const empty = page.locator('.empty-state.card');
  await expect(empty).toHaveText(copy.empty);
  await page.getByLabel(copy.viewingRange).selectOption({ label: copy.readableScheduleScope });
  await expect(empty).toHaveText(copy.empty);
  await page.getByLabel(copy.search).fill('  Example  ');
  await expect(empty).toHaveText(homeCopy.text.noMatchingResults);
  await page.getByLabel(copy.search).fill('   ');
  await expect(empty).toHaveText(copy.empty);
  await page.getByLabel(copy.source).selectOption('manual');
  await expect(empty).toHaveText(homeCopy.text.noMatchingResults);
  await page.getByLabel(copy.source).selectOption('');
  await expect(empty).toHaveText(copy.empty);
  await page.route('**/api/getCalendar', route => route.fulfill({ json: { status: 'error', message: 'Unavailable' } }));
  await page.locator('.calendar-view-tabs').getByRole('button', { name: copy.list, exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(empty).toHaveCount(0);
});

test('calendar ranges retain actual review fields and the calendar timezone', async ({page}) => {
  await setup(page);
  await page.route('**/api/getCalendarConfiguration', route => route.fulfill({json:{status:'success',permissions:{},timezoneOffset:0}}));
  const item = {id:'review-event',occurrenceDate:'2026-11-14',title:'Review event',sourceKind:'manual',startAt:'2026-11-14T08:30:45Z',startAtReviewStatus:'review_required'};
  await page.route('**/api/getCalendar', route => route.fulfill({json:{status:'success',items:[item]}}));
  await page.goto('/web/calendar?date=2026-11-14');
  await page.locator('.calendar-view-tabs').getByRole('button',{name:copy.list,exact:true}).click();
  const card = page.getByRole('button').filter({hasText:'Review event'});
  await expect(card).toContainText('2026年11月14日 08:30 · 时间待核对');
  await card.click();
  await expect(page.getByRole('dialog',{name:'Review event'})).toContainText('2026年11月14日 08:30 · 时间待核对');
});

test('个人日程真实表单参数包含日期时间和提醒',async({page})=>{
  const calls=await setup(page);await page.goto('/web/calendar/edit?date=2026-11-02');
  await page.getByLabel(copy.name,{exact:true}).fill('日程保存回归');
  await page.getByRole('button',{name:copy.save,exact:true}).click();
  await expect(page).toHaveURL(/\/web\/calendar$/);
  const saved=calls.find(item=>item.name==='saveCalendarEvent');
  expect(saved.body).toMatchObject({title:'日程保存回归',startDate:'2026-11-02',startTime:'09:00',visibility:'private',reminders:[15]});
});

for (const end of ['until', 'count']) test('calendar rejects an empty repetition limit before saving ' + end, async ({page}, info) => {
  const calls = await setup(page);
  await page.goto('/web/calendar/edit?date=2026-11-02');
  await page.getByLabel(copy.name, {exact:true}).fill('Bounded event');
  await page.getByRole('combobox', {name:copy.recurrence, exact:true}).selectOption('daily');
  await page.getByLabel(copy.repeatEnd, {exact:true}).selectOption(end);
  const field = page.getByLabel(copy[end], {exact:true});
  const save = page.getByRole('button', {name:copy.save, exact:true});
  const writes = () => calls.filter(call => call.name === 'saveCalendarEvent');
  await save.click();
  await expect(field).toBeFocused();
  expect(await field.evaluate(input => input.validity.valueMissing)).toBe(true);
  expect(writes()).toHaveLength(0);
  await field.fill(end === 'until' ? '2026-11-01' : '0');
  await save.click();
  expect(await field.evaluate(input => input.validity.rangeUnderflow)).toBe(true);
  expect(writes()).toHaveLength(0);
  const value = end === 'until' ? '2026-11-03' : 2;
  await field.fill(String(value));
  await field.locator('..').screenshot({path:info.outputPath('calendar-limit-' + end + '.png')});
  await save.click();
  await expect(page.locator('.calendar-editor')).toHaveCount(0);
  expect(writes()).toHaveLength(1);
  expect(writes()[0].body.recurrence).toMatchObject({frequency:'daily', [end]:value});
  expect(writes()[0].body.recurrence[end === 'until' ? 'count' : 'until']).toBeUndefined();
});

test('calendar month cells and date selector remain readable on narrow screens', async ({ page }) => {
  await setup(page);
  await page.goto('/web/calendar');
  await expect(page.locator('.calendar-date').first()).toBeVisible();
  for (const width of [320, 375, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const boxes = await page.locator('.calendar-grid').evaluate(element => {
      const outer = element.getBoundingClientRect();
      return [...element.querySelectorAll('.calendar-date')].map(cell => {
        const rect = cell.getBoundingClientRect(), text = cell.querySelector('strong').getBoundingClientRect();
        return { right: rect.right, outerRight: outer.right, width: rect.width, textWidth: text.width,
          overflow: cell.scrollWidth - cell.clientWidth };
      });
    });
    for (const box of boxes) {
      expect(box.right).toBeLessThanOrEqual(box.outerRight + 1);
      expect(box.overflow).toBeLessThanOrEqual(1);
      expect(box.textWidth).toBeLessThanOrEqual(box.width);
    }
    const date = await page.locator('.calendar-navigation input').boundingBox();
    expect(date.width).toBeGreaterThanOrEqual(120);
  }
});
test('订阅重置需要确认，取消不发写请求',async({page})=>{
  const calls=await setup(page);await page.goto('/web/calendar');
  await page.getByRole('button',{name:copy.systemCalendar,exact:true}).click();
  await page.getByRole('button',{name:copy.subscribe,exact:true}).click();
  await expect(page.getByText(copy.subscriptionResetConfirm,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:copy.cancel,exact:true}).click();
  expect(calls.filter(item=>item.name==='manageCalendarSubscription')).toHaveLength(0);
  await page.getByRole('button',{name:copy.subscribe,exact:true}).click();
  await page.getByRole('button',{name:copy.save,exact:true}).click();
  await expect(page.getByText('https://example.invalid/calendar',{exact:true})).toBeVisible();
  expect(calls.filter(item=>item.name==='manageCalendarSubscription')).toHaveLength(1);
});
test('日程卡打开人员详情，退出确认不会叠放两个窗口',async({page})=>{
  await setup(page);
  const today=new Date(Date.now()+480*60000).toISOString().slice(0,10);
  const item={id:'meeting',occurrenceDate:today,title:'工作安排讨论会',startAt:today+'T01:00:00Z',endAt:today+'T02:00:00Z',allDay:false,location:'会议室',description:'讨论本周工作',sourceKind:'manual',visibility:'organization',version:1,attending:true,canUpdate:true,canCancel:true,participants:[{name:'测试成员',positions:[{department:'办公室',identityCategory:'成员',workGroup:''}]}]};
  await page.route('**/api/getCalendar',route=>route.fulfill({json:{status:'success',items:[item]}}));
  await page.goto('/web/calendar');
  await page.getByRole('button',{name:/工作安排讨论会/}).click();
  await expect(page.getByText('测试成员',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:copy.participantsExpand,exact:true}).click();
  await expect(page.getByText('测试成员',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:copy.participantsCollapse,exact:true}).click();
  await expect(page.getByText('测试成员',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:copy.participantsExpand,exact:true}).click();
  await page.getByRole('button',{name:copy.leave,exact:true}).click();
  await expect(page.getByText(copy.leaveConfirm,{exact:true})).toBeVisible();
  await expect(page.getByText('测试成员',{exact:true})).toHaveCount(0);
});

test('rule create and edit reveal the form below a long rule directory', async ({ page }) => {
  await setup(page);
  const rules = Array.from({ length: 18 }, (_, index) => ({ id: 'rule-' + index, version: 1, name: 'Rule ' + index, enabled: true, audience: [{ type: 'people', personIds: ['p'] }], targets: [{ type: 'self' }], actions: ['assign'] }));
  await page.route('**/api/getCalendarRules', route => route.fulfill({ json: { status: 'success', people: [], departments: [], identities: [], workGroups: [], rules } }));
  await page.goto('/web/calendar');
  await page.getByRole('button', { name: copy.ruleManage, exact: true }).click();
  const ruleActions = page.locator('article .card-actions').first();
  await expect(ruleActions).toBeVisible();
  await expect.poll(() => ruleActions.locator('button').evaluateAll(nodes => nodes.length > 0 && nodes.every(node => {
    const bounds = node.getBoundingClientRect();
    return bounds.height >= 26 && bounds.height < 40 && bounds.width < node.parentElement.clientWidth / 2;
  }))).toBe(true);
  await ruleActions.screenshot({ path: test.info().outputPath('calendar-rule-compact-actions.png'), animations: 'disabled' });
  await page.getByRole('button', { name: copy.createRule, exact: true }).click();
  await expect(page.getByLabel(copy.ruleName, { exact: true })).toBeInViewport();
  await page.getByRole('button', { name: copy.cancel, exact: true }).click();
  await expect(ruleActions.getByRole('button', { name: copy.edit, exact: true })).toHaveCount(0);
  await ruleActions.getByRole('button', { name: copy.editAudienceGroup, exact: true }).click();
  await expect(page.getByLabel(copy.ruleName, { exact: true })).toBeInViewport();
  await expect(page.getByLabel(copy.ruleName, { exact: true })).toHaveValue('Rule 0');
});

test('calendar rule refresh keeps a draft on retry and releases the editor after either permission is lost', async ({ page }) => {
  await setup(page);
  const writes = [];
  await page.route('**/api/saveCalendarRule', route => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { status: 'success' } });
  });
  const rule = { id: 'one', name: 'Plan', version: 1, enabled: true, canUpdate: true,
    audience: [{ type: 'scope', natureIds: ['n'], departmentIds: ['d'], workGroupIds: ['g'] }],
    targets: [{ type: 'self' }], actions: ['assign'] };
  let failed = false;
  const rules = { status: 'success', people: [], departments: [{ id: 'd', name: 'Operations' }], identities: [],
    natures: [{ id: 'n', name: 'Team' }], workGroups: [{ id: 'g', name: 'Planning', departmentId: 'd' }], rules: [rule] };
  await page.route('**/api/getCalendarRules', route => route.fulfill({
    json: failed ? { status: 'error', message: 'Unavailable' } : rules
  }));
  const refresh = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const button = name => page.getByRole('button', { name, exact: true });
  await page.goto('/web/calendar');
  await button(copy.ruleManage).click();
  const edit = page.locator('article').getByRole('button', { name: copy.editAudienceGroup, exact: true });
  await edit.click();
  const name = page.getByLabel(copy.ruleName, { exact: true });
  await name.fill('Pending');
  failed = true;
  await refresh();
  await expect(button(copy.retry)).toBeVisible();
  await expect(name).toHaveCount(0);
  await expect(edit).toHaveCount(0);
  failed = false;
  await button(copy.retry).click();
  await expect(name).toHaveValue('Pending');
  const groups = page.locator('form .calendar-condition').nth(2);
  await groups.locator('summary').click();
  await groups.getByRole('button').click();
  await expect(page.getByRole('dialog').locator('.dictionary-option')).toContainText('Planning');
  rule.canUpdate = false;
  await refresh();
  await expect(page.getByText(copy.forbidden, { exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(name).toHaveCount(0);
  await expect(edit).toHaveCount(0);
  await expect(button(copy.systemCalendar)).toBeEnabled();
  rule.canUpdate = true;
  await refresh();
  await edit.click();
  await expect(name).toHaveValue(rule.name);
  await expect(button(copy.systemCalendar)).toBeDisabled();
  await page.route('**/api/getCalendarConfiguration', route => route.fulfill({
    json: { status: 'success', permissions: { manage: true, rules: false }, timezoneOffset: 480 }
  }));
  await refresh();
  await expect(button(copy.ruleManage)).toHaveCount(0);
  await expect(name).toHaveCount(0);
  await expect(button(copy.systemCalendar)).toBeEnabled();
  expect(writes).toHaveLength(0);
});

test('readable calendar rules show only the granted edit and delete actions', async ({ page }) => {
  await setup(page);
  const base = { version: 1, enabled: true, audience: [{ type: 'people', personIds: ['p'] }],
    targets: [{ type: 'self' }], actions: ['assign'] };
  const readOnly = { ...base, id: 'read-only', name: 'Read only rule', canUpdate: false, canDelete: false };
  const editable = { ...base, id: 'editable', name: 'Editable rule', canUpdate: true, canDelete: true };
  await page.route('**/api/getCalendarRules', route => route.fulfill({ json: {
    status: 'success', canCreate: false, people: [], departments: [], identities: [], workGroups: [], rules: [readOnly, editable]
  } }));
  const writes = [];
  await page.route('**/api/saveCalendarRule', route => {
    const value = route.request().postDataJSON();
    writes.push(value);
    editable.name = value.name;
    return route.fulfill({ json: { status: 'success' } });
  });
  await page.goto('/web/calendar');
  await page.getByRole('button', { name: copy.ruleManage, exact: true }).click();
  const readOnlyCard = page.locator('article').filter({ hasText: readOnly.name });
  const editCard = page.locator('article').filter({ hasText: editable.name });
  await expect(readOnlyCard).toBeVisible();
  await expect(readOnlyCard.getByRole('button')).toHaveCount(0);
  await expect(readOnlyCard.getByRole('checkbox')).toHaveCount(0);
  await expect(page.getByRole('button', { name: copy.createRule, exact: true })).toHaveCount(0);
  await expect(editCard.getByRole('button', { name: copy.duplicate, exact: true })).toHaveCount(0);
  await editCard.getByRole('button', { name: copy.editAudienceGroup, exact: true }).click();
  await page.getByLabel(copy.ruleName, { exact: true }).fill('Updated rule');
  await page.getByRole('button', { name: copy.save, exact: true }).click();
  await expect(page.getByText('Updated rule', { exact: true })).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ id: 'editable', version: 1, name: 'Updated rule' });
});

test('安排规则复制后编辑保存，批量删除取消不发请求',async({page})=>{
  await setup(page);const writes=[];
  const rule={id:'rule',version:1,name:'办公室安排',enabled:true,audience:[{type:'people',personIds:['p']}],targets:[{type:'self'}],actions:['assign']};
  const config={status:'success',permissions:{manage:true,rules:true},timezoneOffset:480,people:[{personId:'p',name:'测试成员',assignments:[]}],departments:[],identities:[],workGroups:[],rules:[rule]};
  await page.route('**/api/getCalendarRules',r=>r.fulfill({json:config}));
  await page.route('**/api/saveCalendarRule',async r=>{const body=r.request().postDataJSON();writes.push(body);config.rules.push({...body,id:'copy',version:1});await r.fulfill({json:{status:'success'}});});
  await page.route('**/api/batchCalendarRules',async r=>{writes.push(r.request().postDataJSON());await r.fulfill({json:{status:'success'}});});
  await page.goto('/web/calendar');await page.getByRole('button',{name:copy.ruleManage,exact:true}).click();
  await expectCompactAction(page.getByRole('button',{name:copy.duplicate,exact:true}));
  await page.getByRole('button',{name:copy.duplicate,exact:true}).click();
  await page.getByLabel(copy.ruleName,{exact:true}).fill('复制后的安排');
  await page.getByRole('button',{name:copy.save,exact:true}).click();
  await expect(page.getByText('复制后的安排',{exact:true})).toBeVisible();
  expect(writes[0].id).toBeUndefined();expect(writes[0].audience[0].personIds).toEqual(['p']);
  await page.getByRole('checkbox',{name:/办公室安排/}).check();
  await expect(page.getByText('已选 1 项',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:copy.delete,exact:true}).click();
  await expect(page.getByText(copy.deleteRuleConfirm,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:copy.cancel,exact:true}).click();expect(writes).toHaveLength(1);
});

test('calendar primary tabs and inline editor preserve the browsing state',async({page})=>{
  const calls=await setup(page);
  await page.goto('/web/calendar?date=2026-11-02');
  await page.locator('.calendar-view-tabs').getByRole('button',{name:copy.list,exact:true}).click();
  await page.getByPlaceholder(copy.search).fill('saved filter');
  const before=await page.evaluate(()=>history.length);
  for(const label of [copy.systemCalendar,copy.ruleManage,copy.title]){
    await page.locator('.calendar-primary-tabs').getByRole('button',{name:label,exact:true}).click();
    await expect(page).toHaveURL(/\/calendar\?date=2026-11-02$/);
  }
  await expect(page.getByPlaceholder(copy.search)).toHaveValue('saved filter');
  await expect(page.locator('.calendar-view-tabs .tab-active')).toHaveText(copy.list);
  await page.getByRole('button',{name:copy.create,exact:true}).click();
  await expect(page.locator('.calendar-primary-tabs button:disabled')).toHaveCount(3);
  await page.getByLabel(copy.name,{exact:true}).fill('Inline saved event');
  await page.getByRole('button',{name:copy.save,exact:true}).click();
  await expect(page.locator('.calendar-editor')).toHaveCount(0);
  expect(calls.find(item=>item.name==='saveCalendarEvent').body.title).toBe('Inline saved event');
  await expect(page.getByPlaceholder(copy.search)).toHaveValue('saved filter');
  expect(await page.evaluate(()=>history.length)).toBe(before);
  await page.getByRole('button',{name:copy.create,exact:true}).click();
  await page.getByRole('button',{name:copy.cancel,exact:true}).click();
  await expect(page.locator('.calendar-editor')).toHaveCount(0);
});

test('calendar failed inline editor remains cancellable and copied rules open once',async({page})=>{
  await setup(page);
  const rule={id:'copied-rule',name:'Copied rule',version:1,enabled:true,audience:[{type:'people',personIds:[]}],targets:[{type:'self'}],actions:['assign']};
  await page.route('**/api/getCalendarRules',route=>route.fulfill({json:{status:'success',canCreate:true,rules:[rule],people:[],departments:[],identities:[],workGroups:[]}}));
  await page.goto('/web/calendar?copyKind=calendar.rules&copyId=copied-rule');
  await expect(page.getByLabel(copy.ruleName,{exact:true})).toHaveValue('Copied rule');
  await expect(page).not.toHaveURL(/copyId=/);
  await expect(page.locator('.calendar-primary-tabs button:disabled')).toHaveCount(3);
  await page.getByRole('button',{name:copy.cancel,exact:true}).click();
  await page.locator('.calendar-primary-tabs').getByRole('button',{name:copy.systemCalendar,exact:true}).click();
  await page.locator('.calendar-primary-tabs').getByRole('button',{name:copy.ruleManage,exact:true}).click();
  await expect(page.getByLabel(copy.ruleName,{exact:true})).toHaveCount(0);
  await page.locator('.calendar-primary-tabs').getByRole('button',{name:copy.title,exact:true}).click();
  await page.route('**/api/getCalendarConfiguration',route=>route.fulfill({json:{status:'error'}}));
  await page.getByRole('button',{name:copy.create,exact:true}).click();
  await expect(page.locator('.calendar-editor').getByRole('button',{name:copy.retry,exact:true})).toBeVisible();
  await page.locator('.calendar-editor').getByRole('button',{name:copy.cancel,exact:true}).click();
  await expect(page.locator('.calendar-editor')).toHaveCount(0);
  await expect(page.locator('.calendar-primary-tabs button:disabled')).toHaveCount(0);
});


for(const action of ['cancel','leave']) test('calendar failed refresh after confirmed '+action,async({page},info)=>{
  await setup(page);
  const item={id:'event',version:1,title:'December meeting',occurrenceDate:'2026-12-30',attending:true,canCancel:true,
    visibility:'organization',startAt:'2026-12-30T01:00:00Z',endAt:'2026-12-30T02:00:00Z',sourceKind:'manual',participants:[]};
  let changed=false,failRead=false,writes=0;
  await page.route('**/api/getCalendar',route=>failRead ? route.abort('failed') :
    route.fulfill({json:{status:'success',items:changed?[]:[item]}}));
  await page.route('**/api/changeCalendarParticipation',route=>{
    writes++;
    if(writes===1)return route.abort('failed');
    changed=true;failRead=true;
    return route.fulfill({json:{status:'success'}});
  });
  await page.goto('/web/calendar?date='+item.occurrenceDate);
  const card=page.getByRole('button',{name:/December meeting/});
  await card.click();
  await page.getByRole('button',{name:action==='leave'?copy.leave:copy.cancelEvent,exact:true}).click();
  const confirm=page.getByRole('button',{name:action==='leave'?copy.confirmLeave:copy.confirmedCancel,exact:true});
  await confirm.click();
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  await expect(card).toHaveCount(1);
  await confirm.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const alert=page.getByRole('alert');
  await expect(alert).toBeVisible();
  await expect(alert).toBeInViewport({ratio:1});
  await page.screenshot({path:info.outputPath(action+'-read-failed.png'),fullPage:true});
  await expect(card).toHaveCount(0);
  await expect(alert).toContainText(action==='leave'?copy.leftReadFailed:copy.cancelledReadFailed);
  failRead=false;
  await alert.getByRole('button',{name:copy.refresh,exact:true}).click();
  await expect(page.getByText(copy.empty,{exact:true})).toBeVisible();
  await expect(card).toHaveCount(0);
  expect(writes).toBe(2);
});

test('calendar saved edit clears the stale timeline and retries only the read',async({page})=>{
  const calls=await setup(page);
  const day='2026-12-30';
  const item={id:'meeting',occurrenceDate:day,version:1,title:'Weekly meeting',sourceKind:'manual',visibility:'private',
    startAt:day+'T01:00:00Z',endAt:day+'T02:00:00Z',canUpdate:true,targets:[{type:'self'}],
    form:{title:'Weekly meeting',startDate:day,endDate:day,startTime:'09:00',endTime:'10:00',recurrence:{frequency:'none'}}};
  let failRead=false;
  await page.route('**/api/getCalendar',route=>failRead?route.abort('failed'):route.fulfill({json:{status:'success',items:[item]}}));
  await page.goto('/web/calendar?date='+day);
  const button=name=>page.getByRole('button',{name,exact:true});
  await button(copy.week).click();
  await page.getByRole('button',{name:/Weekly meeting/}).click();
  await button(copy.edit).click();
  await page.getByLabel(copy.name,{exact:true}).fill('Updated meeting');
  failRead=true;
  await button(copy.save).click();
  const alert=page.getByRole('alert');
  await expect(alert).toContainText(copy.savedReadFailed);
  await expect(page.locator('.calendar-event')).toHaveCount(0);
  failRead=false;
  item.title='Updated meeting';
  await button(copy.refresh).click();
  await expect(page.getByRole('button',{name:/Updated meeting/})).toBeVisible();
  expect(calls.filter(call=>call.name==='saveCalendarEvent')).toHaveLength(1);
});

test('calendar participation confirmation keeps errors visible and freezes its target',async({page},testInfo)=>{
  await setup(page);
  const item={id:'confirmation-meeting',version:7,occurrenceDate:'2026-11-14',title:'Confirmation target',startAt:'2026-11-14T01:00:00Z',endAt:'2026-11-14T02:00:00Z',sourceKind:'manual',visibility:'organization',attending:true,canUpdate:true,canCancel:true,participants:[]};
  let removed=false;
  await page.route('**/api/getCalendar',route=>route.fulfill({json:{status:'success',items:removed?[]:[item]}}));
  const writes=[];
  let release;
  await page.route('**/api/changeCalendarParticipation',async route=>{
    writes.push(route.request().postDataJSON());
    await new Promise(resolve=>{release=resolve;});
    if(writes.length===1)await route.fulfill({json:{status:'error'}});
    else{removed=true;await route.fulfill({json:{status:'success'}});}
  });
  await page.goto('/web/calendar?date=2026-11-14');
  await page.getByRole('button',{name:/Confirmation target/}).click();
  await page.getByRole('button',{name:copy.leave,exact:true}).click();
  let dialog=page.getByRole('dialog',{name:copy.leave,exact:true});
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(dialog.locator('.dialog-body > .stack')).toBeVisible();
  await expect(dialog.getByText(copy.scope,{exact:true})).toBeVisible();
  await dialog.getByLabel(copy.scope,{exact:true}).selectOption('following');
  await dialog.getByRole('button',{name:copy.confirmLeave,exact:true}).click();
  await expect.poll(()=>writes.length).toBe(1);
  await expect(dialog.getByLabel(copy.scope,{exact:true})).toBeDisabled();
  await expect(dialog.getByRole('button',{name:copy.cancel,exact:true})).toBeDisabled();
  await expect(dialog.getByRole('button',{name:copy.confirmLeave,exact:true})).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  expect(writes[0]).toMatchObject({id:item.id,version:7,occurrenceDate:'2026-11-14',scope:'following',action:'leave'});
  release();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByRole('button',{name:copy.cancel,exact:true})).toBeEnabled();
  await expect(dialog.getByRole('alert')).toBeInViewport();
  await page.screenshot({path:testInfo.outputPath('calendar-confirmation-failure.png')});
  await dialog.getByRole('button',{name:copy.cancel,exact:true}).click();
  dialog=page.getByRole('dialog',{name:item.title,exact:true});
  await expect(dialog).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  expect(writes).toHaveLength(1);
  await dialog.getByRole('button',{name:copy.cancelEvent,exact:true}).click();
  dialog=page.getByRole('dialog',{name:copy.cancelEvent,exact:true});
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  await dialog.getByRole('button',{name:copy.confirmedCancel,exact:true}).click();
  await expect.poll(()=>writes.length).toBe(2);
  expect(writes[1]).toMatchObject({id:item.id,version:7,occurrenceDate:'2026-11-14',scope:'instance',action:'cancel'});
  release();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button',{name:/Confirmation target/})).toHaveCount(0);
});


test('calendar date markers keep equal rows and event cards keep readable hierarchy',async({page},testInfo)=>{
  await setup(page);
  const event=(id,date,title,sourceKind='manual',allDay=false)=>({id,version:1,occurrenceDate:date,title,sourceKind,allDay,location:'Meeting room with a long location description',startAt:allDay?date+'T00:00:00+08:00':date+'T01:00:00Z',endAt:allDay?new Date(Date.parse(date+'T00:00:00+08:00')+86400000).toISOString():date+'T02:00:00Z'});
  const items=[event('one','2026-11-02','Short title'),event('long','2026-11-03','A longer calendar event title that wraps naturally across several lines without hiding its full meaning'),event('other','2026-11-03','Other source','venue_activity'),event('all-day','2026-11-03','All day event','manual',true)];
  let fail=false;
  await page.route('**/api/getCalendar',route=>route.fulfill({json:fail?{status:'error'}:{status:'success',items}}));
  await page.goto('/web/calendar?date=2026-11-03');
  const label=(date,count)=>copy.calendarDayLabel.replace('{date}',date).replace('{count}',String(count));
  await expect(page.getByRole('button',{name:label('2026-11-01',0),exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:label('2026-11-02',1),exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:label('2026-11-03',3),exact:true})).toBeVisible();
  await expect(page.locator('.calendar-count')).toHaveText(copy.scheduleCount.replace('{count}','3'));
  const boxes=await page.locator('.calendar-date').evaluateAll(nodes=>nodes.map(node=>({height:node.getBoundingClientRect().height,text:node.textContent.trim(),marker:node.querySelector('.calendar-marker-row').getBoundingClientRect().height})));
  expect(Math.max(...boxes.map(box=>box.height))-Math.min(...boxes.map(box=>box.height))).toBeLessThan(1);
  expect(Math.max(...boxes.map(box=>box.marker))-Math.min(...boxes.map(box=>box.marker))).toBeLessThan(1);
  expect(boxes.every(box=>/^\d{1,2}$/.test(box.text))).toBe(true);
  const heading=await page.locator('.calendar-heading').evaluate(node=>{
    const title=node.querySelector('h2'),button=node.querySelector('button'),box=node.getBoundingClientRect();
    return {titleHeight:title.getBoundingClientRect().height,titleLine:parseFloat(getComputedStyle(title).lineHeight),buttonWidth:button.getBoundingClientRect().width,width:box.width};
  });
  expect(heading.titleHeight).toBeLessThan(heading.titleLine*1.5);
  expect(heading.buttonWidth).toBeLessThan(heading.width/2);
  const inspectCards=async()=>{
    const rows=await page.locator('.calendar-event').evaluateAll(nodes=>nodes.map(node=>{
      const title=node.querySelector('.calendar-event-title'),meta=node.querySelector('.calendar-event-meta'),chip=node.querySelector('.chip');
      return {width:node.clientWidth,overflow:node.scrollWidth-node.clientWidth,titleSize:parseFloat(getComputedStyle(title).fontSize),metaSize:parseFloat(getComputedStyle(meta).fontSize),chipWidth:chip.getBoundingClientRect().width,titleY:title.getBoundingClientRect().top,metaY:meta.getBoundingClientRect().top};
    }));
    expect(rows.length).toBeGreaterThan(0);
    for(const row of rows){expect(row.overflow).toBeLessThanOrEqual(1);expect(row.titleSize).toBeGreaterThan(row.metaSize);expect(row.chipWidth).toBeLessThan(row.width);expect(row.metaY).toBeGreaterThan(row.titleY);}
  };
  await inspectCards();
  await page.locator('.calendar-grid').scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath('calendar-month-cards.png'),fullPage:true});
  await page.getByLabel(copy.source,{exact:true}).selectOption('manual');
  await expect(page.getByRole('button',{name:label('2026-11-03',2),exact:true})).toBeVisible();
  await page.getByPlaceholder(copy.search).fill('longer');
  await expect(page.getByRole('button',{name:label('2026-11-03',1),exact:true})).toBeVisible();
  await expect(page.locator('.calendar-count')).toHaveText(copy.scheduleCount.replace('{count}','1'));
  await page.getByPlaceholder(copy.search).fill('');
  for(const mode of ['day','week','list']){
    await page.locator('.calendar-view-tabs').getByRole('button',{name:copy[mode],exact:true}).click();
    await expect(page.locator('.calendar-event').first()).toBeVisible();
    await inspectCards();
  }
  fail=true;
  await page.locator('.calendar-view-tabs').getByRole('button',{name:copy.month,exact:true}).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.calendar-count')).toHaveCount(0);
  await expect(page.getByRole('button',{name:'2026-11-03',exact:true})).toBeVisible();
});


test('calendar viewing range adds readable events without edit powers and resets on revoked access',async({page},testInfo)=>{
  await setup(page);
  let canReadAll=true,includeExtra=true,holdDefault=false,release;
  const own={id:'own',version:1,occurrenceDate:'2026-11-03',title:'My participating event',sourceKind:'manual',startAt:'2026-11-03T01:00:00Z',endAt:'2026-11-03T02:00:00Z',attending:true,canUpdate:false,canCancel:false,visibility:'organization',participants:[]};
  const extra={...own,id:'readable',title:'Additional read only event',attending:false};
  const calls=[];
  await page.route('**/api/getCalendarConfiguration',route=>route.fulfill({json:{status:'success',permissions:{manage:canReadAll,rules:false},timezoneOffset:480}}));
  await page.route('**/api/getCalendar',async route=>{
    const body=route.request().postDataJSON();calls.push(body);
    if(holdDefault&&!body.managed)await new Promise(resolve=>{release=resolve;});
    await route.fulfill({json:{status:'success',items:body.managed&&includeExtra?[own,extra]:[own]}});
  });
  await page.goto('/web/calendar?date=2026-11-03');
  const scope=page.getByLabel(copy.viewingRange,{exact:true});
  await expect(scope).toHaveValue('false');
  await expect(page.getByRole('button',{name:/My participating event/})).toBeVisible();
  await expect(page.getByRole('button',{name:/Additional read only event/})).toHaveCount(0);
  await scope.selectOption({label:copy.readableScheduleScope});
  await expect(page.getByRole('button',{name:/Additional read only event/})).toBeVisible();
  expect(calls.at(-1).managed).toBe(true);
  await expect(page.getByRole('button',{name:/My participating event/})).toBeVisible();
  await page.locator('.calendar-filters').scrollIntoViewIfNeeded();
  await page.screenshot({path:testInfo.outputPath('calendar-viewing-range.png')});
  await page.getByRole('button',{name:/Additional read only event/}).click();
  const dialog=page.getByRole('dialog',{name:extra.title,exact:true});
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button',{name:copy.edit,exact:true})).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:copy.cancelEvent,exact:true})).toHaveCount(0);
  await expect(dialog.getByRole('button',{name:copy.leave,exact:true})).toHaveCount(0);
  await dialog.locator('.dialog-footer').getByRole('button',{name:copy.close,exact:true}).click();
  includeExtra=false;
  await scope.selectOption({label:copy.ownScheduleScope});
  await expect(scope).toBeEnabled();
  await scope.selectOption({label:copy.readableScheduleScope});
  await expect(scope).toBeEnabled();
  await expect(page.locator('.calendar-event')).toHaveCount(1);
  includeExtra=true;
  await scope.selectOption({label:copy.ownScheduleScope});
  await expect(scope).toBeEnabled();
  await scope.selectOption({label:copy.readableScheduleScope});
  await expect(page.getByRole('button',{name:/Additional read only event/})).toBeVisible();
  const previousCalls=calls.length;
  canReadAll=false;holdDefault=true;
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await expect(scope).toHaveCount(0);
  await expect(page.locator('.calendar-event')).toHaveCount(0);
  await expect.poll(()=>calls.length).toBeGreaterThan(previousCalls);
  expect(calls.slice(previousCalls).every(call=>call.managed===false)).toBe(true);
  holdDefault=false;release();
  await expect(page.getByRole('button',{name:/My participating event/})).toBeVisible();
  await expect(page.getByRole('button',{name:/Additional read only event/})).toHaveCount(0);
});


test('calendar source editor cannot submit read only participant settings and can retry read errors',async({page},testInfo)=>{
  await setup(page);
  const reads=[],writes=[];
  let fail=false;
  await page.route('**/api/getCalendarParticipants',route=>{
    reads.push(route.request().postDataJSON());
    return route.fulfill({json:fail?{status:'error'}:{status:'success',canEdit:false,version:3,targets:[],participants:[]}});
  });
  await page.route('**/api/saveCalendarParticipants',route=>{writes.push(route.request().postDataJSON());return route.fulfill({json:{status:'success'}});});
  await page.goto('/web/calendar/edit?sourceKind=venue_activity&sourceId=activity');
  await expect(page.locator('.shell-heading')).toContainText(copy.editParticipants);
  const editor=page.locator('.calendar-editor');
  await expect(editor.getByRole('status')).toHaveText(copy.participantSettingsReadOnly);
  await expect(editor.locator('form')).toHaveCount(0);
  await expect(editor.getByRole('button',{name:copy.save,exact:true})).toHaveCount(0);
  expect(reads[0]).toEqual({sourceKind:'venue_activity',sourceId:'activity',edit:true});
  await page.keyboard.press('Enter');
  expect(writes).toHaveLength(0);
  await page.screenshot({path:testInfo.outputPath('calendar-source-readonly.png')});
  await editor.getByRole('button',{name:copy.cancel,exact:true}).click();
  await expect(page).toHaveURL(/\/web\/calendar$/);
  fail=true;
  await page.goto('/web/calendar/edit?sourceKind=venue_activity&sourceId=activity');
  await expect(editor.getByRole('alert')).toBeVisible();
  await expect(editor.getByRole('status')).toHaveCount(0);
  await expect(editor.locator('form')).toHaveCount(0);
  fail=false;
  await editor.getByRole('button',{name:copy.retry,exact:true}).click();
  await expect(editor.getByRole('status')).toHaveText(copy.participantSettingsReadOnly);
  await expect(editor.getByRole('button',{name:copy.save,exact:true})).toHaveCount(0);
  await editor.getByRole('button',{name:copy.cancel,exact:true}).click();
  await expect(page).toHaveURL(/\/web\/calendar$/);
  expect(writes).toHaveLength(0);
});


test('calendar detail keeps leave and close aligned in the final action row',async({page},testInfo)=>{
  await setup(page);
  const item={id:'aligned-actions',version:1,occurrenceDate:'2026-11-03',title:'Aligned detail actions',sourceKind:'manual',startAt:'2026-11-03T01:00:00Z',endAt:'2026-11-03T02:00:00Z',visibility:'organization',attending:true,canUpdate:true,canCancel:true,participants:[]};
  await page.route('**/api/getCalendar',route=>route.fulfill({json:{status:'success',items:[item]}}));
  await page.goto('/web/calendar?date=2026-11-03');
  for(const [canUpdate,canCancel] of [[true,true],[true,false],[false,true],[false,false]]){
    Object.assign(item,{canUpdate,canCancel});
    await page.getByRole('button',{name:/Aligned detail actions/}).click();
    const dialog=page.getByRole('dialog',{name:item.title,exact:true});
    const footer=dialog.locator('.calendar-detail-footer');
    const rows=footer.locator('.calendar-detail-actions');
    const last=rows.last();
    await expect(last.getByRole('button')).toHaveText([copy.leave,copy.close]);
    await expect(dialog.locator('.dialog-body').getByRole('button',{name:copy.leave,exact:true})).toHaveCount(0);
    const geometry=await rows.evaluateAll(nodes=>nodes.map(node=>({width:node.getBoundingClientRect().width,buttons:[...node.querySelectorAll('button')].map(button=>{const rect=button.getBoundingClientRect();return {x:rect.x,y:rect.y,width:rect.width,height:rect.height,bottom:rect.bottom,minHeight:parseFloat(getComputedStyle(button).minHeight),viewport:innerHeight};})})));
    for(const row of geometry){
      expect(row.buttons.length).toBeLessThanOrEqual(2);
      for(const button of row.buttons){expect(button.height).toBeGreaterThanOrEqual(button.minHeight);expect(button.bottom).toBeLessThanOrEqual(button.viewport+1);}
      if(row.buttons.length===2){expect(Math.abs(row.buttons[0].y-row.buttons[1].y)).toBeLessThan(1);expect(Math.abs(row.buttons[0].height-row.buttons[1].height)).toBeLessThan(1);}
      else expect(Math.abs(row.buttons[0].width-row.width)).toBeLessThan(1);
    }
    if(canUpdate===canCancel)await page.screenshot({path:testInfo.outputPath(`calendar-detail-actions-${canUpdate?'all':'participation'}.png`)});
    await last.getByRole('button',{name:copy.leave,exact:true}).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.getByRole('dialog',{name:copy.leave,exact:true}).getByRole('button',{name:copy.cancel,exact:true}).click();
    await dialog.locator('.calendar-detail-footer').getByRole('button',{name:copy.close,exact:true}).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});


test('calendar uses a shared read only person table without merging names or clipping long roles',async({page},testInfo)=>{
  await setup(page);
  const people=[{name:'Same name',personReference:'first',positions:[{identityCategory:'Member',department:'Department A',workGroup:'Group A'},{identityCategory:'Second role',department:'An unusually long department name that must wrap without hiding its ending',workGroup:'Group A'}]},{name:'Same name',personReference:'second',positions:[]},...Array.from({length:28},(_,index)=>({name:'Participant '+index,positions:[{identityCategory:'Member',department:'Department '+index,workGroup:'Group '+index}]}))];
  people[2].positionNotice='Historical role not verified';people[2].positions=[{label:'Do not show inferred role'}];
  people[3].positions=[{label:'Original work role display'}];
  people[4].positions=[{department:'Department A', workGroup:'Department A · Group A', identityCategory:'Member'}];
  const item={id:'roster-event',version:1,occurrenceDate:'2026-11-03',title:'Shared roster',sourceKind:'manual',startAt:'2026-11-03T01:00:00Z',endAt:'2026-11-03T02:00:00Z',visibility:'organization',attending:true,participants:people};
  await page.route('**/api/getCalendar',route=>route.fulfill({json:{status:'success',items:[item]}}));
  await page.route('**/api/resolvePersonLinks',route=>route.fulfill({json:{status:'success',links:[{ref:'reference:first',target:{kind:'contact',key:'contact-first'}}]}}));
  await page.goto('/web/calendar?date=2026-11-03');
  await page.getByRole('button',{name:/Shared roster/}).click();
  const dialog=page.getByRole('dialog',{name:item.title,exact:true});
  await expect(dialog.locator('.calendar-detail-body > p')).toHaveCount(0);
  await dialog.getByRole('button',{name:copy.participantsExpand,exact:true}).click();
  const table=dialog.locator('.readonly-person-table');
  await expect(table.getByRole('columnheader')).toHaveText([homeCopy.text.name,homeCopy.text.regularPosition]);
  await expect(table.locator('tbody tr')).toHaveCount(30);
  await expect(table.getByText('Historical role not verified',{exact:true})).toHaveCount(1);
  await expect(table.getByText('Do not show inferred role',{exact:true})).toHaveCount(0);
  await expect(table.getByText('Original work role display',{exact:true})).toHaveCount(1);
  await expect(table.getByText('Same name',{exact:true})).toHaveCount(2);
  await expect(table.locator('tbody tr').first().locator('.readonly-person-position')).toHaveCount(2);
  const roles = table.locator('tbody tr').first().locator('.readonly-person-position');
  await expect(roles.locator('.chip-sky')).toHaveText(['Member', 'Second role']);
  await expect(roles.locator('.chip-blue')).toHaveText(people[0].positions.map(position => position.department));
  await expect(roles.locator('.chip-green')).toHaveText(['Group A', 'Group A']);
  await expect(table.locator('tbody tr').nth(4).locator('.chip-green')).toHaveText(picker.groupWithDepartment('Group A',''));
  await expect(table.getByRole('link',{name:'Same name',exact:true})).toHaveAttribute('href',/contact-first/);
  await expect(table.getByText(copy.noPosition,{exact:true})).toBeVisible();
  const geometry=await table.evaluate(node=>{const tableBox=node.getBoundingClientRect(),nameBox=node.querySelector('th').getBoundingClientRect();return {width:tableBox.width,nameWidth:nameBox.width,overflow:node.scrollWidth-node.clientWidth,scroll:getComputedStyle(node).overflowY};});
  expect(geometry.overflow).toBeLessThanOrEqual(1);
  expect(geometry.scroll).not.toBe('auto');
  if(page.viewportSize().width<520)expect(Math.abs(geometry.nameWidth/geometry.width-0.28)).toBeLessThan(0.02);
  else expect(geometry.nameWidth).toBeGreaterThanOrEqual(110);
  await page.screenshot({path:testInfo.outputPath('calendar-readonly-table-top.png')});
  await table.getByText('Participant 27',{exact:true}).scrollIntoViewIfNeeded();
  await expect(table.getByText('Participant 27',{exact:true})).toBeInViewport();
  await dialog.locator('.dialog-body').evaluate(body => { body.scrollTop = body.scrollHeight; });
  await expect(table.locator('tbody tr').last()).toBeInViewport({ ratio: 0.99 });
  await expect(table.locator('tbody tr').last().locator('.chip-green')).toHaveText('Group 27');
  expect(await table.evaluate(node => {
    const body = node.closest('.dialog-body').getBoundingClientRect();
    const row = node.querySelector('tbody tr:last-child').getBoundingClientRect();
    return row.top >= body.top - 1 && row.bottom <= body.bottom + 1 &&
      [...node.querySelectorAll('.chip')].every(chip => chip.scrollWidth <= chip.clientWidth + 1);
  })).toBe(true);
  const footer=dialog.locator('.calendar-detail-footer');
  await expect(footer.getByRole('button',{name:copy.close,exact:true})).toBeInViewport();
  await page.screenshot({path:testInfo.outputPath('calendar-readonly-table-bottom.png')});
  await footer.getByRole('button',{name:copy.close,exact:true}).click();
  item.participants=[];
  await page.getByRole('button',{name:/Shared roster/}).click();
  await expect(dialog.getByText(copy.noParticipants,{exact:true})).toBeVisible();
  await expect(dialog.locator('table')).toHaveCount(0);
});


test('calendar list clears the previous month when loading the new month fails',async({page})=>{
  await setup(page);
  await page.route('**/api/getCalendar',route=>route.fulfill({json:route.request().postDataJSON().start==='2026-12-01'
    ? {status:'error'} : {status:'success',items:[{id:'old-month',occurrenceDate:'2026-11-27',title:'November only',sourceKind:'manual',startAt:'2026-11-27T01:00:00Z',endAt:'2026-11-27T02:00:00Z'}]}}));
  await page.goto('/web/calendar?date=2026-11-27');
  await page.getByRole('button',{name:copy.list,exact:true}).click();
  await expect(page.getByRole('button',{name:/November only/})).toBeVisible();
  await page.getByRole('button',{name:copy.next,exact:true}).click();
  await expect(page.locator('.calendar-results-heading')).toContainText('2026-12');
  await expect(page.getByRole('button',{name:copy.retry,exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:/November only/})).toHaveCount(0);
});

test('calendar weekly schedule needs a selected weekday before the end',async({page},info)=>{
  const calls=await setup(page);
  await page.goto('/web/calendar/edit?date=2026-12-29');
  await expect(page.locator('.shell-heading')).toContainText(copy.create);
  await page.getByLabel(copy.name,{exact:true}).fill('Monday meeting');
  await page.getByRole('combobox',{name:copy.recurrence,exact:true}).selectOption('weekly');
  await page.locator('.calendar-weekdays label').first().click();
  await page.getByLabel(copy.repeatEnd,{exact:true}).selectOption('until');
  const cutoff=page.getByLabel(copy.until,{exact:true});
  await cutoff.fill('2026-12-31');
  const save=page.getByRole('button',{name:copy.save,exact:true});
  const writes=()=>calls.filter(call=>call.name==='saveCalendarEvent');
  await save.click();
  const alert=page.locator('.calendar-editor [role="alert"]');
  await expect(alert).toHaveText(copy.noMatchingWeekday);
  await page.screenshot({path:info.outputPath('weekly.png')});
  expect(writes()).toHaveLength(0);
  await expect(alert).toBeInViewport({ratio:1});
  await cutoff.fill('2027-01-04');
  await save.click();
  await expect.poll(()=>writes().length).toBe(1);
  expect(writes()[0].body.recurrence).toMatchObject({frequency:'weekly',weekdays:[1],until:'2027-01-04'});
});

test('calendar moves the final occurrence into January and keeps the original deadline',async({page})=>{
  const calls=await setup(page);
  const recurrence={frequency:'daily',interval:1,weekdays:[],until:'2026-12-31'};
  const item={id:'year-end',version:2,occurrenceDate:'2026-12-31',visibility:'private',targets:[{type:'self'}],canUpdate:true,sourceKind:'manual',
    title:'Year end',startAt:'2026-12-31T01:00:00.000Z',endAt:'2026-12-31T02:00:00.000Z',allDay:false,
    form:{title:'Year end',startDate:'2026-12-29',endDate:'2026-12-29',startTime:'09:00',endTime:'10:00',recurrence,reminders:[5]}};
  await page.route('**/api/getCalendar',route=>route.fulfill({json:{status:'success',items:[item]}}));
  await page.goto('/web/calendar/edit?id=year-end&date=2026-12-31');
  await expect(page.locator('.shell-heading')).toContainText(copy.edit);
  for(const label of [copy.startDate,copy.endDate])await page.getByLabel(label,{exact:true}).fill('2027-01-01');
  const cutoff=page.getByLabel(copy.until,{exact:true});
  await expect(cutoff).toBeDisabled();
  await expect(cutoff).toHaveValue('2026-12-31');
  await page.getByRole('button',{name:copy.save,exact:true}).click();
  const writes=()=>calls.filter(call=>call.name==='saveCalendarEvent');
  await expect.poll(()=>writes().length).toBe(1);
  expect(writes()[0].body).toMatchObject({id:item.id,scope:'instance',occurrenceDate:item.occurrenceDate,startDate:'2027-01-01',endDate:'2027-01-01',recurrence});
});

for (const saveScope of ['instance','following','series']) test('calendar scope drafts preserve unsaved fields and save only '+saveScope,async({page})=>{
  await setup(page);
  const recurrence={frequency:'daily',interval:1,weekdays:[],count:30};
  const item={id:'scope-event',version:4,occurrenceDate:'2026-11-14',visibility:'private',targets:[{type:'self'}],canUpdate:true,sourceKind:'manual',
    title:'Occurrence title',startAt:'2026-11-15T03:30:00.000Z',endAt:'2026-11-15T04:30:00.000Z',allDay:false,
    form:{title:'Occurrence title',location:'Occurrence room',description:'Occurrence detail',allDay:false,startDate:'2026-11-01',endDate:'2026-11-01',startTime:'09:00',endTime:'10:00',recurrence,reminders:[5]},
    seriesForm:{title:'Series title',location:'Series room',description:'Series detail',allDay:false,startDate:'2026-11-01',endDate:'2026-11-01',startTime:'09:00',endTime:'10:00',recurrence,reminders:[60]}};
  await page.route('**/api/getCalendar',route=>route.fulfill({json:{status:'success',items:[item]}}));
  let saved;
  await page.route('**/api/saveCalendarEvent',route=>{saved=route.request().postDataJSON();return route.fulfill({json:{status:'success',id:item.id,version:5}});});
  await page.goto('/web/calendar/edit?id=scope-event&date=2026-11-14');
  const scope=page.getByRole('combobox',{name:copy.scope,exact:true}),name=page.getByLabel(copy.name,{exact:true});
  await expect(name).toHaveValue('Occurrence title');
  await expect(page.getByLabel(copy.startDate,{exact:true})).toHaveValue('2026-11-15');
  await expect(page.getByLabel(copy.startTime,{exact:true})).toHaveValue('11:30');
  await name.fill('Unsaved occurrence');
  await page.getByLabel(copy.startTime,{exact:true}).fill('13:00');
  await page.getByLabel(copy.endTime,{exact:true}).fill('14:00');
  await page.getByLabel(copy.reminders,{exact:true}).selectOption('30');
  await scope.selectOption('series');
  await expect(name).toHaveValue('Series title');
  await expect(page.getByLabel(copy.startDate,{exact:true})).toHaveValue('2026-11-01');
  await expect(page.getByLabel(copy.startTime,{exact:true})).toHaveValue('09:00');
  await expect(page.getByLabel(copy.reminders,{exact:true})).toHaveValue('60');
  await name.fill('Unsaved series');
  await page.getByLabel(copy.allDay,{exact:true}).check();
  await page.getByRole('combobox',{name:copy.recurrence,exact:true}).selectOption('weekly');
  await page.getByLabel(copy.weekdays[0],{exact:true}).check();
  await page.getByLabel(copy.repeatEnd,{exact:true}).selectOption('none');
  await page.getByLabel(copy.reminders,{exact:true}).selectOption('1440');
  await scope.selectOption('following');
  await expect(name).toHaveValue('Unsaved occurrence');
  await expect(page.getByLabel(copy.startDate,{exact:true})).toHaveValue('2026-11-15');
  await expect(page.getByLabel(copy.startTime,{exact:true})).toHaveValue('13:00');
  await expect(page.getByLabel(copy.allDay,{exact:true})).not.toBeChecked();
  await expect(page.getByRole('combobox',{name:copy.recurrence,exact:true})).toHaveValue('daily');
  await expect(page.getByRole('combobox',{name:copy.recurrence,exact:true})).toBeDisabled();
  await expect(page.getByLabel(copy.repeatEnd,{exact:true})).toHaveValue('count');
  await expect(page.getByLabel(copy.reminders,{exact:true})).toHaveValue('30');
  await scope.selectOption('instance');
  await expect(name).toHaveValue('Unsaved occurrence');
  await scope.selectOption('series');
  await expect(name).toHaveValue('Unsaved series');
  await expect(page.getByLabel(copy.allDay,{exact:true})).toBeChecked();
  await expect(page.getByRole('combobox',{name:copy.recurrence,exact:true})).toHaveValue('weekly');
  await expect(page.getByLabel(copy.repeatEnd,{exact:true})).toHaveValue('none');
  await expect(page.getByLabel(copy.reminders,{exact:true})).toHaveValue('1440');
  await scope.selectOption(saveScope);
  await page.getByRole('button',{name:copy.save,exact:true}).click();
  await expect(page.locator('.calendar-editor')).toHaveCount(0);
  expect(saved).toMatchObject({id:item.id,version:4,occurrenceDate:'2026-11-14',scope:saveScope,targets:[{type:'self'}]});
  if(saveScope==='series'){
    expect(saved).toMatchObject({title:'Unsaved series',startDate:'2026-11-01',endDate:'2026-11-02',allDay:true,reminders:[1440],recurrence:{frequency:'weekly',weekdays:[1]}});
    expect(saved.recurrence.count).toBeUndefined();
  }else{
    expect(saved).toMatchObject({title:'Unsaved occurrence',startDate:'2026-11-15',startTime:'13:00',endTime:'14:00',allDay:false,reminders:[30],recurrence});
  }
  await page.goto('/web/calendar/edit?id=scope-event&date=2026-11-14');
  await expect(name).toHaveValue('Occurrence title');
  await expect(page.getByLabel(copy.startTime,{exact:true})).toHaveValue('11:30');
  await scope.selectOption('series');
  await expect(name).toHaveValue('Series title');
  await expect(page.getByLabel(copy.allDay,{exact:true})).not.toBeChecked();
  await expect(page.getByLabel(copy.reminders,{exact:true})).toHaveValue('60');
});


test('calendar restores timed dates after all day and preserves explicit and multi-day edits', async ({ page }, info) => {
  const calls = await setup(page);
  const field = key => page.getByLabel(copy[key], { exact: true });
  const all = field('allDay'), start = field('startDate'), end = field('endDate');
  const scope = page.getByRole('combobox', { name: copy.scope, exact: true });
  const date = '2028-02-29';
  const save = async () => {
    await page.getByRole('button', { name: copy.save, exact: true }).click();
    await expect(page).toHaveURL(/\/web\/calendar$/);
    const body = calls.filter(item => item.name === 'saveCalendarEvent').at(-1).body;
    expect(body).not.toHaveProperty('autoEndDate');
    return body;
  };
  await page.goto('/web/calendar/edit?date=' + date);
  await field('name').fill('Test event');
  await all.check();
  await expect(end).toHaveValue('2028-03-01');
  await all.uncheck();
  await expect(end).toHaveValue(date);
  await all.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: info.outputPath('same-date.png'), scale: 'css', animations: 'disabled' });
  const form = await save();
  expect(form).toMatchObject({ allDay: false, startDate: date, endDate: date, startTime: '09:00', endTime: '10:00' });
  const item = { id: 'saved', version: 1, occurrenceDate: date, visibility: 'private', targets: form.targets, canUpdate: true,
    startAt: date + 'T01:00:00Z', endAt: date + 'T02:00:00Z', form, seriesForm: form };
  await page.route('**/api/getCalendar', route => route.fulfill({ json: { status: 'success', items: [item] } }));
  await page.goto('/web/calendar/edit?id=saved&date=' + date);
  await expect(field('endTime')).toHaveValue('10:00');
  await all.check();
  await scope.selectOption('series');
  await all.check();
  await end.fill('2028-03-03');
  await scope.selectOption('following');
  await all.uncheck();
  await expect(end).toHaveValue(date);
  await all.check();
  await start.fill('2028-12-31');
  await expect(end).toHaveValue('2029-01-01');
  await all.uncheck();
  await expect(end).toHaveValue('2028-12-31');
  await scope.selectOption('series');
  await all.uncheck();
  await expect(end).toHaveValue('2028-03-03');
  await all.check();
  await all.uncheck();
  await expect(end).toHaveValue('2028-03-03');
  await all.evaluate(el => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: info.outputPath('explicit-end.png'), scale: 'css', animations: 'disabled' });
  expect(await save()).toMatchObject({ id: item.id, scope: 'series', allDay: false, startDate: date, endDate: '2028-03-03' });
});

test('weekly choices wrap compactly and notes use the standard input styling', async ({ page }, info) => {
  await mockApi(page);
  await page.goto('/web/calendar/edit');
  const description = page.getByLabel(copy.description, {exact:true});
  await expect(description).toHaveCSS('resize', 'vertical');
  await expect(description).not.toHaveCSS('border-radius', '0px');
  await page.locator('select').filter({has:page.locator('option[value=weekly]')}).selectOption('weekly');
  const week = page.locator('.calendar-weekdays');
  await expect(week.locator('input')).toHaveCount(7);
  await week.locator('input').first().check();
  await expect(week.locator('input').first()).toBeChecked();
  expect(await week.evaluate(el => el.scrollWidth <= el.clientWidth && new Set([...el.children].map(item => item.offsetTop)).size <= 2)).toBe(true);
  await week.screenshot({path:info.outputPath('weekly-choices.png')});
});

test('short dialog keeps a full-length event title, last action and both footer rows reachable', async ({ page }) => {
  await setup(page);
  const date = '2026-11-14';
  const item = {
    id: 'meeting', occurrenceDate: date, title: '工作安排讨论会暨培训'.repeat(12),
    startAt: date+'T01:00:00Z', endAt: date+'T02:00:00Z', sourceKind: 'manual',
    description: 'Agenda '.repeat(40), visibility: 'organization', attending: true, canUpdate: true, canCancel: true
  };
  await page.route('**/api/getCalendar', route => route.fulfill({ json: { status: 'success', items: [item] } }));
  await page.goto('/web/calendar?date='+date);
  const event = page.locator('.calendar-event').first();
  for (const [width, height] of [[320, 284], [568, 320], [768, 284], [844, 390]]) {
    await page.setViewportSize({ width, height });
    await event.click();
    const dialog = page.getByRole('dialog', { name: item.title });
    const title = dialog.locator('.dialog-heading');
    await expect(title).toHaveText(item.title);
    expect(await title.evaluate(node => {
      node.scrollTop = node.scrollHeight;
      return node.scrollHeight - node.scrollTop - node.clientHeight;
    })).toBeLessThanOrEqual(1);
    const body = dialog.locator('.dialog-body');
    const offset = await page.evaluate(() => window.scrollY);
    await body.evaluate(node => { node.scrollTop = node.scrollHeight; });
    const download = body.getByRole('button', { name: copy.download, exact: true });
    await expect.poll(() => download.evaluate(node => {
      const bounds = node.closest('.dialog-body').getBoundingClientRect();
      const rect = node.getBoundingClientRect();
      return rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1;
    })).toBe(true);
    await expect(dialog.locator('.dialog-header button')).toBeInViewport({ ratio: 1 });
    const actions = dialog.locator('.dialog-footer button');
    await expect(actions).toHaveCount(4);
    for (const action of await actions.all()) await expect(action).toBeInViewport({ ratio: 1 });
    await actions.last().click();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(offset);
    await expect(page.locator('body')).not.toHaveCSS('overflow', 'hidden');
  }
});
