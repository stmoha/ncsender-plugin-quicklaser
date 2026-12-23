  // ============================ QuickLaser: Export ============================
  // An Export button beside every tab's Generate: the shape, text, drawing,
  // ruler or grid as a LightBurn project or an SVG, saved by the browser.
  // export-core.cjs writes the files; this gathers what each tab shows. Put
  // into the dialog by quicklaser/build.cjs, after the tabs and shape Fill.
  var qlExport = (function() {
    var core = makeQuickLaserExport(qlCore);
    var KINDS = [
      { id: 'lbrn', ext: 'lbrn2', type: 'application/xml', name: 'LightBurn project', says: 'With its power, speed, passes and fill settings on layers' },
      { id: 'svg', ext: 'svg', type: 'image/svg+xml', name: 'SVG drawing', says: 'Outlines at full size, a colour for each layer' }
    ];
    var pct = function(s) { return s / qlPower.full() * 100; };
    var inch = function() { return state.isImperial ? 25.4 : 1; };   // the program's unit, in mm
    var slug = function(s) { return String(s || '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30); };
    var named = function(what, more) { return 'QuickLaser-' + what + (slug(more) ? '_' + slug(more) : ''); };

    // ---------------------------- QuickCut's shapes ----------------------------
    var NAMES = { rectangle: 'Rectangle', circle: 'Circle', polygon: 'Polygon', slot: 'Slot', cutter: 'Cutter' };
    function shape(view) {
      var params = RUN_VIEWS[view][0](), make = RUN_VIEWS[view][1];
      params.shape = view;
      // The size typed: what a beam of no width would cut. Generate moves the
      // cut half a beam off it, which LightBurn does with its Kerf Offset. A
      // parting cut is a line, which has no Kerf Offset: that one as it is cut.
      var fill = params.cutType === 'clearing', drawn = Object.assign({}, params, { passes: 1 });
      if (view !== 'cutter') drawn.bitDiameter = 1e-7;
      if (fill) drawn.cutType = 'inner';
      var program = makeQuickCutGenerator(state.isImperial)[make](drawn), paths = core.fromProgram(program, inch());
      if (!paths.length) {
        var why = /^\(WARNING: ([^)]*)\)/m.exec(program);
        throw new Error(why ? why[1] : 'there is nothing to export');
      }
      var side = view === 'cutter' ? 0 : params.cutType === 'outer' ? 1 : params.cutType === 'inner' ? -1 : 0, note = '', kerf = 0;
      if (side && core.nested(paths)) note = 'Set the Kerf Offset in LightBurn: these outlines are inside one another, so it was left at 0.';
      else if (side) kerf = side * params.bitDiameter * inch() / 2;
      return {
        name: programFileName(params).replace(/\.nc$/, ''), note: note,
        layers: [{ name: NAMES[view] + (fill ? ' fill' : ''), mode: fill ? 'fill' : 'cut', power: pct(params.spindleRpm), feed: params.feedRate * inch(), passes: params.passes, kerf: kerf, paths: paths }]
      };
    }

    // ------------------------------ QuickLaser's tabs ------------------------------
    // Each redraws its tab first, and gives null while the tab has nothing to burn.
    var SOURCES = {
      text: function() {
        return qlText.made().then(function(job) {
          var common = readCommonParams(), layer = function(name, mode, paths) {
            return { name: name, mode: mode, power: pct(common.spindleRpm), feed: common.feedRate * inch(), passes: common.passes, paths: paths };
          };
          return job && { name: named('Text', job.words), layers: [layer('Text fill', 'fill', core.filled(job.shapes)), layer('Text lines', 'line', core.lines(job.lines))] };
        });
      },
      art: function() {
        return Promise.resolve(qlArt.made()).then(function(job) {
          return job && { name: named('Artwork', job.name.replace(/\.[A-Za-z0-9]+$/, '')), layers: job.layers.map(function(l, i) {
            var fill = l.mode === 'fill';
            return { name: 'Layer ' + (i + 1) + ' ' + l.color, mode: l.mode, power: pct(l.power), feed: l.feed, passes: l.passes,
              paths: fill ? core.filled(l.shapes.map(function(p) { return p.points; })) : l.shapes.map(function(p) { return core.line(p.points, p.closed); }).filter(Boolean) };
          }) };
        });
      },
      testgrid: function() {
        return qlGrid.made().then(function(made) {
          if (!made) return null;
          var job = made.job, v = made.values, passes = readCommonParams().passes, cut = v.mode === 'cut';
          var layers = [{ name: 'Labels', mode: 'line', power: pct(v.labelPower), feed: v.labelFeed * inch(), passes: 1, paths: core.lines(job.labels) }];
          job.cells.forEach(function(c) {
            layers.push({ name: qlPower.text(c.power) + ' F' + c.feed, mode: cut ? 'cut' : 'fill', power: pct(c.power), feed: c.feed * inch(), passes: passes,
              paths: core.lines([[{ x: c.x, y: c.y }, { x: c.x + c.size, y: c.y }, { x: c.x + c.size, y: c.y + c.size }, { x: c.x, y: c.y + c.size }]], true) });
          });
          if (job.edge) layers.push({ name: 'Card edge', mode: job.edge.kind === 'cut' ? 'cut' : 'line', power: pct(job.edge.power), feed: job.edge.feed * inch(), passes: job.edge.passes, paths: core.lines([job.edge.path]) });
          return { name: named('TestGrid', v.labels ? v.title : ''), layers: layers };
        });
      }
    };
    // The Ruler and the Grid, made alike.
    ['ruler', 'graph'].forEach(function(key) {
      SOURCES[key] = function() {
        return qlRuler.made(key).then(function(job) {
          if (!job) return null;
          var layers = [];
          job.groups.forEach(function(g) {
            var layer = function(more, mode, paths) { layers.push({ name: g.name + more, mode: mode, power: pct(g.power), feed: g.feed, passes: g.passes, paths: paths }); };
            layer(g.lines.length && g.shapes.length ? ' fill' : '', 'fill', core.filled(g.shapes));
            layer('', 'line', core.lines(g.lines));
          });
          var edge = job.edge;
          if (edge) layers.push({ name: edge.kind === 'cut' ? 'Cut out' : 'Edge', mode: edge.kind === 'cut' ? 'cut' : 'line', power: pct(edge.power), feed: edge.feed, passes: edge.passes, paths: core.lines([edge.path]) });
          return { name: named(key === 'ruler' ? 'Ruler' : 'Grid'), layers: layers };
        });
      };
    });

    // The file for a tab: { name, content, type, note }, or null.
    function make(view, kind) {
      return Promise.resolve(SOURCES[view] ? SOURCES[view]() : shape(view)).then(function(job) {
        if (!job) return null;
        job.fill = qlFill.get();
        job.air = $('qc-mist').checked || $('qc-flood').checked;
        return { name: job.name + '.' + kind.ext, content: core[kind.id](job), type: kind.type, note: kind.id === 'lbrn' ? job.note : '' };
      });
    }
    function save(file) {
      var url = URL.createObjectURL(new Blob([file.content], { type: file.type })), a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function() { URL.revokeObjectURL(url); }, 30000);
    }

    // --------------------------------- The button ---------------------------------
    var open = null;
    function close() {
      if (!open) return;
      open.menu.hidden = true;
      open.button.setAttribute('aria-expanded', 'false');
      open = null;
    }
    Object.keys(NAMES).concat(Object.keys(SOURCES)).forEach(function(view) {
      var section = ROOT.querySelector('.qc-content[data-view="' + view + '"]'), footer = section && section.querySelector('.qc-panel-footer');
      var at = footer && footer.querySelector('[id$="-generate"]');
      if (!at) return;
      while (at.parentNode !== footer) at = at.parentNode;
      var wrap = document.createElement('span');
      wrap.className = 'qlx';
      wrap.innerHTML = '<button type="button" class="qc-secondary-btn" aria-haspopup="menu" aria-expanded="false" title="Save this as a file, to go on with it in LightBurn or a drawing program">Export</button>' +
        '<div class="qlx-menu" role="menu" hidden>' + KINDS.map(function(k) {
          return '<button type="button" role="menuitem" data-kind="' + k.id + '"><b>' + k.name + ' (.' + k.ext + ')</b><small>' + k.says + '</small></button>';
        }).join('') + '</div>';
      footer.insertBefore(wrap, at);
      var button = wrap.firstChild, menu = wrap.lastChild;
      button.addEventListener('click', function() {
        var was = open && open.menu === menu;
        close();
        if (was) return;
        menu.hidden = false;
        button.setAttribute('aria-expanded', 'true');
        open = { menu: menu, button: button };
      });
      menu.addEventListener('click', function(e) {
        var item = e.target.closest('[data-kind]');
        if (!item) return;
        close();
        if (!validateAll()) return;
        var kind = KINDS.filter(function(k) { return k.id === item.getAttribute('data-kind'); })[0];
        Promise.resolve().then(function() { return make(view, kind); }).then(function(file) {
          // Nothing to burn: the note under the preview says why.
          if (!file) { showTooltip(button, 'There is nothing to export yet.', null, true); return; }
          save(file);
          showTooltip(button, 'Exported ' + file.name + '.' + (file.note ? ' ' + file.note : ''), TOOLTIP_OK, true);
        }).catch(function(err) { alert('QuickLaser Export failed: ' + err.message + '.'); });
      });
    });
    ROOT.addEventListener('click', function(e) { if (open && !open.button.parentNode.contains(e.target)) close(); }, true);
    ROOT.addEventListener('keydown', function(e) {
      if (e.key !== 'Escape' || !open) return;
      e.stopPropagation();
      e.preventDefault();
      var button = open.button;
      close();
      button.focus();
    }, true);

    try {
      HELP_SHARED.tool.notes.push('<strong>Export</strong>, beside Generate, saves what the tab shows as a file to go on with elsewhere: a <strong>LightBurn project</strong> (.lbrn2), with the power, speed, passes and Fill Settings on its layers, or an <strong>SVG</strong>, with a colour for each layer. The outlines are the sizes you typed; for an Inner or Outer cut the LightBurn project has half the <strong>Beam Width</strong> as its Kerf Offset, and an SVG has none. The Scanning Offset is the machine&rsquo;s, and is not in either.');
    } catch (e) { console.warn('[QuickLaser] no Help for Export:', e); }
    return { core: core, make: make, KINDS: KINDS };
  })();
