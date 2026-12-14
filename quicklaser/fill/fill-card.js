  // ============================ QuickLaser: Fill ============================
  // LightBurn's Fill settings, one set for Text, Test Grid and the shapes'
  // Fill, behind Fill Settings in the Laser column, with what is set now
  // written under the button. Put into the dialog by quicklaser/build.cjs
  // before the Text tab.
  var qlCore = makeQuickLaserText();
  var qlFill = (function() {
    var listeners = [], saveTimer = null;

    // --------------------------------- Markup ---------------------------------
    var card = document.createElement('div');
    card.className = 'qc-header-card';
    card.id = 'ql-fill-card';
    card.innerHTML =
      '<h4 class="qc-header-card-title">Fill</h4>' +
      '<button type="button" class="ql-btn" id="ql-fill-open">Fill Settings&hellip;</button>' +
      '<p class="qc-mode-hint" id="ql-fill-summary"></p>';
    $('qc-common-cards').appendChild(card);

    var toggle = function(id, label, title) {
      return '<label class="qc-switch-label" title="' + title + '"><span>' + label + '</span><span class="qc-switch"><input type="checkbox" id="ql-fill-' + id + '"><span class="qc-switch-track"></span></span></label>';
    };
    var number = function(id, label, attrs, title) {
      return '<div class="qc-field"><label for="ql-fill-' + id + '">' + label + '</label><input class="qc-input" type="number" id="ql-fill-' + id + '" ' + attrs + ' title="' + title + '"></div>';
    };
    var choice = function(value, label) {
      return '<label class="ql-radio"><input type="radio" name="ql-fill-group" value="' + value + '"><span>' + label + '</span></label>';
    };
    var modal = document.createElement('div');
    modal.className = 'ql-modal';
    modal.hidden = true;
    modal.innerHTML =
      '<div class="ql-dialog" role="dialog" aria-modal="true" aria-label="Fill Settings">' +
        '<h3>Fill Settings</h3>' +
        '<div class="qc-row-2">' +
          // A unit field, as QuickCut's lengths are: 0.1mm can be typed on an imperial machine.
          '<div class="qc-field"><label for="ql-fill-interval" id="ql-fill-interval-label">Line Interval</label>' +
            '<input class="qc-input" type="text" autocomplete="off" spellcheck="false" data-unit="length" id="ql-fill-interval" title="How far apart the lines run. Setting this sets Lines per Inch."></div>' +
          number('lpi', 'Lines per Inch', 'min="10" max="1270" step="any" value="254"', 'How close the lines that fill a shape run. 254 is lines 0.1 mm apart. Fewer is faster and lighter.') +
        '</div>' +
        toggle('bidi', 'Bi-directional Fill', 'Burns on the way back too. Off: every line runs the same way, with a rapid back.') +
        toggle('cross', 'Cross-Hatch', 'Fills a second time, at right angles to the first.') +
        toggle('overon', 'Overscanning', 'Runs the head past both ends of every line with the beam off, so it is at full speed when it burns.') +
        '<div class="qc-row-2">' +
          number('over', 'Overscan (% of speed)', 'min="0" max="50" step="0.5"', 'Distance to overscan, as a percentage of speed.') +
          number('angle', 'Scan Angle (&deg;)', 'min="-360" max="360" step="1"', 'The direction of the lines: 0 runs along X.') +
        '</div>' +
        '<div class="ql-radios" role="radiogroup" aria-label="What is filled together">' +
          choice('all', 'Fill All Shapes at Once') + choice('shape', 'Fill Shapes Individually') +
        '</div>' +
        '<p class="qc-mode-hint">A shape is one letter of text, or one copy in a pattern. Test Grid squares are always filled one at a time.</p>' +
        '<div class="ql-actions"><button type="button" class="ql-btn" id="ql-fill-reset">Reset to Default</button>' +
          '<button type="button" class="ql-btn ql-primary" id="ql-fill-done">Done</button></div>' +
      '</div>';
    ROOT.appendChild(modal);

    var field = function(id) { return ROOT.querySelector('#ql-fill-' + id); };
    var radios = function() { return modal.querySelectorAll('input[name="ql-fill-group"]'); };

    // --------------------------------- Values ---------------------------------
    function get() {
      var grouping = 'all';
      radios().forEach(function(r) { if (r.checked) grouping = r.value; });
      return qlCore.fillSettings({
        lpi: field('lpi').value, bidirectional: field('bidi').checked, crossHatch: field('cross').checked,
        overscanOn: field('overon').checked, overscan: field('over').value, scanAngle: field('angle').value, grouping: grouping
      });
    }
    function summary() {
      var f = get();
      var apart = qlCore.apartFor(f.lpi, state.isImperial) + (state.isImperial ? ' in' : ' mm');
      field('summary').textContent = f.lpi + ' LPI (' + apart + ' apart) · ' + qlCore.fillWords(f).replace(/^\d+(\.\d+)? LPI, /, '');
      field('over').disabled = !f.overscanOn;
    }
    // Line Interval, in the machine's units, from Lines per Inch.
    function showInterval() {
      field('interval-label').textContent = 'Line Interval (' + (state.isImperial ? 'in' : 'mm') + ')';
      field('interval').value = qlCore.apartFor(get().lpi, state.isImperial);
    }
    // What was typed, in the machine's units. Units written with it are
    // read in their own, so 0.1mm on an imperial machine is 254 exactly.
    function lpiTyped(text) {
      var imperial = /mm|cm/i.test(text) ? false : /in|"/i.test(text) ? true : state.isImperial;
      return qlCore.lpiFor(parseUnitValue(text, imperial, 'length'), imperial);
    }
    // Either one sets the other. On leaving, both show what will be used.
    function link(e) {
      var lpi = field('lpi'), apart = field('interval');
      if (e.target !== lpi && e.target !== apart) return;
      if (e.target === apart) {
        var typed = lpiTyped(apart.value);
        if (typed) lpi.value = typed;
      }
      if (e.type === 'change') lpi.value = get().lpi;
      if (e.target === lpi || e.type === 'change') showInterval();
    }
    function set(given) {
      var f = qlCore.fillSettings(given);
      field('lpi').value = f.lpi;
      field('bidi').checked = f.bidirectional;
      field('cross').checked = f.crossHatch;
      field('overon').checked = f.overscanOn;
      field('over').value = f.overscan;
      field('angle').value = f.scanAngle;
      radios().forEach(function(r) { r.checked = r.value === f.grouping; });
      showInterval();
      summary();
    }
    function save() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function() { if (rootAlive()) persistSettings({ fill: get() }); }, 800);
    }
    function changed() {
      summary();
      save();
      listeners.forEach(function(f) { f(); });
      updateRunNote();   // a filled shape's time
    }
    [card, modal].forEach(function(part) {
      ['input', 'change'].forEach(function(ev) { part.addEventListener(ev, function(e) { link(e); changed(); }); });
    });

    // ------------------------------ The window ------------------------------
    function close() {
      modal.hidden = true;
      window.removeEventListener('keydown', onKey, true);
      field('open').focus({ preventScroll: true });
    }
    // Escape shuts this window, not ncSender's whole dialog.
    function onKey(e) {
      if (!rootAlive()) { window.removeEventListener('keydown', onKey, true); return; }
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    field('open').addEventListener('click', function() {
      modal.hidden = false;
      showInterval();   // the units may not have been known until now
      window.addEventListener('keydown', onKey, true);
      // A box, so that ncSender doesn't take the keys for jogging.
      field('lpi').focus({ preventScroll: true });
    });
    field('done').addEventListener('click', close);
    field('reset').addEventListener('click', function() { set(qlCore.FILL); changed(); });
    modal.addEventListener('mousedown', function(e) { if (e.target === modal) close(); });

    // ------------------------------ QuickCut's hooks ------------------------------
    // QuickCut sizes its steps for a part, not for the gap between two lines.
    var qcStepOf = stepOf;
    stepOf = function(el, imperial) {
      if (el.id === 'ql-fill-lpi') return { step: 1, min: 10, max: 1270 };
      if (el.id !== 'ql-fill-interval') return qcStepOf.apply(this, arguments);
      return { step: imperial ? 0.0005 : 0.01, min: qlCore.apartFor(1270, imperial), max: qlCore.apartFor(10, imperial) };
    };
    // Added before QuickCut's own arrow keys, which step a length by 1.
    ROOT.addEventListener('keydown', function(e) {
      if (e.target !== field('interval') || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      var s = stepOf(e.target, state.isImperial), now = parseUnitValue(e.target.value, state.isImperial, 'length') || 0;
      var next = now + (e.key === 'ArrowUp' ? 1 : -1) * s.step * (e.shiftKey ? 10 : 1);
      e.target.value = parseFloat(Math.min(s.max, Math.max(s.min, next)).toFixed(4));
      e.target.dispatchEvent(new Event('input', { bubbles: true }));
    }, true);
    var qcHydrate = hydrateSavedSettings;
    hydrateSavedSettings = function(loaded) {
      var out = qcHydrate.apply(this, arguments);
      var from = loaded || initialConfig || {};
      // A program carries the settings it was filled with, in its tab's.
      var fill = from.fill;
      if (loaded) Object.keys(from).forEach(function(key) { if (from[key] && from[key].fill) fill = from[key].fill; });
      if (fill) { set(fill); if (loaded) save(); }
      else summary();
      return out;
    };
    // Their tips stay off the shapes' Help, where there may be nothing to fill;
    // the Text and Test Grid help says what they do.
    var qcHelpTips = helpTips;
    helpTips = function(tips) {
      return qcHelpTips(tips.filter(function(t) { return !/^Fill Settings/.test(t.name); }));
    };
    set(qlCore.FILL);

    return { get: get, set: set, onChange: function(f) { listeners.push(f); } };
  })();
