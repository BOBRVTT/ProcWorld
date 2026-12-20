// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Генерация версии 5 (только новые карты, layout >= 5): замки, подключение дорог к входам, гавани и корабли,
// рыбацкие причалы, острова в открытом море, осадные орудия, постройки в глуши по биому. Без Foundry — проверяется тестами в Node.
import { T, groupOf5, HEX_DIRS } from "./gen.js";
import { seeded, pick, between } from "./rng.js";

const ROADS = new Set([T.road, T.plaza, T.bridge]);
const PASS = new Set([T.grass, T.dirt, T.sand, T.snow, T.desert, T.meadow, T.forest, T.garden, T.ash, T.deadwood, T.feygrass, T.feywood, T.stone, T.stream, T.ice,
  T.mud, T.mire, T.jungle, T.conifer, T.scorched, T.basalt, T.cinder, T.trail, T.steps]); // новые типы — только на новых картах
const WET = new Set([T.water, T.river]);

// ---------------------------------------------------------------- Уровни достатка
export const WEALTH_NAMES = ["нищий", "бедный", "скромный", "средний", "зажиточный", "богатый", "очень богатый"];
export const WEALTH_FACTOR = [0.3, 0.5, 0.75, 1, 1.4, 2, 3]; // экономика: деньги и ассортимент торговцев

// Достаток поселения: размер, география, биом и случайность. mode — настройка мастера.
export function wealthOf({ kind, seed, col, row, coastal = false, river = false, biome = "plains", mode = "auto" }) {
  if (/^fixed(\d)$/.test(mode)) return Number(mode.slice(5));
  const r = seeded(col, row, seed + 7070);
  let w = kind === "city" ? 4.4 : 2.9;
  if (coastal) w += 0.9;
  if (river) w += 0.5;
  if (["desert", "snow", "dead"].includes(biome)) w -= 0.8;
  if (biome === "fey") w += 0.3;
  w += (r() + r() - 1) * 2.2;
  if (mode === "poorer") w -= 1.5;
  if (mode === "richer") w += 1.5;
  return Math.max(1, Math.min(7, Math.round(w)));
}

// ---------------------------------------------------------------- Подключение дорог к входам
// Каждое здание имеет точку входа (b.out перед дверью). Если до дороги от неё больше клетки — прокладываем тропинку
// по свободной земле (обходя дома, воду, заборы и стены). Дорога, упёршаяся в глухую стену, подводится к двери или убирается.
export function connectDoors(m, { maxLen = 70 } = {}) {
  const N = m.N, stamp = new Int32Array(N * N), prev = new Int32Array(N * N);
  let gen = 0, made = 0;
  const roadNear = (x, y, r = 1) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (ROADS.has(m.at(x + i, y + j))) return true; return false; };
  const walk = (x, y) => m.inb(x, y) && (PASS.has(m.at(x, y)) || ROADS.has(m.at(x, y)));
  const route = (sx, sy, isGoal) => {
    gen++;
    const q = [sy * N + sx]; stamp[q[0]] = gen; prev[q[0]] = -1;
    for (let h = 0; h < q.length; h++) {
      const c = q[h], x = c % N, y = (c / N) | 0;
      if (h && isGoal(x, y)) { const out = []; for (let k = c; k !== -1; k = prev[k]) out.push([k % N, (k / N) | 0]); return out; }
      if (Math.abs(x - sx) + Math.abs(y - sy) > maxLen) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy, k = Y * N + X;
        if (!walk(X, Y) || stamp[k] === gen) continue;
        stamp[k] = gen; prev[k] = c; q.push(k);
      }
    }
    return null;
  };
  for (const b of m.blds) {
    if (!b.out || !m.inb(b.out[0], b.out[1])) continue;
    const [ox, oy] = b.out;
    if (!walk(ox, oy)) continue;
    if (roadNear(ox, oy, 1)) continue;
    const path = route(ox, oy, (x, y) => ROADS.has(m.at(x, y)));
    if (!path) continue;
    for (const [x, y] of path) if (!ROADS.has(m.at(x, y)) && m.at(x, y) !== T.stream) m.put(x, y, T.road, true);
    (m.paths ??= []).push(path.length); made++;
  }
  // дороги, оборвавшиеся у глухой стены: подводим к ближайшей двери этого дома
  const wallOwner = new Map();
  m.blds.forEach((b, i) => { for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) wallOwner.set(y * N + x, i); });
  let fixed = 0;
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    if (m.at(x, y) !== T.road) continue;
    let roads = 0, wall = -1;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = m.at(x + dx, y + dy);
      if (ROADS.has(t)) roads++;
      if (t === T.wall) wall = wallOwner.get((y + dy) * N + x + dx) ?? -1;
    }
    if (roads > 1 || wall < 0) continue;
    const b = m.blds[wall];
    if (!b?.out || (Math.abs(b.out[0] - x) + Math.abs(b.out[1] - y) <= 1)) continue;
    const path = route(x, y, (px, py) => px === b.out[0] && py === b.out[1]);
    if (path) { for (const [px, py] of path) if (PASS.has(m.at(px, py))) m.put(px, py, T.road, true); fixed++; }
  }
  m.doorLinks = { made, fixed };
  return made + fixed;
}

// Проверка для тестов: дороги не заканчиваются у глухих стен
export function deadEndsAtWalls(m) {
  let bad = 0;
  for (let y = 1; y < m.N - 1; y++) for (let x = 1; x < m.N - 1; x++) {
    if (m.at(x, y) !== T.road) continue;
    let roads = 0, wall = false, door = false;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const t = m.at(x + dx, y + dy);
      if (ROADS.has(t)) roads++;
      if (t === T.wall) wall = true;
      if (t === T.door) door = true;
    }
    if (roads <= 1 && wall && !door) bad++;
  }
  return bad;
}

// ---------------------------------------------------------------- Замок
// Донжон с комнатами внутри кольцевой стены: тронный зал, кухня, кладовая, столовая, казармы, оружейная,
// казначейство за потайной дверью, библиотека с тайным выходом наружу, темница. Двери между комнатами — настоящие стены с дверями.
const ROOM_NAMES = { throne: "Тронный зал", kitchen: "Кухня", servants: "Покои слуг", dining: "Столовая", guards: "Казармы", armory: "Оружейная",
  treasury: "Казначейство", library: "Библиотека", prison: "Темница", chapel: "Часовня", quarters: "Жилые покои" };
export function castle(m, kx, ky, { rand, wealth = 4, face = "S" } = {}) {
  const W = 26, H = 20, x0 = kx - 13, y0 = ky - 10;
  const floor = T.floor2;
  m.fill(x0, y0, W, H, T.wall, true);
  m.fill(x0 + 1, y0 + 1, W - 2, H - 2, floor, true);
  // наружные стены; главный вход — посередине южной стены (к воротам), тайный выход — в западной стене из библиотеки
  const doorX = x0 + 13, secretY = y0 + 3;
  m.put(doorX, y0 + H - 1, T.door, true);
  const outer = [
    [x0, y0, x0 + W, y0], [x0 + W, y0, x0 + W, y0 + H],
    [x0, y0 + H, doorX, y0 + H], [doorX, y0 + H, doorX + 1, y0 + H, 1], [doorX + 1, y0 + H, x0 + W, y0 + H],
    [x0, y0, x0, secretY], [x0, secretY, x0, secretY + 1, 2], [x0, secretY + 1, x0, y0 + H]
  ];
  const outerWalls = [];
  for (const [a, b, c, d, door = 0] of outer) { const w = m.wall(a, b, c, d, door); if (door === 2) w.secret = true; outerWalls.push(w); }
  // перегородки: [x1, y1, x2, y2, дверь в клетке (или null), секретная]
  const X = v => x0 + v, Y = v => y0 + v;
  const parts = [
    [X(0), Y(6), X(26), Y(6), [X(3), X(16), X(22)]],           // верхний ряд от остальных: библиотека—кухня, оружейная—зал, темница—столовая
    [X(7), Y(0), X(7), Y(6), []], [X(13), Y(0), X(13), Y(6), [Y(3)], true], [X(19), Y(0), X(19), Y(6), [Y(3)]],
    [X(7), Y(6), X(7), Y(20), [Y(9), Y(16)]], [X(19), Y(6), X(19), Y(20), [Y(9), Y(16)]],
    [X(0), Y(13), X(7), Y(13), [X(3)]], [X(19), Y(13), X(26), Y(13), [X(22)]]
  ];
  const b = { x: x0, y: y0, w: W, h: H, door: [doorX, y0 + H - 1], out: [doorX, y0 + H], face, role: "keep", castle: true, parts: [], gaps: [], outer: outerWalls };
  for (const [ax, ay, bx, by, doors, secret] of parts) {
    const vert = ax === bx, from = vert ? ay : ax, to = vert ? by : bx, list = [];
    let s = from;
    for (const d of [...doors].sort((p, q) => p - q)) {
      if (d > s) list.push(vert ? m.wall(ax, s, ax, d) : m.wall(s, ay, d, ay));
      const dw = vert ? m.wall(ax, d, ax, d + 1, secret ? 2 : 1) : m.wall(d, ay, d + 1, ay, secret ? 2 : 1);
      if (secret) dw.secret = true;
      list.push(dw); s = d + 1;
      b.gaps.push(vert ? { x: ax - 1.1, y: d - 0.3, w: 2.2, h: 1.6 } : { x: d - 0.3, y: ay - 1.1, w: 1.6, h: 2.2 });
    }
    if (to > s) list.push(vert ? m.wall(ax, s, ax, to) : m.wall(s, ay, to, ay));
    for (const w of list) w.part = true;
    b.parts.push(list);
  }
  const t = 0.2, R = (a, c, e, f, kind) => ({ x: X(a) + t, y: Y(c) + t, w: e - a - 2 * t, h: f - c - 2 * t, kind });
  b.rooms = [
    R(0, 0, 7, 6, "library"), R(7, 0, 13, 6, "treasury"), R(13, 0, 19, 6, "armory"), R(19, 0, 26, 6, "prison"),
    R(0, 6, 7, 13, "kitchen"), R(0, 13, 7, 20, "servants"), R(7, 6, 19, 20, "throne"), R(19, 6, 26, 13, "dining"), R(19, 13, 26, 20, "guards")
  ];
  for (const r of b.rooms) r.name = ROOM_NAMES[r.kind];
  // колонны тронного зала
  for (const cx of [X(9), X(16)]) for (const cy of [Y(9), Y(12), Y(15)]) (m.pillars ??= []).push([cx + 0.5, cy + 0.5, wealth >= 5 ? 0xd8c9a0 : 0x8d8d92]);
  m.houses++; m.blds.push(b);
  m.castleRooms = b.rooms.map(r => ({ kind: r.kind, name: r.name, x: Math.round(r.x + r.w / 2), y: Math.round(r.y + r.h / 2) }));
  m.places.throne = [X(13), Y(10)];
  return b;
}

// ---------------------------------------------------------------- Корабли
export const SHIPS = {
  rowboat: { len: 2.6, beam: 1.1, masts: 0, name: "лодка" },
  fishing: { len: 4.5, beam: 1.8, masts: 1, name: "рыбацкое судно" },
  trader: { len: 8, beam: 3, masts: 2, name: "торговый корабль" },
  cargo: { len: 10, beam: 3.8, masts: 2, name: "грузовое судно" },
  passenger: { len: 9, beam: 3.2, masts: 2, name: "пассажирское судно" },
  war: { len: 12, beam: 3.6, masts: 2, oars: true, name: "военный корабль" },
  galleon: { len: 15, beam: 5, masts: 3, name: "большой парусник" },
  // 0.41: новые виды
  skiff: { len: 3.4, beam: 1.3, masts: 0, name: "рыбацкая лодка", net: true },
  pirate: { len: 11, beam: 3.4, masts: 2, name: "пиратский корабль", flag: "pirate" },
  abandoned: { len: 8, beam: 3, masts: 2, name: "брошенное судно", torn: true },
  wreck: { len: 10, beam: 3.6, masts: 2, name: "разбитый корабль", wreck: true },
  debris: { len: 4, beam: 3, masts: 0, name: "обломки", debris: true }
};
// Флаги и рули рисуются у кораблей от 4,5 клетки. Обломки и затонувшие — без команды.
export const CREWLESS = new Set(["abandoned", "wreck", "debris"]);
// Свободна ли вода под кораблём (с зазором)
function waterFits(m, x, y, ang, len, beam, used) {
  const ux = Math.cos(ang), uy = Math.sin(ang);
  for (let s = -len / 2 - 1; s <= len / 2 + 1; s += 0.7) for (let q = -beam / 2 - 0.8; q <= beam / 2 + 0.8; q += 0.7) {
    const px = Math.round(x + ux * s - uy * q), py = Math.round(y + uy * s + ux * q);
    if (m.at(px, py) !== T.water || used.has(py * m.N + px)) return false;
  }
  return true;
}
function claim(m, x, y, ang, len, beam, used) {
  const ux = Math.cos(ang), uy = Math.sin(ang);
  for (let s = -len / 2 - 1.5; s <= len / 2 + 1.5; s += 0.5) for (let q = -beam / 2 - 1.2; q <= beam / 2 + 1.2; q += 0.5) used.add(Math.round(y + uy * s + ux * q) * m.N + Math.round(x + ux * s - uy * q));
}
export function placeShips(m, rand, { count, types, near = null, radius = 60, angle = null, seaOnly = false }) {
  const used = m._shipUsed ??= new Set(), out = (m.ships ??= []);
  for (let n = 0, made = 0; n < count * 60 && made < count; n++) {
    const type = pick(rand, types), S = SHIPS[type];
    const x = near ? near[0] + (rand() * 2 - 1) * radius : 10 + rand() * (m.N - 20), y = near ? near[1] + (rand() * 2 - 1) * radius : 10 + rand() * (m.N - 20);
    const ang = angle !== null ? angle + (rand() - 0.5) * 0.5 : rand() * Math.PI * 2;
    if (!waterFits(m, x, y, ang, S.len, S.beam, used)) continue;
    if (seaOnly && m.sea && !m.sea[Math.round(y) * m.N + Math.round(x)]) continue; // корабли — в море, не в озере
    claim(m, x, y, ang, S.len, S.beam, used);
    out.push({ x, y, ang, type, seed: Math.floor(rand() * 1e6) });
    made++;
  }
}

// ---------------------------------------------------------------- Гавань (портовый город)
// Склады вдоль берега, причалы разной длины, корабли у причалов и на рейде, маяки на концах морских стен
export function harbor(m, rand, { wealth = 4 } = {}) {
  const N = m.N, mid = N >> 1, shore = [];
  for (let y = 2; y < N - 2; y += 2) for (let x = 2; x < N - 2; x += 2) {
    if (m.at(x, y) !== T.water) continue;
    const land = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([i, j]) => PASS.has(m.at(x - i * 2, y - j * 2)) || ROADS.has(m.at(x - i * 2, y - j * 2)));
    if (land && Math.hypot(x - mid, y - mid) < 150) shore.push([x, y, land]);
  }
  // склады у берега
  let stores = 0;
  for (const [x, y, [i, j]] of shore) {
    if (stores >= 3 + (wealth >> 1) || rand() > 0.25) continue;
    const bx = x - i * 12 - 4, by = y - j * 12 - 3;
    if (!m.canBuild(bx, by, 10, 7, 1)) continue;
    const face = i > 0 ? "E" : i < 0 ? "W" : j > 0 ? "S" : "N";
    m.building(bx, by, 10, 7, { face, role: "warehouse" }); stores++;
  }
  // корабли: у причалов маленькие, на рейде крупные (сколько и каких — по достатку)
  const big = wealth >= 5 ? ["trader", "cargo", "passenger", "war", "galleon"] : wealth >= 3 ? ["trader", "cargo", "passenger"] : ["fishing", "trader"];
  const centre = shore.length ? shore[Math.floor(shore.length / 2)] : [mid, mid];
  placeShips(m, rand, { count: 4 + (wealth >> 1), types: ["rowboat", "rowboat", "fishing", "fishing"], near: centre, radius: 70 });
  placeShips(m, rand, { count: 2 + Math.floor(wealth / 2), types: big, near: centre, radius: 110 });
  // маяки на концах морских стен
  // маяки — на двух самых далёких друг от друга концах морских стен (вход в гавань)
  const ends = m.seaWallEnds ?? [];
  let pair = ends.slice(0, 2), far = -1;
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) { const d = Math.hypot(ends[i][0] - ends[j][0], ends[i][1] - ends[j][1]); if (d > far) { far = d; pair = [ends[i], ends[j]]; } }
  for (const p of pair) { (m.lighthouses ??= []).push(p); m.put(p[0], p[1], T.fire); }
  m.port = true;
}

// Рыбацкая деревня: причалы от ближайшего берега, лодки, сушилки сетей
export function fishingDocks(m, rand, cx, cy) {
  const N = m.N;
  let best = null, bd = Infinity;
  for (let y = 2; y < N - 2; y += 2) for (let x = 2; x < N - 2; x += 2) {
    if (m.at(x, y) !== T.water) continue;
    const d = Math.hypot(x - cx, y - cy);
    if (d < bd && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => PASS.has(m.at(x + i, y + j)))) { bd = d; best = [x, y]; }
  }
  if (!best || bd > 160) return false;
  const [sx, sy] = best;
  const into = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([i, j]) => m.at(sx + i * 4, sy + j * 4) === T.water) ?? [1, 0];
  for (let k = -1; k <= 1; k++) { // три причала
    const ox = sx - into[1] * k * 9, oy = sy + into[0] * k * 9;
    if (m.at(ox, oy) !== T.water && m.at(ox - into[0], oy - into[1]) !== T.water) continue;
    const len = between(rand, 6, 12);
    for (let s = -2; s < len; s++) { const x = ox + into[0] * s, y = oy + into[1] * s; if (m.at(x, y) === T.water || PASS.has(m.at(x, y))) m.fill(x - (into[1] ? 0 : 0), y, into[0] ? 1 : 2, into[0] ? 2 : 1, T.bridge, true); }
    (m.nets ??= []).push([ox - into[0] * 4, oy - into[1] * 4]);
  }
  placeShips(m, rand, { count: 3 + between(rand, 0, 3), types: ["rowboat", "rowboat", "fishing"], near: best, radius: 30 });
  m.places.docks = [sx, sy];
  m.fishing = true;
  return true;
}

// ---------------------------------------------------------------- Открытое море: редкие острова и корабли
export function openSea(m, rand) {
  const N = m.N;
  if (rand() < 0.3) { // остров
    const k = N / 500, cx = 100 * k + rand() * (N - 200 * k), cy = 100 * k + rand() * (N - 200 * k), R = (14 + rand() * 30) * Math.max(0.5, k); // 0.49: на маленькой карте всё в долях от 500
    for (let y = Math.floor(cy - R - 6); y <= cy + R + 6; y++) for (let x = Math.floor(cx - R - 6); x <= cx + R + 6; x++) {
      const a = Math.atan2(y - cy, x - cx), d = Math.hypot(x - cx, y - cy) / (R * (0.8 + 0.25 * Math.sin(a * 3 + cx) + 0.12 * Math.sin(a * 7 + cy)));
      if (d < 0.75) m.put(x, y, rand() < 0.35 ? T.forest : T.grass);
      else if (d < 1) m.put(x, y, T.sand);
    }
    m.island = [Math.round(cx), Math.round(cy)];
  }
  if (rand() < 0.45) placeShips(m, rand, { count: between(rand, 1, 2), types: ["trader", "cargo", "war", "galleon", "fishing"] });
}

// ---------------------------------------------------------------- Осадные орудия на башнях и стенах
export function siegeEngines(m, rand) {
  const out = (m.siege ??= []), N = m.N, mid = N >> 1;
  if (!m.towers?.length && m.cityBounds) { // город-сетка: орудия на угловых башнях и у ворот
    const [a, b] = m.cityBounds, [ax, ay, bx, by] = m.cityRect ?? [a, a, b, b];
    for (const [x, y] of [[ax, ay], [bx, ay], [ax, by], [bx, by]]) out.push({ x, y, ang: Math.atan2(y - mid, x - mid), type: rand() < 0.5 ? "catapult" : "ballista" });
    for (const g of m.gatehouses ?? []) for (const s of [-1, 1]) {
      const x = g.c[0] + (g.uy ? 0 : 0) + (g.ux === 0 ? s * (g.half + 0) : 0), y = g.c[1] + (g.ux !== 0 ? s * g.half : 0);
      if (rand() < 0.6) out.push({ x, y, ang: Math.atan2(g.uy, g.ux), type: "post" });
    }
    return;
  }
  (m.towers ?? []).forEach(([x, y], i) => {
    if (i % 2 || rand() < 0.25) return;
    const ang = Math.atan2(y - mid, x - mid); // смотрит наружу
    out.push({ x: x + 0.0, y: y + 0.0, ang, type: rand() < 0.55 ? "ballista" : "catapult" });
  });
  for (const r of m.ramparts ?? []) { // посты на длинных прямых участках стены
    if (r[2]?.gate) continue;
    const [p, q] = r, len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 14 || rand() > 0.35) continue;
    const ang = Math.atan2((p[1] + q[1]) / 2 - mid, (p[0] + q[0]) / 2 - mid);
    out.push({ x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, ang, type: rand() < 0.5 ? "post" : "ballista" });
  }
}

// ---------------------------------------------------------------- Постройки в глуши по биому
const WILD = {
  forest: ["hunter", "woodcamp", "shrine", "ruin", "stones"],
  plains: ["farmstead", "windmill", "camp", "stones", "ruin"],
  desert: ["sandruin", "oasiscamp", "deserted", "cave"],
  snow: ["icecave", "hunter", "snowmen", "camp"],
  mountain: ["mine", "cave", "cairn", "watch"],
  dead: ["ruin", "deserted", "stones", "graveyard"],
  fey: ["fairyring", "spring", "stones", "shrine"],
  beach: ["camp", "wreck", "hut"],
  water: []
};
export function wildStructures5(m, rand, own, count) {
  const N = m.N, kinds = WILD[groupOf5(own)] ?? WILD.plains;
  m.wild = [];
  if (!kinds.length) return;
  for (let n = 0; n < count; n++) {
    const kind = pick(rand, kinds);
    for (let tries = 0; tries < 80; tries++) {
      const x = between(rand, Math.round(50 * N / 500), N - Math.round(70 * N / 500) - (N < 500 ? 16 : 0)), y = between(rand, Math.round(50 * N / 500), N - Math.round(70 * N / 500) - (N < 500 ? 16 : 0));
      if (!m.canBuild(x, y, 16, 16, 3)) continue;
      const cx = x + 8, cy = y + 8, face = pick(rand, ["N", "S", "E", "W"]);
      switch (kind) {
        case "hunter": case "hut": { const hb = m.building(cx - 3, cy - 2, 7, 5, { face, role: "hut" }); m.put(cx + 5, cy, T.fire, true); m.npc.push({ role: "folk", x: hb.out[0], y: hb.out[1] }); (m.props ??= []).push([cx - 6, cy + 4, "rack"]); break; }
        case "woodcamp": m.put(cx, cy, T.fire, true); for (const [i, j] of [[-4, -3], [3, -3]]) m.fill(cx + i, cy + j, 3, 2, T.tent, true); (m.props ??= []).push([cx + 3, cy + 3, "logs"], [cx - 4, cy + 3, "logs"], [cx, cy + 5, "stumps"]); break;
        case "farmstead": { const hb = m.building(cx - 4, cy - 3, 9, 6, { face, role: "house" }); m.npc.push({ role: "folk", x: hb.out[0], y: hb.out[1] }); m.fill(cx + 6, cy - 3, 2, 2, T.hay, true); m.fill(cx + 6, cy, 2, 2, T.hay, true); break; }
        case "windmill": { m.building(cx - 3, cy - 3, 7, 7, { face, role: "mill" }); (m.props ??= []).push([cx + 0.5, cy + 0.5, "windmill"]); break; }
        case "camp": case "oasiscamp": m.put(cx, cy, T.fire, true); for (const [i, j] of [[-4, -3], [3, -3], [-1, 3]]) m.fill(cx + i, cy + j, 3, 2, T.tent, true); if (kind === "oasiscamp") for (let j = -2; j <= 2; j++) for (let i = 5; i <= 8; i++) m.put(cx + i, cy + j, T.water, true); break;
        case "sandruin": case "ruin": case "deserted":
          for (let k = 0; k < 4; k++) { const rx = cx - 6 + between(rand, 0, 8), ry = cy - 6 + between(rand, 0, 8); m.fill(rx, ry, between(rand, 3, 5), 1, T.ruin, true); m.fill(rx, ry, 1, between(rand, 2, 4), T.ruin, true); }
          for (let k = 0; k < 6; k++) m.put(cx - 6 + between(rand, 0, 12), cy - 6 + between(rand, 0, 12), T.rubble, true);
          break;
        case "cave": case "icecave": case "mine":
          m.fill(cx - 4, cy - 3, 9, 6, T.stone, true); m.fill(cx - 1, cy - 1, 3, 3, T.pit, true);
          if (kind === "mine") { (m.props ??= []).push([cx + 3, cy + 3, "cart"], [cx - 3, cy + 3, "beams"]); m.fill(cx, cy + 2, 1, 6, T.road, true); }
          if (kind === "icecave") for (let k = 0; k < 6; k++) m.put(cx - 5 + between(rand, 0, 10), cy - 4 + between(rand, 0, 8), T.ice, true);
          break;
        case "snowmen": for (let k = 0; k < 3; k++) (m.props ??= []).push([cx + k * 3 - 3, cy + (k % 2) * 2, "snowman"]); (m.props ??= []).push([cx, cy + 5, "sled"]); break;
        case "cairn": (m.props ??= []).push([cx, cy, "cairn"], [cx + 4, cy + 2, "cairn"]); break;
        case "watch": m.fill(cx - 3, cy - 3, 6, 6, T.cwall, true); (m.towers ??= []).push([cx, cy]); break;
        case "graveyard": for (let j = -4; j <= 4; j += 2) for (let i = -5; i <= 5; i += 2) if (rand() < 0.7) m.put(cx + i, cy + j, T.grave, true); break;
        case "fairyring": for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; m.put(Math.round(cx + Math.cos(a) * 5), Math.round(cy + Math.sin(a) * 5), T.giantcap, true); } break;
        case "spring": for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (i * i + j * j <= 9) m.put(cx + i, cy + j, T.water, true); for (let k = 0; k < 5; k++) m.put(cx + between(rand, -5, 5), cy + between(rand, -5, 5), T.crystal, true); break;
        case "wreck": (m.props ??= []).push([cx, cy, "wreck"]); break;
        case "stones": for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; m.fill(Math.round(cx + Math.cos(a) * 5), Math.round(cy + Math.sin(a) * 5), 1, 2, T.ruin, true); } m.fill(cx - 1, cy - 1, 3, 3, T.altar, true); break;
        default: m.fill(cx - 3, cy - 3, 7, 7, T.floor2, true); m.fill(cx - 1, cy - 1, 3, 2, T.altar, true);
      }
      m.wild.push({ kind, x: cx, y: cy });
      break;
    }
  }
}

// Направление на соседний водный гекс (индекс 0..5) или -1
export function waterSide(hex) {
  if (!hex) return -1;
  let best = -1;
  hex.n.forEach((t, k) => { if (best < 0 && groupOf5(t) === "water") best = k; });
  return best;
}
export const dirAngle = k => Math.atan2(HEX_DIRS[k][1], HEX_DIRS[k][0]);
