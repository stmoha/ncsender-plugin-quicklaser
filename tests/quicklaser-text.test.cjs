// The Text tab's engine (quicklaser/text/text-core.cjs), with the real fonts.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const T = require('../quicklaser/text/text-core.cjs')();
// The vendored file is the browser's: run it as a script.
const box = {};
require('vm').runInNewContext(fs.readFileSync(path.join(ROOT, 'quicklaser/vendor/opentype.min.js'), 'utf8'), box);
const opentype = box.opentype;
const fontsDir = path.join(ROOT, 'quicklaser/fonts');

const cache = {};
function load(file) {
  if (!cache[file]) {
    const data = fs.readFileSync(path.join(fontsDir, file));
    cache[file] = file.endsWith('.svg') ? T.strokeFont(data.toString('utf8'))
      : T.outlineFont(opentype.parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.length)));
  }
  return cache[file];
}
const getFont = (id, bold, italic) => {
  const f = T.fontFile(T.fontInfo(id), bold, italic);
  return { font: load(f.file), fauxItalic: f.fauxItalic };
};
const text = (s, attributes = {}, align) => T.paragraphsFromDelta([
  { insert: s, attributes }, { insert: '\n', attributes: align ? { align } : {} }
]);
const points = (paths) => paths.flat();
const extent = (paths) => {
  const p = points(paths);
  const x = p.map((q) => q.x), y = p.map((q) => q.y);
  return { x0: Math.min(...x), x1: Math.max(...x), y0: Math.min(...y), y1: Math.max(...y), w: Math.max(...x) - Math.min(...x), h: Math.max(...y) - Math.min(...y) };
};
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b}`);
const length = (paths) => paths.reduce((sum, p) => sum + p.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - p[i].x, q.y - p[i].y), 0), 0);
const square = (x, y, s, clockwise) => {
  const c = [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }];
  return clockwise ? c.reverse() : c;
};

test('every listed font has all its files, and draws', () => {
  for (const info of T.FONTS) {
    for (const bold of [false, true]) for (const italic of [false, true]) {
      const file = T.fontFile(info, bold, italic).file;
      assert.ok(fs.existsSync(path.join(fontsDir, file)), `${info.name}: ${file} is missing`);
      const font = load(file);
      assert.ok(font.capUnits > 0, file + ' has no letter height');
      assert.ok(font.paths('A', 1).length, file + ' draws no A');
      assert.ok(font.advance('A') > 0, file + ' has no width for A');
    }
  }
});

test('every library and font comes with its licence', () => {
  for (const f of ['quill', 'quill-bundled.txt', 'opentype']) assert.ok(fs.existsSync(path.join(ROOT, 'quicklaser/vendor/LICENSE-' + f)), f);
  for (const info of T.FONTS) {
    const name = info.single ? 'hersheytext' : info.file;
    assert.ok(fs.existsSync(path.join(fontsDir, 'LICENSE-' + name)), name);
  }
});

test('the size is the height of the capitals, in every font', () => {
  for (const info of T.FONTS) {
    const line = T.layout(text('H', { qlfont: info.id, qlsize: '10' }), getFont, {}).lines[0];
    // Above the baseline: a script H may dip below it.
    near(extent([...line.fill, ...line.outline, ...line.strokes]).y1, 10, 0.35, info.name);
  }
});

test('single-line fonts give open strokes; others fill or outline as picked', () => {
  const lineOf = (a) => T.layout(text('Hi', a), getFont, {}).lines[0];
  const single = lineOf({ qlfont: 'line-readability' });
  assert.ok(single.strokes.length && !single.fill.length && !single.outline.length);
  assert.ok(lineOf({}).fill.length && !lineOf({}).outline.length);
  const outline = lineOf({ qlstyle: 'outline' });
  assert.ok(outline.outline.length && !outline.fill.length);
});

test('the editor\'s delta becomes lines with their formats', () => {
  const p = T.paragraphsFromDelta([
    { insert: 'ab', attributes: { bold: true, qlsize: '8', qlfont: 'lato' } }, { insert: '\n', attributes: { align: 'center' } },
    { insert: '\n' }, { insert: 'c\n' }
  ]);
  assert.equal(p.length, 3);
  assert.deepEqual([p[0].align, p[0].chars.length, p[0].chars[0].font, p[0].chars[0].cap, p[0].chars[0].bold], ['center', 2, 'lato', 8, true]);
  assert.equal(p[1].chars.length, 0);
  assert.equal(p[2].chars[0].font, 'roboto');
  assert.equal(T.paragraphsFromDelta([{ insert: '\n' }]).length, 0);
});

test('Centre up and down: letters of different heights are centred on the tallest, by what is drawn', () => {
  const lay = (valign, words) => T.layout(T.paragraphsFromDelta([
    ...words.map(([insert, qlsize, more]) => ({ insert, attributes: { qlfont: 'dancing-script', qlsize, ...more } })),
    { insert: '\n', attributes: valign ? { qlvalign: valign } : {} }
  ]), getFont, {}).lines[0].shapes.map(extent);
  const mid = (...e) => (Math.min(...e.map((k) => k.y0)) + Math.max(...e.map((k) => k.y1))) / 2;
  const apb = [['A', '20'], ['P', '30'], ['B', '20']];
  const [a0, p0, b0] = lay(null, apb), [a, p, b] = lay('middle', apb);
  assert.ok(mid(p0) - mid(a0, b0) > 3, 'on one baseline the small letters sit low');
  assert.deepEqual(p, p0, 'the tallest stays where it was');
  near(mid(a, b), mid(p), 1e-6, 'the small ones are centred on it');
  near(a.y0 - a0.y0, b.y0 - b0.y0, 1e-9, 'and keep one baseline between them');
  const u = [['P', '30'], ['A', '20', { underline: true }]], u0 = lay(null, u), u1 = lay('middle', u);
  near(u1[2].y0 - u0[2].y0, u1[1].y0 - u0[1].y0, 1e-9, 'an underline goes with its letters');
  assert.deepEqual(lay('middle', [['Ag ', '20']]), lay(null, [['Ag ', '20']]), 'one height: nothing moves');
  assert.deepEqual(lay('middle', [['  ', '20']]), []);
});

test('lines stack downwards and line up as asked', () => {
  const ops = (align) => [{ insert: 'HHHH' }, { insert: '\n', attributes: { align } }, { insert: 'H' }, { insert: '\n', attributes: { align } }];
  const at = (align) => {
    const set = T.layout(T.paragraphsFromDelta(ops(align)), getFont, {});
    return [extent(set.lines[0].fill), extent(set.lines[1].fill)];
  };
  const [top, low] = at('left');
  assert.ok(low.y1 < top.y0, 'the second line is below the first');
  near(top.y0 - low.y0, 16, 1e-6, '1.6 letter heights apart');
  near(low.x0, top.x0, 1e-6, 'left');
  near(at('right')[1].x1, at('right')[0].x1, 1e-6, 'right');
  near((at('center')[1].x0 + at('center')[1].x1) / 2, (at('center')[0].x0 + at('center')[0].x1) / 2, 1e-6, 'centre');
});

test('letter spacing and line spacing widen the text', () => {
  const size = (o) => extent(T.layout(T.paragraphsFromDelta([{ insert: 'HH\nHH\n' }]), getFont, o).lines.flatMap((l) => l.fill));
  near(size({ letterSpacing: 50 }).w - size({}).w, 5, 1e-6, 'half a letter height more');
  near(size({ lineSpacing: 2 }).h - size({}).h, 16, 1e-6, 'one more line step');
});

test('fill lines stay half a beam inside the letter and skip its holes', () => {
  const sweeps = T.hatch([square(0, 0, 10), square(3, 3, 4, true)], 1, 0.5), rows = sweeps.flat();
  const e = extent(rows);
  near(e.x0, 0.5, 1e-6, 'left'); near(e.x1, 9.5, 1e-6, 'right'); near(e.y0, 0.5, 1e-6, 'bottom'); near(e.y1, 9.5, 1e-6, 'top');
  for (const [a, b] of rows) {
    if (a.y > 3 && a.y < 7) assert.ok(Math.max(a.x, b.x) <= 2.5 + 1e-6 || Math.min(a.x, b.x) >= 7.5 - 1e-6, 'crosses the hole');
  }
  // Back and forth.
  assert.ok(sweeps[0][0][0].x < sweeps[0][0][1].x && sweeps[1][0][0].x > sweeps[1][0][1].x);
});

test('overlapping outlines are merged, and holes kept', () => {
  near(length(T.unionOutline([square(0, 0, 10), square(5, 5, 10)])), 60, 1e-3, 'two squares as one shape');
  near(length(T.unionOutline([square(0, 0, 10), square(3, 3, 4, true)])), 56, 1e-3, 'a square with a hole');
  near(length(T.unionOutline([square(0, 0, 10), square(3, 3, 4)])), 40, 1e-3, 'one inside another, same way round');
  const ring = T.unionOutline([square(0, 0, 10)]);
  assert.equal(ring.length, 1);
  assert.deepEqual(ring[0][0], ring[0][ring[0].length - 1]);
});

test('the text lands where the origin and offsets say, turned if asked', () => {
  const base = { beam: 0.2, angle: 0, offsetX: 0, offsetY: 0 };
  const job = (o) => T.build(text('HELLO'), getFont, { ...base, ...o });
  const mid = job({ origin: 'center' }).box;
  near(mid.x0 + mid.x1, 0, 1e-6, 'centred x'); near(mid.y0 + mid.y1, 0, 1e-6, 'centred y');
  const corner = job({ origin: 'front-left', offsetX: 5, offsetY: 7 }).box;
  near(corner.x0, 5, 1e-6, 'left edge'); near(corner.y0, 7, 1e-6, 'front edge');
  const turned = job({ origin: 'center', angle: 90 }).box;
  near(turned.x1 - turned.x0, mid.y1 - mid.y0, 1e-6, 'turned width');
  near(turned.y1 - turned.y0, mid.x1 - mid.x0, 1e-6, 'turned height');
  const lines = job({ origin: 'center', angle: 30 });
  const e = extent(lines.fill.flat());
  assert.ok(e.x0 >= lines.box.x0 - 1e-6 && e.x1 <= lines.box.x1 + 1e-6 && e.y0 >= lines.box.y0 - 1e-6 && e.y1 <= lines.box.y1 + 1e-6);
});

test('a character no font has is reported, not drawn', () => {
  const set = T.layout(text('A\u{1F600}B'), getFont, {});
  assert.deepEqual(set.missing, ['\u{1F600}']);
  assert.ok(set.lines[0].fill.length);
});

const settings = { imperial: false, feedRate: 1200, power: 300, passes: 1, beam: 0.2, text: 'Hi (90°)' };
const jobFor = (a) => T.build(text('Hi', a), getFont, { beam: 0.2, origin: 'center' });
const code = (g) => g.split('\n').filter((l) => l && !l.startsWith('('));

test('the program is a laser one: no Z, M4 on, M5 off, rapids between', () => {
  const g = T.gcode(jobFor({}), settings);
  assert.ok(code(g).every((l) => !/Z-?\d/.test(l)), 'moves Z');
  assert.match(g, /^M4 S300 ;/m);
  assert.match(g, /^M5 ;[^\n]*\nM30 ;/m);
  // Each line of fill starts dark, run up to speed, then burns at the power.
  assert.match(g, /^G0 X[-\d.]+ Y[-\d.]+\nG1 X[-\d.]+ Y[-\d.]+ F1200 S0\nG1 X[-\d.]+ Y[-\d.]+ S300$/m);
  assert.match(g, /^\(Fill: 254 LPI, bi-directional, 2\.5% overscan\)$/m);
  assert.equal((g.match(/ F1200/g) || []).length, 1);
  assert.match(g, /^\(Text: Hi \[90 deg\]\)$/m);
  assert.ok(/^[\n\x20-\x7e]*$/.test(g), 'not plain ASCII');
  assert.doesNotMatch(g, /M[789]\b/);
});

test('air assist, passes and the lift are written as set', () => {
  const g = T.gcode(jobFor({ qlfont: 'line-tech' }), { ...settings, passes: 3, mistM7: true, floodM8: true, liftLine: 'G53 G0 Z-5 ; Lift to safe Z' });
  assert.match(g, /^M7 ;/m); assert.match(g, /^M8 ;/m); assert.match(g, /^M9 ;/m);
  assert.equal((g.match(/^\(Pass \d of 3\)$/gm) || []).length, 3);
  assert.match(g, /^G53 G0 Z-5 ; Lift to safe Z\nM30 ;/m);
  const once = T.gcode(jobFor({ qlfont: 'line-tech' }), settings);
  assert.equal((g.match(/^G1 /gm) || []).length, 3 * (once.match(/^G1 /gm) || []).length);
});

test('an inch program is the same text in inches', () => {
  const mm = T.gcode(jobFor({}), settings), inch = T.gcode(jobFor({}), { ...settings, imperial: true, beam: 0.008, feedRate: 1200 / 25.4 });
  assert.match(inch, /^G20 ;/m);
  const first = (g) => /^G0 X(-?[\d.]+) Y(-?[\d.]+)/m.exec(g).slice(1).map(Number);
  near(first(inch)[0] * 25.4, first(mm)[0], 0.002, 'x'); near(first(inch)[1] * 25.4, first(mm)[1], 0.002, 'y');
});

// The tabs are built on parts of QuickCut's dialog. An update of QuickCut that
// renames one breaks the tab, so say which before it ships.
test('what the Text tab leans on in QuickCut is still there', () => {
  const dialog = fs.readFileSync(path.join(ROOT, 'config.html'), 'utf8');
  for (const name of ['BASE_URL', 'ROOT', 'state', '$', 'num', 'initialConfig', 'AUTOSAVE_READERS', 'HELP_TOPICS', 'HELP_ORDER',
    'switchTab', 'persistSettings', 'saveSettings', 'settingsBlock', 'readSettingsBlock', 'hydrateSavedSettings', 'readCommonParams',
    'validateAll', 'refreshWco', 'loadGcodeIntoVisualizer', 'makeQuickCutGenerator', 'displayToMm', 'mmToDisplay', 'roundDisplay', 'rootAlive']) {
    const n = name.replace('$', '\\$');
    assert.match(dialog, new RegExp(`(function ${n}\\s*\\(|var ${n}(?![A-Za-z0-9_$]))`), name + ' is gone: update quicklaser/text/text-tab.js');
  }
  assert.ok(dialog.includes('qc-tool-summary') && dialog.includes('qc-header-cards'));
  for (const id of ['qc-laser-beam', 'qc-laser-power', 'qc-laser-feed', 'qc-laser-passes', 'qc-laser-lift', 'qc-mist', 'qc-flood', 'qc-rpm', 'qc-delay']) {
    assert.ok(dialog.includes(`id="${id}"`), id + ' is gone');
  }
  assert.match(dialog, /class="qc-nav-btn" data-tab="cutter"/);
  assert.match(dialog, /<section class="qc-content" data-view="cutter">/);
});

test('QuickCut still writes the lift line the Text tab borrows', () => {
  const gen = require('../lib/quickcut-gcode.cjs').makeQuickCutGenerator(false);
  const g = gen.generateSlotProgram({ slotType: 'straight', length: 10, width: 5, angleDeg: 0, cutType: 'center', origin: 'center', depth: 1, depthOfCut: 1,
    feedRate: 800, spindleRpm: 100, bitDiameter: 0.2, straightIn: 'laser', safeZHeightMm: -5, laserLift: true });
  assert.match(g, /^G53 G0 Z-5\.000 ; Lift to safe Z$/m);
});

test('the built plugin has the Text tab and the files it fetches', () => {
  const out = fs.mkdtempSync(path.join(require('os').tmpdir(), 'ql-text-'));
  try {
    const { folder } = require('../quicklaser/build.cjs').build(out, { makeZip: false });
    const dialog = fs.readFileSync(path.join(folder, 'config.html'), 'utf8');
    assert.ok(dialog.includes('function makeQuickLaserText()') && dialog.includes("setAttribute('data-tab', 'text')"));
    assert.ok(dialog.includes('function makeQuickLaserGrid(text)') && dialog.includes("setAttribute('data-tab', 'testgrid')"));
    // The shapes' Fill, and QuickCut's words for Pocket gone.
    assert.ok(dialog.includes('function makeQuickLaserShapes(text)') && dialog.includes('id="ql-fill-open"'));
    assert.ok(!dialog.includes("clearing: 'pocket'") && !dialog.includes('Not with Pocket'));
    // The whole script still parses.
    for (const m of dialog.matchAll(/<script>([\s\S]*?)<\/script>/g)) new (require('node:vm').Script)(m[1]);
    for (const f of ['vendor/quill.js', 'vendor/quill.snow.css', 'vendor/opentype.min.js', 'vendor/LICENSE-quill', 'vendor/LICENSE-opentype']) {
      assert.ok(fs.existsSync(path.join(folder, f)), f);
    }
    for (const info of T.FONTS) {
      const f = 'fonts/' + T.fontFile(info, false, false).file;
      assert.ok(fs.readFileSync(path.join(folder, f)).equals(fs.readFileSync(path.join(ROOT, 'quicklaser', f))), f + ' changed on the way');
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('strokes are thickened into shapes all wound one way', () => {
  const area = (p) => p.reduce((a, q, i) => { const r = p[(i + 1) % p.length]; return a + q.x * r.y - r.x * q.y; }, 0);
  const shapes = T.thicken([[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], [{ x: 3, y: 3 }]], 1);
  assert.strictEqual(shapes.length, 3);
  assert.ok(shapes.every((p) => p.length === 6 && area(p) < 0));
});

test('the parts of QuickCut\'s sidebar the flat list is made from are still there', () => {
  const dialog = fs.readFileSync(path.join(ROOT, 'config.html'), 'utf8');
  for (const part of ['class="qc-sidebar-nav"', 'id="qc-shapes-toggle"', 'id="qc-shapes-sub"']) {
    assert.ok(dialog.includes(part), part + ' is gone: update quicklaser/sidebar.js, or Shapes comes back as a group');
  }
});
