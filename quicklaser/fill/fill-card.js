  // ============================ QuickLaser: Fill ============================
  // LightBurn's Fill settings, one set for Text, Test Grid and the shapes'
  // Fill, behind Fill Settings in the Laser column, with what is set now
  // written under the button. Put into the dialog by quicklaser/build.cjs
  // before the Text tab.
  var qlCore = makeQuickLaserText();
  var qlFill = (function() {
    var listeners = [], saveTimer = null;
    // The machine's Scanning Offset table, which goes with every fill but
    // is not one of these settings: scan-offset.js keeps it.
    var scanTable = function() { return []; };

    // --------------------------------- Markup ---------------------------------
    var card = document.createElement('div');
    card.className = 'qc-header-card';
    card.id = 'ql-fill-card';
    card.innerHTML =
      '<h4 class="qc-header-card-title">Fill</h4>' +
      '<button type="button" class="ql-btn" id="ql-fill-open">Fill Settings&hellip;</button>' +
      '<p class="qc-mode-hint" id="ql-fill-summary"></p>' +
      '<p class="qc-mode-hint ql-fill-short" id="ql-fill-warn" hidden></p>';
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
          number('over', 'Overscan (% of speed)', 'min="0" max="50" step="0.5"', 'Distance to overscan, as a percentage of speed. Under it: how much this machine needs to be at the speed set, from its acceleration.') +
          number('angle', 'Scan Angle (&deg;)', 'min="-360" max="360" step="1"', 'The direction of the lines: 0 runs along X.') +
        '</div>' +
        // What this machine needs, from its acceleration: advise().
        '<div class="ql-fill-advice" id="ql-fill-advice" hidden><p class="qc-mode-hint" id="ql-fill-over-note"></p>' +
          '<button type="button" class="ql-btn" id="ql-fill-over-use"></button></div>' +
        '<div class="ql-radios" role="radiogroup" aria-label="What is filled together">' +
          choice('all', 'Fill All Shapes at Once') + choice('shape', 'Fill Shapes Individually') +
        '</div>' +
        '<p class="qc-mode-hint">At once, each line runs through everything in its row up to 50 mm apart, crossing a gap wider than the overscan at each side and 3 mm more at rapid speed, with the beam off. What is further away is filled as a run of its own. A shape is one letter of text, one number on a ruler or grid, or one copy in a pattern. Test Grid squares are always filled one at a time.</p>' +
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
        overscanOn: field('overon').checked, overscan: field('over').value, scanAngle: field('angle').value, grouping: grouping,
        scanOffset: scanTable()
      });
    }
    function summary() {
      var f = get();
      var apart = qlCore.apartFor(f.lpi, qlLength.inches('laser')) + qlLength.unit('laser');
      field('summary').textContent = f.lpi + ' LPI (' + apart + ' apart) · ' + qlCore.fillWords(f).replace(/^\d+(\.\d+)? LPI, /, '');
      field('over').disabled = !f.overscanOn;
      advise();
    }
    // ------------------------ Overscan this machine needs ------------------------
    // The fastest speed that is filled on the tab shown (mm/min): the Test
    // Grid's front row, the fastest filled layer of Artwork, or the Laser
    // card's Feed Rate.
    function fastest() {
      if (state.currentTab === 'art' && typeof qlArt !== 'undefined' && qlArt) return (qlArt.fills()[0] || { feed: 0 }).feed;
      var ids = state.currentTab === 'testgrid' ? ['qlg-ffrom', 'qlg-fto'] : ['qc-laser-feed'];
      return ids.reduce(function(most, id) { return $(id) ? Math.max(most, feedMm(id) || 0) : most; }, 0);
    }
    function speedWords(mm) { return qlSpeed.shownProgram(mm / (state.isImperial ? 25.4 : 1)) + ' ' + qlSpeed.id(); }
    function lengthWords(mm) { return qlLength.inches('laser') ? parseFloat((mm / 25.4).toFixed(2)) + ' in' : parseFloat(mm.toFixed(1)) + ' mm'; }
    // Under the Overscan box: whether what is set has the head at speed when
    // it burns, what would, and a button that sets it. On the card, only
    // when it is too short. Nothing until the machine has said how hard it
    // speeds up (machine-accel.js), or while there is no speed.
    function advise() {
      var machine = qlAccel.get(), feed = fastest(), f = get();
      var advice = machine ? qlCore.overscanAdvice(f, feed, machine.x, machine.y) : null;
      var short = !!advice && !advice.enough;
      field('advice').hidden = !advice;
      field('warn').hidden = !short;
      if (!advice) return;
      var speed = speedWords(feed);
      var needs = 'This machine needs ' + advice.needed + '% (' + lengthWords(feed / 60 * advice.needed / 100) + '), speeding up at ' +
        Math.round(advice.accel) + ' mm/s\u00b2 (' + advice.settings + ').';
      var says = !short ? 'Enough to be at ' + speed + ' when it burns. ' + needs
        : !f.overscanOn || !f.overscan ? 'Off: every line starts to burn from a stop. ' + needs
        : 'Too short for ' + speed + ': the head is at ' + speedWords(advice.startMm) + ' when it starts to burn. ' + needs;
      if (advice.needed > advice.use) says += ' The box takes ' + advice.use + '% at most: the head is then at ' + speedWords(advice.useStartMm) + '.';
      field('over-note').textContent = says;
      field('over-note').classList.toggle('ql-fill-short', short);
      var use = field('over-use'), set = f.overscanOn && f.overscan === advice.use;
      use.hidden = !short || set;
      use.textContent = 'Use ' + advice.use + '%';
      use.setAttribute('data-use', advice.use);
      field('warn').textContent = 'Overscan is too short for ' + speed + ': see Fill Settings.';
    }
    // Line Interval, from Lines per Inch: in the unit picked for the laser's own
    // lengths (units/length-units.js), which its label's button changes.
    function showInterval() {
      qlLength.label(field('interval-label'), 'Line Interval', 'laser');
      field('interval').value = qlCore.apartFor(get().lpi, qlLength.inches('laser'));
    }
    // What was typed, in the unit shown. Units written with it are
    // read in their own, so 0.1mm on an imperial machine is 254 exactly.
    function lpiTyped(text) {
      var imperial = /mm|cm/i.test(text) ? false : /in|"/i.test(text) ? true : qlLength.inches('laser');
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
      saveTimer = setTimeout(function() {
        if (!rootAlive()) return;
        var fill = get();
        delete fill.scanOffset;   // the machine's, kept by itself
        persistSettings({ fill: fill });
      }, 800);
    }
    function changed() {
      summary();
      save();
      listeners.forEach(function(f) { f(); });
      updateRunNote();   // a filled shape's time
    }
    field('over-use').addEventListener('click', function() {
      field('overon').checked = true;
      field('over').value = this.getAttribute('data-use');
      changed();
    });
    // A speed typed, a tab picked, the speed's unit changed: all end in the
    // run note. And once the machine has answered.
    ROOT.addEventListener('input', function(e) { if (e.target && e.target.getAttribute && e.target.getAttribute('data-unit') === 'feed') advise(); });
    var qcRunNote = updateRunNote;
    updateRunNote = function() { if (rootAlive()) advise(); return qcRunNote.apply(this, arguments); };
    qlAccel.then(function() { if (rootAlive()) advise(); });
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
    stepOf = function(el) {
      var imperial = qlLength.inches('laser');
      if (el.id === 'ql-fill-lpi') return { step: 1, min: 10, max: 1270 };
      if (el.id !== 'ql-fill-interval') return qcStepOf.apply(this, arguments);
      return { step: imperial ? 0.0005 : 0.01, min: qlCore.apartFor(1270, imperial), max: qlCore.apartFor(10, imperial) };
    };
    // Added before QuickCut's own arrow keys, which step a length by 1.
    ROOT.addEventListener('keydown', function(e) {
      if (e.target !== field('interval') || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      var s = stepOf(e.target), now = parseUnitValue(e.target.value, qlLength.inches('laser'), 'length') || 0;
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

    // Inches or mm for the laser's own lengths: Line Interval is written from Lines per Inch again, exactly.
    qlLength.onChange(function(tab) { if (tab === 'laser') { showInterval(); summary(); } });
    return { get: get, set: set, refresh: summary, onChange: function(f) { listeners.push(f); }, scanSource: function(f) { scanTable = f; } };
  })();
