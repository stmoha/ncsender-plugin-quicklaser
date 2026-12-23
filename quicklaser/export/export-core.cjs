// QuickLaser's export: what a tab draws, as a LightBurn project (.lbrn2) or
// an SVG, to go on working on it elsewhere. The outlines are written, not the
// program: no fill lines, no overscan, no half a beam of offset. A LightBurn
// project has a layer for each power and speed, with the settings it would be
// burned with here; an SVG has a colour for each. No DOM here, so the tests
// run it as it is; build.cjs puts it into the dialog.
function makeQuickLaserExport(text) {
  'use strict';

  // LightBurn's own layer colours, C00 to C29: an SVG in these is sorted onto
  // the same layers when LightBurn opens it.
  var PALETTE = ['#000000', '#0000ff', '#ff0000', '#00e000', '#d0d000', '#ff8000', '#00e0e0', '#ff00ff', '#b4b4b4', '#0000a0',
    '#a00000', '#00a000', '#a0a000', '#c08000', '#00a0ff', '#a000a0', '#808080', '#7d87b9', '#bb7784', '#4a6fe3',
    '#d33f6a', '#8cd78c', '#f0b98d', '#f6c4e1', '#fa9ed4', '#500a78', '#b45a00', '#004754', '#86fa88', '#ffdb66'];

  // ------------------------------- Paths -------------------------------
  // A path: { closed, points: [{ x, y, out, in }] } in mm, Y away from you.
  // out and in are a point's curve handles (to the next point, and from the
  // one before); without them the line between two points is straight. A
  // closed path doesn't say its first point again.
  var same = function(a, b) { return Math.abs(a.x - b.x) < 1e-4 && Math.abs(a.y - b.y) < 1e-4; };
  function finish(points) {
    var a = points[0], z = points[points.length - 1], closed = points.length > 2 && same(a, z);
    if (closed) { if (z.in) a.in = z.in; points.pop(); }
    return points.length > 1 ? { closed: closed, points: points } : null;
  }
  // From a list of points; closed: joined up, or left to its ends meeting.
  function line(points, closed) {
    var out = [];
    points.forEach(function(p) { if (!out.length || !same(out[out.length - 1], p)) out.push({ x: p.x, y: p.y }); });
    var path = finish(out);
    if (path && closed && path.points.length > 2) path.closed = true;
    return path;
  }
  var lines = function(all, closed) { return all.map(function(p) { return line(p, closed); }).filter(Boolean); };

  // Without the points in the middle of a straight side, where a cut starts.
  function tidy(path) {
    var p = path.points;
    for (var i = p.length - 1; i >= 0 && p.length > (path.closed ? 3 : 2); i--) {
      if (!path.closed && (i === 0 || i === p.length - 1)) continue;
      var a = p[(i + p.length - 1) % p.length], q = p[i], b = p[(i + 1) % p.length];
      if (a.out || q.in || q.out || b.in) continue;
      var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy), along = (q.x - a.x) * dx + (q.y - a.y) * dy;
      if (len > 0 && along > 0 && along < len * len && Math.abs((q.x - a.x) * dy - (q.y - a.y) * dx) / len < 0.003) p.splice(i, 1);
    }
    return path;
  }

  // The paths a program's G1-G3 moves draw, arcs as curves. mm: per unit.
  function fromProgram(program, mm) {
    var out = [], now = null, x = 0, y = 0;
    var end = function() { var p = now && finish(now); if (p) out.push(tidy(p)); now = null; };
    String(program).split('\n').forEach(function(raw) {
      var move = /^G0?([0-3])(?![0-9.])(.*)$/.exec(raw.replace(/\([^)]*\)/g, '').replace(/;.*$/, '').trim());
      if (!move) return;
      var g = +move[1], word = function(letter, other) {
        var m = new RegExp(letter + '\\s*(-?\\d*\\.?\\d+)').exec(move[2]);
        return m ? +m[1] : other;
      };
      var nx = word('X', x), ny = word('Y', y);
      if (g === 0) { if (nx !== x || ny !== y) end(); x = nx; y = ny; return; }
      if (!now) now = [{ x: x * mm, y: y * mm }];
      var cx = x + word('I', 0), cy = y + word('J', 0), r = Math.hypot(x - cx, y - cy);
      // An arc of no size is a corner turned by a beam of no width.
      if (g > 1 && r * mm > 0.002) {
        var from = Math.atan2(y - cy, x - cx), turn = Math.atan2(ny - cy, nx - cx) - from;
        if (g === 3) { if (turn <= 1e-6) turn += 2 * Math.PI; }
        else if (turn >= -1e-6) turn -= 2 * Math.PI;
        // A curve for each quarter turn or less: within 0.03% of the radius.
        var n = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 2) - 1e-6)), step = turn / n, k = 4 / 3 * Math.tan(step / 4) * r;
        for (var i = 1; i <= n; i++) {
          var a = from + step * (i - 1), b = from + step * i, was = now[now.length - 1];
          var to = i === n ? { x: nx * mm, y: ny * mm } : { x: (cx + r * Math.cos(b)) * mm, y: (cy + r * Math.sin(b)) * mm };
          was.out = { x: was.x - k * Math.sin(a) * mm, y: was.y + k * Math.cos(a) * mm };
          to.in = { x: to.x + k * Math.sin(b) * mm, y: to.y - k * Math.cos(b) * mm };
          now.push(to);
        }
      } else if (!same(now[now.length - 1], { x: nx * mm, y: ny * mm })) now.push({ x: nx * mm, y: ny * mm });
      x = nx; y = ny;
    });
    end();
    return out;
  }

  function bounds(paths) {
    var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    var add = function(p) { b.x0 = Math.min(b.x0, p.x); b.y0 = Math.min(b.y0, p.y); b.x1 = Math.max(b.x1, p.x); b.y1 = Math.max(b.y1, p.y); };
    paths.forEach(function(path) {
      pieces(path).forEach(function(s) {
        add(s.a); add(s.b);
        if (s.c) for (var i = 1; i < 32; i++) {
          var t = i / 32, u = 1 - t, at = function(k) { return u * u * u * s.a[k] + 3 * u * u * t * s.c[k] + 3 * u * t * t * s.d[k] + t * t * t * s.b[k]; };
          add({ x: at('x'), y: at('y') });
        }
      });
    });
    return b;
  }
  // The pieces of a path: { a, b } straight, { a, c, d, b } curved.
  function pieces(path) {
    var p = path.points, out = [];
    for (var i = 0; i < p.length - (path.closed ? 0 : 1); i++) {
      var a = p[i], b = p[(i + 1) % p.length];
      out.push(a.out && b.in ? { a: a, c: a.out, d: b.in, b: b, i: i, j: (i + 1) % p.length } : { a: a, b: b, i: i, j: (i + 1) % p.length });
    }
    return out;
  }

  // The outlines of a fill. Here everything the outlines cover is filled,
  // but LightBurn leaves whatever is covered twice empty: where two of them
  // overlap (script letters), they become one outline.
  var MOST_EDGES = 20000;
  function filled(contours) {
    contours = contours.filter(function(c) { return c.length > 2; });
    var boxes = contours.map(function(c) { return bounds([{ closed: true, points: c }]); });
    var root = contours.map(function(c, i) { return i; });
    var find = function(i) { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
    var byX = root.slice().sort(function(a, b) { return boxes[a].x0 - boxes[b].x0; });
    byX.forEach(function(i, m) {
      for (var n = m + 1; n < byX.length && boxes[byX[n]].x0 <= boxes[i].x1; n++) {
        var a = boxes[i], b = boxes[byX[n]];
        if (a.y0 <= b.y1 && b.y0 <= a.y1) root[find(byX[n])] = find(i);
      }
    });
    var together = {}, out = [];
    contours.forEach(function(c, i) { var r = find(i); (together[r] = together[r] || []).push(c); });
    Object.keys(together).forEach(function(r) {
      var group = together[r], joined = null;
      if (group.length > 1 && group.reduce(function(n, c) { return n + c.length; }, 0) <= MOST_EDGES) {
        joined = lines(text.unionOutline(group));
        // An outline that didn't close can't be filled: as they were, then.
        if (!joined.length || joined.some(function(p) { return !p.closed; })) joined = null;
      }
      out.push.apply(out, joined || lines(group, true));
    });
    return out;
  }

  // ------------------------------- Files -------------------------------
  // job: { name, fill (the Fill settings), air, layers: [{ name, mode ('fill',
  // 'line' or 'cut'), power (%), feed (mm/min), passes, kerf (mm, outward;
  // optional), paths }] }, in the order burned.
  function layersOf(job) {
    var layers = job.layers.filter(function(l) { return l.paths.length; });
    if (!layers.length) throw new Error('there is nothing to export yet');
    return layers;
  }
  var num = function(v, dp) { return String(parseFloat(v.toFixed(dp == null ? 4 : dp)) || 0); };
  var esc = function(s) {
    return String(s).replace(/[\x00-\x1f]/g, ' ').replace(/[&<>"]/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  };

  function lbrn(job) {
    var layers = layersOf(job), fill = text.fillSettings(job.fill);
    if (layers.length > PALETTE.length) {
      throw new Error('LightBurn has ' + PALETTE.length + ' layers and this needs ' + layers.length + ', one for each power and speed: use fewer, or export an SVG');
    }
    // LightBurn's page starts at 0, 0: what would be off it is moved on.
    var b = bounds([].concat.apply([], layers.map(function(l) { return l.paths; })));
    var mx = b.x0 < -1e-6 ? -b.x0 : 0, my = b.y0 < -1e-6 ? -b.y0 : 0;
    var out = ['<?xml version="1.0" encoding="UTF-8"?>', '<LightBurnProject AppVersion="1.5.00" FormatVersion="1" MaterialHeight="0" MirrorX="False" MirrorY="False">'];
    layers.forEach(function(l, i) {
      var set = function(name, value) { out.push('        <' + name + ' Value="' + esc(value) + '"/>'); };
      out.push('    <CutSetting type="' + (l.mode === 'fill' ? 'Scan' : 'Cut') + '">');
      set('index', i);
      set('name', l.name);
      set('minPower', num(l.power, 1));
      set('maxPower', num(l.power, 1));
      set('speed', num(l.feed / 60));   // mm a second
      if (l.kerf) set('kerf', num(l.kerf));
      if (l.passes > 1) set('numPasses', l.passes);
      set('runBlower', job.air ? 1 : 0);   // on, to LightBurn, unless it is told
      if (l.mode === 'fill') {
        set('scanOpt', fill.grouping === 'shape' ? 'individual' : 'mergeAll');
        set('bidir', fill.bidirectional ? 1 : 0);
        set('crossHatch', fill.crossHatch ? 1 : 0);
        set('overscan', fill.overscanOn ? 1 : 0);
        set('overscanPercent', num(fill.overscan));
        set('interval', num(text.interval(fill)));
        set('angle', num(fill.scanAngle));
      } else if (l.mode === 'cut') set('forceConstantPower', 1);
      set('priority', i);
      out.push('    </CutSetting>');
    });
    var at = function(p) { return num(p.x + mx) + ' ' + num(p.y + my); };
    layers.forEach(function(l, i) {
      var group = l.paths.length > 1, pad = group ? '            ' : '    ';
      if (group) out.push('    <Shape Type="Group" CutIndex="' + i + '">', '        <XForm>1 0 0 1 0 0</XForm>', '        <Children>');
      l.paths.forEach(function(path) {
        out.push(pad + '<Shape Type="Path" CutIndex="' + i + '">', pad + '    <XForm>1 0 0 1 0 0</XForm>',
          pad + '    <VertList>' + path.points.map(function(p) {
            return 'V' + at(p) + (p.out ? 'c0x' + num(p.out.x + mx) + 'c0y' + num(p.out.y + my) : 'c0x1') + (p.in ? 'c1x' + num(p.in.x + mx) + 'c1y' + num(p.in.y + my) : 'c1x1');
          }).join('') + '</VertList>',
          pad + '    <PrimList>' + pieces(path).map(function(s) { return (s.c ? 'B' : 'L') + s.i + ' ' + s.j; }).join('') + '</PrimList>',
          pad + '</Shape>');
      });
      if (group) out.push('        </Children>', '    </Shape>');
    });
    out.push('</LightBurnProject>');
    return out.join('\n') + '\n';
  }

  // A colour for each layer: LightBurn's, then others for as many as there are.
  function colour(i) {
    if (i < PALETTE.length) return PALETTE[i];
    var h = (i * 137.508) % 360, f = function(n) {
      var k = (n + h / 30) % 12, v = 0.45 - 0.4 * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return ('0' + Math.round(v * 255).toString(16)).slice(-2);
    };
    return '#' + f(0) + f(8) + f(4);
  }
  // In mm, at its size, Y down the page.
  function svg(job) {
    var layers = layersOf(job), b = bounds([].concat.apply([], layers.map(function(l) { return l.paths; })));
    var w = num(Math.max(b.x1 - b.x0, 0.1)), h = num(Math.max(b.y1 - b.y0, 0.1));
    var at = function(p) { return num(p.x - b.x0) + ' ' + num(b.y1 - p.y); };
    var d = function(path) {
      return 'M' + at(path.points[0]) + pieces(path).map(function(s) {
        if (s.c) return 'C' + at(s.c) + ' ' + at(s.d) + ' ' + at(s.b);
        return s.j ? 'L' + at(s.b) : '';   // Z draws the last side
      }).join('') + (path.closed ? 'Z' : '');
    };
    var out = ['<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + 'mm" height="' + h + 'mm" viewBox="0 0 ' + w + ' ' + h + '" overflow="visible">',
      '  <title>' + esc(job.name) + '</title>'];
    layers.forEach(function(l, i) {
      // One path for a fill, so that its holes stay open.
      out.push('  <g id="layer-' + (i + 1) + '" ' + (l.mode === 'fill' ? 'fill="' + colour(i) + '" fill-rule="evenodd" stroke="none"' : 'fill="none" stroke="' + colour(i) + '" stroke-width="0.1"') + '>',
        '    <title>' + esc(l.name) + '</title>');
      (l.mode === 'fill' ? [l.paths.map(d).join('')] : l.paths.map(d)).forEach(function(data) { out.push('    <path d="' + data + '"/>'); });
      out.push('  </g>');
    });
    out.push('</svg>');
    return out.join('\n') + '\n';
  }

  // Whether any path lies inside another: then no one Kerf Offset does for
  // all of them, as LightBurn turns it round for what is inside.
  function nested(paths) {
    var all = paths.map(function(p) { return bounds([p]); });
    return all.some(function(a, i) {
      return all.some(function(b, j) { return i !== j && a.x0 >= b.x0 && a.x1 <= b.x1 && a.y0 >= b.y0 && a.y1 <= b.y1; });
    });
  }

  return { PALETTE: PALETTE, line: line, lines: lines, fromProgram: fromProgram, filled: filled, bounds: bounds, nested: nested, lbrn: lbrn, svg: svg };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeQuickLaserExport;
