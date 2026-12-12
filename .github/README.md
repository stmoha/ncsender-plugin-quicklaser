# QuickLaser

The laser version of [QuickCut](https://github.com/siganberg/ncsender-plugin-quickcut), ncSender's G-code generator for common shapes. Cut, score or pocket-etch shapes, patterns and parting cuts with a laser.

**Beta.** The dialog and the G-code are covered by automated tests, but it has **not yet been run on a real laser**. Look over the program and do a dry run with the laser off before you cut.

## What it does

It works like LightBurn: the program **never moves Z**, so wherever Z is when you press Run is where the beam cuts from. Focus the laser on the work first. There are no plunges, hops or depth passes, and no spindle.

- **Shapes:** Rectangle, Circle, Triangle, Ellipse, Polygon, Star, Slot, Arc Slot, Trapezoid, Arch and Pointed Arch, with patterns.
- **Cutter:** a straight parting cut to an exact size.
- **Laser Power (S)** is the S of `M3`, in the range of grblHAL's `$30`.
- **Feed Rate** is the speed of every cut, in mm/min or in/min.
- **Passes** cuts the whole shape that many times at the same focus.
- **Beam Width** is the width of the cut. Outside cuts run half a beam outside the shape and Inside cuts half a beam inside, so the size you type is the finished size.
- **Pocket** fills a shape with beam-wide lines. A small beam makes a very dense fill, so raise the Stepover to the line spacing you want.
- **Air Assist** is the Mist (M7) and Flood (M8) outputs.
- **Lift to Safe Z at End** adds one move once the laser is off, the only Z in the program.
- The previews show the beam as a red dot with a short trail, and the cut at the beam's true width.

There is no engraving of images or text yet: etching here means scoring outlines and filling shapes.

The beam comes on with `M3` at the start and off with `M5` at the end. grblHAL needs laser mode (`$32=1`) so that rapid moves keep the beam off.

## Install

Unzip a release into ncSender's plugins folder, so that the folder is named `com.ncsender.quicklaser`, then open QuickLaser from ncSender's tool menu.

- Windows: `%APPDATA%\ncSender\plugins\`
- macOS: `~/Library/Application Support/ncSender/plugins/`
- Linux: `~/.config/ncSender/plugins/`

QuickLaser sits alongside QuickCut. It has its own settings and saves its programs to File Manager › QuickLaser.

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
| `quicklaser/plugin.json` | QuickLaser's name, id and version. |
| `quicklaser/laser-only.js`, `.css` | What makes it laser-only: the laser is always on and bit-only parts are hidden. |
| `quicklaser/build.cjs` | Puts the two together in `quicklaser/dist/`, as a folder and a zip. |
| `tests/` | QuickCut's tests, plus `laser.test.cjs` and `quicklaser.test.cjs`. |

To release: raise `version` in `quicklaser/plugin.json`, run `node quicklaser/build.cjs`, and attach the zip to a GitHub release tagged `quicklaser-v<version>`. Do **not** use tags starting with `v`: those run QuickCut's own release workflow.

The root `README.md`, `manifest.json` and `latest_release.md` are QuickCut's, left as they are so that they merge cleanly. They describe QuickCut, not this plugin.

## Credit and license

QuickLaser is a modified version of [QuickCut](https://github.com/siganberg/ncsender-plugin-quickcut) by ncSender, changed by stmoha from December 2026. It is distributed under the GNU General Public License v3.0; see `LICENSE-GPL-3.0`. It is not an official ncSender plugin, so please report its problems here, not to QuickCut.
