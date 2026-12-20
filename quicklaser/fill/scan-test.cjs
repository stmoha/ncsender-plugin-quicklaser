// QuickLaser's alignment test: how a machine's Scanning Offset is found
// without measuring anything. Nine numbered bars are burned at one speed.
// Each bar is two halves: the front half is burned with the head going one
// way (+X), the back half with it going the other. Every bar is sent a
// different Scanning Offset. Where the offset is the machine's, the two
// halves line up into one straight bar; either side of it they step apart,
// more with each bar. The number of the straight bar is the answer.
//
// A finer test, round the bar picked, then closes in on it.
//
// No DOM here, so the tests run it as it is. Lengths are mm with Y up;
// speeds are mm/min unless said. text: the Text core.
function makeQuickLaserScanTest(text) {
  'use strict';
  var BARS = 9, WIDE = 2, TALL = 3, PITCH = 6;   // a bar: 2 mm wide, each half 3 mm tall, one every 6 mm
  // How far apart the offsets of two neighbouring bars are, as the time
  // the burn is late by (ms): the same test then suits any speed.
  var LEVELS = [{ id: 'wide', name: 'Wide', ms: 2 }, { id: 'fine', name: 'Fine', ms: 0.5 }, { id: 'finest', name: 'Finest', ms: 0.125 }];
  function level(id) { return LEVELS.filter(function(l) { return l.id === id; })[0] || LEVELS[0]; }
  // The level after a bar of this one was picked.
  function finer(id) { return LEVELS[Math.min(LEVELS.length - 1, LEVELS.indexOf(level(id)) + 1)].id; }
  // Whether a bar (from 0) is the first or the last: the straight one may
  // then be past it, off the end of the test.
  function atEnd(bar) { return bar === 0 || bar === BARS - 1; }
  // The test to burn after `bar` of a test at this level was picked: the
  // same again round an end bar, to look past it; else the next finer.
  function next(id, bar) { return atEnd(bar) ? level(id).id : finer(id); }

  // The offset between neighbouring bars (mm) at a speed.
  function step(feedMm, id) { return parseFloat((level(id).ms / 1000 * feedMm / 60).toFixed(4)); }
  // The nine offsets, round `center`: bar 5 is the centre.
  function offsets(feedMm, id, center) {
    var s = step(feedMm, id), out = [];
    for (var i = 0; i < BARS; i++) out.push(parseFloat(((center || 0) + (i - (BARS - 1) / 2) * s).toFixed(4)));
    return out;
  }

  function check(p) {
    if (!(p.feed > 0)) return 'Set a Feed Rate first.';
    if (!(p.power >= 1)) return 'Set a Laser Power first.';
    if (step(p.feed, p.level) >= PITCH - WIDE) return 'Too fast for this test: the bars would run into each other.';
    return null;
  }

  // p: feed (mm/min), power (S), level, center (mm), fill (the Fill
  // settings, for the lines' spacing), beam (mm), over (mm past each end,
  // enough to be at speed), labelPower, labelFeed (mm/min).
  // font: a single line font from the Text core for the numbers, or null
  // for none (count the bars from the left).
  function plan(p, font) {
    var wrong = check(p);
    if (wrong) throw new Error(wrong);
    var fill = text.fillSettings(p.fill), apart = text.interval(fill), inset = (p.beam > 0 ? p.beam : 0.1) / 2;
    var each = offsets(p.feed, p.level, p.center), over = Math.max(0, p.over || 0);
    var rows = Math.max(2, Math.round(TALL / apart));
    var sweeps = [];
    // The front half, every row going +X; then the back half, every row -X.
    [1, -1].forEach(function(way, half) {
      for (var r = 0; r < rows; r++) {
        var y = half * TALL + (r + 0.5) * TALL / rows;
        var row = each.map(function(mm, i) {
          var a = i * PITCH + inset + way * mm, b = i * PITCH + WIDE - inset + way * mm;
          return way > 0 ? [{ x: a, y: y }, { x: b, y: y }] : [{ x: b, y: y }, { x: a, y: y }];
        });
        sweeps.push(way > 0 ? row : row.reverse());
      }
    });

    var labels = [], cap = 2, drop = 1;
    if (font) {
      var get = function() { return { font: font, fauxItalic: false }; };
      each.forEach(function(mm, i) {
        var chars = [{ ch: String(i + 1), font: 'line-readability', cap: cap, style: 'fill' }];
        var paths = text.layout([{ align: 'left', cap: cap, chars: chars }], get, { tolerance: 0.02 }).lines[0].strokes, w = 0;
        paths.forEach(function(path) { path.forEach(function(q) { if (q.x > w) w = q.x; }); });
        paths.forEach(function(path) { labels.push(path.map(function(q) { return { x: q.x + i * PITCH + WIDE / 2 - w / 2, y: q.y - drop - cap }; })); });
      });
    }
    // The front left of what is burned, numbers and all, at X0 Y0. The
    // head runs `reach` further than that either side, beam off.
    var far = Math.max.apply(null, each.map(Math.abs)), foot = font ? drop + cap : 0;
    var move = function(q) { return { x: q.x, y: q.y + foot }; };
    return {
      feed: p.feed, power: p.power, level: level(p.level).id, center: p.center || 0, step: step(p.feed, p.level), offsets: each,
      over: over, reach: over + far,
      sweeps: sweeps.map(function(row) { return row.map(function(seg) { return seg.map(move); }); }),
      labels: labels.map(function(path) { return path.map(move); }),
      labelPower: p.labelPower, labelFeed: p.labelFeed,
      box: { x0: 0, y0: 0, x1: (BARS - 1) * PITCH + WIDE, y1: foot + 2 * TALL }
    };
  }

  // Seconds it takes, near enough to say: the lines at speed, and getting
  // back between them.
  function runSeconds(job) {
    var length = job.box.x1 + 2 * job.reach;
    return job.sweeps.length * (length / (job.feed / 60) + length / 50 + 0.5) + job.labels.length * 0.6;
  }

  // job: from plan(). s: imperial, speedWords (the speed as the dialog
  // shows it), mistM7, floodM8, liftLine.
  function gcode(job, s) {
    var k = s.imperial ? 1 / 25.4 : 1, dp = s.imperial ? 4 : 3, unit = s.imperial ? 'inch' : 'mm';
    var num = function(v) { var t = (v * k).toFixed(dp); return /^-0\.0+$/.test(t) ? t.slice(1) : t; };
    var feed = function(mm) { return parseFloat((mm * k).toFixed(dp)); };
    var at = function(q) { return 'X' + num(q.x) + ' Y' + num(q.y); };
    var comment = text.comment;
    var out = [comment('QuickLaser: Scanning Offset alignment test'),
      comment('Speed: ' + (s.speedWords || feed(job.feed) + unit + '/min') + ', power S' + job.power),
      comment('Bars 1 to ' + job.offsets.length + ', left to right: ' + num(job.offsets[0]) + ' to ' + num(job.offsets[job.offsets.length - 1]) + unit + ', ' + num(job.step) + unit + ' apart'),
      comment('Front halves are burned going +X, back halves going -X: the straight bar is the one'),
      comment('Size: ' + num(job.box.x1) + ' x ' + num(job.box.y1) + unit + '; the head runs ' + num(job.reach) + unit + ' past each side'),
      comment('Laser: needs grblHAL laser mode ($32=1), so rapids keep the beam off'),
      comment('Laser: Z is never moved, so focus it before Run'),
      '', (s.imperial ? 'G20 ; Imperial' : 'G21 ; Metric') + ' units', 'G17 ; XY plane selection',
      'G90 ; Absolute positioning', 'G94 ; Feed rate per minute', ''];
    if (s.mistM7) out.push('M7 ; Mist coolant on');
    if (s.floodM8) out.push('M8 ; Flood coolant on');
    out.push('M4 S0 ; Laser on, power follows speed');
    if (job.labels.length) {
      out.push(comment('Numbers: S' + job.labelPower + ' at F' + feed(job.labelFeed)));
      job.labels.forEach(function(path) {
        var last = at(path[0]), first = true;
        out.push('G0 ' + last + ' S0');
        for (var i = 1; i < path.length; i++) {
          var to = at(path[i]);
          if (to === last) continue;
          out.push('G1 ' + to + (first ? ' F' + feed(job.labelFeed) + ' S' + job.labelPower : ''));
          first = false;
          last = to;
        }
      });
    }
    out.push(comment('Bars: every row runs right across, the beam on only over the bars'));
    var told = false;
    job.sweeps.forEach(function(row) {
      // The bars are already where each is sent: no shift on top.
      var line = text.sweepRun(row, job.over), last = at(line.from), now = null;
      out.push('G0 ' + last + ' S0');
      line.moves.forEach(function(m) {
        var to = at(m), power = m.burn ? job.power : 0;
        if (to === last) return;
        out.push('G1 ' + to + (told ? '' : ' F' + feed(job.feed)) + (power !== now ? ' S' + power : ''));
        told = true;
        now = power;
        last = to;
      });
    });
    out.push('M5 ; Laser off');
    if (s.mistM7 || s.floodM8) out.push('M9 ; Coolant off');
    if (s.liftLine) out.push(s.liftLine);
    out.push('M30 ; Program end');
    return out.join('\n') + '\n';
  }

  return { BARS: BARS, LEVELS: LEVELS, level: level, finer: finer, atEnd: atEnd, next: next, step: step, offsets: offsets, check: check, plan: plan, gcode: gcode, runSeconds: runSeconds };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeQuickLaserScanTest;
