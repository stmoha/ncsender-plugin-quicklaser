// QuickLaser's Text tab: turning formatted text into laser paths and a
// program. No DOM here, so the tests run it as it is; build.cjs puts this
// file into the dialog, and text-tab.js drives it.
//
// Lengths are millimetres with Y up, as on the machine, until gcode() writes
// them in the program's units.
function makeQuickLaserText() {
  'use strict';

  // ------------------------------- Fonts -------------------------------
  // Single-line fonts have strokes the beam follows once. The others have
  // outlines, which are traced (Outline) or filled in (Fill).
  var FONTS = [
    { id: 'line-readability', name: 'Readability', group: 'Single line', single: 'EMSReadability.svg' },
    { id: 'line-tech', name: 'Tech', group: 'Single line', single: 'EMSTech.svg' },
    { id: 'line-serif', name: 'Serif', group: 'Single line', single: 'HersheySerifMed.svg' },
    { id: 'line-script', name: 'Script', group: 'Single line', single: 'HersheyScript1.svg' },
    { id: 'roboto', name: 'Roboto', group: 'Sans', file: 'roboto', bold: true, italic: true },
    { id: 'open-sans', name: 'Open Sans', group: 'Sans', file: 'open-sans', bold: true, italic: true },
    { id: 'lato', name: 'Lato', group: 'Sans', file: 'lato', bold: true, italic: true },
    { id: 'oswald', name: 'Oswald', group: 'Sans', file: 'oswald', bold: true },
    { id: 'bebas-neue', name: 'Bebas Neue', group: 'Sans', file: 'bebas-neue' },
    { id: 'merriweather', name: 'Merriweather', group: 'Serif', file: 'merriweather', bold: true, italic: true },
    { id: 'playfair-display', name: 'Playfair Display', group: 'Serif', file: 'playfair-display', bold: true, italic: true },
    { id: 'roboto-mono', name: 'Roboto Mono', group: 'Monospace', file: 'roboto-mono', bold: true, italic: true },
    { id: 'dancing-script', name: 'Dancing Script', group: 'Script', file: 'dancing-script', bold: true },
    { id: 'pacifico', name: 'Pacifico', group: 'Script', file: 'pacifico' },
    { id: 'allerta-stencil', name: 'Allerta Stencil', group: 'Stencil', file: 'allerta-stencil' },
    { id: 'stardos-stencil', name: 'Stardos Stencil', group: 'Stencil', file: 'stardos-stencil', bold: true }
  ];

  function fontInfo(id) {
    for (var i = 0; i < FONTS.length; i++) if (FONTS[i].id === id) return FONTS[i];
    return null;
  }
  // The file for a font as asked for, and what has to be faked because the
  // font has no such file: italic is slanted, bold is left out.
  function fontFile(info, bold, italic) {
    if (info.single) return { file: info.single, bold: false, fauxItalic: !!italic };
    var b = bold && info.bold, i = italic && info.italic;
    return { file: info.file + '-latin-' + (b ? 700 : 400) + '-' + (i ? 'italic' : 'normal') + '.woff', bold: !!b, fauxItalic: !!italic && !i };
  }

  var ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'' };
  function unescapeXml(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, function(m, e) {
      if (e[0] === '#') return String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1));
      return ENTITIES[e] != null ? ENTITIES[e] : m;
    });
  }

  // An SVG stroke font (Y up already).
  function strokeFont(svg) {
    var glyphs = {}, fallbackAdv = 500;
    var fontTag = /<font\b[^>]*\bhoriz-adv-x="([\d.]+)"/.exec(svg);
    if (fontTag) fallbackAdv = +fontTag[1];
    (svg.match(/<glyph\b[^>]*>/g) || []).forEach(function(tag) {
      var u = /\bunicode="([^"]*)"/.exec(tag);
      if (!u) return;
      var adv = /\bhoriz-adv-x="([\d.]+)"/.exec(tag), d = /\sd="([^"]*)"/.exec(tag);
      glyphs[unescapeXml(u[1])] = { adv: adv ? +adv[1] : fallbackAdv, d: d ? d[1] : '' };
    });
    var font = {
      stroke: true,
      chars: Object.keys(glyphs),
      has: function(ch) { return !!glyphs[ch]; },
      advance: function(ch) { return glyphs[ch] ? glyphs[ch].adv : fallbackAdv; },
      kerning: function() { return 0; },
      paths: function(ch, tol) { return glyphs[ch] ? flattenPath(pathCommands(glyphs[ch].d), tol, false) : []; }
    };
    // The declared cap-height is not the drawn one: measure the H.
    var top = 0;
    font.paths('H', 1).forEach(function(line) { line.forEach(function(p) { if (p.y > top) top = p.y; }); });
    font.capUnits = top || 700;
    return font;
  }
  // "M 1 2 L 3 4 C ..." as opentype-style commands.
  function pathCommands(d) {
    var tokens = d.match(/[MLCQZ]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
    var out = [], i = 0, type = 'M';
    var num = function() { return parseFloat(tokens[i++]); };
    while (i < tokens.length) {
      if (/^[MLCQZ]$/i.test(tokens[i])) type = tokens[i++].toUpperCase();
      if (type === 'Z') { out.push({ type: 'Z' }); continue; }
      if (i >= tokens.length) break;
      if (type === 'C') out.push({ type: 'C', x1: num(), y1: num(), x2: num(), y2: num(), x: num(), y: num() });
      else if (type === 'Q') out.push({ type: 'Q', x1: num(), y1: num(), x: num(), y: num() });
      else { out.push({ type: type, x: num(), y: num() }); if (type === 'M') type = 'L'; }
    }
    return out;
  }

  // A font opentype.js has read (its paths are Y down).
  function outlineFont(ot) {
    var upm = ot.unitsPerEm;
    var font = {
      stroke: false,
      has: function(ch) { return ot.charToGlyph(ch).index > 0; },
      advance: function(ch) { return ot.charToGlyph(ch).advanceWidth || upm * 0.3; },
      kerning: function(a, b) {
        try { return ot.getKerningValue(ot.charToGlyph(a), ot.charToGlyph(b)) || 0; } catch (e) { return 0; }
      },
      paths: function(ch, tol) {
        var cmds = ot.charToGlyph(ch).getPath(0, 0, upm).commands.map(function(c) {
          return { type: c.type, x: c.x, y: -c.y, x1: c.x1, y1: -c.y1, x2: c.x2, y2: -c.y2 };
        });
        return flattenPath(cmds, tol, true);
      }
    };
    var h = ot.charToGlyph('H').getPath(0, 0, upm).getBoundingBox();
    var os2 = ot.tables && ot.tables.os2;
    font.capUnits = (h && -h.y1 > 0 ? -h.y1 : 0) || (os2 && os2.sCapHeight) || upm * 0.7;
    return font;
  }

  // Curves as straight pieces no further than tol from the curve. closed:
  // contours, without their repeated first point.
  function flattenPath(cmds, tol, closed) {
    var lines = [], line = null, at = { x: 0, y: 0 }, start = at;
    var push = function(p) {
      var last = line[line.length - 1];
      if (!last || Math.abs(last.x - p.x) > 1e-9 || Math.abs(last.y - p.y) > 1e-9) line.push({ x: p.x, y: p.y });
    };
    var mid = function(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    var far = function(p, a, b) {
      var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy);
      return len < 1e-9 ? Math.hypot(p.x - a.x, p.y - a.y) : Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / len;
    };
    var cubic = function(a, b, c, d, depth) {
      if (depth > 12 || (far(b, a, d) <= tol && far(c, a, d) <= tol)) { push(d); return; }
      var ab = mid(a, b), bc = mid(b, c), cd = mid(c, d), abc = mid(ab, bc), bcd = mid(bc, cd), m = mid(abc, bcd);
      cubic(a, ab, abc, m, depth + 1);
      cubic(m, bcd, cd, d, depth + 1);
    };
    var finish = function() {
      if (!line) return;
      if (closed && line.length > 1) {
        var a = line[0], b = line[line.length - 1];
        if (Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.y - b.y) < 1e-6) line.pop();
      }
      if (line.length > (closed ? 2 : 1)) lines.push(line);
      line = null;
    };
    cmds.forEach(function(c) {
      if (c.type === 'M') { finish(); line = []; at = start = { x: c.x, y: c.y }; push(at); return; }
      if (c.type === 'Z') {
        if (line && !closed) push(start);
        finish();
        at = start;
        return;
      }
      if (!line) { line = []; push(at); }
      var to = { x: c.x, y: c.y };
      if (c.type === 'L') push(to);
      else if (c.type === 'C') cubic(at, { x: c.x1, y: c.y1 }, { x: c.x2, y: c.y2 }, to, 0);
      else if (c.type === 'Q') {
        var q = { x: c.x1, y: c.y1 };
        cubic(at, { x: at.x + (q.x - at.x) * 2 / 3, y: at.y + (q.y - at.y) * 2 / 3 }, { x: to.x + (q.x - to.x) * 2 / 3, y: to.y + (q.y - to.y) * 2 / 3 }, to, 0);
      }
      at = to;
    });
    finish();
    return lines;
  }

  // Strokes as filled shapes, r either side of the line, so the editor can
  // show a single line font: a six-sided piece along each segment, all wound
  // the same way so that they merge.
  function thicken(paths, r) {
    var out = [];
    paths.forEach(function(path) {
      for (var i = path.length > 1 ? 1 : 0; i < path.length; i++) {
        var p = path[i ? i - 1 : 0], q = path[i];
        var len = Math.hypot(q.x - p.x, q.y - p.y);
        var dx = len ? (q.x - p.x) / len * r : r, dy = len ? (q.y - p.y) / len * r : 0;
        out.push([{ x: p.x - dx, y: p.y - dy }, { x: p.x - dy, y: p.y + dx }, { x: q.x - dy, y: q.y + dx },
          { x: q.x + dx, y: q.y + dy }, { x: q.x + dy, y: q.y - dx }, { x: p.x + dy, y: p.y - dx }]);
      }
    });
    return out;
  }

  // ------------------------------ The text ------------------------------
  var DEFAULTS = { font: 'roboto', cap: 10, style: 'fill' };

  // The editor's Delta as paragraphs of characters, each with its format.
  // A line's alignment (across, and up and down) is on the newline that ends it.
  function paragraphsFromDelta(ops) {
    var paragraphs = [], chars = [];
    (ops || []).forEach(function(op) {
      if (typeof op.insert !== 'string') return;
      var a = op.attributes || {};
      var cap = parseFloat(a.qlsize);
      var format = {
        font: fontInfo(a.qlfont) || /^user-/.test(a.qlfont || '') ? a.qlfont : DEFAULTS.font,
        cap: cap > 0 ? cap : DEFAULTS.cap,
        style: a.qlstyle === 'outline' ? 'outline' : DEFAULTS.style,
        bold: !!a.bold, italic: !!a.italic, underline: !!a.underline
      };
      for (var ch of op.insert) {
        if (ch === '\n') {
          paragraphs.push({ align: a.align === 'center' || a.align === 'right' ? a.align : 'left', middle: a.qlvalign === 'middle', cap: format.cap, chars: chars });
          chars = [];
        } else chars.push(Object.assign({ ch: ch === '\t' ? ' ' : ch }, format));
      }
    });
    if (chars.length) paragraphs.push({ align: 'left', cap: chars[0].cap, chars: chars });
    // The editor's own last newline adds no line.
    while (paragraphs.length && !paragraphs[paragraphs.length - 1].chars.length) paragraphs.pop();
    return paragraphs;
  }

  // How far up each letter height in a line goes (by height) so that what is
  // seen of it is centred on the tallest letters. Those stay where they are,
  // and letters of one height keep one baseline. By the drawn letters, not the
  // letter height: a script's capitals reach below the baseline.
  function middleLifts(line, drawn) {
    var ink = {}, top = 0, lift = {};
    line.glyphs.forEach(function(g, i) {
      drawn[i].forEach(function(path) {
        path.forEach(function(p) {
          var k = ink[g.cap] || (ink[g.cap] = { y0: p.y, y1: p.y });
          if (p.y < k.y0) k.y0 = p.y;
          if (p.y > k.y1) k.y1 = p.y;
          if (g.cap > top) top = g.cap;
        });
      });
    });
    Object.keys(ink).forEach(function(cap) {
      lift[cap] = (ink[top].y0 + ink[top].y1 - ink[cap].y0 - ink[cap].y1) / 2;
    });
    return lift;
  }

  // Sets the text out. getFont(id, bold, italic) gives { font, fauxItalic }.
  // opts: lineSpacing (1 = normal), letterSpacing (% of letter height),
  // tolerance (mm). Returns, line by line, contours to fill and to outline,
  // and the open strokes, plus the characters no font had.
  function layout(paragraphs, getFont, opts) {
    var tol = opts.tolerance || 0.02, lineSpacing = opts.lineSpacing > 0 ? opts.lineSpacing : 1;
    var track = (opts.letterSpacing || 0) / 100;
    var missing = [], baseline = 0;
    var lines = paragraphs.map(function(par, index) {
      var cap = par.chars.reduce(function(m, c) { return Math.max(m, c.cap); }, 0) || par.cap || DEFAULTS.cap;
      // 1.6 letter heights from one line to the next: a font's usual leading.
      if (index) baseline -= cap * 1.6 * lineSpacing;
      var x = 0, width = 0, prev = null, glyphs = [], bars = [], bar = null;
      par.chars.forEach(function(c) {
        var got = getFont(c.font, c.bold, c.italic), font = got.font, ch = c.ch;
        if (ch !== ' ' && ch !== ' ' && !font.has(ch)) {
          var other = getFont(DEFAULTS.font, c.bold, c.italic);
          if (other.font.has(ch)) { got = other; font = got.font; }
          else { if (missing.indexOf(ch) < 0) missing.push(ch); ch = ' '; }
        }
        var scale = c.cap / font.capUnits;
        if (prev && prev.font === font && prev.cap === c.cap) x += font.kerning(prev.ch, ch) * scale;
        var advance = font.advance(ch === ' ' ? ' ' : ch) * scale;
        if (ch !== ' ' && ch !== ' ') glyphs.push({ font: font, ch: ch, cap: c.cap, x: x, scale: scale, slant: got.fauxItalic ? 0.21 : 0, fill: !font.stroke && c.style === 'fill', stroke: font.stroke });
        if (c.underline) {
          var fill = !font.stroke && c.style === 'fill';
          if (bar && bar.fill === fill && bar.cap === c.cap && Math.abs(bar.end - x) < c.cap) bar.end = x + advance;
          else { bar = { x: x, end: x + advance, cap: c.cap, fill: fill, stroke: font.stroke }; bars.push(bar); }
        } else bar = null;
        x += advance;
        width = x;
        x += c.cap * track;
        prev = { font: font, cap: c.cap, ch: ch };
      });
      return { align: par.align, middle: par.middle, width: width, cap: cap, y: baseline, glyphs: glyphs, bars: bars };
    });

    var widest = lines.reduce(function(m, l) { return Math.max(m, l.width); }, 0);
    return {
      missing: missing,
      lines: lines.map(function(line) {
        var shift = line.align === 'center' ? (widest - line.width) / 2 : line.align === 'right' ? widest - line.width : 0;
        // shapes: the same contours as fill, letter by letter.
        var out = { fill: [], outline: [], strokes: [], shapes: [] };
        var drawn = line.glyphs.map(function(g) {
          return g.font.paths(g.ch, tol / g.scale).map(function(path) {
            return path.map(function(p) { return { x: shift + g.x + (p.x + p.y * g.slant) * g.scale, y: line.y + p.y * g.scale }; });
          });
        });
        var lift = line.middle ? middleLifts(line, drawn) : {};
        line.glyphs.forEach(function(g, i) {
          var up = lift[g.cap] || 0, paths = drawn[i];
          if (up) paths.forEach(function(path) { path.forEach(function(p) { p.y += up; }); });
          var into = g.stroke ? out.strokes : g.fill ? out.fill : out.outline;
          into.push.apply(into, paths);
          if (g.fill && !g.stroke && paths.length) out.shapes.push(paths);
        });
        line.bars.forEach(function(b) {
          var y = line.y + (lift[b.cap] || 0) - b.cap * 0.22, t = b.cap * 0.09, a = shift + b.x, z = shift + b.end;
          if (b.stroke) out.strokes.push([{ x: a, y: y }, { x: z, y: y }]);
          // Anticlockwise or clockwise as the font's own outlines, either
          // fills; drawn clockwise, as TrueType's outer contours are.
          else {
            var rule = [{ x: a, y: y }, { x: z, y: y }, { x: z, y: y - t }, { x: a, y: y - t }];
            (b.fill ? out.fill : out.outline).push(rule);
            if (b.fill) out.shapes.push([rule]);
          }
        });
        return out;
      })
    };
  }

  // --------------------------- Merged outlines ---------------------------
  function box(path) {
    var b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (var i = 0; i < path.length; i++) {
      var p = path[i];
      if (p.x < b.x0) b.x0 = p.x;
      if (p.x > b.x1) b.x1 = p.x;
      if (p.y < b.y0) b.y0 = p.y;
      if (p.y > b.y1) b.y1 = p.y;
    }
    return b;
  }
  // The edge of everything the contours cover together (nonzero winding, as
  // fonts fill): where script letters overlap, the lines inside are dropped.
  // Returns open polylines; one that ends where it began is closed.
  function unionOutline(contours) {
    var edges = [], boxes = contours.map(box);
    contours.forEach(function(path, i) {
      path.forEach(function(p, j) {
        var q = path[(j + 1) % path.length];
        edges.push({ a: p, b: q, cuts: [], x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), y0: Math.min(p.y, q.y), y1: Math.max(p.y, q.y), i: i });
      });
    });
    // Where edges cross or touch.
    var byX = edges.slice().sort(function(m, n) { return m.x0 - n.x0; });
    for (var m = 0; m < byX.length; m++) {
      var e = byX[m];
      for (var n = m + 1; n < byX.length && byX[n].x0 <= e.x1 + 1e-9; n++) {
        var f = byX[n];
        if (f.y0 > e.y1 + 1e-9 || f.y1 < e.y0 - 1e-9) continue;
        var rx = e.b.x - e.a.x, ry = e.b.y - e.a.y, sx = f.b.x - f.a.x, sy = f.b.y - f.a.y;
        var den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-12) continue;
        var t = ((f.a.x - e.a.x) * sy - (f.a.y - e.a.y) * sx) / den;
        var u = ((f.a.x - e.a.x) * ry - (f.a.y - e.a.y) * rx) / den;
        if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) continue;
        if (t > 1e-7 && t < 1 - 1e-7) e.cuts.push(t);
        if (u > 1e-7 && u < 1 - 1e-7) f.cuts.push(u);
      }
    }
    function inside(x, y) {
      var w = 0;
      for (var i = 0; i < contours.length; i++) {
        var b = boxes[i];
        if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) continue;
        var path = contours[i];
        for (var j = 0; j < path.length; j++) {
          var p = path[j], q = path[(j + 1) % path.length];
          if ((p.y <= y) === (q.y <= y)) continue;
          if (p.x + (y - p.y) / (q.y - p.y) * (q.x - p.x) > x) w += q.y > p.y ? 1 : -1;
        }
      }
      return w !== 0;
    }
    var chains = [], chain = null, contour = -1;
    edges.forEach(function(e) {
      if (e.i !== contour) { contour = e.i; chain = null; }
      var ts = [0].concat(e.cuts.sort(function(a, b) { return a - b; }), [1]);
      var at = function(t) { return { x: e.a.x + (e.b.x - e.a.x) * t, y: e.a.y + (e.b.y - e.a.y) * t }; };
      for (var k = 0; k + 1 < ts.length; k++) {
        if (ts[k + 1] - ts[k] < 1e-7) continue;
        var p = at(ts[k]), q = at(ts[k + 1]);
        var len = Math.hypot(q.x - p.x, q.y - p.y);
        if (len < 1e-7) continue;
        var nx = -(q.y - p.y) / len * 1e-5, ny = (q.x - p.x) / len * 1e-5;
        var mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
        if (inside(mx + nx, my + ny) === inside(mx - nx, my - ny)) { chain = null; continue; }
        if (!chain) { chain = [p]; chains.push(chain); }
        chain.push(q);
      }
    });
    return joinChains(chains);
  }
  // Pieces that meet end to start become one, so the beam runs on.
  function joinChains(chains) {
    var key = function(p) { return Math.round(p.x * 1e4) + ',' + Math.round(p.y * 1e4); };
    var starts = {};
    chains.forEach(function(c, i) { (starts[key(c[0])] = starts[key(c[0])] || []).push(i); });
    var used = [], out = [];
    chains.forEach(function(c, i) {
      if (used[i]) return;
      used[i] = true;
      var line = c.slice();
      for (;;) {
        var next = (starts[key(line[line.length - 1])] || []).filter(function(j) { return !used[j]; })[0];
        if (next === undefined) break;
        used[next] = true;
        line.push.apply(line, chains[next].slice(1));
      }
      out.push(line);
    });
    return out;
  }

  // ------------------------------- Fill -------------------------------
  // LightBurn's Fill settings, and where they start. 254 lines an inch is
  // lines 0.1 mm apart. overscan is a percentage of the speed; grouping is
  // 'all' (Fill All Shapes at Once) or 'shape' (Fill Shapes Individually).
  // LightBurn's third, Fill Groups Together, has nothing to group here.
  // scanOffset is the machine's, not a choice about one fill: the Scanning
  // Offset table (scanTable, below), empty until the machine is calibrated.
  var FILL = { lpi: 254, bidirectional: true, crossHatch: false, scanAngle: 0, overscanOn: true, overscan: 2.5, grouping: 'all', scanOffset: [] };
  // What was given, completed and kept in range.
  function fillSettings(given) {
    var f = Object.assign({}, FILL, given);
    var within = function(v, low, high, other) { v = parseFloat(v); return isFinite(v) ? Math.min(high, Math.max(low, v)) : other; };
    return {
      lpi: f.lpi > 0 ? within(f.lpi, 10, 1270, FILL.lpi) : FILL.lpi,
      bidirectional: f.bidirectional !== false, crossHatch: !!f.crossHatch,
      scanAngle: within(f.scanAngle, -360, 360, 0),
      overscanOn: f.overscanOn !== false, overscan: within(f.overscan, 0, 50, FILL.overscan),
      grouping: f.grouping === 'shape' ? 'shape' : 'all',
      scanOffset: scanTable(f.scanOffset)
    };
  }

  // -------------------------- Scanning Offset --------------------------
  // A burn lands a little way from where it is sent: the head trails what
  // it is told (or the beam is late), by more the faster it moves. Lines
  // burned one way and lines burned the other then miss each other by twice
  // that, and a fill misses its outline by once. As LightBurn's Scanning
  // Offset Adjustment: a table of speeds and how far off the burn is at
  // each, which every line of a fill is moved by.
  //
  // The table: [{ feed (mm/min), mm }], slowest first. mm is how far behind
  // where it was sent the burn lands (less than 0: ahead).
  var SCAN_MOST = 20;   // mm: more is a mistake
  function scanTable(given) {
    var out = [];
    (Array.isArray(given) ? given : []).forEach(function(e) {
      var feed = Number(e && e.feed), mm = Number(e && e.mm);
      if (!(feed > 0) || !isFinite(mm)) return;
      mm = Math.max(-SCAN_MOST, Math.min(SCAN_MOST, parseFloat(mm.toFixed(4))));
      out = out.filter(function(o) { return !scanSame(o.feed, feed); });
      out.push({ feed: parseFloat(feed.toFixed(3)), mm: mm });
    });
    return out.sort(function(a, b) { return a.feed - b.feed; });
  }
  // The same speed, as near as a box shows one.
  function scanSame(a, b) { return Math.abs(a - b) <= Math.max(a, b) * 0.005; }
  // How far off the burn is at feedMm (mm/min). One speed measured: in
  // proportion to the speed, as a delay gives. More: along the line between
  // the two either side; slower than the slowest, in proportion to it;
  // faster than the fastest, on along the last two.
  function scanOffsetFor(table, feedMm) {
    var t = scanTable(table);
    if (!t.length || !(feedMm > 0)) return 0;
    if (t.length === 1 || feedMm <= t[0].feed) return t[0].mm * feedMm / t[0].feed;
    var i = 1;
    while (i < t.length - 1 && feedMm > t[i].feed) i++;
    var a = t[i - 1], b = t[i];
    return a.mm + (b.mm - a.mm) * (feedMm - a.feed) / (b.feed - a.feed);
  }
  // The table as a LightBurn scanning offsets file (.lbso), for Device
  // Settings > Scanning Offset Adjustment > Import. LightBurn keeps the same
  // thing: a speed (mm/s) and a Line Shift (mm, half the gap between a line
  // out and a line back, which is this offset). The layout is as LightBurn
  // 2's own program reads it: JSON, a ScanOffsets list of rows named as a
  // device's are in its preferences. StartAdjust is its Initial Offset,
  // which moves a whole engraving and is not measured here. A row at no
  // speed keeps what is slower than the slowest in proportion, as here.
  function scanLightBurn(table) {
    var rows = [{ LineShift: 0, Speed: 0, StartAdjust: 0 }].concat(scanTable(table).map(function(e) {
      return { LineShift: parseFloat(e.mm.toFixed(4)), Speed: parseFloat((e.feed / 60).toFixed(3)), StartAdjust: 0 };
    }));
    return JSON.stringify({ ScanOffsets: rows }, null, 4) + '\n';
  }
  // The table with this speed's offset set, or (mm null) taken out.
  function scanWith(table, feedMm, mm) {
    var rest = scanTable(table).filter(function(e) { return !scanSame(e.feed, feedMm); });
    return scanTable(mm == null ? rest : rest.concat([{ feed: feedMm, mm: mm }]));
  }
  var interval = function(fill) { return 25.4 / fill.lpi; };
  // Line Interval and Lines per Inch are one setting said two ways. The
  // interval is in mm, or inches when imperial.
  var perInch = function(imperial) { return imperial ? 1 : 25.4; };
  function apartFor(lpi, imperial) { return parseFloat((perInch(imperial) / lpi).toFixed(imperial ? 4 : 3)); }
  function lpiFor(apart, imperial) { return apart > 0 ? Math.round(perInch(imperial) / apart * 100) / 100 : null; }
  // As LightBurn has it: the distance run at that share of a second's travel.
  function overscanMm(fill, feedMm) { return fill.overscanOn && feedMm > 0 ? feedMm / 60 * fill.overscan / 100 : 0; }

  // --------------------- Overscan the machine needs ---------------------
  // A line of fill starts from a stop: the head has just turned round. From
  // a stop it takes v²/2a of travel to be at speed v, a being the machine's
  // acceleration (grblHAL's $120 for X and $121 for Y, mm/s²). Overscan
  // shorter than that and the burn starts, and ends, slower than the speed
  // set.
  //
  // How hard the machine speeds up along a line at angle (degrees from X):
  // each axis only has to do its share of the move. 0 when not known.
  function accelAlong(ax, ay, angle) {
    var rad = (angle || 0) * Math.PI / 180, shares = [[Math.abs(Math.cos(rad)), ax], [Math.abs(Math.sin(rad)), ay]];
    var most = Infinity;
    for (var i = 0; i < 2; i++) {
      if (shares[i][0] < 1e-9) continue;
      if (!(shares[i][1] > 0)) return 0;
      most = Math.min(most, shares[i][1] / shares[i][0]);
    }
    return isFinite(most) ? most : 0;
  }
  // The slower of the ways a fill's lines run: Cross-Hatch adds the lines
  // at right angles.
  function fillAccel(fill, ax, ay) {
    var along = accelAlong(ax, ay, fill.scanAngle);
    return fill.crossHatch ? Math.min(along, accelAlong(ax, ay, fill.scanAngle + 90)) : along;
  }
  // The Overscan (% of speed) that has the head at feedMm (mm/min) when it
  // starts to burn: v²/2a of travel is v/2a of a second's. Up to the box's
  // next half. null when the speed or the acceleration isn't known.
  function overscanNeeded(feedMm, accel) {
    if (!(feedMm > 0) || !(accel > 0)) return null;
    return Math.ceil(feedMm / 60 / (2 * accel) * 100 * 2 - 1e-9) / 2;
  }
  // How fast (mm/min) the head is going over mm from a stop, on its way to feedMm.
  function speedAfter(mm, accel, feedMm) {
    if (!(accel > 0) || !(mm > 0)) return 0;
    return Math.min(feedMm, Math.sqrt(2 * accel * mm) * 60);
  }
  var OVERSCAN_MOST = 50;   // the most the Overscan box takes
  // What Fill Settings says of Overscan. fill: fillSettings(). feedMm: the
  // fastest speed filled (mm/min). ax, ay: $120 and $121. null when the
  // speed or the machine isn't known. Otherwise:
  //   accel     mm/s² along the lines
  //   settings  where that came from: '$120', '$121' or '$120, $121'
  //   needed    the Overscan (%) that reaches the speed
  //   use       that, or the most the box takes
  //   useMm     how far `use` runs past each end (mm)
  //   enough    what is set now reaches the speed
  //   startMm   how fast (mm/min) the head is going when it starts to burn now
  //   useStartMm  the same with `use` set: under feedMm when the box can't take enough
  function overscanAdvice(fill, feedMm, ax, ay) {
    var accel = fillAccel(fill, ax, ay), needed = overscanNeeded(feedMm, accel);
    if (needed == null) return null;
    var angles = fill.crossHatch ? [fill.scanAngle, fill.scanAngle + 90] : [fill.scanAngle];
    var along = function(part) { return angles.some(function(a) { return Math.abs(part(a * Math.PI / 180)) > 1e-9; }); };
    var settings = [along(Math.cos) ? '$120' : '', along(Math.sin) ? '$121' : ''].filter(Boolean).join(', ');
    var use = Math.min(needed, OVERSCAN_MOST), exact = feedMm / 60 / (2 * accel) * 100;
    var now = fill.overscanOn ? fill.overscan : 0, useMm = feedMm / 60 * use / 100;
    return {
      accel: accel, settings: settings, needed: needed, use: use, useMm: useMm,
      enough: now >= exact - 1e-9,
      startMm: speedAfter(overscanMm(fill, feedMm), accel, feedMm),
      useStartMm: speedAfter(useMm, accel, feedMm)
    };
  }

  // Level lines filling the contours, apart from one another. inset (half
  // the beam) keeps the burn's edge on the letter's edge. Each line is one
  // sweep: the pieces of it that burn, [start, end], in the order and
  // direction travelled.
  function level(contours, apart, inset, bidirectional) {
    var all = contours.map(box);
    var y0 = Math.min.apply(null, all.map(function(b) { return b.y0; })) + inset;
    var y1 = Math.max.apply(null, all.map(function(b) { return b.y1; })) - inset;
    var rows = y1 > y0 ? Math.floor((y1 - y0) / apart + 1e-9) + 1 : 1;
    var first = (y0 + y1) / 2 - (rows - 1) * apart / 2;
    var edges = [];
    contours.forEach(function(path) {
      path.forEach(function(p, j) {
        var q = path[(j + 1) % path.length];
        if (p.y !== q.y) edges.push({ p: p, q: q, lo: Math.min(p.y, q.y), hi: Math.max(p.y, q.y), dir: q.y > p.y ? 1 : -1 });
      });
    });
    edges.sort(function(a, b) { return a.lo - b.lo; });
    var out = [], active = [], next = 0;
    for (var r = 0; r < rows; r++) {
      // Just inside the top: with no inset, the last line lies on the edge.
      var y = Math.min(first + r * apart + 1e-7, y1 + inset - 1e-7);
      while (next < edges.length && edges[next].lo <= y) active.push(edges[next++]);
      active = active.filter(function(e) { return e.hi > y; });
      var hits = active.map(function(e) { return { x: e.p.x + (y - e.p.y) / (e.q.y - e.p.y) * (e.q.x - e.p.x), dir: e.dir }; })
        .sort(function(a, b) { return a.x - b.x; });
      var spans = [], w = 0, from = 0;
      for (var h = 0; h < hits.length; h++) {
        var was = w;
        w += hits[h].dir;
        if (!was && w) from = hits[h].x;
        else if (was && !w) {
          var last = spans[spans.length - 1];
          if (last && from - last[1] < 1e-6) last[1] = hits[h].x;
          else spans.push([from, hits[h].x]);
        }
      }
      var row = spans.map(function(s) {
        var a = s[0] + inset, b = s[1] - inset;
        // Thinner than the beam: a touch in the middle.
        if (b - a < 0.01) { a = (s[0] + s[1]) / 2 - 0.005; b = a + 0.01; }
        return [{ x: a, y: y - 1e-7 }, { x: b, y: y - 1e-7 }];
      });
      if (bidirectional && r % 2) row = row.reverse().map(function(s) { return [s[1], s[0]]; });
      if (row.length) out.push(row);
    }
    return out;
  }
  // A line of fill runs through every shape in its row, but never jumps
  // more than JOIN_GAP (mm): crossing that much on every line takes longer
  // than turning back (the columns of numbers either side of a grid). Where
  // it would, the part beyond is a run of its own, which the parts of the
  // next lines in line with it carry on. rows: from level(). Returns the
  // runs' sweeps, each run whole, the nearest next, from whichever end of
  // its first or last line is nearest.
  var JOIN_GAP = 50;
  function runs(rows, apart, bidirectional) {
    var lanes = [], open = [];
    rows.forEach(function(row) {
      var y = row[0][0].y, parts = [[row[0]]];
      for (var i = 1; i < row.length; i++) {
        if (Math.abs(row[i][0].x - row[i - 1][1].x) > JOIN_GAP) parts.push([row[i]]);
        else parts[parts.length - 1].push(row[i]);
      }
      // Only runs that had a line just before this one go on.
      open = open.filter(function(lane) { return y - lane.y < apart * 1.5; });
      var taken = [];
      parts.forEach(function(part) {
        var x0 = Infinity, x1 = -Infinity;
        part.forEach(function(seg) { x0 = Math.min(x0, seg[0].x, seg[1].x); x1 = Math.max(x1, seg[0].x, seg[1].x); });
        var lane = null;
        open.forEach(function(l) {
          if (taken.indexOf(l) < 0 && !lane && x0 <= l.x1 + JOIN_GAP && x1 >= l.x0 - JOIN_GAP) lane = l;
        });
        if (!lane) { lane = { sweeps: [] }; lanes.push(lane); open.push(lane); }
        lane.sweeps.push(part);
        lane.x0 = x0; lane.x1 = x1; lane.y = y;
        taken.push(lane);
      });
    });
    if (lanes.length < 2) return lanes.length ? lanes[0].sweeps : [];
    // A run as it would be taken: from its back, and (when fill goes both
    // ways) every line turned round, which keeps them going both ways.
    var taken = function(lane, back, turned) {
      var sweeps = back ? lane.sweeps.slice().reverse() : lane.sweeps;
      return turned ? sweeps.map(function(sw) { return sw.slice().reverse().map(function(seg) { return [seg[1], seg[0]]; }); }) : sweeps;
    };
    // Where it starts, taken that way.
    var entry = function(lane, back, turned) {
      var sw = lane.sweeps[back ? lane.sweeps.length - 1 : 0];
      return turned ? sw[sw.length - 1][1] : sw[0][0];
    };
    var ways = bidirectional ? [[false, false], [false, true], [true, false], [true, true]] : [[false, false], [true, false]];
    var out = [], at = null, left = lanes.slice();
    while (left.length) {
      var best = 0, way = ways[0], far = Infinity;
      if (at) {
        left.forEach(function(lane, k) {
          ways.forEach(function(w) {
            var first = entry(lane, w[0], w[1]), d = Math.hypot(first.x - at.x, first.y - at.y);
            if (d < far - 1e-9) { far = d; best = k; way = w; }
          });
        });
      }
      var sweeps = taken(left.splice(best, 1)[0], way[0], way[1]);
      out.push.apply(out, sweeps);
      var end = sweeps[sweeps.length - 1];
      at = end[end.length - 1][1];
    }
    return out;
  }
  // The sweeps that fill the contours, front to back, at the Scan Angle (in
  // runs: see runs()); Cross-Hatch then does it all again at right angles.
  function hatch(contours, apart, inset, fill) {
    if (!contours.length) return [];
    var angles = [(fill && fill.scanAngle) || 0];
    if (fill && fill.crossHatch) angles.push(angles[0] + 90);
    var out = [], both = !fill || fill.bidirectional !== false;
    angles.forEach(function(angle) {
      var rad = angle * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
      // Turned so the lines are level, filled, and turned back.
      var turn = function(p, way) { return { x: p.x * cos + p.y * sin * way, y: p.y * cos - p.x * sin * way }; };
      var level_ = contours.map(function(path) { return path.map(function(p) { return turn(p, 1); }); });
      runs(level(level_, apart, inset, both), apart, both).forEach(function(sweep) {
        out.push(sweep.map(function(seg) { return [turn(seg[0], -1), turn(seg[1], -1)]; }));
      });
    });
    return out;
  }
  // One sweep as moves: rapid to from, then through moves, each burning or
  // not. over (mm) runs the head past both ends with the beam off, so that
  // it is up to speed when it burns. shift (mm, the Scanning Offset at this
  // speed) sends the whole sweep that much further on the way it is going,
  // so that the burn lands where it is drawn. fast: a gap between burns
  // that is more than RAPID_GAP longer than the overscan at each end of it
  // is crossed at rapid speed (rapid: true), as a G0 in line with the
  // sweep: the head runs over past the burn before it, rapids, and is at
  // speed again over before the next. The Alignment Test leaves it out, so
  // that its bars are burned as they always have been.
  var RAPID_GAP = 3;
  function sweepRun(sweep, over, shift, fast) {
    var a = sweep[0][0], b = sweep[0][1], z = sweep[sweep.length - 1][1];
    var length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    var ux = (b.x - a.x) / length, uy = (b.y - a.y) / length;
    var dx = ux * over, dy = uy * over, sx = ux * (shift || 0), sy = uy * (shift || 0);
    var at = function(p, burn) { return { x: p.x + sx, y: p.y + sy, burn: burn }; };
    var moves = [];
    if (over > 0) moves.push(at(a, false));
    sweep.forEach(function(seg, i) {
      if (i) {
        var end = sweep[i - 1][1], gap = Math.hypot(seg[0].x - end.x, seg[0].y - end.y);
        if (fast && gap > 2 * over + RAPID_GAP) {
          if (over > 0) moves.push({ x: end.x + dx + sx, y: end.y + dy + sy, burn: false });
          moves.push({ x: seg[0].x - dx + sx, y: seg[0].y - dy + sy, burn: false, rapid: true });
        }
        moves.push(at(seg[0], false));
      }
      moves.push(at(seg[1], true));
    });
    if (over > 0) moves.push({ x: z.x + dx + sx, y: z.y + dy + sy, burn: false });
    return { from: over > 0 ? { x: a.x - dx + sx, y: a.y - dy + sy } : { x: a.x + sx, y: a.y + sy }, moves: moves };
  }
  // A sweep as the program runs it (fast), as paths: a new one after each
  // rapid, so that a time estimate counts the rapid as a move between paths.
  function runPaths(sweep, over) {
    var run = sweepRun(sweep, over, 0, true), paths = [[run.from]];
    run.moves.forEach(function(m) { if (m.rapid) paths.push([m]); else paths[paths.length - 1].push(m); });
    return paths;
  }
  // Every sweep of a fill, as runPaths.
  function fillPaths(sweeps, over) { return [].concat.apply([], sweeps.map(function(sweep) { return runPaths(sweep, over); })); }
  // "Scanning Offset: 1.2mm" for a program's header; '' with none.
  function scanWords(shift, imperial) {
    if (!shift) return '';
    return 'Scanning Offset: ' + parseFloat((imperial ? shift / 25.4 : shift).toFixed(imperial ? 4 : 3)) + (imperial ? 'inch' : 'mm');
  }
  // The fill settings, in words.
  function fillWords(fill) {
    return fill.lpi + ' LPI, ' + (fill.bidirectional ? 'bi-directional' : 'one direction') +
      (fill.crossHatch ? ', cross-hatch' : '') + (fill.scanAngle ? ', scan angle ' + fill.scanAngle + ' deg' : '') +
      (fill.overscanOn && fill.overscan ? ', ' + fill.overscan + '% overscan' : ', no overscan');
  }

  // ----------------------------- Placing it -----------------------------
  // Where the middle of a w by h block sits from the point named by origin.
  function originOffset(origin, w, h) {
    var x = /left/.test(origin) ? w / 2 : /right/.test(origin) ? -w / 2 : 0;
    var y = /front/.test(origin) ? h / 2 : /back/.test(origin) ? -h / 2 : 0;
    return { x: x, y: y };
  }

  // Lays the text out into paths on the machine: fill lines, then lines to
  // follow. opts: as layout(), plus beam (mm), fill (fillSettings()), angle
  // (degrees CCW), origin, offsetX and offsetY (mm).
  function build(paragraphs, getFont, opts) {
    var set = layout(paragraphs, getFont, opts);
    var beam = opts.beam > 0 ? opts.beam : 0.1, settings = fillSettings(opts.fill), apart = interval(settings);
    // pieces: the filled letters, each a list of contours.
    var pieces = [], lines = [], shapes = [], extent = [];
    set.lines.forEach(function(line) {
      // For a sense of the work before it is done.
      if (line.fill.length) {
        var b = line.fill.map(box);
        var tall = Math.max.apply(null, b.map(function(x) { return x.y1; })) - Math.min.apply(null, b.map(function(x) { return x.y0; }));
        if (tall / apart > 20000) throw new Error('The fill would take too many lines: use fewer Lines per Inch or smaller text.');
      }
      pieces.push.apply(pieces, line.shapes);
      shapes.push.apply(shapes, line.fill);
      lines.push.apply(lines, unionOutline(line.outline));
      lines.push.apply(lines, line.strokes);
      extent.push.apply(extent, line.fill.concat(line.outline, line.strokes));
    });
    if (!extent.length) return { fill: [], lines: [], shapes: [], box: null, missing: set.missing };
    var bounds = function(paths) {
      return paths.map(box).reduce(function(m, b) {
        return { x0: Math.min(m.x0, b.x0), y0: Math.min(m.y0, b.y0), x1: Math.max(m.x1, b.x1), y1: Math.max(m.y1, b.y1) };
      });
    };
    var raw = bounds(extent), cx = (raw.x0 + raw.x1) / 2, cy = (raw.y0 + raw.y1) / 2;
    var rad = (opts.angle || 0) * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
    var turn = function(p) { var x = p.x - cx, y = p.y - cy; return { x: x * cos - y * sin, y: x * sin + y * cos }; };
    var turned = bounds(extent.map(function(path) { return path.map(turn); }));
    var w = turned.x1 - turned.x0, h = turned.y1 - turned.y0;
    var at = originOffset(opts.origin || 'center', w, h);
    var mx = at.x + (opts.offsetX || 0) - (turned.x0 + turned.x1) / 2, my = at.y + (opts.offsetY || 0) - (turned.y0 + turned.y1) / 2;
    var move = function(path) { return path.map(function(p) { var q = turn(p); return { x: q.x + mx, y: q.y + my }; }); };
    var cX = at.x + (opts.offsetX || 0), cY = at.y + (opts.offsetY || 0);
    // Filled where the letters have landed: the Scan Angle is the machine's,
    // however the text is turned.
    // Each letter by itself, or all together.
    var fill = [], placed = pieces.map(function(piece) { return piece.map(move); });
    (settings.grouping === 'shape' ? placed : [[].concat.apply([], placed)]).forEach(function(group) { fill.push.apply(fill, hatch(group, apart, beam / 2, settings)); });
    return {
      // fill: sweeps. shapes: the filled letters' outlines, for a picture of them.
      fill: fill, lines: lines.map(move), shapes: shapes.map(move), missing: set.missing,
      box: { x0: cX - w / 2, y0: cY - h / 2, x1: cX + w / 2, y1: cY + h / 2 }
    };
  }

  // ----------------------------- The program -----------------------------
  var SPELLED = { '°': ' deg', '×': 'x', '–': '-', '—': '-', '‘': '\'', '’': '\'', '“': '"', '”': '"', '…': '...', 'Ø': 'O', '½': '1/2', '¼': '1/4', '¾': '3/4' };
  // A G-code comment: printable ASCII, and no brackets inside brackets.
  function comment(text) {
    var plain = String(text).replace(/[^\x20-\x7e]/g, function(c) {
      return SPELLED[c] != null ? SPELLED[c] : c.normalize('NFKD').replace(/[^\x20-\x7e]/g, '') || '_';
    });
    return '(' + plain.replace(/\(/g, '[').replace(/\)/g, ']') + ')';
  }

  // ----------------------------- How long -----------------------------
  // What a machine that has not said is taken to do: 500 mm/s² (the figure
  // Fill Settings' advice is explained with), rapids at 3000 mm/min or the
  // fastest F in the program (a G0 is never slower than a G1 the machine
  // takes), no cap on a G1's F, and grblHAL's default junction deviation ($11).
  var MACHINE = { accel: 500, rapid: 3000, junction: 0.01 };
  // machine: what the machine said, as machine-accel.js has it: x and y
  // ($120, $121, mm/s²), rx and ry ($110, $111, mm/min), jd ($11, mm); 0
  // or missing for what it didn't say.
  function machineOf(m) {
    m = m || {};
    var or = function(v, other) { return v > 0 ? v : other; };
    var ax = or(m.x, or(m.y, MACHINE.accel)), ay = or(m.y, ax);
    var rx = or(m.rx, or(m.ry, MACHINE.rapid)), ry = or(m.ry, rx);
    // capped: the machine gave its max rates, which hold a G1 back too.
    return { ax: ax, ay: ay, rx: rx, ry: ry, capped: m.rx > 0 || m.ry > 0, jd: or(m.jd, MACHINE.junction) };
  }
  // Seconds a program takes, worked out as grblHAL's planner runs it: each
  // straight move speeds up and slows down at the acceleration its axes
  // allow, at most to its F (a G0 to the axes' max rate), and goes through a
  // corner no faster than the junction deviation lets it, so a fill line
  // that turns back stops. Moves in line run on at the slower one's speed:
  // in laser mode an S or a G0 between them doesn't stop the head. Only G0
  // and G1 (X Y) are counted, in G20 or G21; nothing else in a QuickLaser
  // laser program moves the head.
  function programSeconds(program, machine) {
    var m = machineOf(machine);
    var scale = 1, feed = 0, fastest = 0, x = 0, y = 0, moves = [];
    String(program).split('\n').forEach(function(line) {
      var code = line.replace(/\(.*?\)|;.*$/g, '').toUpperCase();
      if (/\bG20\b/.test(code)) scale = 25.4;
      if (/\bG21\b/.test(code)) scale = 1;
      var g = /\bG0*([01])(?!\d)/.exec(code), f = /F(-?[\d.]+)/.exec(code);
      if (f) { feed = parseFloat(f[1]) * scale; fastest = Math.max(fastest, feed); }
      if (!g) return;
      var X = /X(-?[\d.]+)/.exec(code), Y = /Y(-?[\d.]+)/.exec(code);
      var nx = X ? parseFloat(X[1]) * scale : x, ny = Y ? parseFloat(Y[1]) * scale : y;
      var length = Math.hypot(nx - x, ny - y);
      if (length > 1e-9) {
        var ux = (nx - x) / length, uy = (ny - y) / length;
        // The most each axis allows, along this move.
        var most = function(vx, vy) { return Math.min(ux ? vx / Math.abs(ux) : Infinity, uy ? vy / Math.abs(uy) : Infinity); };
        var top = most(m.rx, m.ry) / 60;
        moves.push({ length: length, ux: ux, uy: uy, accel: most(m.ax, m.ay), rapid: g[1] === '0', v: g[1] === '0' ? top : m.capped ? Math.min(top, feed / 60) : feed / 60 });
      }
      x = nx; y = ny;
    });
    var n = moves.length, entry = [];
    if (!n) return 0;
    if (!m.capped) moves.forEach(function(mv) { if (mv.rapid) mv.v = Math.max(mv.v, fastest / 60); });
    // The fastest each move may start: grbl's junction speed.
    entry[0] = 0;
    for (var i = 1; i < n; i++) {
      var a = moves[i - 1], b = moves[i], cos = -(a.ux * b.ux + a.uy * b.uy), most2;
      if (cos > 0.999999) most2 = 0;
      else if (cos < -0.999999) most2 = Infinity;
      else {
        var half = Math.sqrt(0.5 * (1 - cos));
        most2 = Math.min(a.accel, b.accel) * m.jd * half / (1 - half);
      }
      entry[i] = Math.sqrt(Math.min(most2, a.v * a.v, b.v * b.v));
    }
    entry[n] = 0;
    // Each move can only slow to what the next allows, and speed up from
    // what the last ended at.
    for (i = n - 1; i >= 0; i--) entry[i] = Math.min(entry[i], Math.sqrt(entry[i + 1] * entry[i + 1] + 2 * moves[i].accel * moves[i].length));
    for (i = 0; i < n; i++) entry[i + 1] = Math.min(entry[i + 1], Math.sqrt(entry[i] * entry[i] + 2 * moves[i].accel * moves[i].length));
    var seconds = 0;
    moves.forEach(function(mv, k) {
      var v0 = entry[k], v1 = entry[k + 1], acc = mv.accel;
      if (!(mv.v > 0)) return;
      // Up to the top speed this move reaches, and down again.
      var peak = Math.min(mv.v, Math.sqrt((2 * acc * mv.length + v0 * v0 + v1 * v1) / 2));
      var up = (peak * peak - v0 * v0) / (2 * acc), down = (peak * peak - v1 * v1) / (2 * acc);
      seconds += (peak - v0) / acc + (peak - v1) / acc + Math.max(0, mv.length - up - down) / peak;
    });
    return seconds;
  }

  // Seconds the program for this text takes. machine: as programSeconds.
  function runSeconds(job, feedMm, passes, fill, machine) {
    if (!(feedMm > 0)) return 0;
    return programSeconds(gcode(job, { imperial: false, feedRate: feedMm, power: 1, passes: passes, beam: 0.1, fill: fill }), machine);
  }

  // Writes moves into out: rapid to from, then through moves, burning each
  // unless it says burn: false. The first move takes the feed; S, which is
  // power from the M4 before it, is written when it changes, S0 crossing a
  // gap without burning. A move that says rapid: true is a G0 (in laser
  // mode the beam is off for it), after which G1 keeps its F.
  function writer(out, num, feed, power) {
    var feedDue = true, sNow = power;
    var at = function(p) { return 'X' + num(p.x) + ' Y' + num(p.y); };
    return function(from, moves) {
      var last = at(from);
      out.push('G0 ' + last);
      moves.forEach(function(m) {
        var to = at(m), s = m.burn === false ? 0 : power;
        if (to === last) return;
        if (m.rapid) { out.push('G0 ' + to); last = to; return; }
        out.push('G1 ' + to + (feedDue ? ' F' + feed : '') + (s !== sNow ? ' S' + s : ''));
        feedDue = false;
        sNow = s;
        last = to;
      });
    };
  }

  // job: from build(). s: imperial, feedRate (program units/min), power,
  // passes, beam (program units), fill (fillSettings()), mistM7, floodM8,
  // liftLine, text (for the header).
  function gcode(job, s) {
    var k = s.imperial ? 1 / 25.4 : 1, dp = s.imperial ? 4 : 3, unit = s.imperial ? 'inch' : 'mm';
    var passes = Math.max(1, Math.min(99, Math.floor(Number(s.passes) || 1)));
    var num = function(v) { var t = (v * k).toFixed(dp); return /^-0\.0+$/.test(t) ? t.slice(1) : t; };
    var w = job.box.x1 - job.box.x0, h = job.box.y1 - job.box.y0;
    var out = [comment('QuickLaser: Text')];
    var words = String(s.text || '').replace(/\s+/g, ' ').trim();
    if (words) out.push(comment('Text: ' + (words.length > 60 ? words.slice(0, 57) + '...' : words)));
    out.push(comment('Size: ' + num(w) + ' x ' + num(h) + unit));
    var fill = fillSettings(s.fill), over = overscanMm(fill, s.feedRate / k), shift = scanOffsetFor(fill.scanOffset, s.feedRate / k);
    if (job.fill.length) out.push(comment('Fill: ' + fillWords(fill)));
    if (job.fill.length && shift) out.push(comment(scanWords(shift, s.imperial)));
    out.push(comment('Beam Width: ' + s.beam + unit));
    out.push(comment('Feed Rate: ' + s.feedRate + unit + '/min, Laser power: S' + s.power));
    out.push(comment('Laser: needs grblHAL laser mode ($32=1), so rapids keep the beam off'));
    out.push(comment('Laser: Z is never moved, so focus it before Run; ' + passes + ' pass' + (passes === 1 ? '' : 'es')));
    out.push('', (s.imperial ? 'G20 ; Imperial' : 'G21 ; Metric') + ' units', 'G17 ; XY plane selection',
      'G90 ; Absolute positioning', 'G94 ; Feed rate per minute', '');
    if (s.mistM7) out.push('M7 ; Mist coolant on');
    if (s.floodM8) out.push('M8 ; Flood coolant on');
    // M4: the power follows the speed, so starts and corners don't burn deeper.
    out.push('M4 S' + s.power + ' ; Laser on, power follows speed');
    var through = writer(out, num, s.feedRate, s.power);
    for (var pass = 1; pass <= passes; pass++) {
      if (passes > 1) out.push(comment('Pass ' + pass + ' of ' + passes));
      // Engrave first, then the lines.
      job.fill.forEach(function(sweep) { var run = sweepRun(sweep, over, shift, true); through(run.from, run.moves); });
      job.lines.forEach(function(path) { through(path[0], path.slice(1)); });
    }
    out.push('M5 ; Laser off');
    if (s.mistM7 || s.floodM8) out.push('M9 ; Coolant off');
    if (s.liftLine) out.push(s.liftLine);
    out.push('M30 ; Program end');
    return out.join('\n') + '\n';
  }

  return {
    FONTS: FONTS, DEFAULTS: DEFAULTS, fontInfo: fontInfo, fontFile: fontFile,
    strokeFont: strokeFont, outlineFont: outlineFont, flattenPath: flattenPath, thicken: thicken,
    paragraphsFromDelta: paragraphsFromDelta, layout: layout, unionOutline: unionOutline, hatch: hatch,
    originOffset: originOffset, build: build, gcode: gcode, comment: comment, runSeconds: runSeconds, programSeconds: programSeconds, MACHINE: MACHINE,
    FILL: FILL, fillSettings: fillSettings, fillWords: fillWords, interval: interval, apartFor: apartFor, lpiFor: lpiFor, overscanMm: overscanMm, sweepRun: sweepRun, fillPaths: fillPaths, JOIN_GAP: JOIN_GAP, writer: writer,
    accelAlong: accelAlong, fillAccel: fillAccel, overscanNeeded: overscanNeeded, speedAfter: speedAfter, overscanAdvice: overscanAdvice,
    scanTable: scanTable, scanSame: scanSame, scanOffsetFor: scanOffsetFor, scanWith: scanWith, scanWords: scanWords, scanLightBurn: scanLightBurn
  };
}
if (typeof module !== 'undefined' && module.exports) module.exports = makeQuickLaserText;
