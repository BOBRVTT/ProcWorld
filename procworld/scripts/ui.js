// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Окна настроек: одно окно генерации мира с вкладками, отдельные окна ИИ для каждой категории существ и окно подземелий.
// Общий стиль (styles/procworld.css), сохранение между перезапусками (настройки мира Foundry), сброс вкладки и подтверждение опасных изменений.
import { ID, esc, report } from "./core.js";
import { WINDOWS, settingsOf } from "./settings.js";
import { tr } from "./i18n.js";

const extras = new Map(); // окно -> { html(app), bind(app, root) } — дополнительные блоки (список подземелий и т. п.)
export const addExtra = (win, ext) => extras.set(win, ext);

function field(s) {
  const full = `${ID}.${s.key}`, cfg = game.settings.settings.get(full);
  const value = game.settings.get(ID, s.key), name = esc(cfg.name), hint = cfg.hint ? `<p class="hint">${esc(cfg.hint)}</p>` : "";
  let input;
  if (cfg.type === Boolean) input = `<input type="checkbox" name="${s.key}" ${value ? "checked" : ""}>`;
  else if (cfg.choices) input = `<select name="${s.key}">${Object.entries(cfg.choices).map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(value) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  else if (cfg.range) input = `<div class="pw-range"><input type="range" name="${s.key}" min="${cfg.range.min}" max="${cfg.range.max}" step="${cfg.range.step}" value="${value}"><output>${value}</output></div>`;
  else if (cfg.type === Number) input = `<input type="number" name="${s.key}" value="${value}">`;
  else input = `<input type="text" name="${s.key}" value="${esc(value)}">`;
  return `<div class="form-group pw-field ${cfg.type === Boolean ? "pw-bool" : ""}"><label>${name}</label><div class="form-fields">${input}</div>${hint}</div>`;
}

const coerce = (cfg, el) => {
  if (cfg.type === Boolean) return el.checked;
  if (cfg.type === Number) { const n = Number(el.value); return Number.isFinite(n) ? n : cfg.default; }
  return el.value;
};

export class SectionsApp extends foundry.applications.api.ApplicationV2 {
  static DEFAULT_OPTIONS = {
    tag: "form", classes: ["procworld", "pw-app"], window: { resizable: true }, position: { width: 640, height: 640 },
    form: { handler: SectionsApp.#save, closeOnSubmit: false, submitOnChange: false },
    actions: { pwTab: SectionsApp.#tab, reset: SectionsApp.#reset }
  };
  constructor(win, options = {}) {
    const meta = WINDOWS[win];
    super(foundry.utils.mergeObject({ id: `procworld-${win}`, window: { title: meta.title, icon: meta.icon } }, options));
    this.win = win; this.meta = meta; this.pwActive = Object.keys(meta.tabs)[0];
  }
  async _renderHTML() {
    const tabs = Object.entries(this.meta.tabs);
    const nav = tabs.length > 1 ? `<nav class="pw-tabs">${tabs.map(([k, t]) => `<button type="button" data-action="pwTab" data-pw-tab="${k}" class="${k === this.pwActive ? "active" : ""}"><i class="${t.icon}"></i> ${esc(t.label)}</button>`).join("")}</nav>` : "";
    const body = tabs.map(([k]) => `<section class="pw-tab ${k === this.pwActive ? "active" : ""}" data-pw-tab="${k}">${settingsOf(this.win, k).map(field).join("")}</section>`).join("");
    const extra = extras.get(this.win)?.html?.(this) ?? "";
    return `<div class="pw-layout">${nav}<div class="pw-body">${body}${extra}</div></div>
      <footer class="pw-footer">
        <button type="button" data-action="reset"><i class="fa-solid fa-rotate-left"></i> Сбросить вкладку</button>
        <button type="submit"><i class="fa-solid fa-floppy-disk"></i> Сохранить</button>
      </footer>`;
  }
  _replaceHTML(result, content) {
    content.innerHTML = result;
    // запасной обработчик: вкладки переключаются, даже если действие не дошло
    for (const b of content.querySelectorAll(".pw-tabs button")) b.addEventListener("click", ev => { ev.preventDefault(); ev.stopPropagation(); this.showTab(b.dataset.pwTab); });
    for (const r of content.querySelectorAll(".pw-range")) { const i = r.querySelector("input"), o = r.querySelector("output"); i.addEventListener("input", () => { o.textContent = i.value; }); }
    try { extras.get(this.win)?.bind?.(this, content); } catch (err) { report("Интерфейс", err); }
  }
  static #tab(event, target) { event?.preventDefault?.(); this.showTab(target.dataset.pwTab); }
  // Переключение вкладки: свои имена (pwTab, data-pw-tab), чтобы не пересекаться со встроенными вкладками ApplicationV2
  showTab(key) {
    if (!key) return;
    this.pwActive = key;
    for (const el of this.element.querySelectorAll(".pw-tabs button")) el.classList.toggle("active", el.dataset.pwTab === key);
    for (const el of this.element.querySelectorAll(".pw-tab")) el.classList.toggle("active", el.dataset.pwTab === key);
  }
  static async #save(event, form) {
    const changes = [];
    for (const s of settingsOf(this.win)) {
      const el = form.elements[s.key];
      if (!el) continue;
      const cfg = game.settings.settings.get(`${ID}.${s.key}`), value = coerce(cfg, el), old = game.settings.get(ID, s.key);
      if (String(value) !== String(old)) changes.push({ s, value, old });
    }
    // опасные изменения — только после подтверждения
    for (const c of changes.filter(c => c.s.cfg.danger && !(c.s.key === "seed" && !c.old))) {
      const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: "ProcWorld: подтвердите изменение" }, rejectClose: false,
        content: `<p><strong>${esc(c.s.cfg.name)}</strong>: ${esc(String(c.old))} → ${esc(String(c.value))}</p><p>${esc(c.s.cfg.danger)}</p>` });
      if (!ok) changes.splice(changes.indexOf(c), 1);
    }
    for (const c of changes) {
      try { await game.settings.set(ID, c.s.key, c.value); } catch (err) { report("Настройки", err); }
    }
    ui.notifications.info(changes.length ? `ProcWorld: сохранено настроек — ${changes.length}.` : "ProcWorld: изменений нет.");
    this.render();
  }
  static async #reset() {
    const tab = this.meta.tabs[this.pwActive], list = settingsOf(this.win, this.pwActive);
    const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: "ProcWorld: сброс" }, rejectClose: false,
      content: `<p>Вернуть значения по умолчанию на вкладке «${esc(tab.label)}» (${list.length})?</p><p class="hint">Уже созданные карты и существа не изменятся.</p>` });
    if (!ok) return;
    for (const s of list) {
      if (s.key === "seed") continue; // зерно мира сбросом не трогаем
      try { await game.settings.set(ID, s.key, s.cfg.default); } catch (err) { report("Настройки", err); }
    }
    this.render();
  }
}

const open = new Map();
export function openWindow(win) {
  if (!game.user.isGM) return ui.notifications.warn("ProcWorld: настройки доступны только мастеру.");
  let app = open.get(win);
  if (!app || app.state === foundry.applications.api.ApplicationV2.RENDER_STATES?.CLOSED) open.set(win, app = new SectionsApp(win));
  app.render({ force: true });
  return app;
}

// Кнопки в стандартном окне настроек: каждое окно открывается своей кнопкой
export function registerMenus() {
  const menu = (key, win, name, label, hint) => {
    class Opener extends foundry.applications.api.ApplicationV2 {
      constructor(...a) { super(...a); }
      render() { openWindow(win); return this; }
    }
    game.settings.registerMenu(ID, key, { name: tr(name), label: tr(label), hint: tr(hint), icon: WINDOWS[win].icon, type: Opener, restricted: true });
  };
  menu("menuWorld", "world", "Генерация мира", "Открыть", "Мир, биомы, поселения, торговля, структуры, путешествия, население, скрытность и отображение.");
  menu("menuDungeons", "dungeons", "Подземелья", "Открыть", "Этажи, сложность, наполнение и стиль подземелий, отдельные настройки каждого подземелья.");
  menu("menuAiPeople", "aiPeople", "ИИ: люди и гуманоиды", "Открыть", "Распорядок дня жителей, реакция на героев.");
  menu("menuAiMonsters", "aiMonsters", "ИИ: монстры и нежить", "Открыть", "Погоня, патрули, нападение.");
  menu("menuAiAnimals", "aiAnimals", "ИИ: обычные животные", "Открыть", "Выпас, бегство.");
  menu("menuAiPredators", "aiPredators", "ИИ: опасные животные", "Открыть", "Стаи, погоня, отступление раненых.");
}
