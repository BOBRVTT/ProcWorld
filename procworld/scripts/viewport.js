// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Каждый компьютер тратит силы только на то, что видно на его экране (0.52): огни и двери за краем кадра не рисуются,
// а шаги жителей и зверей за краем кадра не анимируются (фишка сразу оказывается на новом месте).
// Работает только на картах модуля. Свет, зрение и столкновения считает Foundry — здесь ничего из этого не меняется.
import { ID, report } from "./core.js";
import { viewRect } from "./raster.js";

const PAD = 150;       // запас за краем кадра, пикселей сцены
const EVERY = 500;     // как часто перепроверяем без движения камеры (двери и огни могли появиться), мс
const MESHES = ["background", "coloration", "illumination"];
const hidden = new Set(); // что скрыли мы: чужие renderable = false не трогаем
let sig = "", at = 0, off = false;

export const isOurMap = () => ["local", "dungeon"].includes(canvas.scene?.flags?.[ID]?.type);
function show(o, on) {
  if (!o || o.destroyed) return;
  if (on) { if (hidden.delete(o)) o.renderable = true; }
  else if (o.renderable) { o.renderable = false; hidden.add(o); }
}
function tick() {
  if (off || !canvas.ready || !isOurMap()) return;
  try {
    const v = viewRect(), now = performance.now(), s = `${Math.round(v.l)},${Math.round(v.t)},${Math.round(v.r)},${Math.round(v.b)}`;
    if (s === sig && now - at < EVERY) return;
    sig = s; at = now;
    for (const o of hidden) if (o.destroyed) hidden.delete(o);
    const near = (x, y, r) => x + r > v.l - PAD && x - r < v.r + PAD && y + r > v.t - PAD && y - r < v.b + PAD;
    for (const light of canvas.lighting?.placeables ?? []) {
      const src = light.lightSource;
      if (!src || !Number.isFinite(src.x) || !Number.isFinite(src.radius)) continue;
      const on = near(src.x, src.y, src.radius);
      for (const k of MESHES) show(src[k], on);
    }
    for (const door of canvas.controls?.doors?.children ?? []) if (door.wall) show(door, near(door.position.x, door.position.y, 100));
  } catch (err) { off = true; restore(); report("Огни и двери за кадром", err, { quiet: true }); }
}
function restore() { for (const o of [...hidden]) show(o, true); hidden.clear(); }

// Шаг фишки модуля за краем кадра (и начало, и конец пути не видны) — без анимации. Свои, выбранные и видящие фишки не трогаем.
const unseen = (token, to) => {
  if (!isOurMap() || !token.document?.flags?.[ID]?.slot || token.controlled || token.isPreview || token.document.sight?.enabled) return false;
  if (to?.x === undefined && to?.y === undefined) return false;
  const v = viewRect(), w = Math.max(token.w ?? 0, token.h ?? 0, 100) * 2, out = (x, y) => x + w < v.l || x - w > v.r || y + w < v.t || y - w > v.b;
  const a = token.position, b = { x: to.x ?? a.x, y: to.y ?? a.y };
  return out(a.x, a.y) && out(b.x, b.y);
};
function quietSteps() {
  const proto = CONFIG.Token?.objectClass?.prototype, was = proto?.animate;
  if (typeof was !== "function") return;
  proto.animate = function(to, options = {}, ...rest) {
    let skip = false;
    try { skip = unseen(this, to); } catch (e) { /* рисуем как обычно */ }
    return was.call(this, to, skip ? { ...options, duration: 0 } : options, ...rest);
  };
}

export function setupViewport() { quietSteps(); }
export function attachViewport() { sig = ""; canvas.app.ticker.remove(tick); if (isOurMap()) canvas.app.ticker.add(tick); }
export function detachViewport() { canvas.app?.ticker?.remove(tick); restore(); }
