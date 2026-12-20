// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Города по форме: radial (круг с секторами), rock (скалы и река), harbor (гавань)
import { T } from "./gen.js";
import { pick, between } from "./rng.js";
import { ringWall, tower as makeTower, wallSeg } from "./walls.js";
import { castle } from "./features.js";
import { houseDims, cityR } from "./local.js";
import { greens } from "./parks.js";

export function buildShapedCity(m, rand, style) {
  const N = m.N, mid = N >> 1, TAU = Math.PI * 2, K = 36;
  const mega = !!m.mega; // 0.44: мегаполис — город почти на всю карту (кварталы, внутренняя стена «верхнего города», несколько рынков)
  const fx6 = (m.fx ?? 0) >= 6; // 0.49: размер города — по карте и свой у каждого города
  const R = fx6 ? cityR(m, mega) : Math.round(between(rand, 108, 125) * (mega ? 1.72 : 1)), rot0 = rand() * TAU, rot = style === "harbor" && m.harborDir !== undefined ? m.harborDir : rot0, c = Math.cos(rot), s = Math.sin(rot);
  const rad = Array.from({ length: K }, () => style === "rock" ? R * (0.8 + rand() * 0.3) : R);
  if (style === "rock") for (let pass = 0; pass < 2; pass++) { // сглаживаем контур, чтобы стена не давала острых «зубьев»
    const prev = rad.slice();
    for (let i = 0; i < K; i++) rad[i] = prev[(i + K - 1) % K] * 0.25 + prev[i] * 0.5 + prev[(i + 1) % K] * 0.25;
  }
  // 0.45: неровный контур — вытянутость, волны и выступы, у каждого города свои (только новые карты)
  const fx2 = (m.fx ?? 0) >= 2, own = m.own ?? null;
  if (fx2) {
    const harm = [2, 3, 4, 5].map(h => [h, (style === "rock" ? 0.03 : 0.05) * rand() * (h === 2 ? (fx6 ? 2 + rand() * 2.5 : 2) : 1), rand() * TAU]); // 0.49: вытянутые города встречаются чаще
    const bumps = Array.from({ length: between(rand, 1, 3) }, () => [rand() * TAU, (rand() < 0.3 ? -0.1 : 0.12) * (0.6 + rand() * 0.8), 0.35 + rand() * 0.4]);
    for (let i = 0; i < K; i++) {
      const a = i / K * TAU; let f = 1;
      for (const [h, amp, ph] of harm) f += amp * Math.cos(h * a + ph);
      for (const [b, amp, w] of bumps) { const d = Math.atan2(Math.sin(a - b), Math.cos(a - b)); f += amp * Math.exp(-(d * d) / (2 * w * w)); }
      rad[i] *= f;
    }
    const top = Math.max(...rad), lim = fx6 ? mid - (N < 250 ? 11 : 24) : mid - 14; // 0.49: ров и стена не выходят за край
    if (top > lim) for (let i = 0; i < K; i++) rad[i] *= lim / top;
  }
  const radius = a => { const f = (((a % TAU) + TAU) % TAU) / TAU * K, i = Math.floor(f) % K; return rad[i] + (rad[(i + 1) % K] - rad[i]) * (f % 1); };
  const pt = (a, r) => [Math.round(mid + Math.cos(a) * r), Math.round(mid + Math.sin(a) * r)];
  const local = (u, v) => [Math.round(mid + u * c - v * s), Math.round(mid + u * s + v * c)];
  const shore = v => R * 0.35 + v * v / (R * 3);
  const line = ([x1, y1], [x2, y2], fn) => { const n = Math.ceil(Math.hypot(x2 - x1, y2 - y1)) || 1; for (let i = 0; i <= n; i++) fn(Math.round(x1 + (x2 - x1) * i / n), Math.round(y1 + (y2 - y1) * i / n)); };

  // рельеф
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x - mid, dy = y - mid, u = dx * c + dy * s, v = dy * c - dx * s, d = Math.hypot(dx, dy), r = radius(Math.atan2(dy, dx));
    const t = m.at(x, y);
    if (style === "harbor" && u > shore(v)) m.put(x, y, T.water);
    else if (d < r) { if (t !== T.river && t !== T.stream) m.put(x, y, m.base ?? T.grass); }
    else if (style === "rock" && d < r + 7) m.put(x, y, T.stone);
    if (style === "rock" && d > r + 6 && (Math.abs(u - R * 1.3 - 9 * Math.sin(v / 35)) < 7 || Math.abs(v - R * 1.35 - 7 * Math.sin(u / 28)) < 5)) m.put(x, y, T.river);
  }
  // изюминка города (0.45): одна-две особенности, чтобы города не были похожи друг на друга
  const quirks = new Set();
  if (fx2) {
    const pool = ["lake", "canal", "cemetery", "ruins", "gardens", "citadel"].filter(q => !(q === "canal" && (own === "desert" || own === "volcanic" || own === "volcano")) && !(q === "lake" && style === "rock"));
    for (let n = fx6 && R < 60 ? 1 : between(rand, 1, 2); n > 0 && pool.length; n--) quirks.add(pool.splice(Math.floor(rand() * pool.length), 1)[0]);
  }
  if (quirks.has("canal")) { // канал через весь город: улицы пересекают его мостами
    const a = rand() * TAU, ca = Math.cos(a), sa = Math.sin(a), off = (rand() - 0.5) * R * 0.5, ph = rand() * 9;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x - mid) * ca + (y - mid) * sa, v = -(x - mid) * sa + (y - mid) * ca;
      if (Math.abs(v - off - 6 * Math.sin(u / 40 + ph)) < 2.2 && m.at(x, y) !== T.water) m.put(x, y, T.river);
    }
  }
  if (style === "rock" && m.layout < 4) { // озеро с парком внутри стен
    const [px, py] = local(R * 0.45, R * 0.3);
    for (let j = -24; j <= 24; j++) for (let i = -24; i <= 24; i++) {
      const d = Math.hypot(i, j * 1.3);
      if (d < 14) m.put(px + i, py + j, T.water, true); else if (d < 23) m.put(px + i, py + j, T.garden, true);
    }
  }

  // улицы: кольца и лучи
  let spokes = (mega ? (style === "radial" ? 12 : style === "rock" ? 9 : 10) : style === "radial" ? 8 : style === "rock" ? 5 : 7) + (fx2 ? between(rand, -1, 1) : 0);
  const small = fx6 && R < 60; // 0.49: в маленьком городе улицы уже и их меньше
  if (fx6) spokes = Math.max(4, Math.round(spokes * Math.min(1, R / (mega ? 190 : 110))));
  const gates = [], spokeAngles = [];
  let rings = mega ? (style === "radial" ? [0.16, 0.3, 0.44, 0.58, 0.72, 0.86] : [0.22, 0.44, 0.62, 0.8]) : style === "radial" ? [0.28, 0.52, 0.76] : [0.42, 0.72];
  if (fx2) { // число колец и их расстояния — свои у каждого города
    const n = small ? 1 : fx6 ? Math.max(1, Math.round(rings.length * Math.min(1, R / (mega ? 190 : 110))) + between(rand, -1, 1)) : Math.max(2, rings.length + between(rand, -1, 1));
    rings = Array.from({ length: n }, (_, i) => (0.12 + 0.76 * (i + 0.5 + (rand() - 0.5) * 0.5) / n));
  }
  for (const k of rings) {
    const wob = fx2 ? 0.05 + rand() * 0.07 : style === "radial" ? 0 : 0.08;
    let prev;
    for (let i = 0; i <= K; i++) {
      const a = i / K * TAU, p = pt(a, radius(a) * (k + (i % K ? (rand() - 0.5) * wob : 0)));
      if (prev) line(prev, p, (x, y) => m.brush(x, y, small ? 2 : 3));
      prev = p;
    }
  }
  for (let k = 0; k < spokes; k++) {
    const a = rot + Math.PI / spokes + k * TAU / spokes + (fx2 ? (rand() - 0.5) * 0.45 : style === "radial" ? 0 : (rand() - 0.5) * 0.3);
    const main = k % 2 === 0, gate = main && !(style === "harbor" && Math.cos(a - rot) > 0.3);
    line([mid, mid], pt(a, gate ? N : radius(a) - 7), (x, y) => m.brush(x, y, small ? (main ? 3 : 2) : main ? 4 : 3));
    if (gate) gates.push(((a % TAU) + TAU) % TAU);
    spokeAngles.push(((a % TAU) + TAU) % TAU);
  }

  if (((style === "rock" && m.layout >= 4) || quirks.has("lake")) && !(fx6 && R < 70)) { // озеро только там, где нет дорог
    for (let n = 0; n < 300; n++) {
      const [px, py] = pt(rand() * TAU, R * (0.45 + rand() * 0.2)), r = n < 150 ? 13 : 9;
      let clear = true;
      for (let j = -r - 4; j <= r + 4; j++) for (let i = -r - 4; i <= r + 4; i++) if (Math.hypot(i, j) < r + 4 && !m.free(px + i, py + j)) clear = false;
      if (!clear) continue;
      for (let j = -r - 4; j <= r + 4; j++) for (let i = -r - 4; i <= r + 4; i++) {
        const d = Math.hypot(i, j) + Math.sin(Math.atan2(j, i) * 3 + px) * 2 + Math.sin(Math.atan2(j, i) * 5 + py);
        if (d < r) m.put(px + i, py + j, T.water, true); else if (d < r + 3) m.put(px + i, py + j, T.garden, true);
      }
      break;
    }
  }

  // стена с воротами и башнями (ворота строятся по центру дороги, см. walls.js)
  const tower = (x, y) => makeTower(m, x, y);
  const wallGates = ringWall(m, { cx: mid, cy: mid, K, radius, gates, gateHalf: 6.5, towerAt: k => k % 3 === 0, seaWalls: !!m.v5 && style === "harbor" && !fx2 });
  if (fx2 && style === "harbor") harborWall(m, mid, K, radius, rot);
  if (fx2) moat(m, mid, radius, own, style, rand);
  for (const g of wallGates) {
    const [gx, gy] = [Math.round(g.c[0] - g.ux * 7), Math.round(g.c[1] - g.uy * 7)];
    m.gates.push([gx, gy]); m.npc.push({ role: "guard", x: gx, y: gy });
  }
  if (mega && !(fx6 && R < 120)) { // стена верхнего города: ворота на каждой улице-луче
    const inner = ringWall(m, { cx: mid, cy: mid, K: 28, radius: a => radius(a) * 0.37, gates: spokeAngles, gateHalf: 5.5, towerAt: k => k % 4 === 0 });
    for (const g of inner) m.npc.push({ role: "guard", x: Math.round(g.c[0] - g.ux * 5), y: Math.round(g.c[1] - g.uy * 5) });
    m.innerWallR = R * 0.37;
  }

  // площадь, рынок и замок
  const [mx, my] = style === "radial" ? [mid, mid] : local(-R * 0.1, -R * 0.45);
  let [kx, ky] = style === "radial" ? [mid, mid] : mega ? local(-R * 0.14, R * 0.08) : local(style === "harbor" ? -R * 0.15 : -R * 0.35, style === "harbor" ? R * 0.1 : R * 0.2);
  // 0.49: в маленьком городе вместо крепости — замок без стен или дом правителя
 const keepKind = !fx6 || R >= 92 ? "fortress" : R >= 62 ? "castle" : "hall";
  if (fx2 && (!mega || keepKind !== "fortress") && (style === "radial" || quirks.has("citadel") || keepKind !== "fortress" && fx6)) { // цитадель у стены, на выступе города
    let best = 0, ba = rand() * TAU;
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU; if (radius(a) > best && !(style === "harbor" && Math.cos(a - rot) > -0.2)) { best = radius(a); ba = a; } }
    [kx, ky] = pt(ba, keepKind === "fortress" ? Math.min(radius(ba) - 40, R * 0.5) : Math.min(radius(ba) - (keepKind === "castle" ? 22 : 14), R * 0.55));
  }
  const disk = (x, y, r, t) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r) m.put(x + i, y + j, t, true); };
  const plazaR = fx6 ? Math.max(7, Math.min(style === "radial" ? 27 : 15, Math.round(R * (style === "radial" ? 0.2 : 0.13)))) : style === "radial" ? 27 : 15;
  disk(mx, my, plazaR, T.plaza);
  if (keepKind !== "fortress") { // площадка под замок или дом правителя
    const r = keepKind === "castle" ? 16 : 9, rj = keepKind === "castle" ? 14 : 7;
    for (let j = -rj; j <= rj; j++) for (let i = -r; i <= r; i++) if (m.inb(kx + i, ky + j)) { if (m.at(kx + i, ky + j) !== T.water && m.at(kx + i, ky + j) !== T.river) m.put(kx + i, ky + j, T.plaza, true); }
  }
  else if (fx2) fortress(m, kx, ky, own, rand);
  else {
  disk(kx, ky, 18, T.floor2); // пол заходит под стену — края стен ничего не обнажают
  for (let j = -22; j <= 22; j++) for (let i = -22; i <= 22; i++) if (i * i + j * j <= 22 * 22 && m.inb(kx + i, ky + j)) m.occ[(ky + j) * m.N + kx + i] = 1;
  }
  const hall = keepKind === "hall" ? m.building(kx - 7, ky - 5, 14, 10, { floor: T.floor2, role: "keep", face: "S", manor: true })
    : m.v5 ? castle(m, kx, ky, { rand, wealth: m.wealth }) : m.building(kx - 8, ky - 6, 16, 12, { floor: T.floor2, role: "keep" });
  if (keepKind !== "fortress") { if (keepKind === "castle") m.npc.push({ role: "guard", x: kx - 3, y: ky + 12 }); }
  else if (fx2) fortressWalls(m, kx, ky);
  else {
  if (!fx2) m.fill(kx - 2, ky + 17, 4, 6, T.road); // вход в замок
  if (m.v5) { m.fill(kx - 1, ky + 10, 3, 8, T.road, true); m.fill(kx + 9, ky + 12, 2, 2, T.well, true); } // дорожка от ворот к донжону и колодец во дворе
  if (!fx2) { // подложка пола — многоугольник по оси стены, но с «срезом» у ворот, чтобы не закрыть дорогу в проёме
    const cut = Math.asin(7 / 18.4), pts = [];
    for (let i = 0; i <= 14; i++) { const a = Math.PI / 2 + cut + i / 14 * (Math.PI * 2 - 2 * cut); pts.push(kx + Math.cos(a) * 18.4, ky + Math.sin(a) * 18.4); }
    (m.floorUnders ??= []).push({ type: T.floor2, pts });
  }
  ringWall(m, { cx: kx, cy: ky, K: 16, radius: () => 18.4, gates: [Math.PI / 2], gateHalf: 6.5, towerAt: k => k % 4 === 2, isWet: () => false });
  }
  m.npc.push({ role: "guard", x: kx - 2, y: ky + (keepKind === "hall" ? 7 : 13) }, { role: "guard", x: kx + 2, y: ky + (keepKind === "hall" ? 7 : 13) });
  m.places.keep = [kx, ky]; m.places.market = [mx, style === "radial" ? my + plazaR - 4 : my];
  m.marketC = [mx, my, plazaR - 2]; // 0.48: центр и радиус рыночной площади
  if (m.v5) m.npc.push({ role: "noble", job: "ruler", x: kx, y: ky - 1 }, { role: "noble", job: "noble", x: kx + 9, y: ky + 2 }, { role: "folk", job: "cook", x: kx - 10, y: ky - 1 }, { role: "guard", x: kx + 9, y: ky + 6 });
  else m.npc.push({ role: "noble", job: "ruler", x: hall.x + 4, y: hall.y + 4 }, { role: "noble", job: "noble", x: hall.x + 10, y: hall.y + 5 });
  for (let k = 0; k < 8; k++) {
    const [x, y] = pt(k * TAU / 8 + 0.4, 0); const a = k * TAU / 8 + 0.4, d = plazaR - 4;
    const sx = Math.round(mx + Math.cos(a) * d) - 1, sy = Math.round(my + Math.sin(a) * d) - 1;
    if (m.at(sx, sy) !== T.plaza) continue;
    m.fill(sx, sy, 3, 3, T.stall); m.npc.push({ role: "folk", job: "merchant", x: sx + 1, y: sy + 3 });
  }

  if (mega) { // рынки кварталов на главных улицах
    let n = 0;
    for (let k = 0; k < spokeAngles.length && n < 5; k += 2) {
      const a = spokeAngles[k], [px, py] = pt(a, radius(a) * 0.65);
      if (m.at(px, py) === T.water) continue;
      disk(px, py, 9, T.plaza); n++;
      for (let q = 0; q < 4; q++) {
        const b = q * TAU / 4 + 0.6, sx = Math.round(px + Math.cos(b) * 6) - 1, sy = Math.round(py + Math.sin(b) * 6) - 1;
        if (m.at(sx, sy) !== T.plaza) continue;
        m.fill(sx, sy, 3, 3, T.stall); m.npc.push({ role: "folk", job: "merchant", x: sx + 1, y: sy + 3 });
      }
      (m.places.markets ??= []).push([px, py]);
    }
  }

  if (quirks.has("cemetery")) { // кладбище за низкой оградой у городской стены
    for (let n = 0; n < 200; n++) {
      const a = rand() * TAU, [x, y] = pt(a, radius(a) - 24), w = between(rand, 14, 20), h = between(rand, 10, 14);
      if (!m.canBuild(x, y, w, h, 1)) continue;
      m.fill(x, y, w, h, T.fence); m.fill(x + 1, y + 1, w - 2, h - 2, T.dirt);
      for (let j = y + 2; j < y + h - 2; j += 2) for (let i = x + 2; i < x + w - 2; i += 2) if (rand() < 0.75) m.put(i, j, T.grave, true);
      m.put(x + (w >> 1), y + h - 1, T.dirt, true);
      m.places.cemetery = [x + (w >> 1), y + (h >> 1)];
      break;
    }
  }
  if (quirks.has("ruins")) { // старый квартал: развалины после пожара или войны
    const a = rand() * TAU, [cx, cy] = pt(a, radius(a) * 0.6), r = (16 + rand() * 8) * (fx6 ? Math.min(1, R / 110) : 1);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const x = Math.round(cx + i), y = Math.round(cy + j);
      if (Math.hypot(i, j) > r || !m.free(x, y) || WETS.has(m.at(x, y))) continue;
      const q = rand(); if (q < 0.12) m.put(x, y, T.ruin, true); else if (q < 0.2) m.put(x, y, T.rubble, true); else if (q < 0.5) m.put(x, y, T.dirt, true);
    }
  }
  if (quirks.has("gardens")) { // сады и парк
    const a = rand() * TAU, [cx, cy] = pt(a, radius(a) * 0.55), r = (14 + rand() * 8) * (fx6 ? Math.min(1, R / 110) : 1);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      const x = Math.round(cx + i), y = Math.round(cy + j);
      if (Math.hypot(i, j) <= r && m.free(x, y) && !WETS.has(m.at(x, y))) m.put(x, y, rand() < 0.15 ? T.forest : T.garden, true);
    }
  }

  // особые здания и жильё
  const face = (x, y) => Math.abs(x - mid) > Math.abs(y - mid) ? (x > mid ? "W" : "E") : (y > mid ? "N" : "S");
  const house = (x, y, w, h, role, floor = T.floor, manor = false) => m.canBuild(x, y, w, h, small && role === "house" ? 0 : 1) ? m.building(x, y, w, h, { face: face(x, y), role, floor, manor }) : null;
  const special = [["temple", 12, 15, "priest"], ["tavern", 12, 9, "tavern"], ["forge", 9, 8, "smith"], ["barracks", 15, 8, "guard"]];
  if (mega) special.push(...[["temple", 12, 15, "priest"], ["temple", 12, 15, "priest"], ["tavern", 12, 9, "tavern"], ["tavern", 12, 9, "tavern"], ["tavern", 12, 9, "tavern"],
    ["tavern", 12, 9, "tavern"], ["forge", 9, 8, "smith"], ["forge", 9, 8, "smith"], ["barracks", 15, 8, "guard"], ["barracks", 15, 8, "guard"]]);
  for (const [kind, w, h, job] of special) {
    for (let n = 0; n < 600; n++) {
      const [x, y] = fx6 ? pt(rand() * TAU, Math.min(25, R * 0.3) + rand() * Math.max(6, R - 20 - Math.min(25, R * 0.3))) : pt(rand() * TAU, 25 + rand() * (R - 45));
      const [ww, hh] = kind === "temple" && m.fx >= 5 && (face(x, y) === "E" || face(x, y) === "W") ? [h, w] : [w, h]; // 0.48: неф вдоль оси вход — алтарь
      const b = house(x, y, ww, hh, kind, kind === "temple" ? T.floor2 : T.floor);
      if (!b) continue;
      m.places[kind] ??= [x + (w >> 1), y + (h >> 1)];
      m.npc.push({ role: job === "priest" || job === "guard" ? job : "folk", job, x: x + 3, y: y + 3 });
      if (kind === "tavern") m.npc.push({ role: "folk", job: "cook", x: x + 7, y: y + 4 });
      break;
    }
  }
  greens(m, mid, mid, fx6 ? Math.min(30, Math.round(R * 0.3)) : 30, fx6 ? R - Math.max(12, Math.round(R * 0.22)) : R - 30, mega ? "mega" : "city", fx6 ? R : 0); // 0.48: сады, парки, лабиринты — до жилых домов
  let count = 0;
  const area = fx6 ? Math.min(1.3, (R / (mega ? 200 : 116)) ** 2) : 1;
  for (let n = 0, lim = Math.round((mega ? 40000 : 9000) * Math.max(0.3, area)), most = Math.max(10, Math.round((mega ? 1150 : 370) * area)); n < lim && count < most; n++) {
    const a = rand() * TAU, d = Math.sqrt(rand()) * (radius(a) - 9), [x, y] = pt(a, d);
    const sector = Math.floor((((a - rot) % TAU + TAU) % TAU) / TAU * 8) % 4;
    if (sector === 2 && rand() < 0.6) continue; // зелёный квартал
    const [lo, hi] = small ? [7, 9] : sector === 0 ? [9, 12] : [8, 10];
    const hd = houseDims(m, rand, between(rand, lo, hi), small ? between(rand, 5, 6) : between(rand, 6, 7));
    const b = house(x, y, hd.w, hd.h, "house", T.floor, !!hd.manor); 
    if (b) { count++; m.npc.push({ role: "folk", x: b.out[0], y: b.out[1] }); }
  }
  for (let y = mid - R; y < mid + R; y++) for (let x = mid - R; x < mid + R; x++)
    if (m.at(x, y) === T.grass && m.free(x, y) && Math.hypot(x - mid, y - mid) < R - 6 && rand() < 0.4) m.put(x, y, rand() < 0.5 ? T.garden : T.dirt);

  // предместья
  for (let n = 0, huts = 0, most = fx6 ? Math.max(4, Math.round((mega ? 60 : 30) * R / (mega ? 200 : 116) * m.N / 500)) : mega ? 60 : 30; n < (mega ? 3000 : 1500) && huts < most && m.gates.length; n++) {
    const [gx, gy] = pick(rand, m.gates), a = Math.atan2(gy - mid, gx - mid) + (rand() - 0.5) * 0.6;
    const [x, y] = pt(a, radius(a) + 14 + rand() * 28);
    if (house(x, y, 8, 6, "house")) huts++;
  }
  // гавань: причалы, корабли, молы с маяками
  if (style === "harbor") {
    const plank = (x, y) => m.fill(x - 1, y - 1, 3, 3, T.bridge);
    const span = mega || fx6 ? Math.max(14, Math.round(Math.min(mega ? R * 0.62 : 70, R * 0.6) / 14) * 14) : 70;
    for (let v = -span; v <= span; v += 14) {
      line(local(shore(v) - 2, v), local(shore(v) + between(rand, 16, 30), v), plank);
      const along = between(rand, 8, 34), [x, y] = local(shore(v) + along, v + 6);
      if (m.v5) { if (m.at(x, y) === T.water) (m.ships ??= []).push({ x: x + 0.5, y: y + 3, ang: rot, type: along > 22 ? "trader" : rand() < 0.5 ? "fishing" : "rowboat", seed: v * 97 + along }); }
      else if (m.at(x, y) === T.water) m.fill(x - 2, y - 1, 6, 3, T.floor);
    }
    if (!m.v5) for (const v of [-95, 95]) { const end = local(shore(v) + 55, v * 0.75); line(local(shore(v), v), end, (x, y) => m.fill(x - 1, y - 1, 3, 3, T.cwall)); tower(...end); m.put(...end, T.fire); }
  }
  const [sx, sy] = m.gates.length ? pt(gates[0], radius(gates[0]) + 10) : [mid, mid];
  m.start = m.nearestLand(sx, sy, t => t === T.road || t === T.grass || t === T.dirt || t === T.snow);
  m.cityBounds = [mid - R, mid + R];
  return R;
}

// ---------------------------------------------------------------- 0.45: крепость, ров, морская стена
const WETS = new Set([T.water, T.river, T.stream, T.bridge, T.lava, T.ice]);
const TAU2 = Math.PI * 2, FS = 22; // полуширина квадратной крепости
const sq = a => FS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
const moatType = own => own === "volcanic" || own === "volcano" || own === "lavaisle" ? T.lava : own === "snow" ? T.ice : own === "desert" || own === "scorched" ? null : T.river;

// Площадка крепости: мощёный двор, ров вокруг (вода, лава или лёд по биому), мост к воротам и дорога
export function fortress(m, kx, ky, own, rand) {
  const mt = moatType(own);
  for (let j = -FS - 9; j <= FS + 9; j++) for (let i = -FS - 9; i <= FS + 9; i++) {
    const x = kx + i, y = ky + j, d = Math.max(Math.abs(i), Math.abs(j));
    if (!m.inb(x, y)) continue;
    if (d <= FS) m.put(x, y, T.plaza, true); // мощёный двор
    else if (mt && d >= FS + 4 && d <= FS + 7 && m.at(x, y) !== T.water) m.put(x, y, mt === T.river && j > 0 && Math.abs(i) <= 2 ? T.bridge : mt === T.lava && j > 0 && Math.abs(i) <= 2 ? T.road : mt, true);
    else if (m.at(x, y) !== T.water && m.at(x, y) !== T.river) m.occ[y * m.N + x] = 1;
  }
  for (let j = 17; j <= FS + 10; j++) for (let i = -2; i <= 2; i++) { const t = m.at(kx + i, ky + j); if (t !== T.bridge && t !== T.water) m.put(kx + i, ky + j, T.road, true); }
  const cut = Math.atan2(7, FS), pts = [];
  for (let i = 0; i <= 64; i++) { const a = Math.PI / 2 + cut + i / 64 * (TAU2 - 2 * cut); const r = sq(a) + 0.4; pts.push(kx + Math.cos(a) * r, ky + Math.sin(a) * r); }
  (m.floorUnders ??= []).push({ type: T.plaza, pts });
}
// Стены крепости: квадрат, круглые башни по углам и в середине сторон, надвратные башни
export function fortressWalls(m, kx, ky) {
  // постройки во дворе: казарма у северной стены, конюшня и кузница по сторонам от ворот
  m.building(kx - 11, ky - 18, 22, 6, { face: "S", role: "barracks", floor: T.floor2 });
  m.building(kx - 18, ky + 12, 9, 6, { face: "E", role: "stable" });
  m.building(kx + 12, ky + 12, 6, 6, { face: "W", role: "forge" });
  m.npc.push({ role: "guard", x: kx, y: ky - 11 }, { role: "folk", job: "smith", x: kx + 11, y: ky + 15 });
  ringWall(m, { cx: kx, cy: ky, K: 16, radius: sq, gates: [Math.PI / 2], gateHalf: 6.5, towerAt: k => k % 2 === 0, isWet: () => false });
}

// Ров вокруг городской стены: иногда вода, в снегах лёд, у вулканов лава; дороги идут через мосты (лаву — по насыпи)
function moat(m, mid, radius, own, style, rand) {
  const lava = own === "volcanic" || own === "volcano" || own === "lavaisle";
  const t = lava ? T.lava : own === "snow" ? (rand() < 0.5 ? T.ice : null) : own === "desert" || own === "scorched" || own === "mountain" || style === "rock" ? null : rand() < 0.4 ? T.river : null;
  if (!t) return;
  m.moat = TYPES_NAME(t);
  const N = m.N, ROAD = new Set([T.road, T.plaza, T.bridge]), SKIP = new Set([T.cwall, T.water, T.wall, T.floor, T.floor2, T.door]);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x - mid, dy = y - mid, d = Math.hypot(dx, dy), r = radius(Math.atan2(dy, dx));
    if (d < r + 4.5 || d > r + 8.5) continue;
    const c = m.at(x, y);
    if (SKIP.has(c) || m.ramp?.has(y * N + x)) continue;
    if (ROAD.has(c)) { if (t === T.river) m.put(x, y, T.bridge, true); continue; }
    m.put(x, y, t, true);
  }
}
const TYPES_NAME = t => t === T.lava ? "lava" : t === T.ice ? "ice" : "water";

// Морская стена порта: дугой по воде на равном удалении от берега, одинаковыми отрезками с башнями,
// посередине — морские ворота между двумя башнями с маяками
function harborWall(m, mid, K, radius, rot) {
  const N = m.N, pt = (a, r) => [Math.round(mid + Math.cos(a) * r), Math.round(mid + Math.sin(a) * r)];
  const wetAt = k => m.at(...pt(k / K * TAU2, radius(k / K * TAU2))) === T.water;
  const W = Array.from({ length: K }, (_, k) => wetAt(k));
  if (!W.some(Boolean) || W.every(Boolean)) return;
  // участок кольца в воде — тот, что смотрит в сторону гавани (другие водоёмы у края карты не трогаем)
  let k0 = -1, k1 = -1, best = Infinity;
  for (let a = 0; a < K; a++) {
    if (!W[a] || W[(a + K - 1) % K]) continue;
    let b = a; while (W[(b + 1) % K] && b - a < K) b++;
    const midA = (a + b) / 2 / K * TAU2, d = Math.abs(Math.atan2(Math.sin(midA - rot), Math.cos(midA - rot)));
    if (d < best) { best = d; k0 = a; k1 = b; }
  }
  if (k0 < 0) return;
  const aA = (k0 - 1) / K * TAU2, aB = (k1 + 1) / K * TAU2;
  const shoreR = a => { for (let r = 8; r < N; r++) { const t = m.at(...pt(a, r)); if (t === T.water) return r; if (t === T.void) break; } return radius(a); };
  const inside = ([x, y]) => x >= 6 && y >= 6 && x < N - 6 && y < N - 6;
  const steps = Math.max(8, Math.round((aB - aA) / TAU2 * 240)), rs = [];
  for (let i = 0; i <= steps; i++) {
    const a = aA + (aB - aA) * i / steps;
    let r = i === 0 || i === steps ? radius(a) : Math.max(radius(a) * 0.9, shoreR(a) + 40);
    while (r > 10 && !inside(pt(a, r))) r -= 1;
    rs.push([a, r]);
  }
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i < steps; i++) rs[i][1] = (rs[i - 1][1] + rs[i][1] * 2 + rs[i + 1][1]) / 4; // плавная дуга
  const P = rs.map(([a, r]) => [mid + Math.cos(a) * r, mid + Math.sin(a) * r]);
  const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
  const L = cum.at(-1), at = s => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const f = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return [Math.round(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f), Math.round(P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f)]; };
  const gate = 15, side = (L - gate) / 2;
  if (side < 12) return;
  const n = Math.max(1, Math.round(side / 26)), seg = side / n;
  const left = Array.from({ length: n + 1 }, (_, i) => at(i * seg)), right = Array.from({ length: n + 1 }, (_, i) => at(L - side + i * seg));
  for (const ch of [left, right]) {
    for (let i = 0; i + 1 < ch.length; i++) wallSeg(m, ch[i], ch[i + 1]);
    for (const p of ch) if (!(m.towers ?? []).some(w => Math.hypot(w[0] - p[0], w[1] - p[1]) < 4)) makeTower(m, ...p);
    (m.wallChains ??= []).push(ch);
  }
  m.seaWallEnds = [left.at(-1), right[0]]; // морские ворота: на этих башнях — маяки
  m.seaGate = [left.at(-1), right[0]];
}
