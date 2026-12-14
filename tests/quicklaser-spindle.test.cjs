// The laser's top S: its own spindle's, the one ncSender's Laser Settings
// name, not $30 where that is a router's. Which spindle and which setting is
// ncsender-laser-feeds' laserSpindle (its own tests cover the rules); here,
// that QuickLaser asks it, and that every power is a percent of the answer.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('../quicklaser/build.cjs');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
// The library as the dialog gets it: the pasted copy, run as a plain script.
const page = {};
vm.runInNewContext(read('quicklaser/material/laser-feeds.global.js'), { window: page });

test('a router on a VFD and a laser on PWM2: the laser\'s S1000, not the router\'s 24000', () => {
  const TYPES = 'PWM,PWM2,Huanyang v1,H-100';
  const fw = { settings: { 30: { value: '24000' }, 395: { value: '2', format: TYPES }, 511: { value: '2', format: 'Disabled,' + TYPES }, 730: { value: '1000' }, 731: { value: '0' } } };
  // ncSender Pro's Laser Settings: Spindle use for Laser = PWM2 (Spindle 1).
  const found = page.NcLaserFeeds.laserSpindle(fw, { laserSpindle: 1 });
  assert.deepEqual([found.num, found.type, found.maxS, found.setting, found.from], [1, 'PWM2', 1000, '$730', 'ncsender']);
});

test('the built dialog asks the library, and nothing of QuickLaser\'s reads $30 itself', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'quicklaser-spindle-'));
  try {
    const html = fs.readFileSync(path.join(build(out, { makeZip: false }).folder, 'config.html'), 'utf8');
    const at = (s) => { const i = html.indexOf(s); assert.ok(i >= 0, s); return i; };
    const order = [at('var NcLaserFeeds = (function () {'), at('var qlSpindle = (function() {'), at('var qlMaterial = (function() {'), at('var qlGrid = '), at('\n  init();\n})();\n')];
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
  assert.ok(read('quicklaser/laser-spindle.js').includes('NcLaserFeeds.laserSpindle(r[0], r[1])'));
  for (const f of ['quicklaser/grid/grid-tab.js', 'quicklaser/material/material-card.js']) {
    const js = read(f);
    assert.ok(js.includes('qlSpindle.') || js.includes('qlPower.'), f);
    assert.ok(!/settings\['30'\]|\(\$30\)|api\/firmware/.test(js), f + ' reads the machine\'s S itself');
  }
});

test('what it uses of QuickCut is still there', () => {
  const html = read('config.html'), js = read('quicklaser/laser-spindle.js');
  for (const name of ['readJson', 'rootAlive']) {
    assert.ok(js.includes(name), 'no longer uses ' + name + ': take it out of this list');
    assert.match(html, new RegExp('\\n  function ' + name + '\\('), name);
  }
  // init() starts its shared reads before it first waits, so a read right after it is one of them.
  assert.match(html, /\n    early = \{\};\n/);
});
