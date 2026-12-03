function locationError(code) {
  return Object.assign(new Error(code), { code });
}

function requestScoringLocation() {
  return new Promise((resolve, reject) => {
    if (typeof wx.getLocation !== 'function') { reject(locationError('location_unsupported')); return; }
    let finished = false;
    const timer = setTimeout(function () { finish(locationError('location_timeout')); }, 20000);
    function finish(error, value) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(value);
    }
    wx.getLocation({
      type: 'wgs84',
      isHighAccuracy: true,
      highAccuracyExpireTime: 15000,
      success(result) {
        const latitude = result.latitude;
        const longitude = result.longitude;
        const accuracy = result.horizontalAccuracy == null ? result.accuracy : result.horizontalAccuracy;
        if (![latitude, longitude, accuracy].every(Number.isFinite) || accuracy < 0) {
          finish(locationError('location_unavailable')); return;
        }
        finish(null, { latitude, longitude, accuracy, capturedAt: new Date().toISOString() });
      },
      fail(error) {
        const message = String(error && error.errMsg || '');
        finish(locationError(/auth deny|auth denied|permission|authorize|privacy/i.test(message) ? 'location_denied'
          : /timeout/i.test(message) ? 'location_timeout' : 'location_unavailable'));
      }
    });
  });
}

module.exports = { requestScoringLocation };
