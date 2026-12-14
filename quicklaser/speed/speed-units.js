  // ======================= QuickLaser: speed units =======================
  // Speeds in in/min, in/s, mm/s or mm/min, whatever the machine's units:
  // the unit beside any speed is a button, and a tap changes it for every
  // speed in the dialog, typed or shown. The choice is saved. The program is
  // unchanged: its F is its own units a minute.
  //
  // QuickCut reads a speed box as the machine's units a minute. Its readers
  // are stood in for here, each only for a speed box and only while another
  // unit is chosen, so that with the machine's own unit all is QuickCut's.
  // Put into the dialog by quicklaser/build.cjs before the rest of QuickLaser.
  var qlSpeed = (function() {
    var core = makeQuickLaserSpeed(), chosen = (initialConfig && initialConfig.speedUnit) || '', listeners = [];
    function id() { return core.unitOf(chosen, state.isImperial).id; }
    function own() { return id() === core.ownId(state.isImperial); }
    function isSpeed(el) { return !!el && !!el.getAttribute && el.getAttribute('data-unit') === 'feed'; }
    function boxes() { return [].slice.call(ROOT.querySelectorAll('input[data-unit="feed"]')).filter(function(el) { return el.id; }); }

    // ------------------------------ Reading ------------------------------
    var qcParse = parseUnitValue;
    parseUnitValue = function(text, imperial, kind) {
      if (kind !== 'feed' || own()) return qcParse.apply(this, arguments);
      return core.parse(qcParse, text, id(), state.isImperial);
    };
    // A box that still shows what was written into it: the exact speed, not
    // the rounded one it shows (13.7 mm/s for 820 mm/min).
    var qcNumOf = numOf;
    numOf = function(field) {
      var el = $(field);
      if (isSpeed(el) && !own() && el.hasAttribute('data-mm') && el.value === el.getAttribute('data-shown')) {
        var mm = Number(el.getAttribute('data-mm'));
        if (isFinite(mm)) return core.tidy(mm / (state.isImperial ? 25.4 : 1), state.isImperial);
      }
      return qcNumOf.apply(this, arguments);
    };
    var qcValidate = validateField;
    validateField = function(field) {
      var problem = qcValidate.apply(this, arguments);
      return problem && isSpeed($(field)) && !own() ? core.words(problem, id(), state.isImperial) : problem;
    };

    // ------------------------------ Writing ------------------------------
    var qcFeedToDisplay = feedToDisplay;
    feedToDisplay = function(mm) { return own() ? qcFeedToDisplay.apply(this, arguments) : core.shown(mm, id(), state.isImperial); };
    // On leaving a box: what was typed with a unit (100ipm), as a number in
    // the unit shown.
    var qcNormalize = normalizeUnitField;
    normalizeUnitField = function(el) {
      if (!isSpeed(el) || own()) return qcNormalize.apply(this, arguments);
      var v = core.bare(qcParse, el.value) ? qcParse(el.value, false, 'feed')
        : core.parse(qcParse, el.value, id(), state.isImperial);
      if (v == null) return;
      if (!core.bare(qcParse, el.value)) v = core.shown(v * (state.isImperial ? 25.4 : 1), id(), state.isImperial);
      if (String(v) === el.value.trim()) return;
      el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    // The - and + buttons: a step and limits in the unit shown.
    var qcStepOf = stepOf;
    stepOf = function(el) {
      var s = qcStepOf.apply(this, arguments);
      if (!s || !isSpeed(el) || own()) return s;
      var lim = function(v) { return v == null ? v : core.limit(v, id(), state.isImperial); };
      return { step: core.unitOf(id(), state.isImperial).step, min: lim(s.min), max: lim(s.max), blankOk: s.blankOk };
    };
    // The arrow keys, before QuickCut's own (which steps in its units): 1,
    // 10 with Shift, 0.1 with Alt, 0.001 with Ctrl, in the unit shown.
    ROOT.addEventListener('keydown', function(evt) {
      if (evt.key !== 'ArrowUp' && evt.key !== 'ArrowDown') return;
      var el = evt.target;
      if (!el || el.tagName !== 'INPUT' || el.disabled || el.readOnly || !isSpeed(el) || own()) return;
      evt.stopImmediatePropagation();
      evt.preventDefault();
      normalizeUnitField(el);
      var now = qcParse(el.value, false, 'feed');
      if (now == null || !isFinite(now)) now = 0;
      var step = evt.ctrlKey || evt.metaKey ? 0.001 : evt.shiftKey ? 10 : evt.altKey ? 0.1 : 1;
      var to = parseFloat((now + (evt.key === 'ArrowUp' ? step : -step)).toFixed(4));
      if (!(to > 0) || String(to) === el.value) return;
      el.value = to;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      noteHandEdit(el);
    }, true);

    // ------------------------------ Labels ------------------------------
    // What a click will do, said on the button: its tip, and for a screen reader.
    function tip() {
      return 'Speeds are in ' + id() + '. Click to change every speed in QuickLaser to ' + core.next(id(), state.isImperial) +
        ' (then ' + core.UNITS.map(function(u) { return u.id; }).filter(function(u) { return u !== id() && u !== core.next(id(), state.isImperial); }).join(', ') +
        '). The numbers are converted, and the program stays the same.';
    }
    // Two arrows, one each way: this swaps something.
    var ICON = '<svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 5.5h11M10 2.5l3 3-3 3M14 10.5H3M6 7.5l-3 3 3 3"/></svg>';
    function button() { return '<button type="button" class="ql-speed-unit" title="' + tip() + '" aria-label="' + tip() + '"><span>' + id() + '</span>' + ICON + '</button>'; }
    // A box's label: its name, and the unit as a button.
    function label(el, name) {
      if (el.querySelector('.ql-speed-unit') && el.dataset.qlName === name) return;
      el.dataset.qlName = name;
      el.textContent = name + ' ';
      el.insertAdjacentHTML('beforeend', button());
    }
    function relabel() {
      var feed = ROOT.querySelector('label[for="qc-laser-feed"]');
      if (feed) label(feed, 'Feed Rate');
      [].forEach.call(ROOT.querySelectorAll('.ql-speed-unit'), function(b) {
        b.firstChild.textContent = id();
        b.title = tip();
        b.setAttribute('aria-label', tip());
      });
    }
    // QuickCut writes "Feed Rate (mm/min)" there whenever it sets up the card.
    var qcLaserMode = applyLaserMode;
    applyLaserMode = function() {
      var out = qcLaserMode.apply(this, arguments);
      relabel();
      return out;
    };
    // "Feed 39 in/min", when the card has scrolled away.
    var qcSummary = updateToolSummary;
    updateToolSummary = function() {
      var out = qcSummary.apply(this, arguments);
      if (!own() && toolSummary && !toolSummary.hidden) {
        var from = '</b> ' + state.unitLabel + '/min';
        if (toolSummary.innerHTML.indexOf(from) >= 0) toolSummary.innerHTML = toolSummary.innerHTML.replace(from, '</b> ' + id());
      }
      return out;
    };

    // ------------------------------ Changing ------------------------------
    function set(unit) {
      var all = boxes(), kept = all.map(function(el) {
        if (!String(el.value).trim() || validateField(el.id, el.value)) return null;
        var mm = feedMm(el.id);
        return mm > 0 ? mm : null;
      });
      chosen = unit;
      all.forEach(function(el, i) { if (kept[i] != null) writeFeed(el.id, kept[i]); });
      relabel();
      refreshSteppers();
      all.forEach(function(el) { recheckField(el.id); });
      updateToolSummary();
      scheduleRunNote();
      listeners.forEach(function(fn) { fn(id()); });
      persistSettings({ speedUnit: id() });
    }
    ROOT.addEventListener('click', function(evt) {
      var b = evt.target.closest && evt.target.closest('.ql-speed-unit');
      if (!b) return;
      evt.preventDefault();
      set(core.next(id(), state.isImperial));
    });

    // A box nothing has written yet holds the page's own starting number, in
    // the machine's units a minute: shown in the unit chosen.
    var qcHydrate = hydrateSavedSettings;
    hydrateSavedSettings = function() {
      var out = qcHydrate.apply(this, arguments);
      if (!own()) {
        boxes().forEach(function(el) {
          if (el.hasAttribute('data-mm') || !String(el.value).trim()) return;
          var v = qcParse(el.value, state.isImperial, 'feed');
          if (v != null && isFinite(v)) writeFeed(el.id, displayToMm(v));
        });
      }
      relabel();
      return out;
    };
    try {
      HELP_SHARED.tool.notes.splice(2, 0, 'The unit beside a speed (<kbd>mm/min</kbd>) is a button: tap it to go through <kbd>in/min</kbd>, <kbd>in/s</kbd>, <kbd>mm/s</kbd> and <kbd>mm/min</kbd>. Every speed in QuickLaser changes with it, typed or shown, whatever units the machine uses; the program itself is the same. A speed can still be typed with its own unit (<kbd>20mm/s</kbd>, <kbd>100ipm</kbd>) and is converted.');
    } catch (e) { /* Help is QuickCut's */ }

    return {
      id: id,
      own: own,
      button: button,
      label: label,
      // The program's units a minute, as shown: a number.
      shownProgram: function(v) { var u = core.unitOf(id(), state.isImperial); return core.round(core.fromProgram(v, id(), state.isImperial), u); },
      // The program's units a minute in one of the unit shown.
      perProgram: function() { return core.unitOf(id(), state.isImperial).mm / (state.isImperial ? 25.4 : 1); },
      onChange: function(fn) { listeners.push(fn); }
    };
  })();
