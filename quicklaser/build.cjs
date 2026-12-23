#!/usr/bin/env node
// Builds the QuickLaser plugin from the QuickCut sources in this repository.
//
// The sources keep QuickCut's names, so merging QuickCut's updates stays
// clean. QuickLaser's identity (quicklaser/plugin.json) and its laser-only
// layer (laser-only.js / .css) are put on here, in the built copy, as are its
// Text tab (text/), its Test Grid tab (grid/), its Artwork tab (art/), its Ruler and Grid tabs (ruler/), its Fill (fill/), its
// speed and length units (speed/, units/), its percent power (power/), its Material Settings (material/) and its Export (export/), with their libraries (vendor/) and fonts (fonts/).
//
//   node quicklaser/build.cjs
//
// writes quicklaser/dist/com.stmoha.quicklaser/ and a zip of it.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const ROOT = path.join(__dirname, '..');
const info = require('./plugin.json');

const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');

// QuickCut's name and ids, for QuickLaser's. Only the whole word "QuickCut":
// code names such as makeQuickCutGenerator stay.
function rename(text) {
  return text
    .replace(/com\.ncsender\.quickcut/g, info.id)
    .replace(/ncsender\.quickcut\./g, 'ncsender.quicklaser.')
    .replace(/(?<![A-Za-z0-9_$])QuickCut(?![A-Za-z0-9_$])/g, info.name);
}

// Puts `block` before `anchor`, which must be in `text` exactly once.
function insertBefore(text, anchor, block, what) {
  const at = text.indexOf(anchor);
  if (at < 0 || text.indexOf(anchor, at + 1) >= 0) {
    throw new Error('config.html: expected one ' + what + ' to put the laser-only layer before. ' +
      'QuickCut has changed its layout: update quicklaser/build.cjs.');
  }
  return text.slice(0, at) + block + text.slice(at);
}

// Words of QuickCut's that a layer added at the end can't reach. Each must
// still be there: [what QuickCut says, what QuickLaser says].
const WORDS = [
  ["clearing: 'pocket'", "clearing: 'fill'"],
  ["'Not with Pocket yet", "'Not with Fill yet"],
  ['inner/outer/clearing', 'inner/outer/fill'],
  // A star can't be pocketed with a bit; a laser fills one.
  ["clearOpt.hidden = clearOpt.disabled = star;", "clearOpt.hidden = clearOpt.disabled = false;"],
  ["if (star && $('qc-poly-cut-type').value === 'clearing') {", "if (false) {"]
];
function reword(html) {
  return WORDS.reduce((out, [from, to]) => {
    if (!out.includes(from)) throw new Error('config.html no longer says ' + from + ': update WORDS in quicklaser/build.cjs.');
    return out.split(from).join(to);
  }, html);
}

// The unit button's style, from the copy of ncsender-unit-switch kept here:
// said more specifically than ncSender's own button style.
function unitSwitchCss() {
  return '  /* QuickLaser: the unit beside a speed or a length, which a tap changes (ncsender-unit-switch). */\n' +
    require('./sync-unit-switch.cjs').load().css('.qc-wrapper').replace(/^(?=.)/gm, '  ');
}

function dialog() {
  let html = reword(rename(read('config.html')));
  // The version, under the title, as other plugins show theirs.
  html = insertBefore(html, '<span class="qc-sidebar-unit" data-unit-badge>',
    '<span class="ql-version">v' + info.version + '</span>\n        ', 'unit badge');
  html = insertBefore(html, '\n<script>\n(function() {\n',
    '\n<style>\n' + read('quicklaser/laser-only.css') + read('quicklaser/text/text-tab.css') + read('quicklaser/grid/grid-tab.css') + read('quicklaser/art/art-tab.css') + read('quicklaser/ruler/ruler-tab.css') +
      read('quicklaser/fill/fill-card.css') + read('quicklaser/material/material-card.css') + unitSwitchCss() + read('quicklaser/power/power-percent.css') + read('quicklaser/export/export-menu.css') + '</style>', 'dialog <script>');
  html = insertBefore(html, '\n  init();\n})();\n',
    '\n' + read('quicklaser/laser-only.js') + read('quicklaser/cutter/cutter-laser.js') +
    '\n  var QL_VERSION = ' + JSON.stringify(info.version) + ', QL_ID = ' + JSON.stringify(info.id) + ';\n' +
    read('quicklaser/units/unit-switch.global.js') + read('quicklaser/speed/speed-units.js') + read('quicklaser/units/length-units.js') +
    read('quicklaser/material/laser-feeds.global.js') + read('quicklaser/laser-spindle.js') + read('quicklaser/machine-accel.js') +
    read('quicklaser/power/power-core.cjs') + read('quicklaser/power/power-percent.js') +
    read('quicklaser/text/text-core.cjs') + read('quicklaser/fill/fill-card.js') +
    read('quicklaser/material/material-core.cjs') + read('quicklaser/material/material-card.js') +
    read('quicklaser/text/text-tab.js') +
    read('quicklaser/grid/grid-core.cjs') + read('quicklaser/grid/grid-tab.js') +
    read('quicklaser/art/art-core.cjs') + read('quicklaser/art/art-tab.js') +
    read('quicklaser/ruler/ruler-core.cjs') + read('quicklaser/ruler/ruler-tab.js') +
    read('quicklaser/fill/scan-test.cjs') + read('quicklaser/fill/scan-offset.js') +
    read('quicklaser/fill/shape-fill.cjs') + read('quicklaser/fill/shapes.js') +
    read('quicklaser/export/export-core.cjs') + read('quicklaser/export/export-menu.js') +
    read('quicklaser/sidebar.js') + read('quicklaser/launch.js'), 'init() call');
  // When the page's scripts began, for launch.js to time the opening from.
  return '<script>window.qlOpenedAt = performance.now();</script>\n' + html;
}

function manifest() {
  const base = JSON.parse(read('manifest.json'));
  return Object.assign({}, base, {
    id: info.id,
    // The Plugin Manager's card: it turns "(Beta)" into a tag.
    name: info.listedName,
    version: info.version,
    author: info.author,
    description: info.description + ' Built on QuickCut ' + base.version + '.',
    repository: info.repository,
    icon: info.icon,
    toolMenu: base.toolMenu.map((t) => Object.assign({}, t, { label: info.name, icon: info.icon }))
  });
}

// The plugin's files: name in the plugin folder -> contents.
function files() {
  const out = {
    'manifest.json': JSON.stringify(manifest(), null, 2) + '\n',
    'config.html': dialog(),
    'README.md': read('.github/README.md'),
    // QuickLaser's own icon, so the two are told apart in ncSender. It sits at
    // the same path as in the repository, where the plugin registry reads it.
    [info.icon]: fs.readFileSync(path.join(ROOT, info.icon)),
    'LICENSE': read('LICENSE'),
    'LICENSE-GPL-3.0': read('LICENSE-GPL-3.0')
  };
  for (const f of fs.readdirSync(path.join(ROOT, 'lib')).sort()) out['lib/' + f] = rename(read('lib/' + f));
  // The Text tab fetches these as it needs them; byte for byte, with their licences.
  for (const dir of ['vendor', 'fonts']) {
    for (const f of fs.readdirSync(path.join(__dirname, dir)).sort()) out[dir + '/' + f] = fs.readFileSync(path.join(__dirname, dir, f));
  }
  return out;
}

// ------------------------------------------------------------------ zip

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function zip(entries, folder, when = new Date()) {
  // Files must be dated when they were built. ncSender's browser caches a
  // plugin's icon by its file date: an old one is kept for years, and a new
  // icon never shows.
  const dosTime = (when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1);
  const dosDate = ((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate();
  const locals = [], central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = Buffer.from(content), packed = zlib.deflateRawSync(data, { level: 9 });
    const id = Buffer.from(folder + '/' + name);
    // version, flags, method (8: deflate), time, date, crc, sizes, name length
    const meta = Buffer.alloc(24);
    meta.writeUInt16LE(20, 0);
    meta.writeUInt16LE(8, 4);
    meta.writeUInt16LE(dosTime, 6);
    meta.writeUInt16LE(dosDate, 8);
    meta.writeUInt32LE(crc32(data), 10);
    meta.writeUInt32LE(packed.length, 14);
    meta.writeUInt32LE(data.length, 18);
    meta.writeUInt16LE(id.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), meta, Buffer.alloc(2), id, packed]);
    const entry = Buffer.alloc(16);
    entry.writeUInt32LE(offset, 12);
    central.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), meta, entry, id]));
    locals.push(local);
    offset += local.length;
  }
  const dir = Buffer.concat(central), end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(central.length, 8);
  end.writeUInt16LE(central.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat(locals.concat(dir, end));
}

// --------------------------------------------------------------- build

function build(outDir = path.join(__dirname, 'dist'), { makeZip = true } = {}) {
  const entries = files(), folder = path.join(outDir, info.id);
  fs.rmSync(folder, { recursive: true, force: true });
  for (const [name, content] of Object.entries(entries)) {
    fs.mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    fs.writeFileSync(path.join(folder, name), content);
  }
  let zipPath = null;
  if (makeZip) {
    zipPath = path.join(outDir, info.id + '_' + info.version + '.zip');
    fs.writeFileSync(zipPath, zip(entries, info.id));
  }
  return { folder, zipPath };
}

module.exports = { build, rename, info };

if (require.main === module) {
  const { folder, zipPath } = build();
  console.log('Built ' + info.name + ' ' + info.version + '\n  ' + folder + '\n  ' + zipPath);
}
