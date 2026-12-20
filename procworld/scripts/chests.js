// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Контейнеры с добычей: сундуки, окованные ларцы, брошенные рюкзаки, мешки, ящики, бочки, останки и скрытые тайники.
// Каждый — актор в папке «Сундуки и лут» своего места, на токене нарисованная текстура (assets/containers).
import { isDnd, itemIndexFields, priceGp, rarityOf, withCoins, chestType, chestSystem, passiveSearch } from "./sys.js";
import { seeded, hashStr, between, pick } from "./rng.js";
import { chestCell } from "./art.js";
import { T } from "./gen.js";
import { placeFolder, readHex } from "./life.js";
import { selectedPacks } from "./packs.js";
import { rollContainer } from "./loot.js";
const ID = "procworld", DIR = `modules/${ID}/assets/containers/`;
const NAMES = { house: "в доме", tavern: "в таверне", temple: "в храме", forge: "в кузнице", barracks: "в казарме", keep: "в замке", mill: "на мельнице", hut: "в хижине" };

// name — как зовётся, scale — размер картинки в клетке
export const KINDS = {
  chest: { name: "Сундук", scale: 1 }, strongbox: { name: "Окованный ларь", scale: 1 }, backpack: { name: "Брошенный рюкзак", scale: 0.85 },
  sack: { name: "Мешок", scale: 0.8 }, crate: { name: "Ящик", scale: 0.95 }, barrel: { name: "Бочка", scale: 0.95 },
  stash: { name: "Тайник", scale: 1 }, hatch: { name: "Тайник под половицей", scale: 1 }, remains: { name: "Останки путешественника", scale: 1 }
};
const img = type => `${DIR}${type}.png`;
const LAND = new Set([T.grass, T.dirt, T.sand, T.snow, T.desert, T.meadow, T.road, T.ash, T.feygrass].filter(t => t !== undefined));

// Свободные клетки под открытым небом: не у зданий, не у входа, не вплотную друг к другу
function outdoors(m, rand, count, used, gap = 3) {
  const out = [], lo = Math.floor(m.N * 0.12), hi = Math.floor(m.N * 0.88);
  for (let t = 0; t < 700 && out.length < count; t++) {
    const x = between(rand, lo, hi), y = between(rand, lo, hi);
    if (!LAND.has(m.at(x, y))) continue;
    if (m.start && Math.hypot(x - m.start[0], y - m.start[1]) < 8) continue;
    if (m.blds.some(b => x >= b.x - 2 && x < b.x + b.w + 2 && y >= b.y - 2 && y < b.y + b.h + 2)) continue;
    if ([...used, ...out].some(u => Math.hypot(u.x - x, u.y - y) < gap)) continue;
    out.push({ x, y });
  }
  return out;
}
// Углы здания, не у двери
function corners(b) {
  return [[b.x + 1, b.y + 1], [b.x + b.w - 2, b.y + 1], [b.x + 1, b.y + b.h - 2], [b.x + b.w - 2, b.y + b.h - 2]]
    .filter(c => Math.abs(c[0] - b.door[0]) + Math.abs(c[1] - b.door[1]) > 1).map(([x, y]) => ({ x, y }));
}
const shuffled = (rand, list) => list.map(v => [rand(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);

// Все контейнеры места. type: см. KINDS; hidden — тайник, скрытый от игроков; rich 1–4 — богатство
export function containerSpots(m, seed, kind) {
  const rand = seeded(seed, m.N, 515), spots = [], taken = (x, y) => spots.some(s => s.x === x && s.y === y);
  const add = s => { if (!taken(s.x, s.y)) spots.push(s); return s; };
  const hide = s => { s.hidden = true; s.dc = 10 + 2 * s.rich + between(rand, 0, 2); return s; };

  if (kind === "dungeon" && m.spots5) return m.spots5.map(s => ({ ...s })); // подземелья 0.40: тайники и богатство по этажу
  if (kind === "dungeon" && !m.rooms) kind = "wild"; // гекс со входом в подземелье: сундуки как в глуши (комнат на поверхности нет)
  if (kind === "dungeon") {
    for (const r of m.rooms.slice(1)) {
      const cell = () => { for (let t = 0; t < 12; t++) { const c = { x: r.x + between(rand, 0, r.w - 1), y: r.y + between(rand, 0, r.h - 1) }; if (!taken(c.x, c.y)) return c; } return null; };
      const where = "в подземелье";
      if (rand() < 0.35) add({ x: r.x, y: r.y, type: rand() < 0.45 ? "strongbox" : "chest", name: where, rich: 3 });
      const roll = rand(), c = cell();
      if (!c) continue;
      if (roll < 0.2) add(hide({ ...c, type: "stash", name: where, rich: 3 }));
      else if (roll < 0.35) add({ ...c, type: pick(rand, ["crate", "barrel", "sack"]), name: where, rich: 2 });
      else if (roll < 0.47) { // погибший искатель приключений: останки и рядом его рюкзак
        add({ ...c, type: "remains", name: where, rich: 3 });
        add({ x: c.x + (c.x < r.x + r.w - 1 ? 1 : -1), y: c.y, type: "backpack", name: where, rich: 2 });
      }
    }
    return spots;
  }

  // здания: сундуки (как раньше), затем мешки, ящики, бочки и тайники под половицей
  const town = kind === "city" || kind === "village";
  const plan = kind === "city" ? { chests: 20, extra: 8, hatch: 2, stash: 2, pack: 2, rem: 0 } : kind === "village" ? { chests: 10, extra: 4, hatch: 1, stash: 1, pack: 1, rem: 0 }
    : { chests: 10, extra: 2, hatch: 1, stash: between(rand, 1, 3), pack: between(rand, 1, 3), rem: between(rand, 0, 2) + (m.dead ? 1 : 0) };
  if (m.mega) for (const k in plan) plan[k] *= 2; // мегаполис: вдвое больше
  const main = m.blds.filter(b => b.role && b.role !== "house" && !b.build); // постройки героев не трогаем
  const rest = m.blds.filter(b => (!b.role || b.role === "house") && !b.build).map(b => [rand(), b]).sort((a, b) => a[0] - b[0]);
  for (const b of [...main, ...rest.filter(([n]) => n < 0.3).map(([, b]) => b)].slice(0, plan.chests)) {
    const rich = b.role === "keep" ? 4 : b.role && b.role !== "house" ? 2 : 1;
    add({ ...chestCell(b, seed), type: rich === 4 ? "strongbox" : "chest", name: NAMES[b.role] ?? "в доме", rich });
  }
  for (const w of m.wild ?? []) {
    if (w.kind !== "hut") add({ x: w.x + 2, y: w.y + 2, type: "chest", name: "в глуши", rich: 2 }); // сундук хижины уже стоит в её углу
    if (w.kind === "camp") { // в лагере брошены вещи
      add({ x: w.x + 2, y: w.y + 1, type: "backpack", name: "в лагере", rich: 2 }); add({ x: w.x - 2, y: w.y + 1, type: "sack", name: "в лагере", rich: 1 });
    }
  }
  let extra = 0, hatch = 0;
  for (const b of shuffled(rand, m.blds)) {
    const free = corners(b).filter(c => !taken(c.x, c.y));
    if (!free.length) continue;
    const role = b.role ?? "house";
    if (hatch < plan.hatch && (role === "house" || role === "hut") && rand() < 0.6) { add(hide({ ...pick(rand, free), type: "hatch", name: "под полом", rich: 1 + between(rand, 0, 1) })); hatch++; continue; }
    if (extra < plan.extra && rand() < 0.5) {
      const type = role === "tavern" ? "barrel" : role === "forge" ? "crate" : role === "mill" ? "sack" : pick(rand, ["sack", "crate", "barrel"]);
      add({ ...pick(rand, free), type, name: NAMES[role] ?? "в доме", rich: role === "house" ? 1 : 2 }); extra++;
    }
  }
  // под открытым небом: тайники, брошенные рюкзаки, останки
  const place = outdoors(m, rand, plan.stash + plan.pack + plan.rem, spots);
  const where = town ? "на улице" : "в глуши";
  for (const type of [...Array(plan.stash).fill("stash"), ...Array(plan.pack).fill("backpack"), ...Array(plan.rem).fill("remains")]) {
    const c = place.shift();
    if (!c) break;
    const s = { ...c, type, name: type === "remains" ? where : type === "stash" ? where : where, rich: type === "stash" ? 2 : type === "remains" ? 2 : 1 + between(rand, 0, 1) };
    add(type === "stash" ? hide(s) : s);
  }
  if (m.dead) for (const s of spots) s.rich = Math.min(4, s.rich + 1); // мёртвые некому грабить — добычи больше
  return spots;
}

// Старый набор для сундуков: недорогие обычные вещи
async function chestLoot(rand, rich) {
  const index = [];
  for (const pack of selectedPacks("Item")) for (const e of await pack.getIndex({ fields: itemIndexFields() })) index.push({ ...e, pack });
  const gold = e => priceGp(e), kinds = isDnd() ? ["consumable", "loot", "tool", "equipment"] : ["consumable", "loot", "tool", "equipment", "treasure", "gear"]; // 0.49: и для других систем
  const pool = index.filter(e => kinds.includes(e.type) && !rarityOf(e) && gold(e) > 0 && gold(e) <= [0, 1, 3, 6, 10][rich]);
  if (!pool.length) return [];
  const out = [];
  for (let n = between(rand, rich > 1 ? 1 : 0, rich > 2 ? 3 : 2); n > 0; n--) {
    const entry = pick(rand, pool), data = (await entry.pack.getDocument(entry._id)).toObject();
    delete data._id; out.push(data);
  }
  return out;
}

async function contents(c, rand) {
  const coins = { gp: between(rand, 0, c.rich - 1), sp: between(rand, 0, 4 * c.rich), cp: between(rand, 2, 20) };
  if (c.type === "chest") return { items: await chestLoot(rand, Math.min(4, c.rich)), currency: coins };
  if (c.type === "strongbox") {
    const bonus = await rollContainer({ type: "strongbox", rich: c.rich, rand });
    const cur = bonus.system.currency;
    return { items: [...await chestLoot(rand, Math.min(4, c.rich)), ...bonus.items], currency: { gp: coins.gp + cur.gp, sp: coins.sp + cur.sp, cp: coins.cp } };
  }
  const got = await rollContainer({ type: c.type, rich: c.rich, rand });
  return { items: got.items, currency: got.system.currency };
}

export async function spawnChests(scene, m, key, seed, kind) {
  const state = readHex(key), size = scene.grid.size, tokens = [];
  const spots = containerSpots(m, seed, kind);
  if (!spots.length) return;
  let dir;
  for (const [n, c] of spots.entries()) {
    const slot = `c${n}`, flag = `${key}/${slot}`, info = KINDS[c.type];
    if (state.dead?.[slot]) continue;
    let actor = game.actors.find(a => a.getFlag(ID, "chest") === flag); // уже разграбленный остаётся таким
    if (!actor) {
      const parent = await placeFolder(key);
      dir ??= game.folders.find(f => f.type === "Actor" && f.getFlag(ID, "loot") === key)
        ?? await Folder.create({ name: "Сундуки и лут", type: "Actor", folder: parent, flags: { [ID]: { loot: key } } });
      const rand = seeded(hashStr(flag), n, seed), raw = await contents(c, rand), got = await withCoins(raw.items, raw.currency);
      for (const it of got.items) delete it._id;
      actor = await Actor.create({
        name: `${info.name} ${c.name} №${n + 1}`, type: chestType(), img: img(c.type), folder: dir.id, items: got.items,
        system: { ...got.system, ...chestSystem(10) },
        prototypeToken: { actorLink: true, disposition: 0, width: 1, height: 1, texture: { src: img(c.type), scaleX: info.scale, scaleY: info.scale } },
        ownership: { default: 0 }, flags: { [ID]: { chest: flag } }
      });
    }
    const td = await actor.getTokenDocument({ x: c.x * size, y: c.y * size, hidden: !!c.hidden, level: scene.firstLevel?.id,
      texture: { src: img(c.type), scaleX: info.scale, scaleY: info.scale },
      flags: { [ID]: { slot, key, villager: false, container: c.type, ...(c.hidden ? { stash: { dc: c.dc } } : {}) } } });
    tokens.push(td.toObject());
  }
  if (tokens.length) await scene.createEmbeddedDocuments("Token", tokens);
}

// ---------- Тайники скрыты от игроков, пока их не заметят
// Пассивное Восприятие или Расследование героя не ниже сложности тайника в пределах 15 фт — заметил сразу.
// Иначе герой, 30 секунд осматривающий место вплотную (в 5е это «взять 20»), находит тайник, если пассивное значение + 10 достигает сложности.
const searching = new Map(); // токен тайника -> секунд осмотра
const centre = (t, size) => ({ x: t.x + t.width * size / 2, y: t.y + t.height * size / 2 });
export async function checkStashes(scene) {
  const hidden = scene.tokens.filter(t => t.hidden && t.flags?.[ID]?.stash);
  if (!hidden.length) return;
  const size = scene.grid.size, heroes = scene.tokens.filter(t => t.actor?.type === "character" && t.actor.hasPlayerOwner && !t.hidden);
  if (!heroes.length) return;
  const reveal = [], by = [];
  for (const s of hidden) {
    const sc = centre(s, size), dc = s.flags[ID].stash.dc;
    let finder = null, close = false;
    for (const h of heroes) {
      const hc = centre(h, size), d = Math.hypot(hc.x - sc.x, hc.y - sc.y) / size;
      if (d > 3.2 || CONFIG.Canvas.polygonBackends.sight.testCollision(hc, sc, { type: "sight", mode: "any" })) continue;
      const passive = passiveSearch(h.actor);
      if (passive >= dc) { finder = h; break; }
      if (d <= 1.6) { close = true; if ((searching.get(s.id) ?? 0) >= 30 && passive + 10 >= dc) { finder = h; break; } }
    }
    if (!finder && close) searching.set(s.id, (searching.get(s.id) ?? 0) + 1); else if (!close) searching.delete(s.id);
    if (finder) { reveal.push({ _id: s.id, hidden: false }); by.push(finder); searching.delete(s.id); }
  }
  if (!reveal.length) return;
  await scene.updateEmbeddedDocuments("Token", reveal);
  for (const h of new Set(by)) {
    const owners = game.users.filter(u => !u.isGM && h.actor.testUserPermission(u, "OWNER")), gms = game.users.filter(u => u.isGM);
    await ChatMessage.create({ content: `<p><strong>${h.name}</strong> замечает тайник!</p>`, speaker: { alias: "ProcWorld" }, whisper: [...owners, ...gms].map(u => u.id) });
  }
}
