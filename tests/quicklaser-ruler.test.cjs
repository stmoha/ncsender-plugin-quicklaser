// Ruler and Grid (quicklaser/ruler/ruler-core.cjs): scales, ticks, numbers,
// graph-paper grids, and the program they are burned with.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const T = require('../quicklaser/text/text-core.cjs')();
const R = require('../quicklaser/ruler/ruler-core.cjs')(T);
const font = T.strokeFont(fs.readFileSync(path.join(ROOT, 'quicklaser/fonts/EMSReadability.svg'), 'utf8'));
// The vendored file is the browser's: run it as a script.
const box = {};
require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'quicklaser/vendor/opentype.min.js'), 'utf8'), box);
const outline = (() => {
  const data = fs.readFileSync(path.join(ROOT, 'quicklaser/fonts', T.fontFile(T.fontInfo('roboto'), false, false).file));
  return T.outlineFont(box.opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.length)));
})();

const laser = { power: 200, feed: 1500, passes: 1, beam: 0.1, etchPower: 150, etchFeed: 1000, cutPower: 1000, cutFeed: 300, cutPasses: 2 };
const rule = { ...laser, length: 162.4, width: 30, margin: 5, tick: 6, tickWidth: 0, corner: 3, cap: 2.5, title: '', edge: 'none' };
const edgeOf = (scale, more) => ({ scale, finest: -1, from: 'left', numbers: false, fractions: 0, name: false, ...more });
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-6, (why || '') + ': ' + a + ' is not ' + b);
// The ticks: the lines that are upright, as { x, foot, head }.
const ticks = (job) => job.groups[0].lines.filter((l) => l.length === 2 && Math.abs(l[0].x - l[1].x) < 1e-9)
  .map((l) => ({ x: l[0].x, lo: Math.min(l[0].y, l[1].y), hi: Math.max(l[0].y, l[1].y) }));
const code = (g) => g.split('\n').filter((l) => l && !l.startsWith('('));

test('every scale: each step a whole number of the next, and a name for each', () => {
  const ids = new Set();
  for (const s of R.SCALES) {
    assert.ok(!ids.has(s.id), s.id);
    ids.add(s.id);
    assert.strictEqual(s.names.length, s.steps.length, s.id);
    assert.ok(s.unit > 0 && s.title, s.id);
    for (let i = 1; i < s.steps.length; i++) {
      const n = s.steps[i - 1] / s.steps[i];
      assert.ok(n > 1 && Math.abs(n - Math.round(n)) < 1e-9, s.id + ' step ' + i);
    }
    assert.strictEqual(R.scale(s.id), s);
  }
  assert.strictEqual(R.scale('nothing'), null);
  // What the reference rules have: a foot at 1/4" is a quarter inch, ten feet
  // at 1" = 20' is half an inch, a metre at 1:50 is 20 mm.
  near(R.scale('arch-1/4').unit, 6.35);
  near(R.scale('arch-1-1/2').unit, 38.1);
  near(R.scale('eng-20').unit, 12.7);
  near(R.scale('m-50').unit, 20);
  assert.strictEqual(R.scale('eng-20').says(3), '30');
  assert.strictEqual(R.scale('m-5').says(0.25), '250');
  assert.strictEqual(R.scale('m-100').says(2.5), '2.5');
  assert.strictEqual(R.scale('mm').says(12), '120');
});

test('the smallest division: the one asked for, or the finest that stays apart', () => {
  const inch = R.scale('in');
  assert.strictEqual(inch.names[R.finestOf(inch, -1)], '1/16 in');
  assert.strictEqual(inch.names[R.finestOf(inch, 6)], '1/64 in');
  assert.strictEqual(inch.names[R.finestOf(inch, 99)], '1/16 in');
  assert.strictEqual(R.scale('cm').names[R.finestOf(R.scale('cm'))], '1 mm');
  // 3/32" to the foot: an inch would be 0.2 mm, so 6 in it is.
  assert.strictEqual(R.scale('arch-3/32').names[R.finestOf(R.scale('arch-3/32'))], '6 in');
  assert.strictEqual(R.scale('arch-3').names[R.finestOf(R.scale('arch-3'))], '1/8 in');
  assert.strictEqual(R.scale('m-500').names[R.finestOf(R.scale('m-500'))], '500 mm');
  for (const s of R.SCALES) assert.ok(s.steps[R.finestOf(s)] * s.unit >= 0.75 - 1e-9, s.id);
});

test('an inch ruler: a tick every 16th, longer the more it counts', () => {
  const job = R.ruler({ ...rule, front: edgeOf('in') }, null), all = ticks(job);
  // 6 in between the margins: 97 ticks, the first on the margin, 1/16 in apart.
  assert.strictEqual(all.length, 97);
  assert.strictEqual(job.ticks, 97);
  all.forEach((t, i) => { near(t.x, 5 + i * 25.4 / 16, 'tick ' + i); near(t.lo, 0); });
  const tall = (i) => all[i].hi;
  near(tall(0), 6); near(tall(16), 6); near(tall(96), 6);
  assert.ok(tall(8) < tall(16) && tall(4) < tall(8) && tall(2) < tall(4) && tall(1) < tall(2));
  near(tall(4), tall(12)); near(tall(1), tall(3));
  assert.ok(tall(1) > 2, 'the shortest is still a tick');
  // One after the other the other way: no way back along a tick.
  const lines = job.groups[0].lines;
  assert.strictEqual(lines[0][0].y, 0);
  near(lines[1][0].y, tall(1), 'the second starts at its head');
  near(lines[1][1].y, 0);
  assert.deepStrictEqual(job.box, { x0: 0, y0: 0, x1: 162.4, y1: 30 });
  assert.deepStrictEqual(job.about, ['Front edge: Inches, to 1/16 in, from the left']);
});

test('a coarser division, and from the right', () => {
  const job = R.ruler({ ...rule, front: edgeOf('in', { finest: 3, from: 'right' }) }, null), all = ticks(job);
  assert.strictEqual(all.length, 49);
  near(Math.max(...all.map((t) => t.x)), 157.4);
  near(Math.min(...all.map((t) => t.x)), 157.4 - 6 * 25.4);
  // Zero is at the right: the inch ticks are counted from there.
  const long = all.filter((t) => Math.abs(t.hi - 6) < 1e-9).map((t) => t.x);
  long.forEach((x) => near((157.4 - x) / 25.4, Math.round((157.4 - x) / 25.4), 'a whole inch from the right'));
  assert.strictEqual(long.length, 7);
});

test('inches on one edge and centimetres on the other', () => {
  const job = R.ruler({ ...rule, front: edgeOf('in'), back: edgeOf('cm', { from: 'right' }) }, null), all = ticks(job);
  const front = all.filter((t) => t.lo < 1e-9), back = all.filter((t) => Math.abs(t.hi - 30) < 1e-9);
  assert.strictEqual(front.length, 97);
  assert.strictEqual(back.length, 153);   // 152.4 mm between the margins, a tick each mm
  assert.strictEqual(front.length + back.length, all.length);
  // Centimetres from the right: zero on the right margin, hanging from the back.
  near(Math.max(...back.map((t) => t.x)), 157.4);
  const cm = back.filter((t) => Math.abs(t.lo - 24) < 1e-9);
  assert.strictEqual(cm.length, 16);
  assert.ok(back.some((t) => t.lo > 24 && t.lo < 27), 'the half centimetre is between');
  assert.deepStrictEqual(job.about, ['Front edge: Inches, to 1/16 in, from the left', 'Back edge: Centimetres, to 1 mm, from the right']);
});

test('numbers: on the long ticks, as often as they fit, or left out', () => {
  const bare = R.ruler({ ...rule, front: edgeOf('in') }, font).groups[0].lines.length;
  const job = R.ruler({ ...rule, front: edgeOf('in', { numbers: true }) }, font);
  assert.ok(job.groups[0].lines.length > bare + 6, 'the numbers are strokes');
  assert.strictEqual(job.groups[0].fill.length, 0);
  // Above the ticks, inside the ruler.
  const written = job.groups[0].lines.slice(bare).flat();
  assert.ok(written.every((q) => q.y > 6 && q.y < 30 && q.x > 0 && q.x < 162.4));
  // 3/32" to the foot is 2.4 mm a foot: a number to each would touch.
  const s = R.scale('arch-3/32'), fine = s.steps[R.finestOf(s)];
  assert.ok(R.everyOf(s, fine, () => 5) >= 4);
  assert.strictEqual(R.everyOf(s, fine, () => 1), 1);
  // The numbers follow the ticks they count: every 4 ft, the foot between is shorter.
  const arch = ticks(R.ruler({ ...rule, front: edgeOf('arch-3/32', { numbers: true }) }, font));
  const long = arch.filter((t) => Math.abs(t.hi - 6) < 1e-9);
  assert.ok(long[1].x - long[0].x >= 4 * s.unit - 1e-6);
  near((long[1].x - long[0].x) / s.unit, Math.round((long[1].x - long[0].x) / s.unit), 'a whole number of feet');
});

test('fractions: under their ticks, when the division is fine enough', () => {
  const plain = R.ruler({ ...rule, front: edgeOf('in', { finest: 3 }) }, font);
  const job = R.ruler({ ...rule, front: edgeOf('in', { finest: 3, fractions: 8 }) }, font);
  assert.ok(job.groups[0].lines.length > plain.groups[0].lines.length + 6 * 7);
  assert.deepStrictEqual(job.notes, []);
  const coarse = R.ruler({ ...rule, front: edgeOf('in', { finest: 1, fractions: 8 }) }, font);
  assert.deepStrictEqual(coarse.notes, ['the fractions need a Smallest Division of 1/8 in or finer']);
  // Not a scale in inches: no fractions, and nothing said.
  assert.deepStrictEqual(R.ruler({ ...rule, front: edgeOf('cm', { fractions: 8 }) }, font).notes, []);
});

test('a wide tick is strokes side by side, in one line', () => {
  const job = R.ruler({ ...rule, tickWidth: 0.5, front: edgeOf('in', { finest: 0 }) }, null), first = job.groups[0].lines[0];
  assert.strictEqual(job.groups[0].lines.length, 7);
  assert.strictEqual(first.length, 10);   // five strokes a beam apart
  near(Math.max(...first.map((q) => q.x)) - Math.min(...first.map((q) => q.x)), 0.4, 'the beam does the rest');
  near((Math.max(...first.map((q) => q.x)) + Math.min(...first.map((q) => q.x))) / 2, 5);
});

test('the outline: etched or cut out last, and not burned twice at the ends', () => {
  const p = { ...rule, margin: 0, length: 152.4, front: edgeOf('in', { finest: 0 }) };
  assert.strictEqual(ticks(R.ruler(p, null)).length, 7);
  const cut = R.ruler({ ...p, edge: 'cut' }, null);
  assert.strictEqual(ticks(cut).length, 5, 'the ends are the cut');
  assert.deepStrictEqual([cut.edge.kind, cut.edge.power, cut.edge.feed, cut.edge.passes], ['cut', 1000, 300, 2]);
  const path0 = cut.edge.path;
  assert.deepStrictEqual(path0[0], path0[path0.length - 1]);
  assert.ok(path0.every((q) => q.x > -1e-9 && q.x < 152.4 + 1e-9 && q.y > -1e-9 && q.y < 30 + 1e-9));
  assert.ok(!path0.some((q) => q.x < 0.5 && q.y < 0.5), 'the corners are rounded');
  const g = R.gcode(cut, { imperial: false, beam: 0.1 }), lines = code(g);
  const m = lines.filter((l) => /^M[345]\b/.test(l)).map((l) => l.split(' ;')[0]);
  assert.deepStrictEqual(m, ['M4 S200', 'M3 S1000', 'M5']);
  assert.ok(!/Z/.test(lines.join('\n')), 'Z is never moved');
  assert.ok(!/NaN|undefined/.test(g));
  assert.ok(g.includes('(Edge: cut out, S1000 at F300, 2 passes)'));
  const etched = R.gcode(R.ruler({ ...p, edge: 'etch' }, null), { imperial: true, beam: 0.1 });
  assert.deepStrictEqual(code(etched).filter((l) => /^M[345]\b/.test(l)).map((l) => l.split(' ;')[0]), ['M4 S200', 'M4 S150', 'M5']);
  assert.ok(etched.includes('G20') && etched.includes('(Size: 6.0000 x 1.1811inch)'));
});

test('what can not be made says why', () => {
  const says = (p, re) => assert.throws(() => R.ruler(p, font), re);
  says({ ...rule }, /Choose a Scale/);
  says({ ...rule, width: 10, front: edgeOf('in', { numbers: true }), back: edgeOf('cm', { numbers: true }) }, /Width is too small/);
  says({ ...rule, margin: 90, front: edgeOf('in') }, /End Margin/);
  says({ ...rule, power: 0, front: edgeOf('in') }, /Laser Power/);
  says({ ...rule, edge: 'cut', cutFeed: 0, front: edgeOf('in') }, /Cut Out needs/);
  says({ ...rule, length: 3000, front: edgeOf('in', { finest: 6 }) }, /too many ticks/);
  // A title alone is a ruler too.
  assert.ok(R.ruler({ ...rule, title: 'Shop' }, font).groups[0].lines.length > 3);
});

test('an outline font is filled: a line of fill crosses every number in its row', () => {
  const at = (fill) => R.ruler({ ...rule, fill, front: edgeOf('in', { finest: 0, numbers: true }) }, outline);
  const job = at(undefined), g = job.groups[0];
  assert.strictEqual(g.lines.length, 7, 'only the ticks are lines');
  assert.ok(g.shapes.length >= 7);
  const across = (sweep) => { const xs = sweep.flat().map((q) => q.x); return Math.max(...xs) - Math.min(...xs); };
  // Fill All Shapes at Once (the default): 0 to 6 are an inch apart, so a
  // line through all seven runs more than 6 inches (152.4 mm), less a number.
  assert.ok(g.fill.some((sweep) => across(sweep) > 150), 'a sweep runs 0 to 6');
  // Fill Shapes Individually: as before, no sweep runs from one number to the next.
  const each = at({ grouping: 'shape' }).groups[0];
  for (const sweep of each.fill) assert.ok(across(sweep) < 4, 'a sweep is one number wide');
  // Seven numbers 2.5 mm high, about 24 lines of 0.1 mm each, or one set of lines for them all.
  assert.ok(each.fill.length > 7 * 20 && g.fill.length < 30, each.fill.length + ' and ' + g.fill.length + ' sweeps');
  // The same is burned either way, near enough (each number's lines are
  // centred on it, all at once on the lot).
  const burnt = (gr) => gr.fill.flat().reduce((n, seg) => n + Math.hypot(seg[1].x - seg[0].x, seg[1].y - seg[0].y), 0);
  assert.ok(Math.abs(burnt(g) / burnt(each) - 1) < 0.05, burnt(g) + ' mm against ' + burnt(each));
  // The inch between numbers is crossed at rapid speed, on the line it runs along.
  const out = R.gcode(job, { imperial: false, beam: 0.1 });
  assert.ok(out.includes('(Fill: '));
  let y = null, inLine = 0;
  for (const m of out.matchAll(/^G0 X(-?[\d.]+) Y(-?[\d.]+)/gm)) { if (+m[2] === y) inLine++; y = +m[2]; }
  assert.ok(inLine >= 6 * 20, inLine + ' rapids across gaps');
  assert.ok(R.runSeconds(job) > 0);
  // On a machine that speeds up slowly, all at once is the quicker, and the
  // estimate says so: no stop at each end of a short line in every number.
  const slow = { x: 250, y: 250, rx: 6000, ry: 6000 };
  const fast = { ...rule, feed: 6000, front: edgeOf('in', { finest: 0, numbers: true }) };
  const together = R.runSeconds(R.ruler(fast, outline), undefined, slow);
  const apart = R.runSeconds(R.ruler({ ...fast, fill: { grouping: 'shape' } }, outline), { grouping: 'shape' }, slow);
  assert.ok(together < apart, together + ' s against ' + apart + ' s');
});

test('X0 Y0 where it is picked', () => {
  const job = R.ruler({ ...rule, origin: 'center', offsetX: 10, front: edgeOf('in') }, null);
  near(job.box.x0, -81.2 + 10); near(job.box.x1, 81.2 + 10); near(job.box.y0, -15); near(job.box.y1, 15);
  near(ticks(job)[0].x, -81.2 + 10 + 5);
});

// ----------------------------------- Grid -----------------------------------
const paper = { ...laser, type: 'single', width: 100, height: 60, spacing: 5, every: 2, majorPower: 400, dot: 0.4, numbers: 'off', sides: 'two', cap: 2.5, margin: 3, edge: 'none' };
const named = (job, name) => job.groups.filter((g) => g.name === name)[0];

test('a single grid: every line, there and back', () => {
  const job = R.grid(paper, null), lines = job.groups[0].lines;
  assert.strictEqual(job.groups.length, 1);
  assert.strictEqual(lines.length, 21 + 13);
  assert.deepStrictEqual([job.cols, job.rows, job.gridWidth, job.gridHeight], [20, 12, 100, 60]);
  assert.deepStrictEqual(job.box, { x0: 0, y0: 0, x1: 100, y1: 60 });
  // Each starts at the end the last one stopped at.
  for (let i = 1; i < 21; i++) near(lines[i][0].y, lines[i - 1][1].y);
  // It stops at the last whole square.
  const cut = R.grid({ ...paper, width: 103, height: 64 }, null);
  assert.deepStrictEqual([cut.cols, cut.rows, cut.gridWidth, cut.gridHeight], [20, 12, 100, 60]);
});

test('a double grid: every so many lines at their own power', () => {
  const job = R.grid({ ...paper, type: 'double' }, null);
  assert.deepStrictEqual(job.groups.map((g) => [g.name, g.power, g.lines.length]), [['Lines', 200, 10 + 6], ['Heavier lines', 400, 11 + 7]]);
  const xs = named(job, 'Heavier lines').lines.filter((l) => l[0].x === l[1].x).map((l) => l[0].x);
  assert.deepStrictEqual(xs, [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
  const g = R.gcode(job, { imperial: false, beam: 0.1 });
  assert.deepStrictEqual(code(g).filter((l) => /^M[345]\b/.test(l)).map((l) => l.split(' ;')[0]), ['M4 S200', 'M4 S400', 'M5']);
  assert.ok(g.includes('(QuickLaser: Grid)') && g.includes('(Heavier lines: S400 at F1500, 1 pass)'));
});

test('the papers as they are sold', () => {
  const by = Object.fromEntries(R.PAPERS.map((g) => [g.id, g]));
  for (const n of [4, 5, 8, 10]) { near(by[n].spacing * n, 25.4); assert.strictEqual(by[n].every, n); }
  assert.deepStrictEqual([by.mm1.spacing, by.mm1.every, by.mm5.spacing, by.mm5.every], [1, 10, 5, 2]);
  // 1 mm with the centimetre heavier, on 50 mm: 51 lines each way, 6 of them heavier.
  const job = R.grid({ ...paper, type: 'double', width: 50, height: 50, spacing: 1, every: 10 }, null);
  assert.deepStrictEqual(job.groups.map((g) => g.lines.length), [90, 12]);
});

test('an isometric grid: uprights, and 30 degrees each way, all inside it', () => {
  const job = R.grid({ ...paper, type: 'iso', spacing: 10 }, null), lines = job.groups[0].lines;
  near(job.gridWidth, 11 * 10 * Math.sqrt(3) / 2);
  assert.strictEqual(job.gridHeight, 60);
  const angles = new Set();
  for (const l of lines) {
    assert.strictEqual(l.length, 2);
    for (const q of l) assert.ok(q.x > -1e-6 && q.x < job.gridWidth + 1e-6 && q.y > -1e-6 && q.y < 60 + 1e-6);
    let a = Math.round(Math.atan2(l[1].y - l[0].y, l[1].x - l[0].x) * 180 / Math.PI);
    if (a < 0) a += 180;
    angles.add(a % 180);
  }
  assert.deepStrictEqual([...angles].sort((a, b) => a - b), [30, 90, 150]);
  // The slopes meet on the uprights: triangles with sides of the Spacing.
  const through = lines.filter((l) => Math.abs(l[0].x - l[1].x) > 1 && l.some((q) => Math.abs(q.x) < 1e-6));
  through.forEach((l) => { const q = l.filter((e) => Math.abs(e.x) < 1e-6)[0]; near(q.y / 10, Math.round(q.y / 10)); });
});

test('a dot grid: a short stroke where the lines would cross', () => {
  const job = R.grid({ ...paper, type: 'dots' }, null), dots = job.groups[0].lines;
  assert.strictEqual(job.groups[0].name, 'Dots');
  assert.strictEqual(dots.length, 21 * 13);
  dots.forEach((d) => { near(Math.abs(d[1].x - d[0].x), 0.4); near(d[0].y, d[1].y); });
  near((dots[0][0].x + dots[0][1].x) / 2, 0);
  // Row by row, there and back.
  near((dots[21][0].x + dots[21][1].x) / 2, 100);
  assert.throws(() => R.grid({ ...paper, type: 'dots', dot: 6 }, null), /Dot Size/);
});

test('numbers along the edges: counted or measured, and thinned to fit', () => {
  const lines = R.grid(paper, font).groups[0].lines.length;
  const two = R.grid({ ...paper, numbers: 'mm' }, font), four = R.grid({ ...paper, numbers: 'mm', sides: 'four' }, font);
  assert.strictEqual(two.groups[0].lines.length, lines);
  assert.deepStrictEqual(two.groups.map((g) => g.name), ['Lines', 'Numbers']);
  // Room for them in front and on the left, or all round.
  // X0 Y0 is the corner of the whole card, numbers and all.
  near(two.box.x0, 0); near(two.box.y0, 0);
  const size = (b) => [b.x1 - b.x0, b.y1 - b.y0];
  assert.ok(size(two.box)[0] > 103 && size(two.box)[1] > 63);
  assert.ok(size(four.box)[0] > size(two.box)[0] + 2 && size(four.box)[1] > size(two.box)[1] + 2);
  assert.ok(named(four, 'Numbers').lines.length > named(two, 'Numbers').lines.length * 1.8);
  // On a double grid they are burned with the heavier lines.
  assert.strictEqual(named(R.grid({ ...paper, type: 'double', numbers: 'count' }, font), 'Numbers').power, 400);
  assert.strictEqual(named(two, 'Numbers').power, 200);
  // 1 mm squares numbered each one would touch: fewer are written.
  const fine = R.grid({ ...paper, spacing: 1, every: 1, numbers: 'count' }, font), wide = R.grid({ ...paper, spacing: 1, every: 10, numbers: 'count' }, font);
  assert.ok(named(fine, 'Numbers').lines.length < named(wide, 'Numbers').lines.length * 3);
  // An isometric grid has none.
  assert.deepStrictEqual(R.grid({ ...paper, type: 'iso', numbers: 'mm' }, font).groups.map((g) => g.name), ['Lines']);
});

test('the card edge: a margin all round, cut last', () => {
  const bare = R.grid({ ...paper, numbers: 'mm' }, font), job = R.grid({ ...paper, numbers: 'mm', edge: 'cut' }, font);
  near(job.box.x1 - job.box.x0, bare.box.x1 - bare.box.x0 + 6);
  near(job.box.y1 - job.box.y0, bare.box.y1 - bare.box.y0 + 6);
  near(job.box.x0, 0); near(job.box.y0, 0);
  const xs = job.edge.path.map((q) => q.x), ys = job.edge.path.map((q) => q.y);
  near(Math.min(...xs), job.box.x0); near(Math.max(...xs), job.box.x1); near(Math.min(...ys), job.box.y0); near(Math.max(...ys), job.box.y1);
  const g = R.gcode(job, { imperial: false, beam: 0.1 });
  assert.deepStrictEqual(code(g).filter((l) => /^M[345]\b/.test(l)).map((l) => l.split(' ;')[0]), ['M4 S200', 'M4 S200', 'M3 S1000', 'M5']);
  assert.ok(code(g).indexOf('M30 ; Program end') === code(g).length - 1);
});

test('a grid that can not be made says why', () => {
  const says = (p, re) => assert.throws(() => R.grid(p, font), re);
  says({ ...paper, spacing: 0.1 }, /Spacing/);
  says({ ...paper, width: 2 }, /at least the Spacing/);
  says({ ...paper, type: 'double', every: 0 }, /Heavier Every/);
  says({ ...paper, type: 'double', majorPower: 0 }, /Heavier Power/);
  says({ ...paper, width: 2000, height: 2000, spacing: 0.5 }, /too many lines/);
  says({ ...paper, numbers: 'count', every: 0 }, /Number Every/);
  says({ ...paper, numbers: 'count', cap: 0.2 }, /Number Height/);
});

test('numbers on four sides: no line of fill crosses the grid from one column to the other', () => {
  const job = R.grid({ ...paper, numbers: 'count', sides: 'four', width: 200, height: 100, spacing: 10, every: 1 }, outline);
  const numbers = job.groups.find((g) => g.name === 'Numbers');
  assert.ok(numbers.fill.length > 50);
  // The numbers along the front and back share lines, 10 mm apart; those
  // up the sides are 200 mm apart, and don't.
  let along = 0;
  for (const sweep of numbers.fill) {
    for (let i = 1; i < sweep.length; i++) {
      const gap = Math.abs(sweep[i][0].x - sweep[i - 1][1].x);
      assert.ok(gap < 60, 'a line jumps ' + gap + ' mm');
      along++;
    }
  }
  assert.ok(along > 20, 'the front and back numbers share lines');
});

test('passes and the time it takes', () => {
  const once = R.grid(paper, null), twice = R.grid({ ...paper, passes: 2 }, null);
  // Twice the work, and the way back to the start between the passes.
  const ratio = R.runSeconds(twice) / R.runSeconds(once);
  assert.ok(ratio > 1.8 && ratio < 2.2, String(ratio));
  // 21 lines of 60 and 13 of 100 at 1500 mm a minute, and the way between them.
  assert.ok(R.runSeconds(once) > (21 * 60 + 13 * 100) / 1500 * 60);
  const g = R.gcode(twice, { imperial: false, beam: 0.1 });
  assert.ok(g.includes('(Pass 2 of 2)'));
  assert.strictEqual(code(g).filter((l) => /^G1 /.test(l)).length, 34 * 2);
});

test('Scale Name Spacing: how far a name is from the end and from the numbers', () => {
  // The name: what the ruler has with it and not without it. gap: from the
  // furthest in of the numbers to the nearest of the name, on its edge.
  const strokes = (job) => [].concat(...job.groups[0].lines.filter((l) => !(l.length === 2 && Math.abs(l[0].x - l[1].x) < 1e-9)));
  const key = (q) => q.x.toFixed(6) + ',' + q.y.toFixed(6);
  const nameBox = (side, more) => {
    const p = { ...rule, margin: 0, ...more };
    const rest = strokes(R.ruler({ ...p, [side]: edgeOf('arch-1/4', { numbers: true }) }, font)), had = new Set(rest.map(key));
    const pts = strokes(R.ruler({ ...p, [side]: edgeOf('arch-1/4', { numbers: true, name: true }) }, font)).filter((q) => !had.has(key(q)));
    const inFrom = (q) => (side === 'front' ? q.y : rule.width - q.y);
    return { x0: Math.min(...pts.map((q) => q.x)), gap: Math.min(...pts.map(inFrom)) - Math.max(...rest.map(inFrom)), n: pts.length };
  };
  for (const side of ['front', 'back']) {
    const before = nameBox(side, {}), tight = nameBox(side, { nameGap: 0 }), roomy = nameBox(side, { nameGap: 3 });
    assert.ok(before.n > 0 && tight.n > 0 && roomy.n > 0, side);
    // Without a Scale Name Spacing, as up to 0.14.1: 0.5 mm from the end.
    near(before.x0, 0.5, side);
    // 3 mm: 3 mm from the end and 3 mm from the numbers, as burned (the
    // strokes a beam, 0.1, further apart); 0 is 0.3 mm from the end and
    // touching the numbers.
    near(roomy.x0, 3, side);
    assert.ok(roomy.gap >= 3.1 - 1e-6 && roomy.gap < 3.2, side + ' ' + roomy.gap);
    near(tight.x0, 0.3, side);
    assert.ok(tight.gap >= 0.1 - 1e-6 && tight.gap < 0.2, side + ' ' + tight.gap);
  }
  // From the right, the same room from the right end.
  const right = R.ruler({ ...rule, margin: 0, nameGap: 3, front: edgeOf('arch-1/4', { from: 'right', name: true }) }, font);
  near(Math.max(...strokes(right).map((q) => q.x)), rule.length - 3, 'from the right');
  // More room takes more width: too much for the ruler says so.
  assert.throws(() => R.ruler({ ...rule, width: 12, nameGap: 6, front: edgeOf('arch-1/4', { numbers: true, name: true }) }, font), /Width is too small/);
  assert.throws(() => R.ruler({ ...rule, nameGap: -1, front: edgeOf('arch-1/4', { name: true }) }, font), /Scale Name Spacing is 0 or more/);
});

test('too narrow a ruler says what would overlap, and the narrowest Width that fits', () => {
  const p = { ...rule, title: 'TITLE', nameGap: 1, front: edgeOf('arch-1/4', { numbers: true, name: true }), back: edgeOf('arch-1/8', { numbers: true, name: true }) };
  let err;
  try { R.ruler({ ...p, width: 12 }, font); } catch (e) { err = e; }
  assert.ok(err, 'refused');
  assert.ok(err.fields.includes('Width'), String(err.fields));
  assert.match(err.message, /would overlap/);
  const m = /fits at ([\d.]+) mm \(([\d.]+) in\)/.exec(err.message);
  assert.ok(m, err.message);
  const mm = Number(m[1]), inch = Number(m[2]);
  // What it names is enough, and only just.
  assert.doesNotThrow(() => R.ruler({ ...p, width: mm }, font));
  assert.doesNotThrow(() => R.ruler({ ...p, width: inch * 25.4 }, font));
  assert.throws(() => R.ruler({ ...p, width: mm - 0.2 }, font), /Width is too small/);
  assert.ok(inch * 25.4 - mm < 0.26, inch + ' in for ' + mm + ' mm');
});

test('marks may touch but not overlap: a ruler fits narrower than its rows added up', () => {
  // The narrowest Width each takes, from what it says when too narrow.
  const narrowest = (p) => {
    try { R.ruler({ ...p, width: 3 }, font); return 3; } catch (e) { return Number(/fits at ([\d.]+) mm/.exec(e.message)[1]); }
  };
  const both = { ...rule, title: 'TITLE', front: edgeOf('arch-1/4', { numbers: true, name: true }), back: edgeOf('arch-1/8', { numbers: true, name: true, from: 'right' }) };
  // Up to 0.14.2 the rows were added up: ticks, numbers and name each side, and the title's row.
  const added = 2 * (rule.tick + rule.cap * 1.4 + rule.cap * 0.3 + rule.cap * 0.8) + rule.cap * 1.8;
  const w1 = narrowest({ ...both, nameGap: 1 });
  assert.ok(w1 < added - 2, w1 + ' against ' + added);
  // Moving the names in takes no more Width than the names are moved, and
  // only as they near the other edge's ticks and numbers: the title, in the
  // middle, sets it without them.
  const bare = narrowest({ ...both, front: { ...both.front, name: false }, back: { ...both.back, name: false } });
  const w0 = narrowest({ ...both, nameGap: 0 });
  assert.ok(bare <= w0, bare + ' ' + w0);
  for (const g of [0.5, 2, 4]) {
    const wg = narrowest({ ...both, nameGap: g });
    assert.ok(wg >= w0 && wg <= w0 + g + 0.1, g + ': ' + wg + ' from ' + w0);
  }
  // At the narrowest, nothing burned overlaps: each box of strokes, half a beam round.
  const job = R.ruler({ ...both, nameGap: 1, width: w1 }, font);
  assert.ok(job.groups[0].lines.length > 100);
  // Both names at the same end: moved far enough in, a name meets the other
  // edge's marks, and says so.
  const same = { ...both, title: '', back: { ...both.back, from: 'left' } };
  let err;
  try { R.ruler({ ...same, nameGap: 8, width: narrowest({ ...same, nameGap: 1 }) }, font); } catch (e) { err = e; }
  assert.ok(err, 'refused');
  assert.match(err.message, /the (front|back) scale name would overlap the (back|front) (scale name|ticks and numbers)|would overlap the (front|back) scale name/);
  assert.deepEqual(err.fields, ['Width', 'Scale Name Spacing']);
  assert.match(err.message, /Scale Name Spacing, Tick Length or Number Height smaller/);
});

test('the title has its own font, height and slant', () => {
  const p = { ...rule, title: 'TITLE', front: edgeOf('in', { numbers: true }) };
  // The title's strokes: what the ruler has with it and not without it.
  const key = (q) => q.x.toFixed(6) + ',' + q.y.toFixed(6);
  const titleOf = (more, face) => {
    const had = new Set([].concat(...R.ruler({ ...p, ...more, title: '' }, font).groups[0].lines).map(key));
    const job = R.ruler({ ...p, ...more }, font, face);
    return [].concat(...job.groups[0].lines, ...job.groups[0].shapes).filter((q) => !had.has(key(q)));
  };
  const span = (pts) => Math.max(...pts.map((q) => q.y)) - Math.min(...pts.map((q) => q.y));
  // Without a Title Height, 1.2 numbers' as before; with one, its own.
  const usual = span(titleOf({})), tall = span(titleOf({ titleCap: 6 }));
  assert.ok(Math.abs(tall / usual - 6 / (rule.cap * 1.2)) < 0.05, usual + ' ' + tall);
  // Its own font: an outline font fills it, the numbers staying single line.
  const job = R.ruler(p, font, { font: outline, fauxItalic: false });
  assert.ok(job.groups[0].shapes.length > 0, 'the title is filled');
  // Italic slants it: an I's top moves right of its foot, by about a fifth of its height.
  const lean = (face) => {
    const pts = titleOf({ title: 'I', titleCap: 5 }, face), lo = Math.min(...pts.map((q) => q.y)), hi = Math.max(...pts.map((q) => q.y));
    const at = (y) => pts.filter((q) => Math.abs(q.y - y) < 0.2).map((q) => q.x);
    return Math.min(...at(hi)) - Math.min(...at(lo));
  };
  assert.ok(Math.abs(lean({ font, fauxItalic: false })) < 0.2);
  assert.ok(lean({ font, fauxItalic: true }) > 0.7, String(lean({ font, fauxItalic: true })));
  // Too small says so, and a title in the way names its height.
  assert.throws(() => R.ruler({ ...p, titleCap: 0.5 }, font), /Title Height is at least/);
  let err;
  try { R.ruler({ ...p, back: edgeOf('cm', { numbers: true }), titleCap: 14 }, font); } catch (e) { err = e; }
  assert.ok(err && /the title/.test(err.message), err && err.message);
  assert.ok(err.fields.includes('Title Height') && err.fields.includes('Width'), String(err.fields));
});

test('the Ruler and Grid markup makers use only what they are given', () => {
  // first, rest and an edge's extra run with only h: an id made from the
  // tab's prefix p there broke the dialog as it opened.
  const src = fs.readFileSync(path.join(ROOT, 'quicklaser/ruler/ruler-tab.js'), 'utf8');
  const makers = [...src.matchAll(/(first|rest|extra): function\(h\) \{([\s\S]*?)\n {6}\},?\n/g)];
  assert.ok(makers.length >= 3, 'found ' + makers.length);
  for (const m of makers) assert.doesNotMatch(m[2], /[^.\w]p \+/, m[1]);
});
