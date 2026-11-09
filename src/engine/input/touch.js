import { S } from '../state/doc.js';
import { VPS, updateCam, viewState } from '../view/viewports.js';
import { navPan, navRotate, zoomAt } from '../view/navigation.js';
import { layoutLabels, requestRender } from '../view/render.js';
import { refreshToolbar } from '../ui/toolbar.js';
import { hideTip } from '../ui/tooltips.js';
import { closeMenu } from '../ui/menus.js';
import { ov } from '../view/scene.js';
import { localXY, pickLoopAt, setPointer, vpAt } from './pointer.js';
import { onSelChange, selApply, selClear, selCount } from '../select/selection.js';
import { boxSelect, pickCurrent, pickEdge, pickFace, pickVertex } from '../select/picking.js';
import { msg } from '../ui/messages.js';
import { gizmoFrame, gizmoHandles, hitHandle } from '../tools/gizmo.js';
import { DRAG, beginXform, endXform, updateXform } from '../tools/transform.js';
import { ITOOL, finishITool, iToolClick } from '../tools/interactive.js';

/* ================= Touch ================= */
// Tap selects, double tap picks an edge loop (or connected faces). One finger orbits the view the gesture started in. Two fingers pan, and pinching zooms around the middle of the fingers.
// Dragging a gumball handle with one finger moves, rotates or scales like the mouse.
// Press and hold, then drag, to draw a selection window that adds to the selection.
const PINCH = 1; // how strongly a pinch zooms, 1 keeps the model under the fingers
const T = { pts: new Map(), mode: null, vp: null };

export function touchDown(e) {
  closeMenu(); hideTip();
  const p = localXY(e);
  if (!T.pts.size) {
    const vp = vpAt(p.x, p.y); if (!vp) return;
    const vi = VPS.indexOf(vp);
    if (S.active !== vi) { S.active = vi; layoutLabels(); refreshToolbar(); requestRender(); }
    updateCam(vp);
    Object.assign(T, { vp, id: e.pointerId, mode: 'pending', sx: p.x, sy: p.y, t0: performance.now(), before: viewState(vp) });
    clearTimeout(T.hold);
    const G = !ITOOL && !DRAG && gizmoFrame();
    const h = G && hitHandle(gizmoHandles(vp, G), p.x, p.y, 12);
    if (h && beginXform(vp, h, p.x, p.y)) { T.mode = 'xform'; requestRender(); }
    else T.hold = setTimeout(() => {
      if (T.mode !== 'pending' || T.pts.size !== 1) return;
      T.mode = 'box'; setPointer({ kind: 'box', sx: T.sx, sy: T.sy, x: T.sx, y: T.sy });
      if (navigator.vibrate) navigator.vibrate(12);
      msg('Drag to select a window'); requestRender();
    }, 450);
  }
  ov.setPointerCapture(e.pointerId);
  T.pts.set(e.pointerId, p);
  if (T.mode === 'xform') return; // a second finger doesn't interrupt a gumball drag
  if (T.pts.size === 2) { clearTimeout(T.hold); if (T.mode === 'box') setPointer(null); T.mode = 'pinch'; T.pinch = pinchOf(); }
}

function pinchOf() {
  const [a, b] = [...T.pts.values()];
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1) };
}

export function touchMove(e) {
  const prev = T.pts.get(e.pointerId); if (!prev) return;
  const p = localXY(e); T.pts.set(e.pointerId, p);
  if (e.pointerId !== T.id && T.mode !== 'pinch') return; // only the first finger drives one-finger gestures
  if (T.mode === 'pending' && Math.hypot(p.x - T.sx, p.y - T.sy) > 8) { clearTimeout(T.hold); T.mode = 'orbit'; }
  if (T.mode === 'xform') { updateXform(p.x, p.y, e); return; }
  if (T.mode === 'box') { setPointer({ kind: 'box', sx: T.sx, sy: T.sy, x: p.x, y: p.y }); requestRender(); return; }
  if (T.mode === 'orbit') { navRotate(T.vp, p.x - prev.x, p.y - prev.y); requestRender(); }
  else if (T.mode === 'pinch' && T.pts.size === 2) {
    const q = pinchOf(), o = T.pinch;
    navPan(T.vp, q.x - o.x, q.y - o.y);
    zoomAt(T.vp, q.x, q.y, Math.pow(o.d / q.d, PINCH));
    T.pinch = q; requestRender();
  }
}

export function touchUp(e) {
  if (!T.pts.delete(e.pointerId)) return;
  if (T.pts.size) { if (T.mode === 'pinch') T.mode = 'done'; return; } // wait for the last finger, so the view doesn't jump
  clearTimeout(T.hold);
  if (T.mode === 'pending' && performance.now() - T.t0 < 500) tap(T.vp, T.sx, T.sy);
  else if (T.mode === 'xform') endXform();
  else if (T.mode === 'box') {
    const p = localXY(e); setPointer(null);
    if (Math.hypot(p.x - T.sx, p.y - T.sy) > 6) boxSelect(T.vp, T.sx, T.sy, p.x, p.y, 'add', S.mode);
    msg('');
  }
  else if (T.mode === 'orbit' || T.mode === 'pinch' || T.mode === 'done') { T.vp.hist.push(T.before); T.vp.fut.length = 0; }
  T.mode = null; requestRender();
}

// fingers are less exact than a mouse, so points and edges get a bigger pick radius
function touchPick(vp, x, y) {
  if (S.mode === 'vertex') return pickVertex(vp, x, y, 22);
  if (S.mode === 'edge') return pickEdge(vp, x, y, 16);
  if (S.mode === 'face') return pickFace(vp, x, y);
  return pickCurrent(vp, x, y);
}

let lastTap = null;
function tap(vp, x, y) {
  updateCam(vp);
  const now = performance.now(), dbl = lastTap && now - lastTap.t < 350 && Math.hypot(x - lastTap.x, y - lastTap.y) < 24;
  lastTap = dbl ? null : { t: now, x, y };
  // curve and cut tools: tap adds a point, double tap finishes (there's no Enter key on a phone)
  if (ITOOL) { if (dbl) finishITool(); else iToolClick(vp, x, y); return; }
  if (dbl && pickLoopAt(vp, x, y, false, false, 16)) return;
  const hit = touchPick(vp, x, y);
  if (hit) selApply([hit], 'replace');
  else if (selCount()) { selClear(); onSelChange(); }
}
