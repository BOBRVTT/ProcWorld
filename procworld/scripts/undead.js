// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Появление нежити (Foundry): подбор по силе отряда и теме места, владыка, очищение
import { spawnSlots, worldLevel, mutate, chronicle, readHex } from "./life.js";
import { THEMES } from "./dead.js";
import { AMOUNT, DANGER, scaleSlots } from "./population.js";

const ID = "procworld";
let warned = false;

function poolFor(tier, theme, all) {
  const lv = worldLevel();
  const cap = { minion: Math.max(0.25, lv / 4), elite: Math.max(1, lv / 2), lord: Math.max(2, lv + 2) }[tier] * DANGER[game.settings.get(ID, "danger")];
  const undead = all.filter(e => e.kind === "undead");
  if (!undead.length) return [];
  let list = undead.filter(e => e.cr <= cap);
  if (!list.length) list = [undead.reduce((a, b) => a.cr <= b.cr ? a : b)];
  const themed = theme ? list.filter(e => THEMES[theme].re.test(e.name)) : [];
  if (tier === "lord") { // самый сильный из подходящих по теме, но не слабее половины доступного потолка
    const top = Math.max(...list.map(e => e.cr)), own = themed.filter(e => e.cr >= top / 2);
    const from = own.length ? own : list, best = Math.max(...from.map(e => e.cr));
    return from.filter(e => e.cr === best);
  }
  return themed.length ? themed : list;
}

export async function spawnUndead(scene, model, key, seed, lore = null) {
  if (!model.undead?.length) return;
  const size = scene.grid.size;
  const slots = scaleSlots(model, model.undead, AMOUNT[game.settings.get(ID, "undeadAmount")], seed).map(u => ({ slot: u.slot, x: u.x * size, y: u.y * size, tier: u.tier, undead: true,
    person: u.tier === "lord" ? lore?.lord : undefined }));
  let empty = false;
  await spawnSlots(scene, key, slots, { seed, disposition: -1,
    poolFor: (slot, all) => { const list = poolFor(slot.tier, lore?.theme, all); empty ||= !list.length; return list; } });
  if (empty && !warned) { warned = true; ui.notifications.warn("ProcWorld: в компендиумах нет существ типа «нежить» — мёртвые не появятся."); }
}

export async function onLordDeath(scene, key, name) {
  if (!scene || readHex(key).cleansed) return;
  const yes = await foundry.applications.api.DialogV2.confirm({
    window: { title: "ProcWorld: владыка повержен" }, rejectClose: false,
    content: `<p><strong>${name}</strong> повержен. Упокоить всю оставшуюся здесь нежить?</p>`
  });
  if (!yes) return;
  const rest = scene.tokens.filter(t => t.getFlag(ID, "undead") && t.getFlag(ID, "key") === key && t.getFlag(ID, "slot") !== "lord");
  await mutate(key, st => { // помечаем заранее, чтобы каждое удаление не попало в хронику отдельно
    st.cleansed = true;
    for (const t of rest) st.dead[t.getFlag(ID, "slot")] ??= { name: t.name, how: "Упокоен", t: Date.now() };
  });
  if (rest.length) await scene.deleteEmbeddedDocuments("Token", rest.map(t => t.id));
  await chronicle(key, `Место очищено: ${name} повержен, мёртвые обрели покой.`);
}
