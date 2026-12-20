  // ====================== QuickLaser: length units ======================
  // Lengths in inches or mm, whatever the machine's units: the unit beside a
  // length is a button, and a tap changes it for every length of its set,
  // typed or shown. There is a set for each of QuickLaser's own tabs (Text,
  // Artwork, Ruler, Grid, Test Grid) and one for the laser's settings, which
  // the tabs share: Beam Width on the Laser card, Fill's Line Interval,
  // Material Settings' Thickness and the offsets of Scanning Offset. Each set
  // keeps its own choice, which is saved: a metric ruler is set up in mm on a
  // machine that runs in inches. The program is unchanged, and so are
  // QuickCut's own shapes, which stay in the machine's units.
  //
  // A tab's boxes are known by the start of their ids (qlr-length is the
  // Ruler's); the laser's are named. QuickCut reads a length box as the
  // machine's units: its readers are stood in for here, each only for a box
  // of one of these sets.
  // The button and the sums are ncsender-unit-switch's (units/unit-switch.global.js).
  // Put into the dialog by quicklaser/build.cjs before QuickLaser's tabs.
  var qlLength = (function() {
    var lib = NcUnitSwitch, core = lib.length, listeners = [];
    var TABS = { qlt: 'text', qla: 'art', qlg: 'grid', qlr: 'ruler', qlp: 'graph' };
    // The laser's own lengths. Beam Width is QuickCut's box, which QuickCut
    // reads and writes itself, in the machine's units.
    var LASER = { 'qc-laser-beam': 'Beam Width', 'ql-fill-interval': 'Line Interval', 'ql-mat-thickness': 'Thickness' };
    var QUICKCUTS = ['qc-laser-beam'];
    var WHAT = { text: 'Lengths on the Text tab', art: 'Lengths on the Artwork tab', grid: 'Lengths on the Test Grid tab',
      ruler: 'Lengths on the Ruler tab', graph: 'Lengths on the Grid tab',
      laser: 'The laser\u2019s own lengths (Beam Width, Fill\u2019s Line Interval, the material\u2019s Thickness, Scanning Offset)' };
    // The set a box (or its id) belongs to; '' for one of QuickCut's shapes.
    function tabOf(x) {
      var name = typeof x === 'string' ? x : (x && x.id) || '';
      if (LASER[name]) return 'laser';
      var m = /^(ql[a-z])-/.exec(name);
      return (m && TABS[m[1]]) || '';
    }
    function isLength(el) { return !!el && !!el.getAttribute && el.getAttribute('data-unit') === 'length' && !!tabOf(el); }
    // A set's unit: the one picked for it, else the machine's own.
    function id(tab) {
      var all = initialConfig && initialConfig.lengthUnits;
      return core.unitOf(all && all[tab], state.isImperial).id;
    }
    function inches(tab) { return id(tab) === 'in'; }
    function own(tab) { return id(tab) === core.ownId(state.isImperial); }
    function boxes(tab) {
      return [].filter.call(ROOT.querySelectorAll('input[data-unit="length"]'), function(el) { return tabOf(el) === tab; });
    }
    // mm, as QuickCut has a box: a number in the machine's units.
    function machine(v) { return state.isImperial ? v / 25.4 : v; }

    // ------------------------------ Reading ------------------------------
    // The set whose box is being read: what a bare number in it is in.
    var reading = '';
    function read(el, fn) {
      var was = reading;
      reading = isLength(el) ? tabOf(el) : '';
      try { return fn(); } finally { reading = was; }
    }
    var qcParse = parseUnitValue;
    parseUnitValue = function(text, imperial, kind) {
      if (kind !== 'length' || !reading) return qcParse.apply(this, arguments);
      return qcParse.call(this, text, inches(reading), kind);
    };
    // What a box (or other text, for it) says, in its set's unit; null when it can't be read.
    function valueOf(el, text) {
      var v = read(el, function() { return parseUnitValue(text === undefined ? el.value : text, state.isImperial, 'length'); });
      return v == null || !isFinite(v) ? null : v;
    }
    // A tab's box reads in its tab's unit: the tab asks for mm (mm, below).
    // One of the laser's reads in the machine's units, as QuickCut expects of
    // Beam Width, whatever unit it shows.
    var qcNumOf = numOf;
    numOf = function(field, def) {
      var el = $(field);
      if (!isLength(el)) return qcNumOf.apply(this, arguments);
      var v = valueOf(el), tab = tabOf(el);
      if (v == null) return def;
      return tab === 'laser' && !own(tab) ? machine(core.toMm(v, id(tab))) : v;
    };
    // QuickCut's limits for Beam Width are in the machine's units: it is
    // checked as that, and told in the unit shown.
    var qcValidate = validateField;
    validateField = function(field, value) {
      var el = $(field);
      if (!isLength(el) || tabOf(el) !== 'laser' || own('laser')) return qcValidate.apply(this, arguments);
      var v = valueOf(el, value === undefined ? el.value : value);
      var problem = qcValidate.call(this, field, v == null ? value : String(parseFloat(machine(core.toMm(v, id('laser'))).toFixed(state.isImperial ? 4 : 3))));
      return problem && String(problem).replace(/(\d+(?:\.\d+)?) (in|mm)(?![\w\/])/g, function(all, n, unit) {
        return shown('laser', Number(n) * (unit === 'in' ? 25.4 : 1)) + ' ' + id('laser');
      });
    };
    // On leaving a box: what was typed with a unit (6mm), as a number in the
    // set's unit.
    var qcNormalize = normalizeUnitField;
    normalizeUnitField = function(el) {
      var self = this, args = arguments;
      return read(el, function() { return qcNormalize.apply(self, args); });
    };
    // The - and + buttons: a step that suits the unit shown, and QuickCut's
    // limits (the machine's units) in it.
    var qcStepOf = stepOf;
    stepOf = function(el) {
      if (!isLength(el)) return qcStepOf.apply(this, arguments);
      var tab = tabOf(el), s = qcStepOf.call(this, el, inches(tab));
      if (!s || tab !== 'laser' || own(tab)) return s;
      var lim = function(v) { return v == null ? v : shown(tab, v * (state.isImperial ? 25.4 : 1)); };
      return { step: s.step, min: lim(s.min), max: lim(s.max), blankOk: s.blankOk };
    };
    // The arrow keys and the - and + buttons read a box as the machine's
    // units, which is right for a bare number only: one typed with a unit is
    // made a bare number first.
    function bare(el) { if (isLength(el) && /[^\d.,\s-]/.test(el.value)) normalizeUnitField(el); }
    ROOT.addEventListener('keydown', function(evt) {
      if (evt.key === 'ArrowUp' || evt.key === 'ArrowDown') bare(evt.target);
    }, true);
    ROOT.addEventListener('pointerdown', function(evt) {
      var b = evt.target.closest && evt.target.closest('.nc-step-btn');
      if (b && b.parentNode) bare(b.parentNode.querySelector('input'));
    }, true);

    // A box, in mm. def (mm) when it can't be read.
    function mm(field, def) {
      var el = $(field), v = el ? valueOf(el) : null;
      return v == null ? (def === undefined ? 0 : def) : core.toMm(v, id(tabOf(field)));
    }
    // mm, as a set's boxes show it.
    function shown(tab, v) { return core.shown(v, id(tab)); }

    // ------------------------------ Labels ------------------------------
    function opts(tab) {
      return { unit: id(tab), kind: 'length', scope: tab, tip: lib.tip(core.UNITS, id(tab), WHAT[tab] || 'Lengths') };
    }
    // A box's label: its name, and the unit as a button.
    function label(el, name, tab) { lib.label(el, name, opts(tab)); }
    // Beam Width's, which is QuickCut's label.
    function labelBeam() {
      var el = ROOT.querySelector('label[for="qc-laser-beam"]');
      if (el) label(el, LASER['qc-laser-beam'], 'laser');
    }

    // ------------------------------ Changing ------------------------------
    function set(tab, unit) {
      if (!WHAT[tab]) return;
      var all = boxes(tab), kept = all.map(function(el) { return String(el.value).trim() ? mm(el.id, NaN) : NaN; });
      var picked = Object.assign({}, initialConfig && initialConfig.lengthUnits);
      // The machine's own is no choice: the tab follows the machine again.
      if (core.unitOf(unit, state.isImperial).id === core.ownId(state.isImperial)) delete picked[tab];
      else picked[tab] = core.unitOf(unit, state.isImperial).id;
      persistSettings({ lengthUnits: picked });
      all.forEach(function(el, i) { if (isFinite(kept[i])) el.value = shown(tab, kept[i]); });
      lib.relabel(ROOT, opts(tab));
      refreshSteppers();
      if (tab === 'laser') QUICKCUTS.forEach(function(field) { recheckField(field); });
      listeners.forEach(function(fn) { fn(tab); });
    }
    lib.onTap(ROOT, function(kind, tab) {
      if (kind === 'length') set(tab, core.next(id(tab), state.isImperial));
    });

    // QuickCut writes Beam Width itself, in the machine's units, when it brings
    // back what was saved or loads a program (and the page's own starting
    // number is in them): shown in the unit picked.
    var qcHydrate = hydrateSavedSettings;
    hydrateSavedSettings = function() {
      // What the box shows now is given back to QuickCut in its units first,
      // so that whatever is there afterwards is in them, written or not.
      QUICKCUTS.forEach(function(field) {
        var el = $(field), v = el && el.hasAttribute('data-ql-unit') && !own('laser') ? mm(field, NaN) : NaN;
        if (isFinite(v)) el.value = roundDisplay(mmToDisplay(v));
      });
      var out = qcHydrate.apply(this, arguments);
      QUICKCUTS.forEach(function(field) {
        var el = $(field);
        if (!el) return;
        if (!own('laser')) {
          var v = qcParse(el.value, state.isImperial, 'length');
          if (v != null && isFinite(v)) el.value = shown('laser', displayToMm(v));
        }
        el.setAttribute('data-ql-unit', id('laser'));
      });
      labelBeam();
      return out;
    };

    try {
      HELP_SHARED.tool.notes.splice(3, 0, 'The unit beside a length (<kbd>in</kbd> or <kbd>mm</kbd>) is a button too, on the Text, Artwork, Ruler, Grid and Test Grid tabs and for the laser&rsquo;s own lengths: tap it and those lengths are shown and typed in the other unit, whatever units the machine uses, so a metric ruler is set up in mm on a machine that runs in inches. Each tab keeps its own unit; Beam Width, Fill&rsquo;s Line Interval, the material&rsquo;s Thickness and Scanning Offset share one. The shapes stay in the machine&rsquo;s units, and so does the program. A length typed with its unit (<kbd>150mm</kbd>, <kbd>1/4"</kbd>) is read as that anywhere.');
    } catch (e) { /* Help is QuickCut's */ }

    return {
      id: id,
      inches: inches,
      mm: mm,
      shown: shown,
      // mm into a box.
      put: function(field, v) { $(field).value = shown(tabOf(field), v); },
      // A size for a sentence or a drawing ("6.500", "165.1"), and its unit after a space.
      text: function(tab, v) { return core.text(v, id(tab)); },
      unit: function(tab) { return ' ' + id(tab); },
      tabOf: tabOf,
      label: label,
      set: set,
      onChange: function(fn) { listeners.push(fn); }
    };
  })();
