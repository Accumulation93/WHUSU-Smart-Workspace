Component({
  behaviors: [require('../../utils/operationEvents').use('!')],
  options: { styleIsolation: 'apply-shared' },
  properties: {
    model: { type: Object, value: null }
  },
  methods: {
    choose(event) {
      const model = this.data.model;
      const key = event.currentTarget.dataset.key;
      if (model && model.layout === 'inline' && model.items.some(item => item.key === key && item.action)) {
        this.triggerEvent('choose', { key });
      }
    }
  }
});
