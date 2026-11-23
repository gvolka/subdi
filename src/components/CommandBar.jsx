import Icon from './Icon.jsx';

export default function CommandBar() {
  return (
    <footer id="cmdbar" className="glass cap" aria-label="Command line">
      <label className="lbl" htmlFor="cmd">Command</label>
      <input id="cmd" list="cmdlist" placeholder="Type a command…" autoComplete="off" spellCheck="false" />
      <datalist id="cmdlist"></datalist>
      <span id="msg" role="status" aria-live="polite"></span>
      <span className="chip" id="modechip" aria-label="Pick mode">Object</span>
      <span id="coords"></span>
      <button className="tb" id="cmdtoggle" data-tip="Collapse command line">
        <Icon paths={[{ className: 'c-l', d: 'm14.5 6-6 6 6 6' }, { className: 'c-r', d: 'm9.5 6 6 6-6 6' }]} />
      </button>
    </footer>
  );
}
