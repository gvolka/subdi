import Icon from './Icon.jsx';

export default function Ribbon() {
  return (
    <nav id="ribbon" className="glass cap" aria-label="Modelling commands">
      <div id="ribwrap"></div>
      <button className="tb" id="ribtoggle" data-tip="Show all commands">
        <Icon paths={[{ className: 'down', d: 'm6.5 9.5 5.5 5.5 5.5-5.5' }, { className: 'up', d: 'm6.5 14.5 5.5-5.5 5.5 5.5' }]} />
      </button>
    </nav>
  );
}
