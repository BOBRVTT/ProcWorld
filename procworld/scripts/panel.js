// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Панель управления NPC (только мастер): состояние системы ИИ, пауза/продолжение, перезапуск всей системы или одного NPC,
// статусы героев, список NPC текущей сцены с их занятием и ошибки. Перезапуск не удаляет NPC и не трогает их данные:
// сбрасывается только кратковременная память ИИ (текущий путь, цель), распорядок и дома восстанавливаются из флагов и карты.
import { ID, esc, errors, clearErrors, report } from "./core.js";
import { aiStatus, npcInfo, restartAI, CATEGORY_NAMES } from "./ai.js";
import { STATUS, levelOf } from "./status.js";
import { pendingStealth } from "./notice.js";

const STATE = { run: ["Работает", "run"], pause: ["Приостановлен", "pause"], wait: ["Ожидает", "wait"], error: ["Ошибка", "error"], restart: ["Перезапуск", "restart"] };
const KIND = { person: "житель", post: "на посту", monster: "монстр", undead: "нежить", roamer: "бродяга", prey: "животное", beast: "хищник" };

export class NpcPanel extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "procworld-npc-panel", classes: ["procworld", "pw-app", "pw-panel"], window: { title: "ProcWorld: панель NPC", icon: "fa-solid fa-users-gear", resizable: true },
    position: { width: 760, height: 680 },
    actions: { pause: NpcPanel.#pause, life: NpcPanel.#life, restart: NpcPanel.#restart, one: NpcPanel.#one, toggle: NpcPanel.#toggle, cat: NpcPanel.#cat,
      clear: NpcPanel.#clear, status: NpcPanel.#status, pan: NpcPanel.#pan }
  };
  async _renderHTML() {
    const st = aiStatus(), [label, cls] = STATE[st.state] ?? STATE.wait, scene = canvas.scene;
    const age = st.lastTick ? Math.round((Date.now() - st.lastTick) / 1000) : null;
    const heroes = game.actors.filter(a => a.type === "character" && a.hasPlayerOwner);
    const npcs = scene ? scene.tokens.filter(t => t.flags?.[ID]?.slot) : [];
    const rows = npcs.slice(0, 300).map(t => {
      const info = npcInfo(t), dead = (t.actor?.system?.attributes?.hp?.value ?? 1) <= 0;
      const s = dead ? "мёртв" : info.error ? "ошибка" : info.off ? "приостановлен" : info.kind ? info.goal : "вне зоны";
      return `<tr class="${info.error ? "pw-err" : ""}"><td><a data-action="pan" data-id="${t.id}">${esc(t.name)}</a></td><td>${KIND[info.kind] ?? "—"}</td><td>${esc(s)}${info.error ? `<br><small>${esc(info.error)}</small>` : ""}</td>
        <td class="pw-btns"><button type="button" data-action="toggle" data-id="${t.id}" title="${info.off ? "Продолжить" : "Приостановить"}"><i class="fa-solid ${info.off ? "fa-play" : "fa-pause"}"></i></button>
        <button type="button" data-action="one" data-id="${t.id}" title="Перезапустить ИИ этого NPC"><i class="fa-solid fa-rotate"></i></button></td></tr>`;
    }).join("");
    const errs = [...st.errors.map(e => ({ at: e.at, component: `ИИ: ${e.name}`, message: e.message })), ...errors()].sort((a, b) => b.at - a.at).slice(0, 25);
    const sneaking = pendingStealth();
    return `<div class="pw-panelbody">
      <section class="pw-card"><h3>Система ИИ</h3>
        <p><span class="pw-status ${cls}">${label}</span> ${age !== null ? `последний шаг ${age} с назад, ${st.tickMs} мс` : "ещё не запускалась"} · активно ${st.active} из ${st.total} · перезапусков ${st.restarts}</p>
        <div class="pw-row">
          <button type="button" data-action="life"><i class="fa-solid fa-power-off"></i> ${st.off ? "Включить ИИ" : "Выключить ИИ"}</button>
          <button type="button" data-action="pause"><i class="fa-solid ${st.paused ? "fa-play" : "fa-pause"}"></i> ${st.paused ? "Продолжить" : "Приостановить"}</button>
          <button type="button" data-action="restart"><i class="fa-solid fa-rotate"></i> Перезапустить систему</button>
        </div>
        <div class="pw-row pw-opt">
          <label>Такт, мс <input type="number" min="250" max="5000" step="50" data-opt="aiTick" value="${game.settings.get(ID, "aiTick")}"></label>
          <label>Поисков пути за такт <input type="number" min="2" max="60" data-opt="aiPaths" value="${game.settings.get(ID, "aiPaths")}"></label>
          <label>Радиус активности, клеток <input type="number" min="20" max="250" step="5" data-opt="aiRadius" value="${game.settings.get(ID, "aiRadius")}"></label>
        </div>
        <div class="pw-row">${Object.entries(CATEGORY_NAMES).map(([k, n]) => `<label class="pw-check"><input type="checkbox" data-action="cat" data-key="${k}" ${game.settings.get(ID, k) ? "checked" : ""}> ${n}</label>`).join("")}</div>
      </section>
      <section class="pw-card"><h3>Статус героев в поселениях</h3>
        ${heroes.map(a => `<div class="pw-row"><span class="pw-grow">${esc(a.name)}</span><select data-action="status" data-id="${a.id}">${STATUS.map(s => `<option value="${s.key}" ${s.level === levelOf(a.id) ? "selected" : ""}>${s.name}</option>`).join("")}</select></div>`).join("") || "<p class='hint'>Героев игроков нет.</p>"}
      </section>
      ${sneaking.length ? `<section class="pw-card"><h3>Ждут броска Скрытности</h3><ul>${sneaking.map(s => `<li>${esc(s.hero)}: ${esc(s.creatures.join(", "))}</li>`).join("")}</ul></section>` : ""}
      <section class="pw-card pw-wide"><h3>NPC на сцене «${esc(scene?.name ?? "—")}» (${npcs.length})</h3>
        ${rows ? `<table class="pw-table"><thead><tr><th>Имя</th><th>Тип</th><th>Состояние</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : "<p class='hint'>На этой сцене нет NPC модуля.</p>"}
      </section>
      <section class="pw-card pw-wide"><h3>Ошибки ${errs.length ? `<button type="button" data-action="clear" class="pw-small">Очистить</button>` : ""}</h3>
        ${errs.length ? `<ul class="pw-errors">${errs.map(e => `<li><time>${new Date(e.at).toLocaleTimeString()}</time> <strong>${esc(e.component)}</strong>: ${esc(e.message)}</li>`).join("")}</ul>` : "<p class='hint'>Ошибок нет.</p>"}
      </section></div>`;
  }
  _replaceHTML(result, content) {
    content.innerHTML = result;
    content.querySelectorAll('select[data-action="status"]').forEach(s => s.addEventListener("change", () => NpcPanel.#status.call(this, null, s)));
    content.querySelectorAll("input[data-opt]").forEach(i => i.addEventListener("change", () => {
      const v = Number(i.value); if (!Number.isFinite(v)) return;
      game.settings.set(ID, i.dataset.opt, Math.max(Number(i.min), Math.min(Number(i.max), v))).catch(err => report("Панель NPC", err));
    }));
    content.querySelectorAll('input[data-action="cat"]').forEach(i => i.addEventListener("change", () => NpcPanel.#cat.call(this, null, i)));
  }
  _onRender() { clearInterval(this._timer); this._timer = setInterval(() => { if (this.rendered && !this.element?.contains(document.activeElement)) this.render(); }, 3000); }
  _onClose() { clearInterval(this._timer); }

  static async #pause() { await game.settings.set(ID, "aiPaused", !game.settings.get(ID, "aiPaused")); this.render(); }
  static async #life() {
    const on = game.settings.get(ID, "life");
    if (on && !await foundry.applications.api.DialogV2.confirm({ window: { title: "Выключить ИИ?" }, content: "<p>Все NPC и звери замрут на месте до включения. Ничего не удаляется.</p>" })) return;
    await game.settings.set(ID, "life", !on); this.render();
  }
  static async #restart() {
    if (!await foundry.applications.api.DialogV2.confirm({ window: { title: "Перезапустить ИИ?" }, content: "<p>Сбросится только текущая память ИИ (пути и цели). NPC, их дома, работа и распорядок сохранятся.</p>" })) return;
    restartAI(); ui.notifications.info("ProcWorld: система ИИ перезапущена."); this.render();
  }
  static #one(event, target) { restartAI(target.dataset.id); this.render(); }
  static async #toggle(event, target) {
    const t = canvas.scene?.tokens.get(target.dataset.id); if (!t) return;
    await t.setFlag(ID, "aiOff", !t.getFlag(ID, "aiOff")); this.render();
  }
  static async #cat(event, target) { await game.settings.set(ID, target.dataset.key, !!target.checked); }
  static #clear() { clearErrors(); this.render(); }
  static async #status(event, target) {
    const all = foundry.utils.deepClone(game.settings.get(ID, "heroStatus") ?? {});
    all[target.dataset.id] = target.value;
    try { await game.settings.set(ID, "heroStatus", all); } catch (err) { report("Панель NPC", err); }
  }
  static #pan(event, target) {
    const t = canvas.scene?.tokens.get(target.dataset.id);
    if (t?.object) { canvas.animatePan({ x: t.object.center.x, y: t.object.center.y }); t.object.control({ releaseOthers: true }); }
  }
}

let app = null;
export function openPanel() {
  if (!game.user.isGM) return ui.notifications.warn("Панель NPC доступна только мастеру.");
  app ??= new NpcPanel();
  app.render(true);
}
