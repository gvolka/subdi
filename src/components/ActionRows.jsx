// Curve tools and selection tools under the ribbon, filled by engine/ui/ribbon.js.
export default function ActionRows() {
  return (
    <div id="row2">
      <nav id="crvrow" className="glass cap" aria-label="Curves"></nav>
      <nav id="selrow" className="glass cap" aria-label="Selection"></nav>
    </div>
  );
}
