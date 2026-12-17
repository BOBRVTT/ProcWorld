// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Появление волшебных существ (Foundry). Берутся из компендиумов: тип fey и знакомые чудесные твари.
import { spawnSlots, partyLevel, worldLevel } from "./life.js";
import { AMOUNT, scaleSlots } from "./population.js";

const NAMES = {
  small: /sprite|pixie|пикси|спрайт|феечк|фея|satyr|сатир|dryad|дриада|awakened shrub|пробужд[её]нный куст/i,
  beast: /blink dog|мерцающ|pseudodragon|псевдодракон|faerie dragon|фейск|сказочный дракон|awakened|пробужд[её]нн|elk|giant owl|гигантская сова|pegasus|пегас/i,
  trickster: /hag|карга|redcap|красн\w* колпак|quickling|meenlock|boggle|twig blight|vine blight|needle blight/i,
  guardian: /unicorn|единорог|treant|энт|древень/i
};
let warned = false;

function poolFor(tier, all) {
  const lv = tier === "trickster" ? worldLevel() : partyLevel(); // пакостники опасны и растут с миром, остальные нейтральны
  const cap = { small: Math.max(1, lv / 2), beast: Math.max(1, lv / 2 + 1), trickster: Math.max(1, lv / 2 + 1), guardian: Math.max(9, lv + 3) }[tier];
  const fit = all.filter(e => e.cr <= cap);
  const named = fit.filter(e => NAMES[tier].test(e.name) && e.kind !== "undead");
  // хранителя и пакостника не подменяем кем попало
  return named.length || tier === "guardian" || tier === "trickster" ? named : fit.filter(e => e.kind === "fey");
}

export async function spawnMagic(scene, model, key, seed) {
  if (!model.magic?.length) return;
  const size = scene.grid.size;
  const slots = scaleSlots(model, model.magic, AMOUNT[game.settings.get("procworld", "magicAmount")], seed).map(s => ({ slot: s.slot, x: s.x * size, y: s.y * size, tier: s.tier, roam: true,
    disposition: s.tier === "trickster" ? -1 : s.tier === "guardian" ? 1 : 0 }));
  let found = false;
  await spawnSlots(scene, key, slots, { seed, poolFor: (slot, all) => { const l = poolFor(slot.tier, all); found ||= l.length > 0; return l; } });
  if (!found && !warned) { warned = true; ui.notifications.warn("ProcWorld: в компендиумах не нашлось волшебных существ для леса фей."); }
}
