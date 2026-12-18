// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Векторная отрисовка куска карты. Всё считается по всей модели и мировым координатам, поэтому швов нет.
// Пять слоёв: земля, скалы, обводка стен, постройки и заливка стен, кроны и всё, что сверху. Размеры в клетках.
import { furnish } from "./furniture.js";
import { WALL_T } from "./rooms.js";
import { T, TYPES, PALETTE, decor, D, hash, noise } from "./gen.js";
import { bridgesOf, deckPiece, deckRectPaint } from "./bridges.js";
import { nature5, drawTree, roadTone, roadDetail, litter, fountain, drawShip, drawSiege, lighthouse, pillar, prop } from "./art5.js";
import { D5 } from "./gen.js";
import { dungeonPalette, dungeonFloor, dungeonWall } from "./art7.js";
import { matAt, MAT } from "./houses.js";
import { tone6, wetTone6, surface6, cliffs6, crack, rope6, berg6, mist6, stilts6, calmAt, WATER6, sea6, wreckUnder } from "./art6.js";

const shade = (c, f) => { const k = v => Math.min(255, v * f) | 0; return (k(c >> 16 & 255) << 16) | (k(c >> 8 & 255) << 8) | k(c & 255); };
export function pen(s) {
  const ops = [];
  return { ops,
    r: (c, x, y, w, h, a = 1) => ops.push(["r", c, a, [x * s, y * s, w * s, h * s]]),
    c: (c, x, y, r, a = 1) => ops.push(["c", c, a, [x * s, y * s, r * s]]),
    p: (c, pts, a = 1) => ops.push(["p", c, a, pts.map(v => v * s)]) };
}
const blob = (p, c, x, y, r, seed, n = 14, a = 1) => {
  const pts = [];
  for (let i = 0; i < n; i++) { const k = r * (0.82 + 0.3 * hash(i, seed, 5)), q = i / n * Math.PI * 2; pts.push(x + Math.cos(q) * k, y + Math.sin(q) * k); }
  p.p(c, pts, a);
};
const IRON = 0x2b2b30;
const WET = new Set([T.water, T.river, T.stream, T.swampwater, T.bloodwater]);
const SOFT = new Set([T.water, T.river, T.stream, T.road, T.plaza, T.grass, T.forest, T.dirt, T.desert, T.sand, T.meadow, T.stone, T.garden, T.snow]);
const INSIDE = new Set([T.wall, T.door, T.floor, T.floor2]);
const barrel = (p, x, y) => { p.c(0x3b2815, x, y, 0.36); p.c(0x8a5c32, x, y, 0.29); p.c(0x5e3f22, x, y, 0.13); };
const crate = (p, x, y) => { p.r(0x4a3018, x - 0.34, y - 0.34, 0.68, 0.68); p.r(0xa7794a, x - 0.27, y - 0.27, 0.54, 0.54); p.p(0x6b4a2b, [x - 0.27, y - 0.2, x - 0.2, y - 0.27, x + 0.27, y + 0.2, x + 0.2, y + 0.27]); };
const bed = (p, x, y, c) => { p.r(0x3b2815, x, y, 1.2, 2); p.r(0xe8dfc8, x + 0.1, y + 0.1, 1, 1.8); p.r(c, x + 0.1, y + 0.75, 1, 1.15); p.r(0xffffff, x + 0.25, y + 0.2, 0.7, 0.4); };
const table = (p, x, y, r = 0.6) => { for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.c(0x5e3f22, x + i * (r + 0.28), y + j * (r + 0.28), 0.22); p.c(0x3b2815, x, y, r); p.c(0x9a6c3f, x, y, r - 0.1); p.c(0xd8c9a0, x + 0.15, y - 0.1, 0.12); };

// Что лежит «под» клеткой: одиночные пятна сглаживаются, под постройками — трава
const PRIO = [T.forest, T.jungle, T.conifer, T.grass, T.meadow, T.garden, T.desert, T.sand, T.dirt, T.mud, T.mire, T.scorched, T.cinder, T.basalt, T.deadwood, T.ash, T.feywood, T.feygrass,
  T.snow, T.ice, T.stone, T.seabed, T.seagrass, T.coral, T.abyss, T.field, T.crop, T.trail, T.steps, T.road, T.plaza, T.lava, T.stream, T.river, T.swampwater, T.bloodwater, T.water, T.berg, T.bridge];
const UNDER = { wall: "grass", door: "grass", floor: "grass", floor2: "grass", fence: "field", stall: "plaza", well: "plaza", tent: "dirt", hay: "dirt", fire: "dirt", ruin: "dirt", altar: "dirt", dfloor: "dirt", grave: "ash", bones: "ash", soulfire: "ash", giantcap: "feygrass", crystal: "feygrass", rubble: "dirt", hedge: "grass" };
const SPECK = new Set([T.grass, T.dirt, T.meadow, T.garden, T.desert, T.sand, T.forest, T.snow, T.ash, T.deadwood, T.feygrass, T.feywood,
  T.mud, T.mire, T.jungle, T.conifer, T.scorched, T.cinder, T.basalt]);
function vis(m, x, y) {
  const at = (i, j) => m.at(Math.max(0, Math.min(m.N - 1, i)), Math.max(0, Math.min(m.N - 1, j)));
  const raw = (i, j) => { let t = at(i, j); if (t === T.bridge) { const c = Math.max(0, Math.min(m.N - 1, j)) * m.N + Math.max(0, Math.min(m.N - 1, i)); if (m._ropeCells?.has(c)) t = T.water; else if (m._dryBridge?.has(c)) t = m._dryBridge.get(c); else { const r = m._bridgeInfo?.get(c)?.rect; if (r) t = r.under; else if (m._deckDrop?.has(c)) t = m._deckDrop.get(c); } } else if (m._deckAdd?.has(Math.max(0, Math.min(m.N - 1, j)) * m.N + Math.max(0, Math.min(m.N - 1, i)))) t = T.bridge; const u = UNDER[TYPES[t]]; return u ? (m.dead && (u === "grass" || u === "dirt") ? T.ash : m.fey && u === "grass" ? T.feygrass : u === "grass" && m.snowy ? T.snow : u === "grass" && m.underT !== undefined ? m.underT : T[u]) : t; };
  const t = raw(x, y);
  if (at(x, y) === T.fence && m.buildFence?.has(Math.max(0, Math.min(m.N - 1, y)) * m.N + Math.max(0, Math.min(m.N - 1, x)))) { // под частоколом и забором героев — земля вокруг, не поле
    const n = new Map();
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { if (at(x + i, y + j) === T.fence) continue; const v = raw(x + i, y + j); if (!WET.has(v)) n.set(v, (n.get(v) ?? 0) + 1); }
    return n.size ? [...n].sort((p, q) => q[1] - p[1])[0][0] : T.grass;
  }
  if (at(x, y) === T.cwall) { // под стеной — то, что вокруг неё; у воды — камень (мол)
    const n = new Map();
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { if (at(x + i, y + j) === T.cwall) continue; const v = raw(x + i, y + j); if (!WET.has(v)) n.set(v, (n.get(v) ?? 0) + 1); }
    return n.size ? [...n].sort((p, q) => q[1] - p[1])[0][0] : T.stone;
  }
  if (!SPECK.has(t)) return t;
  const n = new Map();
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const v = raw(x + i, y + j); if (SPECK.has(v)) n.set(v, (n.get(v) ?? 0) + 1); }
  return n.get(t) > 9 ? t : [...n].sort((p, q) => q[1] - p[1])[0][0];
}
// Плавное слияние водоёмов: ручей темнеет к реке, река к озеру/морю — без резкой границы цвета.
// Расстояния до ближайшего водоёма считаются один раз на карту (обход в ширину, не дальше CAP клеток).
const CAP = 9, mixC = (a, b, f) => { const k = (s) => (a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * f | 0; return (k(16) << 16) | (k(8) << 8) | k(0); };
function wetMaps(m) {
  if (m._wet) return m._wet;
  const N = m.N, base = (x, y) => { const t = m.at(x, y); return TYPES[t] === "bridge" ? T.river : t; };
  const bfs = (isSrc) => {
    const d = new Uint8Array(N * N).fill(255), q = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (isSrc(base(x, y))) { d[y * N + x] = 0; q.push(y * N + x); }
    for (let h = 0; h < q.length; h++) {
      const c = q[h], x = c % N, y = (c / N) | 0, nd = d[c] + 1; if (nd > CAP) continue;
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= N || Y >= N || d[Y * N + X] <= nd) continue;
        d[Y * N + X] = nd; q.push(Y * N + X);
      }
    }
    return d;
  };
  return m._wet = { N, toWater: bfs(t => t === T.water), toRiver: bfs(t => t === T.water || t === T.river) };
}
// 0.46: разные воды (мутная, чистая, ручей, река, озеро, болотная, кровавая) сливаются плавным градиентом:
// цвет клетки — среднее цветов воды вокруг (радиус 4, ближние весомее), если рядом есть вода другого вида
function wetTint(m, x, y, t) {
  const N = m.N, X = Math.max(0, Math.min(N - 1, x)), Y = Math.max(0, Math.min(N - 1, y)), key = Y * N + X;
  const C = m._wetMix ??= new Map();
  let c = C.get(key); if (c !== undefined) return c;
  const R = 4, tw = new Map();
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
    const d2 = i * i + j * j; if (d2 > R * R + 1) continue;
    const xx = X + i, yy = Y + j; if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue;
    let v = m.at(xx, yy); if (v === T.bridge) v = T.river;
    if (!WET.has(v) && !WATER6.has(v)) continue;
    tw.set(v, (tw.get(v) ?? 0) + 1 / (1 + d2));
  }
  if (tw.size <= 1) c = wetTint0(m, X, Y, t);
  else {
    let W = 0, r = 0, g = 0, b = 0;
    for (const [v, w] of tw) { const k = wetTint0(m, X, Y, v); r += (k >> 16 & 255) * w; g += (k >> 8 & 255) * w; b += (k & 255) * w; W += w; }
    const own = wetTint0(m, X, Y, t), f = 0.35; // своя вода чуть заметнее
    c = (Math.round((r / W) * (1 - f) + (own >> 16 & 255) * f) << 16) | (Math.round((g / W) * (1 - f) + (own >> 8 & 255) * f) << 8) | Math.round((b / W) * (1 - f) + (own & 255) * f);
  }
  C.set(key, c);
  return c;
}
function wetTint0(m, x, y, t) {
  const W = wetMaps(m), k = Math.max(0, Math.min(W.N - 1, y)) * W.N + Math.max(0, Math.min(W.N - 1, x));
  const foul = c => m.dead ? mixC(c, 0x2c3f31, 0.7) : m.fey ? mixC(c, 0x2fd8d0, 0.55) : c; // мёртвая вода
  if (WATER6.has(t)) return wetTone6(m, t);
  if (t === T.water) return foul(PALETTE[t]);
  const toW = Math.max(0, Math.min(1, 1 - (W.toWater[k] - 1) / (CAP - 1))), toR = Math.max(0, Math.min(1, 1 - (W.toRiver[k] - 1) / 6));
  const c = t === T.stream ? mixC(PALETTE[T.stream], PALETTE[T.river], toR) : PALETTE[t];
  return foul(mixC(c, PALETTE[T.water], toW));
}
const BR_JOIN = new Set([T.trail, T.road, T.steps, T.plaza].filter(v => v !== undefined)), cl0 = (m, v) => Math.max(0, Math.min(m.N - 1, v));
// Земля по «марширующим квадратам»: ровные диагонали вместо лесенок и звёздочек
function ground(m, p, i, j, ox, oy, seed, seen, rim) {
  const at = (x, y) => { const k = y * 1000 + x; let v = seen.get(k); if (v === undefined) seen.set(k, v = vis(m, x, y)); return v; };
  const types = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], pr = types.map(t => PRIO.indexOf(t));
  // 0.45.3: стык моста с тропой — настил заходит на конец тропы, а не вода между ними (раньше вода срезала угол тропы
  // по диагонали, и между тропой и настилом оставалась щель). У моста тропа рисуется поверх воды и доходит до настила.
  let brk = types.indexOf(T.bridge);
  if (brk >= 0 && types.some(v => BR_JOIN.has(v)) && m._bridgeInfo?.has(cl0(m, j + [0, 0, 1, 1][brk]) * m.N + cl0(m, i + [0, 1, 1, 0][brk])))
    types.forEach((v, k) => { if (BR_JOIN.has(v)) pr[k] = PRIO.indexOf(T.bridge) - 0.5; }); // тропа — над водой, но под настилом
  const tone = (t, c = m._dpal?.[t] ?? PALETTE[t]) => shade(m.b2 ? tone6(m, t, i, j, m.v5 && (t === T.road || t === T.plaza) ? roadTone(m, c) : c) : m.v5 && (t === T.road || t === T.plaza) ? roadTone(m, c) : c, 0.94 + Math.round(noise((ox + i) / 7, (oy + j) / 7, seed) * 8) / 66);
  const cl = v => Math.max(0, Math.min(m.N, v));
  const C = [[0.5, 0.5], [1.5, 0.5], [1.5, 1.5], [0.5, 1.5]].map(([a, b]) => [cl(i + a), cl(j + b)]);
  if (types.includes(T.void)) { // подземелье: пол и пустота строго по клеткам — как стены Foundry, без срезанных углов
    for (let k = 0; k < 4; k++) {
      const xa = k === 0 || k === 3 ? C[0][0] : cl(i + 1), xb = k === 0 || k === 3 ? cl(i + 1) : C[1][0];
      const ya = k < 2 ? C[0][1] : cl(j + 1), yb = k < 2 ? cl(j + 1) : C[2][1];
      if (xb > xa && yb > ya) p.p(tone(types[k], m._dpal?.[types[k]] ?? PALETTE[types[k]]), [xa, ya, xb, ya, xb, yb, xa, yb]);
    }
    return;
  }
  [...new Set(pr)].sort((a, b) => a - b).forEach((level, n) => {
    const t = types[pr.indexOf(level)], pts = [];
    for (let k = 0; k < 4; k++) {
      const q = (k + 1) % 4, inA = n === 0 || pr[k] >= level, inB = n === 0 || pr[q] >= level;
      if (inA) pts.push([...C[k], false]);
      if (inA !== inB) pts.push([(C[k][0] + C[q][0]) / 2, (C[k][1] + C[q][1]) / 2, true]);
    }
    const k0 = pr.indexOf(level);
    if (t === T.bridge) { // мост — как тропинка, только настил из досок; борта там, где край выходит к воде
      const br = m._bridgeInfo?.get(cl(j + [0, 0, 1, 1][brk]) * m.N + cl(i + [0, 1, 1, 0][brk]));
      if (br) {
        const wetOut = types.some((v, q) => pr[q] < level && WET.has(v)), edges = [];
        if (wetOut) pts.forEach((a, q) => { const b = pts[(q + 1) % pts.length]; if (a[2] && b[2]) edges.push([a[0], a[1], b[0], b[1]]); });
        deckPiece(p, pts.flatMap(v => [v[0], v[1]]), br, edges);
        return;
      }
    }
    p.p(WET.has(t) ? tone(t, wetTint(m, i + [0, 1, 1, 0][k0], j + [0, 0, 1, 1][k0], t)) : tone(t), pts.flatMap(v => [v[0], v[1]]));
    if (n && t === T.stone) pts.forEach((a, k) => { const b = pts[(k + 1) % pts.length]; if (a[2] && b[2]) rim.push([a[0], a[1], b[0], b[1]]); });
    const edge = WET.has(t) ? (types.every((v, k) => pr[k] >= level || WET.has(v) || v === T.bridge) ? null : 0xcfe8f0) : t === T.road || t === T.plaza ? 0x7d6a4c : null;
    if (n && edge !== null) pts.forEach((a, k) => {
      const b = pts[(k + 1) % pts.length];
      if (!a[2] || !b[2]) return;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = -(b[1] - a[1]) / l * 0.07, dy = (b[0] - a[0]) / l * 0.07;
      p.p(edge, [a[0], a[1], b[0], b[1], b[0] + dx, b[1] + dy, a[0] + dx, a[1] + dy], 0.8);
    });
  });
}

// Палатка (0.44): единый двускатный шатёр сверху — два ската, конёк, полог входа, растяжки с колышками
const TENTS = [[0xd8c48c, 0xa8925c], [0x9aa37a, 0x6f7856], [0xc98a6a, 0x9a5f45], [0xe2dccb, 0xb3ab96]];
function tent(m, p, x, y) {
  let w = 1, h = 1;
  while (w < 8 && m.at(x + w, y) === T.tent) w++;
  while (h < 8 && m.at(x, y + h) === T.tent) h++;
  const along = w >= h, [light, dark] = TENTS[hash(x, y, 77) * TENTS.length | 0], i = 0.12;
  const x0 = x + i, y0 = y + i, x1 = x + w - i, y1 = y + h - i, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  p.p(0x000000, [x0 + 0.2, y0 + 0.25, x1 + 0.2, y0 + 0.25, x1 + 0.2, y1 + 0.25, x0 + 0.2, y1 + 0.25], 0.22); // тень
  for (const [a, b] of [[x0 - 0.25, y0 - 0.25], [x1 + 0.25, y0 - 0.25], [x0 - 0.25, y1 + 0.25], [x1 + 0.25, y1 + 0.25]]) { // растяжки
    p.p(0x5e4a30, [a, b, (a + cx) / 2 + (a < cx ? 0.3 : -0.3), (b + cy) / 2 + (b < cy ? 0.3 : -0.3), (a + cx) / 2 + (a < cx ? 0.32 : -0.28), (b + cy) / 2 + (b < cy ? 0.28 : -0.32)], 0.8);
    p.c(0x3b2815, a, b, 0.07);
  }
  if (along) { // конёк вдоль длинной стороны
    p.p(light, [x0, y0, x1, y0, x1, cy, x0, cy]); p.p(dark, [x0, cy, x1, cy, x1, y1, x0, y1]);
    p.p(shade(light, 1.08), [x0, y0, x1, y0, x1, y0 + 0.08, x0, y0 + 0.08], 0.6);
    for (let k = 1; k < w; k++) { p.r(shade(light, 0.85), x + k - 0.02, y0, 0.04, cy - y0, 0.7); p.r(shade(dark, 0.85), x + k - 0.02, cy, 0.04, y1 - cy, 0.7); } // швы полотнищ
    p.r(0x5e4a30, x0 - 0.06, cy - 0.04, x1 - x0 + 0.12, 0.08); // конёк
    p.p(0x3a2a1a, [x1, cy - 0.32, x1 + 0.28, cy, x1, cy + 0.32]); p.p(shade(light, 0.9), [x1, cy - 0.32, x1 + 0.18, cy - 0.08, x1 + 0.05, cy], 0.9); // вход с откинутым пологом
    for (const px of [x0, x1]) p.c(0x3b2815, px, cy, 0.08); // стойки
  } else {
    p.p(light, [x0, y0, cx, y0, cx, y1, x0, y1]); p.p(dark, [cx, y0, x1, y0, x1, y1, cx, y1]);
    for (let k = 1; k < h; k++) { p.r(shade(light, 0.85), x0, y + k - 0.02, cx - x0, 0.04, 0.7); p.r(shade(dark, 0.85), cx, y + k - 0.02, x1 - cx, 0.04, 0.7); }
    p.r(0x5e4a30, cx - 0.04, y0 - 0.06, 0.08, y1 - y0 + 0.12);
    p.p(0x3a2a1a, [cx - 0.32, y1, cx, y1 + 0.28, cx + 0.32, y1]); p.p(shade(light, 0.9), [cx - 0.32, y1, cx - 0.08, y1 + 0.18, cx, y1 + 0.05], 0.9);
    for (const py of [y0, y1]) p.c(0x3b2815, cx, py, 0.08);
  }
}

// Мелкие детали поверх земли и пол внутри домов
function surface(m, p, x, y, ox, oy, seed, seen, kl, fl = p) {
  const raw = m.at(x, y), h = hash(ox + x, oy + y, seed + 3), k = hash(oy + y, ox + x, seed + 4);
  if (raw === T.wall || raw === T.floor || raw === T.floor2 || raw === T.door) {
    const stone = raw === T.floor2 || (raw === T.wall && [m.at(x + 1, y), m.at(x - 1, y), m.at(x, y + 1), m.at(x, y - 1)].includes(T.floor2));
    fl.r(shade(PALETTE[stone ? T.floor2 : T.floor], 0.95 + k * 0.1), x, y, 1.02, 1.02);
    const M = !stone && raw !== T.door ? MAT[matAt(m, x, y)] : null;
    if (stone) { fl.r(0x74746f, x, y, 1, 0.04); fl.r(0x74746f, x, y, 0.04, 1); }
    else if (M?.floor) { // камень, глина, солома — свой пол
      fl.r(shade(M.floor, 0.95 + k * 0.1), x, y, 1.02, 1.02);
      if (M === MAT[1]) { fl.r(M.seam, x, y, 1, 0.04); fl.r(M.seam, x + (y % 2 ? 0.5 : 0), y, 0.04, 1); }
      else if (M === MAT[2]) { if (h < 0.5) fl.c(M.seam, x + k, y + h * 2, 0.08, 0.6); }
      else for (let i = 0; i < 3; i++) fl.r(M.seam, x + hash(i, x, y) * 0.7, y + hash(y, i, x) * 0.9, 0.3, 0.03, 0.8);
    }
    else { fl.r(0x6e4a2b, x, y + 0.48, 1, 0.03); fl.r(0x6e4a2b, x, y + 0.98, 1, 0.03); fl.r(0x6e4a2b, x + k, y, 0.03, 0.5); }
    return;
  }
  if (raw === T.cwall) return; // под стеной ничего не рисуем
  let t = seen.get(y * 1000 + x); if (t === undefined) t = vis(m, x, y);
  if (t === T.stone && raw === T.stone) boulders(m, kl, x, y, h, k);
  if (m.b2 && surface6(m, p, t, x, y, h, k)) return;
  // камыш и кувшинки — только у спокойной воды (озеро, река, болото); у моря их нет
  const calm = !m.v5 || calmAt(m, x + 1, y);
  if (!WET.has(t) && t !== T.bridge && h > 0.6 && WET.has(m.at(x + 1, y)) && calm) for (const i of [0, 0.18, 0.34]) p.p(0x4f6b2a, [x + 0.6 + i, y + 0.9, x + 0.7 + i, y + 0.15 + i, x + 0.72 + i, y + 0.9]); // камыш
  if (WET.has(t)) { if (h < 0.06) p.r(0xbfe0ee, x + k * 0.5, y + h * 9, 0.45, 0.05, 0.6); else if (h > 0.995 && (!m.v5 || calmAt(m, x, y))) { p.c(0x3f7a32, x + 0.5, y + 0.5, 0.3); p.c(0xf0b8d0, x + 0.55, y + 0.45, 0.09); } }
  else if (m.v5 && t === T.road && raw === T.road) roadDetail(m, p, x, y, h, k);
  else if (t === T.road || t === T.dirt || t === T.desert) { if (h < 0.3) p.c(shade(PALETTE[t], k < 0.5 ? 0.8 : 1.15), x + k, y + h * 3, 0.05 + h * 0.1); }
  else if (t === T.ice) { if (h < 0.2) p.p(0xe9f7fd, [x + k * 0.6, y + 0.1, x + 0.5, y + 0.5, x + 0.95, y + 0.6, x + 0.52, y + 0.55], 0.8); else if (h > 0.96) p.c(0xffffff, x + k, y + 0.4, 0.07); }
  else if (t === T.snow) { // сугробы с голубой тенью и искорки наста
    if (h < 0.16) { p.p(0xc3d3e4, [x + k * 0.3, y + 0.8, x + 0.25, y + 0.5, x + 0.55, y + 0.42, x + 0.95, y + 0.62, x + 0.9, y + 0.85], 0.55); p.p(0xffffff, [x + 0.2, y + 0.55, x + 0.5, y + 0.38, x + 0.75, y + 0.45, x + 0.5, y + 0.5], 0.7); }
    else if (h > 0.97) p.c(0xffffff, x + k, y + ((h * 97) % 1) * 0.9, 0.05);
  }
  else if (t === T.ash || t === T.deadwood) { // трещины, пепел, мелкие кости
    if (h < 0.09) crack(p, 0x3d3739, x, y, h, k, 0.7);
    else if (h < 0.25) p.c(shade(PALETTE[t], k < 0.5 ? 0.8 : 1.18), x + k, y + h * 3, 0.07);
    else if (h > 0.992) p.p(0xcfc8b4, [x + 0.2, y + 0.4 + k * 0.3, x + 0.8, y + 0.5, x + 0.8, y + 0.58, x + 0.2, y + 0.48 + k * 0.3]);
  }
  else if (t === T.feygrass || t === T.feywood) { // травинки, лепестки и светлячки
    if (h < 0.22) for (const i of [-0.12, 0, 0.12]) p.p(shade(PALETTE[t], k < 0.5 ? 0.78 : 1.22), [x + k + i, y + 0.7, x + k + i * 2, y + 0.3, x + k + i + 0.06, y + 0.7]);
    else if (h < 0.29) p.c(FEY_COLORS[(k * 5) | 0], x + k, y + (h * 37) % 1, 0.08);
    else if (h > 0.985) { p.c(0xfff6a8, x + k, y + 0.5, 0.3, 0.25); p.c(0xfffde8, x + k, y + 0.5, 0.07); }
  }
  else if (t === T.plaza) { p.r(0x968a75, x, y, 1, 0.04, 0.6); p.r(0x968a75, x + (y % 2 ? 0.5 : 0), y, 0.04, 1, 0.6); }
  else if (t === T.field || t === T.crop) for (const i of [0.2, 0.7]) p.r(shade(PALETTE[t], 0.75), x, y + i, 1, 0.09);
  else if (t === T.grass || t === T.meadow || t === T.forest || t === T.garden) {
    if (h < 0.25) for (const i of [-0.12, 0, 0.12]) p.p(shade(PALETTE[t], 0.75), [x + k + i, y + 0.7, x + k + i * 2, y + 0.35, x + k + i + 0.06, y + 0.7]);
    else if (h < 0.262) { blob(p, 0x2f6128, x + 0.5, y + 0.5, 0.42, x + y * 9, 11); blob(p, 0x4d8a3c, x + 0.42, y + 0.42, 0.25, x + y, 9); } // куст
    else if (h < 0.266) for (const [a, b] of [[0.35, 0.5], [0.62, 0.62]]) { p.r(0xe8dfc8, x + a - 0.04, y + b, 0.08, 0.18); p.c(0xb5402f, x + a, y + b, 0.14); p.c(0xffffff, x + a - 0.04, y + b - 0.04, 0.04); } // грибы
    else if (h < 0.269) { p.c(0x5e3f22, x + 0.5, y + 0.5, 0.34); p.c(0xb99566, x + 0.5, y + 0.47, 0.25); p.c(0x8a6a44, x + 0.5, y + 0.47, 0.1); } // пень
    else if (h < 0.271) { p.r(0x5e3f22, x, y + 0.4, 1.4, 0.34); p.c(0xb99566, x + 1.4, y + 0.57, 0.17); } // бревно
  }
}

let WALL = 0x8a8a91, WALL_IN = 0x6e6e76, MERLON = 0xb4b4bc, TROOF = [0x8f3b2e, 0xa94a38];
// 0.45: камень городских стен по биому (только картинка): песчаник в пустыне, снег на стенах, базальт у вулканов
function wallPalette(m) {
  const g = m.biome5 ?? m.biome;
  [WALL, WALL_IN, MERLON, TROOF] = g === "desert" || g === "scorched" ? [0xc9a873, 0xa88a58, 0xe0c592, [0xb07a3e, 0xc99a5a]]
    : g === "snow" || m.snowy ? [0x9a9ca4, 0xe6edf2, 0xf6f9fb, [0xdfe7ee, 0xf2f6f9]]
    : g === "volcanic" || g === "volcano" || g === "lavaisle" ? [0x55504f, 0x3d393a, 0x77706c, [0x5a2a20, 0x74362a]]
    : g === "mountain" ? [0x8e8f93, 0x707176, 0xb9babf, [0x4c545d, 0x5d6670]]
    : g === "jungle" || g === "swamp" || g === "mire" || g === "wetland" ? [0x7f8a78, 0x646d5e, 0xa3ad98, [0x6f4a2e, 0x86593a]]
    : [0x8a8a91, 0x6e6e76, 0xb4b4bc, [0x8f3b2e, 0xa94a38]];
}
function object(m, p, x, y, ox, oy, seed, wallOut) {
  const t = m.at(x, y), h = hash(ox + x, oy + y, seed + 11), is = (i, j, v) => m.at(x + i, y + j) === v;
  const sides = [[0, -1, 0, 0, 1, 0.2], [0, 1, 0, 0.8, 1, 0.2], [-1, 0, 0, 0, 0.2, 1], [1, 0, 0.8, 0, 0.2, 1]];
  if (t === T.wall || t === T.door) for (const [i, j, a, b, w, hh] of sides) {
    if (INSIDE.has(m.at(x + i, y + j))) continue;
    if (j === 1 || i === 1) p.r(0x000000, x + (i === 1 ? 1 : 0.2), y + (j === 1 ? 1 : 0.2), i ? 0.35 : 1, j ? 0.35 : 1, 0.22); // тень
    if (t === T.door) { p.r(0xd9a555, x + a, y + b, w, hh); p.c(0x3b2815, x + a + w / 2, y + b + hh / 2, 0.09); }
    else if (m.windows?.has(y * m.N + x)) { // окно: тёмная рама, стекло и переплёт
      p.r(0x24170c, x + a, y + b, w, hh);
      if (w > hh) { p.r(0x9fd3e6, x + a + 0.2, y + b + 0.04, w - 0.4, hh - 0.08); p.r(0x24170c, x + a + 0.48, y + b + 0.04, 0.04, hh - 0.08); p.r(0xffffff, x + a + 0.24, y + b + 0.06, 0.1, hh - 0.12, 0.5); }
      else { p.r(0x9fd3e6, x + a + 0.04, y + b + 0.2, w - 0.08, hh - 0.4); p.r(0x24170c, x + a + 0.04, y + b + 0.48, w - 0.08, 0.04); p.r(0xffffff, x + a + 0.06, y + b + 0.24, w - 0.12, 0.1, 0.5); }
    }
    else { const M = MAT[t === T.wall ? matAt(m, x, y) : 0]; p.r(M.frame, x + a, y + b, w, hh); p.r(M.fill, x + a + 0.05, y + b + 0.05, Math.max(0.05, w - 0.1), Math.max(0.05, hh - 0.1)); }
  }
  else if (t === T.cwall) {
    if (m.ramp?.has(y * m.N + x)) return;
    const W = (i, j) => m.at(x + i, y + j) === T.cwall;
    // выпуклые углы срезаем наискосок — край без «лесенки»
    const poly = e => {
      const pts = [], c = 0.5 + e;
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const px = sx < 0 ? x - e : x + 1 + e, py = sy < 0 ? y - e : y + 1 + e;
        if (!W(sx, 0) && !W(0, sy)) pts.push(...(sx * sy > 0 ? [px, py - sy * c, px - sx * c, py] : [px - sx * c, py, px, py - sy * c])); else pts.push(px, py);
      }
      return pts;
    };
    wallOut.p(IRON, poly(0.16)); p.p(WALL, poly(0.01));
    if (![[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([sx, sy]) => !W(sx, 0) && !W(0, sy))) // зубцы по краю, кроме скошенных углов
      for (const [i, j] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) if (!W(i, j)) p.r(MERLON, ...(j ? [x + 0.22, j < 0 ? y + 0.1 : y + 0.54, 0.56, 0.36] : [i < 0 ? x + 0.1 : x + 0.54, y + 0.22, 0.36, 0.56]));
  } else if (t === T.hedge) { // 0.48: живая изгородь — плотные кусты, сливающиеся с соседними
    const H = (i, j) => is(i, j, T.hedge), e = 0.04;
    const x0 = H(-1, 0) ? x - e : x + 0.08, x1 = H(1, 0) ? x + 1 + e : x + 0.92, y0 = H(0, -1) ? y - e : y + 0.08, y1 = H(0, 1) ? y + 1 + e : y + 0.92;
    if (!H(1, 0) || !H(0, 1)) p.r(0x000000, x0 + 0.12, y0 + 0.12, x1 - x0, y1 - y0, 0.22);
    p.r(0x24461d, x0, y0, x1 - x0, y1 - y0);
    for (let k = 0; k < 5; k++) { const u = hash(ox + x, oy + y, seed + 77 + k), v = hash(oy + y, ox + x, seed + 91 + k); p.c(k % 2 ? 0x3d7030 : 0x34622a, x + 0.2 + u * 0.6, y + 0.2 + v * 0.6, 0.26 + u * 0.1); }
    p.c(0x5a9444, x + 0.35 + h * 0.3, y + 0.32, 0.12, 0.8);
  } else if (t === T.fence) { // забор и частокол (0.46): связи во все стороны, включая диагонали
    const pal = m.palisade?.has(y * m.N + x), F = (i, j) => is(i, j, T.fence), ln = (i, j, w, c) => { const l = Math.hypot(i, j), nx = -j / l * w, ny = i / l * w; p.p(c, [x + 0.5 + nx, y + 0.5 + ny, x + 0.5 + i + nx, y + 0.5 + j + ny, x + 0.5 + i - nx, y + 0.5 + j - ny, x + 0.5 - nx, y + 0.5 - ny]); };
    for (const [i, j] of [[1, 0], [0, 1]]) if (F(i, j)) ln(i, j, pal ? 0.2 : 0.05, pal ? 0x3b2815 : 0x6b4a2b);
    for (const [i, j] of [[1, 1], [1, -1]]) if (F(i, j) && !F(i, 0) && !F(0, j)) ln(i, j, pal ? 0.2 : 0.05, pal ? 0x3b2815 : 0x6b4a2b);
    if (pal) { p.c(0x2a1c0e, x + 0.5, y + 0.5, 0.34); p.c(0x7a5530, x + 0.5, y + 0.5, 0.27); p.c(0x9b7446, x + 0.5, y + 0.5, 0.12); }
    else p.c(0x3b2815, x + 0.5, y + 0.5, 0.17);
  }
  else if (t === T.stall) { p.r(x % 2 ? 0xc0563a : 0xead9b0, x, y, 1.01, 1); p.r(0x000000, x, y + 0.85, 1, 0.15, 0.25); }
  else if (t === T.tent) { if (!is(-1, 0, T.tent) && !is(0, -1, T.tent)) tent(m, p, x, y); } // одна палатка на всю площадку — рисует её левая верхняя клетка
  else if (t === T.ruin) blob(p, shade(0x7b7b7e, 0.85 + h * 0.3), x + 0.5, y + 0.5, 0.52, x * 7 + y, 7);
  else if (t === T.hay) { p.c(0xa8862c, x + 0.5, y + 0.5, 0.5); p.c(0xe2c25c, x + 0.45, y + 0.45, 0.38); }
  else if (t === T.fire) { blob(p, 0xd9462a, x + 0.5, y + 0.5, 0.6, x + y * 3, 9); p.c(0xf6b63c, x + 0.5, y + 0.55, 0.26); }
  else if (t === T.altar) { p.r(0x6d6d78, x, y, 1, 1); p.r(0xd6d6e0, x + 0.1, y + 0.1, 0.8, 0.8); if (h < 0.4) p.c(0xffd86a, x + 0.5, y + 0.5, 0.13); }
  else if (t === T.water && [[-1, -1], [1, 1], [1, 0], [0, 1]].some(([i, j]) => is(i, j, T.well)) && ((is(-1, 0, T.water) || is(0, -1, T.water)) || ![[1, 0], [-1, 0], [0, 1], [0, -1]].every(([i, j]) => is(i, j, T.well) || is(i, j, T.water)))) return; // колодец или фонтан рисует его первая клетка воды (0.46: был фонтан в фонтане)
  else if (t === T.water && m.v5 && ((m.wealth ?? 4) >= 6 || m.fountains?.has(y * m.N + x)) && [[-1, -1], [1, 1], [1, 0], [0, 1]].some(([i, j]) => is(i, j, T.well))) { const big = is(1, 0, T.water) && is(0, 1, T.water); fountain(p, x + (big ? 1 : 0.5), y + (big ? 1 : 0.5), big ? 1.3 : 1, hash(x, y, 4041)); }
  else if (t === T.water && [[-1, -1], [1, 1], [1, 0], [0, 1]].some(([i, j]) => is(i, j, T.well))) { p.c(0x4a4a50, x + 0.5, y + 0.5, 1.3); p.c(0xa9a9b0, x + 0.5, y + 0.5, 1.1); p.c(0x3b78b5, x + 0.5, y + 0.5, 0.75); p.r(0x5e3f22, x - 0.7, y + 0.43, 2.4, 0.14); }
  else if (t === T.bridge) {
    if (m._bridgeCells?.has(y * m.N + x) || m._ropeCells?.has(y * m.N + x) || m._deckDrop?.has(y * m.N + x) || m._dryBridge?.has(y * m.N + x)) return; // мост рисует земля (как тропинку), верёвочный — rope6
    const wet = (i, j) => WET.has(m.at(x + i, y + j)), side = wet(-1, 0) || wet(1, 0);
    p.r(0x9b7446, x, y, 1.01, 1.01);
    for (const k of [0, 0.33, 0.66]) side ? p.r(0x5e4427, x, y + k, 1, 0.05) : p.r(0x5e4427, x + k, y, 0.05, 1);
    for (const [i, j, a, b, w, hh] of sides) if (wet(i, j)) { p.r(0x2e1f10, x + a, y + b, w, hh); p.c(0xb99566, x + a + w / 2, y + b + hh / 2, 0.13); }
  }
  if (t === T.grave) { p.r(0x4a4245, x + 0.15, y + 0.45, 0.7, 1.1, 0.8); p.r(0x55555c, x + 0.2, y + 0.05, 0.6, 0.55); p.c(0x55555c, x + 0.5, y + 0.1, 0.3); p.r(0x9a9aa4, x + 0.27, y + 0.1, 0.46, 0.44); p.r(0x55555c, x + 0.47, y + 0.16, 0.06, 0.3); p.r(0x55555c, x + 0.38, y + 0.23, 0.24, 0.06); }
  else if (t === T.bones) heap(p, x, y, h);
  else if (t === T.soulfire) { p.c(0x5fe08a, x + 0.5, y + 0.5, 1.8, 0.14); blob(p, 0x2f9a5c, x + 0.5, y + 0.5, 0.6, x + y * 3, 9); p.c(0xc8ffd8, x + 0.5, y + 0.5, 0.24); }
  if (t === T.giantcap) { const c = FEY_COLORS[(h * 5) | 0];
    p.c(c, x + 0.5, y + 0.5, 1.25, 0.18); p.c(0x000000, x + 0.75, y + 0.8, 0.8, 0.22); p.c(shade(c, 0.6), x + 0.5, y + 0.5, 0.82); p.c(c, x + 0.45, y + 0.44, 0.7);
    for (const [a, b, r] of [[0.15, 0.2, 0.14], [0.7, 0.35, 0.11], [0.4, 0.75, 0.12], [0.52, 0.42, 0.08]]) p.c(0xfff6e8, x + a, y + b, r); }
  else if (t === T.crystal) { const c = FEY_COLORS[(h * 5) | 0]; p.c(c, x + 0.5, y + 0.5, 1.3, 0.2);
    p.p(shade(c, 0.75), [x + 0.5, y - 0.35, x + 0.95, y + 0.55, x + 0.5, y + 1.05, x + 0.05, y + 0.55]); p.p(c, [x + 0.5, y - 0.35, x + 0.5, y + 1.05, x + 0.05, y + 0.55]); p.p(0xffffff, [x + 0.5, y - 0.2, x + 0.4, y + 0.5, x + 0.22, y + 0.52], 0.7); }
  if (m.ruined && (t === T.dfloor || t === T.floor) && h < 0.05) for (const a of [0.1, 0.45, 0.8]) p.p(0xdddddd, [x, y, x + 1 - a, y + a, x + 1 - a - 0.03, y + a + 0.03], 0.5); // паутина
  // уличные украшения
  const road = t === T.road || t === T.plaza, grass = t === T.grass || t === T.garden || t === T.dirt;
  if (m.v5 && !m.ruined && (grass || road)) litter(m, p, x, y, h);
  if (!m.ruined && grass && h < (m.v5 ? [0.004, 0.006, 0.01, 0.012, 0.02, 0.03, 0.04][(m.wealth ?? 4) - 1] : 0.012) && [is(1, 0, T.road), is(-1, 0, T.road), is(0, 1, T.road), is(0, -1, T.road)].some(Boolean)) { // фонарь
    p.c(0xffd86a, x + 0.5, y + 0.5, 0.75, 0.18); p.c(0x2b2b30, x + 0.5, y + 0.5, 0.2); p.c(0xffe9a0, x + 0.5, y + 0.5, 0.11);
  } else if (!m.ruined && (grass || road) && [is(1, 0, T.wall), is(-1, 0, T.wall), is(0, 1, T.wall), is(0, -1, T.wall)].some(Boolean)) {
    if (h < 0.05) barrel(p, x + 0.5, y + 0.5);
    else if (h < 0.09) crate(p, x + 0.5, y + 0.5);
    else if (h > 0.9 && h < 0.93) for (let i = 0; i < 3; i++) { p.r(0x6b4a2b, x + 0.05, y + 0.2 + i * 0.22, 0.85, 0.18); p.c(0xc9a574, x + 0.9, y + 0.29 + i * 0.22, 0.09); } // поленница
    else if (h > 0.93 && h < 0.945) { p.r(0x8a5c32, x, y + 0.35, 1.2, 0.3); p.r(0x3b2815, x + 0.1, y + 0.65, 0.12, 0.15); p.r(0x3b2815, x + 0.98, y + 0.65, 0.12, 0.15); } // скамья
    else if (h > 0.945 && h < 0.955) { p.c(0x3b2815, x + 0.5, y + 0.5, 0.28); p.c(0x3b78b5, x + 0.5, y + 0.5, 0.19); } // ведро
    else if (h < 0.17 && grass) for (let i = 0; i < 4; i++) { p.c(0x3f7a32, x + 0.2 + i * 0.2, y + 0.5 + (i % 2) * 0.2, 0.16); p.c([0xf2d54a, 0xe57fb0, 0xffffff, 0x7fb0f2][i], x + 0.2 + i * 0.2, y + 0.5 + (i % 2) * 0.2, 0.07); }
  }
}

const FEY_COLORS = [0xf06bb4, 0x9b6cf0, 0x35cfd0, 0xf5c542, 0xff7a6b];
const heap = (p, x, y, h) => {
  p.p(0xbdb6a2, [x + 0.1, y + 0.2 + h * 0.5, x + 0.85, y + 0.75, x + 0.8, y + 0.85, x + 0.05, y + 0.3 + h * 0.5]);
  p.c(0xe3ddc9, x + 0.35 + h * 0.3, y + 0.45, 0.22); p.c(0x2a2422, x + 0.28 + h * 0.3, y + 0.45, 0.06); p.c(0x2a2422, x + 0.43 + h * 0.3, y + 0.45, 0.06);
};
function nature(m, top, x, y, ox, oy, seed) {
  if (m._bridgeClear?.has(y * m.N + x)) return; // у моста деревья и камни не растут: въезд на настил свободен
  const kind = decor(m.at(x, y), ox + x, oy + y, seed);
  if (!kind) return false;
  if (m.v5 && m.deco === "low" && hash(ox + x, oy + y, seed + 13) < 0.4) return false;
  const h = hash(ox + x, oy + y, seed + 7), cx = x + 0.3 + h * 0.4, cy = y + 0.3 + hash(oy + y, ox + x, seed + 9) * 0.4, n = (ox + x) * 31 + oy + y;
  if (kind === D.feytree) { // крона случайного цвета с мягким свечением
    const c = FEY_COLORS[(hash(ox + x, oy + y, seed + 21) * 5) | 0], r = 0.7 + h * 0.5;
    blob(top, c, cx, cy, r * 1.45, n, 14, 0.14); blob(top, 0x000000, cx + 0.3, cy + 0.35, r, n, 14, 0.22);
    blob(top, shade(c, 0.6), cx, cy, r, n); blob(top, c, cx - 0.08, cy - 0.1, r * 0.76, n + 1); blob(top, shade(c, 1.35), cx - 0.2, cy - 0.22, r * 0.4, n + 2);
    for (let i = 0; i < 4; i++) top.c(0xfffbe0, cx + (hash(i, n, 7) - 0.5) * r, cy + (hash(n, i, 8) - 0.5) * r, 0.06);
    return;
  }
  if (kind === D.glowcap) { const c = h < 0.5 ? 0x55f0e0 : 0xd98cff;
    for (const [a, b, r] of [[0, 0, 0.2], [0.28, 0.14, 0.13], [-0.2, 0.22, 0.1]]) { top.c(c, cx + a, cy + b, r * 2.4, 0.16); top.c(c, cx + a, cy + b, r); top.c(0xffffff, cx + a - r * 0.3, cy + b - r * 0.3, r * 0.3); }
    return;
  }
  if (kind === D.blooms) { const c = FEY_COLORS[n % 5];
    for (let i = 0; i < 5; i++) top.c(c, cx + Math.cos(i * 1.256) * 0.17, cy + Math.sin(i * 1.256) * 0.17, 0.11);
    top.c(0xfff3a0, cx, cy, 0.09); return;
  }
  if (kind === D.skull) { heap(top, x, y, h); return; }
  if (kind === D.deadtree) { // голый ствол с сучьями
    const limb = (ax, ay, bx, by, w) => { const l = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / l * w, ny = (bx - ax) / l * w; top.p(0x2e2522, [ax + nx, ay + ny, bx, by, ax - nx, ay - ny]); };
    for (let i = 0; i < 5; i++) { const q = i * 1.26 + h * 6, r = 0.6 + hash(i, n, 3) * 0.55; limb(cx, cy, cx + Math.cos(q) * r, cy + Math.sin(q) * r, 0.13); limb(cx + Math.cos(q) * r * 0.55, cy + Math.sin(q) * r * 0.55, cx + Math.cos(q + 0.6) * r, cy + Math.sin(q + 0.6) * r, 0.06); }
    top.c(0x3a2e2a, cx, cy, 0.2); top.c(0x6a5a50, cx - 0.04, cy - 0.04, 0.09);
    return;
  }
  if (kind === D.tree && m.v5) { // новые карты: разные породы, размеры и повороты
    const s5 = hash(ox + x, oy + y, seed + 19), snowy = m.at(x, y) === T.snow;
    drawTree(top, snowy || s5 < 0.3 ? D5.pine : s5 < 0.42 ? D5.birch : D5.oak, cx, cy, 0.6 + h * 0.8, n, h * 6.28, snowy, s5);
    return true;
  }
  if (kind === D.tree) {
    const r = 0.65 + h * 0.4;
    blob(top, 0x000000, cx + 0.3, cy + 0.35, r, n, 14, 0.22);
    if (m.at(x, y) === T.snow) { // заснеженная ель
      blob(top, 0x16352c, cx, cy, r, n); blob(top, 0x2a5545, cx - 0.06, cy - 0.08, r * 0.78, n + 1);
      blob(top, 0xeaf2f8, cx - 0.1, cy - 0.14, r * 0.62, n + 2); blob(top, 0xffffff, cx - 0.16, cy - 0.2, r * 0.3, n + 3);
      return;
    }
    blob(top, 0x1f4a22, cx, cy, r, n); blob(top, 0x34692f, cx - 0.08, cy - 0.1, r * 0.75, n + 1); blob(top, 0x519044, cx - 0.2, cy - 0.22, r * 0.4, n + 2);
  } else if (kind === D.rock) { soft(top, 0x55555a, cx, cy, 0.34, 0.3); soft(top, 0x9a9aa0, cx - 0.06, cy - 0.07, 0.22, 0.19); if (m.at(x, y) === T.snow) soft(top, 0xf2f7fb, cx - 0.04, cy - 0.12, 0.2, 0.12); }
  else if (kind === D.flower) for (let i = 0; i < 3; i++) top.c([0xffffff, 0xf2d54a, 0xe57fb0][(n + i) % 3], cx + Math.cos(i * 2.1) * 0.22, cy + Math.sin(i * 2.1) * 0.22, 0.09);
  else if (kind === D.cactus) { top.r(0x4f8a3a, cx - 0.09, cy - 0.35, 0.18, 0.7); top.r(0x4f8a3a, cx - 0.3, cy - 0.1, 0.6, 0.13); }
}

// Угол дома, где стоит сундук (не у двери)
export function chestCell(b, seed) {
  const c = [[b.x + 1, b.y + 1], [b.x + b.w - 2, b.y + 1], [b.x + 1, b.y + b.h - 2], [b.x + b.w - 2, b.y + b.h - 2]];
  let i = hash(b.x, b.y, seed + 88) * 4 | 0;
  for (let n = 0; n < 4; n++, i = (i + 1) % 4) if (Math.abs(c[i][0] - b.door[0]) + Math.abs(c[i][1] - b.door[1]) > 1) break;
  return { x: c[i][0], y: c[i][1], right: i % 2 === 1, down: i > 1 };
}

// Обрезка выпуклого многоугольника прямоугольником (Сазерленд — Ходжман)
function clipRect(flat, xa, ya, xb, yb) {
  let pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  const edges = [[p => p[0] >= xa, (a, b) => [xa, a[1] + (b[1] - a[1]) * (xa - a[0]) / (b[0] - a[0])]],
    [p => p[0] <= xb, (a, b) => [xb, a[1] + (b[1] - a[1]) * (xb - a[0]) / (b[0] - a[0])]],
    [p => p[1] >= ya, (a, b) => [a[0] + (b[0] - a[0]) * (ya - a[1]) / (b[1] - a[1]), ya]],
    [p => p[1] <= yb, (a, b) => [a[0] + (b[0] - a[0]) * (yb - a[1]) / (b[1] - a[1]), yb]]];
  for (const [inside, cut] of edges) {
    const out = [];
    pts.forEach((cur, i) => {
      const prev = pts[(i + pts.length - 1) % pts.length], ci = inside(cur), pi = inside(prev);
      if (ci) { if (!pi) out.push(cut(prev, cur)); out.push(cur); } else if (pi) out.push(cut(prev, cur));
    });
    pts = out; if (!pts.length) return [];
  }
  return pts.flat();
}
// Есть ли рядом крепостная стена: скальный край и откосы рядом с ней всегда прячем «под стену»
function wallNear(m, x, y, r = 3) {
  const cx = Math.floor(x), cy = Math.floor(y);
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (m.at(cx + i, cy + j) === T.cwall) return true;
  return false;
}

// Скалы: ровные эллипсы-валуны только в глубине массива, а край — плавная линия по контуру, как у тропинок
const soft = (p, c, x, y, rx, ry, a = 1, n = 24) => { const q = []; for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; q.push(x + Math.cos(t) * rx, y + Math.sin(t) * ry); } p.p(c, q, a); };
function boulders(m, p, x, y, h, k) {
  if (h > 0.4) return;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (m.at(x + i, y + j) !== T.stone) return;
  const rx = 0.28 + k * 0.14, ry = rx * 0.88, cx = x + 0.3 + h * 0.5, cy = y + 0.3 + k * 0.4;
  soft(p, 0x000000, cx + 0.05, cy + 0.09, rx, ry, 0.2);
  soft(p, 0x66646b, cx, cy, rx, ry);
  soft(p, 0x85838a, cx - 0.04, cy - 0.05, rx * 0.82, ry * 0.8);
  soft(p, 0xa4a2a9, cx - 0.09, cy - 0.1, rx * 0.45, ry * 0.4);
}
// Клетки, которые закрывает нарисованная стенка отвесного уступа (от кромки до тени у подножия)
function cliffBand(m) {
  if (!m.cliffs?.length) return null;
  if (m._cliffBand) return m._cliffBand;
  const N = m.N, band = m._cliffBand = new Uint8Array(N * N);
  for (const c of m.cliffs) {
    if (!c.steep) continue;
    const FH = 1.15 + c.k * 0.22, L = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]), n = Math.max(1, Math.ceil(L * 2));
    for (let s = 0; s <= n; s++) for (let o = -0.2; o <= FH + 0.5; o += 0.35) {
      const x = Math.floor(c.a[0] + (c.b[0] - c.a[0]) * s / n + c.nx * o), y = Math.floor(c.a[1] + (c.b[1] - c.a[1]) * s / n + c.ny * o);
      if (x >= 0 && y >= 0 && x < N && y < N) band[y * N + x] = 1;
    }
  }
  return band;
}
function cliffEdge(p, rim) {
  const FH = 0.55, e = rim.map(([ax, ay, bx, by]) => { const l = Math.hypot(bx - ax, by - ay) || 1; return { ax, ay, bx, by, nx: (by - ay) / l, ny: -(bx - ax) / l }; });
  const south = e.filter(v => v.ny > 0.15);
  for (const v of south) p.p(0x000000, [v.ax, v.ay + FH, v.bx, v.by + FH, v.bx, v.by + FH + 0.3, v.ax, v.ay + FH + 0.3], 0.22);
  for (const v of south) {
    p.p(0x5b585e, [v.ax, v.ay, v.bx, v.by, v.bx, v.by + FH * 0.45, v.ax, v.ay + FH * 0.45]);
    p.p(0x424046, [v.ax, v.ay + FH * 0.45, v.bx, v.by + FH * 0.45, v.bx, v.by + FH, v.ax, v.ay + FH]);
  }
  for (const v of e) { // светлая кромка с северо-западных сторон, тёмная — с юго-восточных
    const d = v.nx + v.ny, c = d < -0.3 ? 0xc4c2c8 : d > 0.3 ? 0x3c3a3f : 0x8e8c93, w = 0.12;
    p.p(c, [v.ax, v.ay, v.bx, v.by, v.bx - v.nx * w, v.by - v.ny * w, v.ax - v.nx * w, v.ay - v.ny * w]);
  }
}

// Крепостные стены и башни: одна цельная фигура. Обводка лежит в нижнем слое, заливка — выше, поэтому стыки отрезков
// и башни сливаются без швов. Мерлоны и внутренняя полоса — в верхнем слое и не заходят в башни и стыки.
const near = (a, b, r) => Math.hypot(a[0] - b[0], a[1] - b[1]) < r;
function wallInfo(m) {
  if (m._wallInfo) return m._wallInfo;
  const ends = new Map(), key = q => q[0] + "," + q[1];
  for (const [p, q] of m.ramparts ?? []) for (const e of [p, q]) ends.set(key(e), (ends.get(key(e)) ?? 0) + 1);
  return m._wallInfo = { towers: m.towers ?? [], joint: q => (ends.get(key(q)) ?? 0) > 1, tower: q => (m.towers ?? []).some(w => near(w, q, 1.5)) };
}
function rampart(o, d, t, [a, b], info) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
  const pt = (s, q) => [a[0] + ux * s - uy * q, a[1] + uy * s + ux * q];
  const quad = (pen, c, s0, s1, w, off = 0, al = 1) => pen.p(c, [[s0, off + w], [s1, off + w], [s1, off - w], [s0, off - w]].flatMap(([s, q]) => pt(s, q)), al);
  const cut = q => info.tower(q) ? 3.1 : info.joint(q) ? 0.9 : 0.3; // сколько отступить от конца
  const c0 = cut(a), c1 = cut(b);
  quad(o, IRON, 0, l, 1.25); o.c(IRON, a[0], a[1], 1.25); o.c(IRON, b[0], b[1], 1.25);
  quad(d, WALL, 0, l, 1.05); d.c(WALL, a[0], a[1], 1.05); d.c(WALL, b[0], b[1], 1.05);
  // 0.46: башня посреди отрезка (не на его конце) — ход по стене и зубцы прерываются у неё, иначе стена из соседнего куска карты
  // ложилась поверх крыши башни и из-под зубцов торчали красные клинья
  const mid = (info.towers ?? []).map(w => [(w[0] - a[0]) * ux + (w[1] - a[1]) * uy, Math.abs(-(w[0] - a[0]) * uy + (w[1] - a[1]) * ux)]).filter(([sw, q]) => q < 2.6 && sw > 1.5 && sw < l - 1.5).map(([sw]) => [sw - 2.8, sw + 2.8]);
  const spans = (lo, hi) => { let out = [[lo, hi]]; for (const [p, q] of mid) out = out.flatMap(([u, v]) => q <= u || p >= v ? [[u, v]] : [[u, p], [q, v]].filter(([x, y]) => y - x > 0.05)); return out; };
  const s0 = info.tower(a) ? 2.8 : 0, s1 = l - (info.tower(b) ? 2.8 : 0);
  if (s1 > s0) { for (const [u, v] of spans(s0, s1)) quad(t, WALL_IN, u, v, 0.45); if (!info.tower(a)) t.c(WALL_IN, a[0], a[1], 0.45); if (!info.tower(b)) t.c(WALL_IN, b[0], b[1], 0.45); }
  const m0 = c0 + 0.1, m1 = l - c1 - 0.1, n = Math.floor((m1 - m0) / 1.1);
  if (n >= 1) for (let k = 0, st = (m1 - m0) / n; k < n; k++) {
    const c = m0 + st * (k + 0.5); if (mid.some(([p, q]) => c + 0.28 > p - 0.3 && c - 0.28 < q + 0.3)) continue;
    for (const off of [-0.85, 0.85]) quad(t, MERLON, c - 0.28, c + 0.28, 0.22, off);
  }
}
// Тень стены: у каждого отрезка торцы срезаны по биссектрисе стыка, поэтому соседние тени смыкаются без щелей и наложений
function wallShadow(o, ch, i, info) {
  const A = ch[i], B = ch[i + 1], l = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (!l) return;
  const dir = (p, q) => { const k = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / k, (q[1] - p[1]) / k]; };
  const u = dir(A, B), n = [-u[1], u[0]], W = 1.45, off = [0.32, 0.4];
  const end = (P, nb, sign) => { // nb — соседний отрезок (или null)
    if (info.tower(P)) return [[P[0] + u[0] * 3.1 * sign + n[0] * W, P[1] + u[1] * 3.1 * sign + n[1] * W], [P[0] + u[0] * 3.1 * sign - n[0] * W, P[1] + u[1] * 3.1 * sign - n[1] * W]];
    let mx = n[0], my = n[1];
    if (nb) { const v = dir(...nb), n2 = [-v[1], v[0]], k = 1 + n[0] * n2[0] + n[1] * n2[1]; if (k > 0.2) { mx = (n[0] + n2[0]) / k; my = (n[1] + n2[1]) / k; } }
    return [[P[0] + mx * W, P[1] + my * W], [P[0] - mx * W, P[1] - my * W]];
  };
  if (l < (info.tower(A) ? 3.1 : 0) + (info.tower(B) ? 3.1 : 0) + 0.5) return;
  const [la, ra] = end(A, ch[i - 1] ? [ch[i - 1], A] : null, 1), [lb, rb] = end(B, ch[i + 2] ? [B, ch[i + 2]] : null, -1);
  o.p(0x000000, [la, lb, rb, ra].flatMap(([x, y]) => [x + off[0], y + off[1]]), 0.22);
}
// Большие ворота: между двумя башнями — проём, каменные пилоны, подъёмная решётка и две створки.
// Пилоны врастают в башни (шов закрыт кладкой), створки распахнуты наружу и плотно прижаты к лицевой стороне
// пилонов — каждая упирается свободным краем прямо в башню. Дорога под воротами остаётся видна.
function gatehouse(o, d, t, g) {
  const [cx, cy] = g.c, ux = g.ux, uy = g.uy, tx = -uy, ty = ux, h = g.half, pass = Math.max(1.6, Math.min(2.4, h - 4.1)), T2 = 1.75, R = 3.1;
  const P = (s, q) => [cx + tx * s + ux * q, cy + ty * s + uy * q];
  const poly = (pen, c, pts, a = 1) => pen.p(c, pts.flatMap(([s, q]) => P(s, q)), a);
  const quad = (pen, c, s0, s1, q0, q1, a = 1) => poly(pen, c, [[s0, q1], [s1, q1], [s1, q0], [s0, q0]], a);
  const disc = (pen, c, s, q, r, a = 1) => { const [x, y] = P(s, q); pen.c(c, x, y, r, a); };
  const inner = pass - 0.1, reach = h - 1.2; // пилон заходит почти до центра башни: контур башни у стыка перекрыт кладкой
  const piers = [-1, 1].map(sg => [Math.min(sg * inner, sg * reach), Math.max(sg * inner, sg * reach)]);
  for (const [s0, s1] of piers) {
    poly(o, 0x000000, [[s0, T2], [s1, T2], [s1, -T2], [s0, -T2]].map(([s, q]) => [s + 0.32, q + 0.4]), 0.22);
    quad(o, IRON, s0 - 0.14, s1 + 0.14, -T2 - 0.14, T2 + 0.14);
    quad(d, WALL, s0, s1, -T2, T2);
  }
  // зубцы на пилонах: от проёма до самой башни, без наезда на её зубцы
  for (const sg of [-1, 1]) {
    const a = pass + 0.95, b = h - 2.8, n = Math.floor((b - a) / 0.9);
    if (n < 1) continue;
    const st = (b - a) / n;
    for (let k = 0; k < n; k++) {
      const s0 = sg * (a + st * k + st * 0.2), s1 = sg * (a + st * (k + 1) - st * 0.2);
      quad(t, MERLON, Math.min(s0, s1), Math.max(s0, s1), -T2 + 0.2, -T2 + 0.62);
      quad(t, MERLON, Math.min(s0, s1), Math.max(s0, s1), T2 - 0.62, T2 - 0.2);
    }
  }
  // подъёмная решётка поднята: видны только железные зубья у внутреннего края проёма
  for (let s = -pass + 0.3; s <= pass - 0.25; s += 0.55) poly(t, IRON, [[s - 0.17, -T2 + 0.15], [s + 0.17, -T2 + 0.15], [s, -T2 + 0.95]]);
  quad(t, IRON, -pass, pass, -T2 + 0.08, -T2 + 0.24);
  // створки: распахнуты на 90° наружу и лежат вплотную к лицевой стороне пилонов, свободный край упирается в башню
  const th = 0.6, q0 = T2 + 0.02, q1 = q0 + th, qm = (q0 + q1) / 2;
  const sTower = h - Math.sqrt(Math.max(0.5, R * R - q1 * q1)); // где на этой глубине начинается башня
  const L = Math.max(1, sTower - pass - 0.04);
  for (const sg of [-1, 1]) {
    const sa = sg * pass, sb = sg * (pass + L), lo = Math.min(sa, sb), hi = Math.max(sa, sb);
    const sh = [[lo, q0], [hi, q0], [hi, q1], [lo, q1]].flatMap(([s, q]) => { const [x, y] = P(s, q); return [x + 0.3, y + 0.38]; });
    o.p(0x000000, sh, 0.25);
    quad(t, 0x24170c, lo - 0.06, hi + 0.06, q0 - 0.04, q1 + 0.04);          // тёмная рама
    quad(t, 0x7a5430, lo + 0.02, hi - 0.02, q0 + 0.05, q1 - 0.05);          // доски
    for (let k = 1; k < 4; k++) quad(t, 0x5e3f22, lo + 0.02, hi - 0.02, q0 + 0.05 + (th - 0.1) * k / 4 - 0.015, q0 + 0.05 + (th - 0.1) * k / 4 + 0.015); // швы досок
    for (const f of [0.16, 0.5, 0.84]) { // железные полосы поперёк створки
      const sc = sg * (pass + L * f);
      quad(t, IRON, sc - 0.11, sc + 0.11, q0 - 0.02, q1 + 0.02);
    }
    disc(t, IRON, sg * pass, qm, 0.24); disc(t, 0x6b6b72, sg * pass, qm, 0.11);            // петля у проёма
    const hs = sg * (pass + L * 0.86); disc(t, 0x24170c, hs, qm, 0.16); disc(t, 0xb99566, hs, qm, 0.1); // кольцо-ручка
    const [lx, ly] = P(sg * (pass + 0.42), -T2 + 0.41); // фонарь на пилоне со стороны города
    t.c(0xffd86a, lx, ly, 0.9, 0.18); t.c(IRON, lx, ly, 0.22); t.c(0xffe9a0, lx, ly, 0.12);
  }
  // балка над проёмом: ровно между пилонами, края заходят под створки
  quad(t, 0x24170c, -pass - 0.05, pass + 0.05, T2 - 0.5, T2 + 0.04);
  quad(t, 0x6b4a2b, -pass - 0.05, pass + 0.05, T2 - 0.42, T2 - 0.04);
  for (const sg of [-1, 1]) quad(t, IRON, Math.min(sg * (pass - 0.35), sg * (pass + 0.05)), Math.max(sg * (pass - 0.35), sg * (pass + 0.05)), T2 - 0.5, T2 + 0.04);
}

function turret(o, d, t, [x, y], dirs) {
  o.c(0x000000, x + 0.6, y + 0.7, 3.2, 0.25); o.c(IRON, x, y, 3.1); d.c(WALL, x, y, 2.8);
  for (let i = 0; i < 10; i++) { // зубцы не рисуем там, где в башню входит стена
    const q = i * 0.628, ca = Math.cos(q), sa = Math.sin(q);
    if (dirs.some(([ux, uy]) => ux * ca + uy * sa > 0.8)) continue;
    t.c(MERLON, x + ca * 2.45, y + sa * 2.45, 0.34);
  }
  t.c(IRON, x, y, 1.85); for (let i = 0; i < 8; i++) t.p(i % 2 ? TROOF[0] : TROOF[1], [x, y, x + Math.cos(i * 0.785) * 1.7, y + Math.sin(i * 0.785) * 1.7, x + Math.cos((i + 1) * 0.785) * 1.7, y + Math.sin((i + 1) * 0.785) * 1.7]); t.c(0xd8b045, x, y, 0.22);
}

const SIGN = { tavern: ["Таверна «Пьяный вепрь»", "Таверна «Три кружки»", "Таверна «Хромой гусь»", "Таверна «Тихая гавань»"], temple: ["Храм"], forge: ["Кузница"], barracks: ["Казармы"], keep: ["Замок"], mill: ["Мельница"] };

// Название заведения (таверна, храм, кузница…) — на вывеске или на крыше
export function signName(b, seed) { if (b.pid >= 0) return null; const names = SIGN[b.role]; return names ? names[hash(b.x, b.y, seed) * names.length | 0] : null; }
export function paintChunk(m, { x0, y0, x1, y1, size, seed, ox, oy }) {
  const g = pen(size), k = pen(size), o = pen(size), d = pen(size), f = pen(size), t = pen(size), labels = [], rim = [];
  const here = (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
  bridgesOf(m);
  wallPalette(m);
  const dun = !m.underwater && (m.dungeon5 || m.at(0, 0) === T.void); // подземелье: свой пол и стены у каждого стиля (0.44)
  if (dun && m._dpal === undefined) m._dpal = dungeonPalette(m);
  const seen = new Map(), xe = x1 === m.N ? x1 : x1 - 1, ye = y1 === m.N ? y1 : y1 - 1;
  for (let j = y0 - 1; j < ye; j++) for (let i = x0 - 1; i < xe; i++) ground(m, g, i, j, ox, oy, seed, seen, rim);
  for (const br of m._bridges) if (br.rect) deckRectPaint(k, br, Math.max(0, x0), Math.max(0, y0), Math.min(m.N, x1), Math.min(m.N, y1)); // прямой настил поверх воды и концов тропы (0.45.2)
  for (const u of m.floorUnders ?? []) { // пол заходит под стену целиком: рваные края плитки прячутся под кладкой
    const q = clipRect(u.pts, x0 - 0.02, y0 - 0.02, x1 + 0.02, y1 + 0.02);
    if (q.length >= 6) k.p(shade(PALETTE[u.type], 0.97), q);
  }
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (!m._deckAdd?.has(y * m.N + x)) surface(m, d, x, y, ox, oy, seed, seen, k, k);
  if (dun) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { dungeonFloor(m, k, x, y, seed); dungeonWall(m, o, x, y, seed); }
  const band = cliffBand(m);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (m._deckAdd?.has(y * m.N + x)) continue; // вода под настилом моста «как тропа»: без кувшинок и волн поверх досок
    object(m, d, x, y, ox, oy, seed, o);
    if (band?.[y * m.N + x]) continue; // на стенке уступа не растёт ничего и не лежат валуны
    if (nature(m, t, x, y, ox, oy, seed) === false && m.v5 && !m._bridgeClear?.has(y * m.N + x)) nature5(m, t, k, x, y, ox, oy, seed);
  }
  cliffEdge(k, rim.filter(([ax, ay, bx, by]) => !wallNear(m, (ax + bx) / 2, (ay + by) / 2)));
  if (m.cliffs) cliffs6(k, k, m.cliffs.filter(c => here((c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2)), m.cliffs);
  const sign = (x, y, text, icon) => {
    if (m.roofLabels) { labels.push({ x: x * size, y: y * size, text }); return; } // 0.46: без табличек — название подписью (у домов — на крыше, см. roofs.js)
    f.r(0x3b2815, x - 0.07, y, 0.14, 0.8); f.r(0x3b2815, x - 0.55, y - 0.55, 1.1, 0.75); f.r(0xb98a52, x - 0.48, y - 0.48, 0.96, 0.61);
    if (icon === "tavern") { f.r(0x5e3f22, x - 0.18, y - 0.4, 0.3, 0.42); f.c(0x5e3f22, x + 0.18, y - 0.18, 0.11); f.r(0xfff0d0, x - 0.2, y - 0.43, 0.34, 0.12); }
    else if (icon === "forge") f.p(IRON, [x - 0.4, y - 0.3, x + 0.3, y - 0.3, x + 0.1, y - 0.12, x + 0.2, y + 0.05, x - 0.2, y + 0.05, x - 0.1, y - 0.12]);
    else if (icon === "temple") { f.c(0xf2d54a, x, y - 0.18, 0.2); f.r(0xf2d54a, x - 0.34, y - 0.2, 0.68, 0.05); f.r(0xf2d54a, x - 0.025, y - 0.46, 0.05, 0.58); }
    else f.p(icon === "keep" ? 0xf2d54a : 0x8b2f2f, [x - 0.26, y - 0.36, x, y - 0.24, x + 0.26, y - 0.36, x + 0.2, y - 0.02, x, y + 0.08, x - 0.2, y - 0.02]);
    labels.push({ x: x * size, y: (y + 1.05) * size, text });
  };
  // перегородки внутри домов: каждый кусок рисуется в том куске карты, на который он попадает (чтобы пол соседнего куска не закрыл стену)
  for (const b of m.blds) for (const part of b.parts ?? []) for (const wl of part) {
    if (wl.broken) continue;
    const [ax, ay, bx, by] = wl.c, vert = ax === bx, th = WALL_T;
    const rx = vert ? ax - th / 2 : ax, ry = vert ? ay : ay - th / 2, rw = vert ? th : bx - ax, rh = vert ? by - ay : th;
    const cx0 = Math.max(rx, x0), cy0 = Math.max(ry, y0), cx1 = Math.min(rx + rw, x1), cy1 = Math.min(ry + rh, y1);
    if (cx1 <= cx0 || cy1 <= cy0) continue;
    if (wl.door && !wl.secret) { d.r(0xd9a555, cx0, cy0, cx1 - cx0, cy1 - cy0); if (here(rx + rw / 2, ry + rh / 2)) d.c(0x3b2815, rx + rw / 2, ry + rh / 2, 0.09); continue; }
    const ix = vert ? 0.04 : 0, iy = vert ? 0 : 0.04; // рамка только поперёк стены — шва на границе кусков нет
    d.r(0x24170c, cx0, cy0, cx1 - cx0, cy1 - cy0);
    d.r(0x6b4a2b, cx0 + ix, cy0 + iy, cx1 - cx0 - 2 * ix, cy1 - cy0 - 2 * iy);
  }
  // наружные стены донжона (каменные, толще перегородок); потайной выход выглядит как обычная стена
  for (const b of m.blds) for (const wl of b.outer ?? []) {
    const [ax, ay, bx, by] = wl.c, vert = ax === bx, th = 0.5;
    const rx = vert ? ax - th / 2 : ax - th / 2, ry = vert ? ay - th / 2 : ay - th / 2, rw = vert ? th : bx - ax + th, rh = vert ? by - ay + th : th;
    const cx0 = Math.max(rx, x0), cy0 = Math.max(ry, y0), cx1 = Math.min(rx + rw, x1), cy1 = Math.min(ry + rh, y1);
    if (cx1 <= cx0 || cy1 <= cy0) continue;
    if (wl.door && !wl.secret) { d.r(0x5e3f22, cx0, cy0, cx1 - cx0, cy1 - cy0); d.r(0xd9a555, cx0 + (vert ? 0.08 : 0), cy0 + (vert ? 0 : 0.08), cx1 - cx0 - (vert ? 0.16 : 0), cy1 - cy0 - (vert ? 0 : 0.16)); continue; }
    d.r(0x3a3a40, cx0, cy0, cx1 - cx0, cy1 - cy0);
    d.r(0x8a8a91, cx0 + (vert ? 0.07 : 0), cy0 + (vert ? 0 : 0.07), cx1 - cx0 - (vert ? 0.14 : 0), cy1 - cy0 - (vert ? 0 : 0.14));
  }
  for (const b of m.blds) {
    if (!here(b.x, b.y)) continue;
    furnish(m, f, b, seed, chestCell(b, seed)); // мебель и вывески — в слое выше всего пола: иначе пол соседнего куска карты закрывал бы то, что вылезает за границу
    const name = signName(b, seed);
    if (name && !m.ruined && !m.roofLabels) sign(b.out[0] + 1.2, b.out[1], name, b.role);
  }
  if (!m.ruined) {
    m.gates.forEach(([x, y], i) => {
      if (!here(x, y) || m.gates.slice(0, i).some(([a, b]) => Math.hypot(a - x, b - y) < 14)) return;
      const dx = x - m.N / 2, dy = y - m.N / 2;
      sign(x + 3, y, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "Восточные ворота" : "Западные ворота") : (dy > 0 ? "Южные ворота" : "Северные ворота"));
    });
    const mk = m.places.market;
    if (mk && here(mk[0], mk[1])) sign(mk[0] + 4, mk[1], "Рынок");
  }
  if (m.v5 || m.dungeon5) {
    for (const s of m.ships ?? []) if (here(s.x, s.y)) drawShip(o, d, t, s);
    for (const s of m.siege ?? []) if (here(s.x, s.y)) drawSiege(d, t, s);
    for (const p of m.pillars ?? []) if (here(p[0], p[1])) pillar(t, p);
    for (const p of m.lighthouses ?? []) if (here(p[0], p[1])) lighthouse(o, t, p);
    for (const p of m.props ?? []) if (here(Math.floor(p[0]), Math.floor(p[1]))) prop(d, t, p, p);
    for (const p of m.nets ?? []) if (here(p[0], p[1])) prop(d, t, [p[0], p[1], "net"]);
    for (const b of m.stilts ?? []) if (here(b.x, b.y)) stilts6(o, b);
    for (const b of m.bergs ?? []) if (here(b.x, b.y)) berg6(o, d, t, b);
    for (const r of m.ropes ?? []) { // мост рисуют все куски, через которые он идёт, каждый — свою часть
      const pad = r.w + 1;
      if (Math.max(r.a[0], r.b[0]) + pad < x0 || Math.min(r.a[0], r.b[0]) - pad > x1 || Math.max(r.a[1], r.b[1]) + pad < y0 || Math.min(r.a[1], r.b[1]) - pad > y1) continue;
      rope6(o, r.air ? t : d, t, r, here);
    }
    for (const q of m.mist ?? []) if (here(q[0], q[1])) mist6(t, q);
    for (const w of m.wrecks ?? []) if (here(w.x, w.y)) wreckUnder(o, d, t, w, drawShip);
    if (m.underwater) sea6(t, m, x0, y0, x1, y1);
  }
  const info = wallInfo(m);
  for (const ch of m.wallChains ?? []) for (let i = 0; i + 1 < ch.length; i++) if (here(Math.max(0, ch[i][0]), Math.max(0, ch[i][1]))) wallShadow(o, ch, i, info);
  for (const r of m.ramparts ?? []) if (!r[2]?.gate && here(Math.max(0, r[0][0]), Math.max(0, r[0][1]))) rampart(o, d, t, r, info);
  for (const g of m.gatehouses ?? []) if (here(Math.max(0, g.c[0]), Math.max(0, g.c[1]))) gatehouse(o, d, t, g);
  for (const w of m.towers ?? []) if (here(...w)) {
    const dirs = [];
    for (const [p, q] of m.ramparts ?? []) for (const [e, f] of [[p, q], [q, p]]) if (near(e, w, 1.5)) { const l = Math.hypot(f[0] - e[0], f[1] - e[1]) || 1; dirs.push([(f[0] - e[0]) / l, (f[1] - e[1]) / l]); }
    turret(o, d, t, w, dirs);
  }
  return { layers: [g.ops, k.ops, o.ops, d.ops, f.ops, t.ops], labels };
}
