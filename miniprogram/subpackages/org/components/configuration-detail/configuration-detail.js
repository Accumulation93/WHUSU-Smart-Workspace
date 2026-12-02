'use strict';
Component({
  options: { styleIsolation: 'apply-shared' },
  properties: { sections: { type: Array, value: [] }, compact: { type: Boolean, value: false } },
  data: { blocks: [] },
  observers: {
    sections: function(sections) {
      const blocks = [];
      (sections || []).forEach(section => {
        let heading = section.title;
        if (section.rows && section.rows.length) {
          blocks.push({ key: section.key, heading, title: '', rows: section.rows }); heading = '';
        }
        (section.groups || []).forEach(group => {
          blocks.push({ key: section.key + ':' + group.key, heading, title: group.title, rows: group.rows }); heading = '';
        });
      });
      this.setData({ blocks });
    }
  }
});
