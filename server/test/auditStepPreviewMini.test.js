'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const file = path.resolve(__dirname, '../../miniprogram/subpackages/audit/pages/submissionDetail/submissionDetail.js');
const conditions = require('../../shared/locales/zh-CN/auditConditions');
const labels = require('../../shared/locales/zh-CN/generated/subpackages/audit/pages/submissionDetail/submissionDetail');
const signing = require('../../shared/locales/zh-CN/auditSigning');

async function preview(steps, existing) {
  const local = createRequire(file);
  let definition;
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    Page(value) { definition = value; },
    require(name) {
      if (name.endsWith('/orgSession')) return { beginRequest() {}, isRequestCurrent() { return true; } };
      if (name.endsWith('/api')) return {
        async callFunction(request) {
          assert.equal(request.name, 'previewTemplateSteps');
          assert.equal(request.data.templateId, 'selected');
          return { status: 'success', steps };
        }
      };
      return local(name);
    }
  }, { filename: file });
  const page = {
    ...definition,
    setData(delta) { Object.assign(this.data, delta); },
    data: { ...definition.data, selectedTemplateId: 'selected' }
  };
  await page.loadTemplatePreview('selected', existing && page._getExistingTemplateStepOverrides(existing));
  return page;
}

const scope = { conditionType: 'identity_scope', departmentScope: 'own', identityScope: 'specific',
  identityNames: ['Office 1', 'Office 2'], workGroupScope: 'all', natureIds: null };
const person = { conditionType: 'person', personNames: ['Alice', 'Bob'] };

test('预览保留每步顺序、环节名和真实办理要求，未知要求不冒充普通审批', async () => {
  const kinds = ['pass', 'sign', 'stamp', 'estamp', 'either', 'both', 'next'];
  const page = await preview(kinds.map((actionType, i) => ({
    stepIndex: String(i + 1), name: i ? labels.stepNumber(i + 1) : 'Review', actionType,
    actionLabel: 'untrusted', approverDesc: 'untrusted', conditionFacts: [person]
  })));
  const rows = page.data.templatePreviewSteps;
  assert.equal(rows[0].previewName, 'Review');
  assert.equal(rows[1].previewName, '');
  assert.deepEqual(Array.from(rows, row => row.stepText), kinds.map((_, i) => labels.stepNumber(i + 1)));
  assert.deepEqual(Array.from(rows, row => row.actionLabel),
    [labels.copy_c9695bb971, labels.copy_49cbf30d6b, labels.copy_7e6630535d, labels.copy_7e6630535d,
      signing.either, labels.copy_a63d02480e, '']);
  assert.ok(!JSON.stringify(rows).includes('untrusted'));
  const group = rows[0].conditionView.groups[0];
  assert.equal(group.text, conditions.approvalAnyPerson);
  assert.deepEqual(Array.from(group.people), person.personNames);
});

test('只隐藏确实不限的条件，同组多维与多个条件组分开说明，隐藏首组后仍能查看取值关系', async () => {
  const page = await preview([{ conditionFacts: [scope, person] },
    { conditionFacts: [scope] }, { conditionFacts: [{ ...scope, departmentScope: 'all', identityScope: 'all' }] },
    { conditionFacts: [{ ...scope, natureIds: [], workGroupScope: '' }] }, { conditionFacts: [] }]);
  const [first, next, all, unresolved, missing] = page.data.templatePreviewSteps;
  assert.equal(first.conditionView.hint, conditions.approvalAnyGroup);
  const group = first.conditionView.groups[0];
  assert.equal(group.text, conditions.approvalSameRole);
  assert.deepEqual(Array.from(group.rows, row => row.key), ['department', 'identity']);
  assert.deepEqual(Array.from(group.rows[1].names), scope.identityNames);
  assert.equal(first.showValuesHint, true);
  assert.equal(next.showValuesHint, false);
  page.data.templatePreviewSteps[0].allowApproverDesignation = true;
  page.data.templateOverrideStepIndex = 1;
  page.data.templateStepOverrides = [];
  page.data.personPickerSelectedList = [{ id: 'alice', assignmentId: 'first', name: 'Alice',
    roleTags: [{ kind: 'department', text: 'Alpha' }, { kind: 'identity', text: 'Officer' }] }];
  page.confirmTemplateStepPersonPicker();
  const [selected, second] = page.data.templatePreviewSteps;
  assert.equal(selected.selection.assignmentViews[0].name, 'Alice');
  assert.equal(selected.selection.missingRoles, false);
  assert.equal(selected.selection.title, labels.copy_759682a69b);
  assert.deepEqual(Array.from(selected.selection.assignmentViews[0].roleTags, tag => tag.text), ['Alpha', 'Officer']);
  assert.equal(selected.showValuesHint, false);
  assert.equal(second.showValuesHint, true);
  page.removeTemplateStepOverridePerson({ currentTarget: { dataset: { stepIndex: 1, assignmentId: 'first' } } });
  assert.equal(page.data.templatePreviewSteps[0].selection, null);
  assert.equal(page.data.templatePreviewSteps[0].showValuesHint, true);
  assert.equal(page.data.templatePreviewSteps[1].showValuesHint, false);
  assert.equal(all.conditionView.groups[0].rows.length, 4);
  assert.equal(unresolved.conditionView.groups[0].notice, conditions.approvalConditionIncomplete);
  assert.equal(unresolved.conditionView.groups[0].rows.length, 4);
  assert.equal(missing.conditionView.summary, conditions.approverRangeUnavailable);
});

test('修改仅复用已指定的姓名，原候选与未证实的一人多岗不能冒充指定结果', async () => {
  const existing = [{ sortOrder: 1, allowApproverDesignation: true,
    stepConditionsJson: JSON.stringify([{ conditionType: 'person', personHrIds: 'original' },
      { conditionType: 'person', personHrIds: 'saved', assignmentIds: 'a,b', designationOverride: true }]),
    conditionFacts: [{ conditionType: 'person', personNames: ['Selected'] }] }];
  const page = await preview([{ stepIndex: 1, allowApproverDesignation: true, conditionFacts: [person] },
    { stepIndex: 2, allowApproverDesignation: true, conditionFacts: [scope] }], existing);
  const [override] = page.data.templateStepOverrides;
  assert.equal(page.data.templateStepOverrides.length, 1);
  assert.deepEqual(Array.from(override.personHrNames), ['Selected']);
  assert.deepEqual(Array.from(override.assignmentIds), ['a', 'b']);
  assert.deepEqual(Array.from(override.personHrIds), ['saved']);
  assert.equal(override.assignmentViews.length, 0);
  assert.equal(page.data.templatePreviewSteps[0].selection.count, 2);
  assert.equal(page.data.templatePreviewSteps[0].selection.missingRoles, true);
  assert.equal(page.data.templatePreviewSteps[0].selection.title, conditions.approvalAnyAssignment);
  assert.deepEqual(Array.from(page.data.templatePreviewSteps[0].selection.personHrNames), ['Selected']);
  assert.equal(page.data.templatePreviewSteps[1].selection, null);
});

test('创建与修改共用步骤展示，审批人和时间分开强调', () => {
  const markup = fs.readFileSync(file.slice(0, -2) + 'wxml', 'utf8');
  const previews = markup.split('\n').filter(line => line.includes('template is="approvalSteps"'));
  assert.equal(previews.filter(line => !line.includes('readOnly: true')).length, 4);
  assert.equal(previews.filter(line => line.includes('readOnly: true')).length, 2);
  assert.ok(markup.includes('wx:if="{{!readOnly && isTemplate && item.stepIndex === 1'));
  assert.ok(markup.includes('wx:elif="{{!readOnly && !isTemplate}}"'));
  assert.ok(markup.includes('item.stepIndex === 1 && item.allowApproverDesignation'));
  assert.ok(!markup.includes('item.approverDesc'));
  const emphasis = fs.readFileSync(path.resolve(__dirname, '../../miniprogram/styles/content-emphasis.wxss'), 'utf8');
  assert.ok(emphasis.includes('.flow-step-meta person-link,'));
  assert.ok(emphasis.includes('.flow-detail-processed-text person-link,'));
  assert.ok(!emphasis.includes('.flow-step-meta,'));
});
