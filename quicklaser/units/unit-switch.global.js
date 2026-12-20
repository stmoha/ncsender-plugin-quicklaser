  // ncsender-unit-switch 0.1.0 (0fa6f31): copied by node quicklaser/sync-unit-switch.cjs; edit the library, not this.
// Generated from src/unit-switch.js by build.mjs: edit that, then npm run build.
var NcUnitSwitch = (function () {
// The unit beside a field, as a button: tap it and the field is shown and
// typed in another unit, whatever units the machine uses. Speeds go through
// in/min, in/s, mm/s and mm/min; lengths through in and mm. Only what is
// shown changes: a plugin keeps its numbers in mm and mm/min, and writes its
// program in the machine's own units, as before.
//
// Three parts, each usable alone: `speed` and `length` (the sums, no DOM),
// and the button (`button`, `label`, `relabel`, `onTap`, `css`). Reading a
// typed number is ncsender-unit-input's work (Tony Muka): its parseUnitValue
// is passed in where one is needed.
//
// Plain ES5 on purpose: build.mjs pastes it into dist/ for plugins whose
// config.html can't load modules.

var IN = 25.4;

// ------------------------------- Speeds -------------------------------
// A program's F is always its own units a minute (G94, with G20 or G21):
// "the program's units" below.
var speed = (function() {
  // In the order a tap goes through them. mm: mm/min in one of the unit.
  // step: what a field's - and + buttons move by.
  var UNITS = [
    { id: 'in/min', mm: IN, step: 5, second: false },
    { id: 'in/s', mm: IN * 60, step: 0.1, second: true },
    { id: 'mm/s', mm: 60, step: 1, second: true },
    { id: 'mm/min', mm: 1, step: 100, second: false }
  ];
  // The machine's own.
  function ownId(imperial) { return imperial ? 'in/min' : 'mm/min'; }
  // The unit of that name; the machine's own for no name, or one not known.
  function unitOf(id, imperial) {
    var found = UNITS.filter(function(u) { return u.id === id; })[0];
    return found || UNITS.filter(function(u) { return u.id === ownId(imperial); })[0];
  }
  function next(id, imperial) {
    return UNITS[(UNITS.indexOf(unitOf(id, imperial)) + 1) % UNITS.length].id;
  }
  // A speed as it is shown. A minute: whole, one decimal under 10. A second,
  // where the numbers are 60 times smaller: three figures or so.
  function round(v, u) {
    var a = Math.abs(v), d = u.second ? (a < 1 ? 3 : a < 10 ? 2 : a < 100 ? 1 : 0) : (a < 10 ? 1 : 0);
    return parseFloat(v.toFixed(d));
  }
  // As a program's F is written: 4 decimals of an inch, 3 of a mm.
  function tidy(v, imperial) { return parseFloat(v.toFixed(imperial ? 4 : 3)); }
  function perProgram(imperial) { return imperial ? IN : 1; }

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
  // A message about a speed ("... must be at least 1 mm/min"), with its
  // numbers in the unit shown.
  function words(message, id, imperial) {
    var u = unitOf(id, imperial);
    return String(message).replace(/(\d+(?:\.\d+)?) (in|mm)\/min/g, function(all, n, unit) {
      return round(Number(n) * (unit === 'in' ? IN : 1) / u.mm, u) + ' ' + u.id;
    });
  }

  return { UNITS: UNITS, ownId: ownId, unitOf: unitOf, next: next, round: round, tidy: tidy, shown: shown, toProgram: toProgram,
    fromProgram: fromProgram, limit: limit, bare: bare, parse: parse, words: words };
})();

// ------------------------------- Lengths -------------------------------
var length = (function() {
  // mm: mm in one of the unit. places: the decimals a field shows (0.0001 in
  // and 0.001 mm, as ncsender-unit-input's). step and fine: what a field's -
  // and + buttons move by, for a size and for something small. note: the
  // decimals of a size said in a sentence. name: the unit in a sentence,
  // where its id reads badly ("in in").
  var UNITS = [
    { id: 'in', name: 'inches', mm: IN, places: 4, step: 0.0625, fine: 0.005, note: 3 },
    { id: 'mm', mm: 1, places: 3, step: 1, fine: 0.1, note: 1 }
  ];
  function ownId(imperial) { return imperial ? 'in' : 'mm'; }
  function unitOf(id, imperial) {
    var found = UNITS.filter(function(u) { return u.id === id; })[0];
    return found || UNITS.filter(function(u) { return u.id === ownId(imperial); })[0];
  }
  function next(id, imperial) {
    return UNITS[(UNITS.indexOf(unitOf(id, imperial)) + 1) % UNITS.length].id;
  }
  // Whether a unit is inches: what ncsender-unit-input calls imperial.
  function inches(id, imperial) { return unitOf(id, imperial).id === 'in'; }
  function round(v, id, imperial) { return parseFloat(v.toFixed(unitOf(id, imperial).places)); }
  // mm, as a field shows it in a unit.
  function shown(mm, id, imperial) { var u = unitOf(id, imperial); return round(mm / u.mm, u.id); }
  // What a field shows, in mm: the shortest mm number that shows as the
  // same, so a size that began in mm comes back as it was (6 mm shows as
  // 0.2362 in and returns as 6, not 5.99948), and a real inch size stays
  // exact (0.25 in is 6.35).
  function toMm(v, id, imperial) {
    var u = unitOf(id, imperial);
    if (u.mm === 1) return v;
    var mm = v * u.mm, same = round(v, u.id);
    for (var d = 0; d <= 4; d++) {
      var r = parseFloat(mm.toFixed(d));
      if (round(r / u.mm, u.id) === same) return r;
    }
    return mm;
  }
  // Typed text, in mm. A number alone is in the unit shown; one with its
  // unit (1/4", 6mm) is what it says. null when it can't be read.
  // read: ncsender-unit-input's parseUnitValue.
  function parse(read, text, id, imperial) {
    var v = read(text, inches(id, imperial), 'length');
    return v == null || !isFinite(v) ? null : toMm(v, id, imperial);
  }
  // A size said in a sentence: "6.500" of an inch, "165.1" of a mm.
  function text(mm, id, imperial) { var u = unitOf(id, imperial); return (mm / u.mm).toFixed(u.note); }

  return { UNITS: UNITS, ownId: ownId, unitOf: unitOf, next: next, inches: inches, round: round, shown: shown, toMm: toMm, parse: parse, text: text };
})();

// ------------------------------ The button ------------------------------
var CLASS = 'nc-unit-switch';
// Two arrows, one each way: this swaps something.
var ICON = '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5.5h11M10 2.5l3 3-3 3M14 10.5H3M6 7.5l-3 3 3 3"/></svg>';
function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function(c) { return '&#' + c.charCodeAt(0) + ';'; }); }

// The button, as markup. o.unit: what it says (mm/s). o.kind: what it
// switches ('speed', 'length'). o.scope: which fields, where a page has more
// than one set (a tab's name). o.tip: what a tap will do, for its tip and for
// a screen reader.
function button(o) {
  return '<button type="button" class="' + CLASS + '" data-kind="' + esc(o.kind) + '"' + (o.scope ? ' data-scope="' + esc(o.scope) + '"' : '') +
    ' title="' + esc(o.tip) + '" aria-label="' + esc(o.tip) + '"><span>' + esc(o.unit) + '</span>' + ICON + '</button>';
}
// A field's label: its name, then the button. Does nothing when it is so already.
function label(el, name, o) {
  var has = el.querySelector('.' + CLASS);
  if (has && el.getAttribute('data-nc-name') === name && has.getAttribute('data-kind') === String(o.kind) &&
    (has.getAttribute('data-scope') || '') === (o.scope || '')) { set(has, o); return; }
  el.setAttribute('data-nc-name', name);
  el.textContent = name + ' ';
  el.insertAdjacentHTML('beforeend', button(o));
}
function set(b, o) {
  if (b.firstChild.textContent !== o.unit) b.firstChild.textContent = o.unit;
  if (b.title !== o.tip) { b.title = o.tip; b.setAttribute('aria-label', o.tip); }
}
// Every button of a kind (and scope, when one is given) under root, brought
// up to date after a change.
function relabel(root, o) {
  [].forEach.call(root.querySelectorAll('.' + CLASS + '[data-kind="' + o.kind + '"]'), function(b) {
    if (o.scope && b.getAttribute('data-scope') !== o.scope) return;
    set(b, o);
  });
}
// tapped(kind, scope, button) for a tap on any of the buttons under root.
function onTap(root, tapped) {
  root.addEventListener('click', function(evt) {
    var b = evt.target.closest && evt.target.closest('.' + CLASS);
    if (!b || b.disabled) return;
    evt.preventDefault();
    tapped(b.getAttribute('data-kind'), b.getAttribute('data-scope') || '', b);
  });
}
// What a tap will do, as a sentence. units: the core's UNITS (speed.UNITS).
// what: what is switched ("Speeds", "Lengths on this tab").
function tip(units, id, what) {
  var ids = units.map(function(u) { return u.id; }), says = units.map(function(u) { return u.name || u.id; }), at = Math.max(0, ids.indexOf(id)), then = [];
  for (var i = 2; i < ids.length; i++) then.push(says[(at + i) % ids.length]);
  return what + ' are in ' + says[at] + '. Click to change them to ' + says[(at + 1) % ids.length] +
    (then.length ? ' (then ' + then.join(', ') + ')' : '') + '. The numbers are converted, and the program stays the same.';
}
// The button's style. scope: a selector the page's own button styles are
// under (".my-plugin"), so these are said more specifically than them.
// It uses the page's --color-accent and --color-text-primary.
function css(scope) {
  var b = (scope ? scope + ' ' : '') + 'button.' + CLASS, accent = 'var(--color-accent, #4a9df0)';
  return b + ' { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 22px; margin: -3px 0 -3px 4px; padding: 0 9px; line-height: 1;' +
    ' border: 1px solid color-mix(in srgb, ' + accent + ' 45%, transparent); border-radius: 999px;' +
    ' background: color-mix(in srgb, ' + accent + ' 12%, transparent); color: var(--color-text-primary, inherit);' +
    ' font: inherit; font-size: 0.85em; font-weight: 600; font-variant-numeric: tabular-nums; cursor: pointer; white-space: nowrap; vertical-align: baseline; width: auto; }\n' +
    b + ' svg { flex: none; color: ' + accent + '; }\n' +
    b + ':active { transform: translateY(1px); }\n' +
    b + ':hover { background: color-mix(in srgb, ' + accent + ' 22%, transparent); opacity: 1; }\n';
}
// Puts the style in a page, once.
function addCss(doc, scope) {
  if (!doc || !doc.head || doc.getElementById('nc-unit-switch-css')) return;
  var style = doc.createElement('style');
  style.id = 'nc-unit-switch-css';
  style.textContent = css(scope);
  doc.head.appendChild(style);
}

return { speed: speed, length: length, button: button, label: label, relabel: relabel, onTap: onTap, tip: tip, css: css, addCss: addCss };
})();
if (typeof window !== 'undefined') window.NcUnitSwitch = NcUnitSwitch;
