// LightBurn's Fill, and the shapes' Fill that takes the place of Pocket.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const T = require('../quicklaser/text/text-core.cjs')();
const S = require('../quicklaser/fill/shape-fill.cjs')(T);
const gen = require('../lib/quickcut-gcode.cjs');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b}`);
const square = (x, y, s) => [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }];

// The burns a program makes, in its own units: [from, to].
function burns(program) {
  let x = 0, y = 0, s = 0;
  const out = [];
  for (const line of program.split('\n')) {
    const power = /\bS(\d+)/.exec(line.replace(/\(.*\)/, ''));
    if (power) s = +power[1];
    const m = /^G([01]) X(-?[\d.]+) Y(-?[\d.]+)/.exec(line);
    if (!m) continue;
    if (m[1] === '1' && s > 0) out.push([{ x, y }, { x: +m[2], y: +m[3] }]);
    x = +m[2]; y = +m[3];
  }
  return out;
}
const extent = (segments) => {
  const x = segments.flat().map((p) => p.x), y = segments.flat().map((p) => p.y);
  return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y) };
};

const shape = { cutType: 'inner', depth: 1, depthOfCut: 1, feedRate: 1200, plungeFeedRate: 1200, spindleRpm: 300, bitDiameter: 0.2,
  straightIn: 'laser', safeZHeightMm: -5, safeZCommand: '', origin: 'center', passes: 1, isImperial: false };
// As shapes.js does it: QuickCut's Inside programs, swept.
function filled(kind, params, fill, imperial = false) {
  const g = gen.makeQuickCutGenerator(imperial), name = 'generate' + kind + 'Program', p = { ...shape, isImperial: imperial, ...params };
  return S.program(g[name](p), g[name]({ ...p, passes: 1 }), { imperial, power: p.spindleRpm, feedRate: p.feedRate, passes: p.passes, fill });
}

test('the Fill settings start as LightBurn has them', () => {
  assert.deepEqual(T.fillSettings(), { lpi: 254, bidirectional: true, crossHatch: false, scanAngle: 0, overscanOn: true, overscan: 2.5, grouping: 'all', scanOffset: [] });
  near(T.interval(T.fillSettings()), 0.1, 1e-12, '254 lines an inch');
  assert.deepEqual(T.fillSettings({ lpi: '', overscan: '99', grouping: 'no', scanAngle: 'x' }),
    { ...T.fillSettings(), overscan: 50 });
});

test('Line Interval and Lines per Inch are the same setting', () => {
  assert.equal(T.apartFor(254, false), 0.1);
  assert.equal(T.apartFor(254, true), 0.0039);
  assert.equal(T.lpiFor(0.1, false), 254);
  assert.equal(T.lpiFor(0.004, true), 250);
  assert.equal(T.lpiFor(0.08, false), 317.5);
  // Shown rounded, typed back: near enough the same lines.
  assert.equal(T.apartFor(T.lpiFor(0.07, false), false), 0.07);
  for (const nothing of [0, -1, null, NaN]) assert.equal(T.lpiFor(nothing, false), null);
});

test('overscanning is that share of a second\'s travel', () => {
  // LightBurn: 2.5% at 10 mm/s is 0.25 mm (0.01 in).
  near(T.overscanMm(T.fillSettings(), 600), 0.25, 1e-12, '10 mm/s');
  assert.equal(T.overscanMm(T.fillSettings({ overscanOn: false }), 600), 0);
});

test('the Overscan a machine needs comes from its acceleration', () => {
  // From a stop, v²/2a of travel: 200 mm/s at 500 mm/s² is 40 mm, 20% of a second's.
  assert.equal(T.overscanNeeded(12000, 500), 20);
  assert.equal(T.overscanNeeded(6000, 500), 10);
  assert.equal(T.overscanNeeded(600, 500), 1);
  // Up to the box's next half.
  assert.equal(T.overscanNeeded(3000, 1500), 2);     // 1.67
  assert.equal(T.overscanNeeded(3000, 4000), 1);     // 0.625
  for (const [feed, accel] of [[0, 500], [12000, 0], [NaN, 500], [12000, undefined]]) assert.equal(T.overscanNeeded(feed, accel), null);
  // 2.5% at 200 mm/s is 5 mm: the head is at 70.7 mm/s there, not 200.
  near(T.speedAfter(5, 500, 12000), Math.sqrt(2 * 500 * 5) * 60, 1e-9, 'short of speed');
  assert.equal(T.speedAfter(40, 500, 12000), 12000);
  assert.equal(T.speedAfter(400, 500, 12000), 12000, 'never faster than the speed set');
  assert.equal(T.speedAfter(0, 500, 12000), 0);
});

test('each axis does its share of a line at an angle', () => {
  assert.equal(T.accelAlong(500, 2000, 0), 500);
  assert.equal(T.accelAlong(500, 2000, 180), 500);
  assert.equal(T.accelAlong(500, 2000, 90), 2000);
  near(T.accelAlong(500, 500, 45), 500 * Math.SQRT2, 1e-9, 'a diagonal');
  near(T.accelAlong(500, 2000, 45), 500 * Math.SQRT2, 1e-9, 'X holds a diagonal back');
  // Not known for the axis the lines run along: not known.
  assert.equal(T.accelAlong(0, 2000, 0), 0);
  assert.equal(T.accelAlong(500, 0, 0), 500);
  assert.equal(T.accelAlong(500, 0, 30), 0);
  // Cross-Hatch runs both ways: the slower.
  assert.equal(T.fillAccel(T.fillSettings({ crossHatch: true }), 2000, 500), 500);
  assert.equal(T.fillAccel(T.fillSettings(), 2000, 500), 2000);
});

test('Fill Settings says whether the Overscan set reaches the speed', () => {
  // 2.5% at 200 mm/s on a machine with $120 = 500.
  const short = T.overscanAdvice(T.fillSettings(), 12000, 500, 800);
  assert.deepEqual([short.enough, short.needed, short.use, short.useMm, short.settings, short.accel], [false, 20, 20, 40, '$120', 500]);
  near(short.startMm / 60, 70.71, 0.01, 'the speed it starts to burn at');
  assert.equal(short.useStartMm, 12000);
  assert.equal(T.overscanAdvice(T.fillSettings({ overscan: 20 }), 12000, 500, 800).enough, true);
  assert.equal(T.overscanAdvice(T.fillSettings({ overscan: 19.5 }), 12000, 500, 800).enough, false);
  // 10 mm/s needs 1%: LightBurn's 2.5% is plenty.
  assert.equal(T.overscanAdvice(T.fillSettings(), 600, 500, 800).enough, true);
  // Off: from a stop.
  const off = T.overscanAdvice(T.fillSettings({ overscanOn: false, overscan: 20 }), 12000, 500, 800);
  assert.deepEqual([off.enough, off.startMm], [false, 0]);
  // Which setting it came from.
  assert.equal(T.overscanAdvice(T.fillSettings({ scanAngle: 90 }), 12000, 500, 800).settings, '$121');
  assert.equal(T.overscanAdvice(T.fillSettings({ scanAngle: 90 }), 12000, 500, 800).needed, 12.5);
  assert.equal(T.overscanAdvice(T.fillSettings({ scanAngle: 30 }), 12000, 500, 800).settings, '$120, $121');
  assert.equal(T.overscanAdvice(T.fillSettings({ crossHatch: true }), 12000, 500, 800).settings, '$120, $121');
  // More than the box takes: the most it does, and the speed that reaches.
  const far = T.overscanAdvice(T.fillSettings(), 36000, 500, 800);
  assert.deepEqual([far.needed, far.use, far.useMm], [60, 50, 300]);
  near(far.useStartMm / 60, Math.sqrt(2 * 500 * 300), 1e-6, 'at the most');
  // The machine or the speed not known: nothing to say.
  assert.equal(T.overscanAdvice(T.fillSettings(), 12000, 0, 0), null);
  assert.equal(T.overscanAdvice(T.fillSettings(), 0, 500, 800), null);
});

test('lines run at the Scan Angle, one way or both, and cross if asked', () => {
  const sweeps = (fill) => T.hatch([square(0, 0, 10)], 1, 0.5, T.fillSettings(fill));
  const way = ([[a, b]]) => [Math.sign(Math.round((b.x - a.x) * 1e6)), Math.sign(Math.round((b.y - a.y) * 1e6))];
  assert.deepEqual(sweeps().slice(0, 4).map(way), [[1, 0], [-1, 0], [1, 0], [-1, 0]]);
  assert.deepEqual(sweeps({ bidirectional: false }).slice(0, 4).map(way), [[1, 0], [1, 0], [1, 0], [1, 0]]);
  assert.deepEqual(way(sweeps({ scanAngle: 90 })[0]), [0, 1]);
  assert.equal(sweeps({ crossHatch: true }).length, 2 * sweeps().length);
  assert.deepEqual(way(sweeps({ crossHatch: true }).at(-sweeps().length)), [0, 1]);
  // Turned, it still fills the same square.
  for (const angle of [30, 45, 137]) {
    const e = extent(sweeps({ scanAngle: angle }).flat());
    assert.ok(e.x0 > -1e-6 && e.y0 > -1e-6 && e.x1 < 10 + 1e-6 && e.y1 < 10 + 1e-6, 'stays in at ' + angle);
    assert.ok(e.x1 - e.x0 > 8 && e.y1 - e.y0 > 8, 'covers it at ' + angle);
  }
});

test('one sweep runs past both ends and over its gaps with the beam off', () => {
  const run = T.sweepRun([[{ x: 0, y: 0 }, { x: 4, y: 0 }], [{ x: 6, y: 0 }, { x: 10, y: 0 }]], 1);
  assert.deepEqual(run.from, { x: -1, y: 0 });
  assert.deepEqual(run.moves.map((m) => [m.x, m.burn]), [[0, false], [4, true], [6, false], [10, true], [11, false]]);
  assert.deepEqual(T.sweepRun([[{ x: 4, y: 0 }, { x: 0, y: 0 }]], 1).from, { x: 5, y: 0 });
});

test('a filled rectangle: M4, no Z, burning only inside the size typed', () => {
  const g = filled('Rectangle', { width: 20, height: 10, cornerRadius: 0 });
  assert.match(g, /^\(Cut Type: fill\)$/m);
  assert.match(g, /^\(Fill: 254 LPI, bi-directional, 2\.5% overscan\)$/m);
  assert.match(g, /^M4 S300 ;/m);
  assert.doesNotMatch(g, /^M3\b/m);
  assert.doesNotMatch(g, /^G[0-3] .*Z/m);
  assert.match(g, /^M5 ;[^\n]*\nM30 ;/m);
  const e = extent(burns(g));
  near(e.x0, -9.9, 1e-3, 'half a beam inside the left'); near(e.x1, 9.9, 1e-3, 'right');
  near(e.y0, -4.9, 1e-3, 'front'); near(e.y1, 4.9, 1e-3, 'back');
  assert.equal(burns(g).length, 99);   // 9.8 mm at 0.1 mm
  // The head goes 0.5 mm (2.5% of 20 mm/s) past each end, dark.
  const xs = [...g.matchAll(/^G[01] X(-?[\d.]+)/gm)].map((m) => +m[1]);
  near(Math.min(...xs), -10.4, 1e-3, 'lead in'); near(Math.max(...xs), 10.4, 1e-3, 'lead out');
});

test('a pattern is swept right across, or copy by copy', () => {
  const params = { width: 10, height: 10, cornerRadius: 0, pattern: { enabled: true, style: 'linear', xCount: 3, yCount: 1, xDist: 15, yDist: 0 } };
  const rapids = (g) => (g.match(/^G0 /gm) || []).length;
  const all = filled('Rectangle', params), each = filled('Rectangle', params, { grouping: 'shape' });
  assert.equal(burns(all).length, 3 * 99);
  assert.equal(rapids(all), 99, 'one sweep a line, across all three');
  assert.equal(rapids(each), 3 * 99);
  // Fill Groups Together is gone: a saved one is All at Once.
  assert.equal(T.fillSettings({ grouping: 'group' }).grouping, 'all');
});

test('copies that overlap are filled once', () => {
  const g = filled('Rectangle', { width: 10, height: 10, cornerRadius: 0, pattern: { enabled: true, style: 'linear', xCount: 2, yCount: 1, xDist: 5, yDist: 0 } });
  assert.equal(burns(g).length, 99);
  const e = extent(burns(g));
  near(e.x1 - e.x0, 14.8, 1e-3, 'one 15 mm block');
});

test('circles, stars, slots and turned shapes fill', () => {
  const circle = burns(filled('Circle', { diameter: 10 }));
  for (const p of circle.flat()) assert.ok(Math.hypot(p.x, p.y) <= 4.9 + 2e-3, 'inside the circle');
  near(extent(circle).x1, 4.9, 0.01, 'to its edge'); near(extent(circle).y1, 4.9, 0.11, 'to its back');
  for (const [kind, params] of [['Polygon', { sides: 5, diameter: 30, starInnerRatio: 0.4 }],
    ['Slot', { slotType: 'arc', radius: 30, sweepDeg: 90, width: 8, angleDeg: 0, length: 0 }],
    ['Slot', { slotType: 'straight', length: 30, width: 8, angleDeg: 20 }],
    ['Rectangle', { width: 20, height: 10, cornerRadius: 3, startAngleDeg: 30 }]]) {
    const g = filled(kind, params);
    assert.match(g, /^\(Cut Type: fill\)$/m, kind);
    assert.ok(burns(g).length > 50, kind);
    assert.doesNotMatch(g, /NaN|undefined|Infinity/, kind);
  }
});

test('passes, air assist, the lift and inches', () => {
  const g = filled('Circle', { diameter: 1, bitDiameter: 0.008, feedRate: 40, passes: 2, mistM7: true, floodM8: true, laserLift: true }, {}, true);
  assert.equal((g.match(/^\(Pass \d of 2\)$/gm) || []).length, 2);
  assert.match(g, /^G20 ;/m);
  assert.match(g, /^M7 ;/m);
  assert.match(g, /^M9 ;[^\n]*\nM5 ;[^\n]*\nG53 G0 Z-?[\d.]+ ; Lift to safe Z\nM30 ;/m);
  near(extent(burns(g)).x1, 0.496, 1e-3, 'inches');
  // 254 lines an inch across a 0.992 in circle of beam centres.
  near(burns(g).length / 2, 252, 2, 'lines a pass');
});

test('a program with nothing to cut keeps QuickCut\'s note', () => {
  const note = '(QuickCut: no)\nM30 ; Program end\n';
  assert.equal(S.program(note, note, { imperial: false, power: 1, feedRate: 1 }), note);
});
