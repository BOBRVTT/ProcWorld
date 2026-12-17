// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Постоянные источники света: очаги, свечи, факелы, костры, фонари, горны, мёртвый огонь, кристаллы и грибы фей.
// Источники считаются из модели карты (без Foundry), а в сцену попадают обычными AmbientLight.
// Свет включается в сумерках (darkness.min), поэтому днём он не заметен, а когда мастер «включает ночь», огни разгораются сами.
import { T, D, decor, hash } from "./gen.js";
import { furnish } from "./furniture.js";
import { chestCell } from "./art.js";

export const LIGHTS_V = 1;    // версия набора света: если изменить, у старых карт он пересоздастся
const DUSK = 0.25;            // с какого уровня темноты (0..1) огни зажигаются
const MAX_LIGHTS = 450;       // потолок на карту: каждый свет считается с учётом стен, их сотни — тяжело

const FLAME = { type: "torch", speed: 3, intensity: 3 };
const CALM = { type: "torch", speed: 2, intensity: 2 };
const PULSE = { type: "pulse", speed: 2, intensity: 2 };

// радиусы в футах (клетка = 5 футов)
export const KIND = {
  hearth:   { color: "#ff9a3c", bright: 10, dim: 30, alpha: 0.45, animation: FLAME, gap: 0 },
  candle:   { color: "#ffd27a", bright: 5,  dim: 15, alpha: 0.35, animation: CALM,  gap: 4 },
  forge:    { color: "#ff6a22", bright: 15, dim: 40, alpha: 0.5,  animation: FLAME, gap: 0 },
  camp:     { color: "#ff9a3c", bright: 20, dim: 45, alpha: 0.5,  animation: FLAME, gap: 4 },
  lava:     { color: "#ff4a1c", bright: 10, dim: 30, alpha: 0.5,  animation: FLAME, gap: 5 },
  torch:    { color: "#ffa64a", bright: 20, dim: 40, alpha: 0.5,  animation: FLAME, gap: 8 },
  lantern:  { color: "#ffd27a", bright: 10, dim: 25, alpha: 0.4,  animation: CALM,  gap: 7 },
  soulfire: { color: "#5fe08a", bright: 15, dim: 35, alpha: 0.5,  animation: PULSE, gap: 3 },
  crystal:  { color: "#a9b8ff", bright: 5,  dim: 20, alpha: 0.4,  animation: PULSE, gap: 5 },
  glowcyan: { color: "#55f0e0", bright: 0,  dim: 15, alpha: 0.35, animation: PULSE, gap: 9 },
  glowviol: { color: "#d98cff", bright: 0,  dim: 15, alpha: 0.35, animation: PULSE, gap: 9 }
};
const ORDER = ["hearth", "forge", "candle", "camp", "lava", "soulfire", "torch", "lantern", "crystal", "glowcyan", "glowviol"]; // при обрезке по потолку важное остаётся

// потолок по видам: декоративный свет (грибы, фонари, свечи) не должен вытеснять важный и утяжелять карту
const CAP = { lava: 80, candle: 140, lantern: 70, crystal: 30, glowcyan: 40, glowviol: 40 };

const NOOP = { r() {}, c() {}, p() {} };
const PUBLIC = new Set(["tavern", "temple", "keep", "barracks", "forge"]);
const GRASSY = new Set([T.grass, T.garden, T.dirt]);

// Усредняет близкие клетки: одна точка на блок size×size
function bucket(map, key, x, y, kind) {
  const b = map.get(key) ?? map.set(key, { x: 0, y: 0, n: 0, kind }).get(key);
  b.x += x; b.y += y; b.n++;
}

// Список {x, y, kind}, координаты в клетках. ox, oy — смещение карты в мире (как в paintChunk).
export function lightSources(m, seed, ox = 0, oy = 0) {
  const N = m.N, out = [];
  const alive = !m.ruined && !m.dead; // в руинах и мёртвых городах очаги и свечи давно остыли

  // 1. Мебель: очаги, свечи, горн (раскладка та же, что при рисовании, — она считается из сида)
  if (alive) for (const b of m.blds ?? []) furnish(m, NOOP, b, seed, chestCell(b, seed), out);

  // 2. Клетки: костры, лава, мёртвый огонь, кристаллы, фонари, светящиеся грибы
  const fire = new Map(), lava = new Map(), soul = new Map(), crystal = new Map(), cap = new Map(), lamps = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = m.g[y * N + x];
    if (t === T.fire) { if (!m.dead) bucket(fire, `${x / 5 | 0},${y / 5 | 0}`, x + 0.5, y + 0.5); }
    else if (t === T.lava) bucket(lava, `${x / 8 | 0},${y / 8 | 0}`, x + 0.5, y + 0.5); // лава светится (новые биомы)
    else if (t === T.soulfire) bucket(soul, `${x / 3 | 0},${y / 3 | 0}`, x + 0.5, y + 0.5);
    else if (t === T.crystal) bucket(crystal, `${x / 4 | 0},${y / 4 | 0}`, x + 0.5, y + 0.5);
    else if (t === T.feygrass || t === T.feywood) {
      if (decor(t, ox + x, oy + y, seed) === D.glowcap) // цвет тот же, что рисует art.js (h < 0.5 — голубой)
        bucket(cap, `${x / 10 | 0},${y / 10 | 0}`, x + 0.5, y + 0.5, hash(ox + x, oy + y, seed + 7) < 0.5 ? "glowcyan" : "glowviol");
    }
    else if (alive && GRASSY.has(t) && hash(ox + x, oy + y, seed + 11) < 0.012 &&
      [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => m.at(x + i, y + j) === T.road)) lamps.push({ x: x + 0.5, y: y + 0.5, kind: "lantern" }); // те же фонари, что рисует art.js
  }
  for (const b of fire.values()) out.push({ x: b.x / b.n, y: b.y / b.n, kind: b.n >= 6 ? "lava" : "camp" });
  for (const b of lava.values()) if (b.n >= 6) out.push({ x: b.x / b.n, y: b.y / b.n, kind: "lava" });
  for (const b of soul.values()) out.push({ x: b.x / b.n, y: b.y / b.n, kind: "soulfire" });
  for (const b of crystal.values()) out.push({ x: b.x / b.n, y: b.y / b.n, kind: "crystal" });
  for (const b of cap.values()) out.push({ x: b.x / b.n, y: b.y / b.n, kind: b.kind });

  // 3. Факелы у ворот и у дверей общественных зданий (и у части домов)
  if (alive) {
    for (const [x, y] of m.gates ?? []) out.push({ x: x + 0.5, y: y + 0.5, kind: "torch" });
    for (const b of m.blds ?? []) {
      if (!b.out) continue;
      if (PUBLIC.has(b.role)) out.push({ x: b.out[0] + 0.5, y: b.out[1] + 0.5, kind: "torch" });
      else if (hash(b.x, b.y, seed + 909) < 0.12) out.push({ x: b.out[0] + 0.5, y: b.out[1] + 0.5, kind: "lantern" });
    }
    out.push(...lamps);
  }

  // 4. Прореживаем: не больше одного источника одного вида на gap клеток, потом режем по потолку
  const seen = new Map(), kept = [], count = {};
  // внутри вида порядок псевдослучайный: при срезе по потолку остаются огни со всей карты, а не только у первых домов
  const rank = s => ORDER.indexOf(s.kind) + hash(Math.round(s.x * 4), Math.round(s.y * 4), seed + 5) * 0.99;
  for (const s of out.sort((a, b) => rank(a) - rank(b))) {
    const gap = KIND[s.kind].gap;
    if (gap) {
      const near = [];
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) near.push(...(seen.get(`${s.kind}:${Math.floor(s.x / gap) + i},${Math.floor(s.y / gap) + j}`) ?? []));
      if (near.some(p => Math.hypot(p.x - s.x, p.y - s.y) < gap)) continue;
      const k = `${s.kind}:${Math.floor(s.x / gap)},${Math.floor(s.y / gap)}`;
      seen.set(k, [...(seen.get(k) ?? []), s]);
    }
    if ((count[s.kind] = (count[s.kind] ?? 0) + 1) > (CAP[s.kind] ?? Infinity)) continue;
    kept.push(s);
  }
  return kept.slice(0, MAX_LIGHTS);
}

// Документы AmbientLight для Foundry. size — пикселей на клетку, id — id модуля (для флага, по которому свет находим и обновляем).
export function lightDocs(list, size, id) {
  return list.map(s => {
    const k = KIND[s.kind];
    return {
      x: Math.round(s.x * size), y: Math.round(s.y * size), walls: true, vision: false, hidden: false,
      config: { color: k.color, alpha: k.alpha, bright: k.bright, dim: k.dim, angle: 360, luminosity: 0.5, attenuation: 0.6,
        animation: { ...k.animation }, darkness: { min: DUSK, max: 1 } },
      flags: { [id]: { light: s.kind } }
    };
  });
}
