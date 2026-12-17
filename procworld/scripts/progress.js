// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Ход генерации карты: настоящая полоса прогресса у мастера и у всех игроков.
// Процент считается по выполненным операциям (этапы имеют веса, внутри этапа — доля выполненной работы), а не по таймеру.
import { ID, setting, esc } from "./core.js";

export const STAGES = [
  ["prep", "Подготовка данных", 3], ["biome", "Определение биома", 4], ["land", "Формирование ландшафта", 22],
  ["struct", "Размещение структур", 10], ["settle", "Генерация поселений", 12], ["decor", "Размещение декораций", 8],
  ["npc", "Создание NPC", 25], ["light", "Настройка освещения", 8], ["check", "Финальная проверка", 5], ["done", "Завершение", 3]
];
const TOTAL = STAGES.reduce((s, x) => s + x[2], 0);
const WARN = "Внимание! Сейчас генерируется новая карта. Пожалуйста, ничего не нажимайте и не пытайтесь перемещаться. После завершения генерации вы будете автоматически перенесены на новую карту.";

let box = null, lastSeen = 0, watchdog = null;
function overlay() {
  if (box && document.body.contains(box)) return box;
  box = document.createElement("div");
  box.id = "procworld-progress";
  box.innerHTML = `<div class="pw-box"><h2><i class="fa-solid fa-earth-europe"></i> ProcWorld</h2><p>${esc(WARN)}</p>
    <div class="pw-bar"><div></div></div><div class="pw-step"><span class="pw-label"></span><span class="pw-pct">0%</span></div>
    <ol>${STAGES.map(([k, l]) => `<li data-k="${k}">${esc(l)}</li>`).join("")}</ol><div class="pw-actions"></div></div>`;
  document.body.appendChild(box);
  return box;
}
function hide() { box?.remove(); box = null; clearInterval(watchdog); watchdog = null; }

// Показ на этом клиенте (вызывается и у мастера, и у игроков по сокету)
export function show(msg) {
  if (msg.state === "end") { hide(); if (msg.text) ui.notifications.info(msg.text); return; }
  const el = overlay();
  lastSeen = Date.now();
  el.classList.toggle("error", msg.state === "error");
  el.querySelector(".pw-bar > div").style.width = `${Math.max(0, Math.min(100, msg.pct))}%`;
  el.querySelector(".pw-pct").textContent = `${Math.round(msg.pct)}%`;
  el.querySelector(".pw-label").textContent = msg.label ?? "";
  const idx = STAGES.findIndex(s => s[0] === msg.stage);
  el.querySelectorAll("li").forEach((li, i) => { li.className = i < idx ? "done" : i === idx ? "now" : ""; });
  const actions = el.querySelector(".pw-actions");
  if (msg.state === "error") {
    el.querySelector("p").textContent = `Генерация остановилась с ошибкой: ${msg.error}. Ничего не потеряно: можно закрыть окно и повторить действие.`;
    actions.innerHTML = `<button type="button" data-a="close">Закрыть</button>`;
    actions.querySelector("button").onclick = hide;
  } else actions.innerHTML = "";
  // если сообщения перестали приходить (мастер отключился) — даём возможность закрыть окно, генерация не висит молча
  clearInterval(watchdog);
  watchdog = setInterval(() => {
    if (!box || Date.now() - lastSeen < 45000) return;
    box.querySelector("p").textContent = "От мастера давно нет вестей о ходе генерации. Если мастер вышел из игры, окно можно закрыть.";
    const a = box.querySelector(".pw-actions");
    if (!a.children.length) { a.innerHTML = `<button type="button">Закрыть</button>`; a.querySelector("button").onclick = hide; }
  }, 5000);
}

// Трекер у мастера
export class Progress {
  constructor(title) { this.title = title; this.done = 0; this.stage = "prep"; this.on = setting("progress", true); this.last = 0; }
  #send(extra = {}) {
    if (!this.on) return;
    const msg = { act: "progress", title: this.title, stage: this.stage, label: this.label, pct: this.pct(), state: "run", ...extra };
    const now = Date.now();
    if (extra.state === undefined && now - this.last < 120) return; // не чаще 8 раз в секунду
    this.last = now;
    show(msg);
    game.socket.emit(`module.${ID}`, msg);
  }
  pct() {
    let sum = 0;
    for (const [k, , w] of STAGES) { if (k === this.stage) return Math.min(100, (sum + w * (this.part ?? 0)) / TOTAL * 100); sum += w; }
    return 100;
  }
  // перейти к этапу; part — доля выполненного внутри этапа (0..1)
  to(stage, label) { this.stage = stage; this.part = 0; this.label = label ?? STAGES.find(s => s[0] === stage)?.[1]; this.#send({ state: "run" }); return new Promise(r => setTimeout(r, 0)); }
  part_(done, total) { this.part = total ? done / total : 1; this.#send(); }
  end(text) { this.stage = "done"; this.part = 1; if (!this.on) return; const msg = { act: "progress", state: "end", text }; show(msg); game.socket.emit(`module.${ID}`, msg); }
  fail(err) {
    if (!this.on) return;
    const msg = { act: "progress", stage: this.stage, label: this.label, pct: this.pct(), state: "error", error: err?.message ?? String(err) };
    show(msg); game.socket.emit(`module.${ID}`, msg);
  }
}
