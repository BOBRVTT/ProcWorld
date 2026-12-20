// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Модель локальной карты: массив клеток + стены + точки появления жителей.
// Всё считается из сида и координат гекса, поэтому у всех клиентов и при повторной генерации результат одинаков.
import { T, localType, localType5, groupOf5, BAND, noise } from "./gen.js";
import { castle, connectDoors, harbor, fishingDocks, openSea, siegeEngines, wildStructures5, waterSide, dirAngle, placeShips } from "./features.js";
import { buildShapedCity } from "./cities.js";
import { buildOvalCity, buildNewVillage, ruin } from "./places.js";
import { seeded, pick, between } from "./rng.js";
import { partition } from "./rooms.js";
import { feyWilds, feyTouch, feyFolk } from "./fey.js";
import { deaden, deadWilds, wanderers } from "./dead.js";
import { crowd } from "./spawns.js";
import { terrain6, wild6, settle6, cliffWalls, CAVE_GROUPS } from "./biomes.js";
import { straightenBridges } from "./bridges.js";
import { seaLife } from "./ships.js";
import { greens, markets5, roadsideMarket, hedgeWalls } from "./parks.js";
import { wildExtras5 } from "./caves.js";

export const CELLS = 500;
// 0.49 (fx ≥ 6): размах деревни (1 — как на прежней карте 500×500)
export function villageF(m) {
  if (!(m.fx >= 6)) return 1;
  const [lo, hi] = m.N >= 500 ? [0.75, 1.3] : m.N >= 250 ? [0.6, 0.95] : [0.42, 0.6];
  return lo + (hi - lo) * (m.sz ?? 0.5);
}
// 0.49 (fx ≥ 6): радиус города под размер карты; m.sz — величина поселения, у каждого своя
export function cityR(m, mega = false) {
  const mid = m.N >> 1, [lo, hi] = mega ? (m.N >= 500 ? [0.7, 0.82] : m.N >= 250 ? [0.76, 0.84] : [0.8, 0.86]) : (m.N >= 500 ? [0.32, 0.6] : m.N >= 250 ? [0.46, 0.7] : [0.66, 0.8]);
  return Math.round(mid * (lo + (hi - lo) * (m.sz ?? 0.5)));
}
const BUILDABLE = new Set([T.grass, T.forest, T.dirt, T.desert, T.sand, T.meadow, T.garden, T.snow, T.ash, T.deadwood, T.feygrass, T.feywood,
  T.mud, T.mire, T.jungle, T.conifer, T.scorched, T.basalt, T.cinder]); // новые типы встречаются только на новых картах
const WATERISH = new Set([T.water, T.river, T.stream]);
const ROADLIKE = new Set([T.road, T.plaza]);
export const NATURAL = new Set([T.grass, T.forest, T.dirt, T.desert, T.sand, T.meadow, T.stone, T.stream, T.snow, T.ash, T.deadwood, T.feygrass, T.feywood,
  T.mud, T.mire, T.jungle, T.conifer, T.scorched, T.basalt, T.cinder, T.trail, T.steps]);

export class LocalMap {
  constructor(N) {
    this.N = N;
    this.g = new Uint8Array(N * N);
    this.occ = new Uint8Array(N * N); // занято постройками и дорогами
    this.walls = [];  // {c:[x1,y1,x2,y2], door} в клетках
    this.npc = [];    // {role, x, y} в клетках
    this.gates = [];
    this.places = {}; // именованные места для журнала
    this.houses = 0;
    this.blds = []; // здания — для мебели и вывесок
    this.windows = new Set(); // клетки стен с окнами (y * N + x)
    this.winOn = false;       // ставить ли окна в новых зданиях
  }
  inb(x, y) { return x >= 0 && y >= 0 && x < this.N && y < this.N; }
  at(x, y) { return this.inb(x, y) ? this.g[y * this.N + x] : T.void; }
  put(x, y, t, mark = false) { if (this.inb(x, y)) { this.g[y * this.N + x] = t; if (mark) this.occ[y * this.N + x] = 1; } }
  free(x, y) { return this.inb(x, y) && !this.occ[y * this.N + x]; }
  fill(x, y, w, h, t, mark = true) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.put(i, j, t, mark); }
  // Можно ли строить: сама площадка — суша и свободна, вокруг margin клеток не занято
  canBuild(x, y, w, h, margin = 0) {
    if (x - margin < 0 || y - margin < 0 || x + w + margin > this.N || y + h + margin > this.N) return false;
    for (let j = y - margin; j < y + h + margin; j++) for (let i = x - margin; i < x + w + margin; i++) {
      const inside = i >= x && i < x + w && j >= y && j < y + h;
      if (this.occ[j * this.N + i] || this.cliffMask?.[j * this.N + i]) return false;
      if (inside && !BUILDABLE.has(this.g[j * this.N + i]) && !this.buildExtra?.has(this.g[j * this.N + i])) return false;
    }
    return true;
  }
  // Дорожная клетка: через реку становится мостом, через озеро не идёт
  paint(x, y, t = T.road) {
    if (!this.inb(x, y)) return;
    const cur = this.g[y * this.N + x];
    if (cur === T.water || cur === T.bridge) return; // мост не перекрашиваем
    if (ROADLIKE.has(t) && (cur === T.river || cur === T.stream)) t = T.bridge;
    if (this.fx >= 3 && (ROADLIKE.has(t) || t === T.trail) && (cur === T.swampwater || cur === T.bloodwater)) t = T.bridge; // 0.46: через болотные окна — мостки, а не насыпь, рассекающая воду
    this.g[y * this.N + x] = t;
    this.occ[y * this.N + x] = 1;
  }
  brush(x, y, w, t = T.road) { const a = x - (w >> 1), b = y - (w >> 1); for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) this.paint(a + i, b + j, t); }
  wall(x1, y1, x2, y2, door = 0) { const w = { c: [x1, y1, x2, y2], door }; this.walls.push(w); return w; }

  // Здание с контуром, полом, дверью с нужной стороны и настоящими стенами.
  building(x, y, w, h, { face = "S", floor = T.floor, role = null, manor = false } = {}) {
    this.fill(x, y, w, h, T.wall);
    this.fill(x + 1, y + 1, w - 2, h - 2, floor);
    const horizontal = face === "N" || face === "S";
    const len = horizontal ? w : h;
    const d = (horizontal ? x : y) + 1 + Math.floor((len - 2) / 2); // клетка двери
    let door, out;
    if (face === "S") { door = [d, y + h - 1]; out = [d, y + h]; }
    else if (face === "N") { door = [d, y]; out = [d, y - 1]; }
    else if (face === "E") { door = [x + w - 1, d]; out = [x + w, d]; }
    else { door = [x, d]; out = [x - 1, d]; }
    this.put(door[0], door[1], T.door, true);
    const sides = {
      N: [x, y, x + w, y], S: [x, y + h, x + w, y + h], W: [x, y, x, y + h], E: [x + w, y, x + w, y + h]
    };
    for (const [side, c] of Object.entries(sides)) {
      if (side !== face) { this.wall(...c); continue; }
      if (horizontal) {
        const yy = c[1]; this.wall(x, yy, d, yy); this.wall(d, yy, d + 1, yy, 1); this.wall(d + 1, yy, x + w, yy);
      } else {
        const xx = c[0]; this.wall(xx, y, xx, d); this.wall(xx, d, xx, d + 1, 1); this.wall(xx, d + 1, xx, y + h);
      }
    }
    const b = { x, y, w, h, door, out, face, role };
    if (manor) b.manor = true;
    this.houses++;
    this.blds.push(b);
    if (role === "house") partition(this, b); // 2–3 комнаты
    if (this.winOn && role && role !== "keep" && role !== "mill") this.windows_(b);
    if (role === "house" && this.fx >= 5 && !this._noWings) this.wings(b); // 0.48: дома не коробки — пристройки, крылья
    if (role === "temple" && this.fx >= 5 && !this._noWings) this.templeWings(b); // 0.48: храм крестом — трансепт и апсида
    return b;
  }
  // 0.48: пристройка к зданию main со стороны side ("N","S","W","E"): общая стена, дверь внутрь. off — сдвиг вдоль стороны, len — длина, depth — вынос.
  annex(main, side, off, len, depth, role = "annex") {
    const horiz = side === "N" || side === "S", sideLen = horiz ? main.w : main.h;
    if (off < 1 || off + len > sideLen - 1 || len < 4 || depth < 3) return null;
    const x = horiz ? main.x + off : side === "W" ? main.x - depth : main.x + main.w;
    const y = !horiz ? main.y + off : side === "N" ? main.y - depth : main.y + main.h;
    const w = horiz ? len : depth, h = horiz ? depth : len;
    if (!this.inb(x - 1, y - 1) || !this.inb(x + w, y + h)) return null;
    for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) { // площадка свободна, вокруг — клетка просвета (кроме стороны примыкания)
      const inside = i >= x && i < x + w && j >= y && j < y + h;
      const contact = side === "N" ? j === y + h : side === "S" ? j === y - 1 : side === "W" ? i === x + w : i === x - 1;
      if (contact && !inside) continue;
      if (this.occ[j * this.N + i] || this.cliffMask?.[j * this.N + i]) return null;
      if (inside && !BUILDABLE.has(this.g[j * this.N + i]) && !this.buildExtra?.has(this.g[j * this.N + i])) return null;
    }
    const line = side === "N" ? main.y : side === "S" ? main.y + main.h : side === "W" ? main.x : main.x + main.w; // общая линия стен
    const md = horiz ? main.door[0] : main.door[1];
    const dd = (horiz ? x : y) + 1 + Math.floor((len - 2) / 2);
    if (main.face === side && Math.abs(dd - md) < 2) return null; // не на месте главной двери
    const face = { N: "S", S: "N", W: "E", E: "W" }[side];
    const wn = this.walls.length;
    const a = this.building(x, y, w, h, { face, role, floor: main.floor ?? T.floor });
    a.pid = this.blds.indexOf(main); (main.ann ??= []).push(this.blds.length - 1);
    const onLine = wl => horiz ? wl.c[1] === line && wl.c[3] === line : wl.c[0] === line && wl.c[2] === line;
    const lo = horiz ? x : y, hi = lo + len;
    // стены пристройки на общей линии дублируют стену дома — оставляем только её дверь
    for (let k = this.walls.length - 1; k >= wn; k--) { const wl = this.walls[k]; if (onLine(wl) && !wl.door) this.walls.splice(k, 1); }
    // стена дома: окна под пристройкой закрываем, на месте двери пристройки — проём
    for (let k = wn - 1; k >= 0; k--) {
      const wl = this.walls[k]; if (!onLine(wl) || wl.door) continue;
      const a0 = horiz ? wl.c[0] : wl.c[1], a1 = horiz ? wl.c[2] : wl.c[3];
      if (a1 <= lo || a0 >= hi) continue;
      if (wl.window) { wl.window = false; const cx = horiz ? a0 : (side === "W" ? line : line - 1), cy = horiz ? (side === "N" ? line : line - 1) : a0; this.windows.delete(cy * this.N + cx); }
      if (a0 <= dd && a1 >= dd + 1) {
        const parts = [];
        if (a0 < dd) parts.push({ ...wl, c: horiz ? [a0, line, dd, line] : [line, a0, line, dd] });
        if (a1 > dd + 1) parts.push({ ...wl, c: horiz ? [dd + 1, line, a1, line] : [line, dd + 1, line, a1] });
        this.walls.splice(k, 1, ...parts);
      }
    }
    for (const c of [a.door, a.out]) this.put(c[0], c[1], T.door, true);
    // окна пристройки на общей стене не нужны
    for (let i = 0; i < len; i++) { const cx = horiz ? lo + i : (side === "W" ? line - 1 : line), cy = horiz ? (side === "N" ? line - 1 : line) : lo + i; this.windows.delete(cy * this.N + cx); }
    return a;
  }
  templeWings(b) {
    this._noWings = true;
    try {
      const horiz = b.face === "N" || b.face === "S", back = { S: "N", N: "S", E: "W", W: "E" }[b.face];
      const L = horiz ? b.h : b.w, S = horiz ? b.w : b.h; // L — вдоль оси от двери к алтарю
      const len = Math.max(4, Math.min(6, L - 5)), depth = S >= 10 ? 4 : 3;
      const farOff = b.face === "S" || b.face === "E" ? 2 : L - 2 - len; // у дальнего (алтарного) конца
      for (const side of horiz ? ["W", "E"] : ["N", "S"]) { const a = this.annex(b, side, farOff, len, depth, "temple"); if (a) a.side = side; }
      const al = Math.max(4, Math.min(S - 4, 6)), a = this.annex(b, back, (S - al) >> 1, al, 3, "temple"); if (a) a.side = back;
    } finally { this._noWings = false; }
  }
  // Пристройки по размеру дома: хижина — навес-сарай, дом — пристройка (Г), большой дом — одно-два крыла (Г, Т, П)
  wings(b) {
    const r = seeded(b.x, b.y, this.seed + 4848), area = b.w * b.h, back = { S: "N", N: "S", E: "W", W: "E" }[b.face];
    const sides = [back, ...(b.face === "N" || b.face === "S" ? ["W", "E"] : ["N", "S"])];
    const want = b.manor ? 3 : area >= 70 ? (r() < 0.45 ? 2 : 1) : area >= 40 ? (r() < 0.6 ? 1 : 0) : (r() < 0.35 ? 1 : 0);
    this._noWings = true;
    try {
      let made = 0;
      for (let t = 0; t < 8 && made < want; t++) {
        const side = b.manor ? sides[made % 3] : sides[(r() * sides.length) | 0], sl = side === "N" || side === "S" ? b.w : b.h;
        if ((b.ann ?? []).some(k => this.blds[k]?.side === side)) continue;
        const small = area < 40;
        const len = Math.min(sl - 2, small ? 4 + (r() * 2 | 0) : b.manor ? sl - 2 : 4 + (r() * Math.max(1, sl - 5) | 0));
        const depth = small ? 3 : b.manor ? 6 + (r() * 3 | 0) : 4 + (r() * 3 | 0);
        const off = b.manor ? 1 : 1 + (r() * Math.max(1, sl - 1 - len) | 0);
        const a = this.annex(b, side, off, len, depth);
        if (a) { a.side = side; made++; }
      }
    } finally { this._noWings = false; }
  }
  // Окна: отрезки стены, через которые нельзя пройти, но видно и проходит свет. В углах, у двери и у перегородок их нет.
  windows_(b) {
    const { x, y, w, h, door, face } = b;
    const cuts = { v: [], h: [] }; // где перегородки подходят к наружным стенам
    for (const part of b.parts ?? []) for (const wl of part) {
      if (wl.c[0] === wl.c[2]) cuts.v.push(wl.c[0]); else cuts.h.push(wl.c[1]);
    }
    const sides = [ // [линия стены, начало стороны, длина, горизонтальная ли, номер клетки двери или -9, перегородки]
      ["N", y, x, w, true], ["S", y + h, x, w, true], ["W", x, y, h, false], ["E", x + w, y, h, false]
    ];
    for (const [side, line, start, len, horiz] of sides) {
      for (let i = 2; i <= len - 3; i += 3) {
        const c = start + i; // клетка вдоль стороны
        if (side === face && Math.abs(c - (horiz ? door[0] : door[1])) < 2) continue;
        if ((horiz ? cuts.v : cuts.h).some(p => p > c - 0.4 && p < c + 1.4)) continue;
        const seg = horiz ? [c, line, c + 1, line] : [line, c, line, c + 1];
        const at = this.walls.findIndex(wl => !wl.door && !wl.window && !wl.part && (horiz
          ? wl.c[1] === line && wl.c[3] === line && wl.c[0] <= c && wl.c[2] >= c + 1
          : wl.c[0] === line && wl.c[2] === line && wl.c[1] <= c && wl.c[3] >= c + 1));
        if (at < 0) continue;
        const old = this.walls[at].c, pieces = [];
        if (horiz) { if (old[0] < c) pieces.push({ c: [old[0], line, c, line], door: 0 }); pieces.push({ c: seg, door: 0, window: true }); if (old[2] > c + 1) pieces.push({ c: [c + 1, line, old[2], line], door: 0 }); }
        else { if (old[1] < c) pieces.push({ c: [line, old[1], line, c], door: 0 }); pieces.push({ c: seg, door: 0, window: true }); if (old[3] > c + 1) pieces.push({ c: [line, c + 1, line, old[3]], door: 0 }); }
        this.walls.splice(at, 1, ...pieces);
        const tx = horiz ? c : side === "W" ? line : line - 1, ty = horiz ? (side === "N" ? line : line - 1) : c;
        this.windows.add(ty * this.N + tx);
      }
    }
  }
  // Ближайшая подходящая суша к точке (спираль)
  nearestLand(x, y, test = t => NATURAL.has(t) && t !== T.stream, max = 200) {
    for (let r = 0; r < max; r++) {
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        if (test(this.at(x + i, y + j))) return [x + i, y + j];
      }
    }
    return [x, y];
  }
  nearWater(x, y, r = 8) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]])
      for (const k of [r >> 1, r]) if (WATERISH.has(this.at(x + dx * k, y + dy * k))) return true;
    return false;
  }
}

// 0.48 (fx ≥ 5): размеры жилья — хижина, дом, большой дом, усадьба (старые карты — прежние размеры)
export function houseDims(m, rand, w, h) {
  if (!(m.fx >= 5)) return { w, h };
  const r = rand(), rich = (m.wealth ?? 4) / 7;
  if (r < 0.24 - rich * 0.1) return { w: between(rand, 6, 7), h: 5 };                       // хижина
  if (r < 0.74) return { w, h };                                                             // дом
  if (r < 0.95 - rich * 0.04) return { w: between(rand, 11, 13), h: between(rand, 8, 9) };  // большой дом
  return { w: between(rand, 14, 16), h: between(rand, 9, 10), manor: true };                // усадьба
}

// Улица (прямая или с изгибом)
function makeStreet(m, axis, w, wobble, seed) {
  const N = m.N, off = new Int16Array(N);
  for (let i = 0; i < N; i++) off[i] = wobble ? Math.round((valueNoise(i * 0.022, seed) - 0.5) * wobble) : 0;
  return { axis, w, off, mid: N >> 1 };
}
function valueNoise(x, s) { // 1D шум
  const i = Math.floor(x), f = x - i, a = hash1(i, s), b = hash1(i + 1, s), t = f * f * (3 - 2 * f);
  return a + (b - a) * t;
}
function hash1(i, s) { let h = Math.imul(i, 374761393) ^ Math.imul(s, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const street = {
  at(st, s) { return st.axis === "x" ? [s, st.mid + st.off[Math.max(0, Math.min(st.off.length - 1, s))]] : [st.mid + st.off[Math.max(0, Math.min(st.off.length - 1, s))], s]; },
  draw(m, st, from = 0, to = m.N - 1, t = T.road) { for (let s = from; s <= to; s++) { const [x, y] = street.at(st, s); m.brush(x, y, st.w, t); } }
};

// Участок поля с забором и бороздами
export function farmPlot(m, x, y, w, h) {
  (m.plots ??= []).push({ x, y, w, h }); // участки нужны, чтобы поставить на них работников (spawns.js)
  m.fill(x, y, w, h, T.fence);
  const gap = x + 2 + ((w - 4) >> 1);
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) m.put(x + i, y + j, ((j >> 1) % 2) ? T.crop : T.field, true);
  m.put(gap, y + h - 1, T.field, true); m.put(gap + 1, y + h - 1, T.field, true); // калитка
}
const FARM_OK = new Set(["forest", "plains", "conifer", "jungle", "river"]);
const BARREN = new Set(["desert", "snow", "dead", "scorched", "volcanic", "volcano", "lavaisle"]);
function barrenTown(m) {
  if (!m.blds.length) return;
  const GREEN = new Set([T.grass, T.meadow, T.garden, T.forest, T.field, T.crop].filter(v => v !== undefined));
  const x0 = Math.max(0, Math.min(...m.blds.map(b => b.x)) - 12), y0 = Math.max(0, Math.min(...m.blds.map(b => b.y)) - 12);
  const x1 = Math.min(m.N - 1, Math.max(...m.blds.map(b => b.x + b.w)) + 12), y1 = Math.min(m.N - 1, Math.max(...m.blds.map(b => b.y + b.h)) + 12);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (GREEN.has(m.at(x, y))) m.g[y * m.N + x] = m.base;
}
function farms(m, rand, count, rMin, rMax, withBarn) {
  const mid = m.N >> 1; let done = 0, barn = false;
  for (let n = 0; n < 250 && done < count; n++) {
    const ang = rand() * Math.PI * 2, r = rMin + rand() * (rMax - rMin);
    const w = between(rand, 16, 26), h = between(rand, 11, 16);
    const x = Math.round(mid + Math.cos(ang) * r - w / 2), y = Math.round(mid + Math.sin(ang) * r - h / 2);
    if (!m.canBuild(x, y, w, h, 2)) continue;
    farmPlot(m, x, y, w, h); done++;
    if (withBarn && !barn && m.canBuild(x + w + 3, y, 9, 7, 1)) {
      barn = true; m.building(x + w + 3, y, 9, 7, { face: "W", floor: T.floor });
      m.fill(x + w + 3, y + 9, 2, 2, T.hay);
    }
  }
}

// ------------------------------------------------------------------ ГОРОД
function buildCity(m, rand) {
  const N = m.N, mid = N >> 1;
  const S = pick(rand, [20, 22, 24]), g = 5;
  let KX = 4, KY = 4;
  if (m.fx >= 6) { // 0.49: число кварталов по каждой оси — своё у каждого города и не больше, чем помещается на карте
    const kmax = Math.max(3, Math.min(5, Math.floor((mid * 0.62 - 7) / S))), lo = m.sz > 0.6 ? Math.min(kmax, 4) : 3;
    KX = between(rand, lo, kmax); KY = between(rand, 3, kmax);
  }
  const WX = KX * S + 7, WY = KY * S + 7, ax = mid - WX, bx = mid + WX, ay = mid - WY, by = mid + WY, W = Math.max(WX, WY), a = Math.min(ax, ay), b = Math.max(bx, by);
  m.W = W; m.gateGap = g;

  // загородные дороги от ворот до края карты
  const ex = makeStreet(m, "x", 4, 16, m.seed + 11), ey = makeStreet(m, "y", 4, 16, m.seed + 12);
  for (const st of [ex, ey]) { const Ws = st === ex ? WX : WY; for (let i = 0; i < N; i++) st.off[i] = Math.round(st.off[i] * Math.max(0, Math.min(1, (Math.abs(i - mid) - Ws) / 40))); }
  for (const st of [ex, ey]) { const [p0, p1] = st === ex ? [ax, bx] : [ay, by]; street.draw(m, st, 0, p0 - 1); street.draw(m, st, p1 + 1, N - 1); }

  // линии улиц внутри стен: главные оси, обычные переулки и кольцевая (LX — вертикальные, LY — горизонтальные)
  const LX = [], LY = [];
  for (let k = -KX; k <= KX; k++) LX.push({ p: mid + k * S, w: k === 0 ? 6 : 3 });
  for (let k = -KY; k <= KY; k++) LY.push({ p: mid + k * S, w: k === 0 ? 6 : 3 });
  const lines = LX;
  for (let i = 0; i < Math.max(LX.length, LY.length); i++) {
    const lx = LX[i], ly = LY[i];
    for (let t = a + 1; t < b; t++) { if (lx && t > ay && t < by) m.brush(lx.p, t, lx.w); if (ly && t > ax && t < bx) m.brush(t, ly.p, ly.w); }
  }
  // площадь в центре
  const P = S - 3;
  m.fill(mid - P, mid - P, 2 * P, 2 * P, T.plaza, true);
  m.fill(mid - 2, mid - 2, 4, 4, T.well, true); m.fill(mid - 1, mid - 1, 2, 2, T.water, true);
  for (let i = -P + 4; i < P - 5; i += 6) { // рыночные палатки по краю площади
    if (Math.abs(i) < 6) continue;
    for (const [px, py] of [[mid + i, mid - P + 3], [mid + i, mid + P - 6], [mid - P + 3, mid + i], [mid + P - 6, mid + i]]) {
      m.fill(px, py, 3, 3, T.stall, true);
      m.npc.push({ role: "folk", job: "merchant", x: px + 1, y: py + (py < mid ? 4 : -2) });
    }
  }
  m.places.market = [mid, mid];

  // кварталы
  const xs = LX.map(l => l.p), ys = LY.map(l => l.p), blocks = [];
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const hwX = k => (LX[k].w >> 1) + 1, hwY = k => (LY[k].w >> 1) + 1;
    const x0 = xs[i] + hwX(i) + 1, x1 = xs[i + 1] - hwX(i + 1) - 1, y0 = ys[j] + hwY(j) + 1, y1 = ys[j + 1] - hwY(j + 1) - 1;
    const cx = (x0 + x1) / 2 - mid, cy = (y0 + y1) / 2 - mid;
    blocks.push({ i, j, x0, y0, x1, y1, cx, cy, d: Math.hypot(cx, cy), kind: "houses" });
  }
  const free = blocks.filter(bl => Math.abs(bl.cx) > P || Math.abs(bl.cy) > P);
  const inner = free.filter(bl => bl.d < S * 2.3).sort((p, q) => p.d - q.d);
  const takeBlock = list => { const bl = list.find(q => q.kind === "houses"); return bl; };

  // особые здания рядом с площадью
  const special = (bl, kind, w, h, opts) => {
    if (!bl) return null;
    bl.kind = kind;
    const x = Math.round((bl.x0 + bl.x1) / 2 - w / 2), y = Math.round((bl.y0 + bl.y1) / 2 - h / 2);
    const face = Math.abs(bl.cx) > Math.abs(bl.cy) ? (bl.cx > 0 ? "W" : "E") : (bl.cy > 0 ? "N" : "S");
    // сначала расчищаем площадку: здание ставится поверх травы/деревьев
    if (!m.canBuild(x, y, w, h, 0)) return null;
    const bd = m.building(x, y, w, h, { face, ...opts, role: kind });
    m.places[kind] = [x + (w >> 1), y + (h >> 1)];
    return bd;
  };
  const temple = special(takeBlock(inner), "temple", 12, 15, { floor: T.floor2 });
  if (temple) { m.fill(temple.x + 3, temple.y + 3, 6, 1, T.altar, true); m.npc.push({ role: "priest", job: "priest", x: temple.x + 6, y: temple.y + 6 }); m.npc.push({ role: "priest", job: "priest", x: temple.out[0], y: temple.out[1] + (temple.face === "S" ? 1 : -1) }); }
  const tavern = special(takeBlock(inner), "tavern", 12, 9, {});
  if (tavern) { m.npc.push({ role: "folk", job: "tavern", x: tavern.x + 4, y: tavern.y + 4 }, { role: "folk", job: "cook", x: tavern.x + 7, y: tavern.y + 5 }); }
  const forge = special(takeBlock(free.sort((p, q) => p.d - q.d).slice(4)), "forge", 9, 8, {});
  if (forge) { m.fill(forge.x + 2, forge.y + 2, 2, 2, T.fire, true); m.npc.push({ role: "folk", job: "smith", x: forge.out[0], y: forge.out[1] }); }
  const north = free.filter(bl => bl.j <= 1 && (bl.i === KX - 1 || bl.i === KX));
  const barracks = special(takeBlock(north), "barracks", 15, 8, { floor: T.floor2 });
  if (barracks) for (let n = 0; n < 3; n++) m.npc.push({ role: "guard", x: barracks.x + 3 + n * 5, y: barracks.y + 3 });

  // замок в одном из углов
  const corner = pick(rand, [[0, 0], [1, 0], [0, 1], [1, 1]]), cxs = corner[0] ? 1 : -1, cys = corner[1] ? 1 : -1;
  const kw = 34, kh = 28;
  const kx = cxs < 0 ? ax + 10 : bx - 10 - kw, ky = cys < 0 ? ay + 10 : by - 10 - kh;
  for (const bl of blocks) if (bl.x1 > kx - 3 && bl.x0 < kx + kw + 3 && bl.y1 > ky - 3 && bl.y0 < ky + kh + 3) bl.kind = "keep";
  m.fill(kx, ky, kw, kh, T.cwall, true); m.fill(kx + 2, ky + 2, kw - 4, kh - 4, T.floor2, true);
  const gx = kx + (kw >> 1) - 2, gy = cys < 0 ? ky + kh - 2 : ky; // ворота замка смотрят к центру города
  m.fill(gx, gy, 4, 2, T.floor2, true);
  m.fill(kx - 2, ky - 2, 6, 6, T.cwall, true); m.fill(kx + kw - 4, ky - 2, 6, 6, T.cwall, true);
  m.fill(kx - 2, ky + kh - 4, 6, 6, T.cwall, true); m.fill(kx + kw - 4, ky + kh - 4, 6, 6, T.cwall, true);
  const edge = (x1, y1, x2, y2, gapA, gapB) => {
    if (gapA === undefined) { m.wall(x1, y1, x2, y2); return; }
    if (y1 === y2) { m.wall(x1, y1, gapA, y1); m.wall(gapB, y1, x2, y1); } else { m.wall(x1, y1, x1, gapA); m.wall(x1, gapB, x1, y2); }
  };
  edge(kx, ky, kx + kw, ky, cys > 0 ? gx : undefined, gx + 4);
  edge(kx, ky + kh, kx + kw, ky + kh, cys < 0 ? gx : undefined, gx + 4);
  edge(kx, ky, kx, ky + kh); edge(kx + kw, ky, kx + kw, ky + kh);
  const hall = m.v5 ? castle(m, kx + 17, ky + 14, { rand, wealth: m.wealth }) : m.building(kx + 9, ky + 7, 16, 11, { face: cys < 0 ? "S" : "N", floor: T.floor2, role: "keep" });
  m.places.keep = [kx + (kw >> 1), ky + (kh >> 1)];
  m.npc.push({ role: "noble", job: "ruler", x: hall.x + 4, y: hall.y + 4 }, { role: "noble", job: "noble", x: hall.x + 10, y: hall.y + 5 });
  m.npc.push({ role: "guard", x: gx, y: cys < 0 ? gy + 3 : gy - 2 }, { role: "guard", x: gx + 3, y: cys < 0 ? gy + 3 : gy - 2 });

  // жилые кварталы
  const parks = new Set();
  for (const bl of blocks) if (bl.kind === "houses" && rand() < 0.1 && bl.d > S) { bl.kind = "park"; parks.add(bl); }
  for (const bl of blocks) {
    if (bl.kind === "park") { fillArea(m, bl, rand, [T.meadow, T.grass, T.garden]); continue; }
    if (bl.kind !== "houses") continue;
    houseRing(m, bl, rand);
    fillArea(m, bl, rand, [T.garden, T.garden, T.grass]);
  }

  // стена с воротами и башнями
  for (const [x1, y1, x2, y2] of [[ax, ay, bx, ay], [ax, by, bx, by], [ax, ay, ax, by], [bx, ay, bx, by]]) {
    const flat = y1 === y2;
    for (const [s, e] of flat ? [[ax, mid - g], [mid + g, bx]] : [[ay, mid - g], [mid + g, by]]) {
      const c = flat ? [s, y1, e, y1] : [x1, s, x1, e];
      m.wall(...c);
      const t = T.cwall;
      if (flat) m.fill(c[0] - 1, c[1] - 1, c[2] - c[0] + 2, 2, t, true); else m.fill(c[0] - 1, c[1] - 1, 2, c[3] - c[1] + 2, t, true);
    }
    const gxx = flat ? mid : x1, gyy = flat ? y1 : mid;
    m.gates.push([gxx - 3, gyy], [gxx + 3, gyy]);
    const out = flat ? [0, y1 < mid ? -1 : 1] : [x1 < mid ? -1 : 1, 0]; // большие ворота между башнями
    (m.gatehouses ??= []).push({ c: [gxx, gyy], ux: out[0], uy: out[1], l: [gxx, gyy], r: [gxx, gyy], half: g + 2 });
    for (const sgn of [-1, 1]) { // башни у ворот
      const tx = flat ? gxx + sgn * (g + 2) : gxx, ty = flat ? gyy : gyy + sgn * (g + 2);
      m.fill(tx - 3, ty - 3, 6, 6, T.cwall, true);
    }
  }
  for (const [x, y] of [[ax, ay], [bx, ay], [ax, by], [bx, by]]) m.fill(x - 4, y - 4, 8, 8, T.cwall, true);
  for (const [x, y] of m.gates) { m.npc.push({ role: "guard", x, y: y + (y < mid ? 3 : -2) }); }

  // поля и усадьбы за стенами
  if (m.fx >= 6) farms(m, rand, Math.max(3, Math.round(9 * m.N / 500)), W + 14, Math.min(W + 85, Math.round(mid * 1.35)), true);
  else farms(m, rand, 9, W + 14, W + 85, true);
  // горожане на улицах
  for (let n = 0; n < 24; n++) {
    if (m.fx >= 6) {
      const vert = rand() < 0.5, l = pick(rand, vert ? LX : LY), t = vert ? ay + 4 + Math.floor(rand() * (2 * WY - 8)) : ax + 4 + Math.floor(rand() * (2 * WX - 8));
      const [x, y] = vert ? [l.p, t] : [t, l.p];
      if (m.at(x, y) === T.road || m.at(x, y) === T.plaza) m.npc.push({ role: "folk", x, y });
      continue;
    }
    const l = pick(rand, lines), t = a + 4 + Math.floor(rand() * (2 * W - 8));
    const [x, y] = rand() < 0.5 ? [l.p, t] : [t, l.p];
    if (m.at(x, y) === T.road || m.at(x, y) === T.plaza) m.npc.push({ role: "folk", x, y });
  }
  m.start = m.nearestLand(mid, by + 9);
  m.cityBounds = [a, b]; m.cityRect = [ax, ay, bx, by];
}

// Дома по периметру квартала лицом к улице
function houseRing(m, bl, rand) {
  const tryHouse = (side, s) => {
    const w = between(rand, 8, 11), depth = between(rand, 6, 8);
    let x, y, ww, hh;
    if (side === "N") { x = s; y = bl.y0; ww = w; hh = depth; }
    else if (side === "S") { x = s; y = bl.y1 - depth + 1; ww = w; hh = depth; }
    else if (side === "W") { x = bl.x0; y = s; ww = depth; hh = w; }
    else { x = bl.x1 - depth + 1; y = s; ww = depth; hh = w; }
    if (!m.canBuild(x, y, ww, hh, 0)) return 2;
    const hb = m.building(x, y, ww, hh, { face: side, role: "house" });
    m.npc.push({ role: "folk", x: hb.out[0], y: hb.out[1] });
    return w + between(rand, 1, 2);
  };
  for (const side of ["N", "S"]) for (let s = bl.x0 + between(rand, 0, 2); s < bl.x1 - 4;) s += tryHouse(side, s);
  for (const side of ["W", "E"]) for (let s = bl.y0 + 8; s < bl.y1 - 12;) s += tryHouse(side, s);
}
// Свободные клетки квартала: огороды, трава, цветы
function fillArea(m, bl, rand, types) {
  const t = pick(rand, types);
  for (let y = bl.y0; y <= bl.y1; y++) for (let x = bl.x0; x <= bl.x1; x++)
    if (m.free(x, y) && BUILDABLE.has(m.at(x, y))) m.put(x, y, t === T.garden && rand() < 0.15 ? T.grass : t);
}

// ------------------------------------------------------------------ ДЕРЕВНЯ
function buildVillage(m, rand) {
  const N = m.N, mid = N >> 1, axisMain = rand() < 0.5 ? "x" : "y";
  const main = makeStreet(m, axisMain, 4, 18, m.seed + 21);
  const F = villageF(m), fs = v => Math.round(v * F);
  const crossAt = mid + between(rand, -fs(26), fs(26));
  const cross = makeStreet(m, axisMain === "x" ? "y" : "x", 3, 8, m.seed + 22);
  cross.mid = crossAt;
  street.draw(m, main, 0, N - 1);
  street.draw(m, cross, mid - fs(75), mid + fs(75));
  const [cx, cy] = street.at(main, crossAt);
  // деревенская площадь с колодцем (дороги не затираем)
  for (let j = -6; j < 6; j++) for (let i = -8; i < 8; i++) {
    const t = m.at(cx + i, cy + j);
    if (BUILDABLE.has(t)) m.put(cx + i, cy + j, T.meadow, true);
  }
  m.fill(cx - 1, cy - 1, 3, 3, T.well, true); m.put(cx, cy, T.water, true);
  m.places.well = [cx, cy];
  m.start = m.nearestLand(cx, cy + 8, t => t === T.road || t === T.meadow, 40);

  const along = (st, side, s, w, depth) => {
    const [px, py] = street.at(st, s), half = (st.w >> 1) + 1, gap = between(rand, 1, 3);
    if (st.axis === "x") return side < 0 ? { x: s, y: py - half - gap - depth, w, h: depth, face: "S" } : { x: s, y: py + half + gap, w, h: depth, face: "N" };
    return side < 0 ? { x: px - half - gap - depth, y: s, w: depth, h: w, face: "E" } : { x: px + half + gap, y: s, w: depth, h: w, face: "W" };
  };
  const place = (st, side, s, w, depth, extra = {}) => {
    const r = along(st, side, s, w, depth);
    if (!m.canBuild(r.x, r.y, r.w, r.h, 1)) return null;
    return m.building(r.x, r.y, r.w, r.h, { face: r.face, ...extra });
  };
  // трактир и часовня у площади
  const spots = [[main, -1, crossAt + 12], [main, 1, crossAt - 22], [main, -1, crossAt - 24], [main, 1, crossAt + 12]];
  let inn = null, chapel = null;
  for (const [st, side, s] of spots) {
    if (!inn) { const tw = 11, td = 8; inn = place(st, side, s, tw, td, { role: "tavern" }); if (inn) { m.places.tavern = [inn.x + 5, inn.y + 4]; m.npc.push({ role: "folk", job: "tavern", x: inn.x + 4, y: inn.y + 4 }, { role: "folk", job: "cook", x: inn.x + 7, y: inn.y + 4 }); continue; } }
    if (!chapel) { chapel = place(st, side, s, 7, 6, { role: "temple", floor: T.floor2 }); if (chapel) { m.places.temple = [chapel.x + 3, chapel.y + 3]; m.npc.push({ role: "priest", job: rand() < 0.5 ? "volkhv" : "priest", x: chapel.x + 3, y: chapel.y + 3 }); } }
  }
  greens(m, cx, cy, Math.min(16, fs(16)), fs(60), "village"); // 0.48
  // дома вдоль главной улицы и переулка
  const target = m.fx >= 6 ? Math.max(6, Math.round(between(rand, 15, 22) * F * F)) : between(rand, 15, 22);
  const reach = m.fx >= 6 ? fs(150) : N; // 0.49: деревня тянется вдоль дороги не дальше своего размаха
  for (const st of [main, cross]) for (const side of [-1, 1]) {
    for (let s = st === cross ? mid - fs(70) : Math.max(6, mid - reach); s < (st === cross ? mid + fs(70) : Math.min(N - 14, mid + reach));) {
      let w = between(rand, 8, 11), depth = between(rand, 6, 7), manor = false;
      if (m.fx >= 5) ({ w, h: depth, manor = false } = houseDims(m, rand, w, depth));
      if (m.houses < target + 2 && rand() > 0.15) {
        const hb = place(st, side, s, w, depth, { role: "house", manor });
        if (hb) { m.npc.push({ role: "folk", x: hb.out[0], y: hb.out[1] }); if (rand() < 0.5) fillGarden(m, hb, rand); }
      }
      s += w + between(rand, 1, 4);
    }
  }
  // мельница у воды
  for (let r = 10; r < 100 && !m.places.mill; r += 2) {
    for (let k = 0; k < 8 && !m.places.mill; k++) {
      const ang = k * Math.PI / 4 + r * 0.37, wx = Math.round(cx + Math.cos(ang) * r), wy = Math.round(cy + Math.sin(ang) * r);
      const t = m.at(wx, wy);
      if (t !== T.river && t !== T.stream) continue;
      for (const [x, y, face] of [[wx + 3, wy - 3, "W"], [wx - 11, wy - 3, "E"], [wx - 4, wy + 3, "N"], [wx - 4, wy - 10, "S"]]) {
        if (!m.canBuild(x, y, 8, 7, 1)) continue;
        const mill = m.building(x, y, 8, 7, { face, role: "mill" });
        m.places.mill = [x + 4, y + 3]; m.npc.push({ role: "folk", job: "miller", x: mill.out[0], y: mill.out[1] });
        break;
      }
    }
  }
  if (m.fx >= 6) farms(m, rand, Math.max(2, Math.round(between(rand, 4, 7) * F)), fs(60), Math.min(fs(130), Math.round(mid * 0.95)), true);
  else farms(m, rand, between(rand, 4, 7), 60, 130, true);
  // жители на улицах
  for (let n = 0; n < 8; n++) { const s = m.fx >= 6 ? between(rand, Math.max(10, mid - reach), Math.min(N - 10, mid + reach)) : between(rand, 30, N - 30); const [x, y] = street.at(main, s); m.npc.push({ role: "folk", x, y }); }
  m.npc.push({ role: "guard", job: "guard", x: cx + 4, y: cy + 4 }, { role: "folk", job: "elder", x: cx + 2, y: cy + 3 });
}
function fillGarden(m, hb, rand) { // огородик за домом
  const back = { S: [0, -1], N: [0, 1], E: [-1, 0], W: [1, 0] }[hb.face];
  const gw = hb.face === "N" || hb.face === "S" ? hb.w : 3, gh = hb.face === "N" || hb.face === "S" ? 3 : hb.h;
  const gx = back[0] > 0 ? hb.x + hb.w + 1 : back[0] < 0 ? hb.x - 1 - gw : hb.x;
  const gy = back[1] > 0 ? hb.y + hb.h + 1 : back[1] < 0 ? hb.y - 1 - gh : hb.y;
  if (m.canBuild(gx, gy, gw, gh, 0)) m.fill(gx, gy, gw, gh, T.garden, true);
}

// ------------------------------------------------------------------ ДИКИЕ СТРУКТУРЫ
function wildStructures(m, rand) {
  const N = m.N, count = rand() < 0.35 ? 0 : rand() < 0.6 ? 1 : 2;
  const kinds = ["hut", "tower", "camp", "stones", "shrine"];
  m.wild = [];
  for (let n = 0; n < count; n++) {
    const kind = pick(rand, kinds);
    for (let tries = 0; tries < 60; tries++) {
      const x = between(rand, 60, N - 80), y = between(rand, 60, N - 80);
      if (!m.canBuild(x, y, 14, 14, 3)) continue;
      const cx = x + 7, cy = y + 7;
      if (kind === "hut") {
        const hb = m.building(cx - 3, cy - 2, 7, 5, { face: pick(rand, ["N", "S", "E", "W"]), role: "hut" });
        m.fill(cx + 5, cy, 1, 1, T.fire, true); m.npc.push({ role: "folk", x: hb.out[0], y: hb.out[1] });
      } else if (kind === "tower") {
        m.fill(cx - 4, cy - 4, 9, 9, T.ruin, true); m.fill(cx - 2, cy - 2, 5, 5, T.floor2, true);
        for (const [i, j] of [[0, -4], [4, 0], [-2, 4], [-4, 1], [1, 4]]) m.put(cx + i, cy + j, T.floor2, true); // проломы
        m.put(cx - 4, cy - 4, T.stone, true); m.put(cx + 4, cy + 4, T.stone, true);
      } else if (kind === "camp") {
        m.fill(cx, cy, 1, 1, T.fire, true);
        for (const [i, j] of [[-4, -3], [3, -3], [-1, 3]]) m.fill(cx + i, cy + j, 3, 2, T.tent, true);
      } else if (kind === "stones") {
        for (let k = 0; k < 8; k++) { const ang = k * Math.PI / 4; m.fill(Math.round(cx + Math.cos(ang) * 5), Math.round(cy + Math.sin(ang) * 5), 1, 2, T.ruin, true); }
        m.fill(cx - 1, cy - 1, 3, 3, T.altar, true);
      } else {
        m.fill(cx - 3, cy - 3, 7, 7, T.floor2, true); m.fill(cx - 1, cy - 1, 3, 2, T.altar, true);
        for (const [i, j] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) m.put(cx + i, cy + j, T.ruin, true);
      }
      m.wild.push({ kind, x: cx, y: cy });
      break;
    }
  }
}

function dungeonEntrance(m) {
  const mid = m.N >> 1;
  m.fill(mid - 6, mid - 6, 12, 12, T.stone, true);
  m.fill(mid - 4, mid - 4, 8, 8, T.ruin, true);
  m.fill(mid - 2, mid - 2, 4, 4, T.pit, true);
  for (const [i, j] of [[-6, -6], [5, -6], [-6, 5], [5, 5]]) m.fill(mid + i, mid + j, 1, 1, T.ruin, true);
}

// ------------------------------------------------------------------ ГЛАВНАЯ ФУНКЦИЯ
export function buildLocal({ seed, col, row, wx, wy, kind, N = CELLS, layout = 1, ruined = false, blight = 0, dead = false, haunt = false, feyLevel = 0, fey = false, mix = null, windows = false,
  hex = null, wealth = 4, deco = "normal", ports = true, struct = "normal", siege = true, fx = 0, mega = false }) {
  const m = new LocalMap(N);
  const v5 = layout >= 5 && !!hex;
  m.fx = v5 ? fx : 0; // 0.42: исправления генерации — только для карт, созданных после обновления (старые сцены не меняются)
  m.winOn = windows;
  m.seed = seed; m.kind = kind; m.layout = layout;
  m.mega = v5 && kind === "city" && !!mega; // 0.44: мегаполис почти на всю карту
  if (v5) {
    m.v5 = true; m.wealth = wealth; m.deco = deco; m.hex = hex = { ...hex, band: BAND[hex.blend] ?? hex.band ?? 0.12 };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) / N - 0.5, dy = (y + 0.5) / N - 0.5;
      m.g[y * N + x] = T[localType5(wx + dx, wy + dy, seed, blight, feyLevel, mix, hex, dx, dy, m.fx)];
    }
  } else for (let y = 0; y < N; y++) for (let x = 0; x < N; x++)
    m.g[y * N + x] = T[localType(wx + (x + 0.5) / N - 0.5, wy + (y + 0.5) / N - 0.5, seed, blight, feyLevel, mix)];
  const rand = seeded(col, row, seed + 3);
  const mid = N >> 1;
  // Холодный биом: вокруг поселения лежит снег, а не трава (его ставят вместо травы при расчистке места под город)
  let snowy = 0, total = 0;
  const S1 = N / CELLS, sc = v => Math.round(v * S1); // 0.49: доля от карты 500×500 (на ней всё как прежде)
  for (let y = mid - sc(120); y < mid + sc(120); y += 8) for (let x = mid - sc(120); x < mid + sc(120); x += 8) { total++; if (m.at(x, y) === T.snow) snowy++; }
  m.base = snowy > total * 0.5 ? T.snow : T.grass;
  const own = v5 ? groupOf5(hex.own) : null;
  m.own = own;
  const b2 = v5 && !!mix?.b2; // новые биомы, горные ярусы, тропы (гексы, созданные начиная с 0.41)
  const ctx6 = b2 ? { own, hex, wx, wy, seed, kind, settled: kind === "city" || kind === "village" } : null;
  if (v5) { // основа под постройками — по биому гекса
    m.base = own === "snow" ? T.snow : own === "desert" ? T.desert : own === "mountain" ? T.dirt : T.grass;
    if (b2) m.base = { mire: T.dirt, scorched: T.dirt, volcanic: T.cinder, volcano: T.cinder, lavaisle: T.cinder }[own] ?? m.base;
    if (m.base === T.desert) m.underT = T.desert; else if (m.base === T.dirt) m.underT = T.dirt; else if (m.base === T.cinder) m.underT = T.cinder;
  }
  if (b2) terrain6(m, seeded(col, row, seed + 71), ctx6);
  m.snowy = m.base === T.snow;
  if (dead) { m.base = T.ash; m.snowy = false; m.dead = true; m.underT = undefined; }
  else if (fey) { m.base = T.feygrass; m.snowy = false; m.fey = true; m.underT = undefined; }
  if (m.fx >= 6 && (kind === "city" || kind === "village")) m.sz = seeded(col, row, seed + 6100)(); // 0.49: величина поселения (0 — маленькое, 1 — большое)
  if (layout >= 4 && (kind === "city" || kind === "village")) { // пруды в черте поселения осушаем, иначе дороги упираются в воду
    const R = v5 && waterSide(hex) >= 0 ? 0 : sc(m.mega ? 240 : 130); // у моря воду не трогаем: там гавань
    if (m.fx) drainPonds(m, mid, R); // без прямых срезов: озеро, большей частью лежащее в черте, осушается целиком, край — неровным кругом
    else for (let y = mid - R; y < mid + R; y++) for (let x = mid - R; x < mid + R; x++) if (m.at(x, y) === T.water) m.put(x, y, m.base);
    const R2 = sc(m.mega ? 235 : 110);
    if (b2) for (let y = mid - R2; y < mid + R2; y++) for (let x = mid - R2; x < mid + R2; x++) { const t = m.at(x, y); if (t === T.swampwater || t === T.bloodwater || t === T.lava) m.put(x, y, m.base); }
  }
  // река на гексе (для выбора стиля деревни и достатка)
  let riverCells = 0;
  for (let i = 0; i < N * N; i += 7) if (m.g[i] === T.river) riverCells++;
  const coast = v5 ? waterSide(hex) : -1;
  // поля: в снегах и мёртвых землях не сеют, в пустыне — только у воды
  const canFarm = () => !v5 || (m.fx >= 3 ? FARM_OK.has(own) : !(own === "snow" || own === "dead" || own === "mountain" || (own === "desert" && riverCells < 40 && coast < 0))); // 0.46: поля только в лесах, на лугах и равнинах
  const fieldsOf = (fn) => { if (canFarm()) fn(); };
  if (kind === "city") {
    let styles = layout > 2 ? ["radial", "rock", "harbor", "grid", "daboha", "volcano"] : ["radial", "rock", "harbor", "grid"];
    let style;
    if (v5) { // стиль по географии: гавань только у моря или большого озера, оазис-каналы — в пустыне
      styles = styles.filter(st => st !== "harbor" && (own === "desert" || st !== "daboha") && (own === "mountain" || own === "dead" || st !== "volcano"));
      if (own === "mountain") styles.push("rock", "rock");
      if (own === "desert") styles.push("daboha");
      style = ports && coast >= 0 && rand() < 0.85 ? "harbor" : pick(rand, styles);
      if (m.fx >= 2 && own === "mountain" && style !== "harbor") style = "rock"; // 0.45: горный город — на скалах
      if (style === "harbor") m.harborDir = dirAngle(coast);
    } else style = layout > 1 ? pick(rand, m.snowy ? styles.filter(s => s !== "daboha") : styles) : "grid"; // песчаный оазис среди снегов не строим
    if (m.mega && !["radial", "rock", "harbor"].includes(style)) style = own === "mountain" ? "rock" : "radial"; // мегаполис — только круглые города
    if (m.fx >= 6 && N < 250 && !["radial", "rock", "harbor"].includes(style)) style = own === "mountain" ? "rock" : "radial"; // 0.49: на маленькой карте сетка и овал не помещаются
    m.style = style;
    if (style === "grid") buildCity(m, rand);
    else { const R = (style === "daboha" || style === "volcano" ? buildOvalCity : buildShapedCity)(m, rand, style); fieldsOf(() => m.fx >= 6 ? farms(m, rand, Math.max(3, sc(9)), R + 20, Math.max(R + 40, Math.min(R + 110, Math.round(mid * 1.35))), true) : farms(m, rand, 9, R + 35, R + 110, true)); }
    if (v5 && style === "harbor") harbor(m, rand, { wealth });
    if (m.fx >= 2 && m.ships) m.ships = m.ships.filter(s => { for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) if (m.at(Math.round(s.x) + i, Math.round(s.y) + j) === T.cwall) return false; return true; }); // корабли не на стене
  }
  else if (kind === "village") {
    let style = layout > 2 ? pick(rand, ["street", "square", "river", "ring"]) : "street";
    if (v5) {
      const list = ["street", "square", "ring"];
      if (riverCells > 80) list.push("river", "river"); // своя река в деревне — только там, где реки и так текут
      style = pick(rand, list);
      if (style === "river") style = "square"; // реку не прокладываем заново: она уже есть на гексе
    }
    m.style = style;
    if (style === "street") buildVillage(m, rand);
    else { // у новых стилей деревни полей не было: добавляем отдельным генератором, чтобы остальная раскладка не менялась
      buildNewVillage(m, rand, style);
      const fr = seeded(col, row, seed + 55), F = villageF(m); fieldsOf(() => m.fx >= 6 ? farms(m, fr, Math.max(2, Math.round(between(fr, 3, 5) * Math.min(1.2, F))), Math.round(50 * F), Math.min(Math.round(120 * F), Math.round(mid * 0.95)), false) : farms(m, fr, between(fr, 3, 5), 50, 120, false));
    }
    if (v5 && ports && (coast >= 0 || riverCells > 200)) { const c = m.places.well ?? [mid, mid]; fishingDocks(m, rand, c[0], c[1]); }
  }
  else {
    if (kind === "dungeon" && !(b2 && CAVE_GROUPS.has(own))) dungeonEntrance(m); // в горах, у вулкана и в джунглях вход — пещера в склоне
    if (v5) {
      if (b2) seaLife(m, seeded(col, row, seed + 75), ctx6); // корабли по близости портов и торговых путей, обломки, место для погружения
      else if (own === "water" && hex.n.every(t => groupOf5(t) === "water")) openSea(m, rand);
      else if (own === "water") placeShipsNearCoast(m, rand);
      const base = { none: 0, rare: 0.5, normal: 1, many: 2, huge: 3 }[struct] ?? 1;
      const count = Math.round((rand() < 0.3 ? 0 : rand() < 0.6 ? 1 : 2) * base + (base > 1 ? rand() : 0));
      if (!(b2 && wild6(m, seeded(col, row, seed + 77), ctx6, count))) wildStructures5(m, rand, hex.own, count);
      if (m.fx >= 5 && own !== "water" && base > 0) wildExtras5(m, seeded(col, row, seed + 5170), { count: base, own }); // 0.48: стоянки, хутора, пещеры
    } else wildStructures(m, rand);
  }
  if (b2 && (kind === "city" || kind === "village")) settle6(m, seeded(col, row, seed + 73), ctx6); // сгоревшие дома, дома на сваях
  if (b2) cliffWalls(m); // отвесные уступы — стены; там, где прошла тропа, — проход со ступенями
  const settled = kind === "city" || kind === "village";
  if (dead && settled) deaden(m, seed);
  else if (ruined) ruin(m, seed);
  if (dead && !settled) deadWilds(m, seed);
  if (fey && !ruined) { if (settled) feyTouch(m, seed); else feyWilds(m, seed); }
  if (v5 && !dead) connectDoors(m); // каждая дорога и тропинка ведёт ко входу, а не в стену
  if (v5 && siege && kind === "city" && !ruined && !dead) siegeEngines(m, seeded(col, row, seed + 61));
  if (m.fx) straightenBridges(m); // дорога вдоль реки — по берегу, а не длинным мостом по воде
  if (m.fx >= 5 && settled && !ruined && !dead) { // 0.48: рынки с навесами, придорожный торжок
    const r5 = seeded(col, row, seed + 5150);
    if (kind === "city") markets5(m, r5);
    if (kind === "city" || r5() < 0.5) roadsideMarket(m, r5, mid, mid, kind === "city" ? Math.min(mid - (m.fx >= 6 && N < 500 ? 8 : 45), m.cityBounds ? (m.cityBounds[1] - mid) + 18 : 150) : Math.round(62 * villageF(m)));
  }
  if (m.fx >= 5) hedgeWalls(m); // живая изгородь — непроходима и непрозрачна
  if (!m.start) m.start = m.nearestLand(mid, kind === "dungeon" ? mid + 8 : mid);
  if (settled && m.fx >= 3 && BARREN.has(own)) barrenTown(m); // 0.46: в пустыне, снегах, у вулканов в городе нет травы, садов и полей
  if (settled && !ruined && !dead) crowd(m, seed); // жители у домов, на рынке и на полях
  // сводка по местности для журналов и животных
  const counts = new Array(128).fill(0);
  for (let i = 0; i < N * N; i++) counts[m.g[i]]++;
  m.counts = counts;
  const natural = { forest: counts[T.forest] + counts[T.meadow] * 0.3, desert: counts[T.desert], mountain: counts[T.stone], snow: counts[T.snow] + counts[T.stone] * 0.2, plains: counts[T.grass] + counts[T.dirt] + counts[T.meadow] * 0.7 };
  natural.fey = counts[T.feygrass] + counts[T.feywood];
  natural.dead = counts[T.ash] + counts[T.deadwood];
  if (b2) { natural.forest += counts[T.conifer] + counts[T.jungle]; natural.plains += counts[T.scorched] + counts[T.mud] * 0.5; natural.mountain += counts[T.basalt] + counts[T.cinder]; }
  m.biome = Object.entries(natural).sort((p, q) => q[1] - p[1])[0][0];
  if (counts[T.water] > N * N * 0.3) m.biome = "lake";
  m.hasRiver = counts[T.river] > 600; m.hasStream = counts[T.stream] > 150;
  if (v5) { m.biome5 = own; m.coastal = coast >= 0; if (own === "water") m.biome = "lake"; }
  if (b2 && (own === "swamp" || own === "mire")) m.biome = "wetland";
  // бродячая нежить там, где земля ещё не мертва (окраины, глушь, руины)
  if (fey) feyFolk(m, seed, settled);
  if (haunt && !dead && !fey) wanderers(m, seed, settled, ruined);
  return m;
}

// Биом конкретной клетки — для выбора животных
export function cellBiome(m, x, y) {
  const t = m.at(x, y);
  if (t === T.desert) return "desert";
  if (t === T.snow) return "snow";
  if (t === T.forest) return "forest";
  if (t === T.stone) return "mountain";
  if (t === T.sand) return "wetland";
  return m.nearWater(x, y, 8) ? "wetland" : "plains";
}

// Места для диких животных (повторяемо): не одиночки, а группы. В группе до 8 мест рядом друг с другом;
// вид зверя выбирается один на всю группу, а сколько мест займут — решает вид (стая волков, стадо оленей, пара медведей; см. spawnSlots).
export function animalSlots(m, rand, groups = 7, biggest = 8) {
  const slots = [], [sx, sy] = m.start, MAX = Math.max(8, biggest);
  const ok = t => t === T.grass || t === T.forest || t === T.dirt || t === T.desert || t === T.meadow || t === T.stone || t === T.sand || t === T.snow;
  for (let n = 0, g = 0; n < Math.max(500, groups * 40) && g < groups; n++) {
    const near = g < 3; // первые группы — недалеко от места появления героев
    const x = near ? sx - 60 + Math.floor(rand() * 120) : Math.floor(rand() * m.N), y = near ? sy - 60 + Math.floor(rand() * 120) : Math.floor(rand() * m.N);
    if (!m.inb(x, y) || !ok(m.at(x, y)) || Math.hypot(x - sx, y - sy) < 25) continue;
    const biome = cellBiome(m, x, y);
    let k = 0;
    for (let t = 0; t < MAX * 5 && k < MAX; t++) {
      const px = t === 0 ? x : x + Math.round((rand() * 2 - 1) * 4), py = t === 0 ? y : y + Math.round((rand() * 2 - 1) * 4);
      if (!m.inb(px, py) || !ok(m.at(px, py)) || slots.some(q => q.x === px && q.y === py)) continue;
      slots.push({ slot: `g${g}_${k}`, group: `g${g}`, idx: k, x: px, y: py, biome }); k++;
    }
    if (k) g++;
  }
  return slots;
}

// ------------------------------------------------------------------ ПОДЗЕМЕЛЬЕ
export function buildDungeon(rand, N = 90) {
  const m = new LocalMap(N), rooms = [];
  m.g.fill(T.void);
  const dig = (x, y) => { for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) m.put(x + a, y + b, T.dfloor); };
  for (let n = 0; n < 800 && rooms.length < 24; n++) {
    const w = 5 + Math.floor(rand() * 7), h = 5 + Math.floor(rand() * 7);
    const x = 1 + Math.floor(rand() * (N - w - 2)), y = 1 + Math.floor(rand() * (N - h - 2));
    if (rooms.some(r => x <= r.x + r.w && x + w >= r.x && y <= r.y + r.h && y + h >= r.y)) continue;
    const room = { x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) };
    for (let i = x; i < x + w; i++) for (let j = y; j < y + h; j++) dig(i, j);
    const prev = rooms.at(-1);
    if (prev) {
      for (let i = Math.min(prev.cx, room.cx); i <= Math.max(prev.cx, room.cx); i++) dig(i, prev.cy);
      for (let j = Math.min(prev.cy, room.cy); j <= Math.max(prev.cy, room.cy); j++) dig(room.cx, j);
    }
    rooms.push(room);
  }
  m.rooms = rooms; m.start = [rooms[0].cx, rooms[0].cy];
  m.put(m.start[0], m.start[1], T.stairs);
  // стены по границе пола
  const edges = [], floor = (x, y) => m.at(x, y) === T.dfloor || m.at(x, y) === T.stairs;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!floor(x, y)) continue;
    if (!floor(x, y - 1)) edges.push([0, y, x]);
    if (!floor(x, y + 1)) edges.push([0, y + 1, x]);
    if (!floor(x - 1, y)) edges.push([1, x, y]);
    if (!floor(x + 1, y)) edges.push([1, x + 1, y]);
  }
  m.edges = edges;
  return m;
}

// Водный гекс у берега: несколько лодок и судов у кромки
function placeShipsNearCoast(m, rand) {
  if (rand() < 0.5) return;
  placeShips(m, rand, { count: 1 + Math.floor(rand() * 3), types: ["rowboat", "fishing", "fishing", "trader"] });
}

// Осушение прудов в черте поселения (0.42): водоём целиком, если он большей частью внутри круга радиуса R,
// иначе — только внутри неровного круга. Прямых срезов по квадрату, как раньше, больше нет.
function drainPonds(m, mid, R) {
  if (!R) return;
  const N = m.N, comp = new Int32Array(N * N).fill(-1), inside = (x, y) => Math.hypot(x - mid, y - mid) < R * (0.92 + 0.16 * noise(x / 23, y / 23, 6271));
  let id = 0;
  for (let y0 = Math.max(0, mid - R); y0 < Math.min(N, mid + R); y0++) for (let x0 = Math.max(0, mid - R); x0 < Math.min(N, mid + R); x0++) {
    if (m.at(x0, y0) !== T.water || comp[y0 * N + x0] >= 0 || !inside(x0, y0)) continue;
    const q = [y0 * N + x0]; comp[q[0]] = id; let inn = 0;
    for (let h = 0; h < q.length; h++) {
      const c = q[h], x = c % N, y = (c / N) | 0; if (inside(x, y)) inn++;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const k = Y * N + X; if (comp[k] < 0 && m.g[k] === T.water) { comp[k] = id; q.push(k); } }
    }
    const whole = inn >= q.length * 0.6;
    for (const c of q) if (whole || inside(c % N, (c / N) | 0)) m.g[c] = m.base;
    id++;
  }
}
