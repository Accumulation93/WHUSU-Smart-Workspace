Component({
  options: { styleIsolation: 'apply-shared' },
  properties: {
    value: { type: Object, value: null },
    showGroupTitle: { type: Boolean, value: true },
    showValuesHint: { type: Boolean, value: true }
  }
});
