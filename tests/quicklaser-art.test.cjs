// Artwork: an SVG file read into layers by colour, and the program that
// fills, follows or cuts each.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const T = require('../quicklaser/text/text-core.cjs')();
const A = require('../quicklaser/art/art-core.cjs')(T);

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} is not ${b}`);
const svg = (attrs, body) => `<?xml version="1.0"?><!-- drawn by hand --><svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;
const extent = (paths) => paths.reduce((b, p) => p.points.reduce((c, q) => ({
  x0: Math.min(c.x0, q.x), y0: Math.min(c.y0, q.y), x1: Math.max(c.x1, q.x), y1: Math.max(c.y1, q.y) }), b),
{ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
const layer = (power, feed, more) => ({ power, feed, ...more });
const code = (g) => g.split('\n').map((l) => l.replace(/\([^)]*\)/g, '').replace(/;.*$/, '').trim()).filter(Boolean);

test('the size is the file\'s: real units, or 96 to the inch, or Illustrator\'s 72', () => {
  const box = '<rect x="0" y="0" width="200" height="100" stroke="red" fill="none"/>';
  const mm = A.read(svg('width="100mm" height="50mm" viewBox="0 0 200 100"', box), 'a.svg');
  near(mm.width, 100, 1e-9, 'mm wide'); near(mm.height, 50, 1e-9, 'mm tall');
  assert.deepEqual(mm.page, { width: 100, height: 50 });
  const inch = A.read(svg('width="2in" viewBox="0 0 200 100"', box), 'a.svg');
  near(inch.width, 50.8, 1e-9, 'the height follows the width'); near(inch.height, 25.4, 1e-9, 'tall');
  const px = A.read(svg('viewBox="0 0 200 100"', box), 'a.svg');
  near(px.width, 200 * 25.4 / 96, 1e-9, 'px'); assert.equal(px.notes.dpi, 96);
  const bare = A.read(svg('width="200" height="100"', box), 'a.svg');
  near(bare.width, 200 * 25.4 / 96, 1e-9, 'no viewBox');
  const ai = A.read('<!-- Generator: Adobe Illustrator 27.0 -->' + svg('viewBox="0 0 200 100"', box), 'a.svg');
  near(ai.width, 200 * 25.4 / 72, 1e-9, 'points'); assert.equal(ai.notes.dpi, 72);
  // Illustrator saying mm is believed.
  near(A.read('<!-- Adobe Illustrator -->' + svg('width="100mm" height="50mm" viewBox="0 0 200 100"', box), 'a.svg').width, 100, 1e-9, 'mm');
  assert.throws(() => A.read('<html></html>', 'a.svg'), /not an SVG/);
  assert.throws(() => A.read('x', 'a.dxf'), /reads SVG/);
  assert.equal(A.reader('Drawing.SVG').name, 'SVG');
  assert.equal(A.reader('photo.png'), null);
});

test('shapes are sorted into layers by colour: the line\'s, or the fill\'s with no line', () => {
  const art = A.read(svg('width="100mm" height="100mm" viewBox="0 0 100 100"',
    '<style>.cut{fill:none;stroke:#F00} rect.mark, .other{stroke:rgb(0,0,255);fill:none}</style>' +
    '<rect class="cut" x="0" y="0" width="100" height="100"/>' +
    '<rect class="mark" x="10" y="10" width="20" height="20"/>' +
    '<circle cx="50" cy="50" r="10"/>' +
    '<g fill="#00f"><path d="M60 60h10v10z"/></g>' +
    '<path style="fill:none;stroke:red" d="M5 5L95 95"/>' +
    '<rect x="1" y="1" width="5" height="5" fill="none"/>' +
    '<g display="none"><rect width="500" height="500"/></g>' +
    '<defs><rect id="d" width="500" height="500"/></defs>' +
    '<text x="1" y="1">words</text><text> </text><image href="a.png" width="10" height="10"/>'), 'a.svg');
  assert.deepEqual(art.layers.map((l) => [l.color, l.mode, l.shapes.length]),
    [['#ff0000', 'line', 2], ['#0000ff', 'line', 2], ['#000000', 'fill', 1]]);
  assert.deepEqual([art.notes.text, art.notes.images], [1, 1], 'said, not drawn');
  near(art.width, 100, 1e-9, 'what is hidden or only defined is not there');
  // A layer mostly of filled shapes starts as a fill.
  const filled = A.read(svg('viewBox="0 0 10 10"', '<rect width="5" height="5" fill="#0a0"/><circle r="2" fill="#00aa00"/><path d="M0 0L5 5" stroke="#0a0"/>'), 'a.svg');
  assert.deepEqual(filled.layers.map((l) => [l.color, l.mode]), [['#00aa00', 'fill']]);
  // Filled shapes that share an outline's colour are layers of their own,
  // by the colour they are seen in: Affinity writes a hairline on each.
  const seen = A.read(svg('viewBox="0 0 10 10" style="fill-rule:evenodd"',
    '<path style="fill:#0073ff;fill-rule:nonzero;stroke:#f00;stroke-width:0.03px;" d="M0 0h5v5h-5z"/>' +
    '<path style="fill:#ff0009;fill-rule:nonzero;stroke:#f00;stroke-width:0.03px;" d="M2 2h5v5h-5z"/>' +
    '<path style="fill:none;stroke:#f00" d="M0 9h9"/>'), 'a.svg');
  assert.deepEqual(seen.layers.map((l) => [l.color, l.mode, l.shapes.length]),
    [['#0073ff', 'line', 1], ['#ff0009', 'line', 1], ['#ff0000', 'line', 1]]);
  // A straight line is black inside unless the file says otherwise: it is its line's colour.
  const straight = A.read(svg('viewBox="0 0 10 10"', '<line x1="0" y1="0" x2="9" y2="0" stroke="#f00"/><path d="M0 5h9" stroke="#00f"/><path d="M0 7h9"/>'), 'a.svg');
  assert.deepEqual(straight.layers.map((l) => [l.color, l.mode]), [['#ff0000', 'line'], ['#0000ff', 'line']]);
  assert.equal(A.colour('none'), null);
  assert.equal(A.colour('url(#grad)'), '#000000', 'still burned');
  assert.equal(A.colour('rgb(100%, 0%, 50%)'), '#ff0080');
});

test('transforms, copies and Y: up on the machine, down in the file', () => {
  const art = A.read(svg('width="100mm" height="100mm" viewBox="0 0 100 100"',
    '<defs><path id="tick" d="M0 0v10" stroke="#000"/></defs>' +
    '<g transform="translate(20 30) scale(2)"><rect x="0" y="0" width="10" height="5" stroke="#000" fill="none"/></g>' +
    '<use href="#tick" x="80" y="0"/>' +
    '<line x1="0" y1="100" x2="1" y2="100" stroke="#000" transform="rotate(90 0 100)"/>'), 'a.svg');
  const [rect, tick, line] = art.layers[0].shapes.map((s) => extent(s.paths));
  // The drawing spans x 0..80 and y 0..101 in the file; its front left is 0, 0.
  near(art.width, 80, 1e-9, 'wide'); near(art.height, 101, 1e-9, 'tall');
  assert.deepEqual([rect.x0, rect.x1], [20, 40]);
  near(rect.y1, 101 - 30, 1e-9, 'the top of the file is the back'); near(rect.y0, 101 - 40, 1e-9, 'scaled');
  near(tick.x0, 80, 1e-9, 'the copy is moved'); near(tick.y1 - tick.y0, 10, 1e-9, 'whole');
  near(line.y1 - line.y0, 1, 1e-9, 'turned upright'); near(line.x1 - line.x0, 0, 1e-9, 'upright');
  assert.deepEqual(A.transformOf('matrix(1 2 3 4 5 6)'), [1, 2, 3, 4, 5, 6]);
});

test('curves become straight pieces within the tolerance', () => {
  const circle = A.read(svg('width="40mm" height="40mm" viewBox="0 0 40 40"', '<circle cx="20" cy="20" r="20" stroke="#000" fill="none"/>'), 'a.svg').layers[0].shapes[0].paths[0];
  assert.ok(circle.closed && circle.points.length > 60);
  circle.points.forEach((p) => near(Math.hypot(p.x - 20, p.y - 20), 20, 0.021, 'on the circle'));
  const round = A.flatten('M10 0h80a10 10 0 0 1 10 10v30a10 10 0 0 1-10 10h-80a10 10 0 0 1-10-10v-30a10 10 0 0 1 10-10z', 0.02)[0];
  assert.ok(round.closed);
  near(Math.min(...round.points.map((p) => p.x)), 0, 1e-9, 'left'); near(Math.max(...round.points.map((p) => p.y)), 50, 1e-9, 'bottom');
  // Flags run together with the next number, as a minifier writes them.
  const tight = A.flatten('M0 0a5 5 0 015 5', 0.01)[0], loose = A.flatten('M0 0a5 5 0 0 1 5 5', 0.01)[0];
  assert.deepEqual(tight, loose);
  near(tight.points[tight.points.length - 1].x, 5, 1e-9, 'ends where it says');
  const curves = A.flatten('M0 0C0 10 10 10 10 0S20-10 20 0Q25 10 30 0T40 0', 0.01)[0];
  near(curves.points[curves.points.length - 1].x, 40, 1e-9, 'all the way');
  assert.ok(curves.points.some((p) => p.y > 7) && curves.points.some((p) => p.y < -7), 'S mirrors the last handle');
  assert.deepEqual(A.flatten('M0 0 10 0 10 10z m20 0h5', 0.01).map((l) => [l.points.length, l.closed]), [[3, true], [2, false]]);
});

// How many pieces of a fill's row burn at height y.
const piecesAt = (job, y) => {
  const rows = job.layers[0].fill.filter((sweep) => Math.abs(sweep[0][0].y - y) < 0.06);
  assert.ok(rows.length, 'a row near ' + y);
  return rows[0].length;
};
const fillOf = (body) => {
  const art = A.read(svg('width="40mm" height="40mm" viewBox="0 0 40 40"', body), 'a.svg');
  return A.build(art, { scale: 1, beam: 0.1, layers: { '#000000': layer(300, 3000, { mode: 'fill' }) } });
};

test('a fill leaves holes open and merges what overlaps', () => {
  // A ring, its hole drawn the other way round.
  assert.equal(piecesAt(fillOf('<path d="M0 0h40v40h-40zM10 10v20h20v-20z"/>'), 20), 2, 'wound the other way');
  // The same way round, with evenodd.
  assert.equal(piecesAt(fillOf('<path fill-rule="evenodd" d="M0 0h40v40h-40zM10 10h20v20h-20z"/>'), 20), 2, 'evenodd');
  assert.equal(piecesAt(fillOf('<path style="fill-rule:evenodd" d="M0 0h40v40h-40zM10 10h20v20h-20zM15 15h10v10h-10z"/>'), 20), 3, 'an island in the hole');
  // The same way round without it: filled, as a browser shows it.
  assert.equal(piecesAt(fillOf('<path d="M0 0h40v40h-40zM10 10h20v20h-20z"/>'), 20), 1, 'nonzero');
  // A shape on top of another, drawn either way round: one piece.
  assert.equal(piecesAt(fillOf('<rect width="40" height="40"/><path d="M10 10v20h20v-20z"/>'), 20), 1, 'two shapes');
  // Something in the hole of another shape is filled.
  assert.equal(piecesAt(fillOf('<path d="M0 0h40v40h-40zM10 10v20h20v-20z"/><rect x="18" y="18" width="4" height="4"/>'), 20), 3, 'in the hole');
  // Mirrored, the hole is still a hole.
  const art = A.read(svg('width="40mm" height="40mm" viewBox="0 0 40 40"', '<path d="M0 0h30v40h-30zM5 10v20h10v-20z"/>'), 'a.svg');
  const flipped = A.build(art, { scale: 1, mirror: true, beam: 0.1, layers: { '#000000': layer(300, 3000, { mode: 'fill' }) } });
  assert.equal(piecesAt(flipped, 20), 2, 'mirrored');
  const row = flipped.layers[0].fill.filter((s) => Math.abs(s[0][0].y - 20) < 0.06)[0];
  const xs = row.flat().map((p) => p.x).sort((a, b) => a - b);
  near(xs[1], 15, 0.06, 'the hole is on the other side'); near(xs[2], 25, 0.06, 'the hole is on the other side');
});

test('size, angle and the point at X0 Y0', () => {
  const art = A.read(svg('width="40mm" height="20mm" viewBox="0 0 40 20"', '<rect width="40" height="20" stroke="#f00" fill="none"/>'), 'a.svg');
  const set = { layers: { '#ff0000': layer(500, 600) }, beam: 0.1 };
  assert.deepEqual(A.build(art, { ...set, scale: 1 }).box, { x0: 0, y0: 0, x1: 40, y1: 20 });
  const big = A.build(art, { ...set, scale: 2.5, origin: 'center', offsetX: 5 }).box;
  [[big.x0, -45], [big.x1, 55], [big.y0, -25], [big.y1, 25]].forEach(([a, b]) => near(a, b, 1e-9, 'scaled about the middle'));
  const turned = A.build(art, { ...set, scale: 1, angle: 90, origin: 'back-right' }).box;
  [[turned.x0, -20], [turned.x1, 0], [turned.y0, -40], [turned.y1, 0]].forEach(([a, b]) => near(a, b, 1e-9, 'turned'));
  assert.match(A.check(null, {}), /Choose a file/);
  assert.match(A.check(art, { scale: 1, layers: { '#ff0000': layer(0, 600) } }), /Layer 1 needs a Power/);
  assert.match(A.check(art, { scale: 1, layers: { '#ff0000': layer(500, 0) } }), /Layer 1 needs a Speed/);
  assert.match(A.check(art, { scale: 1, layers: { '#ff0000': { mode: 'off' } } }), /Every layer is off/);
  assert.match(A.check(art, { scale: 0, layers: {} }), /Width/);
});

test('lines are followed nearest first, what is inside an outline before the outline', () => {
  const sq = (x, y, s) => ({ closed: true, points: [{ x, y }, { x: x + s, y }, { x: x + s, y: y + s }, { x, y: y + s }] });
  const outer = sq(0, 0, 100), hole = sq(40, 40, 10), far = sq(200, 0, 10), inner = sq(42, 42, 2);
  const line = { closed: false, points: [{ x: 150, y: 5 }, { x: 120, y: 5 }] };
  const went = A.order([outer, hole, far, line, inner]);
  const name = (p) => p.points.length === 2 ? 'line' : [outer, hole, far, inner].map((q, i) => q.points.some((r) => r === p.points[0]) ? ['outer', 'hole', 'far', 'inner'][i] : '').join('');
  assert.deepEqual(went.map(name), ['inner', 'hole', 'outer', 'line', 'far']);
  assert.deepEqual(went[3].points[0], { x: 120, y: 5 }, 'an open line from its nearer end');
});

const mixed = () => A.read(svg('width="60mm" height="40mm" viewBox="0 0 60 40"',
  '<rect width="60" height="40" fill="none" stroke="#f00"/>' +
  '<rect x="10" y="10" width="20" height="20" fill="#000"/>' +
  '<path d="M40 10L50 30" fill="none" stroke="#00f"/>'), 'a.svg');
const all = { '#ff0000': layer(1000, 300, { mode: 'cut', passes: 3 }), '#000000': layer(300, 3000), '#0000ff': layer(200, 1200, { passes: 2 }) };

test('the program: fills, then lines, then cuts, each at its own power and speed', () => {
  const art = mixed();
  const job = A.build(art, { scale: 1, beam: 0.1, layers: all });
  assert.deepEqual(job.layers.map((l) => l.mode), ['fill', 'line', 'cut']);
  const g = A.gcode(job, { imperial: false, beam: 0.1, name: 'badge (v2).svg' }), lines = code(g);
  assert.match(g, /^\(QuickLaser: Artwork\)\n\(File: badge \[v2\]\.svg\)\n\(Size: 60\.000 x 40\.000mm\)/);
  assert.match(g, /\(Layer 3 #ff0000: cut, S1000 at F300, 3 passes\)/);
  assert.deepEqual(lines.filter((l) => /^M[345]\b/.test(l)), ['M4 S300', 'M4 S200', 'M3 S1000', 'M5']);
  assert.ok(!/NaN|undefined/.test(g));
  assert.deepEqual(lines.filter((w) => /Z-?[\d.]|\bM6\b|\$SAFEZ|\bG53\b/.test(w)), [], 'Z is never moved');
  assert.equal(lines[lines.length - 1], 'M30');
  // Each layer says its speed once, on its first burn.
  assert.deepEqual(lines.filter((l) => /F[\d.]+/.test(l)).map((l) => /F([\d.]+)/.exec(l)[1]), ['3000', '1200', '300']);
  // The fill: every row inside the square, half a beam in, with overscan either side.
  const from = lines.indexOf('M4 S300'), to = lines.indexOf('M4 S200');
  const burned = lines.slice(from, to).filter((l) => / S300$/.test(l) || (/^G1/.test(l) && !/ S0$/.test(l) && !/F3000/.test(l)));
  assert.ok(burned.length > 190, '0.1 mm apart over 20 mm');
  const fillX = lines.slice(from, to).filter((l) => /^G1/.test(l)).map((l) => +/X(-?[\d.]+)/.exec(l)[1]);
  near(Math.min(...fillX), 10.05 - 1.25, 1e-6, 'overscan: 2.5% of 50 mm/s'); near(Math.max(...fillX), 29.95 + 1.25, 1e-6, 'overscan');
  // The line twice, one after the other; the outline three times.
  const mark = lines.slice(to, lines.indexOf('M3 S1000'));
  assert.equal(mark.filter((l) => /^G0 /.test(l)).length, 2);
  const cut = lines.slice(lines.indexOf('M3 S1000'));
  assert.equal(cut.filter((l) => /^G0 /.test(l)).length, 3);
  assert.equal(cut.filter((l) => /^G1 /.test(l)).length, 12, 'four sides, three times, back to the start');
  assert.ok(A.runSeconds(job) > 60);
  // In inches.
  const inch = A.gcode(job, { imperial: true, beam: 0.1 });
  assert.match(inch, /\(Size: 2\.3622 x 1\.5748inch\)/);
  assert.match(inch, /G20 ; Imperial units/);
  assert.match(inch, /\(Layer 1 #000000: fill, S300 at F118\.1102, 1 pass\)/);
  // A layer that is off is not in it, and not in the size.
  const less = A.build(art, { scale: 1, beam: 0.1, layers: { ...all, '#ff0000': { mode: 'off' } } });
  assert.deepEqual(less.layers.map((l) => l.color), ['#000000', '#0000ff']);
  near(less.box.x1 - less.box.x0, 40, 1e-9, 'only what is burned');
  // Coolant and the lift, as the other tabs have them.
  const air = A.gcode(job, { imperial: false, beam: 0.1, mistM7: true, liftLine: 'G53 G0 Z-5 ; Lift to safe Z' });
  assert.ok(air.indexOf('M7 ;') < air.indexOf('M4 S300') && air.indexOf('M9 ;') > air.indexOf('M5 ;') && air.indexOf('G53 G0 Z-5') > air.indexOf('M9 ;'));
});

test('a filled layer has the Scanning Offset of its own speed', () => {
  const art = A.read(svg('width="40mm" height="10mm" viewBox="0 0 40 10"',
    '<rect width="10" height="10" fill="#000"/><rect x="30" width="10" height="10" fill="#f00"/>'), 'a.svg');
  const fill = { bidirectional: true, overscanOn: false, scanOffset: [{ feed: 6000, mm: 0.6 }] };
  const job = A.build(art, { scale: 1, beam: 0.1, fill, layers: { '#000000': layer(300, 6000), '#ff0000': layer(300, 3000) } });
  const g = A.gcode(job, { imperial: false, beam: 0.1, fill });
  assert.match(g, /\(Layer 1 #000000: fill\)\n\(Scanning Offset: 0\.6mm\)/);
  assert.match(g, /\(Layer 2 #ff0000: fill\)\n\(Scanning Offset: 0\.3mm\)/);
  const plain = A.gcode(job, { imperial: false, beam: 0.1, fill: { ...fill, scanOffset: [] } });
  const firstBurn = (program, at) => +/G0 X(-?[\d.]+)/.exec(program.slice(program.indexOf(at)))[1];
  near(firstBurn(g, '(Layer 1 #000000: fill)') - firstBurn(plain, '(Layer 1 #000000: fill)'), 0.6, 1e-9, 'sent further on, going +X');
  near(firstBurn(g, '(Layer 2 #ff0000: fill)') - firstBurn(plain, '(Layer 2 #ff0000: fill)'), 0.3, 1e-9, 'half as far at half the speed');
});

test('too much to burn is refused, with words', () => {
  const art = A.read(svg('width="40mm" height="40mm" viewBox="0 0 40 40"', '<rect width="40" height="40"/>'), 'a.svg');
  assert.throws(() => A.build(art, { scale: 200, beam: 0.1, layers: { '#000000': layer(300, 3000) } }), /too many lines/);
});

test('the built dialog has the Artwork tab once, after the tabs it builds on', () => {
  const { build } = require('../quicklaser/build.cjs');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'quicklaser-art-'));
  try {
    const html = fs.readFileSync(path.join(build(out, { makeZip: false }).folder, 'config.html'), 'utf8');
    assert.equal(html.split('var qlArt = (function() {').length, 2);
    assert.equal(html.split('function makeQuickLaserArt(text) {').length, 2);
    assert.ok(html.indexOf('var qlGrid = (function() {') < html.indexOf('function makeQuickLaserArt(text) {'));
    assert.ok(html.indexOf('var qlArt = (function() {') < html.indexOf('nav.appendChild(tab(\'art\'))'), 'in the sidebar');
    assert.ok(html.includes('.qc-content[data-view="art"] #ql-fill-card'), 'Fill Settings show on it');
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
