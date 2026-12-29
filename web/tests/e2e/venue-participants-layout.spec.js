import {test,expect} from '@playwright/test';
import {mockApi} from './fixtures.js';
import homeCopy from '../../src/locales/zh-CN/shared/home.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueBooking/venueBooking.js';
import copy from '../../src/locales/zh-CN/shared/calendar.js';
import venueCopy from '../../src/locales/zh-CN/shared/generated/subpackages/venue/pages/venueManage/venueManage.js';

async function openActivity(page,participants,canEdit=true,status='success') {
  await mockApi(page);
  await page.clock.setFixedTime(new Date('2035-01-01T00:00:00Z'));
  await page.route('**/api/listVenuesForBooking',r=>r.fulfill({json:{status:'success',venues:[{id:'venue',name:'Room A',approvalType:'direct'}]}}));
  await page.route('**/api/getVenueSchedule',r=>r.fulfill({json:{status:'success',dailySchedules:[{date:'2035-01-01',openSlots:[],bookedSlots:[],activitySlots:[{ruleId:'activity',ruleName:'Weekly meeting',timeStart:'09:00',timeEnd:'10:00',activity:{id:'activity',name:'Weekly meeting',occurrenceStart:'2035-01-01 09:00',occurrenceEnd:'2035-01-01 10:00',cycleType:'daily',cycleValues:{repeatCount:3}}}]}]}}));
  await page.route('**/api/getCalendarParticipants',r=>r.fulfill({json:{status,participants,canEdit}}));
  await page.goto('/web/venue/bookings');
  await page.getByRole('button',{name:ui.copy_391b522838,exact:true}).click();
  await page.getByRole('button',{name:'Weekly meeting',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:ui.copy_c4df6642e3});
  await expect(dialog.locator('.calendar-participants-title')).toBeVisible();
  return dialog;
}

test('activity details and people remain compact, readable and editable',async({page},info)=>{
  const dialog=await openActivity(page,[{name:'\u5f20\u540c\u5b66',positions:[{identityCategory:'\u6210\u5458',department:'\u529e\u516c\u5ba4',workGroup:''}]},{name:'\u674e\u540c\u5b66',positions:[]}]);
  await page.screenshot({path:info.outputPath('compact-activity.png'),animations:'disabled'});
  await expect(dialog.locator('.readonly-person-table tbody tr')).toHaveCount(0);
  const action=dialog.getByRole('button',{name:copy.editParticipants,exact:true});
  const geometry=await action.evaluate(el=>{const r=el.getBoundingClientRect(),p=el.parentElement.getBoundingClientRect(),peer=el.parentElement.querySelector('button').getBoundingClientRect();return {height:r.height,width:r.width,parent:p.width,center:Math.abs(r.y+r.height/2-peer.y-peer.height/2)};});
  expect(geometry.height).toBeGreaterThanOrEqual(36);expect(geometry.height).toBeLessThanOrEqual(48);expect(geometry.width).toBeLessThan(geometry.parent/2);expect(geometry.center).toBeLessThan(2);
  const content=await dialog.locator('.activity-detail').boundingBox();expect(content.height).toBeLessThan(390);
  await expect(dialog.locator('.activity-detail ui-icon, .activity-facts img, .activity-facts svg')).toHaveCount(0);
  await expect(dialog.locator('.activity-values')).toContainText(venueCopy.copy_13293d504a);
  await dialog.getByRole('button',{name:copy.participantsExpand,exact:true}).click();
  const cards=await dialog.locator('.readonly-person-table tbody tr').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {top:r.top,height:r.height,width:r.width,scroll:n.scrollWidth};}));
  for(const card of cards){expect(card.height).toBeLessThan(95);expect(card.scroll).toBeLessThanOrEqual(card.width+1);}
  expect(cards[1].top).toBeGreaterThanOrEqual(cards[0].top+cards[0].height-1);
  await expect(dialog.getByText(copy.noPosition,{exact:true})).toBeVisible();
  await action.click();await expect(page).toHaveURL(/calendar\/edit\?sourceKind=venue_activity&sourceId=activity/);
});

test('participant access and loading failures remain visible and can retry',async({page})=>{
  const dialog=await openActivity(page,[],false,'calendar_forbidden');
  await expect(dialog.getByText(copy.participantsRestricted,{exact:true})).toBeVisible();
  await expect(dialog.locator('.calendar-participants-action')).toHaveCount(0);
  await page.route('**/api/getCalendarParticipants',r=>r.fulfill({json:{status:'error'}}));
  await page.reload();
  await page.getByRole('button',{name:ui.copy_391b522838,exact:true}).click();
  await page.getByRole('button',{name:'Weekly meeting',exact:true}).click();
  await expect(dialog.getByText(copy.participantsFailed,{exact:true})).toBeVisible();
  await page.route('**/api/getCalendarParticipants',r=>r.fulfill({json:{status:'success',participants:[],canEdit:false}}));
  await dialog.getByRole('button',{name:copy.retry,exact:true}).click();
  await expect(dialog.getByText(copy.noParticipants,{exact:true})).toBeVisible();
  await expect(dialog.getByText(copy.participantsFailed,{exact:true})).toHaveCount(0);
});

test('long participant lists scroll without expanding controls or losing closing actions',async({page},info)=>{
  const participants=Array.from({length:30},(_,i)=>({name:'Participant '+i,positions:[{identityCategory:'Committee member',department:'Long department name for wrapping review',workGroup:'Public activity coordination team'}]}));
  const dialog=await openActivity(page,participants,false);
  await expect(dialog.getByRole('button',{name:copy.editParticipants,exact:true})).toHaveCount(0);
  await expect(dialog.locator('.readonly-person-table tbody tr')).toHaveCount(0);
  await dialog.getByRole('button',{name:copy.participantsExpand,exact:true}).click();
  await dialog.getByText('Participant 29',{exact:true}).scrollIntoViewIfNeeded();
  await expect(dialog.getByText('Participant 29',{exact:true})).toBeVisible();
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath('long-participants.png'),animations:'disabled'});
  await dialog.getByRole('button',{name:ui.copy_09614cef6c,exact:true}).click();
  await expect(dialog).toHaveCount(0);
});

test('participant conditions keep compact actions and preserve selection after save',async({page},info)=>{
  await mockApi(page);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/api/getCalendarConfiguration',route=>route.fulfill({json:{status:'success',permissions:{},timezoneOffset:480}}));
  await page.route('**/api/getCalendar',route=>route.fulfill({json:{status:'success',items:[]}}));
  const config={status:'success',version:2,canEdit:true,participants:[],targets:[{type:'people',personIds:[]}],people:[{personId:'p',name:'Member A',assignments:[]}],departments:[{id:'d',name:'Department A'}],identities:[],workGroups:[],natures:[{id:'staff',name:'Staff'}]};
  const writes=[];
  await page.route('**/api/getCalendarParticipants',r=>r.fulfill({json:config}));
  await page.route('**/api/saveCalendarParticipants',async r=>{const body=r.request().postDataJSON();writes.push(body);config.targets=body.targets;config.version++;await r.fulfill({json:{status:'success'}});});
  const url='/web/calendar/edit?sourceKind=venue_activity&sourceId=activity';
  await page.goto(url);
  const editor=page.locator('.calendar-condition-stack');
  await expect(editor).toBeVisible();
  await expect(editor.locator(':scope > p.muted')).toHaveCount(0);
  await expect(page.getByRole('heading',{name:copy.participants,exact:true})).toHaveCount(1);
  const widths=await editor.locator('.calendar-condition-toolbar').evaluate(el=>({width:el.clientWidth,parent:el.parentElement.clientWidth,padding:parseFloat(getComputedStyle(el.parentElement).paddingLeft)+parseFloat(getComputedStyle(el.parentElement).paddingRight)}));
  expect(Math.abs(widths.width-(widths.parent-widths.padding))).toBeLessThan(2);
  for(const action of await editor.locator('button').all()) {
    const r=await action.boundingBox();expect(r.height).toBeGreaterThanOrEqual(36);expect(r.height).toBeLessThanOrEqual(48);
  }
  await editor.getByRole('button',{name:copy.choosePeople,exact:true}).click();
  const picker=page.getByRole('dialog');
  await picker.getByText('Member A',{exact:true}).click();
  await picker.getByRole('button',{name:/\u786e\u8ba4/,exact:false}).click();
  await expect(editor.getByText(copy.participantPeopleSummary(1,'Member A'),{exact:true})).toBeVisible();
  await expect(editor.locator('.calendar-condition-toolbar')).toHaveCount(0);
  await editor.getByRole('button',{name:copy.addParticipantScope,exact:true}).click();
  const scope=editor.locator('.calendar-condition-card').nth(1);
  await scope.getByLabel('Staff',{exact:true}).check();
  await scope.locator('summary').first().click();
  await scope.getByLabel('Department A',{exact:true}).check();
  const selected=await scope.locator('.personnel-option-selected').evaluateAll(items=>items.map(el=>({border:getComputedStyle(el).borderTopWidth,background:getComputedStyle(el).backgroundImage})));
  expect(selected).toHaveLength(2);
  for(const item of selected){expect(item.border).toBe('1px');expect(item.background).toContain('linear-gradient');}
  expect(await editor.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath('participant-editor.png'),animations:'disabled'});
  await page.getByRole('button',{name:copy.save,exact:true}).click();
  await expect(page).toHaveURL(/\/web\/calendar$/);
  await expect(page.locator('.calendar-grid')).toBeVisible();
  expect(errors).toEqual([]);
  expect(writes).toHaveLength(1);expect(writes[0].targets[0].personIds).toEqual(['p']);expect(writes[0].targets[1].departmentIds).toEqual(['d']);
  expect(writes[0].targets[1].natureIds).toEqual(['staff']);
  await page.goto(url);await expect(page.locator('.calendar-condition-card').first().getByText(copy.participantPeopleSummary(1,'Member A'),{exact:true})).toBeVisible();
  await expect(page.locator('.calendar-condition-toolbar')).toHaveCount(0);
});


test('collapsed venue participants distinguish selected namesakes without showing other members or identifiers', async ({ page }, info) => {
  await mockApi(page);
  const people = [
    { personId: 'person-first', name: 'Member', assignments: [
      { id: 'role-one', assignmentLabel: 'Hidden', departmentName: 'North', workGroupName: 'Planning' },
      { id: 'role-two', departmentName: 'East', workGroupName: 'Planning' }
    ] },
    { personId: 'person-second', name: 'Member', assignments: [{ id: 'role-three', departmentName: 'South', workGroupName: 'Planning' }] },
    { personId: 'person-third', name: 'Member', assignments: [{ id: 'role-four', departmentName: 'Hidden' }] }
  ];
  const targets = [{ type: 'people', personIds: ['person-first', 'person-second'] }];
  await page.route('**/api/getCalendarParticipants', route => route.fulfill({ json: {
    status: 'success', canEdit: true, version: 1, people, participants: [], targets,
    departments: [], identities: [], workGroups: [], natures: []
  } }));
  await page.goto('/web/calendar/edit?sourceKind=venue_activity&sourceId=activity');
  const card = page.locator('.calendar-condition-card');
  const rows = card.locator('.participant-name-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator('.chip-blue')).toHaveText(['North', 'East']);
  await expect(rows.last().locator('.chip-blue')).toHaveText('South');
  await expect(card).not.toContainText(/Hidden|person-|role-/);
  expect(await card.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await card.screenshot({ path: info.outputPath('venue-participant-namesakes.png') });
  await card.getByRole('button', { name: copy.editParticipantSource, exact: true }).click();
  await expect(rows).toHaveCount(0);
  await expect(card.locator('.readonly-person-table tbody tr')).toHaveCount(2);
});

test('booking detail reuses the same person table and preserves separate role groups',async({page},info)=>{
  await mockApi(page);
  await page.clock.setFixedTime(new Date('2035-01-01T00:00:00Z'));
  await page.route('**/api/listVenuesForBooking',route=>route.fulfill({json:{status:'success',venues:[{id:'venue',name:'Room A',approvalType:'direct'}]}}));
  await page.route('**/api/getVenueSchedule',route=>route.fulfill({json:{status:'success',dailySchedules:[{date:'2035-01-01',openSlots:[],activitySlots:[],bookedSlots:[{id:'booking',title:'Booked meeting',status:'approved',timeStart:'09:00',timeEnd:'10:00',fullTimeStart:'2035-01-01 09:00',fullTimeEnd:'2035-01-01 10:00',visibility:'details'}]}]}}));
  const people=[{name:'Same name',positions:[{identityCategory:'First role',department:'First department',workGroup:'First group'},{identityCategory:'Second role',department:'Second department',workGroup:'Second group'}]},{name:'Same name',positions:[]}];
  const reads=[];
  await page.route('**/api/getCalendarParticipants',route=>{reads.push(route.request().postDataJSON());return route.fulfill({json:{status:'success',canEdit:false,participants:people}});});
  await page.goto('/web/venue/bookings');
  await page.getByRole('button',{name:ui.copy_391b522838,exact:true}).click();
  await page.getByRole('button',{name:'Booked meeting',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:ui.copy_40d594ac66,exact:true});
  await dialog.getByRole('button',{name:copy.participantsExpand,exact:true}).click();
  const table=dialog.locator('.readonly-person-table');
  await expect(table.getByRole('columnheader')).toHaveText([homeCopy.text.name,homeCopy.text.regularPosition]);
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table.getByText('Same name',{exact:true})).toHaveCount(2);
  await expect(table.locator('tbody tr').first().locator('.readonly-person-position')).toHaveCount(2);
  await expect(table.getByText(copy.noPosition,{exact:true})).toBeVisible();
  expect(reads[0]).toMatchObject({sourceKind:'venue_booking',sourceId:'booking'});
  expect(await table.evaluate(node=>node.scrollWidth<=node.clientWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath('booking-readonly-table.png')});
});
