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
import './app.js';

import { init } from './app.js';

init();
