// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Сколько существ появляется на новых картах (настройки). Без Foundry.
import { T } from "./gen.js";
import { seeded, hashStr } from "./rng.js";

export const AMOUNT = { none: 0, rare: 0.5, normal: 1, many: 2, huge: 3 };
export const DANGER = { easy: 0.5, normal: 1, hard: 1.5, deadly: 2 }; // во сколько раз выше потолок опасности (CR)
export const PREDATORS = { none: 0, few: 0.2, half: 0.5, most: 0.8, all: 1 }; // доля опасных групп; natural = как получится
const UNIQUE = new Set(["lord", "guardian"]); // владыка и хранитель всегда в одном экземпляре
const BLOCKED = new Set([T.water, T.river, T.wall, T.cwall, T.void, T.pit, T.fence, T.fire, T.soulfire]);

// Свободная клетка рядом с точкой
function beside(m, x, y, rand, used) {
  for (let n = 0; n < 40; n++) {
    const r = 1 + Math.floor(n / 10), px = x + Math.round((rand() * 2 - 1) * r), py = y + Math.round((rand() * 2 - 1) * r);
    if (m.inb(px, py) && !BLOCKED.has(m.at(px, py)) && !used.has(`${px},${py}`)) return [px, py];
  }
  return null;
}

// list: [{slot, x, y (в клетках), tier?}]. factor < 1 — часть мест пустует, > 1 — рядом добавляются ещё.
export function scaleSlots(m, list, factor, seed) {
  if (factor === 1) return list;
  if (factor <= 0) return [];
  const out = [], used = new Set(list.map(s => `${s.x},${s.y}`));
  for (const s of list) {
    const rand = seeded(hashStr(s.slot), s.x * 1000 + s.y, seed + 4400);
    if (UNIQUE.has(s.tier)) { out.push(s); continue; }
    if (factor < 1) { if (rand() < factor) out.push(s); continue; }
    out.push(s);
    const extra = Math.floor(factor - 1) + (rand() < (factor % 1) ? 1 : 0);
    for (let k = 1; k <= extra; k++) {
      const p = beside(m, s.x, s.y, rand, used);
      if (!p) break;
      used.add(p.join()); out.push({ ...s, slot: `${s.slot}+${k}`, x: p[0], y: p[1] });
    }
  }
  return out;
}

// Бродячие чудовища в глуши: случайные места не ближе 40 клеток от входа
export function monsterSlots(m, count, seed) {
  const rand = seeded(m.start[0], m.start[1], seed + 4500), out = [], used = new Set();
  for (let n = 0; n < count * 100 && out.length < count; n++) {
    const x = 2 + Math.floor(rand() * (m.N - 4)), y = 2 + Math.floor(rand() * (m.N - 4));
    if (BLOCKED.has(m.at(x, y)) || used.has(`${x},${y}`) || Math.hypot(x - m.start[0], y - m.start[1]) < 40) continue;
    used.add(`${x},${y}`); out.push({ slot: `w${out.length}`, x, y });
  }
  return out;
}
