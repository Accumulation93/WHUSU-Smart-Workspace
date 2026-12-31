const localeCopy = require('../../package-resources/locales/zh-CN/generated/subpackages/venue/components/venueBookingDetail/venueBookingDetail');
Component({
  behaviors: [require('../../../../utils/operationEvents').use('!')],
  properties: {
    booking: {
      type: Object,
      value: {}
    }
  },

  data: {
    localeCopy,
    expandedNodeKey: ''
  },

  methods: {
    toggleFlowNode(e) {
      const key = e.currentTarget.dataset.nodeKey;
      if (!key) return;
      this.setData({ expandedNodeKey: this.data.expandedNodeKey === key ? '' : key });
    }
  }
});
