// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Мёртвые земли: мёртвые поселения, погосты в глуши, бродячая нежить и тексты. Без Foundry — тестируется в Node.
import { T } from "./gen.js";
import { seeded, pick, between } from "./rng.js";
import { ruin } from "./places.js";

const PASSABLE = new Set([T.ash, T.deadwood, T.grass, T.forest, T.dirt, T.desert, T.sand, T.meadow, T.garden, T.snow, T.road, T.plaza, T.dfloor, T.floor, T.floor2, T.bones]);
const SOIL = new Set([T.ash, T.deadwood, T.dirt, T.grass, T.meadow, T.garden]);

// Случайные проходимые клетки на расстоянии r0..r1 от точки
function scatter(m, rand, count, r0, r1, [cx, cy] = [m.N >> 1, m.N >> 1]) {
  const out = [], used = new Set();
  for (let n = 0; n < count * 60 && out.length < count; n++) {
    const a = rand() * Math.PI * 2, d = r0 + rand() * (r1 - r0);
    const x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d);
    if (x < 2 || y < 2 || x >= m.N - 2 || y >= m.N - 2 || !PASSABLE.has(m.at(x, y)) || used.has(`${x},${y}`)) continue;
    used.add(`${x},${y}`); out.push([x, y]);
  }
  return out;
}

function graveyard(m, x, y, w, h) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (!SOIL.has(m.at(x + i, y + j))) continue;
    const edge = i === 0 || j === 0 || i === w - 1 || j === h - 1;
    if (edge && Math.abs(i - (w >> 1)) > 1) m.put(x + i, y + j, T.fence, true);
    else m.put(x + i, y + j, !edge && i % 3 === 2 && j % 4 === 2 ? T.grave : T.ash, true);
  }
}
function boneField(m, rand, x, y, r) {
  for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(i, j) < r && SOIL.has(m.at(x + i, y + j)) && rand() < 0.18) m.put(x + i, y + j, T.bones, true);
}

// ---------------------------------------------------------------- Мёртвое поселение
export function deaden(m, seed) {
  const rand = seeded(m.N, 31, seed + 6700), mid = m.N >> 1, city = m.kind === "city";
  const people = m.npc.slice(); // бывшие жители встают там же, где жили
  ruin(m, seed);
  // поля стали кладбищами, сады и луга — пеплом
  for (let y = 0; y < m.N; y++) for (let x = 0; x < m.N; x++) {
    const t = m.at(x, y);
    if (t === T.field || t === T.crop) m.put(x, y, x % 3 === 1 && y % 4 === 1 ? T.grave : T.ash);
    else if (t === T.garden || t === T.meadow || t === T.grass || t === T.hay) m.put(x, y, T.ash);
    else if (t === T.forest) m.put(x, y, T.deadwood);
  }
  // алтарь мёртвого огня на главной площади
  const [ax, ay] = m.places.market ?? m.places.well ?? [mid, mid];
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
    const d = Math.hypot(i, j);
    if (d < 1.5) m.put(ax + i, ay + j, T.altar, true); else if (d < 3.5) m.put(ax + i, ay + j, T.dfloor, true);
  }
  for (const [i, j] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) m.put(ax + i, ay + j, T.soulfire, true);
  m.places.altar = [ax, ay];
  for (const [x, y] of scatter(m, rand, city ? 14 : 7, 15, city ? 110 : 60)) boneField(m, rand, x, y, between(rand, 2, 5));

  // кто где стоит
  const cap = city ? 60 : 26, list = [];
  const guards = people.filter(n => n.role === "guard").slice(0, 10);
  const folk = people.filter(n => n.role !== "guard" && n.job !== "ruler").sort(() => rand() - 0.5);
  for (const n of guards) list.push({ x: n.x, y: n.y, tier: "elite" });
  for (const n of folk.slice(0, cap - guards.length - 8)) list.push({ x: n.x, y: n.y, tier: n.job === "priest" || rand() < 0.1 ? "elite" : "minion" });
  for (const [x, y] of scatter(m, rand, 8, 5, 25, [ax, ay])) list.push({ x, y, tier: "minion" }); // паства у алтаря
  const keep = people.find(n => n.job === "ruler");
  const [lx, ly] = keep ? [keep.x, keep.y] : scatter(m, rand, 1, 4, 9, [ax, ay])[0] ?? [ax, ay + 4];
  list.push({ x: lx, y: ly, tier: "lord", slot: "lord" });
  list.push(...scatter(m, rand, 2, 3, 7, [lx, ly]).map(([x, y]) => ({ x, y, tier: "elite" }))); // свита
  m.undead = list.map((u, i) => ({ slot: `u${i}`, ...u }));
  if (!m.places.keep) m.places.keep = [lx, ly];
}

// ---------------------------------------------------------------- Глушь мёртвых земель
export function deadWilds(m, seed) {
  const rand = seeded(m.N, 41, seed + 6800), N = m.N;
  m.wild ??= [];
  const kinds = ["graveyard", "bones", "obelisk", "pit"];
  for (let n = 0, made = 0, target = between(rand, 2, 4); n < 200 && made < target; n++) {
    const x = between(rand, 50, N - 90), y = between(rand, 50, N - 90), kind = pick(rand, kinds);
    if (!m.canBuild(x, y, 24, 18, 2)) continue;
    const cx = x + 12, cy = y + 9;
    if (kind === "graveyard") graveyard(m, x, y, 24, 18);
    else if (kind === "bones") boneField(m, rand, cx, cy, 10);
    else if (kind === "obelisk") {
      m.fill(cx - 1, cy - 1, 3, 3, T.altar);
      for (let k = 0; k < 6; k++) m.fill(Math.round(cx + Math.cos(k * 1.047) * 6), Math.round(cy + Math.sin(k * 1.047) * 6), 1, 1, k % 2 ? T.soulfire : T.ruin);
    } else {
      for (let j = -5; j <= 5; j++) for (let i = -7; i <= 7; i++) { const d = Math.hypot(i / 7, j / 5); if (d < 0.7) m.put(cx + i, cy + j, T.pit, true); else if (d < 1) m.put(cx + i, cy + j, T.bones, true); }
    }
    m.wild.push({ kind, x: cx, y: cy + (kind === "pit" ? 6 : 0) }); made++;
  }
  // стаи нежити: часть у погостов, часть бродит поодиночке
  const spots = [];
  for (const w of m.wild) spots.push(...scatter(m, rand, 4, 3, 12, [w.x, w.y]));
  spots.push(...scatter(m, rand, Math.max(6, 22 - spots.length), 30, N / 2 - 10));
  m.undead = spots.map(([x, y], i) => ({ slot: `u${i}`, x, y, tier: i % 7 === 3 ? "elite" : "minion" }));
}

// ---------------------------------------------------------------- Бродячая нежить на живых землях
export function wanderers(m, seed, settled, ruined) {
  const rand = seeded(m.N, 51, seed + 6900 + m.start[0] * 7 + m.start[1]);
  const count = ruined ? between(rand, 7, 11) : between(rand, settled ? 2 : 1, 4);
  // у живых поселений — только на дальних окраинах, чтобы не резали жителей
  const r0 = ruined ? 10 : !settled ? 40 : m.kind === "city" ? 190 : 140;
  m.undead = scatter(m, rand, count, r0, ruined ? 120 : 240)
    .filter(([x, y]) => Math.hypot(x - m.start[0], y - m.start[1]) > 25)
    .map(([x, y], i) => ({ slot: `u${i}`, x, y, tier: ruined && i === 0 ? "elite" : "minion" }));
}

// ---------------------------------------------------------------- Почему город умер
export const THEMES = {
  plague: { re: /zombie|зомби|ghoul|гуль|ghast|гаст|вурдалак|упыр/i, title: "Гнилой Пастырь", cause: "Мор выкосил всех за одну зиму, а хоронить стало некому.", sign: "Над улицами стоит сладковатый смрад.", weak: "Огонь и освящённая вода: алтарь на площади питается заразой, и его можно выжечь.", rumor: "Из тех ворот никто не выходил здоровым." },
  war: { re: /skeleton|скелет|wight|умертви|death knight|рыцар[ья] смерти/i, title: "Костяной Воевода", cause: "Осада кончилась резнёй, и павшие по сей день держат оборону.", sign: "По ночам слышен лязг оружия и команды без голоса.", weak: "Воевода всё ещё чтит воинскую клятву: его знамя или родовой меч могут заставить его выслушать героев.", rumor: "Говорят, стража у ворот до сих пор сменяется по часам." },
  curse: { re: /shadow|тень|spect(er|re)|призрак|ghost|привидени|wraith|will-o|огон[её]к|banshee|банши/i, title: "Плачущая Тень", cause: "Правитель нарушил клятву, и проклятие забрало всех разом, за столами и в постелях.", sign: "Здесь холодно даже в полдень, а эхо отвечает чужим голосом.", weak: "Проклятие держится на нарушенной клятве: найдите её текст в замке и исполните обещанное.", rumor: "Кто заночует у стен, слышит, как его зовут по имени." },
  tomb: { re: /mumm|муми|skeleton|скелет|wight|умертви/i, title: "Пробуждённый Царь", cause: "Колодцы рыли слишком глубоко и вскрыли гробницы тех, кто жил здесь раньше.", sign: "Из трещин в мостовой сыплется древний песок.", weak: "Царь ищет украденную погребальную маску: вернуть её — значит усыпить всё его войско.", rumor: "Там, по слухам, золото лежит прямо на мостовой. Только оно чужое." },
  blood: { re: /vampir|вампир|zombie|зомби|ghoul|гуль/i, title: "Ночной Наместник", cause: "Новый наместник принимал только по ночам, и город пустел дом за домом.", sign: "Все зеркала разбиты, а ставни забиты снаружи.", weak: "Дневной свет и текущая вода. Гроб наместника спрятан под замком.", rumor: "Торговцы видели свет в замке и слышали музыку." }
};
const LORDS = ["Мораг", "Велемир", "Ашен", "Калдрис", "Нерида", "Сивор", "Ульрах", "Мирцея"];

export function deadLore({ kind, seed, col, row, name }) {
  const r = seeded(col, row, seed + 6660), city = kind === "city";
  const id = pick(r, Object.keys(THEMES)), t = THEMES[id], who = pick(r, LORDS), years = between(r, 3, 200);
  const lord = { display: `${t.title} | ${who}`, pub: `<p>Владыка мёртвого ${city ? "города" : "селения"} ${name}.</p>`,
    bio: `<h2>${who}, ${t.title}</h2><p>${t.cause}</p><p><strong>Слабость:</strong> ${t.weak}</p>` };
  return {
    theme: id, lord,
    about: `<h2>${name}</h2><p><em>${city ? "Мёртвый город" : "Мёртвая деревня"}. Живых здесь нет уже ${years} лет.</em></p><p>${t.sign}</p>`,
    talk: `<h2>Слухи</h2><ul><li>${t.rumor}</li><li>Мёртвые не уходят далеко от своих стен, пока их кто-то держит.</li></ul>`,
    gm: `<h2>Для мастера</h2><p><strong>Что случилось:</strong> ${t.cause}</p><p><strong>Владыка:</strong> ${who}, ${t.title}. Он в замке или у алтаря, при нём свита.</p>
<p><strong>Как одолеть:</strong> ${t.weak}</p><p><strong>Очищение:</strong> после гибели владыки модуль предложит упокоить всю оставшуюся здесь нежить.</p><hr><h3>Хроника событий</h3><div class="pw-log"></div>`
  };
}
