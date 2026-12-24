'use strict';

const copy = require('../../locales/zh-CN/objectiveScoring');
const { buildRows, parseRows, parseDecimal } = require('../../utils/objectiveScoreTable');
const { inputFile } = require('../../../../../utils/fileIO');
const { buildCsv, parseCsvContent, saveAndShareFile } = require('../../../../../utils/tableFile');
const { callFunction } = require('../../../../../utils/api');
const appToast = require('../../../../../utils/appToast');
const orgSession = require('../../../../../utils/orgSession');

const failures = {
  save: [copy.saveFailed, copy.saveUnknown, copy.saved, copy.saveRefreshFailed],
  import: [copy.importFailed, copy.importUnknown, copy.imported, copy.importRefreshFailed],
  delete: [copy.deleteFailed, copy.deleteUnknown, copy.deleted, copy.deleteRefreshFailed]
};

function reasonText(response, fallback) {
  const reason = response && response.reason;
  if (['invalidRow', 'duplicateRow', 'outOfScope'].includes(reason) && Number.isInteger(response.rowNumber)) {
    return copy[reason](response.rowNumber);
  }
  if (['invalidItem', 'invalidWeight', 'invalidImporter', 'invalidScope', 'duplicateName', 'changed',
    'locked', 'forbidden', 'unavailable', 'invalidTable', 'singleSheet', 'noTargets'].includes(reason)) return copy[reason];
  return response && response.status === 'forbidden' ? copy.forbidden : fallback;
}

function closeState() {
  return { draft: null, picker: '', pickerOptions: [], pickerValue: [], importerLabel: '', targetCount: '',
    preview: null, scoreRows: [], selectedItem: null };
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
    personal: Boolean
  },
  data: {
    copy, busy: false, failed: false,
    activities: [], activity: null, items: [], ...closeState()
  },

  observers: {
    'picker,busy': function(picker, busy) {
      this.triggerEvent('statechange', { visible: Boolean(picker), busy: Boolean(busy) });
    }
  },

  lifetimes: {
    attached() {
      orgSession.consume(this);
      return this.reload(this.data.initialActivityId || '');
    },
    detached() {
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
        this.setData({ busy: false, activity: null, activities: [], items: [], ...closeState() });
        return this.reload('');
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
    notify(message) {
      if (this._hidden) this._pendingMessage = message;
      else alert(message);
    },

    async run(fallback, action) {
      if (this.data.busy) return;
      const token = orgSession.beginRequest(this, 'objective');
      const current = () => orgSession.isRequestCurrent(this, token);
      this.setData({ busy: true });
      try {
        await action(current);
      } catch (error) {
        if (current() && !(error && error.silent)) this.notify(reasonText(error && error.data, fallback));
      } finally {
        if (current()) this.setData({ busy: false });
      }
    },

    async directory(current, activityId, afterImport) {
      const response = await callFunction({ name: 'listObjectiveScoreItems', data: {} });
      if (!current()) return;
      if (response.status !== 'success' || !Array.isArray(response.activities) || !Array.isArray(response.items)) {
        throw { data: response };
      }
      const personal = this.data.personal;
      const items = personal ? response.items.filter(item => item.canImport) : response.items;
      const assigned = new Set(items.map(item => item.activityId));
      const activities = personal
        ? response.activities.filter(row => assigned.has(row.id)).map(row => ({ ...row, canManage: false }))
        : response.activities;
      const activity = activities.find(item => item.id === activityId) || activities[0] || null;
      this._items = items.map(item => Object.assign({}, item, {
        canManage: !personal && item.canManage,
        progress: copy.progress(item.importedCount, item.targetCount)
      }));
      this._options = null;
      this._rows = null;
      this.setData({ activities, activity, items: this.itemsFor(activity), failed: false, ...closeState() });
      if (afterImport) {
        const stored = this.data.items.find(item => item.id === afterImport.itemId);
        if (!stored || stored.revision !== afterImport.revision) throw new Error();
        const targets = await this.optionsFor(stored, current, true);
        if (!current()) return;
        const scores = new Map(targets.map(target => [target.id, target.score]));
        if (afterImport.rows.some(row => scores.get(row.targetId) !== row.score)) throw new Error();
        this.renderScores(stored, targets);
      }
      top();
    },

    itemsFor(activity) {
      return activity ? this._items.filter(item => item.activityId === activity.id) : [];
    },

    reload(initial) {
      const id = typeof initial === 'string' ? initial : (this.data.activity || {}).id;
      return this.run(copy.loadFailed, async current => {
        try {
          await this.directory(current, id);
        } catch (error) {
          if (current()) this.setData({ failed: true, activities: [], activity: null, items: [], ...closeState() });
          throw error;
        }
      });
    },

    changeActivity(event) {
      if (this.data.busy || this.data.draft || this.data.selectedItem) return;
      const activity = this.data.activities.find(row => row.id === event.detail.activityId);
      if (!activity) return this.notify(copy.unavailable);
      this.setData({ activity, items: this.itemsFor(activity), ...closeState() });
    },

    async optionsFor(item, current, importing) {
      const response = await callFunction({ name: 'getObjectiveScoreOptions',
        data: { activityId: this.data.activity.id, itemId: item ? item.id : '' } });
      if (!current()) return [];
      if (response.status !== 'success' || !Array.isArray(response.targets)) throw { data: response };
      if (item && item.revision !== response.revision) throw { data: { reason: 'changed' } };
      const scope = importing && item.scope === 'selected' ? new Set(item.targetIds) : null;
      const targets = response.targets.filter(row => !scope || scope.has(row.id));
      this._options = { members: importing ? [] : response.members || [], admins: importing ? [] : response.admins || [], targets,
        excludedScoreCount: Number(response.excludedScoreCount || 0) };
      return targets;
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
      const id = event.currentTarget.dataset.id;
      const item = id && this.data.items.find(row => row.id === id);
      const activity = this.data.activity;
      if (!activity.canManage || (id && (!item || !item.canManage))) return this.notify(copy.forbidden);
      if (activity.locked || (item && item.locked)) return this.notify(copy.locked);
      return this.run(copy.loadFailed, async current => {
        const targets = await this.optionsFor(item, current, false);
        if (!current()) return;
        if (!targets.length) return this.notify(copy.noTargets);
        const available = new Set(targets.map(row => row.id));
        const draft = item ? { ...itemReference(item), name: item.name, weight: String(item.weight),
          importerKind: item.importerKind, importerId: item.importerId, scope: item.scope,
          targetIds: item.targetIds.filter(key => available.has(key)) }
          : { activityId: activity.id, name: '', weight: '1', scope: 'all', targetIds: [], importerKind: 'assignment', importerId: '' };
        this.setData({ draft, importerLabel: item ? item.importerLabel : '', targetCount: copy.targetCount(draft.targetIds.length) });
        top();
      });
    },

    typeField(event) {
      if (this.data.busy) return;
      const field = event.currentTarget.dataset.field;
      if (field === 'name' || field === 'weight') this.setData({ ['draft.' + field]: event.detail.value });
    },

    chooseKind(event) {
      const kind = event.currentTarget.dataset.kind;
      if (!this.data.busy && kind !== this.data.draft.importerKind) {
        this.setData({ 'draft.importerKind': kind, 'draft.importerId': '', importerLabel: '' });
      }
    },

    chooseScope(event) {
      if (!this.data.busy) this.setData({ 'draft.scope': event.currentTarget.dataset.scope });
    },

    openPicker(event) {
      if (this.data.busy || this.data.picker) return;
      const picker = event.currentTarget.dataset.picker;
      const draft = this.data.draft;
      const importer = picker === 'importer';
      const admin = importer && draft.importerKind === 'admin';
      const options = importer ? (admin ? this._options.admins : this._options.members) : this._options.targets;
      if (!options.length) return this.notify(importer ? copy.noImporters : copy.noTargets);
      const pickerValue = importer ? [draft.importerId].filter(Boolean) : draft.targetIds;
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
      if (this.data.picker === 'importer') {
        const selection = this.data.pickerOptions.find(row => (row.assignmentId || row.id) === ids[0]);
        patch['draft.importerId'] = selection ? ids[0] : '';
        patch.importerLabel = selection ? selection.label || [selection.name, selection.department, selection.identity, selection.workGroup].filter(Boolean).join(' · ') : '';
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
      const candidates = draft.importerKind === 'admin' ? this._options.admins : this._options.members;
      if (!candidates.some(row => row.id === draft.importerId)) return this.notify(copy.invalidImporter);
      const selected = draft.scope === 'selected';
      const targetIds = selected ? draft.targetIds : [];
      if (selected && !targetIds.length) return this.notify(copy.invalidScope);
      const keep = new Set(targetIds);
      const removed = selected ? this._options.excludedScoreCount
        + this._options.targets.filter(row => row.score != null && !keep.has(row.id)).length : 0;
      return this.run(copy.saveFailed, async current => {
        if (removed && !(await alert(copy.scopeConfirm(name, removed), copy.confirmScope)).confirm) return;
        if (current()) await this.write(current, 'save', 'saveObjectiveScoreItem',
          { ...draft, name, weight, targetIds, confirmRemoval: removed > 0 });
      });
    },

    remove(event) {
      const item = this.data.items.find(row => row.id === event.currentTarget.dataset.id);
      if (!item || !item.canManage || item.canDelete === false) return this.notify(copy.forbidden);
      if (item.locked) return this.notify(copy.locked);
      return this.run(copy.deleteFailed, async current => {
        const answer = await alert(copy.deleteConfirm(item.name), copy.confirmDelete);
        if (answer.confirm && current()) await this.write(current, 'delete', 'deleteObjectiveScoreItem', itemReference(item));
      });
    },

    async write(current, action, name, data) {
      const [failure, unknown, done, refreshFailed] = failures[action];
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
          this.setData({ failed: true, items: [], ...closeState() });
        }
        this.notify(rejected ? reasonText(result, failure) : unknown);
        return;
      }
      this.triggerEvent('scoreschanged');
      try {
        await this.directory(current, data.activityId, action === 'import'
          ? { itemId: data.itemId, revision: result.revision, rows: data.rows } : null);
        if (!current()) return;
        const item = this.data.items.find(row => row.id === result.itemId);
        if (action === 'delete' ? item : (!item || item.revision !== result.revision)) throw new Error();
        this.notify(done);
      } catch (_) {
        if (!current()) return;
        this.setData({ failed: true, items: [], ...closeState() });
        this.notify(refreshFailed);
      }
    },

    openScores(event) {
      const item = this.data.items.find(row => row.id === event.currentTarget.dataset.id);
      if (!item || (!item.canManage && !item.canImport)) return this.notify(copy.forbidden);
      return this.run(copy.loadFailed, async current => {
        const targets = await this.optionsFor(item, current, true);
        if (!current()) return;
        if (!targets.length) return this.notify(copy.noTargets);
        this.renderScores(item, targets);
        top();
      });
    },

    renderScores(item, targets) {
      this._rows = null;
      this._displayRows = targets.map(row => ({ id: row.id, label: row.label, score: row.score }));
      this.setData({ selectedItem: item, preview: null, scoreRows: this._displayRows.slice(0, 60) });
    },

    loadMoreScores() {
      const offset = this.data.scoreRows.length;
      if (!this.data.selectedItem || !this._displayRows || this._displayRows.length <= offset) return;
      const patch = {};
      this._displayRows.slice(offset, offset + 60).forEach((row, index) => { patch['scoreRows[' + (index + offset) + ']'] = row; });
      this.setData(patch);
    },

    download() {
      const item = this.data.selectedItem;
      if (!item.canImport || item.locked) return this.notify(item.locked ? copy.locked : copy.forbidden);
      return this.run(copy.downloadFailed, async () => {
        const [header, ...rows] = buildRows(this._options.targets, copy);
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
        const { rows, error } = parseRows(withSourceLines(sheet), copy);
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
      if (!this.data.busy) this.renderScores(this.data.selectedItem, this._options.targets);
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
