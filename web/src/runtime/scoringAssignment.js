import homeCopy from '@/locales/zh-CN/shared/home.js';

const home = homeCopy.text;

export function assignmentFor(target) {
  const label = typeof target.assignmentLabel === 'object' && target.assignmentLabel ? target.assignmentLabel : {};
  const nature = label.assignmentNature || target.assignmentNature || target.assignmentKind;
  return { ...target, ...label, assignmentNatureLabel: label.assignmentNatureLabel || label.assignmentNatureName || target.assignmentNatureLabel || target.assignmentNatureName
    || { staff: home.assignmentNatureStaff, liaison: home.assignmentNatureLiaison, other: home.assignmentNatureOther }[nature] };
}
