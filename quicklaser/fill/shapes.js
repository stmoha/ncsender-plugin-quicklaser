  // ========================= QuickLaser: shape Fill =========================
  // QuickCut's Pocket (Inner clearing: rings stepped in from the edge) is, for
  // a laser, a Fill: raster lines across the whole shape or pattern, with the
  // Fill card's settings. shape-fill.cjs writes the program; this puts it in
  // place of QuickCut's and renames the choice. Put into the dialog by
  // quicklaser/build.cjs, which also renames the few words it can't.
  (function() {
    var shapes = makeQuickLaserShapes(qlCore);
    var CUT = { rectangle: 'qc-rect-cut-type', circle: 'qc-circ-cut-type', polygon: 'qc-poly-cut-type', slot: 'qc-slt-cut-type' };

    Object.keys(CUT).forEach(function(view) {
      var select = $(CUT[view]);
      if (!select) return;
      var option = select.querySelector('option[value="clearing"]');
      if (option) option.textContent = 'Fill';
      select.title = select.title.replace(/Inner \(clearing\)[^.]*\./, 'Fill engraves everything inside, in lines across the whole shape or pattern.');
    });
    var qcSelectSeg = selectSeg;
    selectSeg = function(id, options) {
      return qcSelectSeg(id, options.map(function(o) { return o[0] === 'clearing' ? ['clearing', 'Fill'] : o; }));
    };
    CUT_TAGS.clearing = 'Fill';

    // QuickCut's generator, its Pocket programs replaced.
    var qcGenerator = makeQuickCutGenerator;
    makeQuickCutGenerator = function(isImperial) {
      var api = qcGenerator.apply(this, arguments);
      ['generateRectangleProgram', 'generateCircleProgram', 'generatePolygonProgram', 'generateSlotProgram'].forEach(function(name) {
        var cut = api[name];
        api[name] = function(params) {
          if (!params || params.cutType !== 'clearing') return cut.apply(this, arguments);
          var rest = [].slice.call(arguments, 1);
          var inside = Object.assign({}, params, { cutType: 'inner' });
          var real = cut.apply(this, [inside].concat(rest));
          var once = cut.apply(this, [Object.assign({}, inside, { passes: 1 })].concat(rest));
          return shapes.program(real, once, { imperial: !!isImperial, power: params.spindleRpm, feedRate: params.feedRate,
            passes: params.passes, fill: qlFill.get() });
        };
      });
      return api;
    };

    // The preview would animate a bit clearing the pocket ring by ring, which
    // is not how a fill runs: a filled shape is drawn still, already filled.
    var still = function(draw, id) {
      return function() {
        var was = CUT_REDUCED;
        CUT_REDUCED = was || $(id).value === 'clearing';
        try { return draw.apply(this, arguments); } finally { CUT_REDUCED = was; }
      };
    };
    updateRectanglePreview = still(updateRectanglePreview, CUT.rectangle);
    updateCirclePreview = still(updateCirclePreview, CUT.circle);
    updatePolygonPreview = still(updatePolygonPreview, CUT.polygon);
    updateSlotPreview = still(updateSlotPreview, CUT.slot);

    // The Fill card shows on a shape while its Cut Type is Fill.
    function showCard() {
      Object.keys(CUT).forEach(function(view) {
        var section = ROOT.querySelector('.qc-content[data-view="' + view + '"]'), select = $(CUT[view]);
        if (section && select) section.classList.toggle('qlf-filling', select.value === 'clearing');
      });
    }
    var qcRunNote = updateRunNote;
    updateRunNote = function() { showCard(); return qcRunNote.apply(this, arguments); };
    ROOT.addEventListener('change', showCard);
    var qcSwitchTab = switchTab;
    switchTab = function() { var out = qcSwitchTab.apply(this, arguments); showCard(); return out; };

    // A shape's program carries the fill it was made with, for Load.
    var qcSettingsBlock = settingsBlock;
    settingsBlock = function(block) {
      if (block && block.settings && block.settings.cutType === 'clearing') {
        block = Object.assign({}, block, { settings: Object.assign({}, block.settings, { fill: qlFill.get() }) });
      }
      return qcSettingsBlock.call(this, block);
    };

    try {
      Object.keys(HELP_TOPICS).forEach(function(key) {
        HELP_TOPICS[key].notes = HELP_TOPICS[key].notes.map(function(note) {
          return note
            .replace(/<strong>Inner \(clearing\)<\/strong> removes.*?% of [^)]*\)\./, '<strong>Fill</strong> engraves everything inside, in lines across the whole shape or pattern, with the <strong>Fill Settings</strong> in the Laser column.')
            .replace(/on Inner \(clearing\)/g, 'with Fill')
            .replace(/Inner \(clearing\)/g, 'Fill')
            .replace(/Inner or Clearing/g, 'Inner or Fill');
        });
      });
    } catch (e) { console.warn('[QuickLaser] the shapes\' Help keeps QuickCut\'s words:', e); }
  })();
