// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Жизнь на картах: животные по биомам, жители, постоянное состояние (убитые), журналы, блуждание
import { terrain } from "./gen.js";
import { seeded, hashStr } from "./rng.js";
import { temperOf } from "./ai.js";
import { selectedPacks, allowedPack } from "./packs.js";
import { report } from "./core.js";
import { rollLoot, rollStock, lootKind, traderOf, traderSettings } from "./loot.js";
import { WEALTH_FACTOR } from "./features.js";
const LOOT = { none: 0, rare: 0.5, normal: 1, many: 2, huge: 3 };
const ID = "procworld";
export const rnd = n => Math.floor(Math.random() * n);
export { seeded };

// Точки интереса на карте мира
// cities, villages, dungeons — сколько их на 100 гексов суши (из настроек)
export function poi(col, row, wx, wy, seed, { mix = null, cities = 2.5, villages = 6, dungeons = 8 } = {}) {
  const land = terrain(wx, wy, seed, false, 0, 0, mix); // без порчи: мёртвые земли не двигают поселения
  if (["water", "stone", "sand", "lavaisle", "mistisle"].includes(land)) return null;
  const roll = (c, r) => seeded(c, r, seed + 5)();
  const r = roll(col, row);
  if (land === "volcano") return r > 1 - dungeons / 100 * 1.5 ? "dungeon" : null; // у вулкана поселений нет, пещеры — чаще
  const c = cities / 100, v = villages / 100;
  if (r < c) return "city";
  let nearCity = false; // вокруг городов деревень больше
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (roll(col + a, row + b) < c) nearCity = true;
  if (r < c + v * (nearCity ? 0.275 / 0.06 : 1)) return "village";
  return r > 1 - dungeons / 100 ? "dungeon" : null;
}

// Мегаполис (0.44): доля городов из настройки, одинаково для карты мира и карты гекса
export const MEGA_SHARE = { none: 0, rare: 0.1, normal: 0.25, many: 0.5, all: 1 };
export const isMega = (col, row, seed, share) => share > 0 && seeded(col, row, seed + 8123)() < share;

// Заброшенное поселение: часть городов и деревень лежит в руинах (одинаково для карты мира и локальной карты)
export const isRuined = (col, row, kind, seed) => (kind === "city" || kind === "village") && seeded(col, row, seed + 909)() < 0.08;

// Уровень опасности мира: по нему подбираются враждебные существа (кроме травоядных и нейтральных).
// 0 в настройке = по среднему уровню отряда; 1–20 = как для персонажей этого уровня.
export function worldLevel() {
  const set = Number(game.settings.get(ID, "worldLevel")) || 0;
  return set >= 1 ? Math.min(20, Math.round(set)) : partyLevel();
}

export function partyLevel() {
  const lv = game.actors.filter(a => a.type === "character" && a.hasPlayerOwner).map(a => a.system.details.level || 1);
  return lv.length ? Math.round(lv.reduce((a, b) => a + b) / lv.length) : 1;
}

// ---------- Бестиарий и фауна по биомам (имена на английском и русском)
let cache;
export const resetBestiary = () => { cache = null; };
async function bestiary() {
  if (cache) return cache;
  const list = [];
  for (const pack of selectedPacks("Actor")) {
    const index = await pack.getIndex({ fields: ["system.details.cr", "system.details.type.value", "system.attributes.movement.walk", "system.attributes.movement.swim"] });
    for (const e of index) if (e.type === "npc") {
      const mv = e.system?.attributes?.movement ?? {}, swim = Number(mv.swim ?? 0) || 0;
      // скорость ходьбы не указана: у плавающих это значит «по суше не ходит», у остальных — обычные 30 футов
      const walk = mv.walk == null || mv.walk === "" ? (swim > 0 ? 0 : 30) : Number(mv.walk) || 0;
      list.push({ pack: pack.collection, id: e._id, name: e.name, cr: Number(e.system?.details?.cr ?? 0), kind: e.system?.details?.type?.value,
        walk, swim, aquatic: walk <= 0 && swim > 0 || AQUATIC.test(e.name) });
    }
  }
  return (cache = list);
}
export const getBestiary = bestiary;

// Водные существа: на суше им не место, даже если в библиотеке у них указана скорость ходьбы (морской конёк — не лошадь)
const AQUATIC = /sea ?horse|морск[а-яё]* кон|hippocamp|гиппокамп|shark|акул|octopus|осьминог|squid|кальмар|quipper|квиппер|piranha|пирань|\bfish\b|рыб|whale|(?:^|\s)кит(?:\s|$)|косатк|orca|dolphin|дельфин|\beel\b|угор|угри|plesiosaur|плезиозавр|jellyfish|медуз|sea lion|морск[а-яё]* лев|morkoth|reef|риф/i;
export const isAquatic = e => !!e?.aquatic;

const FAUNA = {
  forest: /wolf|волк|bear|медвед|boar|кабан|deer|олен|elk|лось|panther|пантер|spider|паук|badger|барсук|owl|сов[аы]|fox|лис[аы]|hawk|ястреб|weasel|ласк|stag/i,
  plains: /wolf|волк|boar|кабан|deer|олен|elk|лось|lion|лев\b|horse|лошад|конь|goat|коз|axe beak|топороклюв|jackal|шакал|hyena|гиен|eagle|орёл|орел|mastiff|мастиф|vulture|гриф|ox\b|bison|бизон|rhinoceros|носорог|pony|пони|mule|мул/i,
  desert: /scorpion|скорпион|camel|верблюд|jackal|шакал|hyena|гиен|vulture|гриф|lizard|ящер|snake|змея|змей|constrictor|удав|spider|паук|lion|лев\b/i,
  mountain: /goat|коз|eagle|орёл|орел|bear|медвед|panther|пантер|vulture|гриф|wolf|волк|axe beak|топороклюв|mountain lion|puma|пума|elk|лось/i,
  snow: /winter wolf|зимн\w* волк|polar bear|белый медведь|полярн|arctic|yeti|йети|mammoth|мамонт|mastodon|мастодонт|saber|саблезуб|reindeer|северн\w* олен|elk|лось|owl|сов[аы]|snowy|снежн|white|белы[йяе]|wolf|волк|fox|лис[аы]|hare|заяц|goat|коз|walrus|морж|seal|тюлен|remorhaz|морхаз|wooly|woolly|шерстист|ox\b|musk|овцебык|bear|медвед|boar|кабан/i,
  wetland: /crocodile|крокодил|frog|лягуш|toad|жаб|snake|змея|змей|constrictor|удав|rat\b|крыс|lizard|ящер|octopus|осьминог|crab|краб|swarm|рой|bat\b|летуч/i
};

export function pickFauna(pool, slot, rand) {
  let list = slot.water ? pool : pool.filter(e => !e.aquatic); // на суше — только сухопутные
  if (!list.length) list = pool;
  pool = list;
  const wet = slot.biome === "wetland" || (slot.wet && rand() < 0.6);
  const rx = FAUNA[wet ? "wetland" : slot.biome] ?? FAUNA.plains;
  const match = pool.filter(e => rx.test(e.name));
  if (match.length) list = match;
  return list[Math.floor(rand() * list.length)];
}

// Сколько зверей в группе: хищники ходят стаями, травоядные — стадами, крупные и редкие — парами или поодиночке
const PACK = /\bwolf|волк|jackal|шакал|hyena|гиен|\bdog|собак|mastiff|мастиф|\brat\b|крыс|\bbat\b|летуч|swarm|рой/i;
const HERD = /deer|олен|\belk|лось|boar|кабан|goat|коз|horse|лошад|\bконь|pony|пони|\bmule|\bмул|\box\b|bison|бизон|camel|верблюд|mammoth|мамонт|mastodon|мастодонт|hare|заяц|sheep|овц|musk|овцебык|axe beak|топороклюв|walrus|морж|seal|тюлен/i;
export function packSize(name, cr, r, { pack = [3, 6], herd = [4, 8] } = {}) {
  const range = ([a, b]) => Math.min(a, b) + Math.floor(r() * (Math.abs(b - a) + 1));
  let n = PACK.test(name) ? range(pack) : HERD.test(name) ? range(herd) : 1 + Math.floor(r() * 2);
  if (cr >= 2) n = Math.min(n, 2); else if (cr >= 1) n = Math.min(n, 4); // сильные звери — меньшими группами
  return n;
}

export const groupSizes = () => ({ pack: [game.settings.get(ID, "packMin"), game.settings.get(ID, "packMax")],
  herd: [game.settings.get(ID, "herdMin"), game.settings.get(ID, "herdMax")] });

// ---------- Постоянное состояние (кто убит) — хранится в мировых настройках, не в сцене
let queue = Promise.resolve();
export function readHex(key) { return game.settings.get(ID, "state")?.[key] ?? { spawns: {}, dead: {} }; }
export function mutate(key, fn) {
  queue = queue.then(async () => {
    const all = foundry.utils.deepClone(game.settings.get(ID, "state") ?? {});
    all[key] ??= { spawns: {}, dead: {} };
    all[key].spawns ??= {}; all[key].dead ??= {};
    fn(all[key]);
    await game.settings.set(ID, "state", all);
  }).catch(err => console.error(ID, err));
  return queue;
}

// ---------- Появление существ
// Папки: ProcWorld / Поселения | Подземелья | Гексы / название места
async function folder(name, mark, parent = null) {
  return game.folders.find(f => f.type === "Actor" && f.getFlag(ID, mark[0]) === mark[1])
    ?? Folder.create({ name, type: "Actor", folder: parent, flags: { [ID]: { [mark[0]]: mark[1] } } });
}
export async function placeFolder(key) {
  const hex = key.slice(2), dun = findJournal(`d:${hex}`), town = findJournal(`h:${hex}`);
  const group = key.startsWith("d:") || dun ? "Подземелья" : town ? "Поселения" : "Гексы";
  const root = await folder("ProcWorld", ["root", true]);
  const parent = await folder(group, ["group", group], root.id);
  const name = (dun ?? town)?.name;
  return (await folder(name ? `${name} (${hex})` : `Гекс ${hex}`, ["place", hex], parent.id)).id;
}
// Раскладываем уже созданных жителей по подпапкам
export async function sortActors() {
  for (const a of game.actors.contents) {
    const key = a.getFlag(ID, "person")?.split("/")[0];
    if (!key) continue;
    const id = await placeFolder(key);
    if (a.folder?.id !== id) await a.update({ folder: id });
  }
}
async function getActor(entry, key) {
  if (!allowedPack(entry.pack, "Actor")) return null; // последняя проверка источника перед созданием: отключённая библиотека не используется никогда
  const src = `${entry.pack}.${entry.id}`, dir = await placeFolder(key);
  const have = game.actors.find(a => a.getFlag(ID, "src") === src && a.folder?.id === dir);
  if (have) return have;
  return game.actors.importFromCompendium(game.packs.get(entry.pack), entry.id, { folder: dir, flags: { [ID]: { src } } });
}

// Уникальный персонаж: копия шаблона из компендиума с новым именем и историей в биографии
async function personActor(template, person, key, slotId, replaced = false) {
  const flag = `${key}/${slotId}`;
  const have = game.actors.find(a => a.getFlag(ID, "person") === flag);
  const tpl = have?.getFlag(ID, "tpl");
  // житель, сделанный из библиотеки, которую мастер отключил, заменяется новым; старый актёр не удаляется (данные мастера целы), а лишь отвязывается
  const stale = have && (replaced || (tpl && !allowedPack(tpl.split(".").slice(0, -1).join("."), "Actor")));
  if (have && !stale) return have;
  if (stale) await have.update({ [`flags.${ID}.person`]: `${flag}#old`, [`flags.${ID}.retired`]: true }).catch(err => report("Жители", err, { quiet: true }));
  const data = template.toObject();
  delete data._id;
  data.name = person.display;
  data.folder = await placeFolder(key);
  data.flags = { ...(data.flags ?? {}), [ID]: { person: flag, tpl: template.getFlag(ID, "src") ?? null } }; // метку src не переносим, иначе копия сойдёт за шаблон
  data.prototypeToken = { ...(data.prototypeToken ?? {}), name: person.display };
  foundry.utils.setProperty(data, "system.details.biography.value", person.bio);
  foundry.utils.setProperty(data, "system.details.biography.public", person.pub);
  data.ownership = { default: 0 };
  return Actor.create(data);
}

// slots: [{slot, x, y (в пикселях), biome?, wet?, disposition?}]; poolFor(slot) -> список кандидатов
export async function spawnSlots(scene, key, slots, { seed, poolFor, disposition, villager = false, onProgress = null, wealth = null }) {
  const state = readHex(key), tokens = [], fresh = {};
  const all = await bestiary(), loot = LOOT[game.settings.get(ID, "lootAmount")] ?? 1, kinds = new Map(all.map(e => [`${e.pack}.${e.id}`, e.kind]));
  let slotN = 0;
  for (const slot of slots) {
    try { onProgress?.(slotN++, slots.length); } catch (e) { /* прогресс не должен мешать */ }
    if (state.cleansed && slot.undead) continue; // владыка повержен — мёртвые упокоены
    if (state.dead?.[slot.slot]) continue; // этого уже убили
    const rand = seeded(hashStr(slot.group ?? slot.slot), hashStr(key), seed + 17); // у группы один генератор на всех: вид зверя одинаковый
    let rec = state.spawns?.[slot.slot], isNew = false, replaced = false;
    // запомненное существо из библиотеки, которую мастер с тех пор отключил, выбирается заново из разрешённых
    if (rec && (!game.packs.get(rec.pack) || !allowedPack(rec.pack, "Actor"))) { rec = null; replaced = true; }
    if (!rec) {
      const pool = poolFor(slot, all);
      if (!pool.length) continue;
      const e = slot.biome && !pool.custom ? pickFauna(pool, slot, rand) : pool[Math.floor(rand() * pool.length)]; // списки мастера — без подбора по биому
      rec = { pack: e.pack, id: e.id, name: e.name, cr: e.cr, ...(pool.temper ? { temper: pool.temper } : {}) }; // 0.46: нрав из окна «Существа по местам»
      isNew = true;
    }
    if (slot.group && slot.idx >= packSize(rec.name, rec.cr ?? 0, seeded(hashStr(slot.group), hashStr(key), seed + 19), groupSizes())) continue; // для этого вида группа меньше
    if (isNew) fresh[slot.slot] = rec;
    let actor = await getActor(rec, key);
    if (!actor) continue;
    if (slot.person) actor = await personActor(actor, slot.person, key, slot.slot, replaced) ?? actor;
    // травоядные и мелкая живность не враждебны: они убегают от героев, а не нападают (см. ai.js)
    const calm = rec.temper ? rec.temper !== "hostile" : slot.biome && temperOf(rec.name, rec.cr ?? 0) === "flee";
    // добыча у каждого токена своя (в delta), общий актёр вида остаётся пустым
    const trade = traderSettings();
    if (wealth) trade.factor = Math.max(1, Math.round(trade.factor * (WEALTH_FACTOR[wealth - 1] ?? 1))); // богатство поселения
    const job = traderOf(slot.person?.job, trade.who);
    const drop = job && loot > 0 ? await rollStock({ job, rand: seeded(hashStr(slot.slot), hashStr(key), seed + 37), ...trade }).catch(err => (console.error(ID, "ассортимент:", err), null))
      : loot > 0 ? await rollLoot({ kind: lootKind(kinds.get(`${rec.pack}.${rec.id}`), { ...slot, villager: slot.villager ?? villager }), cr: rec.cr ?? 0, name: rec.name,
      rand: seeded(hashStr(slot.slot), hashStr(key), seed + 31), amount: loot }).catch(err => (console.error(ID, "добыча:", err), null)) : null;
    const td = await actor.getTokenDocument({
      x: slot.x, y: slot.y, disposition: slot.disposition ?? (calm ? 0 : disposition), level: scene.firstLevel?.id, ...(drop ? { delta: drop } : {}),
      flags: { [ID]: { slot: slot.slot, key, villager: slot.villager ?? villager, undead: !!slot.undead, roam: !!slot.roam, job: slot.person?.job ?? null,
        group: slot.group ?? null, idx: slot.idx ?? 0, anchor: slot.anchor ?? null, leash: slot.leash ?? 0, ...(rec.temper ? { temper: rec.temper } : {}) } }
    });
    tokens.push(td.toObject());
  }
  if (tokens.length) await scene.createEmbeddedDocuments("Token", tokens);
  if (Object.keys(fresh).length) await mutate(key, st => Object.assign(st.spawns, fresh));
  return tokens.length;
}

// ---------- Журналы
export async function journalFolder() {
  return game.folders.find(f => f.type === "JournalEntry" && f.getFlag(ID, "root"))
    ?? Folder.create({ name: "ProcWorld", type: "JournalEntry", flags: { [ID]: { root: true } } });
}
export const findJournal = key => game.journal.find(j => j.getFlag(ID, "key") === key);

export async function ensureJournal(key, title, pages) {
  const have = findJournal(key);
  if (have) return have;
  const folder = await journalFolder();
  return JournalEntry.create({
    name: title, folder: folder.id, ownership: { default: 2 }, flags: { [ID]: { key } },
    pages: pages.map(p => ({ name: p.name, type: "text", text: { content: p.html, format: 1 }, ownership: { default: p.gm ? 0 : -1 } }))
  });
}

export async function chronicle(key, text) {
  const j = findJournal(key), page = j?.pages.find(p => p.name === "Для мастера");
  if (!page) return;
  const line = `<p><strong>${new Date().toLocaleString("ru-RU")}</strong> — ${text}</p>`;
  const html = page.text.content;
  const next = /<div class="pw-log">/.test(html) ? html.replace(/(<div class="pw-log">)([\s\S]*?)(<\/div>)/, (_, a, b, c) => a + b + line + c) : html + line;
  await page.update({ "text.content": next });
}

export async function addToPage(key, pageName, marker, html) {
  const page = findJournal(key)?.pages.find(p => p.name === pageName);
  if (!page || page.text.content.includes(marker)) return;
  await page.update({ "text.content": page.text.content + html });
}

// ---------- Учёт убитых
export function registerDeathHooks(unloading, onLord) {
  const isGM = () => game.users.activeGM?.isSelf;
  const die = async (td, how) => {
    const f = td?.flags?.[ID];
    if (!f?.slot || !isGM() || unloading.has(td.parent?.id)) return;
    if (readHex(f.key).dead?.[f.slot]) return;
    await mutate(f.key, st => { st.dead[f.slot] = { name: td.name, how, t: Date.now() }; });
    await chronicle(f.key, f.villager ? `${how}: ${td.name} (житель).` : `${how}: ${td.name}.`);
    if (f.slot === "lord" && how === "Погиб") onLord?.(td.parent, f.key, td.name);
  };
  const hpOf = changes => foundry.utils.getProperty(changes, "system.attributes.hp.value") ?? foundry.utils.getProperty(changes, "delta.system.attributes.hp.value");
  Hooks.on("updateActor", (actor, changes) => { const hp = hpOf(changes); if (actor.token && hp !== undefined && hp <= 0) die(actor.token, "Погиб"); });
  Hooks.on("updateToken", (td, changes) => { const hp = hpOf(changes); if (hp !== undefined && hp <= 0) die(td, "Погиб"); });
  Hooks.on("createActiveEffect", effect => { if (effect.statuses?.has("dead") && effect.parent?.token) die(effect.parent.token, "Погиб"); });
  Hooks.on("deleteToken", td => die(td, "Убран мастером")); // удалённый вручную токен тоже не должен вернуться
}
