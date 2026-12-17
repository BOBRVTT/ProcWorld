// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Доски объявлений и задания в поселениях.
// Задания хранятся страницами журнала «Доска объявлений — <поселение>», который видит только мастер: его можно править,
// удалять страницы и добавлять свои (любая новая страница становится объявлением). Игрок узнаёт о заданиях, только
// подойдя к доске и открыв её; взятое задание открывается ему (права «наблюдатель» на страницу) и пишется в чат.
import { ID, report, esc, whisperGM, setting } from "./core.js";
import { seeded, pick, between } from "./rng.js";
import { journalFolder, readHex } from "./life.js";
import { WEALTH_NAMES } from "./features.js";

const NEAR = 4; // клеток до доски
const TYPES = {
  hunt: { name: "Охота на зверя", w: 3, need: c => c.biome !== "dead" },
  monster: { name: "Чудовище у дорог", w: 2 },
  bandits: { name: "Разбойники", w: 2, need: c => c.wealth >= 3 },
  escort: { name: "Сопровождение", w: 2, need: c => c.kind === "city" || c.wealth >= 4 },
  caravan: { name: "Охрана обоза", w: 2, need: c => c.wealth >= 3 },
  delivery: { name: "Доставка", w: 3 },
  missing: { name: "Пропавший человек", w: 2 },
  herbs: { name: "Сбор трав и редкостей", w: 2, need: c => !["desert", "dead"].includes(c.biome) || c.near.includes("fey") },
  dungeon: { name: "Зачистка подземелья", w: 3, need: c => c.near.includes("dungeon") },
  ruins: { name: "Разведка руин", w: 2, need: c => c.near.includes("ruins") || c.near.includes("dungeon") },
  bounty: { name: "Награда за голову", w: 2, need: c => c.kind === "city" || c.wealth >= 4 },
  investigate: { name: "Расследование", w: 2, need: c => c.kind === "city" },
  defend: { name: "Защита поселения", w: 2, need: c => c.wealth <= 3 || c.near.includes("dead") },
  retrieve: { name: "Вернуть украденное", w: 2 },
  curse: { name: "Проклятие и нечисть", w: 1, need: c => c.near.includes("dead") || c.near.includes("fey") || c.biome === "dead" },
  sea: { name: "Морское поручение", w: 3, need: c => c.coastal },
  work: { name: "Работа за плату", w: 2, need: c => c.wealth <= 4 }
};
const BEAST = { swamp: ["болотная гидра", "стая крокодилов", "ведьма-карга"], mire: ["кровавая карга", "упырь из топи", "болотный тролль"], jungle: ["пантера-людоед", "гигантская змея", "стая ящеров"], conifer: ["медведь-шатун", "стая волков", "лесной тролль"], scorched: ["огненная саламандра", "мародёры", "голодные волки"], volcanic: ["саламандра", "огненный элементаль", "красный дракончик"], volcano: ["огненный элементаль", "магмовый дракон"], forest: ["волк-людоед", "бешеный медведь", "кабан-секач", "стая волков"], snow: ["снежный медведь", "белый волк", "йети"], mountain: ["горный тролль", "грифон", "пещерный медведь"],
  desert: ["гигантский скорпион", "песчаный червь", "стая гиен"], plains: ["стая волков", "кабан-секач", "дикий бык"], water: ["болотный крокодил", "гигантская жаба", "морской змей"],
  fey: ["блуждающий огонёк", "одичавший единорог", "терновый зверь"], dead: ["костяной пёс", "трупоед", "упырь"] };
const ITEMS = ["семейная реликвия", "печать гильдии", "храмовый подсвечник", "долговая книга", "ларец с письмами", "меч прадеда", "карта старых шахт"];
const GOODS = ["бочонок вина", "письмо", "лекарства", "посылку с травами", "ящик инструментов", "свёрток с тканью", "мешок зерна"];
const CLIENTS = ["староста", "трактирщик", "кузнец", "вдова мельника", "храмовый служка", "купец", "капитан стражи", "травница", "рыбак", "ростовщик"];
const RICH_CLIENTS = ["гильдия купцов", "городской совет", "знатный дом", "казначей", "настоятель храма"];

function textFor(type, c, r) {
  const beast = pick(r, BEAST[c.biome] ?? BEAST.plains), item = pick(r, ITEMS), goods = pick(r, GOODS), days = between(r, 2, 6);
  const t = {
    hunt: [`Разыскивается охотник!`, `Близ ${c.town} объявился ${beast}. Режет скот, нападает на путников. Нужны смельчаки, которые выследят и убьют зверя.`],
    monster: [`Опасность на дорогах`, `На тракте видели чудовище. Двое возниц не вернулись. Кто избавит дорогу от напасти — получит награду.`],
    bandits: [`Разбойники!`, `Шайка грабит путников в ${days} днях пути от ${c.town}. Говорят, у них логово в старом лесу или заброшенной сторожке.`],
    escort: [`Нужна охрана`, `Почтенному путнику нужны провожатые до соседнего поселения. Платят за дорогу и за молчание.`],
    caravan: [`Охрана обоза`, `Обоз уходит через ${days} дня. Нужны крепкие руки и острые клинки до следующего города.`],
    delivery: [`Доставить груз`, `Требуется отнести ${goods} в соседнее поселение. Груз хрупкий, получатель ждёт к сроку.`],
    missing: [`Пропал человек`, `${pick(r, ["Сын мельника", "Молодая пастушка", "Сборщик налогов", "Старый охотник"])} ушёл ${days} дня назад и не вернулся. Родные просят помочь.`],
    herbs: [`Нужны травы`, `Травнице нужны редкие травы, что растут только в глуши. Плата щедрая, если принесёте свежими.`],
    dungeon: [`Зачистить подземелье`, `Из старого подземелья неподалёку выбираются твари. Нужно спуститься и покончить с ними.`],
    ruins: [`Разведка руин`, `В руинах неподалёку видели огни. Совет хочет знать, кто там поселился.`],
    bounty: [`Награда за голову`, `Разыскивается ${pick(r, ["конокрад по прозвищу Кривой", "беглый наёмник", "фальшивомонетчик", "поджигатель"])}. Живым — вдвое дороже.`],
    investigate: [`Расследование`, `В ${c.town} творится неладное: ${pick(r, ["пропадают вещи со складов", "кто-то травит колодцы", "по ночам на улицах находят странные знаки", "исчез городской писарь"])}. Нужны надёжные люди.`],
    defend: [`Защитить поселение`, `Говорят, скоро нагрянут ${pick(r, ["налётчики", "голодные звери", "мертвецы с пустошей", "гоблины"])}. Нужны бойцы, чтобы помочь удержать частокол.`],
    retrieve: [`Вернуть украденное`, `Украдена ${item}. Хозяин не пожалеет денег за возвращение и имя вора.`],
    curse: [`Нечисть`, `Над окраиной ${c.town} что-то неладно: скот болеет, по ночам слышен плач. Нужен тот, кто разберётся с проклятием.`],
    sea: [`Морское поручение`, `${pick(r, ["Пропал рыбацкий баркас", "Контрабандисты прячут груз в бухте", "У рифов сел на мель торговый корабль", "Маяк погас и смотритель молчит"])}. Нужны люди, не боящиеся воды.`],
    work: [`Работа за плату`, `Требуются руки: ${pick(r, ["починить мост", "разобрать завал на дороге", "помочь со жатвой", "отстроить сгоревший амбар"])}. Кормёжка и плата.`]
  }[type];
  return t;
}

// Задания для поселения. Повторяемо по сиду и координатам; c — условия поселения.
export function makeQuests(c) {
  const r = seeded(c.col * 13 + 5, c.row * 7 + 3, c.seed + 9191);
  const wantN = Math.max(1, Math.round((setting("questCount", 5)) * (c.kind === "city" ? 1 : 0.5)));
  const pool = Object.entries(TYPES).filter(([, d]) => !d.need || d.need(c));
  const out = [], used = new Map();
  for (let n = 0; n < wantN && pool.length; n++) {
    const total = pool.reduce((s, [k, d]) => s + d.w / (1 + (used.get(k) ?? 0) * 2), 0);
    let x = r() * total, type = pool[0][0];
    for (const [k, d] of pool) { x -= d.w / (1 + (used.get(k) ?? 0) * 2); if (x <= 0) { type = k; break; } }
    used.set(type, (used.get(type) ?? 0) + 1);
    const [title, body] = textFor(type, c, r);
    const danger = between(r, 1, 3) + (["dungeon", "monster", "curse"].includes(type) ? 1 : 0);
    const reward = Math.round((10 + 15 * danger + between(r, 0, 20)) * (0.5 + c.wealth * 0.25));
    const client = c.wealth >= 5 && r() < 0.5 ? pick(r, RICH_CLIENTS) : pick(r, CLIENTS);
    out.push({ type, title, body, danger, reward, client });
  }
  return out;
}

const pageHtml = q => `<h2>${esc(q.title)}</h2><p>${esc(q.body)}</p><p><strong>Заказчик:</strong> ${esc(q.client)}</p>
  <p><strong>Награда:</strong> ${q.reward} зм</p><p><strong>Опасность:</strong> ${"★".repeat(q.danger)}${"☆".repeat(Math.max(0, 4 - q.danger))}</p>`;

const boardKey = key => `b:${key}`;
export const findBoard = key => game.journal.find(j => j.getFlag(ID, "key") === boardKey(key));

// Создаёт журнал доски (если ещё нет) и заметку-доску на сцене
export async function setupBoard(scene, model, { key, seed, col, row, kind, title, wealth, biome, near = [], coastal = false }) {
  if (!setting("questBoards", true)) return;
  const size = scene.grid.size, mid = model.N >> 1;
  const [px, py] = model.places.market ?? model.places.well ?? [mid, mid];
  const bx = (px + 2) * size, by = (py - 1) * size;
  let journal = findBoard(key);
  if (!journal) {
    const quests = makeQuests({ seed, col, row, kind, wealth, biome, town: title, near, coastal });
    journal = await JournalEntry.create({
      name: `Доска объявлений — ${title}`, folder: (await journalFolder())?.id, ownership: { default: 0 },
      flags: { [ID]: { key: boardKey(key), board: true } },
      pages: [
        { name: "Для мастера", type: "text", sort: 0, flags: { [ID]: { gmNote: true } }, text: { content: `<h2>Доска объявлений: ${esc(title)}</h2>
          <p>Богатство поселения: ${WEALTH_NAMES[(wealth ?? 4) - 1]}. Каждая страница этого журнала (кроме этой) — объявление на доске.
          Страницы можно править, удалять и добавлять. Игроки видят объявление только у доски, а взятое задание открывается взявшему.</p>` } },
        ...quests.map((q, n) => ({ name: q.title, type: "text", sort: (n + 1) * 100, flags: { [ID]: { quest: { ...q, status: "open" } } }, text: { content: pageHtml(q) } }))
      ]
    });
  }
  if (!scene.notes.some(n => n.getFlag(ID, "board"))) {
    await scene.createEmbeddedDocuments("Note", [{ entryId: journal.id, x: bx, y: by, text: "Доска объявлений", fontSize: 32, iconSize: 40,
      texture: { src: "icons/svg/scroll.svg" }, flags: { [ID]: { board: key } } }]);
  }
  await scene.setFlag(ID, "board", [bx, by]);
}

// Объявления, доступные у доски
function listFor(journal) {
  return journal.pages.contents.filter(p => !p.getFlag(ID, "gmNote")).sort((a, b) => a.sort - b.sort).map(p => {
    const q = p.getFlag(ID, "quest") ?? {};
    return { id: p.id, name: p.name, status: q.status ?? "open", takenBy: q.takenByName, html: p.text?.content ?? "" };
  }).filter(q => q.status !== "hidden" && q.status !== "done");
}

// ---------- Игрок
export function openBoard(scene = canvas.scene) {
  const key = scene?.getFlag(ID, "hex"), at = scene?.getFlag(ID, "board");
  if (!key || !at) return ui.notifications.warn("Здесь нет доски объявлений.");
  if (game.user.isGM) return showBoard({ sceneId: scene.id, quests: listFor(findBoard(key) ?? { pages: { contents: [] } }), title: findBoard(key)?.name ?? "Доска" });
  const token = canvas.tokens.controlled[0]?.document ?? scene.tokens.find(t => t.actorId === game.user.character?.id);
  if (!token) return ui.notifications.warn("Выберите своего персонажа.");
  if (!game.users.activeGM) return ui.notifications.warn("Нужен мастер в игре.");
  game.socket.emit(`module.${ID}`, { act: "board", userId: game.user.id, sceneId: scene.id, tokenId: token.id });
}

async function showBoard({ sceneId, quests, title }) {
  const DialogV2 = foundry.applications.api.DialogV2;
  const content = quests.length ? quests.map(q => `<section class="pw-board-note">${q.html}
      ${q.status === "taken" ? `<p class="pw-taken">Задание уже взял: ${esc(q.takenBy ?? "кто-то")}</p>` : `<button type="button" data-take="${q.id}"><i class="fa-solid fa-hand"></i> Взять задание</button>`}</section>`).join("")
    : "<p>На доске пусто: только обрывки старых объявлений.</p>";
  const dlg = new DialogV2({ window: { title }, content: `<div class="procworld pw-board">${content}</div>`, buttons: [{ action: "close", label: "Отойти от доски", default: true }], position: { width: 520 } });
  await dlg.render(true);
  dlg.element.querySelectorAll("[data-take]").forEach(b => b.addEventListener("click", () => {
    const pageId = b.dataset.take;
    if (game.user.isGM) takeQuest({ userId: game.user.id, sceneId, pageId });
    else game.socket.emit(`module.${ID}`, { act: "boardTake", userId: game.user.id, sceneId, pageId });
    b.disabled = true; b.textContent = "Задание взято";
  }));
}

// ---------- Мастер
function nearBoard(scene, tokenId, user) {
  const at = scene.getFlag(ID, "board"), t = scene.tokens.get(tokenId);
  if (!at || !t || !t.actor?.testUserPermission(user, "OWNER")) return false;
  const s = scene.grid.size;
  return Math.hypot(t.x + t.width * s / 2 - at[0], t.y + t.height * s / 2 - at[1]) <= NEAR * s;
}

async function takeQuest({ userId, sceneId, pageId }) {
  const scene = game.scenes.get(sceneId), user = game.users.get(userId), journal = findBoard(scene?.getFlag(ID, "hex"));
  const page = journal?.pages.get(pageId);
  if (!page || !user) return;
  const q = page.getFlag(ID, "quest") ?? {};
  if (q.status === "taken") return tell(userId, "Это задание уже кто-то взял.");
  const who = user.character?.name ?? user.name;
  await page.update({ [`flags.${ID}.quest`]: { ...q, status: "taken", takenBy: userId, takenByName: who }, [`ownership.${userId}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER });
  if (journal.ownership?.[userId] === undefined || journal.ownership[userId] < 1)
    await journal.update({ [`ownership.${userId}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.LIMITED });
  await ChatMessage.create({ content: `<div class="procworld"><p><strong>${esc(who)}</strong> берёт задание с доски: «${esc(page.name)}».</p>${page.text?.content ?? ""}</div>`,
    whisper: [...new Set([userId, ...game.users.filter(u => u.isGM).map(u => u.id)])], speaker: { alias: "Доска объявлений" } });
}

const tell = (userId, text) => userId === game.user.id ? ui.notifications.info(text) : game.socket.emit(`module.${ID}`, { act: "say", userId, text });

// Обработчик сокета: доска открывается у мастера по запросу игрока только если герой стоит рядом
export function onSocket(msg) {
  try {
    if (msg.act === "boardShow" && msg.userId === game.user.id) return showBoard(msg);
    if (!game.users.activeGM?.isSelf) return;
    const scene = game.scenes.get(msg.sceneId), user = game.users.get(msg.userId);
    if (!scene || !user) return;
    if (msg.act === "board") {
      if (!nearBoard(scene, msg.tokenId, user)) return tell(msg.userId, `Подойдите к доске объявлений ближе (${NEAR} клеток).`);
      const journal = findBoard(scene.getFlag(ID, "hex"));
      game.socket.emit(`module.${ID}`, { act: "boardShow", userId: msg.userId, sceneId: scene.id, title: journal?.name ?? "Доска объявлений", quests: journal ? listFor(journal) : [] });
    }
    if (msg.act === "boardTake") return takeQuest(msg);
  } catch (err) { report("Доска объявлений", err); }
}

// Двойной щелчок по заметке-доске открывает доску (а не закрытый журнал)
export function onActivateNote(note) {
  if (!note?.document?.getFlag(ID, "board")) return true;
  openBoard(note.document.parent);
  return false;
}
