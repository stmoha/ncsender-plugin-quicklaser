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

test('how long a program takes: speeding up, slowing down and corners, as grblHAL plans them', () => {
  const sec = (g, m) => T.programSeconds('G21\n' + g, m);
  const close = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-4, why + ': ' + a + ' is not ' + b);
  // 100 mm at F6000 (100 mm/s), 500 mm/s²: 0.2 s and 10 mm up, 0.2 s and
  // 10 mm down, 80 mm at 100 mm/s in 0.8 s: 1.2 s.
  close(sec('G1 X100 F6000'), 1.2, 'up, along and down');
  // 10 mm never gets there: up to sqrt(500 x 10) = 70.711 mm/s and down, 2 x 70.711 / 500.
  close(sec('G1 X10 F6000'), 2 * Math.sqrt(5000) / 500, 'too short to reach the feed');
  // Turning back stops the head: twice 1.2 s.
  close(sec('G1 X100 F6000\nG1 X0'), 2.4, 'there and back');
  // In line, a new S (the beam off, then on) doesn't stop it: as the one move.
  close(sec('G1 X50 F6000 S0\nG1 X100 S100'), 1.2, 'in line');
  // A rapid, at 3000 mm/min (50 mm/s) when the machine hasn't said: 0.1 s
  // and 2.5 mm each end, 95 mm in 1.9 s.
  close(sec('G0 X100'), 2.1, 'a rapid');
  // In inches: 1 in at 60 in/min is 25.4 mm at 25.4 mm/s; 0.0508 s and
  // 0.64516 mm each end, 24.10968 mm in 0.94920 s.
  close(T.programSeconds('G20\nG1 X1 F60'), 2 * 25.4 / 500 + (25.4 - 25.4 * 25.4 / 500) / 25.4, 'in inches');
  // A square corner, junction deviation 0.01: v² = 500 x 0.01 x s / (1 - s),
  // s = sin 45° = 0.70711, so 3.4744 mm/s through it. Each side: up 0.2 s,
  // down from 100 to 3.4744 in 0.19305 s over 9.98793 mm, and 80.01207 mm at 100.
  const v = Math.sqrt(500 * 0.01 * Math.SQRT1_2 / (1 - Math.SQRT1_2));
  const side = 0.2 + (100 - v) / 500 + (100 - 10 - (100 * 100 - v * v) / 1000) / 100;
  close(sec('G1 X100 F6000\nG1 Y100'), 2 * side, 'a corner');
  // The machine's own: Y at 250 mm/s² holds a diagonal to 250 / 0.70711 =
  // 353.553 mm/s² along it: 0.28284 s and 14.1421 mm each end, 113.137 mm at 100 mm/s.
  const m = { x: 500, y: 250, rx: 12000, ry: 12000, jd: 0.01 };
  close(sec('G1 X100 Y100 F6000', m), 2 * 100 / (250 / Math.SQRT1_2) + (Math.hypot(100, 100) - 100 * 100 / (250 / Math.SQRT1_2)) / 100, 'the slower axis');
  // Its max rates hold a G1 back: 3000 mm/min on X makes F6000 a 3000.
  close(sec('G1 X100 F6000', { x: 500, rx: 3000, ry: 3000 }), 2.1, 'held to the max rate');
  // And a G0 runs at them: 12000 mm/min is 200 mm/s, 0.4 s and 40 mm each end, 20 mm in 0.1 s.
  close(sec('G0 X100', m), 0.9, 'a rapid at the machine\'s rate');
  // With no rates from the machine, a G0 is as fast as the fastest F: the
  // rapid back along a 100 mm line at F6000 takes 1.2 s, like the line.
  close(sec('G1 X100 F6000\nG0 X0'), 2.4, 'a rapid at least the feed');
  assert.equal(T.programSeconds('(nothing)\nM5'), 0);
});

test('filled at once: a line runs through shapes near it in its row, and no further', () => {
  // A 10 mm square with its front left corner at x, y.
  const sq = (x, y) => [{ x, y }, { x: x + 10, y }, { x: x + 10, y: y + 10 }, { x, y: y + 10 }];
  const fill = T.fillSettings({ lpi: 25.4 });   // lines 1 mm apart: 11 a square, 0 to 10
  const sweeps = (shapes, f = fill) => T.hatch(shapes, 1, 0, f);
  const xs = (sweep) => sweep.flat().map((q) => Math.round(q.x));
  assert.equal(T.JOIN_GAP, 50);
  // 40 mm apart: each of the 11 lines runs through both.
  const near = sweeps([sq(0, 0), sq(50, 0)]);
  assert.equal(near.length, 11);
  assert.deepEqual(xs(near[0]), [0, 10, 50, 60]);
  // 60 apart: the left square's 11 lines, then the right's, each line
  // the other way from the one before.
  const far = sweeps([sq(0, 0), sq(70, 0)]);
  assert.equal(far.length, 22);
  for (const sweep of far) { const x = xs(sweep); assert.ok(Math.max(...x) - Math.min(...x) <= 10, 'one square at a time'); }
  assert.ok(far.slice(0, 11).every((sw) => sw[0][0].x < 20) && far.slice(11).every((sw) => sw[0][0].x > 60));
  for (let i = 1; i < far.length; i++) if (i !== 11) assert.notEqual(far[i][0][0].x < far[i][0][1].x, far[i - 1][0][0].x < far[i - 1][0][1].x, 'both ways, line ' + i);
  // A run is taken from whichever end is nearer. A (0 to 10 deep: its
  // lines at 0 to 9, as 10 is its edge), then C above it (20 to 30),
  // which ends at y 30; B, 60 to the right and 30 deep, is then nearer by
  // its back, and is filled from the back down, from the end of its back line nearer C.
  const three = sweeps([sq(0, 0), [{ x: 70, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 30 }, { x: 70, y: 30 }], sq(0, 20)]);
  const ys = three.map((sw) => Math.round(sw[0][0].y)), bx = three.map((sw) => sw[0][0].x > 60);
  assert.deepEqual(ys.slice(0, 10), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 'A first');
  assert.ok(bx.slice(0, 21).every((x) => !x), 'then C');
  assert.equal(ys[21], 30, 'B from its back');
  assert.equal(Math.round(three[21][0][0].x), 70, 'at its end nearer C');
  assert.equal(ys[ys.length - 1], 0);
  assert.ok(bx.slice(22).every((x) => x));
  // One way only: the lines keep their way, back to front or not.
  const one = sweeps([sq(0, 0), sq(70, 0)], { ...fill, bidirectional: false });
  assert.ok(one.every((sw) => sw[0][0].x < sw[0][1].x));
  // The columns either side of a grid, with a row along the front that
  // touches both: the front row's lines run right across; above it, each
  // column is a run of its own.
  const grid = [sq(0, 0), sq(40, 0), sq(80, 0), sq(120, 0), sq(160, 0), sq(0, 20), sq(160, 20)];
  const g = sweeps(grid);
  for (const sweep of g) for (let i = 1; i < sweep.length; i++) assert.ok(Math.abs(sweep[i][0].x - sweep[i - 1][1].x) <= 50, 'no jump over 50 mm');
  assert.ok(g.filter((sw) => Math.max(...xs(sw)) - Math.min(...xs(sw)) === 170).length >= 10, 'the front row runs right across');
});

test('a gap wider than the overscan each side and 3 mm is crossed at rapid speed', () => {
  const sweep = [[{ x: 0, y: 0 }, { x: 4, y: 0 }], [{ x: 10, y: 0 }, { x: 14, y: 0 }]];
  // 6 mm apart, over 1: 6 > 1 + 1 + 3, so out to 4 + 1 = 5 dark, G0 to
  // 10 - 1 = 9, then up to speed dark to 10.
  const run = T.sweepRun(sweep, 1, 0, true);
  assert.deepEqual(run.moves.map((m) => [m.x, m.burn, !!m.rapid]),
    [[0, false, false], [4, true, false], [5, false, false], [9, false, true], [10, false, false], [14, true, false], [15, false, false]]);
  // Without fast (the Alignment Test), or a gap not that wide: across at the feed.
  assert.ok(!T.sweepRun(sweep, 1, 0).moves.some((m) => m.rapid));
  assert.ok(!T.sweepRun(sweep, 1.5, 0, true).moves.some((m) => m.rapid), '6 is not more than 1.5 + 1.5 + 3');
  // No overscan: straight to the next burn.
  assert.deepEqual(T.sweepRun(sweep, 0, 0, true).moves.map((m) => [m.x, m.burn, !!m.rapid]),
    [[4, true, false], [10, false, true], [10, false, false], [14, true, false]]);
  // The Scanning Offset moves the rapid with the rest: 0.5 on.
  assert.deepEqual(T.sweepRun(sweep, 1, 0.5, true).moves.filter((m) => m.rapid).map((m) => m.x), [9.5]);
  // Written as a G0 in line, the beam off, F kept: G1 after it needs no F.
  const out = [], num = (v) => v.toFixed(3);
  T.writer(out, num, 1200, 300)(run.from, run.moves);
  assert.deepEqual(out, ['G0 X-1.000 Y0.000', 'G1 X0.000 Y0.000 F1200 S0', 'G1 X4.000 Y0.000 S300', 'G1 X5.000 Y0.000 S0',
    'G0 X9.000 Y0.000', 'G1 X10.000 Y0.000', 'G1 X14.000 Y0.000 S300', 'G1 X15.000 Y0.000 S0']);
  // A time estimate counts the rapid as a move between paths: burns and
  // runs 0 to 5 and 9 to 15 from -1, and the 4 mm from 5 to 9 between.
  const paths = T.fillPaths([sweep], 1);
  assert.deepEqual(paths.map((p) => p.map((q) => q.x)), [[-1, 0, 4, 5], [9, 10, 14, 15]]);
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
  // A sweep starts with a G0 to a new line; a G0 that stays on its line
  // crosses a gap.
  const rapids = (g) => {
    let y = null, starts = 0, gaps = 0;
    for (const m of g.matchAll(/^G0 X(-?[\d.]+) Y(-?[\d.]+)/gm)) { if (+m[2] === y) gaps++; else starts++; y = +m[2]; }
    return { starts, gaps };
  };
  const all = filled('Rectangle', params), each = filled('Rectangle', params, { grouping: 'shape' });
  assert.equal(burns(all).length, 3 * 99);
  // The copies are 5 mm apart, more than 3 mm past the 0.5 mm of overscan
  // at each end (2.5% of 20 mm/s): rapids across both gaps of every line.
  assert.deepEqual(rapids(all), { starts: 99, gaps: 2 * 99 }, 'one sweep a line, across all three');
  assert.deepEqual(rapids(each), { starts: 3 * 99, gaps: 0 });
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
