function locationError(code) {
  return Object.assign(new Error(code), { code });
}

export function requestScoringLocation() {
  return new Promise((resolve, reject) => {
    if (!globalThis.navigator?.geolocation) { reject(locationError('location_unsupported')); return; }
    navigator.geolocation.getCurrentPosition(position => {
      const { latitude, longitude, accuracy } = position.coords;
      if (![latitude, longitude, accuracy].every(Number.isFinite) || accuracy < 0) {
        reject(locationError('location_unavailable')); return;
      }
      resolve({ latitude, longitude, accuracy, capturedAt: new Date(position.timestamp).toISOString() });
    }, error => reject(locationError(({ 1: 'location_denied', 3: 'location_timeout' })[error.code] || 'location_unavailable')),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  });
}
