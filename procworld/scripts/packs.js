// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Библиотеки (компендиумы), из которых берутся существа и предметы для сундуков.
// Пустой выбор = встроенные в игровую систему (dnd5e SRD, бестиарии и снаряжение Pathfinder...).
import { isBuiltinPack } from "./sys.js";
const ID = "procworld";
export const KINDS = {
  Actor: { key: "packsActors", title: "Существа", hint: "Откуда берутся звери, нежить, чудовища и жители (записи типа NPC)." },
  Item: { key: "packsItems", title: "Предметы для сундуков", hint: "Откуда берётся добыча (расходники, снаряжение, инструменты и ценности без редкости)." }
};
const builtin = type => game.packs.filter(p => p.documentName === type && isBuiltinPack(p)); // 0.49: встроенные в игровую систему (dnd5e, pf2e...)

// Выбранные мастером библиотеки.
// Пока выбор ни разу не сохраняли — встроенные в игровую систему, а при их отсутствии любые. После сохранения используется ТОЛЬКО отмеченное:
// если всё снято (в том числе SRD), существ и предметов из библиотек не будет, никаких скрытых запасных источников.
export const configured = type => !!game.settings.get(ID, `${KINDS[type].key}Set`);
export function selectedPacks(type) {
  const chosen = (game.settings.get(ID, KINDS[type].key) ?? []).map(id => game.packs.get(id)).filter(p => p?.documentName === type);
  if (configured(type)) return chosen;
  if (chosen.length) return chosen;
  const base = builtin(type);
  return base.length ? base : game.packs.filter(p => p.documentName === type);
}
// Проверка непосредственно перед созданием существа или предмета: разрешена ли библиотека сейчас
export function allowedPack(collection, type = "Actor") {
  return selectedPacks(type).some(p => p.collection === collection);
}
export const isSRD = p => isBuiltinPack(p);

const esc = s => foundry.utils.escapeHTML?.(String(s)) ?? String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const source = p => isBuiltinPack(p) ? `${p.metadata.packageName} (встроенная в систему)` : { world: "мир", module: "модуль", system: "система" }[p.metadata.packageType] + ": " + p.metadata.packageName;

// Окно выбора библиотек: сканирует все доступные компендиумы
export function registerPacksMenu(onSave) {
  const { ApplicationV2 } = foundry.applications.api;
  class PacksConfig extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "procworld-packs", tag: "form", window: { title: "ProcWorld: библиотеки", icon: "fa-solid fa-book", resizable: true },
      position: { width: 600, height: "auto" }, form: { handler: PacksConfig.#save, closeOnSubmit: true },
      actions: { reset: PacksConfig.#reset }
    };
    async _renderHTML() {
      const section = type => {
        const { key, title, hint } = KINDS[type], saved = game.settings.get(ID, key) ?? [];
        const rows = game.packs.filter(p => p.documentName === type)
          .sort((a, b) => isBuiltinPack(b) - isBuiltinPack(a) || a.metadata.label.localeCompare(b.metadata.label))
          .map(p => {
            const on = configured(type) || saved.length ? saved.includes(p.collection) : isBuiltinPack(p);
            return `<label style="display:flex;gap:8px;align-items:baseline;padding:2px 0"><input type="checkbox" name="${type}" value="${esc(p.collection)}" ${on ? "checked" : ""}>
              <span><strong>${esc(p.metadata.label)}</strong> <small>(${p.index.size}) · ${esc(source(p))}</small></span></label>`;
          }).join("") || "<p><em>Библиотек не найдено.</em></p>";
        return `<fieldset><legend>${title}</legend><p class="hint">${hint}</p><div style="max-height:26vh;overflow-y:auto">${rows}</div></fieldset>`;
      };
      const warn = type => configured(type) && !(game.settings.get(ID, KINDS[type].key) ?? []).length ? `<p class="notification warning">${KINDS[type].title}: ничего не выбрано — новые ${type === "Actor" ? "существа не будут появляться" : "предметы не будут добавляться"}.</p>` : "";
      return `<p class="hint">Можно выбрать одну библиотеку или несколько. Используется только отмеченное: если снять SRD, существа и предметы из SRD больше не появятся, в том числе на уже открытых картах при повторной генерации. Уже созданные существа остаются (их можно удалить вручную).</p>${warn("Actor")}${warn("Item")}
        ${section("Actor")}${section("Item")}
        <footer class="form-footer" style="display:flex;gap:8px;margin-top:8px">
          <button type="button" data-action="reset"><i class="fa-solid fa-rotate-left"></i> По умолчанию (SRD)</button>
          <button type="submit"><i class="fa-solid fa-floppy-disk"></i> Сохранить</button></footer>`;
    }
    _replaceHTML(result, content) { content.innerHTML = result; }
    static async #save(event, form) {
      for (const type of Object.keys(KINDS)) {
        const ids = [...form.querySelectorAll(`input[name="${type}"]:checked`)].map(i => i.value);
        await game.settings.set(ID, KINDS[type].key, ids);
        await game.settings.set(ID, `${KINDS[type].key}Set`, true);
      }
      onSave?.();
    }
    static async #reset() {
      for (const type of Object.keys(KINDS)) { await game.settings.set(ID, KINDS[type].key, []); await game.settings.set(ID, `${KINDS[type].key}Set`, false); }
      onSave?.();
      this.render();
    }
  }
  game.settings.registerMenu(ID, "packs", {
    name: "Библиотеки существ и предметов", label: "Выбрать библиотеки", icon: "fa-solid fa-book",
    hint: "Откуда брать существ и предметы для сундуков: по умолчанию встроенные в игровую систему (dnd5e SRD, бестиарии Pathfinder и т.п.), можно подключить свои и из модулей.",
    type: PacksConfig, restricted: true
  });
  for (const { key } of Object.values(KINDS)) {
    game.settings.register(ID, key, { scope: "world", config: false, type: Array, default: [], onChange: () => onSave?.() });
    game.settings.register(ID, `${key}Set`, { scope: "world", config: false, type: Boolean, default: false, onChange: () => onSave?.() });
  }
}
