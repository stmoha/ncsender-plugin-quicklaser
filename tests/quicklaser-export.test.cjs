// Export: what a tab draws, as a LightBurn project or an SVG.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const text = require('../quicklaser/text/text-core.cjs')();
const X = require('../quicklaser/export/export-core.cjs')(text);
const art = require('../quicklaser/art/art-core.cjs')(text);
const { makeQuickCutGenerator } = require('../lib/quickcut-gcode.cjs');

const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, (what || '') + ' ' + a + ' is not ' + b);
const COMMON = { bitDiameter: 1e-7, feedRate: 1000, plungeFeedRate: 1000, spindleRpm: 500, straightIn: 'laser', passes: 1, depth: 1, depthOfCut: 1, origin: 'front-left',
  safeZHeightMm: 5, cornerRadius: 0, startAngleDeg: 0, pattern: { enabled: false }, concentric: { enabled: false } };
const size = (paths) => { const b = X.bounds(paths); return [b.x1 - b.x0, b.y1 - b.y0]; };
const drawn = (make, params, imperial) => X.fromProgram(makeQuickCutGenerator(!!imperial)[make](Object.assign({}, COMMON, { isImperial: !!imperial }, params)), imperial ? 25.4 : 1);
const square = (x, y, s) => [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }];
const layer = (more) => Object.assign({ name: 'A', mode: 'cut', power: 50, feed: 600, passes: 1, paths: X.lines([square(0, 0, 10)], true) }, more);

test('shapes come out closed and the size typed, whichever side the beam goes', () => {
  for (const cutType of ['inner', 'outer']) {
    for (const cornerRadius of [0, 5]) {
      const r = drawn('generateRectangleProgram', { width: 50, height: 30, cornerRadius, cutType });
      assert.equal(r.length, 1);
      assert.ok(r[0].closed);
      near(size(r)[0], 50, 0.01); near(size(r)[1], 30, 0.01);
      assert.equal(r[0].points.length, cornerRadius ? 8 : 4, cutType + ' R' + cornerRadius);
    }
    const c = drawn('generateCircleProgram', { diameter: 40, cutType });
    assert.equal(c.length, 1);
    assert.ok(c[0].closed);
    near(size(c)[0], 40, 0.03); near(size(c)[1], 40, 0.03);
    const hex = drawn('generatePolygonProgram', { sides: 6, diameter: 40, cutType });
    assert.equal(hex.length, 1);
    assert.equal(hex[0].points.length, 6);
    const slot = drawn('generateSlotProgram', { slotType: 'straight', length: 60, width: 12, angleDeg: 0, cutType });
    assert.equal(slot.length, 1);
    assert.ok(slot[0].closed);
    near(size(slot)[1], 12, 0.02);
  }
});

test('inches come out in mm', () => {
  near(size(drawn('generateRectangleProgram', { width: 2, height: 1, cutType: 'outer' }, true))[0], 50.8, 0.01);
});

test('curves pass through the arc they stand for', () => {
  const [half] = X.fromProgram('G0 X10 Y0\nG3 X-10 Y0 I-10 J0', 1);
  assert.equal(half.closed, false);
  assert.equal(half.points.length, 3);
  near(half.points[1].x, 0, 1e-9); near(half.points[1].y, 10, 1e-9);
  const [a, b] = half.points;
  near(Math.hypot((a.x + 3 * a.out.x + 3 * b.in.x + b.x) / 8, (a.y + 3 * a.out.y + 3 * b.in.y + b.y) / 8), 10, 0.003, 'the middle of the curve');
  const cw = X.fromProgram('G0 X10 Y0\nG2 X-10 Y0 I-10 J0', 1)[0];
  near(cw.points[1].y, -10, 1e-9);
});

test('a LightBurn project: settings, corners, curves and holes', () => {
  const out = X.lbrn({ name: 'n', fill: { lpi: 254, crossHatch: true }, layers: [
    layer({ name: 'Fill <1>', mode: 'fill', passes: 3, power: 23.45, paths: X.filled([square(0, 0, 10), square(3, 3, 4).reverse()]) }),
    layer({ kerf: 0.1 })] });
  assert.match(out, /<CutSetting type="Scan">\s*<index Value="0"\/>\s*<name Value="Fill &lt;1&gt;"\/>/);
  assert.match(out, /<maxPower Value="23.5"\/>|<maxPower Value="23.4"\/>/);
  assert.match(out, /<speed Value="10"\/>/, '600 mm a minute is 10 mm a second');
  assert.match(out, /<numPasses Value="3"\/>/);
  assert.equal(out.match(/<runBlower Value="0"\/>/g).length, 2, 'LightBurn takes air as on unless told');
  assert.match(out, /<interval Value="0.1"\/>/);
  assert.match(out, /<crossHatch Value="1"\/>/);
  assert.match(out, /<CutSetting type="Cut">[\s\S]*<kerf Value="0.1"\/>[\s\S]*<forceConstantPower Value="1"\/>/);
  assert.equal(out.match(/Type="Path" CutIndex="0"/g).length, 2, 'the hole is a path of its own');
  assert.ok(out.includes('<VertList>V0 0c0x1c1x1V10 0c0x1c1x1V10 10c0x1c1x1V0 10c0x1c1x1</VertList>'));
  assert.ok(out.includes('<PrimList>L0 1L1 2L2 3L3 0</PrimList>'));
  assert.equal((out.match(/<Shape /g) || []).length, (out.match(/<\/Shape>/g) || []).length);
});

test('what would be off LightBurn\'s page is moved onto it', () => {
  const out = X.lbrn({ layers: [layer({ paths: X.lines([square(-5, 20, 10)], true) })] });
  assert.ok(out.includes('V0 20c'), 'only the way it was off');
});

test('more powers and speeds than LightBurn has layers is refused, with what to do', () => {
  const layers = Array.from({ length: 31 }, () => layer());
  assert.throws(() => X.lbrn({ layers }), /30 layers and this needs 31.*SVG/);
  const colours = X.svg({ name: 'n', layers }).match(/stroke="#[0-9a-f]{6}"/g);
  assert.equal(new Set(colours).size, 31, 'an SVG has a colour for each');
  assert.throws(() => X.svg({ name: 'n', layers: [] }), /nothing to export/);
});

test('outlines that overlap are joined, as LightBurn leaves an overlap empty', () => {
  const one = X.filled([square(0, 0, 10), square(5, 5, 10)]);
  assert.equal(one.length, 1);
  assert.ok(one[0].closed);
  assert.equal(X.filled([square(0, 0, 10), square(20, 0, 10)]).length, 2);
  assert.equal(X.filled([square(0, 0, 10), square(3, 3, 4).reverse()]).length, 2, 'a hole stays');
});

test('an SVG reads back into the Artwork tab the same size, fills as fills', () => {
  const out = X.svg({ name: 'a & b', layers: [
    layer({ mode: 'fill', paths: X.filled([square(0, 0, 40), square(10, 10, 20).reverse()]) }),
    layer({ paths: drawn('generateCircleProgram', { diameter: 30, cutType: 'outer' }) })] });
  const back = art.read(out, 'x.svg');
  near(back.width, 40, 0.02); near(back.height, 40, 0.02);
  assert.deepEqual(back.layers.map((l) => [l.color, l.mode]), [['#000000', 'fill'], ['#0000ff', 'line']]);
  assert.equal(back.layers[0].shapes[0].paths.length, 2);
});

test('outlines inside one another are told apart from ones side by side', () => {
  assert.equal(X.nested(X.lines([square(0, 0, 10), square(20, 0, 10)], true)), false);
  assert.equal(X.nested(X.lines([square(0, 0, 10), square(2, 2, 5)], true)), true);
});

test('the Export menu is not one of those a laser hides', () => {
  const read = (p) => require('node:fs').readFileSync(require('node:path').join(__dirname, '../quicklaser', p), 'utf8');
  assert.match(read('laser-only.css'), /\.qc-split-menu \{ display: none !important/);
  assert.doesNotMatch(read('export/export-menu.js'), /qc-split-menu/);
});
