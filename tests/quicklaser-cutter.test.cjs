// The Cutter in QuickLaser (quicklaser/cutter/cutter-laser.js): Cut
// Direction in the words of a beam, and a Target Size of 0.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const { makeQuickCutGenerator } = require('../lib/quickcut-gcode.cjs');

// The layer in a stand-in dialog: QuickCut's functions it stands in for,
// and the Cutter's fields.
function load(fields) {
  const els = {}, buttons = ['conventional', 'climb', 'both'].map((dir) => ({ getAttribute: () => dir, textContent: '', title: '' }));
  Object.entries(fields || {}).forEach(([id, value]) => { els[id] = { value, setAttribute(k, v) { this[k] = v; } }; });
  const calls = [];
  const box = {
    ROOT: { querySelectorAll: (sel) => (sel === '#qc-cut-dir button' ? buttons : []) },
    $: (id) => els[id] || null,
    num: (id, def) => (els[id] && els[id].value !== '' ? Number(els[id].value) : def),
    updateCutterPreview: () => calls.push('preview'),
    updateCutterHint: () => { calls.push('hint'); if (els['qc-cut-hint']) els['qc-cut-hint'].innerHTML = 'QuickCut\'s'; },
    makeQuickCutGenerator,
    HELP_TOPICS: { cutter: { notes: [
      'A parting cut: one line <strong>Target Size</strong> in from the chosen edge.',
      '<strong>Both Ways</strong> alternates the depth passes, each starting where the last ended, to save the trip back (every other one climbs).'] } },
    Object, Number, String
  };
  vm.runInNewContext(read('quicklaser/cutter/cutter-laser.js') + '\nthis.qlCutter = qlCutter;', box);
  return { box, els, buttons, calls };
}
const cutter = (more) => Object.assign({
  axis: 'x', targetSize: 100, cuttingLength: 200, cutDirection: 'conventional', origin: 'front',
  depth: 1, depthOfCut: 1, bitDiameter: 0.2, feedRate: 1000, plungeFeedRate: 1000, spindleRpm: 300, straightIn: 'laser'
}, more);
// Which way the cut runs, from the program: the X or Y of the line burned.
const way = (gcode, axis) => {
  const lines = gcode.split('\n');
  const i = lines.findIndex((l) => /^G1 [XY]/.test(l) && !/Z/.test(l));
  const at = (l, a) => Number(new RegExp(a.toUpperCase() + '(-?[\\d.]+)').exec(l)[1]);
  const from = lines.slice(0, i).reverse().find((l) => /^G0 X/.test(l));
  return at(lines[i], axis) > at(from, axis) ? '+' : '-';
};

test('the words say the way the beam runs, as QuickCut\'s generator sends it', () => {
  const { box } = load();
  const Q = box.qlCutter, gen = makeQuickCutGenerator(false);
  const sides = { x: ['front', 'back'], y: ['left', 'right'] };
  for (const axis of ['x', 'y']) for (const origin of sides[axis]) for (const dir of ['conventional', 'climb']) {
    const g = gen.generateCutterProgram(cutter({ axis, origin, cutDirection: dir }));
    const runs = way(g, axis), word = Q.words(axis, origin, dir);
    assert.equal(Q.plus(axis, origin, dir) ? '+' : '-', runs, axis + ' ' + origin + ' ' + dir);
    const expected = axis === 'x' ? (runs === '+' ? 'Left to Right' : 'Right to Left') : (runs === '+' ? 'Front to Back' : 'Back to Front');
    assert.equal(word, expected);
  }
  assert.equal(Q.words('x', 'front', 'both'), 'Back and Forth');
  // The two ways are always one each way.
  assert.notEqual(Q.words('y', 'left', 'conventional'), Q.words('y', 'left', 'climb'));
});

test('the buttons are relabelled with the preview, and the program says the same', () => {
  const { box, buttons, calls } = load({ 'qc-cut-axis': 'y', 'qc-cut-origin': 'right', 'qc-cut-target': '50' });
  box.updateCutterPreview();
  assert.deepEqual(calls, ['preview']);
  assert.deepEqual(buttons.map((b) => b.textContent), [box.qlCutter.words('y', 'right', 'conventional'), box.qlCutter.words('y', 'right', 'climb'), 'Back and Forth']);
  assert.ok(buttons.every((b) => !/climb|conventional/i.test(b.textContent + b.title)));
  const g = box.makeQuickCutGenerator(false).generateCutterProgram(cutter({ axis: 'y', origin: 'right', cutDirection: 'climb' }));
  assert.match(g, /^\(Cut Direction: (front to back|back to front)\)$/m);
  assert.doesNotMatch(g, /conventional|climb/i);
  assert.match(box.makeQuickCutGenerator(false).generateCutterProgram(cutter({ cutDirection: 'both' })), /^\(Cut Direction: back and forth\)$/m);
});

test('a Target Size of 0 cuts on the line zeroed, the edge of the cut on it', () => {
  const { box, els } = load({ 'qc-cut-axis': 'x', 'qc-cut-origin': 'front', 'qc-cut-target': '0', 'qc-cut-direction': 'conventional', 'qc-cut-hint': { innerHTML: '' } });
  // QuickCut's own field takes 0, in inches and in mm.
  assert.equal([...read('config.html').matchAll(/'qc-cut-target': +\{ min: 0, /g)].length, 2);
  // Through the layer: the beam (0.2 wide) runs along X at Y 0.1, half a
  // beam into the waste, so the kerf's edge is on Y0.
  const g = box.makeQuickCutGenerator(false).generateCutterProgram(cutter({ targetSize: 0 }));
  assert.doesNotMatch(g, /nothing to cut/);
  assert.match(g, /target 0mm/);
  const burns = g.split('\n').filter((l) => /^G1 X/.test(l));
  assert.ok(burns.length >= 1);
  for (const l of burns) assert.match(l, /Y0\.100\b/);
  // From the back, the other side of zero.
  assert.ok(box.makeQuickCutGenerator(false).generateCutterProgram(cutter({ targetSize: 0, origin: 'back' })).split('\n').some((l) => /^G1 X.*Y-0\.100\b/.test(l)));
  // Any other size is as QuickCut cuts it, but for the header.
  assert.equal(box.makeQuickCutGenerator(false).generateCutterProgram(cutter({ targetSize: 25 })).replace(/\(Cut Direction: [^)]*\)/, ''),
    makeQuickCutGenerator(false).generateCutterProgram(cutter({ targetSize: 25 })).replace(/\(Finish Pass: [^)]*\)\n/, '').replace(/\(Cut Direction: [^)]*\)/, ''));
  // The hint says where it cuts.
  box.updateCutterHint();
  assert.match(els['qc-cut-hint'].innerHTML, /along <strong>X<\/strong> on <strong>Y0<\/strong>, the line you zeroed/);
  els['qc-cut-target'].value = '10';
  box.updateCutterHint();
  assert.equal(els['qc-cut-hint'].innerHTML, 'QuickCut\'s');
});

test('a laser has no Finish Pass: not in the program, whatever was saved, nor in its header', () => {
  const { box } = load();
  const make = (more) => box.makeQuickCutGenerator(false).generateCutterProgram(cutter(more));
  assert.equal(make({ finishAllowance: 0.05 }), make({}));
  assert.doesNotMatch(make({ finishAllowance: 0.05 }), /Finish/i);
  // The dialog hides the field by asking laserOn, which QuickLaser always answers yes.
  assert.match(read('config.html'), /function noSpinTool\(\) \{ return !!penTool\(\) \|\| laserOn\(\); \}/);
});

test('help says it in a beam\'s words', () => {
  const { box } = load();
  const notes = box.HELP_TOPICS.cutter.notes.join(' ');
  assert.doesNotMatch(notes, /Both Ways|climb|conventional/i);
  assert.match(notes, /Back and Forth/);
});

test('what the layer stands in for is still in QuickCut, and the Chamfer menu is hidden', () => {
  const html = read('config.html');
  for (const name of ['function updateCutterPreview(', 'function updateCutterHint(', 'function makeQuickCutGenerator(',
    "'qc-cut-target':", 'id="qc-cut-dir"', 'data-dir="conventional"', 'data-dir="climb"', 'data-dir="both"', 'id="qc-cut-hint"', 'cutter: { name: \'Cutter\'',
    "'Cut Direction: ' + cutDirection", "var keepLabel = along ? 'keep · '", 'qc-split-more', 'qc-split-menu']) {
    assert.ok(html.includes(name), name);
  }
  const css = read('quicklaser/laser-only.css');
  assert.match(css, /\.qc-split-more, \.qc-wrapper \.qc-split-menu \{ display: none !important; \}/);
  // In the build, after laser-only.js and before init().
  const build = read('quicklaser/build.cjs');
  assert.match(build, /read\('quicklaser\/laser-only\.js'\) \+ read\('quicklaser\/cutter\/cutter-laser\.js'\)/);
});
