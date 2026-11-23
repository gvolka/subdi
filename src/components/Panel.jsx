import Icon from './Icon.jsx';

const LEFT = 'm14.5 6-6 6 6 6';
const RIGHT = 'm9.5 6 6 6-6 6';

// A side panel that can collapse to a round button. `actions` go in the header before the collapse button.
export default function Panel({ id, title, bodyId, actions }) {
  return (
    <section id={id} className="glass panel" aria-label={title}>
      <button className="tb expand" data-tip={`Show ${title.toLowerCase()}`}><Icon d={LEFT} /></button>
      <header>
        <h2>{title}</h2>
        {actions}
        <button className="tb" data-collapse data-tip="Collapse"><Icon d={RIGHT} /></button>
      </header>
      <div className="body" id={bodyId}></div>
    </section>
  );
}
