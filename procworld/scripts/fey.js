// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Лес фей: волшебные места, чудеса в поселениях, где стоят существа, и тексты. Без Foundry.
import { T } from "./gen.js";
import { seeded, pick, between } from "./rng.js";

const SOFT = new Set([T.feygrass, T.feywood, T.grass, T.forest, T.meadow, T.garden, T.dirt]);
const ring = (m, cx, cy, r, count, t) => { for (let k = 0; k < count; k++) { const a = k / count * Math.PI * 2, x = Math.round(cx + Math.cos(a) * r), y = Math.round(cy + Math.sin(a) * r); if (SOFT.has(m.at(x, y))) m.put(x, y, t, true); } };
const disk = (m, cx, cy, r, t) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(i, j) <= r) m.put(cx + i, cy + j, t, true); };

const PLACES = {
  circle: (m, x, y) => { disk(m, x, y, 4, T.meadow); ring(m, x, y, 6, 12, T.giantcap); },
  pool: (m, x, y) => { disk(m, x, y, 7, T.meadow); disk(m, x, y, 4, T.water); ring(m, x, y, 6, 6, T.crystal); },
  crystals: (m, x, y, rand) => { for (let n = 0; n < 22; n++) { const i = between(rand, -7, 7), j = between(rand, -7, 7); if (SOFT.has(m.at(x + i, y + j))) m.put(x + i, y + j, n % 4 ? T.crystal : T.giantcap, true); } },
  stones: (m, x, y) => { disk(m, x, y, 3, T.meadow); ring(m, x, y, 5, 7, T.altar); ring(m, x, y, 8, 5, T.crystal); }
};

export function feyWilds(m, seed) {
  const rand = seeded(m.N, 61, seed + 7800), N = m.N;
  m.wild ??= [];
  for (let n = 0, made = 0, target = between(rand, 4, 6); n < 300 && made < target; n++) {
    const x = between(rand, 50, N - 70), y = between(rand, 50, N - 70), kind = pick(rand, Object.keys(PLACES));
    if (!m.canBuild(x, y, 18, 18, 1)) continue;
    PLACES[kind](m, x + 9, y + 9, rand);
    m.wild.push({ kind, x: x + 9, y: y + 9 }); made++;
  }
}

// В поселениях: грибы и кристаллы растут между домами
export function feyTouch(m, seed) {
  const rand = seeded(m.N, 62, seed + 7810), mid = m.N >> 1;
  for (let n = 0, made = 0; n < 4000 && made < 90; n++) {
    const x = mid + between(rand, -150, 150), y = mid + between(rand, -150, 150);
    if (!m.canBuild(x, y, 1, 1, 1)) continue;
    m.put(x, y, rand() < 0.6 ? T.giantcap : T.crystal, true); made++;
  }
}

// Где стоят волшебные существа: у чудесных мест, по лесу и (у поселений) на окраинах
export function feyFolk(m, seed, settled) {
  const rand = seeded(m.N, 63, seed + 7820), mid = m.N >> 1, out = [], used = new Set();
  const add = (cx, cy, r0, r1, tier, count) => {
    for (let n = 0, made = 0; n < 200 && made < count; n++) {
      const a = rand() * Math.PI * 2, d = r0 + rand() * (r1 - r0), x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d);
      if (x < 2 || y < 2 || x >= m.N - 2 || y >= m.N - 2 || !SOFT.has(m.at(x, y)) || used.has(`${x},${y}`)) continue;
      used.add(`${x},${y}`); out.push({ slot: `m${out.length}`, x, y, tier }); made++;
    }
  };
  if (settled) { const r = m.kind === "city" ? 170 : 110; add(mid, mid, r, r + 70, "small", 8); add(mid, mid, r, r + 70, "beast", 3); }
  else {
    for (const w of m.wild ?? []) add(w.x, w.y, 3, 14, "small", 3);
    add(mid, mid, 30, 220, "small", 6); add(mid, mid, 40, 220, "beast", 5); add(mid, mid, 80, 220, "trickster", 2);
    if (rand() < 0.5) add(mid, mid, 20, 120, "guardian", 1);
  }
  m.magic = out;
}

const WONDERS = [
  ["Поляна вечного полдня", "Солнце здесь не садится. Кто уснёт, проснётся отдохнувшим — но не помня вчерашнего дня."],
  ["Роща шепчущих крон", "Деревья повторяют сказанное чужими голосами и иногда отвечают на вопросы."],
  ["Грибные круги", "Шаг внутрь круга переносит в соседний круг. Не всегда в тот, что хотелось."],
  ["Зеркальные озёрца", "Отражение живёт с опозданием и порой предупреждает об опасности."],
  ["Сад поющих кристаллов", "Кристаллы звенят, когда рядом лгут."]
];
const BARGAINS = ["воспоминание о первом снеге", "имя, которым звала мать", "цвет глаз на один месяц", "песню, которую больше никто не услышит", "следующий сон"];

export function feyLore({ seed, col, row }) {
  const r = seeded(col, row, seed + 7777), [title, wonder] = pick(r, WONDERS);
  return { title,
    about: `<h2>${title}</h2><p>Лес фей: листва всех цветов, светлячки среди дня и тишина, в которой кто-то хихикает.</p>`,
    gm: `<h2>Для мастера</h2><p><strong>Чудо:</strong> ${wonder}</p><p><strong>Сделка:</strong> местный дух поможет в обмен на ${pick(r, BARGAINS)}.</p>
<p><strong>Обычаи:</strong> не благодарить вслух, не называть полное имя, не есть без приглашения.</p><hr><h3>Хроника событий</h3><div class="pw-log"></div>` };
}
