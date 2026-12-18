// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// 0.48 (fx ≥ 5): случайные места на пустых гексах — стоянки, хутора — и обычные пещеры в холмах.
// Пещера — часть той же карты: холм с травяной «крышей» (её рисует roofs.js и прячет, когда герой входит),
// под ней извилистый грот со стенами Foundry по краю и следами тех, кто там живёт или жил.
import { T, fbm } from "./gen.js";
import { seeded, between, pick } from "./rng.js";

const TAU = Math.PI * 2;
const OPEN = new Set([T.grass, T.meadow, T.forest, T.dirt, T.desert, T.sand, T.snow, T.conifer, T.jungle, T.stone, T.ash, T.deadwood, T.scorched, T.cinder, T.mud, T.basalt, T.feygrass, T.feywood]);
const prop = (m, ...p) => (m.props ??= []).push(p);
const TENT = [0x8a7a5a, 0x6b7a4a, 0x7a5a4a, 0x9a8a6a, 0x5a6a7a, 0xa08a5a];

function areaOk(m, x0, y0, w, h, pad = 1) {
  for (let j = y0 - pad; j < y0 + h + pad; j++) for (let i = x0 - pad; i < x0 + w + pad; i++) {
    if (!m.inb(i, j) || !m.free(i, j) || !OPEN.has(m.at(i, j)) || m.cliffMask?.[j * m.N + i]) return false;
  }
  return true;
}
function findSpot(m, r, w, h, tries = 300, keepFrom = null) {
  for (let n = 0; n < tries; n++) {
    const x = 20 + (r() * (m.N - 40 - w) | 0), y = 20 + (r() * (m.N - 40 - h) | 0);
    if (keepFrom && Math.hypot(x + w / 2 - keepFrom[0], y + h / 2 - keepFrom[1]) < 45) continue;
    if (areaOk(m, x, y, w, h)) return [x, y];
  }
  return null;
}

// ---------------------------------------------------------------- стоянка: палатки вокруг костра
function camp(m, r, cx, cy, who) {
  for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) if (Math.hypot(i, j) < 6.2 && OPEN.has(m.at(cx + i, cy + j))) m.put(cx + i, cy + j, T.dirt, true);
  m.put(cx, cy, T.fire, true);
  const n = between(r, 2, 4), off = r() * TAU, col = pick(r, TENT);
  for (let k = 0; k < n; k++) { const a = off + k / n * TAU, x = cx + 0.5 + Math.cos(a) * 4, y = cy + 0.5 + Math.sin(a) * 4; prop(m, x, y, "tent5", a + Math.PI, who === "bandits" ? 0x5a4a3a : col, 2.6, 2); }
  for (let k = 0; k < n; k++) { const a = off + (k + 0.5) / n * TAU; prop(m, cx + 0.5 + Math.cos(a) * 2, cy + 0.5 + Math.sin(a) * 2, "bedroll", a); }
  prop(m, cx + 7, cy + 1, "cart5", r() * TAU); prop(m, cx - 6, cy + 4, pick(r, ["crates5", "sacks5", "barrel5"]), r() * TAU);
  const job = who === "bandits" ? "bandit" : who === "hunters" ? "hunter" : "traveler";
  for (let k = 0; k < n + 1; k++) { const a = off + k * 1.7; m.npc.push({ role: who === "bandits" ? "guard" : "folk", job, x: Math.round(cx + Math.cos(a) * 2.6), y: Math.round(cy + Math.sin(a) * 2.6) }); }
  if (who === "bandits") for (let k = 0; k < 40; k++) { const a = k / 40 * TAU; if (k % 10 === 3) continue; const x = Math.round(cx + Math.cos(a) * 8), y = Math.round(cy + Math.sin(a) * 8); if (m.free(x, y) && OPEN.has(m.at(x, y))) { m.put(x, y, T.fence, true); (m.palisade ??= new Set()).add(y * m.N + x); (m.buildFence ??= new Set()).add(y * m.N + x); } }
  (m.wild ??= []).push({ kind: who === "bandits" ? "banditcamp" : "camp", x: cx, y: cy });
}

// ---------------------------------------------------------------- хутор: несколько изб, колодец, огороды, тропинки
function hamlet(m, r, cx, cy) {
  m.fill(cx - 1, cy - 1, 3, 3, T.well, true); m.put(cx, cy, T.water, true);
  const n = between(r, 3, 5), off = r() * TAU, made = [];
  for (let k = 0; k < n; k++) {
    const a = off + k / n * TAU + (r() - 0.5) * 0.4, d = between(r, 11, 15), w = between(r, 6, 9), h = between(r, 5, 6);
    const x = Math.round(cx + Math.cos(a) * d - w / 2), y = Math.round(cy + Math.sin(a) * d - h / 2);
    const face = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) ? (Math.cos(a) > 0 ? "W" : "E") : (Math.sin(a) > 0 ? "N" : "S");
    if (!m.canBuild(x, y, w, h, 1)) continue;
    const b = m.building(x, y, w, h, { face, role: "house" }); made.push(b);
    m.npc.push({ role: "folk", x: b.out[0], y: b.out[1] });
    // тропинка к колодцу
    let px = b.out[0], py = b.out[1];
    for (let s = 0; s < 40 && Math.hypot(px - cx, py - cy) > 2; s++) { if (m.at(px, py) !== T.well && m.at(px, py) !== T.water) m.paint(px, py, T.trail); if (Math.abs(px - cx) > Math.abs(py - cy)) px += Math.sign(cx - px); else py += Math.sign(cy - py); }
    // огород за домом
    const gx = Math.round(cx + Math.cos(a) * (d + 8)) - 3, gy = Math.round(cy + Math.sin(a) * (d + 8)) - 2;
    if (m.canBuild(gx, gy, 6, 4, 0)) { m.fill(gx, gy, 6, 4, T.fence, true); m.fill(gx + 1, gy + 1, 4, 2, T.crop, true); for (let i = gx; i < gx + 6; i++) for (let j = gy; j < gy + 4; j++) if (m.at(i, j) === T.fence) (m.buildFence ??= new Set()).add(j * m.N + i); }
  }
  if (!made.length) return false;
  m.npc.push({ role: "folk", job: "elder", x: cx + 2, y: cy + 2 });
  prop(m, cx + 3, cy - 3, "cart5", r() * TAU);
  (m.wild ??= []).push({ kind: "hamlet", x: cx, y: cy });
  return true;
}

// ---------------------------------------------------------------- пещера
export function cave(m, r, x0, y0, W, H, theme) {
  const cx = x0 + W / 2, cy = y0 + H / 2, inside = new Uint8Array(W * H);
  const seed = r() * 1e6 | 0;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = (i + 0.5 - W / 2) / (W / 2 - 3), v = (j + 0.5 - H / 2) / (H / 2 - 3), d = Math.hypot(u, v);
    const n = fbm((x0 + i) * 0.11, (y0 + j) * 0.11, seed, 3);
    if (d + (0.5 - n) * 1.5 < 0.85) inside[j * W + i] = 1;
  }
  // самая большая связная часть
  const lab = new Int32Array(W * H).fill(-1); let best = -1, bestN = 0;
  for (let s = 0; s < W * H; s++) {
    if (!inside[s] || lab[s] >= 0) continue;
    const st = [s]; lab[s] = s; let n = 0;
    while (st.length) { const c = st.pop(); n++; const i = c % W, j = c / W | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= W || jj >= H) continue; const q = jj * W + ii; if (inside[q] && lab[q] < 0) { lab[q] = s; st.push(q); } } }
    if (n > bestN) { bestN = n; best = s; }
  }
  if (bestN < 40) return null;
  const floor = new Set(), N = m.N;
  for (let s = 0; s < W * H; s++) if (lab[s] === best) floor.add((y0 + (s / W | 0)) * N + x0 + s % W);
  // вход: короткий ход от края грота наружу, в сторону, где ровная земля
  const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]], dir = dirs[r() * 4 | 0];
  let ex = Math.round(cx), ey = Math.round(cy);
  while (floor.has(ey * N + ex)) { ex += dir[0]; ey += dir[1]; }
  const mouth = [];
  for (let k = 0; k < 4; k++) { for (const s of [0, 1]) { const x = ex + (dir[1] ? s : 0), y = ey + (dir[0] ? s : 0); floor.add(y * N + x); mouth.push([x, y]); } ex += dir[0]; ey += dir[1]; }
  // скала вокруг грота — холм
  const rock = new Set();
  for (const c of floor) { const x = c % N, y = c / N | 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const q = (y + j) * N + x + i; if (!floor.has(q) && Math.hypot(i, j) <= 2.3) rock.add(q); } }
  const lastMouth = mouth.slice(-2); for (const [x, y] of lastMouth) for (let k = 1; k <= 3; k++) rock.delete((y + dir[1] * k) * N + x + dir[0] * k); // устье открыто наружу
  for (const c of floor) m.put(c % N, c / N | 0, T.dfloor, true);
  for (const c of rock) m.put(c % N, c / N | 0, T.stone, true);
  // стены — только между полом грота и скалой
  const F = (x, y) => floor.has(y * N + x), R = (x, y) => rock.has(y * N + x);
  const walls = [];
  for (let X = x0 - 3; X <= x0 + W + 3; X++) { let a = -1; for (let y = y0 - 4; y <= y0 + H + 4; y++) { const e = (F(X - 1, y) && R(X, y)) || (R(X - 1, y) && F(X, y)); if (e && a < 0) a = y; if (!e && a >= 0) { walls.push(m.wall(X, a, X, y)); a = -1; } } }
  for (let Y = y0 - 3; Y <= y0 + H + 3; Y++) { let a = -1; for (let x = x0 - 4; x <= x0 + W + 4; x++) { const e = (F(x, Y - 1) && R(x, Y)) || (R(x, Y - 1) && F(x, Y)); if (e && a < 0) a = x; if (!e && a >= 0) { walls.push(m.wall(a, Y, x, Y)); a = -1; } } }
  for (const w of walls) w.cave = true;
  const cells = [...floor, ...rock];
  const info = { x: x0 - 3, y: y0 - 3, w: W + 6, h: H + 6, cells, floor: [...floor], mouth: lastMouth[0], dir, theme };
  (m.caves5 ??= []).push(info);
  furnishCave(m, r, info);
  (m.wild ??= []).push({ kind: "cave", x: Math.round(cx), y: Math.round(cy) });
  return info;
}

// Что внутри: стоянка искателей приключений, логово чудовищ, звериная нора, жильё отшельников, пустой грот
function furnishCave(m, r, c) {
  const N = m.N, fl = c.floor.filter(q => { const x = q % N, y = q / N | 0; return [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([i, j]) => m.at(x + i, y + j) === T.dfloor); });
  const spot = () => { const q = fl[r() * fl.length | 0]; return [q % N + 0.5, (q / N | 0) + 0.5]; };
  for (let k = 0; k < Math.max(3, fl.length / 40); k++) prop(m, ...spot(), r() < 0.6 ? "stalag" : "mushrooms");
  if (!fl.length) return;
  const [fx, fy] = spot();
  switch (c.theme) {
    case "adventurers":
      m.put(Math.floor(fx), Math.floor(fy), T.fire, true);
      for (let k = 0; k < 3; k++) { const [x, y] = spot(); prop(m, x, y, k ? "bedroll" : "tent5", r() * TAU, pick(r, TENT), 2.2, 1.8); }
      for (let k = 0; k < 3; k++) prop(m, ...spot(), pick(r, ["pack", "crates5", "sacks5"]), r() * TAU);
      if (r() < 0.6) for (let k = 0; k < 2; k++) { const [x, y] = spot(); m.npc.push({ role: "folk", job: "adventurer", x: Math.floor(x), y: Math.floor(y) }); }
      break;
    case "monsters":
      for (let k = 0; k < 6; k++) prop(m, ...spot(), "bones5", r() * TAU);
      for (let k = 0; k < 3; k++) { const [x, y] = spot(); m.put(Math.floor(x), Math.floor(y), T.bones, true); }
      prop(m, ...spot(), "crates5", r() * TAU);
      (m.lairs ??= []).push({ x: Math.floor(fx), y: Math.floor(fy), n: between(r, 1, 3), kind: "monsters", cave: true });
      break;
    case "beasts":
      prop(m, fx, fy, "nest"); for (let k = 0; k < 4; k++) prop(m, ...spot(), "bones5", r() * TAU);
      (m.lairs ??= []).push({ x: Math.floor(fx), y: Math.floor(fy), n: between(r, 2, 4), kind: "beasts", cave: true });
      break;
    case "dwellers": { // отшельники или беглецы: палатки, очаг, утварь, жители
      m.put(Math.floor(fx), Math.floor(fy), T.fire, true);
      for (let k = 0; k < 3; k++) prop(m, ...spot(), "tent5", r() * TAU, pick(r, TENT), 2.4, 1.9);
      for (let k = 0; k < 3; k++) prop(m, ...spot(), pick(r, ["barrel5", "sacks5", "baskets5", "crates5"]), r() * TAU);
      for (let k = 0; k < between(r, 2, 4); k++) { const [x, y] = spot(); m.npc.push({ role: "folk", job: pick(r, ["hermit", "hunter", "folk"]), x: Math.floor(x), y: Math.floor(y) }); }
      break;
    }
    default: // пустой грот: старое кострище, кости, брошенный мешок
      if (r() < 0.6) { prop(m, fx, fy, "bones5", r() * TAU); prop(m, ...spot(), "pack"); }
  }
}

// ---------------------------------------------------------------- на пустых гексах: изредка стоянка, хутор или пещера
export function wildExtras5(m, r, { count = 1, own = "plains" } = {}) {
  const N = m.N, start = m.start ?? [N >> 1, N >> 1], cold = own === "snow" || own === "mountain";
  const want = [];
  if (r() < 0.35 * count) want.push(r() < 0.25 ? "bandits" : r() < 0.5 ? "hunters" : "travelers");
  if (r() < 0.22 * count && !["desert", "volcano", "volcanic", "lavaisle", "dead", "scorched"].includes(own)) want.push("hamlet");
  if (r() < (own === "mountain" || cold ? 0.45 : 0.25) * Math.max(0.5, count)) want.push("cave");
  for (const what of want) {
    if (what === "cave") {
      const W = between(r, 22, 32), H = between(r, 18, 26), at = findSpot(m, r, W + 6, H + 6, 400, start);
      if (at) cave(m, r, at[0] + 3, at[1] + 3, W, H, pick(r, ["adventurers", "monsters", "beasts", "dwellers", "empty", "monsters", "beasts"]));
    } else if (what === "hamlet") {
      const at = findSpot(m, r, 44, 44, 300, start); if (at) hamlet(m, r, at[0] + 22, at[1] + 22);
    } else {
      const at = findSpot(m, r, 20, 20, 300, start); if (at) camp(m, r, at[0] + 10, at[1] + 10, what);
    }
  }
}
