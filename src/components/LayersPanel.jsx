import Panel from './Panel.jsx';
import Icon from './Icon.jsx';

const ACTIONS = [
  ['l-assign', 'Move selection to current layer', [{ d: 'M4 12h11m0 0-4-4m4 4-4 4' }, { d: 'M19 5v14' }]],
  ['l-select', 'Select objects on current layer', [{ d: 'M6 3.5 18.5 10l-5.3 1.8-2 5.6z' }]],
  ['l-add', 'New layer', [{ d: 'M12 5v14M5 12h14' }]],
  ['l-del', 'Delete current layer', [{ d: 'M5 7h14M9 7V5h6v2M7 7l1 12h8l1-12' }]],
];

export default function LayersPanel() {
  const actions = ACTIONS.map(([id, tip, paths]) => (
    <button key={id} className="tb" id={id} data-tip={tip}><Icon paths={paths} /></button>
  ));
  return <Panel id="layers" title="Layers" bodyId="layerlist" actions={actions} />;
}
