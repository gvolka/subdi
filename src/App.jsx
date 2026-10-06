import { useEffect } from 'react';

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
        <div id="view"></div>
        <header id="topbar" className="glass cap"></header>
        <nav id="ribbon" className="glass cap">
          <div id="ribwrap"></div>
          <button className="tb" id="ribtoggle" data-tip="Show all commands">
            <svg viewBox="0 0 24 24"><path className="down" d="m6.5 9.5 5.5 5.5 5.5-5.5" /><path className="up" d="m6.5 14.5 5.5-5.5 5.5 5.5" /></svg>
          </button>
        </nav>
        <div id="row2">
          <nav id="crvrow" className="glass cap"></nav>
          <nav id="selrow" className="glass cap"></nav>
        </div>
        <aside id="side">
          <section id="layers" className="glass panel">
            <button className="tb expand" data-tip="Show layers"><svg viewBox="0 0 24 24"><path d="m14.5 6-6 6 6 6" /></svg></button>
            <header>
              <h2>Layers</h2>
              <button className="tb" id="l-assign" data-tip="Move selection to current layer"><svg viewBox="0 0 24 24"><path d="M4 12h11m0 0-4-4m4 4-4 4" /><path d="M19 5v14" /></svg></button>
              <button className="tb" id="l-select" data-tip="Select objects on current layer"><svg viewBox="0 0 24 24"><path d="M6 3.5 18.5 10l-5.3 1.8-2 5.6z" /></svg></button>
              <button className="tb" id="l-add" data-tip="New layer"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg></button>
              <button className="tb" id="l-del" data-tip="Delete current layer"><svg viewBox="0 0 24 24"><path d="M5 7h14M9 7V5h6v2M7 7l1 12h8l1-12" /></svg></button>
              <button className="tb" data-collapse data-tip="Collapse"><svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6" /></svg></button>
            </header>
            <div className="body" id="layerlist"></div>
          </section>
          <section id="props" className="glass panel">
            <button className="tb expand" data-tip="Show properties"><svg viewBox="0 0 24 24"><path d="m14.5 6-6 6 6 6" /></svg></button>
            <header>
              <h2>Properties</h2>
              <button className="tb" data-collapse data-tip="Collapse"><svg viewBox="0 0 24 24"><path d="m9.5 6 6 6-6 6" /></svg></button>
            </header>
            <div className="body" id="propbody"></div>
          </section>
        </aside>
        <footer id="cmdbar" className="glass cap">
          <span className="lbl">Command</span>
          <input id="cmd" list="cmdlist" placeholder="Type a command…" autoComplete="off" spellCheck="false" />
          <datalist id="cmdlist"></datalist>
          <span id="msg"></span>
          <span className="chip" id="modechip">Object</span>
          <span id="coords"></span>
          <button className="tb" id="cmdtoggle" data-tip="Collapse command line">
            <svg viewBox="0 0 24 24"><path className="c-l" d="m14.5 6-6 6 6 6" /><path className="c-r" d="m9.5 6 6 6-6 6" /></svg>
          </button>
        </footer>
        <div id="menu" className="glass menu" hidden></div>
        <div id="help" className="glass" hidden></div>
        <div id="scrim" hidden></div>
        <div id="dialog" className="glass" hidden role="dialog" aria-modal="true"></div>
        <div id="toast" className="glass"></div>
        <input type="file" id="fileIn" hidden />
      </div>
      <div id="tip" hidden></div>
    </>
  );
}
