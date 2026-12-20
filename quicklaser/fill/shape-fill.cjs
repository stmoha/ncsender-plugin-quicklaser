// QuickLaser's Fill for the shapes, in place of QuickCut's Pocket: raster
// lines over everything inside, all the copies of a pattern swept as one.
//
// QuickCut already works out the outline: its Inside program for the shape
// runs half a beam inside the edge, with every size, turn and pattern copy
// applied. This reads those moves back as outlines, sweeps inside them with
// the Text core's fill, and writes the program again. No DOM here, so the
// tests run it as it is; build.cjs puts it into the dialog.
function makeQuickLaserShapes(text) {
  'use strict';

  // The closed outlines a program's G0-G3 moves draw, in mm, all wound the
  // same way so that copies which overlap fill as one. mm: per program unit.
  function outlines(program, mm) {
    var out = [], line = null, x = 0, y = 0;
    var finish = function() {
      if (line && line.length > 2) {
        var area = line.reduce(function(a, p, i) { var q = line[(i + 1) % line.length]; return a + p.x * q.y - q.x * p.y; }, 0);
        out.push(area < 0 ? line.reverse() : line);
      }
      line = null;
    };
    program.split('\n').forEach(function(raw) {
      var move = /^G0?([0-3])(?![0-9.])(.*)$/.exec(raw.replace(/\([^)]*\)/g, '').replace(/;.*$/, '').trim());
      if (!move) return;
      var g = +move[1];
      var word = function(letter, other) {
        var m = new RegExp(letter + '\\s*(-?\\d*\\.?\\d+)').exec(move[2]);
        return m ? +m[1] : other;
      };
      var nx = word('X', x), ny = word('Y', y);
      if (g === 0) { finish(); x = nx; y = ny; return; }
      if (!line) line = [{ x: x * mm, y: y * mm }];
      if (g > 1) {
        // An arc round I, J from where it starts; G3 turns anticlockwise.
        var cx = x + word('I', 0), cy = y + word('J', 0), r = Math.hypot(x - cx, y - cy);
        var from = Math.atan2(y - cy, x - cx), turn = Math.atan2(ny - cy, nx - cx) - from;
        if (g === 3) { if (turn <= 1e-6) turn += 2 * Math.PI; }
        else if (turn >= -1e-6) turn -= 2 * Math.PI;
        // Straight pieces within 0.01 mm of the arc.
        var step = 2 * Math.acos(Math.max(-1, 1 - 0.01 / Math.max(r * mm, 0.01)));
        for (var i = 1, n = Math.max(1, Math.ceil(Math.abs(turn) / step)); i < n; i++) {
          line.push({ x: (cx + r * Math.cos(from + turn * i / n)) * mm, y: (cy + r * Math.sin(from + turn * i / n)) * mm });
        }
      }
      line.push({ x: nx * mm, y: ny * mm });
      x = nx; y = ny;
    });
    finish();
    return out;
  }

  // real: QuickCut's Inside program with the passes asked for; once: the same
  // with one pass, for its outline. s: imperial, power, feedRate (program
  // units/min), passes, fill (the Fill settings). A program with nothing to
  // cut (QuickCut's note saying why) comes back as it is.
  function program(real, once, s) {
    var lines = real.split('\n');
    var start = -1, end = -1;
    lines.forEach(function(l, i) {
      if (start < 0 && /^M3 S/.test(l)) start = i;
      else if (start >= 0 && end < 0 && /^M[59]\b/.test(l)) end = i;
    });
    var shapes = outlines(once, s.imperial ? 25.4 : 1);
    if (start < 0 || end < 0 || !shapes.length) return real;

    var fill = text.fillSettings(s.fill), apart = text.interval(fill);
    var k = s.imperial ? 1 / 25.4 : 1, dp = s.imperial ? 4 : 3;
    var num = function(v) { var t = (v * k).toFixed(dp); return /^-0\.0+$/.test(t) ? t.slice(1) : t; };
    var passes = Math.max(1, Math.min(99, Math.floor(Number(s.passes) || 1)));
    // Fill Shapes Individually takes each copy by itself; otherwise the
    // lines run right across the lot, in runs (text.hatch).
    var groups = fill.grouping === 'shape' ? shapes.map(function(shape) { return [shape]; }) : [shapes];
    var sweeps = [];
    groups.forEach(function(group) {
      var tall = group.reduce(function(m, path) { return path.reduce(function(n, p) { return Math.max(n, Math.abs(p.x), Math.abs(p.y)); }, m); }, 0);
      if (tall * 2 / apart > 40000) throw new Error('The fill would take too many lines: use fewer Lines per Inch or a smaller shape.');
      sweeps.push.apply(sweeps, text.hatch(group, apart, 0, fill));
    });

    var out = [], shift = text.scanOffsetFor(fill.scanOffset, s.feedRate / k);
    lines.slice(0, start).forEach(function(l) {
      if (/^\(Cut Direction: /.test(l)) return;   // nothing to a raster
      if (!/^\(Cut Type: /.test(l)) { out.push(l); return; }
      out.push('(Cut Type: fill)', text.comment('Fill: ' + text.fillWords(fill)));
      if (shift) out.push(text.comment(text.scanWords(shift, s.imperial)));
    });
    out.push('M4 S' + s.power + ' ; Laser on, power follows speed');
    var write = text.writer(out, num, s.feedRate, s.power), over = text.overscanMm(fill, s.feedRate / k);
    for (var pass = 1; pass <= passes; pass++) {
      if (passes > 1) out.push(text.comment('Pass ' + pass + ' of ' + passes));
      sweeps.forEach(function(sweep) { var run = text.sweepRun(sweep, over, shift, true); write(run.from, run.moves); });
    }
    return out.concat(lines.slice(end)).join('\n');
  }

  return { outlines: outlines, program: program };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeQuickLaserShapes;
