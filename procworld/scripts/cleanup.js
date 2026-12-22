// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Удаление пустых карт: когда игроки ушли с карты местности или подземелья, мастеру предлагается её убрать.
// Пока идёт переход (в том числе создание новой карты), ничего не спрашиваем и не удаляем: герои на новой карте появляются последними.
import { ID, safe, esc } from "./core.js";

let env = null; // { models, unloading, saveDoors, heroCount } из main.js
let moving = 0; // сколько переходов сейчас выполняется
let queue = Promise.resolve();
const asked = new Set(); // карты, о которых уже спрашивали, пока там никого нет (чтобы не спрашивать каждую минуту)
const dialogs = new Set(); // открытые окна с вопросом: { ids, dialog }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const isMap = s => ["local", "dungeon"].includes(s?.getFlag(ID, "type"));
const isEmpty = s => isMap(s) && !s.active && s.id !== canvas.scene?.id && !env.heroCount(s);
const watched = s => game.users.some(u => u.active && u.id !== game.user.id && u.viewedScene === s.id);

const emptyScenes = (ids, manual = false) => ids.map(id => game.scenes.get(id)).filter(s => s && isEmpty(s)
  && !(s.getFlag(ID, "type") === "dungeon" && !manual && game.settings.get(ID, "dunKeep"))); // подземелья сохраняются со всем состоянием

export function setupCleanup(deps) {
  env = deps;
  // Раз в минуту проверяем, не остались ли пустые карты, о которых не успели спросить (токены убрали вручную, переход мимо кнопок)
  setInterval(() => { if (game.ready && game.users?.activeGM?.isSelf) sweep(); }, 60000);
}

// Переход между картами: до его конца очистка ждёт
export async function whileMoving(fn) {
  moving++;
  try { return await fn(); } finally { moving--; }
}

// Герои снова на карте: прежний вопрос и прежний ответ «Оставить» больше не действуют, после ухода спросим заново
export async function revisited(scene) {
  asked.delete(scene.id);
  for (const d of [...dialogs].filter(d => d.ids.includes(scene.id))) {
    dismiss(d);
    queueCleanup(d.ids.filter(id => id !== scene.id), null);
  }
  if (scene.getFlag(ID, "keep")) await scene.unsetFlag(ID, "keep");
}
function dismiss(d) {
  dialogs.delete(d);
  for (const id of d.ids) asked.delete(id);
  d.dialog?.close();
}

// Игроки переключаются на новую сцену не сразу, поэтому карты, которые ещё смотрят, проверяем снова через несколько секунд
export function queueCleanup(ids, who, tries = 0) {
  if (!ids.length) return;
  if (moving) return void setTimeout(() => queueCleanup(ids, who, tries), 1000);
  queue = queue.then(async () => {
    const waiting = await cleanup(ids, who);
    if (waiting.length && tries < 12) setTimeout(() => queueCleanup(waiting, who, tries + 1), 4000);
  }).catch(err => console.error(ID, err));
}
export function sweep() {
  if (moving) return;
  const maps = game.scenes.filter(isMap);
  for (const s of maps) if (env.heroCount(s) && (asked.has(s.id) || s.getFlag(ID, "keep"))) safe("Удаление пустых карт", () => revisited(s));
  queueCleanup(maps.map(s => s.id), null);
}

// Возвращает карты, которые пока нельзя трогать (их проверим позже)
async function cleanup(ids, who, manual = false) {
  const mode = manual ? "ask" : game.settings.get(ID, "cleanup");
  if (!game.users.activeGM?.isSelf || mode === "never") return [];
  if (moving) return ids; // переход начался, пока ждали очереди
  const all = emptyScenes(ids, manual).filter(s => manual || (!s.getFlag(ID, "keep") && !asked.has(s.id)));
  const waiting = all.filter(watched).map(s => s.id), list = all.filter(s => !watched(s));
  if (!list.length) return waiting;
  if (mode === "always") await remove(list.map(s => s.id));
  else safe("Удаление пустых карт", () => ask(list, who)); // ответа не ждём: забытое окно не должно держать очередь
  return waiting;
}

async function ask(list, who) {
  const entry = { ids: list.map(s => s.id), dialog: null }, names = list.map(s => `«${esc(s.name)}»`).join(", ");
  for (const id of entry.ids) asked.add(id);
  dialogs.add(entry);
  let answer = null;
  try {
    answer = await foundry.applications.api.DialogV2.wait({
      window: { title: "ProcWorld: удалить карту?" }, rejectClose: false,
      render: (event, dialog) => { entry.dialog = dialog; if (!dialogs.has(entry)) dialog.close(); },
      content: `<p>${who ? `Игроки (${esc(who)}) покинули` : "Игроков больше нет на"} ${names}. Больше там никого нет.</p>
        <p>Удалить ${list.length > 1 ? "эти карты" : "эту карту"}? Убитые существа сохранятся, а при повторном заходе карта создастся заново точно такой же.</p>
        <p>«Оставить» — карта останется, а когда игроки уйдут с неё снова, я спрошу ещё раз.</p>`,
      buttons: [{ action: "yes", label: "Удалить", default: true }, { action: "keep", label: "Оставить" }]
    });
  } finally { dialogs.delete(entry); }
  if (answer === "yes") return remove(entry.ids);
  if (answer !== "keep") return;
  while (moving) await sleep(500);
  for (const id of entry.ids) { const s = game.scenes.get(id); if (s && !env.heroCount(s)) await s.setFlag(ID, "keep", true); }
}

// Пока окно было открыто, герои могли вернуться, поэтому перед удалением каждую карту проверяем заново
async function remove(ids) {
  for (const id of ids) {
    while (moving) await sleep(500);
    const s = game.scenes.get(id);
    if (!s) continue;
    if (!isEmpty(s)) { asked.delete(id); continue; }
    await safe("Подземелье: двери", () => env.saveDoors(s));
    if (moving || !isEmpty(s)) { asked.delete(id); continue; }
    env.unloading.add(id); env.models.delete(id); asked.delete(id);
    await s.delete();
  }
}

// Кнопка мастера: показать все покинутые карты и предложить удалить, даже если раньше выбрали «Оставить»
export async function cleanDialog() {
  if (moving) return ui.notifications.info("ProcWorld: сейчас идёт переход между картами, подождите немного.");
  const ids = game.scenes.filter(isMap).map(s => s.id);
  if (!emptyScenes(ids, true).length) return ui.notifications.info("Покинутых карт нет: на всех картах модуля есть игроки или вы сейчас на них.");
  for (const d of [...dialogs]) dismiss(d); // всё, о чём спрашивали раньше, войдёт в это окно
  const waiting = await cleanup(ids, null, true);
  if (waiting.length) ui.notifications.info("Некоторые карты ещё открыты у игроков, их можно убрать позже.");
}
