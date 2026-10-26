// Line icon on a 24px grid. Pass path data as `d`, or several paths as `paths`.
export default function Icon({ d, paths }) {
  const list = paths || [{ d }];
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {list.map((p, i) => <path key={i} className={p.className} d={p.d} />)}
    </svg>
  );
}
