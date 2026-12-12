#!/usr/bin/env node
// Brings QuickCut's updates into QuickLaser.
//
//   node quicklaser/sync.cjs --check    what's new in QuickCut; changes nothing
//   node quicklaser/sync.cjs            merge it, test, build
//   node quicklaser/sync.cjs --verify   test and build (after fixing conflicts)
//
// It never pushes.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..');
const UPSTREAM = 'https://github.com/siganberg/ncsender-plugin-quickcut.git';

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
const run = (args) => spawnSync(args[0], args.slice(1), { cwd: ROOT, stdio: 'inherit' }).status === 0;
const versionAt = (ref) => JSON.parse(git('show', ref + ':manifest.json')).version;

function verify() {
  const tests = fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.cjs')).map((f) => 'tests/' + f);
  console.log('\nTests...');
  const passed = run([process.execPath, '--test', '--test-reporter=dot', ...tests]);
  console.log('\nBuild...');
  const built = run([process.execPath, 'quicklaser/build.cjs']);
  if (!passed || !built) {
    console.log('\nNOT ready: ' + (!passed ? 'a test failed' : 'the build failed') + '. See above.');
    process.exit(1);
  }
}

function setUpRemote() {
  if (!git('remote').split('\n').includes('upstream')) {
    git('remote', 'add', 'upstream', UPSTREAM);
    git('remote', 'set-url', '--push', 'upstream', 'DISABLED');
  }
  // QuickCut's v* tags would set off its release workflow if they were pushed.
  git('config', 'remote.upstream.tagOpt', '--no-tags');
}

function main() {
  const flag = process.argv[2];
  if (flag === '--verify') { verify(); return; }
  if (flag && flag !== '--check') { console.log('Usage: node quicklaser/sync.cjs [--check | --verify]'); process.exit(1); }

  setUpRemote();
  git('fetch', '--quiet', '--no-tags', 'upstream', 'main');
  const base = git('merge-base', 'HEAD', 'upstream/main');
  const count = Number(git('rev-list', '--count', 'HEAD..upstream/main'));
  const version = versionAt('upstream/main');
  console.log('QuickCut merged so far: v' + versionAt(base) + '. QuickCut now: v' + version + '.');
  if (!count) { console.log('Nothing new.'); return; }

  console.log('\n' + count + ' new commit(s):');
  console.log(git('log', '--oneline', '--no-decorate', '-30', 'HEAD..upstream/main'));
  console.log('\n' + git('diff', '--shortstat', base, 'upstream/main', '--', 'config.html', 'lib'));
  if (flag === '--check') return;

  if (git('status', '--porcelain', '--untracked-files=no')) {
    console.log('\nCommit or stash your changes first, then run this again.');
    process.exit(1);
  }
  console.log('\nMerging...');
  if (!run(['git', 'merge', '--no-ff', '--no-edit', '-m', 'Merge QuickCut v' + version, 'upstream/main'])) {
    console.log('\nConflicts in:\n' + git('diff', '--name-only', '--diff-filter=U') +
      '\n\nFix them, then:\n  node quicklaser/sync.cjs --verify\n  git commit -a\nOr back out with: git merge --abort');
    process.exit(1);
  }
  verify();
  console.log('\nMerged QuickCut v' + version + '. Next:\n' +
    '  1. Read latest_release.md for what is new, and try it with a laser in mind.\n' +
    '  2. Raise "version" in quicklaser/plugin.json and commit.\n' +
    '  3. Push when you are happy. To undo the merge before that: git reset --hard ORIG_HEAD');
}

main();
