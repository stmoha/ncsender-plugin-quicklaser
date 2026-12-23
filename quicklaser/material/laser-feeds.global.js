  // ncsender-laser-feeds 0.3.0: copied by node quicklaser/sync-laser-feeds.cjs; edit the library, not this.
// Generated from src/laser-feeds.js by build.mjs: edit that, then npm run build.
var NcLaserFeeds = (function () {
// Starting power, feed and passes for a laser in ncSender plugins, by
// material: each material needs so much energy to cut through a millimetre
// of thickness, or to mark a square millimetre, and a laser of so many watts
// delivers it at a feed that follows. Laid out like ncsender-feeds (Tony
// Muka's starting speeds and feeds for a spindle), so plugins use both the
// same way.
//
// Plain ES5 on purpose: build.mjs pastes it into dist/ for plugins whose
// config.html can't load modules.

// cut: joules to cut 1 mm of line through 1 mm of thickness, in one pass
// (J/mm2). fill: joules to engrave 1 mm2 (J/mm2); a scored line takes this
// across the beam's width. Both are the median of a published chart's rows
// (docs/HOW-IT-WORKS.md, Where the numbers come from). no: why a blue diode
// laser can't or mustn't work this material; it has no numbers then.
var MATERIALS = {
  plywood: { name: 'Plywood', note: 'Basswood, birch', cut: 0.78, fill: 1.03 },
  mdf: { name: 'MDF', note: 'Not coloured', cut: 0.98, fill: 0.73 },
  softwood: { name: 'Softwood', note: 'Pine', cut: 1.15, fill: 0.96 },
  hardwood: { name: 'Hardwood', note: 'Walnut, cherry, oak', cut: 0.81, fill: 1 },
  acrylicBlack: { name: 'Acrylic, black', note: 'Opaque', cut: 1.71, fill: 1.02 },
  acrylicColor: { name: 'Acrylic, coloured', note: 'Opaque red, green, yellow, orange', cut: 3.6, fill: 1.26 },
  acrylicClear: { name: 'Acrylic, clear or blue', note: '', no: 'A blue beam passes through clear and blue acrylic: it can’t cut or mark it.' },
  leather: { name: 'Leather', note: 'Real leather; faux leather is often PVC', cut: 1.12, fill: 0.55 },
  cardboard: { name: 'Cardboard', note: 'Grey board, chipboard', cut: 1, fill: 0.61 },
  corrugated: { name: 'Corrugated cardboard', note: 'Box board', cut: 0.3, fill: 0.61 },
  pvc: { name: 'PVC / vinyl', note: '', no: 'Burning PVC gives off chlorine gas, which harms you and the machine: don’t laser it.' }
};

// Which of the machine's spindles is the laser, and the S that is its full
// power. A machine with a router and a laser has two spindles: $30 is the
// first one's top speed (24000 for a VFD), not the laser's. firmware: what
// ncSender's GET /api/firmware gives (grblHAL's $ settings, as an object
// keyed by number or as a list). ncSettings: what GET /api/settings gives;
// ncSender Pro's Edit Laser (Tool Library) puts the laser's spindle number there, as
// laserSpindle, and that is the one used. Without it: the PWM spindle added
// beside the default one, else the only PWM spindle.
//
// grblHAL: spindle 0 is the default ($395, a choice from the list in its
// format); spindles 1 to 3 are $511 to $513 (lists that start "Disabled").
// The PWM spindle's S range is $30/$31, PWM2's is $730/$731.
//
// Returns { num, type, maxS, minS, setting, from }. num: the spindle's
// number (M104 Q<num> selects it), null when none is known. type: grblHAL's
// name for it. maxS: the S of full power, 0 when not known (a spindle that
// isn't PWM, or a machine that didn't say): never another spindle's.
// setting: where maxS was read, '$30' or '$730'. from: 'ncsender' (Laser
// Settings), 'machine' (worked out from the spindles) or ''.
function laserSpindle(firmware, ncSettings) {
  var RANGE = { PWM: { max: '30', min: '31' }, PWM2: { max: '730', min: '731' } };
  var raw = firmware && firmware.settings, S = {};
  if (raw && typeof raw === 'object') {
    (Array.isArray(raw) ? raw : Object.keys(raw).map(function (k) {
      var v = raw[k];
      return v && typeof v === 'object' ? { id: v.id == null ? k : v.id, value: v.value, format: v.format } : { id: k, value: v };
    })).forEach(function (v) {
      if (v && v.id != null) S[String(v.id)] = { value: v.value, format: String(v.format || '') };
    });
  }
  function numOf(s) {
    if (!s || s.value == null || s.value === '') return null;
    var n = Number(s.value);
    return isFinite(n) ? n : null;
  }
  // The choice a list setting is at, by name.
  function chosen(s) {
    var i = numOf(s);
    return i == null ? '' : (s.format.split(',')[i] || '').replace(/^\s+|\s+$/g, '');
  }
  var list = [];
  if (S['395']) list.push({ num: 0, type: chosen(S['395']) });
  // No choice of spindles (plain Grbl): the one there is, is the PWM one.
  else if (S['30']) list.push({ num: 0, type: 'PWM' });
  ['511', '512', '513'].forEach(function (id, k) {
    if (S[id] && numOf(S[id]) > 0 && chosen(S[id]) !== 'Disabled') list.push({ num: k + 1, type: chosen(S[id]) });
  });

  var pick = null, from = '';
  var told = ncSettings && ncSettings.laserSpindle != null && ncSettings.laserSpindle !== '' ? Number(ncSettings.laserSpindle) : NaN;
  if (isFinite(told)) {
    pick = list.filter(function (sp) { return sp.num === told; })[0] || { num: told, type: '' };
    from = 'ncsender';
  } else {
    var pwm = list.filter(function (sp) { return RANGE[sp.type]; });
    pick = pwm.filter(function (sp) { return sp.num > 0; })[0] || pwm[0] || null;
    if (pick) from = 'machine';
  }
  var out = { num: pick ? pick.num : null, type: pick ? pick.type : '', maxS: 0, minS: 0, setting: '', from: from };
  var r = pick && RANGE[pick.type];
  if (r && numOf(S[r.max]) > 0) {
    out.maxS = numOf(S[r.max]);
    out.minS = numOf(S[r.min]) > 0 ? numOf(S[r.min]) : 0;
    out.setting = '$' + r.max;
  }
  return out;
}

// The fastest feed a guess starts at, mm/min, unless the caller gives its
// own (limits.lineFeed, limits.fillFeed): a line is a cut or a score, a
// fill is its rows. For a plugin to show beside a box for the caller's own.
var FASTEST = { line: 3000, fill: 6000 };

function startingLaser(laser, material, job, limits, style) {
  // laser: { watts: the module's optical power (what leaves the lens, not
  // what it draws), kind: 'diode' (a blue diode, 445 to 455 nm), the only
  // kind with numbers so far }.
  // job: { op: 'cut' (through the material), 'score' (a line on its
  // surface) or 'fill' (an area engraved in rows), thicknessMm: for a cut,
  // intervalMm: the gap between a fill's rows, beamMm: the beam's width,
  // for a score }.
  // limits: { maxFeed: the machine's max feed ($110/$111), mm/min;
  // lineFeed and fillFeed: the fastest this machine draws a line and a
  // fill's rows cleanly, mm/min, in place of FASTEST's }.
  // style: 'light' gives the material x0.75 the energy and 'strong' x1.3;
  // 'average' (or none) leaves it. For a cut, light is about what the
  // charts say and strong is for stock that didn't cut through.
  var L = limits || {}, J = job || {}, m = MATERIALS[material];
  var watts = laser && laser.watts, kind = (laser && laser.kind) || 'diode', op = J.op || 'cut';
  function no(why) { return { ok: false, why: why }; }
  if (kind !== 'diode') return no('Only blue diode lasers have numbers so far.');
  if (!(watts > 0)) return no('The laser’s optical power in watts is needed.');
  if (!m) return no('No numbers for this material.');
  if (m.no) return no(m.no);
  if (op !== 'cut' && op !== 'score' && op !== 'fill') return no('The job is a cut, a score or a fill.');
  var S = { light: 0.75, strong: 1.3 }[style] || 1;
  // The fastest feed: the caller's own, else FASTEST's, and never more than
  // the machine's.
  function top(own, usual) {
    var f = own > 0 ? own : usual;
    return L.maxFeed > 0 ? Math.min(L.maxFeed, f) : f;
  }
  // Joules a millimetre of travel must deliver, then the feed that
  // delivers them at full power: watts are joules a second, so
  // feed (mm/min) = 60 x watts / joules per mm.
  var perMm, interval = 0, passes = 1, fastest;
  if (op === 'cut') {
    var t = J.thicknessMm;
    if (!(t > 0)) return no('A cut needs the material’s thickness.');
    // The charts are a maker's best case (new lens, air assist, flat dry
    // stock), and a cut that stops short of the back spoils the part: x1.3.
    var k = m.cut * 1.3 * S;
    perMm = k * t;
    fastest = top(L.lineFeed, FASTEST.line);
  } else if (op === 'score') {
    perMm = m.fill * S * (J.beamMm > 0 ? J.beamMm : 0.1);
    fastest = top(L.lineFeed, FASTEST.line);
  } else {
    interval = J.intervalMm > 0 ? J.intervalMm : 0.1;
    perMm = m.fill * S * interval;
    fastest = top(L.fillFeed, FASTEST.fill);
  }
  var feed = 60 * watts / perMm, power = 100, hot = false;
  if (op === 'cut' && feed < 100) {
    // Too thick for one pass: slower than 100 mm/min chars the edge and
    // risks a flame. The first pass, at 100, cuts this deep; each later
    // pass cuts a third as deep (out of focus, down a charred slot).
    var first = 60 * watts / (k * 100);
    passes = 1 + Math.ceil((t - first) / (first / 3) - 1e-9);
    feed = 100;
  }
  // Faster than a line is drawn cleanly, or than the machine goes: hold the
  // feed and turn the power down by as much, so the energy stays.
  if (feed > fastest) { power = 100 * fastest / feed; feed = fastest; }
  // Under 10% a diode's output is uneven: hold it there, and say the mark
  // comes out stronger than asked.
  if (power < 10) { power = 10; hot = true; }
  var lineJ = 60 * watts * power / 100 / feed;
  return { ok: true, op: op, powerPct: Math.round(power), feedMm: Math.round(feed), passes: passes, intervalMm: interval,
           energy: op === 'fill' ? lineJ / interval : lineJ, thick: passes > 10, hot: hot };
}

return { MATERIALS: MATERIALS, laserSpindle: laserSpindle, FASTEST: FASTEST, startingLaser: startingLaser };
})();
if (typeof window !== 'undefined') window.NcLaserFeeds = NcLaserFeeds;
