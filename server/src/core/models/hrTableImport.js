const localeCopy = require('../../locales/zh-CN/generated/core/models/hrTableImport');
const { format: localeFormat } = require('../../locales/runtime');
const pool = require('../../config/db');
const { recordChange } = require('../../utils/operationContext');
const profileReviewEvent = require('./hrProfileReviewEvent');
const { safeString, generateId } = require('../../utils/helpers');
const { nowMysqlUtc } = require('../../utils/dateTime');
const { normalizeDateValue, normalizeDateTimeValue } = require('../../utils/dateValue');
const unifiedIdentityModel = require('./unifiedIdentity');
const personnelCopy = require('../../locales/zh-CN/core/personnel');
const { countUserCharacters } = require('../services/hrDomainPolicy');

const REQUIRED_BASIC_FIELDS = ['name', 'studentId', 'department', 'identity'];
const BASIC_FIELD_LABELS = {
  name: personnelCopy.nameLabel,
  studentId: personnelCopy.studentIdLabel,
  department: personnelCopy.departmentFieldLabel,
  identity: personnelCopy.identityCategoryLabel,
  workGroup: personnelCopy.workGroupLabel
};
const EMPTY_VALUE_ALIASES = ['null', 'NULL', 'Null', '无', '空', 'N/A', 'NA', 'n/a', 'na', '-', '—', 'none', 'None', '/', '\\'];
const MAX_IMPORT_ROWS = 5000;
const MAX_IMPORT_COLUMNS = 200;
const MAX_CELL_LENGTH = 10000;

class HrTableImportError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function normalizeEmptyValue(value) {
  const normalized = String(value == null ? '' : value).trim();
  if (!normalized || EMPTY_VALUE_ALIASES.includes(normalized)) return '';
  return normalized;
}

function normalizeCell(value) {
  const text = safeString(value);
  if (countUserCharacters(text) > MAX_CELL_LENGTH) {
    throw new HrTableImportError('invalid_params', localeFormat(localeCopy.copy_d4523e4afe, [MAX_CELL_LENGTH]));
  }
  return text;
}

function normalizeHeaders(rawHeaders) {
  if (!Array.isArray(rawHeaders) || !rawHeaders.length) {
    throw new HrTableImportError('invalid_params', localeCopy.copy_ee68daf8e0);
  }
  if (rawHeaders.length > MAX_IMPORT_COLUMNS) {
    throw new HrTableImportError('invalid_params', localeFormat(localeCopy.copy_fec9446baa, [MAX_IMPORT_COLUMNS]));
  }
  return rawHeaders.map(normalizeCell);
}

function normalizeRows(rawRows, columnCount) {
  if (!Array.isArray(rawRows)) {
    throw new HrTableImportError('invalid_params', localeCopy.copy_f6b34330ec);
  }
  if (rawRows.length > MAX_IMPORT_ROWS) {
    throw new HrTableImportError('invalid_params', localeFormat(localeCopy.copy_96a60efa4b, [MAX_IMPORT_ROWS]));
  }
  const rows = [];
  rawRows.forEach((rawRow, index) => {
    if (!Array.isArray(rawRow)) {
      throw new HrTableImportError('invalid_params', localeFormat(localeCopy.copy_0cfe3a4ad3, [index + 2]));
    }
    const cells = [];
    for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
      cells.push(normalizeCell(rawRow[columnIndex]));
    }
    if (cells.some((cell) => normalizeEmptyValue(cell))) {
      rows.push({ rowNumber: index + 2, cells });
    }
  });
  return rows;
}

function normalizeColumnIndex(value, columnCount, label) {
  if (value === null || value === undefined || value === '') return null;
  const index = Number(value);
  if (!Number.isInteger(index) || index < 0 || index >= columnCount) {
    throw new HrTableImportError('invalid_mapping', localeFormat(localeCopy.copy_b0e55e628e, [label]));
  }
  return index;
}

function normalizeBasicMapping(rawMapping, columnCount) {
  const source = rawMapping && typeof rawMapping === 'object' ? rawMapping : {};
  const mapping = {};
  const usedColumns = new Set();
  Object.keys(BASIC_FIELD_LABELS).forEach((field) => {
    const index = normalizeColumnIndex(source[field], columnCount, BASIC_FIELD_LABELS[field]);
    if (index === null) return;
    if (usedColumns.has(index)) {
      throw new HrTableImportError('invalid_mapping', localeCopy.copy_3e29c1734d);
    }
    mapping[field] = index;
    usedColumns.add(index);
  });
  const missing = REQUIRED_BASIC_FIELDS.filter((field) => mapping[field] === undefined);
  if (missing.length) {
    throw new HrTableImportError(
      'invalid_mapping',
      localeFormat(localeCopy.copy_ce562f63a3, [missing.map((field) => BASIC_FIELD_LABELS[field]).join('、')])
    );
  }
  return { mapping, usedColumns };
}

function normalizeExtensionMapping(rawMapping, columnCount, usedColumns) {
  if (!rawMapping) return [];
  if (!Array.isArray(rawMapping)) {
    throw new HrTableImportError('invalid_mapping', localeCopy.copy_f7b06e42fa);
  }
  const usedFieldIds = new Set();
  return rawMapping.map((item) => {
    const fieldId = safeString(item && item.fieldId);
    const columnIndex = normalizeColumnIndex(
      item && item.columnIndex,
      columnCount,
      personnelCopy.profileLabel
    );
    if (!fieldId || columnIndex === null) {
      throw new HrTableImportError('invalid_mapping', localeCopy.copy_15cdffdfee);
    }
    if (usedColumns.has(columnIndex)) {
      throw new HrTableImportError('invalid_mapping', localeCopy.copy_3e29c1734d);
    }
    if (usedFieldIds.has(fieldId)) {
      throw new HrTableImportError('invalid_mapping', localeCopy.copy_87fa85fbcc);
    }
    usedColumns.add(columnIndex);
    usedFieldIds.add(fieldId);
    return { columnIndex, fieldId };
  });
}


function validateFieldValue(field, rawValue) {
  const value = normalizeEmptyValue(rawValue);
  if (!value) return '';
  if (field.type === 'text') {
    const characterCount = countUserCharacters(value);
    if (field.minLength != null && characterCount < field.minLength) return localeFormat(localeCopy.copy_22320e55f6, [field.label, field.minLength]);
    if (field.maxLength != null && characterCount > field.maxLength) return localeFormat(localeCopy.copy_04952ae5de, [field.label, field.maxLength]);
    return '';
  }
  if (field.type === 'number') {
    if (field.allowDecimal === false && !/^[+-]?\d+$/.test(value)) return localeFormat(localeCopy.copy_fae78e93f5, [field.label]);
    const numberValue = Number(value);
    if (!Number.isFinite(numberValue)) return localeFormat(localeCopy.copy_615112c675, [field.label]);
    if (field.numberRule === 'length_range') {
      const length = String(value).replace(/^[+-]/, '').replace('.', '').length;
      if (field.minDigits != null && length < field.minDigits) return localeFormat(localeCopy.copy_22320e55f6, [field.label, field.minDigits]);
      if (field.maxDigits != null && length > field.maxDigits) return localeFormat(localeCopy.copy_04952ae5de, [field.label, field.maxDigits]);
    } else {
      if (field.minValue != null && numberValue < field.minValue) return localeFormat(localeCopy.copy_8800ed2b6c, [field.label, field.minValue]);
      if (field.maxValue != null && numberValue > field.maxValue) return localeFormat(localeCopy.copy_75e28ff1fe, [field.label, field.maxValue]);
    }
    return '';
  }
  if (field.type === 'sequence') {
    if (field.options.length && field.options.indexOf(value) === -1) return localeFormat(localeCopy.copy_60f441b409, [field.label]);
    return '';
  }
  if (field.type === 'date' && !normalizeDateValue(value)) return localeFormat(localeCopy.copy_4a203bdbda, [field.label]);
  if (field.type === 'datetime' && !normalizeDateTimeValue(value)) return localeFormat(localeCopy.copy_4a203bdbda, [field.label]);
  if (field.type === 'phone' && !/^1[3-9]\d{9}$/.test(value)) return localeFormat(localeCopy.copy_40ca1af540, [field.label]);
  if (field.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return localeFormat(localeCopy.copy_e3215fea62, [field.label]);
  return '';
}

function normalizeTemplateField(row) {
  let options = [];
  try {
    options = row.options_json ? JSON.parse(row.options_json) : [];
  } catch (error) {
    options = [];
  }
  return {
    id: row.id,
    label: safeString(row.label),
    type: safeString(row.type) || 'text',
    required: !!row.required,
    minLength: row.min_length,
    maxLength: row.max_length,
    numberRule: row.number_rule,
    allowDecimal: !!row.allow_decimal,
    minDigits: row.min_digits,
    maxDigits: row.max_digits,
    minValue: row.min_value,
    maxValue: row.max_value,
    options: Array.isArray(options) ? options : []
  };
}

function getMappedValue(cells, mapping, field) {
  if (mapping[field] === undefined) return null;
  return normalizeEmptyValue(cells[mapping[field]]);
}

function buildError(field, value, message, fieldType) {
  return {
    field,
    value: safeString(value),
    error: message,
    fieldType: fieldType || localeCopy.copy_6d61e35304
  };
}

async function loadImportContext(orgId, extensionMapping) {
  const [departmentsResult, identitiesResult, workGroupsResult, hrResult] = await Promise.all([
    pool.query('SELECT * FROM departments WHERE org_id = ? ORDER BY name', [orgId]),
    pool.query('SELECT * FROM identities WHERE org_id = ? ORDER BY name', [orgId]),
    pool.query('SELECT * FROM work_groups WHERE org_id = ? ORDER BY name', [orgId]),
    pool.query(
      `SELECT h.*, om.status AS membership_status
         FROM hr_info h
         LEFT JOIN organization_memberships om
           ON om.legacy_hr_id = h.id AND om.org_id = h.org_id
        WHERE h.org_id = ?
        ORDER BY h.name`,
      [orgId]
    )
  ]);
  const departments = departmentsResult[0];
  const identities = identitiesResult[0];
  const workGroups = workGroupsResult[0];
  const hrRows = hrResult[0];

  let template = null;
  let templateFields = [];
  if (extensionMapping.length) {
    const [templates] = await pool.query(
      'SELECT * FROM org_hr_profile_template_snapshots WHERE org_id = ? LIMIT 1',
      [orgId]
    );
    template = templates[0] || null;
    if (!template) {
      throw new HrTableImportError('missing_template', localeCopy.copy_40260ac3f4);
    }
    const [fieldRows] = await pool.query(
      'SELECT * FROM org_hr_profile_template_snapshot_fields WHERE snapshot_id = ? AND is_active = 1 ORDER BY sort_order',
      [template.id]
    );
    templateFields = fieldRows.map(normalizeTemplateField);
    const fieldIds = new Set(templateFields.map((field) => field.id));
    extensionMapping.forEach((mapping) => {
      if (!fieldIds.has(mapping.fieldId)) {
        throw new HrTableImportError('invalid_mapping', localeCopy.copy_bbdadecf66);
      }
    });
  }

  return { departments, identities, workGroups, hrRows, template, templateFields };
}

function buildExistingNameMaps(context) {
  return {
    departmentNameById: new Map(context.departments.map((item) => [safeString(item.id), safeString(item.name)])),
    identityNameById: new Map(context.identities.map((item) => [safeString(item.id), safeString(item.name)])),
    workGroupNameById: new Map(context.workGroups.map((item) => [safeString(item.id), safeString(item.name)]))
  };
}

function buildMappingSummary(headers, basicMapping, extensionMapping, templateFields) {
  const templateFieldById = new Map(templateFields.map((field) => [field.id, field]));
  const mappedColumns = new Set();
  const mappings = [];
  Object.keys(BASIC_FIELD_LABELS).forEach((field) => {
    if (basicMapping[field] === undefined) return;
    const columnIndex = basicMapping[field];
    mappedColumns.add(columnIndex);
    mappings.push({
      columnIndex,
      header: headers[columnIndex],
      target: field,
      targetLabel: BASIC_FIELD_LABELS[field],
      targetType: 'basic'
    });
  });
  extensionMapping.forEach((mapping) => {
    const field = templateFieldById.get(mapping.fieldId);
    mappedColumns.add(mapping.columnIndex);
    mappings.push({
      columnIndex: mapping.columnIndex,
      header: headers[mapping.columnIndex],
      target: mapping.fieldId,
      targetLabel: field ? field.label : localeCopy.copy_9ec66981b8,
      targetType: 'extension'
    });
  });
  mappings.sort((left, right) => left.columnIndex - right.columnIndex);
  const ignoredColumns = headers
    .map((header, columnIndex) => ({ columnIndex, header }))
    .filter((item) => !mappedColumns.has(item.columnIndex));
  return { mappings, ignoredColumns };
}

async function prepareHrTableImport(payload, orgId) {
  const headers = normalizeHeaders(payload && payload.headers);
  const rows = normalizeRows(payload && payload.rows, headers.length);
  const basicResult = normalizeBasicMapping(payload && payload.basicMapping, headers.length);
  const extensionMapping = normalizeExtensionMapping(
    payload && payload.extensionMapping,
    headers.length,
    basicResult.usedColumns
  );
  const skipInvalid = !!(payload && payload.skipInvalid);
  const context = await loadImportContext(orgId, extensionMapping);
  const names = buildExistingNameMaps(context);
  const hrByStudentId = new Map(context.hrRows.map((item) => [safeString(item.student_id), item]));
  const templateFieldById = new Map(context.templateFields.map((field) => [field.id, field]));
  // 记录每个学号首次出现的表格行号，重复时报出“与哪一行相同”，便于用户回到原表定位。
  const seenStudentIds = new Map();
  const parsedRows = [];
  const validationErrors = [];
  let preservedEmptyFields = 0;

  rows.forEach((tableRow) => {
    const cells = tableRow.cells;
    const studentId = getMappedValue(cells, basicResult.mapping, 'studentId') || '';
    const existing = studentId ? hrByStudentId.get(studentId) || null : null;
    const rowErrors = [];

    if (!studentId) {
      rowErrors.push(buildError(personnelCopy.studentIdLabel, '', personnelCopy.requiredStudentId));
    } else if (seenStudentIds.has(studentId)) {
      rowErrors.push(buildError(
        personnelCopy.studentIdLabel,
        studentId,
        personnelCopy.duplicateStudentIdRowPrefix
          + seenStudentIds.get(studentId)
          + personnelCopy.duplicateStudentIdRowSuffix
      ));
    } else {
      seenStudentIds.set(studentId, tableRow.rowNumber || 0);
    }
    const membershipStatus = safeString(existing && existing.membership_status);
    if (existing && membershipStatus && membershipStatus !== 'active') {
      rowErrors.push(buildError(
        personnelCopy.studentIdLabel,
        studentId,
        membershipStatus === 'left'
          ? personnelCopy.formerMemberImportRequiresReactivation
          : personnelCopy.inactiveMemberImportBlocked
      ));
    }

    const mappedName = getMappedValue(cells, basicResult.mapping, 'name');
    const mappedDepartment = getMappedValue(cells, basicResult.mapping, 'department');
    const mappedIdentity = getMappedValue(cells, basicResult.mapping, 'identity');
    const mappedWorkGroup = getMappedValue(cells, basicResult.mapping, 'workGroup');
    const name = mappedName || safeString(existing && existing.name);
    const departmentName = mappedDepartment || names.departmentNameById.get(safeString(existing && existing.department_id)) || '';
    const identityName = mappedIdentity || names.identityNameById.get(safeString(existing && existing.identity_id)) || '';
    const workGroupName = mappedWorkGroup || names.workGroupNameById.get(safeString(existing && existing.work_group_id)) || '';

    if (!name) rowErrors.push(buildError(personnelCopy.nameLabel, '', personnelCopy.requiredName));
    if (!departmentName) rowErrors.push(buildError(personnelCopy.departmentFieldLabel, '', personnelCopy.selectDepartment));
    if (!identityName) rowErrors.push(buildError(personnelCopy.identityCategoryLabel, '', personnelCopy.selectIdentityCategory));

    if (existing) {
      ['name', 'department', 'identity', 'workGroup'].forEach((field) => {
        if (basicResult.mapping[field] !== undefined && !getMappedValue(cells, basicResult.mapping, field)) {
          preservedEmptyFields += 1;
        }
      });
    }

    const extensionValues = {};
    extensionMapping.forEach((mapping) => {
      const value = normalizeEmptyValue(cells[mapping.columnIndex]);
      const field = templateFieldById.get(mapping.fieldId);
      if (!value) {
        if (existing) preservedEmptyFields += 1;
        if (!existing && field && field.required) {
          rowErrors.push(buildError(field.label, '', `请填写${field.label}`, field.type));
        }
        return;
      }
      const error = field ? validateFieldValue(field, value) : personnelCopy.removedProfileField;
      if (error) {
        rowErrors.push(buildError(field ? field.label : localeCopy.copy_9ec66981b8, value, error, field ? field.type : 'text'));
        return;
      }
      if (field && field.type === 'date') extensionValues[mapping.fieldId] = normalizeDateValue(value);
      else if (field && field.type === 'datetime') extensionValues[mapping.fieldId] = normalizeDateTimeValue(value);
      else extensionValues[mapping.fieldId] = value;
    });

    const basicErrorCount = rowErrors.filter((error) => error.fieldType === personnelCopy.basicProfileLabel).length;
    if (!rowErrors.length || (skipInvalid && basicErrorCount === 0)) {
      parsedRows.push({
        rowNumber: tableRow.rowNumber,
        existing,
        name,
        studentId,
        departmentName,
        identityName,
        workGroupName,
        extensionValues
      });
    }
    if (rowErrors.length) {
      validationErrors.push({ rowNumber: tableRow.rowNumber, studentId, name, errors: rowErrors });
    }
  });

  const departmentByName = new Map(context.departments.map((item) => [safeString(item.name), item]));
  const identityByName = new Map(context.identities.map((item) => [safeString(item.name), item]));
  const workGroupKeySet = new Set(context.workGroups.map((item) => `${safeString(item.name)}::${safeString(item.department_id)}`));
  const newDepartments = new Set();
  const newIdentities = new Set();
  parsedRows.forEach((row) => {
    if (row.departmentName && !departmentByName.has(row.departmentName)) newDepartments.add(row.departmentName);
    if (row.identityName && !identityByName.has(row.identityName)) newIdentities.add(row.identityName);
  });

  const departmentIds = new Map(context.departments.map((item) => [safeString(item.name), safeString(item.id)]));
  newDepartments.forEach((name) => departmentIds.set(name, `preview:${name}`));
  const newWorkGroups = new Set();
  parsedRows.forEach((row) => {
    if (!row.workGroupName || !row.departmentName) return;
    const departmentId = departmentIds.get(row.departmentName);
    if (!workGroupKeySet.has(`${row.workGroupName}::${departmentId}`)) {
      newWorkGroups.add(`${row.departmentName} / ${row.workGroupName}`);
    }
  });

  const mappingSummary = buildMappingSummary(
    headers,
    basicResult.mapping,
    extensionMapping,
    context.templateFields
  );

  return {
    headers,
    rows,
    basicMapping: basicResult.mapping,
    extensionMapping,
    skipInvalid,
    context,
    parsedRows,
    validationErrors,
    preview: {
      totalRows: rows.length,
      validRows: Math.max(0, rows.length - validationErrors.length),
      invalidRows: validationErrors.length,
      importableRows: parsedRows.length,
      newRecords: parsedRows.filter((row) => !row.existing).length,
      updateRecords: parsedRows.filter((row) => !!row.existing).length,
      preservedEmptyFields,
      mappings: mappingSummary.mappings,
      ignoredColumns: mappingSummary.ignoredColumns,
      newDepartments: Array.from(newDepartments),
      newIdentities: Array.from(newIdentities),
      newWorkGroups: Array.from(newWorkGroups),
      errors: validationErrors
    }
  };
}

async function writeProfileValues(conn, prepared, row, hrId, orgId, nowUtc, actor) {
  const extensionEntries = Object.entries(row.extensionValues);
  if (!extensionEntries.length) return;
  const template = prepared.context.template;
  const templateFieldById = new Map(prepared.context.templateFields.map((field) => [field.id, field]));
  const [records] = await conn.query(
    'SELECT * FROM hr_profile_records WHERE hr_id = ? AND org_id = ? LIMIT 1 FOR UPDATE',
    [hrId, orgId]
  );
  let record = records[0] || null;
  if (!record) {
    const recordId = generateId();
    await conn.query(
      `INSERT INTO hr_profile_records
       (id, hr_id, name, openid, template_snapshot_id, audit_status, reviewed_at, org_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      // 先按未提交落库，紧接着由下方统一判定最终状态。
      [recordId, hrId, row.name, '', template.id, 'none', null, orgId, nowUtc, nowUtc]
    );
    record = { id: recordId };
  }

  const fieldIds = extensionEntries.map(([fieldId]) => fieldId);
  await conn.query(
    `DELETE FROM hr_profile_record_values
     WHERE record_id = ? AND is_pending = 0 AND field_id IN (${fieldIds.map(() => '?').join(',')}) AND org_id = ?`,
    [record.id, ...fieldIds, orgId]
  );
  for (const [fieldId, fieldValue] of extensionEntries) {
    if (!templateFieldById.has(fieldId)) continue;
    await conn.query(
      'INSERT INTO hr_profile_record_values (id, record_id, is_pending, field_id, field_value, org_id) VALUES (?, ?, 0, ?, ?, ?)',
      [generateId(), record.id, fieldId, fieldValue, orgId]
    );
  }

  // 表格导入只维护生效值。待审值不能补齐生效资料，也不能被一次导入标为已审核。
  const [allValues] = await conn.query(
    'SELECT field_id, field_value, is_pending FROM hr_profile_record_values WHERE record_id = ? AND org_id = ? FOR UPDATE',
    [record.id, orgId]
  );
  const effective = {};
  const pending = {};
  for (const value of allValues) {
    const snapshot = value.is_pending ? pending : effective;
    snapshot[value.field_id] = value.field_value;
  }
  const hasPending = Object.keys(pending).length > 0 || record.audit_status === 'pending';
  const complete = prepared.context.templateFields.every((field) => !field.required || normalizeEmptyValue(effective[field.id]));
  const auditStatus = hasPending ? 'pending' : (complete ? 'approved' : 'none');
  await conn.query(
    'UPDATE hr_profile_records SET audit_status = ?, reviewed_at = ?, updated_at = ? WHERE id = ? AND org_id = ?',
    [auditStatus, hasPending ? record.reviewed_at : (complete ? nowUtc : null), nowUtc, record.id, orgId]
  );
  // 导入也是管理员维护：记录操作人，导出与详情才能显示“谁在什么时候提交的”。
  await profileReviewEvent.create({ recordId: record.id, action: 'maintained', reviewerPersonId: actor?.personId,
    reviewerContextId: actor?.contextId || actor?.authContextId, organizationId: orgId }, conn);
}

async function lockExistingImportSubjects(connection, rows, organizationId, existingHrRows) {
  const normalizedStudentIds = Array.from(new Set((Array.isArray(rows) ? rows : [])
    .map((row) => unifiedIdentityModel.normalizeStudentId(row && row.studentId))
    .filter(Boolean))).sort();
  if (!normalizedStudentIds.length) return [];

  const targetStudentIds = new Set(normalizedStudentIds);
  const knownMembershipSubjects = (Array.isArray(existingHrRows) ? existingHrRows : [])
    .filter((row) => targetStudentIds.has(unifiedIdentityModel.normalizeStudentId(row && row.student_id)))
    .map((row) => ({
      legacyHrId: safeString(row.id),
      organizationId: safeString(organizationId)
    }))
    .filter((row) => row.legacyHrId);
  if (knownMembershipSubjects.length) {
    await unifiedIdentityModel.lockActiveBusinessSubjects(connection, knownMembershipSubjects);
  }

  const placeholders = normalizedStudentIds.map(() => '?').join(', ');
  const [subjects] = await connection.query(
    `SELECT person_row.id AS person_id,
            membership_row.legacy_hr_id,
            membership_row.status AS membership_status
       FROM persons person_row
       LEFT JOIN organization_memberships membership_row
         ON membership_row.person_id = person_row.id AND membership_row.org_id = ?
      WHERE person_row.normalized_student_id IN (${placeholders})
      ORDER BY person_row.id, membership_row.id`,
    [safeString(organizationId), ...normalizedStudentIds]
  );
  if (!subjects.length) return knownMembershipSubjects;

  const locked = await unifiedIdentityModel.lockActiveBusinessSubjects(connection, subjects.map((subject) => ({
    personId: safeString(subject.person_id),
    organizationId: safeString(organizationId),
    legacyHrId: safeString(subject.legacy_hr_id),
    requireMembership: safeString(subject.membership_status) === 'active'
  })));
  return knownMembershipSubjects.concat(locked);
}

async function importPreparedRows(prepared, orgId, actor) {
  if (prepared.validationErrors.length && !prepared.skipInvalid) {
    return {
      status: 'validation_errors',
      message: localeFormat(localeCopy.copy_ade8b37a07, [prepared.validationErrors.length]),
      errors: prepared.validationErrors,
      count: 0,
      preview: prepared.preview
    };
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await require('./authorizationBusinessRoute').requireLegacyWrite(conn, orgId);
    const nowUtc = nowMysqlUtc();
    const [departments] = await conn.query('SELECT * FROM departments WHERE org_id = ?', [orgId]);
    const [identities] = await conn.query('SELECT * FROM identities WHERE org_id = ?', [orgId]);
    const [workGroups] = await conn.query('SELECT * FROM work_groups WHERE org_id = ?', [orgId]);
    const [hrRows] = await conn.query('SELECT * FROM hr_info WHERE org_id = ?', [orgId]);
    await lockExistingImportSubjects(conn, prepared.parsedRows, orgId, hrRows);
    const departmentIds = new Map(departments.map((item) => [safeString(item.name), safeString(item.id)]));
    const identityIds = new Map(identities.map((item) => [safeString(item.name), safeString(item.id)]));
    const workGroupIds = new Map(workGroups.map((item) => [`${safeString(item.name)}::${safeString(item.department_id)}`, safeString(item.id)]));
    const hrByStudentId = new Map(hrRows.map((item) => [safeString(item.student_id), item]));

    const affectedHrIds = [];
    for (const row of prepared.parsedRows) {
      if (!departmentIds.has(row.departmentName)) {
        const id = generateId();
        await conn.query(
          'INSERT INTO departments (id, name, org_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          [id, row.departmentName, orgId, nowUtc, nowUtc]
        );
        departmentIds.set(row.departmentName, id);
        recordChange({ entity: 'department', id, action: 'create', before: { exists: false },
          after: { exists: true } }, conn);
      }
      if (!identityIds.has(row.identityName)) {
        const id = generateId();
        await conn.query(
          'INSERT INTO identities (id, name, org_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
          [id, row.identityName, orgId, nowUtc, nowUtc]
        );
        identityIds.set(row.identityName, id);
        recordChange({ entity: 'identity', id, action: 'create', before: { exists: false },
          after: { exists: true } }, conn);
      }
      if (row.workGroupName) {
        const departmentId = departmentIds.get(row.departmentName);
        const key = `${row.workGroupName}::${departmentId}`;
        if (!workGroupIds.has(key)) {
          const id = generateId();
          await conn.query(
            'INSERT INTO work_groups (id, name, department_id, org_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
            [id, row.workGroupName, departmentId, orgId, nowUtc, nowUtc]
          );
          workGroupIds.set(key, id);
          recordChange({ entity: 'work_group', id, action: 'create', before: { exists: false },
            after: { exists: true, departmentId } }, conn);
        }
      }
    }

    for (const row of prepared.parsedRows) {
      const departmentId = departmentIds.get(row.departmentName) || '';
      const identityId = identityIds.get(row.identityName) || '';
      const workGroupId = row.workGroupName
        ? workGroupIds.get(`${row.workGroupName}::${departmentId}`) || ''
        : safeString(row.existing && row.existing.work_group_id);
      const existing = hrByStudentId.get(row.studentId) || null;
      let hrId;
      if (existing) {
        hrId = existing.id;
        await conn.query(
          `UPDATE hr_info
           SET name = ?, department_id = ?, identity_id = ?, work_group_id = ?, updated_at = ?
           WHERE id = ? AND org_id = ?`,
          [row.name, departmentId, identityId, workGroupId, nowUtc, hrId, orgId]
        );
      } else {
        hrId = generateId();
        await conn.query(
          `INSERT INTO hr_info
           (id, name, student_id, department_id, identity_id, work_group_id, org_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [hrId, row.name, row.studentId, departmentId, identityId, workGroupId, orgId, nowUtc, nowUtc]
        );
        hrByStudentId.set(row.studentId, { id: hrId, student_id: row.studentId });
      }
      affectedHrIds.push(hrId);
      await writeProfileValues(conn, prepared, row, hrId, orgId, nowUtc, actor);
    }

    await unifiedIdentityModel.syncLegacyHrRecords(conn, affectedHrIds);
    await conn.commit();
    const result = {
      status: 'success',
      count: prepared.parsedRows.length,
      totalRows: prepared.rows.length,
      preview: prepared.preview
    };
    if (prepared.skipInvalid && prepared.validationErrors.length) result.errors = prepared.validationErrors;
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function previewHrTableImport(payload, orgId) {
  const prepared = await prepareHrTableImport(payload, orgId);
  return { status: 'success', preview: prepared.preview };
}

async function importHrTable(payload, orgId, actor) {
  const prepared = await prepareHrTableImport(payload, orgId);
  return importPreparedRows(prepared, orgId, actor);
}

module.exports = {
  BASIC_FIELD_LABELS,
  REQUIRED_BASIC_FIELDS,
  HrTableImportError,
  normalizeEmptyValue,
  prepareHrTableImport,
  previewHrTableImport,
  importHrTable,
  lockExistingImportSubjects
};
