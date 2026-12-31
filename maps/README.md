# Proposal Studio | Placement maps

Open **dist/index.html** in a desktop browser after extracting the ZIP. The demo opens on a fictional receiving suite. Press **P** to present it. Press **Space** to advance, **R** to replay the view and **Esc** to return. Use a full browser for editing. File preview apps can disable scripts.

**For Claude Code** read MERGE.md first. This package runs independently. The live Proposal Studio and its proposal store remain separate until the host integration is complete.

## Draw without touching the screen

Press **N**. Paste the lines below into the site description. Choose **Quick sketch**. On an unconnected demo you can press **Command + Enter** on Mac or **Ctrl + Enter** on Windows. When online access is configured that shortcut sends the brief to Claude.

```text
Blank 60 by 40 ft
outline 1,1 59,1 59,39 1,39
row of 4 monitors from 5,3 to 40,3
```

Press **E** for **Type changes**. Choose local commands for exact coordinates. Enter any of these lines together. Press **Command + Enter** to preview and again to apply. Use **Ctrl** on Windows.

```text
add room Reception at 20,22 size 16x10
add counter at 35,22 size 6x3
move device 3 left 2 ft
label device 3 Left of reception
add custom sensor at 55,20
```

To make an L-shaped footprint start a separate blank 90 by 55 ft site and use this command.

```text
outline 1,1 89,1 89,34 58,34 58,54 1,54
```

Distances are in feet. Coordinates start at the top left in Plan view. X goes right and Y goes down. Shapes use their center. Rows include the endpoints. Device numbers follow the visible list. Check labels after moving points and check numbering after deleting points. Undo with **Command + Z**. Add Shift for redo.

* Press **2** for the plan, **3** for 3D and **F** to fit. Use the arrow keys to orbit or pan. When a point or shape is selected the arrows move it by 0.1 ft. Hold Shift to move it by 1 ft.
* On a touch display select a device from the list, choose **Move to a spot on the map** and tap its new location. Pinch to zoom. A mouse and trackpad work too. Plan view is best for precise placement.
* Choose a device type or supply your own. Record a customer-facing location separately from private instructions. Use A and B for service groups if needed. Additional areas and floors can be separate maps in one proposal.
* For a different example use **Maps** and **Open file** with either of the JSON drawings in examples. Use **Save editable copy** for a backup. Browser drafts belong to the current device and browser profile. A downloaded JSON file can include internal notes, so keep it private.

## Quick sketch and Claude

Quick sketch uses local layout rules and typed commands. It also supports manual drawing and tracing. An uploaded plan image or PDF page can serve as a temporary guide. For an angled floor photo, align the known corners and enter dimensions. Save the drawing itself before closing.

For free-form instructions and automatic photo interpretation, follow **AI.md** to use the included server on a Mac or connect the app's approved backend. Try “Draw a parts warehouse with a small office on the left and two loading doors on the back wall. Put a monitor on either side of each door.” An AI draft is an estimate. Check dimensions, device positions and hidden areas on site. A single photo cannot establish a measured floor plan.

## Finish the proposal

Press **D** or **Done**. Select the current, most recent or earlier editable proposal and confirm the destination. In this standalone demo those are local records. You can also import a fictional proposal PDF to try adding an appendix. The customer version includes map views and a numbered location list. Internal notes belong only in the internal document. See **examples/Placement-Map-Sample.pdf** for a finished example.

Use one map per area when needed. Limits per map are 8 to 2,000 ft per axis, 300 shapes and 500 points. A 3D drawing is a schematic. Use Plan view and field measurements for placement decisions.

## Build and verification

The editor already includes the renderer, PDF tools, fonts and icons. Third-party notices are in vendor. From the extracted directory, use Node 22 or newer. The browser suites also require Playwright, Chromium and Poppler tools on PATH. If using system Chromium set CHROMIUM_BIN to its absolute executable path.

```sh
node build.mjs
node --test tests/commands.cjs tests/planner.cjs tests/trace.cjs tests/ai.mjs tests/host.mjs
for test in keyboard pdf underlay bridge editor
do
  node "tests/$test.cjs" || exit 1
done
node tests/sample.cjs sample.pdf
```

The supplied build passed 43 automated checks and all five Chromium suites. These cover keyboard-only edits, touch emulation, custom layouts, PDF imports and exports, simulated AI responses, and a test proposal store. Live API access, the production proposal store, real Safari and physical touch hardware still need verification in the host app.
