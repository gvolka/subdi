// Loads the modelling engine. Modules run in this order once the React shell is on the page.
import './math/vec.js';
import './mesh/Mesh.js';
import './mesh/subdivide.js';
import './mesh/primitives.js';
import './mesh/ops.js';
import './app.js';
import './mesh/curves.js';

import { init } from './app.js';

init();
