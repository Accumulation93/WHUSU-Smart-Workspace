'use strict';

const copy = require('../../locales/zh-CN/objectiveScoring');
const { objectSearch, noMatchingObjects } = require('../../locales/zh-CN/scoringExtension');
const { buildRows, parseRows, parseDecimal, parseAnswers } = require('../../utils/objectiveScoreTable');
const { inputFile } = require('../../utils/fileIO');
const { buildCsv, parseCsvContent, saveAndShareFile } = require('../../utils/tableFile');
const { callFunction } = require('../../utils/api');
const appToast = require('../../utils/appToast');
const orgSession = require('../../utils/orgSession');

const failures = {
  entry: [copy.entryFailed, copy.entryUnknown, copy.entrySaved, copy.entryRefreshFailed],
  save: [copy.saveFailed, copy.saveUnknown, copy.saved, copy.saveRefreshFailed],
  import: [copy.importFailed, copy.importUnknown, copy.imported, copy.importRefreshFailed],
  delete: [copy.deleteFailed, copy.deleteUnknown, copy.deleted, copy.deleteRefreshFailed]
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

function questionViews(questions, answers) {
  return (questions || []).map((q, index) => ({
    index, inputType: q.minValue < 0 ? 'text' : 'digit', title: copy.questionHeader(index + 1, q.question), weight: copy.questionWeight(q.weight),
    range: q.scoreOptions && q.scoreOptions.length ? copy.questionOptions(q.scoreOptions)
      : copy.questionRange(q.minValue, q.maxValue, q.stepValue, q.startValue),
    options: q.scoreOptions || [], value: answers && answers[index] != null ? String(answers[index]) : ''
  }));
}

function importersOf(item) {
  if (!item) return [];
  if (item.importers) return item.importers;
  return item.importerId ? [{ kind: item.importerKind, id: item.importerId, label: item.importerLabel }] : [];
}

function importerLabel(row) {
  return row.label || [row.name, row.department, row.identity, row.workGroup].filter(Boolean).join(' · ') || copy.importerUnavailable;
}

function itemReference(item) {
  return { activityId: item.activityId, itemId: item.id, revision: item.revision };
}

function alert(content, confirmText) {
  return appToast.showModal({ title: copy.title, content, showCancel: !!confirmText, confirmText });
}

function top() {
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
  options: { styleIsolation: 'apply-shared' },
  properties: {
    initialActivityId: String,
    personal: Boolean,
    combined: Boolean,
    saveCategoryLabel: String
  },
  data: {
    copy, scopes: [copy.allTargets, copy.selectedTargets], objectSearch, noMatchingObjects, busy: false, failed: false,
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
    hide() { this._hidden = true; }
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
          assignments[key].push({ id: item.id, name: item.templateName || item.name, locked: item.locked });
        }
      }
      this.triggerEvent('categories', { activityId, groups, ready, assignments });
    },

    notify(message) {
      if (this._hidden) this._pendingMessage = message;
      else alert(message);
    },

    async run(fallback, action, directoryOnly = false) {
      if (this.data.busy) return;
      const token = orgSession.beginRequest(this, 'objective');
      const current = () => orgSession.isRequestCurrent(this, token);
      this._readingDirectory = directoryOnly;
      this.setData({ busy: true });
      try {
        await action(current);
      } catch (error) {
        if (current() && !(error && error.silent)) this.notify(reasonText(error && error.data, fallback, this.data.manual && this.data.selectedItem));
      } finally {
        if (current()) {
          this._readingDirectory = false;
          this.setData({ busy: false });
        }
      }
    },

    async directory(current, activityId, afterImport) {
      const combined = this.data.combined;
      const response = await callFunction({ name: 'listObjectiveScoreItems', data: combined ? { activityId } : {} });
      if (!current()) return;
      if (response.status !== 'success' || !Array.isArray(response.activities) || !Array.isArray(response.items)) {
        throw { data: response };
      }
      const personal = this.data.personal;
      const items = response.items.filter(item => item.canImport || (!personal && item.canManage));
      const assigned = new Set(items.map(item => item.activityId));
      const activities = personal
        ? response.activities.filter(row => assigned.has(row.id)).map(row => ({ ...row, canManage: false }))
        : response.activities.filter(row => row.canManage || assigned.has(row.id));
      const activity = activities.find(item => item.id === activityId) || (!combined && activities[0]) || null;
      this._items = items.map(item => Object.assign({}, item, {
        canManage: !personal && item.canManage,
        progress: copy.progress(item.importedCount, item.targetCount)
      }));
      this._options = null;
      this._rows = null;
      const { groups } = this.itemsFor(activity);
      this.setData({ activities, activity, groups: combined ? [] : groups, failed: false, ...closeState() });
      this.publishCategories(activityId, groups, true);
      if (afterImport) {
        const stored = this._items.find(item => item.id === afterImport.itemId);
        if (!stored || stored.revision !== afterImport.revision) throw new Error();
        const targets = await this.optionsFor(stored, current, true);
        if (!current()) return;
        const scores = new Map(targets.map(target => [target.id, target]));
        for (const row of afterImport.rows) {
          const storedRow = scores.get(row.targetId);
          if (!storedRow || storedRow.score !== row.score ||
            (row.answers && JSON.stringify(storedRow.answers) !== JSON.stringify(row.answers))) throw new Error();
        }
        this.renderScores(stored, targets, afterImport.search);
      }
      if (!combined || afterImport) top();
    },

    itemsFor(activity) {
      const directory = new Map();
      for (const item of this._items) {
        if (!activity || item.activityId !== activity.id || (this.data.combined && item.ruleId)) continue;
        const key = item.categoryId ? 'category:' + item.categoryId : 'legacy:' + item.id;
        if (!directory.has(key)) directory.set(key, {
          key, id: item.id, name: item.categoryName || item.name,
          canAdd: !!item.categoryId && item.canManage && !item.locked,
          labels: item.canManage ? importersOf(item).map(importerLabel) : [], rules: []
        });
        const group = directory.get(key);
        const rule = { id: item.id, name: item.name, canManage: item.canManage, canImport: item.canImport,
          canDelete: item.canDelete, locked: item.locked, weight: item.weight, scope: item.scope, progress: item.progress,
          templateName: item.templateName || '', questionCount: copy.questionCount((item.questions || []).length || 1) };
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

    async optionsFor(item, current, importing) {
      const response = await callFunction({ name: 'getObjectiveScoreOptions',
        data: { activityId: this.data.activity.id, itemId: item ? item.id : '' } });
      if (!current()) return [];
      if (response.status !== 'success' || !Array.isArray(response.targets)) throw { data: response };
      if (item && item.revision !== response.revision) throw { data: { reason: 'changed' } };
      const scope = importing && item.scope === 'selected' ? new Set(item.targetIds) : null;
      const targets = response.targets.filter(row => !scope || scope.has(row.id));
      this._options = { templates: importing ? [] : response.templates || [], members: importing ? [] : response.members || [], admins: importing ? [] : response.admins || [], targets,
        excludedScoreCount: Number(response.excludedScoreCount || 0) };
      return targets;
    },

    async leaveEditor() {
      if (this.data.busy || this._leaving || this.data.picker || this._hidden) return false;
      const { draft, manual, preview, selectedItem } = this.data;
      if (!selectedItem && !draft) return true;
      if (draft || manual || preview) {
        const token = orgSession.beginRequest(this, 'leaveEditor');
        this._leaving = true;
        try {
          const decision = await alert(preview ? copy.discardPreviewConfirm : copy.discardConfirm, copy.confirmDiscard);
          if (!decision.confirm || !orgSession.isRequestCurrent(this, token) || this._hidden || this.data.busy) return false;
        } finally {
          this._leaving = false;
        }
      }
      this.cancel();
      return true;
    },

    cancel() {
      if (this.data.busy) return;
      this._displayRows = null;
      this._options = null;
      this._rows = null;
      this.setData(closeState());
      top();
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
        this.setData({ draft, editing: true, templates, templateIndex, legacy: !!item && !item.templateId, importerLabels: importers.map(importerLabel),
          questionViews: questionViews(item && item.questions), templateName: item && item.templateName || '',
          targetCount: copy.targetCount(draft.targetIds.length) });
        top();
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
        patch.importerLabels = this.data.importerLabels.filter((_, index) => this.data.draft.importers[index].kind !== kind)
          .concat(next.map(importerLabel));
        patch['draft.importers'] = retained.concat(next.map(row => ({ kind, id: row.assignmentId || row.id })));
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
      const [failure, unknown, done, refreshFailed] = failures[action];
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
        const rejected = result && ['forbidden', 'invalid_params', 'rate_limited'].includes(result.status);
        if (!rejected || ['changed', 'unavailable', 'locked', 'forbidden'].includes(result.reason)) {
          this._rows = null;
          this.publishCategories(data.activityId, [], false);
          this.setData({ failed: true, groups: [], ...closeState() });
        }
        this.notify(rejected ? reasonText(result, failure, entry) : unknown);
        return;
      }
      this.triggerEvent('scoreschanged');
      try {
        await this.directory(current, data.activityId, action === 'import' || action === 'entry'
          ? { itemId: data.itemId, revision: result.revision, rows: data.rows, search: this.data.search } : null);
        if (!current()) return;
        const item = this._items.find(row => row.id === (result.itemId || data.itemId));
        if (action === 'delete' ? item : (!item || item.revision !== result.revision)) throw new Error();
        this.notify(done);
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
        this.renderScores(item, targets);
        top();
      });
    },

    renderScores(item, targets, search = '') {
      this._rows = null;
      this.setData({ selectedItem: { ...item, questions: item.questions || [] }, preview: null, manual: null,
        ...this.filteredScores(targets, search) });
    },

    filteredScores(targets, search) {
      const keyword = search.trim().toLowerCase();
      this._displayRows = targets.filter(row => !keyword ||
        [row.label, row.name, row.description].some(value => value && value.toLowerCase().includes(keyword)))
        .map(row => ({ id: row.id, label: row.label || row.name, score: row.score }));
      return { search, scoreRows: this._displayRows.slice(0, 60) };
    },

    searchScores(event) {
      if (this.data.busy || this.data.manual || this.data.preview || !this._options) return;
      this.setData(this.filteredScores(this._options.targets, event.detail.value));
    },

    loadMoreScores() {
      const offset = this.data.scoreRows.length;
      if (this.data.manual || !this.data.selectedItem || !this._displayRows || this._displayRows.length <= offset) return;
      const patch = {};
      this._displayRows.slice(offset, offset + 60).forEach((row, index) => { patch['scoreRows[' + (index + offset) + ']'] = row; });
      this.setData(patch);
    },

    openEntry(event) {
      const item = this.data.selectedItem;
      if (!item || !item.canImport || item.locked) return this.notify(item && item.locked ? copy.locked : copy.forbidden);
      const target = this._options.targets.find(row => row.id === event.currentTarget.dataset.id);
      if (!target || this.data.preview) return this.notify(copy.changed);
      const questions = questionViews(item.questions, target.answers);
      this.setData({ manual: { id: target.id, label: target.label, title: copy.manualTitle(target.label),
        questions, score: target.score == null ? '' : String(target.score) } });
      top();
    },

    closeEntry() {
      if (!this.data.busy) this.setData({ manual: null });
    },

    answer(event) {
      if (this.data.busy) return;
      const { index, value } = event.currentTarget.dataset;
      const field = index == null ? 'manual.score' : 'manual.questions[' + index + '].value';
      this.setData({ [field]: value == null ? event.detail.value : String(value) });
    },

    saveEntry() {
      const { manual, selectedItem } = this.data;
      if (!manual || !selectedItem || !selectedItem.canImport) return this.notify(copy.forbidden);
      if (selectedItem.locked) return this.notify(copy.locked);
      const row = { targetId: manual.id, rowNumber: 2 };
      if (manual.questions.length) {
        const parsed = parseAnswers(manual.questions.map(question => question.value), selectedItem.questions);
        const index = parsed.invalidIndex;
        if (index >= 0) return this.notify(copy.invalidAnswer(index + 1, selectedItem.questions[index].question));
        row.answers = parsed.answers;
        row.score = parsed.score;
      } else {
        row.score = parseDecimal(manual.score, 1000000);
        if (row.score === null) return this.notify(copy.invalidScore);
      }
      const payload = { ...itemReference(selectedItem), rows: [row], confirm: false };
      return this.run(copy.entryFailed, async current => {
        const result = await callFunction({ name: 'importObjectiveScores', data: payload });
        if (!current()) return;
        if (result.status !== 'success') return this.notify(reasonText(result, copy.entryFailed, selectedItem));
        if (result.revision !== selectedItem.revision || result.count !== 1) return this.notify(copy.changed);
        const overwrite = result.overwrittenCount > 0;
        const answer = await alert(copy.manualConfirm(manual.label, overwrite), overwrite ? copy.confirmReplace : copy.confirmSave);
        if (answer.confirm && current()) await this.write(current, 'entry', 'importObjectiveScores', { ...payload, confirm: true });
      });
    },

    download() {
      const item = this.data.selectedItem;
      if (!item.canImport || item.locked) return this.notify(item.locked ? copy.locked : copy.forbidden);
      return this.run(copy.downloadFailed, async () => {
        const [header, ...rows] = buildRows(this._options.targets, copy, item.questions);
        await saveAndShareFile(buildCsv(header, rows), copy.templateName(item.name).slice(0, -4), 'csv');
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
          sheet = parseCsvContent(data);
        } else {
          const parsed = await callFunction({ name: 'parseObjectiveScoreFile', data: {
            ...itemReference(item), fileName: file.name, fileBase64: data
          } });
          if (!current()) return;
          if (parsed.status !== 'success') return this.notify(reasonText(parsed, copy.previewFailed));
          if (!parsed.sheets || parsed.sheets.length !== 1) return this.notify(copy.singleSheet);
          sheet = parsed.sheets[0];
        }
        const { rows, error } = parseRows(withSourceLines(sheet), copy, item.questions);
        if (error) return this.notify(error);
        const targets = new Map(this._options.targets.map(row => [row.id, row]));
        const outside = rows.find(row => !targets.has(row.targetId));
        if (outside) return this.notify(copy.outOfScope(outside.rowNumber));
        const response = await callFunction({ name: 'importObjectiveScores',
          data: { ...itemReference(item), rows, confirm: false } });
        if (!current()) return;
        if (response.status !== 'success') return this.notify(reasonText(response, copy.previewFailed));
        if (response.revision !== item.revision || response.count !== rows.length) return this.notify(copy.changed);
        this._rows = rows;
        this._displayRows = rows.map(row => {
          const target = targets.get(row.targetId);
          return { id: target.id, label: target.label, score: target.score, incoming: row.score };
        });
        const preview = { text: copy.importConfirm(item.name, response.count, response.overwrittenCount),
          button: response.overwrittenCount ? copy.confirmReplace : copy.confirmImport };
        this.setData({ preview, scoreRows: this._displayRows.slice(0, 60) });
        top();
      });
    },

    discardPreview() {
      if (!this.data.busy) this.renderScores(this.data.selectedItem, this._options.targets, this.data.search);
      top();
    },

    confirmImport() {
      const { preview, selectedItem } = this.data;
      if (!preview || !this._rows) return this.notify(copy.changed);
      const payload = { ...itemReference(selectedItem), rows: this._rows, confirm: true };
      return this.run(copy.importFailed, async current => {
        const answer = await alert(preview.text, preview.button);
        if (answer.confirm && current()) await this.write(current, 'import', 'importObjectiveScores', payload);
      });
    }
  }
});
