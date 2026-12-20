// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Случайная добыча на спавнящихся существах: люди, монстры, животные. Кладётся в delta токена (у каждого своя).
import { between, pick } from "./rng.js";
import { selectedPacks } from "./packs.js";
import { isDnd, itemIndexFields, priceGp, rarityOf, itemCat, customItem } from "./sys.js";
const ID = "procworld";
const GP = { cp: 0.01, sp: 0.1, ep: 0.5, gp: 1, pp: 10 };
const CLOTHES = /clothes|robe|cloak|одежд|мантия|плащ|костюм|tunic|hat\b/i, POTION = /potion|зель/i, RATION = /ration|паёк|сухпа/i;
const AMMO = /arrow|bolt|bullet|needle|dart|стрел|болт|пуля|пули|игл/i, FOOD = /ration|ale\b|wine|bread|cheese|meat|jerky|fruit|паёк|эль|вино|хлеб|сыр|мясо/i;

let cache = null, docs = new Map();
export const resetLoot = () => { cache = null; docs.clear(); };

// Предметы выбранных библиотек, разложенные по видам
async function pools() {
  if (cache) return cache;
  const out = { tool: [], potion: [], clothes: [], any: [], uncommon: [], rare: [], ration: [], weapon: [], ammo: [], armor: [], food: [], goods: [] };
  const dnd = isDnd(), RE = { POTION, FOOD, AMMO, CLOTHES };
  for (const pack of selectedPacks("Item")) {
    const index = await pack.getIndex({ fields: itemIndexFields() });
    for (const e of index) {
      if (!dnd) { // 0.49: другие системы (Pathfinder и т.п.) — по своим полям
        const gp = priceGp(e), rarity = rarityOf(e), item = { pack, id: e._id, name: e.name, gp };
        if (rarity === "uncommon") { out.uncommon.push(item); continue; }
        if (rarity === "rare") { out.rare.push(item); continue; }
        if (rarity) continue;
        const cat = itemCat(e, RE); if (!cat) continue;
        if (RATION.test(e.name) && (cat === "food" || cat === "goods")) out.ration.push(item);
        if (gp <= 0) continue;
        if (["weapon", "ammo", "armor", "food"].includes(cat)) out[cat].push(item);
        else if (cat !== "potion") out.goods.push(item);
        if (cat === "tool") out.tool.push(item); else if (cat === "potion") out.potion.push(item); else if (cat === "clothes") out.clothes.push(item);
        if (!["weapon", "armor"].includes(cat)) out.any.push(item);
        continue;
      }
      const gp = (e.system?.price?.value ?? 0) * (GP[e.system?.price?.denomination] ?? 1), sub = e.system?.type?.value, rarity = e.system?.rarity || "";
      const item = { pack, id: e._id, name: e.name, gp };
      if (rarity === "uncommon") out.uncommon.push(item);
      else if (rarity === "rare") out.rare.push(item);
      else if (rarity === "" || rarity === "common") {
        if (e.type === "consumable" && RATION.test(e.name)) out.ration.push(item);
        if (gp <= 0) continue;
        const special = e.type === "weapon" ? "weapon"
          : e.type === "consumable" && (sub === "ammo" || AMMO.test(e.name)) ? "ammo"
          : e.type === "equipment" && ["light", "medium", "heavy", "shield"].includes(sub) ? "armor"
          : e.type === "consumable" && (sub === "potion" || POTION.test(e.name)) ? "potion"
          : e.type === "consumable" && (sub === "food" || FOOD.test(e.name)) ? "food" : null;
        if (special && special !== "potion") out[special].push(item);
        else if (!special && ["consumable", "loot", "tool", "equipment"].includes(e.type)) out.goods.push(item); // для торговцев: всё остальное
        if (e.type === "tool") out.tool.push(item);
        else if (e.type === "consumable" && (sub === "potion" || POTION.test(e.name))) out.potion.push(item);
        else if (e.type === "equipment" && (sub === "clothing" || CLOTHES.test(e.name))) out.clothes.push(item);
        if (["consumable", "loot", "tool", "equipment"].includes(e.type)) out.any.push(item);
      }
    }
  }
  return (cache = out);
}

async function take(item, quantity = 1) {
  let doc = docs.get(item.id);
  if (!doc) { doc = (await item.pack.getDocument(item.id))?.toObject(); if (!doc) return null; delete doc._id; docs.size > 400 && docs.clear(); docs.set(item.id, doc); }
  const data = foundry.utils.deepClone(doc);
  data._id = foundry.utils.randomID();
  if (quantity > 1 && data.system?.quantity !== undefined) data.system.quantity = quantity;
  return data;
}
const GPV = { cp: 0.01, sp: 0.1, ep: 0.5, gp: 1, pp: 10 };
const custom = (name, type, system) => isDnd() ? { _id: foundry.utils.randomID(), name, type, system }
  : customItem(name, type, { quantity: system.quantity ?? 1, gp: (system.price?.value ?? 0) * (GPV[system.price?.denomination] ?? 1), food: system.type?.value === "food" });

// kind: "person" | "monster" | "animal". amount: множитель шансов (из настройки). Возвращает delta для токена или null.
export async function rollLoot({ kind, cr = 0, name = "", rand, amount = 1 }) {
  const chance = p => rand() < Math.min(0.97, p * amount), items = [], coins = { gp: 0, sp: 0, cp: 0 }, p = await pools();
  const add = async (list, max, quantity) => { const cand = list.filter(i => i.gp <= max); if (cand.length) { const d = await take(pick(rand, cand), quantity); d && items.push(d); } };
  if (kind === "animal") {
    const k = Math.max(1, Math.round(1 + cr * 2));
    if (chance(0.3 + Math.min(0.5, cr * 0.5))) items.push(custom(`Шкура (${name})`, "loot", { quantity: 1, price: { value: 1 + Math.round(cr * 4), denomination: "gp" } }));
    if (chance(0.55)) items.push(custom("Сырое мясо", "consumable", { type: { value: "food" }, quantity: k, price: { value: 3, denomination: "sp" } }));
    if (chance(0.2)) {
      if (p.ration.length) { const d = await take(pick(rand, p.ration), between(rand, 1, 2)); d && items.push(d); }
      else items.push(custom("Сухой паёк", "consumable", { type: { value: "food" }, quantity: between(rand, 1, 2), price: { value: 5, denomination: "sp" } }));
    }
  } else if (kind === "person") {
    if (chance(0.85)) coins.cp = between(rand, 0, 25);
    if (chance(0.6)) coins.sp = between(rand, 1, 8);
    if (chance(0.2 + cr * 0.2)) coins.gp = between(rand, 1, 3 + Math.round(cr * 4));
    if (chance(0.3)) await add(p.tool, 15 + cr * 20);
    if (chance(0.18)) await add(p.potion, 60 + cr * 60);
    if (chance(0.4)) await add(p.clothes, 10 + cr * 10);
  } else {
    coins.cp = chance(0.7) ? between(rand, 0, 40) : 0;
    coins.sp = chance(0.7) ? between(rand, 0, 15 + Math.round(cr * 5)) : 0;
    coins.gp = chance(0.6) ? between(rand, 0, 3 + Math.round(cr * 6)) : 0;
    for (let n = between(rand, 0, cr >= 2 ? 2 : 1); n > 0; n--) if (chance(0.7)) await add(p.any, 5 + cr * 12);
    // очень редко находка повышенной редкости; редкие предметы только у сильных
    if (chance(0.04)) await add(p.uncommon, 1e9);
    if (cr >= 5 && chance(0.02)) await add(p.rare, 1e9);
  }
  if (!items.length && !coins.gp && !coins.sp && !coins.cp) return null;
  return { items, system: { currency: coins } };
}

// ---------- Торговцы: расширенный ассортимент и деньги. Везде, где не торгуют, добыча обычная.
// Базовое число позиций каждого вида на «×1», умножается на богатство, на вес профессии и на настройку вида товара.
const BASE = { potion: 0.2, ammo: 0.15, weapon: 0.2, armor: 0.1, goods: 0.5, food: 0.3 };
const WEIGHTS = { // что продаёт профессия
  merchant: { potion: 1, ammo: 1, weapon: 1, armor: 1, goods: 1, food: 0.5 },
  smith: { weapon: 1.5, ammo: 1.2, armor: 1.5, goods: 0.2 },
  healer: { potion: 2.5, goods: 0.3 },
  tavern: { food: 3, potion: 0.2 }
};
const COINS = { merchant: [2, 6], smith: [1, 4], healer: [1, 3], tavern: [1, 3] };
export const WEALTH = { poor: 5, normal: 10, rich: 20, vrich: 40 };
export const SELL = { none: 0, rare: 0.5, normal: 1, many: 2, huge: 3 };
export const traderOf = (job, who) => job === "merchant" || (who === "craft" && ["smith", "healer", "tavern"].includes(job)) ? job : null;

export function traderSettings() {
  const s = key => game.settings.get(ID, key);
  return { who: s("traderWho"), factor: WEALTH[s("traderWealth")] ?? 10, mix: { potion: SELL[s("sellPotions")], ammo: SELL[s("sellAmmo")], weapon: SELL[s("sellWeapons")], armor: SELL[s("sellArmor")], goods: SELL[s("sellGoods")] } };
}

export async function rollStock({ job, rand, factor, mix }) {
  const p = await pools(), w = WEIGHTS[job] ?? WEIGHTS.merchant, stock = new Map(), cap = 30 + 8 * factor;
  const pool = { potion: p.potion, ammo: p.ammo, weapon: p.weapon, armor: p.armor, food: p.food, goods: p.goods };
  for (const cat of Object.keys(BASE)) {
    const m = cat === "food" ? mix.goods : mix[cat], exact = BASE[cat] * factor * (w[cat] ?? 0) * m;
    const count = Math.floor(exact) + (rand() < exact % 1 ? 1 : 0), limit = cat === "armor" ? cap * 3 : cat === "weapon" ? cap * 1.5 : cap;
    const cand = pool[cat].filter(i => i.gp <= limit);
    for (let n = 0; n < count && cand.length; n++) {
      const item = pick(rand, cand), q = cat === "potion" ? between(rand, 1, 3) : cat === "goods" || cat === "food" ? between(rand, 1, 3) : cat === "ammo" ? between(rand, 1, 3) : 1;
      const have = stock.get(item.id);
      if (have) { have.system.quantity = (have.system.quantity ?? 1) + q * (cat === "ammo" ? 1 : 1); continue; }
      const d = await take(item); if (!d) continue;
      if (d.system?.quantity !== undefined) d.system.quantity = cat === "ammo" ? (d.system.quantity || 1) * q : q;
      stock.set(item.id, d);
    }
  }
  const [lo, hi] = COINS[job] ?? [1, 3];
  return { items: [...stock.values()], system: { currency: { gp: between(rand, lo, hi) * factor, sp: between(rand, 1, 8) * factor, cp: between(rand, 0, 25) * factor } } };
}

// ---------- Контейнеры (рюкзаки, мешки, тайники...): rich 1–4 задаёт богатство
const gem = (rand, rich) => custom("Самоцвет", "loot", { quantity: between(rand, 1, rich > 2 ? 2 : 1), price: { value: [10, 50, 100][Math.min(2, between(rand, 0, Math.min(2, rich - 1)))], denomination: "gp" } });
const note = () => custom("Истлевшая записка", "loot", { quantity: 1, price: { value: 0, denomination: "gp" } });

export async function rollContainer({ type, rich = 1, rand }) {
  const p = await pools(), items = [], coins = { gp: 0, sp: 0, cp: 0 }, cap = 5 + rich * 12;
  const chance = x => rand() < x;
  const add = async (list, max = cap, quantity) => { const cand = list.filter(i => i.gp <= max); if (cand.length) { const d = await take(pick(rand, cand), quantity); d && items.push(d); return true; } return false; };
  const food = async () => { if (!await add(p.food, 20, between(rand, 1, 2))) items.push(custom("Сухой паёк", "consumable", { type: { value: "food" }, quantity: between(rand, 1, 3), price: { value: 5, denomination: "sp" } })); };
  const rare = async () => { if (chance(0.2)) await add(p.uncommon, 1e9); if (rich >= 3 && chance(0.04 * rich)) await add(p.rare, 1e9); };

  if (type === "strongbox") { // к обычной добыче сундука: деньги, камни, редкая находка
    coins.gp = between(rand, 15, 40) * Math.max(1, rich - 1); coins.sp = between(rand, 10, 50);
    if (chance(0.6)) items.push(gem(rand, rich));
    await rare();
  } else if (type === "backpack") {
    coins.cp = between(rand, 0, 30); coins.sp = between(rand, 0, 12); coins.gp = chance(0.5) ? between(rand, 0, 2 * rich) : 0;
    if (chance(0.8)) await food();
    if (chance(0.4)) await add(p.tool, cap); if (chance(0.4)) await add(p.clothes, cap); if (chance(0.25)) await add(p.potion, 60 + rich * 20);
    for (let n = between(rand, 1, 2); n > 0; n--) await add(p.goods, cap);
    if (chance(0.15)) items.push(note());
  } else if (type === "sack") {
    coins.cp = between(rand, 0, 40); coins.sp = between(rand, 0, 6);
    for (let n = between(rand, 1, 3); n > 0; n--) { if (chance(0.5)) await food(); else if (!await add(p.goods, 8)) await food(); }
  } else if (type === "crate") {
    coins.sp = chance(0.4) ? between(rand, 1, 10) : 0;
    for (let n = between(rand, 1, 3); n > 0; n--) { const r = rand(); await add(r < 0.4 ? p.goods : r < 0.65 ? p.ammo : r < 0.85 ? p.tool : p.weapon, 10 + rich * 10); }
  } else if (type === "barrel") {
    for (let n = between(rand, 1, 3); n > 0; n--) { if (chance(0.8)) await food(); else await add(p.goods, 10); }
    if (!items.length) items.push(custom("Бочонок эля", "consumable", { type: { value: "food" }, quantity: 1, price: { value: 2, denomination: "gp" } }));
    if (chance(0.08)) await add(p.potion, 60);
  } else if (type === "stash" || type === "hatch") { // тайник: деньги, камни, зелье, иногда редкость
    const k = type === "hatch" ? 0.6 : 1;
    coins.gp = Math.round(between(rand, 5, 30) * rich * k); coins.sp = between(rand, 5, 40);
    if (chance(0.45)) items.push(gem(rand, rich));
    if (chance(0.4)) await add(p.potion, 60 + rich * 30);
    if (chance(0.5)) await add(p.goods, 40 + rich * 30);
    await rare();
  } else if (type === "remains") { // останки путешественника: старое снаряжение и последние деньги
    coins.gp = between(rand, 0, 6 * rich); coins.sp = between(rand, 0, 20); coins.cp = between(rand, 0, 30);
    if (chance(0.7)) await add(p.weapon, 20 + rich * 10); if (chance(0.3)) await add(p.armor, 30 + rich * 20);
    if (chance(0.35)) await add(p.potion, 60 + rich * 20);
    if (chance(0.4)) items.push(note());
    if (chance(0.06)) await add(p.uncommon, 1e9);
  }
  return { items, system: { currency: coins } };
}

export const lootKind = (entryKind, slot) => slot.person || slot.villager || entryKind === "humanoid" ? "person" : entryKind === "beast" ? "animal" : "monster";
