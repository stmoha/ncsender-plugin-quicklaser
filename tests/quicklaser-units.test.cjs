// Length units: inches or mm for the lengths of each of QuickLaser's own
// tabs, whatever the machine's units. And ncsender-unit-switch, the library
// the unit buttons come from, as QuickLaser carries it.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('../quicklaser/build.cjs');
const sync = require('../quicklaser/sync-unit-switch.cjs');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const html = read('config.html');
const TABS = ['quicklaser/text/text-tab.js', 'quicklaser/art/art-tab.js', 'quicklaser/grid/grid-tab.js', 'quicklaser/ruler/ruler-tab.js'];

test('the copy of ncsender-unit-switch is the library\'s build', (t) => {
  const pasted = read('quicklaser/units/unit-switch.global.js');
  assert.ok(pasted.startsWith(sync.HEAD));
  if (!fs.existsSync(path.join(sync.DEFAULT_LIB, 'dist', 'unit-switch.global.js'))) return t.skip('no ../ncsender-unit-switch here');
  const made = sync.copyOf(sync.DEFAULT_LIB);
  assert.equal(pasted.split('\n').slice(1).join('\n'), made.code, 'run node quicklaser/sync-unit-switch.cjs');
  assert.ok(pasted.startsWith(sync.HEAD + made.version), 'the copy says it is ' + made.version);
});

// length-units.js, run against QuickCut's own readers (cut from config.html)
// and a page of a few boxes.
function page(imperial, config) {
  const cut = (re) => { const m = re.exec(html); assert.ok(m, String(re)); return m[0]; };
  const boxes = {}, on = {}, saved = [], told = [], checked = [];
  // A box: what is written into it is text, as an input's value is.
  const box = (id, value, unit) => {
    let text = String(value);
    const attrs = { 'data-unit': unit === undefined ? 'length' : unit };
    return (boxes[id] = { id, sent: [], get value() { return text; }, set value(v) { text = String(v); },
      getAttribute: (a) => (a in attrs ? attrs[a] : null), setAttribute(a, v) { attrs[a] = String(v); }, hasAttribute: (a) => a in attrs,
      dispatchEvent(e) { this.sent.push(e.type); } });
  };
  const ctx = {
    state: { isImperial: imperial }, initialConfig: config || {},
    Event: function(type) { this.type = type; },
    HELP_SHARED: { tool: { notes: ['a', 'b', 'c', 'd'] } },
    ROOT: {
      addEventListener(type, fn) { (on[type] = on[type] || []).push(fn); },
      querySelector: () => null,   // no labels here: the buttons are the library's, tried in its own tests
      querySelectorAll: (sel) => (sel === 'input[data-unit="length"]' ? Object.values(boxes).filter((b) => b.getAttribute('data-unit') === 'length') : [])
    },
    $: (id) => boxes[id],
    refreshSteppers() {},
    recheckField(id) { checked.push(id); },
    roundDisplay: (v) => parseFloat(v.toFixed(ctx.state.isImperial ? 4 : 3)),
    mmToDisplay: (mm) => (ctx.state.isImperial ? mm / 25.4 : mm),
    // QuickCut's, shortened: its own is tried in the library's tests (toMm).
    displayToMm: (v) => (ctx.state.isImperial ? parseFloat((v * 25.4).toFixed(2)) : v),
    // QuickCut's: Beam Width is written from what was saved, in the machine's units.
    hydrateSavedSettings(loaded) { if (loaded && loaded.beam != null) boxes['qc-laser-beam'].value = loaded.beam; },
    // QuickCut's: Beam Width's limits, in the machine's units.
    validateField(id, value) {
      if (id !== 'qc-laser-beam') return null;
      const n = Number(value), lim = ctx.state.isImperial ? [0.0004, 0.2, 'in'] : [0.01, 5, 'mm'];
      return isNaN(n) ? 'Beam Width must be a number' : n < lim[0] ? 'Beam Width must be at least ' + lim[0] + ' ' + lim[2] : n > lim[1] ? 'Beam Width must be at most ' + lim[1] + ' ' + lim[2] : null;
    },
    // As QuickCut's: what is saved is kept on initialConfig.
    persistSettings(patch) { Object.assign(ctx.initialConfig, patch); saved.push(JSON.parse(JSON.stringify(patch))); },
    // QuickCut's, for a length: a sixteenth of an inch, or a millimetre, by what it is asked for;
    // Beam Width's limits are its rules', which are in the machine's units.
    stepOf: (el, imp) => (el.id === 'qc-laser-beam' ? { step: imp ? 0.0625 : 1, min: ctx.state.isImperial ? 0.0004 : 0.01, max: ctx.state.isImperial ? 0.2 : 5 } : { step: imp ? 0.0625 : 1 })
  };
  vm.createContext(ctx);
  vm.runInContext(html.slice(html.indexOf('// BEGIN ncsender-unit-input'), html.indexOf('// END ncsender-unit-input')) + '\n' +
    cut(/\n  var parseUnitValue = NcUnitInput\.parseUnitValue;\n/) + cut(/\n  var numOf = function\(id, def\) \{[\s\S]*?\n  \};\n/) +
    cut(/\n  function normalizeUnitField\(el\) \{[\s\S]*?\n  \}\n/) +
    read('quicklaser/units/unit-switch.global.js') + read('quicklaser/units/length-units.js'), ctx);
  ctx.qlLength.onChange((tab) => told.push(tab));
  // A tap on the unit button of a tab.
  const tap = (tab) => on.click.forEach((fn) => fn({ preventDefault() {},
    target: { closest: () => ({ disabled: false, getAttribute: (a) => ({ 'data-kind': 'length', 'data-scope': tab })[a] }) } }));
  return { ctx, box, boxes, saved, told, checked, tap, L: ctx.qlLength };
}

test('a tab\'s lengths are in the machine\'s units until another is picked', () => {
  const p = page(true);
  p.box('qlr-length', '6');
  assert.deepEqual(['text', 'art', 'grid', 'ruler', 'graph'].map((t) => p.L.id(t)), ['in', 'in', 'in', 'in', 'in']);
  // 6 in is 152.4 mm.
  assert.equal(p.L.mm('qlr-length'), 152.4);
  assert.equal(p.L.shown('ruler', 152.4), 6);
  assert.deepEqual(['text', 'ruler'].map((t) => page(false).L.id(t)), ['mm', 'mm']);
  // A tab's boxes are told by the start of their ids; the laser's own lengths are named; a shape's are no set's.
  assert.deepEqual(['qlt-offx', 'qla-width', 'qlg-size', 'qlr-length', 'qlp-spacing', 'qc-laser-beam', 'ql-fill-interval', 'ql-mat-thickness', 'qc-rect-width', 'qc-bit'].map(p.L.tabOf),
    ['text', 'art', 'grid', 'ruler', 'graph', 'laser', 'laser', 'laser', '', '']);
});

test('a tap changes that tab only: a metric ruler on a machine in inches', () => {
  const p = page(true);
  p.box('qlr-length', '6'); p.box('qlr-width', '1.5'); p.box('qlr-end', ''); p.box('qlr-efeed', '40', 'feed');
  p.box('qlt-offx', '1'); p.box('qc-laser-beam', '0.004');
  p.tap('ruler');
  assert.equal(p.L.id('ruler'), 'mm');
  assert.deepEqual(p.saved, [{ lengthUnits: { ruler: 'mm' } }]);
  assert.deepEqual(p.told, ['ruler']);
  // 6 in -> 152.4 mm, 1.5 in -> 38.1 mm; a blank stays blank, a speed is no length.
  assert.deepEqual(['qlr-length', 'qlr-width', 'qlr-end', 'qlr-efeed'].map((id) => p.boxes[id].value), ['152.4', '38.1', '', '40']);
  // The other tabs and QuickCut's own boxes are as they were, read in inches.
  assert.equal(p.L.id('text'), 'in');
  assert.equal(p.boxes['qlt-offx'].value, '1');
  assert.equal(p.L.mm('qlt-offx'), 25.4);
  assert.equal(p.ctx.numOf('qc-laser-beam', 0), 0.004);
  assert.equal(p.boxes['qc-laser-beam'].value, '0.004');
  // Typed now, a bare number is mm: 300 is 300 mm. With its unit it is what it says: 12 in is 304.8 mm.
  p.boxes['qlr-length'].value = '300';
  assert.equal(p.L.mm('qlr-length'), 300);
  assert.equal(p.ctx.numOf('qlr-length', 0), 300);
  p.boxes['qlr-length'].value = '12in';
  assert.equal(p.L.mm('qlr-length'), 304.8);
  // Leaving the box writes it as a number in the tab's unit.
  p.ctx.normalizeUnitField(p.boxes['qlr-length']);
  assert.equal(p.boxes['qlr-length'].value, '304.8');
  assert.deepEqual(p.boxes['qlr-length'].sent, ['input']);
  // - and + move by a millimetre there, a sixteenth of an inch elsewhere.
  assert.equal(p.ctx.stepOf(p.boxes['qlr-length'], true).step, 1);
  assert.equal(p.ctx.stepOf(p.boxes['qlt-offx'], true).step, 0.0625);
  assert.equal(p.ctx.stepOf(p.boxes['qc-laser-beam'], true).step, 0.0625);
  // mm into a box.
  p.L.put('qlr-width', 25);
  assert.equal(p.boxes['qlr-width'].value, '25');
  assert.equal(p.L.text('ruler', 304.8), '304.8');
  assert.equal(p.L.unit('ruler'), ' mm');
  assert.equal(p.L.text('text', 304.8), '12.000');
});

test('a second tap goes back, and the tab follows the machine again', () => {
  const p = page(true);
  p.box('qlr-length', '6');
  p.tap('ruler');
  p.boxes['qlr-length'].value = '150';
  p.tap('ruler');
  assert.equal(p.L.id('ruler'), 'in');
  // 150 mm is 5.9055 in, and is still 150 mm when read back.
  assert.equal(p.boxes['qlr-length'].value, '5.9055');
  assert.equal(p.L.mm('qlr-length'), 150);
  // Nothing is kept for the machine's own unit: on a machine set to mm later, the tab is in mm.
  assert.deepEqual(p.saved[1], { lengthUnits: {} });
  p.ctx.state.isImperial = false;
  assert.equal(p.L.id('ruler'), 'mm');
});

test('a saved choice is used: inches on a machine in mm', () => {
  const p = page(false, { lengthUnits: { text: 'in' } });
  p.box('qlt-size', '0.5'); p.box('qlg-size', '10');
  assert.deepEqual([p.L.id('text'), p.L.inches('text'), p.L.id('grid')], ['in', true, 'mm']);
  // Half an inch is 12.7 mm; 6mm typed there is 6 mm, shown as 0.2362 in.
  assert.equal(p.L.mm('qlt-size'), 12.7);
  p.boxes['qlt-size'].value = '6mm';
  assert.equal(p.L.mm('qlt-size'), 6);
  p.ctx.normalizeUnitField(p.boxes['qlt-size']);
  assert.equal(p.boxes['qlt-size'].value, '0.2362');
  assert.equal(p.L.mm('qlt-size'), 6);
  assert.equal(p.L.mm('qlg-size'), 10);
  // A box that can't be read is 0, or what the caller gives.
  p.boxes['qlg-size'].value = 'wide';
  assert.deepEqual([p.L.mm('qlg-size'), p.L.mm('qlg-size', 3)], [0, 3]);
  // And is left as typed by a change of unit.
  p.tap('grid');
  assert.equal(p.boxes['qlg-size'].value, 'wide');
  // Help says so, after the note about speeds.
  assert.match(p.ctx.HELP_SHARED.tool.notes[3], /unit beside a length/);
  assert.equal(p.ctx.HELP_SHARED.tool.notes.length, 5);
});

test('the built dialog has it before QuickLaser\'s tabs, which ask it', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'quicklaser-units-'));
  try {
    const built = fs.readFileSync(path.join(build(out, { makeZip: false }).folder, 'config.html'), 'utf8');
    const at = (s) => { const i = built.indexOf(s); assert.ok(i >= 0, s); return i; };
    const order = [at('var NcUnitSwitch = (function () {'), at('var qlSpeed = (function() {'), at('var qlLength = (function() {'),
      at('var qlText = (function() {'), at('var qlGrid = '), at('var qlArt = '), at('var qlRuler = '), at('\n  init();\n})();\n')];
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.ok(built.includes('.qc-wrapper button.nc-unit-switch {'));
    assert.ok(!built.includes('ql-speed-unit'));
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
  for (const f of TABS) {
    const js = read(f).replace(/\/\/.*$/gm, '');
    assert.ok(js.includes('qlLength.'), f);
    // Its preview is drawn again when its unit changes.
    assert.ok(js.includes('qlLength.onChange('), f + ' does not follow a change of unit');
    // None of them turns its own boxes into mm, or mm into them, as the machine's units.
    assert.ok(!/displayToMm\((?:num|v)\('(?!qc-)/.test(js), f + ' reads a box of its own in the machine\'s units');
    assert.ok(!/roundDisplay\(mmToDisplay\(/.test(js), f + ' shows a length in the machine\'s units');
  }
  // Beam Width is read as QuickCut reads it: in the machine's units, whatever it shows.
  assert.ok(read('quicklaser/text/text-tab.js').includes("displayToMm(num('qc-laser-beam', 0))"));
  // The laser's own lengths ask it too.
  for (const f of ['quicklaser/fill/fill-card.js', 'quicklaser/material/material-card.js', 'quicklaser/fill/scan-offset.js']) {
    const js = read(f).replace(/\/\/.*$/gm, '');
    assert.ok(js.includes("qlLength.onChange(") && js.includes("'laser'"), f);
  }
});

test('what it stands in for of QuickCut is still there', () => {
  const js = read('quicklaser/units/length-units.js');
  for (const name of ['normalizeUnitField', 'stepOf', 'refreshSteppers', 'persistSettings', 'validateField', 'recheckField', 'hydrateSavedSettings', 'displayToMm', 'mmToDisplay', 'roundDisplay']) {
    assert.ok(js.includes(name), 'no longer uses ' + name + ': take it out of this list');
    assert.match(html, new RegExp('\\n  function ' + name + '\\('), name);
  }
  assert.match(html, /\n  var parseUnitValue = NcUnitInput\.parseUnitValue;\n/);
  assert.match(html, /\n  var numOf = function\(id, def\) \{\n/);
  // Read through names this can stand in for, with the machine's units as their second word.
  assert.ok(html.includes("? parseUnitValue(el.value, state.isImperial, el.getAttribute('data-unit'))"));
  assert.ok(html.includes("var v = parseUnitValue(el.value, state.isImperial, el.getAttribute('data-unit'));"));
  assert.ok(html.includes('stepOf: stepOf,'));
  // The - and + buttons it looks for, beside their box.
  assert.ok(html.includes("b.className = 'nc-step-btn'") && html.includes("box.el.appendChild(box.minus); box.el.appendChild(el); box.el.appendChild(box.plus);"));
  // A length box of these tabs has no rule of QuickCut's, whose limits would be in the machine's units.
  assert.ok(!/'ql[atgrp]-[a-z]+':\s*\{/.test(html));
  // Beam Width has: in inches and in mm, which the stand-in turns into the unit shown.
  assert.ok(html.includes("'qc-laser-beam':  { min: 0.0004, max: 0.2,   label: 'Beam Width' },") && html.includes("'qc-laser-beam':  { min: 0.01,  max: 5,      label: 'Beam Width' },"));
  // And is written by QuickCut itself, in the machine's units, when settings come back.
  assert.ok(html.includes("if (common.laserBeam >= 0)         $('qc-laser-beam').value   = roundDisplay(mmToDisplay(common.laserBeam));"));
  assert.ok(html.includes('<label for="qc-laser-beam">Beam Width</label>'));
});

test('the laser\'s own lengths share a unit: Beam Width in mm on a machine in inches', () => {
  const p = page(true);
  p.box('qc-laser-beam', '0.0039'); p.box('ql-mat-thickness', '0.125'); p.box('qlr-length', '6'); p.box('qc-rect-width', '4');
  p.ctx.hydrateSavedSettings();
  // The machine's own unit: all as QuickCut has it.
  assert.equal(p.boxes['qc-laser-beam'].value, '0.0039');
  assert.equal(p.ctx.numOf('qc-laser-beam', 0), 0.0039);
  p.tap('laser');
  assert.deepEqual(p.saved, [{ lengthUnits: { laser: 'mm' } }]);
  assert.deepEqual(p.told, ['laser']);
  assert.deepEqual(p.checked, ['qc-laser-beam']);
  // 0.0039 in is 0.09906 mm: 0.1 shows as the same 0.0039 in, so 0.1 mm it is. 1/8 in is 3.175 mm.
  assert.deepEqual(['qc-laser-beam', 'ql-mat-thickness', 'qlr-length', 'qc-rect-width'].map((id) => p.boxes[id].value), ['0.1', '3.175', '6', '4']);
  assert.equal(p.L.mm('qc-laser-beam'), 0.1);
  assert.equal(p.L.mm('ql-mat-thickness'), 3.175);
  // QuickCut still reads Beam Width in the machine's units: 0.1 mm is 0.003937 in.
  assert.ok(Math.abs(p.ctx.numOf('qc-laser-beam', 0) - 0.1 / 25.4) < 1e-12);
  assert.equal(p.ctx.numOf('qc-laser-beam', 7), 0.1 / 25.4);
  p.boxes['qc-laser-beam'].value = 'thin';
  assert.equal(p.ctx.numOf('qc-laser-beam', 7), 7);
  // A shape's box is as it was.
  assert.equal(p.ctx.numOf('qc-rect-width', 0), 4);
  // Its limits are QuickCut's, 0.0004 to 0.2 in, said in mm: 0.01 (0.01016) and 5.08.
  assert.equal(p.ctx.validateField('qc-laser-beam', '0.1'), null);
  assert.equal(p.ctx.validateField('qc-laser-beam', '0.004'), 'Beam Width must be at least 0.01 mm');
  assert.equal(p.ctx.validateField('qc-laser-beam', '6'), 'Beam Width must be at most 5.08 mm');
  assert.equal(p.ctx.validateField('qc-laser-beam', 'thin'), 'Beam Width must be a number');
  assert.deepEqual({ ...p.ctx.stepOf(p.boxes['qc-laser-beam'], true) }, { step: 1, min: 0.01, max: 5.08, blankOk: undefined });
  // A program loaded, or settings brought back: QuickCut writes inches, which are shown in mm.
  p.boxes['qc-laser-beam'].value = '0.2';
  p.ctx.hydrateSavedSettings({ beam: '0.0079' });
  assert.equal(p.boxes['qc-laser-beam'].value, '0.2');
  // Nothing written: what was typed (0.15 mm) is kept, not read as inches.
  p.boxes['qc-laser-beam'].value = '0.15';
  p.ctx.hydrateSavedSettings({});
  assert.equal(p.boxes['qc-laser-beam'].value, '0.15');
  // Back to inches.
  p.tap('laser');
  assert.equal(p.boxes['qc-laser-beam'].value, '0.0059');
  assert.equal(p.ctx.validateField('qc-laser-beam', '0.3'), 'Beam Width must be at most 0.2 in');
});

test('the page\'s own starting Beam Width is shown in a saved unit', () => {
  // A machine in mm, the laser's lengths in inches: 0.1 mm starts as 0.0039 in.
  const p = page(false, { lengthUnits: { laser: 'in' } });
  p.box('qc-laser-beam', '0.1');
  p.ctx.hydrateSavedSettings();
  assert.equal(p.boxes['qc-laser-beam'].value, '0.0039');
  // Read as 0.1 mm again (0.0039 in is 0.09906 mm; 0.1 shows the same).
  assert.equal(p.ctx.numOf('qc-laser-beam', 0), 0.1);
});
