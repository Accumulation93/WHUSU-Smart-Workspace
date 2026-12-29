import { test,expect } from '@playwright/test';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import text from '../../src/locales/zh-CN/shared/auditSigning.js';
import personnel from '../../src/locales/zh-CN/shared/personnelPicker.js';
import stampCopy from '../../src/locales/zh-CN/shared/stampAuthorization.js';
import copy from '../../src/locales/zh-CN/index.js';
import governance from '../../src/locales/zh-CN/shared/adminGovernance.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import homeCopy from '../../src/locales/zh-CN/shared/home.js';
import conditions from '../../src/locales/zh-CN/shared/auditConditions.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';
import messages from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/auditBehavior.js';
import responses from '../../src/locales/zh-CN/shared/responseMessages.js';
import scoring from '../../src/locales/zh-CN/shared/scoringExtension.js';
async function setup(page){
  await mockApi(page,{activeContextId:'ctx-admin'});
  const state={templates:[],stamps:[],permissions:[],calls:[],reject:false,failRead:false};
  const assignment={assignmentId:'a-1',assignmentLabel:'Member · Office',departmentId:'d-1',department:'Office',identityCategoryId:'i-1',identity:'Member',workGroupId:'w-1',workGroup:'Group'};
  const data={natures:[{id:'staff',name:'Staff'}],people:[{id:'hr-1',name:'Person A',assignments:[assignment]},{id:'hr-2',name:'Person B',assignments:[]}],departments:[{id:'d-1',name:'Office'}],identities:[{id:'i-1',name:'Member',natureIds:['staff']}],workGroups:[{id:'w-1',name:'Group',departmentId:'d-1'}]};
  state.directory = data;
  await page.route('**/api/**',async route=>{
    const name=new URL(route.request().url()).pathname.slice(5),body=route.request().postDataJSON();
    if(!['getMyAdminPermissions','listAuditFlowTemplates','getAuditTemplateEditorData','saveAuditFlowTemplate','deleteAuditFlowTemplate','listStamps','saveStamp','deleteStamp','listStampCandidates','saveStampGrants','listVerificationPermissions','listAuditVerificationCandidates','saveVerificationPermission','listAllAuditSubmissions'].includes(name))return route.fallback();
    state.calls.push({name,body});let result;
    if(name==='getMyAdminPermissions')result={status:'success',organizationId:'org-1',adminLevel:'admin',permissions:Object.fromEntries(['audit.templates','audit.templates.delete','audit.stamps','audit.stamps.delete','audit.submissions','audit.verification'].map(value=>[value,true]))};
    if(name==='getAuditTemplateEditorData')result={status:'success',data};
    if(name==='listAuditFlowTemplates')result=state.failRead?{status:'error',message:'Directory failed'}:{status:'success',templates:state.templates};
    if(name==='listStamps')result=state.failRead?{status:'error',message:'Directory failed'}:{status:'success',stamps:state.stamps};
    if(name==='listVerificationPermissions')result=state.failRead?{status:'error',message:'Directory failed'}:{status:'success',permissions:state.permissions};
    if(name==='listStampCandidates')result={status:'success',candidates:[{...assignment,departmentName:'Office',identityCategoryName:'Member',workGroupName:'Group',name:'Person A',personId:'person-a'}]};
    if(name==='listAuditVerificationCandidates')result={status:'success',candidates:data.people};
    if(name==='listAllAuditSubmissions')result={status:'success',submissions:[]};
    if(name==='saveAuditFlowTemplate'){result=state.reject?{status:'forbidden',message:'Save rejected'}:{status:'success',id:'template-new'};if(!state.reject)state.templates=[{...body,resubmitMode:'fresh',id:body.id||'template-new',steps:body.steps.map((step,index)=>({...step,id:'step-'+index}))}];}
    if(name==='deleteAuditFlowTemplate'){result={status:'success'};state.templates=state.templates.filter(row=>row.id!==body.id);}
    if(name==='saveStamp'){result=state.reject?{status:'forbidden',message:'Save rejected'}:{status:'success',id:'stamp-new'};if(!state.reject)state.stamps=[{...body,id:body.id||'stamp-new',assignedPeople:[]}];}
    if(name==='deleteStamp'){result={status:'success'};state.stamps=[];}
    if(name==='saveStampGrants'){result=state.reject?{status:'forbidden',message:'Grant rejected'}:{status:'success'};if(!state.reject)state.stamps[0].assignedPeople=body.assignmentIds.map(id=>({...assignment,assignmentId:id,name:'Person A',available:true}));}
    if(name==='saveVerificationPermission'){result={status:'success'};state.permissions=body.action==='revoke'?[]:[{id:'grant-a',granteeHrId:body.granteeHrId,granteeName:'Person B'}];}
    await route.fulfill({json:result});
  });return state;
}
async function open(page,tab){await page.goto('/web/admin?subApp=audit&tab='+tab);await expect(page.getByRole('tab',{name:ui.copy_7312ee863e,exact:true})).toBeVisible();}

test('read-only audit templates do not request editing candidates', async ({page}) => {
  const state = await setup(page);
  state.templates = [{ id: 'readable', name: 'Readable workflow' }];
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', revision: 1, organizationId: 'org-1', contextId: 'ctx-admin', role: 'admin',
    capabilities: ['audit.templates.read'], grantedCapabilities: ['audit.templates.read']
  } }));
  await page.goto('/web/admin?subApp=audit&tab=auditTemplates');
  await expect(page.getByText('Readable workflow', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByRole('button', { name: ui.copy_e040ae3016, exact: true })).toHaveCount(0);
  expect(state.calls.filter(row => row.name === 'getAuditTemplateEditorData')).toHaveLength(0);
});

test('audit candidate errors keep templates viewable and can be retried', async ({page}) => {
  const state = await setup(page);
  state.templates = [{ id: 'readable', name: 'Readable workflow' }];
  await page.route('**/api/getAuditTemplateEditorData', route => route.fulfill({ json: { status: 'error' } }), { times: 1 });
  await open(page, 'auditTemplates');
  await expect(page.getByText('Readable workflow', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: ui.copy_e040ae3016, exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: text.retry, exact: true }).click();
  await expect(page.getByRole('button', { name: ui.copy_e040ae3016, exact: true })).toBeVisible();
  expect(state.calls.filter(row => row.name === 'listAuditFlowTemplates')).toHaveLength(1);
});

test('stamp grant editor requires the readable list and candidate permission', async ({page}) => {
  const state = await setup(page);
  state.stamps = [{ id: 'restricted', name: 'Restricted stamp' }, { id: 'readable', name: 'Readable stamp', assignedPeople: [] }];
  const capabilities = ['audit.stamps.read', 'audit.stamps.update', 'audit.stampCandidates.read'];
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({ json: {
    status: 'success', mode: 'enforced', revision: 1, organizationId: 'org-1', contextId: 'ctx-admin', role: 'admin',
    capabilities, grantedCapabilities: capabilities
  } }));
  await page.goto('/web/admin?subApp=audit&tab=auditStamps');
  const restricted = page.locator('.stamp-row').filter({ hasText: 'Restricted stamp' });
  await expect(restricted).toBeVisible();
  await expect(restricted.getByRole('button', { name: stampCopy.configure })).toHaveCount(0);
  const readable = page.locator('.stamp-row').filter({ hasText: 'Readable stamp' });
  await readable.getByRole('button', { name: stampCopy.configure }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(state.calls.filter(row => row.name === 'listStampCandidates')).toHaveLength(1);
  capabilities.pop();
  await page.reload();
  await expect(readable).toBeVisible();
  await expect(readable.getByRole('button', { name: stampCopy.configure })).toHaveCount(0);
});

test('enforced verification preserves read and verify but hides legacy assignment', async ({page}) => {
  const state = await setup(page);
  state.permissions = [{id:'existing',granteeHrId:'hr-2',granteeName:'Person B'}];
  let action = 'read';
  await page.route('**/api/getCurrentAuthorizationAccess', route => route.fulfill({json:{
    status:'success',mode:'enforced',revision:1,organizationId:'org-1',contextId:'ctx-admin',role:'admin',
    capabilities:['audit.verification.'+action],grantedCapabilities:['audit.verification.'+action]
  }}));
  await page.goto('/web/admin?subApp=audit&tab=auditVerification');
  await expect(page.getByText('Person B',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:ui.copy_0d4cc3a70e,exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:ui.copy_3f75d366b0,exact:true})).toHaveCount(0);
  await expect(page.locator('.verification-form')).toHaveCount(0);
  action='configure'; state.calls.length=0;
  await page.reload();
  await expect(page.getByText(copy.errors.permissionDenied,{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:ui.copy_0afb532e6f,exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:ui.copy_0d4cc3a70e,exact:true})).toHaveCount(0);
  expect(state.calls.filter(row=>['listVerificationPermissions','listAuditVerificationCandidates','saveVerificationPermission'].includes(row.name))).toHaveLength(0);
  action='verify';state.calls.length=0;
  await page.reload();
  await expect(page.getByRole('button',{name:copy.verify.verifyAction,exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:ui.copy_0d4cc3a70e,exact:true})).toHaveCount(0);
  expect(state.calls.filter(row=>row.name==='listVerificationPermissions')).toHaveLength(0);
});
async function createTemplate(page,self=false){
  await page.getByLabel(ui.copy_53adcabdff,{exact:true}).fill('New Flow');
  await page.getByRole('button',{name:ui.copy_a59dd7ae8d,exact:true}).click();
  await expect(page.getByRole('dialog').locator('option[value="submitter"]')).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button',{name:'Staff',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:personnel.confirm,exact:true}).click();
  await page.getByRole('button',{name:ui.copy_b79428bf57,exact:true}).click();
  await page.getByRole('dialog').getByLabel(ui.copy_c5dd070c37).fill('Sign Step');
  await page.getByRole('dialog').getByRole('button',{name:ui.copy_d3da0e164a,exact:true}).click();
  if(self){
    await page.getByRole('dialog').locator('select').first().selectOption('submitter');
    await expect(page.getByRole('dialog').getByLabel(personnel.department,{exact:true})).toHaveCount(0);
  }else await page.getByRole('dialog').getByRole('button',{name:'Staff',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:personnel.confirm,exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:ui.copy_bb0ad94473,exact:true}).click();
}
test('发起人本人作为独立步骤条件保存并回读',async({page})=>{
  const state=await setup(page);await open(page,'auditTemplates');await createTemplate(page,true);
  await expect(page.getByText(conditions.approvalSubmitterCondition,{exact:true})).toBeVisible();
  await page.getByRole('button',{name:ui.copy_c34e8a16c0,exact:true}).click();
  await expect(page.locator('.audit-row').filter({hasText:'New Flow'})).toBeVisible();
  expect(state.calls.filter(row=>row.name==='saveAuditFlowTemplate').at(-1).body.steps[0].conditions).toEqual([{conditionType:'submitter'}]);
});
test('protected audit rules use assignment identifiers and explicit submitter choices',async({page},info)=>{
  const state=await setup(page);
  state.directory.natures.push({id:'other',name:'Other'});
  state.directory.people[0].assignments[0].assignmentNature='other';
  const scope={conditionType:'identity_scope',natureIds:['staff'],departmentScope:'all',workGroupScope:'all',identityScope:'all'};
  state.templates=[{id:'previous',name:'Existing',starterType:'conditions',starterConditions:[scope],
    steps:[{name:'Review',conditions:[scope],actionType:'pass',allowApproverDesignation:true}]}];
  await open(page,'auditTemplates');
  const edit={name:ui.copy_e040ae3016,exact:true};
  await page.locator('.audit-row').filter({hasText:'Existing'}).getByRole('button',edit).click();
  const dialog=page.getByRole('dialog').last();
  const click=name=>dialog.getByRole('button',{name,exact:true}).click();
  const choose=async()=>{
    await dialog.locator('select').first().selectOption('person');
    await click(personnel.choose);
    await dialog.getByRole('button',{name:/Person A/}).click();
    await click(personnel.confirm);
    await click(personnel.confirm);
  };
  await page.locator('.audit-row').first().getByRole('button',edit).click();
  await choose();
  await expect(dialog.getByText(conditions.assignmentNatureMismatch)).toBeVisible();
  await page.screenshot({path:info.outputPath('protected-mismatch.png')});
  await click(personnel.cancelSelection);
  await page.getByRole('button',{name:ui.copy_a59dd7ae8d,exact:true}).click();
  await click('Staff');
  await choose();
  await page.getByRole('button',{name:ui.copy_16fc906860,exact:true}).click();
  await click(ui.copy_d3da0e164a);
  await click('Staff');
  await dialog.locator('select').first().selectOption('submitter');
  await click(personnel.confirm);
  await expect(dialog.getByText(relations.selectNatureRequired)).toBeVisible();
  await click('Other');
  await page.screenshot({path:info.outputPath('protected-submitter.png')});
  await click(personnel.confirm);
  await click(ui.copy_bb0ad94473);
  await page.getByRole('button',{name:ui.copy_c34e8a16c0,exact:true}).click();
  await expect.poll(()=>state.calls.filter(row=>row.name==='saveAuditFlowTemplate').length).toBe(1);
  const body=state.calls.find(row=>row.name==='saveAuditFlowTemplate').body;
  expect(body.starterConditions[1]).toEqual({conditionType:'person',natureIds:['other'],assignmentIds:'a-1',personHrIds:'hr-1'});
  expect(body.steps[0].conditions[1]).toEqual({conditionType:'submitter',natureIds:['other']});
  expect(body.steps[0].allowApproverDesignation).toBe(true);
});
test('empty starter, empty reviewer and unavailable assignments explain different next steps', async ({ page }, info) => {
  const state = await setup(page);
  state.directory.people[0].assignments = [{ assignmentId:'a-1', assignmentLabel:'Chair', identity:'Chair', assignmentNature:'staff', assignmentNatureName:'Staff' }];
  state.templates = [{ id: 'old', name: 'Existing', starterType: 'conditions',
    starterConditions: [{ conditionType: 'person', assignmentIds: 'removed', personHrIds: 'old-person' }], steps: [] }];
  await open(page, 'auditTemplates');
  const dialog = page.getByRole('dialog').last();
  const click = name => dialog.getByRole('button', { name, exact: true }).click();
  const edit = { name: ui.copy_e040ae3016, exact: true };
  await page.locator('.audit-row').filter({ hasText: 'Existing' }).getByRole('button', edit).click();
  await page.locator('.audit-row').first().getByRole('button', edit).click();
  await click(personnel.confirm);
  await expect(dialog.locator('.notice-line')).toHaveText(scoring.participantScope.unavailable);
  await click(personnel.cancelSelection);
  await page.getByRole('button', { name: ui.copy_a59dd7ae8d, exact: true }).click();
  await dialog.locator('select').first().selectOption('person');
  await click(personnel.confirm);
  await expect(dialog.locator('.notice-line')).toHaveText(messages.starterRequired);
  await click(personnel.cancelSelection);
  await page.getByRole('button', { name: ui.copy_b79428bf57, exact: true }).click();
  await click(ui.copy_d3da0e164a);
  await dialog.locator('select').first().selectOption('person');
  await click(personnel.confirm);
  await expect(dialog.locator('.notice-line')).toHaveText(messages.copy_e5d78a79f7);
  await dialog.screenshot({ path: info.outputPath('empty-reviewer.png'), animations: 'disabled' });
  await click(personnel.choose);
  await dialog.getByRole('button', { name: /Person A/ }).click();
  await click(personnel.confirm);
  await expect(dialog.locator('.notice-line')).toHaveCount(0);
  await expect(dialog.locator('.chosen-approver')).toContainText('Person A');
  await expect(dialog.locator('.chosen-approver .chip-orange')).toHaveText('Staff');
  expect(state.calls.filter(item => item.name === 'saveAuditFlowTemplate')).toHaveLength(0);
});
test('changing the rule type keeps only the original nature restrictions', async ({page}) => {
  const state = await setup(page);
  await open(page, 'auditTemplates');
  const dialog = page.getByRole('dialog').last();
  const confirm = () => dialog.getByRole('button', {name:personnel.confirm,exact:true}).click();
  await page.getByLabel(ui.copy_53adcabdff, {exact:true}).fill('Nature switch');
  await page.getByRole('button', {name:ui.copy_a59dd7ae8d,exact:true}).click();
  await dialog.getByRole('button', {name:'Staff',exact:true}).click();
  await dialog.locator('select').first().selectOption('person');
  await dialog.getByRole('button', {name:personnel.choose,exact:true}).click();
  await dialog.getByRole('button', {name:/Person A/}).click();
  await confirm();
  await confirm();
  await page.getByRole('button', {name:ui.copy_b79428bf57,exact:true}).click();
  await dialog.getByLabel(ui.copy_c5dd070c37).fill('Review');
  await dialog.getByRole('button', {name:ui.copy_d3da0e164a,exact:true}).click();
  await dialog.getByRole('button', {name:'Staff',exact:true}).click();
  await dialog.locator('select').first().selectOption('submitter');
  await confirm();
  await dialog.getByRole('button', {name:ui.copy_bb0ad94473,exact:true}).click();
  await page.getByRole('button', {name:ui.copy_c34e8a16c0,exact:true}).click();
  await expect(page.locator('.audit-row').filter({hasText:'Nature switch'})).toBeVisible();
  const saved = state.calls.find(row => row.name === 'saveAuditFlowTemplate').body;
  expect(saved.starterConditions).toEqual([{conditionType:'person',personHrIds:'hr-1',assignmentIds:'a-1'}]);
  expect(saved.steps[0].conditions).toEqual([{conditionType:'submitter'}]);
  state.templates[0].starterConditions[0].natureIds = ['staff'];
  await page.reload();
  await page.locator('.audit-row').filter({hasText:'Nature switch'}).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await page.locator('.audit-row').filter({hasText:'Person A'}).first().getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await dialog.locator('select').first().selectOption('identity_scope');
  await dialog.getByRole('button', {name:'Staff',exact:true}).click();
  await dialog.locator('select').first().selectOption('person');
  await confirm();
  await page.getByRole('button', {name:ui.copy_c34e8a16c0,exact:true}).click();
  await expect(page.getByLabel(ui.copy_53adcabdff, {exact:true})).toHaveValue('');
  expect(state.calls.filter(row => row.name === 'saveAuditFlowTemplate').at(-1).body.starterConditions[0].natureIds).toEqual(['staff']);
});
test('审核模板按原步骤参数保存，失败保留表单，成功后回读',async({page})=>{
  const state=await setup(page);await open(page,'auditTemplates');await createTemplate(page);
  state.reject=true;await page.getByRole('button',{name:ui.copy_c34e8a16c0,exact:true}).click();await expect(page.getByText(feedback.forbidden)).toBeVisible();await expect(page.getByText('Save rejected')).toHaveCount(0);await expect(page.getByLabel(ui.copy_53adcabdff,{exact:true})).toHaveValue('New Flow');
  state.reject=false;await page.getByRole('button',{name:ui.copy_c34e8a16c0,exact:true}).click();await expect(page.locator('.audit-row').filter({hasText:'New Flow'})).toBeVisible();
  const saved=state.calls.filter(row=>row.name==='saveAuditFlowTemplate').at(-1).body;
  expect(saved).not.toHaveProperty('resubmitMode');
  expect(saved.starterType).toBe('conditions');expect(saved.starterConditions[0].identityScope).toBe('all');expect(saved.steps[0]).toMatchObject({name:'Sign Step',actionType:'sign',allowApproverDesignation:false});
  await expect(page.getByLabel(ui.copy_53adcabdff,{exact:true})).toHaveValue('');
  await page.locator('.audit-row').filter({hasText:'New Flow'}).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
  await page.getByRole('button',{name:ui.copy_c34e8a16c0,exact:true}).click();
  await expect(page.getByLabel(ui.copy_53adcabdff,{exact:true})).toHaveValue('');
  expect(state.calls.filter(row=>row.name==='saveAuditFlowTemplate').at(-1).body).not.toHaveProperty('resubmitMode');
});
test('step designation toggle saves booleans and reopens after enabling and disabling', async ({ page }) => {
  const state = await setup(page);
  await open(page, 'auditTemplates');
  await createTemplate(page);
  for (const checked of [true, false]) {
    await page.getByRole('button', { name: ui.copy_16fc906860, exact: true }).click();
    await page.getByRole('dialog').getByRole('switch', { name: ui.copy_ec94756105, exact: true }).setChecked(checked);
    await page.getByRole('dialog').getByRole('button', { name: ui.copy_bb0ad94473, exact: true }).click();
    await page.getByRole('button', { name: ui.copy_c34e8a16c0, exact: true }).click();
    await expect(page.getByLabel(ui.copy_53adcabdff, { exact: true })).toHaveValue('');
    expect(state.calls.filter(row => row.name === 'saveAuditFlowTemplate').at(-1).body.steps[0].allowApproverDesignation).toBe(checked);
    await page.locator('.audit-row').filter({ hasText: 'New Flow' }).getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
    await page.getByRole('button', { name: ui.copy_16fc906860, exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('switch', { name: ui.copy_ec94756105, exact: true })).toBeChecked({ checked });
    await page.getByRole('dialog').getByRole('button', { name: copy.common.cancel, exact: true }).click();
  }
});

test('步骤窗口短内容自然高度，条件编辑互斥，指定条件显示真实名称',async({page})=>{
  await setup(page);await open(page,'auditTemplates');await page.getByRole('button',{name:ui.copy_b79428bf57,exact:true}).click();
  const dialog=page.getByRole('dialog');const geometry=await dialog.evaluate(node=>{const body=node.querySelector('.dialog-body'),footer=node.querySelector('.dialog-footer');return{scroll:body.scrollHeight,height:body.clientHeight,gap:footer.getBoundingClientRect().top-body.getBoundingClientRect().bottom};});expect(geometry.scroll-geometry.height).toBeLessThan(2);expect(geometry.gap).toBeLessThan(30);
  await dialog.getByRole('button',{name:ui.copy_d3da0e164a,exact:true}).click();await expect(dialog.getByLabel(ui.copy_c5dd070c37)).toHaveCount(0);
  await dialog.getByRole('button',{name:'Staff',exact:true}).click();
  await dialog.getByLabel(personnel.department,{exact:true}).selectOption('specific');await dialog.getByRole('button',{name:personnel.choose,exact:true}).click();
  const picker=page.getByRole('dialog').last();await picker.getByRole('button',{name:'Office',exact:true}).click();await picker.getByRole('button',{name:personnel.confirm,exact:true}).click();
  await dialog.getByRole('button',{name:personnel.confirm,exact:true}).click();await expect(dialog.getByText(conditions.approvalSpecifiedValues('Office'),{exact:true})).toBeVisible();await expect(dialog.getByLabel(ui.copy_c5dd070c37)).toBeVisible();
  await dialog.getByRole('button',{name:copy.common.cancel,exact:true}).click();await expect(dialog).toHaveCount(0);expect(await page.evaluate(()=>document.body.style.overflow)).not.toBe('hidden');
});
test('保存后目录失败跨页签保持，重试只读取不重复创建',async({page})=>{
  const state=await setup(page);await open(page,'auditTemplates');await createTemplate(page);state.failRead=true;await page.getByRole('button',{name:ui.copy_c34e8a16c0,exact:true}).click();await expect(page.getByText(feedback.readFailed,{exact:false})).toBeVisible();await expect(page.getByText('Directory failed')).toHaveCount(0);
  await page.getByRole('tab',{name:ui.copy_8ef1f4695c,exact:true}).click();await page.getByRole('tab',{name:ui.copy_7312ee863e,exact:true}).click();await expect(page.getByRole('button',{name:ui.copy_c34e8a16c0,exact:true})).toBeDisabled();
  state.failRead=false;await page.getByRole('button',{name:text.retry,exact:true}).click();await expect(page.getByRole('button',{name:ui.copy_c34e8a16c0,exact:true})).toBeEnabled();expect(state.calls.filter(row=>row.name==='saveAuditFlowTemplate')).toHaveLength(1);
});
test('editing a stamp at the end of a long directory reveals its populated editor', async ({ page }) => {
  const state = await setup(page);
  state.stamps = Array.from({ length: 18 }, (_, index) => ({ id: 'stamp-' + index, name: 'Stamp ' + index, imageData: '', assignedPeople: [] }));
  await open(page, 'auditStamps');
  await page.locator('.stamp-row').last().getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await expect(page.getByLabel(ui.copy_9395b8661f)).toBeInViewport();
  await expect(page.getByLabel(ui.copy_9395b8661f)).toHaveValue('Stamp 17');
});

test('印章上传使用同一图片字段，岗位整卡授权和确认清空均回读',async({page})=>{
  const state=await setup(page);await open(page,'auditStamps');await page.getByLabel(ui.copy_9395b8661f).fill('Stamp A');
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X5W2GQAAAABJRU5ErkJggg==','base64');await page.setInputFiles('input[type=file]',{name:'stamp.png',mimeType:'image/png',buffer:bytes});await page.getByRole('button',{name:ui.copy_2278d2da18,exact:true}).click();await expect(page.locator('.stamp-row')).toHaveCount(1);
  expect(state.calls.find(row=>row.name==='saveStamp').body.imageData).toMatch(/^data:image\/png;base64,/);
  await page.getByRole('button',{name:stampCopy.configure,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:/Person A/}).click();await page.getByRole('dialog').getByRole('button',{name:personnel.confirm,exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);expect(state.calls.filter(row=>row.name==='saveStampGrants').at(-1).body).toMatchObject({stampId:'stamp-new',assignmentIds:['a-1']});
  await page.getByRole('button',{name:stampCopy.configure,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:/Person A/}).click();await page.getByRole('dialog').getByRole('button',{name:personnel.confirm,exact:true}).click();await expect(page.getByRole('dialog')).toHaveCount(0);expect(state.calls.filter(row=>row.name==='saveStampGrants').at(-1).body.assignmentIds).toEqual([]);
});
test('验签授权按自然人选择，无岗位人员仍可选；撤销须确认',async({page})=>{
  const state=await setup(page);await open(page,'auditVerification');await page.getByRole('button',{name:ui.copy_0afb532e6f,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Person B',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:personnel.confirm,exact:true}).click();
  await page.getByRole('button',{name:ui.copy_0d4cc3a70e,exact:true}).click();
  await expect(page.locator('.list-row').getByText('Person B',{exact:true})).toBeVisible();
  expect(state.calls.find(row=>row.name==='saveVerificationPermission').body).toMatchObject({granteeHrId:'hr-2',action:'grant'});
  await page.getByRole('button',{name:ui.copy_3f75d366b0,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:copy.common.cancel,exact:true}).click();expect(state.calls.filter(row=>row.name==='saveVerificationPermission')).toHaveLength(1);
});
test('审核四页签保留单行和长值，目录失败不显示空列表',async({page})=>{
  const state=await setup(page);await page.setViewportSize({width:310,height:800});await open(page,'auditTemplates');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);await expect(page.getByRole('tab')).toHaveCount(4);
  state.failRead=true;await page.getByRole('tab',{name:ui.copy_8ef1f4695c,exact:true}).click();await expect(page.getByText(feedback.readFailed,{exact:false})).toBeVisible();await expect(page.getByText('Directory failed')).toHaveCount(0);await expect(page.getByText(ui.copy_0596fc0dc8,{exact:true})).toHaveCount(0);
});

test('步骤提供五种动作并保存签名或盖章，移除驳回续审设置',async({page})=>{
  const state=await setup(page);await open(page,'auditTemplates');await createTemplate(page);
  await expect(page.getByText(/直接回到驳回人|重新提交模式/)).toHaveCount(0);
  await page.getByRole('button',{name:ui.copy_16fc906860,exact:true}).click();
  const action=page.getByRole('dialog').getByRole('combobox',{name:ui.copy_6ce8bf8393,exact:true});
  await expect(action.locator('option')).toHaveCount(5);await action.selectOption('either');
  await page.getByRole('dialog').getByRole('button',{name:ui.copy_bb0ad94473,exact:true}).click();
  await page.getByRole('button',{name:ui.copy_c34e8a16c0,exact:true}).click();
  expect(state.calls.filter(row=>row.name==='saveAuditFlowTemplate').at(-1).body.steps[0].actionType).toBe('either');
  await page.locator('.audit-row').filter({hasText:'New Flow'}).locator('summary').click();
  await expect(page.getByText(text.either,{exact:true})).toBeVisible();
});


test('stamp assigned people share the roster table and keep inactive assignments visible', async ({ page }, info) => {
  const state = await setup(page);
  state.stamps = [{ id: 'stamp', name: 'Shared stamp', assignedPeople: [
    { name: 'Same member', assignmentId: 'job-a', assignmentLabel: 'Role A · Department A', available: true },
    { name: 'Same member', assignmentId: 'job-b', assignmentLabel: 'Role B · Department B', available: false }
  ] }, { id: 'empty', name: 'Empty stamp', assignedPeople: [] }, { id: 'restricted', name: 'Restricted stamp' }];
  await open(page, 'auditStamps');
  const row = page.locator('.stamp-row').filter({ hasText: 'Shared stamp' });
  const table = row.locator('.readonly-person-table');
  await expect(table.getByRole('columnheader')).toHaveText([homeCopy.text.name, homeCopy.text.regularPosition]);
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table.getByText('Same member', { exact: true })).toHaveCount(2);
  await expect(table.locator('tbody tr').nth(1)).toContainText('Role B · Department B');
  await expect(table.locator('tbody tr').nth(1)).toContainText(stampCopy.inactive);
  await expect(table.locator('tbody tr').nth(0)).not.toContainText(stampCopy.inactive);
  await expect(page.locator('.stamp-row').filter({ hasText: 'Empty stamp' })).toContainText(stampCopy.empty);
  await expect(page.locator('.stamp-row').filter({ hasText: 'Restricted stamp' })).not.toContainText(stampCopy.empty);
  expect(await table.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  await table.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath('stamp-assigned-table.png'), fullPage: true, animations: 'disabled' });
});

test('audit conditions share the reversible dictionary dialog for departments and groups',async({page},info)=>{
  await setup(page);
  await open(page,'auditTemplates');
  await page.getByRole('button',{name:ui.copy_a59dd7ae8d,exact:true}).click();
  const editor=page.getByRole('dialog').first();
  await editor.getByRole('button',{name:'Staff',exact:true}).click();
  for (const [label, value] of [[personnel.department,'Office'],[personnel.workGroup,'Group'],[personnel.identity,'Member']]) {
    await editor.getByLabel(label,{exact:true}).selectOption('specific');
    const trigger=editor.getByRole('button',{name:personnel.choose,exact:true});
    const dialog=page.getByRole('dialog',{name:label,exact:true});
    await trigger.click();
    const option=dialog.locator('.dictionary-option').filter({hasText:value});
    await option.click();
    await page.keyboard.press('Escape');
    await expect(trigger).toBeVisible();
    await trigger.click();
    await expect(option).toHaveAttribute('aria-pressed','false');
    await option.click();
    await dialog.getByRole('button',{name:personnel.expandSelected,exact:true}).click();
    await expect(dialog.locator('.selection-chosen')).toContainText(value);
    if (label===personnel.workGroup) await dialog.screenshot({path:info.outputPath('audit-selection.png'),scale:'css'});
    await dialog.getByRole('button',{name:personnel.confirm,exact:true}).click();
    await expect(editor.getByRole('button',{name:label===personnel.workGroup?'Group Office':value,exact:true})).toBeVisible();
  }
  await editor.getByRole('button',{name:personnel.confirm,exact:true}).click();
  await expect(editor).toHaveCount(0);
});

test('audit group scope keeps the department intersection on reopen and never expands an empty selection', async ({ page }, info) => {
  const state = await setup(page);
  state.directory.departments.push({ id: 'd-2', name: 'Team' });
  state.directory.workGroups.push({ id: 'w-2', name: 'Group', departmentId: 'd-2' });
  await open(page, 'auditTemplates');
  await page.getByRole('button', { name: ui.copy_a59dd7ae8d, exact: true }).click();
  const editor = page.getByRole('dialog').first();
  const choose = async (label, updates) => {
    const field = editor.getByLabel(label, { exact: true }).locator('../..');
    await field.locator('button').click();
    const dialog = page.getByRole('dialog', { name: label, exact: true });
    for (const name of updates) await dialog.locator('.dictionary-option').filter({ hasText: name }).click();
    await dialog.locator('.selection-actions .btn-primary').click();
  };
  await editor.getByRole('button', { name: 'Staff', exact: true }).click();
  await editor.getByLabel(personnel.department, { exact: true }).selectOption('specific');
  await choose(personnel.department, ['Office', 'Team']);
  await editor.getByLabel(personnel.workGroup, { exact: true }).selectOption('specific');
  await choose(personnel.workGroup, ['Office']);
  const confirm = editor.getByRole('button', { name: personnel.confirm, exact: true });
  await confirm.click();
  await expect(editor).toContainText(messages.departmentWorkGroupRequired('Team'));
  await choose(personnel.workGroup, ['Team']);
  await confirm.click();
  await expect(editor).toHaveCount(0);
  await page.locator('.audit-row').filter({ hasText: 'Team' }).first().getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await expect(editor.locator('.work-group-label')).toHaveCount(2);
  const groupButton = editor.getByLabel(personnel.workGroup, { exact: true }).locator('../..').locator('button');
  expect((await groupButton.boundingBox()).height).toBeGreaterThanOrEqual(40);
  await choose(personnel.department, ['Office']);
  await expect(editor.locator('.work-group-label')).toHaveCount(1);
  await expect(editor.locator('.work-group-label')).toContainText('Team');
  await editor.screenshot({ path: info.outputPath('audit-group-reopen.png'), scale: 'css' });
  await choose(personnel.department, ['Team']);
  await expect(editor.locator('.work-group-label')).toHaveCount(0);
  await editor.getByLabel(personnel.workGroup, { exact: true }).locator('../..').locator('button').click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(editor).toContainText(responses.work_group_department_required);
});

test('audit summaries distinguish same-name groups after changing a group without a department constraint', async ({ page }, info) => {
  const state = await setup(page);
  state.directory.departments.push({ id: 'd-2', name: 'Team' });
  state.directory.workGroups.push({ id: 'w-2', name: 'Team · Group', departmentId: 'd-2' });
  const condition = { conditionType: 'identity_scope', natureIds: ['staff'], departmentScope: 'all', specificDepartmentId: '',
    workGroupScope: 'specific', specificWorkGroupId: 'w-1', identityScope: 'all', specificIdentityId: '' };
  state.templates = [{ id: 'existing', name: 'Existing', starterType: 'conditions', starterConditions: [condition],
    steps: [{ name: 'Step', actionType: 'pass', conditions: [condition] }] }];
  await open(page, 'auditTemplates');
  const edit = { name: ui.copy_e040ae3016, exact: true };
  const row = page.locator('.audit-row').filter({ hasText: 'Existing' });
  await row.getByRole('button', edit).click();
  const starter = page.locator('.audit-row').first();
  await starter.getByRole('button', edit).click();
  const editor = page.getByRole('dialog').first();
  await editor.getByLabel(personnel.workGroup, { exact: true }).locator('../..').locator('button').click();
  const picker = page.getByRole('dialog').last();
  for (const label of ['Office', 'Team']) await picker.locator('.dictionary-option').filter({ hasText: label }).click();
  const confirm = { name: personnel.confirm, exact: true };
  await picker.getByRole('button', confirm).click();
  await expect(editor.locator('.work-group-label')).toContainText('Team');
  await expect(editor.locator('.work-group-label strong')).toHaveText('Group');
  await editor.getByRole('button', confirm).click();
  await expect(editor).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('audit-same-name.png'), fullPage: true });
  await expect(starter.locator('.work-group-label strong')).toHaveText('Group');
  await expect(starter.locator('.work-group-label .chip')).toHaveText('Team');
  await expect(starter).not.toContainText('Office');
  await expect(page.locator('.audit-row').filter({ hasText: 'Step' }).first()).toContainText('Office');
  await page.getByRole('button', { name: ui.copy_c34e8a16c0, exact: true }).click();
  await expect.poll(() => state.calls.find(item => item.name === 'saveAuditFlowTemplate')?.body.starterConditions[0].specificWorkGroupId).toBe('w-2');
  await row.getByRole('button', edit).click();
  await expect(starter).toContainText('Team');
});

test('audit conditions submit only active targets and retain other rules and role bindings', async ({ page }) => {
  const state = await setup(page);
  Object.assign(state.directory.people[0].assignments[0], { assignmentNature: 'staff', assignmentNatureName: 'Staff' });
  state.directory.departments.push({ id: 'd-2', name: 'Team' });
  state.directory.workGroups.push({ id: 'w-2', name: 'Group', departmentId: 'd-2' });
  const original = {
    conditionType: 'identity_scope', natureIds: ['staff'], departmentScope: 'specific', specificDepartmentId: 'd-1',
    workGroupScope: 'specific', specificWorkGroupId: 'w-1', identityScope: 'specific', specificIdentityId: 'i-1'
  };
  const other = { ...original, specificDepartmentId: 'd-1,d-2', specificWorkGroupId: 'w-1,w-2' };
  state.templates = [{ id: 'template-a', name: 'Existing', starterType: 'conditions', starterConditions: [original, other],
    steps: [{ name: 'Step A', actionType: 'pass', conditions: [original, other] }] }];
  await open(page, 'auditTemplates');
  const edit = { name: ui.copy_e040ae3016, exact: true };
  const confirm = { name: personnel.confirm, exact: true };
  const row = page.locator('.audit-row').filter({ hasText: 'Existing' });
  await row.getByRole('button', edit).click();
  await page.getByRole('button', edit).first().click();
  const editor = page.getByRole('dialog').first();
  await editor.getByLabel(personnel.department, { exact: true }).selectOption('all');
  await editor.getByLabel(personnel.workGroup, { exact: true }).locator('../..').locator('button').click();
  const groups = page.getByRole('dialog', { name: personnel.workGroup, exact: true });
  for (const label of ['Office', 'Team']) await groups.locator('.dictionary-option').filter({ hasText: label }).click();
  await groups.getByRole('button', confirm).click();
  await editor.getByRole('button', confirm).click();
  await page.getByRole('button', { name: ui.copy_16fc906860, exact: true }).click();
  await editor.getByRole('button', edit).first().click();
  await editor.locator('select').first().selectOption('person');
  await editor.getByRole('button', { name: personnel.choose, exact: true }).click();
  const people = page.getByRole('dialog').last();
  await people.locator('.personnel-option').first().click();
  await people.getByRole('button', confirm).click();
  await editor.getByRole('button', confirm).click();
  await editor.getByRole('button', { name: ui.copy_bb0ad94473, exact: true }).click();
  await page.getByRole('button', { name: ui.copy_c34e8a16c0, exact: true }).click();
  await expect(page.getByLabel(ui.copy_53adcabdff, { exact: true })).toHaveValue('');
  const saved = state.calls.find(item => item.name === 'saveAuditFlowTemplate').body;
  expect(saved.starterConditions).toEqual([{ ...original, departmentScope: 'all', specificDepartmentId: '', specificWorkGroupId: 'w-2' }, other]);
  expect(saved.steps[0].conditions).toEqual([{ conditionType: 'person', personHrIds: 'hr-1', assignmentIds: 'a-1', natureIds: ['staff'] }, other]);
  await row.getByRole('button', edit).click();
  await page.getByRole('button', edit).first().click();
  await expect(editor.getByLabel(personnel.department, { exact: true })).toHaveValue('all');
  await expect(editor.locator('.work-group-label')).toContainText('Team');
});

test('audit shows a missing department until explicit removal and preserves the selected group', async ({ page }, info) => {
  const state = await setup(page);
  const condition = { conditionType: 'identity_scope', natureIds: ['staff'], departmentScope: 'specific', specificDepartmentId: 'd-1',
    workGroupScope: 'specific', specificWorkGroupId: 'w-1', identityScope: 'all', specificIdentityId: '' };
  state.templates = [{ id: 'template', name: 'Existing', starterType: 'conditions',
    starterConditions: [{ ...condition, specificDepartmentId: 'd-1,d-gone' }],
    steps: [{ name: 'Step', conditions: [condition], actionType: 'pass' }] }];
  await open(page, 'auditTemplates');
  const edit = { name: ui.copy_e040ae3016, exact: true };
  const confirm = { name: personnel.confirm, exact: true };
  const row = page.locator('.audit-row').filter({ hasText: 'Existing' });
  const editor = page.getByRole('dialog').first();
  const field = label => editor.getByLabel(label, { exact: true }).locator('../..').locator('button');
  const department = field(personnel.department);
  const picker = page.getByRole('dialog').last();
  const openStarter = () => page.getByRole('button', edit).first().click();
  await row.getByRole('button', edit).click();
  await openStarter();
  await expect(department).toContainText('Office');
  await expect(department).toContainText(scoring.visibilityGroups.unavailableOption);
  await editor.screenshot({ path: info.outputPath('audit-missing-department.png'), scale: 'css' });
  await field(personnel.workGroup).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(editor.locator('.notice-line')).toHaveText(scoring.participantScope.unavailable);
  await editor.getByRole('button', confirm).click();
  await expect(editor).toBeVisible();
  await department.click();
  await expect(picker.getByRole('button', confirm)).toBeDisabled();
  await picker.locator('.selection-missing-row button').click();
  await picker.getByRole('button', confirm).click();
  await expect(department).toHaveText('Office');
  await editor.getByRole('button', { name: personnel.cancelSelection, exact: true }).click();
  await openStarter();
  await expect(department).toContainText(scoring.visibilityGroups.unavailableOption);
  expect(state.calls.filter(item => item.name === 'saveAuditFlowTemplate')).toHaveLength(0);
  await department.click();
  await picker.locator('.selection-missing-row button').click();
  await picker.getByRole('button', confirm).click();
  await field(personnel.workGroup).click();
  await expect(picker.getByLabel(personnel.department, { exact: true })).toHaveValue('d-1');
  await page.keyboard.press('Escape');
  await editor.getByRole('button', confirm).click();
  await page.getByRole('button', { name: ui.copy_c34e8a16c0, exact: true }).click();
  await expect.poll(() => state.calls.find(item => item.name === 'saveAuditFlowTemplate')?.body.starterConditions).toEqual([condition]);
  await row.getByRole('button', edit).click();
  await openStarter();
  await expect(department).toHaveText('Office');
  await expect(field(personnel.workGroup)).toContainText('Office');
});

test('audit condition retains a missing group across department confirmation until explicit removal', async ({ page }) => {
  const state = await setup(page);
  const condition = { conditionType: 'identity_scope', natureIds: ['staff'], departmentScope: 'specific', specificDepartmentId: 'd-1',
    workGroupScope: 'specific', specificWorkGroupId: 'w-1,gone', identityScope: 'all', specificIdentityId: '' };
  state.templates = [{ id: 'template', name: 'Existing', starterType: 'conditions', starterConditions: [condition],
    steps: [{ name: 'Step', conditions: [{ conditionType: 'submitter' }], actionType: 'pass' }] }];
  await open(page, 'auditTemplates');
  const edit = { name: ui.copy_e040ae3016, exact: true };
  const editor = page.getByRole('dialog').first();
  const top = page.getByRole('dialog').last();
  const pick = label => editor.getByLabel(label, { exact: true }).locator('../..').locator('button').click();
  const confirm = top.locator('.selection-footer .btn-primary');
  await page.locator('.audit-row').filter({ hasText: 'Existing' }).getByRole('button', edit).click();
  await page.getByRole('button', edit).first().click();
  await pick(personnel.department);
  await confirm.click();
  await expect(editor.locator('.work-group-label')).toHaveCount(2);
  await pick(personnel.workGroup);
  await expect(confirm).toBeDisabled();
  await top.locator('.selection-missing-row button').click();
  await page.keyboard.press('Escape');
  await pick(personnel.workGroup);
  await expect(confirm).toBeDisabled();
  await top.locator('.selection-missing-row button').click();
  await confirm.click();
  await expect(editor.locator('.work-group-label')).toHaveCount(1);
  await editor.getByRole('button', { name: personnel.confirm, exact: true }).click();
  await page.getByRole('button', edit).first().click();
  await pick(personnel.workGroup);
  await expect(confirm).toBeEnabled();
  await expect(top.locator('.dictionary-option')).toHaveAttribute('aria-pressed', 'true');
});

test('audit scope restores assigned departments even when only one department has groups', async ({page}, info) => {
  const state = await setup(page);
  state.directory.departments.push({ id: 'd-2', name: 'Team' }, { id: 'd-3', name: 'Outside' });
  state.directory.workGroups.push({ id: 'w-3', name: 'Group', departmentId: 'd-3' });
  const condition = { conditionType: 'identity_scope', natureIds: ['staff'], departmentScope: 'specific', specificDepartmentId: 'd-1,d-2',
    workGroupScope: 'specific', specificWorkGroupId: 'w-1', identityScope: 'all', specificIdentityId: '' };
  state.templates = [{ id: 'template', name: 'Existing', starterType: 'conditions', starterConditions: [condition],
    steps: [{ name: 'Step', conditions: [condition], actionType: 'pass' }] }];
  await open(page, 'auditTemplates');
  const edit = { name: ui.copy_e040ae3016, exact: true };
  const confirm = { name: personnel.confirm, exact: true };
  const row = page.locator('.audit-row').filter({ hasText: 'Existing' });
  const editor = page.getByRole('dialog').first();
  const pick = label => editor.getByLabel(label, { exact: true }).locator('../..').locator('button').click();
  const groups = page.getByRole('dialog', { name: personnel.workGroup, exact: true });
  const departments = page.getByRole('dialog', { name: personnel.department, exact: true });
  const filter = groups.getByLabel(personnel.department, { exact: true });
  await row.getByRole('button', edit).click();
  const openStarter = () => page.getByRole('button', edit).first().click();
  await openStarter();
  await pick(personnel.workGroup);
  await expect(filter).toHaveValue('');
  await expect(groups.locator('.dictionary-option')).toHaveCount(1);
  await expect(groups.locator('.dictionary-option')).toContainText('Office');
  await expect(groups.locator('.dictionary-option')).toHaveAttribute('aria-pressed', 'true');
  await groups.screenshot({ path: info.outputPath('audit-two-departments-one-group.png'), scale: 'css' });
  await groups.locator('.dictionary-option').click();
  await page.keyboard.press('Escape');
  await expect(editor.locator('.work-group-label')).toContainText('Office');
  await pick(personnel.department);
  await departments.locator('.dictionary-option').filter({ hasText: 'Team' }).click();
  await departments.getByRole('button', confirm).click();
  await pick(personnel.workGroup);
  await expect(filter).toHaveValue('d-1');
  await expect(groups.locator('.selection-filter .wrapping-select-value')).toHaveText('Office');
  const option = groups.locator('.dictionary-option');
  await expect(option.locator('strong')).toHaveText('Group');
  await expect(option.locator('.chip-blue')).toHaveCount(0);
  await groups.getByRole('button', { name: personnel.expandSelected, exact: true }).click();
  await expect(groups.locator('.selection-chosen .selection-group')).toHaveText('Office');
  await groups.screenshot({ path: info.outputPath('audit-single-department.png'), scale: 'css' });
  await filter.selectOption('');
  await expect(option).toHaveCount(1);
  await expect(option.locator('.chip-blue')).toHaveText('Office');
  await expect(option).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await pick(personnel.workGroup);
  await expect(filter).toHaveValue('d-1');
  await page.keyboard.press('Escape');
  await pick(personnel.department);
  await departments.locator('.dictionary-option').filter({ hasText: 'Office' }).click();
  await departments.getByRole('button', confirm).click();
  await expect(editor.locator('.work-group-label')).toHaveCount(0);
  await editor.getByRole('button', { name: personnel.cancelSelection, exact: true }).click();
  await openStarter();
  await expect(editor.locator('.work-group-label')).toContainText('Office');
  await editor.getByRole('button', confirm).click();
  await page.getByRole('button', { name: ui.copy_16fc906860, exact: true }).click();
  await editor.getByRole('button', edit).first().click();
  await pick(personnel.workGroup);
  await expect(groups.locator('.dictionary-option')).toHaveCount(1);
  await groups.getByRole('button', confirm).click();
  await editor.getByRole('button', confirm).click();
  await editor.getByRole('button', { name: ui.copy_bb0ad94473, exact: true }).click();
  await page.getByRole('button', { name: ui.copy_c34e8a16c0, exact: true }).click();
  await expect(page.getByLabel(ui.copy_53adcabdff, { exact: true })).toHaveValue('');
  const saved = state.calls.find(item => item.name === 'saveAuditFlowTemplate').body;
  expect(saved.starterConditions).toEqual([condition]);
  expect(saved.steps[0].conditions).toEqual([condition]);
  await row.getByRole('button', edit).click();
  await openStarter();
  await expect(editor.locator('.work-group-label')).toContainText('Office');
});
