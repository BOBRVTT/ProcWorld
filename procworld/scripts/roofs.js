// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Крыши зданий на картах местности. Крыша видна, пока герой снаружи; у окна своего здания она полупрозрачна,
// внутри здания исчезает и возвращается при выходе. Мастер видит крыши полупрозрачными (чтобы видеть NPC внутри).
// Слой лежит над токенами (в группе интерфейса), поэтому скрывает и обстановку, и существ внутри — но не меняет стены и зрение Foundry.
import { ID, report } from "./core.js";
import { draw } from "./render.js";
import { T } from "./gen.js";
import { houseMat } from "./houses.js";
import { signName } from "./art.js";

const PALETTE = {
  thatch: [0xb8954f, 0x9c7a3a, 0x7d602b], shingle: [0x7a5a3c, 0x654a30, 0x4f3a25], tile: [0xb5533a, 0x9a4330, 0x7a3426],
  slate: [0x5d6670, 0x4c545d, 0x3a4048], clay: [0xcfae7d, 0xb8976a, 0x9c7f58], stone: [0x8d8a84, 0x77746f, 0x5f5c58], snow: [0xf2f5f8, 0xdfe6ec, 0xc6d0d8]
};
// Материал крыши: по богатству, биому и назначению здания
export function roofKind(b, m) {
  if (b.pid >= 0 && m.blds?.[b.pid]) b = m.blds[b.pid]; // 0.48: у пристройки та же кровля, что у дома
  if (b.castle || b.role === "keep") return "stone";
  const g = m.biome5 ?? m.biome, w = m.wealth ?? (m.kind === "city" ? 4 : 3);
  const mat = houseMat(b, m); // 0.45: крыша по материалу дома
  if (mat === "wattle") return "thatch";
  if (mat === "clay") return g === "desert" ? "clay" : "tile";
  if (mat === "stone" && g !== "desert") return w >= 4 ? "slate" : "shingle";
  if (g === "desert") return "clay";
  if (g === "snow" || g === "mountain") return w >= 4 ? "slate" : "shingle";
  if (["temple", "tavern"].includes(b.role) && w >= 3) return "tile";
  const h = ((b.x * 73856093) ^ (b.y * 19349663)) >>> 0, r = (h % 1000) / 1000; // у каждого дома своя крыша, но повторяемо
  if (w <= 2) return r < 0.85 ? "thatch" : "shingle";
  if (w >= 5) return r < 0.65 ? "tile" : r < 0.85 ? "slate" : "shingle";
  if (m.kind === "village") return w >= 4 ? (r < 0.6 ? "shingle" : "thatch") : (r < 0.7 ? "thatch" : "shingle");
  return r < 0.6 ? "shingle" : r < 0.85 ? "tile" : "thatch";
}
// Фигуры крыши в пикселях: два ската вдоль длинной стороны, конёк, полосы черепицы/соломы; плоская каменная — с зубцами
export function roofOps(b, m, size) {
  const k = roofKind(b, m), [c0, c1, c2] = PALETTE[k], ops = [], snowy = (m.biome5 ?? m.biome) === "snow";
  const x = b.x * size, y = b.y * size, w = b.w * size, h = b.h * size, o = size * 0.12;
  const R = (color, v, a = 1) => ops.push(["r", color, a, v]);
  R(0x000000, [x + o, y + o, w, h], 0.25); // тень
  if (k === "stone") {
    R(c1, [x, y, w, h]); R(c0, [x + size * 0.5, y + size * 0.5, w - size, h - size]);
    for (let i = 0; i < b.w; i += 2) { R(c2, [x + i * size, y, size * 0.6, size * 0.4]); R(c2, [x + i * size, y + h - size * 0.4, size * 0.6, size * 0.4]); }
    for (let j = 0; j < b.h; j += 2) { R(c2, [x, y + j * size, size * 0.4, size * 0.6]); R(c2, [x + w - size * 0.4, y + j * size, size * 0.4, size * 0.6]); }
    return ops;
  }
  const along = b.w >= b.h; // конёк вдоль длинной стороны
  const top = snowy ? PALETTE.snow : null;
  if (along) {
    R(top?.[0] ?? c0, [x, y, w, h / 2]); R(top?.[1] ?? c1, [x, y + h / 2, w, h / 2]);
    for (let j = size * 0.5; j < h / 2; j += size * 0.5) { R(c2, [x, y + j, w, size * 0.05], 0.5); R(c2, [x, y + h / 2 + j, w, size * 0.05], 0.5); }
    R(c2, [x, y + h / 2 - size * 0.08, w, size * 0.16]);
  } else {
    R(top?.[0] ?? c0, [x, y, w / 2, h]); R(top?.[1] ?? c1, [x + w / 2, y, w / 2, h]);
    for (let i = size * 0.5; i < w / 2; i += size * 0.5) { R(c2, [x + i, y, size * 0.05, h], 0.5); R(c2, [x + w / 2 + i, y, size * 0.05, h], 0.5); }
    R(c2, [x + w / 2 - size * 0.08, y, size * 0.16, h]);
  }
  if (k !== "thatch" && (m.wealth ?? 3) >= 3) { // печная труба
    const cx = x + w * 0.72, cy = y + h * (along ? 0.25 : 0.3);
    R(0x5a4a42, [cx, cy, size * 0.45, size * 0.45]); R(0x222222, [cx + size * 0.1, cy + size * 0.1, size * 0.25, size * 0.25]);
  }
  return ops;
}

// 0.48: «крыша» пещеры — травянистый холм над гротом, с камнями по краю и тёмным устьем
export function caveRoofOps(c, m, size) {
  const ops = [], N = m.N, base = m.base ?? 2, set = new Set(c.cells);
  const pal = m.snowy ? [0xe8eef2, 0xd8e0e6, 0xc6d0d8] : base === 6 /* desert */ || m.underT === 6 ? [0xc9a86a, 0xb8975a, 0xa8874a] : [0x4d7a3a, 0x568a40, 0x3f6a30];
  const R = (color, v, a = 1) => ops.push(["r", color, a, v]), C = (color, v, a = 1) => ops.push(["c", color, a, v]);
  for (const q of c.cells) { const x = q % N, y = q / N | 0; R(0x000000, [(x + 0.25) * size, (y + 0.25) * size, size, size], 0.18); }
  for (const q of c.cells) { const x = q % N, y = q / N | 0, h = ((x * 73856093) ^ (y * 19349663)) >>> 0; R(pal[h % 3], [x * size - 0.5, y * size - 0.5, size + 1, size + 1]); }
  for (const q of c.cells) {
    const x = q % N, y = q / N | 0, h = ((x * 83492791) ^ (y * 2654435761)) >>> 0;
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => !set.has((y + j) * N + x + i));
    if (edge && h % 3 === 0) { C(0x5f5c58, [(x + 0.5) * size, (y + 0.5) * size, size * 0.45]); C(0x8d8a84, [(x + 0.42) * size, (y + 0.42) * size, size * 0.28]); }
    else if (!edge && h % 11 === 0) { C(0x2f5a26, [(x + 0.5) * size, (y + 0.5) * size, size * 0.6]); C(0x3d7030, [(x + 0.4) * size, (y + 0.4) * size, size * 0.35]); }
  }
  const [mx, my] = c.mouth; // устье
  C(0x5f5c58, [(mx + 1 + c.dir[0] * 0.2) * size, (my + 1 + c.dir[1] * 0.2) * size, size * 1.5]); C(0x111111, [(mx + 1) * size, (my + 1) * size, size * 1.1]);
  return ops;
}

// Окна здания (клетки стен с окнами) — для полупрозрачности рядом с окном
function windowsOf(b, m) {
  const out = [];
  for (const key of m.windows ?? []) {
    const x = key % m.N, y = Math.floor(key / m.N);
    if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) out.push([x + 0.5, y + 0.5]);
  }
  return out;
}

export class Roofs {
  constructor(scene, model) {
    this.scene = scene; this.m = model; this.size = scene.grid.size;
    this.root = new PIXI.Container(); this.root.eventMode = "none";
    const PT = foundry.canvas?.containers?.PreciseText ?? globalThis.PreciseText ?? PIXI.Text, seed = scene.flags?.[ID]?.seed ?? 0, s = this.size;
    const v8 = !!PIXI.VERSION?.startsWith?.("8");
    this.items = (model.blds ?? []).filter(b => !model.ruined && b.w >= 3 && b.h >= 3).map(b => {
      const g = new PIXI.Container(), roof = new PIXI.Graphics(); draw(roof, roofOps(b, model, s)); g.addChild(roof);
      const name = signName(b, seed);
      if (name) { // 0.46: название заведения на крыше — исчезает вместе с крышей, когда герой входит
        const fs = Math.max(12, Math.min(s * 0.55, (b.w * s) / Math.max(6, name.length) * 1.6));
        const style = v8 ? { fontFamily: "Signika", fontSize: fs, fontWeight: "bold", fill: "#fff3d0", stroke: { color: "#2a1a0a", width: Math.max(3, fs / 6) }, align: "center", wordWrap: true, wordWrapWidth: b.w * s * 0.95 }
          : { fontFamily: "Signika", fontSize: fs, fontWeight: "bold", fill: "#fff3d0", stroke: "#2a1a0a", strokeThickness: Math.max(3, fs / 6), align: "center", wordWrap: true, wordWrapWidth: b.w * s * 0.95 };
        const t = new PT(name, style); t.anchor?.set(0.5, 0.5); t.position.set((b.x + b.w / 2) * s, (b.y + b.h / 2) * s); g.addChild(t);
      }
      this.root.addChild(g);
      return { b, g, win: windowsOf(b, model), want: 1 };
    });
    for (const c of model.caves5 ?? []) { // 0.48: пещеры в холмах
      const g = new PIXI.Container(), roof = new PIXI.Graphics(); draw(roof, caveRoofOps(c, model, s)); g.addChild(roof); this.root.addChild(g);
      this.items.push({ b: c, g, win: [], want: 1, cave: new Set(c.floor) });
    }
    this.last = 0;
    this.tick = () => { try { this.update(); } catch (err) { report("Крыши", err, { quiet: true }); this.detach(); } };
  }
  attach() {
    const d = canvas.dimensions;
    this.root.position.set(d.sceneX ?? 0, d.sceneY ?? 0);
    (canvas.interface ?? canvas.stage).addChild(this.root);
    this.root.zIndex = -100; canvas.interface?.sortChildren?.();
    canvas.app.ticker.add(this.tick);
    this.update(true);
  }
  detach() { canvas.app?.ticker?.remove(this.tick); this.root.parent?.removeChild(this.root); this.root.destroy({ children: true }); this.items = []; }
  // Чьи глаза учитываем: игрок — свои токены; мастер — выбранные токены
  viewers() {
    const own = game.user.isGM ? canvas.tokens.controlled : canvas.tokens.placeables.filter(t => t.isOwner && t.actor?.type === "character");
    const list = own.length ? own : canvas.tokens.controlled;
    return list.map(t => ({ x: t.center.x / this.size, y: t.center.y / this.size }));
  }
  update(force = false) {
    const now = Date.now();
    if (!force && now - this.last < 150) { this.fade(); return; }
    this.last = now;
    const eyes = this.viewers(), base = game.user.isGM ? 0.35 : 1, win = (Number(game.settings.get(ID, "windowRange")) || 10) / (this.scene.grid.distance || 5) + 0.5;
    for (const it of this.items) {
      if (it.cave) { const N = this.m.N, inC = eyes.some(e => it.cave.has(Math.floor(e.y) * N + Math.floor(e.x))); it.want = inC ? 0 : base; continue; }
      const { b } = it, root = b.pid >= 0 ? this.m.blds[b.pid] ?? b : b; // 0.48: дом с пристройками — одна крыша для глаз
      const group = [root, ...(root.ann ?? []).map(k => this.m.blds[k]).filter(Boolean)];
      const inside = eyes.some(e => group.some(q => e.x > q.x && e.x < q.x + q.w && e.y > q.y && e.y < q.y + q.h));
      const nearWin = !inside && it.win.some(([wx, wy]) => eyes.some(e => Math.hypot(e.x - wx, e.y - wy) <= win));
      it.want = inside ? 0 : nearWin ? Math.min(base, 0.45) : base;
    }
    this.fade();
  }
  fade() { for (const it of this.items) { const a = it.g.alpha; if (Math.abs(a - it.want) > 0.01) it.g.alpha = a + (it.want - a) * 0.25; else it.g.alpha = it.want; it.g.visible = it.g.alpha > 0.01; } }
}
