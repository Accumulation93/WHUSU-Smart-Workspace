'use strict';

const admin = require('../../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/admin');
const governance = require('../../../../../../locales/zh-CN/adminGovernance');
const approval = require('../../../../../../locales/zh-CN/auditConditions');

Component({
  options: { styleIsolation: 'apply-shared', virtualHost: true },
  properties: {
    conditions: { type: Array, value: [] },
    preview: Boolean
  },
  data: {
    submitter: governance.auditSubmitter,
    missingPerson: admin.copy_594d78f7c9,
    ownDepartment: admin.copy_f3a3b597fe,
    specificDepartment: admin.copy_f1643742d1,
    ownGroup: admin.copy_f741fcce8e,
    specificGroup: admin.copy_237707b205,
    ownIdentity: admin.copy_150a5c7309,
    specificIdentity: admin.copy_427890ecdb,
    noDimensions: admin.copy_acca7e58d8,
    unrestricted: admin.copy_2e6789ec7c,
    alternative: admin.copy_d7c8fd23a8,
    auditDimensionUnavailable: approval.approvalDimensionUnavailable
  }
});
