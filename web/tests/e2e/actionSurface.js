import { expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let nativeSamples;
export function nativeActionSamples() {
  if (!nativeSamples) {
    const cwd = fileURLToPath(new URL('../../../', import.meta.url));
    nativeSamples = JSON.parse(execFileSync(process.execPath, ['scripts/ui-button-library-test.js', '--press-samples'], { cwd, encoding: 'utf8' }));
  }
  return nativeSamples;
}

export function nativeActionClasses(sample) {
  return sample.classes.filter(name => !name.startsWith('ui-press-')).join(' ');
}

export async function expectChipActionGap(button) {
  await expect(button).toBeVisible();
  const { gap, expected } = await button.evaluate(node => {
    const above = node.previousElementSibling;
    const chips = above.matches('.chip') ? [above] : Array.from(above.querySelectorAll('.chip'));
    const bottoms = chips.filter(chip => chip.getClientRects().length).map(chip => chip.getBoundingClientRect().bottom);
    if (!bottoms.length) throw new Error('Expected a visible chip above the action');
    return {
      gap: node.getBoundingClientRect().top - Math.max(...bottoms),
      expected: parseFloat(getComputedStyle(node).getPropertyValue('--ui-field-gap'))
    };
  });
  expect(gap).toBeCloseTo(expected, 0);
}

async function expectPlainEffects(button) {
  for (const property of ['box-shadow', 'text-shadow', 'filter', 'backdrop-filter', 'mask-image']) {
    await expect(button).toHaveCSS(property, 'none');
  }
  await expect(button).toHaveCSS('opacity', '1');
  expect(await button.evaluate(node => ['::before', '::after'].map(pseudo =>
    getComputedStyle(node, pseudo).content))).toEqual(['none', 'none']);
}

export async function expectSolidAction(button) {
  await expect(button).toHaveCSS('background-image', 'none');
  await expectPlainEffects(button);
}

export async function expectWhiteGlassAction(button) {
  await expect(button).toHaveCSS('background-image', 'linear-gradient(135deg, rgba(255, 255, 255, 0.96) 0%, rgba(246, 249, 255, 0.88) 100%)');
  await expect(button).toHaveCSS('background-origin', 'border-box');
  await expect(button).toHaveCSS('background-clip', 'border-box');
  await expect(button).toHaveCSS('border-top-color', 'rgba(191, 219, 254, 0.86)');
  await expect(button).toHaveCSS('color', 'rgb(30, 41, 59)');
  await expectPlainEffects(button);
}

export async function expectCompactAction(button, danger = false, pressed = false) {
  await expect(button).toHaveCSS('background-image', danger
    ? 'linear-gradient(135deg, rgba(254, 242, 242, 0.94), rgba(254, 226, 226, 0.78))'
    : 'linear-gradient(135deg, rgba(239, 246, 255, 0.92), rgba(219, 234, 254, 0.72))');
  await expect(button).toHaveCSS('color', danger ? 'rgb(220, 38, 38)' : 'rgb(37, 99, 235)');
  await expect(button).toHaveCSS('border-top-color', danger ? 'rgba(252, 165, 165, 0.58)' : 'rgba(147, 197, 253, 0.58)');
  await expect(button).toHaveCSS('border-top-width', '1px');
  await expect(button).toHaveCSS('background-origin', 'border-box');
  await expect(button).toHaveCSS('background-clip', 'border-box');
  await expect(button).toHaveCSS('background-repeat', 'no-repeat');
  await expect(button).toHaveCSS('box-shadow', pressed ? 'none' : 'rgba(255, 255, 255, 0.72) 0px 0.5px 0px 0px inset');
  for (const property of ['text-shadow', 'filter', 'backdrop-filter', 'mask-image']) {
    await expect(button).toHaveCSS(property, 'none');
  }
  await expect(button).toHaveCSS('opacity', '1');
  await expect(button).toHaveCSS('align-items', 'center');
  await expect(button).toHaveCSS('justify-content', 'center');
  expect(await button.evaluate(node => ['::before', '::after'].map(pseudo =>
    getComputedStyle(node, pseudo).content))).toEqual(['none', 'none']);
}
