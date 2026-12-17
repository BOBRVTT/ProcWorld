// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Подводные локации (0.41): вход — место погружения на водном гексе. Устроены как подземелье (те же сцены, этажи,
// сохранение состояния, повторные посещения), но генерация своя. Четыре уровня глубины:
// 1 — отмель (песок, водоросли, лучи света), 2 — рифы и заросли ламинарии, 3 — глубины (обломки кораблей, руины, статуи, поселение),
// 4 — впадина (тьма, светящиеся организмы, пещеры).
import { T, hash, fbm } from "./gen.js";
import { LocalMap } from "./local.js";
import { seeded, pick, between } from "./rng.js";

export const DEPTHS = [
  { name: "Отмель", light: 0.9, open: 0.61, tint: 0x2a8aa0, alpha: 0.1 },
  { name: "Рифы и подводные заросли", light: 0.6, open: 0.575, tint: 0x1e7088, alpha: 0.16 },
  { name: "Глубины", light: 0.3, open: 0.545, tint: 0x123f60, alpha: 0.26 },
  { name: "Впадина", light: 0.05, open: 0.52, tint: 0x081a30, alpha: 0.38 }
];

export function buildUnderwater({ seed, col, row, floor = 1, floors = 4, treasure = "normal", reward = "normal", difficulty = "normal", step = 25 }, { AMOUNT, REWARD, floorDanger }) {
  const rand = seeded(col * 131 + floor * 17, row * 71 + floor * 3, seed + 6060);
  const D = DEPTHS[Math.min(3, floor - 1)], N = 100, m = new LocalMap(N);
  m.g.fill(T.void);
  Object.assign(m, { v5: true, b2: true, deco: "normal", dungeon5: true, underwater: true, style: "underwater", floor, floors, depth: D, rooms: [], doors: [], traps: [], lightsD: [], pillars: [], props: [], notes: [], wrecks: [], rays: [] });
  // 1. дно: клеточный автомат, чем глубже — тем больше скал и узких проходов
  const g = new Uint8Array(N * N);
  for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) g[y * N + x] = rand() < D.open ? 1 : 0;
  for (let it = 0; it < 5; it++) { const n = new Uint8Array(g); for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) { let k = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) k += g[(y + j) * N + x + i]; n[y * N + x] = k >= 5 ? 1 : 0; } g.set(n); }
  const comp = new Int32Array(N * N).fill(-1); let best = -1, bestN = 0, id = 0;
  for (let s = 0; s < N * N; s++) { if (!g[s] || comp[s] >= 0) continue; const q = [s]; comp[s] = id; for (let h = 0; h < q.length; h++) { const p = q[h], x = p % N, y = (p / N) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = (y + dy) * N + x + dx; if (g[t] && comp[t] < 0) { comp[t] = id; q.push(t); } } } if (q.length > bestN) { bestN = q.length; best = id; } id++; }
  const wx = col * 7.3 + floor * 3.1, wy = row * 5.9;
  for (let s = 0; s < N * N; s++) if (comp[s] === best) {
    const x = s % N, y = (s / N) | 0, n = fbm(wx + x / 14, wy + y / 14, seed + 6061 + floor, 3), n2 = fbm(wx + x / 9, wy + y / 9, seed + 6062 + floor, 2);
    m.g[s] = floor >= 4 ? (n > 0.58 ? T.seabed : T.abyss) : floor === 3 ? (n > 0.6 ? T.seagrass : n < 0.4 ? T.abyss : T.seabed)
      : floor === 2 ? (n2 > 0.64 ? T.coral : n > 0.52 ? T.seagrass : T.seabed) : (n > 0.6 ? T.seagrass : n2 > 0.68 ? T.coral : T.seabed);
  }
  const open = (x, y) => m.at(x, y) !== T.void;
  // 2. опорные точки (как пещерные залы) — для существ, сокровищ и объектов
  const cells = []; for (let s = 0; s < N * N; s++) if (m.g[s] !== T.void) cells.push(s);
  for (let n = 0; n < 4000 && m.rooms.length < 14 + floor * 2; n++) {
    const s = cells[Math.floor(rand() * cells.length)], x = s % N, y = (s / N) | 0;
    let k = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (open(x + i, y + j)) k++;
    if (k < 20 || m.rooms.some(r => Math.hypot(r.cx - x, r.cy - y) < 9)) continue;
    m.rooms.push({ x: x - 2, y: y - 2, w: 5, h: 5, cx: x, cy: y, cave: true });
  }
  m.rooms.sort((a, b) => (a.cx + a.cy) - (b.cx + b.cy));
  const first = m.rooms[0];
  m.start = [first.cx, first.cy]; m.put(first.cx, first.cy, T.stairs); first.kind = "entry";
  if (floor < floors) {
    const far = m.rooms.slice(1).sort((a, b) => Math.hypot(b.cx - first.cx, b.cy - first.cy) - Math.hypot(a.cx - first.cx, a.cy - first.cy))[0] ?? first;
    m.down = [far.cx, far.cy]; far.kind = "stairs"; m.put(far.cx, far.cy, T.stairs);
  }
  // 3. объекты по глубине
  const free = (x, y) => open(x, y) && m.at(x, y) !== T.stairs && !(m.down && Math.hypot(m.down[0] - x, m.down[1] - y) < 3) && Math.hypot(first.cx - x, first.cy - y) > 3;
  const rest = m.rooms.slice(1).filter(r => r.kind !== "stairs");
  const take = () => rest.splice(Math.floor(rand() * rest.length), 1)[0];
  const want = { 1: ["wreck", "statue", "reef", "reef"], 2: ["wreck", "ruins", "statue", "reef", "village"], 3: ["wreck", "wreck", "ruins", "village", "statue", "cave"], 4: ["cave", "cave", "ruins", "wreck", "statue"] }[Math.min(4, floor)];
  for (let i = 0; i < Math.min(rest.length, 3 + floor); i++) {
    const r = take(); if (!r) break;
    const kind = pick(rand, want);
    r.kind = kind;
    if (kind === "wreck") { const ang = rand() * 6.283; m.wrecks.push({ x: r.cx + 0.5, y: r.cy + 0.5, ang, len: between(rand, 8, 14), seed: Math.floor(rand() * 1e6) }); }
    else if (kind === "statue") { m.props.push([r.cx + 0.5, r.cy + 0.5, "seastatue"]); }
    else if (kind === "reef") for (let j = -4; j <= 4; j++) for (let k = -4; k <= 4; k++) { if (free(r.cx + k, r.cy + j) && Math.hypot(k, j) < 3 + rand() * 2) m.put(r.cx + k, r.cy + j, T.coral); }
    else if (kind === "ruins") { // затонувшие руины: обломки стен, колонны
      for (let k = -4; k <= 4; k += 2) { if (free(r.cx + k, r.cy - 4)) m.put(r.cx + k, r.cy - 4, T.ruin); if (free(r.cx + k, r.cy + 4) && rand() < 0.6) m.put(r.cx + k, r.cy + 4, T.ruin); }
      for (const [i, j] of [[-3, -2], [3, -2], [-3, 2], [3, 2]]) if (free(r.cx + i, r.cy + j) && rand() < 0.8) m.pillars.push([r.cx + i + 0.5, r.cy + j + 0.5, 0x7a9a9a]);
      for (let k = 0; k < 4; k++) { const x = r.cx + between(rand, -4, 4), y = r.cy + between(rand, -4, 4); if (free(x, y)) m.put(x, y, T.rubble); }
    }
    else if (kind === "village") { // поселение морского народа: круглые хижины из раковин и кораллов
      for (let k = 0; k < 3; k++) { const q = k * 2.1 + rand(), x = Math.round(r.cx + Math.cos(q) * 4), y = Math.round(r.cy + Math.sin(q) * 4); if (free(x, y)) m.props.push([x + 0.5, y + 0.5, "shellhut"]); }
      m.lightsD.push({ x: r.cx, y: r.cy, kind: "glow" });
    }
    else if (kind === "cave") { // тёмный грот: светящиеся грибы и кости
      for (let k = 0; k < 3; k++) { const x = r.cx + between(rand, -2, 2), y = r.cy + between(rand, -2, 2); if (free(x, y)) m.put(x, y, k ? T.bones : T.crystal); }
      m.lightsD.push({ x: r.cx, y: r.cy, kind: "crystal" });
    }
  }
  // свет: лучи солнца на отмели и в рифах, светящиеся организмы в глубине
  if (floor <= 2) for (let k = 0; k < 10 - floor * 3; k++) m.rays.push([between(rand, 5, N - 5), between(rand, 5, N - 5), 6 + rand() * 10, rand()]);
  for (let s = 0, n = 0; s < cells.length && n < 6 + floor * 4; s += 37) { const c = cells[(s * 7919) % cells.length], x = c % N, y = (c / N) | 0; if (m.at(x, y) !== T.void && hash(x, y, seed + floor) < 0.5) { m.lightsD.push({ x, y, kind: floor >= 3 ? "glow" : "ray" }); n++; } }
  // 4. сокровища: сундуки в обломках кораблей, тайники в руинах, раковины с жемчугом
  const rich = Math.max(1, Math.min(6, Math.round((1.5 + floor * 0.6) * (REWARD[reward] ?? 1)))), share = AMOUNT[treasure] ?? 1;
  m.spots5 = [];
  const put = s => { if (free(s.x, s.y) && !m.spots5.some(o => o.x === s.x && o.y === s.y)) m.spots5.push(s); };
  for (const r of m.rooms.slice(1)) {
    if (r.kind === "wreck") put({ x: r.cx + 1, y: r.cy, type: "chest", name: "в обломках корабля", rich: Math.min(6, rich + 1) });
    else if (r.kind === "ruins" && rand() < 0.7 * share) put({ x: r.cx, y: r.cy, type: "strongbox", name: "в затонувших руинах", rich });
    else if (r.kind === "cave" && rand() < 0.5 * share) put({ x: r.cx, y: r.cy + 1, type: "remains", name: "в подводном гроте", rich });
    else if (rand() < 0.2 * share) put({ x: r.cx, y: r.cy, type: "stash", name: "на дне", rich: Math.max(1, rich - 1), hidden: true, dc: 12 + Math.min(4, rich) });
  }
  m.rich = rich; m.danger = floorDanger(floor, step, difficulty);
  // стены по границе дна (скалы)
  const edges = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!open(x, y)) continue;
    if (!open(x, y - 1)) edges.push([0, y, x]);
    if (!open(x, y + 1)) edges.push([0, y + 1, x]);
    if (!open(x - 1, y)) edges.push([1, x, y]);
    if (!open(x + 1, y)) edges.push([1, x + 1, y]);
  }
  m.edges = edges;
  return m;
}
