import { S } from '../state/doc.js';
import { VPS, updateCam, viewState } from '../view/viewports.js';
import { navRotate } from '../view/navigation.js';
import { layoutLabels, requestRender } from '../view/render.js';
import { refreshToolbar } from '../ui/toolbar.js';
import { hideTip } from '../ui/tooltips.js';
import { closeMenu } from '../ui/menus.js';
import { ov } from '../view/scene.js';
import { localXY, vpAt } from './pointer.js';

/* ================= Touch ================= */
// One finger orbits the view the gesture started in.
const T = { pts: new Map(), mode: null, vp: null };

export function touchDown(e) {
  closeMenu(); hideTip();
  const p = localXY(e);
  if (!T.pts.size) {
    const vp = vpAt(p.x, p.y); if (!vp) return;
    const vi = VPS.indexOf(vp);
    if (S.active !== vi) { S.active = vi; layoutLabels(); refreshToolbar(); requestRender(); }
    updateCam(vp);
    Object.assign(T, { vp, mode: 'pending', sx: p.x, sy: p.y, before: viewState(vp) });
  }
  ov.setPointerCapture(e.pointerId);
  T.pts.set(e.pointerId, p);
}

export function touchMove(e) {
  const prev = T.pts.get(e.pointerId); if (!prev) return;
  const p = localXY(e); T.pts.set(e.pointerId, p);
  if (T.mode === 'pending' && Math.hypot(p.x - T.sx, p.y - T.sy) > 8) T.mode = 'orbit';
  if (T.mode === 'orbit') { navRotate(T.vp, p.x - prev.x, p.y - prev.y); requestRender(); }
}

export function touchUp(e) {
  if (!T.pts.delete(e.pointerId)) return;
  if (T.pts.size) return;
  if (T.mode === 'orbit') { T.vp.hist.push(T.before); T.vp.fut.length = 0; }
  T.mode = null; requestRender();
}
