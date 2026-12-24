  // ========================= QuickLaser: the Cutter =========================
  // Put into the dialog by build.cjs after laser-only.js, before init() wires
  // the form, so the functions it stands in for are these when it does.
  // QuickCut's own stay as they are in its sources; tests/quicklaser-cutter
  // checks they still exist.
  //
  // Cut Direction: Conventional and Climb are which way a spinning bit meets
  // the wood. A beam has no such side, so the buttons say which way it runs
  // along the cut, and Both Ways is Back and Forth. The values behind them
  // are QuickCut's, so programs and saved settings are as they were.
  //
  // Target Size 0: the cut on the line X or Y was zeroed on, the edge of the
  // kerf on it as for any other size. QuickCut cuts it so (since 0.2.18); here
  // the preview and the hint say it for a beam.
  var qlCutter = (function() {
    // Which way the beam runs, '+' or '-', as QuickCut's generator works it
    // out: Conventional runs + along the Cut Axis from a back zero (along X)
    // or a left one (along Y), the other way from front or right; Climb the
    // opposite; Back and Forth starts as Conventional does.
    function plus(axis, origin, dir) {
      var conventionalPlus = axis === 'y' ? origin === 'left' : origin === 'back';
      return dir === 'climb' ? !conventionalPlus : conventionalPlus;
    }
    function words(axis, origin, dir) {
      if (dir === 'both') return 'Back and Forth';
      var up = plus(axis, origin, dir);
      return axis === 'y' ? (up ? 'Front to Back' : 'Back to Front') : (up ? 'Left to Right' : 'Right to Left');
    }

    // The buttons, each time QuickCut draws the preview (axis, edge or way changed).
    function relabel() {
      var axis = $('qc-cut-axis').value, origin = $('qc-cut-origin').value;
      ROOT.querySelectorAll('#qc-cut-dir button').forEach(function(b) {
        var dir = b.getAttribute('data-dir');
        b.textContent = words(axis, origin, dir);
        b.title = dir === 'both' ? 'Every other pass runs back from where the last ended, with no trip back.'
          : 'Every pass runs ' + words(axis, origin, dir).toLowerCase() + ' along ' + axis.toUpperCase() + '.';
      });
    }
    var zero = function() { return num('qc-cut-target', NaN) === 0; };
    var qcPreview = updateCutterPreview;
    updateCutterPreview = function() {
      var out = qcPreview.apply(this, arguments);
      relabel();
      // QuickCut says "keep · 0 mm deep" for the piece: what is kept is all
      // that side of the line zeroed.
      if (zero()) {
        var axis = $('qc-cut-axis').value;
        ROOT.querySelectorAll('#qc-cut-preview text').forEach(function(t) {
          if (/^keep · /.test(t.textContent)) t.textContent = 'cut on ' + (axis === 'y' ? 'X0' : 'Y0');
        });
      }
      return out;
    };
    var qcHint = updateCutterHint;
    updateCutterHint = function() {
      var out = qcHint.apply(this, arguments), hint = $('qc-cut-hint');
      if (!hint || !zero()) return out;
      var side = $('qc-cut-origin').value, dir = $('qc-cut-direction').value;
      var corner = { front: 'front-left', back: 'back-left', left: 'front-left', right: 'front-right' }[side] || 'front-left';
      var along = side === 'front' || side === 'back' ? 'X' : 'Y', on = along === 'X' ? 'Y0' : 'X0';
      hint.innerHTML = 'Zero X and Y on the <strong>' + corner + ' corner</strong> and focus the laser on the stock. ' +
        'The beam cuts along <strong>' + along + '</strong> on <strong>' + on + '</strong>, the line you zeroed, with the edge of the cut on it.' +
        (dir === 'both' ? ' Back and Forth runs every other pass back, so there is no trip back.' : '');
      return out;
    };
    // The program's header: the way in the same words as the buttons, and
    // nothing of the Finish Pass, which a laser has none of.
    var qcGenerator = makeQuickCutGenerator;
    makeQuickCutGenerator = function() {
      var gen = qcGenerator.apply(this, arguments), cut = gen.generateCutterProgram;
      gen.generateCutterProgram = function(params) {
        var p = params || {}, out = cut.apply(this, arguments);
        if (typeof out !== 'string') return out;
        var axis = p.axis || 'x', origin = p.origin || (axis === 'x' ? 'front' : 'left');
        return out.replace(/\(Finish Pass: none[^)]*\)\n/, '')
          .replace(/\(Cut Direction: (conventional|climb|both)\)/, function(all, dir) { return '(Cut Direction: ' + words(axis, origin, dir).toLowerCase() + ')'; });
      };
      return gen;
    };
    // Help in the same words.
    var help = HELP_TOPICS.cutter;
    if (help) help.notes = help.notes.map(function(n) {
      if (/Both Ways/.test(n)) return '<strong>Cut Direction</strong> is the way the beam runs along the cut, as its buttons say. <strong>Back and Forth</strong> runs every other pass back from where the last ended, to save the trip back. Tap the arrow in the preview to switch.';
      return n;
    });
    return { plus: plus, words: words };
  })();
