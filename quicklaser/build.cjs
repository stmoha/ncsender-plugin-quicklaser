#!/usr/bin/env node
// Builds the QuickLaser plugin from the QuickCut sources in this repository.
//
// The sources keep QuickCut's names, so merging QuickCut's updates stays
// clean. QuickLaser's identity (quicklaser/plugin.json) and its laser-only
// layer (laser-only.js / .css) are put on here, in the built copy.
//
//   node quicklaser/build.cjs
//
// writes quicklaser/dist/com.ncsender.quicklaser/ and a zip of it.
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

function dialog() {
  let html = rename(read('config.html'));
  html = insertBefore(html, '\n<script>\n(function() {\n',
    '\n<style>\n' + read('quicklaser/laser-only.css') + '</style>', 'dialog <script>');
  html = insertBefore(html, '\n  init();\n})();\n',
    '\n' + read('quicklaser/laser-only.js'), 'init() call');
  return html;
}

function manifest() {
  const base = JSON.parse(read('manifest.json'));
  return Object.assign({}, base, {
    id: info.id,
    name: info.name,
    version: info.version,
    author: info.author,
    description: info.description + ' Built on QuickCut ' + base.version + '.',
    repository: info.repository,
    toolMenu: base.toolMenu.map((t) => Object.assign({}, t, { label: info.name }))
  });
}

// The plugin's files: name in the plugin folder -> contents.
function files() {
  const out = {
    'manifest.json': JSON.stringify(manifest(), null, 2) + '\n',
    'config.html': dialog(),
    'README.md': read('.github/README.md'),
    'logo.png': fs.readFileSync(path.join(ROOT, 'logo.png')),
    'LICENSE': read('LICENSE'),
    'LICENSE-GPL-3.0': read('LICENSE-GPL-3.0')
  };
  for (const f of fs.readdirSync(path.join(ROOT, 'lib')).sort()) out['lib/' + f] = rename(read('lib/' + f));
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

function zip(entries, folder) {
  const locals = [], central = [];
  let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const data = Buffer.from(content), packed = zlib.deflateRawSync(data, { level: 9 });
    const id = Buffer.from(folder + '/' + name);
    // version, flags, method (8: deflate), time, date (1980-01-01), crc, sizes, name length
    const meta = Buffer.alloc(24);
    meta.writeUInt16LE(20, 0);
    meta.writeUInt16LE(8, 4);
    meta.writeUInt16LE(0x21, 8);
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
