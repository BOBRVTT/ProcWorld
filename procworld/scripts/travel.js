// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Путешествие по карте мира: 1 гекс = N миль (настройка). Когда отряд переходит в соседний гекс, мастер получает
// сообщение о пройденном пути и провизии, иногда — случайное событие. Модуль никого не двигает и ничего не решает
// за игроков: всё только для мастера (шёпот), списание провизии — по кнопке.
import { isDnd } from "./sys.js";
import { ID, report, esc, setting } from "./core.js";
import { seeded, pick } from "./rng.js";
import { groupOf5 } from "./gen.js";

const LAND = { water: "вода", mountain: "горы", forest: "лес", plains: "равнины", desert: "пустыня", snow: "снега", fey: "лес фей", dead: "мёртвые земли", river: "речная долина",
  beach: "побережье", swamp: "болото", mire: "кровавая топь", jungle: "джунгли", conifer: "хвойный лес", scorched: "выжженная земля", volcanic: "вулканические земли",
  volcano: "вулкан", lavaisle: "вулканический остров", mistisle: "туманные острова" };
const THIRSTY = new Set(["desert", "dead", "volcanic", "volcano", "scorched"]);

// Случайные события в пути. when — условия; chance — относительный вес; delay — задержка в часах; options — выбор мастера.
export const EVENTS = [
  { id: "storm", name: "Непогода", text: "Небо темнеет, начинается ливень с ветром. Дорогу размыло.", when: g => !["desert", "dead"].includes(g), chance: 3, delay: [2, 6],
    effect: "Скорость отряда вдвое ниже до конца дня. Проверка Выживания (Мудрость) СЛ 12, чтобы найти укрытие; провал — 1 уровень истощения у тех, кто без плаща.", options: ["Переждать (потеря времени)", "Идти дальше (риск истощения)", "Искать укрытие"] },
  { id: "sand", name: "Песчаная буря", text: "Горизонт заволакивает рыжей стеной песка.", when: g => g === "desert", chance: 4, delay: [3, 8],
    effect: "Видимость 5 футов, вода расходуется вдвое. Проверка Выживания СЛ 14, чтобы не сбиться с пути.", options: ["Переждать", "Идти по компасу/звёздам"] },
  { id: "blizzard", name: "Метель", text: "Ветер несёт снег стеной, мороз пробирает до костей.", when: g => g === "snow" || g === "mountain", chance: 4, delay: [3, 10],
    effect: "Спасбросок Телосложения СЛ 10 каждый час на холоде; провал — уровень истощения. Без тёплой одежды — с помехой.", options: ["Разбить лагерь", "Идти дальше"] },
  { id: "lost", name: "Сбились с пути", text: "Тропа раздваивается, знакомых ориентиров нет.", when: g => ["forest", "fey", "mountain", "snow", "desert"].includes(g), chance: 3, delay: [2, 5],
    effect: "Проверка Выживания (Мудрость) СЛ 13 у проводника. Провал — отряд теряет полдня.", options: ["Вернуться назад", "Довериться проводнику", "Разослать разведчиков"] },
  { id: "tracks", name: "Следы", text: "На земле свежие следы крупного зверя — или чего-то похуже.", chance: 3, delay: [0, 0],
    effect: "Проверка Выживания СЛ 12: опознать существо. Можно выследить логово (подземелье/логово на соседнем гексе).", options: ["Идти по следу", "Обойти стороной"] },
  { id: "merchant", name: "Странствующий торговец", text: "Навстречу катится повозка торговца с охраной.", when: g => !["dead", "water"].includes(g), chance: 2, delay: [1, 1],
    effect: "Можно купить провизию по двойной цене и узнать слухи о соседних гексах.", options: ["Торговать", "Расспросить", "Пройти мимо"] },
  { id: "travelers", name: "Путники", text: "У дороги отдыхают паломники/беженцы.", when: g => !["dead"].includes(g), chance: 2, delay: [0, 1],
    effect: "Слух о ближайшем поселении или опасности. Могут попросить сопроводить их.", options: ["Поговорить", "Помочь", "Пройти мимо"] },
  { id: "ambush", name: "Засада", text: "Из-за деревьев/камней поднимаются вооружённые фигуры.", when: g => !["water"].includes(g), chance: 2, delay: [1, 2],
    effect: "Проверка Внимательности (пассивная) СЛ 14, иначе отряд застигнут врасплох. Разбойники или звери по уровню мира.", options: ["Бой", "Переговоры", "Бегство"] },
  { id: "ruinsign", name: "Забытый знак", text: "У тропы — древний камень с полустёртой резьбой.", chance: 2, delay: [0, 1],
    effect: "Проверка Истории/Магии СЛ 13: указывает на руины или подземелье поблизости.", options: ["Изучить", "Пройти мимо"] },
  { id: "forage", name: "Удачная находка", text: "Ягодник, родник или брошенный лагерь с запасами.", when: g => !["dead", "desert"].includes(g), chance: 2, delay: [1, 1],
    effect: "Проверка Выживания СЛ 10: +1к4 дневных пайка на отряд (или вода).", options: ["Собрать (час)", "Не задерживаться"] },
  { id: "river", name: "Разлив реки", text: "Брод затопило, мост снесён.", when: g => ["river", "plains", "forest"].includes(g), chance: 2, delay: [2, 6],
    effect: "Переправа вплавь: Атлетика СЛ 12. Или обход — полдня пути.", options: ["Переправиться", "Обойти", "Строить плот"] },
  { id: "fey", name: "Морок фей", text: "Тропа петляет, и тени смеются за спиной.", when: g => g === "fey", chance: 4, delay: [1, 8],
    effect: "Спасбросок Мудрости СЛ 13 — иначе отряд теряет 1к8 часов и не помнит их.", options: ["Предложить дар", "Идти напролом"] },
  { id: "undead", name: "Беспокойные мертвецы", text: "В сумерках из земли поднимаются костлявые руки.", when: g => g === "dead", chance: 4, delay: [1, 2],
    effect: "Нежить по уровню мира. Ночью — вдвое больше.", options: ["Бой", "Бегство до рассвета"] },
  { id: "rockfall", name: "Камнепад", text: "Сверху сыплются камни.", when: g => g === "mountain", chance: 3, delay: [1, 3],
    effect: "Спасбросок Ловкости СЛ 12: 2к10 дробящего урона при провале, половина при успехе.", options: ["Переждать", "Бежать вперёд"] },
  { id: "sickness", name: "Дурная вода", text: "Вода во фляге отдаёт тиной.", when: g => ["water", "river", "plains"].includes(g), chance: 1, delay: [0, 0],
    effect: "Спасбросок Телосложения СЛ 11 у пивших: отравлен до долгого отдыха.", options: ["Вскипятить воду", "Рискнуть"] }
];

// Выбор события: детерминированно по ходу и времени мира, чтобы повторный показ давал то же самое
export function rollEvent(group, r) {
  const pool = EVENTS.filter(e => !e.when || e.when(group));
  const total = pool.reduce((s, e) => s + e.chance, 0);
  let x = r() * total;
  for (const e of pool) { x -= e.chance; if (x <= 0) return e; }
  return pool[0];
}

// Расчёт провизии за переход
export function provisions({ heroes, group, miles, perHex = setting("rations", 1), water = setting("water", 1), hexMiles = setting("hexMiles", 15) }) {
  const k = miles / hexMiles;
  const food = +(heroes * perHex * k).toFixed(2);
  const drink = +(heroes * water * k * (THIRSTY.has(group) ? 2 : 1)).toFixed(2);
  return { food, drink, thirsty: THIRSTY.has(group) };
}

const pending = new Map(); // ключ перехода → { from, to, actors:Set }
let flushTimer = null;

// Вызывается мастером при каждом изменении гекса героя на карте мира
export function onHexChange({ actorId, from, to, terrainOf }) {
  if (!setting("travel", true) || !from || from === to) return;
  const k = `${from}>${to}`;
  const rec = pending.get(k) ?? { from, to, actors: new Set(), terrainOf };
  rec.actors.add(actorId);
  pending.set(k, rec);
  clearTimeout(flushTimer);
  flushTimer = setTimeout(() => { for (const r of pending.values()) report_(r).catch(err => report("Путешествие", err)); pending.clear(); }, 1500);
}

const dist = (a, b) => { // гексы со смещением нечётных рядов: шагов между гексами
  const [c1, r1] = a.split(",").map(Number), [c2, r2] = b.split(",").map(Number);
  const cube = (c, r) => { const x = c - (r - (r & 1)) / 2; return [x, r, -x - r]; };
  const p = cube(c1, r1), q = cube(c2, r2);
  return Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1]), Math.abs(p[2] - q[2]));
};

async function report_({ from, to, actors, terrainOf }) {
  const steps = Math.max(1, dist(from, to)), miles = steps * setting("hexMiles", 15);
  const land = terrainOf(to), group = groupOf5(land) ?? "plains";
  const names = [...actors].map(id => game.actors.get(id)?.name).filter(Boolean);
  const heroes = names.length || 1;
  const p = provisions({ heroes, group, miles });
  const r = seeded(Number(to.split(",")[0]) * 31, Number(to.split(",")[1]) * 17, Math.floor((game.time?.worldTime ?? 0) / 3600) + names.join().length + Date.now() % 997);
  const chance = setting("travelEvents", 30) / 100;
  const ev = chance > 0 && r() < chance ? rollEvent(group, r) : null;
  const delay = ev ? ev.delay[0] + Math.floor(r() * (ev.delay[1] - ev.delay[0] + 1)) : 0;
  const ids = [...actors].join(",");
  const content = `<div class="procworld pw-travel">
    <p><strong>Группа переместилась на ${miles} миль.</strong> Необходимо списать сухпайки.</p>
    <p>Гекс ${esc(from)} → ${esc(to)} (${LAND[group] ?? esc(land)}). Героев: ${heroes}${names.length ? ` (${esc(names.join(", "))})` : ""}.</p>
    <ul><li>Сухпайков: <strong>${p.food}</strong> (по ${setting("rations", 1)} на героя за гекс)</li>
    <li>Воды: <strong>${p.drink}</strong>${p.thirsty ? " (жара/мёртвые земли — вдвое)" : ""}</li></ul>
    <p><button type="button" data-pw-rations="${esc(ids)}" data-food="${p.food / heroes}" data-water="${p.drink / heroes}"><i class="fa-solid fa-drumstick-bite"></i> Списать у героев</button></p>
    ${ev ? `<hr><h3>Событие в пути: ${esc(ev.name)}</h3><p>${esc(ev.text)}</p><p><em>Последствия:</em> ${esc(ev.effect)}</p>
      ${delay ? `<p><em>Возможная задержка:</em> ${delay} ч.</p>` : ""}<p><em>Варианты для мастера:</em> ${ev.options.map(esc).join(" · ")}</p>
      <p class="pw-muted">Событие видит только мастер. Применять его или нет — решать вам.</p>` : ""}
  </div>`;
  await ChatMessage.create({ content, whisper: game.users.filter(u => u.isGM).map(u => u.id), speaker: { alias: "ProcWorld: путь" } });
}

// Кнопка «Списать у героев»: уменьшает количество пайков (еда) и воды (бурдюки) в инвентаре. Недостачу сообщает мастеру.
const FOOD = /ration|паёк|паек|сухпа|провиз/i, WATER = /waterskin|бурдюк|фляг|вода/i;
export async function consume(ids, food, water) {
  const short = [];
  for (const id of ids) {
    const actor = game.actors.get(id); if (!actor) continue;
    for (const [re, need, label] of [[FOOD, food, "пайков"], [WATER, water, "воды"]]) {
      let left = Math.ceil(need - 1e-9);
      if (left <= 0) continue;
      const items = actor.items.filter(i => re.test(i.name) || (re === FOOD && i.system?.type?.value === "food"));
      for (const it of items) {
        if (left <= 0) break;
        const usesMode = re === WATER && isDnd() && it.system?.uses?.max;
        if (usesMode) { // бурдюк с зарядами
          const spent = it.system.uses.spent ?? 0, max = it.system.uses.max, take = Math.min(left, max - spent);
          if (take > 0) { await it.update({ "system.uses.spent": spent + take }); left -= take; }
          continue;
        }
        const q = it.system?.quantity ?? 0, take = Math.min(left, q);
        if (take > 0) { await it.update({ "system.quantity": q - take }); left -= take; }
      }
      if (left > 0) short.push(`${actor.name}: не хватает ${left} ${label}`);
    }
  }
  const text = short.length ? `Провизия списана. Недостача: ${short.join("; ")}.` : "Провизия списана у всех героев.";
  await ChatMessage.create({ content: `<p>${esc(text)}</p>`, whisper: game.users.filter(u => u.isGM).map(u => u.id), speaker: { alias: "ProcWorld: путь" } });
}

export function bindChat(message, html) {
  const el = html instanceof HTMLElement ? html : html?.[0];
  el?.querySelectorAll?.("[data-pw-rations]").forEach(b => b.addEventListener("click", async ev => {
    ev.preventDefault();
    if (!game.user.isGM) return;
    b.disabled = true;
    try { await consume(b.dataset.pwRations.split(",").filter(Boolean), Number(b.dataset.food), Number(b.dataset.water)); }
    catch (err) { report("Путешествие: списание", err); b.disabled = false; }
  }));
}
