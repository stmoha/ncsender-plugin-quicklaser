  // ======================= QuickLaser: the laser's spindle =======================
  // The laser's top S, from the spindle picked in ncSender's Edit Laser: read
  // once, with init's own reads of the two settings. Every power in the
  // dialog is a percent of it (power/power-percent.js). Which spindle that is
  // and where its S is kept is ncsender-laser-feeds' laserSpindle (pasted in
  // before this by build.cjs), so that other plugins find the same one.
  var qlSpindle = (function() {
    var found = null, waiting = [];
    // "the laser's max S ($730)", for a message.
    function words() { return 'the laser’s max S' + (found && found.setting ? ' (' + found.setting + ')' : ''); }
    // Once init() has begun its reads of these two, so that this shares them
    // and asks ncSender nothing more (launch.js starts init a moment later).
    var qcInit = init;
    init = function() {
      var out = qcInit.apply(this, arguments);
      Promise.all(['/api/firmware', '/api/settings'].map(function(p) { return readJson(p).catch(function() { return null; }); })).then(function(r) {
        if (!rootAlive()) return;
        found = NcLaserFeeds.laserSpindle(r[0], r[1]);
        waiting.splice(0).forEach(function(fn) { fn(found); });
      });
      return out;
    };

    return {
      // null until the machine has answered.
      get: function() { return found; },
      maxS: function() { return found ? found.maxS : 0; },
      words: words,
      // Runs fn(found) once the machine has answered, or now if it has.
      then: function(fn) { if (found) fn(found); else waiting.push(fn); }
    };
  })();
