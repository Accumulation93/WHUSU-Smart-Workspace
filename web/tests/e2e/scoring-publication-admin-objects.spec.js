import { expect, test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import { expectChipActionGap } from './actionSurface.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import text from '../../src/locales/zh-CN/shared/scoringExtension.js';
import controls from '../../src/locales/zh-CN/shared/controlLayout.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import home from '../../src/locales/zh-CN/shared/home.js';

async function setup(page, directory = {}) {
  await mockApi(page);
  const capabilities = ['scoring.publications.read','scoring.publications.update'];
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: { status:'success',mode:'enforced',revision:1,organizationId:'org-1',contextId:'ctx-assignment',role:'user',capabilities,grantedCapabilities:capabilities } }));
  const state = { view: [], writes: [], reads: 0, designations: [] };
  const objects = directory.objects || [{id:'object-a',objectId:'object-a',targetKind:'object',name:'Alpha artwork',groupName:'Exhibition',description:'Long object description',isAvailable:true},{id:'object-b',objectId:'object-b',targetKind:'object',name:'Beta project',groupName:'Projects',isAvailable:true}];
  const merit = {id:'merit-rule',granteeDepartment:'Department',granteeIdentity:'Identity',granteeDepartmentId:'dept',granteeIdentityId:'identity',natureIds:['staff'],clauses:[{id:'merit-clause',scopeType:'all_objects',quotaLimit:1,requireExactQuota:true,objectIds:[],groupNames:[]}]};
  await page.route('**/api/listScorePublicationActivities', route => route.fulfill({json:{status:'success',currentActivityId:'objects',list:[{id:'objects',name:'Objects',targetKind:'object',canOpen:true},{id:'people',name:'People',targetKind:'person',canOpen:true}]}}));
  await page.route('**/api/getResultPublication', route => {
    state.reads++; const {activityId} = route.request().postDataJSON(); const object = activityId==='objects';
    return route.fulfill({json:{status:'success',targetKind:object?'object':'person',publication:{id:object?'publication':'people-publication',activityId,isPublished:true},access:{update:true,delete:false,export:false},viewRules:object?state.view:[],meritRules:object?[merit]:(state.peopleRules || []),meritListDesignations:state.designations,objectCandidates:object?objects:[],assignmentCandidates:directory.assignments || [],configurationCandidates:{departments:[{id:'dept',name:'Department'},...(directory.departments || [])],natures:[{id:'staff',name:'Staff'}],identities:[{id:'identity',name:'Identity',natureIds:['staff']}]}}});
  });
  await page.route('**/api/getMeritListSummary', route => route.fulfill({json:{status:'success',groups:state.designations.length?[{clauseId:'merit-clause',granteeDepartment:'Department',granteeIdentity:'Identity',members:state.designations}]:[]}}));
  await page.route('**/api/savePubViewRule', route => {
    const value=route.request().postDataJSON(); state.writes.push({name:'savePubViewRule',value});
    state.view=[{...value,id:'view-rule',granteeDepartment:'Department',granteeIdentity:'Identity',clauses:value.clauses.map((clause,index)=>({...clause,id:'view-clause-'+index}))}];
    return route.fulfill({json:{status:'success'}});
  });
  await page.route('**/api/saveMeritListDesignations', route => {
    const value=route.request().postDataJSON(); state.writes.push({name:'saveMeritListDesignations',value});
    state.designations=value.designationObjectIds.map(id=>({...objects.find(item=>item.id===id),id:'saved-'+id,clauseId:'merit-clause',targetObjectId:id}));
    return route.fulfill({json:{status:'success'}});
  });
  return state;
}

test('publication distinguishes rules from a successfully loaded empty award list', async ({ page }) => {
  await setup(page);
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route('**/api/getMeritListSummary', async route => {
    await pending;
    await route.fulfill({ json: { status: 'success', groups: [] } });
  }, { times: 1 });
  await page.goto('/web/admin?subApp=scoring&tab=publications');
  const heads = page.locator('section .panel-head');
  const empty = page.getByText(text.noAwardedObjects, { exact: true });
  try {
    await expect(heads.getByText(ui.publicationObjectRulesTitle, { exact: true })).toBeVisible();
    await expect(heads.getByText(text.objectAwardList, { exact: true })).toBeVisible();
    await expect(empty).toHaveCount(0);
  } finally {
    release();
  }
  await expect(empty).toBeVisible();
  await page.getByRole('combobox', { name: text.activitySelect, exact: true }).selectOption('people');
  await expect(page.getByText(home.text.noDesignatedMember, { exact: true })).toBeVisible();
  await expect(empty).toHaveCount(0);
});

test('rule headings stay readable and summary titles use only the supplied fields', async ({ page }, testInfo) => {
  await setup(page);
  if (testInfo.project.name === 'phone') await page.setViewportSize({ width: 320, height: 760 });
  await page.route('**/api/getMeritListSummary', route => route.fulfill({ json: {
    status: 'success',
    groups: [
      { clauseId: 'complete', granteeDepartment: 'Department', granteeIdentity: 'Staff', targetIdentity: 'Member', members: [] },
      { clauseId: 'no-identity', granteeDepartment: 'Department', granteeIdentity: ' ', targetIdentity: 'Member', members: [] },
      { clauseId: 'no-department', granteeIdentity: 'Staff', targetIdentity: null, members: [] },
      { clauseId: 'empty', members: [] }
    ]
  } }));
  await page.goto('/web/admin?subApp=scoring&tab=publications');
  const actions = page.locator('.publication-rule-actions');
  const checkLayout = async () => {
    await expect(actions).toHaveCount(2);
    const bounds = await actions.evaluateAll(groups => groups.map(group => {
      const title = group.parentElement.querySelector('.section-title');
      const [first, second] = [...group.querySelectorAll('button')].map(button => button.getBoundingClientRect());
      return {
        titleLines: title.getBoundingClientRect().height / parseFloat(getComputedStyle(title).lineHeight),
        aligned: Math.abs(first.top - second.top) < 1 && first.right < second.left,
        inView: first.left >= 0 && second.right <= innerWidth
      };
    }));
    for (const { titleLines, aligned, inView } of bounds) {
      expect(titleLines).toBeLessThan(1.1);
      expect(aligned).toBe(true);
      expect(inView).toBe(true);
    }
  };
  await checkLayout();
  await page.getByRole('combobox', { name: text.activitySelect, exact: true }).selectOption('people');
  await expect(page.locator('.publication-object-table')).toHaveCount(0);
  await checkLayout();
  await expect(page.locator('.publication-summary')).toHaveCount(4);
  await expect(page.locator('.publication-summary > strong')).toHaveText(['Department · Staff · Member', 'Department · Member', 'Staff']);
});

test('person rule selectors wrap long values and track identity availability', async ({ page }) => {
  const name = 'Department'.repeat(12);
  await setup(page, { departments: [{ id: 'long', name }] });
  await page.goto('/web/admin?subApp=scoring&tab=publications');
  await page.getByRole('combobox', { name: text.activitySelect, exact: true }).selectOption('people');
  await page.getByRole('button', { name: ui.newResultViewRule, exact: true }).click();
  const editor = page.locator('form');
  const select = name => editor.getByRole('combobox', { name, exact: true });
  await select(ui.resultViewerDepartments).selectOption('long');
  await expect(editor.locator('.wrapping-select-value').first()).toHaveText(name);
  await expect(select(ui.resultViewerIdentity)).toBeDisabled();
  await editor.getByRole('button', { name: 'Staff' }).first().click();
  await select(ui.resultViewerIdentity).selectOption('identity');
  await select(ui.resultViewScopeTitle).selectOption('same_department_identity');
  await expect(select(ui.resultTargetIdentity)).toBeDisabled();
  await editor.locator('.publication-clause').getByRole('button', { name: 'Staff' }).click();
  await select(ui.resultTargetIdentity).selectOption('identity');
  await select(ui.copy_41f0769610).selectOption('grade');
  await expect(editor.locator('.wrapping-select')).toHaveCount(5);
  expect(await editor.locator('.wrapping-select').evaluateAll(fields => fields.every(field => {
    const value = field.querySelector('.wrapping-select-value');
    return value.textContent === field.querySelector('select').selectedOptions[0].textContent &&
      value.scrollWidth <= value.clientWidth + 1 && field.getBoundingClientRect().right <= innerWidth;
  }))).toBe(true);
});

test('object publication saves a selected object scope and preserves draft on cancelled activity switch', async ({page}, testInfo) => {
  const state=await setup(page);
  await page.goto('/web/admin?subApp=scoring&tab=publications');
  await page.getByRole('button',{name:ui.newResultViewRule,exact:true}).click();
  await page.getByRole('button',{name:'Staff',exact:true}).click();
  await page.getByRole('combobox',{name:ui.resultViewerDepartments,exact:true}).selectOption('dept');
  await page.getByRole('combobox',{name:ui.resultViewerIdentity,exact:true}).selectOption('identity');
  await page.getByRole('combobox',{name:ui.resultViewScopeTitle,exact:true}).selectOption('specific_objects');
  await page.getByRole('button',{name:text.chooseObjects,exact:true}).click();
  await page.getByRole('dialog').getByText('Alpha artwork',{exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:picker.confirm,exact:true}).click();
  await page.getByRole('button',{name:ui.saveResultViewRule,exact:true}).click();
  await expect(page.locator('form')).toHaveCount(0);
  expect(state.writes[0]).toEqual({name:'savePubViewRule',value:{id:'',publicationId:'publication',natureIds:['staff'],granteeDepartmentId:'dept',granteeIdentityId:'identity',clauses:[{scopeType:'specific_objects',objectIds:['object-a'],groupNames:[],displayMode:'score',gradeBands:[]}]}});
  expect(state.reads).toBeGreaterThanOrEqual(2);
  const viewRule=page.locator('section').filter({has:page.getByText(ui.copy_17903d1b98,{exact:true})}).locator('article');
  await viewRule.getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await expect(page.locator('form').getByText('Alpha artwork',{exact:true})).toBeVisible();
  await page.getByRole('combobox',{name:text.activitySelect,exact:true}).selectOption('people');
  await expect(page.getByRole('dialog',{name:text.switchActivityTitle})).toBeVisible();
  await page.getByRole('dialog').getByRole('button').filter({hasText:/取消/}).click();
  await expect(page.getByRole('combobox',{name:text.activitySelect,exact:true})).toHaveValue('objects');
  await expect(page.locator('form').getByText('Alpha artwork',{exact:true})).toBeVisible();
  expect(state.writes).toHaveLength(1);
  await page.screenshot({path:testInfo.outputPath('object-publication-rule.png'),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
  await page.getByRole('combobox',{name:text.activitySelect,exact:true}).selectOption('people');
  await page.getByRole('dialog',{name:text.switchActivityTitle}).getByRole('button',{name:text.confirmSwitch,exact:true}).click();
  await expect(page.getByRole('combobox',{name:text.activitySelect,exact:true})).toHaveValue('people');
  await expect(page.locator('form')).toHaveCount(0);
  expect(state.writes).toHaveLength(1);
});

test('object merit designation uses stable object IDs and rereads a table without personnel links', async ({page}, testInfo) => {
  const state=await setup(page);
  await page.goto('/web/admin?subApp=scoring&tab=publications');
  const meritSection=page.locator('section').filter({has:page.getByRole('button',{name:ui.newMeritDesignationRule,exact:true})});
  await meritSection.locator('summary').click();
  const awardButton = meritSection.getByRole('button',{name:text.objectAwardList,exact:true});
  await expectChipActionGap(awardButton);
  await awardButton.click();
  await page.getByRole('dialog').getByText('Alpha artwork',{exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:picker.confirm,exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(state.writes).toEqual([{name:'saveMeritListDesignations',value:{clauseId:'merit-clause',publicationId:'publication',designationObjectIds:['object-a']}}]);
  await expect(page.locator('.publication-object-table').getByText('Alpha artwork',{exact:true})).toBeVisible();
  await expect(page.locator('.publication-summary > strong')).toHaveText('Department · Identity');
  await expect(page.locator('.publication-object-table a')).toHaveCount(0);
  expect(state.reads).toBeGreaterThanOrEqual(2);
  await page.screenshot({path:testInfo.outputPath('object-merit-summary.png'),fullPage:true});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test('awards retain each recorded position without conflating same names',async({page},testInfo)=>{
  const state=await setup(page);
  state.peopleRules=[{id:'people',granteeDepartment:'Office',granteeIdentity:'Chair',natureIds:['staff'],
    clauses:[{id:'individual',scopeType:'all_people',quotaLimit:30}]}];
  state.designations=Array.from({length:26},(_,index)=>({
    id:'row'+index,clauseId:'individual',name:'Same name',targetAssignmentId:'job'+index,
    assignmentNature:'staff',department:'Office '+index,workGroup:'Outreach',identity:'Chair',
    assignmentLabel:'Chair · Office '+index+' · Outreach',historicalAssignmentUnavailable:index===25
  }));
  await page.goto('/web/admin?subApp=scoring&tab=publications');
  await page.getByRole('combobox',{name:text.activitySelect,exact:true}).selectOption('people');
  const section=page.locator('section').filter({has:page.getByRole('button',{name:ui.newMeritDesignationRule,exact:true})});
  await section.locator('summary').click();
  const rows=section.locator('.designation-row');
  await expect(rows).toHaveCount(26);
  await expect(rows.first().locator('.chip-blue')).toHaveText('Office 0');
  await expect(rows.nth(1).locator('.chip-blue')).toHaveText('Office 1');
  await expect(rows.nth(1).locator('.chip-green')).toHaveText('Outreach');
  await expect(rows.nth(1).locator('.chip-sky')).toHaveText('Chair');
  await expect(rows.nth(1).locator('.chip-role')).toHaveCount(0);
  await section.locator('.designation-list').screenshot({path:testInfo.outputPath('person-awards.png')});
  await rows.last().scrollIntoViewIfNeeded();
  await expect(rows.last()).toBeInViewport({ratio:0.99});
  await expect(rows.last().locator('.chip-orange')).toHaveText(ui.historicalAssignmentUnavailable);
  await expect(rows.last()).not.toContainText('Office');
});

test('object designation summaries do not invent a group or leave a separator for empty groups',async({page})=>{
  const state=await setup(page);
  state.designations=[{id:'saved-empty',objectId:'empty',targetObjectId:'empty',clauseId:'merit-clause',name:'Object without group',groupName:''},{id:'saved-group',objectId:'group',targetObjectId:'group',clauseId:'merit-clause',name:'Object with group',groupName:'Gallery'}];
  await page.goto('/web/admin?subApp=scoring&tab=publications');
  const meritSection=page.locator('section').filter({has:page.getByRole('button',{name:ui.newMeritDesignationRule,exact:true})});
  await meritSection.locator('summary').click();
  const rows=meritSection.locator('.designation-row');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toHaveText('Object without group');
  await expect(rows.first().locator('.chip')).toHaveCount(0);
  await expect(rows.last().locator('strong')).toHaveText('Object with group');
  await expect(rows.last().locator('.chip-green')).toHaveText('Gallery');
  const row=page.locator('.publication-object-row').filter({hasText:'Object without group'});
  await expect(row.locator('span')).toHaveText('');
  await expect(page.getByText(text.noGroup,{exact:true})).toHaveCount(0);
});

test('publication object groups use a shared draft and only confirmed groups are saved',async({page})=>{
  const state=await setup(page);
  await page.goto('/web/admin?subApp=scoring&tab=publications');
  await page.getByRole('button',{name:ui.newResultViewRule,exact:true}).click();
  await page.getByRole('button',{name:'Staff',exact:true}).click();
  await page.getByRole('combobox',{name:ui.resultViewerDepartments,exact:true}).selectOption('dept');
  await page.getByRole('combobox',{name:ui.resultViewerIdentity,exact:true}).selectOption('identity');
  await page.getByRole('combobox',{name:ui.resultViewScopeTitle,exact:true}).selectOption('object_groups');
  const open=page.getByRole('button',{name:text.chooseObjectGroups,exact:true});
  const dialog=page.getByRole('dialog',{name:text.chooseObjectGroups});
  await open.click();
  await dialog.getByRole('button',{name:'Exhibition',exact:true}).click();
  await dialog.getByRole('button',{name:controls.confirmSelection,exact:true}).click();
  await open.click();
  await dialog.getByRole('button',{name:'Projects',exact:true}).click();
  await dialog.getByRole('button',{name:picker.cancelSelection,exact:true}).click();
  await page.getByRole('button',{name:ui.saveResultViewRule,exact:true}).click();
  await expect(page.locator('form')).toHaveCount(0);
  expect(state.writes[0].value.clauses[0]).toMatchObject({scopeType:'object_groups',groupNames:['Exhibition'],objectIds:[]});
  expect(state.reads).toBeGreaterThan(1);
});

test('publication object departments require one verified owner and clearing restores every source',async({page})=>{
  const sources=['g1','g2','unassigned','conflict','invisible','g2','g1'].map((sourceId,i)=>({
    id:'object-'+i,objectId:'object-'+i,targetKind:'object',sourceType:i===5?'custom':'hr.workGroups',sourceId,
    name:i===1?'West · Team':'East · Team',groupName:i%2?'B':'A',isAvailable:i!==6
  }));
  const directory={objects:sources,departments:[{id:'d1',name:'East'},{id:'d2',name:'West'}],
    assignments:[['g1','d1'],['g1','d1'],['g2','d2'],['conflict','d1'],['conflict','d2'],['invisible','other']]
      .map(([workGroupId,departmentId])=>({workGroupId,departmentId}))};
  const state=await setup(page,directory);
  await page.goto('/web/admin?subApp=scoring&tab=publications');
  const merit=page.locator('section').filter({has:page.getByRole('button',{name:ui.newMeritDesignationRule,exact:true})});
  await merit.locator('summary').click();
  await merit.getByRole('button',{name:text.objectAwardList,exact:true}).click();
  const dialog=page.getByRole('dialog'),cards=dialog.locator('.object-option'),filters=dialog.locator('.selection-filter select');
  await expect(cards).toHaveCount(6);
  await expect(filters).toHaveCount(2);
  await filters.first().selectOption('d2');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('West');
  await cards.click();
  await dialog.getByRole('button',{name:picker.confirm,exact:true}).click();
  await expect.poll(()=>state.writes.length).toBe(1);
  expect(state.writes[0].value.designationObjectIds).toEqual(['object-1']);
  await page.getByRole('button',{name:ui.newResultViewRule,exact:true}).click();
  await page.getByRole('combobox',{name:ui.resultViewScopeTitle,exact:true}).selectOption('specific_objects');
  const open=page.getByRole('button',{name:text.chooseObjects,exact:true});
  await open.click();
  await expect(cards).toHaveCount(7);
  await expect(cards.locator('.list-row-title')).toHaveText(['Team','Team', ...sources.slice(2).map(row=>row.name)]);
  await expect(filters.first().locator('option')).toHaveCount(3);
  await expect(dialog.getByText('East',{exact:true}).filter({visible:true})).toHaveCount(1);
  await filters.first().selectOption('d1');
  await filters.last().selectOption('B');await expect(cards).toHaveCount(0);
  await filters.last().selectOption('');await expect(cards).toHaveCount(1);
  await filters.first().selectOption('');await expect(cards).toHaveCount(7);
  await cards.first().click();await dialog.locator('.dialog-footer .btn-secondary').click();
  await open.click();await expect(cards.first()).toHaveAttribute('aria-pressed','false');
  await cards.nth(1).click();await dialog.getByRole('button',{name:picker.confirm,exact:true}).click();
  await expect(open.locator('..')).toContainText('West');
  await expect(open.locator('..').locator('.work-group-label strong')).toHaveText('Team');
});
