// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Замечают ли существа героев: проверка скрытности и предупреждения игрокам. Работает у мастера (см. ai.js).
// Зоны вокруг существа (считаются только если между ним и героем нет стены), все расстояния — из настроек, в футах:
//  - warnFrom…warnTo: игрока предупреждают, что его могут заметить;
//  - noticeAuto…checkTo: герой бросает Скрытность против пассивного Восприятия существа, отдельно для каждого существа или одну на группу (noticeMode);
//  - ближе noticeAuto: замечают всегда.
const ID = "procworld";
const KEEP = 5;      // заметившее существо держит героя в поле внимания чуть дальше
const MEMORY = 10;   // сколько тиков помнит, потеряв из виду
const FORGET = 30;   // сколько тиков герой должен пробыть вне всех зон, чтобы предупредить его снова
const NOISE = 6;     // в пределах стольких клеток (30 футов) героя в бою слышно без проверки

const heroes = new Map(); // id токена героя -> { idle, warned, said, caught }: когда последний раз писали игроку (вообще и «заметили»)
const report = new Map(); // токен героя -> { lines, rolls }: всё за тик одним сообщением
// "сцена:существо или группа" -> (id героя -> { total, at }). Хранится отдельно от памяти существа, чтобы бегство и перестановка мастером не сбрасывали проверку
const results = new Map();
let tick = 0;
// Режим «бросает игрок»: запросы броска по героям и список существ, о которых уже сказали мастеру
const asks = new Map();   // id токена героя -> { token, at, obs: Map(key -> { name, passive }), told: Set(key) }
const gmNews = new Map(); // id токена героя -> { token, names: [] } за тик
const playerMode = () => (game.settings.get(ID, "stealthRoll") ?? "player") === "player";
const waitMs = () => (Number(game.settings.get(ID, "stealthWait")) || 30) * 1000;
const gmIds = () => game.users.filter(u => u.isGM).map(u => u.id);

// Помеха Скрытности от надетых доспехов
const noisy = actor => !!actor?.items?.some?.(i => i.type === "equipment" && i.system?.equipped && i.system?.properties?.has?.("stealthDisadvantage"));
const passiveOf = actor => Number(actor?.system?.skills?.prc?.passive ?? 10) || 10;

function tell(token, text, rolls = []) {
  const players = game.users.filter(u => !u.isGM && token.actor?.testUserPermission(u, "OWNER"));
  for (const u of players) if (u.active) game.socket.emit(`module.${ID}`, { act: "say", userId: u.id, text: `${token.name}: ${text.replace(/<br>/g, " ").replace(/<[^>]+>/g, "")}`, level: "warn" });
  const data = { content: `<p><strong>${token.name}</strong>: ${text}</p>`, speaker: { alias: "ProcWorld" },
    whisper: [...players, ...game.users.filter(u => u.isGM)].map(u => u.id) };
  if (rolls.length) data.rolls = rolls;
  Promise.resolve(ChatMessage.create(data)).catch(err => console.error(ID, "предупреждение:", err));
}

async function rollStealth(token) {
  const bonus = Number(token.actor?.system?.skills?.ste?.total ?? 0) || 0;
  const roll = await new Roll(`${noisy(token.actor) ? "2d20kl" : "1d20"} + ${bonus}`).evaluate();
  return roll;
}

function add(hero, line, roll = null, caught = false) {
  let r = report.get(hero);
  if (!r) report.set(hero, r = { lines: [], rolls: [], caught: false });
  r.caught ||= caught;
  r.lines.push(line);
  if (roll) r.rolls.push(roll);
}

// observer: { token, mem, range, loud(hero) -> уже в бою, gap(hero) -> пустых клеток между токенами, dist(hero) -> клеток между центрами, sees(hero) }
// Возвращает ближайшего замеченного героя или null. contacts собирает героев, которые побывали в чьей-то зоне.
export async function notice(observer, targets, contacts) {
  const { token, mem } = observer;
  const unit = token.parent?.grid?.distance || 5, cells = key => game.settings.get(ID, key) / unit;
  const autoGap = Math.round(cells("noticeAuto")) - 1;
  const sight = observer.sight ?? 1; // ночью опасные существа видят дальше, предупреждения сдвигаются вместе с ними
  const range = Math.max(cells("checkTo"), cells("noticeAuto")) * sight;
  const [warnFrom, warnTo] = [cells("warnFrom") * sight, cells("warnTo") * sight].sort((x, y) => x - y);
  const reach = Math.max(range + KEEP, warnTo);
  const check = game.settings.get(ID, "stealthCheck");
  const seen = mem.seen ??= new Map();       // id героя -> сколько тиков ещё помнит, потеряв из виду
  const group = game.settings.get(ID, "noticeMode") === "group" && token.flags?.[ID]?.group;
  const key = `${token.parent?.id}:${group || token.id}`;
  if (!results.has(key)) results.set(key, new Map());
  const checks = results.get(key), pause = game.settings.get(ID, "checkInterval"); // один тик = одна секунда
  for (const [id, ttl] of seen) if (ttl <= 1) seen.delete(id); else seen.set(id, ttl - 1);
  for (const [id, c] of checks) if (tick - c.at >= pause) checks.delete(id);

  let best = null, bd = Infinity;
  for (const h of targets) {
    const d = observer.dist(h);
    if (d > reach || !observer.sees(h)) continue;
    contacts.add(h.id);
    let st = heroes.get(h.id);
    if (!st) heroes.set(h.id, st = { idle: 0 });
    const known = seen.has(h.id), loud = observer.loud(h);
    let noticed = observer.gap(h) <= autoGap || (known && d <= range + KEEP) || (loud && d <= NOISE);
    let roll = null;
    if (!noticed && d <= range) {
      if (!check) noticed = true;
      else {
        let c = checks.get(h.id);
        if (!c && playerMode()) { // бросает сам игрок: просим бросок, а пока он не брошен, существо героя не замечает
          ask(h, key, token);
          noticed = false;
          continue;
        }
        if (!c) { roll = await rollStealth(h); checks.set(h.id, c = { total: roll.total, at: tick }); st.warned = true; }
        noticed = passiveOf(token.actor) >= c.total;
      }
    }
    if (playerMode()) { // игроку ничего не сообщаем: кто заметил, видит только мастер
      if (noticed) { seen.set(h.id, MEMORY); if (d < bd) { bd = d; best = h; } }
      continue;
    }
    if (roll) add(h, `проверка Скрытности <strong>${roll.total}</strong> — ${noticed ? "вас заметили!" : "вас не заметили."}`, roll, noticed);
    if (noticed) {
      seen.set(h.id, MEMORY);
      if (!known && !roll && !loud) add(h, "вас заметили!", null, true);
      if (d < bd) { bd = d; best = h; }
    } else if (!st.warned && !loud && d >= warnFrom && d <= warnTo) {
      st.warned = true;
      add(h, "осторожно, вас могут заметить. Кто-то есть неподалёку.");
    }
  }
  return best;
}

// Раз в тик, после всех существ: отправляем собранные сообщения. Игроку пишем не чаще раза в checkInterval секунд;
// исключение — первое за это время «вас заметили», чтобы его не проглотило более раннее «не заметили».
export function finish(contacts) {
  tick++;
  flushAsks();
  const pause = game.settings.get(ID, "checkInterval");
  for (const [hero, r] of report) {
    const st = heroes.get(hero.id), quiet = tick - (st.said ?? -Infinity) < pause;
    if (quiet && !(r.caught && tick - (st.caught ?? -Infinity) >= pause)) continue;
    st.said = tick;
    if (r.caught) st.caught = tick;
    tell(hero, [...new Set(r.lines)].join("<br>"), r.rolls);
  }
  report.clear();
  for (const [id, st] of heroes) {
    if (contacts.has(id)) st.idle = 0;
    else if (++st.idle >= FORGET) st.warned = false;
  }
}

// ---------------------------------------------------------------- Режим «бросает игрок»
const word = n => ["", "", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять", "десять"][n] ?? String(n);
export function listNames(names) {
  const count = new Map();
  for (const n of names) count.set(n, (count.get(n) ?? 0) + 1);
  const gen1 = n => { // родительный падеж ед. ч. для «два/три/четыре волка»; сложные имена — «имя ×N»
    const w = n.toLowerCase(), last = w.at(-1), prev = w.at(-2);
    if (/\s/.test(n) || /[^а-яё]/.test(w)) return null;
    if (last === "ь" || last === "й") return n.slice(0, -1) + "я";
    if (last === "а") return n.slice(0, -1) + ("гкхжшчщ".includes(prev) ? "и" : "ы");
    if (last === "я") return n.slice(0, -1) + "и";
    if ("бвгджзклмнпрстфхцчшщ".includes(last)) return n + "а";
    return null;
  };
  const parts = [...count].map(([n, k]) => k <= 1 ? n : k <= 4 && gen1(n) ? `${word(k)} ${gen1(n)}` : `${n} ×${k}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} и ${parts.at(-1)}` : parts[0] ?? "";
}

function ask(hero, key, observer) {
  let a = asks.get(hero.id);
  if (!a) asks.set(hero.id, a = { token: hero, at: 0, obs: new Map(), told: new Set() });
  a.token = hero;
  a.obs.set(key, { name: observer.name, passive: passiveOf(observer.actor) });
  if (!a.told.has(key)) {
    a.told.add(key);
    let g = gmNews.get(hero.id);
    if (!g) gmNews.set(hero.id, g = { token: hero, names: [] });
    g.names.push(observer.name);
  }
}

// Раз в тик: мастеру — кто может заметить; игроку — просьба бросить Скрытность (без подробностей)
function flushAsks() {
  for (const g of gmNews.values()) {
    ChatMessage.create({ content: `<div class="procworld pw-stealth"><p><strong>Внимание!</strong> ${g.token.name}: вас могут обнаружить: ${listNames(g.names)}.</p>
      <p class="pw-muted">Ждём броска Скрытности от игрока. Пока он не бросил, существа героя не замечают (кроме тех, кто вплотную).</p>
      <p><button type="button" data-pw-stealth-ask="${g.token.id}" data-scene="${g.token.parent?.id}"><i class="fa-solid fa-dice-d20"></i> Напомнить игроку</button></p></div>`,
      whisper: gmIds(), speaker: { alias: "ProcWorld: скрытность" } }).catch(err => console.error(ID, err));
  }
  gmNews.clear();
  const now = Date.now();
  for (const [id, a] of asks) {
    if (!a.token.parent?.tokens?.has(id)) { asks.delete(id); continue; }
    if (now - a.at < waitMs()) continue;
    a.at = now;
    requestRoll(a.token);
  }
}

function requestRoll(token) {
  const players = game.users.filter(u => !u.isGM && token.actor?.testUserPermission(u, "OWNER")).map(u => u.id);
  if (!players.length) return; // героем управляет только мастер — мастер бросит сам
  ChatMessage.create({ content: `<div class="procworld pw-stealth"><p><strong>${token.name}</strong>: мастер просит проверку Скрытности.</p>
    <p><button type="button" data-pw-stealth-roll="${token.actorId}"><i class="fa-solid fa-user-ninja"></i> Бросить Скрытность</button></p></div>`,
    whisper: [...new Set([...players, ...gmIds()])], speaker: { alias: "ProcWorld" } }).catch(err => console.error(ID, err));
}

// Результат броска Скрытности (из листа персонажа или по кнопке) — у мастера сверяем со всеми, кто мог заметить
export function onChatRoll(message) {
  if (!game.users.activeGM?.isSelf || !asks.size) return;
  const r = message.flags?.dnd5e?.roll, rolls = message.rolls ?? [];
  const isSte = r ? r.type === "skill" && (r.skillId === "ste" || r.skill === "ste") : /скрытн|stealth/i.test(message.flavor ?? "");
  if (!isSte || !rolls.length) return;
  const total = rolls[0].total, actorId = message.speaker?.actor;
  for (const [id, a] of asks) {
    if (a.token.actorId !== actorId) continue;
    const lines = [];
    for (const [key, o] of a.obs) {
      if (!results.has(key)) results.set(key, new Map());
      results.get(key).set(id, { total, at: tick });
      lines.push(o.passive >= total ? `<strong>${o.name}</strong> заметил присутствие героя (пассивная Внимательность ${o.passive} ≥ ${total}).`
        : `${o.name} не заметил героя (${o.passive} < ${total}).`);
    }
    asks.delete(id);
    if (lines.length) ChatMessage.create({ content: `<div class="procworld pw-stealth"><p>${a.token.name} — Скрытность ${total}:</p><p>${lines.join("<br>")}</p></div>`,
      whisper: gmIds(), speaker: { alias: "ProcWorld: скрытность" } }).catch(err => console.error(ID, err));
  }
}

// Кнопки в чате: игрок бросает Скрытность своим персонажем; мастер может напомнить
export function bindChat(message, html) {
  const el = html instanceof HTMLElement ? html : html?.[0];
  el?.querySelectorAll?.("[data-pw-stealth-roll]").forEach(b => b.addEventListener("click", async ev => {
    ev.preventDefault();
    const actor = game.actors.get(b.dataset.pwStealthRoll);
    if (!actor?.isOwner) return ui.notifications.warn("Это не ваш персонаж.");
    try { await actor.rollSkill({ skill: "ste" }); }
    catch (err) { try { await actor.rollSkill("ste"); } catch (e) { console.error(ID, e); ui.notifications.error("Не удалось бросить Скрытность."); } }
  }));
  el?.querySelectorAll?.("[data-pw-stealth-ask]").forEach(b => b.addEventListener("click", ev => {
    ev.preventDefault();
    const token = game.scenes.get(b.dataset.scene)?.tokens.get(b.dataset.pwStealthAsk);
    if (token && game.user.isGM) requestRoll(token);
  }));
}
export const pendingStealth = () => [...asks.values()].map(a => ({ hero: a.token.name, creatures: [...a.obs.values()].map(o => o.name) }));
