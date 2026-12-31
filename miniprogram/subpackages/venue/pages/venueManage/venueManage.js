const venueManagementBehavior = require('./venueManagementBehavior');

Page({
  behaviors: [require('../../../../utils/operationEvents').use('onLoad'), venueManagementBehavior],
  onLoad(options) { this.managementLoad(options); },
  onShow() { this.managementShow(); },
  onHide() { this.managementHide(); },
  onUnload() { this.managementUnload(); },
  onResize() { this.applyNavigationBarMetrics(); }
});
