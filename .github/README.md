# QuickLaser

The laser version of [QuickCut](https://github.com/siganberg/ncsender-plugin-quickcut), ncSender's G-code generator for common shapes. Cut, score or fill shapes, patterns and parting cuts with a laser.

**Beta.** The dialog and the G-code are covered by automated tests, and it has been working well on a real laser in its author's tests, though not yet on many machines. Look over the program and do a dry run with the laser off before you cut.

## What it does

It works like LightBurn: the program **never moves Z**, so wherever Z is when you press Run is where the beam cuts from. Focus the laser on the work first. There are no plunges, hops or depth passes, and no spindle.

- **Shapes:** Rectangle, Circle, Triangle, Ellipse, Polygon, Star, Slot, Arc Slot, Trapezoid, Arch and Pointed Arch, with patterns.
- **Cutter:** a straight parting cut to an exact size. **Cut Direction** says which way the beam runs along the cut (Left to Right, Right to Left, Front to Back, Back to Front), or Back and Forth to turn round each pass. A **Target Size** of 0 cuts on the line X or Y was zeroed on, with the edge of the cut on it.
- **Text:** formatted text to engrave, outline or write with single strokes. See below.
- **Artwork:** a drawing from an SVG file, each colour in it filled, followed as a line or cut. See below.
- **Ruler:** rulers, tapes and drawing scales, with a scale of its own on each edge. See below.
- **Grid:** graph paper burned onto the material: square, with heavier lines, isometric or dots. See below.
- **Test Grid:** squares at stepped speeds and powers, to find the settings for a material. See below.
- **Laser Power (%)** is a percent of the laser's full power, as is every power in QuickLaser: the Test Grid's, Material Settings', the labels burned on a test card. What S that is in the program is said in one place, under the box: 100% is the laser's own max S. On a machine with a router and a laser that is not `$30` (the router's top speed) but the laser spindle's: the spindle picked in ncSender Pro under **Edit Laser**, in the Tool Library, and `$730` if it is grblHAL's PWM2. Where the machine doesn't say, S1000 is taken and the line says so. Saved settings and programs keep the S.
- **Material Settings** gives a best guess at power, speed and passes for a material, its thickness and the laser's optical power, for a cut, a scored line or a fill; **Use** puts one in the Laser card. The numbers are ncsender-laser-feeds', worked out from laser makers' charts and not tested on your laser: try them on scrap, or burn a Test Grid around them. **Fastest Line** and **Fastest Fill** there are the speeds a guess is held to, with the power turned down to give the same burn: they start at 3000 and 6000 mm/min, which suit a heavy gantry, and a machine that draws cleanly faster does the same job in less time with them raised (a Test Grid shows where lines start to wobble). Neither goes over the machine's max feed.
- **Feed Rate** is the speed of every cut. The unit beside it, and beside every other speed in QuickLaser, is a button: tap it to go through in/min, in/s, mm/s and mm/min, whatever units the machine uses. Every speed changes with it, typed or shown, and the choice is kept. A speed can also be typed with its own unit (`20mm/s`, `100ipm`). The program is the same either way: its `F` is its own units a minute.
- **Lengths** have the same button, between inches and mm, on the Text, Artwork, Ruler, Grid and Test Grid tabs and for the laser's own lengths. Each tab keeps its own unit, so a metric ruler is set up in mm on a machine that runs in inches; **Beam Width**, Fill's Line Interval, the material's Thickness and the Scanning Offset share one. The numbers are converted, the choice is kept, and the program stays in the machine's units. The shapes keep the machine's units. A length typed with its own unit (`150mm`, `1/4"`) is read as that anywhere.
- **Passes** cuts the whole shape that many times at the same focus.
- **Beam Width** is the width of the cut. Outside cuts run half a beam outside the shape and Inside cuts half a beam inside, so the size you type is the finished size.
- **Fill** engraves inside a shape, in place of QuickCut's Pocket. See below.
- **Air Assist** is the Mist (M7) and Flood (M8) outputs.
- **Lift to Safe Z at End** adds one move once the laser is off, the only Z in the program.
- The previews show the beam as a red dot with a short trail, and the cut at the beam's true width.
- The dialog shows as soon as it is set up. Tap the version number under the title to see how long that took, step by step.

The beam comes on with `M3` at the start and off with `M5` at the end. grblHAL needs laser mode (`$32=1`) so that rapid moves keep the beam off.

## Fill

One set of settings for filled shapes, Text and engraved Test Grid squares, as in LightBurn. They are behind **Fill Settings** in the Laser column, with what is set now written under it:

| Setting | Starts | What it does |
| --- | --- | --- |
| Line Interval / Lines per Inch | 0.1 mm / 254 | How close the lines run, said two ways: set either. The unit beside the interval is a button (inches or mm, shared with Beam Width), and it takes others if written (`0.1mm`). |
| Bi-directional Fill | on | Burns on the way back too. |
| Cross-Hatch | off | Fills a second time at right angles. |
| Overscanning | on, 2.5% | Runs past each end of a line with the beam off; the distance is that share of a second's travel. |
| Scan Angle | 0° | The direction of the lines, on the machine. |
| Fill All Shapes at Once / Shapes Individually | All at Once | One raster across a whole pattern, text, artwork layer or the numbers of a ruler or grid, or one a copy, letter or number. At once, a line runs through everything in its row that is no more than 50 mm from the next; what is further away is a run of its own (the columns of numbers either side of a grid), filled nearest first. |

Under Overscan, Fill Settings says how much this machine needs to be at the Feed Rate when it starts to burn. From a stop that takes v²/2a of travel, a being the machine's acceleration (grblHAL's `$120` for X, `$121` for Y): 200 mm/s at 500 mm/s² needs 40 mm, which is 20%. **Use** sets it. When what is set is too short, the Fill card says so.

**Scanning Offset**, under Fill Settings, lines up bi-directional fill. On most machines a burn lands a little way from where it is sent, more the faster the head moves, so the lines burned on the way back miss the lines burned on the way out and the edges of a fill come out doubled. To find your machine's:

1. Set the Feed Rate and Laser Power you fill at, then **Scanning Offset… › Burn Test**. It makes a small program (about 50 × 9 mm, 2 × 0.35 in) of nine numbered bars. The front half of each bar is burned with the head going one way and the back half with it going the other, and each bar tries a different offset.
2. Run it on scrap, then open QuickLaser again. One bar came out straight, its two halves in line: tap its number.
3. Burn the **Fine** test it offers next, round the bar you picked, and tap again. **Finest** closes in once more. If the best bar is the first or the last, the straight one may be past it: tap it, and the next test is the same again, moved along to put that bar in the middle.

<img src="../quicklaser/docs/alignment-test.webp" width="560" alt="Three alignment tests burned on plywood above a ruler, each a row of nine numbered bars. In the bottom row the two halves of most bars are far apart and bar 8 is straight; in the middle row the steps are small; in the top row every bar is nearly straight.">

Three tests at 200 mm/s on one machine, burned from the bottom up. **Wide** (bottom): bar 8 is the straight one. **Fine** (middle), round bar 8: the steps are a quarter the size. **Finest** (top): a quarter the size again, which is about as fine as wood shows.

<img src="../quicklaser/docs/scanning-offset.png" width="380" alt="The Scanning Offset window after the Wide test: nine numbered buttons under Which bar is straight?, with 8 picked; the offset it set, 1.2 mm at 200 mm/s, with minus and plus buttons; Export for LightBurn; and Burn Fine Test at 200 mm/s.">

The window after that Wide test, with bar 8 tapped: 1.2 mm is set for 200 mm/s, and the Fine test is ready to burn.

No measuring is needed. The offset is kept for that speed and worked out in proportion for others; test again at any other speed you fill at and QuickLaser works along the line between them, as LightBurn's Scanning Offset Adjustment table does. Each offset can also be typed, or moved a little at a time with − and +: if the back halves sit to the right of the front halves, raise it; to the left, lower it. From then on every fill (Text, the shapes, the Test Grid) has each of its lines moved by the offset for its speed, and its program's header says by how much. The offsets are the machine's: Reset to Default in Fill Settings and loading a saved program leave them alone.

**Export for LightBurn…**, in the same window, saves the offsets as `QuickLaser-ScanningOffsets.lbso`, through the browser ncSender is open in. In LightBurn, open Device Settings, and under Scanning Offset Adjustment press **Import**, then turn on **Enable Scanning Offset Adjustment**. Importing replaces the table LightBurn has. A QuickLaser offset is LightBurn's Line Shift: half the gap between a line burned out and a line burned back.

A filled shape's program uses `M4`, so the power follows the speed. Gaps between copies are crossed with the beam off: at the Feed Rate, or at rapid speed (`G0`, in line with the sweep) where the gap is more than 3 mm wider than the overscan at each side of it. The head then runs the overscan past one burn, rapids, and runs the overscan up to the next, so it is at the Feed Rate when it burns. The Alignment Test always crosses its gaps at the Feed Rate.

The time each tab shows is worked out from its program as grblHAL runs it: each move speeds up and slows down at the machine's acceleration (`$120`, `$121`), rapids go at its max rates (`$110`, `$111`, which also cap a feed), and corners slow the head as its junction deviation (`$11`) allows, so a fill line that turns back stops. Until the machine has said, it takes 500 mm/s², rapids at 3000 mm/min or the fastest feed, and 0.01 mm. Overscanning takes the head a little outside the shape, so leave room at the edge of the machine's travel.

## Text

Type in the box and format it as in a word processor. Select words to give them their own font, size and style; with only a cursor, a change applies to what you type next (Ctrl+A selects everything). The preview has rulers from X0 Y0 and shows the width and height of the result.

- **Fonts:** the menu shows each name in its own font. Four single-line fonts, drawn with one stroke of the beam and the quickest for labels, and twelve outline fonts (sans, serif, monospace, script and stencil). **Add font** takes a `.ttf`, `.otf` or `.woff` file of your own; it is kept in that browser only.
- **Letter Height** is the height of the capitals. Also bold, italic, underline, alignment, line and letter spacing, and an angle for the whole text. **Centre up and down** centres letters of different heights in a line on the tallest, as a monogram has them, instead of standing them on one baseline.
- **Fill** engraves letters solid, with the Fill settings above. **Outline** traces their edges, merging letters that overlap.
- Pick which point of the text is at X0 Y0, then offset it.
- Fill and lines use the same Laser Power and Feed Rate. The Text program uses `M4`, so the power follows the speed and corners do not burn deeper.
- **Load** brings the text back from a saved program.

The built-in fonts cover English and Western European characters. Outlines are traced with the middle of the beam on the letter's edge; fills stay inside it.

## Artwork

**Choose File** opens a drawing, or drop one on the tab. It reads **SVG**: paths, rectangles, circles, ellipses, lines, polylines and polygons, with their transforms, groups, `<use>` copies and colours given as attributes, styles or a style sheet's classes (as Illustrator writes them).

- **Layers:** the shapes are sorted by colour: the colour a shape is filled with, or of its line when it isn't filled. Each layer is one of **Fill** (engrave what is inside the outlines, with the Fill settings above; holes stay open), **Line** (follow the lines with `M4`, for marking), **Cut** (follow them with `M3` at constant power, for cutting through) or **Off**, with its own **Power**, **Speed** and **Passes**. A colour keeps its settings for the next drawing that has it.
- **Order:** fills are burned first, then lines, then cuts. A cut takes what is inside an outline before the outline, so nothing is cut on a piece that has already dropped, and follows each line all its passes before the next.
- **Width** and **Height** scale the whole drawing together, and **File Size** goes back to the size the file gives it. A file that states its size in mm or inches is that size; otherwise Illustrator's files are read at 72 units to the inch and others at 96. Also an angle, **Mirror**, the point at X0 Y0 and offsets.
- **Material Settings'** Use sets a cut's guess on the layers set to Cut, a scored line's on those set to Line, and a fill's on those set to Fill.
- Each filled layer has the machine's Scanning Offset for its own speed.
- Text in a drawing has to be turned into outlines (paths) in the program that drew it, and pictures inside a drawing are left out; the note under the preview says when something was.
- The drawing stays while ncSender's page is open, so the dialog can be opened again to change a setting. Only its settings are saved, with the file's name: **Load** brings them back for that file once it is chosen again.

## Ruler

Burns a ruler: ticks and numbers along the front edge, the back edge or both.

- **Scale**, one for each edge, so one can be in inches and the other metric:
  - **Inches** in halves down to 64ths, or in tenths; **Centimetres** and **Millimetres**.
  - **Architect:** 3/32, 1/8, 3/16, 1/4, 3/8, 1/2, 3/4, 1, 1-1/2 and 3 inches to the foot, counted in feet and divided into inches.
  - **Engineer:** 10, 20, 30, 40, 50 and 60 feet to the inch.
  - **Metric scale:** 1:1, 1:2, 1:5, 1:10, 1:20, 1:25, 1:50, 1:100, 1:200, 1:250, 1:500 and 1:1000, counted in metres (millimetres to 1:10).
- **Smallest Division** is the finest tick. Auto takes the finest that stay at least 0.75 mm (0.03 in) apart. Ticks are longer the more they count; the longest have the numbers, as often as there is room for them.
- **From Left** or **From Right** says which end is zero. **End Margin** is the gap from each end of the ruler to where the scales start and stop: 0 puts zero on the very end.
- **Numbers**, **Fractions** (1/2, 1/4, 3/8 under their ticks, on a scale in inches) and **Scale Name** can each be left out. **Scale Name Spacing** moves each Scale Name: how far it is from the end of the ruler and from its edge's numbers or ticks, as burned. Marks may touch but never overlap, so the Width only has to be enough for that; when it isn't, the message says what would overlap and the narrowest Width that fits. **Title** is burned along the middle, between the edges' numbers, with its own **Title Font**, **Title Height** and bold or italic.
- **Font** is any of the Text tab's, your own added fonts included, from the same menu that shows each name in its font: a single-line font is one stroke of the beam, the others are filled in with the Fill settings. **Number Height** sets its size.
- **Tick Length** is the longest tick. **Tick Width** 0 draws each tick with one stroke; wider ticks are strokes side by side.
- **Outline** can **Etch** the ruler's edge or **Cut Out** the ruler, last, with its own power, speed and passes, and a **Corner Radius**. With None only the marks are burned, for a piece that is already cut.

Every scale is divided along its whole length. A triangular scale's open divisions (one divided unit before zero) and the black and white bars of a map scale are not made.

## Grid

Burns graph paper onto the material.

- **Single:** every line the same. **Double:** every so many lines heavier, as on cross-section paper, at their own **Heavier Power**. **Isometric:** lines upright and at 30° each way. **Dots:** a dot where the lines would cross.
- **Paper** sets the Spacing and the heavier lines of the papers as sold: 4, 5, 8 and 10 squares to the inch with the inch heavier, and 1 mm and 5 mm with the centimetre heavier.
- **Width** and **Height** are how big the grid may be: it stops at the last whole square.
- **Numbers** along the front and left edges, or all four, count the squares or give the distance in inches, millimetres or centimetres. They are thinned where they would touch.
- **Card Edge** can **Etch** a line round the grid, or **Cut Out** the card with a margin, last.

The lines use the Laser card's power, speed and passes. Each line is followed once, one way and the next one back.

## Test Grid

A square for every pairing of speed and power, on a scrap of your material. Power rises to the right and speed falls towards the back, so the gentlest square is front left and the strongest back right.

- **Power on X / Speed on X** picks which of the two runs along X. With Speed on X, speed falls to the right and power rises towards the back. How many powers and speeds there are stays the same, so a strip (one power at several speeds, or one speed at several powers) turns to fit the scrap without moving it.
- **Engrave** fills the squares, with `M4` as text is engraved. **Cut** traces their edges, with `M3` as shapes are cut; raise **Passes** to test cutting through.
- Set the range and number of each, the square size and the gap. Powers start at 10% to 100%. The labels burned beside the squares say powers in percent and speeds in the unit chosen for speeds.
- **Burn Labels** writes the speeds, powers and an optional title beside the squares, at their own power and speed. They burn first.
- **Card Edge** can **Etch** a line round the whole test, or **Cut Out** the card, with a margin round it. Etch and Cut Out each keep their own power and speed, and Cut Out its own passes. The edge comes last, so a card cut free can't spoil the rest.

## Export

**Export**, beside every tab's Generate, saves what the tab shows as a file to go on working with elsewhere:

- **LightBurn project (.lbrn2):** a layer for each power and speed, with its passes, Fill settings and air assist. For an Inner or Outer cut the layer's Kerf Offset is half the Beam Width; where outlines sit inside one another it is left at 0, to set in LightBurn. LightBurn has 30 layers, so a Test Grid with more squares than that only exports as an SVG.
- **SVG:** the outlines at full size in mm, a colour for each layer, in LightBurn's own layer colours.

Both hold the outlines at the sizes typed, not the program: no fill lines and no overscan. The machine's Scanning Offset is in neither. What would fall off the front or left of LightBurn's page is moved onto it. The file is saved by the browser QuickLaser is open in.

## Install

Unzip a release into ncSender's plugins folder, so that the folder is named `com.stmoha.quicklaser`, then open QuickLaser from ncSender's tool menu.

- Windows: `%APPDATA%\ncSender\plugins\`
- macOS: `~/Library/Application Support/ncSender/plugins/`
- Linux: `~/.config/ncSender/plugins/`

QuickLaser sits alongside QuickCut. It has its own settings and saves its programs to File Manager › QuickLaser.

Versions up to 0.5.4 had the id `com.ncsender.quicklaser`. If you have one of those, remove it in ncSender after installing this one. Settings start from their defaults; saved programs and fonts you added stay.

## Staying in step with QuickCut

QuickLaser is kept as QuickCut's own sources plus a small laser layer, so QuickCut's improvements can be merged in. You need git and Node.js.

```
node quicklaser/sync.cjs --check    what's new in QuickCut; changes nothing
node quicklaser/sync.cjs            merge it, run the tests, build
node quicklaser/sync.cjs --verify   test and build again, after fixing conflicts
```

The script never pushes. The tests fail when QuickCut adds a tab, shape or generator, so that someone decides whether it works with a laser. A passing run does not prove a new feature makes sense for a laser: try it in the dialog too.

## How it is put together

| Where | What |
| --- | --- |
| `config.html`, `lib/` | QuickCut's sources with laser mode added. They keep QuickCut's names. |
| `quicklaser/plugin.json`, `logo.png` | QuickLaser's name, id, version and icon. |
| `quicklaser/laser-only.js`, `.css` | What makes it laser-only: the laser is always on and bit-only parts are hidden. |
| `quicklaser/text/` | The Text tab: `text-core.cjs` turns text into paths and a program, `text-tab.js` is the screen. |
| `quicklaser/grid/` | The Test Grid tab, split the same way. |
| `quicklaser/ruler/` | The Ruler and Grid tabs: `ruler-core.cjs` has the scales, lays out ticks, numbers and grids, and writes the program; `ruler-tab.js` builds both tabs from one description each. A scale is added to its `SCALES`, a paper to its `PAPERS`. |
| `quicklaser/art/` | The Artwork tab, split the same way: `art-core.cjs` reads a file into layers of paths and writes the program. A reader for another kind of file is added to its `READERS`. |
| `quicklaser/fill/` | The Fill settings, and the shapes' Fill, made from QuickCut's inside cut. |
| `quicklaser/export/` | Export: `export-core.cjs` writes the two files, `export-menu.js` gathers what each tab shows and adds the button. |
| `quicklaser/material/` | Material Settings: `material-core.cjs` asks the library, `material-card.js` is the screen. `laser-feeds.global.js` is a copy of ncsender-laser-feeds, a library of its own kept beside this repository; `node quicklaser/sync-laser-feeds.cjs` copies a new version in. |
| `quicklaser/laser-spindle.js` | The laser's max S, from the spindle the library finds. |
| `quicklaser/power/` | Power as a percent of that: `power-core.cjs` converts, `power-percent.js` puts a percent box in front of QuickCut's S box, which stays as what the program is made from. |
| `quicklaser/speed/` | The speed units: `speed-units.js` stands in for QuickCut's readers of a speed box while another unit than the machine's is chosen. |
| `quicklaser/units/` | The unit buttons. `unit-switch.global.js` is a copy of ncsender-unit-switch (the button, and the sums for speeds and lengths), a library of its own kept beside this repository; `node quicklaser/sync-unit-switch.cjs` copies a new version in. `length-units.js` gives each of QuickLaser's tabs, and the laser's own lengths, a unit of their own. |
| `quicklaser/fonts/`, `vendor/` | The fonts and the two libraries these tabs load, each with its licence. |
| `quicklaser/sidebar.js` | One flat sidebar, made from QuickCut's in the built page. |
| `quicklaser/build.cjs` | Puts it all together in `quicklaser/dist/`, as a folder and a zip. |
| `tests/` | QuickCut's tests, plus `laser.test.cjs`, `quicklaser.test.cjs`, `quicklaser-text.test.cjs`, `quicklaser-grid.test.cjs`, `quicklaser-fill.test.cjs`, `quicklaser-material.test.cjs`, `quicklaser-spindle.test.cjs`, `quicklaser-speed.test.cjs` and `quicklaser-power.test.cjs`. |

To release: raise `version` in `quicklaser/plugin.json`, run `node quicklaser/build.cjs`, and attach the zip to a GitHub release tagged `v<version>`. [ncSender's plugin registry](https://github.com/siganberg/ncSender.plugins-registry/blob/main/CONTRIBUTING.md) reads it, so:

- The tag is the version with a `v`, nothing more, or the release is turned down.
- Make it a normal release. ncSender doesn't install a pre-release from the Plugin Manager.
- Never replace the zip of a published release: make a new version.

QuickCut's release workflow is limited to QuickCut's repository, so these tags don't set it off here.

The root `README.md`, `manifest.json` and `latest_release.md` are QuickCut's, left as they are so that they merge cleanly. They describe QuickCut, not this plugin.

## Credit and license

QuickLaser is a modified version of [QuickCut](https://github.com/siganberg/ncsender-plugin-quickcut) by ncSender, changed by stmoha from December 2026. It is distributed under the GNU General Public License v3.0; see `LICENSE-GPL-3.0`. It is not an official ncSender plugin, so please report its problems here, not to QuickCut.

The Text tab uses [Quill](https://quilljs.com/) (BSD-3-Clause) and [opentype.js](https://opentype.js.org/) (MIT). The outline fonts are from [Fontsource](https://fontsource.org/) under the SIL Open Font License. The single-line fonts come from the [hersheytext](https://github.com/techninja/hersheytextjs) package: the EMS fonts (SIL Open Font License) by Windell H. Oskay and Sheldon B. Michaels, and the Hershey fonts, created by Dr. A. V. Hershey.
