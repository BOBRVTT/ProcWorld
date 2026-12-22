// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Поведение жителей, зверей и опасных существ на открытой сцене. Работает только у мастера, раз в секунду (см. main.js).
//  - жители ходят по дорогам, открывают двери, заходят домой и в общественные здания, ночью спят, при опасности прячутся;
//  - травоядные пасутся стадом и убегают от героев;
//  - хищники, нежить и чудовища замечают героев, бегут к ним и, подойдя вплотную, вступают в бой (создают бой и вносят в него участников).
// Путь ищется по модели карты (клетки + стены домов), а перед каждым шагом проверяется настоящими стенами сцены.
import { walkSpeed, actorCr } from "./sys.js";
import { T } from "./gen.js";
import { notice, finish } from "./notice.js";
import { levelOf } from "./status.js";

const ID = "procworld";
const S = (key, fb) => { try { const v = game.settings.get(ID, key); return v === undefined ? fb : v; } catch (e) { return fb; } };
// Категории ИИ (у каждой свой выключатель в настройках)
const CATEGORY = { person: "aiPeople", post: "aiPeople", monster: "aiMonsters", undead: "aiMonsters", roamer: "aiMonsters", prey: "aiAnimals", beast: "aiPredators" };
export const CATEGORY_NAMES = { aiPeople: "Жители", aiMonsters: "Монстры и нежить", aiAnimals: "Животные", aiPredators: "Хищники" };
// Состояние системы ИИ для панели управления
const status = { state: "wait", lastTick: 0, tickMs: 0, active: 0, total: 0, errors: [], restarts: 0, scene: null, perToken: new Map() };
const tokenError = (t, err) => {
  status.errors.unshift({ at: Date.now(), token: t?.id, name: t?.name ?? "—", message: err?.message ?? String(err) });
  status.errors.length = Math.min(status.errors.length, 30);
  status.perToken.set(t?.id, { error: err?.message ?? String(err), at: Date.now() });
};
export function aiStatus() {
  const paused = S("aiPaused", false), off = !S("life", true);
  return { ...status, state: status.restarting ? "restart" : off || paused ? "pause" : status.failed ? "error" : status.state, paused, off, errors: status.errors.slice() };
}
// Сведения об одном NPC для панели
export function npcInfo(t) {
  const mem = mems.get(t.id), kind = mem?.kind ?? null;
  const goal = !mem ? "—" : mem.mode === "panic" ? "прячется" : mem.mode === "flee" ? "убегает" : mem.mode === "hunt" ? "преследует" : mem.mode === "search" ? "ищет героя"
    : mem.react ? "смотрит на героя" : mem.hurry ? "спешит домой" : mem.goal === "inside" ? "идёт в здание" : mem.goal === "out" ? "выходит" : mem.goal === "tavern" ? "идёт в таверну"
    : mem.path?.length ? "идёт" : mem.wait > 0 ? "ждёт" : "стоит";
  return { kind, goal, off: !!t.flags?.[ID]?.aiOff, error: status.perToken.get(t.id)?.error ?? null };
}
// Перезапуск: память ИИ, кэш путей и замки сбрасываются; NPC, их флаги (дом, работа, место) и состояние мира не трогаются
export function restartAI(tokenId = null) {
  if (tokenId) { mems.delete(tokenId); status.perToken.delete(tokenId); return; }
  status.restarting = true;
  mems.clear(); fleeOff.clear(); navs = new WeakMap(); busy = 0; fighting = 0; status.failed = false; status.perToken.clear(); status.restarts++;
  setTimeout(() => { status.restarting = false; }, 1500);
}
const rnd = n => Math.floor(Math.random() * n);
const chance = p => Math.random() < p;
const pickOne = a => a[rnd(a.length)];

// ---------------------------------------------------------------- Характер существ
const AGGR = /swarm|рой\b|wolf|волк|\bbear|медвед|boar|кабан|\blion|\bлев\b|panther|пантер|tiger|тигр|jackal|шакал|hyena|гиен|crocodile|крокодил|constrictor|удав|snake|змея|змей|scorpion|скорпион|spider|паук|axe beak|топороклюв|mastiff|мастиф|saber|саблезуб|yeti|йети|remorhaz|морхаз|rhinoceros|носорог|puma|пума|dire |лютый|giant|гигантск/i;
const PREY = /deer|олен|\belk|лось|moose|goat|коз|horse|лошад|\bконь|pony|пони|\bmule|\bмул|\box\b|bison|бизон|camel|верблюд|hare|заяц|sheep|овц|musk|овцебык|mammoth|мамонт|mastodon|мастодонт|reindeer|stag|seal|тюлен|walrus|морж|owl|сов[аы]|hawk|ястреб|eagle|орёл|орел|vulture|гриф|fox|лис[аы]|badger|барсук|weasel|ласк|frog|лягуш|toad|жаб|lizard|ящер|crab|краб|\brat\b|крыс|\bbat\b|летуч|rabbit|кролик|raven|ворон|crow|ворона/i;

// "flee" — убегает, "hostile" — нападает. Мастер может задать флаг procworld.temper = flee | hostile | calm
export function temperOf(name, cr = 0) {
  if (AGGR.test(name)) return "hostile";
  if (PREY.test(name)) return "flee";
  return cr < 0.25 ? "flee" : "hostile";
}

// Должности, которые стоят на своём месте (за прилавком, у печи), а не гуляют по посёлку
const POST = /^(торгов|тавернщ|трактирщ|повар|кузнец|мельни|старост|богослуж|волхв|жрец|правител|герцог|бургомистр|лорд|стражн|дворян)/i;
const POST_JOB = new Set(["merchant", "tavern", "cook", "smith", "miller", "elder", "ruler", "priest", "volkhv", "guard", "noble"]);
const PUBLIC = new Set(["tavern", "temple", "forge", "mill"]);

// ---------------------------------------------------------------- Навигация по модели карты
const ranks = o => { const c = new Float32Array(128); for (const [names, v] of o) for (const n of names.split(" ")) c[T[n]] = v; return c; };
const COST_PEOPLE = ranks([
  ["road plaza bridge floor floor2 door stairs dfloor trail steps", 1],
  ["grass dirt sand snow meadow desert ash feygrass hay ice scorched basalt cinder seabed", 1.4],
  ["forest deadwood feywood stone stream field crop bones grave ruin rubble conifer jungle mud mire seagrass", 2.5], ["garden coral", 3], ["swampwater bloodwater", 5]
]);
const COST_BEAST = ranks([
  ["grass dirt sand snow meadow desert ash feygrass forest deadwood feywood stone field crop garden hay bones grave ruin dfloor ice rubble conifer jungle mud mire scorched basalt cinder trail steps seabed seagrass", 1],
  ["road plaza bridge stream coral", 1.6], ["swampwater bloodwater", 3]
]);
const COST_DUN = ranks([["dfloor stairs door floor floor2 seabed seagrass", 1], ["bones abyss", 1.5], ["rubble water coral", 3]]);

let navs = new WeakMap();
export function navFor(model) {
  let nav = navs.get(model);
  if (nav) return nav;
  const N = model.N, dungeon = !!model.rooms;
  nav = { N, dungeon, extra: new Map(), edges: new Map(), bAt: new Int16Array(N * N).fill(-1), houses: [], pois: [], interior: [],
    inb: (x, y) => x >= 0 && y >= 0 && x < N && y < N };
  const cp = new Float32Array(N * N), cb = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    const t = model.g[i];
    if (dungeon) cp[i] = cb[i] = COST_DUN[t];
    else { cp[i] = COST_PEOPLE[t]; cb[i] = COST_BEAST[t]; }
  }
  nav.people = cp; nav.beast = cb;
  // стены домов и перегородок: целые отрезки вдоль линий сетки. Косые стены (городские) проверяются в игре настоящими стенами сцены.
  for (const w of model.walls ?? []) {
    const [x1, y1, x2, y2] = w.c;
    if (![x1, y1, x2, y2].every(Number.isInteger)) continue;
    if (y1 === y2) for (let x = Math.min(x1, x2); x < Math.max(x1, x2); x++) nav.edges.set(`h${x},${y1}`, w.door ? 2 : 1);
    else if (x1 === x2) for (let y = Math.min(y1, y2); y < Math.max(y1, y2); y++) nav.edges.set(`v${x1},${y}`, w.door ? 2 : 1);
  }
  (model.blds ?? []).forEach((b, bi) => {
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (model.inb(x, y)) nav.bAt[y * N + x] = bi;
    if (b.out) {
      if (b.role === "house") nav.houses.push(bi);
      nav.pois.push({ x: b.out[0], y: b.out[1], bi, pub: PUBLIC.has(b.role), role: b.role });
    }
    // клетки пола внутри: без клетки сразу за дверью, чтобы не загораживать вход
    const cells = [], [dx, dy] = b.door ?? [-9, -9], ins = { S: [0, -1], N: [0, 1], E: [-1, 0], W: [1, 0] }[b.face] ?? [0, 0];
    for (let y = b.y + 1; y < b.y + b.h - 1; y++) for (let x = b.x + 1; x < b.x + b.w - 1; x++) {
      const t = model.at(x, y);
      if ((t !== T.floor && t !== T.floor2) || (x === dx + ins[0] && y === dy + ins[1])) continue;
      const room = b.rooms?.find(r => x + 0.5 >= r.x && x + 0.5 <= r.x + r.w && y + 0.5 >= r.y && y + 0.5 <= r.y + r.h);
      cells.push([x, y, room?.kind ?? null]);
    }
    nav.interior[bi] = cells;
  });
  for (const k of ["market", "well", "tavern", "temple"]) if (model.places?.[k]) nav.pois.push({ x: model.places[k][0], y: model.places[k][1], bi: -1, pub: false, role: k });
  navs.set(model, nav);
  return nav;
}
const edgeKey = (x, y, nx, ny) => nx !== x ? `v${Math.max(x, nx)},${y}` : `h${x},${Math.max(y, ny)}`;

// A* по сетке (4 направления). Буферы общие, чтобы не выделять память на каждый поиск.
let ST, CL, G, PR, gen = 0;
class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) { let i = this.k.length; this.k.push(k); this.v.push(v); while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= k) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; } this.k[i] = k; this.v[i] = v; }
  pop() {
    const top = this.v[0], lk = this.k.pop(), lv = this.v.pop(), n = this.k.length;
    if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && this.k[c + 1] < this.k[c]) c++; if (this.k[c] >= lk) break; this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c; } this.k[i] = lk; this.v[i] = lv; }
    return top;
  }
}
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
export function findPath(nav, cost, sx, sy, tx, ty, { doors = false, budget = 4000 } = {}) {
  const N = nav.N;
  if (!nav.inb(sx, sy) || !nav.inb(tx, ty)) return null;
  if (!ST || ST.length < N * N) { ST = new Uint32Array(N * N); CL = new Uint32Array(N * N); G = new Float32Array(N * N); PR = new Int32Array(N * N); gen = 0; }
  gen++;
  const si = sy * N + sx, ti = ty * N + tx, heap = new Heap(), checkEdges = nav.edges.size || nav.extra.size; // extra: проход -> до какого тика считается закрытым
  ST[si] = gen; G[si] = 0; PR[si] = -1; heap.push(0, si);
  for (let n = 0; heap.size && n < budget; n++) {
    const i = heap.pop();
    if (CL[i] === gen) continue;
    CL[i] = gen;
    if (i === ti) {
      const out = [];
      for (let j = i; j !== si; j = PR[j]) out.push([j % N, (j / N) | 0]);
      return out.reverse();
    }
    const x = i % N, y = (i / N) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const ni = ny * N + nx;
      if (CL[ni] === gen) continue;
      let c = cost[ni];
      if (!c) { if (ni !== ti) continue; c = 1; }
      if (checkEdges) {
        const key = edgeKey(x, y, nx, ny), e = nav.edges.get(key);
        if ((nav.extra.get(key) ?? 0) > clock || e === 1 || (e === 2 && !doors)) continue;
        if (e === 2) c += 2;
      }
      const g = G[i] + c;
      if (ST[ni] !== gen || g < G[ni]) { ST[ni] = gen; G[ni] = g; PR[ni] = i; heap.push(g + Math.abs(nx - tx) + Math.abs(ny - ty), ni); }
    }
  }
  return null;
}

// ---------------------------------------------------------------- Состояние (в памяти мастера)
const mems = new Map();      // id токена -> память
const fleeOff = new Map();   // ключ стада -> общий для всех поворот направления бегства
const opened = new Map();    // id стены -> { scene, idle }: двери, которые открыли мы и должны закрыть
const doorCache = new WeakMap();
let clock = 0, busy = 0;

const cellOf = (t, size) => [Math.round(t.x / size), Math.round(t.y / size)];
const dims = t => [Math.max(1, Math.round(t.width)), Math.max(1, Math.round(t.height))];
const midOf = (t, size) => ({ x: t.x / size + t.width / 2, y: t.y / size + t.height / 2 });
function gapOf(a, b, size) {
  const [ax, ay] = cellOf(a, size), [aw, ah] = dims(a), [bx, by] = cellOf(b, size), [bw, bh] = dims(b);
  return Math.max(0, bx - (ax + aw), ax - (bx + bw), by - (ay + ah), ay - (by + bh));
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const alive = t => { const hp = t.actor?.system?.attributes?.hp?.value; return hp === undefined || hp > 0; };
const isDead = t => !alive(t) || !!t.actor?.statuses?.has?.("dead") || !!t.combatant?.defeated;
// Бой закончился, если выбиты все противники героев или все герои. Не удалённый мастером бой больше не держит токены.
function fightOver(c) {
  if (!c) return true;
  if (!c.started) return false;
  const side = x => x.actor?.type === "character" && x.actor.hasPlayerOwner;
  const down = x => x.defeated || !alive(x.token ?? x);
  const list = [...c.combatants];
  const foes = list.filter(x => !side(x)), pcs = list.filter(side);
  return !foes.length || !pcs.length || foes.every(down) || pcs.every(down);
}
const inFight = t => { const c = t.combatant?.combat; return !!c && !fightOver(c); };
const walkOf = t => walkSpeed(t.actor);

const blockedBy = (a, b, type = "move") => {
  try { return !!CONFIG.Canvas.polygonBackends[type].testCollision(a, b, { type, mode: "any" }); } catch (e) { return false; }
};

// ---------------------------------------------------------------- Двери
function doorsOf(scene) {
  const size = scene.grid.size;
  let c = doorCache.get(scene);
  if (!c || c.n !== scene.walls.size) {
    const map = new Map();
    for (const w of scene.walls) {
      if (!w.door) continue;
      const [x1, y1, x2, y2] = w.c.map(v => Math.round(v / size));
      if (y1 === y2) map.set(`h${Math.min(x1, x2)},${y1}`, w);
      else if (x1 === x2) map.set(`v${x1},${Math.min(y1, y2)}`, w);
    }
    doorCache.set(scene, c = { n: scene.walls.size, map });
  }
  return c.map;
}

// ---------------------------------------------------------------- Шаг по пути
function footprintFree(ctx, t, x, y) {
  const [w, h] = dims(t);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!ctx.nav.inb(x + i, y + j)) return false;
    const o = ctx.occ.get((y + j) * ctx.nav.N + x + i);
    if (o && o !== t.id) return false;
  }
  return true;
}
function setOcc(ctx, t, x, y, on) {
  const [w, h] = dims(t);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = (y + j) * ctx.nav.N + x + i; if (on) ctx.occ.set(k, t.id); else if (ctx.occ.get(k) === t.id) ctx.occ.delete(k); }
}

// "ok" — шагнули, "wait" — ждём (дверь открывается или клетка занята), "blocked" — пути нет
// Проход, по которому не пройти, помечается закрытым ненадолго (не навсегда): дверь могли отпереть, стену убрать, а ошибочная пометка не должна лишить жителей путей
function block(nav, key, ticks) { nav.extra.set(key, clock + ticks); }
function step(ctx, t, mem, cx, cy, nx, ny, { doors, solid }) {
  const { scene, size, nav } = ctx;
  if (!footprintFree(ctx, t, nx, ny)) return "wait";
  const key = edgeKey(cx, cy, nx, ny), e = nav.edges.get(key);
  if (e === 2) {
    const wall = doorsOf(scene).get(key);
    if (!doors || !wall) { block(nav, key, 60); return "blocked"; }
    const state = wall.ds;
    if (state === (CONST.WALL_DOOR_STATES?.LOCKED ?? 2)) { block(nav, key, 300); return "blocked"; } // запертую дверь не ломаем, но позже проверим снова: её могли отпереть
    if (state !== (CONST.WALL_DOOR_STATES?.OPEN ?? 1)) {
      ctx.doorOps.set(wall.id, { _id: wall.id, ds: CONST.WALL_DOOR_STATES?.OPEN ?? 1 });
      opened.set(wall.id, { scene, idle: 0 });
      return "wait";
    }
  } else {
    const half = { x: size / 2, y: size / 2 }, [w, h] = dims(t);
    const from = { x: cx * size + w * half.x, y: cy * size + h * half.y }, to = { x: nx * size + w * half.x, y: ny * size + h * half.y };
    if (blockedBy(from, to)) { block(nav, key, 120); return "blocked"; } // стена, которой нет в модели (косая или нарисованная мастером)
  }
  return "ok";
}

// Идём по mem.path не более n клеток за секунду и только по прямой (чтобы не срезать углы). Возвращает "moving" | "done" | "fail"
// С opts.run (погоня, бегство) можно пройти и поворот, если прямая от начала шага до новой клетки не задевает стен.
function advance(ctx, t, mem, speed, opts = {}) {
  if (!mem.path?.length) return "done";
  mem.acc = (mem.acc ?? 0) + speed;
  let n = Math.min(opts.run ? 6 : 3, Math.floor(mem.acc));
  if (n < 1) return "moving";
  mem.acc -= n;
  let [cx, cy] = cellOf(t, ctx.size), dir = null, moved = false, turned = false;
  const [w, h] = dims(t), centre = (x, y) => ({ x: (x + w / 2) * ctx.size, y: (y + h / 2) * ctx.size }), start = centre(cx, cy);
  while (n > 0 && mem.path.length) {
    const [nx, ny] = mem.path[0], d = [nx - cx, ny - cy];
    if (dir && (d[0] !== dir[0] || d[1] !== dir[1])) turned = true;
    if (turned && (!opts.run || blockedBy(start, centre(nx, ny)))) break;
    if (Math.abs(d[0]) + Math.abs(d[1]) !== 1) { mem.path = null; return "fail"; }
    const r = step(ctx, t, mem, cx, cy, nx, ny, opts);
    if (r === "blocked") { mem.path = null; return moved ? "moving" : "fail"; }
    if (r === "wait") { mem.stuck = (mem.stuck ?? 0) + 1; if (mem.stuck > 6) { mem.path = null; mem.stuck = 0; return "fail"; } break; }
    mem.stuck = 0;
    mem.path.shift(); dir = d; setOcc(ctx, t, cx, cy, false); cx = nx; cy = ny; setOcc(ctx, t, cx, cy, true); moved = true; n--;
  }
  if (moved) ctx.moves.set(t.id, { _id: t.id, x: cx * ctx.size, y: cy * ctx.size });
  return mem.path?.length ? "moving" : "done";
}

function planTo(ctx, t, mem, x, y, cost, opts = {}) {
  if (!opts.free) { if (ctx.paths <= 0) return false; ctx.paths--; } // повторные попытки одного и того же дела бюджет не тратят
  const [cx, cy] = cellOf(t, ctx.size);
  const p = findPath(ctx.nav, cost, cx, cy, x, y, { budget: 3000, ...opts });
  if (!p || p.length > (opts.max ?? 90)) return false;
  mem.path = p; mem.stuck = 0;
  return true;
}

// ---------------------------------------------------------------- Классификация
// Жители и стража поселения: ведут себя по статусу героев (см. status.js). Стража враждебна с уровня «преступник», остальные — только с «враг города».
const townie = (ctx, t) => ctx.town && !t.flags[ID].undead && (t.flags[ID].villager || t.flags[ID].job);
const townNeed = (ctx, t) => townie(ctx, t) ? (t.flags[ID].job === "guard" ? 2 : 4) : null;
function kindOf(t, ctx) {
  const f = t.flags?.[ID];
  if (!f?.slot) return null;
  const actorName = t.actor?.name ?? t.name, cr = actorCr(t.actor);
  if (f.temper === "calm") return null;
  if (f.undead) return "undead";
  if (townie(ctx, t)) {
    if (ctx.worst >= townNeed(ctx, t)) return "monster";
    if (!f.villager) return null; // стража, знать, жрецы: пока ни на кого не охотятся
  }
  if (f.villager) {
    const job = f.job ?? null;
    return (job ? POST_JOB.has(job) : POST.test(actorName)) ? "post" : "person";
  }
  if (f.group) return ["flee", "neutral"].includes(f.temper ?? temperOf(actorName, cr)) ? "prey" : "beast";
  if (f.roam) return t.disposition === -1 ? "monster" : "roamer";
  return t.disposition === -1 ? "monster" : null;
}
const HOSTILE = new Set(["undead", "beast", "monster"]);
// 0.50: мирные жители и животные далеко от всех героев (дальше FAR клеток) ходят раз в FAR_STEP тактов: каждый шаг токена
// пересылается всем игрокам и анимируется у каждого, а этих шагов никто не видит. Испуганные и спешащие домой ходят как обычно.
const FAR = 35, FAR_STEP = 3;
const PEACEFUL = new Set(["person", "post", "prey", "roamer"]);
const resting = (t, kind, mem, zone, size) => {
  if (!PEACEFUL.has(kind) || mem.hurry || ["panic", "flee", "hunt", "search"].includes(mem.mode)) return false;
  mem.beat ??= rnd(FAR_STEP);
  if (clock % FAR_STEP === mem.beat) return false;
  const m = midOf(t, size);
  return zone.length > 0 && zone.every(c => dist(c, m) > FAR);
};

// ---------------------------------------------------------------- Жители
function homeOf(ctx, mem, x, y) {
  if (mem.home !== undefined) return mem.home;
  let best = -1, bd = 40;
  for (const bi of ctx.nav.houses) { const b = ctx.model.blds[bi], d = Math.abs(b.out[0] - x) + Math.abs(b.out[1] - y); if (d < bd) { bd = d; best = bi; } }
  return (mem.home = best);
}
function interiorTarget(ctx, bi, kind) {
  const cells = ctx.nav.interior[bi] ?? [];
  const own = kind ? cells.filter(c => c[2] === kind) : [];
  const list = own.length ? own : cells;
  return list.length ? pickOne(list) : null;
}
const insideOf = (ctx, t) => { const [x, y] = cellOf(t, ctx.size); return ctx.nav.bAt[y * ctx.nav.N + x]; };

function goInside(ctx, t, mem, bi, kind, stay) {
  // до случайной клетки (например, кровати под мебелью) путь бывает закрыт, поэтому пробуем несколько проходимых, сначала нужного вида
  const N = ctx.nav.N, cells = (ctx.nav.interior[bi] ?? []).filter(c => ctx.nav.people[c[1] * N + c[0]]);
  const own = kind ? cells.filter(c => c[2] === kind) : [];
  const tries = [];
  for (const list of [own, cells]) {
    const left = list.filter(c => !tries.includes(c));
    for (let n = 0; n < 3 && left.length; n++) tries.push(left.splice(Math.floor(Math.random() * left.length), 1)[0]);
  }
  for (const [n, c] of tries.slice(0, 3).entries()) {
    if (planTo(ctx, t, mem, c[0], c[1], ctx.nav.people, { doors: true, max: 220, budget: 9000, free: n > 0 })) { mem.goal = "inside"; mem.stay = stay; return true; }
    if (ctx.paths < 0) break;
  }
  return false;
}
function goOut(ctx, t, mem, bi) {
  const b = ctx.model.blds[bi];
  if (!b?.out || !planTo(ctx, t, mem, b.out[0], b.out[1], ctx.nav.people, { doors: true })) return false;
  mem.goal = "out"; return true;
}

function react(ctx, t, mem, kind) {
  if (mem.mode === "panic" || !ctx.heroes.length || t.disposition < 0) { mem.react = null; return false; }
  const me = midOf(t, ctx.size);
  let h = null, hd = Infinity;
  for (const x of ctx.heroes) { const d = dist(midOf(x, ctx.size), me); if (d < hd) { hd = d; h = x; } }
  // занятый делом (идёт в здание или к работе) замечает только совсем близко
  const range = mem.path?.length && mem.goal ? ctx.reactRange * 0.6 : ctx.reactRange;
  if (!h || hd > range || blockedBy({ x: me.x * ctx.size, y: me.y * ctx.size }, { x: midOf(h, ctx.size).x * ctx.size, y: midOf(h, ctx.size).y * ctx.size }, "sight")) {
    if (mem.react) { mem.react = null; mem.wait = 1; }
    return false;
  }
  const lvl = ctx.level.get(h.id) ?? 1; // 0 — почитаемый, 1 — обычный, 2+ — подозрительный, 3+ — в розыске
  if (lvl >= 3 && kind === "person") { mem.react = null; return false; } // разыскиваемого сторонятся: этим займутся паника и стража
  if (!mem.react) { mem.react = { id: h.id, since: clock }; mem.savedPath = mem.path; mem.path = null; }
  const hc = midOf(h, ctx.size), rot = (Math.atan2(hc.y - me.y, hc.x - me.x) * 180 / Math.PI + 270) % 360;
  if (Math.abs(((t.rotation ?? 0) - rot + 540) % 360 - 180) > 20) {
    const mv = ctx.moves.get(t.id) ?? { _id: t.id };
    mv.rotation = Math.round(rot);
    ctx.moves.set(t.id, mv);
  }
  // почитаемого провожают взглядом дольше; через полминуты занятой житель возвращается к делам
  const patience = lvl === 0 ? 60 : kind === "post" ? 9999 : 30;
  if (clock - mem.react.since > patience) { mem.react = null; mem.path = mem.savedPath; mem.wait = 0; return false; }
  return true;
}

function person(ctx, t, mem, kind) {
  const f = t.flags[ID], [cx, cy] = cellOf(t, ctx.size);
  if (!mem.anchor) { mem.anchor = f.anchor ?? [cx, cy]; mem.leash = f.leash || (kind === "post" ? 2 : 0); }
  const home = homeOf(ctx, mem, mem.anchor[0], mem.anchor[1]), here = insideOf(ctx, t);
  // с темнотой жители бегом спешат домой: бросают дела, идут напрямик и быстрее обычного
  const hurry = ctx.night && kind === "person" && home >= 0 && here !== home && mem.mode !== "panic";
  if (hurry && !mem.hurry) { mem.hurry = true; mem.wait = 0; mem.path = null; mem.after = -1; if (!goInside(ctx, t, mem, home, "bed", 99999)) mem.wait = 3; }
  if (!hurry) mem.hurry = false;
  const speed = mem.mode === "panic" ? 1.8 : hurry ? 2.5 : ctx.walk;

  // испуг: рядом нежить, зверь или бой — бежим домой или прочь
  const danger = ctx.panic && ctx.threats.find(h => dist(h, midOf(t, ctx.size)) < 9);
  if (danger && kind === "person") {
    if (mem.mode !== "panic") {
      mem.mode = "panic"; mem.path = null; mem.calm = 0;
      if (!(home >= 0 && here !== home && goInside(ctx, t, mem, home, "bed", 99999))) {
        if (home >= 0 && here === home) mem.path = null; // уже дома: сидим тихо
        else { const away = fleeCell(ctx, t, danger, ctx.nav.people); if (away && planTo(ctx, t, mem, away[0], away[1], ctx.nav.people, { doors: true })) mem.goal = "flee"; }
      }
    }
    mem.calm = 0;
  } else if (mem.mode === "panic" && ++mem.calm > 8) { mem.mode = "idle"; mem.wait = 3; mem.stay = 6 + rnd(10); }
  if (mem.mode === "panic") { if (mem.path?.length) advance(ctx, t, mem, speed, { doors: true, run: true }); return; }

  // герой подошёл: житель останавливается и поворачивается к нему (с учётом репутации героя, расстояния и того, чем занят)
  if (ctx.react && !hurry && react(ctx, t, mem, kind)) return;
  if (mem.wait > 0) { mem.wait--; return; }
  if (mem.path?.length) {
    const r = advance(ctx, t, mem, speed, { doors: true, run: hurry });
    if (r === "moving") return;
    if (r === "fail") { mem.wait = 2 + rnd(4); return; }
    if (mem.goal === "inside") mem.wait = 4 + rnd(8);
    else mem.wait = 2 + rnd(7);
    mem.goal = null;
    return;
  }

  const inside = here >= 0;
  // ночь: дома, в постели (спальня, если она есть)
  if (ctx.night && kind === "person") {
    if (home >= 0 && here !== home) { if (!goInside(ctx, t, mem, home, "bed", 99999)) mem.wait = 10; return; }
    if (here === home) { mem.wait = 20 + rnd(40); if (chance(0.2)) goInside(ctx, t, mem, home, "bed", 99999); }
    return;
  }
  if (!ctx.night && (mem.stay ?? 0) >= 99999) mem.stay = rnd(5);
  if (kind === "post") { // за прилавком или у печи: переминаемся рядом со своим местом
    if (chance(0.25)) { const c = near(ctx, mem.anchor, mem.leash, ctx.nav.people); if (c) planTo(ctx, t, mem, c[0], c[1], ctx.nav.people, { doors: true, max: 12 }); }
    mem.wait = 5 + rnd(12);
    return;
  }
  // утро: выходим на улицу
  if (inside && (mem.stay ?? 0) <= 0 && goOut(ctx, t, mem, here)) return;
  if (inside) { // внутри бродим по дому, пока не пора выходить
    mem.stay = (mem.stay ?? 0) - 1;
    if (mem.stay > 0 && chance(0.4)) { const c = interiorTarget(ctx, here); if (c) planTo(ctx, t, mem, c[0], c[1], ctx.nav.people, { doors: true }); }
    mem.wait = 3 + rnd(8);
    return;
  }

  const spot = f.anchor ? (mem.leash >= 6 ? "field" : "yard") : "street";
  // вечер (по часам мира): часть жителей перед сном идёт в таверну
  if (ctx.evening && ctx.tavern && kind === "person" && !mem.tavernDone && chance(0.15)) {
    mem.tavernDone = true;
    const tv = ctx.nav.pois.find(p => p.role === "tavern" && p.bi >= 0) ?? ctx.nav.pois.find(p => p.role === "tavern");
    if (tv && (tv.bi >= 0 ? goInside(ctx, t, mem, tv.bi, null, 30 + rnd(60)) : planTo(ctx, t, mem, tv.x, tv.y, ctx.nav.people, { doors: true, max: 120 }))) { mem.goal = "tavern"; return; }
  }
  if (!ctx.evening) mem.tavernDone = false;
  if (spot === "street") {
    const r = Math.random();
    if (home >= 0 && r < 0.05 && goInside(ctx, t, mem, home, "living", 25 + rnd(40))) return;
    const [mx, my] = [cx, cy];
    const cand = ctx.nav.pois.filter(p => Math.abs(p.x - mx) + Math.abs(p.y - my) < 60 && Math.abs(p.x - mx) + Math.abs(p.y - my) > 4);
    if (cand.length) {
      const p = pickOne(cand);
      if (planTo(ctx, t, mem, p.x, p.y, ctx.nav.people, { doors: true, max: 100 })) {
        // дойдя до общественного здания, иногда заходим внутрь
        mem.after = p.pub && chance(0.5) ? p.bi : -1; return;
      }
    }
    mem.wait = 4 + rnd(8);
    return;
  }
  if (spot === "yard" && home >= 0 && chance(0.08) && goInside(ctx, t, mem, home, "living", 20 + rnd(50))) return;
  if (spot === "field") {
    const c = near(ctx, mem.anchor, mem.leash, ctx.nav.people, tt => tt === T.field || tt === T.crop);
    if (c && planTo(ctx, t, mem, c[0], c[1], ctx.nav.people, { max: 30 })) return;
    mem.wait = 3 + rnd(6); return;
  }
  if (chance(0.5)) { const c = near(ctx, mem.anchor, mem.leash || 4, ctx.nav.people); if (c && planTo(ctx, t, mem, c[0], c[1], ctx.nav.people, { doors: true, max: 20 })) return; }
  mem.wait = 3 + rnd(10);
}

// Случайная проходимая клетка рядом с точкой
function near(ctx, p, r, cost, okType = null) {
  for (let n = 0; n < 12; n++) {
    const x = Math.round(p[0] + (Math.random() * 2 - 1) * r), y = Math.round(p[1] + (Math.random() * 2 - 1) * r);
    if (!ctx.nav.inb(x, y) || !cost[y * ctx.nav.N + x] || ctx.occ.has(y * ctx.nav.N + x)) continue;
    if (okType && !okType(ctx.model.g[y * ctx.nav.N + x])) continue;
    return [x, y];
  }
  return null;
}
// Клетка в стороне от угрозы
function fleeCell(ctx, t, from, cost, spread = 1.2, off = 0) {
  const me = midOf(t, ctx.size), base = Math.atan2(me.y - from.y, me.x - from.x) + off;
  for (let n = 0; n < 10; n++) {
    const a = base + (Math.random() * 2 - 1) * spread * (n < 6 ? 1 : 2), r = 9 + Math.random() * 7;
    const x = Math.round(me.x + Math.cos(a) * r), y = Math.round(me.y + Math.sin(a) * r);
    if (ctx.nav.inb(x, y) && cost[y * ctx.nav.N + x] && !ctx.occ.has(y * ctx.nav.N + x)) return [x, y];
  }
  return null;
}

// ---------------------------------------------------------------- Звери: пасутся, а при виде героев убегают
function graze(ctx, t, mem, kind) {
  const f = t.flags[ID], [cx, cy] = cellOf(t, ctx.size);
  if (!mem.home) mem.home = f.anchor ?? [cx, cy];
  if (mem.wait > 0) { mem.wait--; return; }
  if (mem.path?.length) {
    const r = advance(ctx, t, mem, mem.catchup || 0.5, { run: !!mem.catchup });
    if (r === "moving") return;
    mem.catchup = false; mem.wait = 3 + rnd(9); return;
  }
  const lead = f.group ? ctx.leaders.get(f.group) : t;
  if (lead && lead !== t) {
    const lm = midOf(lead, ctx.size);
    const far = Math.hypot(lm.x - cx, lm.y - cy);
    if (far > 3.5) { // отбился от стада — возвращается, как бы далеко ни убежал
      const speed = far > 8 ? 2 : 1;
      const c = near(ctx, [lm.x, lm.y], 3, ctx.nav.beast);
      if (c && planTo(ctx, t, mem, c[0], c[1], ctx.nav.beast, { max: 250, budget: 12000 })) { mem.catchup = speed; return; }
      // целиком путь не нашёлся: идём частями в сторону стада
      const k = Math.min(1, 15 / far), w = near(ctx, [cx + (lm.x - cx) * k, cy + (lm.y - cy) * k], 4, ctx.nav.beast);
      if (w && planTo(ctx, t, mem, w[0], w[1], ctx.nav.beast, { max: 60 })) { mem.catchup = speed; return; }
      mem.wait = 2; return;
    }
    if (chance(0.3)) { const c = near(ctx, [lm.x, lm.y], 3, ctx.nav.beast); if (c) planTo(ctx, t, mem, c[0], c[1], ctx.nav.beast, { max: 8 }); }
    mem.wait = 2 + rnd(8); return;
  }
  // вожак: неспешно переходит на новое пастбище недалеко от прежнего
  if (chance(0.6)) { const c = near(ctx, mem.home, 6, ctx.nav.beast); if (c && planTo(ctx, t, mem, c[0], c[1], ctx.nav.beast, { max: 14 })) return; }
  mem.wait = 4 + rnd(10);
}

function prey(ctx, t, mem) {
  const f = t.flags[ID], key = (ctx.solo ? null : f.group) ?? t.id; // key: кто пугается и бежит вместе
  const safe = game.settings.get(ID, "fleeDistance") / (ctx.scene.grid.distance || 5), me = midOf(t, ctx.size);
  let scare = ctx.scared.get(key);
  // потеряли героя из виду, но ещё не отбежали на заданное расстояние (не дольше минуты)
  if (!scare && mem.mode === "flee" && mem.calm++ < 60) {
    const h = ctx.heroes.find(x => x.id === mem.from);
    if (h) scare = { ...midOf(h, ctx.size), id: h.id };
  } else if (scare) mem.calm = 0;
  if (scare && dist(scare, me) >= safe) scare = null; // отбежали достаточно
  if (scare) {
    if (mem.mode !== "flee") { mem.mode = "flee"; mem.path = null; mem.acc = 0; }
    mem.from = scare.id;
    if (!fleeOff.has(key)) fleeOff.set(key, (Math.random() * 2 - 1) * 0.6); // всё стадо бежит в одну сторону
    if (!mem.path?.length || Math.random() < 0.15) { const c = fleeCell(ctx, t, scare, ctx.nav.beast, 0.3, fleeOff.get(key)); if (c) planTo(ctx, t, mem, c[0], c[1], ctx.nav.beast, { max: 40 }); }
    const run = Math.min(6, game.settings.get(ID, "fleeSpeed") * walkOf(t) / 30);
    if (mem.path?.length) advance(ctx, t, mem, run, { run: true });
    else greedyAway(ctx, t, mem, scare, run);
    return;
  }
  if (mem.mode === "flee") {
    fleeOff.delete(key);
    mem.mode = "graze"; mem.path = null; mem.from = null; mem.catchup = false; mem.home = cellOf(t, ctx.size); mem.wait = 3 + rnd(5);
  }
  graze(ctx, t, mem, "prey");
}
// Запасной вариант, если путь не нашёлся: шаг в соседнюю клетку, самую дальнюю от угрозы
function greedyAway(ctx, t, mem, from, speed) {
  let [cx, cy] = cellOf(t, ctx.size), bd = dist(from, midOf(t, ctx.size));
  const path = [];
  while (path.length < Math.ceil(speed)) {
    let best = null;
    for (const [dx, dy] of DIRS) {
      const x = cx + dx, y = cy + dy;
      if (!ctx.nav.inb(x, y) || !ctx.nav.beast[y * ctx.nav.N + x] || !footprintFree(ctx, t, x, y)) continue;
      const d = Math.hypot(x + t.width / 2 - from.x, y + t.height / 2 - from.y) + Math.random() * 0.3;
      if (d > bd) { bd = d; best = [x, y]; }
    }
    if (!best) break;
    path.push(best); [cx, cy] = best;
  }
  if (!path.length) return;
  mem.path = path;
  advance(ctx, t, mem, speed, { run: true });
  mem.path = null; // в следующий тик снова попробуем найти настоящий путь
}

// ---------------------------------------------------------------- Хищники, нежить, чудовища
// Поиск: идём к тому месту, где герой был замечен последним — в его район, не точно к нему
function search(ctx, t, mem, need) {
  const me = midOf(t, ctx.size), prey = ctx.heroes.filter(h => ctx.level.get(h.id) >= need);
  if (!prey.length) return;
  const h = prey.sort((p, q) => dist(midOf(p, ctx.size), me) - dist(midOf(q, ctx.size), me))[0];
  if (!mem.path?.length || ++mem.age > 8) {
    mem.age = 0; mem.mode = "search";
    const hc = midOf(h, ctx.size), spot = near(ctx, [hc.x, hc.y], 12, ctx.nav.people);
    if (!spot || !planTo(ctx, t, mem, spot[0], spot[1], ctx.nav.people, { doors: true, budget: 9000, max: 150 })) { mem.path = null; return; }
  }
  advance(ctx, t, mem, 1.6, { doors: true });
}

function hostile(ctx, t, mem, kind) {
  let target = ctx.aggro.get(t.id);
  // дальность погони: дальше неё бросает преследование
  const chase = (kind === "beast" ? ctx.predChase : ctx.monChase);
  if (target && chase && dist(midOf(target, ctx.size), mem.huntFrom ?? midOf(t, ctx.size)) > chase) { target = null; ctx.aggro.delete(t.id); }
  // раненый хищник вне боя отступает от героев
  const hp = t.actor?.system?.attributes?.hp;
  if (kind === "beast" && ctx.wounded > 0 && hp?.max && hp.value / hp.max * 100 < ctx.wounded && ctx.heroes.length) {
    const me = midOf(t, ctx.size), h = ctx.heroes.map(x => midOf(x, ctx.size)).sort((a, b) => dist(a, me) - dist(b, me))[0];
    if (h && dist(h, me) < 20) {
      ctx.aggro.delete(t.id); mem.mode = "retreat";
      if (!mem.path?.length) { const c = fleeCell(ctx, t, h, ctx.nav.beast); if (c) planTo(ctx, t, mem, c[0], c[1], ctx.nav.beast, { max: 40 }); }
      if (mem.path?.length) advance(ctx, t, mem, 2, { run: true });
      return;
    }
  }
  if (target) {
    if (mem.mode !== "hunt") mem.huntFrom = midOf(t, ctx.size);
    mem.mode = "hunt"; mem.lost = 0;
    if (gapOf(t, target, ctx.size) <= 1) { ctx.engage.push(t); return; } // подошли вплотную — бой
    const tc = cellOf(target, ctx.size);
    if (!mem.path?.length || ++mem.age > 3 || mem.goalCell?.[0] !== tc[0] || mem.goalCell?.[1] !== tc[1]) {
      mem.age = 0; mem.goalCell = tc;
      const cost = kind === "beast" ? ctx.nav.beast : ctx.nav.people;
      if (!planTo(ctx, t, mem, tc[0], tc[1], cost, { doors: kind !== "beast", budget: 9000, max: 150 })) mem.path = null;
    }
    const speed = Math.min(4.5, Math.max(1.5, walkOf(t) / 30 * 2.5));
    if (mem.path?.length) advance(ctx, t, mem, speed, { doors: kind !== "beast", run: true });
    return;
  }
  if (mem.mode === "hunt") { // потеряли героя из виду: постояли и успокоились
    if (++mem.lost > 8) { mem.mode = "idle"; mem.path = null; mem.home = cellOf(t, ctx.size); mem.huntFrom = null; }
    return;
  }
  const need = townNeed(ctx, t);
  if (need !== null) { // стража и горожане: с «в розыске» стража ищет героя по поселению, с «враг города» ищут все
    if (ctx.worst >= (t.flags[ID].job === "guard" ? 3 : 4)) search(ctx, t, mem, need);
    return;
  }
  if (kind === "beast" || kind === "roamer") graze(ctx, t, mem, kind);
  else if (kind === "monster" && t.flags[ID].roam && ctx.roam && chance(0.1)) graze(ctx, t, mem, kind);
}

// ---------------------------------------------------------------- Бой
let fighting = 0;
const timeout = (p, ms, what) => {
  let timer;
  const wait = new Promise(r => { timer = setTimeout(() => { console.warn(ID, `${what}: нет ответа ${ms / 1000} с, продолжаем`); r(); }, ms); });
  return Promise.race([p, wait]).finally(() => clearTimeout(timer));
};
async function startFight(ctx, attackers) {
  const mode = game.settings.get(ID, "autoCombat");
  if (mode === "off" || (fighting && Date.now() - fighting < 30000)) return; // защита от повторов; зависшая попытка через 30 с отпускается
  fighting = Date.now();
  try {
    const { scene, size } = ctx, first = attackers[0], me = midOf(first, size);
    const heroes = ctx.heroes.filter(h => !inFight(h) && dist(midOf(h, size), me) <= 10);
    const joined = ctx.heroes.filter(h => inFight(h) && dist(midOf(h, size), me) <= 10);
    const mates = [...ctx.aggro.keys()].map(id => scene.tokens.get(id)).filter(m => m && !inFight(m) && !isDead(m) && dist(midOf(m, size), me) <= 15);
    const all = [...new Set([...attackers, ...mates, ...heroes])];
    let combat = joined[0]?.combatant?.combat ?? game.combats.find(c => c.scene?.id === scene.id && c.started && !fightOver(c))
      ?? game.combats.find(c => c.scene?.id === scene.id && !c.started);
    const fresh = !combat;
    if (!combat) combat = await Combat.create({ scene: scene.id, active: true });
    const have = new Set(combat.combatants.map(c => c.tokenId));
    await combat.createEmbeddedDocuments("Combatant", all.filter(t => !have.has(t.id)).map(t => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId, hidden: t.hidden })));
    if (mode === "start") {
      try { await timeout(combat.rollAll(), 15000, "инициатива"); } catch (e) { try { await timeout(combat.rollNPC(), 8000, "инициатива NPC"); } catch (e2) { console.warn(ID, "инициатива", e2); } }
      if (!combat.started) await timeout(combat.startCombat(), 8000, "старт боя");
    }
    const names = [...new Set(attackers.map(t => t.name))].join(", ");
    ChatMessage.create({ content: `<p><strong>${names}</strong> ${attackers.length > 1 ? "нападают" : "нападает"} на героев!</p>`, speaker: { alias: "ProcWorld" } });
    if (fresh) combat.activate?.();
  } catch (err) { console.error(ID, "бой:", err); }
  finally { fighting = 0; }
}

// ---------------------------------------------------------------- Главный цикл
export async function lifeTick(scene, model) {
  if (!game.users.activeGM?.isSelf || game.paused || !scene || !model) return;
  if (!game.settings.get(ID, "life") || S("aiPaused", false)) return;
  if (busy && Date.now() - busy < 10000) return; // тик ещё идёт; если завис больше 10 с — отпускаем замок
  const mine = busy = Date.now();
  try { await run(scene, model); status.failed = false; status.state = status.active ? "run" : "wait"; }
  catch (err) { console.error(ID, "жизнь:", err); status.failed = true; tokenError(null, err); }
  finally { if (busy === mine) busy = 0; status.tickMs = Date.now() - mine; status.lastTick = Date.now(); status.scene = scene.id; }
}

let lastWorst = null;
const rotate = list => { const o = clock % Math.max(1, list.length); return o ? list.slice(o).concat(list.slice(0, o)) : list; };
const nightSeen = new Map(); // сцена -> было ли темно в прошлый раз
async function run(scene, model) {
  clock++;
  const size = scene.grid.size, nav = navFor(model);
  const everyone = scene.tokens.filter(t => t.actor?.type === "character" && t.actor.hasPlayerOwner && !t.hidden); // и павшие: жизнь вокруг них продолжается
  const heroes = everyone.filter(alive);                                                                          // цели — только живые
  const level = new Map(everyone.map(h => [h.id, levelOf(h.actorId)]));
  const ctx = { scene, model, nav, size, heroes, level, worst: level.size ? Math.max(...level.values()) : 1, town: ["city", "village"].includes(scene.flags?.[ID]?.poi), moves: new Map(), doorOps: new Map(), occ: new Map(), paths: 16, threats: [], aggro: new Map(),
    scared: new Map(), leaders: new Map(), engage: [], solo: game.settings.get(ID, "noticeMode") === "each", night: (scene.environment?.darknessLevel ?? 0) >= 0.6 };
  const unit = scene.grid.distance || 5, hour = ((game.time?.worldTime ?? 0) % 86400 + 86400) % 86400 / 3600;
  Object.assign(ctx, { paths: S("aiPaths", 16), walk: S("aiPeopleSpeed", 1), panic: S("aiPeoplePanic", true), react: S("aiPeopleReact", true),
    reactRange: S("aiPeopleReactRange", 10) / unit, tavern: S("aiPeopleTavern", true), evening: !ctx.night && hour >= 18 && hour < 23,
    roam: S("aiMonsterRoam", true), monChase: S("aiMonsterChase", 150) / unit, predChase: S("aiPredatorChase", 120) / unit,
    wounded: S("aiPredatorWounded", 25), pack: S("aiPredatorPack", true), flee: S("aiAnimalFlee", true) });
  const enabled = Object.fromEntries(Object.keys(CATEGORY_NAMES).map(k => [k, S(k, true)]));

  const wasNight = nightSeen.get(scene.id);
  nightSeen.set(scene.id, ctx.night);
  if (wasNight === false && ctx.night && heroes.length) ChatMessage.create({ content: "<p><em>Темнеет. Жители спешат по домам, а опасные существа в темноте видят дальше.</em></p>", speaker: { alias: "ProcWorld" } });

  closeDoors(ctx);
  if (!heroes.length && !everyone.length) { await flush(ctx); return; }
  const hunt = game.settings.get(ID, "undeadHunt"), active = [];
  const ids = new Set();
  for (const t of scene.tokens) {
    ids.add(t.id);
    const [w, h] = dims(t), [x, y] = cellOf(t, size);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) ctx.occ.set((y + j) * nav.N + x + i, t.id);
  }
  for (const id of mems.keys()) if (!ids.has(id)) mems.delete(id);

  // кто здесь живёт своей жизнью (только рядом с героями: далёкие замирают, чтобы не грузить сцену)
  const zone = everyone.map(h => midOf(h, size));
  // стадо собирается вокруг того, рядом с кем больше всего своих (при равенстве — вокруг меньшего номера)
  const herds = new Map(), strays = new Set();
  for (const t of scene.tokens) {
    const g = t.flags?.[ID]?.group;
    if (!g || t.hidden || isDead(t) || inFight(t)) continue;
    if (!herds.has(g)) herds.set(g, []);
    herds.get(g).push(t);
  }
  for (const [g, list] of herds) {
    const near6 = t => list.filter(o => dist(midOf(t, size), midOf(o, size)) <= 6).length;
    const lead = list.map(t => [t, near6(t)]).sort((a, b) => b[1] - a[1] || (a[0].flags[ID].idx ?? 0) - (b[0].flags[ID].idx ?? 0))[0][0];
    ctx.leaders.set(g, lead);
    for (const t of list) if (dist(midOf(t, size), midOf(lead, size)) > 3.5) strays.add(t.id);
  }
  const radius = S("aiRadius", 70);
  status.total = 0;
  for (const t of scene.tokens) {
    const kind = kindOf(t, ctx);
    if (!kind || t.hidden) continue;
    status.total++;
    if (!enabled[CATEGORY[kind]] || t.flags[ID].aiOff) continue; // категория выключена или NPC приостановлен мастером
    if (mems.get(t.id)?.kind !== undefined && mems.get(t.id).kind !== kind) mems.delete(t.id); // роль сменилась (статус героев): начинаем с чистого листа
    if (isDead(t)) { mems.delete(t.id); continue; }                                  // убитые больше не ходят
    if (inFight(t)) { if (HOSTILE.has(kind) && !townie(ctx, t)) ctx.threats.push(midOf(t, size)); continue; } // в идущем бою ходы решает мастер
    // мастер сам передвинул токен: ИИ не спорит, а продолжает с нового места после короткой паузы
    const mm = mems.get(t.id);
    if (mm?.last && (mm.last[0] !== t.x || mm.last[1] !== t.y)) {
      const f0 = t.flags[ID], c0 = cellOf(t, size);
      mems.set(t.id, { age: 0, kind, last: [t.x, t.y], anchor: c0, leash: f0.leash || (kind === "post" ? 2 : 0), home: kind === "person" || kind === "post" ? undefined : c0, wait: 6 });
      continue;
    }
    const m = midOf(t, size);
    if (!strays.has(t.id) && !zone.some(c => Math.abs(c.x - m.x) < radius && Math.abs(c.y - m.y) < radius)) continue;
    active.push([t, kind]);
    if (HOSTILE.has(kind) && (kind !== "undead" || hunt) && !townie(ctx, t)) ctx.threats.push(m); // горожане не пугаются своих
  }
  // замечают ли героев: звери пугаются, хищники и чудовища нападают, группа действует заодно
  const contacts = new Set();
  for (const [t, kind] of rotate(active)) { // каждый тик с другого токена, чтобы бюджет путей не доставался одним и тем же
    const m = midOf(t, size), f = t.flags[ID], need = townNeed(ctx, t);
    if (kind !== "prey" && !(HOSTILE.has(kind) && (kind !== "undead" || hunt))) continue;
    let mem = mems.get(t.id);
    if (!mem) mems.set(t.id, mem = { age: 0, kind });
    const at = h => { const p = midOf(h, size); return { x: p.x * size, y: p.y * size }; };
    const best = await notice({ token: t, mem, sight: kind !== "prey" && ctx.night ? game.settings.get(ID, "nightSight") : 1,
      gap: h => gapOf(t, h, size),
      loud: inFight,
      dist: h => dist(m, midOf(h, size)),
      sees: h => !blockedBy({ x: m.x * size, y: m.y * size }, at(h), "sight")
    }, need === null ? heroes : heroes.filter(h => ctx.level.get(h.id) >= need), contacts);
    if (!best) continue;
    if (kind === "prey" && !ctx.flee) continue; // животные не боятся героев
    if (kind === "prey") ctx.scared.set((ctx.solo ? null : f.group) ?? t.id, { ...midOf(best, size), id: best.id });
    else { ctx.aggro.set(t.id, best); if (f.group && !ctx.solo) { ctx.groupAggro ??= new Map(); ctx.groupAggro.set(f.group, best); } }
  }
  finish(contacts);
  if (clock % 100 === 0) for (const [key, until] of nav.extra) if (until <= clock) nav.extra.delete(key);
  if (ctx.town && (clock % 10 === 1 || ctx.worst !== lastWorst)) { // настроение жителей и стражи показывает цвет токена
    lastWorst = ctx.worst;
    const want = t => { const guard = t.flags[ID].job === "guard"; return ctx.worst === 0 ? 1 : ctx.worst === 1 ? 0 : guard ? -1 : ctx.worst >= 4 ? -1 : 0; };
    const ups = scene.tokens.filter(t => t.flags?.[ID]?.slot && townie(ctx, t) && !isDead(t) && t.disposition !== want(t)).map(t => ({ _id: t.id, disposition: want(t) }));
    if (ups.length) scene.updateEmbeddedDocuments("Token", ups).catch(err => console.error(ID, "отношение жителей:", err));
  }
  for (const [t, kind] of active) { // стая нападает вместе
    const g = t.flags[ID].group;
    if (g && ctx.pack && kind === "beast" && !ctx.aggro.has(t.id) && ctx.groupAggro?.has(g)) ctx.aggro.set(t.id, ctx.groupAggro.get(g));
  }

  for (const [t, kind] of rotate(active)) {
    let mem = mems.get(t.id);
    if (!mem) mems.set(t.id, mem = { age: 0, kind });
    mem.last ??= [t.x, t.y];
    if (!ctx.scared.has(t.id) && !ctx.scared.has(t.flags[ID].group) && resting(t, kind, mem, zone, size)) continue;
    try {
      if (kind === "person" || kind === "post") person(ctx, t, mem, kind);
      else if (kind === "prey") prey(ctx, t, mem);
      else hostile(ctx, t, mem, kind);
    } catch (err) { console.error(ID, "ИИ токена", t.name, err); tokenError(t, err); mems.delete(t.id); continue; } // сбой у одного не останавливает остальных
    // по приходе к зданию иногда заходим внутрь
    if (mem.after >= 0 && mem.after !== undefined && !mem.path?.length && (kind === "person")) {
      const bi = mem.after; mem.after = -1;
      goInside(ctx, t, mem, bi, null, 12 + rnd(30));
    }
  }
  status.active = active.length;
  await flush(ctx);
  if (ctx.engage.length) startFight(ctx, ctx.engage).catch(err => console.error(ID, "бой:", err)); // не ждём: тик не зависит от боя
}

async function flush(ctx) {
  if (ctx.doorOps.size) await ctx.scene.updateEmbeddedDocuments("Wall", [...ctx.doorOps.values()]);
  if (ctx.moves.size) {
    await ctx.scene.updateEmbeddedDocuments("Token", [...ctx.moves.values()]);
    for (const u of ctx.moves.values()) { const m = mems.get(u._id); if (m && u.x !== undefined) m.last = [u.x, u.y]; } // чтобы отличать свои шаги от рук мастера
  }
}

// Двери, которые открыли мы, закрываем, когда рядом никого нет
function closeDoors(ctx) {
  const { scene, size } = ctx, close = [];
  for (const [id, rec] of opened) {
    if (rec.scene !== scene) continue;
    const w = scene.walls.get(id);
    if (!w || w.ds !== (CONST.WALL_DOOR_STATES?.OPEN ?? 1)) { opened.delete(id); continue; }
    const mx = (w.c[0] + w.c[2]) / 2 / size, my = (w.c[1] + w.c[3]) / 2 / size;
    const busyDoor = scene.tokens.some(t => { const m = midOf(t, size); return Math.hypot(m.x - mx, m.y - my) < 1.7; });
    rec.idle = busyDoor ? 0 : rec.idle + 1;
    if (rec.idle >= 3) { close.push({ _id: id, ds: CONST.WALL_DOOR_STATES?.CLOSED ?? 0 }); opened.delete(id); }
  }
  for (const c of close) ctx.doorOps.set(c._id, c);
}
