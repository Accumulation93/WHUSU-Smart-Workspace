export function scoringActivityLocation(route, activityId) {
  const query = { ...route.query, activityId };
  if (query.tab === 'results') delete query.tab;
  return { query, hash: route.hash };
}
