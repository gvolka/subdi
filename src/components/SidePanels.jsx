import LayersPanel from './LayersPanel.jsx';
import PropertiesPanel from './PropertiesPanel.jsx';

export default function SidePanels() {
  return (
    <aside id="side">
      <LayersPanel />
      <PropertiesPanel />
    </aside>
  );
}
