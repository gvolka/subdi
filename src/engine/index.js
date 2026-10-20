// Loads the modelling engine. Modules run in this order once the React shell is on the page.
import './math/vec.js';
import './mesh/Mesh.js';
import './mesh/subdivide.js';
import './mesh/primitives.js';
import './mesh/ops.js';
import './io/obj.js';
import './io/zip.js';
import './io/meshImport.js';
import './io/fbx.js';
import './io/stl.js';
import './mesh/curves.js';
import './state/doc.js';
import './dom.js';
import './view/scene.js';
import './view/visuals.js';
import './view/viewports.js';
import './view/navigation.js';
import './view/render.js';
import './select/selection.js';
import './select/picking.js';
import './tools/gizmo.js';
import './tools/transform.js';
import './tools/overlay.js';
import './ui/messages.js';
import './commands/wrappers.js';
import './commands/dialogs.js';
import './tools/interactive.js';
import './commands/registry.js';
import './input/pointer.js';
import './input/keyboard.js';
import './app.js';

import { init } from './app.js';

init();
