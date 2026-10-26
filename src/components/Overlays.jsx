// Menus, help, dialogs and the toast. They start hidden and the engine shows them.
export default function Overlays() {
  return (
    <>
      <div id="menu" className="glass menu" hidden></div>
      <div id="help" className="glass" hidden></div>
      <div id="scrim" hidden></div>
      <div id="dialog" className="glass" hidden role="dialog" aria-modal="true"></div>
      <div id="toast" className="glass"></div>
      <input type="file" id="fileIn" hidden />
    </>
  );
}
