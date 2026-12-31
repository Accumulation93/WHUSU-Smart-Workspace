const appToast = require('../../../../../utils/appToast');
const localeCopy = require('../../../../../locales/zh-CN/generated/subpackages/scoring/pages/admin/modules/templateBehavior');
// Behavior: template tab — auto-extracted from admin.js
// Zero functional changes. All methods preserved exactly.
const utils = require('./adminUtils');
const extension = require('../../../../../locales/zh-CN/scoringExtension');
const commonCopy = require('../../../../../locales/zh-CN/common');
const { revealScoringEditor } = require('./editorNavigation');
const { TEMPLATE_CSV_FIELDS, emptyTemplateForm, createEmptyQuestion, normalizeTemplateQuestionForForm,
  applyTemplateQuestionScoreInput, moveItem } = utils;
const { chooseTableFile, buildCsv, saveAndShareFile } = require('../../../../../utils/tableFile');
const orgSession = require('../../../../../utils/orgSession');

module.exports = Behavior({
  behaviors: [require('../../../../../utils/operationEvents').use('!_buildTemplateCsvMapping _flushQuestionInputs _parseTemplateCsvLine endQuestionDrag endTemplateConfigDrag loadTemplateList onQuestionContentFocus onQuestionDragCancel onQuestionDragMove onTemplateConfigDragCancel onTemplateConfigDragMove onTemplateFieldInput onTemplateQuestionBlur onTemplateQuestionInput resetTemplateForm')],
  methods: {
    async loadTemplateList() {
      const request = orgSession.beginRequest(this, 'templateList');
      this.setLoading('templates', true);
      try {
        const result = await this.callCloud('listScoreTemplates');
        if (!orgSession.isRequestCurrent(this, request)) return;
        if (!result || result.status !== 'success' || !Array.isArray(result.list)) throw new Error('invalid_template_list');
        this.setData({
          templateList: result.list,
          ...(!this.data.authorizationEnforced ? { ruleTemplateList: result.list } : {})
        });
        return true;
      } catch (error) {
        if (!orgSession.isRequestCurrent(this, request) || (error && error.silent)) return;
        appToast.showToast({
          title: localeCopy.copy_d6b9c2f034,
          icon: 'none'
        });
      } finally {
        if (orgSession.isRequestCurrent(this, request)) this.setLoading('templates', false);
      }
    },

    onTemplateFieldInput(e) {
      const { field } = e.currentTarget.dataset;
      const rawValue = e.detail.value;
      const value = field === 'description' ? rawValue : rawValue.trim();
      this.setData({
        templateForm: {
          ...this.data.templateForm,
          [field]: value
        }
      });
    },

    onTemplateQuestionInput(e) {
      const { index, field } = e.currentTarget.dataset;
      const questionIndex = Number(index);
      const questions = this.data.templateForm.questions;
      if (!questions[questionIndex]) {
        return;
      }

      const rawValue = e.detail.value;
      const value = field === 'scoreLabel' ? rawValue : rawValue.trim();

      // Write to a separate data object to avoid re-rendering the wx:for list,
      // which would destroy the input element and dismiss the keyboard.
      this.setData({
        [`questionInputValues.${questionIndex}.${field}`]: value
      });
    },

    onTemplateQuestionBlur(e) {
      if (this.onPageFieldBlur) this.onPageFieldBlur(e);
      const { index, field } = e.currentTarget.dataset;
      const questionIndex = Number(index);
      let inputValues = this.data.questionInputValues;
      if (!inputValues[questionIndex] || inputValues[questionIndex][field] === undefined) return;
      this._flushQuestionInputs();
    },

    onTemplateQuestionAllowUnknownChange(e) {
      const questionIndex = Number(e.currentTarget.dataset.index);
      if (!this.data.templateForm.questions[questionIndex]) return;
      this.setData({
        [`templateForm.questions[${questionIndex}].allowUnknown`]: e.detail.value === true
      });
    },

    addTemplateQuestion() {
      let questions = [...this.data.templateForm.questions, createEmptyQuestion()];
      let newIndex = questions.length - 1;
      this.setData({
        templateForm: { ...this.data.templateForm, questions: questions },
        expandedQuestionIndex: newIndex,
        questionFocusIndex: newIndex,
        templateQuestionScrollInto: 'question-' + newIndex,
        questionValidationErrors: {}
      });
    },

    _flushQuestionInputs() {
      let inputCache = this.data.questionInputValues;
      if (!inputCache || !Object.keys(inputCache).length) return;
      let updates = {};
      const questions = this.data.templateForm.questions || [];
      for (let qi in inputCache) {
        let nextQuestion = Object.assign({}, questions[Number(qi)] || {}, inputCache[qi]);
        for (let f in inputCache[qi]) {
          updates['templateForm.questions[' + qi + '].' + f] = inputCache[qi][f];
        }
        if (inputCache[qi].scoreInput !== undefined) {
          const parsed = applyTemplateQuestionScoreInput(nextQuestion, inputCache[qi].scoreInput);
          for (const field of ['scoreInput', 'scoreOptions', 'scoreOptionsText', 'scoreOptionsPreview', 'scoreSummaryText', 'scoreMode']) {
            updates['templateForm.questions[' + qi + '].' + field] = nextQuestion[field];
          }
          if (parsed.ok) {
            for (const field of ['minValue', 'startValue', 'maxValue', 'stepValue']) {
              updates['templateForm.questions[' + qi + '].' + field] = nextQuestion[field];
            }
          }
        }
      }
      this.setData(updates);
    },

    removeTemplateQuestion(e) {
      const index = Number(e.currentTarget.dataset.index);
      this._flushQuestionInputs();
      const questions = this.data.templateForm.questions.filter((_, questionIndex) => questionIndex !== index);
      let expandedIndex = this.data.expandedQuestionIndex;
      if (expandedIndex === index) {
        expandedIndex = -1;
      } else if (expandedIndex > index) {
        expandedIndex -= 1;
      }
      this.setData({
        templateForm: {
          ...this.data.templateForm,
          questions: questions
        },
        expandedQuestionIndex: expandedIndex,
        questionInputValues: {},
        questionValidationErrors: {}
      });
    },

    resetTemplateForm() {
      this.setData({
        templateForm: emptyTemplateForm(),
        questionInputValues: {},
        questionValidationErrors: {},
        expandedQuestionIndex: -1,
        questionFocusIndex: -1,
        templateQuestionScrollInto: '',
        draggingQuestionIndex: -1
      });
    },

    moveQuestionUp(e) {
      let index = Number(e.currentTarget.dataset.index);
      if (Number.isNaN(index) || index <= 0) return;
      this._flushQuestionInputs();
      let questions = moveItem(this.data.templateForm.questions, index, index - 1);
      let expandedIndex = this.data.expandedQuestionIndex;
      if (expandedIndex === index) expandedIndex = index - 1;
      else if (expandedIndex === index - 1) expandedIndex = index;
      this.setData({
        templateForm: { ...this.data.templateForm, questions: questions },
        templateQuestionScrollInto: 'question-' + (index - 1),
        expandedQuestionIndex: expandedIndex,
        questionInputValues: {},
        questionValidationErrors: {}
      });
    },

    moveQuestionDown(e) {
      let index = Number(e.currentTarget.dataset.index);
      let questions = this.data.templateForm.questions;
      if (Number.isNaN(index) || index >= questions.length - 1) return;
      this._flushQuestionInputs();
      questions = moveItem(questions, index, index + 1);
      let expandedIndex = this.data.expandedQuestionIndex;
      if (expandedIndex === index) expandedIndex = index + 1;
      else if (expandedIndex === index + 1) expandedIndex = index;
      this.setData({
        templateForm: { ...this.data.templateForm, questions: questions },
        templateQuestionScrollInto: 'question-' + (index + 1),
        expandedQuestionIndex: expandedIndex,
        questionInputValues: {},
        questionValidationErrors: {}
      });
    },

    startQuestionDrag(e) {
      const index = Number(e.currentTarget.dataset.index);
      const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!touch || Number.isNaN(index)) return;
      let touchY = touch.clientY != null ? touch.clientY : touch.pageY;
      this._dragStartY = touchY;
      this._questionDragState = { currentIndex: index };
      this._dragLastScrollTime = 0;
      this._dragEffectiveScrollTop = this.data.templateQuestionScrollTop || 0;
      this.setData({ dragActive: true, draggingQuestionIndex: index, dragInsertIndex: index, questionValidationErrors: {} });
      let self = this;
      wx.createSelectorQuery().in(this).selectAll('.question-card').boundingClientRect(function(rects) {
        if (rects && rects.length) {
          self._questionCardRects = rects;
          let cardRect = rects[index];
          if (cardRect) {
            self._dragCardOriginalTop = cardRect.top;
            self._dragCardLeft = cardRect.left;
            self._dragCardWidth = cardRect.width;
            self._fingerOffsetInCard = touchY - cardRect.top;
            self.setData({
              dragGhostTop: cardRect.top,
              dragGhostLeft: cardRect.left,
              dragGhostWidth: cardRect.width,
              dragGhostVisible: true
            });
          }
        }
      }).exec();
      wx.createSelectorQuery().in(this).select('.large-scroll').boundingClientRect(function(rect) {
        if (rect) self._questionDragScrollRect = rect;
      }).exec();
    },

    onQuestionDragMove(e) {
      if (!this._questionDragState || this.data.draggingQuestionIndex < 0) return;
      let touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!touch) return;

      let touchY = touch.clientY != null ? touch.clientY : touch.pageY;
      this._dragLastY = touchY;
      let self = this;
      let now = Date.now();

      // Accumulate scroll delta every frame based on finger position relative to scroll view edges.
      // Middle zone (between middleTop and middleBottom) = no scroll at all.
      let sr = this._questionDragScrollRect;
      if (sr) {
        let viewHeight = sr.bottom - sr.top;
        let edgeSize = Math.min(70, viewHeight * 0.22);
        let middleTop = sr.top + edgeSize;
        let middleBottom = sr.bottom - edgeSize;
        let scrollDelta = 0;

        if (touchY < middleTop) {
          let distIntoEdge = middleTop - touchY;
          let factor = Math.min(distIntoEdge / edgeSize, 3);
          scrollDelta = -Math.round(5 * factor);
        } else if (touchY > middleBottom) {
          let distIntoEdge = touchY - middleBottom;
          let factor = Math.min(distIntoEdge / edgeSize, 3);
          scrollDelta = Math.round(5 * factor);
        }

        if (scrollDelta !== 0) {
          self._dragEffectiveScrollTop = Math.max(0, (self._dragEffectiveScrollTop || 0) + scrollDelta);
        }
      }

      // Throttle expensive DOM queries + setData to ~30fps.
      // Scroll delta still accumulates every frame — setData applies the latest.
      if (self._lastUpdateTime && now - self._lastUpdateTime < 33) return;
      self._lastUpdateTime = now;

      wx.createSelectorQuery().in(this).selectAll('.question-card').boundingClientRect(function(rects) {
        if (!rects || !rects.length || !self._questionDragState) return;
        self._questionCardRects = rects;

        let y = self._dragLastY;
        if (y == null) return;

        let newInsertIndex = rects.length;
        for (let i = 0; i < rects.length; i++) {
          if (y < rects[i].top + rects[i].height / 2) {
            newInsertIndex = i;
            break;
          }
        }

        let sr = self._questionDragScrollRect;
        let ghostTop;
        if (self._fingerOffsetInCard != null) {
          ghostTop = y - self._fingerOffsetInCard;
        } else if (self._dragCardOriginalTop != null && self._dragStartY != null) {
          ghostTop = self._dragCardOriginalTop + (y - self._dragStartY);
        }
        if (sr) {
          let draggedRect = rects[self._questionDragState.currentIndex];
          let ghostHeight = draggedRect ? draggedRect.height : 80;
          ghostTop = Math.max(sr.top, Math.min(sr.bottom - ghostHeight, ghostTop));
        }

        // Single batched setData for all visual updates
        let update = {};
        if (newInsertIndex !== self.data.dragInsertIndex) update.dragInsertIndex = newInsertIndex;
        if (ghostTop !== self.data.dragGhostTop) update.dragGhostTop = ghostTop;
        if (self._dragEffectiveScrollTop != null) update.templateQuestionScrollTop = self._dragEffectiveScrollTop;
        if (Object.keys(update).length) self.setData(update);
      }).exec();
    },

    endQuestionDrag() {
      let state = this._questionDragState;
      if (!state) return;
      let fromIndex = state.currentIndex;
      let insertIndex = this.data.dragInsertIndex;
      // Adjust: if inserting after dragged item, account for its removal
      let toIndex = insertIndex > fromIndex ? insertIndex - 1 : insertIndex;
      if (toIndex !== fromIndex && toIndex >= 0 && toIndex < this.data.templateForm.questions.length) {
        let questions = moveItem(this.data.templateForm.questions, fromIndex, toIndex);
        let expandedIndex = this.data.expandedQuestionIndex;
        if (expandedIndex === fromIndex) {
          expandedIndex = toIndex;
        } else if (fromIndex < toIndex) {
          if (expandedIndex > fromIndex && expandedIndex <= toIndex) expandedIndex -= 1;
        } else {
          if (expandedIndex >= toIndex && expandedIndex < fromIndex) expandedIndex += 1;
        }
        this.setData({
          templateForm: { ...this.data.templateForm, questions: questions },
          expandedQuestionIndex: expandedIndex
        });
      }
      this._questionDragState = null;
      this._questionCardRects = null;
      this._questionDragScrollRect = null;
      this._dragLastY = null;
      this._dragCardOriginalTop = null;
      this._dragStartY = null;
      this._dragCardLeft = null;
      this._dragCardWidth = null;
      this._dragLastScrollTime = 0;
      this._dragEffectiveScrollTop = null;
      this._fingerOffsetInCard = null;
      this._lastUpdateTime = null;
      this.setData({ dragActive: false, draggingQuestionIndex: -1, dragInsertIndex: -1, dragGhostVisible: false, questionInputValues: {} });
    },

    onQuestionDragCancel() {
      this.endQuestionDrag();
    },

    toggleQuestionExpand(e) {
      const index = Number(e.currentTarget.dataset.index);
      if (Number.isNaN(index)) return;
      let isExpanded = this.data.expandedQuestionIndex === index;
      let updates = {
        expandedQuestionIndex: isExpanded ? -1 : index,
        questionFocusIndex: -1
      };
      // When collapsing, flush any pending input values to the question data
      if (isExpanded) {
        this._flushQuestionInputs();
      }
      this.setData(updates);
    },

    onQuestionContentFocus(e) {
      if (e && this.onPageFieldFocus) this.onPageFieldFocus(e);
      if (this.data.questionFocusIndex >= 0) {
        this.setData({ questionFocusIndex: -1 });
      }
    },

    startCreateTemplate() {
      this.resetTemplateForm();
      this.setData({ activeTab: 'templates' });
      revealScoringEditor(this, '#scoring-template-editor');
    },

    async saveTemplate() {
      // Flush any pending question input values before saving
      this._flushQuestionInputs();

      let form = this.data.templateForm || emptyTemplateForm();
      let name = String(form.name || '').trim();
      let description = String(form.description || '');
      if (!name) {
        appToast.showToast({ title: localeCopy.copy_9a51765619, icon: 'none' });
        return;
      }
      // Validate each question
      let validationErrors = {};
      let firstInvalidIndex = -1;
      let rawQuestions = form.questions || [];
      let questions = [];
      for (let qi = 0; qi < rawQuestions.length; qi++) {
        let question = rawQuestions[qi];
        let q = normalizeTemplateQuestionForForm(question);
        q.question = String(question.question || '').trim();
        q.weight = String(question.weight == null || question.weight === '' ? '1' : question.weight).trim();
        q.allowUnknown = question.allowUnknown === true;
        q.scoreLabel = String(question.scoreLabel || '');
        q.scoreInput = String(question.scoreInput == null ? q.stepValue : question.scoreInput);
        const scoreInput = applyTemplateQuestionScoreInput(q, q.scoreInput);

        if (!q.question) {
          validationErrors[qi] = { field: 'question', msg: localeCopy.copy_e6653bb300 };
          if (firstInvalidIndex === -1) firstInvalidIndex = qi;
        }
        let questionWeight = parseFloat(q.weight);
        if (!scoreInput.ok) {
          if (!validationErrors[qi]) {
            validationErrors[qi] = { field: 'scoreInput', msg: extension.scoreOptions.template.invalid };
            if (firstInvalidIndex === -1) firstInvalidIndex = qi;
          }
        } else if (scoreInput.mode === 'continuous') {
          let min = parseFloat(q.minValue);
          let max = parseFloat(q.maxValue);
          if (isNaN(max) || max <= 0) {
            if (!validationErrors[qi]) {
              validationErrors[qi] = { field: 'maxValue', msg: localeCopy.copy_17bbfdd98a };
              if (firstInvalidIndex === -1) firstInvalidIndex = qi;
            }
          } else if (isNaN(min) || min >= max) {
            if (!validationErrors[qi]) {
              validationErrors[qi] = { field: 'minValue', msg: localeCopy.copy_232398a03b };
              if (firstInvalidIndex === -1) firstInvalidIndex = qi;
            }
          }
        }
        if (isNaN(questionWeight) || questionWeight <= 0) {
          if (!validationErrors[qi]) {
            validationErrors[qi] = { field: 'weight', msg: extension.unknownRatio.template.questionWeightInvalid };
            if (firstInvalidIndex === -1) firstInvalidIndex = qi;
          }
        }
        if (q.question) questions.push(q);
      }

      if (!questions.length) {
        appToast.showToast({ title: localeCopy.copy_d976fb44d6, icon: 'none' });
        return;
      }

      if (firstInvalidIndex >= 0) {
        let err = validationErrors[firstInvalidIndex];
        appToast.showModal({ content: localeCopy.questionError(firstInvalidIndex + 1, err.msg), showCancel: false });
        this.setData({
          questionValidationErrors: validationErrors,
          expandedQuestionIndex: firstInvalidIndex,
          templateQuestionScrollInto: 'question-' + firstInvalidIndex
        });
        return;
      }

      this.setLoading('saveTemplate', true);
      try {
        const request = {
          id: form.id,
          name,
          description,
          questions
        };
        const session = orgSession.beginRequest(this, 'templateSave');
        let payload = request;
        let result = null;
        while (true) {
          result = await this.callCloud('saveScoreTemplate', payload);
          if (!orgSession.isRequestCurrent(this, session)) return;
          if (result.status !== 'rescore_required') break;
          const impact = result.impact || {};
          const confirmed = await new Promise((resolve) => {
            appToast.showModal({
              title: extension.rescoreRequiredTitle,
              content: extension.rescoreRequiredBody(impact),
              confirmText: extension.rescoreRequiredConfirm,
              cancelText: commonCopy.actions.cancel,
              success: (modalResult) => resolve(!!modalResult.confirm),
              fail: () => resolve(false)
            });
          });
          if (!confirmed || !orgSession.isRequestCurrent(this, session)) return;
          payload = {
            ...request,
            confirmRescore: true,
            rescoreToken: impact.rescoreToken
          };
        }

        if (result.status !== 'success') {
          appToast.showToast({ title: result.message || localeCopy.copy_215e3c57da, icon: 'none' });
          return;
        }

        if (typeof this.invalidateScoreResultsCache === 'function') this.invalidateScoreResultsCache();
        this.resetTemplateForm();
        await this.loadTemplateList();
        appToast.showToast({ title: localeCopy.copy_743b13ea1b, icon: 'success' });
      } catch (error) {
        appToast.showToast({ title: localeCopy.copy_215e3c57da, icon: 'none' });
      } finally {
        this.setLoading('saveTemplate', false);
      }
    },

    editTemplate(e) {
      const index = Number(e.currentTarget.dataset.index);
      const item = this.data.templateList[index];
      if (!item) {
        return;
      }
      // 规则候选或字段受限的目录不是完整模板，不能用默认空题覆盖真实题目。
      if (!Array.isArray(item.questions)) {
        appToast.showModal({ title: localeCopy.copy_44db0286b0, content: localeCopy.copy_d6b9c2f034, showCancel: false });
        return;
      }

      const questions = (item.questions || []).length
        ? (item.questions || []).map((question) => normalizeTemplateQuestionForForm(question))
        : [createEmptyQuestion()];
      this.setData({
        templateForm: {
          id: item.id,
          name: item.name,
          description: item.description || '',
          questions
        },
        expandedQuestionIndex: -1,
        questionFocusIndex: -1,
        questionInputValues: {},
        questionValidationErrors: {},
        templateQuestionScrollInto: '',
        templateQuestionScrollTop: 0,
        activeTab: 'templates'
      });
      revealScoringEditor(this, '#scoring-template-editor');
    },

    async duplicateTemplate(e) {
      const { id } = e.currentTarget.dataset;
      if (!id) {
        return;
      }

      this.setLoading('duplicateTemplate', true);
      try {
        const result = await this.callCloud('duplicateScoreTemplate', { id });
        if (result.status !== 'success') {
          appToast.showToast({
            title: result.message || localeCopy.copy_b433d31323,
            icon: 'none'
          });
          return;
        }

        await this.loadTemplateList();
        appToast.showToast({
          title: localeCopy.copy_e1035ed73b,
          icon: 'success'
        });
      } catch (error) {
        appToast.showToast({
          title: localeCopy.copy_b433d31323,
          icon: 'none'
        });
      } finally {
        this.setLoading('duplicateTemplate', false);
      }
    },

    // ========== Template Table Import / Export ==========,

    importTableTemplate() {
      const _this = this;
      chooseTableFile(_this.callCloud.bind(_this)).then(function (tableData) {
        if (!tableData) return;

        const headers = tableData.headers;
        const dataRows = tableData.rows;
        if (dataRows.length === 0 && headers.length <= 1) {
          appToast.showToast({ title: localeCopy.copy_d2791c48ce, icon: 'none' });
          return;
        }
        // Auto-fill empty template name/description from file name
        const baseName = (tableData.fileName || '').replace(/\.(xlsx?|xls|csv)$/i, '');
        if (baseName) {
          const form = _this.data.templateForm;
          const updates = {};
          if (!(form.name || '').trim()) updates['templateForm.name'] = baseName;
          if (!(form.description || '').trim()) updates['templateForm.description'] = baseName;
          if (Object.keys(updates).length) _this.setData(updates);
        }
        // Build samples (first 5 data rows)
        const sampleRows = dataRows.slice(0, 5);
        // Auto-map columns
        const mapping = _this._buildTemplateCsvMapping(headers);
        // Build mapping rows for dialog
        const csvImportRows = headers.map((header, idx) => {
          const mapped = mapping[idx] || '';
          const fieldDef = TEMPLATE_CSV_FIELDS.find(f => f.key === mapped);
          const samples = sampleRows.map(r => (r[idx] || '').substring(0, 30)).filter(s => s);
          return {
            header: header,
            fieldTypeLabel: fieldDef ? fieldDef.label : '—',
            sampleValue: samples.slice(0, 3).join(', ') || '—',
            optionIndex: mapped ? TEMPLATE_CSV_FIELDS.findIndex(f => f.key === mapped) + 1 : 0,
            optionLabel: fieldDef ? fieldDef.label : localeCopy.copy_26eba7c49d
          };
        });
        // Build picker labels
        const mappingLabels = [localeCopy.copy_26eba7c49d].concat(TEMPLATE_CSV_FIELDS.map(f => f.label));
        _this.setData({
          showTemplateCsvDialog: true,
          templateCsvHeaders: headers,
          templateCsvSamples: sampleRows,
          templateCsvMapping: mapping,
          templateCsvFullRows: dataRows,
          templateCsvReplaceMode: true,
          templateCsvImportRows: csvImportRows,
          templateCsvImportMappingLabels: mappingLabels
        });
      }).catch(function (err) {
        if (err && err.errMsg && err.errMsg.indexOf('cancel') === -1) {
          appToast.showToast({ title: localeCopy.copy_03d69a9d28, icon: 'none' });
        }
      });
    },

    _parseTemplateCsvLine(line) {
      if (!line && line !== '') return [];
      const s = String(line);
      const result = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (inQuotes) {
          if (ch === '"') {
            if (i + 1 < s.length && s[i + 1] === '"') {
              current += '"';
              i++;
            } else {
              inQuotes = false;
            }
          } else {
            current += ch;
          }
        } else {
          if (ch === '"') {
            inQuotes = true;
          } else if (ch === ',') {
            result.push(current);
            current = '';
          } else {
            current += ch;
          }
        }
      }
      result.push(current);
      // Filter out completely empty rows
      if (result.length === 1 && result[0].trim() === '') return [];
      if (result.every(c => c.trim() === '')) return [];
      return result;
    },

    _buildTemplateCsvMapping(headers) {
      const mapping = {};
      const usedFields = new Set();
      // First pass: exact / substring matches
      for (let ci = 0; ci < headers.length; ci++) {
        const hdr = headers[ci].toLowerCase().trim();
        for (const field of TEMPLATE_CSV_FIELDS) {
          if (usedFields.has(field.key)) continue;
          for (const alias of field.aliases) {
            if (hdr === alias.toLowerCase()) {
              mapping[ci] = field.key;
              usedFields.add(field.key);
              break;
            }
          }
          if (mapping[ci]) break;
        }
        if (!mapping[ci]) {
          // Substring match
          for (const field of TEMPLATE_CSV_FIELDS) {
            if (usedFields.has(field.key)) continue;
            for (const alias of field.aliases) {
              if (hdr.indexOf(alias.toLowerCase()) !== -1) {
                mapping[ci] = field.key;
                usedFields.add(field.key);
                break;
              }
            }
            if (mapping[ci]) break;
          }
        }
      }
      // Second pass: Jaccard similarity for unmapped columns
      for (let ci = 0; ci < headers.length; ci++) {
        if (mapping[ci]) continue;
        const hdr = headers[ci].toLowerCase().trim();
        if (!hdr) continue;
        let bestScore = 0;
        let bestField = null;
        for (const field of TEMPLATE_CSV_FIELDS) {
          if (usedFields.has(field.key)) continue;
          for (const alias of field.aliases) {
            const score = _jaccardSimilarity(hdr, alias.toLowerCase());
            if (score > bestScore && score >= 0.3) {
              bestScore = score;
              bestField = field.key;
            }
          }
        }
        if (bestField) {
          mapping[ci] = bestField;
          usedFields.add(bestField);
        }
      }
      return mapping;

      function _jaccardSimilarity(a, b) {
        if (!a || !b) return 0;
        const setA = new Set(a.split(''));
        const setB = new Set(b.split(''));
        const union = new Set([...setA, ...setB]);
        let intersection = 0;
        for (const ch of setA) { if (setB.has(ch)) intersection++; }
        return intersection / union.size;
      }
    },

    onTemplateCsvMappingChange(e) {
      const idx = Number(e.currentTarget.dataset.index);
      const selectedIndex = Number(e.detail.value);
      const rows = this.data.templateCsvImportRows.slice();
      const mapping = Object.assign({}, this.data.templateCsvMapping);
      if (selectedIndex === 0) {
        // "忽略"
        delete mapping[idx];
        rows[idx].optionIndex = 0;
        rows[idx].optionLabel = localeCopy.copy_26eba7c49d;
        rows[idx].fieldTypeLabel = '—';
      } else {
        const field = TEMPLATE_CSV_FIELDS[selectedIndex - 1];
        mapping[idx] = field.key;
        rows[idx].optionIndex = selectedIndex;
        rows[idx].optionLabel = field.label;
        rows[idx].fieldTypeLabel = field.label;
      }
      this.setData({
        templateCsvMapping: mapping,
        templateCsvImportRows: rows
      });
    },

    confirmTemplateCsvImport() {
      const mapping = this.data.templateCsvMapping;
      const rows = this.data.templateCsvFullRows;
      const replaceMode = this.data.templateCsvReplaceMode;

      // Resolve which CSV column maps to which field
      const fieldToCol = {};
      for (const ci in mapping) {
        fieldToCol[mapping[ci]] = Number(ci);
      }

      const questionCol = fieldToCol['question'];
      if (questionCol == null) {
        appToast.showToast({ title: localeCopy.copy_da19b42124, icon: 'none' });
        return;
      }

      const DEFAULT_VALUES = {
        weight: '1',
        allowUnknown: false,
        scoreLabel: '',
        minValue: '0',
        startValue: '0',
        maxValue: '10',
        stepValue: '1'
      };

      const newQuestions = [];
      for (const row of rows) {
        const questionText = (row[questionCol] || '').trim();
        if (!questionText) continue; // Skip empty questions
        const q = createEmptyQuestion();
        q.question = questionText;
        for (const fk of ['scoreLabel', 'minValue', 'startValue', 'maxValue', 'stepValue']) {
          const col = fieldToCol[fk];
          if (col != null) {
            const rawVal = (row[col] || '').trim();
            if (rawVal) {
              q[fk] = rawVal;
            } else {
              q[fk] = DEFAULT_VALUES[fk];
            }
          } else {
            q[fk] = DEFAULT_VALUES[fk];
          }
        }
        const weightCol = fieldToCol.weight;
        q.weight = weightCol == null ? DEFAULT_VALUES.weight : String(row[weightCol] || '').trim() || DEFAULT_VALUES.weight;
        const allowUnknownCol = fieldToCol.allowUnknown;
        const allowUnknownRaw = allowUnknownCol == null ? '' : String(row[allowUnknownCol] || '').trim().toLowerCase();
        q.allowUnknown = ['1', 'true', 'yes', extension.unknownRatio.template.csvYes].includes(allowUnknownRaw);
        q.scoreInput = q.stepValue || '1';
        q.scoreOptions = [];
        applyTemplateQuestionScoreInput(q, q.scoreInput);
        newQuestions.push(q);
      }

      if (!newQuestions.length) {
        appToast.showToast({ title: localeCopy.copy_d1f2f20702, icon: 'none' });
        return;
      }

      // Flush any pending question inputs
      this._flushQuestionInputs();

      let finalQuestions;
      if (replaceMode) {
        finalQuestions = newQuestions;
      } else {
        finalQuestions = (this.data.templateForm.questions || []).concat(newQuestions);
      }

      this.setData({
        showTemplateCsvDialog: false,
        templateCsvHeaders: [],
        templateCsvSamples: [],
        templateCsvMapping: {},
        templateCsvFullRows: [],
        templateCsvImportRows: [],
        templateForm: Object.assign({}, this.data.templateForm, { questions: finalQuestions }),
        expandedQuestionIndex: -1,
        questionInputValues: {},
        questionValidationErrors: {}
      });

      appToast.showToast({ title: localeCopy.copy_4c8603086a + newQuestions.length + localeCopy.copy_9ff661a507, icon: 'success' });
    },

    cancelTemplateCsvImport() {
      this.setData({
        showTemplateCsvDialog: false,
        templateCsvHeaders: [],
        templateCsvSamples: [],
        templateCsvMapping: {},
        templateCsvFullRows: [],
        templateCsvImportRows: []
      });
    },

    toggleTemplateCsvReplaceMode() {
      this.setData({ templateCsvReplaceMode: !this.data.templateCsvReplaceMode });
    },

    exportTemplate() {
      this._flushQuestionInputs();
      const questions = this.data.templateForm.questions || [];
      if (!questions.length) {
        appToast.showToast({ title: localeCopy.copy_f35362f117, icon: 'none' });
        return;
      }
      const _this = this;
      appToast.showActionSheet({
        itemList: [localeCopy.copy_7ffcbc33aa, localeCopy.copy_5503123f4c],
        success: (res) => {
          const format = res.tapIndex === 0 ? 'csv' : 'excel';
          const headers = [
            { key: 'question', label: localeCopy.copy_1af596e2ba },
            { key: 'scoreLabel', label: localeCopy.copy_fd0da10351 },
            { key: 'weight', label: extension.unknownRatio.template.questionWeight },
            { key: 'allowUnknown', label: extension.unknownRatio.template.allowUnknown },
            { key: 'minValue', label: localeCopy.copy_e24b33ba5f },
            { key: 'startValue', label: localeCopy.copy_4366ed3bb6 },
            { key: 'maxValue', label: localeCopy.copy_8ca6566932 },
            { key: 'stepValue', label: localeCopy.copy_4b62966880 }
          ];
          const rows = questions.map(function (q) {
            return {
              question: q.question || '',
              scoreLabel: q.scoreLabel || '',
              weight: q.weight || '1',
              allowUnknown: q.allowUnknown === true ? extension.unknownRatio.template.csvYes : extension.unknownRatio.template.csvNo,
              minValue: q.minValue || '0',
              startValue: q.startValue || '0',
              maxValue: q.maxValue || '10',
              stepValue: q.scoreMode === 'invalid' ? q.scoreInput
                : (q.scoreOptions && q.scoreOptions.length ? q.scoreOptions.join(',') : (q.stepValue || '1'))
            };
          });
          if (format === 'excel') {
            _this.callCloud('buildTableFile', { headers: headers, rows: rows, sheetName: localeCopy.copy_fac1711a09 }).then(function (result) {
              if (result && result.status === 'success' && result.fileBase64) {
                saveAndShareFile(result.fileBase64, localeCopy.copy_44db0286b0, 'xlsx');
              } else {
                appToast.showToast({ title: localeCopy.copy_2b61466286, icon: 'none' });
              }
            }).catch(function () {
              appToast.showToast({ title: localeCopy.copy_2b61466286, icon: 'none' });
            });
          } else {
            saveAndShareFile(buildCsv(headers, rows), localeCopy.copy_44db0286b0, 'csv');
          }
        }
      });
    },

    startTemplateConfigDrag(e) {
      const index = Number(e.currentTarget.dataset.index);
      const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!touch || touch.clientY == null || !this.data.ruleForm.clauseTemplateConfigs[index]) return;
      const touchY = touch.clientY;
      this._templateConfigDragStartY = touchY;
      const state = this._templateConfigDragState = { currentIndex: index };
      this._templateConfigEffectiveScrollTop = this.data.templateConfigScrollTop || 0;
      this.setData({ dragActive: true, draggingClauseTemplateIndex: index, dragTemplateInsertIndex: index, dragTemplateGhostVisible: false });
      let self = this;
      wx.createSelectorQuery().in(this).selectAll('.template-config-card').boundingClientRect(function(rects) {
        if (self._templateConfigDragState === state && rects && rects.length) {
          self._templateConfigCardRects = rects;
          let cardRect = rects[index];
          if (cardRect) {
            self._templateConfigCardOriginalTop = cardRect.top;
            self._templateConfigCardLeft = cardRect.left;
            self._templateConfigCardWidth = cardRect.width;
            self._templateConfigFingerOffsetInCard = touchY - cardRect.top;
            self.setData({
              dragTemplateGhostTop: cardRect.top,
              dragTemplateGhostLeft: cardRect.left,
              dragTemplateGhostWidth: cardRect.width,
              dragTemplateGhostVisible: true
            });
          }
        }
      }).exec();
      wx.createSelectorQuery().in(this).select('.template-config-scroll').boundingClientRect(function(rect) {
        if (self._templateConfigDragState === state && rect) self._templateConfigDragScrollRect = rect;
      }).exec();
    },

    onTemplateConfigDragMove(e) {
      const state = this._templateConfigDragState;
      if (!state || this.data.draggingClauseTemplateIndex < 0) return;
      let touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
      if (!touch || touch.clientY == null) return;
      const touchY = touch.clientY;
      this._templateConfigDragLastY = touchY;
      let self = this;
      let now = Date.now();

      let sr = this._templateConfigDragScrollRect;
      if (sr) {
        let viewHeight = sr.bottom - sr.top;
        let edgeSize = Math.min(70, viewHeight * 0.22);
        let middleTop = sr.top + edgeSize;
        let middleBottom = sr.bottom - edgeSize;
        let scrollDelta = 0;
        if (touchY < middleTop) {
          let distIntoEdge = middleTop - touchY;
          let factor = Math.min(distIntoEdge / edgeSize, 3);
          scrollDelta = -Math.round(5 * factor);
        } else if (touchY > middleBottom) {
          let distIntoEdge = touchY - middleBottom;
          let factor = Math.min(distIntoEdge / edgeSize, 3);
          scrollDelta = Math.round(5 * factor);
        }
        if (scrollDelta !== 0) {
          self._templateConfigEffectiveScrollTop = Math.max(0, (self._templateConfigEffectiveScrollTop || 0) + scrollDelta);
        }
      }

      if (self._templateConfigLastUpdateTime && now - self._templateConfigLastUpdateTime < 33) return;
      self._templateConfigLastUpdateTime = now;

      wx.createSelectorQuery().in(this).selectAll('.template-config-card').boundingClientRect(function(rects) {
        if (!rects || !rects.length || self._templateConfigDragState !== state) return;
        self._templateConfigCardRects = rects;
        let y = self._templateConfigDragLastY;
        if (y == null) return;

        let newInsertIndex = rects.length;
        for (let i = 0; i < rects.length; i++) {
          if (y < rects[i].top + rects[i].height / 2) {
            newInsertIndex = i;
            break;
          }
        }

        let sr = self._templateConfigDragScrollRect;
        let ghostTop;
        if (self._templateConfigFingerOffsetInCard != null) {
          ghostTop = y - self._templateConfigFingerOffsetInCard;
        } else if (self._templateConfigCardOriginalTop != null && self._templateConfigDragStartY != null) {
          ghostTop = self._templateConfigCardOriginalTop + (y - self._templateConfigDragStartY);
        }
        if (sr) {
          let draggedRect = rects[self._templateConfigDragState.currentIndex];
          let ghostHeight = draggedRect ? draggedRect.height : 60;
          ghostTop = Math.max(sr.top, Math.min(sr.bottom - ghostHeight, ghostTop));
        }

        let update = {};
        if (newInsertIndex !== self.data.dragTemplateInsertIndex) update.dragTemplateInsertIndex = newInsertIndex;
        if (ghostTop !== self.data.dragTemplateGhostTop) update.dragTemplateGhostTop = ghostTop;
        if (self._templateConfigEffectiveScrollTop != null) update.templateConfigScrollTop = self._templateConfigEffectiveScrollTop;
        if (Object.keys(update).length) self.setData(update);
      }).exec();
    },

    endTemplateConfigDrag(e) {
      const state = this._templateConfigDragState;
      if (!state) return;
      const from = state.currentIndex;
      const insert = this.data.dragTemplateInsertIndex;
      const to = insert > from ? insert - 1 : insert;
      const configs = this.data.ruleForm.clauseTemplateConfigs;
      const patch = (!e || e.type !== 'touchcancel') && to !== from && configs[from] && configs[to]
        ? this.buildClauseTemplateListPatch(moveItem(configs, from, to)) : {};
      this._templateConfigDragState = null;
      this._templateConfigCardRects = null;
      this._templateConfigDragScrollRect = null;
      this._templateConfigDragLastY = null;
      this._templateConfigCardOriginalTop = null;
      this._templateConfigDragStartY = null;
      this._templateConfigCardLeft = null;
      this._templateConfigCardWidth = null;
      this._templateConfigEffectiveScrollTop = null;
      this._templateConfigFingerOffsetInCard = null;
      this._templateConfigLastUpdateTime = null;
      this.setData({ ...patch, dragActive: false, draggingClauseTemplateIndex: -1, dragTemplateInsertIndex: -1, dragTemplateGhostVisible: false });
    },

    onTemplateConfigDragCancel() {
      this.endTemplateConfigDrag({type:'touchcancel'});
    },

    deleteTemplate(e) {
      const { id } = e.currentTarget.dataset;
      appToast.showModal({
        title: localeCopy.copy_697796da96,
        content: localeCopy.copy_4e5413a807,
        success: async (res) => {
          if (!res.confirm) {
            return;
          }

          try {
            const result = await this.callCloud('deleteScoreTemplate', { id });
            if (result.status !== 'success') {
              appToast.showToast({
                title: result.message || localeCopy.copy_076bb5d383,
                icon: 'none'
              });
              return;
            }

            await this.loadTemplateList();
            appToast.showToast({
              title: localeCopy.copy_cf540b4349,
              icon: 'success'
            });
          } catch (error) {
            appToast.showToast({
              title: localeCopy.copy_076bb5d383,
              icon: 'none'
            });
          }
        }
      });
    }
  }
});
