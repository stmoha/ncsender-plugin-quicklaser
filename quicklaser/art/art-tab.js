  // =========================== QuickLaser: Artwork ===========================
  // A drawing from a file, burned a layer to each colour as LightBurn burns
  // one. Put into the dialog by quicklaser/build.cjs after the Test Grid; it
  // uses the Text tab's shared pieces (qlText.ui). The reading, the paths and
  // the program come from art-core.cjs; this is the form and the preview.
  var qlArt = (function() {
    var core = makeQuickLaserArt(qlText.core), ui = qlText.ui, fixed = ui.fixed;
    // Kept on the page, so opening the dialog again still has the drawing.
    var shared = window.__qlArt || (window.__qlArt = { name: '', art: null });
    var job = null, saved = null, layers = {}, scale = 1, mirror = false;
    var renderTimer = null, saveTimer = null, steppers = null;
    var MODE_NAMES = { fill: 'Fill', line: 'Line', cut: 'Cut', off: 'Off' };
    var MODE_TIPS = {
      fill: 'Engrave what is inside the outlines, with the Fill Settings',
      line: 'Follow the lines, the power following the speed: for marking',
      cut: 'Follow the lines at constant power, what is inside an outline first: for cutting through',
      off: 'Leave this colour out'
    };

    // --------------------------------- Markup ---------------------------------
    var nav = document.createElement('button');
    nav.type = 'button';
    nav.className = 'qc-nav-btn';
    nav.setAttribute('data-tab', 'art');
    nav.innerHTML = '<span class="qc-nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18c4-1 3-9 7-9s3 6 9 3"/><circle cx="4" cy="18" r="1.6"/><circle cx="20" cy="12" r="1.6"/><path d="M11 9V4M9 6l2-2 2 2"/></svg></span><span class="qc-nav-label">Artwork</span>';
    var textNav = ROOT.querySelector('.qc-nav-btn[data-tab="text"]');
    textNav.parentNode.insertBefore(nav, textNav.nextSibling);

    var measure = function(id, label, attrs, title) { return ui.field('qla-' + id, label, 'type="text" data-unit="length" ' + attrs, title); };
    var tool = function(id, label, title) { return '<button type="button" class="qlt-tool qlt-wide" id="qla-' + id + '" title="' + title + '">' + label + '</button>'; };
    var kinds = core.READERS.map(function(r) { return r.name; }).join(', ');
    var section = document.createElement('section');
    section.className = 'qc-content';
    section.setAttribute('data-view', 'art');
    section.innerHTML =
      '<header class="qc-panel-header"><div class="qc-panel-title-row"><h2 class="qc-panel-title">Artwork</h2>' +
      '<p class="qc-panel-sub">Burn a drawing from a file: each colour in it is filled, followed as a line, or cut.</p></div></header>' +
      '<div class="qc-panel qlt-panel"><div class="qlt-stack">' +
        '<div class="qc-header-card">' +
          '<h4 class="qc-header-card-title">File</h4>' +
          '<div class="qlt-toolbar">' + tool('choose', 'Choose File&hellip;', 'Open a drawing: ' + kinds + '. One can be dropped here too.') +
            '<input type="file" id="qla-file" accept="' + core.READERS.map(function(r) { return '.' + r.ext; }).join(',') + '" hidden>' +
            '<span class="qla-name" id="qla-name"></span></div>' +
          '<div class="qc-row-3">' +
            measure('width', 'Width', 'min="0.001" step="1"', 'How wide the whole drawing is burned. The Height follows.') +
            measure('height', 'Height', 'min="0.001" step="1"', 'How tall the whole drawing is burned. The Width follows.') +
            ui.field('qla-angle', 'Angle (&deg;)', 'type="number" step="1" value="0"', 'Turns the whole drawing, counter-clockwise.') +
          '</div>' +
          '<div class="qlt-toolbar">' + tool('actual', 'File Size', 'Back to the size the file gives the drawing') +
            '<button type="button" class="qlt-tool qlt-wide" id="qla-mirror" aria-pressed="false" title="Flips the drawing left to right: for burning the back of clear material">Mirror</button></div>' +
        '</div>' +
        '<div class="qc-header-card">' +
          '<h4 class="qc-header-card-title">Layers</h4>' +
          '<div class="qla-layers" id="qla-layers"></div>' +
          '<p class="qc-mode-hint" id="qla-layers-hint">A layer is a colour in the drawing: the colour a shape is filled with, or of its line when it isn&rsquo;t filled. Fills are burned first, then lines, then cuts.</p>' +
        '</div>' +
        ui.previewCard('qla', 'artwork') +
      '</div></div>' +
      '<div class="qc-panel-footer"><button type="button" class="qc-primary-btn" id="qc-art-generate">Generate</button></div>';
    var cutterView = ROOT.querySelector('.qc-content[data-view="cutter"]');
    cutterView.parentNode.insertBefore(section, cutterView);
    var el = function(id) { return section.querySelector('#qla-' + id); };
    // This tab's lengths are in its own unit, inches or mm (units/length-units.js).
    var shown = function(mm) { return qlLength.shown('art', mm); };

    // ---------------------------------- Size ----------------------------------
    // The drawing's own size, before it is turned. One of the two may be
    // nothing (a single straight line): the other then sets the scale.
    function showSize() {
      var art = shared.art;
      ['width', 'height', 'angle', 'actual', 'mirror'].forEach(function(id) { el(id).disabled = !art; });
      el('width').value = art && art.width > 0 ? shown(art.width * scale) : '';
      el('height').value = art && art.height > 0 ? shown(art.height * scale) : '';
      if (art) { el('width').disabled = !(art.width > 0); el('height').disabled = !(art.height > 0); }
      el('mirror').setAttribute('aria-pressed', mirror ? 'true' : 'false');
      refreshSteppers();
    }
    function sized(id, other) {
      var art = shared.art, mm = qlLength.mm('qla-' + id);
      if (!art || !(mm > 0) || !(art[id] > 0)) return;
      scale = mm / art[id];
      if (art[other] > 0) el(other).value = shown(art[other] * scale);
      changed();
    }
    ['input', 'change'].forEach(function(ev) {
      el('width').addEventListener(ev, function() { sized('width', 'height'); });
      el('height').addEventListener(ev, function() { sized('height', 'width'); });
      ['angle', 'offx', 'offy'].forEach(function(id) { el(id).addEventListener(ev, changed); });
    });
    el('actual').addEventListener('click', function() { scale = 1; showSize(); changed(); });
    el('mirror').addEventListener('click', function() { mirror = !mirror; showSize(); changed(); });
    var originAt = ui.originPicker(section, 'qla', 'front-left', changed);

    // --------------------------------- Layers ---------------------------------
    // What the Laser card holds now: where a new colour starts.
    function starting() {
      var power = Number($('qc-laser-power').value);
      return { power: power > 0 ? power : 0, feed: feedMm('qc-laser-feed') || 0 };
    }
    // The settings of a colour: kept from the last drawing that had it.
    function settingsOf(layer) {
      var s = core.layerSettings(layers[layer.color], layer.mode), start = starting();
      if (!(s.power > 0)) s.power = start.power;
      if (!(s.feed > 0)) s.feed = start.feed;
      return (layers[layer.color] = s);
    }
    function showMode(row, mode) {
      row.querySelectorAll('[data-mode]').forEach(function(b) { b.setAttribute('aria-pressed', b.getAttribute('data-mode') === mode ? 'true' : 'false'); });
      row.classList.toggle('qla-off', mode === 'off');
      row.querySelectorAll('.qc-input').forEach(function(input) { input.disabled = mode === 'off'; });
    }
    function layerRows() {
      var list = el('layers'), art = shared.art;
      if (steppers) { try { steppers.unwire(); } catch (e) { /* the buttons go with the rows */ } steppers = null; }
      list.innerHTML = !art ? '' : art.layers.map(function(layer, i) {
        var p = 'qla-l' + i, n = layer.shapes.length;
        return '<div class="qla-layer" data-layer="' + i + '">' +
          '<div class="qla-layer-head"><span class="qla-swatch" style="background:' + layer.color + '"></span>' +
            '<strong>Layer ' + (i + 1) + '</strong><span class="qla-count">' + n + (n === 1 ? ' shape' : ' shapes') + '</span>' +
            '<span class="qlt-group" role="group" aria-label="Layer ' + (i + 1) + ' is">' + core.MODES.map(function(m) {
              return '<button type="button" class="qlt-tool" data-mode="' + m + '" title="' + MODE_TIPS[m] + '" aria-pressed="false">' + MODE_NAMES[m] + '</button>';
            }).join('') + '</span></div>' +
          '<div class="qc-row-3">' +
            ui.field(p + '-power', 'Power (%)', 'type="number" data-power min="1" max="100" step="1"', 'This layer&rsquo;s power, as a percent of the laser&rsquo;s full power.') +
            ui.field(p + '-feed', 'Speed', 'type="text" data-unit="feed" min="1" step="1"', 'This layer&rsquo;s Feed Rate.') +
            ui.field(p + '-passes', 'Passes', 'type="number" min="1" max="99" step="1"', 'How many times this layer is burned. A line is followed all its times before the next one.') +
          '</div></div>';
      }).join('');
      el('layers-hint').hidden = !art;
      if (!art) return;
      art.layers.forEach(function(layer, i) {
        var s = settingsOf(layer), p = 'qla-l' + i;
        qlPower.write($(p + '-power'), s.power > 0 ? s.power : NaN);
        if (s.feed > 0) writeFeed(p + '-feed', s.feed);
        $(p + '-passes').value = s.passes;
        showMode(list.children[i], s.mode);
      });
      ui.unitLabels(list);
      // The - and + buttons, as the dialog's other boxes have.
      try {
        steppers = NcUnitInput.wireSteppers(list, { selector: '.qc-input', imperial: function() { return state.isImperial; }, stepOf: stepOf });
      } catch (e) { console.warn('[QuickLaser] no - and + buttons for the layers:', e); }
    }
    // The rows, read into `layers`.
    function readRows() {
      var art = shared.art, list = el('layers');
      if (!art || list.children.length !== art.layers.length) return;
      art.layers.forEach(function(layer, i) {
        var s = layers[layer.color] || (layers[layer.color] = core.layerSettings(null, layer.mode)), p = 'qla-l' + i;
        var power = qlPower.read($(p + '-power')), feed = feedMm(p + '-feed'), passes = Math.floor(Number($(p + '-passes').value));
        s.power = isFinite(power) && power > 0 ? power : 0;
        s.feed = feed > 0 ? feed : 0;
        s.passes = passes >= 1 ? Math.min(99, passes) : 1;
      });
    }
    el('layers').addEventListener('click', function(e) {
      var b = e.target.closest('[data-mode]'), row = b && b.closest('.qla-layer');
      if (!row || !shared.art) return;
      var layer = shared.art.layers[+row.getAttribute('data-layer')];
      settingsOf(layer).mode = b.getAttribute('data-mode');
      showMode(row, layers[layer.color].mode);
      if (steppers) steppers.refresh();
      qlFill.refresh();
      changed();
    });
    ['input', 'change'].forEach(function(ev) {
      el('layers').addEventListener(ev, function(e) { if (e.target.classList.contains('qc-input')) { changed(); qlFill.refresh(); } });
    });
    // The layers that are filled, their fastest first: what Fill Settings
    // and the Scanning Offset speak of on this tab.
    function fills() {
      readRows();
      return (shared.art ? shared.art.layers : []).map(function(l) { return layers[l.color]; })
        .filter(function(s) { return s && s.mode === 'fill' && s.feed > 0; }).sort(function(a, b) { return b.feed - a.feed; });
    }
    // Material Settings' Use: a cut's guess to the layers cut, a scored
    // line's to the layers followed, a fill's to the layers filled.
    function use(op, guess) {
      var mode = { cut: 'cut', score: 'line', fill: 'fill' }[op], n = 0;
      readRows();
      (shared.art ? shared.art.layers : []).forEach(function(layer) {
        var s = settingsOf(layer);
        if (s.mode !== mode) return;
        s.power = guess.power; s.feed = guess.feedMm; s.passes = guess.passes;
        n++;
      });
      if (!n) { note('No layer is set to ' + MODE_NAMES[mode] + ': Material Settings changed nothing.', true); return 0; }
      layerRows();
      changed();
      return n;
    }

    // -------------------------------- Settings --------------------------------
    function options() {
      readRows();
      var beam = displayToMm(num('qc-laser-beam', 0));
      return {
        scale: scale, angle: num('qla-angle', 0), mirror: mirror, origin: originAt.get(),
        offsetX: qlLength.mm('qla-offx'), offsetY: qlLength.mm('qla-offy'),
        beam: beam > 0 ? beam : 0.1, fill: qlFill.get(), layers: layers
      };
    }
    // Lengths in mm and speeds in mm/min, so a change of units keeps them.
    // The drawing itself is not kept: only what was set for it.
    function settings() {
      var o = options(), kept = {};
      Object.keys(layers).forEach(function(c) { kept[c] = Object.assign({}, layers[c]); });
      return { name: shared.name, scale: o.scale, angle: o.angle, mirror: o.mirror, origin: o.origin, offsetX: o.offsetX, offsetY: o.offsetY, layers: kept };
    }
    function applySettings(s) {
      saved = s;
      layers = {};
      Object.keys(s.layers || {}).forEach(function(c) { layers[c] = core.layerSettings(s.layers[c], s.layers[c] && s.layers[c].mode); });
      mirror = !!s.mirror;
      if (isFinite(s.angle)) el('angle').value = s.angle;
      el('offx').value = shown(s.offsetX || 0);
      el('offy').value = shown(s.offsetY || 0);
      originAt.set(s.origin);
      // The size is the drawing's: kept only for the file it was set for.
      scale = shared.art && s.name === shared.name && s.scale > 0 ? s.scale : 1;
      opened();
    }
    function saveSoon() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function() {
        if (!rootAlive() || !shared.art) return;
        saved = settings();
        persistSettings({ art: saved });
      }, 800);
    }
    function changed() { renderSoon(); saveSoon(); }

    // ---------------------------------- File ----------------------------------
    function sizeWords(w, h) { return ui.lengthText(w, 'art') + ' × ' + ui.lengthText(h, 'art') + qlLength.unit('art'); }
    // The form, for the drawing there is now (or none).
    function opened() {
      var art = shared.art;
      el('name').textContent = !art ? 'No file chosen. It reads ' + kinds + ' files; one can be dropped here too.'
        : shared.name + ' · ' + sizeWords(art.width, art.height) + ' in the file' +
          (art.notes.dpi === 72 ? ' (72 units to the inch, as Illustrator writes them)' : '');
      showSize();
      layerRows();
      qlFill.refresh();
      if (state.currentTab === 'art') render();
    }
    function take(file) {
      if (!file) return;
      if (!core.reader(file.name)) { note('QuickLaser reads ' + kinds + ' files: ' + file.name + ' is not one.', true); return; }
      file.text().then(function(src) {
        var art = core.read(src, file.name);
        if (!art.layers.length) {
          throw new Error(art.notes.text || art.notes.images ? 'it holds only text or pictures. Turn the text into outlines (paths) where it was drawn, and save it again'
            : 'nothing in it can be burned');
        }
        readRows();
        shared.art = art;
        shared.name = file.name;
        scale = saved && saved.name === file.name && saved.scale > 0 ? saved.scale : 1;
        opened();
        saveSoon();
      }).catch(function(err) { note(file.name + ' could not be read: ' + err.message + '.', true); });
    }
    el('choose').addEventListener('click', function() { el('file').click(); });
    el('file').addEventListener('change', function() { take(this.files && this.files[0]); this.value = ''; });
    section.addEventListener('dragover', function(e) { e.preventDefault(); });
    section.addEventListener('drop', function(e) {
      e.preventDefault();
      take(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]);
    });

    // --------------------------------- Preview ---------------------------------
    function note(text, bad) {
      var n = el('note');
      n.textContent = text;
      n.classList.toggle('qlt-bad', !!bad);
    }
    function renderSoon() {
      clearTimeout(renderTimer);
      renderTimer = setTimeout(function() { if (rootAlive()) render(); }, 150);
    }
    // Lays the drawing out and draws it. job is null when it can't be made.
    function render() {
      clearTimeout(renderTimer);
      job = null;
      var svg = el('preview');
      if (!shared.art) {
        svg.innerHTML = '';
        svg.setAttribute('viewBox', '0 0 100 30');
        note('Choose a file above.');
        return;
      }
      var o = options();
      try {
        var full = qlPower.full();
        shared.art.layers.forEach(function(layer, i) {
          var s = layers[layer.color];
          if (s && s.mode !== 'off' && s.power > full) throw new Error('Layer ' + (i + 1) + '’s Power is more than 100%.');
        });
        job = core.build(shared.art, o);
      } catch (e) {
        svg.innerHTML = '';
        note(e.message, true);
        return;
      }
      draw(o);
    }
    function draw(o) {
      var b = job.box, left = shared.art.notes;
      ui.paint(el('preview'), b, function(f) {
        return '<rect class="qlt-extent" x="' + fixed(b.x0) + '" y="' + fixed(-b.y1) + '" width="' + fixed(b.x1 - b.x0) + '" height="' + fixed(b.y1 - b.y0) + '"/>' +
          job.layers.map(function(l) {
            var points = function(closed) { return l.shapes.filter(function(p) { return p.closed === closed; }).map(function(p) { return p.points; }); };
            if (l.mode === 'fill') return '<path style="fill:' + l.color + '" d="' + ui.pathData(l.shapes.map(function(p) { return p.points; }), true) + '"/>';
            return '<path class="qlt-lines" style="stroke:' + l.color + ';stroke-width:' + fixed(Math.max(o.beam, (l.mode === 'cut' ? 2.4 : 1.2) * f.px)) +
              '" d="' + ui.pathData(points(true), true) + ui.pathData(points(false)) + '"/>';
          }).join('');
      });
      var seconds = core.runSeconds(job, o.fill, qlAccel.get()), out = [];
      if (left.text) out.push(left.text + ' piece' + (left.text === 1 ? '' : 's') + ' of text (turn text into outlines where it was drawn)');
      if (left.images) out.push(left.images + ' picture' + (left.images === 1 ? '' : 's'));
      note(sizeWords(b.x1 - b.x0, b.y1 - b.y0) + (seconds ? ' · ' + ui.duration(seconds) : '') + (out.length ? ' · left out: ' + out.join(', ') : ''), out.length);
    }
    ui.onResize(el('preview'), function() { if (state.currentTab === 'art' && shared.art) renderSoon(); });
    qlFill.onChange(function() { if (state.currentTab === 'art') renderSoon(); });
    // The estimate follows the machine's acceleration and speeds, once it has said them.
    qlAccel.then(function() { if (rootAlive() && state.currentTab === 'art' && shared.art) renderSoon(); });
    // Inches or mm for this tab's lengths: the size is written from the drawing again, exactly.
    qlLength.onChange(function(tab) { if (tab === 'art') { showSize(); renderSoon(); } });
    qlSpeed.onChange(function() { if (state.currentTab === 'art') renderSoon(); });
    qlPower.onChange(function() { if (state.currentTab === 'art') renderSoon(); });
    ['input', 'change'].forEach(function(ev) { $('qc-laser-beam').addEventListener(ev, function() { if (state.currentTab === 'art') renderSoon(); }); });

    // -------------------------------- Generate --------------------------------
    section.querySelector('#qc-art-generate').addEventListener('click', function() {
      (async function() {
        await refreshWco();
        if (!validateAll()) return;
        render();
        if (!job) return;
        var common = readCommonParams(), o = options();
        var gcode = core.gcode(job, {
          imperial: state.isImperial, beam: o.beam, fill: o.fill, name: shared.name,
          mistM7: common.mistM7, floodM8: common.floodM8, liftLine: common.laserLift ? ui.liftLine() : ''
        });
        var block = saveSettings({ shape: 'art', mistM7: common.mistM7, floodM8: common.floodM8, spindleRpm: common.spindleRpm });
        block.settings = Object.assign(settings(), { fill: o.fill });
        persistSettings({ art: settings() });
        gcode += settingsBlock(block);
        var slug = shared.name.replace(/\.[A-Za-z0-9]+$/, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
        var res = await loadGcodeIntoVisualizer(gcode, 'QuickLaser-Artwork' + (slug ? '_' + slug : '') + '.nc');
        if (!res.ok) throw new Error('load failed: ' + res.status);
        setTimeout(function() { window.postMessage({ type: 'close-plugin-dialog' }, '*'); }, 100);
      })().catch(function(err) { alert('QuickLaser Generate failed: ' + err.message); });
    });

    // ------------------------------ QuickCut's hooks ------------------------------
    var qcSwitchTab = switchTab;
    switchTab = function(target) {
      var out = qcSwitchTab.apply(this, arguments);
      if (target === 'art') { layerRows(); render(); }
      return out;
    };
    AUTOSAVE_READERS.art = AUTOSAVE_READERS.text;
    // Load: an artwork program brings its settings back, for the same file.
    var qcReadSettingsBlock = readSettingsBlock;
    readSettingsBlock = function(gcode) {
      return ui.blockOf(gcode, 'art') || qcReadSettingsBlock(gcode);
    };
    var qcHydrate = hydrateSavedSettings;
    hydrateSavedSettings = function(loaded) {
      var out = qcHydrate.apply(this, arguments);
      ui.unitLabels(section);
      var from = loaded || initialConfig || {};
      if (from.art) applySettings(from.art);
      else opened();
      return out;
    };

    try {
      HELP_TOPICS.art = { name: 'Artwork', notes: [
        '<strong>Choose File</strong> opens a drawing (' + kinds + '), or drop one on the tab. Its shapes are sorted into <strong>layers</strong> by colour: the colour a shape is filled with, or of its line when it isn&rsquo;t filled.',
        'Each layer is one of: <strong>Fill</strong> (engrave what is inside the outlines, with the Fill Settings; holes stay open), <strong>Line</strong> (follow the lines with <kbd>M4</kbd>, the power following the speed, for marking), <strong>Cut</strong> (follow them with <kbd>M3</kbd> at constant power, for cutting through) or <strong>Off</strong>. Each has its own <strong>Power</strong>, <strong>Speed</strong> and <strong>Passes</strong>, and keeps them for the next drawing with that colour.',
        'Fills are burned first, then lines, then cuts. A cut takes what is inside an outline before the outline, so nothing is cut on a piece that has already dropped, and follows each line all its passes before the next.',
        '<strong>Width</strong> and <strong>Height</strong> scale the whole drawing together; <strong>File Size</strong> goes back to the size the file gives. Illustrator&rsquo;s files are read at 72 units to the inch, others at 96. <strong>Mirror</strong> flips it left to right.',
        'Text in a drawing has to be turned into outlines (paths) where it was drawn, and pictures inside a drawing are left out: the note under the preview says when something was.',
        '<strong>Material Settings</strong>&rsquo; Use sets a cut&rsquo;s guess on the layers set to Cut, a scored line&rsquo;s on those set to Line, and a fill&rsquo;s on those set to Fill.',
        'Filled layers use the <strong>Fill Settings</strong> and the machine&rsquo;s <strong>Scanning Offset</strong>, each at its own speed. It uses the Laser card&rsquo;s <strong>Beam Width</strong> and air assist; its Laser Power, Feed Rate and Passes don&rsquo;t apply here.'
      ] };
      HELP_ORDER.splice(HELP_ORDER.indexOf('cutter'), 0, 'art');
    } catch (e) { console.warn('[QuickLaser] no Help for Artwork:', e); }

    // For Export: what is laid out now, or null.
    function made() { render(); return job && Object.assign({ name: shared.name }, job); }

    return { core: core, render: render, made: made, fills: fills, use: use, settings: settings };
  })();
