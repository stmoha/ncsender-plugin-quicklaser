  // ========================= QuickLaser: Ruler and Grid =========================
  // Put into the dialog by quicklaser/build.cjs after the Text tab, whose
  // shared pieces (qlText) they use. Two tabs made the same way: a ruler with
  // a scale along each edge, and a graph-paper grid. The marks and the
  // program come from ruler-core.cjs.
  var qlRuler = (function() {
    var core = makeQuickLaserRuler(qlText.core), ui = qlText.ui, tabs = {}, made = {};
    var esc = function(s) { return String(s).replace(/[&<>"]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

    // --------------------------------- Markup ---------------------------------
    var option = function(value, name) { return '<option value="' + esc(value) + '">' + esc(name) + '</option>'; };
    // options: [value, name] pairs, or { group, options } for a headed run of them.
    function grouped(list, groupOf) {
      var out = '', open = null;
      list.forEach(function(item) {
        var g = groupOf(item);
        if (g !== open) { out += (open !== null ? '</optgroup>' : '') + '<optgroup label="' + esc(g) + '">'; open = g; }
        out += option(item.id, item.name);
      });
      return out + (open !== null ? '</optgroup>' : '');
    }
    var SCALE_OPTIONS = option('', 'None') + grouped(core.SCALES, function(s) { return s.group; });

    // How each kind of box is written and read. Settings keep lengths in mm,
    // speeds in mm a minute and powers as the S of M3 and M4.
    var KINDS = {
      // In its tab's own unit, inches or mm (units/length-units.js): the Ruler's may be mm on a machine in inches.
      length: { put: function(el, v) { qlLength.put(el.id, v || 0); }, get: function(el) { return qlLength.mm(el.id); } },
      number: { put: function(el, v) { el.value = v; }, get: function(el) { return num(el.id, 0); } },
      power: { put: function(el, v) { qlPower.write(el, v); }, get: function(el) { var s = qlPower.read(el); return isFinite(s) ? s : 0; } },
      feed: { put: function(el, v) { writeFeed(el.id, v); }, get: function(el) { return feedMm(el.id) || 0; } },
      text: { put: function(el, v) { el.value = v == null ? '' : v; }, get: function(el) { return el.value; } },
      whole: { put: function(el, v) { el.value = v == null ? '' : v; }, get: function(el) { return Number(el.value); } },
      press: { put: function(el, v) { el.setAttribute('aria-pressed', v ? 'true' : 'false'); }, get: function(el) { return el.getAttribute('aria-pressed') === 'true'; } },
      choice: {
        put: function(el, v) { el.querySelectorAll('[data-value]').forEach(function(b) { b.setAttribute('aria-pressed', b.getAttribute('data-value') === v ? 'true' : 'false'); }); },
        get: function(el) { var b = el.querySelector('[data-value][aria-pressed="true"]'); return b ? b.getAttribute('data-value') : ''; }
      }
    };
    // The fields every one of these tabs has: its writing, where it sits, its edge.
    var SHARED = [['font', 'font', 'font'], ['cap', 'cap', 'length'], ['offx', 'offsetX', 'length'], ['offy', 'offsetY', 'length'],
      ['edge', 'edge', 'choice'], ['epower', 'etchPower', 'power'], ['efeed', 'etchFeed', 'feed'],
      ['cpower', 'cutPower', 'power'], ['cfeed', 'cutFeed', 'feed'], ['cpasses', 'cutPasses', 'number']];
    var EDGE_FIELDS = { epower: 'etch', efeed: 'etch', cpower: 'cut', cfeed: 'cut', cpasses: 'cut', margin: 'etch cut', corner: 'etch cut' };

    // t: key (the tab's and its settings' name), prefix (of its ids), name,
    // sub, icon, first and rest (cards before and after the preview: each is
    // given h, the markup makers), edge ({ title, what, extra }), fields
    // ([id, key, kind]), defaults(), show(el, v) (what depends on what),
    // shape(v) (the form as the core takes it), plan(p, font), writes(v),
    // says(job) (the note's first words), slug(v), help (notes), across (the
    // preview first, the whole width: for what is long and narrow).
    function tab(t) {
      var p = t.prefix, job = null, saved = null, filled = false, renderTimer = null, saveTimer = null, renderRun = 0;
      var fields = t.fields.concat(SHARED);
      var h = {
        id: function(id) { return p + '-' + id; },
        number: function(id, label, attrs, title) { return ui.field(p + '-' + id, label, 'type="number" ' + attrs, title); },
        measure: function(id, label, unit, attrs, title) { return ui.field(p + '-' + id, label, 'type="text" data-unit="' + unit + '" ' + attrs, title); },
        words: function(id, label, attrs, title) { return ui.field(p + '-' + id, label, 'type="text" ' + attrs, title); },
        select: function(id, label, options, title) {
          return '<div class="qc-field"><label for="' + p + '-' + id + '">' + label + '</label><select class="qc-select" id="' + p + '-' + id + '" title="' + title + '">' + options + '</select></div>';
        },
        press: function(id, label, title) { return '<button type="button" class="qlt-tool qlt-wide" id="' + p + '-' + id + '" data-press aria-pressed="false" title="' + title + '">' + label + '</button>'; },
        choice: function(id, label, items) {
          return '<span class="qlt-group" role="group" id="' + p + '-' + id + '" aria-label="' + label + '">' + items.map(function(i) {
            return '<button type="button" class="qlt-tool" data-value="' + i[0] + '" title="' + i[2] + '" aria-pressed="false">' + i[1] + '</button>';
          }).join('') + '</span>';
        },
        card: function(title, body) { return '<div class="qc-header-card"><h4 class="qc-header-card-title">' + title + '</h4>' + body + '</div>'; },
        writing: function(more) {
          return '<div class="qc-field"><label for="' + p + '-font">Font</label>' +
            ui.fontBox(p + '-font', 'The font of the numbers. A single line font is drawn with one stroke of the beam, the quickest; the others are filled in, with the Fill Settings.') + '</div>' +
            h.measure('cap', 'Number Height', 'length', 'min="0.03" step="1"', 'How tall the numbers are.') + (more || '');
        }
      };

      var nav = document.createElement('button');
      nav.type = 'button';
      nav.className = 'qc-nav-btn';
      nav.setAttribute('data-tab', t.key);
      nav.innerHTML = '<span class="qc-nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + t.icon + '</svg></span><span class="qc-nav-label">' + t.name + '</span>';
      var textNav = ROOT.querySelector('.qc-nav-btn[data-tab="text"]');
      textNav.parentNode.insertBefore(nav, textNav.nextSibling);

      var section = document.createElement('section');
      section.className = 'qc-content';
      section.setAttribute('data-view', t.key);
      section.innerHTML =
        '<header class="qc-panel-header"><div class="qc-panel-title-row"><h2 class="qc-panel-title">' + t.name + '</h2>' +
        '<p class="qc-panel-sub">' + t.sub + '</p></div></header>' +
        '<div class="qc-panel qlt-panel qlr-panel"><div class="qlt-stack' + (t.across ? ' qlr-across' : '') + '">' +
          (t.across ? ui.previewCard(p, t.edge.what) + t.first(h) : t.first(h) + ui.previewCard(p, t.edge.what)) + t.rest(h) +
          h.card(t.edge.title,
            '<div class="qlt-toolbar">' + h.choice('edge', t.edge.title, [['none', 'None', 'Only the marks: for a piece that is already cut'],
              ['etch', 'Etch', 'Draw a line round the ' + t.edge.what],
              ['cut', 'Cut Out', 'Cut the ' + t.edge.what + ' out of the sheet, after everything else is burned']]) + '</div>' +
            '<div class="qlg-edge-row">' +
              h.number('epower', 'Etch Power (%)', 'data-power min="1" max="100" step="1"', 'A power that marks this material without burning it through.') +
              h.measure('efeed', 'Etch Speed', 'feed', 'min="1" step="1"', 'The Feed Rate of the etched line.') +
              h.number('cpower', 'Cut Power (%)', 'data-power min="1" max="100" step="1"', 'The power that cuts through this material.') +
              h.measure('cfeed', 'Cut Speed', 'feed', 'min="1" step="1"', 'The Feed Rate that cuts through this material.') +
              h.number('cpasses', 'Cut Passes', 'min="1" max="99" step="1"', 'How many times the edge is traced. The marks have their own, in the Laser column.') +
              t.edge.extra(h) +
            '</div>') +
        '</div></div>' +
        '<div class="qc-panel-footer"><button type="button" class="qc-primary-btn" id="qc-' + t.key + '-generate">Generate</button></div>';
      var cutterView = ROOT.querySelector('.qc-content[data-view="cutter"]');
      cutterView.parentNode.insertBefore(section, cutterView);
      var el = function(id) { return section.querySelector('#' + p + '-' + id); };
      var originAt = ui.originPicker(section, p, 'front-left', function() { changed(); });
      // The same menu as the Text tab's: each font's name in the font itself.
      var fontAt = ui.fontMenu(el('font').closest('.qlt-fontbox'), function(id) { fontAt.show(id); changed(); }, function(err) { note(err.message, true); });
      if (el('tfont')) el('tfont').setAttribute('aria-label', 'Title Font');
      var titleFontAt = el('tfont') ? ui.fontMenu(el('tfont').closest('.qlt-fontbox'), function(id) { titleFontAt.show(id); changed(); }, function(err) { note(err.message, true); }) : null;
      var kinds = Object.assign({}, KINDS, { font: { put: function(box, v) { fontAt.show(v); }, get: function() { return fontAt.get(); } },
        tfont: { put: function(box, v) { titleFontAt.show(v); }, get: function() { return titleFontAt.get(); } } });

      // --------------------------------- Values ---------------------------------
      function defaults() {
        var imp = state.isImperial, most = qlPower.full();
        return Object.assign({
          font: 'line-readability', cap: imp ? 2.54 : 2.5, origin: 'front-left', offsetX: 0, offsetY: 0,
          edge: 'none', etchPower: Math.round(most * 0.2), etchFeed: imp ? 40 * 25.4 : 1000,
          cutPower: most, cutFeed: imp ? 12 * 25.4 : 300, cutPasses: 1
        }, t.defaults(imp, most));
      }
      // What the form says, as the settings keep it.
      function read() {
        var v = { origin: originAt.get() };
        fields.forEach(function(f) { v[f[1]] = kinds[f[2]].get(el(f[0])); });
        return v;
      }
      function show() {
        var v = read();
        Object.keys(EDGE_FIELDS).forEach(function(id) {
          if (el(id)) el(id).closest('.qc-field').style.display = EDGE_FIELDS[id].split(' ').indexOf(v.edge) >= 0 ? '' : 'none';
        });
        t.show(el, v);
        var font = qlText.core.fontInfo(v.font), titled = t.titleOf ? t.titleOf(v) : null;
        // Letters that are filled use the Fill Settings.
        section.classList.toggle('qlf-filling', (!(font && font.single) && t.writes(v)) || (!!titled && !(titled.info && titled.info.single)));
        refreshSteppers();
      }
      function fill(s) {
        var had = s || {};
        s = Object.assign(defaults(), s);
        if (t.upgrade) t.upgrade(s, had);
        // What other boxes offer depends on these: they go in first.
        if (!qlText.core.fontInfo(s.font) && !/^user-/.test(s.font || '')) s.font = 'line-readability';
        if (titleFontAt && !qlText.core.fontInfo(s.titleFont) && !/^user-/.test(s.titleFont || '')) s.titleFont = s.font;
        fields.forEach(function(f) { if (f[3]) { kinds[f[2]].put(el(f[0]), s[f[1]]); t.show(el, read()); } });
        fields.forEach(function(f) { kinds[f[2]].put(el(f[0]), s[f[1]]); });
        originAt.set(s.origin);
        filled = true;
        show();
      }
      // The form as the core takes it, with what the Laser column says.
      function values() {
        var beam = displayToMm(num('qc-laser-beam', 0)), power = Number($('qc-laser-power').value);
        return t.shape(Object.assign(read(), {
          power: power > 0 ? power : 0, feed: feedMm('qc-laser-feed') || 0, passes: Math.max(1, Math.floor(num('qc-laser-passes', 1))),
          beam: beam > 0 ? beam : 0.1, fill: qlFill.get()
        }));
      }
      function saveSoon() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(function() {
          if (!rootAlive() || !filled) return;
          var patch = {};
          patch[t.key] = saved = read();
          persistSettings(patch);
        }, 800);
      }
      function changed() { show(); renderSoon(); saveSoon(); }
      section.addEventListener('click', function(e) {
        var b = e.target.closest('[data-press], .qlt-group [data-value]');
        if (!b || b.disabled || !section.contains(b)) return;
        if (b.hasAttribute('data-press')) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
        else KINDS.choice.put(b.parentNode, b.getAttribute('data-value'));
        if (t.picked) t.picked(el, b);
        changed();
      });
      ['input', 'change'].forEach(function(ev) {
        section.addEventListener(ev, function(e) {
          if (!e.target.matches('.qc-input, select')) return;
          // A menu says so twice (input, then change): what it sets, it sets first.
          if (t.picked && e.target.matches('select')) t.picked(el, e.target);
          changed();
        });
      });
      var here = function() { return state.currentTab === t.key; };
      ui.onResize(el('preview'), function() { if (here()) renderSoon(); });
      // The estimate follows the machine's acceleration and speeds, once it has said them.
      qlAccel.then(function() { if (rootAlive() && here()) renderSoon(); });
      qlFill.onChange(function() { if (here()) renderSoon(); });
      qlSpeed.onChange(function() { if (here()) renderSoon(); });
      // Inches or mm for this tab's lengths: the preview's rulers and sizes follow.
      qlLength.onChange(function(tab) { if (tab === t.key && here()) renderSoon(); });
      ['qc-laser-beam', 'qc-laser-passes', 'qc-laser-power', 'ql-power', 'qc-laser-feed'].forEach(function(id) {
        if ($(id)) ['input', 'change'].forEach(function(ev) { $(id).addEventListener(ev, function() { if (here()) renderSoon(); }); });
      });
      // The laser's max S, once known: the starting powers are percents of it.
      qlPower.onChange(function() {
        if (filled && !saved) fill();
        if (here()) renderSoon();
      });

      // --------------------------------- Preview ---------------------------------
      function note(text, bad) {
        var n = el('note');
        n.textContent = text;
        n.classList.toggle('qlt-bad', !!bad);
      }
      // The fields a problem is about, in red: the ones it names (err.fields),
      // else each whose label it says, the longest first (Tick Width before Width).
      function blame(err) {
        section.querySelectorAll('.qlt-field-bad').forEach(function(f) { f.classList.remove('qlt-field-bad'); });
        if (!err) return;
        var named = function(f) {
          var label = f.querySelector(':scope > label');
          return label ? Array.prototype.filter.call(label.childNodes, function(c) { return c.nodeType === 3; }).map(function(c) { return c.textContent; }).join('').trim() : '';
        };
        var fields = Array.prototype.filter.call(section.querySelectorAll('.qc-field'), function(f) { return named(f) && f.offsetParent !== null; });
        var said = ' ' + String(err.message || '') + ' ';
        var names = err.fields || fields.map(named).filter(function(n, i, all) { return all.indexOf(n) === i; }).sort(function(a, b) { return b.length - a.length; }).filter(function(n) {
          var at = new RegExp('([^A-Za-z])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![A-Za-z])');
          if (!at.test(said)) return false;
          said = said.replace(at, '$1');
          return true;
        });
        fields.forEach(function(f) { if (names.indexOf(named(f)) >= 0) f.classList.add('qlt-field-bad'); });
      }
      function renderSoon() {
        clearTimeout(renderTimer);
        renderTimer = setTimeout(function() { render().catch(function(err) { note(err.message, true); blame(err); }); }, 150);
      }
      // Lays it out and draws it. job is null when it can't be made.
      function render() {
        var run = ++renderRun, v = values();
        var titled = t.titleOf ? t.titleOf(v) : null;
        return Promise.all([t.writes(v) ? qlText.labelFont(v.font) : Promise.resolve(null),
          titled ? qlText.labelFace(titled.font, titled.bold, titled.italic) : Promise.resolve(null)]).then(function(got) {
          var font = got[0], titleFace = got[1];
          if (run !== renderRun || !rootAlive()) return;
          if (titleFace && titleFontAt.get() === titled.font) titleFontAt.show(titled.font);
          // Its name in the box, in the font, now that the font is read.
          if (font && fontAt.get() === v.font) fontAt.show(v.font);
          job = null;
          try {
            if (Math.max(v.power, t.most ? t.most(v) : 0, v.edge === 'etch' ? v.etchPower : 0, v.edge === 'cut' ? v.cutPower : 0) > qlPower.full()) throw new Error('Power is more than 100%.');
            job = t.plan(v, font, titleFace);
          } catch (e) {
            el('preview').innerHTML = '';
            note(e.message, true);
            blame(e);
            return;
          }
          blame(null);
          draw(v);
        });
      }
      function draw(v) {
        var b = job.box, fixed = ui.fixed;
        ui.paint(el('preview'), b, function(f) {
          var line = function(paths, colour, px, more) {
            return '<path class="qlt-lines" style="stroke:' + colour + ';stroke-width:' + fixed(Math.max(v.beam, px * f.px)) + (more || '') + '" d="' + ui.pathData(paths) + '"/>';
          };
          return (job.edge ? '' : '<rect class="qlt-extent" x="' + fixed(b.x0) + '" y="' + fixed(-b.y1) + '" width="' + fixed(b.x1 - b.x0) + '" height="' + fixed(b.y1 - b.y0) + '"/>') +
            job.groups.map(function(g) {
              return (g.shapes.length ? '<path class="qlt-filled" d="' + ui.pathData(g.shapes, true) + '"/>' : '') +
                (g.heavy ? line(g.lines, '#4a1208', 1.8) : line(g.lines, '#7a2418', 1.1, job.kind === 'grid' && g.name === 'Lines' && job.groups.length > 1 ? ';stroke-opacity:0.6' : ''));
            }).join('') +
            (job.edge ? line([job.edge.path], job.edge.kind === 'cut' ? '#160500' : '#7a2418', job.edge.kind === 'cut' ? 2.6 : 1.1) : '');
        });
        note(t.says(job) + ' · ' + ui.lengthText(b.x1 - b.x0, t.key) + ' × ' + ui.lengthText(b.y1 - b.y0, t.key) + qlLength.unit(t.key) +
          ' · ' + ui.duration(core.runSeconds(job, v.fill, qlAccel.get())) + (job.edge ? (job.edge.kind === 'cut' ? ' · cut out last' : ' · edge etched') : '') +
          (job.notes.length ? ' · ' + job.notes.join('; ') : ''), job.notes.length);
      }

      // -------------------------------- Generate --------------------------------
      section.querySelector('#qc-' + t.key + '-generate').addEventListener('click', function() {
        (async function() {
          await refreshWco();
          if (!validateAll()) return;
          await render();
          if (!job) return;
          var common = readCommonParams(), v = values();
          var gcode = core.gcode(job, {
            imperial: state.isImperial, beam: v.beam, fill: v.fill, mistM7: common.mistM7, floodM8: common.floodM8,
            liftLine: common.laserLift ? ui.liftLine() : ''
          });
          var block = saveSettings({ shape: t.key, mistM7: common.mistM7, floodM8: common.floodM8, spindleRpm: common.spindleRpm });
          block.settings = Object.assign(read(), { fill: v.fill });
          var patch = {};
          patch[t.key] = read();
          persistSettings(patch);
          gcode += settingsBlock(block);
          var slug = String(t.slug(v) || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
          var res = await loadGcodeIntoVisualizer(gcode, 'QuickLaser-' + t.name + (slug ? '_' + slug : '') + '.nc');
          if (!res.ok) throw new Error('load failed: ' + res.status);
          setTimeout(function() { window.postMessage({ type: 'close-plugin-dialog' }, '*'); }, 100);
        })().catch(function(err) { alert('QuickLaser Generate failed: ' + err.message); });
      });

      // ------------------------------ QuickCut's hooks ------------------------------
      var qcSwitchTab = switchTab;
      switchTab = function(target) {
        var out = qcSwitchTab.apply(this, arguments);
        if (target === t.key) {
          if (!filled) fill(saved);
          render().catch(function(err) { note(err.message, true); });
        }
        return out;
      };
      AUTOSAVE_READERS[t.key] = AUTOSAVE_READERS.text;
      var qcReadSettingsBlock = readSettingsBlock;
      readSettingsBlock = function(gcode) { return ui.blockOf(gcode, t.key) || qcReadSettingsBlock(gcode); };
      var qcHydrate = hydrateSavedSettings;
      hydrateSavedSettings = function(loaded) {
        var out = qcHydrate.apply(this, arguments);
        ui.unitLabels(section);
        var from = loaded || initialConfig || {};
        if (from[t.key]) { saved = from[t.key]; fill(saved); }
        else if (!filled) fill();
        return out;
      };
      try {
        HELP_TOPICS[t.key] = { name: t.name, notes: t.help };
        HELP_ORDER.splice(HELP_ORDER.indexOf('cutter'), 0, t.key);
      } catch (e) { console.warn('[QuickLaser] no Help for ' + t.name + ':', e); }

      // For Export: what is laid out now, or null.
      made[t.key] = function() { return render().then(function() { return job; }); };

      // Material Settings' Use, for a cut: this tab's Cut Out, not the marks.
      tabs[t.key] = function(guess) {
        if (!filled) fill(saved);
        KINDS.choice.put(el('edge'), 'cut');
        KINDS.power.put(el('cpower'), guess.power);
        KINDS.feed.put(el('cfeed'), guess.feedMm);
        el('cpasses').value = guess.passes;
        changed();
      };
    }

    // ---------------------------------- Ruler ----------------------------------
    var SIDES = [['front', 'Front Edge', 'nearest you'], ['back', 'Back Edge', 'furthest from you']];
    // The steps of a scale worth offering: not closer than the beam can keep apart.
    function divisions(scale) {
      return option(-1, 'Auto') + (scale ? scale.steps.map(function(step, i) {
        return step * scale.unit >= 0.2 && step * scale.unit <= 400 ? option(i, scale.names[i]) : '';
      }).join('') : '');
    }
    tab({
      key: 'ruler', prefix: 'qlr', name: 'Ruler', across: true,
      sub: 'A ruler, tape or drawing scale: ticks and numbers along one edge or both, each edge with its own scale.',
      icon: '<path d="M3 8h18v8H3z"/><path d="M7 8v3M11 8v4M15 8v3M19 8v4"/>',
      edge: { title: 'Outline', what: 'ruler', extra: function() { return ''; } },
      first: function(h) {
        return h.card('Ruler',
          '<div class="qc-row-3">' +
            h.measure('length', 'Length', 'length', 'min="0.4" step="1"', 'The whole ruler, end to end.') +
            h.measure('width', 'Width', 'length', 'min="0.12" step="1"', 'From the front edge to the back edge.') +
            h.measure('end', 'End Margin', 'length', 'min="0" step="1"', 'From each end of the ruler to where the scales start and stop. 0 puts zero on the very end.') +
          '</div><div class="qc-row-3">' +
            h.measure('tick', 'Tick Length', 'length', 'min="0.01" step="1"', 'The longest ticks: the ones with a number. The others are shorter, by what they count.') +
            h.measure('tickw', 'Tick Width', 'length', 'min="0" step="1"', '0 draws each tick with one stroke of the beam. Wider ticks are strokes side by side, a Beam Width apart.') +
            h.measure('corner', 'Corner Radius', 'length', 'min="0" step="1"', 'Rounds the corners of the outline.') +
          '</div>');
      },
      rest: function(h) {
        return SIDES.map(function(s) {
          var id = s[0];
          return h.card(s[1],
            '<div class="qc-row-3">' +
              h.select(id + '-scale', 'Scale', SCALE_OPTIONS, 'What this edge, the one ' + s[2] + ', measures. None leaves it bare.') +
              h.select(id + '-finest', 'Smallest Division', '', 'The finest ticks. Auto takes the finest that stay at least 0.75 mm (0.03 in) apart.') +
              h.select(id + '-fractions', 'Fractions', option(0, 'None') + option(2, 'Halves') + option(4, 'Quarters') + option(8, 'Eighths'), 'Writes 1/2, 1/4, 3/8 under their ticks, on a scale in inches.') +
            '</div><div class="qlt-toolbar">' +
              h.choice(id + '-from', 'Counts from', [['left', 'From Left', 'Zero at the left end'], ['right', 'From Right', 'Zero at the right end']]) +
              h.press(id + '-numbers', 'Numbers', 'Burns the numbers under the long ticks') +
              h.press(id + '-name', 'Scale Name', 'Burns the name of the scale at its zero end') +
            '</div>');
        }).join('') +
          h.card('Numbers', '<div class="qc-row-3">' + h.writing(h.measure('namegap', 'Scale Name Spacing', 'length', 'min="0" step="1"', 'Moves each Scale Name: how far it is from the end of the ruler, and from its edge\'s numbers or ticks. It needs more Width only if a name would overlap something.')) + '</div>') +
          h.card('Title', '<div class="qc-row-4 qlr-title-row">' +
            h.words('title', 'Title', 'maxlength="40" placeholder="e.g. a name"', 'Burned along the middle of the ruler, between the edges\' numbers.') +
            '<div class="qc-field"><label for="' + h.id('tfont') + '\">Title Font</label>' + ui.fontBox(h.id('tfont'), 'The title\'s own font. A single line font is drawn with one stroke of the beam; the others are filled in, with the Fill Settings.') + '</div>' +
            h.measure('tcap', 'Title Height', 'length', 'min="0.03" step="1"', 'How tall the title\'s capitals are.') +
            '<div class="qc-field"><label>Title Style</label><div class="qlt-toolbar"><span class="qlt-group">' +
              '<button type="button" class="qlt-tool" id="' + h.id('tbold') + '\" data-press aria-pressed="false" title="Bold, where the font has it"><b>B</b></button>' +
              '<button type="button" class="qlt-tool" id="' + h.id('titalic') + '\" data-press aria-pressed="false" title="Italic: slanted where the font has none"><i>I</i></button>' +
            '</span></div></div>' +
          '</div>');
      },
      fields: [['length', 'length', 'length'], ['width', 'width', 'length'], ['end', 'margin', 'length'], ['tick', 'tick', 'length'],
        ['tickw', 'tickWidth', 'length'], ['corner', 'corner', 'length'], ['namegap', 'nameGap', 'length'], ['title', 'title', 'text'],
        ['tfont', 'titleFont', 'tfont'], ['tcap', 'titleCap', 'length'], ['tbold', 'titleBold', 'press'], ['titalic', 'titleItalic', 'press']].concat([].concat.apply([], SIDES.map(function(s) {
        var id = s[0];
        return [[id + '-scale', id + 'Scale', 'text', true], [id + '-finest', id + 'Finest', 'whole'], [id + '-fractions', id + 'Fractions', 'whole'],
          [id + '-from', id + 'From', 'choice'], [id + '-numbers', id + 'Numbers', 'press'], [id + '-name', id + 'Name', 'press']];
      }))),
      defaults: function(imp) {
        return Object.assign(imp ? { length: 165.1, width: 31.75, margin: 6.35, tick: 6.35, corner: 3.175 } : { length: 160, width: 30, margin: 5, tick: 6, corner: 3 }, {
          tickWidth: 0, nameGap: imp ? 1.27 : 1, title: '', edge: 'cut',
          titleFont: 'line-readability', titleCap: imp ? 3.048 : 3, titleBold: false, titleItalic: false,
          frontScale: imp ? 'in' : 'cm', frontFinest: -1, frontFractions: 0, frontFrom: 'left', frontNumbers: true, frontName: false,
          backScale: imp ? 'cm' : 'in', backFinest: -1, backFractions: 0, backFrom: 'left', backNumbers: true, backName: false
        });
      },
      show: function(el, v) {
        SIDES.forEach(function(s) {
          var id = s[0], scale = core.scale(v[id + 'Scale']), menu = el(id + '-finest'), had = menu.value;
          if (menu.getAttribute('data-for') !== (scale ? scale.id : '')) {
            menu.innerHTML = divisions(scale);
            menu.setAttribute('data-for', scale ? scale.id : '');
            menu.value = had;
            if (menu.selectedIndex < 0) menu.value = '-1';
          }
          menu.disabled = !scale;
          el(id + '-fractions').closest('.qc-field').style.display = scale && scale.fractions ? '' : 'none';
          [id + '-numbers', id + '-name'].forEach(function(b) { el(b).disabled = !scale; });
          el(id + '-from').querySelectorAll('button').forEach(function(b) { b.disabled = !scale; });
        });
        // Only with a name to space.
        el('namegap').disabled = !SIDES.some(function(s) { return core.scale(v[s[0] + 'Scale']) && v[s[0] + 'Name']; });
        // Bold only where the font has it.
        var tf = qlText.core.fontInfo(v.titleFont);
        el('tbold').disabled = !(tf && tf.bold);
      },
      shape: function(v) {
        SIDES.forEach(function(s) {
          var id = s[0];
          v[id] = { scale: v[id + 'Scale'], finest: v[id + 'Finest'], from: v[id + 'From'] === 'right' ? 'right' : 'left',
            numbers: v[id + 'Numbers'], fractions: v[id + 'Fractions'], name: v[id + 'Name'] };
        });
        return v;
      },
      // A ruler saved before the title had its own: as it was, the numbers' font, 1.2 times as tall.
      upgrade: function(s, had) {
        if (had.titleFont == null && had.font) s.titleFont = had.font;
        if (had.titleCap == null && had.cap > 0) s.titleCap = had.cap * 1.2;
      },
      // The title's font, as the preview loads it; null with no title.
      titleOf: function(v) {
        if (!String(v.title || '').trim()) return null;
        var info = qlText.core.fontInfo(v.titleFont);
        return { font: v.titleFont, info: info, bold: !!v.titleBold && !!(info && info.bold), italic: !!v.titleItalic };
      },
      // The numbers' font is needed for these; the title has its own.
      writes: function(v) {
        return SIDES.some(function(s) { var e = v[s[0]] || { scale: v[s[0] + 'Scale'], numbers: v[s[0] + 'Numbers'], fractions: v[s[0] + 'Fractions'], name: v[s[0] + 'Name'] }; return e.scale && (e.numbers || e.name || e.fractions > 0); });
      },
      plan: function(v, font, titleFace) { return core.ruler(v, font, titleFace); },
      says: function(job) { return job.ticks + ' ticks'; },
      slug: function(v) { return [v.front.scale, v.back.scale].filter(Boolean).join('-'); },
      help: [
        'Burns a ruler: <strong>ticks</strong> along the front edge, the back edge or both, each with its own <strong>Scale</strong>, so one can be in inches and the other metric.',
        'The scales: <strong>inches</strong> in halves down to 64ths or in tenths, <strong>centimetres</strong> and <strong>millimetres</strong>; an <strong>architect&rsquo;s</strong> (3/32 in to 3 in to the foot, counted in feet); an <strong>engineer&rsquo;s</strong> (10 to 60 feet to the inch); and <strong>metric drawing scales</strong> from 1:1 to 1:1000, counted in metres (millimetres to 1:10).',
        '<strong>Smallest Division</strong> is the finest tick. Auto takes the finest that stay at least 0.75 mm (0.03 in) apart. Ticks are longer the more they count, and the longest have the numbers, as often as there is room for them.',
        '<strong>From Left</strong> and <strong>From Right</strong> say which end is zero. <strong>End Margin</strong> is the gap from each end of the ruler to where the scales start and stop: 0 puts zero on the very end.',
        '<strong>Numbers</strong>, <strong>Fractions</strong> (1/2, 1/4, 3/8 under their ticks, on a scale in inches) and <strong>Scale Name</strong> can each be left out; <strong>Scale Name Spacing</strong> moves each Scale Name: how far it is from the end of the ruler and from its edge&rsquo;s numbers. Marks may touch but never overlap: the Width only has to be enough for that. <strong>Font</strong> and <strong>Number Height</strong> set the numbers and scale names: a single line font is one stroke of the beam, the others are filled in. The <strong>Title</strong> has its own <strong>Title Font</strong>, <strong>Title Height</strong> and bold or italic.',
        '<strong>Tick Width</strong> 0 draws each tick with one stroke; wider ticks are strokes side by side.',
        '<strong>Outline</strong> can <strong>Etch</strong> the ruler&rsquo;s edge or <strong>Cut Out</strong> the ruler, last, with its own power, speed and passes. With None, only the marks are burned, for a piece that is already cut: put X0 Y0 on its corner.',
        'The marks use the Laser card&rsquo;s <strong>Laser Power</strong>, <strong>Feed Rate</strong>, <strong>Passes</strong> and <strong>Beam Width</strong>. A cut loses half the beam&rsquo;s width from each end: with an End Margin of 0, allow for it.'
      ]
    });

    // ----------------------------------- Grid -----------------------------------
    tab({
      key: 'graph', prefix: 'qlp', name: 'Grid',
      sub: 'Graph paper on the material: square, with every so many lines heavier, isometric, or dots, with numbers along its edges.',
      icon: '<path d="M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>',
      edge: { title: 'Card Edge', what: 'grid', extra: function(h) { return h.measure('margin', 'Margin', 'length', 'min="0" step="1"', 'Room between the edge and the grid and its numbers.'); } },
      first: function(h) {
        return h.card('Grid',
          '<div class="qlt-toolbar">' + h.choice('type', 'Kind of grid', [['single', 'Single', 'Every line the same'], ['double', 'Double', 'Every so many lines heavier, as on cross-section paper'],
            ['iso', 'Isometric', 'Lines upright and at 30 degrees each way, for drawing in three dimensions'], ['dots', 'Dots', 'A dot where the lines would cross']]) + '</div>' +
          '<div class="qc-row-3">' +
            h.select('paper', 'Paper', option('', 'Custom') + core.PAPERS.map(function(g) { return option(g.id, g.name); }).join(''), 'Graph papers as they are sold: sets the Spacing and which lines are heavier.') +
            h.measure('spacing', 'Spacing', 'length', 'min="0.02" step="1"', 'From one line to the next: on an isometric grid, the side of a triangle.') +
            h.number('every', 'Heavier Every', 'min="1" max="100" step="1"', 'How many squares from one heavier line, or one number, to the next.') +
          '</div><div class="qc-row-3">' +
            h.measure('width', 'Width', 'length', 'min="0.02" step="1"', 'How wide the grid may be. It stops at the last whole square.') +
            h.measure('height', 'Height', 'length', 'min="0.02" step="1"', 'How tall the grid may be. It stops at the last whole square.') +
            h.number('mpower', 'Heavier Power (%)', 'data-power min="1" max="100" step="1"', 'The power of the heavier lines, and of the numbers. The other lines use the Laser card&rsquo;s.') +
            h.measure('dot', 'Dot Size', 'length', 'min="0.005" step="1"', 'The length of the short stroke that makes each dot.') +
          '</div>');
      },
      rest: function(h) {
        return h.card('Numbers',
          '<div class="qc-row-3">' +
            h.select('numbers', 'Numbers', option('off', 'None') + option('count', 'Squares') + option('in', 'Inches') + option('mm', 'Millimetres') + option('cm', 'Centimetres'), 'What is written along the edges: how many squares, or how far, from the front left corner.') +
            h.select('sides', 'Along', option('two', 'Front and left') + option('four', 'All four edges'), 'Which edges have numbers.') +
          '</div><div class="qc-row-3">' + h.writing() + '</div>');
      },
      fields: [['type', 'type', 'choice'], ['spacing', 'spacing', 'length'], ['every', 'every', 'number'], ['width', 'width', 'length'], ['height', 'height', 'length'],
        ['mpower', 'majorPower', 'power'], ['dot', 'dot', 'length'], ['numbers', 'numbers', 'text'], ['sides', 'sides', 'text'], ['margin', 'margin', 'length']],
      defaults: function(imp, most) {
        return Object.assign(imp ? { width: 101.6, height: 101.6, spacing: 3.175, every: 8, numbers: 'in', margin: 3.175 } : { width: 100, height: 100, spacing: 2, every: 5, numbers: 'mm', margin: 3 },
          { type: 'double', majorPower: Math.round(most * 0.3), dot: 0.4, sides: 'two' });
      },
      show: function(el, v) {
        var field = function(id, on) { el(id).closest('.qc-field').style.display = on ? '' : 'none'; };
        field('mpower', v.type === 'double');
        field('dot', v.type === 'dots');
        field('every', v.type !== 'iso');
        el('every').closest('.qc-field').querySelector('label').textContent = v.type === 'double' ? 'Heavier Every' : 'Number Every';
        ['numbers', 'sides'].forEach(function(id) { el(id).disabled = v.type === 'iso'; });
        ['font', 'cap'].forEach(function(id) { el(id).disabled = v.type === 'iso' || v.numbers === 'off'; });
        el('sides').disabled = v.type === 'iso' || v.numbers === 'off';
        // The paper these settings are, if any.
        var match = core.PAPERS.filter(function(g) { return Math.abs(g.spacing - v.spacing) < 0.002 && g.every === v.every && (!g.type || g.type === v.type); })[0];
        el('paper').value = match ? match.id : '';
      },
      picked: function(el, target) {
        if (target !== el('paper')) return;
        var g = core.PAPERS.filter(function(x) { return x.id === target.value; })[0];
        if (!g) return;   // Custom: as it is
        qlLength.put(el('spacing').id, g.spacing);
        el('every').value = g.every;
        if (g.type) KINDS.choice.put(el('type'), g.type);
      },
      shape: function(v) { return v; },
      writes: function(v) { return v.type !== 'iso' && v.numbers !== 'off'; },
      most: function(v) { return v.type === 'double' ? v.majorPower : 0; },
      plan: function(v, font) { return core.grid(v, font); },
      says: function(job) { return job.cols + ' × ' + job.rows + ' squares'; },
      slug: function(v) { return v.type; },
      help: [
        'Burns graph paper onto the material. <strong>Single</strong>: every line the same. <strong>Double</strong>: every so many lines heavier, as on cross-section paper. <strong>Isometric</strong>: lines upright and at 30&deg; each way. <strong>Dots</strong>: a dot where the lines would cross.',
        '<strong>Paper</strong> sets the Spacing and the heavier lines of the papers as sold: 4, 5, 8 and 10 squares to the inch with the inch heavier, and 1 mm and 5 mm with the centimetre heavier.',
        '<strong>Width</strong> and <strong>Height</strong> are how big the grid may be: it stops at the last whole square, and the note under the preview says its size.',
        'The lines use the Laser card&rsquo;s <strong>Laser Power</strong>, <strong>Feed Rate</strong> and <strong>Passes</strong>. On a Double grid the heavier lines, and the numbers, have their own <strong>Heavier Power</strong> at the same speed.',
        '<strong>Numbers</strong> along the edges count the squares, or say how far each heavier line is from the front left corner in inches, millimetres or centimetres, whatever the dialog&rsquo;s own units. They are left out where they would touch.',
        '<strong>Card Edge</strong> can <strong>Etch</strong> a line round the whole grid, or <strong>Cut Out</strong> the card, last, with its own power, speed and passes.'
      ]
    });

    // Material Settings' Use on one of these tabs: a cut's guess goes to the
    // tab's Cut Out. True when it was taken here.
    function use(op, guess) {
      if (op !== 'cut' || !tabs[state.currentTab]) return false;
      tabs[state.currentTab](guess);
      return true;
    }
    return { core: core, use: use, made: function(key) { return made[key](); } };
  })();
