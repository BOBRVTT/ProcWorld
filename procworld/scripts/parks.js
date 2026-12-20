// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// 0.48 (fx ≥ 5): сады, парки и живые лабиринты в поселениях; рынки со светлыми навесами; придорожные торжки;
// стены Foundry вдоль живой изгороди. Только новые карты: всё вызывается из генерации при m.fx >= 5.
import { T } from "./gen.js";
import { seeded, between, pick } from "./rng.js";

const TAU = Math.PI * 2;
const LAWN = new Set([T.grass, T.meadow, T.garden, T.forest, T.dirt]);
const GROUND = new Set([T.grass, T.meadow, T.garden, T.forest, T.dirt, T.desert, T.sand, T.snow, T.ash, T.cinder, T.conifer, T.jungle, T.mud, T.scorched, T.basalt, T.stone]);

// ---------------------------------------------------------------- стены вдоль изгороди (и любого набора клеток)
// Граница между клеткой изгороди и не-изгородью — отрезок стены; соседние отрезки сливаются в один.
export function edgeWalls(m, solid, extra = {}) {
  const N = m.N, S = (x, y) => m.inb(x, y) && solid(x, y), out = [];
  for (let X = 1; X < N; X++) { let y0 = -1; for (let y = 0; y <= N; y++) { const e = y < N && S(X - 1, y) !== S(X, y); if (e && y0 < 0) y0 = y; if (!e && y0 >= 0) { out.push(m.wall(X, y0, X, y)); y0 = -1; } } }
  for (let Y = 1; Y < N; Y++) { let x0 = -1; for (let x = 0; x <= N; x++) { const e = x < N && S(x, Y - 1) !== S(x, Y); if (e && x0 < 0) x0 = x; if (!e && x0 >= 0) { out.push(m.wall(x0, Y, x, Y)); x0 = -1; } } }
  for (const w of out) Object.assign(w, extra);
  return out;
}
export function hedgeWalls(m) {
  let any = false; for (let i = 0; i < m.g.length && !any; i++) any = m.g[i] === T.hedge;
  if (any) edgeWalls(m, (x, y) => m.at(x, y) === T.hedge, { hedge: true });
}

// ---------------------------------------------------------------- фонтан: колодец 3×3 с водой в центре (art.js рисует фонтан по m.fountains)
function fountainAt(m, x, y, big = false) {
  const s = big ? 4 : 3;
  m.fill(x - 1, y - 1, s, s, T.well, true); m.fill(x, y, s - 2, s - 2, T.water, true);
  (m.fountains ??= new Set()).add(y * m.N + x);
}
const put = (m, x, y, t) => m.put(x, y, t, true);
const bench = (m, x, y, ang) => (m.props ??= []).push([x, y, "bench5", ang]);

// ---------------------------------------------------------------- регулярный сад (как партер с фонтаном): S×S, S нечётное
function formalGarden(m, x0, y0, S, r) {
  const c = S >> 1, cx = x0 + c, cy = y0 + c;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) put(m, x0 + i, y0 + j, T.meadow);
  const ring = Math.round(S * 0.3);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const u = i - c, v = j - c, cheb = Math.max(Math.abs(u), Math.abs(v)), oct = Math.max(cheb, (Math.abs(u) + Math.abs(v)) * 0.72);
    const x = x0 + i, y = y0 + j;
    if (Math.abs(u) <= 1 || Math.abs(v) <= 1) { put(m, x, y, T.plaza); continue; }                 // крест дорожек
    if (Math.abs(oct - ring) <= 0.9) { put(m, x, y, T.plaza); continue; }                         // восьмиугольное кольцо
    if (cheb === c) { put(m, x, y, T.hedge); continue; }                                           // внешняя изгородь
    if (oct > ring + 0.9 && cheb === c - 2 && (Math.abs(u) > 3 && Math.abs(v) > 3)) { put(m, x, y, T.hedge); continue; } // клумбы в изгороди
    if (oct > ring + 0.9 && cheb < c - 2 && Math.abs(u) > 3 && Math.abs(v) > 3) put(m, x, y, (x * 7 + y * 3) % 5 === 0 ? T.forest : T.garden);
    if (oct < ring - 0.9 && cheb > 2) put(m, x, y, T.garden);
  }
  fountainAt(m, cx, cy);
  for (const [i, j, a] of [[-3, -3, 0.785], [3, -3, 2.36], [3, 3, 3.93], [-3, 3, 5.5]]) bench(m, cx + i + 0.5, cy + j + 0.5, a);
}

// ---------------------------------------------------------------- пейзажный парк: лужайка, деревья купами, пруд, извилистая тропа
function landscapePark(m, x0, y0, W, H, r) {
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) put(m, x0 + i, y0 + j, T.meadow);
  const pcx = x0 + W * (0.3 + r() * 0.4), pcy = y0 + H * (0.3 + r() * 0.4), pr = Math.min(W, H) * (0.13 + r() * 0.06);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const x = x0 + i, y = y0 + j, d = Math.hypot(x - pcx, (y - pcy) * 1.3); if (d < pr) put(m, x, y, T.water); }
  for (let k = 0; k < 9; k++) { // купы деревьев по краям
    const a = r() * TAU, d = 0.38 + r() * 0.1, tx = x0 + W / 2 + Math.cos(a) * W * d, ty = y0 + H / 2 + Math.sin(a) * H * d, tr = 1.5 + r() * 2;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const x = Math.round(tx + i), y = Math.round(ty + j); if (x >= x0 && y >= y0 && x < x0 + W && y < y0 + H && Math.hypot(i, j) < tr && m.at(x, y) === T.meadow) put(m, x, y, T.forest); }
  }
  // тропа-петля вокруг пруда
  for (let k = 0; k < 160; k++) {
    const a = k / 160 * TAU, rr = pr + 3 + Math.sin(a * 3) * 1.2, x = Math.round(pcx + Math.cos(a) * rr), y = Math.round(pcy + Math.sin(a) * rr / 1.3);
    if (x >= x0 && y >= y0 && x < x0 + W && y < y0 + H && m.at(x, y) !== T.water) put(m, x, y, T.trail);
  }
  for (const [ex, ey] of [[x0 + (W >> 1), y0], [x0 + (W >> 1), y0 + H - 1], [x0, y0 + (H >> 1)], [x0 + W - 1, y0 + (H >> 1)]]) { // входы — к тропе
    let x = ex, y = ey;
    for (let n = 0; n < W + H && m.at(x, y) !== T.trail; n++) { if (m.at(x, y) !== T.water) put(m, x, y, T.trail); const dx = Math.sign(Math.round(pcx) - x), dy = Math.sign(Math.round(pcy) - y); if (Math.abs(pcx - x) > Math.abs(pcy - y)) x += dx; else y += dy; }
  }
  for (let k = 0; k < 4; k++) { const a = r() * TAU, rr = pr + 4.5; bench(m, pcx + Math.cos(a) * rr, pcy + Math.sin(a) * rr / 1.3, a + Math.PI / 2); }
  for (let k = 0; k < 5; k++) { const x = x0 + 2 + (r() * (W - 4) | 0), y = y0 + 2 + (r() * (H - 4) | 0); if (m.at(x, y) === T.meadow) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) if (m.at(x + i, y + j) === T.meadow) put(m, x + i, y + j, T.garden); }
}

// ---------------------------------------------------------------- живой лабиринт: ячейки 3×3 (проход 2 клетки, изгородь 1), площадка с фонтаном в центре
function hedgeMaze(m, x0, y0, k, r) {
  const S = 3 * k + 1, cell = (i, j) => [x0 + 1 + 3 * i, y0 + 1 + 3 * j];
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) put(m, x0 + i, y0 + j, T.hedge);
  const seen = new Uint8Array(k * k), stack = [[k >> 1, k >> 1]]; seen[(k >> 1) * k + (k >> 1)] = 1;
  const open = (i, j) => { const [x, y] = cell(i, j); for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) put(m, x + a, y + b, T.trail); };
  open(k >> 1, k >> 1);
  while (stack.length) {
    const [i, j] = stack.at(-1), nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [i + a, j + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < k && b < k && !seen[b * k + a]);
    if (!nb.length) { stack.pop(); continue; }
    const [a, b] = nb[r() * nb.length | 0]; seen[b * k + a] = 1; open(a, b);
    const [x1, y1] = cell(i, j), [x2, y2] = cell(a, b); // пробиваем изгородь между ячейками
    if (a !== i) { const wx = Math.max(x1, x2) - 1; put(m, wx, y1, T.trail); put(m, wx, y1 + 1, T.trail); }
    else { const wy = Math.max(y1, y2) - 1; put(m, x1, wy, T.trail); put(m, x1 + 1, wy, T.trail); }
    stack.push([a, b]);
  }
  // несколько лишних проходов — петли, чтобы было интереснее
  for (let n = 0; n < k; n++) { const i = 1 + (r() * (k - 2) | 0), j = 1 + (r() * (k - 2) | 0), [x, y] = cell(i, j); if (r() < 0.5) { put(m, x + 2, y, T.trail); put(m, x + 2, y + 1, T.trail); } else { put(m, x, y + 2, T.trail); put(m, x + 1, y + 2, T.trail); } }
  // центр: поляна с фонтаном и выходы на все четыре стороны
  const c = S >> 1, cx = x0 + c, cy = y0 + c;
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (Math.hypot(i, j) < 3.6) put(m, cx + i, cy + j, T.plaza);
  fountainAt(m, cx, cy);
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const ex = dx ? (dx < 0 ? x0 : x0 + S - 1) : cx, ey = dy ? (dy < 0 ? y0 : y0 + S - 1) : cy; put(m, ex, ey, T.trail); put(m, ex + (dy ? 1 : 0), ey + (dx ? 1 : 0), T.trail); }
  // маленькие поляны с беседками в углах
  for (const [i, j] of [[0, 0], [k - 1, 0], [0, k - 1], [k - 1, k - 1]]) { const [x, y] = cell(i, j); (m.props ??= []).push([x + 1, y + 1, "gazebo"]); }
  (m.places.maze ??= [cx, cy]);
}

// ---------------------------------------------------------------- размещение зелени в поселении
// kind: village | city | mega. Вызывается ДО жилых домов, чтобы сады получили место.
export function greens(m, cx, cy, r0, r1, kind, size = 0) {
  if (!(m.fx >= 5) || (m.base !== undefined && m.base !== T.grass)) return; // в пустыне, снегах, на пепле садов нет
  if (r1 <= r0) return 0;
  const r = seeded(cx, cy, m.seed + 4848);
  let plan = kind === "mega" ? ["maze", "formal", "formal", "park", "park", "park", "formal", "park"] : kind === "city" ? [r() < 0.55 ? "maze" : "park", "formal", "park"] : [r() < 0.6 ? "formal" : "park"];
  if (size > 0 && kind !== "village") { // 0.49: садов столько, сколько позволяет величина города
    const n = Math.max(1, Math.min(kind === "mega" ? 9 : 5, Math.round(size / (kind === "mega" ? 26 : 40))));
    plan = Array.from({ length: n }, (_, i) => plan[i] ?? (i % 2 ? "park" : "formal"));
  }
  let made = 0;
  for (const what of plan) {
    const k = what === "maze" ? (kind === "mega" ? (size && size < 120 ? 7 : 9) : size && size < 70 ? 5 : 7) : 0;
    const W = what === "maze" ? 3 * k + 1 : what === "formal" ? (kind === "village" ? 17 : 21 + 2 * (r() * 3 | 0)) : between(r, 22, 32), H = what === "park" ? between(r, 18, 26) : W;
    for (let n = 0; n < 400; n++) {
      const a = r() * TAU, d = r0 + r() * (r1 - r0), x = Math.round(cx + Math.cos(a) * d - W / 2), y = Math.round(cy + Math.sin(a) * d - H / 2);
      if (!m.canBuild(x, y, W, H, 2)) continue;
      let lawn = 0; for (let j = 0; j < H; j += 2) for (let i = 0; i < W; i += 2) if (LAWN.has(m.at(x + i, y + j))) lawn++;
      if (lawn < (W * H / 4) * 0.8) continue;
      if (what === "formal") formalGarden(m, x, y, W, r);
      else if (what === "park") landscapePark(m, x, y, W, H, r);
      else hedgeMaze(m, x, y, k, r);
      (m.places.parks ??= []).push([x + (W >> 1), y + (H >> 1)]);
      made++;
      break;
    }
  }
  return made;
}

// ---------------------------------------------------------------- рынки
const AWN = [[0xc0563a, 0xead9b0], [0x3f7a46, 0xe8e0c8], [0x3b5f8a, 0xe8e0c8], [0xd8a03a, 0xf3e7c0], [0x8a3b6c, 0xead9b0], [0xd86a3a, 0xf3e7c0], [0x4a8a8a, 0xf0ead8], [0xb8b0a0, 0x8a3b34]];
const stall = (m, x, y, ang, r, w = 3, h = 2) => (m.props ??= []).push([x, y, "stall5", ang, w, h, ...AWN[r() * AWN.length | 0], r() * 1000 | 0]);
const goods = (m, x, y, r) => (m.props ??= []).push([x, y, pick(r, ["barrel5", "crates5", "sacks5", "baskets5", "barrel5", "crates5"]), r() * TAU]);

// Рынок на площади: старые квадраты-ларьки заменяем навесами по кругу лицом к фонтану, между ними — бочки, ящики, тележки
export function dressMarket(m, mx, my, R, r) {
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) if (m.at(mx + i, my + j) === T.stall) m.put(mx + i, my + j, T.plaza, true);
  const free = (x, y, s = 1) => { for (let j = -s; j <= s; j++) for (let i = -s; i <= s; i++) if (m.at(Math.round(x) + i, Math.round(y) + j) !== T.plaza) return false; return true; };
  const big = R >= 12;
  if (free(mx, my, 2) && !m.fountains?.has(my * m.N + mx)) fountainAt(m, mx, my, big);
  const rings = []; for (let rad = big ? 6.5 : 5; rad <= R - 3; rad += 5) rings.push([rad, Math.max(5, Math.round(rad * TAU / 5.2))]);
  for (const [rad, n] of rings) {
    const off = r() * TAU;
    for (let k = 0; k < n; k++) {
      const a = off + k / n * TAU + (r() - 0.5) * 0.12, x = mx + Math.cos(a) * rad, y = my + Math.sin(a) * rad;
      if (!free(x, y, 2) || r() < 0.12) continue;
      if (r() < 0.1) { (m.props ??= []).push([x, y, "cart5", a + Math.PI / 2]); continue; }
      stall(m, x, y, a + Math.PI / 2 + (r() - 0.5) * 0.25, r, r() < 0.3 ? 4 : 3, r() < 0.3 ? 2.6 : 2.2);
      if (r() < 0.6) goods(m, x + Math.cos(a) * 2, y + Math.sin(a) * 2, r);
      m.npc.push({ role: "folk", job: "merchant", x: Math.round(x - Math.cos(a) * 1.8), y: Math.round(y - Math.sin(a) * 1.8) });
    }
  }
}
export function markets5(m, r) {
  const main = m.marketC ?? (m.places.market ? [...m.places.market, 13] : null);
  if (main) dressMarket(m, main[0], main[1], main[2], r);
  for (const [x, y] of m.places.markets ?? []) dressMarket(m, x, y, 9, r);
}

// Придорожный торжок: ряды навесов по обе стороны дороги за околицей (дорога может идти и наискосок)
export function roadsideMarket(m, r, cx, cy, d0) {
  const ROAD = new Set([T.road, T.trail]), isR = (x, y) => ROAD.has(m.at(Math.round(x), Math.round(y)));
  for (let n = 0; n < 900; n++) {
    const a = r() * TAU, d = d0 + r() * 70, x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d);
    if (!isR(x, y)) continue;
    let dir = null;
    for (const [ux, uy] of [[1, 0], [0, 1], [0.707, 0.707], [0.707, -0.707]]) if ([-6, -3, 3, 6].every(s => isR(x + ux * s, y + uy * s))) { dir = [ux, uy]; break; }
    if (!dir) continue;
    const [ux, uy] = dir, nx = -uy, ny = ux;
    const half = side => { let w = 0; while (w < 6 && isR(x + nx * side * (w + 1), y + ny * side * (w + 1))) w++; return w; };
    let placed = 0;
    for (const side of [-1, 1]) for (let s = -14; s <= 14; s += 4.5) {
      const off = half(side) + 3, px = x + ux * s + nx * side * off, py = y + uy * s + ny * side * off, ix = Math.round(px), iy = Math.round(py);
      let ok = true; for (let j = -1; j <= 1 && ok; j++) for (let i = -1; i <= 1 && ok; i++) ok = m.free(ix + i, iy + j) && GROUND.has(m.at(ix + i, iy + j));
      if (!ok || r() < 0.2) continue;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) m.put(ix + i, iy + j, T.dirt, true);
      const ang = Math.atan2(uy, ux) + (side < 0 ? 0 : Math.PI); // прилавком к дороге
      if (r() < 0.15) { (m.props ??= []).push([px, py, "cart5", Math.atan2(uy, ux)]); continue; }
      stall(m, px, py, ang, r);
      if (r() < 0.5) goods(m, px + nx * side * 2, py + ny * side * 2, r);
      m.npc.push({ role: "folk", job: "merchant", x: Math.round(px + nx * side * 2), y: Math.round(py + ny * side * 2) });
      placed++;
    }
    if (placed >= 2) { (m.places.markets5 ??= []).push([x, y]); return true; }
  }
  return false;
}
