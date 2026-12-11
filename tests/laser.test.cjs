// A laser works like LightBurn: the program never moves Z (the beam is focused
// wherever Z is when Run is pressed), its power is the S of M3, each pass is
// the whole shape cut again, and Z goes up to Safe Z only if asked, once, at
// the end. No spindle to wait for, no tabs, no corner relief.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { makeQuickCutGenerator } = require('../lib/quickcut-gcode.cjs');

const common = {
  origin: 'center', bitDiameter: 0.2, depth: 3, depthOfCut: 1,
  feedRate: 800, plungeFeedRate: 200, spindleRpm: 800, spindleDelay: 2, mistM7: false, floodM8: true,
  safeZHeightMm: -5
};
const laser = { straightIn: 'laser' };
const tabs = { count: 4, width: 6, height: 1 };

// Every shape a laser can cut, as the dialog would ask for it.
const shapes = (gen, o) => [
  ['rectangle outer', gen.generateRectangleProgram({ ...common, width: 50, height: 30, cornerRadius: 4, cutType: 'outer', ...o })],
  ['rectangle inner', gen.generateRectangleProgram({ ...common, width: 50, height: 30, cornerRadius: 0, cutType: 'inner', ...o })],
  ['rectangle clearing', gen.generateRectangleProgram({ ...common, width: 50, height: 30, cornerRadius: 0, cutType: 'clearing', stepoverPct: 40, ...o })],
  ['circle outer', gen.generateCircleProgram({ ...common, diameter: 30, cutType: 'outer', ...o })],
  ['circle clearing', gen.generateCircleProgram({ ...common, diameter: 30, cutType: 'clearing', stepoverPct: 40, ...o })],
  ['polygon outer', gen.generatePolygonProgram({ ...common, sides: 6, radius: 20, cutType: 'outer', ...o })],
  ['polygon clearing', gen.generatePolygonProgram({ ...common, sides: 6, radius: 20, cutType: 'clearing', stepoverPct: 40, ...o })],
  ['slot straight', gen.generateSlotProgram({ ...common, slotType: 'straight', length: 60, width: 10, angleDeg: 0, cutType: 'inner', ...o })],
  ['slot arc centre', gen.generateSlotProgram({ ...common, slotType: 'arc', radius: 50, startAngleDeg: 45, sweepDeg: 90, width: 10, cutType: 'center', ...o })]
];
// The words of a line as the controller reads them: no comments.
const code = (l) => l.replace(/\([^)]*\)/g, '').replace(/;.*$/, '').trim();
const words = (g) => g.split('\n').map(code).filter(Boolean);

[false, true].forEach((imperial) => {
  test('a laser program never has a Z word, ' + (imperial ? 'inches' : 'mm'), () => {
    const gen = makeQuickCutGenerator(imperial);
    shapes(gen, { ...laser, passes: 3, tabs, cornerRelief: 'dogbone' }).forEach(([name, g]) => {
      words(g).forEach((w) => assert.doesNotMatch(w, /Z-?[\d.]/i, name + ': ' + w));
      assert.doesNotMatch(g, /\$SAFEZ|G53/, name);
      assert.doesNotMatch(g, /\n\n\n/, name + ' has a run of blank lines');
    });
  });
});

test('a laser cuts every move at the Feed Rate, from the first', () => {
  const gen = makeQuickCutGenerator(false);
  shapes(gen, laser).forEach(([name, g]) => {
    let feed = null, moves = 0;
    words(g).forEach((w) => {
      const f = /\bF(\d+\.?\d*)/.exec(w);
      if (f) feed = +f[1];
      if (/^G[123]\b/.test(w)) { moves++; assert.equal(feed, 800, name + ': ' + w); }
    });
    assert.ok(moves > 0, name + ' cuts something');
  });
});

test('a laser starts at its power with no wait, and says so', () => {
  const g = makeQuickCutGenerator(false).generateRectangleProgram({ ...common, width: 50, height: 30, cornerRadius: 0, cutType: 'outer', ...laser });
  assert.match(g, /^M3 S800 ; Laser on at this power$/m);
  assert.doesNotMatch(g, /^G4 P/m);
  assert.match(g, /^M8 ; Flood coolant on$/m, 'the air assist output still works');
  assert.match(g, /^\(Feed Rate: 800mm\/min, Laser power: S800\)$/m);
  assert.match(g, /^\(Laser: needs grblHAL laser mode \[\$32=1\], so rapids keep the beam off\)$/m);
  assert.match(g, /^\(Laser: Z is never moved, so focus it before Run; 1 pass\)$/m);
  assert.match(g, /^\(Beam Width: 0\.2mm\)$/m);
  assert.match(g, /^M5 ; Laser off$/m);
  assert.doesNotMatch(g, /Start spindle|Stop spindle|RPM|Bit Diameter|straight down/);
});

test('a bit still waits for its spindle, and keeps its Z moves', () => {
  const gen = makeQuickCutGenerator(false);
  const bit = gen.generateRectangleProgram({ ...common, width: 50, height: 30, cornerRadius: 0, cutType: 'outer' });
  assert.match(bit, /^M3 S800 ; Start spindle$/m);
  assert.match(bit, /^G4 P2 /m);
  assert.match(bit, /^M5 ; Stop spindle$/m);
  assert.match(bit, /^G1 Z-/m);
  assert.doesNotMatch(bit, /Laser/);
  // A pen or drag knife entry is not a laser.
  const knife = gen.generateRectangleProgram({ ...common, width: 50, height: 30, cornerRadius: 0, cutType: 'outer', straightIn: 'drag knife' });
  assert.match(knife, /^M3 S800 ; Start spindle$/m);
  assert.match(knife, /^G1 Z-/m);
});

test('passes: the shape is cut again, as many times as asked', () => {
  const gen = makeQuickCutGenerator(false);
  const laps = (o) => (gen.generateRectangleProgram({ ...common, width: 50, height: 30, cornerRadius: 0, cutType: 'outer', ...laser, ...o }).match(/^G1 X25\.100 Y-15\.100 F800$/mg) || []).length;
  assert.equal(laps({}), 1);
  assert.equal(laps({ passes: 1 }), 1);
  assert.equal(laps({ passes: 4 }), 4);
  assert.equal(laps({ passes: 0 }), 1, 'at least one');
  assert.equal(laps({ passes: 2.9 }), 2, 'whole passes');
  // The Total Depth and Depth of Cut a bit uses don't change the laser's passes.
  assert.equal(laps({ depth: 10, depthOfCut: 0.5, passes: 2 }), 2);
  assert.match(gen.generateRectangleProgram({ ...common, width: 50, height: 30, cornerRadius: 0, cutType: 'outer', ...laser, passes: 3 }), /^\(Passes: 3\)$/m);
});

test('Z stays where it is, unless it is asked to lift once at the end', () => {
  for (const sz of [{ safeZHeightMm: -5 }, { safeZHeightMm: -5, safeZCommand: true }, { safeZHeightMm: null }]) {
    const gen = makeQuickCutGenerator(false);
    const make = (o) => gen.generateCircleProgram({ ...common, diameter: 30, cutType: 'inner', passes: 2, ...laser, ...sz, ...o }).split('\n');
    const stay = make({});
    assert.ok(!stay.some((l) => /\bZ|\$SAFEZ/.test(code(l))), 'stays');
    const lifted = make({ laserLift: true });
    const lifts = lifted.filter((l) => /\bZ|\$SAFEZ/.test(code(l)));
    assert.equal(lifts.length, 1, 'one lift');
    const at = lifted.indexOf(lifts[0]);
    assert.match(lifted[at], / ; Lift to safe Z$/);
    // After the last cut, the laser off and coolant off, just before the end.
    assert.ok(lifted.findIndex((l) => /^M5 /.test(l)) < at);
    assert.ok(lifted.findIndex((l) => /^M9 /.test(l)) < at);
    assert.match(lifted[at + 1], /^M30 /);
  }
});

test('a laser leaves no holding tabs, on any shape', () => {
  const gen = makeQuickCutGenerator(false);
  const plain = shapes(gen, laser), tabbed = shapes(gen, { ...laser, tabs });
  tabbed.forEach(([name, g], i) => {
    assert.doesNotMatch(g, /Tab/i, name);
    assert.equal(g, plain[i][1], name + ' is the same cut as without tabs');
  });
  // And a bit does leave them, so the test would notice.
  const bit = gen.generateCircleProgram({ ...common, diameter: 30, cutType: 'outer', tabs });
  assert.match(bit, /Tab/i);
});

test('a laser cuts square corners: no dog-bone or T-bone', () => {
  const gen = makeQuickCutGenerator(false);
  const inner = (o) => gen.generateRectangleProgram({ ...common, width: 50, height: 30, cornerRadius: 0, cutType: 'inner', bitDiameter: 3, ...o });
  for (const style of ['dogbone', 'tbone']) {
    assert.notEqual(inner({ cornerRelief: style }), inner({}), style + ' changes a bit\'s program');
    assert.equal(inner({ cornerRelief: style, ...laser }), inner(laser), style + ' leaves the laser\'s alone');
  }
});

test('Drill, Keyhole, Planer and Jointer write a note for a laser, not a program', () => {
  const gen = makeQuickCutGenerator(false);
  for (const [fn, name] of [['generateDrillProgram', 'Drill'], ['generateKeyholeProgram', 'Keyhole'], ['generatePlanerProgram', 'Planer'], ['generateJointerProgram', 'Jointer']]) {
    const g = gen[fn]({ ...common, ...laser });
    assert.match(g, new RegExp('^\\(QuickCut: ' + name + ' can\'t be cut with a laser\\)$', 'm'));
    assert.doesNotMatch(g, /^(G[0-3]|M3\b)/m, name + ' moves nothing');
  }
});

test('a chamfer, which takes a spinning V-bit, is still refused for a laser', () => {
  const gen = makeQuickCutGenerator(false);
  const g = gen.generateCircleProgram({ ...common, diameter: 30, cutType: 'inner', ...laser, chamfer: { width: 1, angle: 90, cutDepth: 0, cutBit: 3, holeDiameter: 0, plunge: false, keyholeBit: 0, keyholeNeck: 0, depthOfCut: 1 } });
  words(g).forEach((w) => assert.doesNotMatch(w, /Z-?[\d.]/i));
});

test('the dialog\'s copy of the generator has every laser rule the library has', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'config.html'), 'utf8');
  const lib = fs.readFileSync(path.join(__dirname, '..', 'lib', 'quickcut-gcode.cjs'), 'utf8');
  for (const piece of [
    'function isLaser(params) {',
    "return String((params && params.straightIn) || '') === 'laser';",
    "'M3 S' + params.spindleRpm + (isLaser(params) ? ' ; Laser on at this power' : ' ; Start spindle')",
    'if (!t || isLaser(params) ||',
    "!isLaser(params) && (cut === 'inner' || cut === 'clearing')",
    'function laserFlat(gen, name) {',
    'var LASER_CANT = {',
    "var p = Object.assign({}, params, { depth: passes, depthOfCut: 1, plungeFeedRate: params.feedRate });",
    "var lift = machineSafeZLine(params) + ' ; Lift to safe Z';",
    'api[k] = hopLimited(penLimited(laserFlat(api[k], k)));'
  ]) {
    assert.ok(lib.includes(piece), 'lib: ' + piece);
    assert.ok(html.includes(piece), 'config.html: ' + piece);
  }
});

// ---- The beam's width is the kerf: it sets the cut size, as a bit's would. ----
// The cutting moves' extent: where the beam travels (its centre line), arcs by
// their true extreme points, a move's start included.
function extent(g) {
  const b = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  const add = (x, y) => { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); };
  const TAU = 2 * Math.PI, wrap = (a) => ((a % TAU) + TAU) % TAU;
  let p = { x: 0, y: 0 }, mode = 0;
  words(g).forEach((w) => {
    const gm = /^G0*([0-3])\b/.exec(w);
    if (gm) mode = +gm[1];
    const get = (c) => { const m = new RegExp(c + '(-?[\\d.]+)').exec(w); return m ? +m[1] : null; };
    const X = get('X'), Y = get('Y'), I = get('I'), J = get('J');
    if (X === null && Y === null) return;
    const n = { x: X === null ? p.x : X, y: Y === null ? p.y : Y };
    if (mode >= 1) {
      add(p.x, p.y); add(n.x, n.y);
      if (mode > 1 && I !== null && J !== null) {
        const cx = p.x + I, cy = p.y + J, r = Math.hypot(p.x - cx, p.y - cy);
        const a0 = Math.atan2(p.y - cy, p.x - cx), a1 = Math.atan2(n.y - cy, n.x - cx);
        const sweep = wrap(mode === 2 ? a0 - a1 : a1 - a0) || TAU;
        for (let k = 0; k < 4; k++) {
          const a = k * Math.PI / 2;
          if (wrap(mode === 2 ? a0 - a : a - a0) <= sweep) add(cx + r * Math.cos(a), cy + r * Math.sin(a));
        }
      }
    }
    p = n;
  });
  return { w: b.x1 - b.x0, h: b.y1 - b.y0 };
}
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-3, msg + ': ' + a + ' vs ' + b);

[0.1, 0.2, 0.5].forEach((beam) => {
  test('a ' + beam + ' mm beam is the kerf: Outer comes out at the size typed, Inner and Pocket open to it', () => {
    const gen = makeQuickCutGenerator(false);
    const o = { ...common, bitDiameter: beam, ...laser };
    // The beam travels half a kerf outside an Outer cut's line and inside an Inner one's.
    let e = extent(gen.generateRectangleProgram({ ...o, width: 50, height: 30, cornerRadius: 0, cutType: 'outer' }));
    near(e.w, 50 + beam, 'rectangle outer width'); near(e.h, 30 + beam, 'rectangle outer height');
    for (const cutType of ['inner', 'clearing']) {
      e = extent(gen.generateRectangleProgram({ ...o, width: 50, height: 30, cornerRadius: 0, cutType, stepoverPct: 40 }));
      near(e.w, 50 - beam, 'rectangle ' + cutType + ' width'); near(e.h, 30 - beam, 'rectangle ' + cutType + ' height');
    }
    e = extent(gen.generateCircleProgram({ ...o, diameter: 30, cutType: 'outer' }));
    near(e.w, 30 + beam, 'circle outer'); near(e.h, 30 + beam, 'circle outer');
    e = extent(gen.generateCircleProgram({ ...o, diameter: 30, cutType: 'inner' }));
    near(e.w, 30 - beam, 'circle inner'); near(e.h, 30 - beam, 'circle inner');
    // A slot's two ends and sides, and its centre line (the slot is as wide as the beam).
    e = extent(gen.generateSlotProgram({ ...o, slotType: 'straight', length: 60, width: 10, angleDeg: 0, cutType: 'inner' }));
    near(e.w, 60 - beam, 'slot inner length'); near(e.h, 10 - beam, 'slot inner width');
    e = extent(gen.generateSlotProgram({ ...o, slotType: 'straight', length: 60, width: 10, angleDeg: 0, cutType: 'center' }));
    near(e.w, 60 - beam, 'slot centre line length'); near(e.h, 0, 'slot centre line');
  });
});

test('a beam in inches is the kerf too', () => {
  const gen = makeQuickCutGenerator(true);
  const o = { ...common, bitDiameter: 0.01, ...laser };
  let e = extent(gen.generateRectangleProgram({ ...o, width: 2, height: 1, cornerRadius: 0, cutType: 'outer' }));
  near(e.w, 2.01, 'outer width'); near(e.h, 1.01, 'outer height');
  e = extent(gen.generateRectangleProgram({ ...o, width: 2, height: 1, cornerRadius: 0, cutType: 'inner' }));
  near(e.w, 1.99, 'inner width'); near(e.h, 0.99, 'inner height');
});

test('a laser cuts the same outline as a bit of the beam\'s width', () => {
  const gen = makeQuickCutGenerator(false);
  const beam = 0.3, bit = { ...common, bitDiameter: beam }, las = { ...bit, ...laser };
  const same = (name, a, b) => {
    const x = extent(a), y = extent(b);
    near(x.w, y.w, name + ' width'); near(x.h, y.h, name + ' height');
  };
  for (const cutType of ['outer', 'inner']) {
    same('rectangle ' + cutType, gen.generateRectangleProgram({ ...las, width: 50, height: 30, cornerRadius: 4, cutType }), gen.generateRectangleProgram({ ...bit, width: 50, height: 30, cornerRadius: 4, cutType }));
    same('circle ' + cutType, gen.generateCircleProgram({ ...las, diameter: 30, cutType }), gen.generateCircleProgram({ ...bit, diameter: 30, cutType }));
    same('polygon ' + cutType, gen.generatePolygonProgram({ ...las, sides: 6, radius: 20, cutType }), gen.generatePolygonProgram({ ...bit, sides: 6, radius: 20, cutType }));
  }
});

test('the header names the beam, not a bit, for a laser\'s centre-line slot', () => {
  const g = makeQuickCutGenerator(false).generateSlotProgram({ ...common, bitDiameter: 0.2, ...laser, slotType: 'straight', length: 60, width: 10, angleDeg: 0, cutType: 'center' });
  assert.match(g, /^\(Width: 0\.2mm \[the beam\], Cut: centre line\)$/m);
  assert.doesNotMatch(g, /the bit/);
});
