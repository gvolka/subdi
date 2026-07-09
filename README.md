# SubDi

A small SubD modeller that runs in the browser. You push and pull a low poly control cage and SubDi shows the smooth Catmull-Clark surface on top of it, with Rhino style viewports and Maya style component editing.

## Features

- box, sphere, cylinder, torus, plane and cone primitives
- smooth and box display, with 4 viewports or one big one
- pick objects, points, edges and faces
- gumball, move, rotate and scale with snapping and soft selection
- extrude, inset, bridge, insert loop, merge, weld, crease and more
- curves with sweep, loft and revolve
- layers and a properties panel
- import OBJ, FBX and STL, download OBJ, FBX and STL
- undo, redo and autosave

## How to run

There's nothing to install or build. Open `index.html` in a recent browser (Chrome, Edge, Firefox or Safari) and start modelling.

three.js r128 is loaded from cdnjs, so you need to be online when the page loads. The FBX importer is only fetched the first time you import an FBX file.

The first time it opens SubDi loads an example model, an organic stadium. `Ctrl+Z` takes you back to the starter scene. You can open it again any time with `index.html#stadium`.
