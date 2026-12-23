// QuickLaser's Ruler and Grid: scales marked along the edges of a ruler
// (inches, metric, an architect's and an engineer's scales, drawing scales),
// and graph-paper grids (square, accented, isometric, dots). No DOM here, so
// the tests run it as it is; build.cjs puts it into the dialog after the Text
// tab, whose core it uses for the writing and the fill lines.
//
// Lengths are mm with Y up; speeds are mm a minute; power is the S of M3 and
// M4. Everything is lines the beam follows once (M4), but for the letters of
// an outline font, which are filled, and an edge that is cut out (M3).
function makeQuickLaserRuler(text) {
  'use strict';
  var IN = 25.4, MOST_TICKS = 6000, MOST_LINES = 2400, MOST_DOTS = 20000;
  var trim = function(v, dp) { return String(parseFloat(v.toFixed(dp == null ? 3 : dp))); };

  // ------------------------------- Scales -------------------------------
  // A scale: unit (mm on the ruler of one of what it counts), steps (what
  // can be ticked, in units, coarse to fine, each a whole number of the
  // next), names (of those steps), usual (the finest step ticked unless
  // asked: without it, the finest that is not too close), every (how many
  // units from one number to the next, to choose from), says(units) the
  // number as written, title (burned as its name).
  var SCALES = [];
  var add = function(s) { if (!s.says) s.says = function(v) { return trim(v); }; SCALES.push(s); };
  add({ id: 'in', name: 'Inches', group: 'Ruler', title: 'in', unit: IN, fractions: true, usual: 4, every: [1, 2, 6, 12],
    steps: [1, 1 / 2, 1 / 4, 1 / 8, 1 / 16, 1 / 32, 1 / 64], names: ['1 in', '1/2 in', '1/4 in', '1/8 in', '1/16 in', '1/32 in', '1/64 in'] });
  add({ id: 'in10', name: 'Inches in tenths', group: 'Ruler', title: 'in', unit: IN, usual: 2, every: [1, 2, 5, 10],
    steps: [1, 0.5, 0.1, 0.05], names: ['1 in', '0.5 in', '0.1 in', '0.05 in'] });
  add({ id: 'cm', name: 'Centimetres', group: 'Ruler', title: 'cm', unit: 10, usual: 2, every: [1, 2, 5, 10],
    steps: [1, 0.5, 0.1, 0.05], names: ['1 cm', '5 mm', '1 mm', '0.5 mm'] });
  add({ id: 'mm', name: 'Millimetres', group: 'Ruler', title: 'mm', unit: 10, usual: 2, every: [1, 2, 5, 10],
    steps: [1, 0.5, 0.1, 0.05], names: ['10 mm', '5 mm', '1 mm', '0.5 mm'], says: function(v) { return trim(v * 10); } });
  // An architect's scales: so much of an inch to the foot, counted in feet.
  [[3 / 32, '3/32'], [1 / 8, '1/8'], [3 / 16, '3/16'], [1 / 4, '1/4'], [3 / 8, '3/8'], [1 / 2, '1/2'], [3 / 4, '3/4'], [1, '1'], [1.5, '1-1/2'], [3, '3']].forEach(function(a) {
    add({ id: 'arch-' + a[1], name: a[1] + '" = 1\'-0"', group: 'Architect', title: a[1] + '" = 1\'-0"', unit: a[0] * IN, every: [1, 2, 4, 8, 16, 32],
      steps: [1, 1 / 2, 1 / 4, 1 / 12, 1 / 24, 1 / 48, 1 / 96], names: ['1 ft', '6 in', '3 in', '1 in', '1/2 in', '1/4 in', '1/8 in'] });
  });
  // An engineer's: so many feet to the inch, counted in feet.
  [10, 20, 30, 40, 50, 60].forEach(function(n) {
    add({ id: 'eng-' + n, name: '1" = ' + n + '\'', group: 'Engineer', title: '1" = ' + n + '\'', unit: IN * 10 / n, every: [1, 2, 5, 10, 20, 50],
      steps: [1, 0.5, 0.1], names: ['10 ft', '5 ft', '1 ft'], says: function(v) { return trim(v * 10); } });
  });
  // Drawing scales: 1 to so many, counted in metres (millimetres to 1:10).
  [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].forEach(function(r) {
    add({ id: 'm-' + r, name: '1:' + r, group: 'Metric scale', title: '1:' + r + (r <= 10 ? ' mm' : ' m'), unit: 1000 / r,
      every: [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500],
      steps: [100, 50, 10, 5, 1, 0.5, 0.1, 0.05, 0.01, 0.005, 0.001],
      names: ['100 m', '50 m', '10 m', '5 m', '1 m', '500 mm', '100 mm', '50 mm', '10 mm', '5 mm', '1 mm'],
      says: r <= 10 ? function(v) { return trim(v * 1000, 1); } : function(v) { return trim(v); } });
  });
  function scale(id) {
    for (var i = 0; i < SCALES.length; i++) if (SCALES[i].id === id) return SCALES[i];
    return null;
  }
  // The finest step ticked: the one asked for (its place in steps), or the
  // finest whose ticks are at least 0.75 mm apart, the scale's usual at most.
  function finestOf(s, asked) {
    if (asked >= 0 && asked < s.steps.length && Math.floor(asked) === asked) return asked;
    var i = s.usual != null ? s.usual : s.steps.length - 1;
    while (i > 0 && s.steps[i] * s.unit < 0.75) i--;
    return i;
  }
  var whole = function(a, b) { var r = a / b; return r > 0.999 && Math.abs(r - Math.round(r)) < 1e-6; };
  // How far, in units, from one number to the next: the least of the scale's
  // own choices that the ticks land on and that has room for need(every) mm.
  function everyOf(s, fine, need) {
    var list = s.every.filter(function(e) { return whole(e, fine); }), e = 0;
    for (var i = 0; i < list.length; i++) { e = list[i]; if (e * s.unit >= need(e)) return e; }
    if (!e) e = fine;
    while (e * s.unit < need(e) && e * s.unit < 1e6) e *= 2;
    return e;
  }

  // ------------------------------- Writing -------------------------------
  // write(str, cap): one line from x = 0 with its baseline at y = 0, as
  // strokes to follow (a single line font) or contours to fill, w wide.
  // Without a font, nothing but a guess of the width.
  function writerOf(font, missing, fauxItalic) {
    var memo = {}, get = function() { return { font: font, fauxItalic: !!fauxItalic }; };
    return function(str, cap) {
      var key = cap.toFixed(3) + '|' + str;
      if (memo[key]) return memo[key];
      if (!font) return (memo[key] = { strokes: [], fill: [], w: str.length * cap * 0.7, y0: 0, y1: cap });
      var chars = Array.from(str).map(function(ch) { return { ch: ch, font: 'label', cap: cap, style: 'fill' }; });
      var set = text.layout([{ align: 'left', cap: cap, chars: chars }], get, { tolerance: 0.02 });
      set.missing.forEach(function(c) { if (missing.indexOf(c) < 0) missing.push(c); });
      // y0, y1: how far below and above its baseline it reaches (a / dips below).
      var line = set.lines[0], x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      line.strokes.concat(line.fill).forEach(function(path) { path.forEach(function(q) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }); });
      if (x1 < x0) return (memo[key] = { strokes: [], fill: [], w: 0, y0: 0, y1: 0 });
      var back = function(path) { return path.map(function(q) { return { x: q.x - x0, y: q.y }; }); };
      return (memo[key] = { strokes: line.strokes.map(back), fill: line.fill.map(back), w: x1 - x0, y0: y0, y1: y1 });
    };
  }
  // What is burned at one power: lines to follow, and the sweeps that fill
  // letters. shapes: the filled letters, for a picture of them.
  function group(name, power, feed, passes) { return { name: name, power: power, feed: feed, passes: passes, lines: [], fill: [], shapes: [] }; }
  function hatching(p) {
    var settings = text.fillSettings(p.fill);
    return { settings: settings, apart: text.interval(settings), inset: (p.beam > 0 ? p.beam : 0.1) / 2 };
  }
  // Fill All Shapes at Once (the Fill Settings' default) sweeps the letters
  // of a group together, in finish(): one line of fill crosses every number
  // near it in its row (text.hatch). Fill Shapes Individually sweeps each
  // piece of writing by itself, here.
  function placer(g, p) {
    var h = hatching(p), alone = h.settings.grouping === 'shape';
    // turn: a quarter turn anticlockwise about its start, to read from front to back.
    return function(label, x, y, turn) {
      var move = function(path) { return path.map(function(q) { return turn ? { x: x - q.y, y: y + q.x } : { x: x + q.x, y: y + q.y }; }); };
      label.strokes.forEach(function(path) { g.lines.push(move(path)); });
      if (!label.fill.length) return;
      var contours = label.fill.map(move);
      g.shapes.push.apply(g.shapes, contours);
      if (alone) g.fill.push.apply(g.fill, text.hatch(contours, h.apart, h.inset, h.settings));
      else g.together = true;
    };
  }

  // -------------------------------- Edges --------------------------------
  // The line round the work: etched, or cut to take it out of the sheet.
  function edgeOf(p) {
    if (p.edge === 'etch') return { kind: 'etch', power: p.etchPower, feed: p.etchFeed, passes: 1 };
    if (p.edge !== 'cut') return null;
    return { kind: 'cut', power: p.cutPower, feed: p.cutFeed, passes: Math.max(1, Math.min(99, Math.floor(Number(p.cutPasses) || 1))) };
  }
  // A closed box, its corners rounded by r, from the middle of its front.
  function boxPath(x0, y0, x1, y1, r) {
    r = Math.max(0, Math.min(r || 0, (x1 - x0) / 2, (y1 - y0) / 2));
    var start = { x: (x0 + x1) / 2, y: y0 }, out = [start];
    var corner = function(cx, cy, from) {
      if (!(r > 0)) { out.push({ x: cx + (from === 0 || from === 3 ? r : -r), y: cy + (from < 2 ? -r : r) }); return; }
      var n = Math.max(3, Math.ceil(r * Math.PI / 2 / 0.4));
      for (var i = 0; i <= n; i++) {
        var a = (from * 90 - 90 + 90 * i / n) * Math.PI / 180;
        out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
      }
    };
    corner(x1 - r, y0 + r, 0); corner(x1 - r, y1 - r, 1); corner(x0 + r, y1 - r, 2); corner(x0 + r, y0 + r, 3);
    out.push(start);
    return out;
  }
  function common(p) {
    if (!(p.power >= 1)) return 'Laser Power is 1 or more.';
    if (!(p.feed > 0)) return 'Feed Rate is more than 0.';
    var edge = edgeOf(p);
    if (edge && !(edge.power >= 1 && edge.feed > 0)) return (edge.kind === 'cut' ? 'Cut Out' : 'Etch') + ' needs a power and a speed.';
    return null;
  }
  // Puts the point picked of the box at X0 Y0 (and the offsets from it).
  function finish(job, box, p) {
    var at = text.originOffset(p.origin || 'front-left', box.x1 - box.x0, box.y1 - box.y0);
    var mx = at.x + (p.offsetX || 0) - (box.x0 + box.x1) / 2, my = at.y + (p.offsetY || 0) - (box.y0 + box.y1) / 2;
    var pt = function(q) { return { x: q.x + mx, y: q.y + my }; }, move = function(path) { return path.map(pt); };
    var h = hatching(p);
    job.groups.forEach(function(g) {
      if (g.together) g.fill = text.hatch(g.shapes, h.apart, h.inset, h.settings);
      delete g.together;
    });
    job.groups = job.groups.filter(function(g) { return g.lines.length || g.fill.length; });
    job.groups.forEach(function(g) {
      g.lines = g.lines.map(move);
      g.shapes = g.shapes.map(move);
      g.fill = g.fill.map(function(sweep) { return sweep.map(move); });
    });
    if (job.edge) job.edge.path = move(job.edge.path);
    job.box = { x0: box.x0 + mx, y0: box.y0 + my, x1: box.x1 + mx, y1: box.y1 + my };
    return job;
  }

  // -------------------------------- Ruler --------------------------------
  var SIDES = ['front', 'back'];
  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  // p: length, width, margin (from each end to where the scales begin and
  // stop), tick (the longest tick), tickWidth, corner, cap (the height of the
  // numbers), nameGap (from a scale's name to the end of the ruler and to
  // the numbers; without it, as up to 0.14.1), title, front and back ({ scale, finest, from: 'left' or
  // 'right', numbers, fractions: 0, 2, 4 or 8, name }), power, feed, passes,
  // edge ('etch', 'cut' or none) with etchPower, etchFeed, cutPower, cutFeed,
  // cutPasses, beam, fill, origin, offsetX, offsetY.
  // titleCap: the title's height (1.2 numbers' without it).
  // font: from the Text core, single line or outline; null with no writing.
  // titleFace: the title's { font, fauxItalic }; without it, the numbers' font.
  function ruler(p, font, titleFace) {
    var L = p.length, W = p.width, margin = p.margin || 0, cap = p.cap, beam = p.beam > 0 ? p.beam : 0.1;
    var sides = SIDES.filter(function(side) { return p[side] && scale(p[side].scale); });
    var title = String(p.title || '').trim();
    var wrong = common(p);
    if (!wrong && !(L >= 10)) wrong = 'Length is at least 10 mm (0.4 in).';
    if (!wrong && !(W >= 3)) wrong = 'Width is at least 3 mm (0.12 in).';
    if (!wrong && !(margin >= 0 && margin * 2 < L)) wrong = 'End Margin is from 0 to less than half the Length.';
    if (!wrong && !(p.tick > 0)) wrong = 'Tick Length is more than 0.';
    if (!wrong && !(p.tickWidth >= 0)) wrong = 'Tick Width is 0 or more.';
    if (!wrong && !(cap >= 0.8)) wrong = 'Number Height is at least 0.8 mm (0.03 in).';
    if (!wrong && p.nameGap != null && !(p.nameGap >= 0)) wrong = 'Scale Name Spacing is 0 or more.';
    var titleCap = p.titleCap != null ? p.titleCap : cap * 1.2;
    if (!wrong && title && !(titleCap >= 0.8)) wrong = 'Title Height is at least 0.8 mm (0.03 in).';
    if (!wrong && !sides.length && !title) wrong = 'Choose a Scale for an edge.';
    if (wrong) throw new Error(wrong);

    var edge = edgeOf(p), missing = [], write = writerOf(font, missing);
    var writeTitle = titleFace ? writerOf(titleFace.font, missing, titleFace.fauxItalic) : write;
    // A wide tick is lines side by side, a beam apart, drawn in one go.
    var strands = p.tickWidth > beam ? Math.ceil(p.tickWidth / beam) : 1;
    var across = strands > 1 ? (p.tickWidth - beam) / (strands - 1) : 0;
    var laid = lay(W, false);
    if (laid.clash) throw tooNarrow(laid.clash);

    // Lays the ruler out at a width w. dry: only where each mark goes, to
    // look for the narrowest width that fits. Each mark is a box, as burned
    // (half a beam round its strokes): marks may touch, never overlap, and
    // the writing stays on the ruler. clash: the first two that overlap.
    function lay(w, dry) {
      var marks = group('Marks', p.power, p.feed, Math.max(1, Math.min(99, Math.floor(Number(p.passes) || 1))));
      var put = dry ? null : placer(marks, p), boxes = [], half = beam / 2;
      var notes = [], about = [], ticked = 0, inner = { front: 0, back: 0 };
      // what: which mark it is; the ticks, numbers and fractions of an edge are one.
      var place = function(label, x, y, what, side) {
        if (put) put(label, x, y);
        boxes.push({ x0: x - half, x1: x + label.w + half, y0: y + label.y0 - half, y1: y + label.y1 + half, what: what, writing: what !== side });
        if (side) inner[side] = Math.max(inner[side], side === 'front' ? y + label.y1 : w - y - label.y0);
      };
      sides.forEach(function(side) {
        var e = p[side], s = scale(e.scale), span = L - 2 * margin;
        var at = finestOf(s, e.finest), fine = s.steps[at], gap = fine * s.unit, n = Math.floor(span / gap + 1e-6);
        if (n * strands > MOST_TICKS) throw new Error('That is too many ticks: choose a coarser Smallest Division, or a shorter Length.');
        var units = n * fine;
        var every = everyOf(s, fine, function(step) {
          var last = Math.floor(units / step + 1e-6) * step;
          return Math.max(write(s.says(last), cap).w, write(s.says(step), cap).w) + cap * 0.6;
        });
        var m0 = Math.round(every / fine);
        var ladder = s.steps.filter(function(step) { return step < every * (1 - 1e-9) && step > fine * (1 - 1e-9); }).map(function(step) { return Math.round(step / fine); });
        var up = side === 'front' ? 1 : -1, base = side === 'front' ? 0 : w;
        var dir = e.from === 'right' ? -1 : 1, zero = dir > 0 ? margin : L - margin;
        var tall = function(k) {
          if (k % m0 === 0) return p.tick;
          for (var i = 0; i < ladder.length; i++) if (k % ladder[i] === 0) return p.tick * (1 - 0.55 * (i + 1) / ladder.length);
          return p.tick * 0.45;
        };
        var ticks = [], numbers = [];
        for (var k = 0; k <= n; k++) {
          var x = zero + dir * k * gap;
          // Not on the edge that is burned itself.
          if (!(edge && (x < 0.02 || x > L - 0.02))) ticks.push({ x: x, h: tall(k) });
          if (e.numbers !== false && k % m0 === 0) numbers.push({ x: x, str: s.says(k * fine) });
        }
        // From the left, whichever end it counts from, up one and down the next.
        ticks.sort(function(a, b) { return a.x - b.x; });
        if (side === 'back') ticks.reverse();
        var thick = (strands - 1) * across / 2 + half;
        ticks.forEach(function(t, i) {
          boxes.push({ x0: t.x - thick, x1: t.x + thick, y0: Math.min(base, base + up * t.h) - half, y1: Math.max(base, base + up * t.h) + half, what: side });
          if (dry) return;
          var path = [];
          for (var j = 0; j < strands; j++) {
            var x = t.x + (j - (strands - 1) / 2) * across, foot = { x: x, y: base }, head = { x: x, y: base + up * t.h };
            if ((i + j) % 2) path.push(head, foot); else path.push(foot, head);
          }
          marks.lines.push(path);
        });
        ticked += ticks.length;
        inner[side] = p.tick;

        var room = p.tick;
        if (e.numbers !== false) {
          var y = side === 'front' ? p.tick + cap * 0.4 : w - p.tick - cap * 1.4;
          numbers.forEach(function(nb) {
            var label = write(nb.str, cap), x = nb.x - label.w / 2;
            if (x < 0.3 || x + label.w > L - 0.3) return;   // no room at the end
            place(label, x, y, side, side);
          });
          room += cap * 1.4;
        }
        // 1/2, 1/4, 3/8: each under its own tick, as small as its room.
        var den = s.fractions ? Number(e.fractions) || 0 : 0;
        if (den >= 2 && whole(1 / den, fine)) {
          var per = Math.round(1 / den / fine), inch = Math.round(1 / fine);
          var small = Math.min(cap * 0.6, s.unit / den * 0.85 / (write(den === 2 ? '1/2' : den === 4 ? '3/4' : '7/8', 10).w / 10));
          if (small < 0.8) notes.push('the fractions are too small to burn at this size');
          else {
            for (var f = per; f <= n; f += per) {
              if (f % inch === 0) continue;
              var top = (f / per) % den, d = gcd(top, den), mark = write(top / d + '/' + den / d, small);
              var fx = zero + dir * f * gap - mark.w / 2, fy = tall(f) + small * 0.35;
              if (fx < 0.3 || fx + mark.w > L - 0.3) continue;
              place(mark, fx, side === 'front' ? fy : w - fy - small, side, side);
            }
          }
        } else if (den >= 2) notes.push('the fractions need a Smallest Division of 1/' + den + ' in or finer');
        if (e.name) {
          // Scale Name Spacing from the end of the ruler, and from the furthest in of
          // the ticks and numbers to the nearest of the name, as burned.
          var spaced = p.nameGap != null, endGap = spaced ? Math.max(p.nameGap, 0.3) : 0.5;
          var name = write(s.title, cap * 0.8), nx = dir > 0 ? Math.max(zero, endGap) : Math.min(zero, L - endGap) - name.w;
          // (A beam more: the strokes' centres are half a beam inside what is burned.)
          var from = spaced ? inner[side] + p.nameGap + beam : room + cap * 0.3 + (side === 'front' ? name.y0 : cap * 0.8 - name.y1);
          place(name, nx, side === 'front' ? from - name.y0 : w - from - name.y1, side + ' name');
        }
        about.push((side === 'front' ? 'Front' : 'Back') + ' edge: ' + s.name + ', to ' + s.names[at] + ', from the ' + (dir > 0 ? 'left' : 'right'));
      });
      // The title: in the middle of the room between the edges' ticks and numbers.
      if (title) {
        var heading = writeTitle(title, titleCap), mid = (inner.front + w - inner.back) / 2;
        place(heading, (L - heading.w) / 2, mid - (heading.y0 + heading.y1) / 2, 'title');
      }
      return { marks: marks, notes: notes, about: about, ticked: ticked, clash: clashOf(boxes, w) };
    }
    // The first two marks that overlap, or writing off the ruler.
    function clashOf(boxes, w) {
      var eps = 1e-6;
      for (var i = 0; i < boxes.length; i++) {
        var b = boxes[i];
        if (b.writing && (b.y0 + beam / 2 < -eps || b.y1 - beam / 2 > w + eps)) return [b.what, 'edge'];
      }
      var order = boxes.slice().sort(function(a, b) { return a.x0 - b.x0; }), open = [];
      for (var j = 0; j < order.length; j++) {
        var c = order[j];
        open = open.filter(function(a) { return a.x1 > c.x0 + eps; });
        for (var k = 0; k < open.length; k++) {
          var a = open[k];
          if (a.what !== c.what && a.y0 < c.y1 - eps && c.y0 < a.y1 - eps) return [a.what, c.what];
        }
        open.push(c);
      }
      return null;
    }
    // Says what would overlap, and the narrowest Width at which it all fits.
    function tooNarrow(clash) {
      var lo = W, hi = Math.max(W * 1.25, W + 1);
      while (lay(hi, true).clash && hi < 5000) { lo = hi; hi = hi * 1.5 + 1; }
      var fits = hi < 5000 || !lay(hi, true).clash;
      if (fits) {
        for (var i = 0; i < 40 && hi - lo > 0.0005; i++) { var mid = (lo + hi) / 2; if (lay(mid, true).clash) lo = mid; else hi = mid; }
      }
      var says = function(what) {
        return what === 'title' ? 'the title' : what === 'edge' ? 'the edge of the ruler' : /name$/.test(what) ? 'the ' + what.split(' ')[0] + ' scale name'
          : 'the ' + what + ' ticks and numbers';
      };
      var named = clash.some(function(what) { return /name$/.test(what); }), titled = clash.indexOf('title') >= 0;
      var smaller = (named ? ['Scale Name Spacing'] : []).concat(titled ? ['Title Height'] : [], ['Tick Length', 'Number Height']);
      var err = new Error('The Width is too small: ' + says(clash[0]) + ' would overlap ' + says(clash[1]) + '.' +
        (fits ? ' It all fits at ' + (Math.ceil(hi * 10 - 1e-6) / 10).toFixed(1) + ' mm (' + (Math.ceil(hi / IN * 100 - 1e-6) / 100).toFixed(2) + ' in): make it that wide, or' : ' Make' ) +
        ' the ' + smaller.slice(0, -1).join(', ') + ' or ' + smaller[smaller.length - 1] + ' smaller.');
      // fields: the ones to change.
      err.fields = ['Width'].concat(smaller.slice(0, smaller.length - 2));
      return err;
    }
    var marks = laid.marks, notes = laid.notes, about = laid.about, ticked = laid.ticked;
    if (edge) edge.path = boxPath(0, 0, L, W, p.corner);
    if (missing.length) notes.push('the font has no ' + missing.join(' '));
    return finish({ kind: 'ruler', groups: [marks], edge: edge, about: about, notes: notes, ticks: ticked }, { x0: 0, y0: 0, x1: L, y1: W }, p);
  }

  // --------------------------------- Grid ---------------------------------
  var GRIDS = ['single', 'double', 'iso', 'dots'];
  // Graph papers as they are sold: spacing (mm), and how many squares to the
  // heavier line (the inch, or the centimetre).
  var PAPERS = [
    { id: '4', name: '4 per inch', spacing: IN / 4, every: 4 },
    { id: '5', name: '5 per inch', spacing: IN / 5, every: 5 },
    { id: '8', name: '8 per inch', spacing: IN / 8, every: 8 },
    { id: '10', name: '10 per inch', spacing: IN / 10, every: 10 },
    { id: 'mm1', name: 'Metric 1 mm', spacing: 1, every: 10, type: 'double' },
    { id: 'mm5', name: 'Metric 5 mm', spacing: 5, every: 2, type: 'double' }
  ];
  var PER = { in: IN, mm: 1, cm: 10 };
  // p: type ('single', 'double', 'iso' or 'dots'), width, height, spacing,
  // every (squares to the heavier line, and to a number), majorPower, dot
  // (the length of a dot's dash), numbers ('count', 'in', 'mm', 'cm' or
  // none), sides ('two': front and left, or 'four'), cap, margin (to the
  // edge), and power, feed, passes, edge and the rest as ruler().
  function grid(p, font) {
    var type = GRIDS.indexOf(p.type) >= 0 ? p.type : 'single', s = p.spacing, double = type === 'double';
    var every = Math.floor(Number(p.every) || 0), numbered = type !== 'iso' && (p.numbers === 'count' || PER[p.numbers] > 0);
    var wrong = common(p);
    if (!wrong && !(s >= 0.5)) wrong = 'Spacing is at least 0.5 mm (0.02 in).';
    if (!wrong && !(p.width >= s && p.height >= s)) wrong = 'Width and Height are at least the Spacing.';
    if (!wrong && (double || numbered) && !(every >= 1 && every <= 100)) wrong = (double ? 'Heavier Every' : 'Number Every') + ' is a whole number from 1 to 100.';
    if (!wrong && double && !(p.majorPower >= 1)) wrong = 'Heavier Power is 1 or more.';
    if (!wrong && type === 'dots' && !(p.dot > 0 && p.dot < s)) wrong = 'Dot Size is more than 0 and less than the Spacing.';
    if (!wrong && numbered && !(p.cap >= 0.8)) wrong = 'Number Height is at least 0.8 mm (0.03 in).';
    if (!wrong && edgeOf(p) && !(p.margin >= 0)) wrong = 'Margin is 0 or more.';
    if (wrong) throw new Error(wrong);

    // An isometric grid's upright lines are closer than its sides are long.
    var dx = type === 'iso' ? s * Math.sqrt(3) / 2 : s;
    var cols = Math.floor(p.width / dx + 1e-6), rows = Math.floor(p.height / s + 1e-6), W = cols * dx, H = rows * s;
    if (type === 'dots' ? (cols + 1) * (rows + 1) > MOST_DOTS : cols + rows > MOST_LINES) throw new Error('That is too many ' + (type === 'dots' ? 'dots' : 'lines') + ': use a wider Spacing or a smaller grid.');
    var passes = Math.max(1, Math.min(99, Math.floor(Number(p.passes) || 1)));
    var light = group(double ? 'Lines' : type === 'dots' ? 'Dots' : 'Lines', p.power, p.feed, passes);
    var heavy = group('Heavier lines', p.majorPower, p.feed, passes);
    heavy.heavy = true;
    var major = function(i) { return double && i % every === 0; };
    // There and back: each line starts where the one before it ended.
    var there = function(g, a, b) { g.lines.push(g.lines.length % 2 ? [b, a] : [a, b]); };
    var i, j;
    if (type === 'dots') {
      for (j = 0; j <= rows; j++) {
        for (var c = 0; c <= cols; c++) {
          i = j % 2 ? cols - c : c;
          var dash = [{ x: i * s - p.dot / 2, y: j * s }, { x: i * s + p.dot / 2, y: j * s }];
          light.lines.push(j % 2 ? dash.reverse() : dash);
        }
      }
    } else {
      for (i = 0; i <= cols; i++) there(major(i) ? heavy : light, { x: i * dx, y: 0 }, { x: i * dx, y: H });
      if (type === 'iso') {
        // The two slopes of 30 degrees, each cut to the grid.
        var t = 1 / Math.sqrt(3), lo = -Math.ceil(W * t / s), hi = rows + Math.ceil(W * t / s);
        [1, -1].forEach(function(way) {
          for (var k = lo; k <= hi; k++) {
            var y0 = k * s, y1 = y0 + way * W * t, a = { x: 0, y: y0 }, b = { x: W, y: y1 };
            var cut = function(q, o) {   // q, moved along the line onto the grid's front or back
              if (q.y < 0) return { x: q.x + (0 - q.y) / (o.y - q.y) * (o.x - q.x), y: 0 };
              if (q.y > H) return { x: q.x + (H - q.y) / (o.y - q.y) * (o.x - q.x), y: H };
              return q;
            };
            if (Math.max(y0, y1) < -1e-9 || Math.min(y0, y1) > H + 1e-9) continue;
            var from = cut(a, b), to = cut(b, a);
            if (Math.hypot(to.x - from.x, to.y - from.y) > 1e-6) there(light, from, to);
          }
        });
      } else {
        for (j = 0; j <= rows; j++) there(major(j) ? heavy : light, { x: 0, y: j * s }, { x: W, y: j * s });
      }
    }

    var box = { x0: 0, y0: 0, x1: W, y1: H }, missing = [], notes = [];
    var numbers = group('Numbers', double ? p.majorPower : p.power, p.feed, passes);
    if (numbered) {
      var write = writerOf(font, missing), put = placer(numbers, p), cap = p.cap, off = cap * 0.5;
      var says = function(n) { return p.numbers === 'count' ? String(n) : trim(n * s / PER[p.numbers]); };
      // Every so many lines, and further apart again where they would touch.
      var thin = function(count, room, size) {
        for (var m = 1; m < 1000; m = m * (String(m)[0] === '2' ? 2.5 : 2)) {
          var step = every * m, widest = 0;
          for (var n = 0; n <= count; n += step) widest = Math.max(widest, size(write(says(n), cap)));
          if (widest <= step * room * 0.85) return step;
        }
        return count + 1;
      };
      var stepX = thin(cols, dx, function(l) { return l.w + cap * 0.4; }), stepY = thin(rows, s, function() { return cap * 1.5; });
      var four = p.sides === 'four', wide = 0;
      for (i = 0; i <= cols; i += stepX) {
        var lx = write(says(i), cap);
        put(lx, i * dx - lx.w / 2, -off - cap);
        if (four) put(lx, i * dx - lx.w / 2, H + off);
      }
      for (j = 0; j <= rows; j += stepY) {
        var ly = write(says(j), cap);
        if (ly.w > wide) wide = ly.w;
        put(ly, -off - ly.w, j * s - cap / 2);
        if (four) put(ly, W + off, j * s - cap / 2);
      }
      box = { x0: -off - wide, y0: -off - cap, x1: four ? W + off + wide : W, y1: four ? H + off + cap : H };
      // Room for the half of an end number that hangs over.
      var over = Math.max(write(says(0), cap).w, write(says(Math.floor(cols / stepX) * stepX), cap).w) / 2;
      box.x1 = Math.max(box.x1, W + over);
      box.y1 = Math.max(box.y1, H + cap / 2);
    }
    var edge = edgeOf(p);
    if (edge) {
      var m = p.margin || 0;
      box = { x0: box.x0 - m, y0: box.y0 - m, x1: box.x1 + m, y1: box.y1 + m };
      edge.path = boxPath(box.x0, box.y0, box.x1, box.y1, 0);
    }
    if (missing.length) notes.push('the font has no ' + missing.join(' '));
    var names = { single: 'Square grid', double: 'Square grid, every ' + every + ' heavier', iso: 'Isometric grid', dots: 'Dot grid' };
    return finish({ kind: 'grid', groups: [light, heavy, numbers], edge: edge, notes: notes, cols: cols, rows: rows, gridWidth: W, gridHeight: H,
      about: [names[type] + ', ' + trim(s) + ' mm apart, ' + cols + ' by ' + rows] }, box, p);
  }

  // ----------------------------- The program -----------------------------
  // Seconds its program takes. fill: the Fill settings. machine: as
  // text.programSeconds.
  function runSeconds(job, fill, machine) {
    return text.programSeconds(gcode(job, { imperial: false, beam: 0.1, fill: fill }), machine);
  }

  // job: from ruler() or grid(). s: imperial, beam (mm), fill (the Fill
  // settings), mistM7, floodM8, liftLine.
  function gcode(job, s) {
    var k = s.imperial ? 1 / 25.4 : 1, dp = s.imperial ? 4 : 3, unit = s.imperial ? 'inch' : 'mm';
    var num = function(v) { var t = (v * k).toFixed(dp); return /^-0\.0+$/.test(t) ? t.slice(1) : t; };
    var feedOf = function(mm) { return parseFloat((mm * k).toFixed(dp)); };
    var times = function(n) { return n + ' pass' + (n === 1 ? '' : 'es'); };
    var comment = text.comment, fill = text.fillSettings(s.fill), edge = job.edge;
    var out = [comment('QuickLaser: ' + (job.kind === 'grid' ? 'Grid' : 'Ruler'))];
    job.about.forEach(function(line) { out.push(comment(line)); });
    out.push(comment('Size: ' + num(job.box.x1 - job.box.x0) + ' x ' + num(job.box.y1 - job.box.y0) + unit));
    if (job.groups.some(function(g) { return g.fill.length; })) out.push(comment('Fill: ' + text.fillWords(fill)));
    out.push(comment('Beam Width: ' + num(s.beam) + unit));
    job.groups.forEach(function(g) { out.push(comment(g.name + ': S' + g.power + ' at F' + feedOf(g.feed) + ', ' + times(g.passes))); });
    if (edge) out.push(comment('Edge: ' + (edge.kind === 'cut' ? 'cut out' : 'etched') + ', S' + edge.power + ' at F' + feedOf(edge.feed) + ', ' + times(edge.passes)));
    out.push(comment('Laser: needs grblHAL laser mode ($32=1), so rapids keep the beam off'));
    out.push(comment('Laser: Z is never moved, so focus it before Run'));
    out.push('', (s.imperial ? 'G20 ; Imperial' : 'G21 ; Metric') + ' units', 'G17 ; XY plane selection',
      'G90 ; Absolute positioning', 'G94 ; Feed rate per minute', '');
    if (s.mistM7) out.push('M7 ; Mist coolant on');
    if (s.floodM8) out.push('M8 ; Flood coolant on');
    job.groups.forEach(function(g) {
      var shift = g.fill.length ? text.scanOffsetFor(fill.scanOffset, g.feed) : 0, over = text.overscanMm(fill, g.feed);
      out.push(comment(g.name));
      if (shift) out.push(comment(text.scanWords(shift, s.imperial)));
      // The power follows the speed, so starts and ends don't burn deeper.
      out.push('M4 S' + g.power + ' ; Laser on, power follows speed');
      var through = text.writer(out, num, feedOf(g.feed), g.power);
      for (var pass = 1; pass <= g.passes; pass++) {
        if (g.passes > 1) out.push(comment('Pass ' + pass + ' of ' + g.passes));
        g.fill.forEach(function(sweep) { var run = text.sweepRun(sweep, over, shift, true); through(run.from, run.moves); });
        g.lines.forEach(function(path) { through(path[0], path.slice(1)); });
      }
    });
    // The edge last: what is cut out may move.
    if (edge) {
      out.push(comment(edge.kind === 'cut' ? 'Cut it out' : 'Etch the edge'));
      out.push(edge.kind === 'cut' ? 'M3 S' + edge.power + ' ; Laser on, constant power, as for cutting' : 'M4 S' + edge.power + ' ; Laser on, power follows speed');
      var round = text.writer(out, num, feedOf(edge.feed), edge.power);
      for (var again = 0; again < edge.passes; again++) round(edge.path[0], edge.path.slice(1));
    }
    out.push('M5 ; Laser off');
    if (s.mistM7 || s.floodM8) out.push('M9 ; Coolant off');
    if (s.liftLine) out.push(s.liftLine);
    out.push('M30 ; Program end');
    return out.join('\n') + '\n';
  }

  return { SCALES: SCALES, PAPERS: PAPERS, GRIDS: GRIDS, scale: scale, finestOf: finestOf, everyOf: everyOf, boxPath: boxPath,
    ruler: ruler, grid: grid, gcode: gcode, runSeconds: runSeconds };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeQuickLaserRuler;
