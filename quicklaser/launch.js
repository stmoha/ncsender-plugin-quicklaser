  // ============================ QuickLaser: opening ==========================
  // QuickCut keeps the dialog hidden until it has read the tool table, the
  // stock thickness, the experimental flags, the fonts and X0 Y0. A laser uses
  // none of the first three, and the rest can land once it shows: so it is
  // shown as soon as it is wired. Until then it says it is opening
  // (laser-only.css), which needs a frame to be drawn in before the wiring
  // holds the page. Put into the dialog by quicklaser/build.cjs, last.
  (function() {
    var codeRead = performance.now();   // the page parsed and the script compiled
    var begun = 0, readsIn = 0;         // init started, and ncSender had answered
    var wired = 0;                      // the last wiring step was done

    // While opening nothing is drawn: the wiring asks for the same preview
    // several times over, some for a tab that is then left. The tab on screen
    // is drawn once, as the dialog is shown; picking a tab draws it
    // (switchTab).
    var owed = {}, drawNow = false;
    var later = function(view, draw) {
      return function() {
        if (!drawNow && ROOT.classList.contains('qc-loading')) { owed[view] = draw; return; }
        return draw.apply(this, arguments);
      };
    };
    var drawOwed = function() {
      var shown = ROOT.querySelector('.qc-content.active');
      var draw = shown && owed[shown.getAttribute('data-view')];
      owed = {};
      if (!draw) return;
      var t = performance.now();
      drawNow = true;
      try { draw(); } finally { drawNow = false; }
      // Counted as drawing, not as waiting for the first frame.
      var took = performance.now() - t;
      spent.previews = (spent.previews || 0) + took;
      if (wired) wired += took;
    };
    updateRectanglePreview = later('rectangle', updateRectanglePreview);
    updateCirclePreview = later('circle', updateCirclePreview);
    updatePolygonPreview = later('polygon', updatePolygonPreview);
    updateSlotPreview = later('slot', updateSlotPreview);
    updateCutterPreview = later('cutter', updateCutterPreview);
    // A laser never shows these five tabs.
    updateKeyholePreview = later('keyhole', updateKeyholePreview);
    updateDrillPreview = later('drill', updateDrillPreview);
    updatePlanerPreview = later('planer', updatePlanerPreview);
    updateJointerPreview = later('jointer', updateJointerPreview);
    updateCornerPreview = later('corner', updateCornerPreview);

    // Each -/+ button is named for screen readers from its field's label,
    // a search of the whole page per field: done once the dialog is shown.
    var qcStepName = stepButtonName;
    stepButtonName = function(el) {
      return ROOT.classList.contains('qc-loading') ? 'value' : qcStepName.apply(this, arguments);
    };

    // How long each step of setting up took, its own time only, not that of
    // the steps it calls.
    var spent = {}, inner = [];
    var step = function(name, fn) {
      return function() {
        if (!ROOT.classList.contains('qc-loading')) return fn.apply(this, arguments);
        var t = performance.now();
        inner.push(0);
        try { return fn.apply(this, arguments); }
        finally {
          var took = performance.now() - t;
          spent[name] = (spent[name] || 0) + took - inner.pop();
          if (inner.length) inner[inner.length - 1] += took;
        }
      };
    };
    hydrateSavedSettings = step('saved settings', hydrateSavedSettings);
    wireTabs = step('tabs', wireTabs);
    wireStepButtons = step('fields', wireStepButtons);
    wireUnitFields = step('fields', wireUnitFields);
    fitLabelSelects = step('menus', fitLabelSelects);
    wireRectangleForm = step('forms', wireRectangleForm);
    wireCircleForm = step('forms', wireCircleForm);
    wirePolygonForm = step('forms', wirePolygonForm);
    wireSlotForm = step('forms', wireSlotForm);
    wireCutterForm = step('forms', wireCutterForm);
    mountPatternPreviews = step('forms', mountPatternPreviews);
    updateRectanglePreview = step('previews', updateRectanglePreview);
    updateCirclePreview = step('previews', updateCirclePreview);
    updatePolygonPreview = step('previews', updatePolygonPreview);
    updateSlotPreview = step('previews', updateSlotPreview);
    updateCutterPreview = step('previews', updateCutterPreview);
    updateRunNote = step('run time', updateRunNote);

    // Time the browser spent working out the layout because the script asked,
    // where the browser says (Chromium).
    var relayout = null;
    try {
      new PerformanceObserver(function(list) {
        list.getEntries().forEach(function(frame) {
          if (frame.startTime + frame.duration < window.qlOpenedAt) return;
          (frame.scripts || []).forEach(function(s) { relayout = (relayout || 0) + (s.forcedStyleAndLayoutDuration || 0); });
        });
      }).observe({ type: 'long-animation-frame', buffered: true });
    } catch (e) {}

    // Tap the version for how long this opening took: the numbers to quote
    // when it feels slow.
    function timed() {
      var from = window.qlOpenedAt, version = ROOT.querySelector('.ql-version');
      if (!from || !version) return;
      var s = function(ms) { return (ms / 1000).toFixed(1); };
      var now = performance.now(), read = readsIn || now;
      var parts = Object.assign({}, spent, { 'first frame': wired ? now - wired : 0 });
      parts.other = now - read - Object.keys(parts).reduce(function(sum, k) { return sum + parts[k]; }, 0);
      var steps = Object.keys(parts).filter(function(k) { return parts[k] >= 50; })
        .sort(function(a, b) { return parts[b] - parts[a]; })
        .map(function(k) { return k + ' ' + s(parts[k]); });
      var total = 'opened in ' + s(now - from) + ' s (code ' + s(codeRead - from) + ', reading ' + s(read - begun) + ', setup ' + s(now - read) + ')';
      var sizes = 'elements ' + ROOT.getElementsByTagName('*').length + ' of ' + document.getElementsByTagName('*').length;
      var took = function() {
        return total + (steps.length ? ' · ' + steps.join(', ') : '') +
          (relayout === null ? '' : ' · re-layout ' + s(relayout)) + ' · ' + sizes;
      };
      var short = version.textContent;
      console.info('[QuickLaser] ' + took());
      version.addEventListener('click', function() {
        version.textContent = version.textContent === short ? short + ' · ' + took() : short;
      });
    }
    var qcReveal = revealDialog;
    revealDialog = function() {
      var hidden = rootAlive() && ROOT.classList.contains('qc-loading');
      // Here, so it is drawn however the dialog comes to be shown.
      if (hidden) drawOwed();
      qcReveal.apply(this, arguments);
      if (!hidden) return;
      timed();
      setTimeout(function() { if (rootAlive()) refreshSteppers(); }, 500);
    };

    // The last thing wired before QuickCut waits on its reads.
    var qcIdlePause = wireIdlePause;
    wireIdlePause = function() {
      var out = qcIdlePause.apply(this, arguments);
      wired = performance.now();
      requestAnimationFrame(function() {
        if (!rootAlive() || !ROOT.classList.contains('qc-loading')) return;
        drawOwed();
        updateRunNote();
        revealDialog();
      });
      return out;
    };

    // The first thing QuickCut does once its reads are in.
    var qcOrigins = renderOriginPickers;
    renderOriginPickers = function() {
      if (begun && !readsIn) readsIn = performance.now();
      return qcOrigins.apply(this, arguments);
    };

    var qcInit = init;
    init = function() {
      var started = false;
      var start = function() { if (!started) { started = true; begun = performance.now(); qcInit(); } };
      requestAnimationFrame(function() { setTimeout(start, 0); });
      setTimeout(start, 100);   // no frames come while the window is hidden
    };
  })();
