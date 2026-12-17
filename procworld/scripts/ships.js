// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Море новых гексов (0.41): корабли по близости портов, торговых путей и берегов; в открытом океане они редки.
// Разбитые и брошенные суда, плавающие обломки; место для погружения (вход в подводную локацию) — плот или конец причала.
import { T, groupOf5 } from "./gen.js";
import { placeShips } from "./features.js";
import { between, pick } from "./rng.js";

const WATERS = new Set([T.water]);
export function seaLife(m, rand, ctx) {
  const { own, hex } = ctx, N = m.N;
  if (!m.sea) return;
  const waterN = hex.n.filter(t => groupOf5(t) === "water").length;
  const ocean = own === "water" && waterN === 6, port = hex.port ?? 0, trade = hex.trade ?? 0, ice = (m.bergs?.length ?? 0) > 3;
  const k = ice ? 0.4 : 1, add = (count, types, o = {}) => { if (count > 0) placeShips(m, rand, { count, types, seaOnly: true, ...o }); };
  if (own === "water") {
    if (ocean && rand() < 0.2) island(m, rand); // редкий островок в открытом море
    if (port > 0) { // у портов: торговцы, грузовые, пассажирские, рыбаки; иногда военный корабль
      add(Math.round((2 + port + rand() * 2) * k), ["trader", "trader", "cargo", "passenger", "fishing", "skiff", "war"]);
      add(Math.round((2 + rand() * 3) * k), ["rowboat", "skiff", "fishing"]);
    } else if (trade > 0) add(Math.round((1 + rand() * 2) * k), ["trader", "cargo", "passenger", "galleon", "fishing"]);
    else if (!ocean) { if (rand() < 0.6 * k) add(1 + between(rand, 0, 1), ["rowboat", "skiff", "fishing", "fishing"]); }
    else if (rand() < 0.3 * k) add(1, ["trader", "cargo", "galleon", "war"]); // в открытом океане корабли редки
    if (rand() < (ocean ? 0.05 : port ? 0.03 : 0.08)) add(1, ["pirate"]);
    if (rand() < (ocean ? 0.12 : 0.18)) add(1, ["wreck", "abandoned"]);
    if (rand() < 0.2) add(between(rand, 1, 3), ["debris"]);
  } else if (own === "lavaisle" || own === "mistisle") {
    if (rand() < 0.5) add(between(rand, 1, 2), own === "lavaisle" ? ["rowboat", "skiff", "fishing"] : ["rowboat", "skiff"]);
    if (rand() < 0.15) add(1, ["wreck", "debris"]);
  } else { // сухопутный гекс у моря: лодка у берега, иногда обломки на мели
    if (rand() < 0.35) add(1, ["rowboat", "skiff"]);
    if (rand() < 0.08) add(1, ["wreck", "debris"]);
  }
  if (own === "water" || own === "lavaisle" || own === "mistisle") divePoint(m, rand);
}

// Остров в открытом море (как раньше в openSea, но только на новых гексах)
function island(m, rand) {
  const N = m.N, cx = 100 + rand() * (N - 200), cy = 100 + rand() * (N - 200), R = 14 + rand() * 26;
  for (let y = Math.floor(cy - R - 6); y <= cy + R + 6; y++) for (let x = Math.floor(cx - R - 6); x <= cx + R + 6; x++) {
    const a = Math.atan2(y - cy, x - cx), d = Math.hypot(x - cx, y - cy) / (R * (0.8 + 0.25 * Math.sin(a * 3 + cx) + 0.12 * Math.sin(a * 7 + cy)));
    if (!m.inb(x, y) || !m.sea?.[y * N + x]) continue;
    if (d < 0.75) { m.put(x, y, rand() < 0.35 ? T.forest : T.grass); m.sea[y * N + x] = 0; }
    else if (d < 1) { m.put(x, y, T.sand); m.sea[y * N + x] = 0; }
  }
  m.island = [Math.round(cx), Math.round(cy)];
}

// Место погружения: на острове — короткий причал, в открытом море — плот с буйком. Герои появляются рядом с ним.
function divePoint(m, rand) {
  const N = m.N, mid = N >> 1, land = t => t === T.grass || t === T.sand || t === T.forest || t === T.stone || t === T.basalt || t === T.cinder || t === T.dirt;
  let start = m.start;
  if (!start) { const p = m.nearestLand(mid, mid, land, 200); if (land(m.at(p[0], p[1]))) start = p; }
  if (start) { // от берега к воде — причал длиной 6 клеток
    const [sx, sy] = start;
    let best = null, bd = 1e9;
    for (let y = sy - 60; y <= sy + 60; y += 2) for (let x = sx - 60; x <= sx + 60; x += 2) {
      if (!m.inb(x, y) || !m.sea?.[y * N + x]) continue;
      const d = Math.hypot(x - sx, y - sy);
      if (d < bd && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => land(m.at(x + i * 2, y + j * 2)))) { bd = d; best = [x, y]; }
    }
    if (best) {
      const dir = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([i, j]) => m.sea[Math.max(0, Math.min(N - 1, best[1] + j * 6)) * N + Math.max(0, Math.min(N - 1, best[0] + i * 6))]) ?? [1, 0];
      for (let s = -2; s < 7; s++) for (let q = 0; q < 2; q++) { const x = best[0] + dir[0] * s + (dir[0] ? 0 : q), y = best[1] + dir[1] * s + (dir[1] ? 0 : q); if (m.inb(x, y) && (WATERS.has(m.at(x, y)) || land(m.at(x, y)))) m.put(x, y, T.bridge, true); }
      m.dive = [best[0] + dir[0] * 6, best[1] + dir[1] * 6];
      if (!m.start) m.start = start;
      (m.props ??= []).push([m.dive[0] + dir[0] * 1.6 + 0.5, m.dive[1] + dir[1] * 1.6 + 0.5, "buoy"]);
      return;
    }
  }
  // открытое море: плот 6×5 посреди гекса
  let x0 = mid - 3, y0 = mid - 2, okAny = false;
  for (let t = 0; t < 40; t++) { let ok = true; for (let j = -2; j < 7 && ok; j++) for (let i = -2; i < 8; i++) if (!WATERS.has(m.at(x0 + i, y0 + j))) { ok = false; break; } if (ok) { okAny = true; break; } x0 = mid - 3 + between(rand, -40, 40); y0 = mid - 2 + between(rand, -40, 40); }
  if (m.fx >= 3 && (!okAny || start)) { // 0.46: есть суша (остров) — герои появляются на ней, плот только в открытой воде
    const st = start ?? m.nearestLand(mid, mid, land, 200);
    if (land(m.at(st[0], st[1]))) {
      m.start = st;
      const w = m.nearestLand(st[0], st[1], t => WATERS.has(t), 80);
      if (WATERS.has(m.at(w[0], w[1]))) { m.dive = w; (m.props ??= []).push([w[0] + 0.5, w[1] + 0.5, "buoy"]); }
      return;
    }
  }
  m.fill(x0, y0, 6, 5, T.bridge, true);
  m.raft = [x0, y0, 6, 5];
  m.start = [x0 + 2, y0 + 2];
  m.dive = [x0 + 5, y0 + 4];
  (m.props ??= []).push([x0 + 7.5, y0 + 2.5, "buoy"]);
  void pick;
}
