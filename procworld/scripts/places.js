// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Новые планировки: города daboha (каналы) и volcano, деревни square / river / ring, запустение
import { T } from "./gen.js";
import { seeded, pick, between } from "./rng.js";
import { ringWall } from "./walls.js";
import { castle } from "./features.js";
import { houseDims, cityR, villageF } from "./local.js";
import { greens } from "./parks.js";
const TAU = Math.PI * 2;
const line = ([x1, y1], [x2, y2], fn) => { const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1)) || 1; for (let i = 0; i <= n; i++) fn(Math.round(x1 + (x2 - x1) * i / n), Math.round(y1 + (y2 - y1) * i / n)); };
const disk = (m, x, y, r, t, mark = true) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) m.put(x + i, y + j, t, mark); };
const faceTo = (x, y, cx, cy) => Math.abs(x - cx) > Math.abs(y - cy) ? (x > cx ? "W" : "E") : (y > cy ? "N" : "S");
function house(m, x, y, w, h, cx, cy, role = "house", margin = 1, floor = T.floor, manor = false) {
  return m.canBuild(x, y, w, h, margin) ? m.building(x, y, w, h, { face: faceTo(x, y, cx, cy), role, floor, manor }) : null;
}
// Особые здания: ищем свободное место на расстоянии r0..r1 от центра
function specials(m, rand, list, cx, cy, r0, r1) {
  for (const [kind, w0, h0, job] of list) for (let n = 0; n < 500; n++) {
    const a = rand() * TAU, d = r0 + rand() * (r1 - r0);
    let w = w0, h = h0;
    if (kind === "temple" && m.fx >= 5) { const tx = Math.round(cx + Math.cos(a) * d), ty = Math.round(cy + Math.sin(a) * d), f = faceTo(tx, ty, cx, cy), lo = Math.min(w0, h0), hi = Math.max(w0, h0) + 2; [w, h] = f === "E" || f === "W" ? [hi, lo] : [lo, hi]; } // 0.48: неф вдоль оси
    const x = Math.round(cx + Math.cos(a) * d - w / 2), y = Math.round(cy + Math.sin(a) * d - h / 2);
    if (!house(m, x, y, w, h, cx, cy, kind, 1, kind === "temple" ? T.floor2 : T.floor)) continue;
    m.places[kind] = [x + (w >> 1), y + (h >> 1)];
    m.npc.push({ role: job === "priest" || job === "guard" ? job : "folk", job, x: x + 3, y: y + 3 });
    break;
  }
}

export function buildOvalCity(m, rand, style) {
  const N = m.N, mid = N >> 1, fx6 = m.fx >= 6;
  let R = between(rand, 105, 118), A = R * 1.2, B = R * 0.87;
  if (fx6) { // 0.49: размер и вытянутость — свои у каждого города, овал со рвом целиком на карте
    const ka = 1.05 + rand() * 0.35, kb = 0.72 + rand() * 0.2;
    R = Math.max(40, Math.min(cityR(m), Math.floor((mid - 22) / ka))); A = R * ka; B = R * kb;
  }
  const rot = rand() * TAU, c = Math.cos(rot), s = Math.sin(rot), canals = style === "daboha";
  const radius = a => A * B / Math.hypot(B * Math.cos(a - rot), A * Math.sin(a - rot));
  const pt = (a, r) => [Math.round(mid + Math.cos(a) * r), Math.round(mid + Math.sin(a) * r)];
  const local = (u, v) => [Math.round(mid + u * c - v * s), Math.round(mid + u * s + v * c)];
  // рельеф и вода
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x - mid, dy = y - mid, u = dx * c + dy * s, v = dy * c - dx * s;
    const d = Math.hypot(dx, dy), r = radius(Math.atan2(dy, dx)), k = d / r;
    if (d < r) m.put(x, y, m.base ?? T.grass);
    if (!canals) continue;
    const moat = d > r + 4 && d < r + 15, main = Math.abs(u - R * 0.55 - 9 * Math.sin(v / 40)) < 6;
    const ring = (Math.abs(k - 0.43) * r < 3 || Math.abs(k - 0.72) * r < 3) && u < R * 0.55;
    if (moat || main || ring) m.put(x, y, T.river);
  }
  // улицы: через воду автоматически встают мосты
  for (const k of [0.25, 0.58, 0.87]) for (let i = 0; i < 60; i++)
    line(pt(i / 60 * TAU, radius(i / 60 * TAU) * k), pt((i + 1) / 60 * TAU, radius((i + 1) / 60 * TAU) * k), (x, y) => m.brush(x, y, 3));
  const gates = [];
  for (let k = 0; k < 8; k++) {
    const a = (rot + 0.3 + k * TAU / 8 + (rand() - 0.5) * 0.25) % TAU, gate = k % 2 === 0;
    line([mid, mid], pt(a, gate ? N : radius(a) - 6), (x, y) => m.brush(x, y, gate ? 4 : 3));
    if (gate) gates.push(a);
  }
  // стена с большими воротами (водные ворота остаются там, где стену пересекает канал)
  const wallGates = ringWall(m, { cx: mid, cy: mid, K: 48, radius, gates, gateHalf: 6.5, towerAt: k => k % 4 === 0, isWet: (x, y) => m.at(x, y) === T.river, skip: (p, q) => m.at(...p) === T.river || m.at(...q) === T.river });
  for (const g of wallGates) {
    const x = Math.round(g.c[0] - g.ux * 7), y = Math.round(g.c[1] - g.uy * 7);
    m.gates.push([x, y]); m.npc.push({ role: "guard", x, y });
  }
  // замок: среди лавовых скал или на острове в центре
  const [kx, ky] = canals ? [mid, mid] : local(R * 0.55, 0);
  disk(m, kx, ky, canals ? 18 : fx6 ? Math.max(20, Math.min(34, Math.round(B * 0.4))) : 34, canals ? T.plaza : T.stone);
  if (!canals) { // потоки лавы
    disk(m, kx, ky - 22, 7, T.fire);
    line([kx, ky - 22], local(R * 1.5, -R * 0.3), (x, y) => { for (let i = -1; i <= 1; i++) if (m.at(x + i, y) !== T.road) m.put(x + i, y, T.fire, true); else m.put(x + i, y, T.bridge, true); });
  }
  const hall = m.v5 ? castle(m, kx, ky, { rand, wealth: m.wealth }) : m.building(kx - 9, ky - 6, 18, 12, { floor: T.floor2, role: "keep" });
  m.places.keep = [kx, ky];
  m.npc.push({ role: "noble", job: "ruler", x: hall.x + 4, y: hall.y + 4 }, { role: "noble", job: "noble", x: hall.x + 11, y: hall.y + 5 });
  const [mx, my] = local(-R * 0.55, 0);
  disk(m, mx, my, 13, T.plaza); m.places.market = [mx, my];
  for (const [i, j] of [[-7, -7], [5, -7], [-7, 5], [5, 5]]) { m.fill(mx + i, my + j, 3, 3, T.stall); m.npc.push({ role: "folk", job: "merchant", x: mx + i + 1, y: my + j + 3 }); }
  const [ax, ay] = local(0, R * 0.58); // арена
  disk(m, ax, ay, 13, T.sand);
  ringWall(m, { cx: ax, cy: ay, K: 16, radius: () => 12.6, gates: [Math.atan2(mid - ay, mid - ax)], gateHalf: 5, towerAt: () => false, isWet: () => false });
  specials(m, rand, [["temple", 12, 15, "priest"], ["tavern", 12, 9, "tavern"], ["forge", 9, 8, "smith"], ["barracks", 15, 8, "guard"]], mid, mid, 25, B - 15);
  greens(m, mid, mid, 30, B - 25, "city", fx6 ? Math.round(B) : 0); // 0.48
  const area = fx6 ? Math.min(1.4, A * B / (133 * 97)) : 1;
  for (let n = 0, count = 0, most = Math.round(370 * area); n < 9000 && count < most; n++) {
    const a = rand() * TAU, [x, y] = pt(a, Math.sqrt(rand()) * (radius(a) - 9));
    const hd = houseDims(m, rand, between(rand, 8, 11), between(rand, 6, 7));
    const b = house(m, x, y, hd.w, hd.h, mid, mid, "house", 1, T.floor, !!hd.manor);
    if (b) { count++; m.npc.push({ role: "folk", x: b.out[0], y: b.out[1] }); }
  }
  const [sx, sy] = pt(gates[0], radius(gates[0]) + 20);
  m.start = m.nearestLand(sx, sy, t => t === T.road || t === T.grass || t === T.dirt || t === T.snow);
  return Math.round(A);
}

export function buildNewVillage(m, rand, style) {
  const N = m.N, mid = N >> 1, rot = rand() * TAU, F = villageF(m), fs = v => Math.round(v * F); // 0.49: размах деревни по карте
  const at = (a, r) => [Math.round(mid + Math.cos(a) * r), Math.round(mid + Math.sin(a) * r)];
  const path = (a, b, w, wob = 8) => { // извилистая тропа
    let prev = a;
    for (let i = 1; i <= 8; i++) {
      const p = [a[0] + (b[0] - a[0]) * i / 8 + (i < 8 ? between(rand, -wob, wob) : 0), a[1] + (b[1] - a[1]) * i / 8 + (i < 8 ? between(rand, -wob, wob) : 0)];
      line(prev, p, (x, y) => m.brush(x, y, w)); prev = p;
    }
  };
  if (style === "river") {
    const c = Math.cos(rot), s = Math.sin(rot);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x - mid) * c + (y - mid) * s, v = (y - mid) * c - (x - mid) * s;
      if (Math.abs(u - 10 * Math.sin(v / 30)) < 5) m.put(x, y, T.river);
    }
    const loc = (u, v) => [Math.round(mid + u * c - v * s), Math.round(mid + u * s + v * c)];
    for (const v of [0, 48]) path(loc(-70, v), loc(70, v), v ? 3 : 4, 0); // два моста
    for (const u of [-34, 34]) path(loc(u, -80), loc(u, 80), 3, 5);
    path(loc(-70, 0), loc(-N, 0), 4); path(loc(70, 0), loc(N, 0), 4);
  } else {
    for (let k = 0; k < (style === "ring" ? 4 : 5); k++) {
      const a = rot + k * TAU / (style === "ring" ? 4 : 5) + (rand() - 0.5) * 0.4;
      path(at(a, style === "ring" ? fs(30) : 12), at(a, N), 4, F < 1 ? Math.max(3, fs(9)) : 9);
    }
    if (style === "ring") for (let i = 0; i < 32; i++) line(at(i / 32 * TAU, fs(30)), at((i + 1) / 32 * TAU, fs(30)), (x, y) => m.brush(x, y, 3));
  }
  const [cx, cy] = style === "river" ? at(rot, -20) : [mid, mid];
  disk(m, cx, cy, style === "square" ? Math.min(16, Math.max(8, fs(16))) : style === "ring" ? Math.min(18, Math.max(10, fs(18))) : 7, style === "ring" ? T.meadow : T.dirt);
  if (style === "ring") disk(m, cx + 8, cy, F < 0.7 ? 4 : 6, T.water);
  m.fill(cx - 1, cy - 1, 3, 3, T.well); m.put(cx, cy, T.water, true); m.places.well = [cx, cy];
  specials(m, rand, [["tavern", 18, 10, "tavern"], ["temple", 9, 8, "priest"], ["forge", 9, 7, "smith"]], cx, cy, Math.min(22, fs(22)), Math.max(fs(55), 26));
  greens(m, cx, cy, Math.min(20, fs(20)), fs(60), "village"); // 0.48
  const target = m.fx >= 6 ? Math.max(8, Math.round(between(rand, 18, 30) * Math.min(1.5, F * F))) : between(rand, 18, 30);
  for (let n = 0, count = 0; n < 1500 && count < target; n++) {
    const [x, y] = [cx + between(rand, -fs(75), fs(70)), cy + between(rand, -fs(75), fs(70))];
    if (style === "ring" && Math.hypot(x - cx, y - cy) > fs(60)) continue;
    const hd = houseDims(m, rand, between(rand, 8, 11), between(rand, 6, 8));
    const b = house(m, x, y, hd.w, hd.h, cx, cy, "house", F < 0.7 ? 2 : 3, T.floor, !!hd.manor);
    if (!b) continue;
    count++; m.npc.push({ role: "folk", x: b.out[0], y: b.out[1] });
    if (rand() < 0.45 && !b.ann) for (let i = -2; i < b.w + 2; i++) { // каменная оградка позади дома (0.48: не у домов с пристройками)
      const fy = b.face === "N" ? b.y + b.h + 1 : b.y - 2;
      if (m.free(b.x + i, fy)) m.put(b.x + i, fy, T.stone, true);
    }
  }
  if (style === "ring") for (let i = 0; i < 200; i++) { const [x, y] = at(i / 200 * TAU, fs(72)); if (m.free(x, y)) m.fill(x, y, 2, 2, T.fence); }
  m.npc.push({ role: "folk", job: "elder", x: cx + 4, y: cy + 3 }, { role: "guard", job: "guard", x: cx + 4, y: cy - 3 });
  m.start = m.nearestLand(cx, cy + 6, t => t === T.road || t === T.dirt || t === T.meadow, 40);
}

// Заброшенное поселение: проломы в стенах, руины, заросшие дороги, никаких жителей
export function ruin(m, seed) {
  const r = seeded(m.N, 13, seed + 4040), N = m.N;
  const pr = seeded(m.N, 77, seed + 4041); // перегородки рушатся отдельным генератором
  m.walls = m.walls.filter(w => {
    if (w.part) return true;
    if (r() > 0.35) return true;
    const [x1, y1, x2, y2] = w.c;
    line([x1, y1], [x2, y2], (x, y) => {
      for (const [i, j] of [[x, y], y1 === y2 ? [x, y - 1] : [x - 1, y]]) if (m.at(i, j) === T.wall || m.at(i, j) === T.cwall) m.put(i, j, r() < 0.6 ? T.dfloor : T.ruin);
    });
    return false;
  }).filter(w => !w.part || pr() > 0.4 || !(w.broken = true));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = m.at(x, y), q = r();
    if (t === T.road || t === T.plaza) { if (q < 0.4) m.put(x, y, q < 0.25 ? (m.base ?? T.grass) : T.dirt); }
    else if (t === T.floor && q < 0.3) m.put(x, y, T.dfloor);
    else if ((t === T.garden || t === T.field || t === T.crop) && q < 0.7) m.put(x, y, q < 0.15 ? T.forest : (m.base ?? T.grass));
    else if (t === T.stall || t === T.fire || (t === T.wall && q < 0.15)) m.put(x, y, T.ruin);
  }
  m.npc = [];
  m.ruined = true;
}
