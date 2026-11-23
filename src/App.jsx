import { useEffect } from 'react';
import TopBar from './components/TopBar.jsx';
import Ribbon from './components/Ribbon.jsx';
import ActionRows from './components/ActionRows.jsx';
import SidePanels from './components/SidePanels.jsx';
import CommandBar from './components/CommandBar.jsx';
import Overlays from './components/Overlays.jsx';

let started = false;

export default function App() {
  // The modelling engine finds its elements by id, so load it once the shell is on the page.
  useEffect(() => {
    if (started) return;
    started = true;
    import('./engine/index.js');
  }, []);

  return (
    <>
      <div id="app">
        <main id="view" aria-label="3D viewports"></main>
        <TopBar />
        <Ribbon />
        <ActionRows />
        <SidePanels />
        <CommandBar />
        <Overlays />
      </div>
      <div id="tip" hidden></div>
    </>
  );
}
