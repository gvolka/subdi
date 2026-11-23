import LayersPanel from './LayersPanel.jsx';
import PropertiesPanel from './PropertiesPanel.jsx';

export default function SidePanels() {
  return (
    <aside id="side" aria-label="Layers and properties">
      <LayersPanel />
      <PropertiesPanel />
    </aside>
  );
}
