// Pruebas unitarias de estructural.js. Ejecutar: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../estructural.js');

const close = (actual, expected, tolerance, label) => assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} ≠ ${expected} ± ${tolerance}`);

test('regla de la mano derecha: rumbo ↔ dirección de buzamiento', () => {
  assert.equal(S.dipDirectionFromStrike(0), 90);
  assert.equal(S.dipDirectionFromStrike(300), 30);
  assert.equal(S.strikeFromDipDirection(30), 300);
  assert.equal(S.strikeFromDipDirection(90), 0);
  assert.equal(S.planeConsistency(30, 120, 40).status, 'rhr');
  assert.equal(S.planeConsistency(210, 120, 40).status, 'lhr');
  assert.equal(S.planeConsistency(210, 120, 40).rhrStrike, 30);
  assert.equal(S.planeConsistency(30, 75, 40).status, 'inconsistent');
  assert.equal(S.planeConsistency(30, 75, 0).status, 'horizontal');
  assert.equal(S.planeConsistency(null, 75, 20).status, 'incomplete');
  assert.equal(S.planeConsistency(355, 80, 20).status, 'rhr');
});

test('orientación del plano: usa la dirección medida y marca la regla supuesta', () => {
  assert.deepEqual(S.planeOrientation({kind:'planar', strike:10, dip:30, dipDirection:100}), {dipDirection:100, dip:30, assumedRHR:false});
  assert.deepEqual(S.planeOrientation({kind:'planar', strike:10, dip:30, dipDirection:null}), {dipDirection:100, dip:30, assumedRHR:true});
  assert.equal(S.planeOrientation({kind:'planar', strike:10, dip:null, dipDirection:100}), null);
  assert.equal(S.planeOrientation({kind:'linear', trend:10, plunge:20}), null);
});

test('polos y vectores', () => {
  assert.deepEqual(S.poleToPlane(120, 30), {trend:300, plunge:60});
  const plane = S.planeFromPole(300, 60);
  assert.equal(plane.dipDirection, 120); assert.equal(plane.dip, 30); assert.equal(plane.strike, 30);
  const line = S.vectorToLine(S.lineToVector(45, 30));
  close(line.trend, 45, 1e-9, 'tendencia'); close(line.plunge, 30, 1e-9, 'inmersión');
  const flipped = S.vectorToLine(S.lineToVector(45, 30).map(v => -v));
  close(flipped.trend, 45, 1e-9, 'eje invertido'); close(flipped.plunge, 30, 1e-9, 'eje invertido');
  const vertical = S.vectorToLine([0, 0, -1]); assert.equal(vertical.plunge, 90);
});

test('proyección de Schmidt de igual área', () => {
  const center = S.schmidtProject(0, 90); close(center.x, 0, 1e-12, 'x'); close(center.y, 0, 1e-12, 'y');
  const north = S.schmidtProject(0, 0); close(north.y, 1, 1e-12, 'borde N'); close(north.x, 0, 1e-12, 'borde N');
  const east = S.schmidtProject(90, 0); close(east.x, 1, 1e-12, 'borde E');
  const mid = S.schmidtProject(180, 45); close(mid.y, -Math.SQRT2 * Math.sin(Math.PI / 8), 1e-12, 'radio a 45°');
  // Igual área: el área bajo un cono de semiapertura θ es proporcional a 1 − cos θ.
  for (const theta of [10, 30, 60, 80]) { const r = Math.hypot(...Object.values(S.schmidtProject(0, 90 - theta))); close(r * r, 1 - Math.cos(theta * Math.PI / 180), 1e-12, 'área ' + theta); }
  const circle = S.greatCircle(90, 30);
  for (const point of circle) assert.ok(Math.hypot(point.x, point.y) <= 1 + 1e-12);
  close(circle[0].y, 1, 1e-9, 'extremo del rumbo'); close(circle[circle.length - 1].y, -1, 1e-9, 'extremo opuesto');
  const vertical = S.greatCircle(90, 90); for (const point of vertical) close(point.x, 0, 1e-9, 'plano vertical N-S');
});

test('estadística de Fisher y tensor de orientación (referencia numpy)', () => {
  const planes = [[120,30],[125,35],[118,28],[130,32],[122,40]];
  const stats = S.axialStatistics(planes.map(([dd, dip]) => S.poleToPlane(dd, dip)));
  close(stats.R, 4.9828753160535655, 1e-9, 'R');
  close(stats.mean.trend, 303.1331483704793, 1e-7, 'tendencia media');
  close(stats.mean.plunge, 57.0681854715061, 1e-7, 'inmersión media');
  close(stats.kappa, 233.58095323171375, 1e-5, 'k');
  close(stats.alpha95, 5.016894114095162, 1e-7, 'α95');
  close(stats.eigen[0].value, 0.9931680501673195, 1e-9, 'S1');
  close(stats.eigen[2].value, 0.0013214430260599002, 1e-9, 'S3');
  assert.ok(stats.woodcockK > 1, 'agrupamiento');
  const data = S.stereonetData(planes.map(([dd, dip], i) => ({measurement:{kind:'planar', strike:dd - 90, dip, dipDirection:dd}, id:i})));
  close(data.poles.meanPlane.dipDirection, 123.1331483704793, 1e-7, 'plano medio');
  assert.equal(data.inconsistent, 0);
});

test('guirnalda: eje π de un pliegue cilíndrico', () => {
  // Polos de flancos de un pliegue con eje 040/20: todos perpendiculares al eje.
  const axis = S.lineToVector(40, 20), lines = [];
  const helper = S.lineToVector(130, 0); // perpendicular horizontal
  const third = [axis[1] * helper[2] - axis[2] * helper[1], axis[2] * helper[0] - axis[0] * helper[2], axis[0] * helper[1] - axis[1] * helper[0]];
  for (const angle of [0, 25, 50, 70, 110, 140, 160]) { const a = angle * Math.PI / 180; lines.push(S.vectorToLine(helper.map((v, i) => Math.cos(a) * v + Math.sin(a) * third[i]))); }
  const stats = S.axialStatistics(lines);
  close(stats.eigen[2].line.trend, 40, 1e-6, 'tendencia del eje π'); close(stats.eigen[2].line.plunge, 20, 1e-6, 'inmersión del eje π');
  assert.ok(stats.woodcockK < 1, 'guirnalda');
});

test('casos límite de estadística', () => {
  assert.equal(S.axialStatistics([]).n, 0);
  const one = S.axialStatistics([{trend:10, plunge:20}]); assert.equal(one.n, 1); assert.equal(one.alpha95, undefined);
  const same = S.axialStatistics([{trend:10, plunge:20}, {trend:10, plunge:20}, {trend:10, plunge:20}]); assert.equal(same.kappa, Infinity); close(same.alpha95, 0, 1e-6, 'α95 idénticos');
});

test('estadística circular axial de rumbos (referencia numpy)', () => {
  const stats = S.axialCircularStatistics([10, 15, 190, 200, 5, 175]);
  close(stats.mean, 9.216554128640066, 1e-9, 'rumbo medio');
  close(stats.meanResultant, 0.9629156393291364, 1e-12, 'R̄');
  close(stats.rayleighP, 0.0008732390111975375, 1e-12, 'Rayleigh');
  const uniform = S.axialCircularStatistics([0, 45, 90, 135]); assert.equal(uniform.mean, null); assert.ok(uniform.meanResultant < 1e-12);
  assert.equal(S.axialCircularStatistics([]).n, 0);
});

test('UTM WGS84 frente a PROJ 9.8.1 (pyproj)', () => {
  const reference = [
    [-0.2295,-78.5243,17,'S',775567.5683,9974609.4948],
    [-1.4,-78.5,17,'S',778193.6981,9845109.2697],
    [0.0,-78.0,18,'N',166021.4431,0.0000],
    [-4.5,-79.9,17,'S',622035.1023,9502512.6156],
    [-0.9,-89.6,16,'S',210620.5962,9900419.6911],
    [1.2,-76.0,18,'N',388743.5965,132656.5845],
    [40.4,-3.7,30,'N',440598.0789,4472390.0311],
    [60.0,5.0,32,'N',276979.9264,6658157.2024],
    [-33.9,151.2,56,'S',333568.9410,6247473.3368],
    [78.2,15.6,33,'N',513696.9454,8680760.0532],
    [-79.9,10,32,'S',519576.6110,1129407.4826]];
  for (const [lat, lon, zone, hemisphere, easting, northing] of reference) {
    const utm = S.toUTM(lat, lon);
    assert.equal(utm.zone, zone, 'zona ' + lat + ',' + lon); assert.equal(utm.hemisphere, hemisphere);
    close(utm.easting, easting, 0.001, 'este ' + lat + ',' + lon); close(utm.northing, northing, 0.001, 'norte ' + lat + ',' + lon);
    const back = S.fromUTM(utm.zone, utm.hemisphere, utm.easting, utm.northing);
    close(back.lat, lat, 1e-9, 'latitud inversa'); close(back.lon, lon, 1e-9, 'longitud inversa');
  }
  assert.equal(S.toUTM(85, 0), null); assert.equal(S.toUTM(-81, 0), null); assert.equal(S.toUTM(NaN, 0), null);
  assert.equal(S.fromUTM(17, 'S', 50000, 9800000), null); assert.equal(S.fromUTM(61, 'S', 500000, 9800000), null);
  assert.equal(S.toUTM(-1.4, -78.5).epsg, 32717);
});

test('tensor isotrópico sin orientación preferente, invariante al orden y al redondeo', () => {
  const group = Array.from({length:12}, (_,i) => ({measurement:{
    kind:'planar', feature:'falla', dipDirection:[0,90,180][i%3], dip:[90,90,0][i%3]
  }}));
  for (const orientation of [group,group.slice().reverse(),group.map(({measurement},i)=>({
    measurement:{...measurement,dipDirection:measurement.dipDirection + i * 1e-10}
  }))]) {
    const {poles} = S.stereonetData(orientation);
    assert.equal(poles.isotropic,true);
    assert.equal(poles.woodcockK,null);
    assert.equal(poles.mean,null);
    for (const key of ['kappa','alpha95','meanPlane','piAxis']) assert.equal(poles[key],undefined);
    for (const axis of poles.eigen) close(axis.value,1/3,1e-10,'autovalor');
  }
});

test('UTM inversa respeta los bordes y descarta posiciones polares', () => {
  assert.equal(S.fromUTM(17,'N',500000,9900000),null);
  assert.equal(S.fromUTM(17,'S',500000,100000),null);
  for (const lat of [-80,0,84]) {
    const u = S.toUTM(lat,-81);
    close(S.fromUTM(u.zone,u.hemisphere,u.easting,u.northing).lat,lat,1e-9,'latitud');
  }
});
