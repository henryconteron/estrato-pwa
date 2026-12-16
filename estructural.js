/*
 * Estrato Geología · cálculos estructurales y cartográficos.
 * Creado por Henry Conteron.
 *
 * Funciones puras, sin dependencias ni red. Se cargan en el navegador como
 * window.EstratoEstructural y en Node (pruebas) mediante require().
 *
 * Convenciones:
 * - Azimut en grados desde el norte, sentido horario, 0 ≤ a < 360.
 * - Planos: rumbo según la regla de la mano derecha (RHR): la dirección de
 *   buzamiento queda 90° a la derecha del rumbo (dir. buzamiento = rumbo + 90°).
 * - Líneas y polos: tendencia (trend) e inmersión (plunge), hemisferio inferior.
 * - Vectores en coordenadas Norte, Este, Abajo (NED).
 *
 * Fuentes de las fórmulas:
 * - Proyección de igual área (red de Schmidt) y polos: Lisle & Leyshon (2004),
 *   Stereographic Projection Techniques for Geologists and Civil Engineers;
 *   Allmendinger, Cardozo & Fisher (2012), Structural Geology Algorithms.
 * - Estadística de Fisher (k, α95): Fisher (1953) Proc. R. Soc. Lond. A 217;
 *   Fisher, Lewis & Embleton (1987) Statistical Analysis of Spherical Data.
 * - Tensor de orientación y parámetros K y C: Woodcock (1977) GSA Bull. 88.
 * - Estadística circular axial (ángulos duplicados) y prueba de Rayleigh:
 *   Mardia & Jupp (2000) Directional Statistics; Zar (2010) Biostatistical Analysis.
 * - UTM: serie de Krüger de 6.º orden, Karney (2011) J. Geodesy 85:475–485,
 *   elipsoide WGS84 (a = 6378137 m, f = 1/298.257223563), k0 = 0.9996.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EstratoEstructural = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RAD = Math.PI / 180, DEG = 180 / Math.PI;
  const finite = value => typeof value === 'number' && Number.isFinite(value);
  const norm360 = angle => ((angle % 360) + 360) % 360;
  /* Diferencia angular mínima entre dos azimuts (0–180). */
  const angularDifference = (a, b) => { const d = Math.abs(norm360(a) - norm360(b)); return d > 180 ? 360 - d : d; };
  const round = (value, digits = 1) => { const f = 10 ** digits; return Math.round(value * f) / f; };

  /* ---------- Rumbo, dirección de buzamiento y regla de la mano derecha ---------- */
  const dipDirectionFromStrike = strike => norm360(strike + 90);
  const strikeFromDipDirection = dipDirection => norm360(dipDirection - 90);

  /*
   * Comprueba si rumbo y dirección de buzamiento describen el mismo plano.
   * - 'rhr': la dirección de buzamiento está 90° a la derecha del rumbo.
   * - 'lhr': está 90° a la izquierda (rumbo anotado con la otra convención o al revés).
   * - 'inconsistent': no es perpendicular al rumbo dentro de la tolerancia.
   * Con buzamiento 0 la dirección no está definida y no se evalúa.
   */
  function planeConsistency(strike, dipDirection, dip = null, tolerance = 15) {
    if (!finite(strike) || !finite(dipDirection)) return {status: 'incomplete'};
    if (finite(dip) && dip === 0) return {status: 'horizontal'};
    const rhrError = angularDifference(dipDirection, strike + 90), lhrError = angularDifference(dipDirection, strike - 90);
    if (rhrError <= tolerance) return {status: 'rhr', error: rhrError, expected: dipDirectionFromStrike(strike)};
    if (lhrError <= tolerance) return {status: 'lhr', error: lhrError, expected: dipDirectionFromStrike(strike), rhrStrike: strikeFromDipDirection(dipDirection)};
    return {status: 'inconsistent', error: Math.min(rhrError, lhrError), expected: dipDirectionFromStrike(strike)};
  }

  /*
   * Orientación del plano para cálculos: prioriza la dirección de buzamiento
   * medida; si falta, la deduce del rumbo con la regla de la mano derecha y lo
   * marca como supuesto. Devuelve null si falta el buzamiento.
   */
  function planeOrientation(measurement) {
    if (!measurement || measurement.kind !== 'planar' || !finite(measurement.dip)) return null;
    if (finite(measurement.dipDirection)) return {dipDirection: norm360(measurement.dipDirection), dip: measurement.dip, assumedRHR: false};
    if (finite(measurement.strike)) return {dipDirection: dipDirectionFromStrike(measurement.strike), dip: measurement.dip, assumedRHR: true};
    return null;
  }
  function lineOrientation(measurement) {
    if (!measurement || measurement.kind !== 'linear' || !finite(measurement.trend) || !finite(measurement.plunge)) return null;
    return {trend: norm360(measurement.trend), plunge: measurement.plunge};
  }

  /* ---------- Vectores ---------- */
  function lineToVector(trend, plunge) {
    const t = trend * RAD, p = plunge * RAD;
    return [Math.cos(p) * Math.cos(t), Math.cos(p) * Math.sin(t), Math.sin(p)];
  }
  /* Convierte un vector en línea del hemisferio inferior (eje: v y -v son la misma línea). */
  function vectorToLine(v) {
    let [n, e, d] = v; const length = Math.hypot(n, e, d);
    if (!length) return null;
    n /= length; e /= length; d /= length;
    if (d < 0) { n = -n; e = -e; d = -d; }
    const plunge = Math.asin(Math.min(1, d)) * DEG;
    const trend = Math.abs(n) < 1e-12 && Math.abs(e) < 1e-12 ? 0 : norm360(Math.atan2(e, n) * DEG);
    return {trend, plunge};
  }
  const poleToPlane = (dipDirection, dip) => ({trend: norm360(dipDirection + 180), plunge: 90 - dip});
  const planeFromPole = (trend, plunge) => ({dipDirection: norm360(trend + 180), dip: 90 - plunge, strike: strikeFromDipDirection(trend + 180)});
  const poleVector = (dipDirection, dip) => { const p = poleToPlane(dipDirection, dip); return lineToVector(p.trend, p.plunge); };

  /* ---------- Red de Schmidt (igual área, hemisferio inferior) ---------- */
  /* Devuelve coordenadas en el círculo unidad: x hacia el este, y hacia el norte. */
  function schmidtProject(trend, plunge) {
    const r = Math.SQRT2 * Math.sin((90 - plunge) * RAD / 2);
    return {x: r * Math.sin(trend * RAD), y: r * Math.cos(trend * RAD)};
  }
  /* Puntos del círculo máximo de un plano, de un extremo del rumbo al otro. */
  function greatCircle(dipDirection, dip, steps = 90) {
    const s = (dipDirection - 90) * RAD, dd = dipDirection * RAD, dp = dip * RAD;
    const strikeVector = [Math.cos(s), Math.sin(s), 0], dipVector = [Math.cos(dp) * Math.cos(dd), Math.cos(dp) * Math.sin(dd), Math.sin(dp)];
    const points = [];
    for (let i = 0; i <= steps; i++) {
      const l = Math.PI * i / steps, v = strikeVector.map((value, k) => Math.cos(l) * value + Math.sin(l) * dipVector[k]);
      const line = vectorToLine(v); points.push(schmidtProject(line.trend, line.plunge));
    }
    return points;
  }

  /* ---------- Estadística esférica ---------- */
  /* Autovalores y autovectores de una matriz simétrica 3×3 (Jacobi). */
  function symmetricEigen(matrix) {
    const a = matrix.map(row => row.slice()), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    for (let sweep = 0; sweep < 50; sweep++) {
      const off = Math.abs(a[0][1]) + Math.abs(a[0][2]) + Math.abs(a[1][2]);
      if (off < 1e-15) break;
      for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
        if (Math.abs(a[p][q]) < 1e-18) continue;
        const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < 3; k++) { const akp = a[k][p], akq = a[k][q]; a[k][p] = c * akp - s * akq; a[k][q] = s * akp + c * akq; }
        for (let k = 0; k < 3; k++) { const apk = a[p][k], aqk = a[q][k]; a[p][k] = c * apk - s * aqk; a[q][k] = s * apk + c * aqk; }
        for (let k = 0; k < 3; k++) { const vkp = v[k][p], vkq = v[k][q]; v[k][p] = c * vkp - s * vkq; v[k][q] = s * vkp + c * vkq; }
      }
    }
    return [0, 1, 2].map(i => ({value: a[i][i], vector: [v[0][i], v[1][i], v[2][i]]})).sort((x, y) => y.value - x.value);
  }

  /*
   * Estadística de ejes (polos o lineaciones). Los ejes se orientan hacia el
   * autovector principal antes de sumar, porque v y -v representan la misma línea.
   * Fisher: k = (n − 1)/(n − R); α95 = arccos(1 − (n − R)/R · (20^(1/(n−1)) − 1)).
   * Woodcock: K = ln(S1/S2)/ln(S2/S3) (K > 1 agrupamiento, K < 1 guirnalda);
   * C = ln(S1/S3) (intensidad de la fábrica).
   */
  function axialStatistics(lines) {
    const vectors = lines.map(line => lineToVector(line.trend, line.plunge)), n = vectors.length;
    if (!n) return {n: 0};
    const tensor = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const v of vectors) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) tensor[i][j] += v[i] * v[j] / n;
    const eigen = symmetricEigen(tensor), principal = eigen[0].vector, sum = [0, 0, 0];
    for (const v of vectors) { const sign = v[0] * principal[0] + v[1] * principal[1] + v[2] * principal[2] < 0 ? -1 : 1; for (let i = 0; i < 3; i++) sum[i] += sign * v[i]; }
    const R = Math.hypot(...sum), result = {n, R, meanResultant: R / n, mean: vectorToLine(sum),
      eigen: eigen.map(item => ({value: Math.max(0, item.value), line: vectorToLine(item.vector)}))};
    const [s1, s2, s3] = result.eigen.map(item => item.value);
    // Si el tensor es proporcional a la identidad, Jacobi elige ejes arbitrarios.
    // El cociente K es 0/0 y la elección de signos no define una media.
    if (n >= 3 && s1 - s3 <= 1e-10) {
      return {n, eigen: result.eigen, isotropic: true, mean: null,
        woodcockK: null, woodcockC: 0};
    }
    if (n >= 2 && n - R > 1e-12) result.kappa = (n - 1) / (n - R);
    else if (n >= 2) result.kappa = Infinity;
    if (n >= 3) {
      const argument = 1 - (n - R) / R * (Math.pow(20, 1 / (n - 1)) - 1);
      result.alpha95 = argument <= -1 ? 180 : Math.acos(Math.min(1, argument)) * DEG;
    }
    /* Límites: S3 → 0 con S2 > 0 es una guirnalda perfecta (K → 0); S2 y S3 → 0, un agrupamiento perfecto (K → ∞). */
    if (n >= 3) {
      if (s2 <= 1e-12) { result.woodcockK = Infinity; result.woodcockC = Infinity; }
      else if (s3 <= 1e-12) { result.woodcockK = 0; result.woodcockC = Infinity; }
      else if (s2 > s3) { result.woodcockK = Math.log(s1 / s2) / Math.log(s2 / s3); result.woodcockC = Math.log(s1 / s3); }
      else { result.woodcockK = Infinity; result.woodcockC = Math.log(s1 / s3); }
    }
    return result;
  }

  /*
   * Estadística axial 2D de rumbos (0° y 180° equivalentes): se duplican los
   * ángulos. R̄ es la longitud media resultante; varianza circular = 1 − R̄;
   * desviación circular axial = √(−2 ln R̄)/2. Rayleigh: p ≈ exp(√(1 + 4n + 4(n² − Rn²)) − (1 + 2n)).
   */
  function axialCircularStatistics(angles) {
    const values = angles.filter(finite), n = values.length;
    if (!n) return {n: 0};
    let c = 0, s = 0;
    for (const angle of values) { c += Math.cos(2 * angle * RAD); s += Math.sin(2 * angle * RAD); }
    const Rn = Math.hypot(c, s), meanResultant = Math.min(1, Rn / n);
    const mean = meanResultant < 1e-12 ? null : norm360(Math.atan2(s, c) * DEG / 2) % 180;
    const deviation = meanResultant > 0 ? Math.sqrt(-2 * Math.log(meanResultant)) * DEG / 2 : Infinity;
    const rayleighP = Math.min(1, Math.exp(Math.sqrt(1 + 4 * n + 4 * (n * n - Rn * Rn)) - (1 + 2 * n)));
    return {n, mean, meanResultant, circularVariance: 1 - meanResultant, circularDeviation: deviation, rayleighP};
  }

  /*
   * Resume un conjunto de mediciones para el estereograma. No mezcla planos
   * con lineaciones en la estadística.
   */
  function stereonetData(items) {
    const planes = [], lines = [], skipped = [];
    for (const item of items) {
      const m = item.measurement;
      if (m.kind === 'planar') {
        const plane = planeOrientation(m);
        if (!plane) { skipped.push(item); continue; }
        planes.push({...item, ...plane, pole: poleToPlane(plane.dipDirection, plane.dip), check: planeConsistency(m.strike, m.dipDirection, m.dip)});
      } else {
        const line = lineOrientation(m);
        if (!line) { skipped.push(item); continue; }
        lines.push({...item, ...line});
      }
    }
    const poles = axialStatistics(planes.map(plane => plane.pole)), lineations = axialStatistics(lines);
    if (poles.mean) poles.meanPlane = planeFromPole(poles.mean.trend, poles.mean.plunge);
    /* Eje β/π: autovector menor de los polos; útil solo si los polos forman guirnalda. */
    if (poles.n >= 3 && !poles.isotropic && poles.eigen) poles.piAxis = poles.eigen[2].line;
    return {planes, lines, skipped, poles, lineations, assumedRHR: planes.filter(plane => plane.assumedRHR).length,
      inconsistent: planes.filter(plane => plane.check.status === 'inconsistent').length,
      leftHanded: planes.filter(plane => plane.check.status === 'lhr').length};
  }

  /* ---------- UTM (WGS84) ---------- */
  const A = 6378137, F = 1 / 298.257223563, K0 = 0.9996, E0 = 500000, N0_SOUTH = 10000000;
  const N_ = F / (2 - F), N2 = N_ * N_, N3 = N2 * N_, N4 = N3 * N_, N5 = N4 * N_, N6 = N5 * N_;
  const ARECT = A / (1 + N_) * (1 + N2 / 4 + N4 / 64 + N6 / 256);
  const ALPHA = [
    N_ / 2 - 2 * N2 / 3 + 5 * N3 / 16 + 41 * N4 / 180 - 127 * N5 / 288 + 7891 * N6 / 37800,
    13 * N2 / 48 - 3 * N3 / 5 + 557 * N4 / 1440 + 281 * N5 / 630 - 1983433 * N6 / 1935360,
    61 * N3 / 240 - 103 * N4 / 140 + 15061 * N5 / 26880 + 167603 * N6 / 181440,
    49561 * N4 / 161280 - 179 * N5 / 168 + 6601661 * N6 / 7257600,
    34729 * N5 / 80640 - 3418889 * N6 / 1995840,
    212378941 * N6 / 319334400];
  const BETA = [
    N_ / 2 - 2 * N2 / 3 + 37 * N3 / 96 - N4 / 360 - 81 * N5 / 512 + 96199 * N6 / 604800,
    N2 / 48 + N3 / 15 - 437 * N4 / 1440 + 46 * N5 / 105 - 1118711 * N6 / 3870720,
    17 * N3 / 480 - 37 * N4 / 840 - 209 * N5 / 4480 + 5569 * N6 / 90720,
    4397 * N4 / 161280 - 11 * N5 / 504 - 830251 * N6 / 7257600,
    4583 * N5 / 161280 - 108847 * N6 / 3991680,
    20648693 * N6 / 638668800];
  const ECC = Math.sqrt(F * (2 - F));

  function utmZone(lat, lon) {
    let zone = Math.floor((norm360(lon + 180)) / 6) + 1;
    if (lat >= 56 && lat < 64 && lon >= 3 && lon < 12) zone = 32;
    if (lat >= 72 && lat < 84) { if (lon >= 0 && lon < 9) zone = 31; else if (lon >= 9 && lon < 21) zone = 33; else if (lon >= 21 && lon < 33) zone = 35; else if (lon >= 33 && lon < 42) zone = 37; }
    return zone;
  }
  /* UTM se define entre 80° S y 84° N; fuera de ese rango se usa UPS (no incluido). */
  function toUTM(lat, lon, forcedZone = null) {
    if (!finite(lat) || !finite(lon) || lat < -80 || lat > 84 || lon < -180 || lon > 180) return null;
    const zone = forcedZone || utmZone(lat, lon), lon0 = (zone - 1) * 6 - 180 + 3;
    const phi = lat * RAD, lambda = (lon - lon0) * RAD;
    const tau = Math.tan(phi), sigma = Math.sinh(ECC * Math.atanh(ECC * tau / Math.sqrt(1 + tau * tau)));
    const tauPrime = tau * Math.sqrt(1 + sigma * sigma) - sigma * Math.sqrt(1 + tau * tau);
    const xiPrime = Math.atan2(tauPrime, Math.cos(lambda)), etaPrime = Math.asinh(Math.sin(lambda) / Math.sqrt(tauPrime * tauPrime + Math.cos(lambda) ** 2));
    let xi = xiPrime, eta = etaPrime;
    for (let j = 1; j <= 6; j++) { xi += ALPHA[j - 1] * Math.sin(2 * j * xiPrime) * Math.cosh(2 * j * etaPrime); eta += ALPHA[j - 1] * Math.cos(2 * j * xiPrime) * Math.sinh(2 * j * etaPrime); }
    const easting = E0 + K0 * ARECT * eta, northingRaw = K0 * ARECT * xi;
    const hemisphere = lat < 0 ? 'S' : 'N';
    return {zone, hemisphere, easting, northing: hemisphere === 'S' ? northingRaw + N0_SOUTH : northingRaw, epsg: (hemisphere === 'S' ? 32700 : 32600) + zone};
  }
  function fromUTM(zone, hemisphere, easting, northing) {
    if (!Number.isInteger(zone) || zone < 1 || zone > 60 || !['N', 'S'].includes(hemisphere) || !finite(easting) || !finite(northing)) return null;
    if (easting < 100000 || easting > 900000 || northing < 0 || northing > 10000000) return null;
    const xi = (hemisphere === 'S' ? northing - N0_SOUTH : northing) / (K0 * ARECT), eta = (easting - E0) / (K0 * ARECT);
    let xiPrime = xi, etaPrime = eta;
    for (let j = 1; j <= 6; j++) { xiPrime -= BETA[j - 1] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta); etaPrime -= BETA[j - 1] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta); }
    const tauPrime = Math.sin(xiPrime) / Math.sqrt(Math.sinh(etaPrime) ** 2 + Math.cos(xiPrime) ** 2);
    let tau = tauPrime;
    for (let i = 0; i < 10; i++) {
      const sigma = Math.sinh(ECC * Math.atanh(ECC * tau / Math.sqrt(1 + tau * tau)));
      const tauI = tau * Math.sqrt(1 + sigma * sigma) - sigma * Math.sqrt(1 + tau * tau);
      const delta = (tauPrime - tauI) / Math.sqrt(1 + tauI * tauI) * (1 + (1 - ECC * ECC) * tau * tau) / ((1 - ECC * ECC) * Math.sqrt(1 + tau * tau));
      tau += delta; if (Math.abs(delta) < 1e-14) break;
    }
    const lat = Math.atan(tau) * DEG, lon0 = (zone - 1) * 6 - 180 + 3;
    const lon = lon0 + Math.atan2(Math.sinh(etaPrime), Math.cos(xiPrime)) * DEG;
    // La caja numérica UTM también incluye puntos fuera de la cobertura.
    // Admitir solo el redondeo de coma flotante en los dos límites.
    if (!finite(lat) || !finite(lon) || lat < -80 - 1e-10 || lat > 84 + 1e-10) return null;
    return {lat: Math.min(84, Math.max(-80, lat)), lon: ((lon + 540) % 360) - 180};
  }
  function formatUTM(utm) {
    if (!utm) return '';
    return utm.zone + utm.hemisphere + ' ' + Math.round(utm.easting).toLocaleString('es').replace(/\s/g, ' ') + ' E · ' + Math.round(utm.northing).toLocaleString('es').replace(/\s/g, ' ') + ' N';
  }

  return {norm360, angularDifference, round, dipDirectionFromStrike, strikeFromDipDirection, planeConsistency, planeOrientation, lineOrientation,
    lineToVector, vectorToLine, poleToPlane, planeFromPole, poleVector, schmidtProject, greatCircle, symmetricEigen, axialStatistics,
    axialCircularStatistics, stereonetData, utmZone, toUTM, fromUTM, formatUTM};
});
