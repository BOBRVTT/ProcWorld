// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Подземелья нового поколения: стили архитектуры, этажи (до 10), двери и потайные двери, секретные комнаты,
// ловушки, источники света, колонны, алтари и сокровища. Всё повторяемо: этаж строится только из сида, координат гекса,
// номера этажа и параметров, сохранённых за подземельем при первом посещении.
import { T } from "./gen.js";
import { LocalMap } from "./local.js";
import { seeded, pick, between } from "./rng.js";
import { buildUnderwater } from "./underwater.js";
import { undercity } from "./undercity.js";

export const STYLES = {
  ruins: { name: "Древние руины", rooms: "rect", corr: 2, decor: ["rubble", "pillars"], light: 0.3 },
  fortress: { name: "Подземная крепость", rooms: "rect", corr: 2, decor: ["fire", "rack"], light: 0.8 },
  mine: { name: "Заброшенная шахта", rooms: "tunnels", corr: 1, decor: ["rubble", "beams", "cart"], light: 0.35 },
  crypt: { name: "Крипта", rooms: "rect", corr: 1, decor: ["grave", "bones", "altar"], light: 0.4 },
  catacombs: { name: "Катакомбы", rooms: "small", corr: 1, decor: ["bones", "grave"], light: 0.2 },
  caves: { name: "Пещерный комплекс", rooms: "cave", corr: 2, decor: ["water", "crystal", "rubble"], light: 0.15 },
  temple: { name: "Храм", rooms: "hall", corr: 2, decor: ["altar", "pillars", "soulfire"], light: 0.9 },
  lab: { name: "Магическая лаборатория", rooms: "rect", corr: 1, decor: ["crystal", "soulfire", "rack"], light: 0.8 },
  city: { name: "Подземный город", rooms: "city", corr: 2, decor: ["fire", "pillars", "rubble"], light: 0.6 },
  lair: { name: "Логово чудовищ", rooms: "cave", corr: 2, decor: ["bones", "rubble"], light: 0.05 },
  prison: { name: "Заброшенная тюрьма", rooms: "cells", corr: 1, decor: ["bones", "fire"], light: 0.5 },
  sanctum: { name: "Древнее святилище", rooms: "hall", corr: 2, decor: ["soulfire", "pillars", "altar", "crystal"], light: 0.7 },
  // 0.41: подводная локация (вход с водного гекса, 4 уровня глубины). Сама не выбирается для подземелий на суше.
  underwater: { name: "Подводная локация", rooms: "sea", corr: 2, decor: [], light: 0.6, special: true }
};
export const AMOUNT = { none: 0, rare: 0.5, normal: 1, many: 2, huge: 3 };
export const DIFFICULTY = { easy: 0.6, normal: 1, hard: 1.4, deadly: 1.8 };
const REWARD = { low: 0.7, normal: 1, high: 1.5 };
const TRAPS = [
  { kind: "pit", name: "Яма-ловушка", save: "Ловкость", dmg: "d6", what: "падение" },
  { kind: "darts", name: "Отравленные дротики", save: "Ловкость", dmg: "d4", what: "колющий + яд" },
  { kind: "blade", name: "Качающееся лезвие", save: "Ловкость", dmg: "d10", what: "рубящий" },
  { kind: "glyph", name: "Огненный глиф", save: "Ловкость", dmg: "d8", what: "огонь" },
  { kind: "stones", name: "Обвал потолка", save: "Ловкость", dmg: "d10", what: "дробящий" },
  { kind: "needle", name: "Ядовитая игла в замке", save: "Телосложение", dmg: "d4", what: "яд" },
  { kind: "net", name: "Падающая сеть", save: "Сила", dmg: "", what: "опутан" },
  { kind: "gas", name: "Усыпляющий газ", save: "Телосложение", dmg: "", what: "без сознания 1 мин" }
];

// Стиль по биому гекса, если не задан явно
export function styleFor(biome, rand) {
  const by = { dead: ["crypt", "catacombs", "crypt", "ruins"], fey: ["caves", "sanctum", "temple"], mountain: ["mine", "fortress", "caves", "lair", "city"],
    snow: ["caves", "lair", "ruins", "fortress"], desert: ["temple", "ruins", "crypt", "sanctum"], water: ["caves", "ruins", "lair"], forest: ["ruins", "lair", "caves", "crypt"] };
  return pick(rand, by[biome] ?? Object.keys(STYLES).filter(k => !STYLES[k].special));
}

// Опасность этажа: множитель к потолку CR
export const floorDanger = (floor, step, diff) => (1 + (floor - 1) * step / 100) * (DIFFICULTY[diff] ?? 1);

export function buildDungeon5({ seed, col, row, floor = 1, floors = 1, style = "ruins", rooms: want = 20, traps = "normal", secrets = "normal", treasure = "normal", reward = "normal", difficulty = "normal", step = 25, fx = 0 }) {
  if (style === "underwater") return buildUnderwater({ seed, col, row, floor, floors, treasure, reward, difficulty, step }, { AMOUNT, REWARD, floorDanger });
  const rand = seeded(col * 97 + floor * 13, row * 89 + floor * 7, seed + 4040);
  const under = style === "city" && fx >= 5 && floor === 1; // 0.48: большой подземный город с жителями (ниже — его катакомбы)
  const S = STYLES[style] ?? STYLES.ruins, N = under ? 150 : 100, m = new LocalMap(N);
  m.g.fill(T.void);
  Object.assign(m, { dungeon5: true, style, floor, floors, rooms: [], doors: [], traps: [], lightsD: [], pillars: [], props: [], notes: [] });
  const dig = (x, y, t = T.dfloor) => { if (x > 0 && y > 0 && x < N - 1 && y < N - 1 && m.at(x, y) === T.void) m.put(x, y, t); };
  const carve = (r, t = T.dfloor) => { for (let j = r.y; j < r.y + r.h; j++) for (let i = r.x; i < r.x + r.w; i++) dig(i, j, t); };
  const overlap = (a, b, gap = 2) => a.x - gap < b.x + b.w && a.x + a.w + gap > b.x && a.y - gap < b.y + b.h && a.y + a.h + gap > b.y;
  const addRoom = r => { if (r.x < 2 || r.y < 2 || r.x + r.w > N - 2 || r.y + r.h > N - 2 || m.rooms.some(o => overlap(o, r))) return null; r.cx = r.x + (r.w >> 1); r.cy = r.y + (r.h >> 1); m.rooms.push(r); carve(r); return r; };
  const corridor = (a, b, w) => {
    const horizFirst = rand() < 0.5, line = (x1, y1, x2, y2) => {
      for (let i = Math.min(x1, x2); i <= Math.max(x1, x2); i++) for (let k = 0; k < w; k++) dig(i, y1 + k);
      for (let j = Math.min(y1, y2); j <= Math.max(y1, y2); j++) for (let k = 0; k < w; k++) dig(x2 + k, j);
    };
    if (horizFirst) line(a.cx, a.cy, b.cx, b.cy); else { // сначала вертикально
      for (let j = Math.min(a.cy, b.cy); j <= Math.max(a.cy, b.cy); j++) for (let k = 0; k < w; k++) dig(a.cx + k, j);
      for (let i = Math.min(a.cx, b.cx); i <= Math.max(a.cx, b.cx); i++) for (let k = 0; k < w; k++) dig(i, b.cy + k);
    }
  };
  const connect = list => { // минимальное остовное дерево + несколько петель
    const done = [list[0]], left = list.slice(1);
    while (left.length) {
      let best = null, bd = Infinity;
      for (const a of done) for (const b of left) { const d = Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy); if (d < bd) { bd = d; best = [a, b]; } }
      corridor(best[0], best[1], S.corr); done.push(best[1]); left.splice(left.indexOf(best[1]), 1);
    }
    for (let n = 0; n < Math.floor(list.length / 5); n++) corridor(pick(rand, list), pick(rand, list), S.corr);
  };

  const count = Math.max(4, Math.min(40, want));
  if (under) undercity(m, rand, N, { seed, fx, floor });
  else if (S.rooms === "cave") cave(m, rand, count);
  else if (S.rooms === "tunnels") tunnels(m, rand, count, dig, addRoom);
  else {
    if (S.rooms === "hall" || S.rooms === "city") addRoom({ x: 30 + between(rand, -4, 4), y: 30 + between(rand, -4, 4), w: S.rooms === "city" ? 36 : 22, h: S.rooms === "city" ? 32 : 18, kind: "hall" });
    const [lo, hi] = S.rooms === "small" ? [3, 6] : S.rooms === "cells" ? [6, 12] : [5, 12];
    for (let n = 0; n < 1500 && m.rooms.length < count; n++) addRoom({ x: between(rand, 2, N - 16), y: between(rand, 2, N - 16), w: between(rand, lo, hi), h: between(rand, lo, hi) });
    m.rooms.sort((a, b) => (a.cx + a.cy) - (b.cx + b.cy));
    connect(m.rooms);
  }
  // лестница вверх — в первой комнате, вниз — в самой дальней от неё
  const first = m.rooms[0];
  m.start = [first.cx, first.cy];
  m.put(first.cx, first.cy, T.stairs);
  if (floor < floors) {
    const far = m.rooms.slice(1).sort((a, b) => Math.hypot(b.cx - first.cx, b.cy - first.cy) - Math.hypot(a.cx - first.cx, a.cy - first.cy))[0] ?? first;
    m.down = [far.cx, far.cy]; far.kind = "stairs";
    m.put(far.cx, far.cy, T.stairs);
  }
  first.kind = "entry";

  // секретные комнаты: маленькая комната за потайной дверью
  const nSecret = under ? 0 : Math.round((AMOUNT[secrets] ?? 1) * (1 + rand() * 1.5));
  for (let n = 0, made = 0; n < 60 && made < nSecret; n++) {
    const host = pick(rand, m.rooms.filter(r => !r.secret && r.w >= 4));
    const side = between(rand, 0, 3), w = between(rand, 3, 5), h = between(rand, 3, 5);
    const r = side === 0 ? { x: host.x + between(rand, 0, Math.max(0, host.w - w)), y: host.y - h - 2, w, h } : side === 1 ? { x: host.x + host.w + 2, y: host.y + between(rand, 0, Math.max(0, host.h - h)), w, h }
      : side === 2 ? { x: host.x + between(rand, 0, Math.max(0, host.w - w)), y: host.y + host.h + 2, w, h } : { x: host.x - w - 2, y: host.y + between(rand, 0, Math.max(0, host.h - h)), w, h };
    let ok = r.x > 1 && r.y > 1 && r.x + w < N - 1 && r.y + h < N - 1;
    for (let j = r.y - 1; ok && j <= r.y + h; j++) for (let i = r.x - 1; i <= r.x + w; i++) if (m.at(i, j) !== T.void) { ok = false; break; }
    if (!ok) continue;
    // проход в одну клетку от комнаты-хозяина
    const px = side % 2 === 0 ? Math.max(host.x, Math.min(host.x + host.w - 1, r.x + (w >> 1))) : side === 1 ? host.x + host.w : host.x - 1;
    const py = side % 2 === 1 ? Math.max(host.y, Math.min(host.y + host.h - 1, r.y + (h >> 1))) : side === 0 ? host.y - 1 : host.y + host.h;
    const px2 = px + [0, 1, 0, -1][side], py2 = py + [-1, 0, 1, 0][side];
    const inX = px - [0, 1, 0, -1][side], inY = py - [-1, 0, 1, 0][side]; // клетка комнаты-хозяина у прохода
    if (m.at(px, py) !== T.void || m.at(px2, py2) !== T.void || m.at(inX, inY) === T.void) continue;
    // 0.42: проход в тайную комнату не должен касаться соседних коридоров и комнат — иначе в неё можно войти мимо потайной двери
    if (fx && [[px, py], [px2, py2]].some(([x, y]) => side % 2 === 0 ? m.at(x - 1, y) !== T.void || m.at(x + 1, y) !== T.void : m.at(x, y - 1) !== T.void || m.at(x, y + 1) !== T.void)) continue;
    const r2 = { ...r, secret: true, kind: "secret" }; r2.cx = r.x + (w >> 1); r2.cy = r.y + (h >> 1);
    carve(r2);
    dig(px, py); dig(px2, py2);
    // потайная дверь — на ребре между комнатой-хозяином и проходом
    const e = side === 0 ? [px, py + 1, px + 1, py + 1] : side === 2 ? [px, py, px + 1, py] : side === 1 ? [px, py, px, py + 1] : [px + 1, py, px + 1, py + 1];
    m.doors.push({ c: e, door: 2, secret: true });
    m.rooms.push(r2); made++;
  }

  if (S.rooms !== "cave" && S.rooms !== "tunnels" && !under) placeDoors(m, rand, S);
  if (S.rooms === "cells") prisonCells(m, rand);
  if (!under) decorate(m, rand, S, style);

  // ловушки: в коридорах и комнатах, кроме входа; сложность и урон растут с этажом и общей сложностью
  const danger = floorDanger(floor, step, difficulty);
  const nTraps = under && m.living ? 0 : Math.round((AMOUNT[traps] ?? 1) * (2 + count / 5) * (0.8 + floor * 0.1));
  const floorCells = [];
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) if (m.at(x, y) === T.dfloor && Math.hypot(x - first.cx, y - first.cy) > 6) floorCells.push([x, y]);
  for (let n = 0; n < nTraps && floorCells.length; n++) {
    const [x, y] = floorCells.splice(Math.floor(rand() * floorCells.length), 1)[0];
    if (m.traps.some(t => Math.abs(t.x - x) + Math.abs(t.y - y) < 4)) continue;
    // ориентир — таблицы ловушек 5e: 1 этаж «помеха» (СЛ 10–11, 1–2 кости), 10 этаж «смертельная» (СЛ 16–20, ~10 костей)
    const hard = DIFFICULTY[difficulty] ?? 1;
    const t = pick(rand, TRAPS), dc = Math.min(22, Math.round(10 + floor * 0.6 + (hard - 1) * 4 + between(rand, 0, 2)));
    const dice = t.dmg ? `${Math.max(1, Math.round((1 + floor * 0.9) * hard))}${t.dmg}` : "";
    m.traps.push({ id: `t${n}`, x, y, kind: t.kind, name: t.name, save: t.save, dc, find: dc - 1, dmg: dice, what: t.what });
  }

  // сокровища: тайники и сундуки; богатство растёт с этажом и качеством наград
  const rich = Math.max(1, Math.min(6, Math.round((1.5 + floor * 0.45) * (REWARD[reward] ?? 1))));
  const share = AMOUNT[treasure] ?? 1;
  m.spots5 = [];
  for (const r of m.rooms.slice(1)) {
    const cells = () => [r.x + between(rand, 0, r.w - 1), r.y + between(rand, 0, r.h - 1)];
    const free = (x, y) => m.at(x, y) === T.dfloor && !m.spots5.some(s => s.x === x && s.y === y) && !m.traps.some(t => t.x === x && t.y === y);
    const put = s => { if (free(s.x, s.y)) m.spots5.push(s); };
    if (r.secret) { const [x, y] = cells(); put({ x, y, type: "strongbox", name: "в тайной комнате", rich: Math.min(6, rich + 1) }); continue; }
    if (rand() < 0.3 * share) { const [x, y] = cells(); put({ x, y, type: rand() < 0.4 ? "strongbox" : "chest", name: "в подземелье", rich }); }
    if (rand() < 0.15 * share) { const [x, y] = cells(); put({ x, y, type: "stash", name: "в подземелье", rich, hidden: true, dc: 10 + 2 * Math.min(4, rich) + between(rand, 0, 2) }); }
    if (rand() < 0.2 * share) { const [x, y] = cells(); put({ x, y, type: pick(rand, ["crate", "barrel", "sack"]), name: "в подземелье", rich: Math.max(1, rich - 1) }); }
    if (rand() < 0.1 * share) { const [x, y] = cells(); put({ x, y, type: "remains", name: "в подземелье", rich }); put({ x: x + 1, y, type: "backpack", name: "в подземелье", rich: Math.max(1, rich - 1) }); }
  }
  m.rich = rich; m.danger = danger;

  // стены по границе пола (потайные проходы и двери — отдельными стенами)
  const edges = [], open = (x, y) => m.at(x, y) !== T.void;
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

// Двери там, где коридор входит в комнату узким проходом (1–2 клетки). Широкие проёмы остаются арками.
function placeDoors(m, rand, S) {
  const isRoom = (x, y) => m.rooms.some(r => !r.secret && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
  for (const r of m.rooms) {
    if (r.secret) continue;
    const sides = [
      { cells: Array.from({ length: r.w }, (_, i) => [r.x + i, r.y - 1]), edge: (x, y) => [x, y + 1, x + 1, y + 1] },
      { cells: Array.from({ length: r.w }, (_, i) => [r.x + i, r.y + r.h]), edge: (x, y) => [x, y, x + 1, y] },
      { cells: Array.from({ length: r.h }, (_, i) => [r.x - 1, r.y + i]), edge: (x, y) => [x + 1, y, x + 1, y + 1] },
      { cells: Array.from({ length: r.h }, (_, i) => [r.x + r.w, r.y + i]), edge: (x, y) => [x, y, x, y + 1] }
    ];
    for (const s of sides) {
      let run = [];
      const flush = () => {
        if (run.length && run.length <= 2 && rand() < 0.75) for (const [x, y] of run) m.doors.push({ c: s.edge(x, y), door: 1 });
        run = [];
      };
      for (const [x, y] of s.cells) {
        if (m.at(x, y) !== T.void && !isRoom(x, y)) run.push([x, y]); else flush();
      }
      flush();
    }
  }
  // не больше одной двери на одно ребро
  const seen = new Set();
  m.doors = m.doors.filter(d => { const k = d.c.join(","); if (seen.has(k)) return false; seen.add(k); return true; });
}

// Тюрьма: вдоль стен больших комнат — камеры 2×2 с решётчатыми дверями
function prisonCells(m, rand) {
  for (const r of m.rooms) {
    if (r.secret || r.kind || r.w < 8 || r.h < 7) continue;
    r.kind = "cells";
    for (let x = r.x; x + 2 <= r.x + r.w; x += 3) {
      // перегородки вдоль верхней стены
      m.doors.push({ c: [x, r.y + 2, x + 2, r.y + 2], door: 1, bars: true });
      if (x > r.x) m.doors.push({ c: [x, r.y, x, r.y + 2], door: 0 });
      if (rand() < 0.4) m.put(x, r.y, T.bones);
    }
  }
}

// Пещеры: клеточный автомат, остаётся самая большая связная область; «комнаты» — опорные точки для существ и сокровищ
function cave(m, rand, count) {
  const N = m.N, g = new Uint8Array(N * N);
  for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) g[y * N + x] = rand() < 0.515 ? 1 : 0;
  for (let it = 0; it < 5; it++) {
    const n = new Uint8Array(g);
    for (let y = 2; y < N - 2; y++) for (let x = 2; x < N - 2; x++) {
      let k = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) k += g[(y + j) * N + x + i];
      n[y * N + x] = k >= 5 ? 1 : 0;
    }
    g.set(n);
  }
  // самая большая область
  const comp = new Int32Array(N * N).fill(-1); let best = -1, bestN = 0, id = 0;
  for (let s = 0; s < N * N; s++) {
    if (!g[s] || comp[s] >= 0) continue;
    const q = [s]; comp[s] = id;
    for (let h = 0; h < q.length; h++) { const p = q[h], x = p % N, y = (p / N) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = (y + dy) * N + x + dx; if (g[t] && comp[t] < 0) { comp[t] = id; q.push(t); } } }
    if (q.length > bestN) { bestN = q.length; best = id; }
    id++;
  }
  for (let s = 0; s < N * N; s++) if (comp[s] === best) m.g[s] = T.dfloor;
  // опорные точки — расставлены не ближе 9 клеток друг от друга
  const cells = []; for (let s = 0; s < N * N; s++) if (m.g[s] === T.dfloor) cells.push(s);
  for (let n = 0; n < 4000 && m.rooms.length < count; n++) {
    const s = cells[Math.floor(rand() * cells.length)], x = s % N, y = (s / N) | 0;
    let open = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (m.at(x + i, y + j) === T.dfloor) open++;
    if (open < 20 || m.rooms.some(r => Math.hypot(r.cx - x, r.cy - y) < 9)) continue;
    m.rooms.push({ x: x - 2, y: y - 2, w: 5, h: 5, cx: x, cy: y, cave: true });
  }
  m.rooms.sort((a, b) => (a.cx + a.cy) - (b.cx + b.cy));
}

// Шахта: штольни (случайные ходы шириной 1–2) и выработки-залы
function tunnels(m, rand, count, dig, addRoom) {
  const N = m.N;
  for (let n = 0; n < 2000 && m.rooms.length < Math.max(4, Math.round(count * 0.6)); n++) addRoom({ x: between(rand, 4, N - 14), y: between(rand, 4, N - 14), w: between(rand, 4, 9), h: between(rand, 4, 8), kind: "gallery" });
  m.rooms.sort((a, b) => (a.cx + a.cy) - (b.cx + b.cy));
  for (let i = 1; i < m.rooms.length; i++) { // извилистые штольни между выработками
    let x = m.rooms[i - 1].cx, y = m.rooms[i - 1].cy; const t = m.rooms[i];
    for (let s = 0; s < 600 && (x !== t.cx || y !== t.cy); s++) {
      if (rand() < 0.7) { if (Math.abs(t.cx - x) > Math.abs(t.cy - y)) x += Math.sign(t.cx - x); else y += Math.sign(t.cy - y); }
      else if (rand() < 0.5) x += rand() < 0.5 ? 1 : -1; else y += rand() < 0.5 ? 1 : -1;
      x = Math.max(2, Math.min(N - 3, x)); y = Math.max(2, Math.min(N - 3, y));
      dig(x, y); if (rand() < 0.3) dig(x + 1, y);
      if (s % 9 === 0 && rand() < 0.4) m.props.push([x, y, "beams"]);
    }
  }
  // тупиковые штольни
  for (let n = 0; n < 6; n++) { const r = pick(rand, m.rooms); let x = r.cx, y = r.cy; const dx = pick(rand, [[1, 0], [-1, 0], [0, 1], [0, -1]]); for (let s = 0; s < between(rand, 8, 20); s++) { x += dx[0]; y += dx[1]; dig(x, y); } }
}

// Детали по стилю: колонны, алтари, саркофаги, кости, вода, кристаллы, огни
function decorate(m, rand, S, style) {
  const free = (x, y) => m.at(x, y) === T.dfloor && !(m.start[0] === x && m.start[1] === y) && !(m.down && m.down[0] === x && m.down[1] === y);
  const light = (x, y, kind) => m.lightsD.push({ x, y, kind });
  for (const r of m.rooms) {
    if (r.secret) { if (rand() < 0.5) light(r.cx, r.cy, "candle"); continue; }
    const big = r.w * r.h >= 60;
    // колонны в больших залах
    if (S.decor.includes("pillars") && big && !r.cave) {
      const c = style === "sanctum" || style === "temple" ? 0xb8b0a0 : 0x8f8a80;
      for (let x = r.x + 2; x < r.x + r.w - 2; x += 3) { m.pillars.push([x + 0.5, r.y + 1.5, c]); m.pillars.push([x + 0.5, r.y + r.h - 1.5, c]); }
    }
    if (S.decor.includes("altar") && (r.kind === "hall" || (big && rand() < 0.3)) && free(r.cx, r.y + 1)) { m.put(r.cx, r.y + 1, T.altar); light(r.cx, r.y + 2, style === "crypt" ? "soul" : "brazier"); r.kind ??= "altar"; }
    if (S.decor.includes("grave") && !r.cave) for (let x = r.x + 1; x < r.x + r.w - 1; x += 2) { if (rand() < 0.5 && free(x, r.y)) m.put(x, r.y, T.grave); if (rand() < 0.5 && free(x, r.y + r.h - 1)) m.put(x, r.y + r.h - 1, T.grave); }
    if (S.decor.includes("bones")) for (let k = 0; k < between(rand, 0, 4); k++) { const x = r.x + between(rand, 0, r.w - 1), y = r.y + between(rand, 0, r.h - 1); if (free(x, y)) m.put(x, y, T.bones); }
    if (S.decor.includes("rubble")) for (let k = 0; k < between(rand, 0, 3); k++) { const x = r.x + between(rand, 0, r.w - 1), y = r.y + between(rand, 0, r.h - 1); if (free(x, y)) m.put(x, y, T.rubble); }
    if (S.decor.includes("crystal") && rand() < 0.35) { const x = r.x + between(rand, 0, r.w - 1), y = r.y; if (free(x, y)) { m.put(x, y, T.crystal); light(x, y + 1, "crystal"); } }
    if (S.decor.includes("water") && rand() < 0.25) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (free(r.cx + i + 1, r.cy + j + 1) && rand() < 0.8) m.put(r.cx + i + 1, r.cy + j + 1, T.water);
    if (S.decor.includes("soulfire") && rand() < 0.4 && free(r.x, r.y)) { m.put(r.x, r.y, T.soulfire); light(r.x, r.y, "soul"); }
    if (S.decor.includes("rack") && !r.cave && rand() < 0.3) m.props.push([r.x + 0.2, r.y + 0.1, "rack"]);
    if (S.decor.includes("cart") && rand() < 0.3) m.props.push([r.cx + 0.5, r.cy + 0.5, "cart"]);
    // свет: факелы у входа, жаровни в крепости и городе — по плотности стиля
    if (rand() < S.light) light(r.x, r.cy, S.decor.includes("fire") ? "brazier" : "torch");
    if (S.decor.includes("fire") && big && rand() < S.light && free(r.cx, r.cy)) { m.put(r.cx, r.cy, T.fire); light(r.cx, r.cy, "brazier"); }
  }
}

// Документы света для Foundry
const LIGHT = {
  torch: { dim: 20, bright: 10, color: "#ff9a3c", anim: "torch" }, brazier: { dim: 30, bright: 15, color: "#ff7a2a", anim: "torch" },
  candle: { dim: 10, bright: 5, color: "#ffc070", anim: "flame" }, crystal: { dim: 20, bright: 5, color: "#7fd6ff", anim: "pulse" },
  soul: { dim: 20, bright: 10, color: "#57e3a1", anim: "ghost" },
  glow: { dim: 20, bright: 5, color: "#55f0e0", anim: "pulse" }, ray: { dim: 30, bright: 10, color: "#bfefff", anim: "fog" }
};
export function dungeonLights(m, size, id) {
  return m.lightsD.map((l, n) => {
    const c = LIGHT[l.kind] ?? LIGHT.torch;
    return { x: (l.x + 0.5) * size, y: (l.y + 0.5) * size, flags: { [id]: { light: true, n } },
      config: { dim: c.dim, bright: c.bright, color: c.color, alpha: 0.45, animation: { type: c.anim, speed: 3, intensity: 3 } } };
  });
}
