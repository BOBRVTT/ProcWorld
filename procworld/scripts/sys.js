// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// 0.49: всё, что зависит от игровой системы, — в одном месте. dnd5e — как раньше; Pathfinder 2e (pf2e, sf2e), Pathfinder 1e (pf1)
// и прочие системы — по своим полям, а где полей нет, по названию существа.
const sid = () => globalThis.game?.system?.id ?? "dnd5e";
export const isDnd = () => sid() === "dnd5e";
export const isPF2 = () => sid() === "pf2e" || sid() === "sf2e";
export const isPF1 = () => sid() === "pf1";
export const systemId = sid;
const types = doc => (globalThis.game?.documentTypes?.[doc] ?? []).filter(t => t !== "base");
const has = (doc, t) => { const l = types(doc); return !l.length || l.includes(t); };
const num = v => { const n = Number(typeof v === "object" && v !== null ? v.value ?? v.base ?? v.total : v); return Number.isFinite(n) ? n : 0; };

// ---------------- Актёры
export const npcType = () => has("Actor", "npc") ? "npc" : types("Actor")[0] ?? "npc";
// Сундук: в pf2e — актёр-«добыча», в остальных — как раньше
export const chestType = () => isPF2() && has("Actor", "loot") ? "loot" : npcType();
export function chestSystem(hp = 10) { return isPF2() ? {} : { attributes: { hp: { value: hp, max: hp } } }; }
export const heroType = "character";

// Поля индекса компендиума существ
export function actorIndexFields() {
  if (isPF2()) return ["system.details.level.value", "system.traits.value", "system.attributes.speed.value", "system.attributes.speed.otherSpeeds"];
  if (isPF1()) return ["system.details.cr.base", "system.attributes.speed.land.base", "system.attributes.speed.swim.base"];
  if (isDnd()) return ["system.details.cr", "system.details.type.value", "system.attributes.movement.walk", "system.attributes.movement.swim"];
  return ["system.details.cr", "system.details.level", "system.details.type.value"];
}
// Уровень pf2e → «опасность» по шкале CR (−1 → 1/8, 0 → 1/4, дальше как есть)
const lvlToCr = l => l <= -1 ? 0.125 : l === 0 ? 0.25 : l;
const PF2_KIND = [["animal", "beast"], ["undead", "undead"], ["dragon", "dragon"], ["fiend", "fiend"], ["celestial", "celestial"], ["monitor", "celestial"],
  ["fey", "fey"], ["elemental", "elemental"], ["construct", "construct"], ["ooze", "ooze"], ["aberration", "aberration"], ["giant", "giant"],
  ["plant", "plant"], ["fungus", "plant"], ["beast", "monstrosity"], ["humanoid", "humanoid"]];
const ANIMAL = /wolf|волк|bear|медвед|boar|кабан|deer|олен|elk|лось|panther|пантер|leopard|tiger|тигр|lion|лев|spider|паук|badger|барсук|owl|сов[аы]|fox|лис[аы]|hawk|ястреб|eagle|орёл|орел|weasel|rat\b|крыс|bat\b|летуч|snake|змея|viper|гадюк|horse|лошад|pony|пони|mule|мул|goat|коз|ox\b|бык|cow|коров|sheep|овц|dog|собак|cat\b|кошк|camel|верблюд|crocodile|крокодил|ape|обезьян|frog|жаб|lizard|ящер|hyena|гиен|vulture|стервят|raven|ворон|elephant|слон|mammoth|мамонт|shark|акул|octopus|осьминог|crab|краб|scorpion|скорпион|beetle|жук|wasp|оса\b|centipede|многонож/i;
const HUMANOID = /commoner|обывател|простолюд|guard|страж|bandit|бандит|разбойн|thug|громил|noble|дворян|priest|жрец|acolyte|послушн|merchant|торгов|scout|развед|veteran|ветеран|knight|рыцар|mage|маг\b|soldier|солдат|cultist|культист|villager|крестьян|peasant/i;
// Сведения о существе из индекса: cr, kind (как в dnd5e: beast, humanoid, monstrosity...), walk, swim
export function creatureInfo(e) {
  const s = e.system ?? {};
  if (isPF2()) {
    const traits = s.traits?.value ?? [], kind = PF2_KIND.find(([t]) => traits.includes(t))?.[1] ?? (ANIMAL.test(e.name) ? "beast" : "monstrosity");
    const sp = s.attributes?.speed ?? {}, other = sp.otherSpeeds ?? [];
    const swim = num(other.find?.(o => o.type === "swim")?.value), land = sp.value;
    const walk = land == null || land === "" ? (swim > 0 ? 0 : 25) : num(land);
    return { cr: lvlToCr(num(s.details?.level?.value ?? s.details?.level)), kind, walk, swim };
  }
  if (isDnd()) {
    const mv = s.attributes?.movement ?? {}, swim = Number(mv.swim ?? 0) || 0;
    const walk = mv.walk == null || mv.walk === "" ? (swim > 0 ? 0 : 30) : Number(mv.walk) || 0; // скорость не указана: у плавающих — по суше не ходит
    return { cr: Number(s.details?.cr ?? 0), kind: s.details?.type?.value, walk, swim };
  }
  // pf1 и прочие: числа берём, где нашлись; вид — по названию
  const cr = num(s.details?.cr?.base ?? s.details?.cr ?? s.details?.level ?? 0);
  const swim = num(s.attributes?.speed?.swim?.base ?? 0), land = s.attributes?.speed?.land?.base;
  const walk = land == null ? (swim > 0 ? 0 : 30) : num(land);
  return { cr, kind: s.details?.type?.value ?? (ANIMAL.test(e.name) ? "beast" : HUMANOID.test(e.name) ? "humanoid" : "monstrosity"), walk, swim };
}
export const actorCr = a => creatureInfo({ name: a?.name ?? "", system: a?.system }).cr;
export function heroLevel(a) {
  const l = a?.system?.details?.level;
  return Number(typeof l === "object" && l !== null ? l.value : l) || 1;
}
export function walkSpeed(a) {
  const s = a?.system?.attributes;
  if (isPF2()) return num(s?.speed?.total ?? s?.speed?.value) || 25;
  if (isPF1()) return num(s?.speed?.land?.total ?? s?.speed?.land?.base) || 30;
  return Number(s?.movement?.walk ?? 30) || 30;
}
export const hpOf = a => a?.system?.attributes?.hp; // одинаково в dnd5e, pf1, pf2e
export function setBio(data, html, pub) {
  const set = foundry.utils.setProperty;
  if (isPF2()) { set(data, "system.details.publicNotes", pub ?? ""); set(data, "system.details.privateNotes", html ?? ""); return; }
  set(data, "system.details.biography.value", html);
  if (isDnd()) set(data, "system.details.biography.public", pub);
}

// ---------------- Предметы
export const itemIndexFields = () => isPF2() ? ["system.price", "system.traits.rarity", "system.category", "system.traits.value"]
  : isPF1() ? ["system.price", "system.subType"] : ["system.price", "system.rarity", "system.type.value"];
const DEN = { cp: 0.01, sp: 0.1, ep: 0.5, gp: 1, pp: 10 };
// Цена в золотых
export function priceGp(e) {
  const p = e.system?.price;
  if (isPF2()) { const v = p?.value ?? {}; return Object.entries(v).reduce((s, [k, n]) => s + (DEN[k] ?? 0) * (Number(n) || 0), 0) / (p?.per > 1 ? p.per : 1); }
  if (typeof p === "number") return p;
  return (p?.value ?? 0) * (DEN[p?.denomination] ?? 1);
}
export function rarityOf(e) {
  const r = isPF2() ? e.system?.traits?.rarity : e.system?.rarity;
  return !r || r === "common" ? "" : r;
}
// Вид предмета для добычи: weapon, ammo, armor, potion, food, tool, clothes или goods (null — не вещь)
export function itemCat(e, re) {
  const t = e.type, sub = isPF2() ? e.system?.category : isPF1() ? e.system?.subType : e.system?.type?.value, n = e.name;
  if (isPF2()) {
    if (t === "weapon") return "weapon";
    if (t === "ammo" || t === "consumable" && sub === "ammo") return "ammo";
    if (t === "armor" || t === "shield") return "armor";
    if (t === "consumable" && (sub === "potion" || re.POTION.test(n))) return "potion";
    if (t === "consumable" && (sub === "food" || re.FOOD.test(n))) return "food";
    if (["consumable", "equipment", "treasure", "backpack"].includes(t)) return re.CLOTHES.test(n) ? "clothes" : /tool|kit|инструм|набор/i.test(n) ? "tool" : "goods";
    return null;
  }
  if (t === "weapon") return re.AMMO.test(n) && !isDnd() ? "ammo" : "weapon";
  if (t === "consumable" && (sub === "ammo" || re.AMMO.test(n))) return "ammo";
  if (t === "equipment" && ["light", "medium", "heavy", "shield"].includes(sub) || t === "armor") return "armor";
  if (t === "consumable" && (sub === "potion" || re.POTION.test(n))) return "potion";
  if (t === "consumable" && (sub === "food" || re.FOOD.test(n))) return "food";
  if (t === "tool") return "tool";
  if (t === "equipment" && (sub === "clothing" || re.CLOTHES.test(n))) return "clothes";
  if (["consumable", "loot", "tool", "equipment", "gear", "container"].includes(t)) return "goods";
  return null;
}
// Свой предмет (шкура, мясо, самоцвет...): тип и поля по системе
export function customItem(name, kind, { quantity = 1, gp = 0, food = false } = {}) {
  const id = foundry.utils.randomID();
  if (isPF2()) {
    const type = food && has("Item", "consumable") ? "consumable" : has("Item", "treasure") ? "treasure" : "equipment";
    const coins = gp >= 1 ? { gp: Math.round(gp) } : gp >= 0.1 ? { sp: Math.round(gp * 10) } : { cp: Math.round(gp * 100) };
    return { _id: id, name, type, img: "icons/svg/item-bag.svg", system: { quantity, price: { value: coins }, ...(type === "consumable" ? { category: "other" } : {}) } };
  }
  if (isPF1()) return { _id: id, name, type: has("Item", "loot") ? "loot" : "equipment", img: "icons/svg/item-bag.svg", system: { quantity, price: gp, ...(food ? { subType: "food" } : {}) } };
  if (isDnd()) {
    const den = gp >= 1 || gp === 0 ? "gp" : gp >= 0.1 ? "sp" : "cp", value = den === "gp" ? gp : den === "sp" ? Math.round(gp * 10) : Math.round(gp * 100);
    return food ? { _id: id, name, type: "consumable", system: { type: { value: "food" }, quantity, price: { value, denomination: den } } }
      : { _id: id, name, type: kind === "loot" ? "loot" : kind, system: { quantity, price: { value, denomination: den } } };
  }
  const type = ["loot", "item", "equipment", "gear"].find(t => has("Item", t)) ?? types("Item")[0] ?? "item";
  return { _id: id, name, type, img: "icons/svg/item-bag.svg", system: { quantity } };
}

// ---------------- Деньги
// Монеты на новом актёре или в delta токена: { items, system } (в pf2e монеты — предметы из компендиума снаряжения)
let coinDocs = null;
async function pf2Coins() {
  if (coinDocs) return coinDocs;
  coinDocs = {};
  const pack = game.packs.get(`${sid()}.equipment-srd`) ?? game.packs.find(p => p.metadata.packageName === sid() && p.documentName === "Item" && /equipment/i.test(p.collection));
  if (!pack) return coinDocs;
  const index = await pack.getIndex({ fields: ["system.slug"] });
  for (const [k, slug] of [["pp", "platinum-pieces"], ["gp", "gold-pieces"], ["sp", "silver-pieces"], ["cp", "copper-pieces"]]) {
    const e = index.find(i => i.system?.slug === slug) ?? index.find(i => i.name.toLowerCase() === slug.replace("-", " "));
    if (e) { const d = (await pack.getDocument(e._id))?.toObject(); if (d) { delete d._id; coinDocs[k] = d; } }
  }
  return coinDocs;
}
export async function withCoins(items, coins = {}) {
  if (isPF2()) {
    const docs = await pf2Coins(), out = [...items];
    for (const [k, n] of Object.entries(coins)) if (n > 0 && docs[k]) out.push({ ...foundry.utils.deepClone(docs[k]), _id: foundry.utils.randomID(), system: { ...docs[k].system, quantity: n } });
    return { items: out, system: {} };
  }
  if (isDnd() || isPF1()) return { items, system: { currency: coins } };
  return { items, system: {} };
}
// Кошелёк персонажа в медяках
export function walletCp(actor) {
  if (isPF2()) { const c = actor.inventory?.coins; return c ? Math.round((c.copperValue ?? ((c.pp ?? 0) * 1000 + (c.gp ?? 0) * 100 + (c.sp ?? 0) * 10 + (c.cp ?? 0)))) : null; }
  const c = actor.system?.currency; if (!c) return null;
  return Object.entries({ pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 }).reduce((s, [k, r]) => s + (Number(c[k]) || 0) * r, 0);
}
export async function payCp(actor, need) {
  if (isPF2()) return actor.inventory.removeCoins({ cp: need }, { byValue: true });
  const c = actor.system.currency;
  let rest = walletCp(actor) - need; const out = {};
  out.pp = Math.min(Number(c.pp) || 0, Math.floor(rest / 1000)); rest -= out.pp * 1000;
  out.gp = Math.floor(rest / 100); rest -= out.gp * 100; if ("ep" in c) out.ep = 0; out.sp = Math.floor(rest / 10); out.cp = rest - out.sp * 10;
  return actor.update({ "system.currency": out });
}
export async function addCoins(actor, { gp = 0, sp = 0 }) {
  if (isPF2()) return actor.inventory?.addCoins?.({ gp, sp });
  const c = actor.system?.currency; if (!c) return;
  return actor.update({ "system.currency.gp": (Number(c.gp) || 0) + gp, "system.currency.sp": (Number(c.sp) || 0) + sp });
}
// Встроенные библиотеки системы (вместо «вшитых в dnd5e»). В pf2e — только бестиарии, NPC и снаряжение: остальных компендиумов слишком много
export function isBuiltinPack(p) {
  if (p?.metadata?.packageName !== sid()) return false;
  if (isPF2()) return p.documentName === "Actor" ? /bestiar|npc|monster/i.test(p.collection) : /equipment/i.test(p.collection);
  if (isPF1()) return p.documentName === "Actor" ? /bestiar|npc|monster/i.test(p.collection) : /item|equip|weapon|armor|loot|good/i.test(p.collection);
  return true;
}

// ---------------- Скрытность и внимательность
export function passivePerception(actor) {
  const s = actor?.system?.skills;
  if (isPF2()) return Number(actor?.perception?.dc?.value ?? 10 + num(actor?.system?.perception?.mod ?? actor?.system?.perception?.value)) || 10;
  if (isPF1()) return 10 + num(s?.per?.mod);
  return Number(s?.prc?.passive ?? 10) || 10;
}
export function passiveSearch(actor) { // заметить тайник: лучшее из Восприятия и Анализа
  if (!isDnd()) return passivePerception(actor);
  const s = actor?.system?.skills;
  return Math.max(Number(s?.prc?.passive ?? 10), Number(s?.inv?.passive ?? 10));
}
export function stealthBonus(actor) {
  if (isPF2()) return num(actor?.skills?.stealth?.mod ?? actor?.system?.skills?.stealth?.base);
  if (isPF1()) return num(actor?.system?.skills?.ste?.mod);
  return Number(actor?.system?.skills?.ste?.total ?? 0) || 0;
}
export async function rollStealthSkill(actor) {
  if (isPF2()) return actor.skills?.stealth?.roll?.();
  try { return await actor.rollSkill({ skill: "ste" }); } catch (err) { return actor.rollSkill("ste"); }
}
export function isStealthMessage(message) {
  const r = message.flags?.dnd5e?.roll;
  if (r) return r.type === "skill" && (r.skillId === "ste" || r.skill === "ste");
  const c = message.flags?.pf2e?.context;
  if (c) return c.type === "skill-check" && (c.domains ?? []).includes("stealth");
  return /скрытн|stealth/i.test(message.flavor ?? "");
}
