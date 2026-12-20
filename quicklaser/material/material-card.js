  // ======================= QuickLaser: Material Settings =======================
  // A best guess at Laser Power, Feed Rate and Passes for a material, its
  // thickness and the laser's power, behind Material Settings in the Laser
  // column. The numbers are ncsender-laser-feeds' (a library of its own, so
  // that other plugins guess the same); Use puts a line of them in the Laser
  // card, and nothing changes there until it is pressed. Put into the dialog
  // by quicklaser/build.cjs after Fill, whose line interval a fill's guess is for.
  var qlMaterial = (function() {
    var core = makeQuickLaserMaterial(NcLaserFeeds);
    var cur = core.settings(), saveTimer = null;

    // --------------------------------- Markup ---------------------------------
    var card = document.createElement('div');
    card.className = 'qc-header-card';
    card.id = 'ql-mat-card';
    card.innerHTML =
      '<h4 class="qc-header-card-title">Material</h4>' +
      '<button type="button" class="ql-btn" id="ql-mat-open" title="A best guess at the power, speed and passes for a material, to start a test from.">Material Settings&hellip;</button>' +
      '<p class="qc-mode-hint" id="ql-mat-summary"></p>';
    $('qc-common-cards').appendChild(card);

    var option = function(value, label) { return '<option value="' + value + '">' + label + '</option>'; };
    var modal = document.createElement('div');
    modal.className = 'ql-modal';
    modal.hidden = true;
    modal.innerHTML =
      '<div class="ql-dialog" role="dialog" aria-modal="true" aria-label="Material Settings">' +
        '<h3>Material Settings</h3>' +
        '<div class="qc-field"><label for="ql-mat-material">Material</label>' +
          '<select class="qc-select" id="ql-mat-material" title="What is being cut or marked.">' + option('', 'Choose&hellip;') +
            core.materials().map(function(m) { return option(m[0], m[1] + (m[2] ? ' (' + m[2] + ')' : '')); }).join('') +
          '</select></div>' +
        '<div class="qc-row-2">' +
          // A unit field, as QuickCut's lengths are: 1/8in can be typed on a metric machine.
          '<div class="qc-field"><label for="ql-mat-thickness" id="ql-mat-thickness-label">Thickness</label>' +
            '<input class="qc-input" type="text" autocomplete="off" spellcheck="false" data-unit="length" id="ql-mat-thickness" title="How thick the material is. Only a cut depends on it."></div>' +
          '<div class="qc-field"><label for="ql-mat-watts">Laser Power (W)</label>' +
            '<input class="qc-input" type="number" id="ql-mat-watts" min="0.5" max="200" step="0.5" title="The laser module&rsquo;s optical power: what leaves the lens, which is far less than the power it draws."></div>' +
        '</div>' +
        '<div class="qc-field"><label for="ql-mat-style">Strength</label>' +
          '<select class="qc-select" id="ql-mat-style" title="Light is a paler mark, and for a cut about what a laser maker&rsquo;s chart says. Strong is a darker mark, or for a cut that didn&rsquo;t go through.">' +
            core.STYLES.map(function(s) { return option(s[0], s[1]); }).join('') +
          '</select></div>' +
        // The fastest speeds the guesses are held to: speed boxes, as the Laser card's.
        '<div class="qc-row-2">' +
          '<div class="qc-field"><label for="ql-mat-linefeed" id="ql-mat-linefeed-label">Fastest Line</label>' +
            '<input class="qc-input" type="text" autocomplete="off" spellcheck="false" data-unit="feed" id="ql-mat-linefeed" title="The fastest a cut or a scored line is drawn. A guess that would be faster is held here, with the power turned down to give the same burn. Raise it if your machine draws corners cleanly faster: a Test Grid shows where lines start to wobble."></div>' +
          '<div class="qc-field"><label for="ql-mat-fillfeed" id="ql-mat-fillfeed-label">Fastest Fill</label>' +
            '<input class="qc-input" type="text" autocomplete="off" spellcheck="false" data-unit="feed" id="ql-mat-fillfeed" title="The fastest a fill&rsquo;s rows are drawn. A guess that would be faster is held here, with the power turned down to give the same burn. Raise it if your machine draws rows cleanly faster: the job takes less time."></div>' +
        '</div>' +
        '<div class="ql-mat-rows" id="ql-mat-rows"></div>' +
        '<p class="qc-mode-hint" id="ql-mat-hint"></p>' +
        '<div class="ql-actions"><span></span><button type="button" class="ql-btn ql-primary" id="ql-mat-done">Done</button></div>' +
      '</div>';
    ROOT.appendChild(modal);

    var at = function(id) { return ROOT.querySelector('#ql-mat-' + id); };
    // Thickness is one of the laser's own lengths, in the unit picked for them (units/length-units.js).
    var unit = function() { return qlLength.id('laser'); };
    var shown = function(mm) { return qlLength.shown('laser', mm); };
    var plain = function(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };

    // --------------------------------- Values ---------------------------------
    function summary() {
      at('summary').textContent = cur.material
        ? core.nameOf(cur.material) + ' · ' + shown(cur.thickness) + ' ' + unit() + ' · ' + cur.watts + ' W laser'
        : 'None picked.';
    }
    // The boxes, from the settings.
    function fields() {
      at('material').value = cur.material;
      qlLength.label(at('thickness-label'), 'Thickness', 'laser');
      at('thickness').value = shown(cur.thickness);
      at('watts').value = cur.watts;
      at('style').value = cur.style;
      var top = core.fastest(cur, env());
      qlSpeed.label(at('linefeed-label'), 'Fastest Line');
      qlSpeed.label(at('fillfeed-label'), 'Fastest Fill');
      writeFeed('ql-mat-linefeed', top.line);
      writeFeed('ql-mat-fillfeed', top.fill);
    }
    // A fastest speed, mm/min: what its box says once it has been typed in,
    // and no more than the machine's max feed. One still as written, empty
    // or not a speed keeps what it was (none of the owner's own, if so).
    function ownFeed(id, was) {
      var el = at(id);
      if (el.value === el.getAttribute('data-shown')) return was;
      var mm = feedMm('ql-mat-' + id);
      return mm > 0 && isFinite(mm) ? Math.min(mm, state.maxFeedMm > 0 ? state.maxFeedMm : Infinity) : was;
    }
    // The settings, from the boxes. One left empty keeps what it was.
    function read() {
      var t = qlLength.mm('ql-mat-thickness');
      cur = core.settings({ material: at('material').value, thickness: t > 0 ? t : cur.thickness,
        watts: Number(at('watts').value) > 0 ? at('watts').value : cur.watts, style: at('style').value,
        lineFeed: ownFeed('linefeed', cur.lineFeed), fillFeed: ownFeed('fillfeed', cur.fillFeed) });
    }
    // What the guess is worked out within: the machine's max feed, the laser's
    // max S, the Fill settings' line interval and the Beam Width.
    function env() {
      var beam = displayToMm(num('qc-laser-beam', 0));
      return { maxFeed: state.maxFeedMm > 0 ? state.maxFeedMm : 0, maxS: qlSpindle.maxS(), intervalMm: 25.4 / qlFill.get().lpi, beamMm: beam > 0 ? beam : 0 };
    }
    function rows() {
      var list = core.guesses(cur, env()), no = core.refusal(cur), box = at('rows');
      if (!list) {
        box.innerHTML = '';
        at('hint').textContent = 'Pick a material for a best guess at its power, speed and passes.';
        return;
      }
      if (no) {
        box.innerHTML = '<p class="ql-mat-no">' + plain(no) + '</p>';
        at('hint').textContent = '';
        return;
      }
      box.innerHTML = list.map(function(r) {
        // The speed's unit is a button here too: it changes every speed in the dialog.
        var words = !r.ok ? plain(r.why) : plain(qlPower.text(r.power) + ' · ' + feedToDisplay(r.feedMm)) + ' ' + qlSpeed.button() +
          (r.op === 'cut' ? plain(' · ' + r.passes + (r.passes === 1 ? ' pass' : ' passes')) : '');
        return '<span class="ql-mat-op">' + r.label + '</span>' +
          '<span class="ql-mat-val"><span>' + words + '</span>' + (r.note ? '<span class="ql-mat-note">' + plain(r.note) + '</span>' : '') + '</span>' +
          '<button type="button" class="ql-btn" data-use="' + r.op + '"' + (r.ok ? '' : ' disabled') +
            ' title="Puts this power, speed and passes in the Laser card.">Use</button>';
      }).join('');
      at('hint').textContent = 'A best guess from published charts, not tested on your laser: try it on scrap, or burn a Test Grid around it. ' +
        'Fill is for the Fill settings’ ' + qlFill.get().lpi + ' lines per inch.' +
        (list.some(function(r) { return r.ok && r.held; }) ? ' Under 100% power, a guess is held at its fastest speed above: raise that, if your machine draws cleanly faster, for the same burn in less time.' : '');
    }
    // A guess, into the Laser card.
    function use(op) {
      var r = (core.guesses(cur, env()) || []).filter(function(g) { return g.op === op && g.ok; })[0];
      if (!r) return;
      // Artwork has no one power: the guess goes to its layers of that kind.
      if (state.currentTab === 'art' && typeof qlArt !== 'undefined' && qlArt) { qlArt.use(op, r); close(); return; }
      // On Ruler and Grid a cut is the edge's Cut Out: the marks keep the Laser card's.
      if (typeof qlRuler !== 'undefined' && qlRuler && qlRuler.use(op, r)) { close(); return; }
      $('qc-laser-power').value = r.power;
      writeFeed('qc-laser-feed', r.feedMm);
      $('qc-laser-passes').value = r.passes;
      ['qc-laser-power', 'qc-laser-feed', 'qc-laser-passes'].forEach(function(id) {
        ['input', 'change'].forEach(function(ev) { $(id).dispatchEvent(new Event(ev, { bubbles: true })); });
      });
      close();
    }
    function save() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function() { if (rootAlive()) persistSettings({ laserMaterial: cur }); }, 800);
    }
    ['input', 'change'].forEach(function(ev) {
      modal.addEventListener(ev, function(e) {
        read();
        if (e.type === 'change') fields();   // what will be used, as it was understood
        rows();
        summary();
        save();
      });
    });
    modal.addEventListener('click', function(e) {
      var b = e.target.closest && e.target.closest('button[data-use]');
      if (b && !b.disabled) use(b.getAttribute('data-use'));
    });

    // ------------------------------ The window ------------------------------
    function close() {
      modal.hidden = true;
      window.removeEventListener('keydown', onKey, true);
      at('open').focus({ preventScroll: true });
    }
    // Escape shuts this window, not ncSender's whole dialog.
    function onKey(e) {
      if (!rootAlive()) { window.removeEventListener('keydown', onKey, true); return; }
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    }
    // Another unit for speeds, picked here or elsewhere. Picked in a row, the
    // button that was pressed is a new one now: the row's first is as good.
    qlSpeed.onChange(function() {
      if (modal.hidden) return;
      var lost = !modal.contains(document.activeElement) && document.activeElement === document.body;
      rows();
      var b = lost && at('rows').querySelector('.nc-unit-switch');
      if (b) b.focus({ preventScroll: true });
    });
    // The laser's max S, if it comes while this is open.
    qlPower.onChange(function() { if (!modal.hidden) rows(); });
    // Inches or mm for the laser's own lengths: the card says the thickness in it.
    qlLength.onChange(function(tab) { if (tab === 'laser') summary(); });
    at('open').addEventListener('click', function() {
      modal.hidden = false;
      fields();   // the units may not have been known until now
      rows();
      window.addEventListener('keydown', onKey, true);
      // A box, so that ncSender doesn't take the keys for jogging.
      at('material').focus({ preventScroll: true });
    });
    at('done').addEventListener('click', close);
    modal.addEventListener('mousedown', function(e) { if (e.target === modal) close(); });

    // ------------------------------ QuickCut's hooks ------------------------------
    var qcHydrate = hydrateSavedSettings;
    hydrateSavedSettings = function(loaded) {
      var out = qcHydrate.apply(this, arguments);
      // The material is what's on the machine, not part of a program: one
      // loaded from File Manager leaves it.
      if (!loaded && initialConfig && initialConfig.laserMaterial) cur = core.settings(initialConfig.laserMaterial);
      summary();
      return out;
    };
    try {
      HELP_SHARED.tool.notes.splice(2, 0, '<strong>Material Settings</strong> gives a best guess at the power, speed and passes for a material, its thickness and your laser&rsquo;s optical power, for a cut, a scored line or a fill. <strong>Use</strong> puts one in the Laser card. It is worked out from laser makers&rsquo; charts, not tested on your laser: try it on scrap, or burn a <strong>Test Grid</strong> around it.');
    } catch (e) { /* Help is QuickCut's until laser-only.js follows it */ }
    summary();

    return { get: function() { return cur; }, guesses: function() { return core.guesses(cur, env()); } };
  })();
