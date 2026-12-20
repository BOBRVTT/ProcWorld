// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Строительство (0.44): пресеты построек и то, как постройка ложится на карту гекса.
// Постройки хранятся в состоянии гекса (state h:<гекс>.builds) и накладываются на карту каждый раз, когда она
// собирается из сида, поэтому переживают удаление сцены. Без обращения к Foundry: файл проверяется в Node.
import { T } from "./gen.js";
import { seeded, hashStr } from "./rng.js";
import { farmPlot } from "./local.js";
import { tower as makeTower, wallSeg, ringWall } from "./walls.js";
import { castle } from "./features.js";
import { fortress as fortressYard, fortressWalls } from "./cities.js";

// Ресурсы: ключ → название предмета (так он появится в инвентаре), слова для поиска и цена за штуку в зм (для шпаргалки)
export const RES = {
  logs: { name: "Бревно", words: ["бревн", "брёвн", "log"], price: 0.5 },
  planks: { name: "Доска", words: ["доск", "plank", "board"], price: 0.2 },
  stone: { name: "Камень (блок)", words: ["камен", "камн", "stone"], price: 0.5 },
  iron: { name: "Железо (слиток)", words: ["желез", "iron"], price: 1 },
  cloth: { name: "Ткань (рулон)", words: ["ткан", "cloth", "canvas"], price: 1 },
  rations: { name: "Сухой паёк", words: ["паёк", "паек", "пайк", "ration"], price: 0.5 },
  hides: { name: "Шкура", words: ["шкур", "hide", "pelt"], price: 1 }
};

// kind: bld — дом с дверью (role — мебель), остальные — особые; line — линия по точкам (цена за клетку 5 фт)
// cost: золото и ресурсы (шпаргалка, мастер меняет в окне «Цены»); days — срок стройки артелью; prod — доход за сутки [от, до]
export const PRESETS = {
  tent:      { cat: "home", name: "Палатка", kind: "tent", w: 3, h: 2, cost: { gold: 5, res: { cloth: 2 } }, days: 0 },
  camp:      { cat: "home", name: "Лагерь (3 палатки, костёр)", kind: "camp", w: 11, h: 9, cost: { gold: 20, res: { cloth: 6, logs: 2 } }, days: 0 },
  hut:       { cat: "home", name: "Хижина", kind: "bld", role: "house", w: 7, h: 6, cost: { gold: 60, res: { logs: 20 } }, days: 3 },
  house:     { cat: "home", name: "Дом", kind: "bld", role: "house", w: 10, h: 7, cost: { gold: 300, res: { logs: 25, planks: 20, stone: 10 } }, days: 10 },
  bighouse:  { cat: "home", name: "Большой дом", kind: "bld", role: "house", w: 13, h: 9, cost: { gold: 1000, res: { logs: 40, planks: 40, stone: 30 } }, days: 20 },
  izba:      { cat: "home", name: "Изба с сенями", kind: "house5", plan: "izba", w: 9, h: 10, cost: { gold: 150, res: { logs: 30 } }, days: 5 },
  lhouse:    { cat: "home", name: "Дом буквой Г", kind: "house5", plan: "l", w: 12, h: 12, cost: { gold: 500, res: { logs: 30, planks: 30, stone: 15 } }, days: 14 },
  thouse:    { cat: "home", name: "Дом буквой Т", kind: "house5", plan: "t", w: 13, h: 12, cost: { gold: 600, res: { logs: 35, planks: 30, stone: 15 } }, days: 15 },
  phouse:    { cat: "home", name: "Дом буквой П (с двумя крыльями)", kind: "house5", plan: "p", w: 15, h: 13, cost: { gold: 1500, res: { logs: 50, planks: 50, stone: 40 } }, days: 25 },
  longhouse: { cat: "home", name: "Длинный дом", kind: "house5", plan: "long", w: 18, h: 8, cost: { gold: 700, res: { logs: 60, planks: 20 } }, days: 15 },
  mansion:   { cat: "home", name: "Особняк с флигелями", kind: "house5", plan: "mansion", w: 19, h: 15, cost: { gold: 8000, res: { logs: 60, planks: 100, stone: 180, iron: 15 } }, days: 80 },
  homestead: { cat: "home", name: "Хутор (дом, сарай, огород)", kind: "homestead", w: 24, h: 17, rot: false, cost: { gold: 700, res: { logs: 50, planks: 35 } }, days: 18, prod: { rations: [1, 3] } },
  manor:     { cat: "home", name: "Усадьба", kind: "bld", role: "house", w: 17, h: 12, cost: { gold: 5000, res: { logs: 60, planks: 80, stone: 120, iron: 10 } }, days: 60 },
  barn:      { cat: "farm", name: "Амбар", kind: "bld", role: "barn", w: 10, h: 7, cost: { gold: 100, res: { logs: 20, planks: 20 } }, days: 5 },
  stable:    { cat: "farm", name: "Конюшня", kind: "bld", role: "stable", w: 12, h: 7, cost: { gold: 200, res: { logs: 25, planks: 25 } }, days: 7 },
  warehouse: { cat: "farm", name: "Склад", kind: "bld", role: "warehouse", w: 12, h: 8, cost: { gold: 400, res: { logs: 30, planks: 30, stone: 10 } }, days: 10 },
  well:      { cat: "farm", name: "Колодец", kind: "well", w: 3, h: 3, cost: { gold: 50, res: { stone: 10 } }, days: 3, rot: false },
  garden:    { cat: "farm", name: "Огород", kind: "plot", w: 9, h: 7, cost: { gold: 20, res: { planks: 4 } }, days: 1, prod: { rations: [1, 2] }, rot: false },
  farm:      { cat: "farm", name: "Ферма (поле, дом, сено)", kind: "farm", w: 25, h: 14, cost: { gold: 500, res: { logs: 30, planks: 25 } }, days: 15, prod: { rations: [4, 6] }, rot: false },
  sawmill:   { cat: "farm", name: "Лесопилка", kind: "bld", role: "sawmill", w: 12, h: 8, cost: { gold: 600, res: { logs: 30, planks: 10, iron: 5 } }, days: 15, prod: { logs: [2, 3], planks: [2, 3] } },
  quarry:    { cat: "farm", name: "Каменоломня", kind: "quarry", w: 11, h: 11, cost: { gold: 400, res: { logs: 10, iron: 5 } }, days: 10, prod: { stone: [2, 4] }, rot: false },
  mine:      { cat: "farm", name: "Рудник", kind: "mine", w: 10, h: 10, cost: { gold: 800, res: { logs: 30, iron: 5 } }, days: 20, prod: { iron: [1, 2] }, rot: false },
  hunter:    { cat: "farm", name: "Охотничья хижина", kind: "bld", role: "hunter", w: 7, h: 6, cost: { gold: 80, res: { logs: 20 } }, days: 3, prod: { rations: [1, 3], hides: [0, 1] } },
  fishery:   { cat: "farm", name: "Рыбацкая хижина", kind: "bld", role: "fishery", w: 7, h: 6, cost: { gold: 80, res: { logs: 15, planks: 10 } }, days: 3, prod: { rations: [2, 4] } },
  smithy:    { cat: "farm", name: "Кузница", kind: "bld", role: "forge", w: 9, h: 8, cost: { gold: 500, res: { stone: 30, logs: 10, iron: 10 } }, days: 10 },
  workshop:  { cat: "farm", name: "Мастерская", kind: "bld", role: "workshop", w: 9, h: 7, cost: { gold: 250, res: { logs: 20, planks: 20 } }, days: 7 },
  tavern:    { cat: "town", name: "Таверна", kind: "bld", role: "tavern", w: 12, h: 9, cost: { gold: 5000, res: { logs: 40, planks: 60, stone: 40 } }, days: 45 },
  chapel:    { cat: "town", name: "Часовня", kind: "bld", role: "temple", floor: 2, w: 8, h: 10, cost: { gold: 1000, res: { stone: 60, planks: 20 } }, days: 30 },
  temple:    { cat: "town", name: "Храм", kind: "bld", role: "temple", floor: 2, w: 12, h: 15, cost: { gold: 5000, res: { stone: 200, planks: 40, iron: 10 } }, days: 90 },
  watch:     { cat: "war", name: "Сторожевая башня", kind: "tower", w: 6, h: 6, cost: { gold: 500, res: { logs: 20, stone: 40 } }, days: 15, rot: false },
  barracks:  { cat: "war", name: "Казарма", kind: "bld", role: "barracks", w: 15, h: 8, cost: { gold: 3000, res: { logs: 40, planks: 40, stone: 60 } }, days: 40 },
  keep:      { cat: "war", name: "Каменная башня-донжон", kind: "bld", role: "tower", floor: 2, w: 10, h: 10, cost: { gold: 15000, res: { stone: 400, planks: 60, iron: 30 } }, days: 150, rot: false },
  fortress:  { cat: "war", name: "Крепость (донжон, стены, ров)", kind: "fortress", w: 60, h: 60, cost: { gold: 50000, res: { stone: 1500, logs: 200, planks: 200, iron: 100 } }, days: 400, rot: false },
  fence:     { cat: "line", name: "Забор (за 5 фт)", kind: "line", line: "fence", cost: { gold: 1, res: { planks: 1 } }, days: 0 },
  palisade:  { cat: "line", name: "Частокол (за 5 фт)", kind: "line", line: "palisade", cost: { gold: 3, res: { logs: 2 } }, days: 0 },
  wall:      { cat: "line", name: "Каменная стена (за 5 фт)", kind: "line", line: "stone", cost: { gold: 25, res: { stone: 4 } }, days: 1 },
  road:      { cat: "line", name: "Дорога (за 5 фт)", kind: "line", line: "road", cost: { gold: 2, res: { stone: 1 } }, days: 0 },
  path:      { cat: "line", name: "Тропа (за 5 фт)", kind: "line", line: "path", cost: { gold: 0.2, res: {} }, days: 0 },
  road1:     { cat: "line", name: "Узкая дорога, шириной 5 фт (за 5 фт)", kind: "line", line: "road1", cost: { gold: 1, res: { stone: 1 } }, days: 0 },
  path1:     { cat: "line", name: "Узкая тропинка, шириной 5 фт (за 5 фт)", kind: "line", line: "path1", cost: { gold: 0.1, res: {} }, days: 0 }
};
export const CATS = { home: "Жильё", farm: "Хозяйство и ремесло", town: "Общественные", war: "Оборона", line: "Линии: заборы, стены, дороги" };

// Размер с учётом поворота (дверь на западе или востоке — дом повёрнут)
export function dims(p, face = "S") { const P = PRESETS[p]; return face === "E" || face === "W" ? [P.h, P.w] : [P.w, P.h]; }

const BLOCK = new Set([T.water, T.river, T.wall, T.door, T.cwall, T.void, T.floor, T.floor2, T.swampwater, T.bloodwater, T.lava, T.abyss, T.stall, T.well, T.altar]);
const NOLINE = new Set([T.water, T.wall, T.door, T.cwall, T.void, T.floor, T.floor2, T.lava, T.abyss]);

// Клетки линии по точкам
export function lineCells(pts) {
  const out = [], seen = new Set();
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[i + 1], n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) || 1;
    for (let k = 0; k <= n; k++) { const x = Math.round(x1 + (x2 - x1) * k / n), y = Math.round(y1 + (y2 - y1) * k / n); if (!seen.has(y * 1e4 + x)) { seen.add(y * 1e4 + x); out.push([x, y]); } }
  }
  return out;
}

// Можно ли поставить: пусто ли место (вода, стены и чужие дома мешают; деревья и трава — нет). Возвращает текст помехи или ""
export function checkPlace(m, b) {
  const P = PRESETS[b.p]; if (!P) return "неизвестная постройка";
  if (P.kind === "line") {
    const cells = lineCells(b.pts ?? []);
    if (cells.length < 2) return "нужно хотя бы две точки";
    for (const [x, y] of cells) { if (!m.inb(x, y)) return "за краем карты"; if (!["road", "path", "road1", "path1"].includes(P.line) ? NOLINE.has(m.at(x, y)) || m.at(x, y) === T.river : NOLINE.has(m.at(x, y))) return "на пути вода или постройка"; }
    return "";
  }
  const [w, h] = dims(b.p, b.face);
  if (b.x < 1 || b.y < 1 || b.x + w >= m.N - 1 || b.y + h >= m.N - 1) return "за краем карты";
  for (let j = b.y; j < b.y + h; j++) for (let i = b.x; i < b.x + w; i++) {
    if (BLOCK.has(m.at(i, j)) || m.cliffMask?.[j * m.N + i]) return "место занято (вода, скала или постройка)";
  }
  return "";
}
// Сколько клеток (для линий) — цена умножается на это число
export const units = b => PRESETS[b.p]?.kind === "line" ? Math.max(1, lineCells(b.pts ?? []).length) : 1;

// Расчистить площадку: деревья, кусты и камни убираются, дороги остаются
function clear(m, x, y, w, h, t = m.base ?? T.grass) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const c = m.at(i, j); if (c !== T.road && c !== T.plaza && c !== T.bridge) m.put(i, j, t, true); }
}
const pick3 = (r, list) => list[(r() * list.length) | 0];
const prop = (m, x, y, kind) => (m.props ??= []).push([x, y, kind]);

// Наложить постройки на карту (в порядке постройки). Стены и здания помечаются id постройки.
export function applyBuilds(m, list) {
  for (const b of list ?? []) {
    const w0 = m.walls.length, n0 = m.blds.length;
    try { applyOne(m, b); } catch (e) { console.error("procworld: постройка", b, e); }
    for (let i = w0; i < m.walls.length; i++) m.walls[i].build = b.id;
    for (let i = n0; i < m.blds.length; i++) { m.blds[i].build = b.id; if (b.name) m.blds[i].label = b.name; }
  }
  return m;
}

// 0.49: дом с крыльями внутри своей площадки. Главный корпус — у фасада (сторона двери), крылья — к задней стороне.
// Вид (где крылья, какой они длины) задаёт b.var — у каждой постройки свой.
const BACK = { S: "N", N: "S", E: "W", W: "E" };
function house5(m, b, x, y, w, h, face, plan, role = "house", fixD = 0) {
  const r = seeded(b.x, b.y, (b.var ?? 0) + 5151), horiz = face === "N" || face === "S", L = horiz ? w : h, D = horiz ? h : w;
  const P = { izba: [6, 1], l: [7, 1], t: [7, 1], p: [7, 2], long: [D, 0], mansion: [9, 3] }[plan] ?? [D, 0];
  const mainD = fixD || Math.min(D, P[0] + (plan === "long" ? 0 : r() < 0.5 ? 0 : -1 + (r() * 2 | 0))), backD = D - mainD, depth = backD - 1; // клетка просвета за крылом — внутри площадки
  const mr = face === "S" ? [x, y + backD, w, mainD] : face === "N" ? [x, y, w, mainD] : face === "E" ? [x + backD, y, mainD, h] : [x, y, mainD, h];
  m._noWings = true;
  let main;
  try {
    main = m.building(...mr, { face, role, floor: T.floor, manor: plan === "mansion" });
    if (b.var !== undefined) main.matR = r();
    const side = BACK[face], put = (off, len) => { const a = m.annex(main, side, off, len, depth); if (a) { a.side = side; if (main.matR !== undefined) a.matR = main.matR; } return a; };
    if (depth >= 3) {
      if (plan === "izba") { const len = Math.min(L - 2, 4 + (r() * 2 | 0)); put(1 + (r() * Math.max(1, L - 1 - len) | 0), len); }
      else if (plan === "l") { const len = Math.min(L - 3, 5 + (r() * 2 | 0)); put(r() < 0.5 ? 1 : L - 1 - len, len); }
      else if (plan === "t") { const len = Math.min(L - 4, 5 + (r() * 2 | 0)); put((L - len) >> 1, len); }
      else if (plan === "p") { const len = Math.min((L - 5) >> 1, 4 + (r() * 2 | 0)); put(1, len); put(L - 1 - len, len); }
      else if (plan === "mansion") { const len = 4 + (r() * 2 | 0); put(1, len); put(L - 1 - len, len); if (r() < 0.7) { const c = Math.min(L - 2 * len - 6, 5); if (c >= 4) put((L - c) >> 1, c); } }
    }
  } finally { m._noWings = false; }
  return main;
}
// Площадка без отметки «занято»: так к дому можно приставить крылья, но сама площадка свободна от деревьев
function clearSoft(m, x, y, w, h, t = m.base ?? T.grass) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { if (!m.inb(i, j)) continue; const c = m.at(i, j); if (c !== T.road && c !== T.plaza && c !== T.bridge) m.put(i, j, t); m.occ[j * m.N + i] = 0; }
}

function applyOne(m, b) {
  const P = PRESETS[b.p]; if (!P) return;
  const face = P.rot === false ? "S" : b.face ?? "S", [w, h] = dims(b.p, face), { x, y } = b;
  if (x < 1 || y < 1 || x + w + 1 > m.N || y + h + 1 > m.N) return; // 0.49: карта гекса пересоздана меньшего размера — постройка за краем не ставится
  switch (P.kind) {
    case "bld": {
      clear(m, x - 1, y - 1, w + 2, h + 2);
      if (b.var !== undefined && P.role === "house" && (b.p === "bighouse" || b.p === "manor")) { // 0.49: большой дом и усадьба — с крыльями, у каждой свой вид
        clearSoft(m, x, y, w, h);
        const r = seeded(b.x, b.y, b.var + 5353);
        house5(m, b, x, y, w, h, face, b.p === "manor" ? (r() < 0.5 ? "mansion" : "p") : pick3(r, ["l", "t", "l"]), "house", b.p === "manor" ? 8 : 5);
        break;
      }
      const bd = m.building(x, y, w, h, { face, role: P.role, floor: P.floor === 2 ? T.floor2 : T.floor });
      if (b.var !== undefined) bd.matR = seeded(b.x, b.y, b.var + 5454)();
      const out = face === "S" ? [x + w + 1, y + h - 2] : face === "N" ? [x + w + 1, y + 1] : [x + 1, y + h + 1];
      if (b.p === "sawmill") { prop(m, out[0], out[1], "logs"); prop(m, out[0], out[1] - 2, "beams"); prop(m, x - 3, y + 1, "stumps"); }
      if (b.p === "stable") m.fill(x + w + 1, y, 2, 2, T.hay, true);
      if (b.p === "hunter") prop(m, out[0], out[1], "rack");
      if (b.p === "fishery") prop(m, out[0], out[1], "net");
      if (b.p === "workshop") prop(m, out[0], out[1], "cart");
      break;
    }
    case "house5": {
      clear(m, x - 1, y - 1, w + 2, h + 2); clearSoft(m, x, y, w, h);
      house5(m, b, x, y, w, h, face, P.plan);
      break;
    }
    case "homestead": { // дом, сарай и огород за плетнём; что где стоит — у каждого хутора своё
      clear(m, x, y, w, h); clearSoft(m, x + 1, y + 1, w - 2, h - 2);
      const r = seeded(b.x, b.y, (b.var ?? 0) + 5252), flip = r() < 0.5, hx = flip ? x + w - 12 : x + 1, gx = flip ? x + 1 : x + w - 11;
      const hb = house5(m, b, hx, y + 1, 11, 11, "S", r() < 0.5 ? "l" : "izba");
      m.building(gx + 1, y + 1, 9, 6, { face: "S", role: "barn" });
      farmPlot(m, gx, y + 8, 10, 7);
      for (let i = x; i < x + w; i++) for (const j of [y, y + h - 1]) if (m.at(i, j) !== T.road) m.put(i, j, T.fence, true);
      for (let j = y; j < y + h; j++) for (const i of [x, x + w - 1]) if (m.at(i, j) !== T.road) m.put(i, j, T.fence, true);
      const gate = hb ? hb.door[0] : x + (w >> 1); for (let i = gate - 1; i <= gate + 1; i++) m.put(i, y + h - 1, T.dirt, true);
      m.fill(hx + 2, y + 12, 2, 2, T.hay, true); prop(m, flip ? x + 2 : x + w - 3, y + h - 3, "cart");
      break;
    }
    case "tent": clear(m, x, y, w, h, T.dirt); m.fill(x, y, w, h, T.tent, true); break;
    case "camp": {
      clear(m, x, y, w, h, T.dirt);
      const cx = x + 5, cy = y + 4;
      m.put(cx, cy, T.fire, true);
      for (const [i, j] of [[-5, -4], [2, -4], [-2, 3]]) m.fill(cx + i, cy + j, 3, 2, T.tent, true);
      prop(m, cx + 3, cy + 2, "logs");
      break;
    }
    case "well": clear(m, x, y, 3, 3, T.dirt); m.fill(x, y, 3, 3, T.well, true); m.put(x + 1, y + 1, T.water, true); break;
    case "plot": clear(m, x, y, w, h); farmPlot(m, x, y, w, h); break;
    case "farm": {
      clear(m, x, y, w, h);
      farmPlot(m, x, y, 16, h);
      m.building(x + 18, y + 1, 7, 6, { face: "S", role: "house" });
      m.fill(x + 18, y + 9, 2, 2, T.hay, true); m.fill(x + 21, y + 9, 2, 2, T.hay, true);
      break;
    }
    case "quarry": {
      clear(m, x, y, w, h, T.dirt);
      const cx = x + w / 2, cy = y + h / 2;
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cy); if (d < 3.2) m.put(i, j, T.rubble, true); else if (d < 5.2) m.put(i, j, T.stone, true); }
      prop(m, x + 1, y + h - 1, "cart"); prop(m, x + w - 3, y + 1, "cairn");
      break;
    }
    case "mine": {
      clear(m, x, y, w, h, T.dirt);
      for (let j = y + 1; j < y + 6; j++) for (let i = x + 2; i < x + 8; i++) m.put(i, j, T.stone, true);
      m.fill(x + 4, y + 3, 2, 2, T.pit, true);
      m.fill(x + 4, y + 5, 2, 3, T.trail ?? T.dirt, true);
      prop(m, x + 7, y + 7, "cart"); prop(m, x + 1, y + 7, "beams");
      break;
    }
    case "tower": {
      clear(m, x - 1, y - 1, w + 2, h + 2);
      makeTower(m, x + 3, y + 3);
      m.wall(x, y, x + w, y); m.wall(x + w, y, x + w, y + h); m.wall(x + w, y + h, x, y + h); m.wall(x, y + h, x, y);
      break;
    }
    case "fortress": { // 0.45.1: та же квадратная крепость, что и в городах (стена с башнями, ров, двор с казармой, конюшней и кузницей)
      const c0 = b.v >= 2 ? 30 : 25, cx = x + c0, cy = y + c0; // крепости, поставленные до 0.45.1, остаются на прежнем центре
      for (let j = cy - 30; j < cy + 30; j++) for (let i = cx - 30; i < cx + 30; i++) { const c = m.at(i, j); if (m.inb(i, j) && c !== T.road && c !== T.bridge && c !== T.water && c !== T.river) m.put(i, j, m.base ?? T.grass, true); }
      fortressYard(m, cx, cy, m.own ?? m.biome5 ?? m.biome, seeded(b.x, b.y, 7177));
      castle(m, cx, cy, { rand: seeded(b.x, b.y, 7177), wealth: m.wealth ?? 4 });
      fortressWalls(m, cx, cy);
      break;
    }
    case "line": {
      const cells = lineCells(b.pts ?? []), pts = b.pts ?? [];
      if (P.line === "road") for (const [i, j] of cells) m.brush(i, j, 3, T.road);
      else if (P.line === "path") for (const [i, j] of cells) m.brush(i, j, 2, T.trail ?? T.dirt);
      else if (P.line === "road1" || P.line === "path1") { // узкие (0.46): в одну клетку, без разрывов на диагоналях
        let prev = null;
        for (const [i, j] of cells) { if (prev && prev[0] !== i && prev[1] !== j) m.paint(i, prev[1], P.line === "road1" ? T.road : T.trail ?? T.dirt); m.paint(i, j, P.line === "road1" ? T.road : T.trail ?? T.dirt); prev = [i, j]; }
      }
      else if (P.line === "stone") for (let k = 0; k + 1 < pts.length; k++) wallSeg(m, [pts[k][0] + 0.5, pts[k][1] + 0.5], [pts[k + 1][0] + 0.5, pts[k + 1][1] + 0.5]);
      else {
        for (const [i, j] of cells) { m.put(i, j, T.fence, true); (m.buildFence ??= new Set()).add(j * m.N + i); if (P.line === "palisade") (m.palisade ??= new Set()).add(j * m.N + i); } // заборы героев: земля под ними своя, у частокола — брёвна
        for (let k = 0; k + 1 < pts.length; k++) { const wl = m.wall(pts[k][0] + 0.5, pts[k][1] + 0.5, pts[k + 1][0] + 0.5, pts[k + 1][1] + 0.5); if (P.line === "fence") wl.fence = true; else wl.palisade = true; }
      }
      break;
    }
  }
}

// Доход постройки за одни сутки (повторяемо по id и номеру дня)
export function dayYield(b, day, prod) {
  const out = {}, rand = seeded(day, hashStr(String(b.id)), 9091);
  for (const [k, [lo, hi]] of Object.entries(prod ?? {})) { const n = lo + Math.floor(rand() * (hi - lo + 1)); if (n > 0) out[k] = n; }
  return out;
}

// Разбор строки «брёвна 20, доски 10» и «брёвна 2-3» (для окна цен)
export function parseRes(text, range = false) {
  const out = {};
  for (const part of String(text ?? "").split(/[,;\n]+/)) {
    const m = /^\s*([^\d]+?)\s*[:x×]?\s*(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+))?\s*$/i.exec(part);
    if (!m) continue;
    const word = m[1].trim().toLowerCase(), key = Object.keys(RES).find(k => RES[k].words.some(w => word.startsWith(w) || word.includes(w)));
    if (!key) continue;
    const a = Number(m[2].replace(",", ".")), b = m[3] !== undefined ? Number(m[3]) : a;
    out[key] = range ? [Math.min(a, b), Math.max(a, b)] : a;
  }
  return out;
}
export const resText = (res, range = false) => Object.entries(res ?? {}).map(([k, v]) => `${RES[k]?.name ?? k} ${range ? (v[0] === v[1] ? v[0] : `${v[0]}–${v[1]}`) : v}`).join(", ");
