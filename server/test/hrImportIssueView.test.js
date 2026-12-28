'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { presentIssue } = require('../../shared/hrImportIssueView');
const copy = require('../../shared/locales/zh-CN/hrImport');

test('group descriptions use structured columns and names while row details stay local to the row', () => {
  const source = { category:'dictionary',reason:'newDictionary',field:'workGroup',after:'Group',dictionaryDepartment:'Department',message:'server sentence',categoryTitle:'server category',actions:[{type:'dictionary'}],
    presentationFacts:{columns:[{field:'workGroup',index:4,header:'Work group'}],people:[{rowNumber:2,name:'Person A'},{rowNumber:3,name:'Person B'}],beforeKind:'noRegisteredValue'} };
  const group = presentIssue(source,copy);
  assert.equal(group.categoryTitle,copy.work_group_unregistered);
  assert.equal(group.explanationAvailable,true);
  assert.equal(group.message.includes('Person A'),true);
  assert.equal(group.message.includes('Person B'),true);
  assert.equal(group.message.includes('Work group'),true);
  assert.equal(group.message.includes('server sentence'),false);
  const row = presentIssue({...source,rowNumber:3},copy);
  assert.equal(row.message.includes('Person A'),false);
  assert.equal(row.message.includes('Person B'),true);
});

test('old or unknown issues offer a real recheck instead of unexplained repair operations', () => {
  const old = presentIssue({category:'invalid',message:'untrusted',actions:[{type:'replace'}]},copy);
  assert.equal(old.message,copy.issueDetailsUnavailable);
  assert.deepEqual(old.actions,[{type:'refresh'}]);
  assert.equal(old.showComparison,false);
  const unknown = presentIssue({category:'invalid',reason:'future',presentationFacts:{columns:[{field:'name',index:1,header:'Name'}],people:[{rowNumber:2,name:'A'}]},actions:[{type:'replace'}]},copy);
  assert.equal(unknown.explanationAvailable,false);
  assert.deepEqual(unknown.actions,[{type:'refresh'}]);
});

test('invalid nature only uses a supplied nature name and never renders a placeholder', () => {
  const issue = { category:'invalid', reason:'invalidNature', field:'nature', actions:[{type:'replace'}],
    presentationFacts:{ columns:[{field:'nature',index:2,header:'Nature'}], people:[{rowNumber:2,name:'A'}] } };
  const named = presentIssue({...issue,after:'Team duty'},copy);
  assert.ok(named.message.includes('Team duty'));
  assert.ok(!named.message.includes('{0}'));
  for (const partial of [issue,{...issue,after:' '},{...issue,field:'name',after:'Other'}]) {
    const result = presentIssue(partial,copy);
    assert.ok(!result.message.includes('{0}'));
    assert.equal(result.explanationAvailable,false);
    assert.deepEqual(result.actions,[{type:'refresh'}]);
  }
});
