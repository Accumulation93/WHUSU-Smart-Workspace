'use strict';

// WGS84 -> GCJ02 数学换算，公式核对来源：
// https://github.com/wandergis/coordtransform/blob/master/index.js
// 仅统一比较坐标系，不改变保存中心、原始定位或历史记录。
function wgs84ToGcj02(latitude, longitude) {
  if (!(longitude > 73.66 && longitude < 135.05 && latitude > 3.86 && latitude < 53.55)) return { latitude, longitude };
  const x = longitude - 105, y = latitude - 35, pi = Math.PI;
  const wave = (axis, terms) => terms.reduce((sum, [amplitude, period]) => sum + amplitude * Math.sin(axis * pi / period), 0) * 2 / 3;
  const common = wave(x, [[20, 1 / 6], [20, 1 / 2]]);
  const north = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x))
    + common + wave(y, [[20, 1], [40, 3], [160, 12], [320, 30]]);
  const east = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x))
    + common + wave(x, [[20, 1], [40, 3], [150, 12], [300, 30]]);
  const axis = 6378245, eccentricity = 0.00669342162296594323;
  const radians = latitude * pi / 180;
  const magic = 1 - eccentricity * Math.sin(radians) ** 2;
  return {
    latitude: latitude + north * 180 * magic ** 1.5 / (axis * (1 - eccentricity) * pi),
    longitude: longitude + east * 180 * Math.sqrt(magic) / (axis * Math.cos(radians) * pi)
  };
}

module.exports = { wgs84ToGcj02 };
