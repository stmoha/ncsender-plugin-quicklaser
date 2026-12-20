#!/usr/bin/env node
// Copies ncsender-unit-switch's dist/unit-switch.global.js into
// quicklaser/units/, from where build.cjs pastes it into the dialog
// (ncSender serves a plugin's config.html only). As sync-laser-feeds.cjs
// does for ncsender-laser-feeds. Usage:
//   node quicklaser/sync-unit-switch.cjs [path to ncsender-unit-switch]
// (default ../ncsender-unit-switch). Build the library first (npm run build).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const HEAD = '  // ncsender-unit-switch ';
// The library's built file as it is kept here: under a line that says which
// version it is. tests/quicklaser-units.test.cjs checks the copy with this.
function copyOf(lib) {
  const code = fs.readFileSync(path.join(lib, 'dist', 'unit-switch.global.js'), 'utf8').replace(/\r\n/g, '\n');
  const pkg = JSON.parse(fs.readFileSync(path.join(lib, 'package.json'), 'utf8'));
  let rev = '';
  try { rev = execFileSync('git', ['-C', lib, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { /* no commit yet, or not a git checkout */ }
  return { version: pkg.version, rev, code,
    text: HEAD + pkg.version + (rev ? ' (' + rev + ')' : '') + ': copied by node quicklaser/sync-unit-switch.cjs; edit the library, not this.\n' + code };
}
const FILE = path.join(__dirname, 'units', 'unit-switch.global.js');
const DEFAULT_LIB = path.join(__dirname, '..', '..', 'ncsender-unit-switch');
// The copy kept here, run: for build.cjs (the button's style) and the tests.
function load() {
  return new Function(fs.readFileSync(FILE, 'utf8') + '\nreturn NcUnitSwitch;')();
}

module.exports = { copyOf, load, FILE, DEFAULT_LIB, HEAD };

if (require.main === module) {
  const made = copyOf(path.resolve(process.argv[2] || DEFAULT_LIB));
  fs.writeFileSync(FILE, made.text);
  console.log('quicklaser/units/unit-switch.global.js: ncsender-unit-switch ' + made.version + (made.rev ? ' ' + made.rev : ''));
}
