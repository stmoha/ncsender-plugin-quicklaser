// QuickLaser's Artwork: a drawing from a file, burned as LightBurn burns one.
// Its shapes are sorted into layers by colour (the colour a shape is filled
// with, or of its line when it isn't filled), and each layer is filled,
// followed as a line, cut, or left out, at its own power and speed.
//
// LightBurn goes by the line's colour first. Drawing programs write shapes
// of different colours with one hairline outline (Affinity's do), and those
// would all land on one layer: here a shape is the colour it is seen in.
//
// This reads SVG. A reader for another kind of file has only to give what
// read() gives; the rest is the same for all of them.
//
// No DOM here, so the tests run it as it is; build.cjs puts it into the
// dialog. Lengths are mm with Y up; speeds are mm/min. text: the Text core,
// for its fill.
function makeQuickLaserArt(text) {
  'use strict';
  var TOLERANCE = 0.02;      // mm: how far a straight piece may be from its curve
  var MODES = ['fill', 'line', 'cut', 'off'];
  var MOST_POINTS = 400000;  // more than this is a scan, not a drawing

  // ------------------------------- XML -------------------------------
  var ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
  function unescapeXml(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, function(all, e) {
      if (e.charAt(0) !== '#') return ENTITIES[e] != null ? ENTITIES[e] : all;
      var code = e.charAt(1).toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : '';
    });
  }
  // The elements of a file, as a tree: { name, attrs, children, text }.
  // Names are without their namespace (svg:path is path).
  function parseXml(src) {
    var root = { name: '#root', attrs: {}, children: [], text: '' }, stack = [root];
    var re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!DOCTYPE(?:[^>\[]|\[[\s\S]*?\])*>|<\/([^\s>]+)\s*>|<([^\s\/>!?]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/gi;
    var m, top = function() { return stack[stack.length - 1]; };
    var local = function(n) { return n.replace(/^[^:]*:/, ''); };
    while ((m = re.exec(src))) {
      if (m[1] != null) top().text += m[1];
      else if (m[2]) {
        var name = local(m[2]);
        for (var i = stack.length - 1; i > 0; i--) if (stack[i].name === name) { stack.length = i; break; }
      } else if (m[3]) {
        var node = { name: local(m[3]), attrs: {}, children: [], text: '' };
        var at = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g, a;
        while ((a = at.exec(m[4]))) node.attrs[a[1]] = unescapeXml(a[2] != null ? a[2] : a[3]);
        top().children.push(node);
        if (!m[5]) stack.push(node);
      } else if (m[6]) top().text += unescapeXml(m[6]);
    }
    return root;
  }

  // ------------------------------ Colours ------------------------------
  var NAMED = { black: '000000', white: 'ffffff', red: 'ff0000', lime: '00ff00', green: '008000', blue: '0000ff', yellow: 'ffff00',
    cyan: '00ffff', aqua: '00ffff', magenta: 'ff00ff', fuchsia: 'ff00ff', gray: '808080', grey: '808080', silver: 'c0c0c0',
    maroon: '800000', olive: '808000', navy: '000080', purple: '800080', teal: '008080', orange: 'ffa500', brown: 'a52a2a', pink: 'ffc0cb' };
  // '#rrggbb', or null for none. What can't be read (a gradient, a name not
  // known here) is black: it is still burned.
  function colour(value) {
    var v = String(value == null ? '' : value).trim().toLowerCase();
    if (!v || v === 'none' || v === 'transparent') return null;
    var hex = /^#([0-9a-f]{3,8})$/.exec(v);
    if (hex && (hex[1].length === 3 || hex[1].length === 4)) return '#' + hex[1].slice(0, 3).replace(/./g, '$&$&');
    if (hex && hex[1].length >= 6) return '#' + hex[1].slice(0, 6);
    var rgb = /^rgba?\(([^)]*)\)$/.exec(v);
    if (rgb) {
      var parts = rgb[1].split(/[\s,\/]+/).filter(Boolean).slice(0, 3).map(function(p) {
        var n = /%$/.test(p) ? parseFloat(p) * 255 / 100 : parseFloat(p);
        return Math.max(0, Math.min(255, Math.round(isFinite(n) ? n : 0)));
      });
      if (parts.length === 3) return '#' + parts.map(function(n) { return (n < 16 ? '0' : '') + n.toString(16); }).join('');
    }
    return '#' + (NAMED[v] || '000000');
  }

  // ------------------------------- Styles -------------------------------
  // What decides how a shape is burned. All but display pass down to what
  // is inside.
  var STYLED = ['fill', 'stroke', 'fill-rule', 'display', 'visibility'];
  function declarations(css) {
    var out = {};
    String(css || '').split(';').forEach(function(d) {
      var at = d.indexOf(':');
      if (at > 0) out[d.slice(0, at).trim().toLowerCase()] = d.slice(at + 1).replace(/!important/i, '').trim();
    });
    return out;
  }
  // The rules of the file's <style> sheets, as Illustrator writes its
  // colours: .cls-1{fill:#f00}. Simple selectors only: a tag, a class, an
  // id, or a tag with a class.
  function styleRules(root) {
    var rules = [];
    (function walk(node) {
      if (node.name === 'style') {
        var css = node.text.replace(/\/\*[\s\S]*?\*\//g, ''), re = /([^{}]+)\{([^}]*)\}/g, m;
        while ((m = re.exec(css))) {
          var set = declarations(m[2]);
          m[1].split(',').forEach(function(sel) {
            var s = /^\s*([a-z][\w-]*|\*)?(?:\.([\w-]+))?(?:#([\w-]+))?\s*$/i.exec(sel);
            if (!s || !(s[1] || s[2] || s[3])) return;
            rules.push({ tag: s[1] && s[1] !== '*' ? s[1] : '', cls: s[2] || '', id: s[3] || '', set: set,
              weight: (s[3] ? 100 : 0) + (s[2] ? 10 : 0) + (s[1] && s[1] !== '*' ? 1 : 0) });
          });
        }
      }
      node.children.forEach(walk);
    })(root);
    // The more particular rule wins; of two alike, the later.
    return rules.map(function(r, i) { r.at = i; return r; }).sort(function(a, b) { return a.weight - b.weight || a.at - b.at; });
  }
  function styleOf(node, inherited, rules) {
    var own = {}, classes = (node.attrs['class'] || '').split(/\s+/);
    STYLED.forEach(function(k) { if (node.attrs[k] != null) own[k] = node.attrs[k]; });
    rules.forEach(function(r) {
      if ((r.tag && r.tag !== node.name) || (r.cls && classes.indexOf(r.cls) < 0) || (r.id && r.id !== node.attrs.id)) return;
      STYLED.forEach(function(k) { if (r.set[k] != null) own[k] = r.set[k]; });
    });
    var inline = declarations(node.attrs.style);
    STYLED.forEach(function(k) { if (inline[k] != null) own[k] = inline[k]; });
    var out = {};
    STYLED.forEach(function(k) {
      out[k] = own[k] != null && own[k] !== 'inherit' ? own[k] : k === 'display' ? '' : inherited[k];
    });
    return out;
  }

  // ----------------------------- Transforms -----------------------------
  // [a, b, c, d, e, f]: x' = a x + c y + e, y' = b x + d y + f.
  var SAME = [1, 0, 0, 1, 0, 0];
  // m, after n has been applied.
  function mul(m, n) {
    return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  }
  function numbers(s) { return (String(s || '').match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number); }
  function transformOf(value) {
    var out = SAME, re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi, m;
    while ((m = re.exec(value || ''))) {
      var n = numbers(m[2]), kind = m[1].toLowerCase(), t = SAME, rad = (n[0] || 0) * Math.PI / 180;
      if (kind === 'matrix' && n.length >= 6) t = n.slice(0, 6);
      else if (kind === 'translate') t = [1, 0, 0, 1, n[0] || 0, n[1] || 0];
      else if (kind === 'scale') t = [n[0] == null ? 1 : n[0], 0, 0, n[1] == null ? (n[0] == null ? 1 : n[0]) : n[1], 0, 0];
      else if (kind === 'rotate') {
        t = [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0];
        if (n.length >= 3) t = mul(mul([1, 0, 0, 1, n[1], n[2]], t), [1, 0, 0, 1, -n[1], -n[2]]);
      } else if (kind === 'skewx') t = [1, 0, Math.tan(rad), 1, 0, 0];
      else if (kind === 'skewy') t = [1, Math.tan(rad), 0, 1, 0, 0];
      out = mul(out, t);
    }
    return out;
  }

  // ------------------------------- Lengths -------------------------------
  // A length in px (one user unit), at dpi px to the inch; null when it
  // isn't one that can be measured (none given, or a percentage).
  function px(value, dpi) {
    var m = /^\s*([-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)\s*([a-z%]*)\s*$/i.exec(value == null ? '' : value);
    if (!m) return null;
    var n = parseFloat(m[1]), unit = m[2].toLowerCase();
    var per = { '': 1, px: 1, 'in': dpi, mm: dpi / 25.4, cm: dpi / 2.54, pt: dpi / 72, pc: dpi / 6, q: dpi / 101.6, em: 16, ex: 8 }[unit];
    return per == null ? null : n * per;
  }
  var absolute = function(value) { return /(mm|cm|in|pt|pc|q)\s*$/i.test(value || ''); };

  // -------------------------------- Paths --------------------------------
  // A path's d as lines: [{ points, closed }], in the path's own units,
  // curves as straight pieces within tol of them.
  function flatten(d, tol) {
    var tokens = String(d || '').match(/[MLHVCSQTAZ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
    var out = [], line = null, i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, lastC = null, lastQ = null;
    var more = function() { return i < tokens.length && !/^[a-z]$/i.test(tokens[i]); };
    var num = function() { return more() ? parseFloat(tokens[i++]) : NaN; };
    // An arc's two flags are one digit each, and may be written with
    // nothing between them and the next number: 00.5 is 0, 0 and .5.
    var flag = function() {
      if (!more()) return NaN;
      var t = tokens[i];
      if (t.length > 1 && /^[01]/.test(t)) { tokens[i] = t.slice(1); return +t.charAt(0); }
      i++;
      return parseFloat(t);
    };
    var push = function(px_, py) {
      if (!line) { line = { points: [{ x: x, y: y }], closed: false }; out.push(line); }
      var last = line.points[line.points.length - 1];
      if (Math.abs(last.x - px_) > 1e-9 || Math.abs(last.y - py) > 1e-9) line.points.push({ x: px_, y: py });
    };
    var far = function(px_, py, ax, ay, bx, by) {
      var dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
      return len < 1e-12 ? Math.hypot(px_ - ax, py - ay) : Math.abs((px_ - ax) * dy - (py - ay) * dx) / len;
    };
    var cubic = function(ax, ay, bx, by, cx, cy, dx, dy, depth) {
      if (depth > 14 || (far(bx, by, ax, ay, dx, dy) <= tol && far(cx, cy, ax, ay, dx, dy) <= tol)) { push(dx, dy); return; }
      var abx = (ax + bx) / 2, aby = (ay + by) / 2, bcx = (bx + cx) / 2, bcy = (by + cy) / 2, cdx = (cx + dx) / 2, cdy = (cy + dy) / 2;
      var abcx = (abx + bcx) / 2, abcy = (aby + bcy) / 2, bcdx = (bcx + cdx) / 2, bcdy = (bcy + cdy) / 2, mx = (abcx + bcdx) / 2, my = (abcy + bcdy) / 2;
      cubic(ax, ay, abx, aby, abcx, abcy, mx, my, depth + 1);
      cubic(mx, my, bcdx, bcdy, cdx, cdy, dx, dy, depth + 1);
    };
    // The SVG arc, from its two ends to a centre and angles.
    var arc = function(rx, ry, turn, large, sweep, ex, ey) {
      rx = Math.abs(rx); ry = Math.abs(ry);
      if (!(rx > 0) || !(ry > 0) || (Math.abs(ex - x) < 1e-12 && Math.abs(ey - y) < 1e-12)) { push(ex, ey); return; }
      var phi = turn * Math.PI / 180, cos = Math.cos(phi), sin = Math.sin(phi);
      var hx = (x - ex) / 2, hy = (y - ey) / 2, x1 = cos * hx + sin * hy, y1 = -sin * hx + cos * hy;
      var grow = x1 * x1 / (rx * rx) + y1 * y1 / (ry * ry);
      if (grow > 1) { rx *= Math.sqrt(grow); ry *= Math.sqrt(grow); }
      var top = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1, under = rx * rx * y1 * y1 + ry * ry * x1 * x1;
      var k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, top / under));
      var cx1 = k * rx * y1 / ry, cy1 = -k * ry * x1 / rx;
      var cx = cos * cx1 - sin * cy1 + (x + ex) / 2, cy = sin * cx1 + cos * cy1 + (y + ey) / 2;
      var from = Math.atan2((y1 - cy1) / ry, (x1 - cx1) / rx), to = Math.atan2((-y1 - cy1) / ry, (-x1 - cx1) / rx), span = to - from;
      if (sweep && span < 0) span += 2 * Math.PI;
      if (!sweep && span > 0) span -= 2 * Math.PI;
      var r = Math.max(rx, ry), step = 2 * Math.acos(Math.max(-1, 1 - Math.min(tol, r) / r));
      var n = Math.max(1, Math.min(2000, Math.ceil(Math.abs(span) / (step || 0.01))));
      for (var s = 1; s < n; s++) {
        var a = from + span * s / n, px_ = rx * Math.cos(a), py = ry * Math.sin(a);
        push(cos * px_ - sin * py + cx, sin * px_ + cos * py + cy);
      }
      push(ex, ey);
    };
    while (i < tokens.length) {
      if (/^[a-z]$/i.test(tokens[i])) cmd = tokens[i++];
      else if (!cmd) { i++; continue; }
      var rel = cmd === cmd.toLowerCase(), c = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0, a1, a2, a3, a4, a5, a6, a7;
      if (c === 'Z') {
        if (line) line.closed = true;
        line = null;
        x = sx; y = sy;
        lastC = lastQ = null;
        cmd = '';
        continue;
      }
      if (!more()) { cmd = ''; continue; }
      if (c === 'M') {
        a1 = num(); a2 = num();
        if (!isFinite(a2)) break;
        x = sx = ox + a1; y = sy = oy + a2;
        line = null;
        cmd = rel ? 'l' : 'L';
        lastC = lastQ = null;
        continue;
      }
      var cQ = null, cC = null;
      if (c === 'L') { a1 = num(); a2 = num(); if (!isFinite(a2)) break; push(ox + a1, oy + a2); x = ox + a1; y = oy + a2; }
      else if (c === 'H') { a1 = num(); push(ox + a1, y); x = ox + a1; }
      else if (c === 'V') { a1 = num(); push(x, oy + a1); y = oy + a1; }
      else if (c === 'C' || c === 'S') {
        if (c === 'C') { a1 = ox + num(); a2 = oy + num(); }
        else { a1 = lastC ? 2 * x - lastC.x : x; a2 = lastC ? 2 * y - lastC.y : y; }
        a3 = ox + num(); a4 = oy + num(); a5 = ox + num(); a6 = oy + num();
        if (!isFinite(a6)) break;
        push(x, y);
        cubic(x, y, a1, a2, a3, a4, a5, a6, 0);
        cC = { x: a3, y: a4 };
        x = a5; y = a6;
      } else if (c === 'Q' || c === 'T') {
        if (c === 'Q') { a1 = ox + num(); a2 = oy + num(); }
        else { a1 = lastQ ? 2 * x - lastQ.x : x; a2 = lastQ ? 2 * y - lastQ.y : y; }
        a3 = ox + num(); a4 = oy + num();
        if (!isFinite(a4)) break;
        push(x, y);
        cubic(x, y, x + (a1 - x) * 2 / 3, y + (a2 - y) * 2 / 3, a3 + (a1 - a3) * 2 / 3, a4 + (a2 - a4) * 2 / 3, a3, a4, 0);
        cQ = { x: a1, y: a2 };
        x = a3; y = a4;
      } else if (c === 'A') {
        a1 = num(); a2 = num(); a3 = num(); a4 = flag(); a5 = flag(); a6 = ox + num(); a7 = oy + num();
        if (!isFinite(a7)) break;
        push(x, y);
        arc(a1, a2, a3, !!a4, !!a5, a6, a7);
        x = a6; y = a7;
      } else { i++; continue; }
      lastC = cC; lastQ = cQ;
    }
    return out.filter(function(l) { return l.points.length > 1; });
  }

  // A shape element as a path's d.
  function shapePath(node) {
    var a = node.attrs, n = function(k) { var v = parseFloat(a[k]); return isFinite(v) ? v : 0; };
    if (node.name === 'path') return a.d || '';
    if (node.name === 'rect') {
      var w = n('width'), h = n('height'), x = n('x'), y = n('y');
      if (!(w > 0) || !(h > 0)) return '';
      var rx = a.rx != null ? n('rx') : a.ry != null ? n('ry') : 0, ry = a.ry != null ? n('ry') : rx;
      rx = Math.min(Math.max(rx, 0), w / 2); ry = Math.min(Math.max(ry, 0), h / 2);
      if (!(rx > 0) || !(ry > 0)) return 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + -w + 'Z';
      var r = 'a' + rx + ' ' + ry + ' 0 0 1 ';
      return 'M' + (x + rx) + ' ' + y + 'h' + (w - 2 * rx) + r + rx + ' ' + ry + 'v' + (h - 2 * ry) + r + -rx + ' ' + ry +
        'h' + -(w - 2 * rx) + r + -rx + ' ' + -ry + 'v' + -(h - 2 * ry) + r + rx + ' ' + -ry + 'Z';
    }
    if (node.name === 'circle' || node.name === 'ellipse') {
      var ex = node.name === 'circle' ? n('r') : n('rx'), ey = node.name === 'circle' ? n('r') : n('ry');
      if (!(ex > 0) || !(ey > 0)) return '';
      return 'M' + (n('cx') - ex) + ' ' + n('cy') + 'a' + ex + ' ' + ey + ' 0 1 0 ' + 2 * ex + ' 0a' + ex + ' ' + ey + ' 0 1 0 ' + -2 * ex + ' 0Z';
    }
    if (node.name === 'line') return 'M' + n('x1') + ' ' + n('y1') + 'L' + n('x2') + ' ' + n('y2');
    if (node.name === 'polyline' || node.name === 'polygon') {
      var p = numbers(a.points);
      if (p.length < 4) return '';
      var d = 'M' + p[0] + ' ' + p[1];
      for (var i = 2; i + 1 < p.length; i += 2) d += 'L' + p[i] + ' ' + p[i + 1];
      return d + (node.name === 'polygon' ? 'Z' : '');
    }
    return '';
  }

  // ----------------------------- Geometry -----------------------------
  function area(points) {
    var a = 0;
    for (var i = 0; i < points.length; i++) { var p = points[i], q = points[(i + 1) % points.length]; a += p.x * q.y - q.x * p.y; }
    return a / 2;
  }
  function inside(pt, points) {
    var hit = false;
    for (var i = 0, j = points.length - 1; i < points.length; j = i++) {
      var p = points[i], q = points[j];
      if ((p.y > pt.y) !== (q.y > pt.y) && pt.x < (q.x - p.x) * (pt.y - p.y) / (q.y - p.y) + p.x) hit = !hit;
    }
    return hit;
  }
  function boxOf(paths) {
    var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    paths.forEach(function(path) {
      path.points.forEach(function(p) {
        if (p.x < b.x0) b.x0 = p.x;
        if (p.x > b.x1) b.x1 = p.x;
        if (p.y < b.y0) b.y0 = p.y;
        if (p.y > b.y1) b.y1 = p.y;
      });
    });
    return b;
  }
  // A shape's outlines turned so that the fill (which fills where the
  // outlines wind round a point other than zero times) fills what the
  // drawing shows filled. evenodd: an outline inside an odd number of the
  // shape's others is a hole. Otherwise they keep how they turn against
  // one another, the largest going anticlockwise.
  function wind(paths, evenodd) {
    var rings = paths.filter(function(p) { return p.points.length > 2; });
    if (!rings.length) return;
    var areas = rings.map(function(p) { return area(p.points); });
    if (evenodd) {
      rings.forEach(function(ring, i) {
        var depth = 0;
        rings.forEach(function(other, j) { if (j !== i && inside(ring.points[0], other.points)) depth++; });
        if ((areas[i] > 0) === (depth % 2 === 1)) ring.points.reverse();
      });
      return;
    }
    var most = 0;
    areas.forEach(function(a, i) { if (Math.abs(a) > Math.abs(areas[most])) most = i; });
    if (areas[most] < 0) rings.forEach(function(ring) { ring.points.reverse(); });
  }

  // ------------------------------- Reading -------------------------------
  var SKIPPED = { defs: 1, symbol: 1, clipPath: 1, mask: 1, pattern: 1, marker: 1, linearGradient: 1, radialGradient: 1,
    metadata: 1, title: 1, desc: 1, style: 1, script: 1, filter: 1, foreignObject: 1 };
  var SHAPES = { path: 1, rect: 1, circle: 1, ellipse: 1, line: 1, polyline: 1, polygon: 1 };

  // An SVG file's drawing:
  //   width, height   of what is drawn (mm), its front left at 0, 0
  //   page            { width, height } the file gives itself (mm)
  //   layers          [{ color '#rrggbb', mode (how it is first burned),
  //                      shapes: [{ paths: [{ points, closed }] }] }]
  //   notes           { text, images: how many were left out; dpi }
  // dpi: how many of the file's units make an inch, when it doesn't say.
  function readSvg(src, dpi) {
    var root = parseXml(String(src || '')), svg = null, ids = {};
    (function walk(node) {
      if (node.attrs.id) ids[node.attrs.id] = node;
      if (!svg && node.name === 'svg') svg = node;
      node.children.forEach(walk);
    })(root);
    if (!svg) throw new Error('That is not an SVG file.');
    var a = svg.attrs;
    // Illustrator's units are points, 72 to the inch; everyone else's are 96.
    if (!(dpi > 0)) dpi = /Adobe Illustrator/i.test(src) && !absolute(a.width) ? 72 : 96;
    var vb = numbers(a.viewBox), w = px(a.width, dpi), h = px(a.height, dpi);
    // A size said in real units is the size, whatever the dpi.
    var real = function(v, n) { return absolute(v) ? px(v, 96) * 25.4 / 96 : n * 25.4 / dpi; };
    var view = SAME, pageW, pageH;
    if (vb.length >= 4 && vb[2] > 0 && vb[3] > 0) {
      if (!(w > 0) && !(h > 0)) { w = vb[2]; h = vb[3]; }
      else if (!(w > 0)) w = h * vb[2] / vb[3];
      else if (!(h > 0)) h = w * vb[3] / vb[2];
      pageW = real(a.width, w); pageH = real(a.height, h);
      if (!absolute(a.width) && absolute(a.height)) pageW = pageH * vb[2] / vb[3];
      if (absolute(a.width) && !absolute(a.height)) pageH = pageW * vb[3] / vb[2];
      var kx = pageW / vb[2], ky = pageH / vb[3];
      if (!/none/.test(a.preserveAspectRatio || '')) kx = ky = Math.min(kx, ky);
      view = [kx, 0, 0, ky, -vb[0] * kx, -vb[1] * ky];
    } else {
      pageW = w > 0 ? real(a.width, w) : 0; pageH = h > 0 ? real(a.height, h) : 0;
      // With no viewBox a unit is a px, whatever the size is said in.
      view = [25.4 / dpi, 0, 0, 25.4 / dpi, 0, 0];
    }

    var rules = styleRules(root), shapes = [], notes = { text: 0, images: 0, dpi: dpi }, points = 0;
    var start = { fill: '#000', stroke: 'none', 'fill-rule': 'nonzero', display: '', visibility: 'visible' };
    function walk(node, matrix, inherited, depth) {
      if (SKIPPED[node.name] && !(depth.used && node.name === 'symbol')) return;
      var style = styleOf(node, inherited, rules);
      if (style.display === 'none') return;
      var m = mul(matrix, transformOf(node.attrs.transform));
      if (node.name === 'text') { if (/\S/.test(allText(node))) notes.text++; return; }
      if (node.name === 'image') { notes.images++; return; }
      if (node.name === 'use') {
        var ref = ids[String(node.attrs.href || node.attrs['xlink:href'] || '').replace(/^#/, '')];
        if (!ref || depth.n > 8) return;
        var n = function(k) { var v = parseFloat(node.attrs[k]); return isFinite(v) ? v : 0; };
        walk(ref, mul(m, [1, 0, 0, 1, n('x'), n('y')]), style, { n: depth.n + 1, used: true });
        return;
      }
      if (node.name === 'svg' && node !== svg) {
        var at = function(k) { var v = parseFloat(node.attrs[k]); return isFinite(v) ? v : 0; };
        m = mul(m, [1, 0, 0, 1, at('x'), at('y')]);
      }
      if (SHAPES[node.name]) {
        if (style.visibility === 'hidden' || style.visibility === 'collapse') return;
        var fill = colour(style.fill), stroke = colour(style.stroke);
        if (!fill && !stroke) return;
        var d = shapePath(node);
        if (!d) return;
        // As fine as the tolerance, once at its size in mm.
        var scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
        var paths = flatten(d, TOLERANCE / scale).map(function(line) {
          var pts = line.points.map(function(p) { return { x: m[0] * p.x + m[2] * p.y + m[4], y: -(m[1] * p.x + m[3] * p.y + m[5]) }; });
          var first = pts[0], last = pts[pts.length - 1];
          if (line.closed && pts.length > 2 && Math.hypot(first.x - last.x, first.y - last.y) < 1e-6) pts.pop();
          return { points: pts, closed: line.closed };
        }).filter(function(p) { return p.points.length > 1; });
        if (!paths.length) return;
        paths.forEach(function(p) { points += p.points.length; });
        if (points > MOST_POINTS) throw new Error('That drawing is too detailed to read here: simplify it first.');
        wind(paths, /evenodd/i.test(style['fill-rule']));
        // The colour it is seen in: its fill, or its line when it has none.
        // A fill with nothing inside it (a straight line, which is black
        // inside unless the file says otherwise) is not seen.
        if (fill && !paths.some(function(p) { return p.points.length > 2 && Math.abs(area(p.points)) > 1e-9; })) fill = null;
        if (!fill && !stroke) return;
        shapes.push({ color: fill || stroke, filled: !!fill && !stroke, paths: paths });
        return;
      }
      node.children.forEach(function(child) { walk(child, m, style, { n: depth.n, used: false }); });
    }
    walk(svg, view, start, { n: 0, used: false });
    return drawing(shapes, { width: pageW, height: pageH }, notes);
  }
  function allText(node) { return node.text + node.children.map(allText).join(''); }

  // Shapes ({ color, filled, paths }) sorted into layers, with the front
  // left of what is drawn moved to 0, 0.
  function drawing(shapes, page, notes) {
    if (!shapes.length) return { width: 0, height: 0, page: page, layers: [], notes: notes, count: 0 };
    var b = boxOf([].concat.apply([], shapes.map(function(s) { return s.paths; })));
    var layers = [], byColour = {}, count = 0;
    shapes.forEach(function(s) {
      s.paths.forEach(function(path) { path.points.forEach(function(p) { p.x -= b.x0; p.y -= b.y0; }); });
      var layer = byColour[s.color];
      if (!layer) { layer = byColour[s.color] = { color: s.color, mode: 'line', shapes: [], filled: 0 }; layers.push(layer); }
      layer.shapes.push({ paths: s.paths });
      if (s.filled) layer.filled++;
      count += s.paths.length;
    });
    // Filled with no line, in the drawing: filled here.
    layers.forEach(function(l) { l.mode = l.filled * 2 > l.shapes.length ? 'fill' : 'line'; delete l.filled; });
    return { width: b.x1 - b.x0, height: b.y1 - b.y0, page: page, layers: layers, notes: notes, count: count };
  }

  // The kinds of file read here: { ext, name, read(text) }.
  var READERS = [{ ext: 'svg', name: 'SVG', read: function(src) { return readSvg(src); } }];
  function reader(fileName) {
    var ext = (/\.([a-z0-9]+)$/i.exec(fileName || '') || [])[1];
    return READERS.filter(function(r) { return r.ext === String(ext || '').toLowerCase(); })[0] || null;
  }
  function read(src, fileName) {
    var r = reader(fileName) || (/<svg[\s>]/i.test(src) ? READERS[0] : null);
    if (!r) throw new Error('QuickLaser reads ' + READERS.map(function(k) { return k.name; }).join(', ') + ' files.');
    return r.read(src);
  }

  // ------------------------------- Laying out -------------------------------
  // What a layer is given, completed. feed: mm/min; power: the S.
  function layerSettings(given, first) {
    var g = given || {}, passes = Math.floor(Number(g.passes));
    return {
      mode: MODES.indexOf(g.mode) >= 0 ? g.mode : first || 'line',
      power: Number(g.power) > 0 ? Number(g.power) : 0, feed: Number(g.feed) > 0 ? Number(g.feed) : 0,
      passes: passes >= 1 ? Math.min(99, passes) : 1
    };
  }
  function check(art, opts) {
    if (!art || !art.layers.length) return 'Choose a file first.';
    if (!(opts.scale > 0)) return 'Set a Width first.';
    var on = 0, wrong = null;
    art.layers.forEach(function(layer, i) {
      var s = layerSettings((opts.layers || {})[layer.color], layer.mode);
      if (s.mode === 'off') return;
      on++;
      if (!wrong && !(s.power >= 1)) wrong = 'Layer ' + (i + 1) + ' needs a Power.';
      if (!wrong && !(s.feed > 0)) wrong = 'Layer ' + (i + 1) + ' needs a Speed.';
    });
    return wrong || (on ? null : 'Every layer is off.');
  }

  // The order to follow lines in: the nearest next, but never an outline
  // before what is inside it, which would otherwise be cut on a piece that
  // has already dropped. paths: [{ points, closed }]. Open lines may be
  // followed from either end.
  function order(paths, from) {
    var n = paths.length, done = [], out = [], at = from || { x: 0, y: 0 };
    var waiting = paths.map(function() { return 0; }), holders = paths.map(function() { return []; });
    if (n <= 2500) {
      var boxes = paths.map(function(p) { return boxOf([p]); });
      paths.forEach(function(outer, i) {
        if (!outer.closed || outer.points.length < 3) return;
        var b = boxes[i];
        paths.forEach(function(inner, j) {
          var c = boxes[j];
          if (i === j || c.x0 < b.x0 || c.x1 > b.x1 || c.y0 < b.y0 || c.y1 > b.y1 || (c.x0 === b.x0 && c.x1 === b.x1 && c.y0 === b.y0 && c.y1 === b.y1)) return;
          if (!inside(inner.points[0], outer.points)) return;
          waiting[i]++;
          holders[j].push(i);
        });
      });
    }
    for (var k = 0; k < n; k++) {
      var best = -1, bestD = Infinity, flip = false;
      for (var i = 0; i < n; i++) {
        if (done[i] || waiting[i] > 0) continue;
        var p = paths[i].points, a = p[0], z = p[p.length - 1];
        var d = Math.hypot(a.x - at.x, a.y - at.y);
        if (d < bestD) { best = i; bestD = d; flip = false; }
        if (!paths[i].closed) {
          d = Math.hypot(z.x - at.x, z.y - at.y);
          if (d < bestD) { best = i; bestD = d; flip = true; }
        }
      }
      // Two outlines each inside the other can't be: take what is left.
      if (best < 0) { for (var r = 0; r < n; r++) if (!done[r]) { best = r; break; } flip = false; }
      done[best] = true;
      holders[best].forEach(function(h) { waiting[h]--; });
      var pts = flip ? paths[best].points.slice().reverse() : paths[best].points;
      out.push({ points: pts, closed: paths[best].closed });
      at = paths[best].closed ? pts[0] : pts[pts.length - 1];
    }
    return out;
  }

  // The drawing on the machine. opts: scale (1: the file's own size),
  // angle (degrees, anticlockwise), mirror, origin, offsetX, offsetY, beam
  // (mm), fill (the Fill settings), layers ({ '#rrggbb': { mode, power,
  // feed, passes } }). Gives:
  //   box     of everything burned
  //   layers  [{ color, mode, power, feed, passes, fill (sweeps), lines
  //             (each a list of points, a closed one back at its start),
  //             shapes (outlines, for a picture) }], in the order burned:
  //             fills, then lines, then cuts.
  function build(art, opts) {
    var wrong = check(art, opts);
    if (wrong) throw new Error(wrong);
    var settings = text.fillSettings(opts.fill), apart = text.interval(settings), beam = opts.beam > 0 ? opts.beam : 0.1;
    var k = opts.scale, flip = opts.mirror ? -1 : 1, rad = (opts.angle || 0) * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
    var cx = art.width / 2, cy = art.height / 2;
    var turn = function(p) { var x = (p.x - cx) * k * flip, y = (p.y - cy) * k; return { x: x * cos - y * sin, y: x * sin + y * cos }; };
    var active = art.layers.map(function(layer) {
      return { layer: layer, s: layerSettings((opts.layers || {})[layer.color], layer.mode) };
    }).filter(function(l) { return l.s.mode !== 'off'; });
    var turned = active.map(function(l) {
      return l.layer.shapes.map(function(shape) {
        return shape.paths.map(function(path) {
          var pts = path.points.map(turn);
          // Mirrored, an outline turns the other way: put back, for the fill.
          return { points: flip < 0 ? pts.reverse() : pts, closed: path.closed };
        });
      });
    });
    var b = boxOf([].concat.apply([], [].concat.apply([], turned)));
    var w = b.x1 - b.x0, h = b.y1 - b.y0, at = text.originOffset(opts.origin || 'front-left', w, h);
    var mx = at.x + (opts.offsetX || 0) - (b.x0 + b.x1) / 2, my = at.y + (opts.offsetY || 0) - (b.y0 + b.y1) / 2;
    turned.forEach(function(shapes) { shapes.forEach(function(paths) { paths.forEach(function(path) { path.points.forEach(function(p) { p.x += mx; p.y += my; }); }); }); });

    var layers = active.map(function(l, i) {
      var shapes = turned[i], all = [].concat.apply([], shapes), out = {
        color: l.layer.color, mode: l.s.mode, power: l.s.power, feed: l.s.feed, passes: l.s.passes, fill: [], lines: [],
        shapes: all
      };
      if (l.s.mode === 'fill') {
        var rings = function(paths) { return paths.filter(function(p) { return p.points.length > 2; }).map(function(p) { return p.points; }); };
        var groups = settings.grouping === 'shape' ? shapes.map(rings) : [rings(all)];
        groups.forEach(function(group) {
          if (!group.length) return;
          if (h / apart > 40000 || w / apart > 40000) throw new Error('The fill would take too many lines: use fewer Lines per Inch or a smaller size.');
          out.fill.push.apply(out.fill, text.hatch(group, apart, beam / 2, settings));
        });
      } else {
        out.lines = order(all).map(function(path) { return path.closed ? path.points.concat([path.points[0]]) : path.points; });
      }
      return out;
    });
    var rank = { fill: 0, line: 1, cut: 2 };
    layers = layers.map(function(l, i) { return [l, i]; }).sort(function(p, q) { return rank[p[0].mode] - rank[q[0].mode] || p[1] - q[1]; }).map(function(p) { return p[0]; });
    var X = at.x + (opts.offsetX || 0), Y = at.y + (opts.offsetY || 0);
    return { layers: layers, box: { x0: X - w / 2, y0: Y - h / 2, x1: X + w / 2, y1: Y + h / 2 } };
  }

  // Seconds it takes, near enough to say.
  function runSeconds(job, fill) {
    var total = 0, at = null, settings = text.fillSettings(fill);
    job.layers.forEach(function(layer) {
      var cut = 0, travel = 0, over = text.overscanMm(settings, layer.feed);
      layer.fill.map(function(sweep) { var run = text.sweepRun(sweep, over); return [run.from].concat(run.moves); }).concat(layer.lines).forEach(function(path) {
        if (at) travel += Math.hypot(path[0].x - at.x, path[0].y - at.y);
        for (var i = 1; i < path.length; i++) cut += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
        at = path[path.length - 1];
      });
      if (layer.feed > 0) total += (cut / layer.feed + travel / 3000) * 60 * layer.passes;
    });
    return total;
  }

  // ----------------------------- The program -----------------------------
  var SAYS = { fill: 'fill', line: 'line', cut: 'cut' };
  // job: from build(). s: imperial, beam (mm), fill (the Fill settings),
  // name (the file's), mistM7, floodM8, liftLine, powerText (an S as the
  // dialog shows it; optional).
  function gcode(job, s) {
    var k = s.imperial ? 1 / 25.4 : 1, dp = s.imperial ? 4 : 3, unit = s.imperial ? 'inch' : 'mm';
    var num = function(v) { var t = (v * k).toFixed(dp); return /^-0\.0+$/.test(t) ? t.slice(1) : t; };
    var feedOf = function(mm) { return parseFloat((mm * k).toFixed(dp)); };
    var comment = text.comment, fill = text.fillSettings(s.fill);
    var filled = job.layers.some(function(l) { return l.fill.length; });
    var out = [comment('QuickLaser: Artwork')];
    if (s.name) out.push(comment('File: ' + s.name));
    out.push(comment('Size: ' + num(job.box.x1 - job.box.x0) + ' x ' + num(job.box.y1 - job.box.y0) + unit));
    if (filled) out.push(comment('Fill: ' + text.fillWords(fill)));
    out.push(comment('Beam Width: ' + num(s.beam) + unit));
    job.layers.forEach(function(l, i) {
      out.push(comment('Layer ' + (i + 1) + ' ' + l.color + ': ' + SAYS[l.mode] + ', S' + l.power + ' at F' + feedOf(l.feed) + ', ' + l.passes + ' pass' + (l.passes === 1 ? '' : 'es')));
    });
    out.push(comment('Laser: needs grblHAL laser mode ($32=1), so rapids keep the beam off'));
    out.push(comment('Laser: Z is never moved, so focus it before Run'));
    out.push('', (s.imperial ? 'G20 ; Imperial' : 'G21 ; Metric') + ' units', 'G17 ; XY plane selection',
      'G90 ; Absolute positioning', 'G94 ; Feed rate per minute', '');
    if (s.mistM7) out.push('M7 ; Mist coolant on');
    if (s.floodM8) out.push('M8 ; Flood coolant on');
    job.layers.forEach(function(l, i) {
      var feed = feedOf(l.feed), shift = l.fill.length ? text.scanOffsetFor(fill.scanOffset, l.feed) : 0;
      out.push(comment('Layer ' + (i + 1) + ' ' + l.color + ': ' + SAYS[l.mode]));
      if (shift) out.push(comment(text.scanWords(shift, s.imperial)));
      // Fills and lines: the power follows the speed, so starts and corners
      // don't burn deeper. Cuts: full power all the way, to get through.
      out.push(l.mode === 'cut' ? 'M3 S' + l.power + ' ; Laser on, constant power, as for cutting' : 'M4 S' + l.power + ' ; Laser on, power follows speed');
      var through = text.writer(out, num, feed, l.power), over = text.overscanMm(fill, l.feed);
      // A fill is gone over again from the start; a line is followed all
      // its times before the next, so what is inside is through first.
      for (var pass = 1; pass <= (l.fill.length ? l.passes : 0); pass++) {
        if (l.passes > 1) out.push(comment('Pass ' + pass + ' of ' + l.passes));
        l.fill.forEach(function(sweep) { var run = text.sweepRun(sweep, over, shift); through(run.from, run.moves); });
      }
      l.lines.forEach(function(path) {
        for (var again = 0; again < l.passes; again++) through(path[0], path.slice(1));
      });
    });
    out.push('M5 ; Laser off');
    if (s.mistM7 || s.floodM8) out.push('M9 ; Coolant off');
    if (s.liftLine) out.push(s.liftLine);
    out.push('M30 ; Program end');
    return out.join('\n') + '\n';
  }

  return {
    MODES: MODES, READERS: READERS, reader: reader, read: read, readSvg: readSvg, parseXml: parseXml, colour: colour, flatten: flatten,
    transformOf: transformOf, layerSettings: layerSettings, check: check, order: order, build: build, gcode: gcode, runSeconds: runSeconds
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeQuickLaserArt;
