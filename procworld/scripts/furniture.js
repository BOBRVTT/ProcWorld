// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Мебель расставляется случайно: вплотную к любой стене комнаты (предмет разворачивается спинкой к ней) или в середине.
// Жилой дом делится на комнаты (см. rooms.js): в каждой своя обстановка — гостиная с очагом, спальня, кладовая или мастерская.
import { seeded } from "./rng.js";
import { T } from "./gen.js";
import { WALL_T } from "./rooms.js";

const WOOD = 0x3b2815, OAK = 0x9a6c3f, IRON = 0x2b2b30, STEEL = 0xc9ccd4, STONE = 0x6d6d72;
const CLOTH = [0x9c3b34, 0x3f5f8a, 0x4f7a46, 0x7a4f86, 0xb58a3a, 0x6a6f57];
const barrel = (q, x, y) => { q.c(WOOD, x, y, 0.4); q.c(0x8a5c32, x, y, 0.33); q.c(0x4a3018, x, y, 0.24); q.c(0x8a5c32, x, y, 0.2); q.c(WOOD, x, y, 0.06); };
const stool = (q, x, y) => { q.c(WOOD, x, y, 0.23); q.c(OAK, x, y, 0.17); };
const bedding = (q, x, w, c) => { q.r(WOOD, x, 0, w, 2); q.r(0xe8dfc8, x + 0.08, 0.14, w - 0.16, 1.78); q.r(0xffffff, x + 0.2, 0.22, w - 0.4, 0.38); q.r(c, x + 0.08, 0.75, w - 0.16, 1.17); q.r(0xf3ecd8, x + 0.08, 0.75, w - 0.16, 0.2); q.r(WOOD, x, 0, w, 0.14); };
const shelf = (q, c) => { q.r(WOOD, 0, 0, 1.8, 0.55); q.r(OAK, 0.06, 0.06, 1.68, 0.43); for (let i = 0; i < 6; i++) q.r(CLOTH[(i + c) % 6], 0.14 + i * 0.27, 0.1, 0.18, 0.3 + (i % 3) * 0.04); };

// имя: [ширина, глубина, рисунок(перо, цвет)]
const ITEM = {
  bed: [1.2, 2, (q, c) => bedding(q, 0, 1.2, CLOTH[c])],
  double: [2.1, 2, (q, c) => { bedding(q, 0, 2.1, CLOTH[c]); q.r(0xe8dfc8, 1.02, 0.22, 0.06, 0.4); }],
  cradle: [0.8, 1.1, q => { q.r(WOOD, 0, 0, 0.8, 1.1); q.r(0xf3ecd8, 0.1, 0.1, 0.6, 0.9); q.c(0xe0b89a, 0.4, 0.3, 0.14); }],
  wardrobe: [1.4, 0.7, q => { q.r(WOOD, 0, 0, 1.4, 0.7); q.r(0x7a5030, 0.08, 0.08, 0.6, 0.54); q.r(0x7a5030, 0.72, 0.08, 0.6, 0.54); q.c(0xd8b045, 0.6, 0.5, 0.05); q.c(0xd8b045, 0.8, 0.5, 0.05); }],
  table: [1.8, 1.8, q => { stool(q, 0.9, 0.23); stool(q, 0.9, 1.57); stool(q, 0.23, 0.9); stool(q, 1.57, 0.9); q.c(WOOD, 0.9, 0.9, 0.58); q.c(OAK, 0.9, 0.9, 0.49); q.c(0xd8c9a0, 1.1, 0.76, 0.13); q.c(0xb5402f, 0.7, 1.05, 0.09); q.c(0xffd86a, 0.82, 0.72, 0.07); }],
  longtable: [2.8, 1.6, q => { for (const x of [0.4, 1.4, 2.4]) { stool(q, x, 0.23); stool(q, x, 1.37); } q.r(WOOD, 0, 0.42, 2.8, 0.76); q.r(OAK, 0.08, 0.5, 2.64, 0.6); for (const x of [0.5, 1.2, 2.2]) { q.c(0xd8c9a0, x, 0.68, 0.12); q.c(0x8a8a90, x + 0.25, 0.95, 0.07); } }],
  hearth: [1.7, 0.9, q => { q.r(STONE, 0, 0, 1.7, 0.9); q.r(0x8d8d92, 0.08, 0.08, 1.54, 0.12); q.r(0x161616, 0.3, 0.25, 1.1, 0.65); q.c(0xf08a30, 0.85, 0.6, 0.6, 0.2); q.p(0xd9462a, [0.55, 0.8, 0.75, 0.35, 0.9, 0.65, 1.05, 0.4, 1.2, 0.8]); q.c(0xffd86a, 0.88, 0.7, 0.13); q.light(0.85, 0.6, "hearth"); }],
  shelf: [1.8, 0.55, shelf],
  desk: [1.5, 1.4, q => { q.r(WOOD, 0, 0, 1.5, 0.8); q.r(OAK, 0.07, 0.07, 1.36, 0.66); q.r(0xf1e9d0, 0.3, 0.2, 0.5, 0.4); q.c(IRON, 1.1, 0.3, 0.1); stool(q, 0.6, 1.15); }],
  loom: [1.6, 1.1, (q, c) => { q.r(WOOD, 0, 0, 1.6, 1.1); q.r(0xe8dfc8, 0.15, 0.12, 1.3, 0.86); for (let i = 0; i < 6; i++) q.r(CLOTH[c], 0.22 + i * 0.21, 0.12, 0.07, 0.86); q.r(OAK, 0.1, 0.55, 1.4, 0.12); }],
  barrel: [0.85, 0.85, q => barrel(q, 0.42, 0.42)],
  barrels: [1.7, 1.5, q => { barrel(q, 0.42, 0.42); barrel(q, 1.27, 0.45); barrel(q, 0.8, 1.08); }],
  crates: [1.4, 1.3, q => { for (const [x, y] of [[0, 0], [0.68, 0.1], [0.15, 0.66]]) { q.r(WOOD, x, y, 0.64, 0.64); q.r(0xa7794a, x + 0.07, y + 0.07, 0.5, 0.5); q.p(0x6b4a2b, [x + 0.07, y + 0.14, x + 0.14, y + 0.07, x + 0.57, y + 0.5, x + 0.5, y + 0.57]); } }],
  sacks: [1.5, 1, q => { for (const [x, y] of [[0.4, 0.4], [1.05, 0.38], [0.75, 0.65]]) { q.c(0x8a744c, x, y, 0.37); q.c(0xc9b07c, x, y, 0.31); q.c(0x8a744c, x, y - 0.1, 0.09); } }],
  washtub: [1.1, 1.1, q => { q.c(WOOD, 0.55, 0.55, 0.52); q.c(OAK, 0.55, 0.55, 0.44); q.c(0x6aa8d8, 0.55, 0.55, 0.34); }],
  // кузница
  furnace: [2.2, 1.6, q => { q.r(IRON, 0, 0, 2.2, 1.6); for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) q.r(STONE, 0.05 + i * 0.43, 0.05 + j * 0.4, 0.38, 0.35); q.r(0x161616, 0.5, 0.5, 1.2, 0.9); q.c(0xf08a30, 1.1, 1.1, 0.9, 0.2); q.c(0xd9462a, 1.1, 1, 0.36); q.c(0xf6b63c, 1.05, 1.05, 0.22); q.c(0xfff0b0, 1.1, 1.08, 0.09); q.light(1.1, 1.1, "forge"); }],
  anvil: [1.4, 1, q => { q.c(WOOD, 0.7, 0.55, 0.48); q.c(0x8a6a44, 0.7, 0.55, 0.4); q.p(IRON, [0.05, 0.4, 0.45, 0.28, 1.25, 0.28, 1.25, 0.72, 0.45, 0.72]); q.r(0x6d6d78, 0.5, 0.36, 0.68, 0.2); q.r(WOOD, 1.1, 0.75, 0.1, 0.24); q.r(STEEL, 1.02, 0.7, 0.26, 0.13); }],
  trough: [1.7, 0.7, q => { q.r(WOOD, 0, 0, 1.7, 0.7); q.r(0x3b6c96, 0.1, 0.1, 1.5, 0.5); q.r(0x8fc4e0, 0.3, 0.2, 0.5, 0.06); }],
  bench: [2.2, 0.8, q => { q.r(WOOD, 0, 0, 2.2, 0.8); q.r(OAK, 0.07, 0.07, 2.06, 0.66); q.r(STEEL, 0.25, 0.2, 0.55, 0.09); q.r(WOOD, 0.8, 0.19, 0.3, 0.11); q.c(IRON, 1.45, 0.4, 0.16); q.c(OAK, 1.45, 0.4, 0.07); q.r(STEEL, 1.75, 0.15, 0.09, 0.5); }],
  rack: [1.8, 0.6, q => { q.r(WOOD, 0, 0, 1.8, 0.16); for (const x of [0.2, 0.6, 1, 1.4]) { q.p(STEEL, [x, 0.55, x + 0.02, 0.2, x + 0.14, 0.2, x + 0.16, 0.55, x + 0.08, 0.62]); q.r(0xd8b045, x - 0.05, 0.14, 0.26, 0.07); q.r(OAK, x + 0.04, 0, 0.08, 0.14); } }],
  ingots: [1.1, 0.8, q => { for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { q.r(IRON, i * 0.36, j * 0.26, 0.33, 0.22); q.r(0x9a9aa6, i * 0.36 + 0.04, j * 0.26 + 0.03, 0.25, 0.1); } }],
  coal: [1.2, 1, q => { q.c(0x1c1c1c, 0.6, 0.5, 0.48, 0.6); for (let i = 0; i < 9; i++) q.c(i % 2 ? 0x161616 : 0x3a3a3e, 0.25 + (i % 3) * 0.33, 0.2 + (i / 3 | 0) * 0.28, 0.18); }],
  grind: [1, 1.1, q => { q.r(WOOD, 0.1, 0.2, 0.12, 0.8); q.r(WOOD, 0.78, 0.2, 0.12, 0.8); q.c(STONE, 0.5, 0.55, 0.42); q.c(0xa9a9b0, 0.5, 0.55, 0.33); q.c(WOOD, 0.5, 0.55, 0.08); }],
  // общественные
  bar: [3.4, 1.5, q => { q.r(WOOD, 0, 0.2, 3.4, 0.75); q.r(OAK, 0.08, 0.28, 3.24, 0.55); for (const x of [0.5, 1.4, 2.3, 2.9]) { q.c(0xd8c9a0, x, 0.55, 0.13); stool(q, x, 1.25); } }],
  bottles: [2.4, 0.5, q => { q.r(WOOD, 0, 0, 2.4, 0.5); for (let i = 0; i < 10; i++) { q.c([0x3f7a46, 0x8a3b34, 0x3f5f8a, 0xb58a3a][i % 4], 0.18 + i * 0.23, 0.26, 0.09); q.c(0xffffff, 0.15 + i * 0.23, 0.23, 0.025); } }],
  pew: [2, 0.6, q => { q.r(WOOD, 0, 0, 2, 0.6); q.r(OAK, 0.06, 0.2, 1.88, 0.34); }],
  candles: [0.6, 0.6, q => { q.c(0xffd86a, 0.3, 0.3, 0.55, 0.22); q.c(0xd8b045, 0.3, 0.3, 0.24); for (const [x, y] of [[0.18, 0.22], [0.42, 0.25], [0.3, 0.43]]) { q.c(0xf3ecd8, x, y, 0.07); q.c(0xf08a30, x, y, 0.03); } q.light(0.3, 0.3, "candle"); }],
  throne: [1.4, 1.5, q => { q.r(0xd8b045, 0, 0, 1.4, 1.5); q.r(0x8b2f2f, 0.18, 0.18, 1.04, 1.14); q.r(0xd8b045, 0, 0.4, 0.2, 0.9); q.r(0xd8b045, 1.2, 0.4, 0.2, 0.9); q.c(0xf6d668, 0.7, 0.12, 0.17); }],
  armor: [0.9, 0.9, q => { q.c(WOOD, 0.45, 0.45, 0.42); q.p(STEEL, [0.15, 0.3, 0.75, 0.3, 0.62, 0.75, 0.28, 0.75]); q.c(0x8a8a94, 0.45, 0.3, 0.19); q.r(IRON, 0.35, 0.3, 0.2, 0.05); }],
  coffer: [1.1, 0.8, q => { q.r(0x4a3018, 0, 0, 1.1, 0.8); q.r(0x8a5c32, 0.06, 0.06, 0.98, 0.68); q.r(0xd8b045, 0, 0.32, 1.1, 0.1); q.c(0xd8b045, 0.55, 0.42, 0.08); }],
  gold: [0.9, 0.9, q => { for (const [x, y, r] of [[0.3, 0.35, 0.22], [0.6, 0.5, 0.25], [0.4, 0.65, 0.18]]) { q.c(0xa8862c, x, y, r); q.c(0xf2d54a, x - 0.03, y - 0.03, r * 0.75); } }],
  cell: [2.4, 2.4, q => { q.r(0x6b5a40, 0.2, 0.2, 2, 2, 0.5); for (let i = 0; i < 7; i++) q.r(IRON, i * 0.38, 0, 0.07, 2.4); q.r(IRON, 0, 0, 2.4, 0.08); q.r(0xc9b07c, 0.5, 1.2, 1, 0.6); q.c(0xd8c9a0, 1.7, 0.6, 0.12); }],
  shackles: [0.8, 0.5, q => { q.r(IRON, 0, 0, 0.8, 0.08); q.c(IRON, 0.2, 0.3, 0.1); q.c(IRON, 0.6, 0.3, 0.1); }],
  banner: [1.2, 0.3, q => { q.r(0xd8b045, 0, 0, 1.2, 0.08); q.r(0x8b2f2f, 0.15, 0.08, 0.9, 0.22); q.c(0xf6d668, 0.6, 0.18, 0.06); }],
  oven: [1.6, 1.2, q => { q.r(STONE, 0, 0, 1.6, 1.2); q.c(0x161616, 0.8, 0.7, 0.4); q.c(0xf08a30, 0.8, 0.75, 0.25, 0.7); q.light(0.8, 0.7, "hearth"); }],
  cauldron: [0.9, 0.9, q => { q.c(IRON, 0.45, 0.45, 0.42); q.c(0x5a7a3a, 0.45, 0.45, 0.32); q.c(0x8fb06a, 0.38, 0.38, 0.1); }],
  bookstack: [0.7, 0.6, q => { for (let i = 0; i < 4; i++) q.r(CLOTH[i], 0.05, 0.05 + i * 0.13, 0.6, 0.11); }],
  millstone: [2, 2, q => { q.c(WOOD, 1, 1, 0.98); q.c(STONE, 1, 1, 0.85); q.c(0xa9a9b0, 1, 1, 0.68); q.r(STONE, 0.32, 0.96, 1.36, 0.08); q.r(STONE, 0.96, 0.32, 0.08, 1.36); q.c(WOOD, 1, 1, 0.14); }]
};

// [предмет, где: w — у стены, c — в середине]
const L = s => s.split(" ").map(v => v.split(":"));
const HOMES = [
  "bed wardrobe table:c shelf barrel candles", "double wardrobe cradle table:c washtub candles", "hearth longtable:c shelf barrels sacks washtub",
  "bed bed wardrobe table:c crates candles", "bench bed crates rack barrel table:c", "bed desk shelf shelf wardrobe candles",
  "bed loom shelf table:c sacks washtub", "double hearth table:c barrel shelf", "barrels crates sacks sacks shelf bed", "bed hearth desk washtub crates"
].map(L);
const ROLES = {
  forge: L("furnace anvil:c trough bench rack coal grind ingots rack barrel crates"),
  tavern: L("bar bottles hearth barrels table:c table:c table:c longtable:c table:c barrel candles"),
  temple: L("pew:c pew:c pew:c pew:c pew:c pew:c candles candles candles shelf"),
  barracks: L("bed bed bed bed rack rack armor longtable:c crates barrel"),
  keep: L("throne armor armor longtable:c shelf rack candles candles hearth wardrobe"),
  mill: L("millstone:c sacks sacks sacks crates barrels shelf"),
  // постройки героев (0.44)
  barn: L("sacks sacks sacks crates crates barrels barrel trough"),
  stable: L("trough trough trough sacks sacks barrel crates"),
  warehouse: L("crates crates crates barrels barrels sacks sacks shelf shelf"),
  sawmill: L("bench bench rack crates barrel sacks"),
  hunter: L("bed rack hearth barrel crates"),
  fishery: L("bed hearth barrels barrel crates"),
  workshop: L("bench bench rack shelf crates barrel"),
  tower: L("bed bed rack armor crates barrel candles")
};

const ROOM = {
  // помещения замка
  throne: () => L("throne banner banner armor armor candles candles longtable:c shelf"),
  kitchen: () => L("oven hearth cauldron longtable:c barrels sacks shelf washtub crates"),
  servants: () => L("bed bed bed wardrobe washtub candles"),
  dining: () => L("longtable:c longtable:c candles candles shelf bottles barrel"),
  guards: () => L("bed bed bed bed rack rack armor crates barrel"),
  armory: () => L("rack rack rack armor armor armor bench crates"),
  treasury: () => L("coffer coffer coffer gold gold gold candles"),
  library: () => L("shelf shelf shelf shelf desk:c bookstack bookstack candles"),
  prison: () => L("cell cell shackles shackles barrel candles"),
  living: r => L(`hearth table:c shelf barrel washtub candles ${r() < 0.5 ? "sacks" : "crates"}`),
  bed: r => L(`${r() < 0.3 ? "double" : "bed"} wardrobe ${r() < 0.4 ? "cradle" : "shelf"} ${r() < 0.35 ? "bed" : "candles"} candles`),
  work: r => L(`${r() < 0.5 ? "desk" : "loom"} crates barrels sacks shelf barrel`)
};
const WALKABLE = [T.floor, T.floor2, T.wall, T.door];

// lights — необязательный массив: если он передан, очаги, свечи и горны добавляют в него свои точки {x, y, kind} (см. lights.js)
// 0.48: храм — ровный неф: ковровая дорожка от двери к алтарю, ряды скамей по обе стороны, алтарь со свечами, колонны.
// Пристройки храма (трансепт и апсида) — свечи, статуи и купель. Только картинка, одинаково для всех карт.
function furnishTemple(m, p, b, lights) {
  const ins = { S: [0, -1], N: [0, 1], E: [-1, 0], W: [1, 0] }[b.face], vert = ins[0] === 0;
  const L = vert ? b.h : b.w, S = vert ? b.w : b.h, W = WALL_T;
  // u — вдоль оси от двери вглубь, v — поперёк; в клетки карты
  const at = (u, v) => { const ax = vert ? v : (ins[0] > 0 ? u : b.w - u), ay = vert ? (ins[1] > 0 ? u : b.h - u) : v; return [b.x + ax, b.y + ay]; };
  const rect = (c, u, v, du, dv, a = 1) => { const [x1, y1] = at(u, v), [x2, y2] = at(u + du, v + dv); p.r(c, Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1), a); };
  const circ = (c, u, v, r, a = 1) => p.c(c, ...at(u, v), r, a);
  const light = (u, v, kind = "candle") => { if (lights) { const [x, y] = at(u, v); lights.push({ x, y, kind }); } };
  const mid = S / 2, aisle = Math.min(1.6, S * 0.22);
  if (b.pid >= 0) { // пристройка храма
    rect(0x7a1f1f, W + 0.4, mid - 0.6, L - 2 * W - 0.8, 1.2, 0.55);
    circ(0x8d8a84, L * 0.55, mid, 0.55); circ(0xc9c2b2, L * 0.55, mid, 0.42); circ(0xece6d8, L * 0.55, mid - 0.05, 0.22); // статуя на постаменте
    for (const v of [W + 0.45, S - W - 0.45]) { circ(0xffd86a, L * 0.55, v, 0.35, 0.22); circ(0xf3ecd8, L * 0.55, v, 0.08); circ(0xf08a30, L * 0.55, v, 0.04); light(L * 0.55, v); }
    return;
  }
  const altarU = L - W - 1.6;
  rect(0x7a1f1f, W, mid - aisle / 2, altarU - W + 0.2, aisle, 0.85); rect(0xc9a23a, W, mid - aisle / 2 + 0.08, altarU - W + 0.2, 0.06, 0.8); rect(0xc9a23a, W, mid + aisle / 2 - 0.14, altarU - W + 0.2, 0.06, 0.8);
  rect(0x8d8a84, altarU - 0.3, W + 0.3, 0.3, S - 2 * W - 0.6, 0.9); // ступень к алтарю
  rect(0xd8d2c4, altarU + 0.2, mid - 1.1, 1, 2.2); rect(0xf3ecd8, altarU + 0.3, mid - 0.95, 0.8, 1.9); rect(0x7a1f1f, altarU + 0.2, mid - 0.25, 1, 0.5, 0.9); // алтарь с покровом
  circ(0xc9a23a, altarU + 0.7, mid, 0.18);
  for (const v of [mid - 1.6, mid + 1.6]) { circ(0xffd86a, altarU + 0.7, v, 0.45, 0.22); circ(0xd8b045, altarU + 0.7, v, 0.18); circ(0xf3ecd8, altarU + 0.7, v, 0.08); circ(0xf08a30, altarU + 0.7, v, 0.04); light(altarU + 0.7, v); }
  // скамьи рядами
  const pewLen = mid - aisle / 2 - W - 0.5;
  if (pewLen >= 1) for (let u = W + 1.6; u + 0.6 < altarU - 1.1; u += 1.35) for (const v0 of [W + 0.35, mid + aisle / 2 + 0.15]) {
    rect(0x4a3420, u, v0, 0.62, pewLen); rect(0x8a6a44, u + 0.2, v0 + 0.06, 0.34, pewLen - 0.12);
  }
  // колонны вдоль стен
  for (let u = W + 1.2; u < L - W - 0.8; u += 2.7) for (const v of [W + 0.1, S - W - 0.1]) { circ(0x5f5c58, u, v, 0.34); circ(0xb5b0a6, u, v, 0.26); }
}

export function furnish(m, p, b, seed, chest, lights) {
  if (b.w < 4 || b.h < 4) return;
  if (b.role === "temple" && !b.castle) return furnishTemple(m, p, b, lights);
  const rand = seeded(b.x, b.y, seed + 555);
  // клетка пола под точкой: пол, а также кольцо стен (мебель стоит вплотную к стене, то есть частично на ней)
  const floor = (x, y) => WALKABLE.includes(m.at(Math.floor(x), Math.floor(y)));
  // свободны: проход от входной двери, проёмы между комнатами и сундук
  const [dx, dy] = b.door, ins = { S: [0, -1], N: [0, 1], E: [-1, 0], W: [1, 0] }[b.face];
  let x1 = dx - 0.5, x2 = dx + 1.5, y1 = dy - 0.5, y2 = dy + 1.5;
  if (ins[0] > 0) x2 += 0.4; if (ins[0] < 0) x1 -= 0.4; if (ins[1] > 0) y2 += 0.4; if (ins[1] < 0) y1 -= 0.4;
  const used = [[x1, y1, x2 - x1, y2 - y1], [chest.x, chest.y, 1, 1], ...(b.gaps ?? []).map(g => [g.x, g.y, g.w, g.h])];
  const color = rand() * 6 | 0;

  // комнаты: у дома с перегородками — каждая своя, иначе одна на весь дом. Прямоугольник — это видимый пол между стенами.
  const rooms = b.rooms ?? [{ x: b.x + WALL_T, y: b.y + WALL_T, w: b.w - 2 * WALL_T, h: b.h - 2 * WALL_T, kind: null }];
  for (const R of rooms) {
    const rug = m.v5 ? [0.1, 0.25, 0.45, 0.6, 0.75, 0.9, 1][(m.wealth ?? 4) - 1] : 0.6;
    if (rand() < rug && R.kind !== "prison" && R.kind !== "kitchen" && R.w > 2.4 && R.h > 2.4 && floor(R.x + R.w / 2, R.y + R.h / 2)) { // ковёр
      const w = Math.min(R.w - 0.8, 2 + rand()), h = Math.min(R.h - 0.8, 1.4 + rand()), x = R.x + (R.w - w) / 2, y = R.y + (R.h - h) / 2;
      p.r(CLOTH[color], x, y, w, h, 0.75); p.r(0xd8c9a0, x + 0.15, y + 0.15, w - 0.3, h - 0.3, 0.45); p.r(CLOTH[color], x + 0.35, y + 0.35, w - 0.7, h - 0.7, 0.8);
    }
  }
  for (const R of rooms) {
    let list = (R.kind && b.castle ? ROOM[R.kind]?.(rand) : null) ?? ROLES[b.role] ?? (R.kind && ROOM[R.kind] ? ROOM[R.kind](rand) : HOMES[rand() * HOMES.length | 0]);
    // новые карты: обстановка по достатку — у бедных меньше вещей, у богатых больше
    if (m.v5 && !b.castle) { const w = m.wealth ?? 4; if (w <= 2) list = list.filter((it, i) => i < 2 || rand() < 0.5 + w * 0.1); else if (w >= 6) list = [...list, ...L(rand() < 0.5 ? "candles shelf" : "wardrobe candles")]; }
    for (const [name, mode] of list) {
      const [iw, ih, draw] = ITEM[name];
      for (let n = 0; n < 40; n++) {
        const side = rand() * 4 | 0, w = side % 2 ? ih : iw, h = side % 2 ? iw : ih;
        if (w > R.w || h > R.h) continue;
        let x = R.x + rand() * (R.w - w), y = R.y + rand() * (R.h - h);
        // у стены: спинкой вплотную к видимой стене комнаты (без зазора)
        if (mode !== "c") { if (side === 0) y = R.y; else if (side === 1) x = R.x + R.w - w; else if (side === 2) y = R.y + R.h - h; else x = R.x; }
        if (used.some(([a, c, e, f]) => x < a + e - 0.01 && x + w > a + 0.01 && y < c + f - 0.01 && y + h > c + 0.01) || !floor(x + w / 2, y + h / 2)) continue;
        used.push([x, y, w, h]);
        const map = (u, v) => side === 0 ? [x + u, y + v] : side === 1 ? [x + w - v, y + u] : side === 2 ? [x + w - u, y + h - v] : [x + v, y + h - u];
        draw({
          r: (c, u, v, a, d, al = 1) => { const [x1, y1] = map(u, v), [x2, y2] = map(u + a, v + d); p.r(c, Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1), al); },
          c: (c, u, v, r, al = 1) => p.c(c, ...map(u, v), r, al),
          p: (c, pts, al = 1) => { const out = []; for (let i = 0; i < pts.length; i += 2) out.push(...map(pts[i], pts[i + 1])); p.p(c, out, al); },
          light: (u, v, kind) => { if (lights) { const [lx, ly] = map(u, v); lights.push({ x: lx, y: ly, kind }); } }
        }, (color + n) % 6);
        break;
      }
    }
  }
}
