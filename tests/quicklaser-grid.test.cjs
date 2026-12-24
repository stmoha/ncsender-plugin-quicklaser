// The Test Grid: squares at stepped powers and speeds.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const T = require('../quicklaser/text/text-core.cjs')();
const G = require('../quicklaser/grid/grid-core.cjs')(T);
const font = T.strokeFont(fs.readFileSync(path.join(__dirname, '..', 'quicklaser', 'fonts', 'EMSReadability.svg'), 'utf8'));

const base = { cols: 3, rows: 2, powerFrom: 100, powerTo: 900, feedFrom: 500, feedTo: 3000, size: 10, gap: 3, mode: 'engrave',
  beam: 0.2, passes: 1, labels: true, labelPower: 200, labelFeed: 1000, title: '', imperial: false, origin: 'front-left', offsetX: 0, offsetY: 0 };
const out = { imperial: false, mode: 'engrave', passes: 1, beam: 0.2, labelPower: 200, labelFeed: 1000 };
const code = (g) => g.split('\n').filter((l) => l && !l.startsWith('('));

test('the card edge: etched or cut out, with its own settings, after everything else', () => {
  const p = { ...base, margin: 3, etchPower: 150, etchFeed: 1500, cutPower: 950, cutFeed: 250, cutPasses: 3 };
  const bare = G.plan({ ...p, edge: 'none' }, font);
  assert.strictEqual(bare.edge, null);
  const size = (b) => [b.x1 - b.x0, b.y1 - b.y0];
  const modes = { 'engrave etch': ['M4 S0', 'M5'], 'engrave cut': ['M4 S0', 'M3 S0', 'M5'],
    'cut etch': ['M4 S0', 'M3 S0', 'M4 S0', 'M5'], 'cut cut': ['M4 S0', 'M3 S0', 'M5'] };
  for (const [both, expected] of Object.entries(modes)) {
    const [mode, edge] = both.split(' ');
    const job = G.plan({ ...p, mode, edge }, font), b = job.box;
    // The labels differ with the mode: compared with the same one, edgeless.
    const plain = G.plan({ ...p, mode, edge: 'none' }, font);
    // A margin all round, and the whole card at X0 Y0.
    size(b).forEach((n, i) => assert.ok(Math.abs(n - size(plain.box)[i] - 6) < 1e-9, both));
    assert.ok(Math.abs(b.x0) < 1e-9 && Math.abs(b.y0) < 1e-9);
    assert.deepStrictEqual(job.edge.path[0], job.edge.path[4]);
    const g = G.gcode(job, { ...out, mode }), lines = code(g);
    assert.deepStrictEqual(lines.filter((l) => /^M[345]\b/.test(l)).map((l) => l.split(' ;')[0]), expected, both);
    const tail = g.slice(g.indexOf(edge === 'cut' ? '(Cut the card out: S950, F250)' : '(Etch the card edge: S150, F1500)'));
    assert.strictEqual(tail.match(/^G0 /gm).length, edge === 'cut' ? 3 : 1, 'its own passes, not the squares\'');
    assert.match(tail, edge === 'cut' ? /F250 S950/ : /F1500 S150/);
    assert.ok(!tail.includes('(Square ') && !/NaN|undefined/.test(g));
    assert.ok(G.runSeconds(job, p) > G.runSeconds(plain, p));
  }
  assert.match(G.gcode(G.plan({ ...p, edge: 'cut' }, font), out), /\(Card edge: cut out, 3 passes, S950 at F250\)/);
  // Only the one picked has to be filled in.
  assert.strictEqual(G.check({ ...p, edge: 'etch', cutPower: 0 }), null);
  assert.match(G.check({ ...p, edge: 'cut', cutPower: 0 }), /Cut Out needs/);
  assert.match(G.check({ ...p, edge: 'etch', margin: -1 }), /Margin/);
  assert.strictEqual(G.check({ ...p, edge: 'none', margin: -1, cutPower: 0, etchFeed: 0 }), null);
});

test('power rises to the right and speed falls towards the back', () => {
  const job = G.plan(base, font);
  assert.strictEqual(job.cells.length, 6);
  const front = job.cells.filter((c) => c.row === 0), back = job.cells.filter((c) => c.row === 1);
  assert.deepStrictEqual(front.map((c) => c.power), [100, 500, 900]);
  assert.deepStrictEqual(front.map((c) => c.feed), [3000, 3000, 3000]);
  assert.deepStrictEqual(back.map((c) => c.feed), [500, 500, 500]);
  assert.ok(back[0].y > front[0].y && front[1].x > front[0].x);
  assert.ok(Math.abs(front[1].x - front[0].x - 13) < 1e-9);
  // Given the other way round, it comes out the same.
  const other = G.plan({ ...base, powerFrom: 900, powerTo: 100, feedFrom: 3000, feedTo: 500 }, font);
  assert.deepStrictEqual(other.cells.map((c) => [c.power, c.feed]), job.cells.map((c) => [c.power, c.feed]));
});

test('speed on X: the same squares turned, the gentlest still front left', () => {
  const job = G.plan({ ...base, swap: true }, font), plain = G.plan(base, font);
  const line = (key, n) => job.cells.filter((c) => c[key] === n);
  // 3 powers and 2 speeds: 2 columns of speeds, 3 rows of powers.
  assert.deepStrictEqual(line('row', 0).map((c) => [c.power, c.feed]), [[100, 3000], [100, 500]]);
  assert.deepStrictEqual(line('col', 0).map((c) => [c.power, c.feed]), [[100, 3000], [500, 3000], [900, 3000]]);
  assert.ok(line('row', 0)[1].x > line('row', 0)[0].x && line('col', 0)[1].y > line('col', 0)[0].y);
  const all = (j) => j.cells.map((c) => c.power + '/' + c.feed).sort();
  assert.deepStrictEqual(all(job), all(plain));
  assert.ok(Math.abs(job.box.x0) < 1e-9 && Math.abs(job.box.y0) < 1e-9);
  const g = G.gcode(job, out);
  assert.ok(g.includes('(Speed across: 3000 to 500, mm/min)') && g.includes('(Power: S100 at the front to S900 at the back)'));
  job.cells.forEach((c, i) => assert.ok(g.includes(`(Square ${i + 1} of 6: S${c.power}, F${c.feed})`)));
});

test('one power at several speeds is a strip along Y, or along X with speed on X', () => {
  const strip = (swap) => G.plan({ ...base, cols: 1, rows: 5, swap, labels: false }, font);
  const size = (j) => [j.box.x1 - j.box.x0, j.box.y1 - j.box.y0].map((n) => +n.toFixed(6));
  assert.deepStrictEqual(size(strip(false)), [10, 62]);
  assert.deepStrictEqual(size(strip(true)), [62, 10]);
  for (const j of [strip(false), strip(true)]) assert.ok(j.cells.every((c) => c.power === 100));
});

test('the point picked of the whole block, labels and all, is at X0 Y0', () => {
  const job = G.plan(base, font);
  assert.ok(Math.abs(job.box.x0) < 1e-9 && Math.abs(job.box.y0) < 1e-9);
  assert.ok(job.cells[0].x > 0 && job.cells[0].y > 0, 'the speeds are left of the squares and the powers in front');
  const centred = G.plan({ ...base, origin: 'center', offsetX: 5, offsetY: -2 }, font).box;
  assert.ok(Math.abs((centred.x0 + centred.x1) / 2 - 5) < 1e-9);
  assert.ok(Math.abs((centred.y0 + centred.y1) / 2 + 2) < 1e-9);
  const bare = G.plan({ ...base, labels: false }, font);
  assert.strictEqual(bare.labels.length, 0);
  assert.ok(Math.abs(bare.box.x1 - 36) < 1e-9 && Math.abs(bare.box.y1 - 23) < 1e-9);
});

test('fills stay inside their squares and cuts follow the edge', () => {
  for (const c of G.plan(base, font).cells) {
    for (const q of c.sweeps.flat(2)) {
      assert.ok(q.x >= c.x + 0.1 - 1e-6 && q.x <= c.x + 10 - 0.1 + 1e-6);
      assert.ok(q.y >= c.y - 1e-6 && q.y <= c.y + 10 + 1e-6);
    }
    assert.ok(c.sweeps.length >= 49);
  }
  for (const c of G.plan({ ...base, mode: 'cut' }, font).cells) {
    assert.strictEqual(c.sweeps.length, 0);
    assert.strictEqual(c.paths.length, 1);
    assert.strictEqual(c.paths[0].length, 5);
    assert.deepStrictEqual(c.paths[0][0], c.paths[0][4]);
  }
});

test('the program: no Z, dark rapids, and every square at its own speed and power', () => {
  const job = G.plan(base, font), g = G.gcode(job, out), lines = code(g);
  assert.ok(!lines.some((l) => /^G[0-3] .*Z/.test(l)));
  assert.ok(lines.includes('G21 ; Metric units'));
  lines.forEach((l, i) => {
    if (!l.startsWith('G0 ')) return;
    assert.match(l, / S0$/);
    assert.match(lines[i + 1], /^G1 X\S+ Y\S+ F\d+ S\d+$/);
  });
  const all = g.split('\n');
  job.cells.forEach((c, i) => {
    const at = all.indexOf(`(Square ${i + 1} of 6: S${c.power}, F${c.feed})`);
    assert.ok(at > 0);
    // A dark run-up to speed, then the burn.
    assert.match(all[at + 2], new RegExp(`F${c.feed} S0$`));
    assert.match(all[at + 3], new RegExp(`^G1 X\\S+ Y\\S+ S${c.power}$`));
  });
  assert.ok(g.indexOf('(Labels: S200 at F1000)') < g.indexOf('(Square 1 of 6'), 'labels burn first');
  assert.deepStrictEqual(lines.filter((l) => /^M[345]\b/.test(l)).map((l) => l.split(' ;')[0]), ['M4 S0', 'M5']);
  assert.ok(!/NaN|undefined|Infinity/.test(g));
});

test('cuts use M3 and repeat by Passes; labels stay at M4 and once', () => {
  const job = G.plan({ ...base, mode: 'cut', passes: 3 }, font);
  const g = G.gcode(job, { ...out, mode: 'cut', passes: 3, mistM7: true, liftLine: 'G53 G0 Z-5.000 ; Lift to safe Z' });
  const lines = code(g);
  assert.deepStrictEqual(lines.filter((l) => /^M[345]\b/.test(l)).map((l) => l.split(' ;')[0]), ['M4 S0', 'M3 S0', 'M5']);
  const first = g.slice(g.indexOf('(Square 1 of 6'), g.indexOf('(Square 2 of 6'));
  assert.strictEqual(first.match(/^G0 /gm).length, 3);
  assert.deepStrictEqual(lines.slice(-4), ['M5 ; Laser off', 'M9 ; Coolant off', 'G53 G0 Z-5.000 ; Lift to safe Z', 'M30 ; Program end']);
});

test('inches are written as inches', () => {
  const job = G.plan({ ...base, imperial: true, feedFrom: 20, feedTo: 120, size: 9.525, gap: 3.175, title: 'Birch ply' }, font);
  const g = G.gcode(job, { ...out, imperial: true, labelFeed: 40 });
  assert.ok(g.includes('G20 ; Imperial units'));
  assert.ok(g.includes('(Speed: 120 at the front to 20 at the back, inch/min)'));
  assert.ok(job.labels.length > 0 && !job.missing.length);
});

test('what cannot be made says why', () => {
  for (const [change, says] of [[{ cols: 0 }, /whole numbers/], [{ rows: 2.5 }, /whole numbers/], [{ cols: 13 }, /whole numbers/],
    [{ powerFrom: 0 }, /Power/], [{ feedTo: 0 }, /Speed/], [{ size: 0.5 }, /Square Size/], [{ gap: -1 }, /Gap/],
    [{ labelPower: 0 }, /labels/], [{ size: 60, fill: { lpi: 1270 } }, /too many lines/]]) {
    assert.throws(() => G.plan({ ...base, ...change }, font), says, JSON.stringify(change));
  }
});

test('one row or column takes the first value', () => {
  const job = G.plan({ ...base, cols: 1, rows: 1 }, font);
  assert.deepStrictEqual([job.cells.length, job.cells[0].power, job.cells[0].feed], [1, 100, 500]);
});

test('time goes up with passes', () => {
  const job = G.plan(base, font);
  assert.ok(G.runSeconds(job, { ...base, passes: 2 }) > G.runSeconds(job, base) * 1.5);
});
