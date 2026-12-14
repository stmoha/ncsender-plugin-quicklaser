  // ======================= QuickLaser: power as a percent =======================
  // Every power in the dialog is a percent of the laser's full power. What
  // S that is, is said in one place: under Laser Power, from the laser's own
  // spindle (laser-spindle.js). The program is unchanged: its S is that
  // percent of the max S.
  //
  // QuickCut's own Laser Power box holds an S and is read and written by
  // QuickCut in many places. It stays as it is, hidden; a percent box stands
  // in front of it and the two are kept in step. Put into the dialog by
  // quicklaser/build.cjs after laser-spindle.js.
  var qlPower = (function() {
    var core = makeQuickLaserPower(), listeners = [], busy = false;
    function maxS() { return qlSpindle.maxS(); }

    // A percent box: it keeps the exact S it was given while it still shows
    // it, so that 23.5% of S255 comes back as S60, not S59.
    function write(el, s) {
      if (!(s >= 0) || !isFinite(s)) { el.value = ''; el.removeAttribute('data-s'); return; }
      el.value = core.percent(s, maxS());
      el.setAttribute('data-s', String(s));
      el.setAttribute('data-shown', el.value);
    }
    // The S of a percent box; NaN when it can't be read.
    function read(el) {
      if (el.hasAttribute('data-s') && el.value === el.getAttribute('data-shown')) return Number(el.getAttribute('data-s'));
      var n = Number(el.value);
      return String(el.value).trim() === '' || !isFinite(n) ? NaN : core.sOf(n, maxS());
    }
    function all() { return [].slice.call(ROOT.querySelectorAll('input[data-power]')); }

    // ------------------------------ The Laser card ------------------------------
    var qc = $('qc-laser-power'), qcField = qc.closest('.qc-field');
    var field = document.createElement('div');
    field.className = 'qc-field';
    field.innerHTML = '<label for="ql-power">Laser Power (%)</label>' +
      '<input class="qc-input" type="number" id="ql-power" data-power min="1" max="100" step="1" title="The laser&rsquo;s power, as a percent of its full power. Starts low: test on scrap and raise it.">' +
      '<p class="qc-mode-hint" id="ql-power-full"></p>';
    qcField.parentNode.insertBefore(field, qcField);
    qcField.classList.add('ql-power-s');
    var mine = field.querySelector('#ql-power'), says = field.querySelector('#ql-power-full');

    // QuickCut's box, from the percent typed.
    function toQc(kind) {
      var s = read(mine);
      busy = true;
      try {
        qc.value = isFinite(s) ? s : '';
        qc.dispatchEvent(new Event(kind, { bubbles: true }));
      } finally { busy = false; }
    }
    // The percent, from QuickCut's box: saved settings, a loaded program,
    // Material Settings' Use.
    function fromQc() {
      write(mine, qc.value === '' ? NaN : Number(qc.value));
      if (mine.dataset.qcError) recheckField('ql-power');
    }
    ['input', 'change'].forEach(function(kind) {
      mine.addEventListener(kind, function() { toQc(kind); });
      qc.addEventListener(kind, function() { if (!busy) fromQc(); });
    });
    fromQc();

    // The percent box is checked as QuickCut checks its own (on leaving it,
    // and before Generate), with its own words. QuickCut's box is out of
    // sight, which QuickCut takes as not in use: it holds what this put there.
    var qcRules = validationRules;
    validationRules = function() {
      var rules = qcRules.apply(this, arguments);
      rules['ql-power'] = { min: 0.1, max: 100, label: 'Laser Power' };
      return rules;
    };
    var qcValidate = validateField;
    validateField = function(id, value) {
      return id === 'ql-power' ? core.problem(value, 'Laser Power') || null : qcValidate.apply(this, arguments);
    };
    // The - and + buttons of a percent box.
    var qcStepOf = stepOf;
    stepOf = function(el) {
      return el.hasAttribute && el.hasAttribute('data-power') ? { step: 1, min: 1, max: 100 } : qcStepOf.apply(this, arguments);
    };
    // "Laser S100", when the card has scrolled away.
    var qcSummary = updateToolSummary;
    updateToolSummary = function() {
      var out = qcSummary.apply(this, arguments);
      if (toolSummary && !toolSummary.hidden && isFinite(Number(qc.value))) {
        var from = 'Laser <b>S' + qc.value + '</b>';
        if (toolSummary.innerHTML.indexOf(from) >= 0) toolSummary.innerHTML = toolSummary.innerHTML.replace(from, 'Laser <b>' + core.text(Number(qc.value), maxS()) + '</b>');
      }
      return out;
    };
    var qcHydrate = hydrateSavedSettings;
    hydrateSavedSettings = function() {
      var out = qcHydrate.apply(this, arguments);
      fromQc();
      return out;
    };

    // ------------------------------ What 100% is ------------------------------
    function said() { says.textContent = core.says(qlSpindle.get()); }
    said();
    // The laser's max S, once the machine has given it: every percent still
    // as written is worked out again from its S.
    qlSpindle.then(function() {
      said();
      all().forEach(function(el) { if (el.hasAttribute('data-s') && el.value === el.getAttribute('data-shown')) write(el, Number(el.getAttribute('data-s'))); });
      refreshSteppers();
      listeners.forEach(function(fn) { fn(); });
    });

    return {
      write: write,
      read: read,
      full: function() { return core.full(maxS()); },
      // An S, as "23.5%".
      text: function(s) { return core.text(s, maxS()); },
      onChange: function(fn) { listeners.push(fn); }
    };
  })();
