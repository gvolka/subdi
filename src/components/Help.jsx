// Keyboard and mouse reference. The engine shows and hides it with ? or the help button.
const COLUMNS = [
  [
    { title: "Viewport (Rhino)", items: [
      ["Right-drag", "Rotate (perspective) · pan (parallel)"],
      ["Shift + Right-drag", "Pan"],
      ["Ctrl + Right-drag", "Zoom"],
      ["Ctrl+Shift + Right-drag", "Rotate any view"],
      ["Wheel", "Zoom at cursor"],
      ["Middle-drag", "Pan"],
      ["Right-click", "Repeat last command"],
      ["Arrows · PgUp/PgDn", "Rotate/pan · zoom"],
      ["Home / End", "Undo / redo view"],
      ["F · A", "Zoom selected · extents all"],
      ["K", "Clean (arctic) display"],
    ] },
    { title: "Curves", items: [
      ["Curve", "Click points on the view's construction plane; Enter / right-click to finish, click the first point to close"],
      ["Sweep · Loft · Revolve", "Select curves (rail first for Sweep) and run"],
    ] },
  ],
  [
    { title: "Selection", items: [
      ["Ctrl+Shift + click", "Pick any point, edge or face in any mode (click again to deselect)"],
      ["Ctrl+Shift + drag", "Window-add sub-objects"],
      ["Click", "Select by pick filter"],
      ["Shift / Ctrl + click", "Add / remove"],
      ["Drag left→right", "Window"],
      ["Drag right→left", "Crossing"],
      ["Dbl-click edge", "Edge loop"],
      ["1 2 3 4", "Pick objects · points · edges · faces"],
      ["> <", "Grow · shrink"],
    ] },
  ],
  [
    { title: "Transform & edit", items: [
      ["G · W · E · R · Q", "Gumball · move · rotate · scale · select"],
      ["Drag selection", "Free move on the construction plane"],
      ["X / hold Alt", "Snap"],
      ["B", "Soft selection"],
      ["Tab", "Smooth ↔ box display"],
      ["Ctrl+E", "Extrude"],
      ["I · L", "Insert loop · select loop"],
      ["Del", "Delete / dissolve"],
      ["Cut", "Click edges to insert points; two points on a face split it"],
      ["Ctrl+D · Ctrl+J", "Duplicate · join"],
      ["Enter", "Repeat last command"],
    ] },
  ],
];

export default function Help() {
  return (
    <div id="help" className="glass" hidden>
      <h3>SubDi — controls</h3>
      <div className="info">Rhino viewport navigation and sub-object picking, Maya-style component editing. Type any command in the command line (Space to focus).</div>
      <div className="cols">
        {COLUMNS.map((col, i) => (
          <div key={i}>
            {col.map(sec => (
              <section key={sec.title}>
                <h4>{sec.title}</h4>
                <dl>
                  {sec.items.map(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={k + ':d'}>{v}</dd>])}
                </dl>
              </section>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
