  // ============================== QuickLaser ==============================
  // Put here by quicklaser/build.cjs, just before init(): a modified version
  // of ncSender's QuickCut (GPL-3.0) in which a laser is the only tool.
  // The functions below replace QuickCut's own, which stay as they are in the
  // sources so that QuickCut's updates merge cleanly. tests/quicklaser.test.cjs
  // checks that each one still exists.
  laserOn = function() { return true; };
  // There is no bit, so nothing comes from the tool table: no tool change, no
  // flute length, no diameter but the Beam Width.
  laserFromTool = function() { return false; };
  bitToolInfo = function() { return { type: '', name: '', fluteMm: 0 }; };
  bitToolNumber = function() { return 0; };
  state.laserPick = true;
  // QuickCut's Corner Radius: its depth and finishing passes are a bit's, and it
  // has no laser fields. Hidden, as Drill and the others are.
  LASER_NO_TABS.corner = 'Corner rounds the stock with a bit, in depth passes and a finishing pass.';

  // QuickCut's words, for a laser. Only phrases that mean the tool ("a bit"
  // may just mean "a little").
  function beamWords(s) {
    return String(s)
      // No corner relief with a beam.
      .replace(/ With (<strong>)?Corner Relief[^.]*\./g, '')
      .replace(/\bBit Diameter\b/g, 'Beam Width')
      .replace(/\bbit diameter\b/g, 'beam width')
      .replace(/\bone bit radius\b/g, 'half a beam')
      .replace(/\b([Tt]he) bit radius\b/g, '$1 beam’s radius')
      .replace(/\bbit radius\b/g, 'half the beam')
      .replace(/\bbit(’|'|&rsquo;)s\b/g, 'beam$1s')
      .replace(/\b([Tt]he|[Tt]hat|[Ii]ts|own) bit\b/g, '$1 beam');
  }
  // The tooltips in the page.
  ROOT.querySelectorAll('[title]').forEach(function(el) { el.setAttribute('title', beamWords(el.getAttribute('title'))); });

  // Help keeps to what a laser can use. Never worth a broken dialog: if
  // QuickCut reshapes its help, QuickCut's own is shown until this follows.
  try {
    (function() {
      // A help note without its bit-only parts, or '' if nothing is left.
      var laserNote = function(n) {
        if (n.indexOf(HELP_CHAMFER) === 0 || /^<strong>Finish Pass</.test(n)) return '';
        [HELP_DEPTH, HELP_CORNER_RELIEF, HELP_TABS].forEach(function(part) { n = n.split(part).join(''); });
        n = n.replace(/, going back and forth one (<strong>)?Depth of Cut(<\/strong>)? at a time/, '')
          .replace(/; (<strong>)?Corner Relief(<\/strong>)? doesn(’|'|&rsquo;)t apply/, '');
        return beamWords(n.split(/(?<=\.)(?<!e\.g\.|i\.e\.) +/).filter(function(sentence) {
          return !/\bhelix\b|\bplung|V-bit|rigid machine|depth passes|air carve|Corner Relief/i.test(sentence);
        }).join(' ')).trim();
      };
      Object.keys(HELP_TOPICS).forEach(function(k) {
        HELP_TOPICS[k].notes = HELP_TOPICS[k].notes.map(laserNote).filter(Boolean);
      });
      for (var i = HELP_ORDER.length - 1; i >= 0; i--) {
        if (LASER_NO_TABS[HELP_ORDER[i]]) HELP_ORDER.splice(i, 1);
      }
      // No field tips from the cards a laser doesn't show.
      var quickCutGroups = collectHelpTips;
      collectHelpTips = function(root) {
        return quickCutGroups(root).filter(function(g) { return !/^(Chamfer|Depth)$/.test(g.title); });
      };
      var quickCutTips = helpTips;
      helpTips = function(tips) {
        // Not the hidden Tool card's: there's no tool table here.
        return quickCutTips(tips.filter(function(t) { return !/tool table/i.test(t.tip) && t.name !== 'Finish Pass'; })
          .map(function(t) { return { name: beamWords(t.name), tip: beamWords(t.tip) }; }));
      };
      HELP_SHARED.tool = { title: 'Laser and saving', notes: [
        'The program <em>never moves Z</em>, so the beam cuts from wherever Z is when you press Run: focus the laser on the work first. <strong>Lift to Safe Z at End</strong> adds the one Z move, after the laser is off.',
        '<strong>Laser Power</strong> is a percent of the laser&rsquo;s full power, here and everywhere else in QuickLaser. What S that is in the program is said once, under the box: 100% is the max S of the laser&rsquo;s spindle, the one picked for it in ncSender under <strong>Edit Laser</strong>, in the Tool Library. <strong>Feed Rate</strong> is the speed of every cut. <strong>Passes</strong> cuts the whole shape again at the same Z.',
        '<strong>Beam Width</strong> is the width of the cut: an Outer cut runs half a beam outside the shape and an Inner one half a beam inside, so the size you type is the finished size.',
        'The beam comes on with <code>M3</code> and off with <code>M5</code>. grblHAL needs laser mode (<code>$32=1</code>) so that rapids keep it off.',
        'Each tab remembers the values you last generated with.',
        '<strong>Save to File Manager</strong> also saves each program to File Manager &rsaquo; QuickLaser, and <strong>Load</strong> fills a tab from one of those programs.' ] };
      helpDocsCard = function() {
        return helpCard('More detail', '<p>Shapes, patterns and typing units work as they do in QuickCut. Its page in the ncSender manual explains them: ' +
          '<a href="' + HELP_DOCS + '" target="_blank" rel="noopener">' + HELP_DOCS + '</a></p>');
      };
    })();
  } catch (e) { console.warn('[QuickLaser] help left as QuickCut\'s:', e); }
