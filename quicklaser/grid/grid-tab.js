  // ========================== QuickLaser: Test Grid ==========================
  // Put into the dialog by quicklaser/build.cjs after the Text tab, whose
  // shared pieces (qlText) it uses. The squares and the program come from
  // grid-core.cjs.
  var qlGrid = (function() {
    var core = makeQuickLaserGrid(qlText.core), ui = qlText.ui;
    var job = null, saved = null, filled = false, labelFont = null;
    var renderTimer = null, saveTimer = null, renderRun = 0, mode = 'engrave', edge = 'none', swap = false;
    // The fields of the card's edge: which of Etch and Cut Out shows each.
    var EDGE_FIELDS = { epower: 'etch', efeed: 'etch', cpower: 'cut', cfeed: 'cut', cpasses: 'cut', margin: 'etch cut' };

    // --------------------------------- Markup ---------------------------------
    var nav = document.createElement('button');
    nav.type = 'button';
    nav.className = 'qc-nav-btn';
    nav.setAttribute('data-tab', 'testgrid');
    nav.innerHTML = '<span class="qc-nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/></svg></span><span class="qc-nav-label">Test Grid</span>';
    var textNav = ROOT.querySelector('.qc-nav-btn[data-tab="text"]');
    textNav.parentNode.insertBefore(nav, textNav.nextSibling);

    var number = function(id, label, attrs, title) { return ui.field('qlg-' + id, label, 'type="number" ' + attrs, title); };
    var measure = function(id, label, unit, attrs, title) { return ui.field('qlg-' + id, label, 'type="text" data-unit="' + unit + '" ' + attrs, title); };
    var tool = function(id, label, title) { return '<button type="button" class="qlt-tool" id="qlg-' + id + '" title="' + title + '" aria-pressed="false">' + label + '</button>'; };
    var section = document.createElement('section');
    section.className = 'qc-content';
    section.setAttribute('data-view', 'testgrid');
    section.innerHTML =
      '<header class="qc-panel-header"><div class="qc-panel-title-row"><h2 class="qc-panel-title">Test Grid</h2>' +
      '<p class="qc-panel-sub">Burn squares at stepped speeds and powers on a scrap, to find the settings for a material.</p></div></header>' +
      '<div class="qc-panel qlt-panel"><div class="qlt-stack">' +
        '<div class="qc-header-card">' +
          '<h4 class="qc-header-card-title">Squares</h4>' +
          '<div class="qlt-toolbar"><span class="qlt-group">' + tool('engrave', 'Engrave', 'Fill each square, as text and pockets are engraved') + tool('cut', 'Cut', 'Trace each square’s edge, as shapes are cut') + '</span>' +
            '<span class="qlt-group">' + tool('power-x', 'Power on X', 'Power rises to the right; speed falls towards the back') + tool('speed-x', 'Speed on X', 'Speed falls to the right; power rises towards the back') + '</span></div>' +
          '<div class="qc-row-3">' +
            number('pfrom', 'Power From (%)', 'data-power min="1" max="100" step="1"', 'The power of the left column, as a percent of the laser&rsquo;s full power.') +
            number('pto', 'Power To (%)', 'data-power min="1" max="100" step="1"', 'The power of the right column, as a percent of the laser&rsquo;s full power.') +
            number('cols', 'Columns', 'min="1" max="12" step="1"', 'How many powers to try.') +
          '</div>' +
          '<div class="qc-row-3">' +
            measure('ffrom', 'Speed From', 'feed', 'min="1" step="1"', 'The slowest Feed Rate to try: the back row.') +
            measure('fto', 'Speed To', 'feed', 'min="1" step="1"', 'The fastest Feed Rate to try: the front row.') +
            number('rows', 'Rows', 'min="1" max="12" step="1"', 'How many speeds to try.') +
          '</div>' +
          '<div class="qc-row-2">' +
            measure('size', 'Square Size', 'length', 'min="0.04" step="1"', 'The width and depth of each square.') +
            measure('gap', 'Gap', 'length', 'min="0" step="1"', 'Room between the squares.') +
          '</div>' +
        '</div>' +
        ui.previewCard('qlg', 'grid') +
        '<div class="qc-header-card">' +
          '<h4 class="qc-header-card-title">Labels</h4>' +
          '<label class="qc-switch-label" title="Burns the speeds and powers beside the squares, so the scrap says what each one was."><span>Burn Labels</span><span class="qc-switch"><input type="checkbox" id="qlg-labels" checked><span class="qc-switch-track"></span></span></label>' +
          '<div class="qc-row-3">' +
            number('lpower', 'Label Power (%)', 'data-power min="1" max="100" step="1"', 'A power that marks this material without burning it through.') +
            measure('lfeed', 'Label Speed', 'feed', 'min="1" step="1"', 'The Feed Rate of the labels.') +
            ui.field('qlg-title', 'Title', 'type="text" maxlength="40" placeholder="e.g. birch ply"', 'Burned above the grid: the material, the date.') +
          '</div>' +
        '</div>' +
        '<div class="qc-header-card">' +
          '<h4 class="qc-header-card-title">Card Edge</h4>' +
          '<div class="qlt-toolbar"><span class="qlt-group">' + tool('edge-none', 'None', 'Only the squares and labels') +
            tool('edge-etch', 'Etch', 'Draw a line round the whole test') +
            tool('edge-cut', 'Cut Out', 'Cut the whole test out of the scrap, after everything else is burned') + '</span></div>' +
          '<div class="qlg-edge-row">' +
            number('epower', 'Etch Power (%)', 'data-power min="1" max="100" step="1"', 'A power that marks this material without burning it through.') +
            measure('efeed', 'Etch Speed', 'feed', 'min="1" step="1"', 'The Feed Rate of the etched line.') +
            number('cpower', 'Cut Power (%)', 'data-power min="1" max="100" step="1"', 'The power that cuts through this material.') +
            measure('cfeed', 'Cut Speed', 'feed', 'min="1" step="1"', 'The Feed Rate that cuts through this material.') +
            number('cpasses', 'Cut Passes', 'min="1" max="99" step="1"', 'How many times the edge is traced. The squares have their own, in the Laser column.') +
            measure('margin', 'Margin', 'length', 'min="0" step="1"', 'Room between the edge and the squares and labels.') +
          '</div>' +
        '</div>' +
      '</div></div>' +
      '<div class="qc-panel-footer"><button type="button" class="qc-primary-btn" id="qc-grid-generate">Generate</button></div>';
    var cutterView = ROOT.querySelector('.qc-content[data-view="cutter"]');
    cutterView.parentNode.insertBefore(section, cutterView);
    var el = function(id) { return section.querySelector('#qlg-' + id); };

    // --------------------------------- Values ---------------------------------
    // Settings keep lengths in mm and speeds in mm/min, so a change of the
    // app's units keeps them.
    function defaults() {
      // 10% to 100% of the laser's full power.
      var imp = state.isImperial, most = qlPower.full();
      return {
        mode: 'engrave', swap: false, cols: 5, rows: 5, powerFrom: Math.round(most * 0.1), powerTo: most,
        feedFrom: imp ? 20 * 25.4 : 500, feedTo: imp ? 120 * 25.4 : 3000,
        size: imp ? 9.525 : 10, gap: imp ? 3.175 : 3,
        labels: true, labelPower: Math.round(most * 0.2), labelFeed: imp ? 40 * 25.4 : 1000,
        title: '', origin: 'front-left', offsetX: 0, offsetY: 0,
        edge: 'none', margin: imp ? 3.175 : 3, etchPower: Math.round(most * 0.2), etchFeed: imp ? 40 * 25.4 : 1000,
        cutPower: most, cutFeed: imp ? 12 * 25.4 : 300, cutPasses: 1
      };
    }
    // This tab's lengths are in its own unit, inches or mm (units/length-units.js).
    var shown = function(mm) { return qlLength.shown('grid', mm); };
    function fill(s) {
      s = Object.assign(defaults(), s);
      setMode(s.mode);
      setSwap(s.swap);
      [['cols', s.cols], ['rows', s.rows],
        ['size', shown(s.size)], ['gap', shown(s.gap)],
        ['title', s.title || ''], ['offx', shown(s.offsetX || 0)], ['offy', shown(s.offsetY || 0)],
        ['cpasses', s.cutPasses], ['margin', shown(s.margin)]
      ].forEach(function(f) { el(f[0]).value = f[1]; });
      // Powers, as a percent of the laser's full power: settings keep the S.
      [['pfrom', s.powerFrom], ['pto', s.powerTo], ['lpower', s.labelPower], ['epower', s.etchPower], ['cpower', s.cutPower]].forEach(function(f) { qlPower.write(el(f[0]), f[1]); });
      // Speeds, in the unit chosen for them.
      [['ffrom', s.feedFrom], ['fto', s.feedTo], ['lfeed', s.labelFeed], ['efeed', s.etchFeed], ['cfeed', s.cutFeed]].forEach(function(f) { writeFeed('qlg-' + f[0], f[1]); });
      el('labels').checked = s.labels !== false;
      originAt.set(s.origin);
      labelFields();
      setEdge(s.edge);
      filled = true;
    }
    // What the form says: lengths in mm, speeds in the program's units a
    // minute, powers as the S of M3 and M4.
    function values() {
      var v = function(id) {
        if (!el(id).hasAttribute('data-power')) return num('qlg-' + id, 0);
        var s = qlPower.read(el(id));
        return isFinite(s) ? s : 0;
      };
      var beam = displayToMm(num('qc-laser-beam', 0));
      return {
        mode: mode, swap: swap, cols: v('cols'), rows: v('rows'), powerFrom: v('pfrom'), powerTo: v('pto'), feedFrom: v('ffrom'), feedTo: v('fto'),
        size: qlLength.mm('qlg-size'), gap: qlLength.mm('qlg-gap'), fill: qlFill.get(),
        beam: beam > 0 ? beam : 0.1, passes: Math.max(1, Math.floor(num('qc-laser-passes', 1))),
        labels: el('labels').checked, labelPower: v('lpower'), labelFeed: v('lfeed'), title: el('title').value,
        // The labels burned on the card say powers and speeds as the dialog shows them.
        powerMax: qlPower.full(),
        speedLabel: qlSpeed.own() ? '' : qlSpeed.id(), speedPer: qlSpeed.own() ? 0 : qlSpeed.perProgram(),
        imperial: state.isImperial, origin: originAt.get(), offsetX: qlLength.mm('qlg-offx'), offsetY: qlLength.mm('qlg-offy'),
        edge: edge, margin: qlLength.mm('qlg-margin'), etchPower: v('epower'), etchFeed: v('efeed'), cutPower: v('cpower'), cutFeed: v('cfeed'), cutPasses: v('cpasses')
      };
    }
    function settings() {
      var v = values();
      return {
        mode: v.mode, swap: v.swap, cols: v.cols, rows: v.rows, powerFrom: v.powerFrom, powerTo: v.powerTo,
        feedFrom: displayToMm(v.feedFrom), feedTo: displayToMm(v.feedTo), size: v.size, gap: v.gap,
        labels: v.labels, labelPower: v.labelPower, labelFeed: displayToMm(v.labelFeed), title: v.title,
        origin: v.origin, offsetX: v.offsetX, offsetY: v.offsetY,
        edge: v.edge, margin: v.margin, etchPower: v.etchPower, etchFeed: displayToMm(v.etchFeed),
        cutPower: v.cutPower, cutFeed: displayToMm(v.cutFeed), cutPasses: v.cutPasses
      };
    }
    function saveSoon() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function() {
        if (!rootAlive() || !filled) return;
        saved = settings();
        persistSettings({ testgrid: saved });
      }, 800);
    }
    var changed = function() { renderSoon(); saveSoon(); };

    function setMode(value) {
      mode = value === 'cut' ? 'cut' : 'engrave';
      el('engrave').setAttribute('aria-pressed', mode === 'engrave' ? 'true' : 'false');
      el('cut').setAttribute('aria-pressed', mode === 'cut' ? 'true' : 'false');
      section.classList.toggle('qlg-cutting', mode === 'cut');   // nothing to fill
    }
    // Which of the two runs along X. How many powers and how many speeds stay
    // as they are: only which is the columns and which the rows changes.
    function setSwap(value) {
      swap = !!value;
      el('power-x').setAttribute('aria-pressed', swap ? 'false' : 'true');
      el('speed-x').setAttribute('aria-pressed', swap ? 'true' : 'false');
      name('cols', swap ? 'Rows' : 'Columns', 'How many powers to try.');
      name('rows', swap ? 'Columns' : 'Rows', 'How many speeds to try.');
      name('pfrom', '', 'The power of the ' + (swap ? 'front row' : 'left column') + ', as a percent of the laser’s full power.');
      name('pto', '', 'The power of the ' + (swap ? 'back row' : 'right column') + ', as a percent of the laser’s full power.');
      name('ffrom', '', 'The slowest Feed Rate to try: the ' + (swap ? 'right column.' : 'back row.'));
      name('fto', '', 'The fastest Feed Rate to try: the ' + (swap ? 'left column.' : 'front row.'));
    }
    // A field's label (kept when '') and tooltip.
    function name(id, label, title) {
      el(id).title = title;
      if (!label) return;
      section.querySelector('label[for="qlg-' + id + '"]').textContent = label;
      el(id).closest('.qc-field').querySelectorAll('button[aria-label]').forEach(function(b) {
        b.setAttribute('aria-label', b.getAttribute('aria-label').replace(/Columns|Rows/, label));
      });
    }
    function labelFields() {
      ['lpower', 'lfeed', 'title'].forEach(function(id) { el(id).disabled = !el('labels').checked; });
    }
    function setEdge(value) {
      edge = value === 'etch' || value === 'cut' ? value : 'none';
      ['none', 'etch', 'cut'].forEach(function(id) { el('edge-' + id).setAttribute('aria-pressed', id === edge ? 'true' : 'false'); });
      Object.keys(EDGE_FIELDS).forEach(function(id) {
        el(id).closest('.qc-field').style.display = EDGE_FIELDS[id].split(' ').indexOf(edge) >= 0 ? '' : 'none';
      });
    }
    ['none', 'etch', 'cut'].forEach(function(id) { el('edge-' + id).addEventListener('click', function() { setEdge(id); changed(); }); });
    var originAt = ui.originPicker(section, 'qlg', 'front-left', changed);
    ['engrave', 'cut'].forEach(function(id) { el(id).addEventListener('click', function() { setMode(id); changed(); }); });
    [['power-x', false], ['speed-x', true]].forEach(function(b) { el(b[0]).addEventListener('click', function() { setSwap(b[1]); changed(); }); });
    el('labels').addEventListener('change', function() { labelFields(); changed(); });
    ['pfrom', 'pto', 'cols', 'rows', 'ffrom', 'fto', 'size', 'gap', 'lpower', 'lfeed', 'title', 'offx', 'offy'].concat(Object.keys(EDGE_FIELDS)).forEach(function(id) {
      ['input', 'change'].forEach(function(ev) { el(id).addEventListener(ev, changed); });
    });
    ui.onResize(el('preview'), function() { if (state.currentTab === 'testgrid') renderSoon(); });
    qlFill.onChange(function() { if (state.currentTab === 'testgrid') renderSoon(); });
    // The estimate follows the machine's acceleration and speeds, once it has said them.
    qlAccel.then(function() { if (rootAlive() && state.currentTab === 'testgrid') renderSoon(); });
    qlSpeed.onChange(function() { if (state.currentTab === 'testgrid') renderSoon(); });
    // Inches or mm for this tab's lengths: the preview's rulers and sizes follow.
    qlLength.onChange(function(tab) { if (tab === 'grid' && state.currentTab === 'testgrid') renderSoon(); });
    // The Laser card's Beam Width and Passes are used here too.
    ['qc-laser-beam', 'qc-laser-passes'].forEach(function(id) {
      ['input', 'change'].forEach(function(ev) { $(id).addEventListener(ev, function() { if (state.currentTab === 'testgrid') renderSoon(); }); });
    });

    // The laser's max S, once known: the starting powers are percents of it.
    qlPower.onChange(function() {
      if (filled && !saved) fill();
      if (state.currentTab === 'testgrid') renderSoon();
    });

    // --------------------------------- Preview ---------------------------------
    function note(text, bad) {
      var n = el('note');
      n.textContent = text;
      n.classList.toggle('qlt-bad', !!bad);
    }
    function loadLabelFont() {
      return labelFont || (labelFont = ui.fetchFile('fonts/EMSReadability.svg', 'text').then(function(svg) { return qlText.core.strokeFont(svg); })
        .catch(function(err) { labelFont = null; throw err; }));
    }
    function renderSoon() {
      clearTimeout(renderTimer);
      renderTimer = setTimeout(function() { render().catch(function(err) { note(err.message, true); }); }, 120);
    }
    // Lays the grid out and draws it. job is null when it can't be made.
    function render() {
      var run = ++renderRun;
      return loadLabelFont().then(function(font) {
        if (run !== renderRun || !rootAlive()) return;
        var v = values();
        job = null;
        try {
          if (Math.max(v.powerFrom, v.powerTo, v.labels ? v.labelPower : 0,
            v.edge === 'etch' ? v.etchPower : 0, v.edge === 'cut' ? v.cutPower : 0) > qlPower.full()) throw new Error('Power is more than 100%.');
          job = core.plan(v, font);
        } catch (e) {
          el('preview').innerHTML = '';
          note(e.message, true);
          return;
        }
        draw(v);
      });
    }
    function draw(v) {
      var b = job.box, fixed = ui.fixed;
      // Darker where the square gets more power for its speed.
      var dose = function(c) { return c.power / c.feed; };
      var most = Math.max.apply(null, job.cells.map(dose));
      var unit = ' ' + qlSpeed.id();
      ui.paint(el('preview'), b, function(f) {
        return job.cells.map(function(c) {
          var strength = fixed(0.1 + 0.9 * Math.sqrt(dose(c) / most));
          var look = v.mode === 'cut'
            ? 'fill:rgba(0,0,0,0);stroke:#5a1a0c;stroke-opacity:' + strength + ';stroke-width:' + fixed(Math.max(v.beam, 2 * f.px))
            : 'fill:#4a1c10;fill-opacity:' + strength;
          return '<rect style="' + look + '" x="' + fixed(c.x) + '" y="' + fixed(-c.y - c.size) + '" width="' + fixed(c.size) + '" height="' + fixed(c.size) + '"><title>' + qlPower.text(c.power) + ' at ' + qlSpeed.shownProgram(c.feed) + unit + '</title></rect>';
        }).join('') +
          '<path class="qlt-lines" style="stroke:#7a2418;stroke-width:' + fixed(Math.max(v.beam, 1.1 * f.px)) + '" d="' + ui.pathData(job.labels) + '"/>' +
          (job.edge ? '<path class="qlt-lines" style="stroke:' + (job.edge.kind === 'cut' ? '#160500' : '#7a2418') + ';stroke-width:' +
            fixed(Math.max(v.beam, (job.edge.kind === 'cut' ? 2.6 : 1.1) * f.px)) + '" d="' + ui.pathData([job.edge.path]) + '"/>' : '');
      });
      note(job.cells.length + ' squares · ' + ui.lengthText(b.x1 - b.x0, 'grid') + ' × ' + ui.lengthText(b.y1 - b.y0, 'grid') + qlLength.unit('grid') +
        ' · ' + ui.duration(core.runSeconds(job, v, qlAccel.get())) + (job.edge ? (job.edge.kind === 'cut' ? ' · cut out last' : ' · edge etched') : '') +
        (job.missing.length ? ' · left out of the title: ' + job.missing.join(' ') : ''), job.missing.length);
    }

    // -------------------------------- Generate --------------------------------
    section.querySelector('#qc-grid-generate').addEventListener('click', function() {
      (async function() {
        await refreshWco();
        if (!validateAll()) return;
        await render();
        if (!job) return;
        var common = readCommonParams(), v = values();
        var gcode = core.gcode(job, {
          imperial: v.imperial, mode: v.mode, fill: v.fill, passes: common.passes, beam: common.bitDiameter,
          labelPower: v.labelPower, labelFeed: v.labelFeed, mistM7: common.mistM7, floodM8: common.floodM8,
          liftLine: common.laserLift ? ui.liftLine() : ''
        });
        var block = saveSettings({ shape: 'testgrid', mistM7: common.mistM7, floodM8: common.floodM8, spindleRpm: common.spindleRpm });
        block.settings = Object.assign(settings(), { fill: v.fill });
        persistSettings({ testgrid: settings() });
        gcode += settingsBlock(block);
        var slug = v.labels ? v.title.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) : '';
        var res = await loadGcodeIntoVisualizer(gcode, 'QuickLaser-TestGrid' + (slug ? '_' + slug : '') + '.nc');
        if (!res.ok) throw new Error('load failed: ' + res.status);
        setTimeout(function() { window.postMessage({ type: 'close-plugin-dialog' }, '*'); }, 100);
      })().catch(function(err) { alert('QuickLaser Generate failed: ' + err.message); });
    });

    // ------------------------------ QuickCut's hooks ------------------------------
    var qcSwitchTab = switchTab;
    switchTab = function(target) {
      var out = qcSwitchTab.apply(this, arguments);
      if (target === 'testgrid') {
        if (!filled) fill(saved);
        render().catch(function(err) { note(err.message, true); });
      }
      return out;
    };
    AUTOSAVE_READERS.testgrid = AUTOSAVE_READERS.text;
    var qcReadSettingsBlock = readSettingsBlock;
    readSettingsBlock = function(gcode) {
      return ui.blockOf(gcode, 'testgrid') || qcReadSettingsBlock(gcode);
    };
    var qcHydrate = hydrateSavedSettings;
    hydrateSavedSettings = function(loaded) {
      var out = qcHydrate.apply(this, arguments);
      ui.unitLabels(section);
      var from = loaded || initialConfig || {};
      if (from.testgrid) { saved = from.testgrid; fill(saved); }
      else if (!filled) fill();
      return out;
    };

    try {
      HELP_TOPICS.testgrid = { name: 'Test Grid', notes: [
        'Burns a square for every pairing of speed and power: <strong>power</strong> rises to the right, <strong>speed</strong> falls towards the back, so the gentlest square is front left. <strong>Speed on X</strong> turns it: speed falls to the right and power rises towards the back.',
        'For one power at several speeds, set the powers&rsquo; <strong>Columns</strong> (<strong>Rows</strong> with Speed on X) to 1: it burns at Power From, in a strip along Y, or along X with <strong>Speed on X</strong>. One speed at several powers works the same way.',
        '<strong>Engrave</strong> fills the squares (with M4, as text is engraved). <strong>Cut</strong> traces their edges (with M3, as shapes are cut): raise <strong>Passes</strong> to test cutting through.',
        'The labels are burned first, at their own power and speed.',
        '<strong>Card Edge</strong> can <strong>Etch</strong> a line round the whole test, or <strong>Cut Out</strong> the card, after everything else is burned. Each keeps its own power and speed, and Cut Out its own passes.',
        'Engraved squares use the <strong>Fill Settings</strong> (Line Interval, Lines per Inch and the rest) in the Laser column, the same ones Text and filled shapes use.',
        'It uses the Laser card&rsquo;s <strong>Beam Width</strong>, <strong>Passes</strong> and air assist. Its Laser Power and Feed Rate don&rsquo;t apply here.'
      ] };
      HELP_ORDER.splice(HELP_ORDER.indexOf('cutter'), 0, 'testgrid');
    } catch (e) { console.warn('[QuickLaser] no Help for Test Grid:', e); }

    // For Export: what is laid out now, or null.
    function made() { return render().then(function() { return job && { job: job, values: values() }; }); }

    return { core: core, render: render, made: made };
  })();
