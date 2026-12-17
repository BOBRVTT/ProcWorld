// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Статус героев в поселениях (только мастер): от него зависит, как к ним относятся жители и стража.
const ID = "procworld";
export const STATUS = [
  { key: "hero", name: "Герой", level: 0, info: "Жители дружелюбны, стража и город не трогают." },
  { key: "neutral", name: "Обычный", level: 1, info: "Жители нейтральны." },
  { key: "criminal", name: "Преступник", level: 2, info: "Жители нейтральны, стража враждебна и нападает, если заметит." },
  { key: "wanted", name: "В розыске", level: 3, info: "Стража активно ищет героя по поселению и нападает, если заметит." },
  { key: "enemy", name: "Враг города", level: 4, info: "Весь город (стража, жители, знать) ищет героя и нападает." }
];
const LEVEL = Object.fromEntries(STATUS.map(s => [s.key, s.level]));
export const levelOf = (actorId, all = game.settings.get(ID, "heroStatus")) => LEVEL[all?.[actorId]] ?? 1;

// Окно мастера: статус каждого героя игроков
export function registerStatusMenu() {
  const { ApplicationV2 } = foundry.applications.api;
  class StatusConfig extends ApplicationV2 {
    static DEFAULT_OPTIONS = { id: "procworld-status", tag: "form", window: { title: "ProcWorld: статус героев", icon: "fa-solid fa-scale-balanced", resizable: true },
      position: { width: 520, height: "auto" }, form: { handler: StatusConfig.#save, closeOnSubmit: true } };
    async _renderHTML() {
      const saved = game.settings.get(ID, "heroStatus") ?? {}, heroes = game.actors.filter(a => a.type === "character" && a.hasPlayerOwner);
      const select = (name, value) => `<select name="${name}">${STATUS.map(s => `<option value="${s.key}" ${s.key === value ? "selected" : ""}>${s.name}</option>`).join("")}</select>`;
      const rows = heroes.map(a => `<div class="form-group"><label>${foundry.utils.escapeHTML?.(a.name) ?? a.name}</label><div class="form-fields">${select(`h:${a.id}`, STATUS.find(s => s.level === levelOf(a.id, saved))?.key)}</div></div>`).join("")
        || "<p><em>Героев игроков не найдено.</em></p>";
      return `<p class="hint">Действует в городах и деревнях. Настроение жителей определяется самым плохим статусом в отряде; стража и город преследуют только тех, чей статус это позволяет.</p>
        <div class="form-group"><label><strong>Всем героям</strong></label><div class="form-fields">${select("all", "")}</div></div><hr>${rows}
        <ul class="hint">${STATUS.map(s => `<li><strong>${s.name}.</strong> ${s.info}</li>`).join("")}</ul>
        <footer class="form-footer"><button type="submit"><i class="fa-solid fa-floppy-disk"></i> Сохранить</button></footer>`;
    }
    _replaceHTML(result, content) { content.innerHTML = result; }
    _onRender() {
      const all = this.element.querySelector('select[name="all"]');
      all.insertAdjacentHTML("afterbegin", '<option value="" selected>(не менять)</option>');
      all.value = "";
      all.addEventListener("change", () => { if (all.value) this.element.querySelectorAll('select[name^="h:"]').forEach(s => { s.value = all.value; }); });
    }
    static async #save(event, form) {
      const out = {};
      for (const s of form.querySelectorAll('select[name^="h:"]')) out[s.name.slice(2)] = s.value;
      await game.settings.set(ID, "heroStatus", out);
    }
  }
  game.settings.registerMenu(ID, "status", { name: "Статус героев", label: "Назначить статусы", icon: "fa-solid fa-scale-balanced", type: StatusConfig, restricted: true,
    hint: "Герой, преступник, в розыске, враг города: от этого зависит, как к героям относятся жители и стража в поселениях." });
  game.settings.register(ID, "heroStatus", { scope: "world", config: false, type: Object, default: {} });
}
