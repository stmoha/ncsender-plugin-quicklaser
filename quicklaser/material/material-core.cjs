// QuickLaser's Material Settings: a best guess at power, speed and passes
// for a material, from ncsender-laser-feeds (pasted in before this by
// build.cjs). No DOM here, so the tests run it as it is.
//
// Lengths are mm, speeds mm/min. Power is the S of M3 and M4.
function makeQuickLaserMaterial(lib) {
  'use strict';
  var STYLES = [['light', 'Light'], ['average', 'Average'], ['strong', 'Strong']];
  var OPS = [['cut', 'Cut'], ['score', 'Score'], ['fill', 'Fill']];
  var DEFAULT = { material: '', thickness: 3, watts: 10, style: 'average' };
  // The slowest a fastest speed can be set, mm/min: the library's own
  // slowest cut, under which an edge chars.
  var SLOWEST = 100;

  // A fastest speed of the owner's own, mm/min; 0 is none: the library's.
  function ownFeed(v) { v = Number(v); return v > 0 && isFinite(v) ? Math.max(SLOWEST, v) : 0; }
  // The settings with every field, from whatever was saved or typed.
  // material '' is none picked. lineFeed and fillFeed are the fastest this
  // machine draws a line and a fill's rows cleanly, 0 where not said.
  function settings(given) {
    var g = given || {}, t = Number(g.thickness), w = Number(g.watts);
    return {
      lineFeed: ownFeed(g.lineFeed),
      fillFeed: ownFeed(g.fillFeed),
      material: lib.MATERIALS[g.material] ? g.material : '',
      thickness: t > 0 ? Math.min(100, Math.max(0.05, t)) : DEFAULT.thickness,
      watts: w > 0 ? Math.min(200, Math.max(0.5, w)) : DEFAULT.watts,
      style: STYLES.some(function(s) { return s[0] === g.style; }) ? g.style : DEFAULT.style
    };
  }
  // The fastest speeds the guesses are held to, mm/min: the owner's own,
  // else the library's, and never over the machine's max feed where known.
  function fastest(given, env) {
    var s = settings(given), max = env && env.maxFeed > 0 ? env.maxFeed : Infinity;
    return { line: Math.min(max, s.lineFeed || lib.FASTEST.line), fill: Math.min(max, s.fillFeed || lib.FASTEST.fill) };
  }
  // The S for a share of the laser's full power: the max S ($30) is all of
  // it, 1000 where the machine hasn't said. Never 0, which leaves it off.
  function sFor(pct, maxS) { return Math.max(1, Math.round(pct / 100 * (maxS > 0 ? maxS : 1000))); }

  // The guess for each job. env: { maxFeed (mm/min), maxS, intervalMm (the
  // Fill settings' line interval), beamMm (the Beam Width) }, each used only
  // when known. null with no material picked. A row is
  // { op, label, ok, why } or { op, label, ok, power, powerPct, feedMm, passes, held, note }.
  function guesses(given, env) {
    var s = settings(given), e = env || {};
    if (!s.material) return null;
    return OPS.map(function(o) {
      var r = lib.startingLaser({ watts: s.watts }, s.material, { op: o[0], thicknessMm: s.thickness, intervalMm: e.intervalMm, beamMm: e.beamMm },
        { maxFeed: e.maxFeed, lineFeed: s.lineFeed, fillFeed: s.fillFeed }, s.style);
      if (!r.ok) return { op: o[0], label: o[1], ok: false, why: r.why };
      return { op: o[0], label: o[1], ok: true, power: sFor(r.powerPct, e.maxS), powerPct: r.powerPct, feedMm: r.feedMm, passes: r.passes,
        // At the fastest speed, with the power turned down to suit.
        held: r.powerPct < 100 && !r.hot,
        note: r.thick ? 'Too thick for this laser.' : r.hot ? 'Stronger than asked: the power can’t go lower.' : '' };
    });
  }
  // Why the material can't be lasered at all, or ''.
  function refusal(given) {
    var m = lib.MATERIALS[settings(given).material];
    return m && m.no ? m.no : '';
  }
  // The materials, for a menu: [key, name, note].
  function materials() {
    return Object.keys(lib.MATERIALS).map(function(k) { return [k, lib.MATERIALS[k].name, lib.MATERIALS[k].note || '']; });
  }
  function nameOf(key) { return lib.MATERIALS[key] ? lib.MATERIALS[key].name : ''; }

  return { DEFAULT: DEFAULT, STYLES: STYLES, OPS: OPS, SLOWEST: SLOWEST, settings: settings, fastest: fastest, sFor: sFor, guesses: guesses, refusal: refusal, materials: materials, nameOf: nameOf };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeQuickLaserMaterial;
