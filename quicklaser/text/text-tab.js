  // ============================ QuickLaser: Text ============================
  // Put into the dialog by quicklaser/build.cjs, after laser-only.js and just
  // before init(). Its own sidebar tab, built on QuickCut's shared parts (the
  // Laser card, settings, Load and Generate). The paths and the program come
  // from text-core.cjs; this is the editor, the preview and the wiring.
  //
  // QL_VERSION and QL_ID are set by the build.
  var qlText = (function() {
    var core = qlCore;
    var FILES = BASE_URL + '/api/plugins/' + QL_ID + '/icon?v=' + encodeURIComponent(QL_VERSION) + '&file=';
    var USER_FONTS_DB = 'ncsender.quicklaser.fonts';
    // Kept on the page, so reopening the dialog doesn't read everything again.
    var shared = window.__qlText || (window.__qlText = { fonts: {}, user: {}, libs: null });
    if (!shared.samples) shared.samples = {};
    if (!shared.faces) shared.faces = {};
    var quill = null, job = null, renderTimer = null, renderRun = 0, saveTimer = null;
    var saved = null;   // what the settings or a loaded program hold
    var opening = null; // the editor being set up

    // ------------------------ Shared with the Test Grid ------------------------
    var ORIGINS = ['back-left', 'back-center', 'back-right', 'left-center', 'center', 'right-center', 'front-left', 'front-center', 'front-right'];
    var esc = function(t) { return String(t).replace(/[&<>"]/g, function(c) { return '&#' + c.charCodeAt(0) + ';'; }); };
    var fixed = function(v) { return +v.toFixed(3); };
    var field = function(id, label, attrs, title) {
      return '<div class="qc-field"><label for="' + id + '">' + label + '</label><input class="qc-input" autocomplete="off" spellcheck="false" id="' + id + '" ' + attrs + ' title="' + title + '"></div>';
    };
    // The Preview card: which point is at X0 Y0, the offsets, and the picture.
    // Two cards, so each layout puts them where it has the room: the preview,
    // and where the work sits (the point that is X0 Y0, and offsets from it).
    function previewCard(p, what) {
      return '<div class="qc-header-card qlt-preview-card">' +
        '<h4 class="qc-header-card-title">Preview</h4>' +
        '<div class="qlt-stage">' +
          '<svg class="qlt-preview" id="' + p + '-preview" viewBox="0 0 100 30" role="img" aria-label="Preview of the ' + what + ', with X0 Y0"></svg>' +
        '</div>' +
        '<p class="qc-mode-hint" id="' + p + '-note"></p>' +
      '</div>' +
      '<div class="qc-header-card qlt-place-card">' +
        '<h4 class="qc-header-card-title">Position</h4>' +
        '<div class="qlt-place"><div><div class="qlt-origin-label">X0 Y0 is at</div><div class="qlt-origin" id="' + p + '-origin">' +
            ORIGINS.map(function(o) { return '<button type="button" data-origin="' + o + '" title="X0 Y0 at the ' + o.replace('-', ' ') + ' of the ' + what + '" aria-label="' + o.replace('-', ' ') + '"></button>'; }).join('') +
          '</div></div>' +
            field(p + '-offx', 'Offset X', 'type="text" data-unit="length" step="1" value="0"', 'Moves the ' + what + ' right of the point picked above.') +
            field(p + '-offy', 'Offset Y', 'type="text" data-unit="length" step="1" value="0"', 'Moves the ' + what + ' back from the point picked above.') +
        '</div>' +
      '</div>';
    }
    // Returns { get, set } for the picker drawn by previewCard().
    function originPicker(root, p, first, changed) {
      var origin = first;
      var set = function(value) {
        origin = ORIGINS.indexOf(value) >= 0 ? value : first;
        root.querySelectorAll('#' + p + '-origin button').forEach(function(b) { b.setAttribute('aria-pressed', b.getAttribute('data-origin') === origin ? 'true' : 'false'); });
      };
      set(first);
      root.querySelector('#' + p + '-origin').addEventListener('click', function(e) {
        var b = e.target.closest('button');
        if (!b) return;
        set(b.getAttribute('data-origin'));
        changed();
      });
      return { get: function() { return origin; }, set: set };
    }
    // The view that takes in box (mm, Y up) and X0 Y0, at the drawing's own
    // shape, with room for the rulers and sizes. It never shows less than
    // 3 in (75 mm) across, so small things look small. px: mm to a screen pixel.
    function frame(svg, box) {
      var x0 = Math.min(box.x0, 0), x1 = Math.max(box.x1, 0), y0 = Math.min(box.y0, 0), y1 = Math.max(box.y1, 0);
      var W = svg.clientWidth || 800, H = svg.clientHeight || 290;
      var left = 64, right = 44, top = 32, bottom = 46;
      var px = Math.max((x1 - x0) / (W - left - right), (y1 - y0) / (H - top - bottom), 75 / W);
      var f = { px: px, box: box };
      f.left = (x0 + x1) / 2 - (left + (W - left - right) / 2) * px;
      f.top = -(y0 + y1) / 2 - (top + (H - top - bottom) / 2) * px;
      f.right = f.left + W * px;
      f.bottom = f.top + H * px;
      f.viewBox = [f.left, f.top, W * px, H * px].map(fixed).join(' ');
      return f;
    }
    // X0 Y0: lines right across the view, the X and Y arrows and its name.
    function zeroMarks(f) {
      var n = function(v) { return fixed(v * f.px); };
      return '<path class="qlt-cross" d="M' + fixed(f.left) + ' 0H' + fixed(f.right) + 'M0 ' + fixed(f.top) + 'V' + fixed(f.bottom) + '"/>' +
        '<path class="qlt-x" d="M0 0h' + n(30) + '"/><path class="qlt-y" d="M0 0v' + n(-30) + '"/>' +
        '<circle class="qlt-zero" r="' + n(5) + '"/>' +
        '<text class="qlt-zero-label" x="' + n(7) + '" y="' + n(17) + '" font-size="' + n(13) + '">X0 Y0</text>';
    }
    // How wide and how tall, written on the drawing.
    function sizeMarks(f) {
      var b = f.box, p = f.px, unit = qlLength.unit(f.tab);
      var x0 = b.x0, x1 = b.x1, top = -b.y1, foot = -b.y0, over = top - 8 * p, side = x1 + 8 * p;
      var line = function(a, c, d, e) { return 'M' + fixed(a) + ' ' + fixed(c) + 'L' + fixed(d) + ' ' + fixed(e); };
      return '<path class="qlt-dim" d="' + line(x0, over, x1, over) + line(x0, over - 4 * p, x0, over + 4 * p) + line(x1, over - 4 * p, x1, over + 4 * p) +
          line(side, top, side, foot) + line(side - 4 * p, top, side + 4 * p, top) + line(side - 4 * p, foot, side + 4 * p, foot) + '"/>' +
        '<text class="qlt-dim-text" text-anchor="middle" x="' + fixed((x0 + x1) / 2) + '" y="' + fixed(over - 5 * p) + '" font-size="' + fixed(13 * p) + '">' + lengthText(x1 - x0, f.tab) + unit + '</text>' +
        '<text class="qlt-dim-text" text-anchor="middle" transform="translate(' + fixed(side + 15 * p) + ' ' + fixed((top + foot) / 2) + ') rotate(-90)" font-size="' + fixed(13 * p) + '">' + lengthText(foot - top, f.tab) + unit + '</text>';
    }
    // Rulers along the front and left, counting from X0 Y0, and a faint grid:
    // in the unit the tab's lengths are shown in.
    function rulers(f) {
      var inch = qlLength.inches(f.tab), mm = inch ? 25.4 : 1, p = f.px;
      var steps = inch ? [0.25, 0.5, 1, 2, 5, 10, 20, 50, 100] : [5, 10, 20, 50, 100, 200, 500, 1000, 2000];
      var step = steps.filter(function(v) { return v * mm / p >= 56; })[0] || steps[steps.length - 1];
      var parts = inch ? 4 : 5;
      var strip = 20 * p, side = 40 * p, low = f.bottom - strip, inner = f.left + side;
      var grid = '', ticks = '', nums = '';
      var each = function(from, to, put) {
        var d = step / parts;
        for (var k = Math.ceil(from / (d * mm)); k * d * mm <= to; k++) put(k * d * mm, k % parts === 0, String(+(k * d).toFixed(3)));
      };
      var num = function(x, y, anchor, text) {
        nums += '<text class="qlt-num" text-anchor="' + anchor + '" x="' + fixed(x) + '" y="' + fixed(y) + '" font-size="' + fixed(11 * p) + '">' + text + '</text>';
      };
      each(inner, f.right, function(x, major, text) {
        ticks += 'M' + fixed(x) + ' ' + fixed(low) + 'v' + fixed((major ? 7 : 4) * p);
        if (!major) return;
        grid += 'M' + fixed(x) + ' ' + fixed(f.top) + 'V' + fixed(low);
        num(x, f.bottom - 3 * p, 'middle', text);
      });
      // Up is +Y on the machine, down in the drawing.
      each(-low, -f.top, function(v, major, text) {
        ticks += 'M' + fixed(inner) + ' ' + fixed(-v) + 'h' + fixed(-(major ? 7 : 4) * p);
        if (!major) return;
        grid += 'M' + fixed(inner) + ' ' + fixed(-v) + 'H' + fixed(f.right);
        num(inner - 9 * p, -v + 4 * p, 'end', text);
      });
      return {
        grid: '<path class="qlt-grid" d="' + grid + '"/>',
        edges: '<rect class="qlt-ruler" x="' + fixed(f.left) + '" y="' + fixed(low) + '" width="' + fixed(f.right - f.left) + '" height="' + fixed(strip) + '"/>' +
          '<rect class="qlt-ruler" x="' + fixed(f.left) + '" y="' + fixed(f.top) + '" width="' + fixed(side) + '" height="' + fixed(low - f.top) + '"/>' +
          '<path class="qlt-tick" d="' + ticks + '"/>' + nums +
          '<text class="qlt-num qlt-unit" x="' + fixed(f.left + 6 * p) + '" y="' + fixed(f.bottom - 5 * p) + '" font-size="' + fixed(11 * p) + '">' + (inch ? 'in' : 'mm') + '</text>'
      };
    }
    // Draws into a preview: grid, then inner(frame), X0 Y0, sizes and rulers.
    function paint(svg, box, inner) {
      var f = frame(svg, box);
      // Whose preview it is (qlr-preview is the Ruler's): that tab's unit.
      f.tab = qlLength.tabOf(svg);
      var r = rulers(f);
      svg.setAttribute('viewBox', f.viewBox);
      svg.innerHTML = r.grid + inner(f) + zeroMarks(f) + r.edges + sizeMarks(f);
      svg._drawnAt = sizeOf(svg);
    }
    // A preview is as large as its tab has room for: drawn again, by redraw,
    // when that is no longer the size it was drawn at.
    function sizeOf(svg) { return svg.clientWidth + 'x' + svg.clientHeight; }
    function onResize(svg, redraw) {
      try {
        new ResizeObserver(function() { if (svg.clientWidth && svg._drawnAt && svg._drawnAt !== sizeOf(svg)) redraw(); }).observe(svg);
      } catch (e) { /* it keeps the shape it was drawn at */ }
    }
    function pathData(paths, close) {
      return paths.map(function(p) { return 'M' + p.map(function(q) { return fixed(q.x) + ' ' + fixed(-q.y); }).join('L') + (close ? 'Z' : ''); }).join('');
    }
    // A size in a tab's unit, for a note or the drawing: "6.500", "165.1".
    var lengthText = function(mm, tab) { return qlLength.text(tab || '', mm); };
    var duration = function(seconds) { return seconds ? 'about ' + (seconds < 90 ? Math.max(1, Math.round(seconds)) + ' s' : Math.round(seconds / 60) + ' min') : ''; };
    // "Speed From" and its unit: the units are known once ncSender's settings are.
    function unitLabels(root) {
      root.querySelectorAll('input[data-unit]').forEach(function(input) {
        var label = root.querySelector('label[for="' + input.id + '"]');
        if (!label) return;
        if (!label.dataset.name) label.dataset.name = label.textContent;
        // A speed's unit is a button, which changes it everywhere.
        if (input.getAttribute('data-unit') === 'feed') qlSpeed.label(label, label.dataset.name);
        // A length's is one too, for the lengths of its tab.
        else if (qlLength.tabOf(input)) qlLength.label(label, label.dataset.name, qlLength.tabOf(input));
        else label.textContent = label.dataset.name + ' (' + (state.isImperial ? 'in' : 'mm') + ')';
      });
    }
    // The settings a program of this shape carries, or null.
    function blockOf(gcode, shape) {
      var b64 = '';
      gcode.split(/\r?\n/).forEach(function(line) {
        var m = /^\(QC1 ([A-Za-z0-9+\/=]+)\)\s*$/.exec(line.trim());
        if (m) b64 += m[1];
      });
      try {
        var data = b64 && JSON.parse(decodeURIComponent(escape(atob(b64))));
        return data && data.v === 1 && data.shape === shape && data.settings ? data : null;
      } catch (e) { return null; }   // QuickCut's reader says what's wrong
    }

    // --------------------------------- Markup ---------------------------------
    var nav = document.createElement('button');
    nav.type = 'button';
    nav.className = 'qc-nav-btn';
    nav.setAttribute('data-tab', 'text');
    nav.innerHTML = '<span class="qc-nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7V5h16v2"/><path d="M12 5v14"/><path d="M9 19h6"/></svg></span><span class="qc-nav-label">Text</span>';
    var cutterNav = ROOT.querySelector('.qc-nav-btn[data-tab="cutter"]');
    cutterNav.parentNode.insertBefore(nav, cutterNav.nextSibling);

    var tool = function(id, label, title) { return '<button type="button" class="qlt-tool" id="qlt-' + id + '" title="' + title + '" aria-pressed="false">' + label + '</button>'; };
    var alignIcon = function(a) {
      var x = a === 'left' ? [4, 4, 4] : a === 'center' ? [4, 7, 5] : [4, 10, 6];
      var w = [16, a === 'center' ? 10 : 10, a === 'center' ? 14 : 14];
      return '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M' + x[0] + ' 7h' + w[0] + 'M' + x[1] + ' 12h' + w[1] + 'M' + x[2] + ' 17h' + w[2] + '"/></svg>';
    };
    var middleIcon = '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12h20" stroke-width="1.5" stroke-dasharray="2 3"/><path d="M4 16V8h3.5v8zM10.5 20V4h4v16zM17.5 16V8H21v8z"/></svg>';
    var section = document.createElement('section');
    section.className = 'qc-content';
    section.setAttribute('data-view', 'text');
    section.innerHTML =
      '<header class="qc-panel-header"><div class="qc-panel-title-row"><h2 class="qc-panel-title">Text</h2>' +
      '<p class="qc-panel-sub">Label, engrave or outline text with the laser.</p></div></header>' +
      '<div class="qc-panel qlt-panel"><div class="qlt-stack">' +
        '<div class="qc-header-card">' +
          '<h4 class="qc-header-card-title">Text</h4>' +
          '<div class="qlt-toolbar">' +
            fontBox('qlt-font', 'Font. Single line fonts are drawn with one pass of the beam: the quickest.') +
            '<div class="qlt-size-field qc-field"><label for="qlt-size">Letter Height</label><input class="qc-input" type="text" autocomplete="off" spellcheck="false" id="qlt-size" data-unit="length" min="0.001" step="0.5" title="Height of the capital letters."></div>' +
            '<button type="button" class="qlt-tool qlt-wide" id="qlt-add-font" title="Use a .ttf, .otf or .woff font file of your own. It is kept in this browser.">Add font&hellip;</button>' +
            '<input type="file" id="qlt-font-file" accept=".ttf,.otf,.woff" hidden>' +
          '</div>' +
          '<div class="qlt-toolbar">' +
            '<span class="qlt-group">' + tool('bold', '<b>B</b>', 'Bold') + tool('italic', '<i>I</i>', 'Italic') + tool('underline', '<u>U</u>', 'Underline') + '</span>' +
            '<span class="qlt-group">' + tool('left', alignIcon('left'), 'Align left') + tool('center', alignIcon('center'), 'Align centre') + tool('right', alignIcon('right'), 'Align right') + '</span>' +
            '<span class="qlt-group">' + tool('middle', middleIcon, 'Centre up and down: letters of different heights in a line are centred on the tallest, instead of standing on one baseline') + '</span>' +
            '<span class="qlt-group" id="qlt-style-group">' + tool('fill', 'Fill', 'Engrave the letters solid') + tool('outline', 'Outline', 'Trace the edge of each letter') + '</span>' +
          '</div>' +
          '<div class="qlt-editor" id="qlt-editor"></div>' +
          '<p class="qc-mode-hint" id="qlt-hint">Select words to give them their own font and size (Ctrl+A for all). With only a cursor, a change applies to what you type next.</p>' +
        '</div>' +
        previewCard('qlt', 'text') +
        '<div class="qc-header-card">' +
          '<h4 class="qc-header-card-title">Spacing</h4>' +
          '<div class="qc-row-3">' +
            field('qlt-line', 'Line Spacing', 'type="number" min="0.5" max="4" step="0.1" value="1"', '1 is normal. Larger puts more room between lines.') +
            field('qlt-track', 'Letter Spacing (%)', 'type="number" min="-30" max="200" step="5" value="0"', 'Extra room between letters, as a percentage of their height.') +
            field('qlt-angle', 'Angle (&deg;)', 'type="number" step="1" value="0"', 'Turns the whole text, counter-clockwise.') +
          '</div>' +
        '</div>' +
      '</div></div>' +
      '<div class="qc-panel-footer"><button type="button" class="qc-primary-btn" id="qc-txt-generate">Generate</button></div>';
    var cutterView = ROOT.querySelector('.qc-content[data-view="cutter"]');
    cutterView.parentNode.insertBefore(section, cutterView);

    function fontList() {
      return core.FONTS.map(function(f) { return { id: f.id, name: f.name, group: f.group }; })
        .concat(Object.keys(shared.user).sort().map(function(id) { return { id: id, name: shared.user[id].name, group: 'Your fonts' }; }));
    }
    function fontName(id) { var f = core.fontInfo(id) || shared.user[id]; return f ? f.name : ''; }
    // A font's name as the beam will draw it; null until the font is read.
    function sample(id) {
      if (shared.samples[id]) return shared.samples[id];
      var info = core.fontInfo(id);
      var ready = function(i) { var f = shared.fonts[core.fontFile(i, false, false).file]; return !!(f && f.paths); };
      if (!(info ? ready(info) : shared.user[id] && shared.user[id].font)) return null;
      // The font that stands in for a letter this one lacks may not be read
      // yet: the letter is then left out, and the sample made again later.
      var whole = ready(core.fontInfo(core.DEFAULTS.font));
      var get = whole ? getFont : function(other, bold, italic) { return getFont(id, bold, italic); };
      var chars = Array.from(fontName(id)).map(function(ch) { return { ch: ch, font: id, cap: 10, style: 'fill' }; });
      var set = core.layout([{ align: 'left', cap: 10, chars: chars }], get, { tolerance: 0.1 }), line = set.lines[0];
      var width = 1;
      line.fill.concat(line.strokes).forEach(function(p) { p.forEach(function(q) { if (q.x + 1 > width) width = q.x + 1; }); });
      var made = '<svg class="qlt-sample" viewBox="-0.5 -13.5 ' + fixed(width) + ' 18" style="width:' + Math.round(width * 26 / 18) + 'px">' +
        '<path class="f" d="' + pathData(line.fill, true) + '"/><path class="s" d="' + pathData(line.strokes) + '"/></svg>';
      if (whole || !set.missing.length) shared.samples[id] = made;
      return made;
    }
    // The box a font is chosen in, for fontMenuOf().
    function fontBox(id, title) {
      return '<div class="qlt-fontbox"><input type="text" readonly class="qc-input qlt-font" id="' + id + '" role="combobox" aria-expanded="false" aria-label="Font" title="' + title + '">' +
        '<span class="qlt-font-shown"></span><div class="qlt-font-menu" role="listbox" hidden></div></div>';
    }
    // The menu of a font box: every font, its name drawn in the font itself.
    // before() resolves once fonts can be read; picked(id) when one is chosen.
    var fontMenus = [];
    function fontMenuOf(box, before, picked, failed) {
      var fontInput = box.querySelector('input'), fontMenu = box.querySelector('.qlt-font-menu'), fontShown = box.querySelector('.qlt-font-shown');
      var currentFont = core.DEFAULTS.font, cursor = 0;
      function showFont(id) {
        currentFont = id;
        fontInput.value = id ? fontName(id) : 'Mixed fonts';
        fontShown.innerHTML = (id && sample(id)) || esc(fontInput.value);
      }
      function highlight(index, scroll) {
        var items = fontMenu.querySelectorAll('.qlt-font-item');
        if (!items.length) return;
        cursor = (index + items.length) % items.length;
        items.forEach(function(el, i) { el.classList.toggle('qlt-on', i === cursor); });
        if (scroll) items[cursor].scrollIntoView({ block: 'nearest' });
      }
      function drawMenu() {
        var group = '';
        fontMenu.innerHTML = fontList().map(function(f) {
          var head = f.group === group ? '' : '<div class="qlt-font-group">' + esc(group = f.group) + '</div>';
          return head + '<div class="qlt-font-item" role="option" data-font="' + f.id + '" title="' + esc(f.name) + '" aria-label="' + esc(f.name) + '" aria-selected="' + (f.id === currentFont) + '">' + (sample(f.id) || esc(f.name)) + '</div>';
        }).join('');
      }
      function openMenu() {
        if (!fontMenu.hidden || fontInput.disabled) return;
        var at = fontList().map(function(f) { return f.id; }).indexOf(currentFont);
        fontMenu.hidden = false;
        fontInput.setAttribute('aria-expanded', 'true');
        drawMenu();
        highlight(Math.max(0, at), true);
        before().then(function() {
          return Promise.all(fontList().map(function(f) { return loadRegular(f.id).catch(function() {}); }));
        }).then(function() {
          if (fontMenu.hidden) { showFont(currentFont); return; }
          var top = fontMenu.scrollTop;
          drawMenu();
          fontMenu.scrollTop = top;
          highlight(cursor);
          showFont(currentFont);
        }).catch(failed);
      }
      function closeMenu() {
        fontMenu.hidden = true;
        fontInput.setAttribute('aria-expanded', 'false');
      }
      function pickFont(id) {
        closeMenu();
        picked(id);
      }
      fontInput.addEventListener('mousedown', function() { if (fontMenu.hidden) openMenu(); else closeMenu(); });
      fontInput.addEventListener('blur', closeMenu);
      fontInput.addEventListener('keydown', function(e) {
        var list = fontList(), k = e.key;
        if (k === 'ArrowDown' || k === 'ArrowUp') {
          e.preventDefault();
          if (fontMenu.hidden) openMenu(); else highlight(cursor + (k === 'ArrowDown' ? 1 : -1), true);
        } else if (k === 'Enter' || k === ' ') {
          e.preventDefault();
          if (fontMenu.hidden) openMenu(); else pickFont(list[cursor].id);
        } else if (k === 'Escape' && !fontMenu.hidden) {
          e.preventDefault();
          e.stopPropagation();   // ncSender would close the whole dialog
          closeMenu();
        } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !fontMenu.hidden) {
          // The next font starting with that letter.
          for (var step = 1; step <= list.length; step++) {
            var i = (cursor + step) % list.length;
            if (list[i].name.charAt(0).toLowerCase() === k.toLowerCase()) { highlight(i, true); break; }
          }
        }
      });
      // The box keeps the focus while the menu is clicked or scrolled.
      fontMenu.addEventListener('mousedown', function(e) { e.preventDefault(); });
      fontMenu.addEventListener('click', function(e) {
        var item = e.target.closest('.qlt-font-item');
        if (item) pickFont(item.getAttribute('data-font'));
      });
      var menu = { show: showFont, get: function() { return currentFont; }, redraw: function() { if (!fontMenu.hidden) drawMenu(); } };
      fontMenus.push(menu);
      showFont(currentFont);
      return menu;
    }
    var showFont = fontMenuOf(section.querySelector('.qlt-fontbox'), function() { return ready(); }, function(id) {
      ready().then(function() { return loadFont(id); }).then(function() { applyFormat('qlfont', id); })
        .catch(function(err) { note(err.message, true); });
    }, function(err) { note(err.message, true); }).show;

    // ------------------------------- Libraries -------------------------------
    function fetchFile(name, as) {
      return fetch(FILES + encodeURIComponent(name)).then(function(r) {
        if (!r.ok) throw new Error(name + ' is missing from the plugin (' + r.status + ')');
        return r[as]();
      });
    }
    function addScript(source) {
      var s = document.createElement('script');
      s.textContent = source;
      document.head.appendChild(s);
    }
    function loadLibraries() {
      return shared.libs || (shared.libs = Promise.all([
        fetchFile('vendor/quill.js', 'text'), fetchFile('vendor/quill.snow.css', 'text'), fetchFile('vendor/opentype.min.js', 'text')
      ]).then(function(got) {
        var style = document.createElement('style');
        style.textContent = got[1];
        document.head.appendChild(style);
        addScript(got[0]);
        addScript(got[2]);
        registerFormats();
      }).catch(function(err) { shared.libs = null; throw err; }));
    }
    // What the editor shows for each of our formats. These stay registered
    // after the dialog closes, so they use nothing from this opening of it.
    function registerFormats() {
      var Parchment = window.Quill.import('parchment');
      var make = function(name, show, scope) {
        var Format = class extends Parchment.Attributor {
          add(node, value) { if (!super.add(node, value)) return false; show(node, value); return true; }
          remove(node) { super.remove(node); show(node, null); }
        };
        var registered = {};
        registered['formats/' + name] = new Format(name, 'data-' + name, { scope: scope || Parchment.Scope.INLINE });
        window.Quill.register(registered, true);
      };
      make('qlfont', function(node, id) { node.style.fontFamily = id ? '"qlt-' + id + '", ' + (/script/.test(id) ? 'cursive' : /serif/.test(id) ? 'serif' : 'sans-serif') : ''; });
      make('qlsize', function(node, mm) { node.style.fontSize = mm ? Math.max(13, Math.min(96, mm * 2.4)) + 'px' : ''; });
      // On the line, as its alignment is; text-tab.css shows it.
      make('qlvalign', function() {}, Parchment.Scope.BLOCK);
      make('qlstyle', function(node, style) { if (style) node.setAttribute('data-look', style); else node.removeAttribute('data-look'); });
    }

    // --------------------------------- Fonts ---------------------------------
    function face(id, data, weight, style) {
      var f = new FontFace('qlt-' + id, data, { weight: weight, style: style });
      return f.load().then(function(loaded) { document.fonts.add(loaded); }, function() {});
    }
    function loadFile(info, id, file) {
      if (!shared.fonts[file]) {
        shared.fonts[file] = info.single
          ? fetchFile('fonts/' + file, 'text').then(function(svg) { return core.strokeFont(svg); })
          : fetchFile('fonts/' + file, 'arrayBuffer').then(function(data) {
            var font = core.outlineFont(window.opentype.parse(data.slice(0)));
            return face(id, data, /-700-/.test(file) ? '700' : '400', /-italic/.test(file) ? 'italic' : 'normal').then(function() { return font; });
          });
        shared.fonts[file] = shared.fonts[file].then(function(font) { shared.fonts[file] = font; return font; },
          function(err) { delete shared.fonts[file]; throw err; });
      }
      return Promise.resolve(shared.fonts[file]);
    }
    // Enough of a font to show its name in the menu.
    function loadRegular(id) {
      var info = core.fontInfo(id);
      return info ? loadFile(info, id, core.fontFile(info, false, false).file) : loadFont(id);
    }
    // A single line font made into a web font, so the editor shows it as it
    // is: its strokes given a little width.
    function strokeFace(id, font) {
      var ot = window.opentype, cap = font.capUnits, upm = Math.round(cap / 0.7);
      var glyphs = [new ot.Glyph({ name: '.notdef', advanceWidth: Math.round(font.advance(' ')), path: new ot.Path() })];
      font.chars.forEach(function(ch) {
        if (Array.from(ch).length !== 1) return;
        var path = new ot.Path(), code = ch.codePointAt(0);
        core.thicken(font.paths(ch, cap / 150), cap * 0.045).forEach(function(shape) {
          shape.forEach(function(p, i) { path[i ? 'lineTo' : 'moveTo'](Math.round(p.x), Math.round(p.y)); });
          path.close();
        });
        glyphs.push(new ot.Glyph({ name: 'u' + code.toString(16), unicode: code, advanceWidth: Math.round(font.advance(ch)), path: path }));
      });
      var made = new ot.Font({ familyName: 'qlt-' + id, styleName: 'Regular', unitsPerEm: upm,
        ascender: Math.round(upm * 0.8), descender: -Math.round(upm * 0.2), glyphs: glyphs });
      return face(id, made.toArrayBuffer(), '400', 'normal');
    }
    // Reads a font and all its styles, once. shared.fonts[file] is then ready.
    function loadFont(id) {
      var info = core.fontInfo(id);
      if (!info) {
        var mine = shared.user[id];
        if (!mine) return Promise.resolve();
        if (!mine.font) { mine.font = core.outlineFont(window.opentype.parse(mine.data.slice(0))); face(id, mine.data.slice(0), '400', 'normal'); }
        return Promise.resolve();
      }
      var files = {};
      [false, true].forEach(function(b) { [false, true].forEach(function(i) { files[core.fontFile(info, b, i).file] = true; }); });
      return Promise.all(Object.keys(files).map(function(file) { return loadFile(info, id, file); })).then(function(got) {
        if (!info.single) return;
        return shared.faces[id] || (shared.faces[id] = Promise.resolve().then(function() { return strokeFace(id, got[0]); })
          .catch(function(err) { console.warn('[QuickLaser] the editor cannot show ' + info.name + ':', err); }));
      });
    }
    // A font for another tab's writing (Ruler, Grid), in its regular style.
    // An outline font needs opentype, which comes with the editor's libraries.
    function labelFont(id) {
      var info = core.fontInfo(id);
      if (info) return (info.single ? Promise.resolve() : loadLibraries()).then(function() { return loadFile(info, info.id, core.fontFile(info, false, false).file); });
      // One of your own fonts; the usual one if it has gone.
      return fontsReady().then(function() { return loadFont(id); }).then(function() {
        return (shared.user[id] && shared.user[id].font) || labelFont('line-readability');
      });
    }
    // The same in a weight and slant: { font, fauxItalic }, as layout takes it.
    // Bold only where the font has it; italic slanted where it has none.
    function labelFace(id, bold, italic) {
      var info = core.fontInfo(id);
      if (!info) return labelFont(id).then(function(font) { return { font: font, fauxItalic: !!italic }; });
      var f = core.fontFile(info, bold, italic);
      return (info.single ? Promise.resolve() : loadLibraries()).then(function() { return loadFile(info, info.id, f.file); })
        .then(function(font) { return { font: font, fauxItalic: f.fauxItalic }; });
    }
    // What another tab's font menu needs before it reads fonts: the libraries
    // and your own fonts, without the editor.
    var usersRead = null;
    function fontsReady() { return loadLibraries().then(function() { return usersRead || (usersRead = loadUserFonts()); }); }
    function getFont(id, bold, italic) {
      var info = core.fontInfo(id);
      if (!info && shared.user[id] && shared.user[id].font) return { font: shared.user[id].font, fauxItalic: italic };
      var f = core.fontFile(info || core.fontInfo(core.DEFAULTS.font), bold, italic);
      return { font: shared.fonts[f.file], fauxItalic: f.fauxItalic };
    }

    // Fonts added from a file are kept by this browser.
    function fontStore(mode, work) {
      return new Promise(function(resolve, reject) {
        var open = indexedDB.open(USER_FONTS_DB, 1);
        open.onupgradeneeded = function() { open.result.createObjectStore('fonts', { keyPath: 'id' }); };
        open.onerror = function() { reject(open.error); };
        open.onsuccess = function() {
          var tx = open.result.transaction('fonts', mode), result = work(tx.objectStore('fonts'));
          tx.oncomplete = function() { open.result.close(); resolve(result && result.result); };
          tx.onerror = function() { reject(tx.error); };
        };
      });
    }
    function loadUserFonts() {
      return fontStore('readonly', function(store) { return store.getAll(); }).then(function(all) {
        (all || []).forEach(function(f) { if (!shared.user[f.id]) shared.user[f.id] = { name: f.name, data: f.data }; });
        fontMenus.forEach(function(m) { m.redraw(); });
      }).catch(function(err) { console.warn('[QuickLaser] your fonts could not be read:', err); });
    }
    section.querySelector('#qlt-add-font').addEventListener('click', function() { section.querySelector('#qlt-font-file').click(); });
    section.querySelector('#qlt-font-file').addEventListener('change', function() {
      var file = this.files && this.files[0], input = this;
      if (!file) return;
      file.arrayBuffer().then(function(data) {
        return ready().then(function() {
          var parsed = window.opentype.parse(data.slice(0));
          var name = file.name.replace(/\.(ttf|otf|woff)$/i, '');
          var id = 'user-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          shared.user[id] = { name: name, data: data, font: core.outlineFont(parsed) };
          delete shared.samples[id];
          return face(id, data.slice(0), '400', 'normal').then(function() {
            applyFormat('qlfont', id);
            return fontStore('readwrite', function(store) { store.put({ id: id, name: name, data: data }); });
          });
        });
      }).catch(function(err) { alert('That font file could not be read: ' + err.message); }).then(function() { input.value = ''; });
    });

    // --------------------------------- Editor ---------------------------------
    var defaultCap = function() { return state.isImperial ? 12.7 : core.DEFAULTS.cap; };
    function ready() {
      if (quill) return Promise.resolve();
      return opening || (opening = loadLibraries()
        .then(loadUserFonts)
        .then(function() { return Promise.all([loadFont(core.DEFAULTS.font)].concat(fontsIn(saved && saved.doc).map(loadFont))); })
        .then(function() {
          quill = new window.Quill(section.querySelector('#qlt-editor'), {
            formats: ['bold', 'italic', 'underline', 'align', 'qlvalign', 'qlfont', 'qlsize', 'qlstyle'],
            modules: { toolbar: false, history: { userOnly: true } },
            placeholder: 'Type your text…'
          });
          // Text with no size of its own shows at the default height.
          quill.root.style.fontSize = defaultCap() * 2.4 + 'px';
          if (saved && saved.doc) quill.setContents(saved.doc, 'silent');
          quill.history.clear();
          quill.on('text-change', function() { showFormat(); renderSoon(); saveSoon(); });
          quill.on('selection-change', function(range) { if (range) showFormat(); });
          showFormat();
        })
        .catch(function(err) {
          opening = null;
          note('The text editor could not start: ' + err.message, true);
          throw err;
        }));
    }
    function fontsIn(doc) {
      var ids = {};
      ((doc && doc.ops) || []).forEach(function(op) { if (op.attributes && op.attributes.qlfont) ids[op.attributes.qlfont] = true; });
      return Object.keys(ids);
    }
    function paragraphs() {
      var ops = quill.getContents().ops.map(function(op) {
        if (typeof op.insert !== 'string' || (op.attributes && op.attributes.qlsize)) return op;
        return { insert: op.insert, attributes: Object.assign({ qlsize: String(defaultCap()) }, op.attributes) };
      });
      return core.paragraphsFromDelta(ops);
    }

    // As in a word processor: the selected words, or with only a cursor, what
    // is typed next. Alignment goes to the lines of either.
    function applyFormat(name, value) {
      if (!quill) return;
      var range = quill.getSelection(true);
      quill.format(name, value, 'user');
      if (name !== 'align' && name !== 'qlvalign' && !range.length && quill.getText().trim()) {
        say('This applies to what you type next. To change text that\u2019s there, select it first (Ctrl+A for all).');
      }
      showFormat(name, value);
      renderSoon();
      saveSoon();
    }
    var HINT = 'Select words to give them their own font and size (Ctrl+A for all). With only a cursor, a change applies to what you type next.';
    var hintTimer = null;
    function say(text) {
      var el = section.querySelector('#qlt-hint');
      clearTimeout(hintTimer);
      el.textContent = text;
      hintTimer = setTimeout(function() { el.textContent = HINT; }, 5000);
    }
    var lastFormat = {};
    // The toolbar shows what the selection has; blank where it's mixed.
    function showFormat(name, value) {
      if (!quill) return;
      var range = quill.getSelection();
      var format = range ? quill.getFormat(range) : lastFormat;
      if (name && !(range && range.length)) { format = Object.assign({}, format); format[name] = value; }
      if (!range && quill.getLength() > 1 && !name) format = quill.getFormat(0, 1);
      lastFormat = format;
      var one = function(v, fallback) { return Array.isArray(v) ? '' : v || fallback; };
      var font = one(format.qlfont, core.DEFAULTS.font);
      showFont(font);
      var cap = one(format.qlsize, defaultCap());
      var size = section.querySelector('#qlt-size');
      if (document.activeElement !== size) size.value = cap === '' ? '' : qlLength.shown('text', Number(cap));
      var info = core.fontInfo(font);
      var press = function(id, on, off) {
        var b = section.querySelector('#qlt-' + id);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.disabled = !!off;
      };
      press('bold', format.bold === true, info ? !info.bold : !!shared.user[font]);
      press('italic', format.italic === true);
      press('underline', format.underline === true);
      ['left', 'center', 'right'].forEach(function(a) { press(a, one(format.align, 'left') === a); });
      press('middle', format.qlvalign === 'middle');
      var single = !!(info && info.single);
      press('fill', !single && one(format.qlstyle, 'fill') === 'fill', single);
      press('outline', !single && format.qlstyle === 'outline', single);
    }

    // Buttons leave the selection where it is.
    section.querySelectorAll('.qlt-tool').forEach(function(b) { b.addEventListener('mousedown', function(e) { e.preventDefault(); }); });
    ['bold', 'italic', 'underline'].forEach(function(name) {
      section.querySelector('#qlt-' + name).addEventListener('click', function() { applyFormat(name, this.getAttribute('aria-pressed') !== 'true'); });
    });
    ['left', 'center', 'right'].forEach(function(a) {
      section.querySelector('#qlt-' + a).addEventListener('click', function() { applyFormat('align', a === 'left' ? false : a); });
    });
    section.querySelector('#qlt-middle').addEventListener('click', function() { applyFormat('qlvalign', this.getAttribute('aria-pressed') === 'true' ? false : 'middle'); });
    ['fill', 'outline'].forEach(function(s) {
      section.querySelector('#qlt-' + s).addEventListener('click', function() { applyFormat('qlstyle', s); });
    });
    var sizeChanged = function() {
      var mm = qlLength.mm('qlt-size');
      if (mm > 0 && mm <= 1000) applyFormat('qlsize', String(+mm.toFixed(3)));
    };
    section.querySelector('#qlt-size').addEventListener('change', sizeChanged);

    // ----------------------------- The other fields -----------------------------
    var originAt = originPicker(section, 'qlt', 'center', function() { renderSoon(); saveSoon(); });
    ['line', 'track', 'angle', 'offx', 'offy'].forEach(function(id) {
      var el = section.querySelector('#qlt-' + id);
      ['input', 'change'].forEach(function(ev) { el.addEventListener(ev, function() { renderSoon(); saveSoon(); }); });
    });
    onResize(section.querySelector('#qlt-preview'), function() { if (state.currentTab === 'text') renderSoon(); });
    // The estimate follows the machine's acceleration and speeds, once it has said them.
    qlAccel.then(function() { if (rootAlive() && state.currentTab === 'text') renderSoon(); });
    qlFill.onChange(function() { if (state.currentTab === 'text') renderSoon(); });
    // Inches or mm for this tab's lengths: the rulers and sizes follow.
    qlLength.onChange(function(tab) { if (tab === 'text') renderSoon(); });
    // The Beam Width, from the shared Laser card, changes the fill.
    ['input', 'change'].forEach(function(ev) { $('qc-laser-beam').addEventListener(ev, function() { if (state.currentTab === 'text') renderSoon(); }); });

    function options() {
      var beam = displayToMm(num('qc-laser-beam', 0));
      return {
        lineSpacing: num('qlt-line', 1), letterSpacing: num('qlt-track', 0), angle: num('qlt-angle', 0),
        origin: originAt.get(), offsetX: qlLength.mm('qlt-offx'), offsetY: qlLength.mm('qlt-offy'),
        beam: beam > 0 ? beam : 0.1, fill: qlFill.get()
      };
    }

    // -------------------------------- Settings --------------------------------
    // Lengths are kept in mm, so a change of the app's units keeps them.
    function settings() {
      var o = options();
      return {
        doc: quill ? quill.getContents() : saved && saved.doc,
        lineSpacing: o.lineSpacing, letterSpacing: o.letterSpacing, angle: o.angle,
        origin: o.origin, offsetX: o.offsetX, offsetY: o.offsetY
      };
    }
    function applySettings(s) {
      saved = s;
      var set = function(id, v) { if (v != null && isFinite(v)) section.querySelector('#qlt-' + id).value = v; };
      set('line', s.lineSpacing); set('track', s.letterSpacing); set('angle', s.angle);
      set('offx', qlLength.shown('text', s.offsetX || 0)); set('offy', qlLength.shown('text', s.offsetY || 0));
      originAt.set(s.origin);
      if (quill && s.doc) {
        Promise.all(fontsIn(s.doc).map(loadFont)).then(function() { quill.setContents(s.doc, 'silent'); showFormat(); renderSoon(); });
      }
    }
    function saveSoon() {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(function() {
        if (!rootAlive() || !quill) return;
        saved = settings();
        persistSettings({ text: saved });
      }, 800);
    }

    // --------------------------------- Preview ---------------------------------
    function note(text, bad) {
      var el = section.querySelector('#qlt-note');
      el.textContent = text;
      el.classList.toggle('qlt-bad', !!bad);
    }
    function renderSoon() {
      clearTimeout(renderTimer);
      renderTimer = setTimeout(function() { render().catch(function(err) { note(err.message, true); }); }, 120);
    }
    // Builds the paths and draws them. job is null when there is nothing.
    function render() {
      var run = ++renderRun;
      return ready().then(function() {
        var text = paragraphs(), need = {};
        text.forEach(function(p) { p.chars.forEach(function(c) { need[c.font] = true; }); });
        need[core.DEFAULTS.font] = true;
        return Promise.all(Object.keys(need).map(loadFont)).then(function() {
          if (run !== renderRun || !rootAlive()) return;
          job = null;
          var built = core.build(text, getFont, options());
          if (built.box) job = built;
          draw(built);
        });
      });
    }
    function draw(built) {
      var svg = section.querySelector('#qlt-preview');
      if (!built.box) {
        svg.innerHTML = '';
        svg.setAttribute('viewBox', '0 0 100 30');
        note(built.missing.length ? 'No font here has: ' + built.missing.join(' ') : 'Type some text above.', built.missing.length);
        return;
      }
      var b = built.box;
      paint(svg, b, function(f) {
        return '<rect class="qlt-extent" x="' + fixed(b.x0) + '" y="' + fixed(-b.y1) + '" width="' + fixed(b.x1 - b.x0) + '" height="' + fixed(b.y1 - b.y0) + '"/>' +
          '<path class="qlt-filled" d="' + pathData(built.shapes, true) + '"/>' +
          '<path class="qlt-lines" style="stroke-width:' + fixed(Math.max(options().beam, f.px * 1.2)) + '" d="' + pathData(built.lines) + '"/>';
      });
      var feed = num('qc-laser-feed', 0) * (state.isImperial ? 25.4 : 1);
      var seconds = core.runSeconds(built, feed, num('qc-laser-passes', 1), qlFill.get(), qlAccel.get());
      note(lengthText(b.x1 - b.x0, 'text') + ' × ' + lengthText(b.y1 - b.y0, 'text') + qlLength.unit('text') +
        (seconds ? ' · ' + duration(seconds) : '') +
        (built.missing.length ? ' · left out, no font has: ' + built.missing.join(' ') : ''), built.missing.length);
    }

    // -------------------------------- Generate --------------------------------
    // QuickCut's own lift line, for this machine's Safe Z.
    function liftLine() {
      var probe = makeQuickCutGenerator(state.isImperial).generateSlotProgram(Object.assign({}, readCommonParams(), {
        slotType: 'straight', length: 10, width: 5, angleDeg: 0, cutType: 'center', origin: 'center', depth: 1, depthOfCut: 1,
        isImperial: state.isImperial, safeZHeightMm: state.safeZHeightMm, safeZCommand: state.safeZCommand,
        machineTopZMm: state.machineTopZmm, laserLift: true
      }));
      var line = probe.split('\n').filter(function(l) { return /; Lift to safe Z$/.test(l); })[0];
      if (!line) throw new Error('the lift to Safe Z could not be worked out; turn Lift to Safe Z off');
      return line;
    }
    function programName(text) {
      var slug = text.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);
      return 'QuickLaser-Text' + (slug ? '_' + slug : '') + '.nc';
    }
    section.querySelector('#qc-txt-generate').addEventListener('click', function() {
      (async function() {
        await refreshWco();
        if (!validateAll()) return;
        await render();
        if (!job) { note('Type some text first.', true); return; }
        var common = readCommonParams();
        var text = quill.getText().trim(), o = options();
        var gcode = core.gcode(job, {
          imperial: state.isImperial, feedRate: common.feedRate, power: common.spindleRpm, passes: common.passes,
          beam: common.bitDiameter, fill: o.fill,
          mistM7: common.mistM7, floodM8: common.floodM8,
          liftLine: common.laserLift ? liftLine() : '', text: text
        });
        var block = saveSettings({ shape: 'text', mistM7: common.mistM7, floodM8: common.floodM8, spindleRpm: common.spindleRpm });
        block.settings = Object.assign(settings(), { fill: o.fill });
        persistSettings({ text: settings() });
        gcode += settingsBlock(block);
        var res = await loadGcodeIntoVisualizer(gcode, programName(text));
        if (!res.ok) throw new Error('load failed: ' + res.status);
        setTimeout(function() { window.postMessage({ type: 'close-plugin-dialog' }, '*'); }, 100);
      })().catch(function(err) { alert('QuickLaser Generate failed: ' + err.message); });
    });

    // ------------------------------ QuickCut's hooks ------------------------------
    var qcSwitchTab = switchTab;
    switchTab = function(target) {
      var out = qcSwitchTab.apply(this, arguments);
      if (target === 'text') render().catch(function(err) { note(err.message, true); });
      return out;
    };
    // The Laser card's changes are kept from this tab too.
    AUTOSAVE_READERS.text = function() {
      return { mistM7: $('qc-mist').checked, floodM8: $('qc-flood').checked, spindleRpm: num('qc-rpm', 0), spindleDelay: num('qc-delay', 0) };
    };
    // Load: a text program brings its text back.
    var qcReadSettingsBlock = readSettingsBlock;
    readSettingsBlock = function(gcode) {
      return blockOf(gcode, 'text') || qcReadSettingsBlock(gcode);
    };
    var qcHydrate = hydrateSavedSettings;
    hydrateSavedSettings = function(loaded) {
      var out = qcHydrate.apply(this, arguments);
      unitLabels(section);
      var from = loaded || initialConfig || {};
      if (from.text) applySettings(from.text);
      return out;
    };

    try {
      HELP_TOPICS.text = { name: 'Text', notes: [
        'Type in the box. Select words to give them their own <strong>font</strong>, <strong>Letter Height</strong>, bold, italic, underline or style. With only a cursor, a change applies to what you type next; Ctrl+A selects everything.',
        '<strong>Centre up and down</strong>, beside the alignment, centres letters of different heights in a line on the tallest, as in a monogram, instead of standing them on one baseline.',
        '<strong>Single line</strong> fonts are drawn with one stroke of the beam, the quickest for labels. Other fonts are <strong>Fill</strong> (engraved solid) or <strong>Outline</strong> (their edges traced).',
        '<strong>Fill Settings</strong>, in the Laser column, has <strong>Line Interval</strong> and <strong>Lines per Inch</strong>, two ways of saying how close the lines run (254 to the inch is 0.1 mm apart; fewer is faster and lighter), Bi-directional Fill, Cross-Hatch, Overscanning, Scan Angle and what is filled together, as in LightBurn.',
        'Under <strong>Overscan</strong>, Fill Settings says how much this machine needs to be at the Feed Rate when it starts to burn, worked out from its acceleration (grblHAL&rsquo;s <kbd>$120</kbd> and <kbd>$121</kbd>), with a button that sets it. With too little, a line starts and ends slower than the speed set; <kbd>M4</kbd> lowers the power to match, so it burns evenly, but the job runs slower than it says.',
        '<strong>Add font</strong> takes a .ttf, .otf or .woff file of your own. It is kept in this browser only.',
        'Pick the <strong>Origin</strong> point of the text that sits at X0 Y0, then move it with the offsets.',
        'Fill and lines use the same <strong>Laser Power</strong> and <strong>Feed Rate</strong>. The program uses M4, so the power follows the speed and corners don&rsquo;t burn deeper.'
      ] };
      HELP_ORDER.splice(HELP_ORDER.indexOf('cutter'), 0, 'text');
    } catch (e) { console.warn('[QuickLaser] no Help for Text:', e); }

    // For Export: what is laid out now, or null.
    function made() { return render().then(function() { return job && Object.assign({ words: quill.getText().trim() }, job); }); }

    return { core: core, ready: ready, render: render, made: made, settings: settings, labelFont: labelFont, labelFace: labelFace, ui: {
      fontBox: fontBox, fontMenu: function(box, picked, failed) { return fontMenuOf(box, fontsReady, picked, failed); },
      field: field, previewCard: previewCard, originPicker: originPicker, paint: paint, onResize: onResize, pathData: pathData,
      lengthText: lengthText, duration: duration, blockOf: blockOf, unitLabels: unitLabels, liftLine: liftLine, fetchFile: fetchFile, fixed: fixed
    } };
  })();
