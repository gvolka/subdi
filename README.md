# SubDi

A small SubD modeller that runs in the browser. You push and pull a low poly control cage and SubDi shows the smooth Catmull-Clark surface on top of it, with Rhino style viewports and Maya style component editing.

[![The stadium modelled in SubDi, rendered in a city scene](media/stadium-render.jpg)](media/subdi-demo.mp4)

## Demo

[Watch the 30 second demo](media/subdi-demo.mp4) (`media/subdi-demo.mp4`). It models the stadium above in SubDi from start to end: interpolated curves in the top view, a SubD loft through the sections, edge loops, inset panels, soft selection on the roof, a creased ground edge, a solid offset for the shell, and two arches made with SubD sweep and mirror. The model was then rendered in a city scene.

<video src="media/subdi-demo.mp4" controls muted width="100%"></video>

## Features

- Box, sphere, cylinder, torus, plane and cone primitives
- Smooth and box display, one viewport or four (Top, Front, Right, Perspective)
- Pick whole objects, points, edges and faces, or mix them in one selection
- Gumball, move, rotate and scale with grid snap and soft selection
- Extrude, inset, bridge, insert loop, merge, weld, crease, symmetrize and more
- Interpolated curves with SubD sweep, loft and revolve
- Layers, a properties panel and a command line with every command in it
- Import OBJ, FBX and STL, download OBJ, FBX and STL
- Undo, redo and autosave in the browser
- Touch gestures and a layout that fits phones and tablets
- Keyboard and screen reader friendly controls

## How to run

SubDi is a React app built with Vite. You need Node 18 or newer.

```bash
npm install
npm run dev
```

That starts a dev server and opens SubDi in your browser (usually at http://localhost:5173).

To make a static build:

```bash
npm run build     # writes the site to dist/
npm run preview   # serves dist/ locally to check it
```

`dist/` can go on any static host. three.js r128 comes from npm, and the FBX reader is split into its own file that only loads the first time you import an FBX file.

The first time it opens SubDi loads an example model, an organic stadium. `Ctrl+Z` takes you back to the starter scene. You can open it again any time by adding `#stadium` to the address.

## Navigating the viewports

Navigation works like Rhino.

- **Right-drag** rotates the perspective view and pans the flat views
- **Shift + right-drag** pans
- **Ctrl + right-drag** zooms
- **Ctrl + Shift + right-drag** rotates any view, even Top or Front
- **Wheel** zooms at the cursor
- **Middle-drag** pans
- **Arrows** rotate or pan, **PgUp / PgDn** zoom
- **Home / End** undo and redo view changes
- **F** zooms to the selection, **A** zooms to everything in all viewports

Click a viewport's label for its menu, where you can switch the view and the display mode (shaded, clean, ghosted, wireframe or x-ray). `K` toggles the clean display.

![Clean display](media/clean-display.jpg)
*The clean display (arctic lighting) in the perspective view, with the shell and both arches.*

## Selecting

Use `1 2 3 4` (or F8 to F11) to pick objects, points, edges or faces.

- **Click** selects whatever the pick mode allows
- **Shift + click** adds, **Ctrl + click** removes
- **Drag left to right** is a window selection, only things fully inside get picked
- **Drag right to left** is a crossing selection, anything touching the box gets picked
- **Ctrl + Shift + click** picks the nearest point, edge or face in any mode, so you rarely need to switch modes
- **Double-click an edge** selects its edge loop
- **> and <** grow and shrink the selection

Loop, Ring, Grow, Shrink and Invert are also in the selection bar on the right.

![Soft selection](media/soft-select.jpg)
*Point mode in the front view with soft selection on (soft radius 4.5), lifting the roof crown.*

## Phones and tablets

SubDi works with touch. The gestures are:

| Gesture | What it does |
| --- | --- |
| One finger drag | orbit the view |
| Two finger drag | pan |
| Pinch | zoom in and out around your fingers |
| Tap | select whatever the pick mode allows |
| Tap empty space | clear the selection |
| Double tap an edge | select its edge loop (edge mode), or connected faces (face mode) |
| Press and hold, then drag | window select, adds to the selection |
| Drag a gumball handle | move, rotate or scale |
| Tap · double tap (Curve and Cut) | add a point · finish |

Pick and drag radiuses are bigger for fingers, so points and edges are easier to hit.

On a phone the layout changes a bit:

- The toolbar is one scrolling row. The **•••** button at its end opens it into full rows so every tool is visible, and tapping it again folds it back.
- The ribbon's arrow button does the same for the modelling commands.
- The select row shows just its label and a **•••** button until you open it.
- The layers and properties panels start as small round buttons on the right so they don't cover the model. Tap one to open it.
- Buttons are bigger on touch screens, and tooltips don't pop up after a tap.
- Help (the **?** button) lists the touch controls first.

## Editing tools

All tools are in the ribbon at the top. Hover a button to see what it does and its shortcut.

- **Extrude** pulls out faces or open edges (`Ctrl+E`)
- **Inset** shrinks faces inward and adds a ring around them
- **SubD (poke)** splits a face into quads around its centre
- **Insert Loop** adds an edge loop through the picked edge's ring (`I`)
- **Bridge** joins two faces or two open edge chains
- **Fill Hole** caps an open boundary
- **Merge, Collapse and Weld** merge faces, collapse edges and weld points
- **Connect** splits faces between picked points
- **Crease / Uncrease** make edges sharp on the smooth surface
- **Cut** inserts points on edges, two points on a face splits it
- **Delete** removes faces, or dissolves edges and points (`Del`)
- **Extract, Duplicate, Join, Explode, Separate and Stitch** for working between objects
- **Offset, Mirror, Symmetrize and Subdivide** for whole objects

Every tool supports undo with `Ctrl+Z`. Pressing `Enter` or right-clicking repeats the last command.

![Inserting edge loops](media/edge-loops.jpg)
*Three edges picked on the lofted shell to insert two edge loops.*

![Inset faces](media/inset.jpg)
*32 facade faces selected in the front view, ready to inset and extrude inward.*

![Creasing the ground edge](media/crease.jpg)
*Double-clicking the ground edge loop selects it all, then Crease keeps it sharp.*

![Solid offset](media/offset.jpg)
*Offset with Solid (thicken) turned on gives the shell its thickness.*

## Curves

The **Curve** tool draws an interpolated curve on the construction plane of the view you click in. Click to add points, `Backspace` removes the last one, `Enter` or right-click finishes, and clicking the first point closes the curve.

From curves you can make SubD surfaces:

- **Sweep** takes a rail and one profile. Select the rail first.
- **Loft** runs a surface through two or more curves
- **Revolve** spins profile curves around the X, Y or Z axis through the origin, with a dialog for the axis and number of segments

![SubD loft](media/loft.jpg)
*Four section curves picked in order (Shift + click) before running SubD Loft.*

![SubD sweep](media/sweep.jpg)
*Picking the arch rail first, then the closed profile at its start, for SubD Sweep.*

## Import and export

**Import** (from the file menu, or type `import` in the command line) reads OBJ, FBX and STL. Triangle meshes are turned back into quads where it can, so they behave better as a SubD cage. Very dense meshes (over 10,000 faces) give you a warning first, since SubD is meant for light control nets.

**Download** opens a dialog where you pick:

- the format, OBJ, FBX (binary 7.4) or STL (binary)
- the smooth level, from the raw control net up to level 4
- selected objects or all visible ones

The file is saved as a zip, for example `subdi-model-obj.zip`. Everything is exported Z-up.

**Save Project** (`Ctrl+S`) writes the whole scene to a `.json` file and **Open Project** (`Ctrl+O`) loads it back.

## Accessibility

- Every icon button has a name for screen readers, taken from its tooltip, and toggles (snap, soft selection, pick modes and so on) say whether they're on.
- Buttons that open something (the toolbar and select row on phones, the ribbon, the command line) report whether they're open.
- Status messages and toasts are announced as they change.
- Menus work with the keyboard: arrow keys move, Home and End jump, Escape closes and goes back to the button that opened the menu.
- Dialogs keep focus inside while they're open and give it back when they close. Help has a close button and gets focus when it opens.
- Enter and Space on a focused button press that button and don't also trigger the viewport shortcuts.
- Secondary text is darker than before so it passes contrast checks.
- Animations are turned off when your system asks for reduced motion.

The 3D view itself is a canvas, so a screen reader can't describe the model or pick things in it. Commands can still be run by typing their name in the command line.

## Keyboard shortcuts

| Key | What it does |
| --- | --- |
| `1` `2` `3` `4` | object, point, edge, face picking |
| `G` `W` `E` `R` `Q` | gumball, move, rotate, scale, select |
| `Tab` | smooth or box display |
| `C` | show the control cage |
| `X` | grid snap |
| `B` | soft selection |
| `K` | clean display |
| `I` | insert loop |
| `L` | select loop |
| `Ctrl+E` | extrude |
| `Ctrl+D` | duplicate |
| `Ctrl+J` | join |
| `Ctrl+H` | hide |
| `Ctrl+A` | select all |
| `Ctrl+Z` / `Ctrl+Y` | undo / redo |
| `Del` | delete |
| `Space` | jump to the command line |
| `?` | help |

## Project structure

SubDi started as one `index.html` file. It's now split into a React shell and a plain JavaScript modelling engine.

```
index.html            Vite entry, mounts the React app
public/               favicon
src/
  main.jsx            starts React
  App.jsx             lays out the shell and loads the engine once it's on the page
  components/         the shell: top bar, ribbon, curve and select rows,
                      layers and properties panels, command line, help, overlays
  styles/             theme variables, glass panels and one css file per area
  engine/
    index.js          imports the engine modules in order, then runs init()
    init.js           starter scene, restoring the autosave, first layout
    dom.js            the $ helper
    math/             vector helpers
    mesh/             Mesh (the control cage), Catmull-Clark, primitives,
                      topology ops (extrude, bridge, weld...) and curves
    io/               OBJ, STL, FBX and zip writers, importers, save and download
    state/            document, selection state, undo and autosave
    view/             three.js scene, object visuals, viewports, navigation, rendering
    select/           selection helpers and picking
    tools/            gumball, transform drag, overlay drawing, curve and cut tools
    commands/         command registry (every tool is one C(...) line), op wrappers, dialogs
    input/            mouse, keyboard and touch gestures
    ui/               toolbar, ribbon, menus, layers, properties, tooltips, command line
    examples/         the stadium example
```

React draws the shell once. The engine then fills the toolbars and panels and handles everything in the viewport, finding its elements by id.

## How subdivision works

Each object is stored as a control cage, a list of points and a list of faces. What you see is the Catmull-Clark subdivision of that cage.

Each subdivision step does three things:

1. adds a new point in the middle of every face (the average of its corners)
2. adds a new point on every edge, made from the edge's two ends and the two face points next to it
3. moves every original point towards a weighted average of its neighbours

Every face then becomes a set of quads. Repeating it a couple of times gives a smooth surface that sits close to the cage, and the more you subdivide the closer it gets to the limit surface.

Creased edges and open borders use simpler rules: edge points stay at the middle of the edge and points on a crease only follow their neighbours along the crease. That's what keeps creased edges sharp while everything else stays smooth.

The viewport shows level 2 by default. Downloads can go up to level 4.

## Known limits

- It's built for light control nets. Dense meshes, especially imported ones, get slow quickly.
- The model autosaves to the browser's local storage, so clearing site data clears your model. Use Save Project to keep a copy.
- There's no booleans, no UVs and no materials. It's for shaping, not finishing.
- On a phone the screen is small for 4 viewports, so single view works best there. Some Rhino style shortcuts (like Ctrl+Shift picking) have no touch version yet.

## About

SubDi is a personal study project to learn how SubD modelling works under the hood, built with plain JavaScript and three.js.
