// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

// 题分、已舍入均分和客观分最多三位，题目权重最多四位。先用整数保留乘积的七位小数，
// 求完和与平均值后再对绝对值四舍五入，避免对每一道题过早舍入。
const SCORE_SCALE = 1000;
const WEIGHT_SCALE = 10000;

// 历史快照中的额外小数位、超出安全整数范围的乘积才逐位计算，不要求小程序支持大整数。
function decimalParts(number) {
  const parts = Math.abs(number).toExponential().split('e');
  return { digits: parts[0].replace('.', ''), power: Number(parts[1]) };
}

function addProduct(columns, score, weight, shift) {
  const a = decimalParts(score);
  const b = decimalParts(weight);
  const sign = Math.sign(score) * Math.sign(weight);
  for (let i = 0; i < a.digits.length; i++) {
    for (let j = 0; j < b.digits.length; j++) {
      const power = a.power + b.power + shift - i - j;
      const product = sign * Number(a.digits[i]) * Number(b.digits[j]);
      columns.set(power, (columns.get(power) || 0) + product);
    }
  }
}

function decimalValue(columns, count) {
  const low = Math.min(-4, ...columns.keys());
  const high = Math.max(0, ...columns.keys());
  // 先从最低位进位，确认正负；再按绝对值归并，保留到第四位判断是否进一。
  let carry = 0;
  for (let p = low; p <= high; p++) carry = Math.floor(((columns.get(p) || 0) + carry) / 10);
  const sign = carry < 0 ? -1 : 1;
  const digits = [];
  carry = 0;
  for (let p = low; p <= high || carry; p++) {
    const value = sign * (columns.get(p) || 0) + carry;
    carry = Math.floor(value / 10);
    if (p >= -4) digits.push(value - carry * 10);
  }
  let remainder = 0;
  for (let i = digits.length - 1; i >= 0; i--) {
    const dividend = remainder * 10 + digits[i];
    digits[i] = Math.floor(dividend / count);
    remainder = dividend % count;
  }
  // 极大分值的千分位整数也可能超过安全范围，在十进制中完成最后一次进位。
  if (digits[0] >= 5) {
    let i = 1;
    while (digits[i] === 9) digits[i++] = 0;
    digits[i] = (digits[i] || 0) + 1;
  }
  const rounded = Number(digits.slice(1).reverse().join('') + 'e-3');
  return rounded ? sign * rounded : 0;
}

function createScoreSum() {
  let total = 0;
  let columns;
  function add(score, weight = 1) {
    const value = Number(score);
    const factor = Number(weight);
    if (!Number.isFinite(value) || !Number.isFinite(factor) || !value || !factor) return;
    if (!columns) {
      const points = Math.round(value * SCORE_SCALE);
      const multiplier = Math.round(factor * WEIGHT_SCALE);
      const product = points * multiplier;
      if (points / SCORE_SCALE === value && multiplier / WEIGHT_SCALE === factor
        && Number.isSafeInteger(product) && Number.isSafeInteger(total + product)) {
        total += product;
        return;
      }
      columns = new Map();
      if (total) addProduct(columns, total, 1, -7);
    }
    addProduct(columns, value, factor, 0);
  }
  function value(count = 1) {
    if (columns) return decimalValue(columns, count);
    const divisor = WEIGHT_SCALE * count;
    const magnitude = Math.abs(total);
    const remainder = magnitude % divisor;
    const units = (magnitude - remainder) / divisor + (remainder * 2 >= divisor ? 1 : 0);
    return units ? Math.sign(total) * units / SCORE_SCALE : 0;
  }
  return { add, value };
}

function weightedScore(score, weight) {
  const sum = createScoreSum();
  sum.add(score, weight);
  return sum.value();
}

const sharedModule = Object.freeze({ createScoreSum, weightedScore });

export { createScoreSum, weightedScore };
export default sharedModule;
