# The map editor

Placement maps are drawn here and kept inside their proposal. This folder is plain browser script without a framework. `build.mjs` puts it together as one page, which the app opens in a frame of its own address: `/map-editor/index.html?ps=1`.

```sh
node maps/build.mjs                # the app's editor, into public/map-editor (npm run dev and every build do this first)
node maps/build.mjs --standalone   # one file to open by itself, with a local store and made-up examples, into maps/dist
node maps/tests/run.mjs            # every check, about two minutes; names after it run only those
BROWSER=webkit WEBKIT_BIN=… node maps/tests/run.mjs   # touch, trackpad, sizes and drawing in Safari's engine
node maps/tests/frames.cjs --all   # how smoothly it moves, as a table
```

| File in `src` | What it does |
|---|---|
| `app.js` | The editor: panels, sheets, tools, keys |
| `camera.js` | Where the camera looks and how it swings there. Knows nothing of the page |
| `gestures.js` | Fingers, pen, mouse, trackpad and wheel |
| `atmosphere.js` | Screen-only map lighting, fixture picking and placement callouts for the editor and presentation |
| `scene.js` | Paints a map, on the screen and for the PDF. The app loads it too |
| `frame.js` | The line to the app: start, ask the AI, stop, save, close |
| `keep.js` | The unfinished drawing, kept on this device until it is attached or discarded |
| `commands.js` | Typed commands such as `move devices 1 to 5 down 2 ft` or `remove all monitors` |
| `planner.js` | Quick sketch: typical layouts from a few words, made on this device |
| `data.js` | What a map is, and its limits: 8 to 2,000 ft, 300 shapes, 500 points |
| `underlay.js`, `trace.js`, `projection.js` | A plan or a photo to trace |
| `pdf.js` | The pages for the proposal. The app loads it too |
| `standalone.js`, `examples.js` | Only in the standalone form |

Two large parts, the PDF writer and the PDF reader, are separate files next to the page and are fetched when they are needed. `public/sw.js` stores all three for use without internet.

**Between the app and the editor** go only the messages of the supplied package's HOST.md, with three additions: `aiName` at the start, the app's own words when a request fails, and `ps:stop` when the rep calls an AI request off. The editor never talks to the network itself. An AI gets the drawing, the names of its shapes, the kinds of devices and what the rep types. The site's name, the words for each place and the private notes stay here.

**Nothing gets lost.** An unfinished drawing is kept in `localStorage` under `ops-map-draft:<proposal or new>:<map or new>`. A confirmed save or an explicit discard removes it.

**Map motion.** Hover over or select a placement or fixture to inspect it. The editor holds the camera still unless you move it. In Present the two angled views slowly orbit and you can tap to pin a label. Pause beside 3D or in Present stops the motion in both places. Reduced motion starts paused. A device that can't keep up gets fewer pictures of the light a second, and in Present a less sharp site while it turns; when even that is too much, the site stands still. `pace` in `atmosphere.js` decides it once for each size of plan.Lighting uses the visible map and the device-type legend. It carries no inspection status and never enters the saved drawing or PDF.

**Without a pointer.** `?` shows all keys. `W`, `A`, `R` and `S` start walls, a device, a row and a shape; arrow keys move a cross, Return does what a tap would do. `E` changes the map in words. Everything can also be reached with the Tab key.

**Licenses** of the fonts, the icons, pdf-lib and PDF.js are in `vendor`, and in the editor under `?`. `vendor-pdf.cjs` rebuilds the pdf-lib bundle.
