'use strict';

// 模拟微信评分页的 setData。行级补丁只替换对应下标，不替换整张答卷或名单。
module.exports = function applyScoreData(data, patch) {
  for (const [key, value] of Object.entries(patch)) {
    const row = /^questionList\[(\d+)\](?:\.(\w+))?$/.exec(key);
    const target = /^targetGroups\[(\d+)\]\.targets\[(\d+)\]$/.exec(key);
    if (row && row[2]) data.questionList[Number(row[1])][row[2]] = value;
    else if (row) data.questionList[Number(row[1])] = value;
    else if (target) data.targetGroups[Number(target[1])].targets[Number(target[2])] = value;
    else data[key] = value;
  }
};
