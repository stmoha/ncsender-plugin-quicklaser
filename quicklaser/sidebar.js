  // =========================== QuickLaser: sidebar ===========================
  // One flat list: Cutter and Test Grid, then QuickCut's shapes, then Text,
  // Artwork, Ruler and Grid.
  // Put into the dialog by quicklaser/build.cjs after those two tabs, and
  // done to the built page only, so that config.html keeps QuickCut's sidebar
  // and its updates merge cleanly. A shape QuickCut adds to its Shapes group
  // joins the list by itself.
  (function() {
    var nav = ROOT.querySelector('.qc-sidebar-nav');
    var toggle = ROOT.querySelector('#qc-shapes-toggle'), group = ROOT.querySelector('#qc-shapes-sub');
    if (!nav || !toggle || !group) return;   // QuickCut reworked it: leave it be
    group.querySelectorAll('.qc-nav-btn').forEach(function(b) { nav.appendChild(b); });
    toggle.style.display = group.style.display = 'none';
    var tab = function(name) { return nav.querySelector('.qc-nav-btn[data-tab="' + name + '"]'); };
    nav.insertBefore(tab('testgrid'), nav.firstChild);
    nav.insertBefore(tab('cutter'), nav.firstChild);
    nav.appendChild(tab('text'));
    nav.appendChild(tab('art'));
    nav.appendChild(tab('ruler'));
    nav.appendChild(tab('graph'));
  })();
