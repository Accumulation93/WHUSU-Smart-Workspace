import { nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue';
import { callApi, requireSuccess } from './api.js';
import { session } from './session.js';

export async function readObjectiveDirectory(management) {
  const result = requireSuccess(await callApi('listObjectiveScoreItems', {}));
  if (!Array.isArray(result.activities) || !Array.isArray(result.items)) throw new Error();
  const items = result.items.filter(item => (management && item.canManage)
    || (item.canImport && (item.targetCount !== 0 || item.recordedCount > 0 || item.importedCount > 0)));
  const ids = new Set(items.map(item => item.activityId));
  const activities = result.activities.filter(row => ids.has(row.id) || (management && row.canManage));
  if (management) return { activities, items };
  return {
    activities: activities.map(row => ({ ...row, canManage: false })),
    items: items.map(row => ({ ...row, canManage: false, canDelete: false }))
  };
}

export function useObjectiveDirectory(management, enabled = () => true) {
  const available = ref(false), manageable = ref(false), loading = ref(false), failed = ref(false);
  const scope = () => [enabled(), session.status, session.user?.id, session.context?.organizationId, session.context?.contextId].join('|');
  let active = false, generation = 0, initial = null;
  function reset() {
    generation++;
    available.value = manageable.value = loading.value = failed.value = false;
    initial = null;
  }
  async function discover() {
    reset();
    if (!active || !enabled()) return;
    const version = generation, expected = scope();
    const current = () => active && generation === version && scope() === expected;
    loading.value = true;
    try {
      const result = await readObjectiveDirectory(management);
      if (!current()) return;
      initial = result;
      manageable.value = result.activities.some(activity => activity.canManage);
      available.value = result.activities.length > 0;
      nextTick(() => { if (current()) initial = null; });
    } catch (error) {
      if (current() && error.statusCode !== 403 && !['forbidden', 'no_permission'].includes(error.status)) failed.value = true;
    } finally { if (current()) loading.value = false; }
  }
  function takeInitial() {
    const result = initial;
    initial = null;
    return result;
  }
  function activate() { if (!active) { active = true; discover(); } }
  function deactivate() { active = false; reset(); }
  onMounted(activate);
  onActivated(activate);
  onDeactivated(deactivate);
  onBeforeUnmount(deactivate);
  watch(scope, discover);
  return { available, manageable, loading, failed, discover, takeInitial };
}
