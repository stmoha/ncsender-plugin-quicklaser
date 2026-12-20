  // ========================= QuickLaser: Scanning Offset =========================
  // The machine's Scanning Offset (text-core.cjs: scanTable), and the
  // alignment test that finds it (scan-test.cjs): burn nine numbered bars,
  // tap the number of the one that came out straight. It is the machine's,
  // not a fill's: kept beside the Fill settings, untouched by Reset to
  // Default and by loading a program, and handed to every fill through
  // qlFill. Behind Scanning Offset on the Fill card. Put into the dialog by
  // quicklaser/build.cjs after the Test Grid tab.
  var qlScan = (function() {
    var core = makeQuickLaserScanTest(qlCore), ui = qlText.ui;
    var table = qlCore.scanTable(initialConfig && initialConfig.scanOffset);
    // The last test burned, until it is answered or forgotten: { feed,
    // level, center, step, offsets, picked (the bar tapped, from 0) }.
    var pending = (initialConfig && initialConfig.scanTest) || null;
    if (pending && !(pending.feed > 0 && Array.isArray(pending.offsets) && pending.offsets.length === core.BARS)) pending = null;
    var chosen = null, labelFont = null, busy = false;

    // --------------------------------- Words ---------------------------------
    function speedWords(mm) { return qlSpeed.shownProgram(mm / (state.isImperial ? 25.4 : 1)) + ' ' + qlSpeed.id(); }
    // Offsets are among the laser's own lengths, in the unit picked for them (units/length-units.js).
    var unit = function() { return qlLength.id('laser'); };
    // An offset as its box shows it.
    function shown(mm) { return qlLength.shown('laser', mm); }
    function lengthWords(mm) { return shown(mm) + ' ' + unit(); }
    // What - and + move an offset by (mm).
    function nudge() { return qlLength.inches('laser') ? 0.0005 * 25.4 : 0.01; }
    function esc(s) { return String(s).replace(/[&<>"]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

    // The speed and power a fill on the tab shown would be burned at: the
    // Test Grid's fastest and strongest, Artwork's fastest filled layer, or
    // the Laser card's.
    function now() {
      if (state.currentTab === 'art' && typeof qlArt !== 'undefined' && qlArt) {
        var fastest = qlArt.fills()[0];
        return { feed: fastest ? fastest.feed : 0, power: fastest ? fastest.power : 0 };
      }
      if (state.currentTab === 'testgrid' && $('qlg-fto')) {
        var s = ['qlg-pfrom', 'qlg-pto'].map(function(id) { var v = qlPower.read($(id)); return isFinite(v) ? v : 0; });
        return { feed: Math.max(feedMm('qlg-ffrom') || 0, feedMm('qlg-fto') || 0), power: Math.max(s[0], s[1]) };
      }
      return { feed: feedMm('qc-laser-feed') || 0, power: readCommonParams().spindleRpm || 0 };
    }
    function entryAt(feed) { return table.filter(function(e) { return qlCore.scanSame(e.feed, feed); })[0] || null; }

    // --------------------------------- Markup ---------------------------------
    var card = $('ql-fill-card');
    card.insertAdjacentHTML('beforeend',
      '<button type="button" class="ql-btn" id="ql-scan-open">Scanning Offset&hellip;</button>' +
      '<p class="qc-mode-hint" id="ql-scan-summary"></p>');
    // Straight, and not: what to look for on the card.
    var PICTURE = '<svg class="ql-scan-picture" viewBox="0 0 150 46" width="150" height="46" aria-hidden="true">' +
      '<rect x="14" y="4" width="12" height="15"/><rect x="8" y="19" width="12" height="15"/><text x="17" y="44">no</text>' +
      '<rect class="ql-scan-yes" x="69" y="4" width="12" height="30"/><text class="ql-scan-yes" x="75" y="44">straight</text>' +
      '<rect x="124" y="4" width="12" height="15"/><rect x="130" y="19" width="12" height="15"/><text x="133" y="44">no</text></svg>';
    var modal = document.createElement('div');
    modal.className = 'ql-modal';
    modal.hidden = true;
    modal.innerHTML =
      '<div class="ql-dialog ql-scan-dialog" role="dialog" aria-modal="true" aria-label="Scanning Offset">' +
        '<h3>Scanning Offset</h3>' +
        '<p class="qc-mode-hint">A burn lands a little way from where it is sent, more the faster the head moves, so the lines burned on the way back miss the lines burned on the way out. Once it is known for a speed, every fill is moved to make up for it.</p>' +
        '<div id="ql-scan-pick" hidden></div>' +
        '<div id="ql-scan-rows"></div>' +
        '<div class="ql-scan-export" id="ql-scan-export" hidden><button type="button" class="ql-btn" id="ql-scan-lbso">Export for LightBurn&hellip;</button>' +
          '<p class="qc-mode-hint" id="ql-scan-lbso-note"></p></div>' +
        '<p class="qc-mode-hint" id="ql-scan-now"></p>' +
        '<h4>Alignment Test</h4>' +
        '<div class="ql-scan-how">' + PICTURE +
          '<p class="qc-mode-hint">Burns nine numbered bars. The front half of each is burned going one way and the back half going the other, and each bar tries a different offset. One comes out straight: its number is the answer.</p></div>' +
        '<div class="ql-scan-levels" role="radiogroup" aria-label="How far apart the bars&rsquo; offsets are">' +
          core.LEVELS.map(function(l) { return '<label class="ql-radio"><input type="radio" name="ql-scan-level" value="' + l.id + '"><span>' + l.name + '</span></label>'; }).join('') + '</div>' +
        '<p class="qc-mode-hint" id="ql-scan-range"></p>' +
        '<div class="ql-actions"><button type="button" class="ql-btn" id="ql-scan-burn"></button>' +
          '<button type="button" class="ql-btn ql-primary" id="ql-scan-done">Done</button></div>' +
      '</div>';
    ROOT.appendChild(modal);
    var part = function(id) { return ROOT.querySelector('#ql-scan-' + id); };

    // -------------------------------- Keeping --------------------------------
    function keep() { return persistSettings({ scanOffset: table, scanTest: pending }); }
    function levelNow() {
      if (chosen) return chosen;
      if (pending && pending.picked != null) return core.next(pending.level, pending.picked);
      return table.length ? 'fine' : 'wide';
    }
    // The test as it would be burned now; null with why when it can't be.
    function proposed() {
      var n = now(), level = levelNow(), fill = qlFill.get(), machine = qlAccel.get();
      // Round what is set for this speed (nothing set: round 0). To start
      // over, Remove what is set.
      var center = qlCore.scanOffsetFor(table, n.feed);
      // The bars run along X, and are only a test if the head is at speed
      // over them: what the machine needs, whatever Overscan is set to.
      var need = machine && machine.x > 0 ? Math.pow(n.feed / 60, 2) / (2 * machine.x) * 1.05 : 0;
      var saved = (initialConfig && initialConfig.testgrid) || {};
      var p = { feed: n.feed, power: n.power, level: level, center: center, fill: fill,
        beam: displayToMm(num('qc-laser-beam', 0)), over: Math.max(qlCore.overscanMm(fill, n.feed), need),
        labelPower: saved.labelPower >= 1 ? saved.labelPower : Math.max(1, Math.round(qlPower.full() * 0.2)),
        labelFeed: saved.labelFeed > 0 ? saved.labelFeed : (state.isImperial ? 40 * 25.4 : 1000) };
      var wrong = core.check(p);
      if (!wrong && n.power > qlPower.full()) wrong = 'Laser Power is more than 100%.';
      return { p: p, wrong: wrong, known: need > 0 };
    }

    // -------------------------------- Showing --------------------------------
    function summary() {
      var n = now(), el = part('summary');
      if (!el) return;
      el.textContent = !table.length ? (pending && pending.picked == null ? 'Not set: a test is waiting for its answer' : 'Not set')
        : n.feed > 0 ? lengthWords(qlCore.scanOffsetFor(table, n.feed)) + ' at ' + speedWords(n.feed) : table.length + ' speed' + (table.length === 1 ? '' : 's') + ' set';
    }
    function rows() {
      part('rows').innerHTML = table.map(function(e, i) {
        return '<div class="ql-scan-row" data-feed="' + e.feed + '"><span class="ql-scan-at">At ' + esc(speedWords(e.feed)) + '</span>' +
          '<button type="button" class="ql-btn ql-scan-step" data-step="-1" aria-label="Less">&minus;</button>' +
          '<input class="qc-input" type="text" autocomplete="off" spellcheck="false" id="ql-scan-o-' + i + '" value="' + shown(e.mm) + '" aria-label="Offset at ' + esc(speedWords(e.feed)) + '">' +
          '<button type="button" class="ql-btn ql-scan-step" data-step="1" aria-label="More">+</button><span>' + unit() + '</span>' +
          '<button type="button" class="ql-btn ql-scan-remove">Remove</button></div>';
      }).join('');
    }
    function picker() {
      var box = part('pick');
      box.hidden = !pending;
      if (!pending) return;
      box.innerHTML = '<h4>Which bar is straight?</h4>' +
        '<p class="qc-mode-hint">The ' + core.level(pending.level).name.toLowerCase() + ' test burned at ' + esc(speedWords(pending.feed)) + '. Tap its number; under each is the offset it tried, in ' + (state.isImperial ? 'inches' : 'mm') + '.</p>' +
        '<div class="ql-scan-bars">' + pending.offsets.map(function(mm, i) {
          return '<button type="button" class="ql-scan-bar' + (pending.picked === i ? ' ql-scan-picked' : '') + '" data-bar="' + i + '"><b>' + (i + 1) + '</b><span>' + shown(mm) + '</span></button>';
        }).join('') + '</div>' +
        '<p class="qc-mode-hint">' + (pending.picked != null
          ? 'Bar ' + (pending.picked + 1) + ': ' + esc(lengthWords(pending.offsets[pending.picked])) + ' at ' + esc(speedWords(pending.feed)) + ' is set. ' +
            (core.atEnd(pending.picked) ? 'It is the end of this test, so the straight one may be past it: the next test is the same again, moved along to have this bar in the middle.'
              : core.finer(pending.level) !== pending.level ? 'A finer test round it will check it.' : 'That is as fine as the test goes.')
          : 'Between two? Tap either: a finer test settles it. If every bar steps the same way, the answer is off the end of this test.') + '</p>' +
        '<button type="button" class="ql-btn" id="ql-scan-forget">Forget This Test</button>';
    }
    function test() {
      var t = proposed(), n = now();
      [].forEach.call(modal.querySelectorAll('input[name="ql-scan-level"]'), function(r) { r.checked = r.value === t.p.level; });
      var burn = part('burn'), range = part('range');
      burn.textContent = 'Burn ' + core.level(t.p.level).name + ' Test' + (n.feed > 0 ? ' at ' + speedWords(n.feed) : '');
      burn.disabled = !!t.wrong || busy;
      range.classList.toggle('ql-fill-short', !!t.wrong);
      if (t.wrong) { range.textContent = t.wrong; return; }
      var each = core.offsets(t.p.feed, t.p.level, t.p.center), reach = t.p.over + Math.max(Math.abs(each[0]), Math.abs(each[each.length - 1]));
      // 50 x 9 mm: the bars and their numbers.
      range.textContent = 'Bars 1 to ' + core.BARS + ' try ' + shown(each[0]) + ' to ' + lengthWords(each[each.length - 1]) + ', ' + lengthWords(core.step(t.p.feed, t.p.level)) +
        ' apart, at the Laser Power set. It burns ' + lengthWords(50) + ' by ' + lengthWords(9) + ' from X0 Y0, and the head runs ' + lengthWords(reach) + ' past each side.' +
        (t.known ? '' : ' This machine\u2019s acceleration isn\u2019t known: turn Overscanning up far enough to be at speed.');
    }
    function show() {
      summary();
      if (modal.hidden) return;
      var n = now(), at = n.feed > 0 ? entryAt(n.feed) : null;
      picker();
      rows();
      part('export').hidden = !table.length;
      if (!table.length) part('lbso-note').textContent = '';
      part('now').textContent = !table.length ? 'Nothing is set yet: fills are burned where they are sent.'
        : n.feed > 0 && !at ? 'At ' + speedWords(n.feed) + ', the Feed Rate now: ' + lengthWords(qlCore.scanOffsetFor(table, n.feed)) + ', worked out from ' + (table.length === 1 ? 'that' : 'those') + '. A test at this speed would make sure.'
        : 'More than 0 where the burn lands behind where it is sent. On the test: back halves to the right of the front halves, raise it; to the left, lower it.';
      test();
    }
    function changed() {
      keep();
      show();
      updateRunNote();
    }

    // -------------------------------- The test --------------------------------
    function loadLabelFont() {
      return labelFont || (labelFont = ui.fetchFile('fonts/EMSReadability.svg', 'text').then(function(svg) { return qlCore.strokeFont(svg); })
        .catch(function(err) { labelFont = null; throw err; }));
    }
    function burn() {
      var t = proposed();
      if (t.wrong || busy) return;
      busy = true;
      test();
      (async function() {
        // Without the numbers if their font can't be had: count from the left.
        var font = await loadLabelFont().catch(function() { return null; });
        var job = core.plan(t.p, font), common = readCommonParams();
        var gcode = core.gcode(job, { imperial: state.isImperial, speedWords: speedWords(job.feed), mistM7: common.mistM7, floodM8: common.floodM8,
          liftLine: common.laserLift ? ui.liftLine() : '' });
        var res = await loadGcodeIntoVisualizer(gcode, 'QuickLaser-AlignmentTest.nc');
        if (!res.ok) throw new Error('load failed: ' + res.status);
        pending = { feed: job.feed, level: job.level, center: job.center, step: job.step, offsets: job.offsets };
        chosen = null;
        await keep();
        // The Laser card's speed and power are kept too, as Generate keeps
        // them: the finer test, after this one is answered, is at the same.
        if (state.currentTab !== 'testgrid' && state.currentTab !== 'art') await persistSettings({ common: { laserFeed: feedMm('qc-laser-feed'), laserPower: common.spindleRpm } });
        setTimeout(function() { window.postMessage({ type: 'close-plugin-dialog' }, '*'); }, 100);
      })().catch(function(err) { alert('QuickLaser couldn\u2019t make the test: ' + err.message); })
        .then(function() { busy = false; if (rootAlive()) show(); });
    }

    // ------------------------------ For LightBurn ------------------------------
    // The table as a LightBurn scanning offsets file, saved by the browser
    // ncSender is open in.
    var LBSO = 'QuickLaser-ScanningOffsets.lbso';
    function exportLightBurn() {
      var note = part('lbso-note');
      try {
        var link = document.createElement('a'), url = URL.createObjectURL(new Blob([qlCore.scanLightBurn(table)], { type: 'application/json' }));
        link.href = url;
        link.download = LBSO;
        ROOT.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function() { URL.revokeObjectURL(url); }, 2000);
        note.textContent = 'Saved as ' + LBSO + '. In LightBurn: Device Settings, Scanning Offset Adjustment, Import, then turn on Enable Scanning Offset Adjustment. Importing replaces the table LightBurn has.';
      } catch (err) {
        note.textContent = 'Couldn\u2019t save the file here: ' + err.message + '. The same numbers can be typed into LightBurn: ' +
          table.map(function(e) { return parseFloat((e.feed / 60).toFixed(2)) + ' mm/s, Line Shift ' + parseFloat(e.mm.toFixed(3)) + ' mm'; }).join('; ') + '.';
      }
    }

    // -------------------------------- Wiring --------------------------------
    modal.addEventListener('click', function(e) {
      var hit = function(sel) { return e.target.closest && e.target.closest(sel); };
      var bar = hit('.ql-scan-bar'), row = hit('.ql-scan-row');
      if (bar && pending) {
        pending.picked = Number(bar.getAttribute('data-bar'));
        table = qlCore.scanWith(table, pending.feed, pending.offsets[pending.picked]);
        chosen = null;
        changed();
      } else if (hit('#ql-scan-forget')) {
        pending = null;
        changed();
      } else if (row && hit('.ql-scan-remove')) {
        table = qlCore.scanWith(table, Number(row.getAttribute('data-feed')), null);
        changed();
      } else if (row && hit('.ql-scan-step')) {
        var feed = Number(row.getAttribute('data-feed')), was = entryAt(feed);
        if (was) table = qlCore.scanWith(table, feed, was.mm + Number(hit('.ql-scan-step').getAttribute('data-step')) * nudge());
        changed();
      } else if (hit('#ql-scan-lbso')) exportLightBurn();
      else if (hit('#ql-scan-burn')) burn();
      else if (hit('#ql-scan-done')) close();
    });
    // An offset typed: a number in the unit shown, or with its own (1.2mm).
    modal.addEventListener('change', function(e) {
      var row = e.target.closest && e.target.closest('.ql-scan-row');
      if (e.target.name === 'ql-scan-level') { chosen = e.target.value; test(); return; }
      if (!row || e.target.tagName !== 'INPUT') return;
      var text = e.target.value, imperial = /mm|cm/i.test(text) ? false : /in|"/i.test(text) ? true : qlLength.inches('laser');
      var v = parseUnitValue(text, imperial, 'length');
      if (v != null && isFinite(v)) table = qlCore.scanWith(table, Number(row.getAttribute('data-feed')), imperial ? v * 25.4 : v);
      changed();
    });
    modal.addEventListener('mousedown', function(e) { if (e.target === modal) close(); });
    function close() {
      modal.hidden = true;
      window.removeEventListener('keydown', onKey, true);
      part('open').focus({ preventScroll: true });
    }
    // Escape shuts this window, not ncSender's whole dialog.
    function onKey(e) {
      if (!rootAlive()) { window.removeEventListener('keydown', onKey, true); return; }
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    part('open').addEventListener('click', function() {
      modal.hidden = false;
      chosen = null;
      show();
      window.addEventListener('keydown', onKey, true);
      // A button, so that ncSender doesn't take the keys for jogging.
      part('done').focus({ preventScroll: true });
    });

    // ------------------------------ QuickCut's hooks ------------------------------
    // Every fill is given the table with its Fill settings.
    qlFill.scanSource(function() { return table; });
    // A speed typed, a tab picked, the speed's unit changed: all end here.
    var qcRunNote = updateRunNote;
    updateRunNote = function() { if (rootAlive()) show(); return qcRunNote.apply(this, arguments); };
    qlAccel.then(function() { if (rootAlive()) show(); });
    try {
      var help = '<strong>Scanning Offset</strong>, under Fill Settings, lines up bi-directional fill. A burn lands a little way from where it is sent, more the faster the head moves, so lines burned on the way back miss those burned on the way out. <strong>Burn Test</strong> makes nine numbered bars at the Feed Rate set, each tried with a different offset, its front half burned going one way and its back half the other: tap the number of the bar that came out straight. A finer test round it then closes in; pick the first or last bar and the next test is the same again, moved along to look past it. The offset is kept for that speed and worked out for the speeds between; test again at any other speed you fill at. It can also be typed, or moved with &minus; and +. <strong>Export for LightBurn</strong> saves the offsets as a .lbso file for LightBurn&rsquo;s Device Settings &rsaquo; Scanning Offset Adjustment &rsaquo; Import.';
      ['text', 'testgrid'].forEach(function(key) { if (HELP_TOPICS[key]) HELP_TOPICS[key].notes.push(help); });
    } catch (e) { console.warn('[QuickLaser] no Help for Scanning Offset:', e); }
    summary();

    // Inches or mm for the laser's own lengths: the offsets are shown in it.
    qlLength.onChange(function(tab) { if (tab === 'laser') show(); });
    return { table: function() { return table; }, pending: function() { return pending; }, core: core };
  })();
