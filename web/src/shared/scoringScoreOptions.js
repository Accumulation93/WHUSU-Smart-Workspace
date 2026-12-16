// 由 scripts/sync-shared-modules.js 从唯一源生成，请勿直接修改；修改唯一源后重新运行 node scripts/sync-shared-modules.js --write
'use strict';

const MIN_OPTION_COUNT = 2;
const MAX_OPTION_COUNT = 50;
const MAX_CENTS = 9999999999;

function numericText(value) {
  return String(value == null ? '' : value).trim();
}

function parseNumber(value) {
  const text = numericText(value);
  if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(text)) return null;
  const number = Number(text);
  const cents = Math.round(number * 100);
  if (!Number.isFinite(number) || Math.abs(cents) > MAX_CENTS
    || Math.abs(number * 100 - cents) > 0.000001) return null;
  return cents === 0 ? 0 : cents / 100;
}

function parseOptionList(value) {
  let items;
  if (Array.isArray(value)) items = value;
  else {
    const text = numericText(value).replace(/，/g, ',');
    if (!text || !text.includes(',')) return { ok: false, options: [] };
    items = text.split(',');
  }
  if (items.length < MIN_OPTION_COUNT || items.length > MAX_OPTION_COUNT) {
    return { ok: false, options: [] };
  }
  const seen = new Set();
  const options = [];
  for (const item of items) {
    const number = parseNumber(item);
    if (number == null || seen.has(number)) return { ok: false, options: [] };
    seen.add(number);
    options.push(number);
  }
  options.sort((left, right) => left - right);
  return { ok: true, options };
}

function gcd(left, right) {
  let a = Math.abs(left);
  let b = Math.abs(right);
  while (b) {
    const next = a % b;
    a = b;
    b = next;
  }
  return a;
}

function deriveScoreRange(options) {
  const normalized = parseOptionList(options);
  if (!normalized.ok) return null;
  const values = normalized.options;
  const cents = values.map(value => Math.round(value * 100));
  let stepCents = 0;
  for (let index = 1; index < cents.length; index += 1) {
    stepCents = gcd(stepCents, cents[index] - cents[index - 1]);
  }
  return {
    minValue: values[0],
    startValue: values[0],
    maxValue: values[values.length - 1],
    stepValue: stepCents > 0 ? stepCents / 100 : 1,
    scoreOptions: values.slice()
  };
}

function parseScoreStepInput(value) {
  if (Array.isArray(value)) {
    const range = deriveScoreRange(value);
    return range ? { ok: true, mode: 'options', ...range } : { ok: false, mode: '', scoreOptions: [] };
  }
  const text = numericText(value).replace(/，/g, ',');
  if (!text) return { ok: false, mode: '', scoreOptions: [] };
  if (text.includes(',')) {
    const range = deriveScoreRange(text);
    return range ? { ok: true, mode: 'options', ...range } : { ok: false, mode: '', scoreOptions: [] };
  }
  const stepValue = parseNumber(text);
  if (stepValue == null || stepValue <= 0) return { ok: false, mode: '', scoreOptions: [] };
  return { ok: true, mode: 'continuous', stepValue, scoreOptions: [] };
}

function storedScoreOptions(value) {
  if (value == null || value === '') return [];
  let source = value;
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source);
    } catch (_) {
      source = source.replace(/，/g, ',').split(',');
    }
  }
  const parsed = parseOptionList(source);
  return parsed.ok ? parsed.options : [];
}

function formatScoreNumber(value) {
  const number = parseNumber(value);
  return number == null ? '' : String(number);
}

function formatScoreOptions(value, separator = '、') {
  const options = storedScoreOptions(value);
  return options.map(formatScoreNumber).join(separator);
}

function formatScoreInput(question) {
  const options = storedScoreOptions(question && (question.scoreOptions || question.score_options_json));
  return options.length ? options.map(formatScoreNumber).join(',')
    : formatScoreNumber(question && question.stepValue);
}

function scoreMatchesOptions(score, options) {
  const normalized = storedScoreOptions(options);
  if (!normalized.length) return false;
  const number = parseNumber(score);
  return number != null && normalized.some(option => Math.abs(option - number) < 0.000001);
}

const sharedModule = Object.freeze({
  MIN_OPTION_COUNT,
  MAX_OPTION_COUNT,
  parseNumber,
  parseOptionList,
  deriveScoreRange,
  parseScoreStepInput,
  storedScoreOptions,
  formatScoreNumber,
  formatScoreOptions,
  formatScoreInput,
  scoreMatchesOptions
});

export { MIN_OPTION_COUNT, MAX_OPTION_COUNT, parseNumber, parseOptionList, deriveScoreRange, parseScoreStepInput, storedScoreOptions, formatScoreNumber, formatScoreOptions, formatScoreInput, scoreMatchesOptions };
export default sharedModule;
