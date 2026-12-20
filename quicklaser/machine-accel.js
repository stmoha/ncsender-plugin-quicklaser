  // ===================== QuickLaser: the machine's acceleration =====================
  // How hard X and Y speed up (grblHAL's $120 and $121, mm/s²), each by
  // itself: a fill's lines run along one of them, and Fill Settings says
  // how much Overscan that takes (fill/fill-card.js). QuickCut keeps only the
  // lesser of the two. Read once, with init's own read of the settings, as
  // laser-spindle.js does. Put into the dialog by build.cjs before the Fill.
  var qlAccel = (function() {
    var found = null, waiting = [];
    var qcInit = init;
    init = function() {
      var out = qcInit.apply(this, arguments);
      readJson('/api/firmware').catch(function() { return null; }).then(function(fw) {
        if (!rootAlive()) return;
        var settings = (fw && fw.settings) || {};
        var of = function(k) { var v = parseFloat(settings[k] && settings[k].value); return v > 0 ? v : 0; };
        found = { x: of('120'), y: of('121'), rx: of('110'), ry: of('111'), jd: of('11') };
        waiting.splice(0).forEach(function(fn) { fn(found); });
      });
      return out;
    };

    return {
      // null until the machine has answered; 0 for an axis it didn't give.
      get: function() { return found; },
      // Runs fn(found) once the machine has answered, or now if it has.
      then: function(fn) { if (found) fn(found); else waiting.push(fn); }
    };
  })();
