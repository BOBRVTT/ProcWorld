// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
import { terrain, BIOMES, DEAD_LAND, FEY_LAND, HEX_DIRS, groupOf5, NEW_BIOMES } from "./gen.js";
import { wealthOf, WEALTH_NAMES, waterSide } from "./features.js";
import { Progress, show as showProgress } from "./progress.js";
import { onHexChange, bindChat as travelChat } from "./travel.js";
import { onChatRoll, bindChat as stealthChat } from "./notice.js";
import { openPanel } from "./panel.js";
import { Roofs } from "./roofs.js";
import { buildDungeon5, dungeonLights, styleFor, floorDanger, STYLES } from "./dungeon.js";
import { DEPTHS } from "./underwater.js";
import { addExtra } from "./ui.js";
import { setupBoard, openBoard, onSocket as boardSocket, onActivateNote } from "./quests.js";
import { feyLore } from "./fey.js";
import { spawnMagic } from "./magic.js";
import { deadLore } from "./dead.js";
import { spawnUndead, onLordDeath } from "./undead.js";
import { AMOUNT, DANGER, PREDATORS, scaleSlots, monsterSlots } from "./population.js";
import { temperOf } from "./ai.js";
import { buildLocal, buildDungeon, animalSlots } from "./local.js";
import { isMega, MEGA_SHARE, poi, isRuined, seeded, partyLevel, worldLevel, spawnSlots, ensureJournal, chronicle, resetBestiary, registerDeathHooks, addToPage, sortActors, readHex, mutate, findJournal, groupSizes } from "./life.js";
import { settlementName, dungeonName, settlementLore, dungeonLore, makePerson, NOTABLE, NAMES } from "./names.js";
import { spawnChests, checkStashes } from "./chests.js";
import { MapLayer } from "./render.js";
import { lifeTick } from "./ai.js";
import { LEASH } from "./spawns.js";
import { lightSources, lightDocs, LIGHTS_V } from "./lights.js";
import { hashStr } from "./rng.js";
import { welcome, chatIntro } from "./welcome.js";
import { registerPacksMenu } from "./packs.js";
import { registerCreaturesMenu, customPool, wildKey, dunKey, townKey, townRole } from "./creatures.js";
import { registerBuildSettings, openBuilder, buildSocket, worldTimeTick, migrateFortresses, placeChests, flushChests } from "./build.js";
import { applyBuilds } from "./buildmap.js";
import { registerStatusMenu } from "./status.js";
import { resetLoot } from "./loot.js";
import { registerSettings } from "./settings.js";
import { registerMenus } from "./ui.js";
import { ID, report, safe, guard, esc } from "./core.js";
import { tr } from "./i18n.js";

const HEX = { cols: 20, rows: 16, size: 100 };
const LOCAL = { size: 50 };   // пикселей на клетку (5 футов); карта 500x500 клеток = 2500 футов
const DUN = { size: 50 };
const V = 6;
const FX = 6; // 0.49: 6 — размер города и деревни по карте и свой у каждого, кварталы сетки, малые карты. 0.48: 5 — дома с пристройками, усадьбы, сады, рынки, лабиринты, лагеря, пещеры. 0.47: 4 — вода болот, джунглей и прудов плавно сходит на нет у края биома. 0.46: 3 — реки без обрывов, трава и поля по биому, мостки через болото, высадка на сушу. 2 — города (0.45), 1 — 0.42
const HEX_H = HEX.size * 2 / Math.sqrt(3);
const unloading = new Set(); // сцены, которые удаляем сами или вручную — убитых при этом не записываем
const models = new Map();    // модели карт по id сцены (на каждом клиенте считаются из сида)
let busy = false, busySince = 0, layer = null, progress = null, roofs = null;

// ---------------------------------------------------------------- Настройки и хуки
Hooks.once("init", () => {
  registerSettings({ sync: () => syncLayer() });
  registerMenus();
  addExtra("dungeons", { html: dungeonExtraHtml, bind: dungeonExtraBind });
  registerPacksMenu(() => { resetBestiary(); resetLoot(); });
  registerCreaturesMenu();
  registerBuildSettings({ modelFor, wallDoc, refresh: id => { models.delete(id); if (canvas.scene?.id === id) syncLayer(); } });
  registerStatusMenu();
  game.keybindings.register(ID, "openHex", {
    name: "Открыть гекс (на карте мира) / войти в подземелье (на карте местности)", editable: [{ key: "KeyG" }],
    onDown: () => { const type = canvas.scene?.getFlag(ID, "type"); request(type === "world" ? "hex" : type === "dungeon" ? "down" : "dungeon", canvas.mousePosition); return true; }
  });
  game.keybindings.register(ID, "exitHex", {
    name: "Выйти на карту мира (с карты местности) / подняться из подземелья", editable: [{ key: "KeyH" }],
    onDown: () => { request(canvas.scene?.getFlag(ID, "type") === "dungeon" ? "up" : "exit"); return true; }
  });
});

Hooks.once("ready", () => {
  console.log(`${ID} ${game.modules.get(ID)?.version} загружен`);
  setTimeout(() => { welcome().catch(err => console.error(ID, err)); chatIntro().catch(err => console.error(ID, err)); }, 2000);
  // такт ИИ: интервал из настроек (по умолчанию 1 с); один сбой не останавливает цикл
  const tick = () => {
    try {
      const scene = canvas.scene;
      if (["local", "dungeon"].includes(scene?.getFlag(ID, "type"))) {
        lifeTick(scene, modelFor(scene));
        if (game.users.activeGM?.isSelf) checkStashes(scene).catch(err => console.error(ID, "тайники:", err));
      }
    } catch (err) { report("ИИ: такт", err, { quiet: true }); }
    setTimeout(tick, Math.max(250, Number(game.settings.get(ID, "aiTick")) || 1000));
  };
  setTimeout(tick, 1000);
  registerDeathHooks(unloading, onLordDeath);
  if (game.users.activeGM?.isSelf) sortActors();
  setInterval(trackParty, 300);
  game.socket.on(`module.${ID}`, msg => {
    if (msg.act === "enter" && game.users.activeGM?.isSelf) run(() => enter(msg), msg.userId);
    if (msg.act === "view" && msg.userId === game.user.id) setTimeout(() => show(msg.sceneId, msg.pos), 1500);
    if (msg.act === "say" && msg.userId === game.user.id) ui.notifications[msg.level === "warn" ? "warn" : "info"](msg.text);
    if (msg.act === "progress" && !game.user.isGM) safe("Прогресс генерации", () => showProgress(msg));
    if (String(msg.act).startsWith("board")) boardSocket(msg);
    if (msg.act === "build") safe("Строительство", () => buildSocket(msg));
    if (msg.act === "redraw") syncLayer(); // место переименовали — подписи на карте мира
  });
});

Hooks.on("getSceneControlButtons", controls => {
  const tools = controls.tokens.tools;
  const add = (name, title, icon, fn, visible = true) => tools[name] = {
    name, title, icon, button: true, visible, order: Object.keys(tools).length, onChange: fn
  };
  const f = canvas.scene?.flags?.[ID], type = f?.type, gm = game.user.isGM;
  // Каждая кнопка делает одно дело и видна только там, где это дело возможно
  add("pwWorld", tr("Карта мира"), "fa-solid fa-earth-europe", () => run(openWorld), gm);
  add("pwOpenHex", tr("Открыть гекс (G)"), "fa-solid fa-map-location-dot", () => request("hex"), type === "world");
  add("pwDungeon", tr(f?.dive ? "Погрузиться под воду (G)" : "Войти в подземелье (G)"), "fa-solid fa-dungeon", () => request("dungeon"), type === "local" && !!f?.door);
  add("pwUp", tr("Подняться из подземелья (H)"), "fa-solid fa-stairs", () => request("up"), type === "dungeon");
  add("pwDown", tr("Спуститься на этаж ниже (G)"), "fa-solid fa-person-arrow-down-to-line", () => request("down"), type === "dungeon" && !!f?.down);
  add("pwExit", tr("Выйти на карту мира (H)"), "fa-solid fa-person-walking-arrow-right", () => request("exit"), type === "local");
  add("pwShift", tr("Сдвинуть карту мира"), "fa-solid fa-arrows-up-down-left-right", () => run(shiftDialog), gm && type === "world");
  add("pwBoard", tr("Доска объявлений"), "fa-solid fa-scroll", () => openBoard(), type === "local" && !!f?.board);
  add("pwBuild", tr("Строительство"), "fa-solid fa-trowel-bricks", () => openBuilder(), type === "local" && (gm || game.settings.get(ID, "buildWho") === "players"));
  add("pwRename", tr("Переименовать место"), "fa-solid fa-signature", () => run(renameDialog), gm && (type === "local" || type === "dungeon"));
  add("pwNpc", tr("Панель NPC"), "fa-solid fa-users-gear", () => openPanel(), gm);
  add("pwClean", tr("Убрать покинутые карты"), "fa-solid fa-broom", () => run(cleanDialog), gm);
});

// 0.48: карту мира можно открыть и без открытой сцены — кнопкой во вкладке «Сцены», из окна приветствия или макросом ProcWorld.openWorld()
Hooks.on("renderSceneDirectory", (app, html) => safe("Кнопка карты мира", () => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html?.[0]; if (!root || root.querySelector(".pw-open-world")) return;
  const b = document.createElement("button"); b.type = "button"; b.className = "pw-open-world";
  b.innerHTML = `<i class="fa-solid fa-earth-europe"></i> ${tr("ProcWorld: карта мира")}`;
  b.addEventListener("click", ev => { ev.preventDefault(); run(openWorld); });
  const where = root.querySelector(".header-actions, .directory-header .action-buttons, header .action-buttons, .directory-header") ?? root;
  where.append(b);
}));
Hooks.once("ready", () => { globalThis.ProcWorld = { ...(globalThis.ProcWorld ?? {}), openWorld: () => run(openWorld) };
  if (game.user.isGM && !canvas.scene) ui.notifications.info(tr("ProcWorld: сцен нет — откройте карту мира кнопкой «ProcWorld: карта мира» во вкладке «Сцены»."));
});

// ---------------------------------------------------------------- Переименование мест (0.46)
// Новое имя хранится в состоянии гекса (title — поселение, dtitle — подземелье) и подменяет придуманное модулем везде:
// на карте мира, в названиях сцен, журналов и папок.
NAMES.of = (col, row, what) => { try { const st = readHex(`h:${col},${row}`); return (what === "dungeon" ? st.dtitle : st.title) || undefined; } catch { return undefined; } };
async function renameDialog() {
  const scene = canvas.scene, f = scene?.flags?.[ID]; if (!f?.col && f?.col !== 0) return;
  const what = f.type === "dungeon" ? "dungeon" : "place", seed = f.seed;
  const old = what === "dungeon" ? dungeonName(seed, f.col, f.row) : settlementName(f.poi ?? "village", seed, f.col, f.row);
  const name = await foundry.applications.api.DialogV2.prompt({ window: { title: what === "dungeon" ? "Переименовать подземелье" : "Переименовать место" },
    content: `<p>Новое название (пусто — вернуть придуманное модулем):</p><input type="text" name="pwName" value="${esc(old)}" autofocus style="width:100%">`,
    ok: { label: "Переименовать", callback: (ev, btn) => btn.form.elements.pwName.value.trim() }, rejectClose: false });
  if (name === null || name === undefined || name === old) return;
  const key = `h:${f.col},${f.row}`;
  await mutate(key, st => { if (what === "dungeon") st.dtitle = name || undefined; else st.title = name || undefined; });
  const now = what === "dungeon" ? dungeonName(seed, f.col, f.row) : settlementName(f.poi ?? "village", seed, f.col, f.row);
  const swap = n => n?.includes(old) ? n.split(old).join(now) : null;
  for (const sc of game.scenes.filter(x => x.flags?.[ID]?.col === f.col && x.flags?.[ID]?.row === f.row)) { const n = swap(sc.name); if (n) await sc.update({ name: n, navName: swap(sc.navName) ?? "" }); }
  for (const j of game.journal) { const n = swap(j.name); if (n && (j.flags?.[ID] || j.folder?.flags?.[ID] || game.folders.get(j.folder?.folder?.id)?.flags?.[ID])) await j.update({ name: n }); }
  for (const d of game.folders.filter(x => x.flags?.[ID] || x.folder?.flags?.[ID])) { const n = swap(d.name); if (n) await d.update({ name: n }); }
  ui.notifications.info(`ProcWorld: «${old}» теперь «${now}».`);
  game.socket.emit(`module.${ID}`, { act: "redraw" }); syncLayer();
}

Hooks.on("preDeleteScene", scene => { unloading.add(scene.id); });
let timeTick = null; // доход построек: смена суток по часам мира (не чаще раза в 2 с)
Hooks.on("updateWorldTime", () => { clearTimeout(timeTick); timeTick = setTimeout(() => safe("Строительство: сутки", worldTimeTick), 2000); });
Hooks.on("updateToken", (token, changes) => { if ("x" in changes || "y" in changes) safe("Подземелье: ловушки", () => checkTraps(token)); });
Hooks.on("activateNote", note => onActivateNote(note));
Hooks.on("renderChatMessageHTML", (message, html) => safe("Сообщения чата", () => { travelChat(message, html); stealthChat(message, html); }));
Hooks.on("createChatMessage", message => safe("Скрытность", () => onChatRoll(message)));
Hooks.on("canvasReady", () => { setTimeout(() => { try { ui.controls?.initialize?.(); } catch (err) { console.warn(ID, "кнопки:", err); } }, 0); syncLayer(); migrateLights().catch(err => console.error(ID, err)); migrateSight().catch(err => console.error(ID, err)); safe("Окна", migrateWindows); safe("Туман", migrateFog); safe("Уступы", migrateCliffs); safe("Крепости героев", () => migrateFortresses(canvas.scene)); safe("Сундуки построек", () => flushChests().then(() => placeChests(canvas.scene))); });
Hooks.on("canvasTearDown", () => { layer?.destroy(); layer = null; roofs?.detach(); roofs = null; });
Hooks.on("updateScene", (scene, changes) => {
  const moved = ["oc", "or", "visited"].some(k => foundry.utils.hasProperty(changes, `flags.${ID}.${k}`));
  if (scene.id === canvas.scene?.id && moved) syncLayer(); // карту мира сдвинули (по любой оси)
});

// ---------------------------------------------------------------- Отрисовка
function syncLayer() {
  layer?.destroy(); layer = null;
  roofs?.detach(); roofs = null;
  const scene = canvas.scene, f = scene?.flags?.[ID];
  if (!f?.type) return;
  try {
    layer = new MapLayer({ fast: game.settings.get(ID, "fastMap") });
    layer.attach();
    if (f.type === "world") {
      layer.setWorld({ scene, oc: f.oc, or: f.or, seed: f.seed, cols: HEX.cols, rows: HEX.rows, hexPos,
        canSee: worldVisibility(scene), deadAt: (wx, wy) => isDeadLand(wx, wy, f.seed), ruinedAt: (col, row, kind) => ruinedAt(col, row, kind, f.seed),
        terrainAt: (wx, wy, col, row) => col === undefined ? terrain(wx, wy, f.seed, false, blightLevel(), feyLevel(), biomeMix()) : worldTerrain(scene, col, row, wx, wy, f.seed),
        poiAt: (col, row, wx, wy) => { const g = readHex(`h:${col},${row}`).gen; return g?.seed === f.seed && g.poi !== undefined ? g.poi : poi(col, row, wx, wy, f.seed, poiSettings()); },
        megaAt: (col, row) => megaAt(col, row, f.seed) });
    } else {
      const model = modelFor(scene);
      model.roofLabels = f.type === "local" && game.settings.get(ID, "roofs") === "on"; // 0.46: названия на крышах вместо табличек
      layer.setLocal(model, { size: scene.grid.size, seed: f.seed, col: f.col, row: f.row });
      if (f.type === "local" && game.settings.get(ID, "roofs") === "on" && model.blds?.length) safe("Крыши", () => { roofs = new Roofs(scene, model); roofs.attach(); });
    }
  } catch (err) { console.error(ID, err); ui.notifications.error(`ProcWorld: не удалось нарисовать карту (${err.message})`); }
}

// Мегаполис ли город на гексе: у посещённых — как запомнено, у новых — по настройке (старые посещённые гексы — обычные города)
// 0.46: заброшенные мегаполисы — часть мегаполисов в руинах (настройка «Заброшенные мегаполисы»)
const MAP_N = { "2500": 500, "1250": 250, "625": 125 };
const MEGA_RUIN = { none: 0, rare: 0.15, normal: 0.3, many: 0.5 };
function ruinedAt(col, row, kind, seed) {
  if (isRuined(col, row, kind, seed)) return true;
  if (kind !== "city") return false;
  const g = readHex(`h:${col},${row}`).gen;
  if (g?.seed === seed) return !!g.megaRuin;
  return megaAt(col, row, seed) && seeded(col, row, seed + 919)() < (MEGA_RUIN[game.settings.get(ID, "megaRuins")] ?? 0);
}
function megaAt(col, row, seed) {
  const st = readHex(`h:${col},${row}`);
  if (st.gen?.seed === seed) return !!st.gen.mega;
  if (Object.keys(st.spawns ?? {}).length || findJournal(`h:${col},${row}`)) return false;
  return isMega(col, row, seed, MEGA_SHARE[game.settings.get(ID, "megaCities")] ?? 0);
}

// Мёртвые земли: уровень из настроек и проверка гекса по его центру
const blightLevel = () => Number(game.settings.get(ID, "blight")) || 0;
const isDeadLand = (wx, wy, seed) => DEAD_LAND.has(terrain(wx, wy, seed, false, blightLevel(), 0, biomeMix()));

const feyLevel = () => Number(game.settings.get(ID, "fey")) || 0;

// Редкость биомов: только то, что отличается от «обычно»
const biomeMix = () => {
  const mix = Object.fromEntries(Object.keys(BIOMES).map(k => [k, game.settings.get(ID, `biome_${k}`)]).filter(([, v]) => v !== "normal"));
  if (game.settings.get(ID, "newBiomes")) { // новые биомы (0.41): метка b2 запоминается за гексом при первом посещении
    mix.b2 = 1;
    for (const k of Object.keys(NEW_BIOMES)) { const v = game.settings.get(ID, `nb_${k}`); if (v !== "normal") mix[`x_${k}`] = v; }
  }
  return mix;
};
// Местность гекса на карте мира: у посещённых гексов — по сохранённым параметрам (иначе карта мира разошлась бы с картой местности)
function worldTerrain(scene, col, row, wx, wy, seed) {
  const g = readHex(`h:${col},${row}`).gen;
  if (g?.seed === seed && g.layout) return terrain(wx, wy, seed, false, g.blight ?? 0, g.feyLevel ?? 0, g.mix);
  return terrain(wx, wy, seed, false, blightLevel(), feyLevel(), biomeMix());
}
const poiSettings = () => ({ mix: biomeMix(), cities: game.settings.get(ID, "cities"), villages: game.settings.get(ID, "villages"), dungeons: game.settings.get(ID, "dungeons") });

// Центр токена по его документу (а не по анимируемой картинке): учитываем реальный размер ячейки гекса
const tokenCenter = td => ({
  x: td.x + td.width * (td.parent.grid.sizeX ?? HEX.size) / 2,
  y: td.y + td.height * (td.parent.grid.sizeY ?? HEX_H) / 2
});
// Центр токена считает сам Foundry (у гексов ячейка не квадратная, самодельная формула ошибалась)
const center = td => {
  try { const c = td.getCenterPoint?.(); if (c && Number.isFinite(c.x)) return { x: c.x, y: c.y }; } catch (e) { /* запасной вариант ниже */ }
  return td.object?.center ?? tokenCenter(td);
};
const isHero = td => td.actor?.type === "character" && td.actor.hasPlayerOwner;

// Туман войны на карте мира: игрок видит гекс отряда, шесть соседних и все гексы, где отряд уже был
function worldVisibility(scene) {
  if (game.user.isGM || !game.settings.get(ID, "fog")) return null;
  const grid = scene.grid, oc = scene.getFlag(ID, "oc"), or = scene.getFlag(ID, "or");
  const visited = new Set(scene.getFlag(ID, "visited") ?? []);
  const centers = scene.tokens.filter(isHero).map(t => grid.getCenterPoint(grid.getOffset(center(t))));
  return (i, j) => {
    if (visited.has(`${oc + j},${or + i}`)) return true;
    const c = grid.getCenterPoint({ i, j });
    return centers.some(p => Math.hypot(c.x - p.x, c.y - p.y) <= HEX.size * 1.1); // соседние гексы стоят ровно в одной ширине гекса
  };
}
// Раз в 0,3 с смотрим, в каких гексах стоят герои. Так не зависим от того, какие поля приходят в событиях перемещения.
// Мастер запоминает пройденные гексы (по абсолютным координатам — сдвиг карты им не мешает), игроки перерисовывают туман.
let fogSig = "";
function trackParty() {
  const scene = canvas.scene;
  if (scene?.getFlag(ID, "type") !== "world") return;
  const oc = scene.getFlag(ID, "oc"), or = scene.getFlag(ID, "or");
  const keys = scene.tokens.filter(isHero).map(t => { const o = scene.grid.getOffset(center(t)); return `${oc + o.j},${or + o.i}`; });
  if (game.users.activeGM?.isSelf) {
    const have = scene.getFlag(ID, "visited") ?? [], fresh = [...new Set(keys)].filter(k => !have.includes(k));
    if (fresh.length) scene.setFlag(ID, "visited", [...have, ...fresh]);
    safe("Путешествие", () => trackTravel(scene, oc, or));
  }
  const sig = `${scene.id}|${oc},${or}|${keys.join(";")}`;
  if (sig !== fogSig) { fogSig = sig; if (!game.user.isGM) syncLayer(); }
}

// Переходы героев между гексами: сравниваем с последним известным гексом каждого героя (хранится во флаге сцены — переживает перезагрузку)
let travelBusy = false;
function trackTravel(scene, oc, or) {
  if (travelBusy || Date.now() < shifting) return;
  const at = scene.getFlag(ID, "partyAt") ?? {}, next = { ...at };
  let changed = false;
  for (const t of scene.tokens.filter(isHero)) {
    const o = scene.grid.getOffset(center(t)), key = `${oc + o.j},${or + o.i}`;
    if (at[t.actorId] === key) continue;
    if (at[t.actorId]) onHexChange({ actorId: t.actorId, from: at[t.actorId], to: key, terrainOf: k => {
      const [c, r] = k.split(",").map(Number), [wx, wy] = hexPos(scene, c, r, oc, or);
      return terrain(wx, wy, scene.getFlag(ID, "seed"), false, blightLevel(), feyLevel(), biomeMix());
    } });
    next[t.actorId] = key; changed = true;
  }
  if (!changed) return;
  travelBusy = true;
  scene.update({ [`flags.${ID}.partyAt`]: next }, { render: false }).finally(() => { travelBusy = false; });
}

// Вид мостов (0.45.3) — только отрисовка, на всех картах; при смене настройки разметка мостов считается заново
function bridgeStyle(m) {
  const st = game.settings.get(ID, "bridgeStyle") ?? "path";
  if (m.bridgeStyle !== st) { m.bridgeStyle = st; m._bridges = m._bridgeInfo = m._bridgeCells = m._bridgeClear = m._deckAdd = m._deckDrop = m._dryBridge = null; }
  return m;
}
function modelFor(scene) {
  let m = models.get(scene.id);
  if (m) return bridgeStyle(m);
  const f = scene.flags[ID];
  m = f.type === "dungeon"
    ? (f.layout >= 5 ? buildDungeon5({ ...f.dgen, seed: f.seed, col: f.col, row: f.row, floor: f.floor ?? 1, fx: f.fx ?? 0 }) : buildDungeon(seeded(f.col, f.row, f.seed + 7)))
    : buildLocal({ seed: f.seed, col: f.col, row: f.row, wx: f.wx, wy: f.wy, kind: f.poi ?? "wild", layout: f.layout, ruined: f.ruined, blight: f.blight, dead: f.dead, haunt: f.haunt, feyLevel: f.feyLevel, fey: f.fey, mix: f.mix, windows: !!f.win,
      ...(f.layout >= 5 ? { hex: f.hexInfo, wealth: f.wealth, deco: f.deco, ports: f.ports, struct: f.struct, siege: f.siege, fx: f.fx ?? 0, mega: !!f.mega } : {}), ...(f.n ? { N: f.n } : {}) });
  if (f.type === "local") applyBuilds(m, readHex(`h:${f.hex}`).builds); // постройки героев (0.44)
  bridgeStyle(m);
  models.set(scene.id, m);
  if (models.size > 4) models.delete(models.keys().next().value);
  return m;
}

// ---------------------------------------------------------------- Запросы на переход (выполняет ГМ)
function request(intent, mouse) {
  const scene = canvas.scene, type = scene?.getFlag(ID, "type");
  if (!type) return ui.notifications.warn("ProcWorld: это не карта модуля.");
  const user = game.user;
  const token = canvas.tokens.controlled[0]?.document
    ?? scene.tokens.find(t => t.actorId && t.actorId === user.character?.id);
  const center = token && { x: token.x + token.width * scene.grid.size / 2, y: token.y + token.height * scene.grid.size / 2 };
  const point = user.isGM ? (mouse ?? center) : (center ?? (type === "world" ? canvas.mousePosition : null));
  if (!user.isGM && !token && !(type === "world" && user.character))
    return ui.notifications.warn("Выберите своего персонажа или назначьте его в настройках пользователя.");
  if (user.isGM && type === "world" && !point) return ui.notifications.warn("Выберите фишку отряда или наведите курсор на гекс и нажмите G.");
  const msg = { act: "enter", intent, userId: user.id, sceneId: scene.id, tokenId: token?.id, point, actorId: user.character?.id };
  if (user.isGM) return run(() => enter(msg));
  if (!game.users.activeGM) return ui.notifications.warn("Нужен ГМ в игре.");
  game.socket.emit(`module.${ID}`, msg);
}

async function run(fn, userId = game.user.id) {
  // зависшая операция не должна навсегда блокировать переходы: через 5 минут считаем её оборванной
  if (busy && Date.now() - busySince < 300000) return say(userId, "ProcWorld: мастер уже создаёт карту, подождите немного.");
  busy = true; busySince = Date.now();
  try { await fn(); }
  catch (err) {
    report("Переходы и генерация", err, { hint: "Ничего не удалено, действие можно повторить." });
    progress?.fail(err);
    if (userId !== game.user.id) say(userId, `ProcWorld: не получилось (${err.message}). Попробуйте ещё раз.`);
  }
  finally { busy = false; progress = null; }
}

function say(userId, text) {
  if (userId === game.user.id) ui.notifications.info(text);
  else game.socket.emit(`module.${ID}`, { act: "say", userId, text });
}

// Зерно мира: если ещё не задано, перед генерацией спрашиваем мастера (число или любое слово)
async function getSeed() {
  let seed = game.settings.get(ID, "seed");
  if (seed) return seed;
  const DialogV2 = foundry.applications.api.DialogV2;
  const text = await DialogV2.prompt({
    window: { title: "ProcWorld: зерно мира" }, rejectClose: false,
    content: `<p>Введите зерно (число или слово): одно и то же зерно всегда создаёт один и тот же мир.</p>
      <p>Оставьте пустым — выберется случайное.</p>
      <div class="form-group"><label>Зерно</label><input type="text" name="seed" autofocus></div>`,
    ok: { label: "Создать мир", callback: (event, button) => button.form.elements.seed.value.trim() }
  });
  if (text === null || text === undefined) throw new Error("создание мира отменено");
  if (!text) seed = 1 + Math.floor(Math.random() * 1e9);
  else if (/^\d+$/.test(text) && Number(text) > 0 && Number(text) < 2 ** 31) seed = Number(text);
  else seed = (hashStr(text) % 2147483646) + 1;
  await game.settings.set(ID, "seed", seed);
  ui.notifications.info(`ProcWorld: зерно мира ${seed}${text && !/^\d+$/.test(text) ? ` (из «${text}»)` : ""}`);
  return seed;
}

// ---------------------------------------------------------------- Карта мира
function hexPos(world, col, row, oc, or) {
  const c = world.grid.getCenterPoint({ i: row - or, j: col - oc });
  return [c.x / HEX.size + oc, row * Math.sqrt(3) / 2];
}
const inWorld = (world, col, row) => {
  const i = row - world.getFlag(ID, "or"), j = col - world.getFlag(ID, "oc");
  return i >= 0 && j >= 0 && i < HEX.rows && j < HEX.cols;
};

async function ensureWorld() {
  const seed = await getSeed();
  let scene = game.scenes.find(s => s.getFlag(ID, "type") === "world");
  scene ??= await Scene.create({
    name: "Карта мира", width: Math.ceil(HEX.size * (HEX.cols + 0.5)), height: Math.ceil(HEX_H * (0.75 * HEX.rows + 0.25)),
    padding: 0, tokenVision: false, navigation: true, ownership: { default: 2 },
    grid: { type: CONST.GRID_TYPES.HEXODDR, size: HEX.size, distance: Number(game.settings.get(ID, "hexMiles")) || 15, units: "mi" },
    flags: { [ID]: { type: "world", oc: 0, or: 0, v: V, seed } }
  });
  const miles = Number(game.settings.get(ID, "hexMiles")) || 15;
  if (scene.grid.distance !== miles) await scene.update({ "grid.distance": miles, "grid.units": "mi" }).catch(err => report("Карта мира", err, { quiet: true }));
  if (scene.getFlag(ID, "v") !== V) {
    try { await scene.firstLevel.update({ "background.src": null }); } catch (e) { /* старой картинки могло не быть */ }
    await scene.update({ [`flags.${ID}.v`]: V, [`flags.${ID}.seed`]: seed, "ownership.default": 2 });
  }
  return scene;
}

async function openWorld() {
  const scene = await ensureWorld();
  if (!game.scenes.active) await scene.activate(); // 0.48: в мире ещё нет активной сцены — карта мира становится ею
  else await scene.view();
  sweep(); // убираем пустые локации
}

async function show(sceneId, pos) {
  await game.scenes.get(sceneId)?.view();
  if (pos) canvas.animatePan({ x: pos[0], y: pos[1], scale: 1 });
}

let shifting = 0;
async function shiftWorld(scene, dc, dr) { // dr всегда чётный, чтобы не сбить смещение рядов
  shifting = Date.now() + 3000; // пока сдвигаем окно, переходы между гексами не считаем
  const oc = scene.getFlag(ID, "oc") + dc, or = scene.getFlag(ID, "or") + dr;
  const moved = scene.tokens.map(t => ({ _id: t.id, x: t.x - dc * HEX.size, y: t.y - dr * 0.75 * HEX_H }));
  await scene.update({ [`flags.${ID}.oc`]: oc, [`flags.${ID}.or`]: or });
  if (moved.length) await scene.updateEmbeddedDocuments("Token", moved, { animate: false });
}

async function shiftDialog() {
  const scene = canvas.scene;
  if (scene?.getFlag(ID, "type") !== "world") return ui.notifications.warn("Сначала откройте карту мира.");
  const dirs = { n: [0, -8], s: [0, 8], w: [-10, 0], e: [10, 0] };
  const labels = { n: "Север", s: "Юг", w: "Запад", e: "Восток" };
  const dir = await foundry.applications.api.DialogV2.wait({
    window: { title: "Сдвинуть карту" }, content: "<p>Куда идём?</p>",
    buttons: Object.entries(labels).map(([action, label]) => ({ action, label }))
  });
  if (dirs[dir]) await shiftWorld(scene, ...dirs[dir]);
}

// Если нужный гекс не попадает в окно карты мира, сдвигаем окно так, чтобы он оказался в центре
async function ensureVisible(world, col, row) {
  if (inWorld(world, col, row)) return;
  const dc = col - world.getFlag(ID, "oc") - (HEX.cols >> 1);
  const dr = Math.round((row - world.getFlag(ID, "or") - (HEX.rows >> 1)) / 2) * 2;
  await shiftWorld(world, dc, dr);
}

// ---------------------------------------------------------------- Переходы
async function arrive(scene, group, [x, y], source, who) {
  const size = scene.grid.size, world = scene.getFlag(ID, "type") === "world";
  const ids = new Set(group.map(t => t.actorId)), srcIds = group.map(t => t._id).filter(Boolean);
  const old = scene.tokens.filter(t => ids.has(t.actorId));
  const step = world ? size * 0.25 : size;
  const tokens = group.map((data, n) => {
    const token = old.find(t => t.actorId === data.actorId)?.toObject() ?? { ...data };
    delete token._id;
    return { ...token, x: x + (n % 4) * step, y: y + Math.floor(n / 4) * step, level: scene.firstLevel?.id,
      sight: { ...token.sight, enabled: true } };
  });
  if (old.length) await scene.deleteEmbeddedDocuments("Token", old.map(t => t.id));
  if (tokens.length) await scene.createEmbeddedDocuments("Token", tokens);
  asked.delete(scene.id); // игроки снова здесь: когда они уйдут, о карте спросим заново, даже если раньше выбрали «Оставить»
  if (scene.getFlag(ID, "keep")) await scene.unsetFlag(ID, "keep");
  // проверка доступа: игроки, которых переносим, должны видеть сцену
  if ((scene.ownership?.default ?? 0) < CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER) await scene.update({ "ownership.default": CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER });
  progress?.end(`ProcWorld: карта «${scene.name}» готова.`);
  progress = null;
  await scene.activate();
  await show(scene.id, [x, y]);
  for (const user of game.users.filter(u => u.active && !u.isGM)) {
    const goes = [...ids].some(id => game.actors.get(id)?.testUserPermission(user, "OWNER"));
    game.socket.emit(`module.${ID}`, { act: "view", userId: user.id,
      sceneId: goes ? scene.id : source.id, pos: goes ? [x, y] : null });
  }
  // с локальных карт группа уходит целиком (на карте мира остаётся фишка отряда)
  if (source.getFlag(ID, "type") !== "world") {
    const here = srcIds.filter(id => source.tokens.has(id));
    if (here.length) await source.deleteEmbeddedDocuments("Token", here);
  }
  queueCleanup([source.id], who ?? group.map(t => t.name).join(", "));
}

// Токены персонажей игроков на сцене (по одному на персонажа)
function heroes(scene, test) {
  const found = new Map();
  for (const t of scene.tokens) if (t.actor?.type === "character" && t.actor.hasPlayerOwner && test(t)) found.set(t.actorId, t.toObject());
  return [...found.values()];
}
const heroCount = scene => scene.tokens.filter(t => t.actor?.type === "character" && t.actor.hasPlayerOwner).length;

async function enter({ userId, sceneId, tokenId, point, actorId, intent }) {
  const scene = game.scenes.get(sceneId), user = game.users.get(userId);
  const type = scene?.getFlag(ID, "type");
  if (!type || !user) return;
  const token = scene.tokens.get(tokenId), tell = text => say(userId, text);
  if (!user.isGM && token && !token.actor?.testUserPermission(user, "OWNER")) return tell("Это не ваш персонаж.");
  // каждое действие работает только там, где оно возможно
  if (intent === "hex" && type !== "world") return tell("Открыть гекс можно на карте мира.");
  if (intent === "dungeon" && type !== "local") return tell("Войти в подземелье можно с карты местности, где есть вход.");
  if (intent === "up" && type !== "dungeon") return tell("Подняться можно только из подземелья.");
  if (intent === "down" && type !== "dungeon") return tell("Спуститься ниже можно только в подземелье, у лестницы вниз.");
  if (intent === "exit" && type !== "local") return tell(type === "dungeon" ? "Из подземелья поднимитесь по лестнице." : "Вы уже на карте мира.");
  if (type === "world") return enterHex(scene, user, token, point, actorId, tell);

  const f = scene.flags[ID], size = scene.grid.size;
  const world = game.scenes.get(f.world) ?? await ensureWorld();
  const near = (t, p, cells) => Math.hypot(t.x - p[0], t.y - p[1]) <= cells * size;
  const range = game.settings.get(ID, "exitRange"), N = scene.width / size;
  const nearEdge = t => {
    if (!range) return true;
    const cx = (t.x + t.width * size / 2) / size, cy = (t.y + t.height * size / 2) / size;
    return Math.min(cx, N - cx, cy, N - cy) <= range;
  };
  if (!user.isGM && !token) return tell("Выберите своего персонажа.");

  if (type === "dungeon" && intent === "down") { // лестница вниз — на следующий этаж
    if (!f.down) return tell("На этом этаже нет лестницы вниз: это самый нижний этаж.");
    if (!user.isGM && !near(token, f.down, 8)) return tell(`${user.name}: слишком далеко от лестницы вниз.`);
    const group = heroes(scene, user.isGM ? () => true : t => near(t, f.down, 8));
    const next = await getDungeonScene(world, f.col, f.row, (f.floor ?? 1) + 1);
    return arrive(next, group, next.getFlag(ID, "door"), scene);
  }
  if (type === "dungeon" && (f.floor ?? 1) > 1) { // лестница вверх — на предыдущий этаж, к его лестнице вниз
    if (!user.isGM && !near(token, f.door, 8)) return tell(`${user.name}: слишком далеко от лестницы наверх.`);
    const group = heroes(scene, user.isGM ? () => true : t => near(t, f.door, 8));
    const prev = await getDungeonScene(world, f.col, f.row, f.floor - 1);
    return arrive(prev, group, prev.getFlag(ID, "down") ?? prev.getFlag(ID, "door"), scene);
  }
  if (type === "dungeon") { // лестница наверх
    if (!user.isGM && !near(token, f.door, 8)) return tell(`${user.name}: слишком далеко от лестницы.`);
    const group = heroes(scene, user.isGM ? () => true : t => near(t, f.door, 8));
    const hex = await getHexScene(world, f.col, f.row);
    return arrive(hex, group, hex.getFlag(ID, "door"), scene);
  }
  // карта местности: вход в подземелье или выход на карту мира — два отдельных действия
  if (intent === "dungeon") {
    if (!f.door) return tell("Здесь нет входа в подземелье.");
    if (!user.isGM && !near(token, f.door, 8)) return tell(`${user.name}: слишком далеко от входа в подземелье.`);
    const group = heroes(scene, user.isGM ? () => true : t => near(t, f.door, 8));
    return openDungeon(scene, world, group);
  }
  if (!user.isGM && !nearEdge(token)) return tell(`${user.name}: чтобы выйти на карту мира, подойдите к краю карты (ближе ${range} клеток).`);
  const group = heroes(scene, user.isGM ? () => true : t => nearEdge(t));
  await ensureVisible(world, f.col, f.row);
  const c = world.grid.getCenterPoint({ i: f.row - world.getFlag(ID, "or"), j: f.col - world.getFlag(ID, "oc") });
  return arrive(world, group, [c.x - HEX.size / 2, c.y - HEX.size / 2], scene);
}

async function enterHex(world, user, token, point, actorId, tell) {
  const pt = token ? center(token) : point;
  if (!pt) return tell("Не удалось определить гекс.");
  const { i, j } = world.grid.getOffset(pt);
  if (i < 0 || j < 0 || i >= HEX.rows || j >= HEX.cols) return;
  const here = t => { const o = world.grid.getOffset(center(t)); return o.i === i && o.j === j; };
  const group = heroes(world, here);
  if (!user.isGM && !token) { // у игрока ещё нет фишки на карте мира — ставим её в выбранный гекс
    const actor = game.actors.get(actorId);
    if (!actor?.testUserPermission(user, "OWNER")) return tell("Назначьте себе персонажа в настройках пользователя.");
    if (!group.some(d => d.actorId === actor.id)) group.push((await actor.getTokenDocument({ x: pt.x - HEX.size / 2, y: pt.y - HEX.size / 2 })).toObject());
  }
  if (!group.length) return tell("В этом гексе нет персонажей игроков.");
  const col = world.getFlag(ID, "oc") + j, row = world.getFlag(ID, "or") + i;
  const scene = await getHexScene(world, col, row);
  return arrive(scene, group, scene.getFlag(ID, "start"), world);
}

async function openDungeon(hex, world, group) {
  const f = hex.flags[ID];
  const scene = await getDungeonScene(world, f.col, f.row);
  return arrive(scene, group, scene.getFlag(ID, "door"), hex);
}

// ---------------------------------------------------------------- Создание локаций
const findScene = (type, key, seed, floor = 1) => game.scenes.find(s => {
  const f = s.flags[ID];
  return f?.type === type && f.hex === key && f.v === V && f.seed === seed && (type !== "dungeon" || (f.floor ?? 1) === floor);
});

async function setupJournal(scene, key, title, pages, x, y) {
  const journal = await ensureJournal(key, title, pages);
  await scene.update({ [`flags.${ID}.journal`]: journal.id });
  try {
    await scene.createEmbeddedDocuments("Note", [{ entryId: journal.id, x, y, text: title, fontSize: 40, iconSize: 48, texture: { src: "icons/svg/book.svg" } }]);
  } catch (err) { console.warn(ID, "заметка не создана", err); }
  return journal;
}

async function getHexScene(world, col, row) {
  const seed = await getSeed(), key = `${col},${row}`;
  let scene = findScene("local", key, seed);
  if (scene) return scene;
  const pg = progress = new Progress(`Гекс ${key}`);
  await pg.to("prep");
  const [wx, wy] = hexPos(world, col, row, world.getFlag(ID, "oc"), world.getFlag(ID, "or"));
  // Параметры порчи запоминаются за гексом: удалённая и заново созданная карта останется прежней.
  // Гексы, посещённые до обновления (есть жители или журнал), так и остаются без мёртвых земель.
  const saved = readHex(`h:${key}`), old = Object.keys(saved.spawns ?? {}).length || findJournal(`h:${key}`);
  const prior = saved.gen?.seed === seed ? saved.gen : null;
  const { blight, haunt, feyLevel: fl = 0, mix = {} } = prior
    ?? (old ? { blight: 0, haunt: false } : { feyLevel: feyLevel(), blight: blightLevel(), haunt: game.settings.get(ID, "undead") === "all", mix: biomeMix() });
  // Раскладка: гексы, созданные до 0.40, пересоздаются прежними (раскладка 4), новые — с биомами по гексам (раскладка 5)
  const layout = prior ? (prior.layout ?? 4) : old ? 4 : 5;
  // гексы, посещённые раньше, сохраняют своё поселение, даже если настройки с тех пор изменили
  const kind = prior?.poi !== undefined ? prior.poi : poi(col, row, wx, wy, seed, prior || old ? { mix } : poiSettings());
  const settlement = kind === "city" || kind === "village";
  const mega = kind === "city" && (prior ? !!prior.mega : !old && layout >= 5 && megaAt(col, row, seed)); // 0.44: мегаполис
  await pg.to("biome");
  const land = terrain(wx, wy, seed, false, blight, fl, mix), dead = DEAD_LAND.has(land), fey = FEY_LAND.has(land);
  const megaRuin = !dead && mega && !isRuined(col, row, kind, seed) && (prior ? !!prior.megaRuin : seeded(col, row, seed + 919)() < (MEGA_RUIN[game.settings.get(ID, "megaRuins")] ?? 0));
  const ruined = !dead && (isRuined(col, row, kind, seed) || megaRuin);
  // биом гекса и его шести соседей: переходы рисуются только на границе с соседом другого биома
  let v5 = {};
  if (layout >= 5) {
    const hexInfo = prior?.hexInfo ?? { own: land, n: HEX_DIRS.map(([dx, dy]) => terrain(wx + dx, wy + dy, seed, false, blight, fl, mix)), blend: game.settings.get(ID, "biomeBlend"),
      ...(mix.b2 ? seaRoutes(world, col, row, seed) : {}) };
    const coastal = waterSide({ ...hexInfo }) >= 0, river = groupOf5(land) === "river";
    const wealth = prior?.wealth ?? wealthOf({ kind, seed, col, row, coastal, river, biome: groupOf5(land), mode: game.settings.get(ID, "wealthMode") });
    v5 = { hexInfo, wealth, deco: prior?.deco ?? game.settings.get(ID, "decorDensity"), ports: prior?.ports ?? game.settings.get(ID, "ports"),
      struct: prior?.struct ?? game.settings.get(ID, "structAmount"), siege: prior?.siege ?? game.settings.get(ID, "siege") };
  }
  await mutate(`h:${key}`, st => { st.gen = { seed, blight, haunt, feyLevel: fl, mix, poi: kind, layout, ...v5, ...(mega ? { mega } : {}), ...(megaRuin ? { megaRuin } : {}) }; });
  await pg.to("land");
  const nMap = layout >= 5 ? MAP_N[game.settings.get(ID, "mapSize")] ?? 500 : 500; // 0.49: размер карты гекса (2500 / 1250 / 625 футов)
  const model = buildLocal({ seed, col, row, wx, wy, kind: kind ?? "wild", layout, ruined, blight, dead, haunt, feyLevel: fl, fey, mix, windows: true,
    ...(layout >= 5 ? { hex: v5.hexInfo, wealth: v5.wealth, deco: v5.deco, ports: v5.ports, struct: v5.struct, siege: v5.siege, fx: FX, mega } : {}), ...(nMap !== 500 ? { N: nMap } : {}) });
  applyBuilds(model, readHex(`h:${key}`).builds); // постройки героев остаются и после удаления сцены
  await pg.to("struct");
  const size = LOCAL.size, N = model.N, mid = N >> 1;
  const title = settlement ? settlementName(kind, seed, col, row) : kind === "dungeon" ? dungeonName(seed, col, row) : null;
  scene = await Scene.create({
    name: title ? `${title}${model.mega ? " — мегаполис" : ""}${dead && settlement ? (kind === "city" ? " — мёртвый город" : " — мёртвая деревня") : ruined ? " — руины" : ""} (${key})` : `Гекс ${key}${dead ? " — мёртвые земли" : fey ? " — лес фей" : ""}`, width: N * size, height: N * size,
    padding: 0, tokenVision: true, environment: { globalLight: { enabled: true } }, navigation: true, ownership: { default: 2 },
    ...(fogColors(model) ? { fog: { colors: { unexplored: fogColors(model).unexplored } } } : {}),
    grid: { type: CONST.GRID_TYPES.SQUARE, size, distance: 5, units: "ft" },
    flags: { [ID]: { type: "local", sightV: 1, win: true, winV: 1, fogV: 1, cliffV: 2, v: V, fx: FX, mega: !!model.mega, ...(nMap !== 500 ? { n: nMap } : {}), layout, ...v5, ruined, blight, dead, haunt, feyLevel: fl, fey, mix, seed, hex: key, col, row, wx, wy, poi: kind, biome: model.biome, world: world.id,
      start: [model.start[0] * size, model.start[1] * size],
      door: kind === "dungeon" ? (model.door ? [model.door[0] * size, model.door[1] * size] : [mid * size, (mid + 3) * size]) : model.dive && game.settings.get(ID, "underwater") ? [model.dive[0] * size, model.dive[1] * size] : null,
      dive: !!(model.dive && kind !== "dungeon" && game.settings.get(ID, "underwater")) } }
  });
  models.set(scene.id, model);
  if (model.walls.length) await scene.createEmbeddedDocuments("Wall", model.walls.map(w => wallDoc(w, size)));
  await pg.to("settle");

  if (dead && settlement) {
    const lore = deadLore({ kind, seed, col, row, name: title });
    await setupJournal(scene, `h:${key}`, title, [
      { name: "О месте", html: lore.about }, { name: "Слухи", html: lore.talk }, { name: "Для мастера", html: lore.gm, gm: true }
    ], mid * size, mid * size);
    await spawnUndead(scene, model, `h:${key}`, seed, lore);
  } else if (ruined) {
    await setupJournal(scene, `h:${key}`, `${title} — руины`, [
      { name: "О месте", html: `<h2>${title}</h2><p>Поселение заброшено. Крыши провалились, улицы заросли, а в домах хозяйничают звери.</p>` },
      { name: "Для мастера", html: `<h2>Для мастера</h2><p>Причина запустения: ${["мор", "пожар", "набег", "проклятие", "пересохшие колодцы"][(col * 7 + row * 3 + seed) % 5 >>> 0] ?? "неизвестна"}.</p><h3>Хроника событий</h3><div class="pw-log"></div>`, gm: true }
    ], mid * size, mid * size);
    await populateWild(scene, model, `h:${key}`, seed);
    await spawnUndead(scene, model, `h:${key}`, seed);
  } else if (settlement) {
    const lore = settlementLore({ kind, seed, col, row, name: title, biome: model.biome, hasRiver: model.hasRiver, hasStream: model.hasStream, places: model.places,
      ...(layout >= 5 ? { wealth: v5.wealth, near: nearbyOf(world, col, row, seed, { blight, fl, mix }), coastal: !!model.coastal, style: model.style, group: model.biome5 } : {}) });
    const [px, py] = model.places.market ?? model.places.well ?? [mid, mid];
    await setupJournal(scene, `h:${key}`, title, [
      { name: "О месте", html: lore.about }, { name: "Слухи", html: lore.talk }, { name: "Для мастера", html: lore.gm, gm: true }
    ], px * size, py * size);
    await pg.to("npc");
    await populateSettlement(scene, model, kind, `h:${key}`, seed, { town: title, col, row, wealth: v5.wealth });
    await spawnUndead(scene, model, `h:${key}`, seed);
  } else {
    if (kind === "dungeon") {
      const lore = dungeonLore({ seed, col, row, name: title });
      await setupJournal(scene, `d:${key}`, title, [{ name: "О месте", html: lore.about }, { name: "Для мастера", html: lore.gm, gm: true }], mid * size, mid * size);
    }
    if (fey && kind !== "dungeon") {
      const lore = feyLore({ seed, col, row });
      await setupJournal(scene, `f:${key}`, lore.title, [{ name: "О месте", html: lore.about }, { name: "Для мастера", html: lore.gm, gm: true }], model.start[0] * size, model.start[1] * size);
    }
    await pg.to("npc");
    if (!dead && !fey) await populateWild(scene, model, `h:${key}`, seed); // в мёртвых землях зверей нет
    if (model.fx >= 5 && model.npc?.some(n => n.job) && !dead) await populateSettlement(scene, model, "village", `h:${key}`, seed, { town: title ?? "этих краёв", col, row }); // 0.48: люди на стоянках, хуторах, в пещерах
    await spawnUndead(scene, model, `h:${key}`, seed);
  }
  await pg.to("decor");
  await spawnMagic(scene, model, `h:${key}`, seed);
  await spawnChests(scene, model, `h:${key}`, seed, kind);
  if (settlement && !dead && !ruined) await safe("Доска объявлений", () => setupBoard(scene, model, { key, seed, col, row, kind, title,
    wealth: v5.wealth ?? (kind === "city" ? 4 : 3), biome: model.biome5 ?? model.biome, near: nearbyOf(world, col, row, seed, { blight, fl, mix }), coastal: !!model.coastal }));
  await pg.to("light");
  await setupLights(scene, model, { seed, col, row });
  await pg.to("check");
  const problems = [];
  if (!scene.walls.size && model.walls.length) problems.push("стены не созданы");
  if (problems.length) report("Генерация", new Error(problems.join(", ")), { hint: "Карта создана, но стоит её проверить." });
  await pg.to("done");
  return scene;
}

// Стена из модели в документ Foundry. Окна: сквозь них видно только вблизи (порог дистанции), поэтому интерьер
// не просматривается через всю карту, а свет из окон наружу проходит.
function wallDoc(w, size) {
  const doc = { c: w.c.map(v => Math.round(v * size)), door: w.secret ? CONST.WALL_DOOR_TYPES.SECRET : w.door };
  if (w.window) Object.assign(doc, windowSense(size));
  if (w.fence) { const S = CONST.WALL_SENSE_TYPES; Object.assign(doc, { sight: S.NONE, light: S.NONE, sound: S.NONE }); } // забор: не пройти, но видно
  if (w.build) doc.flags = { [ID]: { build: w.build } };
  if (w.cliff) { const S = CONST.WALL_SENSE_TYPES; Object.assign(doc, { sight: S.NONE, light: S.NONE, sound: S.NONE }); } // уступ скалы: не пройти, но видно
  if (w.cliff && w.down && game.settings.get(ID, "cliffDown")) { const dir = cliffDir(doc.c, w.down); if (dir) doc.dir = dir; } // спрыгнуть вниз можно, забраться — нет
  return doc;
}
// Сторона односторонней стены: стена держит того, кто идёт снизу вверх, а сверху вниз пропускает.
// 0.43: в игре сторона оказалась обратной (забраться можно, спуститься нельзя), поэтому берём точку на верхней стороне уступа.
// Сторону считает сам Foundry (Edge#orientPoint), чтобы не зависеть от его соглашений о «левой» и «правой».
function cliffDir([ax, ay, bx, by], [nx, ny]) {
  const D = CONST.EDGE_DIRECTIONS ?? CONST.WALL_DIRECTIONS; if (!D) return 0;
  const low = { x: (ax + bx) / 2 - nx * 20, y: (ay + by) / 2 - ny * 20 }; // верхняя сторона
  try {
    const Edge = foundry.canvas?.geometry?.edges?.Edge ?? foundry.canvas?.edges?.Edge;
    if (Edge) { const side = new Edge({ x: ax, y: ay }, { x: bx, y: by }).orientPoint(low); return side === D.LEFT || side === D.RIGHT ? side : 0; }
  } catch (e) { /* ниже — запасной расчёт */ }
  const o = foundry.utils.orient2dFast?.({ x: ax, y: ay }, { x: bx, y: by }, low);
  return !o ? 0 : o < 0 ? D.LEFT : D.RIGHT;
}
function windowSense(size) {
  const S = CONST.WALL_SENSE_TYPES, feet = Number(game.settings.get(ID, "windowRange")) || 0;
  if (!feet || S.PROXIMITY === undefined) return { sight: S.NONE, light: S.NONE };
  return { sight: S.PROXIMITY, light: S.NONE, threshold: { sight: feet, attenuation: false } };
}

// Что есть в соседних гексах (для заданий и слухов): подземелья, руины, поселения, мёртвые земли, леса фей
const NEIGHBORS = [[[1, 0], [-1, 0], [0, -1], [-1, -1], [0, 1], [-1, 1]], [[1, 0], [-1, 0], [1, -1], [0, -1], [1, 1], [0, 1]]];
// Сколько поселений рядом (порты и торговые пути): от этого зависит, сколько кораблей в море у гекса
function seaRoutes(world, col, row, seed) {
  const oc = world.getFlag(ID, "oc"), or = world.getFlag(ID, "or");
  let port = 0, trade = 0;
  for (const [dc, dr] of NEIGHBORS[row & 1]) {
    const c = col + dc, r = row + dr, [wx, wy] = hexPos(world, c, r, oc, or);
    const g = readHex(`h:${c},${r}`).gen, k = g?.seed === seed && g.poi !== undefined ? g.poi : poi(c, r, wx, wy, seed, poiSettings());
    if (k === "city") { port += 2; trade++; } else if (k === "village") port++;
    for (const [dc2, dr2] of NEIGHBORS[r & 1]) { const c2 = c + dc2, r2 = r + dr2, [x2, y2] = hexPos(world, c2, r2, oc, or); if (poi(c2, r2, x2, y2, seed, poiSettings()) === "city") trade++; }
  }
  return { port, trade };
}
function nearbyOf(world, col, row, seed, { blight, fl, mix }) {
  const out = new Set(), oc = world.getFlag(ID, "oc"), or = world.getFlag(ID, "or");
  for (const [dc, dr] of NEIGHBORS[row & 1]) {
    const c = col + dc, r = row + dr, [wx, wy] = hexPos(world, c, r, oc, or);
    const g = readHex(`h:${c},${r}`).gen, k = g?.seed === seed && g.poi !== undefined ? g.poi : poi(c, r, wx, wy, seed, poiSettings());
    if (k) out.add(k);
    if (k && isRuined(c, r, k, seed)) out.add("ruins");
    const land = terrain(wx, wy, seed, false, blight, fl, mix);
    if (DEAD_LAND.has(land)) out.add("dead");
    if (FEY_LAND.has(land)) out.add("fey");
  }
  return [...out];
}

const ROLE = {
  folk: { re: /commoner|обывател|простолюдин|крестьян/i, cr: 0.25, villager: true },
  guard: { re: /^guard$|^стражник$|^страж$/i },
  noble: { re: /^noble$|^дворянин$|^знатный/i },
  priest: { re: /^priest$|^acolyte$|жрец|послушник|аколит/i }
};
const TPL_ROLE = { commoner: "folk", guard: "guard", noble: "noble", priest: "priest" };
async function populateSettlement(scene, model, kind, key, seed, { town, col, row, wealth = null }) {
  const size = scene.grid.size;
  // Безымянные жители делятся по местам (улица, у дома, рынок, поле); у каждого места свой потолок, чтобы улица не вытесняла поля
  const cap = kind === "city" ? { street: 30, home: 22, market: 12, field: 10 } : { street: 8, home: 10, market: 5, field: 6 };
  if (model.mega) for (const k in cap) cap[k] = Math.round(cap[k] * 1.8); // мегаполис: толпа гуще, но не втрое (нагрузка на ИИ)
  const crowd = { none: 0, p25: 0.25, p50: 0.5, p75: 0.75, normal: 1, p150: 1.5 }[game.settings.get(ID, "crowd")] ?? 1; // плотность толпы (для слабых компьютеров)
  if (Number.isFinite(crowd) && crowd !== 1) for (const k in cap) cap[k] = Math.round(cap[k] * Math.max(0, crowd));
  const spotOf = n => n.spot ?? "street", total = {};
  for (const n of model.npc) if (n.role === "folk" && !n.job) total[spotOf(n)] = (total[spotOf(n)] ?? 0) + 1;
  const slots = [], notable = [];
  model.npc.forEach((n, idx) => {
    if (n.role === "folk" && !n.job && seeded(idx, 5, seed)() > Math.min(1, (cap[spotOf(n)] ?? 0) / total[spotOf(n)])) return; // слишком много жителей не нужно
    const person = makePerson({ job: n.job ?? n.hint, role: n.role, seed, col, row, idx, town, kind, hasRiver: model.hasRiver, biome: model.biome, wealth });
    if (NOTABLE.has(person.job)) notable.push(person);
    slots.push({ slot: `${n.role[0]}${idx}`, role: TPL_ROLE[person.tpl] ?? "folk", person, x: n.x * size, y: n.y * size, villager: n.role === "folk",
      anchor: n.spot ? [n.x, n.y] : null, leash: LEASH[n.spot] ?? 0 });
  });
  await spawnSlots(scene, key, slots, {
    seed, disposition: 1, wealth, onProgress: (d, t) => progress?.part_(d, t),
    poolFor: (slot, all) => {
      const own = slot.person ? customPool(townKey(kind, model.mega), townRole(slot.person.job, slot.person.tpl), worldLevel(), all) : null; // 0.46: кто кем служит — из окна «Существа по местам»
      if (own) return own;
      const pick = r => all.filter(e => r.re.test(e.name) && (r.cr === undefined || e.cr <= r.cr));
      const list = pick(ROLE[slot.role]);
      return list.length ? list : pick(ROLE.folk); // нет нужного шаблона — берём простолюдина
    }
  });
  if (notable.length) await addToPage(key, "О месте", "Известные жители",
    `<h3>Известные жители</h3><ul>${notable.map(p => `<li>${p.name} — ${p.title}</li>`).join("")}</ul>`);
}
async function populateWild(scene, model, key, seed) {
  const size = scene.grid.size, danger = DANGER[game.settings.get(ID, "danger")];
  const calm = Math.max(0.25, partyLevel() / 3) * danger, max = Math.max(0.25, worldLevel() / 3) * danger; // травоядные и нейтральные идут по отряду, хищники по уровню мира
  const px = s => ({ ...s, x: s.x * size, y: s.y * size }), place = wildKey(model), lvl = worldLevel();
  const slots = animalSlots(model, seeded(model.start[0], model.start[1], seed + 21), model.N < 500 ? Math.max(1, Math.round(game.settings.get(ID, "animalGroups") * (model.N >= 250 ? 0.6 : 0.35))) : game.settings.get(ID, "animalGroups"), // 0.49: на малой карте меньше групп
    Math.max(...Object.values(groupSizes()).flat())).map(px);
  const share = PREDATORS[game.settings.get(ID, "predators")]; // undefined = как получится
  await spawnSlots(scene, key, slots, { seed, disposition: -1, onProgress: (d, t) => progress?.part_(d, t),
    poolFor: (slot, all) => {
      const hunter = share === undefined ? null : seeded(hashStr(slot.group), hashStr(key), seed + 23)() < share; // вся группа одного нрава
      // 0.46: списки мастера — безобидные, нейтральные, опасные — по окну уровня опасности мира
      const H = customPool(place, "harmless", lvl, all, calm), Nt = customPool(place, "neutral", lvl, all, max), Dg = customPool(place, "dangerous", lvl, all, max);
      if (H?.legacy) { // старые списки «Звери» (до 0.46): нрав — по имени, как раньше
        if (hunter === null) return H;
        const l = H.filter(e => (temperOf(e.name, e.cr) !== "flee") === hunter), out = l.length ? l : H; out.custom = true; return out;
      }
      if (H || Nt || Dg) {
        const r = seeded(hashStr(slot.group), hashStr(key), seed + 29)(), tag = (l, t) => { if (l && !l.temper && l !== Dg) l.temper = t; return l; };
        const quiet = r < 0.65 ? tag(H, "flee") ?? tag(Nt, "neutral") : tag(Nt, "neutral") ?? tag(H, "flee");
        const l = (hunter === true ? Dg : hunter === false ? quiet : r < 0.5 ? quiet : Dg) ?? Dg ?? quiet;
        if (l === Dg && Dg && !Dg.temper && (H || Nt)) Dg.temper = "hostile";
        return l;
      }
      const beasts = all.filter(e => e.kind === "beast" && e.walk > 0 && !e.aquatic && e.cr <= (temperOf(e.name, e.cr) === "flee" ? calm : max));
      if (share === undefined) return beasts;
      const list = beasts.filter(e => (temperOf(e.name, e.cr) !== "flee") === hunter);
      return list.length || !share ? list : beasts;
    } });
  const top = Math.max(1, worldLevel() * 0.75) * danger;
  await spawnSlots(scene, key, monsterSlots(model, game.settings.get(ID, "monsters"), seed).map(px), { seed, disposition: -1,
    poolFor: (slot, all) => customPool(place, "monsters", lvl, all, top) ?? all.filter(e => ["monstrosity", "ooze", "aberration", "giant"].includes(e.kind) && e.walk > 0 && !e.aquatic && e.cr <= top) });
  // 0.48: логова в пещерах — чудовища или хищники у гнезда
  const lairs = (model.lairs ?? []).flatMap((l, i) => Array.from({ length: l.n }, (_, k) => ({ slot: `lair${i}_${k}`, group: `lair${i}`, lair: l.kind, x: l.x + (k % 2), y: l.y + (k >> 1) })));
  if (lairs.length) await spawnSlots(scene, key, lairs.map(px), { seed, disposition: -1,
    poolFor: (slot, all) => slot.lair === "beasts"
      ? customPool(place, "dangerous", lvl, all, max) ?? all.filter(e => e.kind === "beast" && e.walk > 0 && !e.aquatic && e.cr <= max && temperOf(e.name, e.cr) !== "flee")
      : customPool(place, "monsters", lvl, all, top) ?? all.filter(e => ["monstrosity", "ooze", "aberration"].includes(e.kind) && e.walk > 0 && !e.aquatic && e.cr <= top) });
}

// ---------------------------------------------------------------- Свет
const lightsOn = () => game.settings.get(ID, "lights");
// Огни считаются из модели карты и создаются обычными AmbientLight: так их видно в редакторе света и можно править руками.
// Свои источники находим по флагу и пересоздаём; добавленное мастером вручную не трогаем.
async function setupLights(scene, model, { seed, col, row }) {
  if (!lightsOn()) return;
  try {
    const mine = scene.lights.filter(l => l.getFlag(ID, "light")).map(l => l.id);
    if (mine.length) await scene.deleteEmbeddedDocuments("AmbientLight", mine);
    const docs = lightDocs(lightSources(model, seed, col * model.N, row * model.N), scene.grid.size, ID);
    if (docs.length) await scene.createEmbeddedDocuments("AmbientLight", docs);
    await scene.setFlag(ID, "lightsV", LIGHTS_V);
  } catch (err) { console.error(ID, "свет:", err); }
}
// Карты, созданные до появления света, получают его при первом открытии мастером
// Старые карты местности создавались без зрения токенов, и игроки видели сквозь стены. Один раз включаем зрение: стены закрывают обзор,
// освещение глобальное (как в подземельях), так что ночью без огней не слепнут.
async function migrateSight() {
  const scene = canvas.scene, f = scene?.flags?.[ID];
  if (f?.type !== "local" || f.sightV || !game.users.activeGM?.isSelf) return;
  await scene.update({ tokenVision: true, "environment.globalLight.enabled": true, [`flags.${ID}.sightV`]: 1 });
}

// Окна на картах, созданных до 0.40, были полностью прозрачны для зрения: интерьер просматривался через всю карту.
// Один раз переводим их в «видно только вблизи». Двери, обычные стены и стены, добавленные мастером с другими настройками, не трогаем.
// Туман войны «силуэты»: неисследованное закрашивается тёмным оттенком местности, а не чёрным; крыши рисуются поверх тумана
function fogColors(model) {
  if (game.settings.get(ID, "fogStyle") !== "terrain") return null;
  const t = model.biome5 ?? model.biome, base = { water: 0x1d3a4a, mountain: 0x2e2c2a, forest: 0x1e2c1a, plains: 0x2b3320, desert: 0x3d3424, snow: 0x3a4148, fey: 0x2a2236, dead: 0x262624, river: 0x22322a }[t] ?? 0x262a22;
  const hex = n => "#" + n.toString(16).padStart(6, "0");
  return { unexplored: hex(base), explored: hex(base) };
}
async function migrateFog() {
  const scene = canvas.scene, f = scene?.flags?.[ID];
  if (f?.type !== "local" || f.fogV || !game.users.activeGM?.isSelf) return;
  const colors = fogColors(modelFor(scene));
  await scene.update({ ...(colors ? { "fog.colors.unexplored": colors.unexplored } : {}), [`flags.${ID}.fogV`]: 1 });
}

// 0.43: односторонние уступы, созданные в 0.42, смотрели не в ту сторону — разворачиваем один раз на сцену
async function migrateCliffs() {
  const scene = canvas.scene, f = scene?.flags?.[ID];
  if (f?.type !== "local" || f.cliffV || !game.users.activeGM?.isSelf) return;
  const D = CONST.EDGE_DIRECTIONS ?? CONST.WALL_DIRECTIONS, S = CONST.WALL_SENSE_TYPES;
  const list = !D ? [] : scene.walls.filter(w => !w.door && (w.dir === D.LEFT || w.dir === D.RIGHT) && w.sight === S.NONE && w.sound === S.NONE)
    .map(w => ({ _id: w.id, dir: w.dir === D.LEFT ? D.RIGHT : D.LEFT }));
  if (list.length) await scene.updateEmbeddedDocuments("Wall", list);
  await scene.setFlag(ID, "cliffV", 2);
  if (list.length) console.log(ID, `уступы: развёрнуто ${list.length}`);
}

async function migrateWindows() {
  const scene = canvas.scene, f = scene?.flags?.[ID];
  if (f?.type !== "local" || !f.win || f.winV || !game.users.activeGM?.isSelf) return;
  const S = CONST.WALL_SENSE_TYPES, sense = windowSense(scene.grid.size);
  const list = scene.walls.filter(w => !w.door && w.sight === S.NONE && w.light === S.NONE && w.move !== S.NONE).map(w => ({ _id: w.id, ...sense }));
  if (list.length) await scene.updateEmbeddedDocuments("Wall", list);
  await scene.setFlag(ID, "winV", 1);
  if (list.length) console.log(ID, `окна: обновлено ${list.length}`);
}

async function migrateLights() {
  const scene = canvas.scene, f = scene?.flags?.[ID];
  if (f?.type !== "local" || f.lightsV === LIGHTS_V || !game.users.activeGM?.isSelf || !lightsOn()) return;
  await setupLights(scene, modelFor(scene), f);
}

// Объединяет соседние куски стен в длинные
function merge(edges, size) {
  const lines = new Map();
  for (const [dir, line, pos] of edges) {
    const key = `${dir},${line}`;
    if (!lines.has(key)) lines.set(key, []);
    lines.get(key).push(pos);
  }
  const walls = [];
  for (const [key, list] of lines) {
    const [dir, line] = key.split(",").map(Number);
    list.sort((a, b) => a - b);
    let start = list[0];
    list.forEach((p, n) => {
      if (list[n + 1] === p + 1) return;
      const c = [start, line, p + 1, line].map(v => v * size);
      walls.push({ c: dir ? [c[1], c[0], c[3], c[2]] : c });
      start = list[n + 1];
    });
  }
  return walls;
}

// Параметры подземелья запоминаются при первом посещении: смена настроек не перестраивает уже открытые подземелья.
// Подземелья, посещённые до 0.40, остаются прежними (одноэтажная раскладка 4).
async function dungeonParams(key, col, row, seed, land) {
  const st = readHex(`d:${key}`);
  if (st.dgen?.seed === seed) return st.dgen;
  const legacy = Object.keys(st.spawns ?? {}).length > 0 || Object.keys(st.dead ?? {}).length > 0;
  const o = (game.settings.get(ID, "dungeonOverrides") ?? {})[key] ?? {}, g = k => game.settings.get(ID, k);
  const r = seeded(col * 3 + 1, row * 5 + 2, seed + 5150);
  const lo = Math.max(1, Math.min(10, Number(o.floorsMin ?? g("dunFloorsMin")) || 1)), hi = Math.max(lo, Math.min(10, Number(o.floorsMax ?? g("dunFloorsMax")) || lo));
  const sea = groupOf5(land) === "water" || groupOf5(land) === "lavaisle" || groupOf5(land) === "mistisle"; // погружение с водного гекса
  const style = sea ? "underwater" : o.style && o.style !== "auto" ? o.style : g("dunStyle") !== "auto" ? g("dunStyle") : styleFor(groupOf5(land), r);
  const dgen = legacy ? { seed, layout: 4, floors: 1 } : { seed, layout: 5, style, floors: sea ? 4 : lo + Math.floor(r() * (hi - lo + 1)),
    rooms: Number(o.rooms ?? g("dunRooms")) || 20, traps: o.traps ?? g("dunTraps"), secrets: o.secrets ?? g("dunSecrets"), treasure: o.treasure ?? g("dunTreasure"),
    reward: o.reward ?? g("dunReward"), difficulty: o.difficulty ?? g("dunDifficulty"), step: Number(o.step ?? g("dunFloorStep")) || 0, amount: o.amount ?? g("dungeonAmount") };
  await mutate(`d:${key}`, s2 => { s2.dgen = dgen; });
  return dgen;
}
const floorKey = (key, floor) => floor > 1 ? `d:${key}/${floor}` : `d:${key}`;

async function getDungeonScene(world, col, row, floor = 1) {
  const seed = await getSeed(), key = `${col},${row}`;
  let scene = findScene("dungeon", key, seed, floor);
  if (scene) return scene;
  const pg = progress ??= new Progress(`Подземелье ${key}`);
  await pg.to("prep");
  const [wx, wy] = hexPos(world, col, row, world.getFlag(ID, "oc"), world.getFlag(ID, "or"));
  const gen = readHex(`h:${key}`).gen;
  const land = terrain(wx, wy, seed, false, gen?.blight ?? 0, gen?.feyLevel ?? 0, gen?.mix);
  await pg.to("biome");
  const dgen = await dungeonParams(key, col, row, seed, land);
  if (floor > (dgen.floors ?? 1)) throw new Error(`в этом подземелье только ${dgen.floors ?? 1} этаж(ей)`);
  await pg.to("land");
  const v5 = dgen.layout >= 5, size = DUN.size;
  const model = v5 ? buildDungeon5({ ...dgen, seed, col, row, floor, fx: FX }) : buildDungeon(seeded(col, row, seed + 7)), N = model.N;
  const sea = dgen.style === "underwater";
  const name = sea ? `Морское дно у гекса ${key}: ${DEPTHS[Math.min(3, floor - 1)].name} (глубина ${floor} из ${dgen.floors})`
    : `${dungeonName(seed, col, row)}${v5 && dgen.floors > 1 ? ` — этаж ${floor} из ${dgen.floors}` : " — подземелье"} (${key})`;
  await pg.to("struct");
  scene = await Scene.create({
    name, width: N * size, height: N * size, padding: 0, navigation: true,
    tokenVision: true, environment: { globalLight: { enabled: sea ? floor <= 2 : !v5 || (STYLES[dgen.style]?.light ?? 0.5) >= 0.5 } }, ownership: { default: 2 },
    backgroundColor: sea ? "#0a2233" : "#111111",
    grid: { type: CONST.GRID_TYPES.SQUARE, size, distance: 5, units: "ft" },
    flags: { [ID]: { type: "dungeon", v: V, fx: FX, seed, hex: key, col, row, world: world.id, floor, layout: v5 ? 5 : 4, dgen: v5 ? dgen : null,
      door: [model.start[0] * size, model.start[1] * size], down: model.down ? [model.down[0] * size, model.down[1] * size] : null,
      traps: model.traps ?? [] } }
  });
  models.set(scene.id, model);
  const fk = floorKey(key, floor), st = readHex(fk);
  const walls = merge(model.edges, size);
  for (const d of model.doors ?? []) {
    const doc = { c: d.c.map(v => v * size), door: d.door };
    if (d.bars) Object.assign(doc, { sight: CONST.WALL_SENSE_TYPES.NONE, light: CONST.WALL_SENSE_TYPES.NONE });
    if (d.door && st.doors?.[d.c.join(",")] !== undefined) doc.ds = st.doors[d.c.join(",")]; // двери остаются такими, какими их оставили
    walls.push(doc);
  }
  for (const w of model.walls ?? []) walls.push(wallDoc(w, size)); // 0.48: дома подземного города
  await scene.createEmbeddedDocuments("Wall", walls);
  await pg.to("settle");
  const danger = v5 ? floorDanger(floor, dgen.step ?? 25, dgen.difficulty) : 1;
  const max = Math.max(0.5, worldLevel() / 2) * DANGER[game.settings.get(ID, "danger")] * danger;
  const kinds = sea ? ["beast", "monstrosity", "elemental", "aberration"] : DEAD_LAND.has(land) ? ["undead"] : FEY_LAND.has(land) ? ["fey", "plant", "monstrosity"]
    : v5 && ["crypt", "catacombs"].includes(dgen.style) ? ["undead"] : v5 && dgen.style === "lab" ? ["construct", "aberration", "monstrosity", "elemental"]
    : v5 && dgen.style === "lair" ? ["monstrosity", "beast", "dragon"] : v5 && ["fortress", "prison", "city"].includes(dgen.style) ? ["humanoid", "undead", "monstrosity"]
    : ["undead", "monstrosity", "ooze", "aberration"];
  const amount = AMOUNT[v5 ? dgen.amount ?? game.settings.get(ID, "dungeonAmount") : game.settings.get(ID, "dungeonAmount")] ?? 1;
  const slots = (model.living ? [] : scaleSlots(model, model.rooms.slice(1).map((r, n) => ({ slot: `r${n}`, x: r.cx, y: r.cy })), amount, seed + floor)) // живой подземный город — без чудовищ
    .map(s => ({ ...s, x: s.x * size, y: s.y * size }));
  await pg.to("npc");
  if (model.living && model.npc?.length) await populateSettlement(scene, model, "city", fk, seed + (floor - 1) * 101, { town: dungeonName(seed, col, row), col, row, wealth: model.wealth }); // 0.48: жители подземного города
  await spawnSlots(scene, fk, slots, { seed: seed + (floor - 1) * 101, disposition: -1, onProgress: (d, t) => progress?.part_(d, t),
    poolFor: (slot, all) => {
      const dl = Math.min(20, worldLevel() + Math.floor((floor - 1) / 2)), sr = seeded(hashStr(slot.slot), floor, seed + 41)(); // этаж глубже — окно уровнем выше
      const own = v5 && dgen.style ? (sr < 0.5 ? customPool(dunKey(dgen.style), "monsters", dl, all, max) ?? customPool(dunKey(dgen.style), "dangerous", dl, all, max)
        : customPool(dunKey(dgen.style), "dangerous", dl, all, max) ?? customPool(dunKey(dgen.style), "monsters", dl, all, max)) : null; // списки мастера для стиля подземелья
      if (own) return own;
      const list = all.filter(e => kinds.includes(e.kind) && e.cr <= max); return list.length ? list : all.filter(e => e.kind !== "humanoid" && e.cr <= max); } });
  await pg.to("decor");
  await spawnChests(scene, model, fk, seed + (floor - 1) * 101, "dungeon");
  if (v5) await safe("Подземелье: ловушки и лестницы", () => dungeonNotes(scene, model, fk, { floor, floors: dgen.floors, style: dgen.style, size }));
  await pg.to("light");
  if (v5 && lightsOn()) { const docs = dungeonLights(model, size, ID); if (docs.length) await scene.createEmbeddedDocuments("AmbientLight", docs); }
  await pg.to("check");
  if (!scene.walls.size) report("Подземелье", new Error("стены не созданы"));
  await pg.to("done");
  return scene;
}

// Ловушки — заметки, видимые только мастеру (ведут в журнал «только для мастера»); лестницы — заметки для всех
async function dungeonNotes(scene, model, fk, { floor, floors, style, size }) {
  const traps = model.traps ?? [], st = readHex(fk).traps ?? {};
  const html = `<h2>Ловушки и тайны: этаж ${floor}</h2><p>Стиль: ${STYLES[style]?.name ?? style}. Опасность этажа ×${model.danger?.toFixed(2) ?? 1}. Богатство добычи: ${model.rich}/6.</p>
    <ul>${traps.map(t => `<li><strong>${t.name}</strong> (клетка ${t.x},${t.y}): обнаружить — Внимательность СЛ ${t.find}, спасбросок ${t.save} СЛ ${t.dc}${t.dmg ? `, урон ${t.dmg} (${t.what})` : `, ${t.what}`}. Обезвредить: Ловкость рук СЛ ${t.dc}.</li>`).join("")}</ul>
    <p>Секретных комнат: ${model.rooms.filter(r => r.secret).length} (потайные двери Foundry — игроки их не видят, пока вы не откроете).</p>`;
  const journal = await ensureJournal(`${fk}#gm`, `${scene.name} — для мастера`, [{ name: "Ловушки", html, gm: true }]);
  await journal.update({ "ownership.default": 0 });
  if (style === "underwater") { // подводная локация: правила дыхания и глубины — в журнал мастера
    if (!journal.pages.getName?.("Под водой")) await journal.createEmbeddedDocuments("JournalEntryPage", [{ name: "Под водой", type: "text", text: { content: `<h2>${DEPTHS[Math.min(3, floor - 1)].name}</h2><p>Существо задерживает дыхание на 1 + модификатор Телосложения минут (не меньше 30 секунд), затем держится раундов, равных модификатору Телосложения, и падает до 0 хитов. Без скорости плавания каждый фут плавания стоит 2 фута. Рукопашное оружие, кроме кинжалов, дротиков, копий, трезубцев и коротких мечей, — с помехой; дальнобойное — промахивается дальше обычной дистанции.</p><p>Глубина ${floor} из ${floors}. ${floor >= 3 ? "Здесь темно: без источника света или тёмного зрения ничего не видно." : "Сверху пробивается свет."}</p>` } }]).catch(() => null);
  }
  const notes = traps.filter(t => !st[t.id]).map(t => ({ entryId: journal.id, x: (t.x + 0.5) * size, y: (t.y + 0.5) * size, text: t.name, fontSize: 20, iconSize: 28,
    texture: { src: "icons/svg/trap.svg", tint: "#ff5050" }, flags: { [ID]: { trap: t.id } } }));
  if (model.down) notes.push({ x: (model.down[0] + 0.5) * size, y: (model.down[1] + 0.5) * size, text: style === "underwater" ? `Спуск глубже (${DEPTHS[Math.min(3, floor)].name})` : `Лестница вниз (этаж ${floor + 1})`, fontSize: 24, iconSize: 32, texture: { src: "icons/svg/down.svg" } });
  notes.push({ x: (model.start[0] + 0.5) * size, y: (model.start[1] + 0.5) * size, text: style === "underwater" ? (floor > 1 ? `Подъём (${DEPTHS[floor - 2].name})` : "Всплыть к поверхности") : floor > 1 ? `Лестница наверх (этаж ${floor - 1})` : "Выход наверх", fontSize: 24, iconSize: 32, texture: { src: "icons/svg/up.svg" } });
  if (notes.length) await scene.createEmbeddedDocuments("Note", notes);
}

// Ловушка срабатывает, когда герой встаёт на её клетку (проверяет мастер). Сработавшая ловушка запоминается навсегда.
async function checkTraps(token) {
  const scene = token.parent, f = scene?.flags?.[ID];
  if (f?.type !== "dungeon" || !f.traps?.length || !game.users.activeGM?.isSelf || !isHero(token)) return;
  const size = scene.grid.size, fk = floorKey(f.hex, f.floor ?? 1), done = readHex(fk).traps ?? {};
  const cx = Math.floor((token.x + token.width * size / 2) / size), cy = Math.floor((token.y + token.height * size / 2) / size);
  const t = f.traps.find(t => t.x === cx && t.y === cy && !done[t.id]);
  if (!t) return;
  await mutate(fk, st => { st.traps ??= {}; st.traps[t.id] = { at: Date.now(), by: token.name }; });
  const note = scene.notes.find(n => n.getFlag(ID, "trap") === t.id);
  if (note) await note.update({ "texture.tint": "#808080", text: `${t.name} (сработала)` });
  ChatMessage.create({ whisper: game.users.filter(u => u.isGM).map(u => u.id), speaker: { alias: "ProcWorld: ловушка" },
    content: `<div class="procworld"><p><strong>${token.name}</strong> наступает на ловушку: <strong>${t.name}</strong>.</p>
      <p>Спасбросок ${t.save} СЛ ${t.dc}${t.dmg ? `; урон ${t.dmg} (${t.what}), половина при успехе` : `; при провале: ${t.what}`}.</p>
      <p class="pw-muted">Если герой заранее искал ловушки (Внимательность СЛ ${t.find}) или обезвредил её — просто проигнорируйте сообщение.</p></div>` });
}

// Перед удалением карты подземелья запоминаем состояние дверей
async function saveDoors(scene) {
  const f = scene.flags?.[ID];
  if (f?.type !== "dungeon" || f.layout < 5) return;
  const size = scene.grid.size, doors = {};
  for (const w of scene.walls) if (w.door) doors[w.c.map(v => Math.round(v / size)).join(",")] = w.ds;
  await mutate(floorKey(f.hex, f.floor ?? 1), st => { st.doors = doors; });
}

// Окно «Подземелья»: настройки конкретного подземелья и перегенерация по запросу мастера
const AMOUNTS = { none: "Нет", rare: "Мало", normal: "Обычно", many: "Много", huge: "Очень много" };
function dungeonExtraHtml() {
  const f = canvas.scene?.flags?.[ID], key = f?.type === "dungeon" || (f?.type === "local" && f.door) ? f.hex : null;
  const all = new Map();
  for (const s of game.scenes) { const g = s.flags?.[ID]; if (g?.type === "dungeon") { const r = all.get(g.hex) ?? { floors: [], name: s.name.replace(/ — .*$/, "") }; r.floors.push(g.floor ?? 1); all.set(g.hex, r); } }
  const o = (game.settings.get(ID, "dungeonOverrides") ?? {})[key] ?? {}, dgen = key ? readHex(`d:${key}`).dgen : null;
  const sel = (name, opts, val) => `<select data-dun="${name}"><option value="">(как в общих настройках)</option>${Object.entries(opts).map(([k, v]) => `<option value="${k}" ${String(val) === k ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>`;
  const num = (name, val, min, max) => `<input type="number" data-dun="${name}" min="${min}" max="${max}" value="${val ?? ""}" placeholder="—">`;
  const styles = Object.fromEntries(Object.entries(STYLES).map(([k, v]) => [k, v.name]));
  const here = key ? `<section class="pw-card"><h3>Это подземелье (${esc(key)})</h3>
    ${dgen ? `<p class="hint">Создано: ${dgen.layout >= 5 ? `${esc(STYLES[dgen.style]?.name ?? dgen.style)}, этажей ${dgen.floors}, сложность ${esc(dgen.difficulty)}` : "старое одноэтажное (до 0.40)"}. Изменения ниже вступят в силу после пересоздания.</p>` : `<p class="hint">Ещё не создано: настройки применятся при первом входе.</p>`}
    <div class="pw-grid2">
      <label>Стиль ${sel("style", styles, o.style)}</label>
      <label>Сложность ${sel("difficulty", { easy: "Лёгкая", normal: "Обычная", hard: "Тяжёлая", deadly: "Смертельная" }, o.difficulty)}</label>
      <label>Этажей от ${num("floorsMin", o.floorsMin, 1, 10)}</label><label>Этажей до ${num("floorsMax", o.floorsMax, 1, 10)}</label>
      <label>Рост опасности на этаж, % ${num("step", o.step, 0, 100)}</label><label>Комнат на этаж ${num("rooms", o.rooms, 6, 40)}</label>
      <label>Противники ${sel("amount", AMOUNTS, o.amount)}</label><label>Ловушки ${sel("traps", AMOUNTS, o.traps)}</label>
      <label>Тайные комнаты ${sel("secrets", AMOUNTS, o.secrets)}</label><label>Сокровища ${sel("treasure", AMOUNTS, o.treasure)}</label>
      <label>Качество наград ${sel("reward", { low: "Скромные", normal: "По риску", high: "Щедрые" }, o.reward)}</label>
    </div>
    <div class="pw-row"><button type="button" data-dun-save="${esc(key)}"><i class="fa-solid fa-floppy-disk"></i> Сохранить для этого подземелья</button>
    <button type="button" data-dun-regen="${esc(key)}"><i class="fa-solid fa-rotate"></i> Пересоздать подземелье</button></div></section>`
    : `<p class="hint">Откройте карту подземелья или гекс со входом в него, чтобы настроить именно это подземелье.</p>`;
  const list = [...all].map(([k, r]) => `<li>${esc(r.name)} (${esc(k)}): открыто этажей ${r.floors.sort((a, b) => a - b).join(", ")} <button type="button" class="pw-small" data-dun-regen="${esc(k)}">Пересоздать</button></li>`).join("");
  return `<section class="pw-extra">${here}<section class="pw-card"><h3>Сохранённые подземелья</h3>${list ? `<ul>${list}</ul>` : "<p class='hint'>Пока нет.</p>"}</section></section>`;
}
function dungeonExtraBind(app, root) {
  root.querySelectorAll("[data-dun-save]").forEach(b => b.addEventListener("click", async () => {
    const key = b.dataset.dunSave, all = foundry.utils.deepClone(game.settings.get(ID, "dungeonOverrides") ?? {}), o = {};
    root.querySelectorAll("[data-dun]").forEach(el => { if (el.value !== "") o[el.dataset.dun] = el.type === "number" ? Number(el.value) : el.value; });
    all[key] = o;
    await game.settings.set(ID, "dungeonOverrides", all);
    ui.notifications.info(`ProcWorld: настройки подземелья ${key} сохранены.`);
  }));
  root.querySelectorAll("[data-dun-regen]").forEach(b => b.addEventListener("click", async () => { await run(() => regenerateDungeon(b.dataset.dunRegen)); app.render(); }));
}

// Перегенерация подземелья по запросу мастера: удаляются его карты, сундуки и запомненное состояние всех этажей
export async function regenerateDungeon(key) {
  const scenes = game.scenes.filter(s => s.getFlag(ID, "type") === "dungeon" && s.getFlag(ID, "hex") === key);
  if (scenes.some(s => heroCount(s))) return ui.notifications.warn("В подземелье есть герои — сначала выведите их.");
  const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: "Пересоздать подземелье?" },
    content: `<p>Подземелье ${key} будет создано заново по текущим настройкам: карты (${scenes.length}), убитые, сработавшие ловушки, открытые двери и содержимое сундуков будут сброшены.</p><p>Это нельзя отменить.</p>` });
  if (!ok) return;
  for (const s of scenes) { unloading.add(s.id); models.delete(s.id); await s.delete(); }
  const chests = game.actors.filter(a => String(a.getFlag(ID, "chest") ?? "").startsWith(`d:${key}`));
  if (chests.length) await Actor.deleteDocuments(chests.map(a => a.id));
  await mutate(`d:${key}`, st => { for (const k of Object.keys(st)) delete st[k]; });
  for (let n = 2; n <= 10; n++) await mutate(`d:${key}/${n}`, st => { for (const k of Object.keys(st)) delete st[k]; });
  ui.notifications.info(`ProcWorld: подземелье ${key} будет создано заново при следующем входе.`);
}

// ---------------------------------------------------------------- Удаление пустых карт
let cleanQueue = Promise.resolve();
// Какие карты уже предлагали удалить, пока там никого нет (чтобы не спрашивать каждые полминуты)
const asked = new Set();
const emptyScenes = (ids, manual = false) => ids.map(id => game.scenes.get(id)).filter(s => s && ["local", "dungeon"].includes(s.getFlag(ID, "type"))
  && !(s.getFlag(ID, "type") === "dungeon" && !manual && game.settings.get(ID, "dunKeep")) // подземелья сохраняются со всем состоянием
  && !s.active && s.id !== canvas.scene?.id && !heroCount(s));

// Очистка берёт на себя и «ещё смотрят»: игроки переключаются на новую сцену не сразу, поэтому такие карты проверяем снова через несколько секунд
function queueCleanup(ids, who, tries = 0) {
  cleanQueue = cleanQueue.then(async () => {
    const waiting = await cleanup(ids, who);
    if (waiting.length && tries < 12) setTimeout(() => queueCleanup(waiting, who, tries + 1), 4000);
  }).catch(err => console.error(ID, err));
}
function sweep() {
  queueCleanup(game.scenes.filter(s => ["local", "dungeon"].includes(s.getFlag(ID, "type"))).map(s => s.id), null);
}
const watched = scene => game.users.some(u => u.active && u.id !== game.user.id && u.viewedScene === scene.id);

// Возвращает карты, которые пока нельзя трогать из-за наблюдателей (их проверим позже)
async function cleanup(ids, who, manual = false) {
  const mode = manual ? "ask" : game.settings.get(ID, "cleanup");
  if (!game.users.activeGM?.isSelf || mode === "never") return [];
  const all = emptyScenes(ids, manual).filter(s => manual || (!s.getFlag(ID, "keep") && !asked.has(s.id)));
  const waiting = all.filter(watched).map(s => s.id), list = all.filter(s => !watched(s));
  if (!list.length) return waiting;
  let answer = mode === "always" ? "yes" : null;
  if (mode === "ask") {
    const names = list.map(s => `«${s.name}»`).join(", ");
    for (const s of list) asked.add(s.id);
    answer = await foundry.applications.api.DialogV2.wait({
      window: { title: "ProcWorld: удалить карту?" }, rejectClose: false,
      content: `<p>${who ? `Игроки (${who}) покинули` : "Игроков больше нет на"} ${names}. Больше там никого нет.</p>
        <p>Удалить ${list.length > 1 ? "эти карты" : "эту карту"}? Убитые существа сохранятся, а при повторном заходе карта создастся заново точно такой же.</p>
        <p>«Оставить» — карта останется, а когда игроки уйдут с неё снова, я спрошу ещё раз.</p>`,
      buttons: [{ action: "yes", label: "Удалить", default: true }, { action: "keep", label: "Оставить" }]
    });
  }
  if (answer === "keep") for (const s of list) await s.setFlag(ID, "keep", true);
  if (answer !== "yes") return waiting;
  for (const s of list) {
    if (s.active || s.id === canvas.scene?.id || heroCount(s)) continue;
    unloading.add(s.id); models.delete(s.id); asked.delete(s.id);
    await safe("Подземелье: двери", () => saveDoors(s));
    await s.delete();
  }
  return waiting;
}

// Кнопка мастера: показать все покинутые карты и предложить удалить, даже если раньше выбрали «Оставить»
async function cleanDialog() {
  const ids = game.scenes.filter(s => ["local", "dungeon"].includes(s.getFlag(ID, "type"))).map(s => s.id);
  if (!emptyScenes(ids, true).length) return ui.notifications.info("Покинутых карт нет: на всех картах модуля есть игроки или вы сейчас на них.");
  const waiting = await cleanup(ids, null, true);
  if (waiting.length) ui.notifications.info("Некоторые карты ещё открыты у игроков, их можно убрать позже.");
}

// Раз в минуту проверяем, не остались ли пустые карты, которые не успели предложить удалить (переход мимо кнопок, закрытое окно)
setInterval(() => { if (game.ready && game.users?.activeGM?.isSelf) sweep(); }, 60000);

// Отладка тумана: в консоли выполните procworldDebug()
globalThis.procworldDebug = () => {
  const scene = canvas.scene;
  console.table(scene.tokens.map(t => {
    const o = scene.grid.getOffset(center(t)), c = center(t);
    return { name: t.name, hero: isHero(t), x: t.x, y: t.y, w: t.width, h: t.height, cx: Math.round(c.x), cy: Math.round(c.y), i: o.i, j: o.j,
      objX: Math.round(t.object?.center?.x ?? -1), objY: Math.round(t.object?.center?.y ?? -1) };
  }));
  console.log("visited", scene.getFlag(ID, "visited"), "oc/or", scene.getFlag(ID, "oc"), scene.getFlag(ID, "or"), "sizeX/Y", scene.grid.sizeX, scene.grid.sizeY);
};
