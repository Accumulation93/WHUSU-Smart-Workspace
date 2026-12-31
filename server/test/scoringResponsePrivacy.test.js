'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const express=require('express');
const ExcelJS=require('exceljs');
const privacy=require('../src/modules/scoring/utils/scoringPrivacy');
const secret='PRIVATE-STUDENT-001';
const now=new Date('2026-10-13T01:02:03.004Z');
const original={name:'成员 A',student_id:secret,nested:[{scorerStudentId:secret,targetStudentId:secret,studentIdHash:'PRIVATE-HASH',score:8}],submittedAt:now};
const clean=privacy.removeStudentIds(original);
assert.deepEqual(clean,{name:'成员 A',nested:[{score:8}],submittedAt:now});
assert.equal(original.student_id,secret,'不得修改计算或历史源对象');
assert.equal(privacy.publicScoringHeaders([{key:'name'},{key:'studentId'},{key:'scorerStudentId'},{key:'score'}]).length,2);

// 前端发布必须同时取消评分学号绑定，避免旧缓存或空值留下身份信息表面。
const adminWxml=require('../../scripts/lib/miniprogramSource').readMarkup(path.resolve(__dirname,'../../miniprogram/subpackages/workspace/pages/admin/admin.wxml'));
const tasksWxml=fs.readFileSync(path.resolve(__dirname,'../../miniprogram/subpackages/scoring/pages/scorerTasks/scorerTasks.wxml'),'utf8');
assert.equal(/\bitem\.(?:scorerStudentId|targetStudentId)|\bm\.studentId/.test(adminWxml),false,'评分与评优展示不得绑定学号');
assert.equal(/studentId|StudentId/.test(tasksWxml),false,'未完成任务展示不得绑定学号');
assert(adminWxml.includes('hrForm.studentId'),'本人及人事管理的合法输入仍须保留');

let organization='org-a';
const activity={id:'activity-a',name:'活动 A',org_id:'org-a'};
const cache={historicalIntegrityVerified:true,activity,overviewRows:[{id:'assignment-a',name:'成员 A',studentId:secret,nested:{targetStudentId:secret},finalScore:8}],stats:{totalMembers:1},filterOptions:{}};
const participants=[{id:'assignment-a',person_id:'person-a',name:'成员 A',student_id:secret,department_id:'',identity_id:'',work_group_id:''},{id:'assignment-b',person_id:'person-b',name:'成员 B',student_id:'SECOND_SECRET',department_id:'',identity_id:'',work_group_id:''}];
const emptyModel={async getAll(){return [];}};
const exportRecord={id:'record-a',submitted_at:now};
const snapshot={scorer:{participantId:'assignment-a',subjectKey:'a',context:{name:'Member A'}},target:{participantId:'assignment-a',subjectKey:'a',context:{name:'Member A'}},rule:{id:'rule-a'},clause:{requiredTargets:[]},templates:[]};
const exportAnswers=[];
const computation={finalScoreMap:new Map([['assignment-a',{finalScore:8,hasFinalScore:true}],['assignment-b',{finalScore:null,hasFinalScore:false}]]),submittedByTarget:new Map(),expectedByCount:new Map([['assignment-a',1],['assignment-b',1]]),scorerExpectedCount:new Map(),targetSnapshots:new Map(),diagnostics:{acceptedRecords:0,totalRecords:0,skippedRecords:0,reasons:{},records:[]}};
process.env.DB_USER ||= 'test-only';
process.env.DB_PASSWORD ||= 'test-only';
const { validateCalculationAnswers, calculateTemplateAnswer } = require('../src/modules/scoring/utils/scoreCalc');
const mocks={
 '../../../core/services/adminRequestContext':{async resolveRequestAdmin(req){return req.admin;}},
 '../../../utils/orgContext':{async getCurrentOrgId(){return organization;}},
 '../../../config/db':{},
 '../../../core/models/systemConfig':{async get(){return {timezone:5.5};}},
 '../models/scoreActivity':{async selectedForRequest(req){return this.getById(req.body.activityId);},async getById(id){return organization==='org-a' && id===activity.id?activity:null;}},
 '../models/activityUnknownRatioPolicy':{async getByActivity(){return null;}},
 '../../../core/models/department':emptyModel,'../../../core/models/identity':emptyModel,'../../../core/models/workGroup':emptyModel,
 '../models/scoreTemplate':emptyModel,'../models/scoreQuestion':{},'../models/rateRule':{async getByActivity(){return [];}},'../models/rateRuleClause':{async getByRuleIds(){return [];}},'../models/clauseTemplateConfig':{async getActiveWeightMapByActivity(){return new Map();},async getByClauseIds(){return [];}},
 '../models/scoreRecord':{async getByActivity(){return [exportRecord];}},'../models/scoreAnswer':{async getCalculationScores(){return exportAnswers;}},
 '../services/participants':{normalizeGranularity(){return 'assignment';},async listParticipants(){return participants;},buildAssignmentLabel(){return '';},resolveHistoricalParticipant(){return {};},participantRecordId(){return 'assignment-a';}},
 '../utils/sharedCache':{async versionedKey(key){return key;},async get(key){return key.startsWith('resultLookups:')?null:cache;},async set(){},async invalidateKey(){}},
 '../utils/scoreCalc':{validateCalculationSnapshot(){return {ok:true,snapshot,questionCount:exportAnswers.length};},validateCalculationAnswers,calculateTemplateAnswer,getHistoricalSnapshotFailure(){return null;},async computeActivityScoreMap(){return computation;},async computeValidScoreMap(){return computation;},listScoreCalculationGroups(){return [];}}
};
const originalLoad=Module._load;
Module._load=function(request,parent,isMain){return Object.hasOwn(mocks,request)?mocks[request]:originalLoad.call(this,request,parent,isMain);};
const router=require('../src/modules/scoring/routes/results');
const computationModuleId=require.resolve('../src/modules/scoring/utils/scoreCalc');
require.cache[computationModuleId]={id:computationModuleId,filename:computationModuleId,loaded:true,exports:mocks['../utils/scoreCalc']};
Module._load=originalLoad;
const app=express();app.use(express.json());
// 测试明确提供已认证管理员；不模拟微信或以学号识别当前操作者。
app.use((req,res,next)=>{organization=req.get('x-test-org')||'org-a';req.admin=req.get('x-test-role')==='none'?null:{id:'admin-a',admin_level:req.get('x-test-role')||'admin',org_id:organization};next();});
app.use('/api',router);
let server;
async function request(endpoint,body,role='admin',org='org-a'){
 const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/'+endpoint,{method:'POST',headers:{'content-type':'application/json','x-test-role':role,'x-test-org':org},body:JSON.stringify(body)});return response.json();
}
(async()=>{
 server=await new Promise(resolve=>{const listener=app.listen(0,'127.0.0.1',()=>resolve(listener));});
 try{
  for(const role of ['admin','super_admin']){
   const response=await request('getScoreResults',{activityId:activity.id,dataType:'overview'},role);
   assert.equal(response.status,'success');assert.equal(response.overviewRows[0].finalScore,8);assert.equal(response.overviewRows[1].finalScore,null);assert.equal(response.overviewRows[1].hasFinalScore,false);assert(!JSON.stringify(response).includes(secret));assert(!JSON.stringify(response).includes('SECOND_SECRET'));assert(!Object.hasOwn(response.overviewRows[0],'studentId'));
   for(const reportType of ['overview','detail','completion']){
    const exported=await request('exportScoreResults',{activityId:activity.id,reportType,format:'excel'},role);
    assert.equal(exported.status,'success',exported.message);const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(Buffer.from(exported.fileContent,'base64'));
    const rows=[];workbook.worksheets[0].eachRow(row=>rows.push(row.values));const text=JSON.stringify(rows);assert(!text.includes(secret));assert(!text.includes('SECOND_SECRET'));assert(!text.includes('学号'));if(reportType==='overview'){assert(text.includes('成员 A'));assert(text.includes('成员 B'));assert(text.includes('暂无有效成绩'));assert(!text.includes('0.000'));}
    if(reportType==='detail'){assert(text.includes('2026-10-13 06:32'));assert(!text.includes('06:32:03'));assert.equal(exportRecord.submitted_at.toISOString(),'2026-10-13T01:02:03.004Z');}
   }
  }
  assert.equal(cache.overviewRows[0].studentId,secret,'不得通过修改缓存假装完成响应保护');
  snapshot.templates.push({templateId:'template-a',templateName:'Template',questions:[{globalQuestionIndex:1,question:'Question',maxValue:10}]});
  exportAnswers.push({record_id:'record-a',question_index:1,score:8});
  const detailExport=await request('exportScoreResults',{activityId:activity.id,reportType:'detail',format:'excel'});
  assert.equal(detailExport.status,'success');
  const detailWorkbook=new ExcelJS.Workbook();await detailWorkbook.xlsx.load(Buffer.from(detailExport.fileContent,'base64'));
  const detailValues=JSON.stringify(detailWorkbook.worksheets[0].getRow(2).values);
  assert(detailValues.includes('Question'));assert(detailValues.includes('2026-10-13 06:32'));assert.equal(exportRecord.submitted_at,now);
  await checkScoringExports();
  assert.equal((await request('getScoreResults',{activityId:activity.id},'none')).status,'forbidden');
  assert.equal((await request('getScoreResults',{activityId:activity.id},'admin','org-b')).status,'activity_not_found');
  for(const name of ['results','scoring','publications']){
   const source=fs.readFileSync(path.resolve(__dirname,'../src/modules/scoring/routes/'+name+'.js'),'utf8');assert(!source.includes('res.json('),'评分路由必须经过同一响应保护：'+name);assert(source.includes('publicScoringHeaders'));
  }
  console.log('两类管理员的真实评分 HTTP 响应和三种 XLSX 导出不含学号，源数据与缓存不被修改，通过');
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});

async function checkScoringExports() {
  const download = (options, role, org) => request('exportScoreResults', {
    activityId: activity.id, reportType: 'detail', ...options
  }, role, org);
  const excel = { format: 'excel', exportEncoding: 'xlsx-numeric' };
  const csv = { format: 'csv', exportEncoding: 'csv-utf8-bom' };
  const read = async (options = excel) => {
    const file = await download(options);
    assert.equal(file.status, 'success', file.message);
    assert.equal(file.extension, 'xlsx');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(Buffer.from(file.fileContent, 'base64'));
    return workbook.worksheets[0];
  };
  const columns = require('../src/locales/zh-CN/generated/modules/scoring/routes/results');
  const ratios = require('../src/locales/zh-CN/scoringExtension').unknownRatio.results;
  const value = (sheet, header, row = 2) => {
    const index = sheet.getRow(1).values.indexOf(header);
    assert(index > 0, header);
    return sheet.getRow(row).getCell(index).value;
  };
  const overview = await read({ ...excel, reportType: 'overview' });
  assert.equal(value(overview, columns.copy_80528cd2d0), 8);
  assert.equal(typeof value(overview, columns.copy_80528cd2d0, 3), 'string');
  for (const options of [{ format: 'csv' }, { format: 'csv', exportEncoding: 'xlsx-numeric' },
    { format: 'excel', exportEncoding: 'csv-utf8-bom' }]) {
    assert.equal(value(await read(options), columns.copy_011a01321b), '8');
  }
  snapshot.version = 7;
  snapshot.scorer.context.name = '0011';
  snapshot.target.context.name = '=1+2';
  snapshot.rule.unknownRatioPolicies = [
    { policyId: 'both', scopeType: 'clause_all', templateIds: ['t1', 't2'], maxPercent: 20 }
  ];
  snapshot.templates = ['t1', 't2'].map((templateId, i) => ({
    templateId, templateName: 'Template ' + i, weight: 0.5, sortOrder: i,
    questions: [1, 2, 3].map(n => ({
      globalQuestionIndex: 3 * i + n, question: n === 1 ? 'A,"B"\nC' : 'Q' + n,
      allowUnknown: true, maxValue: 10, weight: 0.25
    }))
  }));
  exportAnswers.length = 0;
  [0, 0, 8, -1.25, 3, 9].forEach((score, i) => exportAnswers.push({
    record_id: 'record-a', question_index: i + 1, score, is_unknown: i === 0
  }));
  const detail = await read();
  assert.equal(detail.rowCount, 7);
  assert.equal(value(detail, columns.copy_b74f5017ad), '0011');
  assert.equal(value(detail, columns.copy_de4dcf6fb4), '=1+2');
  assert.equal(value(detail, columns.copy_011a01321b), '');
  assert.equal(value(detail, columns.copy_011a01321b, 3), 0);
  assert.equal(value(detail, columns.copy_011a01321b, 5), -1.25);
  assert.equal(value(detail, ratios.questionWeight), 0.25);
  assert.equal(value(detail, columns.copy_e3cee0beef), 0.5);
  assert.equal(value(detail, ratios.unknownCount), 1);
  assert.equal(value(detail, ratios.eligibleCount), 3);
  assert.equal(value(detail, ratios.percent), 33.333);
  assert.equal(value(detail, ratios.percent, 5), 0);
  assert.equal(value(detail, ratios.recordLimit), '');
  assert.equal(value(detail, ratios.recordLimit, 5), '');
  for (const role of ['admin', 'super_admin']) {
    for (const reportType of ['overview', 'detail', 'completion']) {
      const file = await download({ ...csv, reportType }, role);
      assert.equal(file.status, 'success', file.message);
      assert.equal(file.extension, 'csv');
      assert(file.fileContent.startsWith('\uFEFF'));
      assert.doesNotMatch(file.fileContent, /学号|PRIVATE-|SECOND_SECRET/);
      if (reportType === 'detail') {
        assert(file.fileContent.includes("'=1+2"));
        assert(file.fileContent.includes('"A,""B""\nC"'));
        assert(file.fileContent.includes(',-1.25,'));
      }
    }
  }
  assert.equal((await download(csv, 'none')).status, 'forbidden');
  assert.equal((await download(csv, 'admin', 'org-b')).status, 'activity_not_found');
  snapshot.rule.unknownRatioPolicies[0] = {
    policyId: 'only-t1', scopeType: 'clause_templates', templateIds: ['t1'], maxPercent: 40
  };
  assert.equal(value(await read(), ratios.recordLimit), 40);
  snapshot.templates.pop();
  exportAnswers.length = 3;
  snapshot.rule.unknownRatioPolicies[0].scopeType = 'clause_all';
  assert.equal(value(await read(), ratios.recordLimit), 40);
  snapshot.version = 6;
  snapshot.templates[0].unknownRatioRules = [{ scopeType: 'record', maxPercent: 50 }];
  assert.equal(value(await read(), ratios.recordLimit), 50);
  exportAnswers.forEach(row => { row.question_index--; });
  const oldIndices = await read();
  assert.equal(value(oldIndices, ratios.unknownCount), 1);
  assert.equal(value(oldIndices, columns.copy_011a01321b, 4), 8);
}
