# QuickLaser

The laser version of [QuickCut](https://github.com/siganberg/ncsender-plugin-quickcut), ncSender's G-code generator for common shapes. Cut, score or fill shapes, patterns and parting cuts with a laser.

**Beta.** The dialog and the G-code are covered by automated tests, and it has been working well on a real laser in its author's tests, though not yet on many machines. Look over the program and do a dry run with the laser off before you cut.

## What it does

It works like LightBurn: the program **never moves Z**, so wherever Z is when you press Run is where the beam cuts from. Focus the laser on the work first. There are no plunges, hops or depth passes, and no spindle.

- **Shapes:** Rectangle, Circle, Triangle, Ellipse, Polygon, Star, Slot, Arc Slot, Trapezoid, Arch and Pointed Arch, with patterns.
- **Cutter:** a straight parting cut to an exact size.
- **Text:** formatted text to engrave, outline or write with single strokes. See below.
- **Test Grid:** squares at stepped speeds and powers, to find the settings for a material. See below.
- **Laser Power (S)** is the S of `M3`, in the range of grblHAL's `$30`.
- **Feed Rate** is the speed of every cut, in mm/min or in/min.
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
| Line Interval / Lines per Inch | 0.1 mm / 254 | How close the lines run, said two ways: set either. The interval is in the machine's units, and takes others if written (`0.1mm`). |
| Bi-directional Fill | on | Burns on the way back too. |
| Cross-Hatch | off | Fills a second time at right angles. |
| Overscanning | on, 2.5% | Runs past each end of a line with the beam off; the distance is that share of a second's travel. |
| Scan Angle | 0° | The direction of the lines, on the machine. |
| Fill All Shapes at Once / Shapes Individually | All at Once | One raster across a whole pattern or text, or one a copy or letter. |

A filled shape's program uses `M4`, so the power follows the speed. Gaps between copies are crossed at the Feed Rate with the beam off. Overscanning takes the head a little outside the shape, so leave room at the edge of the machine's travel.

## Text

Type in the box and format it as in a word processor. Select words to give them their own font, size and style; with only a cursor, a change applies to what you type next (Ctrl+A selects everything). The preview has rulers from X0 Y0 and shows the width and height of the result.

- **Fonts:** the menu shows each name in its own font. Four single-line fonts, drawn with one stroke of the beam and the quickest for labels, and twelve outline fonts (sans, serif, monospace, script and stencil). **Add font** takes a `.ttf`, `.otf` or `.woff` file of your own; it is kept in that browser only.
- **Letter Height** is the height of the capitals. Also bold, italic, underline, alignment, line and letter spacing, and an angle for the whole text.
- **Fill** engraves letters solid, with the Fill settings above. **Outline** traces their edges, merging letters that overlap.
- Pick which point of the text is at X0 Y0, then offset it.
- Fill and lines use the same Laser Power and Feed Rate. The Text program uses `M4`, so the power follows the speed and corners do not burn deeper.
- **Load** brings the text back from a saved program.

The built-in fonts cover English and Western European characters. Outlines are traced with the middle of the beam on the letter's edge; fills stay inside it.

## Test Grid

A square for every pairing of speed and power, on a scrap of your material. Power rises to the right and speed falls towards the back, so the gentlest square is front left and the strongest back right.

- **Engrave** fills the squares, with `M4` as text is engraved. **Cut** traces their edges, with `M3` as shapes are cut; raise **Passes** to test cutting through.
- Set the range and number of each, the square size and the gap. Powers start at S100 to S1000, or lower if grblHAL's `$30` is under 1000.
- **Burn Labels** writes the speeds, powers and an optional title beside the squares, at their own power and speed. They burn first.
- **Card Edge** can **Etch** a line round the whole test, or **Cut Out** the card, with a margin round it. Etch and Cut Out each keep their own power and speed, and Cut Out its own passes. The edge comes last, so a card cut free can't spoil the rest.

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
| `quicklaser/fill/` | The Fill settings, and the shapes' Fill, made from QuickCut's inside cut. |
| `quicklaser/fonts/`, `vendor/` | The fonts and the two libraries these tabs load, each with its licence. |
| `quicklaser/sidebar.js` | One flat sidebar, made from QuickCut's in the built page. |
| `quicklaser/build.cjs` | Puts it all together in `quicklaser/dist/`, as a folder and a zip. |
| `tests/` | QuickCut's tests, plus `laser.test.cjs`, `quicklaser.test.cjs`, `quicklaser-text.test.cjs`, `quicklaser-grid.test.cjs` and `quicklaser-fill.test.cjs`. |

To release: raise `version` in `quicklaser/plugin.json`, run `node quicklaser/build.cjs`, and attach the zip to a GitHub release tagged `v<version>`. [ncSender's plugin registry](https://github.com/siganberg/ncSender.plugins-registry/blob/main/CONTRIBUTING.md) reads it, so:

- The tag is the version with a `v`, nothing more, or the release is turned down.
- Make it a normal release. ncSender doesn't install a pre-release from the Plugin Manager.
- Never replace the zip of a published release: make a new version.

QuickCut's release workflow is limited to QuickCut's repository, so these tags don't set it off here.

The root `README.md`, `manifest.json` and `latest_release.md` are QuickCut's, left as they are so that they merge cleanly. They describe QuickCut, not this plugin.

## Credit and license

QuickLaser is a modified version of [QuickCut](https://github.com/siganberg/ncsender-plugin-quickcut) by ncSender, changed by stmoha from December 2026. It is distributed under the GNU General Public License v3.0; see `LICENSE-GPL-3.0`. It is not an official ncSender plugin, so please report its problems here, not to QuickCut.

The Text tab uses [Quill](https://quilljs.com/) (BSD-3-Clause) and [opentype.js](https://opentype.js.org/) (MIT). The outline fonts are from [Fontsource](https://fontsource.org/) under the SIL Open Font License. The single-line fonts come from the [hersheytext](https://github.com/techninja/hersheytextjs) package: the EMS fonts (SIL Open Font License) by Windell H. Oskay and Sheldon B. Michaels, and the Hershey fonts, created by Dr. A. V. Hershey.
