#!/usr/bin/env node
// Copies ncsender-laser-feeds' dist/laser-feeds.global.js into
// quicklaser/material/, from where build.cjs pastes it into the dialog
// (ncSender serves a plugin's config.html only). As QuickCut's
// .scripts/sync-unit-input.mjs does for ncsender-unit-input. Usage:
//   node quicklaser/sync-laser-feeds.cjs [path to ncsender-laser-feeds]
// (default ../ncsender-laser-feeds). Build the library first (npm run build).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const HEAD = '  // ncsender-laser-feeds ';
// The library's built file as it is kept here: under a line that says which
// version it is. tests/quicklaser-material.test.cjs checks the copy with this.
function copyOf(lib) {
  const code = fs.readFileSync(path.join(lib, 'dist', 'laser-feeds.global.js'), 'utf8').replace(/\r\n/g, '\n');
  const pkg = JSON.parse(fs.readFileSync(path.join(lib, 'package.json'), 'utf8'));
  let rev = '';
  try { rev = execFileSync('git', ['-C', lib, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch (e) { /* no commit yet, or not a git checkout */ }
  return { version: pkg.version, rev, code,
    text: HEAD + pkg.version + (rev ? ' (' + rev + ')' : '') + ': copied by node quicklaser/sync-laser-feeds.cjs; edit the library, not this.\n' + code };
}
const FILE = path.join(__dirname, 'material', 'laser-feeds.global.js');
const DEFAULT_LIB = path.join(__dirname, '..', '..', 'ncsender-laser-feeds');

module.exports = { copyOf, FILE, DEFAULT_LIB, HEAD };

if (require.main === module) {
  const made = copyOf(path.resolve(process.argv[2] || DEFAULT_LIB));
  fs.writeFileSync(FILE, made.text);
  console.log('quicklaser/material/laser-feeds.global.js: ncsender-laser-feeds ' + made.version + (made.rev ? ' ' + made.rev : ''));
}
