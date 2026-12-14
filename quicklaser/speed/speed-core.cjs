// QuickLaser's speed units: a speed can be shown and typed in inches or mm,
// a minute or a second, whatever the machine's own units are. No DOM here,
// so the tests run it as it is.
//
// A program's F is always its own units a minute (G94, with G20 or G21):
// "the program's units" below. Only what is shown and typed changes.
function makeQuickLaserSpeed() {
  'use strict';
  // In the order a tap goes through them. mm: mm/min in one of the unit.
  // step: what the - and + buttons move by.
  var UNITS = [
    { id: 'in/min', mm: 25.4, step: 5, second: false },
    { id: 'in/s', mm: 1524, step: 0.1, second: true },
    { id: 'mm/s', mm: 60, step: 1, second: true },
    { id: 'mm/min', mm: 1, step: 100, second: false }
  ];
  // The machine's own: what QuickCut shows.
  function ownId(imperial) { return imperial ? 'in/min' : 'mm/min'; }
  // The unit of that name; the machine's own for no name, or one not known.
  function unitOf(id, imperial) {
    var found = UNITS.filter(function(u) { return u.id === id; })[0];
    return found || UNITS.filter(function(u) { return u.id === ownId(imperial); })[0];
  }
  function next(id, imperial) {
    return UNITS[(UNITS.indexOf(unitOf(id, imperial)) + 1) % UNITS.length].id;
  }
  // A speed as it is shown. A minute: whole, one decimal under 10 (as
  // QuickCut's). A second, where the numbers are 60 times smaller: three
  // figures or so.
  function round(v, u) {
    var a = Math.abs(v), d = u.second ? (a < 1 ? 3 : a < 10 ? 2 : a < 100 ? 1 : 0) : (a < 10 ? 1 : 0);
    return parseFloat(v.toFixed(d));
  }
  // As a program's F is written: 4 decimals of an inch, 3 of a mm.
  function tidy(v, imperial) { return parseFloat(v.toFixed(imperial ? 4 : 3)); }
  function perProgram(imperial) { return imperial ? 25.4 : 1; }

  // mm/min, as shown in a unit.
  function shown(mmPerMin, id, imperial) { var u = unitOf(id, imperial); return round(mmPerMin / u.mm, u); }
  // What is shown, in the program's units a minute.
  function toProgram(v, id, imperial) { return tidy(v * unitOf(id, imperial).mm / perProgram(imperial), imperial); }
  // The program's units a minute, in the unit shown: not rounded.
  function fromProgram(v, id, imperial) { return v * perProgram(imperial) / unitOf(id, imperial).mm; }
  // A limit of a field (its least, its most), in the unit shown.
  function limit(v, id, imperial) { return parseFloat(fromProgram(v, id, imperial).toFixed(4)); }

  // Typed with no unit: read the same whatever the machine's units are.
  // read: ncsender-unit-input's parseUnitValue.
  function bare(read, text) {
    var a = read(text, false, 'feed'), b = read(text, true, 'feed');
    return a != null && b != null && a === b;
  }
  // Typed text, in the program's units a minute. A number alone is in the
  // unit shown; one with its unit (100ipm, 20mm/s) is what it says. null
  // when it can't be read.
  function parse(read, text, id, imperial) {
    var a = read(text, false, 'feed'), b = read(text, true, 'feed');
    if (a == null || b == null) return null;
    return a === b ? toProgram(a, id, imperial) : (imperial ? b : a);
  }
  // QuickCut's message about a speed ("... must be at least 1 mm/min"), with
  // its numbers in the unit shown.
  function words(message, id, imperial) {
    var u = unitOf(id, imperial);
    return String(message).replace(/(\d+(?:\.\d+)?) (in|mm)\/min/g, function(all, n, unit) {
      return round(Number(n) * (unit === 'in' ? 25.4 : 1) / u.mm, u) + ' ' + u.id;
    });
  }

  return { UNITS: UNITS, ownId: ownId, unitOf: unitOf, next: next, round: round, tidy: tidy, shown: shown, toProgram: toProgram,
    fromProgram: fromProgram, limit: limit, bare: bare, parse: parse, words: words };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeQuickLaserSpeed;
