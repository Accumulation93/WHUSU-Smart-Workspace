// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// One result per assignment or object. Legacy rows without a key stay independent.
function resultKey(member) {
  if (member.objectId) return 'object:' + member.objectId;
  if (member.assignmentId) return 'assignment:' + member.assignmentId;
  return null;
}

function summary(groups, flat = [], displayMode = 'score', page) {
  if (page && page.stats && page.stats.unique) return page.stats.unique;
  if (page && page.next) {
    // Older servers count rows. Overlapping scopes cannot be resolved until all batches arrive.
    if (groups.length <= 1 && page.stats) return page.stats;
    return { count: '--', maxScore: '--', avgScore: '--' };
  }
  const seen = new Set();
  let count = 0;
  let sum = 0;
  let max = -Infinity;
  let showScores = displayMode !== 'grade';
  for (const group of groups.length ? groups : [{ members: flat }]) {
    if (group.displayMode === 'grade') showScores = false;
    for (const member of group.members) {
      // Check visibility before skipping duplicates, even if a score was already seen.
      if (member.displayFacts && member.displayFacts.gradeName) showScores = false;
      const key = resultKey(member);
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      count++;
      if (!showScores) continue;
      const score = parseFloat(member.finalScore);
      if (!Number.isFinite(score)) {
        showScores = false;
        continue;
      }
      sum += score;
      max = Math.max(max, score);
    }
  }
  return {
    count,
    maxScore: count && showScores ? max.toFixed(1) : '--',
    avgScore: count && showScores ? (sum / count).toFixed(1) : '--'
  };
}

function gradeDistribution(members, unrated) {
  const labels = new Map();
  const seen = new Set();
  let overlaps = false;
  members.forEach((member, index) => {
    const grade = member.grade || unrated;
    if (!grade) return;
    if (!labels.has(grade)) labels.set(grade, new Set());
    const key = resultKey(member) || index;
    const keys = labels.get(grade);
    if (keys.has(key)) return;
    if (seen.has(key)) overlaps = true;
    seen.add(key);
    keys.add(key);
  });
  return Array.from(labels, ([grade, keys]) => ({ grade, count: keys.size, overlaps }));
}

const sharedModule = Object.freeze({ summary, gradeDistribution });

export { summary, gradeDistribution };
export default sharedModule;
