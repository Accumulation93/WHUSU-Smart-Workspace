'use strict';
const { pageKeyboardBehavior } = require('../../utils/pageKeyboard');

const copy = require('../../locales/zh-CN/objectiveScoring');
const { searchPlaceholder: peopleSearch, groupWithDepartment } = require('../../locales/zh-CN/personnelPicker');
const { objectiveRoleRows, objectiveRoleFilter } = require('../../utils/workGroupLabels');
const { entrySearch: objectSearch, noMatchingEntries: noMatchingObjects } = copy;
const { buildRows, parseRows, parseDecimal, parseAnswers, entryRows, entryScopeMatches, refreshedEntry,
  sameEntryTask, reviewEntryRows } = require('../../utils/objectiveScoreTable');
const { inputFile } = require('../../utils/fileIO');
const { buildCsv, parseCsvContent, saveAndShareFile } = require('../../utils/tableFile');
const { callFunction } = require('../../utils/api');
const { readPersonalDirectory } = require('../../utils/objectiveDirectory');
const { roleTags } = require('../personnel-picker/personnelPickerModel');
const appToast = require('../../utils/appToast');
const orgSession = require('../../utils/orgSession');

const SCORE_PAGE_SIZE = 60;

const failures = {
  entry: [copy.entryFailed, copy.entryUnknown, copy.entryRefreshFailed],
  save: [copy.saveFailed, copy.saveUnknown, copy.saveRefreshFailed],
  import: [copy.importFailed, copy.importUnknown, copy.importRefreshFailed],
  delete: [copy.deleteFailed, copy.deleteUnknown, copy.deleteRefreshFailed]
};

function reasonText(response, fallback, entry) {
  const reason = response && response.reason;
  if (entry) {
    if (reason === 'outOfScope') return copy.changed;
    if (reason === 'invalidRow' && !entry.questions.length) return copy.invalidScore;
    if (reason === 'invalidAnswers' || reason === 'invalidRow' || reason === 'duplicateRow') {
      const number = response.questionIndex;
      const question = Number.isInteger(number) && entry.questions[number - 1];
      return question ? copy.invalidAnswer(number, question.question) : copy.entryFailed;
    }
  }
  if (['invalidRow', 'duplicateRow', 'outOfScope'].includes(reason) && Number.isInteger(response.rowNumber)) {
    return copy[reason](response.rowNumber);
  }
  if (reason === 'invalidAnswers' && Number.isInteger(response.rowNumber)) {
    return copy.invalidAnswers(response.rowNumber, response.questionIndex);
  }
  if (['invalidCategory', 'duplicateCategory', 'invalidTemplate', 'inactiveImporter', 'invalidItem', 'invalidWeight', 'invalidImporter', 'invalidScope', 'duplicateName', 'changed',
    'locked', 'forbidden', 'unavailable', 'invalidTable', 'singleSheet', 'noTargets'].includes(reason)) return copy[reason];
  return response && response.status === 'forbidden' ? copy.forbidden : fallback;
}

function closeState() {
  return { editing: false, draft: null, templateIndex: 0, picker: '', pickerOptions: [], pickerValue: [], importerLabels: [], targetCount: '',
    manual: null, search: '', legacy: false, templates: [], templateName: '', questionViews: [],
    preview: null, scoreRows: [], selectedItem: null };
}

function nextEntrySession(panel) {
  panel._entrySession = (panel._entrySession || 0) + 1;
  return panel._entrySession;
}

function isCurrentEntry(panel, event) {
  const { manual, busy } = panel.data;
  const dataset = event && event.currentTarget && event.currentTarget.dataset;
  return manual && !busy && !panel._leaving && !panel._hidden && panel._mounted !== false &&
    dataset && Number(dataset.entrySession) === manual.entrySession;
}

function questionViews(questions, answers) {
  return (questions || []).map((q, index) => {
    const scoreChoices = Array.from(new Set((q.scoreOptions || []).map(String)));
    const hasOptions = scoreChoices.length > 0;
    return {
      index, inputType: q.minValue < 0 ? 'text' : 'digit', rawTitle: q.question || '',
      title: q.question ? copy.questionHeader(index + 1, q.question) : copy.questionNumber(index + 1), weight: copy.questionWeight(q.weight),
      range: hasOptions ? copy.questionOptions(scoreChoices) : copy.questionRange(q.minValue, q.maxValue, q.stepValue, q.startValue),
      hasOptions, scoreChoices, value: answers && answers[index] != null ? String(answers[index]) : ''
    };
  });
}

function importersOf(item) {
  if (!item) return [];
  if (item.importers) return item.importers;
  return item.importerId ? [{ kind: item.importerKind, id: item.importerId, label: item.importerLabel }] : [];
}

function roleView(row) {
  if (row.entryTypeLabel) {
    const tags = [{ kind: 'identity', text: row.entryTypeLabel }];
    if (row.groupName) tags.push({ kind: 'workGroup', text: row.groupName });
    return { label: row.entryLabel, tags, description: row.description || '' };
  }
  const tags = roleTags(row.roleView || {
    assignmentNatureLabel: row.assignmentNatureLabel, departmentName: row.department,
    workGroupName: row.workGroup || row.work_group, identityCategoryName: row.identity || row.identityCategory
  }, row.name);
  if (row.roleView) {
    const group = tags.find(tag => tag.kind === 'workGroup');
    if (group) group.text = row.roleView.workGroupName;
    if (row.roleView.roleName) tags.push({ kind: 'role', text: row.roleView.roleName });
  }
  return { label: row.entryLabel || (tags.length && row.name ? row.name : row.label || row.name || ''), tags };
}

function importerViews(importers, options) {
  const directory = new Map();
  if (options && importers.length) {
    for (const row of options.members) directory.set('assignment:' + (row.assignmentId || row.id), row);
    for (const row of options.admins) directory.set('admin:' + row.id, row);
  }
  return importers.map(row => {
    const key = row.kind + ':' + row.id;
    const view = roleView(directory.get(key) || row);
    return { key, label: view.label || row.label || copy.importerUnavailable, tags: view.tags };
  });
}

function itemReference(item) {
  return { activityId: item.activityId, itemId: item.id, revision: item.revision };
}

function changed(result) {
  return result && result.status === 'invalid_params' && result.reason === 'changed';
}

function entryDirty(baseline, manual, position, value) {
  return baseline.some((original, i) => {
    const current = i === position ? value : manual.questions.length ? manual.questions[i].value : manual.score;
    if (original === current) return false;
    if (original === '' || !String(current).trim()) return true;
    return Number(original) !== Number(current);
  });
}

function alert(content, confirmText) {
  return appToast.showModal({ title: copy.title, content, showCancel: !!confirmText, confirmText });
}

function top(panel) {
  if (panel.data.personal) {
    panel.triggerEvent('requesttop');
    return;
  }
  wx.pageScrollTo({ scrollTop: 0, duration: 0 });
}

function withSourceLines(file) {
  const table = [file.headers];
  file.rows.forEach((row, index) => {
    const number = (file.rowNumbers || [])[index];
    if (Number.isInteger(number) && number <= 100000) {
      while (table.length < number - 1) table.push([]);
    }
    table.push(row);
  });
  return table;
}

Component({
  behaviors: [require('../../utils/operationEvents').use('answer cancel chooseFile chooseTemplate closeEntry confirmImport discardPreview download openEntry openPicker openScores reload remove save saveEntry selectScope selectTemplate'), pageKeyboardBehavior],
  options: { styleIsolation: 'apply-shared' },
  properties: {
    initialActivityId: String,
    personal: Boolean,
    combined: Boolean,
    saveCategoryLabel: String
  },
  data: {
    copy, scopes: [copy.allTargets, copy.selectedTargets], peopleSearch, objectSearch, noMatchingObjects, busy: false, failed: false,
    activities: [], activity: null, groups: [], ...closeState()
  },

  observers: {
    initialActivityId(value) {
      if (!this._mounted || !this.data.combined || (this.data.activity || {}).id === value) return;
      orgSession.invalidateRequests(this);
      this._items = [];
      this._options = null;
      this._rows = null;
      this._displayRows = null;
      this.setData({ busy: false, failed: false, activity: null, groups: [], ...closeState() });
      if (value) return this.reload(value);
    },
    'picker,busy,editing,selectedItem': function(picker, busy, editing, selectedItem) {
      this.triggerEvent('statechange', { visible: Boolean(picker), busy: Boolean(busy && !this._readingDirectory), editing: !!(editing || selectedItem) });
    }
  },

  lifetimes: {
    attached() {
      this._mounted = true;
      orgSession.consume(this);
      if (this.data.combined && !this.data.initialActivityId) return;
      if (this.data.personal && typeof getCurrentPages === 'function') {
        const pages = getCurrentPages();
        const host = pages[pages.length - 1];
        const directory = host && host.takeObjectiveDirectory && host.takeObjectiveDirectory();
        if (directory) {
          this.displayDirectory(directory, this.data.initialActivityId);
          return;
        }
      }
      return this.reload(this.data.initialActivityId || '');
    },
    detached() {
      this._mounted = false;
      clearTimeout(this._keyboardTimer);
      orgSession.invalidateRequests(this);
      this.triggerEvent('statechange', { visible: false, busy: false });
    }
  },

  pageLifetimes: {
    show() {
      this._hidden = false;
      if (orgSession.hasChanged(this)) {
        orgSession.invalidateRequests(this);
        this._options = null;
        this._items = [];
        this._rows = null;
        this._displayRows = null;
        this._pendingMessage = '';
        this.setData({ busy: false, activity: null, activities: [], groups: [], ...closeState() });
        if (!this.data.combined || this.data.initialActivityId) return this.reload(this.data.initialActivityId || '');
        return;
      }
      if (this._pendingMessage) {
        const message = this._pendingMessage;
        this._pendingMessage = '';
        alert(message);
      }
    },
    hide() {
      this._hidden = true;
      if (this.data.manual) this.setData({ 'manual.entrySession': nextEntrySession(this) });
      if (this._leaving) orgSession.beginRequest(this, 'leaveEditor');
    }
  },

  methods: {
    selectScope(event) {
      if (!this.data.busy) this.setData({ 'draft.scope': Number(event.detail.value) === 1 ? 'selected' : 'all' });
    },

    selectTemplate(event) {
      const template = this.data.templates[Number(event.detail.value)];
      if (!template) return this.notify(copy.invalidTemplate);
      this.chooseTemplate({ currentTarget: { dataset: { id: template.id } } });
    },

    publishCategories(activityId, groups, ready) {
      if (!this.data.combined) return;
      const assignments = {};
      if (ready && activityId) {
        for (const item of this._items) {
          if (item.activityId !== activityId || !item.ruleId || !item.canImport) continue;
          const key = 'rule:' + item.ruleId;
          if (!assignments[key]) assignments[key] = [];
          assignments[key].push({ id: item.id, name: copy.scopedName(item.templateName || item.name, item.scopeLabel), locked: item.locked });
        }
      }
      this.triggerEvent('categories', { activityId, groups, ready, assignments });
    },

    notify(message) {
      if (this._hidden) this._pendingMessage = message;
      else alert(message);
    },

    invalidateEntry() {
      const activityId = this.data.activity && this.data.activity.id;
      this._items = [];
      this._rows = this._options = this._displayRows = this._entryBaseline = null;
      this.publishCategories(activityId, [], false);
      this.setData({ failed: true, activity: null, activities: [], groups: [], ...closeState() });
    },

    async run(fallback, action, directoryOnly = false) {
      if (this.data.busy) return;
      const token = orgSession.beginRequest(this, 'objective');
      const current = () => orgSession.isRequestCurrent(this, token);
      this._readingDirectory = directoryOnly;
      // 锁定录入时结束原输入，取消确认或校验失败后不再接收旧控件的事件。
      const lock = { busy: true };
      if (this.data.manual) lock['manual.entrySession'] = nextEntrySession(this);
      this.setData(lock);
      try {
        await action(current);
      } catch (error) {
        if (!current() || (error && error.silent)) return;
        const result = error && error.data;
        if (result && (result.status === 'forbidden' || result.reason === 'forbidden')) this.invalidateEntry();
        this.notify(reasonText(result, fallback, this.data.manual && this.data.selectedItem));
      } finally {
        if (current()) {
          this._readingDirectory = false;
          this.setData({ busy: false });
        }
      }
    },

    async readDirectory(current, activityId) {
      const combined = this.data.combined;
      const response = await callFunction({ name: 'listObjectiveScoreItems', data: combined ? { activityId } : {} });
      if (!current()) return;
      if (response.status !== 'success' || !Array.isArray(response.activities) || !Array.isArray(response.items)) {
        throw { data: response };
      }
      const personal = this.data.personal;
      let items, activities;
      if (personal) {
        ({ items, activities } = readPersonalDirectory(response));
      } else {
        items = response.items.filter(item => item.canImport || item.canManage);
        const assigned = new Set(items.map(item => item.activityId));
        activities = response.activities.filter(row => row.canManage || assigned.has(row.id));
      }
      return { items, activities };
    },

    async directory(current, activityId, afterImport) {
      const directory = await this.readDirectory(current, activityId);
      if (!current()) return;
      if (afterImport) {
        const original = this.data.manual && this._options.targets.find(row => row.id === this.data.manual.id);
        const targets = await this.optionsFor(this.data.selectedItem, current, true, directory);
        if (!current()) return;
        if (!Number.isSafeInteger(afterImport.revision) || this._options.item.revision < afterImport.revision) throw new Error();
        const checked = reviewEntryRows(afterImport.rows, targets, original);
        if (!checked) throw new Error();
        for (const [index, row] of afterImport.rows.entries()) {
          const storedRow = checked.entries[index];
          if (storedRow.score !== row.score ||
            (row.answers && JSON.stringify(storedRow.answers) !== JSON.stringify(row.answers))) throw new Error();
        }
        this.renderScores(this._options.item, targets, afterImport.search);
        if (original && (this.data.personal || this.data.combined)) return;
      } else this.displayDirectory(directory, activityId);
      if (!this.data.combined || afterImport) top(this);
    },

    displayDirectory({ items, activities }, activityId, keepSelection = false) {
      const { personal, combined } = this.data;
      const activity = activities.find(item => item.id === activityId) || (!combined && activities[0]) || null;
      this._items = items.map(item => Object.assign({}, item, {
        canManage: !personal && item.canManage,
        displayName: copy.scopedName(item.name, item.scopeLabel),
        progress: copy.progress(item.importedCount, item.targetCount)
      }));
      this._options = null;
      this._rows = null;
      const { groups } = this.itemsFor(activity);
      this.setData({ activities, activity, groups: combined ? [] : groups, failed: false, ...(keepSelection ? {} : closeState()) });
      this.publishCategories(activityId, groups, true);
      if (personal) this.triggerEvent('directorychange', { available: activities.length > 0 });
    },

    itemsFor(activity) {
      const directory = new Map();
      const personal = this.data.personal && !this.data.combined;
      for (const item of this._items) {
        if (!activity || item.activityId !== activity.id || (this.data.combined && item.ruleId)) continue;
        const key = item.categoryId ? 'category:' + item.categoryId : 'legacy:' + item.id;
        if (!directory.has(key)) directory.set(key, {
          key, id: item.id, name: item.categoryName || item.name,
          canAdd: !!item.categoryId && item.canManage && !item.locked,
          labels: item.canManage ? importerViews(importersOf(item)) : [], rules: []
        });
        const group = directory.get(key);
        const rule = { id: item.id, name: item.name, canManage: item.canManage, canImport: item.canImport,
          canDelete: item.canDelete, locked: item.locked, weight: item.weight, scope: item.scope, scopeLabel: item.scopeLabel || '',
          progress: !personal || item.targetCount > 0 || item.importedCount > 0 ? item.progress : '',
          templateName: personal && item.ruleId && item.templateName === item.name ? '' : item.templateName || '',
          questionCount: copy.questionCount((item.questions || []).length || 1) };
        if (this.data.combined) {
          rule.tags = [
            { className: 'tag-scope', label: rule.scope === 'all' ? copy.allTargets : copy.selectedTargets },
            { className: 'tag-target', label: [rule.templateName, rule.questionCount].filter(Boolean).join(' · ') },
            { className: 'tag-weight', label: copy.weight + ' ' + rule.weight }
          ];
        }
        group.rules.push(rule);
        group.count = copy.ruleCount(group.rules.length);
      }
      return { groups: Array.from(directory.values()) };
    },

    reload(initial) {
      const id = typeof initial === 'string' ? initial : this.data.combined ? this.data.initialActivityId : (this.data.activity || {}).id;
      if (this.data.combined && !id) return;
      if (this.data.busy) return;
      this.publishCategories(id, [], false);
      return this.run(copy.loadFailed, async current => {
        try {
          await this.directory(current, id);
        } catch (error) {
          if (current()) this.setData({ failed: true, activities: [], activity: null, groups: [], ...closeState() });
          throw error;
        }
      }, true);
    },

    changeActivity(event) {
      if (this.data.busy || this.data.draft || this.data.selectedItem) return;
      const activity = this.data.activities.find(row => row.id === event.detail.activityId);
      if (!activity) return this.notify(copy.unavailable);
      this.setData({ activity, ...this.itemsFor(activity), ...closeState() });
    },

    async readOptions(item, current) {
      const response = await callFunction({ name: 'getObjectiveScoreOptions',
        data: { activityId: this.data.activity.id, itemId: item ? item.id : '' } });
      if (!current()) return;
      if (response.status !== 'success' || !Array.isArray(response.targets)) throw { data: response };
      return response;
    },

    async optionsFor(item, current, importing, snapshot) {
      let response = await this.readOptions(item, current);
      if (!current()) return [];
      if (!importing && item && item.revision !== response.revision) throw { data: { reason: 'changed' } };
      const { selectedItem, search } = this.data;
      const refresh = importing && (snapshot || item.revision !== response.revision || !entryScopeMatches(item, response.targets));
      if (refresh) {
        let directory = snapshot || await this.readDirectory(current, item.activityId);
        if (!current()) return [];
        // 名单和分数可能跨过另一人的保存。只重读较旧的一方，最多追加两次读，绝不重发写入。
        let next, latest;
        for (let retry = 0; retry <= 2; retry++) {
          next = directory.activities.find(row => row.id === item.activityId);
          latest = directory.items.find(row => row.id === item.id && row.activityId === item.activityId);
          if ((next && next.locked) || (latest && latest.locked)) throw { data: { reason: 'locked' } };
          if (!next || !latest || !latest.canImport || !Number.isSafeInteger(latest.revision) ||
              !Number.isSafeInteger(response.revision) || Math.min(latest.revision, response.revision) < item.revision) {
            throw { data: { reason: 'changed' } };
          }
          if (latest.revision === response.revision) break;
          if (retry === 2) throw { data: { reason: 'changed' }, unstable: true };
          if (latest.revision > response.revision) response = await this.readOptions(item, current);
          else directory = await this.readDirectory(current, item.activityId);
          if (!current()) return [];
        }
        const advanced = item.revision !== response.revision;
        const valid = advanced ? sameEntryTask(item, latest, this.data.activity, next, response)
          : refreshedEntry(directory.items, item, response.targets);
        if (!valid || this.data.draft || (!advanced && (this.data.manual || this.data.preview))) throw { data: { reason: 'changed' } };
        this.displayDirectory(directory, item.activityId, !!selectedItem);
        item = this._items.find(row => row.id === latest.id);
      }
      const scope = importing && !item.ruleId && item.scope === 'selected' ? new Set(item.targetIds) : null;
      const directory = importing && this.data.activity.targetKind === 'assignment'
        ? objectiveRoleRows(response.targets, groupWithDepartment) : response.targets;
      const allowed = directory.filter(row => !scope || scope.has(row.id));
      const targets = importing ? entryRows(allowed, copy, this.data.activity.targetKind) : allowed;
      this._options = { item, templates: importing ? [] : response.templates || [], members: importing ? [] : response.members || [], admins: importing ? [] : response.admins || [], targets,
        excludedScoreCount: Number(response.excludedScoreCount || 0) };
      if (refresh && selectedItem && !this.data.manual && !this.data.preview) this.renderScores(item, targets, search);
      return targets;
    },

    // 只读回最新名单和分数。原确认已失效，必须由录入人重新操作才会再次发送保存请求。
    async recoverEntry(current, rows) {
      const { selectedItem, manual, search } = this.data;
      const original = manual && this._options.targets.find(row => row.id === manual.id);
      try {
        const targets = await this.optionsFor(selectedItem, current, true);
        if (!current()) return;
        const item = this._options.item;
        const checked = item.revision > selectedItem.revision && reviewEntryRows(rows, targets, original);
        if (!checked) throw { data: { reason: 'changed' } };
        if (manual) {
          const target = checked.entries[0];
          this._entryBaseline = manual.questions.length
            ? manual.questions.map((_, i) => target.answers && target.answers[i] != null ? String(target.answers[i]) : '')
            : [target.score == null ? '' : String(target.score)];
          this.setData({ selectedItem: item, ...this.filteredScores(targets, search),
            'manual.currentScore': target.score, 'manual.dirty': entryDirty(this._entryBaseline, manual) });
          this.notify(copy.entryRefreshed);
        } else {
          this.renderPreview(item, rows, checked.entries, checked.overwritten);
          this.notify(copy.previewRefreshed);
        }
      } catch (error) {
        if (!current()) return;
        if (error.unstable && (manual || this.data.preview)) {
          this._options.pendingReview = true;
          return this.notify(copy.refreshUnstable);
        }
        this.invalidateEntry();
        this.notify(reasonText(error.data, copy.changed));
      }
    },

    async confirmDeparture() {
      if ((this.data.busy && !this._readingDirectory) || this._leaving || this.data.picker || this._hidden) return false;
      const { draft, manual, preview } = this.data;
      if (draft || (manual && manual.dirty) || preview) {
        const token = orgSession.beginRequest(this, 'leaveEditor');
        this._leaving = true;
        try {
          const decision = await alert(preview ? copy.discardPreviewConfirm : copy.discardConfirm, copy.confirmDiscard);
          if (!decision.confirm || !orgSession.isRequestCurrent(this, token) || this._hidden || this.data.busy) return false;
          if (draft !== this.data.draft || manual !== this.data.manual || preview !== this.data.preview) return false;
        } finally {
          this._leaving = false;
        }
      }
      return true;
    },

    async leaveEditor() {
      if (this.data.busy || !await this.confirmDeparture()) return false;
      if (this.data.selectedItem || this.data.draft) this.cancel();
      return true;
    },

    cancel() {
      if (this.data.busy) return;
      this._displayRows = null;
      this._options = null;
      this._rows = null;
      this.setData(closeState());
      top(this);
    },

    openEditor(event) {
      const { id, parent } = event.currentTarget.dataset;
      const source = (id || parent) && this._items.find(row => row.id === (id || parent));
      const item = id ? source : null;
      const activity = this.data.activity;
      if (!source || source.ruleId || !activity || !activity.canManage || ((id || parent) && (!source || !source.canManage ||
        source.activityId !== activity.id || (parent && !source.categoryId)))) return this.notify(copy.forbidden);
      if (activity.locked || (source && source.locked)) return this.notify(copy.locked);
      return this.run(copy.loadFailed, async current => {
        const targets = await this.optionsFor(item, current, false);
        if (!current()) return;
        if (!targets.length) return this.notify(copy.noTargets);
        const available = new Set(targets.map(row => row.id));
        const importers = importersOf(source);
        const draft = {
          categoryId: source && source.categoryId || '', categoryName: source ? source.categoryName || source.name : '',
          importers: importers.map(({ kind, id }) => ({ kind, id })),
          ...(parent ? { categoryItemId: source.id, categoryRevision: source.revision } : {}),
          ...(item ? { ...itemReference(item), name: item.name, weight: String(item.weight),
            scope: item.scope, targetIds: item.targetIds.filter(key => available.has(key)) }
            : { activityId: activity.id, name: '', weight: '1', scope: 'all', targetIds: [] })
        };
        const templates = this._options.templates.filter(row => row.questions && row.questions.length)
          .map(row => ({ id: row.id, name: row.name, count: copy.questionCount(row.questions.length) }));
        const templateIndex = Math.max(0, templates.findIndex(row => item && item.templateId === row.id));
        this.setData({ draft, editing: true, templates, templateIndex, legacy: !!item && !item.templateId, importerLabels: importerViews(importers, this._options),
          questionViews: questionViews(item && item.questions), templateName: item && item.templateName || '',
          targetCount: copy.targetCount(draft.targetIds.length) });
        top(this);
      });
    },

    typeField(event) {
      if (this.data.busy) return;
      const field = event.currentTarget.dataset.field;
      if (['name', 'weight', 'categoryName'].includes(field)) this.setData({ ['draft.' + field]: event.detail.value });
    },

    chooseTemplate(event) {
      if (this.data.busy) return;
      const id = event.currentTarget.dataset.id;
      const template = this._options.templates.find(row => row.id === id);
      const saved = this._items.find(item => item.id === this.data.draft.itemId);
      if (!template && !saved) return this.notify(copy.invalidTemplate);
      const source = template || saved;
      const selected = template ? template.id : saved.templateId;
      this.setData({ templateIndex: Math.max(0, this.data.templates.findIndex(row => row.id === selected)),
        'draft.templateId': template ? template.id : '',
        'draft.templateSignature': template ? template.signature : '',
        templateName: template ? template.name : saved.templateName || '', questionViews: questionViews(source.questions) });
    },

    openPicker(event) {
      if (this.data.busy || this.data.picker) return;
      const picker = event.currentTarget.dataset.picker;
      const draft = this.data.draft;
      const importer = picker !== 'targets';
      if (importer && draft.categoryItemId) return this.notify(copy.forbidden);
      const admin = picker === 'admin';
      const options = importer ? (admin ? this._options.admins : this._options.members) : this._options.targets;
      const pickerValue = importer ? draft.importers.filter(row => row.kind === picker).map(row => row.id) : draft.targetIds;
      if (!options.length && !pickerValue.length) return this.notify(importer ? copy.noImporters : copy.noTargets);
      const pickerOptions = admin ? options.map(row => ({ id: row.id, name: row.name })) : options;
      const token = orgSession.beginRequest(this, 'picker');
      clearTimeout(this._keyboardTimer);
      const reveal = () => {
        clearTimeout(this._keyboardTimer);
        if (orgSession.isRequestCurrent(this, token) && this.data.draft === draft && !this.data.picker) {
          this.setData({ picker, pickerValue, pickerOptions, pickerLevel: admin ? 'person' : 'assignment' });
          orgSession.beginRequest(this, 'picker');
        }
      };
      this._keyboardTimer = setTimeout(reveal, 300);
      wx.hideKeyboard({ complete: reveal });
    },

    closePicker() {
      this.setData({ picker: '', pickerValue: [], pickerOptions: [] });
    },

    confirmPicker(event) {
      const ids = event.detail.keys || event.detail.ids || [];
      const patch = { picker: '', pickerValue: [], pickerOptions: [] };
      if (this.data.picker !== 'targets') {
        const kind = this.data.picker;
        const selected = new Set(ids);
        const retained = this.data.draft.importers.filter(row => row.kind !== kind);
        const next = this.data.pickerOptions.filter(row => selected.has(row.assignmentId || row.id));
        const selectedRows = next.map(row => ({ ...row, kind, id: row.assignmentId || row.id }));
        patch.importerLabels = this.data.importerLabels.filter((_, index) => this.data.draft.importers[index].kind !== kind)
          .concat(importerViews(selectedRows));
        patch['draft.importers'] = retained.concat(selectedRows.map(row => ({ kind, id: row.id })));
      } else {
        patch['draft.targetIds'] = ids;
        patch.targetCount = copy.targetCount(ids.length);
      }
      this.setData(patch);
    },

    save() {
      const draft = this.data.draft;
      const name = draft.name.trim();
      const weight = parseDecimal(draft.weight, 10000);
      if (!name || [...name].length > 60) return this.notify(copy.invalidItem);
      if (!weight) return this.notify(copy.invalidWeight);
      const categoryName = draft.categoryName.trim();
      if (!categoryName || [...categoryName].length > 60) return this.notify(copy.invalidCategory);
      if (!draft.categoryItemId) {
        if (!draft.importers.length) return this.notify(copy.invalidImporter);
        const assignments = new Set(this._options.members.map(row => row.assignmentId || row.id));
        const admins = new Set(this._options.admins.map(row => row.id));
        if (draft.importers.some(row => !(row.kind === 'admin' ? admins : assignments).has(row.id))) {
          return this.notify(copy.inactiveImporter);
        }
      }
      if (!draft.itemId && !draft.templateId) return this.notify(this.data.templates.length ? copy.invalidTemplate : copy.noTemplates);
      const selected = draft.scope === 'selected';
      const targetIds = selected ? draft.targetIds : [];
      if (selected && !targetIds.length) return this.notify(copy.invalidScope);
      const keep = new Set(targetIds);
      const previous = this._items.find(item => item.id === draft.itemId);
      const recorded = this._options.targets.filter(row => row.score != null);
      const excluded = this._options.excludedScoreCount;
      const reset = previous && draft.templateId && draft.templateSignature !== previous.templateSignature
        ? recorded.length + excluded : 0;
      const removed = previous && selected ? excluded + recorded.filter(row => !keep.has(row.id)).length : 0;
      const payload = { ...draft, categoryName, name, weight, targetIds, confirmRemoval: removed > 0, confirmReset: reset > 0 };
      if (draft.categoryItemId) {
        delete payload.importers;
        delete payload.categoryName;
      }
      if (!draft.templateId) {
        delete payload.templateId;
        delete payload.templateSignature;
      }
      return this.run(copy.saveFailed, async current => {
        if (reset && !(await alert(copy.confirmReset(previous.name, reset), copy.resetTemplate)).confirm) return;
        if (!reset && removed && !(await alert(copy.scopeConfirm(previous.name, removed), copy.confirmScope)).confirm) return;
        if (current()) await this.write(current, 'save', 'saveObjectiveScoreItem', payload);
      });
    },

    remove(event) {
      const item = this._items.find(row => row.id === event.currentTarget.dataset.id);
      if (!item || item.ruleId || !this.data.activity || item.activityId !== this.data.activity.id || !item.canManage || item.canDelete === false) return this.notify(copy.forbidden);
      if (item.locked) return this.notify(copy.locked);
      return this.run(copy.deleteFailed, async current => {
        const last = item.categoryId && !this._items.some(rule => rule.activityId === item.activityId
          && rule.id !== item.id && rule.categoryId === item.categoryId);
        const answer = await alert(last ? copy.deleteLastConfirm(item.name, item.categoryName)
          : copy.deleteConfirm(item.name), copy.confirmDelete);
        if (answer.confirm && current()) await this.write(current, 'delete', 'deleteObjectiveScoreItem',
          { ...itemReference(item), confirmLast: Boolean(last) });
      });
    },

    async write(current, action, name, data) {
      const [failure, unknown, refreshFailed] = failures[action];
      const entry = action === 'entry' && this.data.selectedItem;
      let result;
      try {
        result = await callFunction({ name, data });
      } catch (error) {
        if (!current() || error.silent) return;
        result = error.data;
      }
      if (!current()) return;
      if (!result || result.status !== 'success') {
        if (changed(result) && (entry || action === 'import')) return this.recoverEntry(current, data.rows);
        const rejected = result && ['forbidden', 'invalid_params', 'rate_limited'].includes(result.status);
        if (!rejected || result.status === 'forbidden' || ['changed', 'unavailable', 'locked', 'forbidden'].includes(result.reason)) this.invalidateEntry();
        this.notify(rejected ? reasonText(result, failure, entry) : unknown);
        return;
      }
      this.triggerEvent('scoreschanged');
      try {
        const afterImport = action === 'import' || action === 'entry'
          ? { revision: result.revision, rows: data.rows, search: this.data.search } : null;
        await this.directory(current, data.activityId, afterImport);
        if (!current() || afterImport) return;
        const item = this._items.find(row => row.id === (result.itemId || data.itemId));
        if (action === 'delete' ? item : (!item || item.revision !== result.revision)) throw new Error();
      } catch (_) {
        if (!current()) return;
        this.publishCategories(data.activityId, [], false);
        this.setData({ failed: true, groups: [], ...closeState() });
        this.notify(refreshFailed);
      }
    },

    openScores(event) {
      const item = this._items.find(row => row.id === event.currentTarget.dataset.id);
      if (!item || !this.data.activity || item.activityId !== this.data.activity.id || (!item.canManage && !item.canImport)) return this.notify(copy.forbidden);
      return this.run(copy.loadFailed, async current => {
        const targets = await this.optionsFor(item, current, true);
        if (!current()) return;
        if (!targets.length) return this.notify(copy.noTargets);
        this.renderScores(this._options.item, targets);
        top(this);
      });
    },

    renderScores(item, targets, search = '') {
      this._rows = null;
      this.showScoreList({ selectedItem: { ...item, questions: item.questions || [] }, preview: null, manual: null,
        ...this.filteredScores(targets, search) });
    },

    showScoreList(patch) {
      const { manual, personal, combined, selectedItem, search } = this.data;
      if (!manual || (!personal && !combined)) return this.setData(patch);
      this.setData(patch, () => {
        if (this._hidden || this._mounted === false || this._entrySession !== manual.entrySession ||
            this.data.manual || this.data.preview || !this.data.selectedItem ||
            this.data.selectedItem.id !== selectedItem.id || this.data.search !== search) return;
        const index = this.data.scoreRows.findIndex(row => row.id === manual.id);
        if (index < 0) return top(this);
        this.triggerEvent('entryreturn', { index, id: manual.id });
      });
    },

    filteredScores(targets, search) {
      const keyword = search.trim().toLowerCase();
      this._displayRows = (keyword ? targets.filter(objectiveRoleFilter(targets, keyword)) : targets)
        .map(row => ({ id: row.id, ...roleView(row), score: row.score }));
      // 保存或重读后顺序可能改变，按当前筛选结果保留至刚录入的那一页。
      const manual = this.data.manual;
      const index = manual ? this._displayRows.findIndex(row => row.id === manual.id) : -1;
      const count = Math.max(1, Math.ceil((index + 1) / SCORE_PAGE_SIZE)) * SCORE_PAGE_SIZE;
      return { search, scoreRows: this._displayRows.slice(0, count) };
    },

    searchScores(event) {
      if (this.data.busy || this.data.manual || this.data.preview || !this._options) return;
      this.setData(this.filteredScores(this._options.targets, event.detail.value));
    },

    loadMoreScores() {
      const offset = this.data.scoreRows.length;
      if (this.data.manual || !this.data.selectedItem || !this._displayRows || this._displayRows.length <= offset) return;
      const patch = {};
      this._displayRows.slice(offset, offset + SCORE_PAGE_SIZE).forEach((row, index) => { patch['scoreRows[' + (index + offset) + ']'] = row; });
      this.setData(patch);
    },

    openEntry(event) {
      if (this.data.manual || this.data.busy || this._hidden || this._leaving || this._mounted === false) return;
      const item = this.data.selectedItem;
      if (!item || !item.canImport || item.locked) return this.notify(item && item.locked ? copy.locked : copy.forbidden);
      const target = this._options.targets.find(row => row.id === event.currentTarget.dataset.id);
      if (!target || this.data.preview) return this.notify(copy.changed);
      const questions = questionViews(item.questions, target.answers);
      const score = target.score == null ? '' : String(target.score);
      this._entryBaseline = questions.length ? questions.map(question => question.value) : [score];
      const subject = roleView(target);
      this.setData({ manual: { id: target.id, label: subject.label, title: copy.manualTitle(subject.label), tags: subject.tags,
        description: subject.description || '',
        entrySession: nextEntrySession(this), questions, score, currentScore: target.score, dirty: false } });
      top(this);
    },

    async closeEntry(event) {
      if (!isCurrentEntry(this, event)) return;
      if (this.data.manual.dirty && (!await this.confirmDeparture() || !isCurrentEntry(this, event))) return;
      this.showScoreList({ manual: null });
    },

    answer(event) {
      if (!isCurrentEntry(this, event)) return;
      const manual = this.data.manual;
      const { index, value } = event.currentTarget.dataset;
      const position = index == null ? 0 : Number(index);
      if (manual.questions.length ? (index == null || !manual.questions[position]) : index != null) return;
      const field = index == null ? 'manual.score' : 'manual.questions[' + position + '].value';
      const next = value == null ? event.detail.value : String(value);
      const dirty = entryDirty(this._entryBaseline, manual, position, next);
      const patch = { [field]: next, 'manual.dirty': dirty };
      if (manual.invalidIndex === position) patch['manual.invalidIndex'] = -1;
      this.setData(patch);
    },

    saveEntry(event) {
      if (!isCurrentEntry(this, event)) return;
      const { manual, selectedItem } = this.data;
      if (!selectedItem || !selectedItem.canImport) return this.notify(copy.forbidden);
      if (selectedItem.locked) return this.notify(copy.locked);
      const row = { targetId: manual.id, rowNumber: 2 };
      if (manual.questions.length) {
        const parsed = parseAnswers(manual.questions.map(question => question.value), selectedItem.questions);
        const index = parsed.invalidIndex;
        if (index >= 0) {
          const session = nextEntrySession(this);
          this.setData({ 'manual.invalidIndex': index, 'manual.entrySession': session });
          return alert(copy.invalidAnswer(index + 1, selectedItem.questions[index].question)).then(result => {
            if (result && result.confirm && !this._hidden && !this._leaving && this._mounted !== false &&
                this.data.manual && this.data.manual.entrySession === session && this.data.manual.invalidIndex === index) {
              this.triggerEvent('entryerror', { index, session });
            }
          });
        }
        row.answers = parsed.answers;
        row.score = parsed.score;
      } else {
        row.score = parseDecimal(manual.score, 1000000);
        if (row.score === null) return this.notify(copy.invalidScore);
      }
      const payload = { ...itemReference(selectedItem), rows: [row], confirm: false };
      return this.run(copy.entryFailed, async current => {
        if (this._options.pendingReview) return this.recoverEntry(current, payload.rows);
        const session = this.data.manual.entrySession;
        const isCurrent = () => current() && !this._hidden && this.data.manual &&
          this.data.manual.entrySession === session;
        const result = await callFunction({ name: 'importObjectiveScores', data: payload });
        if (!isCurrent()) return;
        if (changed(result)) return this.recoverEntry(current, payload.rows);
        if (result.status === 'forbidden' || result.reason === 'forbidden') this.invalidateEntry();
        if (result.status !== 'success') return this.notify(reasonText(result, copy.entryFailed, selectedItem));
        if (result.revision !== selectedItem.revision || result.count !== 1) return this.notify(copy.changed);
        const overwrite = result.overwrittenCount > 0;
        const answer = await alert(copy.manualConfirm(manual.label, overwrite), overwrite ? copy.confirmReplace : copy.confirmSave);
        if (answer.confirm && isCurrent()) await this.write(current, 'entry', 'importObjectiveScores', { ...payload, confirm: true });
      });
    },

    download() {
      let item = this.data.selectedItem;
      if (!item.canImport || item.locked) return this.notify(item.locked ? copy.locked : copy.forbidden);
      return this.run(copy.downloadFailed, async current => {
        if (item.ruleId) {
          await this.optionsFor(item, current, true);
          if (!current()) return;
          item = this._options.item;
        }
        let table;
        try {
          table = buildRows(this._options.targets, copy, item.questions, this.data.activity.targetKind);
        } catch (error) {
          if ([copy.missingName, copy.missingMatchCode].includes(error.message)) return this.notify(error.message);
          throw error;
        }
        const [header, ...rows] = table;
        await saveAndShareFile(buildCsv(header, rows), copy.templateName(item.name, item.scopeLabel).slice(0, -4), 'csv');
      });
    },

    chooseFile() {
      const item = this.data.selectedItem;
      if (!item.canImport || item.locked) return this.notify(item.locked ? copy.locked : copy.forbidden);
      return this.run(copy.previewFailed, async current => {
        const selected = await inputFile({ count: 1, type: 'file', extension: ['csv', 'xlsx'] });
        if (!current() || selected.status !== 'success') return;
        const file = selected.value.tempFiles[0];
        const csv = /\.csv$/i.test(file.name);
        const data = await new Promise((resolve, reject) => {
          wx.getFileSystemManager().readFile({ filePath: file.path, encoding: csv ? 'utf8' : 'base64',
            success: response => resolve(response.data), fail: reject });
        });
        if (!current()) return;
        let sheet;
        if (csv) {
          sheet = parseCsvContent(data, { preserveExtraColumns: true });
        } else {
          const parsed = await callFunction({ name: 'parseObjectiveScoreFile', data: {
            ...itemReference(item), fileName: file.name, fileBase64: data
          } });
          if (!current()) return;
          if (parsed.status !== 'success') return this.notify(reasonText(parsed, copy.previewFailed));
          if (!parsed.sheets || parsed.sheets.length !== 1) return this.notify(copy.singleSheet);
          sheet = parsed.sheets[0];
        }
        const latest = await this.optionsFor(item, current, true);
        if (!current()) return;
        const active = this._options.item;
        const { rows, error } = parseRows(withSourceLines(sheet), copy, active.questions, latest, this.data.activity.targetKind);
        if (error) return this.notify(error);
        const checked = reviewEntryRows(rows, latest);
        if (!checked) return this.notify(copy.changed);
        const response = await callFunction({ name: 'importObjectiveScores',
          data: { ...itemReference(active), rows, confirm: false } });
        if (!current()) return;
        if (changed(response)) return this.recoverEntry(current, rows);
        if (response.status === 'forbidden' || response.reason === 'forbidden') this.invalidateEntry();
        if (response.status !== 'success') return this.notify(reasonText(response, copy.previewFailed));
        if (response.revision !== active.revision || response.count !== rows.length) return this.notify(copy.changed);
        this.renderPreview(active, rows, checked.entries, response.overwrittenCount);
      });
    },

    renderPreview(item, rows, entries, overwritten) {
      this._rows = rows;
      this._displayRows = entries.map(target => ({ id: target.id, ...roleView(target), score: target.score, incoming: target.incoming }));
      const preview = { text: copy.importConfirm(item.displayName, rows.length, overwritten),
        button: overwritten ? copy.confirmReplace : copy.confirmImport };
      this.setData({ selectedItem: item, preview, scoreRows: this._displayRows.slice(0, SCORE_PAGE_SIZE) });
      top(this);
    },

    discardPreview() {
      if (!this.data.busy) this.renderScores(this.data.selectedItem, this._options.targets, this.data.search);
      top(this);
    },

    confirmImport() {
      const { preview, selectedItem } = this.data;
      if (!preview || !this._rows) return this.notify(copy.changed);
      const payload = { ...itemReference(selectedItem), rows: this._rows, confirm: true };
      return this.run(copy.importFailed, async current => {
        if (this._options.pendingReview) return this.recoverEntry(current, payload.rows);
        const answer = await alert(preview.text, preview.button);
        if (answer.confirm && current()) await this.write(current, 'import', 'importObjectiveScores', payload);
      });
    }
  }
});
