// Material Settings: a best guess at power, speed and passes, from the
// ncsender-laser-feeds library pasted into the dialog.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { build } = require('../quicklaser/build.cjs');
const sync = require('../quicklaser/sync-laser-feeds.cjs');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

// The library, as the dialog gets it: the pasted copy, run as a plain script.
const pasted = read('quicklaser/material/laser-feeds.global.js');
const page = {};
vm.runInNewContext(pasted, { window: page });
const M = require('../quicklaser/material/material-core.cjs')(page.NcLaserFeeds);

test('the pasted library is the one beside this repository', (t) => {
  if (!fs.existsSync(path.join(sync.DEFAULT_LIB, 'dist', 'laser-feeds.global.js'))) return t.skip('no ../ncsender-laser-feeds here');
  const made = sync.copyOf(sync.DEFAULT_LIB);
  // The first line names the version (and the commit, which a new commit changes).
  assert.equal(pasted.split('\n').slice(1).join('\n'), made.code, 'run node quicklaser/sync-laser-feeds.cjs');
  assert.ok(pasted.startsWith(sync.HEAD + made.version), 'the copy says it is ' + made.version);
});

test('the built dialog carries the library, then Fill, then Material Settings', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'quicklaser-material-'));
  try {
    const html = fs.readFileSync(path.join(build(out, { makeZip: false }).folder, 'config.html'), 'utf8');
    const at = (s) => { const i = html.indexOf(s); assert.ok(i >= 0, s); assert.equal(html.indexOf(s, i + 1), -1, s + ', once'); return i; };
    const order = [at('var NcLaserFeeds = (function () {'), at('var qlFill = (function() {'), at('function makeQuickLaserMaterial(lib) {'),
      at('var qlMaterial = (function() {'), at('\n  init();\n})();\n')];
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    assert.ok(html.includes('#ql-mat-card {'));
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});

test('what the card uses of QuickCut is still there', () => {
  const html = read('config.html'), card = read('quicklaser/material/material-card.js');
  for (const name of ['hydrateSavedSettings', 'persistSettings', 'writeFeed', 'feedMm', 'feedToDisplay', 'roundDisplay', 'mmToDisplay', 'displayToMm', 'rootAlive']) {
    assert.ok(card.includes(name), 'the card no longer uses ' + name + ': take it out of this list');
    assert.match(html, new RegExp('\\n  function ' + name + '\\('), name);
  }
  for (const id of ['qc-laser-power', 'qc-laser-feed', 'qc-laser-passes', 'qc-laser-beam', 'qc-common-cards']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(html, /\n    maxFeedMm: null,/);
  assert.match(html, /\n  var HELP_SHARED = /);
});

test('a guess for each job: S, feed and passes', () => {
  const rows = M.guesses({ material: 'plywood', thickness: 3, watts: 10, style: 'average' }, { intervalMm: 0.1, beamMm: 0.2 });
  assert.deepEqual(rows.map((r) => [r.op, r.label, r.ok]), [['cut', 'Cut', true], ['score', 'Score', true], ['fill', 'Fill', true]]);
  // Cut: 0.78 x 1.3 x 3 mm = 3.042 J/mm; 60 x 10 / 3.042 = 197 mm/min, full power, S1000 where the max S isn't known.
  assert.deepEqual([rows[0].power, rows[0].feedMm, rows[0].passes, rows[0].note], [1000, 197, 1, '']);
  // Score, 0.2 mm beam: 1.03 x 0.2 = 0.206 J/mm; 600 / 0.206 = 2913 mm/min.
  assert.deepEqual([rows[1].power, rows[1].feedMm, rows[1].passes], [1000, 2913, 1]);
  // Fill, 0.1 mm lines: 1.03 x 0.1 = 0.103 J/mm; 600 / 0.103 = 5825 mm/min.
  assert.deepEqual([rows[2].power, rows[2].feedMm, rows[2].passes], [1000, 5825, 1]);
});

test('within the machine: its max feed and its max S', () => {
  // Fill held at 2000 mm/min: power = 100 x 2000 / 5825.24 = 34 %; of S255 that is 86.7.
  const fill = M.guesses({ material: 'plywood', thickness: 3, watts: 10 }, { intervalMm: 0.1, maxFeed: 2000, maxS: 255 })[2];
  assert.deepEqual([fill.powerPct, fill.power, fill.feedMm], [34, 87, 2000]);
  assert.equal(M.sFor(100, 255), 255);
  assert.equal(M.sFor(50, 0), 500);
  assert.equal(M.sFor(0.01, 100), 1, 'never S0, which leaves the laser off');
});

test('the fastest speeds: the library\'s, or the owner\'s own', () => {
  const s = { material: 'plywood', thickness: 3, watts: 44 };
  // None given: the library's 3000 and 6000 mm/min, which the boxes show; or the machine's max feed if less.
  assert.deepEqual(M.fastest(s, {}), { line: 3000, fill: 6000 });
  assert.deepEqual(M.fastest(s, { maxFeed: 5000 }), { line: 3000, fill: 5000 });
  assert.deepEqual(M.fastest({ ...s, lineFeed: 9000, fillFeed: 12000 }, { maxFeed: 10000 }), { line: 9000, fill: 10000 });
  // 44 W filling plywood at 0.1 mm lines: 60 x 44 / 0.103 = 25631 mm/min at full power.
  // Held at 6000: 100 x 6000 / 25631 = 23.4 %. At the owner's 12000: 46.8 %.
  const fill = (own, env) => M.guesses({ ...s, ...own }, { intervalMm: 0.1, beamMm: 0.1, ...env })[2];
  assert.deepEqual([fill().powerPct, fill().feedMm, fill().held], [23, 6000, true]);
  assert.deepEqual([fill({ fillFeed: 12000 }).powerPct, fill({ fillFeed: 12000 }).feedMm, fill({ fillFeed: 12000 }).held], [47, 12000, true]);
  // More than the laser needs: full power, at the speed that takes, and no longer held.
  assert.deepEqual([fill({ fillFeed: 30000 }).powerPct, fill({ fillFeed: 30000 }).feedMm, fill({ fillFeed: 30000 }).held], [100, 25631, false]);
  // Never over the machine's max feed: 100 x 8000 / 25631 = 31.2 %.
  assert.deepEqual([fill({ fillFeed: 12000 }, { maxFeed: 8000 }).powerPct, fill({ fillFeed: 12000 }, { maxFeed: 8000 }).feedMm], [31, 8000]);
  // A score goes by Fastest Line (0.1 mm beam, the same 25631): 3000 is 11.7 %, 9000 is 35.1 %.
  const score = (own) => M.guesses({ ...s, ...own }, { intervalMm: 0.1, beamMm: 0.1 })[1];
  assert.deepEqual([score().powerPct, score({ fillFeed: 12000 }).feedMm, score({ lineFeed: 9000 }).powerPct, score({ lineFeed: 9000 }).feedMm], [12, 3000, 35, 9000]);
  // The cut is at full power either way: 60 x 44 / 3.042 = 868 mm/min.
  const cut = M.guesses({ ...s, lineFeed: 9000 }, {})[0];
  assert.deepEqual([cut.powerPct, cut.feedMm, cut.held], [100, 868, false]);
  // The boxes are speed boxes, so the unit button changes them with the rest.
  const card = read('quicklaser/material/material-card.js');
  for (const id of ['linefeed', 'fillfeed']) assert.match(card, new RegExp('data-unit="feed" id="ql-mat-' + id + '"'));
  assert.ok(card.includes("qlSpeed.label(at('linefeed-label'), 'Fastest Line')") && card.includes("qlSpeed.label(at('fillfeed-label'), 'Fastest Fill')"));
});

test('too thick, and held at the least power, are said', () => {
  // 5 W in 12 mm plywood: 11 passes (the library's own test works it out).
  const cut = M.guesses({ material: 'plywood', thickness: 12, watts: 5 }, {})[0];
  assert.deepEqual([cut.passes, cut.feedMm, cut.note], [11, 100, 'Too thick for this laser.']);
  // 40 W scoring leather needs 6.9 %: held at 10 %.
  const score = M.guesses({ material: 'leather', thickness: 2, watts: 40 }, {})[1];
  assert.deepEqual([score.power, score.note], [100, 'Stronger than asked: the power can’t go lower.']);
});

test('a material that can\'t be lasered has a reason and no numbers', () => {
  for (const key of ['acrylicClear', 'pvc']) {
    assert.ok(M.refusal({ material: key }).length > 20, key);
    for (const r of M.guesses({ material: key }, {})) assert.deepEqual([r.ok, r.why, r.power], [false, M.refusal({ material: key }), undefined]);
  }
  assert.equal(M.refusal({ material: 'plywood' }), '');
  assert.equal(M.guesses({ material: '' }, {}), null);
  assert.equal(M.guesses({ material: 'granite' }, {}), null, 'an unknown material is none picked');
});

test('settings are whole, whatever was saved', () => {
  const none = { lineFeed: 0, fillFeed: 0 };
  assert.deepEqual(M.settings(), { ...none, material: '', thickness: 3, watts: 10, style: 'average' });
  assert.deepEqual(M.settings({ material: 'mdf', thickness: '6', watts: '20', style: 'strong', lineFeed: '4500', fillFeed: 12000 }),
    { lineFeed: 4500, fillFeed: 12000, material: 'mdf', thickness: 6, watts: 20, style: 'strong' });
  assert.deepEqual(M.settings({ material: 'nope', thickness: -1, watts: 0, style: 'huge', lineFeed: -3, fillFeed: 'fast' }), { ...none, material: '', thickness: 3, watts: 10, style: 'average' });
  // A fastest speed is never under the slowest cut, 100 mm/min.
  assert.deepEqual([M.settings({ lineFeed: 10 }).lineFeed, M.SLOWEST], [100, 100]);
  assert.deepEqual([M.settings({ thickness: 500 }).thickness, M.settings({ watts: 5000 }).watts], [100, 200]);
  // Every material is in the menu, in the library's order.
  assert.deepEqual(M.materials().map((m) => m[0]), Object.keys(page.NcLaserFeeds.MATERIALS));
});
