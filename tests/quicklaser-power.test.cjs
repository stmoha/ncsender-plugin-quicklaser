// Power as a percent of the laser's full power, everywhere in the dialog.
// What S that is, is said in one place; the program's S is unchanged.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build } = require('../quicklaser/build.cjs');
const P = require('../quicklaser/power/power-core.cjs')();
const T = require('../quicklaser/text/text-core.cjs')();
const G = require('../quicklaser/grid/grid-core.cjs')(T);

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

test('a percent of the laser\'s max S, and back', () => {
  // Max S 1000: 35% is S350, S230 is 23%.
  assert.deepEqual([P.sOf(35, 1000), P.percent(230, 1000), P.text(230, 1000)], [350, 23, '23%']);
  // Max S 255: 34% is 86.7 -> S87, and S87 is 34.1%; 23.5% is 59.9 -> S60.
  assert.deepEqual([P.sOf(34, 255), P.percent(87, 255), P.sOf(23.5, 255)], [87, 34.1, 60]);
  // Never S0 for more than nothing (0.01% of 255 is 0.03), which leaves the laser off; 0% is S0.
  assert.deepEqual([P.sOf(0.01, 255), P.sOf(0, 1000), P.sOf(100, 1000), P.sOf(120, 1000)], [1, 0, 1000, 1200]);
  // A machine that didn't say: the usual S1000.
  assert.deepEqual([P.full(0), P.full(undefined), P.full(255), P.sOf(50, 0), P.percent(500, 0)], [1000, 1000, 255, 500, 50]);
});

test('what 100% is, said in one place', () => {
  assert.equal(P.says({ maxS: 1000, setting: '$730' }), '100% is S1000, the laser’s max S ($730).');
  assert.equal(P.says({ maxS: 255, setting: '$30' }), '100% is S255, the laser’s max S ($30).');
  for (const unknown of [null, { maxS: 0, setting: '' }]) assert.equal(P.says(unknown), '100% is taken as S1000: the machine didn’t give the laser’s max S.');
  // Only the Laser card's line says an S: no other part of QuickLaser's screens does.
  for (const f of ['quicklaser/grid/grid-tab.js', 'quicklaser/material/material-card.js', 'quicklaser/text/text-tab.js', 'quicklaser/fill/fill-card.js']) {
    const js = read(f).replace(/\/\/.*$/gm, '');
    assert.ok(!/\(S\)|'S' \+|>S'|\bS1000\b|max S/.test(js), f + ' shows a power as S');
  }
});

test('a percent that can\'t be used', () => {
  assert.deepEqual(['35', '100', '0.5'].map((v) => P.problem(v, 'Laser Power')), ['', '', '']);
  assert.equal(P.problem('', 'Laser Power'), 'Laser Power must be a number');
  assert.equal(P.problem('lots', 'Laser Power'), 'Laser Power must be a number');
  assert.equal(P.problem('0', 'Laser Power'), 'Laser Power must be more than 0%');
  assert.equal(P.problem('120', 'Laser Power'), 'Laser Power is more than 100%');
});

test('the Test Grid\'s burned labels say powers in percent', () => {
  // S100 to S1000 of a max S 1000 are 10 to 100; S87 of 255 is 34.1.
  assert.deepEqual([G.powerText(100, { powerMax: 1000 }), G.powerText(325, { powerMax: 1000 }), G.powerText(87, { powerMax: 255 }), G.powerTitle({ powerMax: 1000 })],
    ['10', '32.5', '34.1', 'Power (%)']);
  // Without a max S given: the S, as before.
  assert.deepEqual([G.powerText(100, {}), G.powerTitle({})], ['100', 'Power (S)']);
  // The program is the same, whatever the labels say.
  const font = T.strokeFont(fs.readFileSync(path.join(ROOT, 'quicklaser', 'fonts', 'EMSReadability.svg'), 'utf8'));
  const p = { cols: 2, rows: 2, powerFrom: 100, powerTo: 900, feedFrom: 600, feedTo: 3000, size: 10, gap: 3, mode: 'cut', beam: 0.2, passes: 1,
    labels: false, labelPower: 200, labelFeed: 1000, title: '', imperial: false, origin: 'front-left', offsetX: 0, offsetY: 0, edge: 'none' };
  const out = { imperial: false, mode: 'cut', passes: 1, beam: 0.2, labelPower: 200, labelFeed: 1000 };
  assert.equal(G.gcode(G.plan({ ...p, powerMax: 1000 }, font), out), G.gcode(G.plan(p, font), out));
  assert.match(G.gcode(G.plan({ ...p, powerMax: 1000 }, font), out), /S900/);
  // With labels, the percent ones are burned: other strokes than the S ones.
  const withS = G.plan({ ...p, labels: true }, font), withPct = G.plan({ ...p, labels: true, powerMax: 1000 }, font);
  assert.notDeepEqual(withPct.labels, withS.labels);
});

test('the built dialog has it after the laser\'s spindle, and the others ask it', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'quicklaser-power-'));
  try {
    const built = fs.readFileSync(path.join(build(out, { makeZip: false }).folder, 'config.html'), 'utf8');
    const at = (s) => { const i = built.indexOf(s); assert.ok(i >= 0, s); return i; };
    const order = [at('var qlSpindle = (function() {'), at('function makeQuickLaserPower() {'), at('var qlPower = (function() {'), at('var qlFill = (function() {'),
      at('var qlMaterial = (function() {'), at('var qlGrid = '), at('\n  init();\n})();\n')];
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.ok(built.includes('.qc-wrapper .ql-power-s { display: none !important; }'));
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
  for (const f of ['quicklaser/grid/grid-tab.js', 'quicklaser/material/material-card.js']) assert.ok(read(f).includes('qlPower.'), f);
  // Every power box of the Test Grid is a percent box.
  const grid = read('quicklaser/grid/grid-tab.js');
  for (const id of ['pfrom', 'pto', 'lpower', 'epower', 'cpower']) assert.match(grid, new RegExp("number\\('" + id + "', '[A-Za-z ]+ \\(%\\)', 'data-power "), id);
});

test('what it stands in for of QuickCut is still there', () => {
  const html = read('config.html'), js = read('quicklaser/power/power-percent.js');
  for (const name of ['validationRules', 'validateField', 'stepOf', 'updateToolSummary', 'hydrateSavedSettings', 'recheckField', 'refreshSteppers']) {
    assert.ok(js.includes(name), 'no longer uses ' + name + ': take it out of this list');
    assert.match(html, new RegExp('\\n  function ' + name + '\\('), name);
  }
  // QuickCut's box, which stays the S the program is made from.
  assert.match(html, /<div class="qc-field">\s*<label for="qc-laser-power">Laser Power \(S\)<\/label>\s*<input class="qc-input" type="number" id="qc-laser-power"/);
  assert.ok(html.includes("p.feedRate = p.plungeFeedRate = num('qc-laser-feed', 0);") && html.includes("p.spindleRpm = num('qc-laser-power', 0);"));
  // A field out of sight isn't checked by QuickCut: the percent box is, in its place.
  assert.ok(html.includes('if (!el || el.disabled || el.offsetParent === null) continue;'));
  // The summary's words, which are written over.
  assert.ok(html.includes("var lp = ['Laser <b>S' + esc($('qc-laser-power').value) + '</b>'"));
});
