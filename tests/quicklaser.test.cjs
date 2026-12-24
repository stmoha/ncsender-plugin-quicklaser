// QuickLaser is QuickCut's sources with its own identity and a laser-only
// layer, put on by quicklaser/build.cjs. These check the built plugin, and
// fail when QuickCut gains something nobody has decided about for a laser.
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { build, info } = require('../quicklaser/build.cjs');

const ROOT = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'quicklaser-'));
after(() => fs.rmSync(out, { recursive: true, force: true }));
const { folder, zipPath } = build(out);
const built = (p) => fs.readFileSync(path.join(folder, p), 'utf8');
const html = built('config.html');
const overlay = read('quicklaser/laser-only.js');
const { makeQuickCutGenerator } = require(path.join(folder, 'lib/quickcut-gcode.cjs'));

test('the built plugin has its own name, id and storage', () => {
  const manifest = JSON.parse(built('manifest.json'));
  assert.equal(manifest.id, 'com.stmoha.quicklaser');
  assert.equal(manifest.name, 'QuickLaser (Beta)');
  assert.equal(manifest.version, info.version);
  assert.deepEqual(manifest.toolMenu.map((t) => [t.label, t.icon]), [['QuickLaser', manifest.icon]]);
  assert.match(manifest.description, /Built on QuickCut \d+\.\d+\.\d+\./);
  // Nothing left that would read or write QuickCut's settings.
  assert.doesNotMatch(html, /com\.ncsender\.quickcut|ncsender\.quickcut\./);
  assert.match(html, /\/api\/plugins\/com\.stmoha\.quicklaser\/settings/);
  // Nor anything that asks under the id it had up to 0.5.4.
  assert.doesNotMatch(html + built('lib/quickcut-gcode.cjs'), /com\.ncsender\.quicklaser/);
  assert.ok(html.includes('QL_ID = "com.stmoha.quicklaser"'));
  // Its programs are saved, and loaded again, under its own name.
  const block = '(QuickLaser settings - used by Load)';
  assert.ok(html.includes(block) && built('lib/quickcut-gcode.cjs').includes(block));
  assert.ok(html.includes('<span class="qc-sidebar-title">QuickLaser<'));
  assert.ok(html.includes('<span class="ql-version">v' + info.version + '</span>'), 'the version, under the title');
});

test('the built plugin wears its own icon, not QuickCut\'s', () => {
  const icon = fs.readFileSync(path.join(folder, JSON.parse(built('manifest.json')).icon));
  assert.ok(icon.equals(fs.readFileSync(path.join(ROOT, 'quicklaser/logo.png'))));
  assert.ok(!icon.equals(fs.readFileSync(path.join(ROOT, 'logo.png'))));
});

test('the zip holds the plugin under its id', () => {
  const zip = fs.readFileSync(zipPath);
  assert.equal(zip.readUInt32LE(0), 0x04034b50);
  // Dated now: ncSender serves the icon with its file date, and a browser
  // keeps one dated long ago for years.
  const d = zip.readUInt16LE(12);
  const dated = new Date(1980 + (d >> 9), ((d >> 5) & 15) - 1, d & 31);
  assert.ok(Math.abs(Date.now() - dated) < 2 * 86400e3, 'zip entries are dated ' + dated.toDateString());
  for (const f of ['manifest.json', 'config.html', 'quicklaser/logo.png', 'README.md', 'LICENSE-GPL-3.0', 'lib/quickcut-gcode.cjs']) {
    assert.ok(zip.includes(Buffer.from('com.stmoha.quicklaser/' + f)), f);
  }
});

// ncSender's plugin registry turns a release down for any of these
// (siganberg/ncSender.plugins-registry, bot/review.py).
test('the plugin registry can list it', () => {
  const m = JSON.parse(built('manifest.json'));
  for (const field of ['id', 'name', 'version', 'description', 'icon', 'repository', 'minAppVersion', 'platforms']) {
    assert.ok(m[field], field);
  }
  assert.match(m.id, /^[A-Za-z0-9][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)+$/);
  assert.ok(!m.id.startsWith('com.ncsender.'), 'kept for ncSender\'s own plugins');
  assert.match(m.repository, /^https:\/\/github\.com\/stmoha\//);
  // Releases are tagged v<version>.
  assert.match(m.version, /^\d+\.\d+\.\d+$/);
  // The card's picture is read from the repository at the release's tag.
  assert.ok(fs.existsSync(path.join(ROOT, m.icon)), m.icon);
});

test('a v* tag here does not set off QuickCut\'s release', () => {
  const dir = path.join(ROOT, '.github/workflows');
  const tagged = fs.readdirSync(dir).filter((f) => /^ +(tags:|release:\n +types:)/m.test(read('.github/workflows/' + f).split('\njobs:')[0]));
  assert.deepEqual(tagged, ['release-build.yml'], 'a workflow that releases set off: limit it to QuickCut\'s repository');
  const jobs = read('.github/workflows/release-build.yml').split('\njobs:\n')[1].split(/^(?=  [\w-]+:$)/m).filter(Boolean);
  for (const job of jobs) assert.match(job, /^    if: github\.repository == 'siganberg\/ncsender-plugin-quickcut'$/m);
});

test('the laser-only layer goes in once, and what it replaces still exists', () => {
  assert.equal(html.split(overlay).length, 2, 'once');
  assert.ok(html.indexOf(overlay) < html.lastIndexOf('\n  init();\n'), 'before init');
  const source = read('config.html');
  const replaced = [...overlay.matchAll(/^\s*(\w+) = function\b/gm)].map((m) => m[1]);
  assert.ok(replaced.includes('laserOn') && replaced.length >= 4, replaced.join(', '));
  for (const name of replaced) {
    assert.match(source, new RegExp('function ' + name + '\\('), name + ' is gone from QuickCut: the layer no longer replaces anything');
  }
  for (const name of ['HELP_TOPICS', 'HELP_SHARED', 'HELP_ORDER', 'HELP_DEPTH', 'HELP_CHAMFER', 'HELP_TABS', 'HELP_CORNER_RELIEF', 'LASER_NO_TABS', 'ROOT']) {
    assert.match(source, new RegExp('var ' + name + '\\b'), name);
  }
});

test('what the laser-only styles hide is still there to hide', () => {
  const source = read('config.html'), css = read('quicklaser/laser-only.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(html.includes(read('quicklaser/laser-only.css')));
  for (const [, name] of css.matchAll(/\.(qc-[\w-]+)/g)) {
    assert.match(source, new RegExp('class(Name)?="[^"]*\\b' + name + '\\b|classList\\.\\w+\\(\'' + name + '\'|className = \'[^\']*\\b' + name + '\\b'), name);
  }
});

test('the dialog shows as soon as it is wired, and says it is opening until then', () => {
  const source = read('config.html');
  // What launch.js replaces, and where it must come in QuickCut's opening.
  // Every function launch.js replaces must still be QuickCut's (or our own), by that name.
  const replaced = [...read('quicklaser/launch.js').matchAll(/^ {4}([A-Za-z]+) = (?:step\(|later\(|function)/gm)].map((m) => m[1]);
  assert.ok(replaced.length >= 20, 'found ' + replaced.length);
  for (const name of replaced) assert.match(source, new RegExp('function ' + name + '\\('), name);
  assert.match(source, /\n    wireIdlePause\(\);\n[\s\S]*?Promise\.all\(\[toolsRead/, 'the last thing wired before the wait');
  assert.match(source, /firmware fetch failed[^\n]*\n    }\n    renderOriginPickers\(\);\n/, 'the first thing after the reads, for the timing');
  assert.equal(html.split(read('quicklaser/launch.js')).length, 2, 'once');
  assert.ok(html.startsWith('<script>window.qlOpenedAt = performance.now();</script>'));
  assert.ok(html.includes('.qc-wrapper.qc-loading::after'));
});

test('a tab not drawn while opening is drawn when it is picked', () => {
  const source = read('config.html');
  const from = source.indexOf('  function switchTab(target) {'), switching = source.slice(from, source.indexOf('\n  }\n', from));
  const skipped = [...read('quicklaser/launch.js').matchAll(/^ {4}(\w+) = later\('(\w+)', \1\);$/gm)];
  assert.equal(skipped.length, 10);
  for (const [, draw, view] of skipped) {
    assert.match(switching, new RegExp("target === '" + view + "'\\) (setTimeout\\(|\\{ updateCornerHint\\(\\); )?" + draw + '\\b'), view);
  }
});

test('the built dialog script parses', () => {
  const scripts = [...html.matchAll(/<script>\n([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length > 0);
  for (const s of scripts) new Function(s[1].replace(/__SERVER_PORT__/g, '1').replace(/__INITIAL_CONFIG__/g, '{}'));
});

// QuickCut can add a tab or a shape at any release. Each one has to be
// looked at: does it work with a laser, or does it need a bit?
test('every tab and shape in the sidebar has been decided for a laser', () => {
  const tabs = [...new Set([...html.matchAll(/class="qc-nav-btn[^"]*"[^>]*?data-tab="([\w-]+)"/g)].map((m) => m[1]))];
  const kinds = [...new Set([...html.matchAll(/class="qc-nav-btn[^"]*"[^>]*?data-kind="([\w-]+)"/g)].map((m) => m[1]))];
  const laser = ['cutter', 'rectangle', 'circle', 'polygon', 'slot'];
  const needsABit = Object.keys(new Function('return ' + /var LASER_NO_TABS = (\{[\s\S]*?\n  \});/.exec(html)[1])())
    .concat([...read('quicklaser/laser-only.js').matchAll(/LASER_NO_TABS\.(\w+) = '/g)].map((m) => m[1]));
  assert.deepEqual(tabs.filter((t) => !laser.includes(t) && !needsABit.includes(t)), [], 'new tab(s)');
  assert.deepEqual(kinds.filter((k) => !['rectangle', 'triangle', 'ellipse', 'polygon', 'star', 'trapezoid', 'arch'].includes(k)), [], 'new shape(s)');
});

const common = {
  origin: 'center', bitDiameter: 0.2, depth: 3, depthOfCut: 1, feedRate: 800, plungeFeedRate: 200,
  spindleRpm: 800, spindleDelay: 2, mistM7: false, floodM8: false, safeZHeightMm: -5,
  straightIn: 'laser', passes: 2
};
const star = { kind: 'star', sides: 5, diameter: 60, radius: 30, innerDiameter: 30, startAngleDeg: 0, cornerRadius: 0 };
// Trapezoid, Triangle, Arch and Ellipse come through Rectangle; Star through Polygon.
const CASES = {
  generateRectangleProgram: [
    { width: 50, height: 30, cornerRadius: 4 },
    { kind: 'triangle', triangle: { base: 100, left: 80, right: 60 }, cornerRadius: 0 },
    { kind: 'ellipse', width: 120, height: 60, cornerRadius: 0 },
    { kind: 'arch', width: 80, height: 100, archRise: 40, archStyle: 'round', cornerRadius: 0 },
    { kind: 'arch', width: 80, height: 100, archRise: 60, archStyle: 'pointed', cornerRadius: 0 },
    { kind: 'trapezoid', width: 80, topWidth: 50, height: 40, cornerRadius: 0 }
  ],
  generateRectangleClearingProgram: [{ width: 50, height: 30, cornerRadius: 0, stepoverPct: 40 }],
  generateCircleProgram: [{ diameter: 30 }],
  generateCircleClearingProgram: [{ diameter: 30, stepoverPct: 40 }],
  generatePolygonProgram: [{ sides: 6, radius: 20 }, star],
  generatePolygonClearingProgram: [{ sides: 6, radius: 20, stepoverPct: 40 }],
  generateSlotProgram: [
    { slotType: 'straight', length: 60, width: 10, angleDeg: 0 },
    { slotType: 'arc', radius: 50, startAngleDeg: 45, sweepDeg: 90, width: 10 }
  ],
  generateCutterProgram: [{ axis: 'x', targetSize: 100, cuttingLength: 200, cutDirection: 'conventional' }]
};

test('every program generator has been decided for a laser', () => {
  const needsABit = ['generateDrillProgram', 'generateKeyholeProgram', 'generatePlanerProgram', 'generateJointerProgram', 'generateCornerProgram'];
  const unknown = Object.keys(makeQuickCutGenerator(false)).filter((k) =>
    /^generate\w*Program$/.test(k) && !/Chamfer/.test(k) && !needsABit.includes(k) && !CASES[k]);
  assert.deepEqual(unknown, [], 'new generator(s): add a case here, or list them as needing a bit');
});

[false, true].forEach((imperial) => {
  test('no QuickLaser program moves Z or changes tools, ' + (imperial ? 'inches' : 'mm'), () => {
    const gen = makeQuickCutGenerator(imperial);
    for (const [name, cases] of Object.entries(CASES)) {
      cases.forEach((params, i) => {
        for (const cutType of ['outer', 'inner']) {
          const g = gen[name]({ ...common, cutType, ...params });
          const what = name + ' case ' + i + ' ' + cutType;
          const words = g.split('\n').map((l) => l.replace(/\([^)]*\)/g, '').replace(/;.*$/, '').trim()).filter(Boolean);
          assert.ok(words.some((w) => /^G[123]\b/.test(w)), what + ' cuts something');
          assert.deepEqual(words.filter((w) => /Z-?[\d.]|\bM6\b|\$SAFEZ|\bG53\b/.test(w)), [], what);
          assert.match(g, /^\(QuickLaser: /, what);
        }
      });
    }
  });
});
