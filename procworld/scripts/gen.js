// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Генерация: всё зависит только от сида и мировых координат (поэтому карта всегда получается одинаковой)
function hash(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export { hash };
const lerp = (a, b, t) => a + (b - a) * t * t * (3 - 2 * t);
function noise(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  return lerp(lerp(hash(i, j, s), hash(i + 1, j, s), u),
              lerp(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v);
}
function fbm(x, y, s, octaves) {
  let sum = 0, amp = 1, total = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise(x * 2 ** o, y * 2 ** o, s + o * 101);
    total += amp;
    amp *= 0.5;
  }
  return sum / total;
}
export { noise, fbm };

// Типы клеток. Порядок = числовой код в массиве карты
export const TYPES = [
  "water", "sand", "grass", "forest", "dirt", "stone", "desert",
  "river", "stream", "bridge", "road", "plaza", "floor", "wall", "door",
  "field", "crop", "fence", "meadow", "cwall", "floor2", "stall", "well",
  "garden", "tent", "ruin", "hay", "pit", "dfloor", "void", "stairs", "altar", "fire", "snow",
  "ash", "deadwood", "grave", "bones", "soulfire",
  "feygrass", "feywood", "giantcap", "crystal",
  // версия 5: замёрзшая вода, обломки (подземелья, руины)
  "ice", "rubble",
  // новые биомы (0.41): болота, кровавые топи, джунгли, хвойные леса, выжженные земли, вулканы, острова, подводный мир, горные тропы.
  // Только дописываются в конец: коды старых типов не сдвигаются.
  "mud", "swampwater", "mire", "bloodwater", "jungle", "conifer", "scorched", "basalt", "lava", "cinder",
  "volcano", "lavaisle", "mistisle", "berg", "seabed", "seagrass", "coral", "abyss", "steps", "trail",
  // 0.48: живая изгородь (сады, лабиринты) — непроходима и непрозрачна (стены Foundry ставит hedgeWalls)
  "hedge"
];
export const T = Object.fromEntries(TYPES.map((n, i) => [n, i]));

export const COLORS = {
  water: "#3b78b5", sand: "#e2d69a", grass: "#6fa84a", forest: "#47803a", dirt: "#96734c",
  stone: "#85858a", desert: "#d9b46c", river: "#2f6ea8", stream: "#6aa8d8", bridge: "#8b6a3e",
  road: "#b09a74", plaza: "#c4b59a", floor: "#a87b4f", wall: "#4a2f1b", door: "#e0b060",
  field: "#7a5a36", crop: "#9aa84a", fence: "#6b4a2b", meadow: "#86bf5a", cwall: "#4d4d52",
  floor2: "#9a9a94", stall: "#c0563a", well: "#5a5a60", garden: "#5d9a3c", tent: "#c9b27a",
  ruin: "#6f6f72", hay: "#d4b24c", pit: "#111111", dfloor: "#77706a", void: "#151515",
  stairs: "#e0b060", altar: "#b9b9c4", fire: "#d9692a", snow: "#e9f0f7",
  ash: "#77706f", deadwood: "#565058", grave: "#8a8a90", bones: "#cfc8b4", soulfire: "#5fe08a",
  feygrass: "#55c794", feywood: "#3b9c93", giantcap: "#e0559a", crystal: "#8fe8ff", tree: "#1f4d22",
  ice: "#bfe3f2", rubble: "#7c766e",
  mud: "#646044", swampwater: "#4a6150", mire: "#4d2c28", bloodwater: "#7d1f1d", jungle: "#2e7434", conifer: "#3a5b3c",
  scorched: "#3e3734", basalt: "#323034", lava: "#ff5a1a", cinder: "#5b5352", volcano: "#4a3f3e", lavaisle: "#3a3437",
  mistisle: "#87a884", berg: "#e4f3fa", seabed: "#c4b484", seagrass: "#5c8c68", coral: "#cf7f70", abyss: "#14283b",
  steps: "#aea08a", trail: "#9c8462", hedge: "#2f5a26"
};
export const PALETTE = TYPES.map(n => parseInt(COLORS[n].slice(1), 16));

// Климат: высота (e) и влажность (m)
export function climate(wx, wy, seed, detail = false) {
  let e = fbm(wx * 0.14, wy * 0.14, seed, 4);
  let m = fbm(wx * 0.11, wy * 0.11, seed + 9999, 3);
  if (detail) { // мелкие неровности для локальной карты
    e += (fbm(wx * 6, wy * 6, seed + 55, 3) - 0.5) * 0.09;
    m += (fbm(wx * 5, wy * 5, seed + 77, 3) - 0.5) * 0.3;
  }
  // Температура: крупные холодные и тёплые области; чем выше местность, тем холоднее
  let c = fbm(wx * 0.09 + 40, wy * 0.09 + 40, seed + 31337, 3) - (e - 0.45) * 0.3;
  if (detail) c += (fbm(wx * 6, wy * 6, seed + 88, 2) - 0.5) * 0.05; // рваная кромка снега на локальной карте
  return { e, m, c };
}

export const SNOW_LINE = 0.38; // температура ниже этого значения — снежный биом
// Мёртвые земли: крупные пятна порчи. level — порог из настроек (0 = выключено, чем меньше, тем их больше).
// Карты, созданные до появления мёртвых земель, строятся с level = 0 и не меняются.
export function blighted(wx, wy, seed, level, detail = false) {
  if (!level) return false;
  let b = fbm(wx * 0.12 + 70, wy * 0.12 + 70, seed + 6660, 3);
  if (detail) b += (fbm(wx * 5, wy * 5, seed + 6661, 3) - 0.5) * 0.05; // рваная граница
  return b > level;
}
export const DEAD_LAND = new Set(["ash", "deadwood"]);

// Лес фей — такие же пятна со своим шумом. Мёртвые земли сильнее: порча фей не щадит.
export function enchanted(wx, wy, seed, level, detail = false) {
  if (!level) return false;
  let b = fbm(wx * 0.13 + 130, wy * 0.13 + 130, seed + 7770, 3);
  if (detail) b += (fbm(wx * 5, wy * 5, seed + 7771, 3) - 0.5) * 0.05;
  return b > level;
}
export const FEY_LAND = new Set(["feygrass", "feywood"]);

function classify(e, m, c = 0.5, dead = false, fey = false) {
  if (e < 0.40) return "water";
  if (e > 0.68) return "stone";
  if (dead && e >= 0.44) return m > 0.52 ? "deadwood" : "ash";
  if (fey && e >= 0.44) return m > 0.47 ? "feywood" : "feygrass";
  if (c < SNOW_LINE) return "snow"; // холодный биом: тундра и снега вместо песка, пустыни, лугов и лесов
  if (e < 0.44) return "sand";
  if (m > 0.57) return "forest";
  if (m < 0.33) return c < SNOW_LINE + 0.07 ? "dirt" : "desert"; // у границы снегов пустынь не бывает
  if (m < 0.40) return "dirt";
  return "grass";
}

// ---------- Редкость биомов (настройки). mix = { water: "rare", forest: "huge", ... }; чего нет в mix — «обычно».
export const BIOMES = { water: ["water", "sand"], mountain: ["stone"], forest: ["forest"], plains: ["grass", "dirt"], desert: ["desert"], snow: ["snow"] };
const FACTOR = { none: 0, trace: 0, rare: 0.5, normal: 1, many: 2, huge: 3 };
const TRACE = 0.01; // «почти нет»: около 1% карты
const KEYS = Object.keys(BIOMES);
const groupOf = type => KEYS.find(k => BIOMES[k].includes(type));
const patch = (wx, wy, seed, i) => fbm(wx * 0.13 + 200 + i * 37, wy * 0.13 + 200 + i * 37, seed + 9500 + i * 37, 3);

// Доли биомов и распределение шума пятен для этого сида (считаются один раз, у всех игроков одинаково)
const statCache = new Map();
function stats(seed) {
  let s = statCache.get(seed);
  if (s) return s;
  const share = Object.fromEntries(KEYS.map(k => [k, 0])), noises = KEYS.map(() => []);
  let n = 0;
  for (let x = 0; x < 240; x += 2.3) for (let y = 0; y < 240; y += 2.3, n++) {
    const { e, m, c } = climate(x, y, seed);
    share[groupOf(classify(e, m, c))]++;
    KEYS.forEach((k, i) => noises[i].push(patch(x, y, seed, i)));
  }
  for (const k of KEYS) share[k] /= n;
  for (const list of noises) list.sort((a, b) => a - b);
  statCache.set(seed, s = { share, noises });
  return s;
}
// Какая доля значений шума меньше v
const rank = (sorted, v) => { let a = 0, b = sorted.length; while (a < b) { const i = (a + b) >> 1; if (sorted[i] < v) a = i + 1; else b = i; } return a / sorted.length; };

function applyMix(type, wx, wy, seed, mix, detail) {
  if (!mix || !KEYS.some(k => (mix[k] ?? "normal") !== "normal")) return type;
  const { share, noises } = stats(seed), own = groupOf(type), level = k => mix[k] ?? "normal";
  const jitter = detail ? (fbm(wx * 5, wy * 5, seed + 9501, 3) - 0.5) * 0.05 : 0; // рваная граница
  const where = i => rank(noises[i], patch(wx, wy, seed, i) + jitter); // 0…1
  let result = type;
  if (FACTOR[level(own)] < 1) { // биом урезан: остаются только отдельные пятна
    const keep = level(own) === "trace" ? Math.min(1, TRACE / Math.max(share[own], TRACE)) : FACTOR[level(own)];
    if (keep > 0 && where(KEYS.indexOf(own)) >= 1 - keep) return type;
    // чем заменить: самый частый по настройкам из остальных, при равенстве равнины, потом лес
    const other = ["plains", "forest", "snow", "desert", "mountain", "water"].filter(k => k !== own && FACTOR[level(k)] >= 1)
      .sort((a, b) => FACTOR[level(b)] - FACTOR[level(a)])[0] ?? "plains";
    result = BIOMES[other === "water" ? "water" : other][0];
  }
  let best = 0;
  KEYS.forEach((k, i) => { // биомы «много» и «повсюду» расползаются пятнами поверх остальных
    const f = FACTOR[level(k)];
    if (f <= 1 || k === own) return;
    const nat = Math.max(share[k], 0.03), add = Math.min(0.95, nat * (f - 1) / (1 - nat));
    const excess = (where(i) - (1 - add)) / add;
    if (excess > best) { best = excess; result = BIOMES[k][0]; }
  });
  return result;
}

// Местность без рек: сначала природная, затем настройки редкости, поверх — мёртвые земли и лес фей
function landAt(wx, wy, seed, e, m, c, detail, level, feyLevel, mix) {
  const natural = classify(e, m, c), type = applyMix(natural, wx, wy, seed, mix, detail);
  const nb = mix?.b2 ? t => biomes2(t, wx, wy, seed, e, m, c, mix, detail) : t => t; // новые биомы — только для гексов, созданных с ними
  if (type === "water" || type === "stone" || (e < 0.44 && type === natural)) return nb(type);
  if (blighted(wx, wy, seed, level, detail)) return classify(0.5, m, c, true);
  if (enchanted(wx, wy, seed, feyLevel, detail)) return classify(0.5, m, c, false, true);
  return nb(type);
}

// ---------- Новые биомы (0.41). Включаются меткой mix.b2: её ставит biomeMix() для новых гексов; у гексов, посещённых раньше,
// в сохранённых параметрах метки нет, и их карты не меняются. Доля каждого биома — смещение порога: x_<ключ> в mix.
export const NEW_BIOMES = { swamp: "Болота", mire: "Кровавые топи", jungle: "Джунгли", conifer: "Хвойные леса", scorched: "Выжженные земли",
  volcano: "Вулканы и вулканические земли", lavaisle: "Вулканические острова", mistisle: "Туманные острова" };
const SHIFT = { none: null, rare: 0.035, normal: 0, many: -0.035, huge: -0.07 };
const thr = (mix, key, base) => { const v = SHIFT[mix?.[`x_${key}`] ?? "normal"]; return v === null ? Infinity : base + (v ?? 0); };
// Пятно своего шума; на локальной карте граница рвётся мелким шумом
const spot2 = (wx, wy, seed, f, off, s, detail) => fbm(wx * f + off, wy * f + off, seed + s, 3) + (detail ? (fbm(wx * 5 + off, wy * 5 - off, seed + s + 1, 2) - 0.5) * 0.05 : 0);
// Есть ли вода в пределах примерно гекса: песчаный берег бывает только у воды (кэш по сетке 1/4 гекса)
const coastCache = new Map();
export function coastNear(wx, wy, seed) {
  const key = `${seed}|${Math.round(wx * 4)}|${Math.round(wy * 4)}`;
  let v = coastCache.get(key);
  if (v !== undefined) return v;
  const qx = Math.round(wx * 4) / 4, qy = Math.round(wy * 4) / 4;
  v = climate(qx, qy, seed).e < 0.40;
  for (let k = 0; k < 12 && !v; k++) { const a = k * Math.PI / 6, r = k % 2 ? 1.1 : 0.65; v = climate(qx + Math.cos(a) * r, qy + Math.sin(a) * r, seed).e < 0.40; }
  if (coastCache.size > 200000) coastCache.clear();
  coastCache.set(key, v);
  return v;
}
// Сам классификатор: получает тип старой классификации и решает, не стал ли он одним из новых биомов
export function biomes2(type, wx, wy, seed, e, m, c, mix, detail) {
  if (type === "water") {
    if (e > 0.31 && e < 0.385) {
      if (c > 0.48 && spot2(wx, wy, seed, 0.19, 300, 12001, detail) > thr(mix, "lavaisle", 0.70)) return "lavaisle";
      if (spot2(wx, wy, seed, 0.17, 340, 12101, detail) > thr(mix, "mistisle", 0.705)) return "mistisle";
    }
    return "water";
  }
  if (DEAD_LAND.has(type) || FEY_LAND.has(type) || type === "snow") return type;
  const volc = spot2(wx, wy, seed, 0.11, 420, 12201, detail), vt = thr(mix, "volcano", 0.69);
  if (type === "stone") return volc > vt ? "volcano" : "stone";
  if (e > 0.56 && volc > vt - 0.045) return "basalt"; // склоны и окрестности вулкана
  let t = type;
  if (t === "sand") { // песок без воды рядом — это не берег: обычная суша по влажности
    if (!coastNear(wx, wy, seed)) t = m > 0.57 ? "forest" : m < 0.33 ? "dirt" : "grass";
    else if (m > thr(mix, "swamp", 0.6)) return "mud"; // заболоченный берег
    else return "sand";
  }
  if (e < 0.475 && m > thr(mix, "swamp", 0.6)) t = spot2(wx, wy, seed, 0.16, 500, 12401, detail) > thr(mix, "mire", 0.62) ? "mire" : "mud";
  else if (spot2(wx, wy, seed, 0.16, 500, 12401, detail) > thr(mix, "mire", 0.62) + 0.06 && m > 0.5 && e < 0.56) t = "mire";
  else if (c > thr(mix, "jungle", 0.6) && m > 0.5 && (t === "forest" || t === "grass")) t = "jungle";
  else if (c < SNOW_LINE + 0.075 - thr(mix, "conifer", 0) * 1.5 && m > 0.45 && (t === "forest" || t === "grass" || t === "dirt")) t = "conifer";
  if (t !== "mud" && t !== "mire" && t !== "desert" && spot2(wx, wy, seed, 0.15, 460, 12301, detail) > thr(mix, "scorched", 0.715)) return "scorched";
  return t;
}

// Тип местности для карты мира
export function terrain(wx, wy, seed, detail = false, level = 0, feyLevel = 0, mix = null) {
  const { e, m, c } = climate(wx, wy, seed, detail);
  return landAt(wx, wy, seed, e, m, c, detail, level, feyLevel, mix);
}

// Реки и ручьи — линии уровня шума. Они непрерывны между соседними гексами,
// потому что зависят только от мировых координат.
const EPS = 0.002;
function ridgeWidth(field, wx, wy, halfMax) {
  const v = field(wx, wy), d = Math.abs(v - 0.5);
  if (d > 0.12) return Infinity;
  const gx = (field(wx + EPS, wy) - v) / EPS, gy = (field(wx, wy + EPS) - v) / EPS;
  const g = Math.hypot(gx, gy);
  return g < 1e-6 ? Infinity : d / g; // расстояние до оси реки в единицах мира
}

// 0.46: река без обрывов — у порогов шума и у гор она сужается в ручей и сходит на нет (исток), а не обрывается
const NO_RIVER = new Set(["water", "volcano", "lavaisle", "mistisle"]);
const ramp = (v, a, b) => Math.max(0, Math.min(1, (v - a) / (b - a)));
function waterway3(wx, wy, seed, e, m) {
  if (e < 0.40 || e > 0.68) return null;
  const tE = ramp(0.68 - e, 0, 0.06);
  const jx = wx + (noise(wx * 9, wy * 9, seed + 710) - 0.5) * 0.012, jy = wy + (noise(wx * 9 + 50, wy * 9, seed + 711) - 0.5) * 0.012;
  const k = Math.min(tE, ramp(fbm(wx * 0.17, wy * 0.17, seed + 703, 2), 0.40, 0.48));
  if (k > 0) {
    const w = (0.011 + 0.010 * noise(wx * 1.7, wy * 1.7, seed + 705)) * k;
    if (ridgeWidth((x, y) => fbm(x * 0.30, y * 0.30, seed + 701, 3), jx, jy) < Math.max(w, 0.0025 * Math.min(1, k * 4))) return w < 0.0055 ? "stream" : "river";
  }
  const ks = Math.min(tE, ramp(m, 0.28, 0.36), ramp(fbm(wx * 0.23, wy * 0.23, seed + 704, 2), 0.40, 0.48));
  if (ks > 0 && ridgeWidth((x, y) => fbm(x * 0.85, y * 0.85, seed + 702, 3), jx, jy) < (0.0035 + 0.002 * noise(wx * 3, wy * 3, seed + 706)) * Math.sqrt(ks)) return "stream";
  return null;
}
export function waterway(wx, wy, seed, e, m) {
  if (e < 0.41 || e > 0.64) return null;
  const jx = wx + (noise(wx * 9, wy * 9, seed + 710) - 0.5) * 0.012; // лёгкая «рябь» берегов
  const jy = wy + (noise(wx * 9 + 50, wy * 9, seed + 711) - 0.5) * 0.012;
  const big = (x, y) => fbm(x * 0.30, y * 0.30, seed + 701, 3);
  if (fbm(wx * 0.17, wy * 0.17, seed + 703, 2) > 0.46) {
    const w = 0.011 + 0.010 * noise(wx * 1.7, wy * 1.7, seed + 705);
    if (ridgeWidth(big, jx, jy) < w) return "river";
  }
  if (m >= 0.33 && fbm(wx * 0.23, wy * 0.23, seed + 704, 2) > 0.45) { // в пустыне ручьёв нет
    const small = (x, y) => fbm(x * 0.85, y * 0.85, seed + 702, 3);
    if (ridgeWidth(small, jx, jy) < 0.0035 + 0.002 * noise(wx * 3, wy * 3, seed + 706)) return "stream";
  }
  return null;
}

// Тип клетки локальной карты: местность + реки, ручьи, полянки, пруды, оазисы
export function localType(wx, wy, seed, level = 0, feyLevel = 0, mix = null) {
  const { e, m, c } = climate(wx, wy, seed, true);
  const base = landAt(wx, wy, seed, e, m, c, true, level, feyLevel, mix);
  if (base === "water") return "water";
  const dry = mix?.water === "none" || mix?.water === "trace"; // без рек, прудов и оазисов
  const way = dry ? null : waterway(wx, wy, seed, e, m);
  if (way) return way;
  if (base === "forest" || base === "grass") {
    if (!dry && fbm(wx * 7, wy * 7, seed + 9100, 2) > 0.86) return "water"; // пруд
    if (base === "forest" && fbm(wx * 4.5, wy * 4.5, seed + 9001, 2) > 0.63) return "meadow"; // полянка
  }
  if (!dry && FEY_LAND.has(base) && fbm(wx * 7, wy * 7, seed + 9300, 2) > 0.8) return "water"; // лесные озерца
  if (base === "desert") {
    const o = fbm(wx * 6, wy * 6, seed + 9200, 2);
    if (o > 0.84 && !dry) return "water"; // оазис
    if (o > 0.77) return "grass";
  }
  return base;
}

// Украшения клетки: дерево, кактус, камень, цветок, трава. (x, y — глобальные координаты клетки)
export const D = { none: 0, tree: 1, cactus: 2, rock: 3, flower: 4, tuft: 5, deadtree: 6, skull: 7, feytree: 8, glowcap: 9, blooms: 10 };
const DECOR = {
  forest: [[D.tree, 0.30], [D.rock, 0.006], [D.tuft, 0.05]],
  grass: [[D.tree, 0.025], [D.tuft, 0.04], [D.flower, 0.015], [D.rock, 0.004]],
  meadow: [[D.flower, 0.14], [D.tuft, 0.05]],
  dirt: [[D.tree, 0.008], [D.rock, 0.02], [D.tuft, 0.01]],
  desert: [[D.cactus, 0.006], [D.rock, 0.008]],
  stone: [[D.rock, 0.06]],
  snow: [[D.tree, 0.045], [D.rock, 0.012]],
  sand: [[D.rock, 0.004]],
  garden: [[D.tree, 0.05], [D.flower, 0.06], [D.tuft, 0.04]],
  dfloor: [[D.rock, 0.012]],
  feygrass: [[D.blooms, 0.09], [D.feytree, 0.02], [D.glowcap, 0.012], [D.tuft, 0.03]],
  feywood: [[D.feytree, 0.14], [D.glowcap, 0.035], [D.blooms, 0.06]],
  ash: [[D.deadtree, 0.008], [D.rock, 0.012], [D.skull, 0.003]],
  deadwood: [[D.deadtree, 0.17], [D.rock, 0.008], [D.skull, 0.006]]
};
const DECOR_BY_ID = TYPES.map(n => DECOR[n] ?? null);
export function decor(typeId, x, y, seed) {
  const list = DECOR_BY_ID[typeId];
  if (!list) return D.none;
  let h = hash(x, y, seed + 31337);
  for (const [kind, chance] of list) { if (h < chance) return kind; h -= chance; }
  return D.none;
}

// =====================================================================================================================
// Версия 5 генерации (новые карты): каждый гекс имеет свой биом, объекты соседнего биома появляются только в переходной зоне
// у общей границы. Старые карты (layout < 5) строятся прежними функциями и не меняются.
// hex = { own: тип местности в центре гекса, n: [6 типов в центрах соседей по направлениям 0°, 60°, … 300°], band: ширина зоны }
// =====================================================================================================================
export const GROUP = {
  water: "water", sand: "beach", stone: "mountain", forest: "forest", grass: "plains", dirt: "plains", meadow: "plains",
  desert: "desert", snow: "snow", ash: "dead", deadwood: "dead", feygrass: "fey", feywood: "fey",
  river: "river", stream: "river", ice: "snow",
  mud: "swamp", swampwater: "swamp", mire: "mire", bloodwater: "mire", jungle: "jungle", conifer: "conifer", scorched: "scorched",
  basalt: "volcanic", lava: "volcanic", cinder: "volcanic", volcano: "volcano", lavaisle: "lavaisle", mistisle: "mistisle", berg: "water"
};
// Названия групп биомов (для журналов и сообщений)
export const GROUP_NAMES = { water: "море", beach: "побережье", mountain: "горы", forest: "лес", plains: "равнины", desert: "пустыня", snow: "снега", dead: "мёртвые земли",
  fey: "лес фей", river: "река", swamp: "болото", mire: "кровавая топь", jungle: "джунгли", conifer: "хвойный лес", scorched: "выжженная земля",
  volcanic: "вулканические земли", volcano: "вулкан", lavaisle: "вулканический остров", mistisle: "туманные острова" };
// Типы мировой карты, которых нет на локальной: на чужом гексе они превращаются в обычную местность
const LOCAL5 = { volcano: "basalt", lavaisle: "water", mistisle: "water" };
export const groupOf5 = type => GROUP[type] ?? "plains";
export const HEX_DIRS = Array.from({ length: 6 }, (_, k) => [Math.cos(k * Math.PI / 3), Math.sin(k * Math.PI / 3)]);
export const BAND = { narrow: 0.07, normal: 0.12, wide: 0.2 };

// Что можно оставить из «чужого» шумового типа внутри гекса данного биома
const FRIENDS = {
  water: new Set(["water", "beach", "river"]),
  beach: new Set(["beach", "water", "plains"]),
  mountain: new Set(["mountain"]),
  forest: new Set(["forest"]),
  plains: new Set(["plains"]),
  desert: new Set(["desert"]),
  snow: new Set(["snow", "mountain"]),
  dead: new Set(["dead"]),
  fey: new Set(["fey"]),
  swamp: new Set(["swamp", "mire"]),
  mire: new Set(["mire", "swamp"]),
  jungle: new Set(["jungle"]),
  conifer: new Set(["conifer"]),
  scorched: new Set(["scorched"]),
  volcanic: new Set(["volcanic", "volcano"]),
  volcano: new Set(["volcano", "volcanic", "mountain"]),
  lavaisle: new Set(["lavaisle", "water", "volcanic", "beach"]),
  mistisle: new Set(["mistisle", "water", "beach"])
};
// Замена несоответствующей клетки на «свою»: n — шум клетки 0..1 для разнообразия
function own5(group, type, n, m) {
  switch (group) {
    case "forest": return n > 0.82 ? "meadow" : "forest";
    case "plains": return n < 0.12 ? "dirt" : "grass"; // одиночные деревья в полях ставит декор, а не лес
    case "desert": return type === "stone" && n > 0.5 ? "stone" : "desert";
    case "snow": return "snow";
    case "mountain": return n < 0.18 ? "dirt" : "stone";
    case "dead": return m > 0.52 ? "deadwood" : "ash";
    case "fey": return m > 0.47 ? "feywood" : "feygrass";
    case "water": return "water";
    case "beach": return "sand";
    case "swamp": return n < 0.25 ? "grass" : "mud";
    case "mire": return n < 0.2 ? "dirt" : "mire";
    case "jungle": return "jungle";
    case "conifer": return "conifer";
    case "scorched": return "scorched";
    case "volcanic": return n < 0.35 ? "cinder" : "basalt";
    case "volcano": return "basalt";
    case "lavaisle": case "mistisle": return "water";
    default: return type;
  }
}
// Переходная растительность на стыке двух биомов (если природный тип не подходит ни одному из них)
const BLEND = {
  "desert|plains": "dirt", "plains|desert": "dirt", "desert|forest": "dirt", "forest|desert": "dirt",
  "snow|forest": "snow", "forest|snow": "forest", "snow|plains": "snow", "plains|snow": "grass",
  "mountain|forest": "stone", "forest|mountain": "forest", "mountain|plains": "dirt", "plains|mountain": "dirt",
  "dead|plains": "ash", "plains|dead": "dirt", "dead|forest": "deadwood", "forest|dead": "deadwood",
  "fey|forest": "feywood", "forest|fey": "forest", "fey|plains": "feygrass", "plains|fey": "grass",
  // новые биомы: смешанная полоса только у настоящей границы
  "swamp|forest": "mud", "forest|swamp": "mud", "swamp|plains": "grass", "plains|swamp": "mud", "swamp|mire": "mire", "mire|swamp": "mud",
  "mire|forest": "mire", "forest|mire": "mud", "mire|plains": "mire", "plains|mire": "mud", "swamp|jungle": "jungle", "jungle|swamp": "mud",
  "swamp|conifer": "mud", "conifer|swamp": "mud", "swamp|beach": "mud", "beach|swamp": "mud",
  "jungle|mountain": "stone", "mountain|jungle": "jungle", "jungle|forest": "jungle", "forest|jungle": "forest", "jungle|plains": "grass", "plains|jungle": "jungle",
  "jungle|desert": "grass", "desert|jungle": "dirt", "jungle|beach": "grass", "beach|jungle": "jungle",
  "conifer|snow": "snow", "snow|conifer": "conifer", "conifer|forest": "forest", "forest|conifer": "conifer", "conifer|plains": "grass", "plains|conifer": "conifer",
  "conifer|mountain": "stone", "mountain|conifer": "conifer",
  "scorched|plains": "grass", "plains|scorched": "scorched", "scorched|forest": "forest", "forest|scorched": "scorched", "scorched|conifer": "conifer",
  "conifer|scorched": "scorched", "scorched|jungle": "jungle", "jungle|scorched": "scorched", "scorched|desert": "dirt", "desert|scorched": "dirt",
  "volcanic|desert": "cinder", "desert|volcanic": "cinder", "volcanic|mountain": "stone", "mountain|volcanic": "basalt", "volcanic|plains": "cinder",
  "plains|volcanic": "dirt", "volcanic|forest": "cinder", "forest|volcanic": "dirt", "volcanic|snow": "snow", "snow|volcanic": "basalt",
  "volcano|mountain": "stone", "mountain|volcano": "basalt", "volcano|snow": "snow", "snow|volcano": "basalt", "volcano|plains": "cinder", "plains|volcano": "cinder",
  "volcanic|jungle": "jungle", "jungle|volcanic": "cinder", "volcanic|conifer": "conifer", "conifer|volcanic": "cinder"
};

// Насколько клетка «заходит» в сторону соседа: > 0 — в переходной зоне. dx, dy — смещение от центра гекса в единицах мира.
function edgeDepth(hex, k, dx, dy, wx, wy, seed) {
  const [ux, uy] = HEX_DIRS[k], p = dx * ux + dy * uy;
  const jitter = (fbm(wx * 3.1 + k * 17, wy * 3.1, seed + 9601 + k, 3) - 0.5) * hex.band * 1.2;
  return p - (0.5 - hex.band) + jitter;
}

// Базовый тип местности новой версии: природный шум, ограниченный биомом гекса и переходными зонами
export function landType5(wx, wy, seed, level, feyLevel, mix, hex, dx, dy) {
  const { e, m, c } = climate(wx, wy, seed, true);
  const raw = landAt(wx, wy, seed, e, m, c, true, level, feyLevel, mix), natural = LOCAL5[raw] ?? raw;
  const own = groupOf5(hex.own), g = groupOf5(natural);
  if (g === own || g === "river" || FRIENDS[own].has(g)) return { type: natural, e, m, edge: null };
  // клетка в переходной зоне к соседу, чей биом совпадает с природным типом, — оставляем как есть
  let best = null, bestDepth = 0;
  for (let k = 0; k < 6; k++) {
    const ng = groupOf5(hex.n[k]);
    if (ng === own) continue;
    const d = edgeDepth(hex, k, dx, dy, wx, wy, seed);
    if (d <= 0) continue;
    if (ng === g || FRIENDS[ng]?.has(g)) return { type: natural, e, m, edge: ng };
    if (d > bestDepth) { bestDepth = d; best = ng; }
  }
  const n = fbm(wx * 9, wy * 9, seed + 9602, 2);
  if (best && BLEND[`${own}|${best}`] && bestDepth > hex.band * 0.35) return { type: BLEND[`${own}|${best}`], e, m, edge: best };
  return { type: own5(own, natural, n, m), e, m, edge: null };
}

// Тип клетки локальной карты версии 5: биом гекса + реки, ручьи, пруды, полянки, оазисы.
// Береговая линия появляется только у соседства суши и воды: озёрная вода посреди сухопутного гекса без водных соседей осушается.
export function localType5(wx, wy, seed, level, feyLevel, mix, hex, dx, dy, fx = 0) {
  const L = landType5(wx, wy, seed, level, feyLevel, mix, hex, dx, dy), { type: base, e, m } = L;
  const own = groupOf5(hex.own);
  if (fx >= 3 && base !== "water" && !NO_RIVER.has(own) && mix?.water !== "none" && mix?.water !== "trace") { // 0.46: реки текут через все биомы суши и не обрываются
    const way = waterway3(wx, wy, seed, e, m);
    if (way && !(own === "desert" && way === "stream")) return way;
    if (!NEW_GROUPS.has(own) && base !== "water") { // дальше — как раньше, но без старой «рубленой» реки
      if (fx >= 4 && !NO_POND.has(base) && base !== "sand" && fbm(wx * 7, wy * 7, seed + 9100, 2) > 0.86 + 0.1 * edgeFade(hex, own, dx, dy, wx, wy, seed)
        && (own === "forest" || own === "plains" || own === "beach")) return "water"; // 0.47: пруд не обрезается сменой местности, а мелеет к краю
      if (base === "forest" || base === "grass") {
        if (fx < 4 && fbm(wx * 7, wy * 7, seed + 9100, 2) > 0.86) return "water";
        if (base === "forest" && fbm(wx * 4.5, wy * 4.5, seed + 9001, 2) > 0.63) return "meadow";
      }
      if (FEY_LAND.has(base) && fbm(wx * 7, wy * 7, seed + 9300, 2) > 0.8) return "water";
      if (base === "desert") { const o = fbm(wx * 6, wy * 6, seed + 9200, 2); if (o > 0.86) return "water"; if (o > 0.80) return "grass"; }
      if (base === "snow" && fbm(wx * 6, wy * 6, seed + 9400, 2) > 0.84) return "ice";
      return base;
    }
  }
  if (NEW_GROUPS.has(own)) { const t = local6(own, base, L.edge, wx, wy, seed, mix, hex, dx, dy, e, m, fx); if (t) return t; }
  if (base === "water") return "water";
  const dry = mix?.water === "none" || mix?.water === "trace";
  const way = dry || own === "water" || fx >= 3 ? null : waterway(wx, wy, seed, e, m);
  if (way && !(own === "desert" && way === "stream")) return way; // реки текут через все биомы; ручьёв в пустыне нет
  if (base === "forest" || base === "grass") {
    if (!dry && fbm(wx * 7, wy * 7, seed + 9100, 2) > 0.86) return "water"; // пруд
    if (base === "forest" && fbm(wx * 4.5, wy * 4.5, seed + 9001, 2) > 0.63) return "meadow"; // полянка
  }
  if (!dry && FEY_LAND.has(base) && fbm(wx * 7, wy * 7, seed + 9300, 2) > 0.8) return "water"; // лесные озерца
  if (base === "desert") {
    const o = fbm(wx * 6, wy * 6, seed + 9200, 2);
    if (o > 0.86 && !dry) return "water"; // оазис
    if (o > 0.80) return "grass";
  }
  if (base === "snow" && fbm(wx * 6, wy * 6, seed + 9400, 2) > 0.84) return "ice"; // замёрзшие озёра
  return base;
}

// ---------- Дополнительные украшения версии 5 (рисует art.js). Не трогают старые карты.
export const D5 = { bush: 20, boulder: 21, stump: 22, log: 23, mushroom: 24, reeds: 25, drift: 26, icicle: 27, pine: 28, birch: 29,
  palm: 30, deadbush: 31, crack: 32, bonepile: 33, cairn: 34, fern: 35, tallgrass: 36, pebbles: 37, dune: 38, tracks: 39, snowman: 40,
  glowflower: 41, faering: 42, crystalrock: 43, dryskull: 44, oak: 45, wheat: 46,
  // 0.41: новые биомы
  willow: 47, swamptree: 48, bloodtree: 49, redbush: 50, roots: 51, lily: 52, moss: 53, bigtree: 54, liana: 55, giantmush: 56,
  spruce: 57, fir: 58, cedar: 59, needles: 60, charred: 61, ember: 62, sapling: 63, basaltcol: 64, vent: 65, sparse: 66, totem: 67,
  kelp: 68, coralfan: 69, shell: 70, glowweed: 71, stalag: 72, jpalm: 73, bubble: 74, fallen: 75 };
const DECOR5 = {
  forest: [[D5.oak, 0.06], [D5.pine, 0.05], [D5.birch, 0.03], [D5.bush, 0.05], [D5.fern, 0.05], [D5.stump, 0.006], [D5.log, 0.006], [D5.mushroom, 0.01], [D5.boulder, 0.004]],
  meadow: [[D5.tallgrass, 0.06], [D5.bush, 0.01], [D5.mushroom, 0.004]],
  grass: [[D5.bush, 0.012], [D5.tallgrass, 0.05], [D5.oak, 0.006], [D5.pebbles, 0.006], [D5.boulder, 0.002]],
  dirt: [[D5.pebbles, 0.03], [D5.bush, 0.008], [D5.deadbush, 0.006], [D5.boulder, 0.004]],
  desert: [[D5.dune, 0.05], [D5.deadbush, 0.012], [D5.boulder, 0.004], [D5.dryskull, 0.002], [D5.crack, 0.006], [D5.palm, 0.0]],
  stone: [[D5.boulder, 0.05], [D5.pebbles, 0.06], [D5.cairn, 0.002], [D5.pine, 0.01], [D5.crack, 0.01]],
  snow: [[D5.pine, 0.03], [D5.drift, 0.05], [D5.icicle, 0.006], [D5.tracks, 0.006], [D5.log, 0.003], [D5.snowman, 0.0004], [D5.boulder, 0.004]],
  ice: [[D5.icicle, 0.02], [D5.crack, 0.02]],
  sand: [[D5.pebbles, 0.02], [D5.shell, 0.006], [D5.dryskull, 0.001]], // камыш на песке — только у спокойной воды (см. decor5)
  ash: [[D5.crack, 0.03], [D5.bonepile, 0.006], [D5.deadbush, 0.02], [D5.dryskull, 0.003]],
  deadwood: [[D5.deadbush, 0.03], [D5.bonepile, 0.004], [D5.stump, 0.01], [D5.crack, 0.01]],
  feygrass: [[D5.glowflower, 0.04], [D5.faering, 0.002], [D5.crystalrock, 0.004], [D5.mushroom, 0.02]],
  feywood: [[D5.glowflower, 0.03], [D5.mushroom, 0.03], [D5.faering, 0.002], [D5.crystalrock, 0.003], [D5.fern, 0.03]],
  garden: [[D5.bush, 0.04]],
  crop: [[D5.wheat, 0.5]],
  mud: [[D5.swamptree, 0.045], [D5.willow, 0.03], [D5.reeds, 0.06], [D5.moss, 0.05], [D5.roots, 0.012], [D5.mushroom, 0.01], [D5.bubble, 0.008], [D5.log, 0.004]],
  swampwater: [[D5.lily, 0.07], [D5.reeds, 0.03], [D5.swamptree, 0.008], [D5.bubble, 0.01]],
  mire: [[D5.bloodtree, 0.06], [D5.redbush, 0.045], [D5.roots, 0.03], [D5.mushroom, 0.02], [D5.bubble, 0.012], [D5.bonepile, 0.003], [D5.deadbush, 0.01]],
  bloodwater: [[D5.lily, 0.02], [D5.roots, 0.015], [D5.bubble, 0.025]],
  jungle: [[D5.bigtree, 0.075], [D5.jpalm, 0.04], [D5.liana, 0.035], [D5.fern, 0.08], [D5.bush, 0.04], [D5.giantmush, 0.006], [D5.oak, 0.02]],
  conifer: [[D5.spruce, 0.075], [D5.fir, 0.05], [D5.cedar, 0.015], [D5.pine, 0.03], [D5.fern, 0.03], [D5.needles, 0.07], [D5.moss, 0.015], [D5.stump, 0.006], [D5.log, 0.005], [D5.boulder, 0.004]],
  scorched: [[D5.charred, 0.05], [D5.fallen, 0.012], [D5.ember, 0.012], [D5.sapling, 0.02], [D5.deadbush, 0.02], [D5.crack, 0.02]],
  basalt: [[D5.basaltcol, 0.022], [D5.crack, 0.02], [D5.vent, 0.004], [D5.sparse, 0.012], [D5.boulder, 0.01]],
  cinder: [[D5.crack, 0.02], [D5.sparse, 0.012], [D5.vent, 0.003], [D5.pebbles, 0.03]],
  seabed: [[D5.shell, 0.012], [D5.kelp, 0.025], [D5.coralfan, 0.01], [D5.pebbles, 0.02]],
  seagrass: [[D5.kelp, 0.12], [D5.shell, 0.005]],
  coral: [[D5.coralfan, 0.22]],
  abyss: [[D5.glowweed, 0.025], [D5.stalag, 0.01]]
};
// Густота меняется пятнами: чащи и редколесье (только новые биомы)
const PATCHY = new Set(["conifer", "jungle", "mud", "mire"]);
const DENSITY = { low: 0.55, normal: 1, high: 1.6 };
const DECOR5_BY_ID = TYPES.map(n => DECOR5[n] ?? null);
// Вызывается, только если основного украшения в клетке нет. Возле воды — камыши.
const PATCHY_ID = new Set([...PATCHY].map(n => T[n]));
// wetNear — рядом спокойная вода (озеро, река, болото). У моря камыша и кувшинок не бывает.
export function decor5(typeId, x, y, seed, density = "normal", wetNear = false) {
  if (wetNear && (typeId === T.grass || typeId === T.sand || typeId === T.dirt || typeId === T.meadow || typeId === T.mud) && hash(x, y, seed + 4141) < 0.18) return D5.reeds;
  const list = DECOR5_BY_ID[typeId];
  if (!list) return 0;
  let k = DENSITY[density] ?? 1;
  if (PATCHY_ID.has(typeId)) k *= 0.35 + 1.3 * noise(x / 37, y / 37, seed + 4343);
  let h = hash(x, y, seed + 4242);
  for (const [kind, chance] of list) { const c = chance * k; if (h < c) return kind; h -= c; }
  return 0;
}

// =====================================================================================================================
// Новые биомы (0.41): клетки локальной карты. Всё зависит только от сида, мировых координат клетки и центра гекса.
// =====================================================================================================================
export const NEW_GROUPS = new Set(["swamp", "mire", "jungle", "conifer", "scorched", "volcanic", "volcano", "lavaisle", "mistisle"]);
// Стадия восстановления выжженной земли (0 — свежее пепелище, 3 — почти заросло) и прочие свойства гекса — по его центру
const hexKey = (cx, cy) => [Math.round(cx * 100), Math.round(cy * 100)];
// Свойства гекса считаются один раз (их спрашивает каждая клетка локальной карты)
const memo = new Map();
function memo6(name, cx, cy, seed, fn) { const [a, b] = hexKey(cx, cy), k = `${name}|${a}|${b}|${seed}`; let v = memo.get(k); if (!v) { if (memo.size > 500) memo.clear(); memo.set(k, v = fn()); } return v; }
export function scorchStage(cx, cy, seed) { const [a, b] = hexKey(cx, cy); return Math.floor(hash(a, b, seed + 13301) * 4); }
// Вулкан гекса: тип (спящий, потухший, действующий, разрушенный, многоконусный), конусы, потоки лавы
export const VOLCANO_KINDS = { dormant: "спящий вулкан", extinct: "потухший вулкан", active: "действующий вулкан", destroyed: "разрушенный вулкан", multi: "многоконусный вулкан" };
export function volcanoInfo(cx, cy, seed) { return memo6("volcanoInfo", cx, cy, seed, () => volcanoInfo_(cx, cy, seed)); }
function volcanoInfo_(cx, cy, seed) {
  const [a, b] = hexKey(cx, cy), r = i => hash(a + i * 7, b - i * 13, seed + 13401);
  const kind = ["active", "dormant", "extinct", "destroyed", "multi", "active", "dormant"][Math.floor(r(0) * 7)];
  const cones = [{ x: (r(1) - 0.5) * 0.08, y: (r(2) - 0.5) * 0.08, R: 0.36 + r(3) * 0.06, crater: 0.065 + r(4) * 0.03 }];
  if (kind === "multi") for (let i = 0; i < 2; i++) { const q = r(5 + i) * 6.283, d = 0.2 + r(7 + i) * 0.08; cones.push({ x: Math.cos(q) * d, y: Math.sin(q) * d, R: 0.17 + r(9 + i) * 0.05, crater: 0.03 + r(11 + i) * 0.015 }); }
  const flows = Array.from({ length: kind === "active" ? 3 + Math.floor(r(13) * 3) : kind === "dormant" ? 2 : 1 }, (_, i) => r(14 + i) * 6.283);
  return { kind, cones, flows, gap: kind === "destroyed" ? r(20) * 6.283 : null };
}
// Высота вулкана в точке (0 у подножия … 1 у кромки кратера), dx, dy — смещение от центра гекса
export function volcanoHeight(v, dx, dy) {
  let best = 0;
  for (const c of v.cones) {
    const q0 = Math.atan2(dy - c.y, dx - c.x), wob = 1 + 0.13 * Math.sin(q0 * 3 + c.x * 97) + 0.08 * Math.sin(q0 * 5 + c.y * 131) + 0.05 * Math.sin(q0 * 9 + c.R * 50);
    const d = Math.hypot(dx - c.x, dy - c.y) / wob; // неровный, а не циркульный склон
    if (d > c.R) continue;
    let h = d < c.crater ? 0.9 - (c.crater - d) / c.crater * 0.35 : 1 - Math.pow((d - c.crater) / (c.R - c.crater), 0.8);
    if (v.gap !== null && c === v.cones[0]) { const q = Math.abs(((Math.atan2(dy - c.y, dx - c.x) - v.gap + 9.42) % 6.283) - 3.14); if (q < 0.55) h *= 0.45 + q * 0.9; }
    best = Math.max(best, h);
  }
  return best;
}
// Острова туманного архипелага: центры, радиусы и высота (1–4 уровня)
export function mistIslands(cx, cy, seed) { return memo6("mistIslands", cx, cy, seed, () => mistIslands_(cx, cy, seed)); }
function mistIslands_(cx, cy, seed) {
  const [a, b] = hexKey(cx, cy), r = i => hash(a + i * 11, b + i * 5, seed + 13501), list = [];
  const n = 4 + Math.floor(r(0) * 4);
  for (let i = 0, k = 1; i < 80 && list.length < n; i++, k += 4) {
    const x = (r(k) - 0.5) * 0.74, y = (r(k + 1) - 0.5) * 0.74, R = 0.045 + r(k + 2) * 0.075;
    if (list.some(o => Math.hypot(o.x - x, o.y - y) < o.R + R + 0.045)) continue;
    list.push({ x, y, R, level: 1 + Math.floor(r(k + 3) * 4), seed: k });
  }
  return list;
}
// Вулканический остров: неровный край, главный конус, иногда пара островков
export function lavaIsles(cx, cy, seed) { return memo6("lavaIsles", cx, cy, seed, () => lavaIsles_(cx, cy, seed)); }
function lavaIsles_(cx, cy, seed) {
  const [a, b] = hexKey(cx, cy), r = i => hash(a - i * 3, b + i * 17, seed + 13601);
  const list = [{ x: (r(0) - 0.5) * 0.1, y: (r(1) - 0.5) * 0.1, R: 0.27 + r(2) * 0.08, main: true }];
  for (let i = 0; i < 2; i++) if (r(3 + i) < 0.6) { const q = r(5 + i) * 6.283; list.push({ x: Math.cos(q) * 0.38, y: Math.sin(q) * 0.38, R: 0.05 + r(7 + i) * 0.04 }); }
  return { isles: list, active: r(9) < 0.65, flows: Array.from({ length: 2 + Math.floor(r(10) * 3) }, (_, i) => r(11 + i) * 6.283) };
}
const isleEdge = (o, dx, dy, wx, wy, seed) => { const q = Math.atan2(dy - o.y, dx - o.x); return o.R * (0.86 + 0.18 * Math.sin(q * 3 + o.R * 40) + 0.1 * Math.sin(q * 7 + o.x * 30)) + (fbm(wx * 6, wy * 6, seed + 13701, 2) - 0.5) * 0.05; };
const flowHit = (angles, dx, dy, ox, oy, wx, wy, seed, width) => {
  const d = Math.hypot(dx - ox, dy - oy), q = Math.atan2(dy - oy, dx - ox);
  return angles.some((a, i) => {
    const len = 0.22 + hash(i, Math.round(a * 1000), seed + 13802) * 0.26; // поток застывает на разном расстоянии
    if (d > len) return false;
    const wig = (fbm(wx * 4.5 + i * 9, wy * 4.5, seed + 13801 + i, 3) - 0.5) * 2.4 * Math.min(1, d * 5); // извилистое русло
    const df = Math.abs(((q - a - wig / Math.max(0.05, d * 6) + 9.42) % 6.283) - 3.14);
    const w = width * (0.6 + d * 2) * (0.7 + fbm(wx * 6, wy * 6, seed + 13803 + i, 2) * 0.8) * (1 - Math.max(0, (d - len * 0.8) / (len * 0.2)) * 0.8);
    return df * d < w;
  });
};

// 0.47 (fx ≥ 4): 0 в глубине гекса, 1 у границы с чужим биомом — вода сходит на нет плавно, а не обрезается по краю перехода
function edgeFade(hex, own, dx, dy, wx, wy, seed) {
  let t = 0;
  for (let k = 0; k < 6; k++) {
    if (groupOf5(hex.n[k]) === own) continue;
    t = Math.max(t, ramp(edgeDepth(hex, k, dx, dy, wx, wy, seed), -hex.band * 1.3, hex.band * 0.1));
  }
  return t;
}
const NO_POND = new Set(["water", "river", "stream", "stone", "mountain", "lava", "basalt", "cinder", "ice"]);

function local6(own, base, edge, wx, wy, seed, mix, hex, dx, dy, e, m, fx = 0) {
  const cx = wx - dx, cy = wy - dy;
  if (fx >= 4 && (own === "swamp" || own === "mire")) { // 0.47: протоки и окна воды сужаются к краю болота
    if (base === "water" || base === "river" || base === "stream") return null;
    const t = edgeFade(hex, own, dx, dy, wx, wy, seed), g = groupOf5(base);
    const W = own === "mire" ? "bloodwater" : "swampwater", ground = own === "mire" ? "mire" : "mud";
    const pool = fbm(wx * 10, wy * 10, seed + 13100, 3), cw = (0.0045 + 0.003 * noise(wx * 4, wy * 4, seed + 13111)) * (1 - t);
    if (cw > 0.0008 && ridgeWidth((x, y) => fbm(x * 1.7, y * 1.7, seed + 13110, 3), wx, wy) < cw) return W;
    const thr = (own === "mire" ? 0.635 : 0.61) + 0.22 * t;
    if (pool > thr) return W;
    if (pool > thr - 0.045) return g === "swamp" || g === "mire" || base === "grass" || base === "dirt" || t < 0.5 ? ground : null; // топкая кромка вокруг воды
    if (g !== "swamp" && g !== "mire" && base !== "grass" && base !== "dirt") return null; // переходная полоса к соседу
    if (pool < 0.36) return own === "mire" ? "dirt" : "meadow";
    return own === "mire" ? (fbm(wx * 4, wy * 4, seed + 13120, 2) > 0.62 ? "dirt" : "mire") : base === "grass" ? "grass" : "mud";
  }
  if (fx >= 4 && (own === "jungle" || own === "conifer") && !NO_POND.has(base)) { // заводи не режутся переходной полосой
    const t = edgeFade(hex, own, dx, dy, wx, wy, seed);
    if (fbm(wx * 7, wy * 7, seed + 9100, 2) > (own === "jungle" ? 0.87 : 0.88) + 0.1 * t) return "water";
  }
  if (own === "swamp" || own === "mire") {
    if (base === "water" || base === "river" || base === "stream") return null;
    const g = groupOf5(base);
    if (g !== "swamp" && g !== "mire" && base !== "grass" && base !== "dirt") return null; // переходная полоса к соседу
    const W = own === "mire" ? "bloodwater" : "swampwater", ground = own === "mire" ? "mire" : "mud";
    const pool = fbm(wx * 10, wy * 10, seed + 13100, 3);
    if (ridgeWidth((x, y) => fbm(x * 1.7, y * 1.7, seed + 13110, 3), wx, wy) < 0.0045 + 0.003 * noise(wx * 4, wy * 4, seed + 13111)) return W; // извилистые протоки
    if (pool > (own === "mire" ? 0.635 : 0.61)) return W;          // бочаги и окна воды — много мелких, а не одно озеро
    if (pool > 0.565) return ground;    // топкая кромка
    if (pool < 0.36) return own === "mire" ? "dirt" : "meadow"; // сухие островки
    return own === "mire" ? (fbm(wx * 4, wy * 4, seed + 13120, 2) > 0.62 ? "dirt" : "mire") : base === "grass" ? "grass" : "mud";
  }
  if (own === "jungle") {
    if (base !== "jungle") return null;
    if (fbm(wx * 7, wy * 7, seed + 9100, 2) > 0.87) return "water";           // заводь
    if (fbm(wx * 4.5, wy * 4.5, seed + 9001, 2) > 0.69) return "grass";      // поляна
    if (fbm(wx * 3, wy * 3, seed + 13130, 2) > 0.7) return "stone";           // скальные выходы
    return "jungle";
  }
  if (own === "conifer") {
    if (base !== "conifer") return null;
    if (fbm(wx * 7, wy * 7, seed + 9100, 2) > 0.88) return "water";
    if (fbm(wx * 4.5, wy * 4.5, seed + 9001, 2) > 0.7) return "meadow";
    return "conifer";
  }
  if (own === "scorched") {
    if (base !== "scorched") return null;
    const st = scorchStage(cx, cy, seed), r = fbm(wx * 5, wy * 5, seed + 13300, 3);
    if (r < [0.36, 0.43, 0.49, 0.555][st]) return st >= 2 ? "grass" : "dirt"; // земля оживает пятнами
    if (st === 0 && r > 0.62) return "cinder";
    return "scorched";
  }
  if (own === "volcanic") {
    if (groupOf5(base) !== "volcanic") return null;
    if (ridgeWidth((x, y) => fbm(x * 1.3, y * 1.3, seed + 13140, 3), wx, wy) < 0.0022 && fbm(wx * 2, wy * 2, seed + 13141, 2) > 0.52) return "lava"; // светящиеся трещины
    return base;
  }
  if (own === "volcano") {
    const v = volcanoInfo(cx, cy, seed), h = volcanoHeight(v, dx, dy);
    if (h <= 0) return groupOf5(base) === "volcano" ? "basalt" : null;
    const c0 = v.cones[0], d0 = Math.hypot(dx - c0.x, dy - c0.y);
    for (const c of v.cones) if (Math.hypot(dx - c.x, dy - c.y) < c.crater * 0.82) // кратер
      return v.kind === "active" || (v.kind === "multi" && c === c0) ? "lava" : v.kind === "extinct" ? "water" : v.kind === "dormant" ? (fbm(wx * 9, wy * 9, seed + 13150, 2) > 0.6 ? "lava" : "basalt") : "rubble";
    if ((v.kind === "active" || v.kind === "multi") && d0 > c0.crater && flowHit(v.flows, dx, dy, c0.x, c0.y, wx, wy, seed, 0.012)) return "lava";
    if (v.kind === "dormant" && d0 > c0.crater && flowHit(v.flows, dx, dy, c0.x, c0.y, wx, wy, seed, 0.014)) return "basalt";
    if (h < 0.18 && fbm(wx * 8, wy * 8, seed + 13160, 2) > 0.74) return v.kind === "extinct" ? "grass" : "water"; // горячие источники у подножия
    if (h > 0.55) return fbm(wx * 6, wy * 6, seed + 13170, 2) > 0.55 ? "cinder" : "basalt";
    const g = fbm(wx * 5, wy * 5, seed + 13180, 2);
    return g > 0.6 ? "cinder" : h < 0.3 && v.kind === "extinct" && g < 0.47 ? "grass" : h < 0.2 && g < 0.4 ? "dirt" : "basalt";
  }
  if (own === "lavaisle") {
    if (edge && groupOf5(base) !== "water" && groupOf5(base) !== "lavaisle") return base; // переход к соседней суше
    const L = lavaIsles(cx, cy, seed);
    for (const o of L.isles) {
      const d = Math.hypot(dx - o.x, dy - o.y), R = isleEdge(o, dx, dy, wx, wy, seed);
      if (d > R) continue;
      if (d > R - 0.025) return "cinder"; // чёрный песок
      if (o.main) {
        if (d < 0.045) return L.active ? "lava" : "basalt";
        if (L.active && flowHit(L.flows, dx, dy, o.x, o.y, wx, wy, seed, 0.01)) return "lava";
      }
      const n = fbm(wx * 6, wy * 6, seed + 13190, 2);
      return n > 0.64 ? "grass" : n < 0.38 ? "cinder" : "basalt";
    }
    return "water";
  }
  if (own === "mistisle") {
    if (edge && groupOf5(base) !== "water" && groupOf5(base) !== "mistisle") return base;
    for (const o of mistIslands(cx, cy, seed)) {
      const d = Math.hypot(dx - o.x, dy - o.y), R = isleEdge(o, dx, dy, wx, wy, seed);
      if (d > R) continue;
      const n = fbm(wx * 6, wy * 6, seed + 13200 + o.seed, 2);
      return o.level >= 4 ? (n > 0.55 ? "stone" : "grass") : n > 0.6 ? "forest" : n < 0.36 ? "stone" : "grass";
    }
    return "water";
  }
  return null;
}
