Component({
  behaviors: [require('../../../../../../utils/operationEvents').use('!')],
  options: { styleIsolation: 'apply-shared' },
  properties: {
    item: Object,
    merit: Boolean,
    expanded: Boolean,
    localeCopy: Object,
    publicationNatureCopy: Object,
    publicationTargetKind: String
  },
  methods: {
    toggleDetails() { this.triggerEvent('toggle'); }
  }
});
