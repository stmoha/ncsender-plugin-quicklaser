// QuickLaser's Test Grid: squares burned at stepped powers and speeds, to
// find the settings for a material. Power goes up to the right, speed goes
// down towards the back, so the gentlest square is front left and the
// strongest back right. Swapped (p.swap), speed goes down to the right and
// power up towards the back, the gentlest square still front left. No DOM here, so the tests run it as it is; build.cjs
// puts it into the dialog after the Text tab, whose core it uses for the
// labels and the fill lines.
//
// Lengths are mm with Y up. Speeds are in the program's units a minute, as
// typed. Power is the S of M3 and M4.
function makeQuickLaserGrid(text) {
  'use strict';
  var MOST = 12;

  // count values from `from` to `to`, evenly spaced, smallest first.
  function steps(from, to, count, dp) {
    var out = [];
    for (var i = 0; i < count; i++) out.push(+(count > 1 ? from + (to - from) * i / (count - 1) : from).toFixed(dp));
    return out.sort(function(a, b) { return a - b; });
  }

  // A speed as the labels say it. p.speedPer: the program's units a minute in
  // one of the unit the dialog shows speeds in (60 for mm/s on a metric
  // machine), with p.speedLabel its name; without them, the program's own.
  function speedText(feed, p) {
    if (!(p.speedPer > 0)) return String(feed);
    var v = feed / p.speedPer, a = Math.abs(v);
    return String(parseFloat(v.toFixed(a < 1 ? 3 : a < 10 ? 2 : a < 100 ? 1 : 0)));
  }
  // A power as the labels say it: a percent of p.powerMax, the S of the
  // laser's full power; without it, the S itself.
  function powerText(s, p) { return p.powerMax > 0 ? String(parseFloat((s / p.powerMax * 100).toFixed(1))) : String(s); }
  function powerTitle(p) { return p.powerMax > 0 ? 'Power (%)' : 'Power (S)'; }
  function speedTitle(p) { return 'Speed (' + (p.speedPer > 0 && p.speedLabel ? p.speedLabel : (p.imperial ? 'in' : 'mm') + '/min') + ')'; }

  // The line round the whole card: etched, or cut to take it out of the scrap.
  // Each has its own power and speed, and a cut its own passes. null: none.
  function edgeOf(p) {
    if (p.edge === 'etch') return { kind: 'etch', power: p.etchPower, feed: p.etchFeed, passes: 1 };
    if (p.edge !== 'cut') return null;
    return { kind: 'cut', power: p.cutPower, feed: p.cutFeed, passes: Math.max(1, Math.min(99, Math.floor(Number(p.cutPasses) || 1))) };
  }

  function check(p) {
    var whole = function(v) { return v >= 1 && v <= MOST && Math.floor(v) === v; };
    if (!whole(p.cols) || !whole(p.rows)) return 'Columns and Rows are whole numbers from 1 to ' + MOST + '.';
    if (!(p.powerFrom >= 1 && p.powerTo >= 1)) return 'Power is 1 or more.';
    if (!(p.feedFrom > 0 && p.feedTo > 0)) return 'Speed is more than 0.';
    if (!(p.size >= 1)) return 'Square Size is at least 1 mm (0.04 in).';
    if (!(p.gap >= 0)) return 'Gap is 0 or more.';
    if (p.labels && !(p.labelPower >= 1 && p.labelFeed > 0)) return 'The labels need a power and a speed.';
    var edge = edgeOf(p);
    if (edge && !(edge.power >= 1 && edge.feed > 0)) return (edge.kind === 'cut' ? 'Cut Out' : 'Etch') + ' needs a power and a speed.';
    if (edge && !(p.margin >= 0)) return 'Margin is 0 or more.';
    if (p.mode !== 'cut' && p.size / text.interval(text.fillSettings(p.fill)) > 2000) return 'The fill would take too many lines: use fewer Lines per Inch or smaller squares.';
    return null;
  }

  // p: cols (how many powers), rows (how many speeds), swap (speeds across
  // and powers front to back, in place of the other way), powerFrom, powerTo, feedFrom, feedTo, size, gap, mode
  // ('engrave' or 'cut'), fill (the Fill settings) and beam (mm), passes, labels, labelPower,
  // labelFeed, title, imperial, origin, offsetX, offsetY, edge ('etch', 'cut' or
  // none), margin (mm), etchPower, etchFeed, cutPower, cutFeed, cutPasses.
  // font: a single line font from the Text core, for the labels.
  function plan(p, font) {
    var wrong = check(p);
    if (wrong) throw new Error(wrong);
    var s = p.size, pitch = s + p.gap, swap = !!p.swap;
    var W = (swap ? p.rows : p.cols) * pitch - p.gap, H = (swap ? p.cols : p.rows) * pitch - p.gap;
    var fill = text.fillSettings(p.fill);
    var powers = steps(p.powerFrom, p.powerTo, p.cols, 0);
    var feeds = steps(p.feedFrom, p.feedTo, p.rows, p.imperial ? 1 : 0).reverse();   // fastest first: the front row, or the left column

    // Burned in this order: the front row first, each from the left, its
    // gentlest square, to the right.
    var cells = [];
    (swap ? powers : feeds).forEach(function(rowValue, row) {
      (swap ? feeds : powers).forEach(function(colValue, col) {
        var power = swap ? rowValue : colValue, feed = swap ? colValue : rowValue;
        var x = col * pitch, y = row * pitch;
        var square = [{ x: x, y: y }, { x: x + s, y: y }, { x: x + s, y: y + s }, { x: x, y: y + s }];
        cells.push({ col: col, row: row, power: power, feed: feed, x: x, y: y, size: s,
          // A cut is traced; an engraving is swept.
          paths: p.mode === 'cut' ? [square.concat([square[0]])] : [],
          sweeps: p.mode === 'cut' ? [] : text.hatch([square], text.interval(fill), (p.beam || 0.1) / 2, fill) });
      });
    });

    var labels = [], missing = [];
    if (p.labels) {
      var powerSide = { title: powerTitle(p), values: powers.map(function(v) { return powerText(v, p); }) };
      var speedSide = { title: speedTitle(p), values: feeds.map(function(v) { return speedText(v, p); }) };
      label(p, font, { across: swap ? speedSide : powerSide, up: swap ? powerSide : speedSide, pitch: pitch, W: W, H: H }, labels, missing);
    }

    // Put the point picked of the whole block, labels, edge and all, at X0 Y0.
    var box = { x0: 0, y0: 0, x1: W, y1: H };
    labels.forEach(function(path) {
      path.forEach(function(q) {
        if (q.x < box.x0) box.x0 = q.x;
        if (q.x > box.x1) box.x1 = q.x;
        if (q.y < box.y0) box.y0 = q.y;
        if (q.y > box.y1) box.y1 = q.y;
      });
    });
    var edge = edgeOf(p);
    if (edge) {
      box = { x0: box.x0 - p.margin, y0: box.y0 - p.margin, x1: box.x1 + p.margin, y1: box.y1 + p.margin };
      edge.path = [{ x: box.x0, y: box.y0 }, { x: box.x1, y: box.y0 }, { x: box.x1, y: box.y1 }, { x: box.x0, y: box.y1 }, { x: box.x0, y: box.y0 }];
    }
    var w = box.x1 - box.x0, h = box.y1 - box.y0;
    var at = text.originOffset(p.origin || 'front-left', w, h);
    var mx = at.x + (p.offsetX || 0) - (box.x0 + box.x1) / 2, my = at.y + (p.offsetY || 0) - (box.y0 + box.y1) / 2;
    var move = function(path) { return path.map(function(q) { return { x: q.x + mx, y: q.y + my }; }); };
    cells.forEach(function(c) { c.x += mx; c.y += my; c.paths = c.paths.map(move); c.sweeps = c.sweeps.map(function(sweep) { return sweep.map(move); }); });
    if (edge) edge.path = move(edge.path);
    return { cells: cells, swap: swap, labels: labels.map(move), edge: edge, missing: missing,
      box: { x0: box.x0 + mx, y0: box.y0 + my, x1: box.x1 + mx, y1: box.y1 + my } };
  }

  // The speeds, powers and what was tested, as single line writing.
  // g.across: the title and words of the columns; g.up: of the rows, front first.
  function label(p, font, g, out, missing) {
    var get = function() { return { font: font, fauxItalic: false }; };
    // One line from x = 0, its baseline at y = 0.
    var write = function(str, cap) {
      var chars = Array.from(str).map(function(ch) { return { ch: ch, font: 'line-readability', cap: cap, style: 'fill' }; });
      var set = text.layout([{ align: 'left', cap: cap, chars: chars }], get, { tolerance: 0.02 });
      set.missing.forEach(function(c) { if (missing.indexOf(c) < 0) missing.push(c); });
      var paths = set.lines[0].strokes, width = 0;
      paths.forEach(function(path) { path.forEach(function(q) { if (q.x > width) width = q.x; }); });
      return { paths: paths, w: width };
    };
    var put = function(line, x, y) {
      line.paths.forEach(function(path) { out.push(path.map(function(q) { return { x: q.x + x, y: q.y + y }; })); });
    };

    var cap = Math.max(1.5, Math.min(4, p.size * 0.26));
    var widest = Math.max.apply(null, g.across.values.map(function(v) { return write(v, cap).w; }));
    if (widest > g.pitch * 0.9) cap *= g.pitch * 0.9 / widest;
    var off = Math.max(1, cap * 0.7);

    g.across.values.forEach(function(v, i) {
      var t = write(v, cap);
      put(t, i * g.pitch + p.size / 2 - t.w / 2, -off - cap);
    });
    var across = write(g.across.title, cap);
    put(across, g.W / 2 - across.w / 2, -off - cap * 2.9);

    var rowWidth = 0;
    g.up.values.forEach(function(v, j) {
      var t = write(v, cap);
      if (t.w > rowWidth) rowWidth = t.w;
      put(t, -off - t.w, j * g.pitch + p.size / 2 - cap / 2);
    });
    // Turned a quarter, to read from front to back.
    var up = write(g.up.title, cap);
    var x = -off - rowWidth - cap * 0.9, y = g.H / 2 - up.w / 2;
    up.paths.forEach(function(path) { out.push(path.map(function(q) { return { x: x - q.y, y: y + q.x }; })); });

    var passes = p.passes > 1 ? ', ' + p.passes + ' passes' : '';
    var about = write((p.mode === 'cut' ? 'Cut' : text.fillSettings(p.fill).lpi + ' LPI') + passes, cap);
    put(about, g.W / 2 - about.w / 2, g.H + off);
    var title = String(p.title || '').trim();
    if (title) {
      var t = write(title, cap * 1.3);
      put(t, g.W / 2 - t.w / 2, g.H + off + cap * 2);
    }
  }

  // Seconds its program takes. p: as gcode(). machine: as text.programSeconds.
  function runSeconds(job, p, machine) {
    return text.programSeconds(gcode(job, p), machine);
  }

  // job: from plan(). s: imperial, mode, fill, passes, beam (program units),
  // labelPower, labelFeed, mistM7, floodM8, liftLine.
  function gcode(job, s) {
    var k = s.imperial ? 1 / 25.4 : 1, dp = s.imperial ? 4 : 3, unit = s.imperial ? 'inch' : 'mm';
    var passes = Math.max(1, Math.min(99, Math.floor(Number(s.passes) || 1)));
    var cut = s.mode === 'cut', comment = text.comment;
    var num = function(v) { var t = (v * k).toFixed(dp); return /^-0\.0+$/.test(t) ? t.slice(1) : t; };
    var range = function(key) {
      var all = job.cells.map(function(c) { return c[key]; });
      return { low: Math.min.apply(null, all), high: Math.max.apply(null, all) };
    };
    var power = range('power'), feed = range('feed'), fill = text.fillSettings(s.fill);
    var out = [comment('QuickLaser: Test Grid'),
      comment((cut ? 'Cut' : 'Engraved') + ' squares, ' + job.cells.length + ' of them'),
      comment(job.swap ? 'Power: S' + power.low + ' at the front to S' + power.high + ' at the back' : 'Power across: S' + power.low + ' to S' + power.high),
      comment(job.swap ? 'Speed across: ' + feed.high + ' to ' + feed.low + ', ' + unit + '/min' : 'Speed: ' + feed.high + ' at the front to ' + feed.low + ' at the back, ' + unit + '/min'),
      comment('Size: ' + num(job.box.x1 - job.box.x0) + ' x ' + num(job.box.y1 - job.box.y0) + unit),
      comment('Beam Width: ' + s.beam + unit),
      comment(cut ? 'Cut: each square\'s edge is traced' : 'Fill: ' + text.fillWords(fill)),
      !cut && fill.scanOffset.length ? comment('Scanning Offset: each row is moved by its speed\'s') : null,
      job.edge ? comment('Card edge: ' + (job.edge.kind === 'cut' ? 'cut out, ' + job.edge.passes + ' pass' + (job.edge.passes === 1 ? '' : 'es') : 'etched') +
        ', S' + job.edge.power + ' at F' + job.edge.feed) : null,
      comment('Laser: needs grblHAL laser mode ($32=1), so rapids keep the beam off'),
      comment('Laser: Z is never moved, so focus it before Run; ' + passes + ' pass' + (passes === 1 ? '' : 'es') + ' a square'),
      '', (s.imperial ? 'G20 ; Imperial' : 'G21 ; Metric') + ' units', 'G17 ; XY plane selection',
      'G90 ; Absolute positioning', 'G94 ; Feed rate per minute', ''].filter(function(line) { return line !== null; });
    if (s.mistM7) out.push('M7 ; Mist coolant on');
    if (s.floodM8) out.push('M8 ; Flood coolant on');

    // Every rapid carries S0, and each path says its own speed and power.
    var run = function(paths, f, p) {
      paths.forEach(function(path) {
        var last = 'X' + num(path[0].x) + ' Y' + num(path[0].y), first = true;
        out.push('G0 ' + last + ' S0');
        for (var i = 1; i < path.length; i++) {
          var to = 'X' + num(path[i].x) + ' Y' + num(path[i].y);
          if (to === last) continue;
          out.push('G1 ' + to + (first ? ' F' + f + ' S' + p : ''));
          first = false;
          last = to;
        }
      });
    };
    // A filled square: each sweep at the square's speed, the beam off (S0)
    // wherever it runs past an end or crosses a gap.
    var at = function(q) { return 'X' + num(q.x) + ' Y' + num(q.y); };
    var sweeps = function(all, f, p) {
      var over = text.overscanMm(fill, f / k), shift = text.scanOffsetFor(fill.scanOffset, f / k);
      all.forEach(function(sweep) {
        var line = text.sweepRun(sweep, over, shift), last = at(line.from), now = null;
        out.push('G0 ' + last + ' S0');
        line.moves.forEach(function(m) {
          var to = at(m), power = m.burn ? p : 0;
          if (to === last) return;
          out.push('G1 ' + to + (now === null ? ' F' + f : '') + (power !== now ? ' S' + power : ''));
          now = power;
          last = to;
        });
      });
    };
    // laser: the M3 or M4 in force.
    var M4 = 'M4 S0 ; Laser on, power follows speed', M3 = 'M3 S0 ; Laser on, constant power, as for cutting', laser = null;
    var use = function(mode) { if (laser !== mode) out.push(laser = mode); };
    if (job.labels.length) {
      out.push(comment('Labels: S' + s.labelPower + ' at F' + s.labelFeed));
      use(M4);
      run(job.labels, s.labelFeed, s.labelPower);
    }
    // Squares as the real work would be: engraving with M4, cuts with M3.
    use(cut ? M3 : M4);
    job.cells.forEach(function(c, i) {
      out.push(comment('Square ' + (i + 1) + ' of ' + job.cells.length + ': S' + c.power + ', F' + c.feed));
      for (var pass = 0; pass < passes; pass++) { run(c.paths, c.feed, c.power); sweeps(c.sweeps, c.feed, c.power); }
    });
    // The edge last: a card cut out may move.
    var edge = job.edge;
    if (edge) {
      out.push(comment((edge.kind === 'cut' ? 'Cut the card out' : 'Etch the card edge') + ': S' + edge.power + ', F' + edge.feed));
      use(edge.kind === 'cut' ? M3 : M4);
      for (var again = 0; again < edge.passes; again++) run([edge.path], edge.feed, edge.power);
    }
    out.push('M5 ; Laser off');
    if (s.mistM7 || s.floodM8) out.push('M9 ; Coolant off');
    if (s.liftLine) out.push(s.liftLine);
    out.push('M30 ; Program end');
    return out.join('\n') + '\n';
  }

  return { steps: steps, check: check, plan: plan, gcode: gcode, runSeconds: runSeconds, speedText: speedText, speedTitle: speedTitle, powerText: powerText, powerTitle: powerTitle };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeQuickLaserGrid;
