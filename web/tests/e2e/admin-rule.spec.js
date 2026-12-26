import { activeFilters, matchesFilters } from '../../src/runtime/objectPickerFilters.js';
import { expect,test } from '@playwright/test';
import { mockApi } from './fixtures.js';
import ui from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/admin.js';
import messages from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/ruleBehavior.js';
import personnel from '../../src/locales/zh-CN/shared/adminPersonnel.js';
import copy from '../../src/locales/zh-CN/index.js';
import feedback from '../../src/locales/zh-CN/shared/requestFeedback.js';
import responseMessages from '../../src/locales/zh-CN/shared/responseMessages.js';
import utilityCopy from '../../src/locales/zh-CN/shared/generated/subpackages/scoring/pages/admin/modules/adminUtils.js';
import relations from '../../src/locales/zh-CN/shared/identityNatureRelations.js';
import extension from '../../src/locales/zh-CN/shared/scoringExtension.js';
import controls from '../../src/locales/zh-CN/shared/controlLayout.js';
import picker from '../../src/locales/zh-CN/shared/personnelPicker.js';
import objective from '../../src/locales/zh-CN/shared/objectiveScoring.js';
const config=(id='t1',name='Template A')=>({templateId:id,templateName:name,weight:1,sortOrder:1,calculationMethod:'weighted_average',trimHighCount:0,trimLowCount:0});
const clause=()=>({natureIds:['staff'],scopeType:'all_people',targetIdentityId:'',targetIdentity:'',requireAllComplete:false,templateConfigs:[config()]});
const rule=(id='r1',department='Department A',allow=false)=>({id,natureIds:['staff'],activityId:'a1',activityName:'Activity A',scorerDepartmentId:id==='r1'?'d1':'d2',scorerDepartment:department,scorerIdentityId:'i1',scorerIdentity:'Identity A',allowSelfAssessment:allow,clauses:[clause()]});
async function setup(page){
  await mockApi(page,{activeContextId:'ctx-admin'});const state={rules:[rule(),rule('r2','Department B',true)],reads:0,writes:[],reject:false,failRead:false,current:true};
  const fulfill=(route,json)=>route.fulfill({json});
  await page.route('**/api/getMyAdminPermissions',route=>fulfill(route,{status:'success',organizationId:'org-1',adminLevel:'admin',permissions:{'scoring.rules':true,'scoring.rules.delete':true,'scoring.templates':true,'scoring.activities':true}}));
  await page.route('**/api/listScoreActivities',route=>fulfill(route,{status:'success',currentActivityId:state.current?'a1':'',list:[{id:'a1',name:'Activity A',isCurrent:state.current}]}));
  await page.route('**/api/listAccessibleScoreActivities',route=>fulfill(route,{status:'success',list:state.current?[{id:'a1',name:'Activity A',targetKind:'person',isCurrent:true}]:[]}));
  await page.route('**/api/listDepartments',route=>fulfill(route,{status:'success',departments:[{id:'d1',name:'Department A'},{id:'d2',name:'Department B'}]}));
  await page.route('**/api/listIdentities',route=>fulfill(route,{status:'success',identities:[{id:'i1',name:'Identity A',natureIds:['staff']}]}));
  await page.route('**/api/listScoreTemplates',route=>fulfill(route,{status:'success',list:[{id:'t1',name:'Template A',questions:[]},{id:'t2',name:'Template B',questions:[]}]}));
  await page.route('**/api/listRateRules',route=>{state.reads++;return fulfill(route,state.failRead?{status:'forbidden',message:'Rule read failed'}:{status:'success',rules:state.rules,configurationCandidates:{...state.extraCandidates,assignmentNatures:[{id:'staff',name:'Nature A'},{id:'liaison',name:'Nature B'}]}});});
  for(const name of ['saveRateRule','batchSaveRateRules','generateRateTargetRules','deleteRateRule'])await page.route('**/api/'+name,route=>{
    const body=route.request().postDataJSON();state.writes.push({name,body});if(state.reject)return fulfill(route,{status:'conflict',...(name==='deleteRateRule'?{code:'scoring_rule_referenced'}:{}),message:'Rule rejected'});
    if(name==='saveRateRule'){const saved={...body,id:body.id||'r-new'};state.rules=state.rules.filter(row=>row.id!==saved.id).concat(saved);}
    if(name==='batchSaveRateRules')for(const item of body.rules)state.rules=state.rules.map(row=>row.id===item.id?{...row,...item}:row);
    if(name==='deleteRateRule')state.rules=state.rules.filter(row=>row.id!==body.id);
    return fulfill(route,{status:'success',ruleCount:state.rules.length});
  });return state;
}
async function open(page){await page.goto('/web/admin?subApp=scoring&tab=rules');await expect(page.getByRole('checkbox').filter({hasText:'Department A'})).toBeVisible();await page.getByRole('button',{name:'Nature A',exact:true}).click();}
const row=(page,name='Department A')=>page.getByRole('checkbox').filter({hasText:name});
async function newClause(page){await page.getByRole('button',{name:ui.copy_80708ed559,exact:true}).click();await page.getByRole('button',{name:'Nature A',exact:true}).last().click();await page.getByLabel(ui.copy_4a52d5ce73,{exact:true}).selectOption('all_people');await page.getByRole('button',{name:ui.copy_104a8f33bb,exact:true}).click();await page.locator('.template-editor').getByLabel(ui.copy_5a49161fd7,{exact:true}).selectOption('t1');}
async function storeConfig(page){await page.locator('.template-editor').getByRole('button',{name:ui.copy_7e4100d002,exact:true}).click();}
const saveCategory=page=>page.getByRole('button',{name:ui.saveScorerCategory,exact:true});

test('editing a category from a long list reveals its first controls and keeps its clauses',async({page})=>{
 const state=await setup(page);state.rules=Array.from({length:20},(_,index)=>rule('r'+index,'Department '+index));
 await page.goto('/web/admin?subApp=scoring&tab=rules');
 await row(page,'Department 19').getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
 const department=page.getByLabel(ui.copy_2c2a412327,{exact:true});await expect(department).toHaveValue('d2');await expect(department).toBeInViewport({ratio:1});
 await expect(page.locator('article.rule-row.list-row')).toHaveCount(1);await expect(page.locator('article.rule-row.list-row')).toContainText('Template A');expect(state.writes).toHaveLength(0);
});

test('rule editing and save reread preserve disabled self assessment through an unclassified response',async({page})=>{
 const state=await setup(page);await open(page);await row(page).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();await expect(page.getByRole('switch',{name:ui.copy_b2c24eb575,exact:true})).not.toBeChecked();state.reject=true;await saveCategory(page).click();await expect(page.getByText(feedback.writeResultUnknown)).toBeVisible();await expect(page.getByText('Rule rejected')).toHaveCount(0);state.reject=false;await saveCategory(page).click();await expect.poll(()=>state.reads).toBe(2);expect(state.writes[1]).toMatchObject({name:'saveRateRule',body:{id:'r1',activityId:'a1',scorerDepartmentId:'d1',scorerIdentityId:'i1',allowSelfAssessment:false}});
});

test('rule changes warn with exact rescore counts before replacing submitted scores',async({page})=>{
 const state=await setup(page);const requests=[];
 await page.route('**/api/saveRateRule',route=>{
   const body=route.request().postDataJSON();requests.push(body);
   if(!body.confirmRescore)return route.fulfill({json:{status:'rescore_required',impact:{ruleCount:1,recordCount:12,scorerCount:3,targetCount:5,rescoreToken:'rule-rescore-token'}}});
   return route.fulfill({json:{status:'success',id:body.id,rule:{...rule(),...body}}});
 });
 await open(page);await row(page).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
 await page.getByRole('switch',{name:ui.copy_b2c24eb575,exact:true}).click();
 await saveCategory(page).click();
 let dialog=page.getByRole('dialog',{name:extension.rescoreRequiredTitle});
 await expect(dialog).toContainText(extension.rescoreRequiredBody({ruleCount:1,recordCount:12,scorerCount:3,targetCount:5}));
 await dialog.getByRole('button',{name:copy.common.cancel,exact:true}).click();
 expect(requests).toHaveLength(1);await expect(saveCategory(page)).toBeEnabled();
 await saveCategory(page).click();dialog=page.getByRole('dialog',{name:extension.rescoreRequiredTitle});
 await dialog.getByRole('button',{name:extension.rescoreRequiredConfirm,exact:true}).click();
 await expect.poll(()=>requests.length).toBe(3);
  expect(requests[1]).toEqual(requests[0]);
  expect(requests[1].confirmRescore).toBeUndefined();
 expect(requests[2]).toMatchObject({id:'r1',confirmRescore:true,rescoreToken:'rule-rescore-token'});
});

test('new category includes pending clause and template drafts with native weight and trim fields',async({page})=>{
 const state=await setup(page);await open(page);await page.getByLabel(ui.copy_2c2a412327,{exact:true}).selectOption('d2');await page.getByLabel(ui.copy_bf4cf396ad,{exact:true}).selectOption('i1');await newClause(page);await page.getByLabel(ui.copy_30e235fb56,{exact:true}).fill('2.5');await page.getByLabel(ui.copy_02151fbb6a,{exact:true}).selectOption('trim_extremes');await page.getByLabel(ui.copy_413624a39e,{exact:true}).fill('1');await page.getByLabel(ui.copy_061e85a1bb,{exact:true}).fill('2');await saveCategory(page).click();await expect.poll(()=>state.reads).toBe(2);
 expect(state.writes[0].body.clauses[0]).toMatchObject({scopeType:'all_people',targetIdentityId:'',requireAllComplete:false,templateConfigs:[{templateId:'t1',weight:'2.5',sortOrder:'1',calculationMethod:'trim_extremes',trimHighCount:1,trimLowCount:2}]});expect(JSON.stringify(state.writes[0].body)).not.toContain('"key"');
});

test('template modes save together, preserve order and isolate subjective limits after rereading', async ({ page }) => {
  const state = await setup(page);
  await open(page);
  const editor = page.locator('.template-editor');
  const mode = editor.getByRole('group', { name: objective.modeLabel, exact: true });
  const manual = mode.getByRole('button', { name: objective.subjectiveTitle });
  const imported = mode.getByRole('button', { name: objective.categoryTitle });
  await expect(page.getByText(objective.modeLabel, { exact: true })).toHaveCount(0);
  await page.getByLabel(ui.copy_2c2a412327, { exact: true }).selectOption('d2');
  await page.getByLabel(ui.copy_bf4cf396ad, { exact: true }).selectOption('i1');
  await newClause(page);
  await expect(manual).toHaveAttribute('aria-pressed', 'true');
  await editor.getByLabel(ui.copy_02151fbb6a, { exact: true }).selectOption('trim_extremes');
  await editor.getByLabel(ui.copy_413624a39e, { exact: true }).fill('1');
  await imported.click();
  await expect(editor.getByLabel(ui.copy_02151fbb6a, { exact: true })).toHaveCount(0);
  await expect(editor.getByLabel(ui.copy_413624a39e, { exact: true })).toHaveCount(0);
  await editor.getByLabel(ui.copy_30e235fb56, { exact: true }).fill('2');
  const layout = await mode.getByRole('button').evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect();
    return [box.top, box.left, box.right, node.scrollWidth - node.clientWidth];
  }));
  expect(layout[0][0]).toBe(layout[1][0]);
  expect(layout[0][2]).toBeLessThan(layout[1][1]);
  expect(layout.every(item => item[3] <= 1)).toBe(true);
  await storeConfig(page);
  await expect(page.getByText(extension.unknownRatio.policy.title, { exact: true })).toHaveCount(0);
  await expect(page.getByLabel(extension.unknownRatio.policy.scorerTotal.label, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: ui.copy_104a8f33bb, exact: true }).click();
  await expect(manual).toHaveAttribute('aria-pressed', 'true');
  await editor.getByLabel(ui.copy_5a49161fd7, { exact: true }).selectOption('t2');
  await storeConfig(page);
  const ratioSection = page.locator('section.list-row').filter({ hasText: extension.unknownRatio.policy.title });
  await ratioSection.getByLabel(extension.unknownRatio.policy.clauseAll.label, { exact: true }).fill('20');
  await ratioSection.getByRole('button', { name: extension.unknownRatio.policy.partial.add }).click();
  await expect(ratioSection.getByRole('button', { name: 'Template A' })).toHaveCount(0);
  await expect(ratioSection.getByRole('button', { name: 'Template B' })).toBeVisible();
  await page.getByRole('button', { name: ui.copy_8d32562588, exact: true }).click();
  await saveCategory(page).click();
  await expect.poll(() => state.reads).toBe(2);
  expect(state.writes[0].body.clauses[0]).toMatchObject({
    templateConfigs: [{ templateId: 't1', mode: 'objective', weight: '2', trimHighCount: 0, trimLowCount: 0 },
      { templateId: 't2', mode: 'subjective', weight: '1' }],
    unknownRatioPolicies: [{ scopeType: 'clause_all', templateIds: ['t2'], maxPercent: 20 }]
  });
  await page.getByRole('checkbox').last().getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  const clauseCard = page.locator('article.list-row').filter({ hasText: 'Template A' }).first();
  await expect(clauseCard).toContainText(objective.categoryTitle);
  await expect(clauseCard).toContainText(objective.subjectiveTitle);
  await clauseCard.getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await page.locator('.config-pane article').first().getByRole('button', { name: ui.copy_e040ae3016, exact: true }).click();
  await expect(imported).toHaveAttribute('aria-pressed', 'true');
  await expect(editor.getByLabel(ui.copy_30e235fb56, { exact: true })).toHaveValue('2');
  await manual.click();
  await expect(editor.getByLabel(ui.copy_02151fbb6a, { exact: true })).toBeVisible();
});

test('unknown ratio limits belong to scorer rules and clause template sets',async({page})=>{
 const state=await setup(page);await open(page);
 await page.getByLabel(ui.copy_2c2a412327,{exact:true}).selectOption('d2');await page.getByLabel(ui.copy_bf4cf396ad,{exact:true}).selectOption('i1');
 await page.getByLabel(extension.unknownRatio.policy.scorerTotal.label,{exact:true}).fill('30');
 await newClause(page);await storeConfig(page);
 await page.getByRole('button',{name:ui.copy_104a8f33bb,exact:true}).click();await page.locator('.template-editor').getByLabel(ui.copy_5a49161fd7,{exact:true}).selectOption('t2');await storeConfig(page);
 const ratioSection=page.locator('section.list-row').filter({hasText:extension.unknownRatio.policy.title});
 await ratioSection.getByLabel(extension.unknownRatio.policy.clauseAll.label,{exact:true}).fill('20');
 await ratioSection.getByRole('button',{name:extension.unknownRatio.policy.partial.add,exact:true}).click();
 await ratioSection.getByRole('button',{name:'Template A',exact:true}).click();
 await ratioSection.locator('article input').fill('10');
 await page.getByRole('button',{name:ui.copy_8d32562588,exact:true}).click();
 await saveCategory(page).click();
 await expect.poll(()=>state.reads).toBe(2);
 expect(state.writes[0].body.scorerUnknownRatioPolicy).toEqual({scopeType:'scorer_total',maxPercent:30});
 expect(state.writes[0].body.clauses[0].unknownRatioPolicies).toEqual([
   {scopeType:'clause_all',templateIds:['t1','t2'],maxPercent:20},
   {scopeType:'clause_templates',templateIds:['t1'],maxPercent:10}
 ]);
});

test('clause editor validates scope and weights, confirms explicitly and cancels without changing saved clauses',async({page})=>{
 await setup(page);await open(page);await page.getByRole('button',{name:ui.copy_80708ed559,exact:true}).click();await page.getByRole('button',{name:ui.copy_8d32562588,exact:true}).click();await expect(page.getByText(relations.selectNatureRequired)).toBeVisible();await page.getByRole('button',{name:'Nature A',exact:true}).last().click();await page.getByRole('button',{name:ui.copy_8d32562588,exact:true}).click();await expect(page.getByText(messages.copy_7151fd51a0)).toBeVisible();await page.getByRole('button',{name:ui.copy_6dd2900f2a,exact:true}).click();await expect(page.getByLabel(ui.copy_4a52d5ce73,{exact:true})).toHaveCount(0);
 await newClause(page);await page.getByLabel(ui.copy_30e235fb56,{exact:true}).fill('0');await storeConfig(page);await expect(page.getByText(extension.templateWeightInvalid)).toBeVisible();await page.getByLabel(ui.copy_30e235fb56,{exact:true}).fill('1');await storeConfig(page);await page.getByRole('button',{name:ui.copy_8d32562588,exact:true}).click();await expect(page.getByLabel(ui.copy_4a52d5ce73,{exact:true})).toHaveCount(0);await expect(page.getByText('Template A',{exact:true})).toBeVisible();
});

test('whole-card filtered selection batches one request while retaining each self assessment setting',async({page})=>{
 const state=await setup(page);await open(page);await row(page).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();await page.getByLabel(ui.copy_1a978b0d52,{exact:true}).selectOption('Department A');await page.getByRole('button',{name:ui.copy_e1d94e445d,exact:true}).click();await expect(row(page)).toBeChecked();await page.getByRole('button',{name:ui.copy_cec32bdb96,exact:true}).click();await row(page,'Department B').click();await page.getByRole('button',{name:ui.applyToSelectedScorerCategories,exact:true}).click();await expect.poll(()=>state.reads).toBe(2);expect(state.writes).toHaveLength(1);expect(state.writes[0].name).toBe('batchSaveRateRules');expect(state.writes[0].body.rules.map(item=>item.allowSelfAssessment)).toEqual([false,true]);expect(state.writes[0].body.rules.every(item=>item.mode==='replace')).toBe(true);
});

test('saved category read failure survives tabs and retries only the read',async({page})=>{
 const state=await setup(page);await open(page);await row(page).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();state.failRead=true;await saveCategory(page).click();await expect(page.getByText(feedback.forbidden)).toBeVisible();await expect(page.getByText('Rule read failed')).toHaveCount(0);await expect(saveCategory(page)).toBeDisabled();await page.getByRole('tab',{name:ui.copy_5aa4cb13ec,exact:true}).click();await page.getByRole('tab',{name:ui.copy_9ad6311419,exact:true}).click();await expect(saveCategory(page)).toBeDisabled();await expect(page.getByText(feedback.forbidden)).toBeVisible();state.failRead=false;await page.getByRole('button',{name:personnel.dictionaryRetry}).click();await expect(saveCategory(page)).toBeEnabled();expect(state.writes).toHaveLength(1);
});

test('deletion identifies the category and cancellation, references and success preserve correct records',async({page})=>{
 const state=await setup(page);await open(page);await row(page).getByRole('button',{name:ui.copy_acc985cabc,exact:true}).click();await expect(page.getByRole('dialog').getByText('Department A / Identity A\n'+messages.copy_06219d4706)).toBeVisible();await page.getByRole('dialog').getByRole('button',{name:copy.common.cancel,exact:true}).click();expect(state.writes).toHaveLength(0);state.reject=true;await row(page).getByRole('button',{name:ui.copy_acc985cabc,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:copy.common.confirm,exact:true}).click();await expect(page.getByText(responseMessages.scoring_rule_referenced)).toBeVisible();await expect(page.getByText('Rule rejected')).toHaveCount(0);await expect(row(page)).toBeVisible();state.reject=false;await row(page).getByRole('button',{name:ui.copy_acc985cabc,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:copy.common.confirm,exact:true}).click();await expect(row(page)).toHaveCount(0);expect(state.writes[1].body).toEqual({id:'r1'});
});

test('native template ordering retains fields and uses stable question order values',async({page})=>{
 const state=await setup(page);await open(page);await page.getByLabel(ui.copy_2c2a412327,{exact:true}).selectOption('d1');await page.getByLabel(ui.copy_bf4cf396ad,{exact:true}).selectOption('i1');await newClause(page);await storeConfig(page);await page.getByRole('button',{name:ui.copy_104a8f33bb,exact:true}).click();await page.locator('.template-editor').getByLabel(ui.copy_5a49161fd7,{exact:true}).selectOption('t2');await storeConfig(page);await page.locator('.config-pane > div').nth(1).getByRole('button',{name:'↑',exact:true}).click();await page.getByRole('button',{name:ui.copy_8d32562588,exact:true}).click();await saveCategory(page).click();await expect.poll(()=>state.reads).toBe(2);expect(state.writes[0].body.clauses[0].templateConfigs.map(item=>[item.templateId,item.sortOrder])).toEqual([['t2','1'],['t1','2']]);
});

test('generation rereads categories and no accessible activity cannot write rules',async({page})=>{
 const state=await setup(page);await open(page);await page.getByRole('button',{name:ui.copy_40f8a2873c,exact:true}).click();await expect.poll(()=>state.reads).toBe(2);expect(state.writes[0]).toEqual({name:'generateRateTargetRules',body:{activityId:'a1'}});state.current=false;await page.reload();await expect(page.getByText(messages.copy_4e36c10a9e)).toBeVisible();await expect(saveCategory(page)).toBeDisabled();
});

test('keyboard edit is isolated from whole-card selection and long press reorders template payloads',async({page})=>{
 const state=await setup(page);await open(page);await row(page).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).press('Enter');await expect(row(page)).not.toBeChecked();
 await newClause(page);await page.getByLabel(ui.copy_4a52d5ce73,{exact:true}).selectOption('identity_only');await page.getByLabel(ui.copy_ca92a29121,{exact:true}).selectOption('i1');await storeConfig(page);await page.getByRole('button',{name:ui.copy_104a8f33bb,exact:true}).click();await page.locator('.template-editor').getByLabel(ui.copy_5a49161fd7,{exact:true}).selectOption('t2');await storeConfig(page);
 const handle=await page.locator('.config-pane .drag-handle').first().boundingBox(),target=await page.locator('.config-pane > div').nth(1).boundingBox();await page.mouse.move(handle.x+handle.width/2,handle.y+handle.height/2);await page.mouse.down();await page.waitForTimeout(380);await expect(page.locator('.question-ghost')).toBeVisible();await page.mouse.move(target.x+target.width/2,target.y+target.height-2);await page.mouse.up();await expect(page.locator('.question-ghost')).toHaveCount(0);
 await page.getByRole('button',{name:ui.copy_8d32562588,exact:true}).click();await saveCategory(page).click();await expect.poll(()=>state.reads).toBe(2);expect(state.writes[0].body.clauses.at(-1).templateConfigs.map(item=>item.templateId)).toEqual(['t2','t1']);
});

test('pending category save disables controls and browser return with complete narrow fields',async({page})=>{
 await setup(page);await page.setViewportSize({width:310,height:800});await page.goto('/web/portal');await page.getByRole('button',{name:ui.copy_33a502217d,exact:true}).click();await page.getByRole('tab',{name:ui.copy_9ad6311419,exact:true}).click();await row(page).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
 let release;const held=new Promise(resolve=>{release=resolve;});await page.route('**/api/saveRateRule',async route=>{await held;await route.fulfill({json:{status:'success'}});});await saveCategory(page).click();await expect(page.getByLabel(ui.copy_1a978b0d52,{exact:true})).toBeDisabled();await expect(page.getByRole('tab',{name:ui.copy_5aa4cb13ec,exact:true})).toBeDisabled();await page.goBack();await expect(page).toHaveURL(/admin/);release();await expect(saveCategory(page)).toBeEnabled();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
});

test('legacy scorer nature needs explicit choice and range confirmation before saving',async({page})=>{
 const state=await setup(page);state.rules[0].natureIds=null;await open(page);
 await row(page).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
 await expect(page.getByText(relations.legacyScopeHelp)).toBeVisible();
 await saveCategory(page).click();await expect(page.getByText(relations.selectNatureRequired)).toBeVisible();expect(state.writes).toHaveLength(0);
 await page.getByRole('button',{name:'Nature A',exact:true}).click();await saveCategory(page).click();
 await expect(page.getByRole('dialog')).toContainText(relations.legacyScopeChangeHelp(['Nature A']));
 await page.getByRole('dialog').getByRole('button',{name:copy.common.cancel,exact:true}).click();expect(state.writes).toHaveLength(0);
 await saveCategory(page).click();await page.getByRole('dialog').getByRole('button',{name:relations.confirmScopeChange,exact:true}).click();
 await expect.poll(()=>state.writes.length).toBe(1);expect(state.writes[0].body.natureIds).toEqual(['staff']);
});

test('nature change keeps identity until explicit clear confirmation and cancel restores selection',async({page})=>{
 await setup(page);await open(page);await row(page).getByRole('button',{name:ui.copy_e040ae3016,exact:true}).click();
 await page.getByRole('button',{name:'Nature B',exact:true}).click();await page.getByRole('button',{name:'Nature A',exact:true}).click();
 await expect(page.getByRole('dialog')).toContainText('Identity A');
 await page.getByRole('dialog').getByRole('button',{name:copy.common.cancel,exact:true}).click();
 await expect(page.getByLabel(ui.copy_bf4cf396ad,{exact:true})).toHaveValue('i1');
 await expect(page.getByRole('button',{name:'Nature A',exact:true})).toHaveAttribute('aria-pressed','true');
 await page.getByRole('button',{name:'Nature A',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:relations.clearIncompatibleSelection,exact:true}).click();
 await expect(page.getByLabel(ui.copy_bf4cf396ad,{exact:true})).toHaveValue('');
 await expect(page.getByLabel(ui.copy_bf4cf396ad,{exact:true}).locator('option[value="i1"]')).toHaveCount(0);
});

const scopeText = extension.participantScope;
const blank = { natureIds: null, departmentIds: null, identityIds: null, workGroupIds: null };
async function setupScopes(page) {
  const state = await setup(page);
  state.extraCandidates = {
    workGroups: [{id:'g1', departmentId:'d1', name:'Media'}, {id:'g2', departmentId:'d2', name:'Press'}],
    assignments: ['Office', 'Team'].map((department, i) => ({
      id:'a'+i, assignmentId:'a'+i, personId:'p', name:'Casey', assignmentLabel:department,
      department, identityCategory:'Member', identity:'Member', assignmentNatureLabel:'Nature A'
    }))
  };
  return state;
}
const modeButton = (scope, key, name) => scope.locator('[data-scope="' + key + '"]').getByRole('button', { name, exact: true });
const chooseScope = (page, type) => page.getByLabel(ui.copy_4a52d5ce73, { exact:true }).selectOption(type);
const editRule = (page, name) => row(page, name).getByRole('button', { name:ui.copy_e040ae3016, exact:true }).click();
const addClause = page => page.getByRole('button', { name:ui.copy_80708ed559, exact:true }).click();
async function addTemplate(page) {
  await page.getByRole('button', { name:ui.copy_104a8f33bb, exact:true }).click();
  await page.locator('.template-editor').getByLabel(ui.copy_5a49161fd7, { exact:true }).selectOption('t1');
}

async function confirmDimension(page, labels) {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (const name of labels) await dialog.getByRole('button', { name, exact:true }).click();
  await dialog.getByRole('button', { name:controls.confirmSelection, exact:true }).click();
  await expect(dialog).toHaveCount(0);
}

test('four independent dimensions and same-as-scorer survive a round trip', async ({page}, testInfo) => {
  const state = await setupScopes(page);
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  const editor = page.locator('.scope-fields').first();
  await modeButton(editor, 'identityIds', scopeText.specified).click();
  await confirmDimension(page, ['Identity A']);
  await modeButton(editor, 'departmentIds', scopeText.specified).click();
  await confirmDimension(page, ['Department A','Department B']);
  await expect(modeButton(editor,'departmentIds',controls.selectedItems(2))).toBeVisible();
  await expect(editor.getByText('Department A', { exact:true })).toHaveCount(0);
  await modeButton(editor, 'workGroupIds', scopeText.specified).click();
  await confirmDimension(page, []);
  await saveCategory(page).click();
  await expect(page.getByText(scopeText.incomplete)).toBeVisible();
  expect(state.writes).toHaveLength(0);
  await modeButton(editor, 'workGroupIds', controls.selectedItems(0)).click();
  await confirmDimension(page, ['Press Department B']);
  await addClause(page);
  const target = page.locator('.scope-fields').nth(1);
  for(const key of ['departmentIds', 'natureIds', 'identityIds']) await modeButton(target, key, scopeText.same).click();
  await modeButton(target, 'workGroupIds', scopeText.specified).click();
  await confirmDimension(page, ['Press Department B']);
  await addTemplate(page);
  await saveCategory(page).click();
  await expect.poll(() => state.reads).toBe(2);
  expect(state.writes[0].body).toMatchObject({
    scopeVersion:2, scorerSelection:'criteria',
    scorerCriteria:{...blank, departmentIds:['d1','d2'], identityIds:['i1'], workGroupIds:['g2']},
    clauses:[{scopeType:'criteria',targetCriteria:{departmentIds:'same',workGroupIds:['g2'],identityIds:'same',natureIds:'same'}}]
  });
  await editRule(page, 'Press');
  await expect(modeButton(editor,'identityIds',scopeText.specified)).toHaveAttribute('aria-pressed','true');
  await expect(modeButton(editor,'identityIds','Identity A')).toBeVisible();
  await modeButton(editor,'identityIds','Identity A').click();
  await expect(page.getByRole('dialog').getByRole('button',{name:'Identity A'})).toHaveAttribute('aria-pressed','true');
  await page.keyboard.press('Escape');
  await page.locator('article.rule-row.list-row').getByRole('button',{ name:ui.copy_e040ae3016, exact:true }).click();
  await expect(modeButton(target,'natureIds',scopeText.same)).toHaveAttribute('aria-pressed','true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await editor.screenshot({path:testInfo.outputPath('scorer.png')});
  await target.screenshot({path:testInfo.outputPath('target.png')});
});

test('common personnel picker distinguishes assignments, cancellation and clearance on both sides', async ({page}) => {
  const state = await setupScopes(page);
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await expect(page.locator('.scope-fields')).toHaveCount(1);
  await page.getByLabel(extension.scorerScope,{exact:true}).selectOption('assignments');
  const dialog = page.getByRole('dialog');
  const choose = title => page.getByRole('button', {name:title,exact:true}).click();
  const pick = department => dialog.locator('.personnel-option').filter({hasText:department}).click();
  const confirm = () => dialog.getByRole('button',{name:picker.confirm,exact:true}).click();
  await choose(extension.chooseScorers);
  await pick('Office'); await confirm();
  await addClause(page);
  await chooseScope(page, 'assignments');
  await choose(scopeText.chooseTargets);
  await pick('Team'); await confirm();
  await choose(scopeText.chooseTargets);
  await pick('Team'); await dialog.getByRole('button',{name:picker.cancelSelection,exact:true}).click();
  await expect(page.locator('.readonly-person-table').last()).toContainText('Team');
  await choose(scopeText.chooseTargets);
  await pick('Team'); await confirm();
  await addTemplate(page);
  await saveCategory(page).click();
  await expect(page.getByText(scopeText.targetsRequired)).toBeVisible();
  expect(state.writes).toHaveLength(0);
  await choose(scopeText.chooseTargets);
  await pick('Team'); await confirm();
  await saveCategory(page).click();
  await expect.poll(() => state.reads).toBe(2);
  expect(state.writes[0].body).toMatchObject({scopeVersion:2, scorerSelection:'assignments',scorerAssignmentIds:['a0'],
    clauses:[{scopeType:'assignments',targetAssignmentIds:['a1']}]});
  await editRule(page,'Office');
  await expect(page.locator('.readonly-person-table').nth(1)).toContainText('Team');
});

test('legacy null nature restrictions stay null and applying to mixed categories retains selection', async ({page}) => {
  const state = await setupScopes(page);
  state.rules[0].natureIds=null;
  state.rules[0].clauses[0].natureIds=null;
  Object.assign(state.rules[1], {scorerSelection:'criteria',scorerCriteria:{...blank,workGroupIds:['g2']}});
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await editRule(page, 'Department A');
  await saveCategory(page).click();
  await expect.poll(() => state.reads).toBe(2);
  expect(state.writes[0].body).toMatchObject({scopeVersion:2,scorerSelection:'conditions',natureIds:null,
    clauses:[{scopeType:'all_people',natureIds:null}]});
  await editRule(page, 'Department A');
  await row(page,'Department A').click();
  await row(page,'Press').click();
  await page.getByRole('button',{name:ui.applyToSelectedScorerCategories,exact:true}).click();
  await expect.poll(() => state.reads).toBe(3);
  expect(state.writes[1].body.rules).toEqual(expect.arrayContaining([
    expect.objectContaining({scopeVersion:2,scorerSelection:'conditions',natureIds:null,allowSelfAssessment:false}),
    expect.objectContaining({scopeVersion:2,scorerSelection:'criteria',scorerCriteria:{...blank,workGroupIds:['g2']},allowSelfAssessment:true})
  ]));
});

test('specified scope uses a reversible multi-select dialog and keeps offscreen choices', async ({ page }, testInfo) => {
  const state = await setupScopes(page);
  state.extraCandidates.workGroups = Array.from({ length:42 }, (_, index) => ({
    id:'g'+index, name:'Group '+index, departmentId:'d1'
  }));
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  const editor = page.locator('.scope-fields').first();
  const specified = modeButton(editor, 'workGroupIds', scopeText.specified);
  const dialog = page.getByRole('dialog');
  const first = 'Group 0 Department A';
  const last = 'Group 41 Department A';
  await specified.click();
  await expect(dialog).toHaveAccessibleName(scopeText.workGroup);
  await dialog.getByRole('button', {name:first, exact:true}).click();
  await dialog.getByRole('button', {name:picker.cancelSelection, exact:true}).click();
  await expect(modeButton(editor, 'workGroupIds', scopeText.any)).toHaveAttribute('aria-pressed','true');
  await expect(editor.locator('.scope-summary')).toHaveCount(0);
  await specified.click();
  await dialog.getByRole('button', {name:first, exact:true}).click();
  await dialog.getByRole('textbox').fill('Group 41');
  await expect(dialog.locator('.dictionary-option')).toHaveCount(1);
  await confirmDimension(page, [last]);
  const summary = modeButton(editor, 'workGroupIds', controls.selectedItems(2));
  await summary.click();
  await expect(dialog.getByRole('button', {name:first, exact:true})).toHaveAttribute('aria-pressed','true');
  const lastOption = dialog.getByRole('button', {name:last, exact:true});
  await expect(lastOption).toHaveAttribute('aria-pressed','true');
  await dialog.locator('.dialog-body').evaluate(node => { node.scrollTop = node.scrollHeight; });
  await expect(lastOption).toBeInViewport({ratio:1});
  await expect(dialog.getByRole('button', { name:controls.confirmSelection })).toBeInViewport({ratio:1});
  await expect(dialog.locator('.dialog-body')).toHaveJSProperty('scrollLeft', 0);
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('picker-bottom.png')});
  await lastOption.click();
  await page.keyboard.press('Escape');
  await expect(summary).toBeVisible();
  await addClause(page);
  const target = page.locator('.scope-fields').nth(1);
  await modeButton(target, 'natureIds', scopeText.same).click();
  await modeButton(target, 'natureIds', scopeText.specified).click();
  await dialog.getByRole('button',{name:'Nature A',exact:true}).click();
  await dialog.getByRole('button',{name:picker.close,exact:true}).click();
  await expect(modeButton(target, 'natureIds', scopeText.same)).toHaveAttribute('aria-pressed','true');
  await addTemplate(page);
  await saveCategory(page).click();
  await expect.poll(() => state.reads).toBe(2);
  expect(state.writes[0].body).toMatchObject({
    scorerCriteria:{...blank, workGroupIds:['g0','g41']},
    clauses:[{targetCriteria:{...blank, natureIds:'same'}}]
  });
});

test('long category and clause lists scroll independently and keep final actions usable', async ({ page }, testInfo) => {
  const state = await setupScopes(page);
  state.rules=Array.from({length:25},(_,index)=>rule('r'+index,'Category '+index));
  state.rules.at(-1).clauses=Array.from({length:18},(_,i)=>({
    ...clause(),templateConfigs:[config('t'+i,'Form '+i)]
  }));
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  async function lastAction(selector, label) {
    const list = page.locator(selector);
    await expect(list).toBeVisible();
    await list.scrollIntoViewIfNeeded();
    const region = await list.evaluate(node => {
      const before = window.scrollY;
      node.scrollTop = node.scrollHeight;
      return { inner: node.clientHeight, outer: window.innerHeight, scroll: node.scrollTop, moved: window.scrollY !== before };
    });
    expect(region.scroll).toBeGreaterThan(0);
    expect(region.inner).toBeLessThan(region.outer / 2);
    expect(region.moved).toBe(false);
    const item = list.locator('article').filter({hasText:label});
    const action = item.getByRole('button',{name:ui.copy_e040ae3016,exact:true});
    await expect(action).toBeInViewport({ratio:1});
    expect(await item.evaluate(card => card.scrollHeight <= card.clientHeight + 1 && card.scrollWidth <= card.clientWidth + 1)).toBe(true);
    await list.screenshot({path:testInfo.outputPath(selector.slice(1)+'.png')});
    await action.click();
  }
  await lastAction('.category-list', 'Category 24');
  await lastAction('.target-list', 'Form 17');
  await expect(page.locator('.config-pane')).toContainText('Form 17');
  await page.getByRole('button',{name:ui.copy_6dd2900f2a,exact:true}).click();
  await expect(page.locator('.target-list > article')).toHaveCount(18);
  expect(state.writes).toHaveLength(0);
});

test('compact choices use the same fill and visible keyboard focus in forms and dialogs', async ({page}, info) => {
  await setupScopes(page);
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  const scope = page.locator('.scope-fields').first();
  const any = modeButton(scope,'natureIds',scopeText.any);
  const specified = modeButton(scope,'natureIds',scopeText.specified);
  async function assertChoice(choice) {
    await expect(choice).toHaveAttribute('aria-pressed','true');
    const style=await choice.evaluate(el=>{
      const css=getComputedStyle(el);
      return {color:css.color, border:css.borderTopColor, background:css.backgroundImage, shadow:css.boxShadow, weight:Number(css.fontWeight)};
    });
    expect(style.border).toBe('rgba(0, 0, 0, 0)');
    expect(style.background).toContain('linear-gradient');
    expect(style.shadow).toContain('inset');
    expect(style.color).toBe('rgb(29, 78, 216)');
    expect(style.weight).toBeGreaterThanOrEqual(700);
  }
  await assertChoice(any);
  await any.focus();
  await page.keyboard.press('Tab');
  await expect(specified).toBeFocused();
  expect(await specified.evaluate(node=>getComputedStyle(node).outlineStyle)).toBe('solid');
  await page.keyboard.press('Space');
  const dialog=page.getByRole('dialog');
  const selected=dialog.locator('.dictionary-option').first();
  await selected.click();
  await expect(selected).toHaveAttribute('aria-pressed','true');
  await assertChoice(selected);
  await dialog.getByRole('button',{name:controls.confirmSelection,exact:true}).click();
  await assertChoice(specified);
  await addClause(page);
  const same=modeButton(page.locator('.scope-fields').nth(1),'natureIds',scopeText.same);
  await same.click();
  await assertChoice(same);
  await addTemplate(page);
  await assertChoice(page.locator('.template-mode [aria-pressed="true"]'));
  await scope.screenshot({path:info.outputPath('compact-choice.png'),scale:'css'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('work groups keep their own title and can be searched and filtered by permitted department',async({page},info)=>{
  const state=await setupScopes(page);
  state.extraCandidates.workGroups[1].name='Media';
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  const editor=page.locator('.scope-fields').first();
  const dialog=page.getByRole('dialog');
  const groups=dialog.locator('.dictionary-option');
  const department=dialog.getByRole('combobox',{name:picker.department,exact:true});
  await modeButton(editor,'workGroupIds',scopeText.specified).click();
  await expect(groups).toHaveCount(2);
  await expect(groups.first().locator('strong')).toHaveText('Media');
  await expect(groups.first().locator('.chip-blue')).toHaveText('Department A');
  await department.selectOption('d1');
  await expect(groups).toHaveCount(1);
  await groups.first().click();
  await department.selectOption('d2');
  await expect(groups.first()).toHaveAttribute('aria-pressed','false');
  await dialog.getByRole('textbox').fill('Department A');
  await expect(groups).toHaveCount(0);
  await department.selectOption('');
  await expect(groups.first()).toHaveAttribute('aria-pressed','true');
  await dialog.screenshot({path:info.outputPath('workgroup-filter.png'),scale:'css'});
  await confirmDimension(page,[]);
  await expect(editor.locator('.work-group-label strong')).toHaveText('Media');
  await expect(editor.locator('.work-group-label .chip-blue')).toHaveText('Department A');
  await addClause(page);
  const target=page.locator('.scope-fields').nth(1);
  await modeButton(target,'departmentIds',scopeText.specified).click();
  await expect(department).toHaveCount(0);
  await confirmDimension(page,['Department B']);
  await modeButton(target,'workGroupIds',scopeText.specified).click();
  await expect(department.locator('option')).toHaveCount(2);
  await expect(groups).toHaveCount(1);
  await expect(groups.first().locator('.chip-blue')).toHaveText('Department B');
  await groups.first().click();
  await confirmDimension(page,[]);
  await addTemplate(page);
  await saveCategory(page).click();
  await expect.poll(()=>state.reads).toBe(2);
  expect(state.writes[0].body.scorerCriteria.workGroupIds).toEqual(['g1']);
  expect(state.writes[0].body.clauses[0].targetCriteria.workGroupIds).toEqual(['g2']);
  await expect(page.locator('article[role=checkbox] .work-group-label strong')).toHaveText(['Media','Media']);
});

test('role tags are per assignment and department search does not rely on the combined label',async({page},info)=>{
  const state=await setupScopes(page);
  state.extraCandidates.assignments=state.extraCandidates.assignments.map((item,index)=>({
    ...item, assignmentLabel:'Legacy', workGroup:'Studio '+index, roleName:item.identity
  }));
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await page.getByLabel(extension.scorerScope,{exact:true}).selectOption('assignments');
  await page.getByRole('button',{name:extension.chooseScorers,exact:true}).click();
  const dialog=page.getByRole('dialog');
  const rows=dialog.locator('.personnel-option');
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator('.assignment-tags .chip')).toHaveText(['Nature A','Office','Studio 0','Member']);
  await expect(rows.last().locator('.assignment-tags .chip')).toHaveText(['Nature A','Team','Studio 1','Member']);
  await dialog.screenshot({path:info.outputPath('role-tags.png'),scale:'css'});
  await dialog.getByRole('textbox').fill('Office');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().locator('.chip-green')).toHaveText('Studio 0');
  await expect(rows.first().locator('.chip-blue')).toHaveText('Office');
  await expect(rows.first().locator('.chip-sky')).toHaveText('Member');
  await expect(rows.first().locator('.chip-orange')).toHaveText('Nature A');
});

test('same-name work groups remain distinct across departments and reset without clearing selections', async ({page}) => {
  const state = await setupScopes(page);
  for (const assignment of state.extraCandidates.assignments) assignment.workGroup = 'Studio';
  await page.goto('/web/admin?subApp=scoring&tab=rules');
  await page.getByLabel(extension.scorerScope, {exact:true}).selectOption('assignments');
  await page.getByRole('button', {name:extension.chooseScorers, exact:true}).click();
  const dialog = page.getByRole('dialog');
  const rows = dialog.locator('.personnel-option');
  const groups = dialog.getByRole('combobox', {name:picker.workGroup, exact:true});
  const departments = dialog.getByRole('combobox', {name:picker.department, exact:true});
  await expect(groups.locator('optgroup option')).toHaveText(['Studio', 'Studio']);
  const office = groups.locator('optgroup[label="Office"] option');
  await groups.selectOption(await office.getAttribute('value'));
  await expect(rows).toHaveCount(1);
  await expect(rows.locator('.chip-blue')).toHaveText('Office');
  await rows.click();
  await departments.selectOption('Team');
  await expect(groups).toHaveValue('');
  await expect(groups.locator('optgroup')).toHaveCount(1);
  await expect(groups.locator('optgroup')).toHaveAttribute('label', 'Team');
  await expect(rows.locator('.chip-blue')).toHaveText('Team');
  await expect(rows).toHaveAttribute('aria-pressed', 'false');
  await departments.selectOption('Office');
  await expect(rows).toHaveAttribute('aria-pressed', 'true');
});

test('object filters match intersecting scalar and list IDs and treat empty filters as unrestricted',()=>{
  const definitions=[{key:'departmentId',options:[{id:'a'},{id:'b'}]},{key:'roles',options:[{id:'1'},{id:'2'}]}];
  const rows=[{departmentId:'a',roles:[1,2]},{departmentId:'a',roles:[2]},{departmentId:'b',roles:[1]}];
  const filter=(a,b)=>rows.filter(item=>matchesFilters(item,activeFilters(definitions,new Map([['departmentId',a],['roles',b]]))));
  expect(filter('a','1')).toEqual([rows[0]]);
  expect(filter('','1')).toEqual([rows[0],rows[2]]);
  expect(filter('b','2')).toEqual([]);
  expect(filter('','')).toEqual(rows);
});
