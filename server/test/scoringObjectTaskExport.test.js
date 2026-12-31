'use strict';
// 独立任务导出复核：只替换库连接、已登录身份和授权存储，调用原路由、原模型、实际授权算法与工作簿。
const assert = require('node:assert/strict');
const {test, beforeEach} = require('node:test');
const Excel = require('exceljs');
const org = 'unit-org';
const act = 'unit-activity';
const actor = { active:true, role:'user', organizationId:org, personId:'reviewer', unifiedAuthorization:true,
  assignment:{id:'review-job', active:true,personId:'reviewer',organizationId:org,natureId:'staff',departmentId:'d1',identityCategoryId:'i1',workGroupId:'wu1'} };
const role = (scope={kind:'organization'}, caps=['scoring.tasks.read','scoring.tasks.export'],effect='allow')=>({name:'模拟权限',policy:{
  id:'grant-'+effect,organizationId:org,effect,enabled:true,fields:null,subjects:[{kind:'assignments',ids:[actor.assignment.id]}],
  capabilities:caps,scopes:[scope],startsAt:null,endsAt:null
}});
const member = (id,name,props={})=>({id, assignment_id:id,person_id:'p-'+id,name,assignment_kind:'staff',student_id:'PRIVATE-SID-'+id,
  department_id:'d1',identity_id:'i1',work_group_id:'wu1',status:'active',organization_id:org,...props});
const obj = (id,name,group='',props={})=>({id,name,group_name:group,description:'PRIVATE-DESC-'+id,source_type:'custom',source_id:'',...props});
const repeat = (n,fn)=>Array.from({length:n},(_,i)=>fn(i+1));
let db, access, revision, reads, issues, calls;
function createFixture(){
  const people = [member('j1','甲'),member('j2','乙',{assignment_kind:'liaison',department_id:'d2',work_group_id:'wu2'})];
  return {
    score_activities:[{id:act,name:'模拟活动',org_id:org,target_kind:'object'}],
    departments:[{id:'d1',name:'部门一'},{id:'d2',name:'部门二'}],identities:[{id:'i1',name:'测试成员'}],
    work_groups:[{id:'wu1',name:'小组'},{id:'wu2',name:'小组'}],identity_nature_links:[],identity_nature_states:[],
    membership_assignments:people,
    rate_target_rules:[{id:'r1',is_active:1,activity_id:act,scorer_selection:'assignments',scorer_assignment_ids:['j1','j2'],allow_self_assessment:0}],
    rate_rule_clauses:[{id:'c1',rule_id:'r1',scope_type:'all_objects',require_all_complete:0}],
    clause_template_configs:[{clause_id:'c1',template_id:'t1',weight:1,sort_order:1}],
    score_question_templates:[],score_activity_unknown_ratio_policies:[],result_publications:[],
    score_records:[], score_answers:[], score_objective_values:[],
    score_activity_objects:[obj('o1','同名','第一组'),obj('o2','同名','第二组'),obj('o3','独立对象')]
  };
}
beforeEach(()=>{db=createFixture();access=[role()];revision=()=>8;reads=0;issues=[];calls=[]});
function replace(name,exports){
  const id=require.resolve('../src/'+name);
  require.cache[id]={id,filename:id,loaded:true,exports};
}
const pool={async withTransaction(fn){return fn(pool)},async query(sql,args){
  try {
    assert.match(sql,/^\s*SELECT/i);
    const table=/\bFROM\s+([a-z_]+)/i.exec(sql)[1];
    if (table==='system_config') return [[{id:'default',timezone:8}]];
    if (table==='cache_domain_versions') {
      assert.deepEqual(args,[org]);
      assert.match(sql,/org_id IN \('\*',\?\) AND domain IN \('scoring','directory'\)/);
      return [[{org_id:org,version:db.inputRevision?.() || '1'}]];
    }
    if (table==='information_schema' && sql.includes('information_schema.TRIGGERS')) return [[]];
    assert.ok(Object.hasOwn(db,table),'模拟数据缺表 '+table);
    assert.ok(args.includes(org),'缺少组织参数 '+sql);
    assert.match(sql,/\borg_id\s*=\s*\?/);
    calls.push(table);
    let rows=db[table];
    if (table === 'membership_assignments' && sql.includes('d.name AS department')) {
      rows = rows.map(row => ({
        ...row,
        department: db.departments.find(d => d.id === row.department_id)?.name,
        identity: db.identities.find(i => i.id === row.identity_id)?.name,
        work_group: db.work_groups.find(g => g.id === row.work_group_id)?.name
      }));
    }
    if(table==='score_activities') rows=rows.filter(r=>(args.length===1||args.includes(r.id))&&args.includes(r.org_id));
    if (table==='rate_target_rules') {
      if (sql.includes('is_active=1')) rows=rows.filter(r=>r.is_active);
      if (sql.includes('activity_id=?')) rows=rows.filter(r=>args.includes(r.activity_id));
    }
    if(table==='rate_rule_clauses') rows=rows.filter(r=>args.includes(r.rule_id));
    if(table==='clause_template_configs') rows=rows.filter(r=>args.includes(r.clause_id));
    if(table==='score_records' && sql.includes('STRAIGHT_JOIN score_records sr')){
      const [organization,activity,target]=args;
      const branch=[organization,activity,target];
      assert.deepEqual(args,[...branch,...branch,...branch,organization,activity]);
      rows=rows.filter(r=>r.org_id===organization&&r.activity_id===activity
        &&[r.target_assignment_id,r.target_id,r.target_person_id].includes(target));
    }
    if(table==='departments'&&sql.includes('s.id IN')) rows=rows.filter(r=>args.at(-1).includes(r.id));
    return [rows];
  } catch(e){issues.push(e.message);throw e}
}};
replace('config/db',pool);
replace('utils/orgContext',{getCurrentOrgId:async()=>org});
replace('utils/logger',{logger:{error(){},warn(){},info(){},debug(){}}});
replace('core/models/authorizationIdentity',{loadActor:async()=>actor});
replace('core/models/authorization',{read:async()=>({mode:'enforced',rules:access,revision:revision(++reads),disabledBasic:new Set()})});
replace('core/services/adminRequestContext',{resolveRequestAdmin:async req=>req.admin});
replace('modules/scoring/utils/sharedCache',{versionedKey:async key=>key+':uncached:test',get:async()=>null,set:async()=>{}});
const activityRouter = require('../src/modules/scoring/routes/activities');
const router = require('../src/modules/scoring/routes/scoring');
const resultRouter = require('../src/modules/scoring/routes/results');
const {canonicalizeCalculationSnapshot}=require('../src/modules/scoring/utils/calculationSnapshotSchema');
const {validateCalculationSnapshot}=require('../src/modules/scoring/utils/scoreCalc');
function submit(person,target,options={}){
  const object=db.score_activities[0].target_kind==='object';
  const id='rec-'+person.id+'-'+target.id;
  const personRef=row=>({assignmentId:row.id,participantId:row.id,subjectKey:'assignment:'+row.id,personId:row.person_id,context:{
    name:row.name,assignmentId:row.id,organizationId:org,studentId:row.student_id,personId:row.person_id,departmentId:row.department_id,
    identityCategoryId:row.identity_id,assignmentNature:row.assignment_kind,workGroupId:row.work_group_id}});
  const scorer=personRef(person);
  const targetRef=object?{participantId:target.id,subjectKey:'object:'+target.id,
    context:{targetKind:'object',objectId:target.id,name:target.name,groupName:target.group_name,sourceType:'custom'}}:personRef(target);
  const snapshot=canonicalizeCalculationSnapshot({version:object?4:2,activityId:act,templateConfigSignature:'mock-config',scorer,target:targetRef,
    rule:{id:'r1',scorerDepartmentId:person.department_id,scorerIdentityCategoryId:person.identity_id,
      ...(object?{scorerSelection:'assignments',scorerAssignmentIds:['j1','j2']}:{}),...options.rule},
    clause:{id:'c1',scopeType:db.rate_rule_clauses[0].scope_type,requiredTargets:[],...options.clause},
    templates:[{templateId:'t1',weight:db.clause_template_configs.find(cfg=>cfg.clause_id===(options.clause?.id||'c1')).weight,
      questions:[{id:'q',question:'模拟',minValue:0,maxValue:100,stepValue:1}]}]});
  const record={id,activity_id:act,org_id:org,rule_id:snapshot.rule.id,scorer_assignment_id:person.id,scorer_person_id:person.person_id,
    scorer_subject_key:scorer.subjectKey,target_subject_key:targetRef.subjectKey,target_id:target.id,target_assignment_id:object?null:target.id,
    target_person_id:object?null:target.person_id,scorer_context_snapshot:scorer.context,target_context_snapshot:targetRef.context,
    template_config_signature:'mock-config',calculation_context_snapshot:snapshot,revision_number:1};
  assert.equal(validateCalculationSnapshot(record,act).ok,true);
  db.score_records.push(record);
  return record;
}
async function invoke(endpoint,body={},opts={}){
  const route=(['getScoreResults','exportScoreResults'].includes(endpoint)?resultRouter:endpoint==='listAccessibleScoreActivities'?activityRouter:router).stack.find(x=>x.route?.path==='/'+endpoint);
  const handler=route.route.stack.at(-1).handle;
  let data;
  const res={status(){return res},json(value){data=value;return value}};
  const req={body:{activityId:act,...body},authSession:{id:'review-session'},authAccount:{id:'review-account',personId:actor.personId},
    authContext:{...actor,contextId:'review-context'}, unifiedAuthorization:{reference:{organizationId:org}},...opts};
  await handler(req,res);
  assert.deepEqual(issues,[]);
  assert.ok(data);
  return data;
}
const read=(args,opts)=>invoke('getScorerTaskStatus',args,opts);
const exportRaw=(args,opts)=>invoke('exportScorerTaskStatus',{reportType:'detail',format:'excel',...args},opts);
async function sheet(args,opts){
  const data=await exportRaw(args,opts);
  assert.equal(data.status,'success',data.message);
  assert.equal(data.extension,'xlsx');
  const wb=new Excel.Workbook();
  await wb.xlsx.load(Buffer.from(data.fileContent,'base64'));
  assert.equal(wb.worksheets.length,1);
  const values=wb.worksheets[0].getSheetValues().slice(1).map(row=>Array.from(row).slice(1));
  assert.doesNotMatch(JSON.stringify(values),/学号|PRIVATE-|studentId|targetSourceId|objectId|assignmentId/);
  return values;
}
test('重复同名但编号不同的对象不合并，提交只消除对应的一项，按岗位返回',async()=>{
  submit(db.membership_assignments[0],db.score_activity_objects[0]);
  const data=await read();
  assert.equal(data.status,'success');
  assert.doesNotMatch(JSON.stringify(data),/PRIVATE-|studentId/i);
  assert.deepEqual(data.scorers.map(x=>[x.scorerKey,x.expectedCount,x.submittedCount,x.pendingCount]),[['j2',3,0,3],['j1',3,1,2]]);
  const [headers,...detail]=await sheet();
  assert.equal(detail.length,5);
  assert.match(headers.join(' '),/对象/);
  assert.match(headers.join(' '),/分组/);
  assert.deepEqual(detail.filter(row=>row[0]==='甲').map(row=>[row[4],row[5]||'']).sort(),[['同名','第二组'],['独立对象','']].sort());
  const summary=await sheet({reportType:'summary',format:'csv'});
  assert.equal(summary.length,3);
  assert.deepEqual(summary[0].slice(4,7), ['应评对象数','已评对象数','未评对象数']);
  assert.deepEqual(summary.slice(1).map(row=>row.slice(4,7)),[['3','0','3'],['3','1','2']]);
  const numeric = await sheet({ reportType: 'summary', format: 'excel', exportEncoding: 'xlsx-numeric' });
  assert.deepEqual(numeric.slice(1).map(row => row.slice(4)), [[3,0,3,0],[3,1,2,33.33]]);
  for (const reportType of ['summary', 'detail']) {
    const csv = await exportRaw({ reportType, format: 'csv', exportEncoding: 'csv-utf8-bom' });
    assert.equal(csv.status, 'success');
    assert.equal(csv.extension, 'csv');
    assert(csv.fileContent.startsWith('\uFEFF'));
    assert.doesNotMatch(csv.fileContent, /学号|PRIVATE-|studentId|targetSourceId|objectId|assignmentId/);
    assert.equal(csv.fileContent.split('\r\n').length, reportType === 'summary' ? 3 : 6);
  }
});
test('按指定对象和空组匹配，已停用规则、已失效来源和无模板条款不生成待评',async()=>{
  db.score_activity_objects.push(obj('o4','已失效','',{source_type:'hr.departments',source_id:'PRIVATE-MISSING'}));
  db.score_activity_objects.push(obj('o5','有效来源','',{source_type:'hr.departments',source_id:'d1'}));
  db.rate_rule_clauses[0].scope_type='object_groups';
  db.rate_rule_clauses[0].group_names='[""]';
  db.rate_rule_clauses.push({id:'c2',rule_id:'r1',scope_type:'specific_objects',object_ids:['o1']},
    {id:'c3',rule_id:'r1',scope_type:'all_objects'},{id:'c4',rule_id:'r2',scope_type:'all_objects'});
  db.rate_target_rules.push({...db.rate_target_rules[0],id:'r2',is_active:0});
  for(const clause_id of ['c2','c4']) db.clause_template_configs.push({...db.clause_template_configs[0],clause_id});
  const values=await sheet({filters:{keyword:'甲'}});
  assert.deepEqual(values.slice(1).map(row=>row[4]).sort(),['独立对象','同名','有效来源'].sort());
});
test('无目标时不得将人员加入对象目录',async()=>{
  db.score_activity_objects=[];
  assert.equal((await read()).scorers.length,0);
  assert.equal((await sheet()).length,1);
});
test('任务授权仅限指定岗位，分组同名时加部门，不得按学号检索',async()=>{
  access=[role({kind:'records',ids:['j2']})];
  assert.deepEqual((await read()).scorers.map(x=>x.scorerKey),['j2']);
  assert.equal((await read({filters:{keyword:'PRIVATE-SID'}})).scorers.length,0);
  assert.equal((await read({filters:{department:'部门一',workGroup:'小组'}})).scorers.length,0);
  const rows=(await sheet({filters:{department:'部门二',identity:'测试成员',workGroup:'小组'}})).slice(1);
  assert.deepEqual(rows.map(row=>row[0]),['乙','乙','乙']);
  const csv = await exportRaw({ format: 'csv', exportEncoding: 'csv-utf8-bom' });
  assert.equal(csv.extension, 'csv');
  assert.deepEqual(csv.fileContent.split('\r\n').slice(1).map(row => row.split(',')[0]), ['乙', '乙', '乙']);
});
test('按岗位性质授权和按岗位性质禁止都按该岗位生效',async()=>{
  const scope={kind:'assignmentScope',dimensions:{natureId:['liaison']}};
  access=[role(scope)];
  assert.deepEqual((await read()).scorers.map(x=>x.scorerKey),['j2']);
  assert.deepEqual((await sheet({reportType:'summary'})).slice(1).map(row=>row[0]),['乙']);
  access=[role(),role(scope,undefined,'deny')];
  assert.deepEqual((await read()).scorers.map(x=>x.scorerKey),['j1']);
  assert.deepEqual((await sheet({reportType:'summary'})).slice(1).map(row=>row[0]),['甲']);
});
test('只有结果导出、只有任务读取、没有授权、响应前撤权，均不得提供任务文件',async()=>{
  for(const grant of [[role(undefined,['scoring.results.export'])],[role(undefined,['scoring.tasks.read'])],[]]){
    access=grant;
    assert.equal((await exportRaw()).status,'forbidden');
    const csv = await exportRaw({ format: 'csv', exportEncoding: 'csv-utf8-bom' });
    assert.equal(csv.status, 'forbidden');
    assert.equal(csv.fileContent, undefined);
  }
  // 首次读取后真正撤掉授权。只增加版本号并不代表失权。
  access=[role()];reads=0;revision=x=>{if(x===1)access=[];return x};
  const denied=await exportRaw();
  assert.equal(denied.status,'forbidden');
  assert.equal(denied.fileContent,undefined);
});
test('导出期间版本变化但权限仍有效，提示重新导出且不发送旧文件',async()=>{
  revision=x=>x;
  assert.deepEqual(await exportRaw(),{status:'results_changed'});
  assert.equal(reads,2);
});
test('只改计算输入也不能导出旧结果，授权版本保持不变',async()=>{
  let inputReads=0;
  db.inputRevision=()=>String(++inputReads);
  assert.deepEqual(await exportRaw(),{status:'results_changed'});
  assert.equal(inputReads,2);
});
test('每页 50 人，覆盖两页与尾页，导出覆盖全部未完成人员和对象',async()=>{
  db.membership_assignments=repeat(101,i=>member('j'+i,'同名'));
  db.rate_target_rules[0].scorer_assignment_ids=db.membership_assignments.map(x=>x.id);
  const pages=await Promise.all([0,50,100,150].map(offset=>read({offset})));
  assert.deepEqual(pages.map(p=>p.pagination.returnedCount),[50,50,1,0]);
  assert.deepEqual(pages.map(p=>p.pagination.hasMore),[true,true,false,false]);
  assert.equal(new Set(pages.flatMap(p=>p.scorers.map(x=>x.scorerKey))).size,101);
  assert.equal((await sheet({reportType:'summary'})).length,102);
  assert.equal((await sheet()).length,304);
});
test('保留旧活动、同一自然人多岗位禁止自评、未提交及单人已完成回读',async()=>{
  delete db.score_activities[0].target_kind;
  db.membership_assignments.push(member('j3','甲',{person_id:'p-j1'}));
  db.rate_rule_clauses[0].scope_type='all_people';
  db.rate_target_rules[0].scorer_assignment_ids=['j1'];
  assert.equal((await read()).scorers[0].expectedCount,1);
  const [headers,only]=await sheet({}, {unifiedAuthorization:null,admin:{id:'legacy'}});
  assert.equal(only[4],'乙');
  assert.equal(headers.length,8);
  submit(db.membership_assignments[0],db.membership_assignments[1]);
  assert.equal((await read()).scorers.length,0);
  assert.equal((await read({scorerKey:'j1'})).scorers[0].submittedCount,1);
  assert.equal((await exportRaw({}, {unifiedAuthorization:null,admin:null})).status,'forbidden');
});
test('禁止跨组织读取，即使请求中携带其他组织字段',async()=>{
  db.score_activities[0].org_id='org-elsewhere';
  assert.equal((await read({orgId:'org-elsewhere'})).status,'activity_not_found');
  assert.equal((await exportRaw({orgId:'org-elsewhere'})).status,'activity_not_found');
  assert.equal(calls.includes('score_activity_objects'),false);
});
test('活动可见性约束任务读取和导出',async()=>{
  db.score_activities[0].visibility_json={mode:'specified',assignmentIds:[]};
  assert.equal((await read()).status,'forbidden');
  assert.equal((await exportRaw()).status,'forbidden');
  db.score_activities[0].visibility_json.assignmentIds.push(actor.assignment.id);
  assert.equal((await read()).scorers.length,2);
  assert.equal((await sheet()).length,7);
});
test('结果页、任务页、明细导出应一致，包含按性质授权、空分组和失效对象',async()=>{
  submit(db.membership_assignments[0],db.score_activity_objects[0]);
  access=[role({kind:'assignmentScope',dimensions:{natureId:['staff']}})];
  db.score_activity_objects.push(obj('o4','停用对象','',{source_type:'hr.departments',source_id:'missing'}));
  const completion=await invoke('getScoreResults',{dataType:'completion'});
  assert.equal(completion.status,'success',completion.message);
  const counts=x=>[x.scorerKey,x.expectedCount,x.submittedCount,x.pendingCount];
  assert.deepEqual(completion.scorerCompletionRows.map(counts),[['j1',3,1,2]]);
  assert.deepEqual((await read()).scorers.map(counts),completion.scorerCompletionRows.map(counts));
  const pairs=await invoke('getScoreResults',{dataType:'scorerTargets',scorerKey:'j1'});
  assert.equal(pairs.status,'success',pairs.message);
  const targets=pairs.scorerTargetRows.filter(row=>row.status==='pending').map(row=>[row.targetName,row.targetGroupName]);
  assert.deepEqual(targets.sort(),(await sheet()).slice(1).map(row=>[row[4],row[5]||'']).sort());
  assert.equal((await invoke('getScoreResults',{dataType:'scorerTargets',scorerKey:'j2'})).status,'forbidden');
});
test('来源失效后不再要求补评，概览、名单和导出保留原答卷与成绩',async()=>{
  access=[role(undefined,['scoring.tasks.read','scoring.results.read','scoring.results.export'])];
  for(const target of db.score_activity_objects){
    const rec=submit(db.membership_assignments[0],target);
    db.score_answers.push({record_id:rec.id,question_index:1,score:88,is_unknown:0});
  }
  const retired=obj('o4','停用对象','',{source_type:'hr.departments',source_id:'missing'});
  db.score_activity_objects.push(retired);
  for(const dataType of ['completion','overview','records','detail','calculation']){
    const result=await invoke('getScoreResults',{dataType});
    assert.equal(result.status,'success',dataType);
    assert.equal(result.stats.completedMembers,1,dataType);
  }
  const old=submit(db.membership_assignments[1],retired);
  db.score_answers.push({record_id:old.id,question_index:1,score:69,is_unknown:0});
  const overview=await invoke('getScoreResults',{dataType:'overview'});
  const historical=overview.overviewRows.find(row=>row.id===retired.id);
  assert.deepEqual([historical.finalScore,historical.recordCount,historical.expectedScorerCount,
    historical.submittedScorerCount,historical.pendingScorerCount],[69,1,0,0,0]);
  const records=await invoke('getScoreResults',{dataType:'targetRecords',targetId:retired.id});
  assert.deepEqual(records.targetRecordRows.map(row=>[row.scorerId,row.historicalOnly]),[['j2',true]]);
  const csv=await invoke('exportScoreResults',{reportType:'overview',format:'csv',exportEncoding:'csv-utf8-bom'});
  assert.equal(csv.status,'success',csv.message);
  const line=csv.fileContent.split(/\r?\n/).find(row=>row.startsWith('停用对象,'));
  assert.deepEqual(line.split(',').slice(-3),['0','0','0']);
});

test('原规则留下历史提交时，任务专用接口、完成进度和未完成对象列表应一致',async()=>{
  submit(db.membership_assignments[0],db.score_activity_objects[0],{rule:{id:'r-inactive'}});
  const completion=await invoke('getScoreResults',{dataType:'completion'});
  assert.equal(completion.status,'success',completion.message);
  const matched=completion.scorerCompletionRows.find(row=>row.scorerKey==='j1');
  const pairs=await invoke('getScoreResults',{dataType:'scorerTargets',scorerKey:'j1'});
  assert.equal(pairs.status,'success',pairs.message);
  const exported=await sheet({filters:{keyword:'甲'}});
  assert.equal(matched.pendingCount,2);
  assert.equal(matched.submittedCount,1);
  assert.equal(matched.pendingCount,exported.length-1);
  assert.equal(matched.pendingCount,pairs.scorerTargetRows.filter(row=>row.status==='pending').length);
  assert.equal(pairs.scorerTargetRows.find(row=>row.targetId==='o1').status,'submitted');
});
test('导出明细 50000 行另含表头，按展开后的行数提示超量，筛选后可以导出',async()=>{
  db.membership_assignments=repeat(100,i=>member('j'+i,'成员'+i));
  db.rate_target_rules[0].scorer_assignment_ids=db.membership_assignments.map(x=>x.id);
  db.score_activity_objects=repeat(500,i=>obj('o'+i,'对象'+i));
  const data=await exportRaw();
  assert.equal(data.status,'too_large',data.message);
  assert.equal(data.maxAllowed,49999);
  assert.equal(data.rowCount,50000);
  assert.equal((await sheet({filters:{keyword:'成员100'}})).length,501);
});


test('任务导出权限不授予查询，提交但不计分的对象仍从未评名单扣除',async()=>{
  const scorer = db.membership_assignments[0];
  const requiredTargets = db.score_activity_objects.map(row=>({participantId:row.id,subjectKey:'object:'+row.id}));
  db.rate_rule_clauses[0].require_all_complete=1;
  submit(scorer,db.score_activity_objects[0],{clause:{requireAllComplete:true,requiredTargets}});
  const pairs=await invoke('getScoreResults',{dataType:'scorerTargets',scorerKey:scorer.id});
  assert.equal(pairs.scorerTargetRows.find(row=>row.targetId==='o1').status,'inactive');
  access=[role({kind:'records',ids:[scorer.id]},['scoring.tasks.export'])];
  assert.equal((await read()).status,'forbidden');
  assert.deepEqual((await sheet({reportType:'summary'}))[1].slice(4),['3','1','2','33.33']);
  assert.equal((await sheet()).length,3);
});
test('本次所有对象都完成后，汇总与明细只剩表头，指定岗位仍可回读完成率',async()=>{
  db.rate_target_rules[0].scorer_assignment_ids=['j1'];
  for(const target of db.score_activity_objects) submit(db.membership_assignments[0],target);
  assert.equal((await read({scorerKey:'j1'})).scorers[0].completionRate,100);
  assert.equal((await read()).scorers.length,0);
  assert.equal((await sheet({reportType:'summary'})).length,1);
  assert.equal((await sheet()).length,1);
});


test('已过期的任务导出资格不会因另有成绩导出资格生效',async()=>{
  const expires=Date.parse('2027-03-01T00:00:00.000Z');
  const timed=role();
  timed.policy.endsAt=new Date(expires).toISOString();
  const results=role(undefined,['scoring.results.export']);
  results.policy.id='other';
  access=[timed,results];
  const dateNow=Date.now;
  try {
    Date.now=()=>reads<2?expires-1000:expires+1000;
    assert.equal((await exportRaw()).status,'forbidden');
  } finally {Date.now=dateNow}
});
test('人员活动的停用规则不再安排任务',async()=>{
  delete db.score_activities[0].target_kind;
  db.rate_rule_clauses[0].scope_type='all_people';
  db.rate_target_rules[0].is_active=0;
  assert.equal((await read()).scorers.length,0);
});

test('导出期间授权范围缩小，即使仍有其他岗位的任务导出权限也拒绝发送', async () => {
  const expires = Date.parse('2027-03-01T00:00:00.000Z');
  const timed = role({kind:'records',ids:['j1']});
  timed.policy.endsAt = new Date(expires).toISOString();
  const other = role({kind:'records',ids:['j2']});
  other.policy.id = 'other';
  access = [timed, other];
  const now = Date.now;
  try {
    Date.now = () => reads < 2 ? expires - 1000 : expires + 1000;
    const response = await exportRaw();
    assert.equal(response.status, 'forbidden');
    assert(!response.fileContent);
  } finally { Date.now = now; }
});

test('首页和管理端查询评分活动时只锁定一次身份，读取时区复用当前事务连接', async t => {
  const connection = { query: pool.query };
  t.mock.method(pool, 'withTransaction', callback => callback(connection));
  const borrow = t.mock.method(pool, 'query', () => assert.fail('事务内不能再占用第二条连接'));
  const loadActor = t.mock.method(require('../src/core/models/authorizationIdentity'), 'loadActor');
  access = [role(undefined, ['scoring.activities.read', 'scoring.tasks.read', 'scoring.results.read'])];
  for (const purpose of ['', 'results', 'activities', 'tasks', 'rules', 'templates', 'publications']) {
    const before = loadActor.mock.callCount();
    const result = await invoke('listAccessibleScoreActivities', { purpose });
    assert.equal(loadActor.mock.callCount(), before + 1, purpose);
    const [conn, reference, lock] = loadActor.mock.calls[before].arguments;
    assert.equal(conn, connection);
    assert.equal(reference.organizationId, org);
    assert.equal(lock, true);
    assert.equal(result.status, 'success');
    assert.deepEqual(result.list.map(row => row.id), [act]);
    if (!purpose || purpose === 'activities') assert.equal(result.list[0].isPaused, false);
    else assert.equal(result.list[0].activityStatus, 'open');
  }
  assert.equal(borrow.mock.callCount(), 0);
});

test('任务选择器按评分岗位授权并检查活动可见性，普通活动目录不受影响', async () => {
  db.score_activities.push(
    {id:'other', name:'other', org_id:org, target_kind:'person'},
    {id:'hidden', name:'hidden', org_id:org, target_kind:'object', visibility_json:{mode:'specified',assignmentIds:[]}},
    {id:'disabled', name:'disabled', org_id:org, target_kind:'object'},
    {id:'outside', name:'outside', org_id:'foreign', target_kind:'object'}
  );
  for (const key of ['other','hidden','disabled','outside']) {
    db.rate_target_rules.push({...db.rate_target_rules[0], id:key, activity_id:key, is_active:key==='disabled'?0:1,
      scorer_assignment_ids:key==='other'?['j1']:['j2']});
  }
  async function list() {
    const result=await invoke('listAccessibleScoreActivities',{activityId:undefined,purpose:'tasks'});
    assert.equal(result.status,'success',result.message);
    return result.list.map(row=>row.id);
  }
  access=[role({kind:'records',ids:['j2']})];
  assert.deepEqual(await list(),[act]);
  assert.equal(calls.filter(name=>name==='membership_assignments').length,1);
  assert.equal(calls.filter(name=>name==='rate_target_rules').length,1);
  access=[role(),role({kind:'assignmentScope',dimensions:{natureId:['liaison']}},undefined,'deny')];
  assert.deepEqual(await list(),[act,'other']);
  access=[role(undefined,['scoring.activities.read','scoring.tasks.export'])];
  assert.deepEqual(await list(),[]);
  assert.deepEqual((await invoke('listAccessibleScoreActivities',{})).list.map(row=>row.id),[act,'other','disabled']);
});

function setupPersonCompletion() {
  access = [role(undefined, ['scoring.tasks.read','scoring.tasks.export','scoring.results.read','scoring.results.export'])];
  db.score_activities[0].target_kind = 'person';
  db.identities.push({id:'i2',name:'学员'});
  Object.assign(db.membership_assignments[1], {identity_id:'i2',assignment_kind:'staff'});
  db.rate_target_rules = [1,2].map(n => ({id:'r'+n,is_active:1,activity_id:act,scorer_selection:'conditions',
    scorer_department_id:'d'+n,scorer_identity_id:'i1',allow_self_assessment:0}));
  db.rate_rule_clauses = [1,2].map(n => ({id:'c'+n,rule_id:'r'+n,scope_type:'identity_only',
    target_identity_id:'i2',require_all_complete:0}));
  db.clause_template_configs = [1,2].map(n => ({clause_id:'c'+n,template_id:'t1',weight:1,sort_order:1}));
}

async function completionSheet(filters = {}) {
  const data = await invoke('exportScoreResults', {reportType:'completion',format:'excel',exportEncoding:'xlsx-numeric',filters});
  assert.equal(data.status,'success',data.message);
  const wb = new Excel.Workbook();
  await wb.xlsx.load(Buffer.from(data.fileContent,'base64'));
  return wb.worksheets[0].getSheetValues().slice(2).map(row => row.slice(1));
}

test('调部门后同一任职对同一学员的提交仍算完成，筛选、展开和两份导出一致',async()=>{
  setupPersonCompletion();
  db.membership_assignments.push(member('j3','丙'),member('j4','丁',{department_id:'d2',work_group_id:'wu2'}));
  for (const cfg of db.clause_template_configs) cfg.weight = 0.5;
  const [scorer, target] = db.membership_assignments;
  for (const [index,n] of [[0,1],[2,1],[3,2]]) {
    const row = submit(db.membership_assignments[index],target,{rule:{id:'r'+n},clause:{id:'c'+n,targetIdentityCategoryId:'i2'}});
    db.score_answers.push({record_id:row.id,question_index:1,score:82,is_unknown:0});
  }
  const before = await invoke('getScoreResults',{dataType:'overview'});
  assert.equal(before.overviewRows[0].finalScore,82);
  Object.assign(scorer,{department_id:'d2',work_group_id:'wu2'});
  const completion = await invoke('getScoreResults',{dataType:'completion'});
  assert.equal(completion.stats.completedMembers,3);
  const filters = {department:'部门二'};
  const filtered = await invoke('getScoreResults',{dataType:'completion',filters});
  assert.equal(filtered.stats.completedMembers,2);
  assert.deepEqual(filtered.scorerCompletionRows.map(r=>r.completionRate),[100,100]);
  const details = await invoke('getScoreResults',{dataType:'scorerTargets',scorerKey:scorer.id});
  assert.deepEqual(details.scorerTargetRows.map(r=>[r.targetId,r.status]),[['j2','submitted']]);
  assert.deepEqual((await read()).scorers,[]);
  assert.deepEqual((await completionSheet(filters)).map(row=>row.slice(4)),[[1,1,0,100],[1,1,0,100]]);
  assert.equal((await sheet()).length,1);
  const after = await invoke('getScoreResults',{dataType:'overview'});
  assert.deepEqual(after.overviewRows,before.overviewRows);
  db.membership_assignments[0] = member('j5','甲',{person_id:scorer.person_id});
  const changed = await invoke('getScoreResults',{dataType:'completion'});
  assert.deepEqual(changed.scorerCompletionRows.filter(r=>r.pendingCount).map(r=>r.scorerKey),['j5']);
});

test('被评人已离任，历史成绩和答卷仍可查看，收评进度与导出只统计当前任务',async()=>{
  setupPersonCompletion();
  const [scorer,target] = db.membership_assignments;
  const row = submit(scorer,target,{clause:{targetIdentityCategoryId:'i2'}});
  db.score_answers.push({record_id:row.id,question_index:1,score:82,is_unknown:0});
  db.membership_assignments[1] = member('j3','丙',{identity_id:'i2'});
  const overview = await invoke('getScoreResults',{dataType:'overview'});
  const past = overview.overviewRows.find(r=>r.id===target.id);
  const current = overview.overviewRows.find(r=>r.id==='j3');
  assert.deepEqual([past.recordCount,past.finalScore],[1,82]);
  assert.deepEqual([past.expectedScorerCount,past.submittedScorerCount,past.pendingScorerCount],[0,0,0]);
  assert.deepEqual([current.expectedScorerCount,current.submittedScorerCount,current.pendingScorerCount],[1,0,1]);
  const details = await invoke('getScoreResults',{dataType:'targetRecords',targetId:target.id});
  assert.deepEqual(details.targetRecordRows.map(r=>[r.recordId,r.historicalOnly]),[[row.id,true]]);
  assert.equal(details.stats.expectedScorerCount,0);
  const csv = await invoke('exportScoreResults',{reportType:'overview',format:'csv',exportEncoding:'csv-utf8-bom'});
  assert.equal(csv.status,'success',csv.message);
  const find = name=>csv.fileContent.split(/\r?\n/).find(line=>line.startsWith(name+',')).split(',').slice(-3);
  assert.deepEqual(find('乙'),['0','0','0']);
  assert.deepEqual(find('丙'),['0','1','0']);
  assert.deepEqual((await completionSheet()).map(r=>r.slice(4)),[[1,0,1,0]]);
});

test('唯一评分人不再符合规则或离任，历史整组未完成的答卷不生成待评任务，也不恢复计分',async()=>{
  setupPersonCompletion();
  db.rate_target_rules.splice(1);
  db.rate_rule_clauses[0].require_all_complete = 1;
  db.membership_assignments.push(member('j3','丙',{identity_id:'i2'}));
  const [scorer, target] = db.membership_assignments;
  const requiredTargets = db.membership_assignments.slice(1).map(t=>({subjectKey:'assignment:'+t.id,assignmentId:t.id,
    participantId:t.id,personId:t.person_id,context:{name:t.name,identityCategoryId:t.identity_id,
      departmentId:t.department_id,workGroupId:t.work_group_id,assignmentNature:t.assignment_kind}}));
  const row = submit(scorer,target,{clause:{requireAllComplete:true,requiredTargets,targetIdentityCategoryId:'i2'}});
  db.score_answers.push({record_id:row.id,question_index:1,score:82,is_unknown:0});
  assert.equal((await invoke('getScoreResults',{dataType:'completion'})).scorerCompletionRows[0].pendingCount,1);
  assert.equal((await sheet()).length,2);
  db.rate_target_rules[0].is_active = 0;
  const disabled = await invoke('getScoreResults',{dataType:'overview'});
  assert.deepEqual(disabled.overviewRows.map(r=>[r.id,r.recordCount,r.expectedScorerCount,r.submittedScorerCount]),
    [[target.id,1,0,0]]);
  assert.deepEqual(await completionSheet(),[]);
  db.rate_target_rules[0].is_active = 1;
  for (const change of [()=>{scorer.department_id='d2'},()=>db.membership_assignments.shift()]) {
    change();
    const completion = await invoke('getScoreResults',{dataType:'completion'});
    assert.deepEqual(completion.scorerCompletionRows,[]);
    assert.equal(completion.stats.recordCount,1);
    assert.equal(completion.stats.scoredMembers,0);
    assert.deepEqual((await read()).scorers,[]);
    assert.deepEqual(await completionSheet(),[]);
    assert.equal((await sheet()).length,1);
    const details = await invoke('getScoreResults',{dataType:'scorerTargets',scorerKey:scorer.id});
    assert.deepEqual(details.scorerTargetRows.map(r=>[r.targetId,r.status,r.historicalOnly]),[['j2','inactive',true]]);
    const overview = await invoke('getScoreResults',{dataType:'overview'});
    assert.equal(overview.overviewRows.find(r=>r.id===target.id).finalScore,null);
  }
  access = [role({kind:'records',ids:['j2']})];
  assert.equal((await invoke('getScoreResults',{dataType:'scorerTargets',scorerKey:scorer.id})).status,'forbidden');
});

test('任务列表和 Excel 沿用相同的部门分组和排序，混合范围不漏人', async t => {
  setupPersonCompletion();
  const scope = require('../src/modules/scoring/utils/participantScope');
  const original = scope.matchesTarget;
  let checks = 0;
  t.mock.method(scope, 'matchesTarget', (...args) => { checks++; return original(...args); });
  db.membership_assignments = repeat(200, n => member('j'+n, 'member'+n, {
    department_id:'d'+(1 + (n-1)%20), work_group_id:'g'+(n%3)
  }));
  db.departments = repeat(20, n => ({ id:'d'+n, name:'dept'+n }));
  db.rate_target_rules = [{ id:'r1', is_active:1, activity_id:act, scorer_selection:'criteria', allow_self_assessment:0,
    scorer_criteria:{departmentIds:null, workGroupIds:null, identityIds:null, natureIds:null} }];
  db.rate_rule_clauses = [{id:'c1',rule_id:'r1',scope_type:'criteria',target_criteria:{
    departmentIds:'same',workGroupIds:null,identityIds:null,natureIds:null}}];
  const list = await read();
  assert.equal(list.status, 'success', list.message);
  assert.equal(list.stats.totalPendingScorers, 200);
  assert.ok(list.scorers.every(row => row.pendingCount === 9));
  const readChecks = checks;
  checks = 0;
  const detail = await sheet({ reportType:'detail' });
  assert.equal(detail.length, 1801);
  assert.equal(readChecks, 1800);
  assert.equal(checks, 1800);
  assert.deepEqual([...new Set(detail.slice(1).map(row => row[0]))].slice(0,50), list.scorers.map(row => row.scorerName));
  db.rate_rule_clauses.push({id:'c2',rule_id:'r1',scope_type:'criteria',target_criteria:{
    departmentIds:['d2'],workGroupIds:null,identityIds:null,natureIds:null}});
  checks = 0;
  const all = await read();
  assert.equal(all.stats.totalPendingScorers, 200);
  const fullChecks = checks;
  checks = 0;
  const unionSheet = await sheet({reportType:'detail'});
  assert.equal(unionSheet.length, 1 + 190 * 19 + 10 * 9);
  assert.ok(fullChecks > 0 && fullChecks <= 5600);
  assert.equal(checks, fullChecks);
  assert.deepEqual([...new Set(unionSheet.slice(1).map(row => row[0]))].slice(0,50), all.scorers.map(row => row.scorerName));
  const mixed = await read({ scorerKey:'j1' });
  assert.equal(mixed.scorers[0].pendingCount,19);
  const overlap = await read({ scorerKey:'j2' });
  assert.equal(overlap.scorers[0].pendingCount,9);
});
