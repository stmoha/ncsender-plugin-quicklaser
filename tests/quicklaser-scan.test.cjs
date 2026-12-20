// Scanning Offset: the table of how far off a burn lands at each speed, what
// it does to a fill, and the alignment test that finds it.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const T = require('../quicklaser/text/text-core.cjs')();
const S = require('../quicklaser/fill/shape-fill.cjs')(T);
const X = require('../quicklaser/fill/scan-test.cjs')(T);
const gen = require('../lib/quickcut-gcode.cjs');

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b}`);

// The burns a program makes, in its own units, with the way each ran: on a
// machine whose burn lands `lag` behind where it is sent (per unit of speed:
// lag(feed)), where each really lands.
function burns(program, lag = () => 0) {
  let x = 0, y = 0, s = 0, f = 0;
  const out = [];
  for (const line of program.split('\n')) {
    const code = line.replace(/\(.*\)/, '').replace(/;.*/, '');
    const power = /\bS(\d+)/.exec(code), feed = /\bF([\d.]+)/.exec(code);
    if (power) s = +power[1];
    if (feed) f = +feed[1];
    const m = /^G([01]) X(-?[\d.]+) Y(-?[\d.]+)/.exec(code);
    if (!m) continue;
    const to = { x: +m[2], y: +m[3] };
    if (m[1] === '1' && s > 0) {
      const way = Math.sign(to.x - x), back = way * lag(f);
      out.push({ way, y: to.y, x0: Math.min(x, to.x) - back, x1: Math.max(x, to.x) - back });
    }
    x = to.x; y = to.y;
  }
  return out;
}

test('the table keeps one offset a speed, slowest first', () => {
  assert.deepEqual(T.scanTable(), []);
  assert.deepEqual(T.scanTable([{ feed: 12000, mm: 1.2 }, { feed: 6000, mm: 0.5 }, { feed: 0, mm: 1 }, { feed: 3000, mm: 'x' }, null]),
    [{ feed: 6000, mm: 0.5 }, { feed: 12000, mm: 1.2 }]);
  // The same speed again takes its place; a silly size is held in.
  assert.deepEqual(T.scanTable([{ feed: 12000, mm: 1.2 }, { feed: 12010, mm: 99 }]), [{ feed: 12010, mm: 20 }]);
  assert.deepEqual(T.scanWith([{ feed: 12000, mm: 1.2 }], 6000, 0.5), [{ feed: 6000, mm: 0.5 }, { feed: 12000, mm: 1.2 }]);
  assert.deepEqual(T.scanWith([{ feed: 12000, mm: 1.2 }], 12000, 1.25), [{ feed: 12000, mm: 1.25 }]);
  assert.deepEqual(T.scanWith([{ feed: 12000, mm: 1.2 }, { feed: 6000, mm: 0.5 }], 12000, null), [{ feed: 6000, mm: 0.5 }]);
});

test('the offset at a speed: in proportion from one, along the line between two', () => {
  assert.equal(T.scanOffsetFor([], 12000), 0);
  const one = [{ feed: 12000, mm: 1.2 }];
  near(T.scanOffsetFor(one, 12000), 1.2, 1e-12, 'as measured');
  near(T.scanOffsetFor(one, 6000), 0.6, 1e-12, 'half the speed');
  near(T.scanOffsetFor(one, 18000), 1.8, 1e-12, 'faster');
  // Not in proportion: 0.5 at 100 mm/s, 1.2 at 200.
  const two = [{ feed: 6000, mm: 0.5 }, { feed: 12000, mm: 1.2 }];
  near(T.scanOffsetFor(two, 9000), 0.85, 1e-12, 'between');
  near(T.scanOffsetFor(two, 3000), 0.25, 1e-12, 'slower than any: in proportion to the slowest');
  near(T.scanOffsetFor(two, 15000), 1.55, 1e-12, 'faster than any: on along the last two');
  near(T.scanOffsetFor([{ feed: 12000, mm: -0.4 }], 6000), -0.2, 1e-12, 'ahead, not behind');
  assert.equal(T.scanOffsetFor(one, 0), 0);
});

test('a sweep is sent further on the way it is going', () => {
  const out = T.sweepRun([[{ x: 0, y: 0 }, { x: 4, y: 0 }], [{ x: 6, y: 0 }, { x: 10, y: 0 }]], 1, 0.5);
  assert.deepEqual(out.from, { x: -0.5, y: 0 });
  assert.deepEqual(out.moves.map((m) => [m.x, m.burn]), [[0.5, false], [4.5, true], [6.5, false], [10.5, true], [11.5, false]]);
  const back = T.sweepRun([[{ x: 4, y: 0 }, { x: 0, y: 0 }]], 1, 0.5);
  assert.deepEqual([back.from.x, back.moves.at(-2).x], [4.5, -0.5]);
  // None: as it was.
  assert.deepEqual(T.sweepRun([[{ x: 0, y: 0 }, { x: 4, y: 0 }]], 1, 0), T.sweepRun([[{ x: 0, y: 0 }, { x: 4, y: 0 }]], 1));
});

const shape = { cutType: 'inner', depth: 1, depthOfCut: 1, feedRate: 6000, plungeFeedRate: 6000, spindleRpm: 300, bitDiameter: 0.2,
  straightIn: 'laser', safeZHeightMm: -5, safeZCommand: '', origin: 'center', passes: 1, isImperial: false, width: 20, height: 10, cornerRadius: 0 };
function rectangle(fill, imperial = false) {
  const g = gen.makeQuickCutGenerator(imperial), p = { ...shape, isImperial: imperial, ...(imperial ? { width: 1, height: 0.5, feedRate: 240, bitDiameter: 0.008 } : {}) };
  return S.program(g.generateRectangleProgram(p), g.generateRectangleProgram(p), { imperial, power: 300, feedRate: p.feedRate, passes: 1, fill });
}

test('on a machine that lags, a fill with its Scanning Offset lands where it is drawn', () => {
  // 6 ms behind: 0.6 mm at 100 mm/s. F is mm/min.
  const lag = (f) => 0.006 * f / 60;
  const plain = rectangle({}), fixed = rectangle({ scanOffset: [{ feed: 6000, mm: 0.6 }] });
  assert.doesNotMatch(plain, /Scanning Offset/);
  assert.match(fixed, /^\(Scanning Offset: 0\.6mm\)$/m);
  // As drawn: every row from -9.9 to 9.9.
  for (const b of burns(plain)) { near(b.x0, -9.9, 1e-3, 'drawn'); near(b.x1, 9.9, 1e-3, 'drawn'); }
  // Without the offset, rows out and rows back land 1.2 mm apart.
  const off = burns(plain, lag);
  near(off.find((b) => b.way > 0).x0 - off.find((b) => b.way < 0).x0, -1.2, 1e-3, 'twice the lag');
  // With it, all of them land on the drawing.
  const on = burns(fixed, lag);
  assert.ok(on.some((b) => b.way > 0) && on.some((b) => b.way < 0));
  for (const b of on) { near(b.x0, -9.9, 2e-3, 'left ' + b.way); near(b.x1, 9.9, 2e-3, 'right ' + b.way); }
  // The overscan goes with it: still 2.5% of 100 mm/s past each burn.
  const xs = [...fixed.matchAll(/^G[01] X(-?[\d.]+)/gm)].map((m) => +m[1]);
  near(Math.max(...xs), 9.9 + 0.6 + 2.5, 1e-3, 'lead out');
  near(Math.min(...xs), -9.9 - 0.6 - 2.5, 1e-3, 'lead out, coming back');
});

test('inches, and a speed between two measured', () => {
  const g = rectangle({ scanOffset: [{ feed: 3048, mm: 0.3 }, { feed: 9144, mm: 0.9 }] }, true);   // 120 and 360 in/min
  assert.match(g, /^\(Scanning Offset: 0\.0236inch\)$/m);   // 0.6 mm at 240 in/min
  const on = burns(g, (f) => 0.6 / 25.4);
  for (const b of on) near(b.x1 - b.x0, on[0].x1 - on[0].x0, 1e-3, 'every row as long');
  near(Math.max(...on.map((b) => b.x1)) - Math.min(...on.map((b) => b.x1)), 0, 2e-4, 'rows line up');
});

test('the alignment test: nine offsets round a centre, a level apart', () => {
  // 200 mm/s: 2 ms is 0.4 mm, 0.5 ms is 0.1 mm.
  assert.equal(X.step(12000, 'wide'), 0.4);
  assert.equal(X.step(12000, 'fine'), 0.1);
  assert.equal(X.step(12000, 'finest'), 0.025);
  assert.deepEqual(X.offsets(12000, 'wide', 0), [-1.6, -1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2, 1.6]);
  assert.deepEqual(X.offsets(12000, 'fine', 1.2), [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6]);
  assert.deepEqual([X.finer('wide'), X.finer('fine'), X.finer('finest'), X.finer('?')], ['fine', 'finest', 'finest', 'fine']);
  assert.equal(X.check({ feed: 0, power: 300 }), 'Set a Feed Rate first.');
  assert.equal(X.check({ feed: 12000, power: 0 }), 'Set a Laser Power first.');
  assert.match(X.check({ feed: 130000, power: 300, level: 'wide' }), /Too fast/);
  assert.equal(X.check({ feed: 12000, power: 300, level: 'wide' }), null);
});

test('on a machine that lags, the bar sent that offset is the straight one', () => {
  const lag = 1.2;   // mm at the test's speed
  const job = X.plan({ feed: 12000, power: 300, level: 'wide', center: 0, fill: {}, beam: 0.1, over: 40, labelPower: 200, labelFeed: 1000 }, null);
  assert.equal(job.offsets[7], 1.2);
  assert.equal(job.reach, 41.6);
  const g = X.gcode(job, { imperial: false });
  assert.match(g, /^\(QuickLaser: Scanning Offset alignment test\)$/m);
  assert.match(g, /^\(Bars 1 to 9, left to right: -1\.600 to 1\.600mm, 0\.400mm apart\)$/m);
  assert.match(g, /^M4 S0 ;/m);
  assert.doesNotMatch(g, /^G[0-3] .*Z/m);
  assert.doesNotMatch(g, /NaN|undefined|Infinity/);
  assert.match(g, /^M5 ;[^\n]*\nM30 ;/m);
  const landed = burns(g, () => lag);
  // Front halves (under 3 mm) all go +X, back halves all go -X.
  assert.ok(landed.every((b) => b.way === (b.y < 3 ? 1 : -1)));
  assert.equal(landed.length, 2 * 30 * 9, '30 rows a half, nine bars a row');
  // How far each bar's back half is to the right of its front half.
  const step = (bar) => {
    const of = (way) => landed.filter((b) => b.way === way && Math.round((b.x0 + b.x1) / 2 / 6 - 1 / 6) === bar)[0];
    return of(-1).x0 - of(1).x0;
  };
  for (let bar = 0; bar < 9; bar++) near(step(bar), 2 * (lag - job.offsets[bar]), 1e-3, 'bar ' + (bar + 1));
  near(step(7), 0, 1e-3, 'bar 8 is straight');
  assert.ok(step(6) > 0.7 && step(8) < -0.7, 'its neighbours step apart, one each way');
  // The head is sent 40 mm past the bars, and no further than the test says.
  const xs = [...g.matchAll(/^G[01] X(-?[\d.]+)/gm)].map((m) => +m[1]);
  assert.ok(Math.min(...xs) >= -job.reach - 1e-6 && Math.max(...xs) <= job.box.x1 + job.reach + 1e-6);
  near(Math.min(...xs), -41.6 + 0.05, 1e-3, 'reach');
});

test('the test with its numbers, in inches', () => {
  const svg = fs.readFileSync(path.join(__dirname, '..', 'quicklaser', 'fonts', 'EMSReadability.svg'), 'utf8');
  const job = X.plan({ feed: 12000, power: 300, level: 'fine', center: 1.2, fill: {}, beam: 0.1, over: 40, labelPower: 200, labelFeed: 1016 }, T.strokeFont(svg));
  assert.ok(job.labels.length >= 9, 'a number a bar');
  near(job.box.y1, 9, 1e-9, 'bars over their numbers');
  assert.ok(job.labels.flat().every((q) => q.y >= -0.2 && q.y <= 3 && q.x > -1 && q.x < 51), 'numbers under the bars');
  const g = X.gcode(job, { imperial: true, speedWords: '472 in/min', liftLine: 'G53 G0 Z-5 ; Lift to safe Z', mistM7: true });
  assert.match(g, /^G20 ;/m);
  assert.match(g, /^\(Speed: 472 in\/min, power S300\)$/m);
  assert.match(g, /^\(Numbers: S200 at F40\)$/m);
  assert.match(g, / F472\.4409 S/m);
  assert.match(g, /^M9 ;[^\n]*\nG53 G0 Z-5 ; Lift to safe Z\nM30 ;/m);
  assert.ok(X.runSeconds(job) > 30 && X.runSeconds(job) < 600);
});

test('the Test Grid moves each row by its own speed\'s offset', () => {
  const G = require('../quicklaser/grid/grid-core.cjs')(T);
  const p = { cols: 2, rows: 2, powerFrom: 100, powerTo: 900, feedFrom: 3000, feedTo: 6000, size: 10, gap: 3, mode: 'engrave',
    beam: 0.2, passes: 1, labels: false, title: '', imperial: false, origin: 'front-left', offsetX: 0, offsetY: 0 };
  const s = { imperial: false, mode: 'engrave', passes: 1, beam: 0.2, labelPower: 200, labelFeed: 1000 };
  const table = [{ feed: 6000, mm: 0.6 }];
  const plain = G.gcode(G.plan(p, null), s), fixed = G.gcode(G.plan({ ...p, fill: { scanOffset: table } }, null), { ...s, fill: { scanOffset: table } });
  assert.doesNotMatch(plain, /Scanning Offset/);
  assert.match(fixed, /^\(Scanning Offset: /m);
  assert.doesNotMatch(fixed, /^null$|undefined|NaN/m);
  // 6 ms behind at any speed: with the offset, rows out and back land in line.
  const lag = (f) => 0.006 * f / 60, spread = (g) => {
    const b = burns(g, lag).filter((x) => x.x0 < 5);   // the left column
    const by = {};
    b.forEach((x) => { (by[Math.round(x.y / 13)] = by[Math.round(x.y / 13)] || []).push(x.x0); });
    return Math.max(...Object.values(by).map((xs) => Math.max(...xs) - Math.min(...xs)));
  };
  assert.ok(spread(plain) > 0.5, 'without it they miss: ' + spread(plain));
  assert.ok(spread(fixed) < 0.01, 'with it they meet: ' + spread(fixed));
});

test('an end bar picked: the same test again round it; any other, the next finer', () => {
  assert.deepEqual([X.atEnd(0), X.atEnd(8), X.atEnd(1), X.atEnd(7)], [true, true, false, false]);
  assert.deepEqual([X.next('wide', 7), X.next('fine', 4), X.next('finest', 4)], ['fine', 'finest', 'finest']);
  assert.deepEqual([X.next('wide', 0), X.next('fine', 8), X.next('finest', 0)], ['wide', 'fine', 'finest']);
  // Finest round 1.2 mm at 200 mm/s ends at 1.1; picked, the next has 1.1 in the middle and reaches 1.0.
  const first = X.offsets(12000, 'finest', 1.2);
  assert.equal(first[0], 1.1);
  const again = X.offsets(12000, X.next('finest', 0), first[0]);
  assert.deepEqual([again[0], again[4], again[8]], [1, 1.1, 1.2]);
});

test('the table as a LightBurn scanning offsets file', () => {
  const file = JSON.parse(T.scanLightBurn([{ feed: 12000, mm: 1.05 }, { feed: 6000, mm: 0.5 }]));
  assert.deepEqual(file, { ScanOffsets: [
    { LineShift: 0, Speed: 0, StartAdjust: 0 },
    { LineShift: 0.5, Speed: 100, StartAdjust: 0 },      // mm/s, mm
    { LineShift: 1.05, Speed: 200, StartAdjust: 0 }] });
  assert.deepEqual(JSON.parse(T.scanLightBurn([])).ScanOffsets, [{ LineShift: 0, Speed: 0, StartAdjust: 0 }]);
  // 472.4409 in/min is 200 mm/s.
  assert.equal(JSON.parse(T.scanLightBurn([{ feed: 472.4409 * 25.4, mm: 1.2 }])).ScanOffsets[1].Speed, 200);
});
