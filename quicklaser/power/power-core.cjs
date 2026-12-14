// QuickLaser's power: shown and typed as a percent of the laser's full
// power. The program's S is that percent of the laser's max S, which the
// dialog says in one place (the Laser card). No DOM here, so the tests run
// it as it is.
function makeQuickLaserPower() {
  'use strict';
  // grblHAL's default max S, and the usual one for a laser: taken where the
  // machine didn't say.
  var USUAL = 1000;
  // The S that is 100%.
  function full(maxS) { return maxS > 0 ? maxS : USUAL; }
  // An S as a percent, to a tenth.
  function percent(s, maxS) { return parseFloat((s / full(maxS) * 100).toFixed(1)); }
  // A percent as an S: whole, and never 0 for more than 0%, which would
  // leave the laser off.
  function sOf(pct, maxS) { return pct > 0 ? Math.max(1, Math.round(pct / 100 * full(maxS))) : 0; }
  function text(s, maxS) { return percent(s, maxS) + '%'; }
  // What 100% is, for the one place that says it. found: the laser's
  // spindle (ncsender-laser-feeds' laserSpindle), or null before the machine
  // has answered.
  function says(found) {
    if (found && found.maxS > 0) return '100% is S' + found.maxS + ', the laser’s max S (' + found.setting + ').';
    return '100% is taken as S' + USUAL + ': the machine didn’t give the laser’s max S.';
  }
  // Why a percent can't be used, or ''.
  function problem(value, label) {
    var n = Number(value);
    if (String(value).trim() === '' || !isFinite(n)) return label + ' must be a number';
    if (!(n > 0)) return label + ' must be more than 0%';
    if (n > 100) return label + ' is more than 100%';
    return '';
  }
  return { USUAL: USUAL, full: full, percent: percent, sOf: sOf, text: text, says: says, problem: problem };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeQuickLaserPower;
