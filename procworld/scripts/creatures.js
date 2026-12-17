// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Существа по местам (0.43): мастер сам задаёт, кто водится в каждом биоме и в каждом стиле подземелий,
// отдельно для каждого уровня опасности. Записи — имена существ из подключённых библиотек, ссылки (UUID)
// или целые типы («тип: beast»). Пустые списки — как раньше: модуль подбирает существ сам.
import { ID, esc, report } from "./core.js";
import { STYLES } from "./dungeon.js";
import { tr } from "./i18n.js";

export const WILD = {
  plains: "Равнины", forest: "Леса", conifer: "Хвойные леса", jungle: "Джунгли", desert: "Пустыня", beach: "Побережье",
  mountain: "Горы", volcano: "Вулканы", volcanic: "Вулканические земли", snow: "Снега", swamp: "Болота", mire: "Кровавые топи",
  scorched: "Выжженные земли", river: "Речные долины", fey: "Леса фей", water: "Вода и озёра", mistisle: "Туманные острова", lavaisle: "Вулканические острова"
};
// Уровни опасности — до 0.46 по потолку CR (старые записи читаются как запасной вариант)
export const TIERS = [
  { key: "t1", label: "Безопасно", hint: "потолок CR до 1", max: 1 },
  { key: "t2", label: "Опасно", hint: "потолок CR 2–4", max: 4 },
  { key: "t3", label: "Очень опасно", hint: "потолок CR 5–10", max: 10 },
  { key: "t4", label: "Смертельно", hint: "потолок CR выше 10", max: Infinity }
];
// 0.46: десять окон по уровню опасности мира (1–2, 3–4 … 19–20): чем сильнее отряд, тем опаснее существа
export const BANDS = Array.from({ length: 10 }, (_, i) => ({ key: `L${i * 2 + 1}`, label: `${i * 2 + 1}–${i * 2 + 2} уровень` }));
export const bandOf = level => Math.max(0, Math.min(9, Math.floor((Math.max(1, Math.round(level)) - 1) / 2)));
const ROLES = {
  wild: { harmless: "Безобидные существа (убегают от героев)", neutral: "Нейтральные (не нападают первыми)", dangerous: "Опасные (хищники, нападают)", monsters: "Монстры (бродят по карте)" },
  dun: { dangerous: "Опасные (обычные обитатели)", monsters: "Монстры" },
  town: {
    folk: "Жители и крестьяне", merchant: "Торговцы", craft: "Мастера (кузнец, трактирщик, мельник…)", guard: "Стражники",
    priest: "Жрецы", noble: "Знать", elder: "Староста", ruler: "Правитель (король, лорд, бургомистр)"
  }
};
export const TOWNS = { village: "Деревни", city: "Города", mega: "Мегаполисы" };
export const townKey = (kind, mega) => `town:${mega ? "mega" : kind === "city" ? "city" : "village"}`;
// должность жителя → поле в окне
const JOB_ROLE = { merchant: "merchant", smith: "craft", tavern: "craft", cook: "craft", miller: "craft", healer: "craft", guard: "guard", priest: "priest", volkhv: "priest",
  noble: "noble", elder: "elder", ruler: "ruler" };
export const townRole = (job, tpl) => JOB_ROLE[job] ?? (tpl === "guard" ? "guard" : tpl === "priest" ? "priest" : tpl === "noble" ? "noble" : "folk");
// Старые карты без биома нового вида
const OLD = { lake: "water", wetland: "swamp", dead: "plains" };
export const wildKey = model => {
  const b = WILD[model.biome5] ? model.biome5 : OLD[model.biome] ?? model.biome;
  return `wild:${WILD[b] ? b : "plains"}`;
};
export const dunKey = style => `dun:${style}`;
const placeName = k => { const [g, n] = k.split(":"); return (g === "wild" ? WILD[n] : g === "town" ? TOWNS[n] : STYLES[n]?.name) ?? k; };

const store = () => game.settings.get(ID, "creatures") ?? {};
const lines = text => String(text ?? "").split(/\r?\n|;/).map(s => s.trim()).filter(Boolean);
const warned = new Set(), byNames = new WeakMap();
function names(all) {
  let m = byNames.get(all);
  if (!m) { m = new Map(); for (const e of all) { const n = e.name.toLowerCase(); if (!m.has(n)) m.set(n, []); m.get(n).push(e); } byNames.set(all, m); }
  return m;
}
const tierIndex = max => TIERS.findIndex(t => max <= t.max);

// Существа из строк мастера (имя, UUID или «тип: x»)
function resolve(entries, all, crMax) {
  const out = new Map(), byName = names(all);
  for (const line of entries) {
    const type = /^(?:тип|type)\s*:\s*(\S+)/i.exec(line);
    if (type) { for (const e of all) if (e.kind === type[1].toLowerCase() && e.cr <= Math.max(crMax, 0.125)) out.set(`${e.pack}.${e.id}`, e); continue; }
    const uuid = /Compendium\.(.+)\.Actor\.([A-Za-z0-9]+)$/.exec(line) ?? /Compendium\.(.+)\.([A-Za-z0-9]{16})$/.exec(line);
    if (uuid) { const e = all.find(x => x.pack === uuid[1] && x.id === uuid[2]); if (e) out.set(`${e.pack}.${e.id}`, e); continue; }
    for (const e of byName.get(line.toLowerCase()) ?? []) out.set(`${e.pack}.${e.id}`, e);
  }
  return [...out.values()];
}
const nearest = (filled, i) => { for (let d = 0; d < filled.length; d++) for (const k of [i - d, i + d]) if (k >= 0 && k < filled.length && filled[k].length) return filled[k]; return null; };
// Список кандидатов из записей мастера или null (записей нет — модуль выбирает сам).
// level — уровень опасности мира (1–20): берётся окно «1–2 уровень» … «19–20 уровень», пустое — ближайшее заполненное (сначала слабее).
// crMax — потолок CR для записей «тип: x». Для жителей поселений окон нет (один список на должность).
export function customPool(place, role, level, all, crMax = Infinity) {
  const cfg = store()[place] ?? {};
  let entries = null;
  if (place.startsWith("town:")) entries = lines(cfg[role]?.all).length ? lines(cfg[role].all) : null;
  else {
    const filled = BANDS.map(b => lines(cfg[role]?.[b.key]));
    if (filled.some(l => l.length)) entries = nearest(filled, bandOf(level));
    else { // записи до 0.46: «звери» и «чудовища» по четырём уровням CR
      const old = cfg[role === "monsters" ? "monsters" : "beasts"];
      const f = old ? TIERS.map(t => lines(old[t.key])) : [];
      if (f.some(l => l.length)) { entries = nearest(f, Math.max(0, TIERS.findIndex(t => Math.min(crMax, level * 0.75) <= t.max))); var legacy = true; }
    }
  }
  if (!entries) return null;
  const list = resolve(entries, all, crMax);
  if (!list.length) { // ни одно имя не нашлось в подключённых библиотеках — пусть модуль подберёт сам
    const k = `${place}.${role}`;
    if (!warned.has(k)) { warned.add(k); ui.notifications?.warn(`ProcWorld: в списке «${placeName(place)}» нет ни одного существа из подключённых библиотек — модуль выбирает сам.`); }
    return null;
  }
  if (legacy) list.legacy = true;
  list.custom = true; // для зверей не применять подбор по биому — мастер уже решил
  return list;
}

// ---------------------------------------------------------------- Окно настройки
export function registerCreaturesMenu() {
  game.settings.register(ID, "creatures", { scope: "world", config: false, type: Object, default: {} });
  const { ApplicationV2 } = foundry.applications.api;
  class CreaturesConfig extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "procworld-creatures", tag: "form", classes: ["procworld", "pw-app"], window: { title: "ProcWorld: существа по местам", icon: "fa-solid fa-dragon", resizable: true },
      position: { width: 760, height: 720 }, form: { handler: CreaturesConfig.#save, closeOnSubmit: false },
      actions: { clearPlace: CreaturesConfig.#clear }
    };
    constructor(...a) { super(...a); this.place = "wild:forest"; this.draft = foundry.utils.deepClone(store()); }
    async _renderHTML() {
      const opt = (k, l) => `<option value="${k}" ${k === this.place ? "selected" : ""}>${esc(l)}${this.used(k) ? " ●" : ""}</option>`;
      const select = `<select name="pwPlace"><optgroup label="Глушь (биом гекса)">${Object.entries(WILD).map(([k, l]) => opt(`wild:${k}`, l)).join("")}</optgroup>
        <optgroup label="Подземелья (стиль)">${Object.entries(STYLES).map(([k, s]) => opt(`dun:${k}`, s.name)).join("")}</optgroup>
        <optgroup label="Жители поселений">${Object.entries(TOWNS).map(([k, l]) => opt(`town:${k}`, l)).join("")}</optgroup></select>`;
      const kind = this.place.split(":")[0], roles = ROLES[kind], cur = this.draft[this.place] ?? {};
      const grid = kind === "town"
        ? `<div class="pw-tiers">${Object.entries(roles).map(([role, title]) => `<label class="pw-tier"><span><strong>${esc(title)}</strong></span>
            <textarea name="${role}.all" rows="3" placeholder="пусто — подбирает модуль">${esc(cur[role]?.all ?? "")}</textarea></label>`).join("")}</div>`
        : Object.entries(roles).map(([role, title]) => `<details class="pw-role" ${this.open?.has(role) ? "open" : ""} data-role="${role}"><summary><strong>${esc(title)}</strong>${BANDS.some(b => lines(cur[role]?.[b.key]).length) ? " ●" : ""}</summary>
          <div class="pw-tiers">${BANDS.map(b => `<label class="pw-tier"><span><strong>${esc(b.label)}</strong></span>
            <textarea name="${role}.${b.key}" rows="3" placeholder="пусто — ближайший заполненный уровень или модуль">${esc(cur[role]?.[b.key] ?? "")}</textarea></label>`).join("")}</div></details>`).join("");
      return `<div class="pw-body">
        <p class="hint">Уровень берётся из «Опасности мира» (или среднего уровня отряда): поднимаете его — появляются существа из окна посильнее.
          Для жителей поселений — кто будет торговцем, стражником, старостой и т. д. (шаблон существа из библиотеки, имя и внешность жителю даёт модуль).</p>
        <p class="hint">Кто появляется на <strong>новых</strong> картах. Одна запись в строке: имя существа из подключённой библиотеки (как в компендиуме),
          ссылка UUID или целый тип: <code>тип: beast</code>, <code>тип: humanoid</code>, <code>тип: undead</code>… Существо можно перетащить из компендиума прямо в поле.
          Если у места заполнен хотя бы один уровень, модуль берёт существ только из этих списков (пустой уровень — ближайший заполненный). Пустые списки — модуль выбирает сам, как раньше.
          Уже появившиеся существа не меняются.</p>
        <div class="form-group"><label>Место</label><div class="form-fields">${select}</div></div>
        ${grid}</div>
        <footer class="pw-footer">
          <button type="button" data-action="clearPlace"><i class="fa-solid fa-eraser"></i> Очистить место</button>
          <button type="submit"><i class="fa-solid fa-floppy-disk"></i> Сохранить</button></footer>`;
    }
    used(k) { return Object.values(this.draft[k] ?? {}).some(r => Object.values(r ?? {}).some(v => lines(v).length)); }
    keep(root = this.element) { // запоминаем то, что введено, до переключения места
      const cur = {};
      for (const ta of root.querySelectorAll("textarea")) { const [role, t] = ta.name.split("."); (cur[role] ??= {})[t] = ta.value; }
      this.draft[this.place] = cur;
    }
    _replaceHTML(result, content) {
      content.innerHTML = result;
      content.querySelector("select[name=pwPlace]")?.addEventListener("change", ev => { this.keep(content); this.place = ev.target.value; this.render(); });
      for (const d of content.querySelectorAll("details.pw-role")) d.addEventListener("toggle", () => { (this.open ??= new Set())[d.open ? "add" : "delete"](d.dataset.role); });
      for (const ta of content.querySelectorAll("textarea")) {
        ta.addEventListener("dragover", ev => ev.preventDefault());
        ta.addEventListener("drop", async ev => {
          ev.preventDefault();
          try {
            const data = JSON.parse(ev.dataTransfer.getData("text/plain") || "{}");
            const doc = data.uuid ? await fromUuid(data.uuid) : null;
            if (!doc || doc.documentName !== "Actor") return ui.notifications.warn("ProcWorld: перетащите существо (актёра) из компендиума.");
            const line = doc.pack ? doc.name : doc.name;
            if (!doc.pack) ui.notifications.info("ProcWorld: существо из мира добавлено по имени — оно должно быть и в подключённой библиотеке.");
            ta.value = (ta.value.trim() ? ta.value.trim() + "\n" : "") + line;
          } catch (err) { report("Существа", err, { quiet: true }); }
        });
      }
    }
    static async #save(event, form) {
      this.keep(form);
      const clean = {};
      for (const [k, roles] of Object.entries(this.draft)) for (const [role, tiers] of Object.entries(roles ?? {})) for (const [t, v] of Object.entries(tiers ?? {}))
        if (lines(v).length) ((clean[k] ??= {})[role] ??= {})[t] = lines(v).join("\n");
      await game.settings.set(ID, "creatures", clean);
      this.draft = foundry.utils.deepClone(clean);
      ui.notifications.info(`ProcWorld: списки существ сохранены (мест: ${Object.keys(clean).length}).`);
      this.render();
    }
    static #clear() { this.draft[this.place] = {}; this.render(); }
  }
  game.settings.registerMenu(ID, "creaturesMenu", {
    name: tr("Существа по местам"), label: tr("Настроить"), icon: "fa-solid fa-dragon",
    hint: tr("Кто водится в каждом биоме и стиле подземелий (безобидные, нейтральные, опасные, монстры) для каждого уровня опасности мира, и кто живёт в деревнях, городах и мегаполисах."),
    type: CreaturesConfig, restricted: true
  });
}
