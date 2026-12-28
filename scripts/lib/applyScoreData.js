'use strict';

// 模拟微信评分页的 setData。行级补丁只替换对应下标，不替换整张答卷。
module.exports = function applyScoreData(data, patch) {
  for (const [key, value] of Object.entries(patch)) {
    const row = /^questionList\[(\d+)\]$/.exec(key);
    if (row) data.questionList[Number(row[1])] = value;
    else data[key] = value;
  }
};
