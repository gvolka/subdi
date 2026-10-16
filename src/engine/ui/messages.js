import { $ } from '../dom.js';

/* ================= Messages ================= */
export function msg(t){$('#msg').textContent=t||'';}
export function toast(t){const el=$('#toast');el.textContent=t;el.classList.add('show');clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),2000);msg(t);}
export const C3=(v,e,f)=>({v:v||new Set(),e:e||new Set(),f:f||new Set()});
