import scoreOptionsTool from '../shared/scoringScoreOptions.js';

export function quickScores(question) {
  const scoreOptions = scoreOptionsTool.storedScoreOptions(question.scoreOptions);
  if (scoreOptions.length) return scoreOptions.map(value => String(value));
  return getQuickScores(question.minValue, question.maxValue, question.startValue, question.stepValue);
}

function getQuickScores(minValue, maxValue, startValue, stepValue) {
  const numbers = [minValue, maxValue, startValue, stepValue].map(Number);
  const units = numbers.map(value => Math.round(value * 1000));
  if (units.some((value, i) => !Number.isSafeInteger(value) || Math.abs(numbers[i] - value / 1000) > 1e-8)) return [];
  const [min, max, start, step] = units;
  if (step <= 0 || start > max || min > max) return [];
  const first = start + Math.max(0, Math.ceil((min - start) / step)) * step;
  const intervals = Math.floor((max - first) / step);
  if (!Number.isSafeInteger(intervals) || intervals < 0) return [];
  const last = first + intervals * step;
  const limit = 25;
  if (intervals < limit) {
    return Array.from({ length: intervals + 1 }, (_, i) => String((first + i * step) / 1000));
  }

  let tick;
  for (let scale = 1; !tick; scale *= 10) {
    tick = [scale, 2 * scale, 5 * scale].find(size =>
      Math.ceil(last / size) - Math.floor(first / size) - 1 <= limit - 2);
  }
  const values = [first];
  for (let mark = (Math.floor(first / tick) + 1) * tick; mark < last; mark += tick) {
    const value = first + Math.round((mark - first) / step) * step;
    if (value > values[values.length - 1] && value < last) values.push(value);
  }
  values.push(last);
  return values.map(value => String(value / 1000));
}

export function allowsNegativeScore(question) {
  return !question.isDiscrete && question.minValue < 0 && question.startValue < 0;
}

export function scoreKey(value, key) {
  const current = String(value ?? '').trim();
  if (key === 'backspace') return current.slice(0, -1);
  if (key === '.') return current === '' || current === '-' ? current + '0.' : current.includes('.') ? current : current + '.';
  if (key === '-') return current.startsWith('-') ? current.slice(1) : '-' + current;
  if (!/^\d$/.test(key)) return current;
  if (current === '-0') return '-' + key;
  return current === '0' ? key : current + key;
}
