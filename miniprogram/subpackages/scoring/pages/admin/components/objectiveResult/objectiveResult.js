'use strict';

const copy = require('../../../../../../locales/zh-CN/objectiveScoring');

Component({
  options: { styleIsolation: 'apply-shared' },
  properties: { items: { type: Array, value: [] } },
  data: { copy }
});
