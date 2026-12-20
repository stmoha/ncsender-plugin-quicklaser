// Speed units: in/min, in/s, mm/s or mm/min for every speed in the dialog,
// whatever the machine's units. The program's F stays its own units a minute.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('../quicklaser/build.cjs');
// The sums are ncsender-unit-switch's, as QuickLaser carries it (quicklaser/units/).
const S = require('../quicklaser/sync-unit-switch.cjs').load().speed;
const T = require('../quicklaser/text/text-core.cjs')();
const G = require('../quicklaser/grid/grid-core.cjs')(T);

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
// ncsender-unit-input as QuickCut carries it: what reads a typed speed.
const html = read('config.html');
const lib = html.slice(html.indexOf('// BEGIN ncsender-unit-input'), html.indexOf('// END ncsender-unit-input'));
const page = {};
vm.runInNewContext(lib + '\nwindow.NcUnitInput = NcUnitInput;', { window: page });
const parseUnitValue = page.NcUnitInput.parseUnitValue;

test('a tap goes in/min, in/s, mm/s, mm/min and round again', () => {
  assert.deepEqual(S.UNITS.map((u) => u.id), ['in/min', 'in/s', 'mm/s', 'mm/min']);
  assert.deepEqual(['in/min', 'in/s', 'mm/s', 'mm/min'].map((id) => S.next(id, false)), ['in/s', 'mm/s', 'mm/min', 'in/min']);
  // Nothing chosen yet: the machine's own, and the next one after it.
  assert.deepEqual([S.unitOf('', false).id, S.unitOf('', true).id, S.unitOf('furlongs', true).id], ['mm/min', 'in/min', 'in/min']);
  assert.deepEqual([S.next('', false), S.next('', true)], ['in/min', 'in/s']);
});

test('a speed kept in mm/min, as each unit shows it', () => {
  // 1000 mm/min: / 25.4 = 39.37 -> 39; / 1524 = 0.6562 -> 0.656; / 60 = 16.67 -> 16.7.
  assert.deepEqual(['in/min', 'in/s', 'mm/s', 'mm/min'].map((id) => S.shown(1000, id, false)), [39, 0.656, 16.7, 1000]);
  // 6000 mm/min is 100 mm/s; 150 mm/min is 2.5 mm/s; 127 mm/min is 5 in/min.
  assert.deepEqual([S.shown(6000, 'mm/s', true), S.shown(150, 'mm/s', false), S.shown(127, 'in/min', false)], [100, 2.5, 5]);
});

test('what is typed, in the program\'s units a minute', () => {
  // 20 mm/s: x 60 = 1200 mm/min; on an inch machine / 25.4 = 47.2441 in/min.
  assert.deepEqual([S.toProgram(20, 'mm/s', false), S.toProgram(20, 'mm/s', true)], [1200, 47.2441]);
  // 1 in/s: 60 in/min; on a metric machine x 25.4 = 1524 mm/min.
  assert.deepEqual([S.toProgram(1, 'in/s', true), S.toProgram(1, 'in/s', false)], [60, 1524]);
  // A number alone is in the unit shown.
  assert.equal(S.parse(parseUnitValue, '20', 'mm/s', false), 1200);
  assert.equal(S.parse(parseUnitValue, '20', 'mm/s', true), 47.2441);
  assert.equal(S.parse(parseUnitValue, '10+10', 'mm/s', false), 1200);
  // One with its unit is what it says, whatever is shown: 100 ipm = 2540 mm/min; 20 mm/s = 1200 mm/min.
  assert.equal(S.parse(parseUnitValue, '100ipm', 'mm/s', false), 2540);
  assert.equal(S.parse(parseUnitValue, '100ipm', 'mm/s', true), 100);
  assert.equal(S.parse(parseUnitValue, '20mm/s', 'in/min', false), 1200);
  assert.equal(S.parse(parseUnitValue, 'fast', 'mm/s', false), null);
  assert.deepEqual([S.bare(parseUnitValue, '20'), S.bare(parseUnitValue, '20mm/s'), S.bare(parseUnitValue, '')], [true, false, false]);
});

test('and back: the program\'s units a minute, in the unit shown', () => {
  // 1200 mm/min / 60 = 20 mm/s; 47.2441 in/min x 25.4 / 60 = 20.0000 mm/s.
  assert.equal(S.fromProgram(1200, 'mm/s', false), 20);
  assert.ok(Math.abs(S.fromProgram(47.2441, 'mm/s', true) - 20) < 1e-4);
  // A field's limits: 100000 mm/min is 1666.6667 mm/s; 0.1 in/min is 0.0423 mm/s.
  assert.deepEqual([S.limit(100000, 'mm/s', false), S.limit(0.1, 'mm/s', true)], [1666.6667, 0.0423]);
});

test('QuickCut\'s messages about a speed, in the unit shown', () => {
  // 6000 mm/min is 100 mm/s; 1 mm/min is 0.0167 -> 0.017 mm/s; 236.2 in/min x 25.4 / 60 = 99.99 -> 100 mm/s.
  assert.equal(S.words('Feed Rate is more than the machine’s max feed ($110/$111), 6000 mm/min', 'mm/s', false),
    'Feed Rate is more than the machine’s max feed ($110/$111), 100 mm/s');
  assert.equal(S.words('Feed Rate must be at least 1 mm/min', 'mm/s', false), 'Feed Rate must be at least 0.017 mm/s');
  assert.equal(S.words('Feed Rate is more than the machine’s max feed ($110/$111), 236.2 in/min', 'mm/s', true),
    'Feed Rate is more than the machine’s max feed ($110/$111), 100 mm/s');
  assert.equal(S.words('Feed Rate must be a number', 'mm/s', false), 'Feed Rate must be a number');
  // The messages it rewrites are still QuickCut's.
  assert.ok(html.includes("unitKind === 'feed' ? ' ' + state.unitLabel + '/min'"));
  assert.ok(html.includes("return rules.label + ' is more than ' + limit[1] + ', ' + top + units;"));
});

test('the Test Grid\'s burned labels say speeds as the dialog shows them', () => {
  // The program's own units a minute, as before.
  assert.deepEqual([G.speedText(3000, {}), G.speedTitle({ imperial: false }), G.speedTitle({ imperial: true })], ['3000', 'Speed (mm/min)', 'Speed (in/min)']);
  // mm/s on a metric machine: 60 mm/min in one. 3000 -> 50; 500 -> 8.33.
  const mms = { speedLabel: 'mm/s', speedPer: 60, imperial: false };
  assert.deepEqual([G.speedText(3000, mms), G.speedText(500, mms), G.speedTitle(mms)], ['50', '8.33', 'Speed (mm/s)']);
  // mm/s on an inch machine: 60 / 25.4 in/min in one. 118.1 in/min -> 49.99 -> 50.
  assert.equal(G.speedText(118.1, { speedLabel: 'mm/s', speedPer: 60 / 25.4, imperial: true }), '50');
  // The program is the same, whatever the labels say.
  const font = T.strokeFont(fs.readFileSync(path.join(ROOT, 'quicklaser', 'fonts', 'EMSReadability.svg'), 'utf8'));
  const p = { cols: 2, rows: 2, powerFrom: 100, powerTo: 900, feedFrom: 600, feedTo: 3000, size: 10, gap: 3, mode: 'cut', beam: 0.2, passes: 1,
    labels: false, labelPower: 200, labelFeed: 1000, title: '', imperial: false, origin: 'front-left', offsetX: 0, offsetY: 0, edge: 'none' };
  const out = { imperial: false, mode: 'cut', passes: 1, beam: 0.2, labelPower: 200, labelFeed: 1000 };
  assert.equal(G.gcode(G.plan({ ...p, ...mms }, font), out), G.gcode(G.plan(p, font), out));
  assert.match(G.gcode(G.plan({ ...p, ...mms }, font), out), /F3000/);
});

test('the built dialog has it before the rest of QuickLaser, and they ask it', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'quicklaser-speed-'));
  try {
    const built = fs.readFileSync(path.join(build(out, { makeZip: false }).folder, 'config.html'), 'utf8');
    const at = (s) => { const i = built.indexOf(s); assert.ok(i >= 0, s); return i; };
    const order = [at('var NcUnitSwitch = (function () {'), at('var qlSpeed = (function() {'), at('var qlSpindle = (function() {'), at('var qlFill = (function() {'),
      at('var qlMaterial = (function() {'), at('var qlGrid = '), at('\n  init();\n})();\n')];
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.ok(built.includes('.qc-wrapper button.nc-unit-switch {'));
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
  // Nothing of QuickLaser's writes a speed's unit itself.
  for (const f of ['quicklaser/grid/grid-tab.js', 'quicklaser/material/material-card.js', 'quicklaser/text/text-tab.js']) {
    const js = read(f).replace(/\/\/.*$/gm, '');
    assert.ok(js.includes('qlSpeed.'), f);
    assert.ok(!/\/min/.test(js), f + ' says a speed\'s unit itself');
  }
});

test('what it stands in for of QuickCut is still there', () => {
  const js = read('quicklaser/speed/speed-units.js');
  for (const name of ['validateField', 'feedToDisplay', 'normalizeUnitField', 'stepOf', 'applyLaserMode', 'updateToolSummary', 'hydrateSavedSettings',
    'writeFeed', 'feedMm', 'recheckField', 'refreshSteppers', 'scheduleRunNote', 'persistSettings', 'noteHandEdit', 'displayToMm']) {
    assert.ok(js.includes(name), 'no longer uses ' + name + ': take it out of this list');
    assert.match(html, new RegExp('\\n  function ' + name + '\\('), name);
  }
  // Read through names this can stand in for.
  assert.match(html, /\n  var parseUnitValue = NcUnitInput\.parseUnitValue;\n/);
  assert.match(html, /\n  var numOf = function\(id, def\) \{\n/);
  assert.match(html, /\n  var num = function\(id, def\) \{[\s\S]{0,300}return numOf\(id, def\);/);
  assert.ok(html.includes("? parseUnitValue(el.value, state.isImperial, el.getAttribute('data-unit'))"));
  assert.ok(html.includes("var n = unitKind ? parseUnitValue(value, state.isImperial, unitKind) : parseFloat(value);"));
  // What writeFeed and feedMm keep on a box, which the exact speed is read from.
  assert.ok(html.includes("el.setAttribute('data-mm', String(mm));") && html.includes("el.setAttribute('data-shown', el.value);"));
  // QuickCut's label and summary, which are written over.
  assert.ok(html.includes("if (feedLabel) feedLabel.textContent = 'Feed Rate (' + state.unitLabel + '/min)';"));
  assert.ok(html.includes("'</b> ' + u + '/min', '<b>' + esc($('qc-laser-passes').value)"));
  assert.match(html, /\n  var toolSummary = null;\n/);
});
