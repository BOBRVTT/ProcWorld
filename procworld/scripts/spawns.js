// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Где стоят жители: у своих домов, кучками на рынке и работают на полях. Без Foundry.
// Точки добавляются в конец m.npc, поэтому номера уже существующих жителей не меняются.
import { T } from "./gen.js";
import { seeded } from "./rng.js";

const OPEN = new Set([T.road, T.plaza, T.grass, T.dirt, T.garden, T.meadow, T.snow, T.sand, T.feygrass]);
const TILLED = new Set([T.field, T.crop]);
const PUBLIC = new Set(["tavern", "temple", "keep", "barracks", "forge", "mill"]);

// На сколько клеток от своей точки житель отходит, пока бродит (см. ai.js)
export const LEASH = { home: 5, market: 5, field: 6 };

export function crowd(m, seed) {
  const rand = seeded(m.N, 91, seed + 6100), used = new Set();
  const city = m.kind === "city";
  const add = (spot, p, hint) => { m.npc.push({ role: "folk", x: p[0], y: p[1], spot, hint }); used.add(p.join()); };
  // случайная свободная клетка нужного вида рядом с точкой
  const find = (cx, cy, r, ok) => {
    for (let n = 0; n < 40; n++) {
      const x = Math.round(cx + (rand() * 2 - 1) * r), y = Math.round(cy + (rand() * 2 - 1) * r);
      if (m.inb(x, y) && ok.has(m.at(x, y)) && !used.has(`${x},${y}`)) return [x, y];
    }
    return null;
  };

  // У домов: у двери или во дворе (в общественных зданиях хозяева уже стоят внутри)
  for (const b of m.blds ?? []) {
    if (!b.out || PUBLIC.has(b.role) || rand() > 0.5) continue;
    const p = find(b.out[0], b.out[1], 3, OPEN);
    if (p) add("home", p);
  }

  // На рынке (в деревне — у колодца): две-четыре компании по 2–3 человека
  const c = m.places?.market ?? m.places?.well;
  if (c) {
    const groups = city ? 4 : 2, r = city ? 12 : 6;
    for (let g = 0; g < groups; g++) {
      const mid = find(c[0], c[1], r, OPEN);
      if (!mid) continue;
      add("market", mid, rand() < 0.4 ? "merchant" : undefined);
      for (let k = 1 + (rand() * 2 | 0); k > 0; k--) {
        const p = find(mid[0], mid[1], 2, OPEN);
        if (p) add("market", p, rand() < 0.2 ? "merchant" : undefined);
      }
    }
  }

  // На полях: один-два работника на участок, прямо на грядках
  for (const f of m.plots ?? []) {
    for (let k = 1 + (rand() < 0.5 ? 1 : 0); k > 0; k--) {
      const p = find(f.x + f.w / 2, f.y + f.h / 2, Math.max(2, Math.min(f.w, f.h) / 2 - 2), TILLED);
      if (p) add("field", p, rand() < 0.6 ? "farmer" : "plowman");
    }
  }
}
