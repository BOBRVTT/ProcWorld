// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Отрисовка новых биомов (0.41): растительность болот, топей, джунглей и хвойных лесов, выжженная земля, вулканы, лава,
// уступы гор, верёвочные мосты, айсберги, туман над островами, реквизит построек. Всё векторное (как art.js): своих картинок нет.
import { T, hash, D5, PALETTE } from "./gen.js";

const shade = (c, f) => { const k = v => Math.min(255, v * f) | 0; return (k(c >> 16 & 255) << 16) | (k(c >> 8 & 255) << 8) | k(c & 255); };
const mixC = (a, b, f) => { const k = s => (a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * f | 0; return (k(16) << 16) | (k(8) << 8) | k(0); };
const blob = (p, c, x, y, r, seed, n = 12, a = 1, sq = 1) => { const pts = []; for (let i = 0; i < n; i++) { const k = r * (0.8 + 0.34 * hash(i, seed, 5)), q = i / n * Math.PI * 2; pts.push(x + Math.cos(q) * k, y + Math.sin(q) * k * sq); } p.p(c, pts, a); };
const rot = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return (u, v) => [x + u * c - v * s, y + u * s + v * c]; };
const poly = (p, c, f, pts, a = 1) => p.p(c, pts.flatMap(([u, v]) => f(u, v)), a);
const star = (p, c, cx, cy, r, k, inner, a = 1, ang = 0) => { const pts = []; for (let i = 0; i < k * 2; i++) { const q = ang + i / (k * 2) * Math.PI * 2, l = i % 2 ? r * inner : r; pts.push(cx + Math.cos(q) * l, cy + Math.sin(q) * l); } p.p(c, pts, a); };

// Тонкая ломаная заданной ширины (полоса из четырёхугольников)
export function line(p, c, pts, w, a = 1) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l * w / 2, ny = (bx - ax) / l * w / 2;
    p.p(c, [ax + nx, ay + ny, bx + nx, by + ny, bx - nx, by - ny, ax - nx, ay - ny], a);
  }
}
// Трещина в земле: тонкая извилистая линия с ответвлением (вместо прежнего тёмного «наконечника стрелы»)
export function crack(p, c, x, y, h, k, a = 0.7) {
  const pts = [[x + 0.1 + k * 0.3, y + 0.15], [x + 0.35 + h * 0.2, y + 0.42], [x + 0.55, y + 0.5 + k * 0.15], [x + 0.85 - h, y + 0.8]];
  line(p, c, pts, 0.05, a);
  line(p, c, [pts[2], [x + 0.9, y + 0.45 + k * 0.2]], 0.035, a * 0.8);
}
export const WATER6 = new Set([T.swampwater, T.bloodwater]);
export const CALM = t => t === T.river || t === T.stream || t === T.swampwater || t === T.bloodwater;
// Спокойная ли вода в клетке: река, ручей, болото, озеро (не море)
export const calmAt = (m, x, y) => { const t = m.at(x, y); if (CALM(t)) return true; return t === T.water && !(m.sea && m.sea[y * m.N + x]); };

// ---------------------------------------------------------------- Цвет земли
// Ярусы гор и вулкана: чем выше, тем светлее и холоднее тон; на выжженной земле — пепел светлеет к поздним стадиям
export function tone6(m, t, x, y, c) {
  if (m.elev) { const e = m.elev[Math.max(0, Math.min(m.N - 1, y)) * m.N + Math.max(0, Math.min(m.N - 1, x))]; c = mixC(shade(c, 0.8 + e * 0.085), 0xc8d4e4, e * 0.045); } // ярусы: выше — светлее и холоднее
  if (t === T.scorched && m.stage !== undefined) c = mixC(c, 0x6b6660, m.stage * 0.12);
  if (t === T.water && m.coldSea && m.sea?.[y * m.N + x]) c = mixC(c, 0x8fb8cc, 0.35); // холодная вода светлее и серее
  return c;
}
export function wetTone6(m, t) {
  if (t === T.swampwater) return mixC(PALETTE[t], m.dead ? 0x2c3f31 : PALETTE[t], 0.5);
  return PALETTE[t];
}

// ---------------------------------------------------------------- Мелкие детали земли
export function surface6(m, p, t, x, y, h, k) {
  if (t === T.lava) { // корка и светящиеся прожилки
    if (h < 0.3) p.p(0x3a1a12, [x + k * 0.5, y + 0.2, x + 0.5 + k * 0.3, y + 0.35, x + 0.8, y + 0.7, x + 0.35, y + 0.6], 0.55);
    if (h > 0.7) p.c(0xffd24a, x + k, y + (h * 13) % 1, 0.12, 0.9);
    if (h > 0.93) p.c(0xfff2a8, x + k * 0.7 + 0.15, y + 0.5, 0.07);
    return true;
  }
  if (t === T.swampwater || t === T.bloodwater) {
    if (h < 0.05) p.c(t === T.bloodwater ? 0xb04038 : 0x7a8f62, x + k, y + h * 12, 0.12, 0.7); // ряска, пузыри
    else if (h > 0.97) p.r(t === T.bloodwater ? 0xd0605a : 0x9fb88a, x + k * 0.5, y + 0.5, 0.4, 0.04, 0.5);
    return true;
  }
  if (t === T.mud || t === T.mire) {
    if (h < 0.12) p.c(shade(PALETTE[t], k < 0.5 ? 0.78 : 1.15), x + k, y + h * 6, 0.1 + h * 0.4, 0.7);
    else if (h > 0.985) p.c(t === T.mire ? 0x8a2a24 : 0x4a5a3a, x + k, y + 0.4, 0.2, 0.6);
    return true;
  }
  if (t === T.jungle || t === T.conifer) {
    if (h < 0.2) for (const i of [-0.12, 0, 0.12]) p.p(shade(PALETTE[t], 0.72), [x + k + i, y + 0.7, x + k + i * 2, y + 0.32, x + k + i + 0.06, y + 0.7]);
    else if (t === T.conifer && h < 0.34) p.r(0x6a5638, x + k * 0.8, y + h * 2, 0.22, 0.04, 0.6); // хвоя
    return true;
  }
  if (t === T.scorched || t === T.cinder) {
    if (h < 0.1) crack(p, 0x1e1a19, x, y, h, k, 0.6);
    else if (h < 0.24) p.c(shade(PALETTE[t], k < 0.5 ? 0.7 : 1.3), x + k, y + h * 3, 0.07);
    else if (t === T.scorched && (m.stage ?? 0) === 0 && h > 0.985) { p.c(0xff7a2a, x + k, y + 0.5, 0.25, 0.35); p.c(0xffc04a, x + k, y + 0.5, 0.08); } // тлеющие угли
    else if (t === T.scorched && (m.stage ?? 0) >= 2 && h > 0.9) for (const i of [-0.1, 0, 0.1]) p.p(0x5c8f3c, [x + k + i, y + 0.7, x + k + i * 2, y + 0.4, x + k + i + 0.05, y + 0.7]);
    return true;
  }
  if (t === T.basalt) { // шестигранная отдельность базальта
    if (h < 0.12) { const pts = []; for (let i = 0; i < 6; i++) { const q = i * 1.047 + k, r = 0.22 + 0.12 * hash(i, Math.round(h * 1e4), 7); pts.push(x + 0.5 + Math.cos(q) * r, y + 0.5 + Math.sin(q) * r); } p.p(shade(PALETTE[t], k < 0.5 ? 1.12 : 0.9), pts, 0.35); } // 0.42: мягче, без ровной сетки шестиугольников
    else if (h > 0.96) crack(p, 0x1e1a19, x, y, h, k, 0.45);
    return true;
  }
  if (t === T.trail || t === T.steps) {
    if (t === T.steps) { p.r(0x6e6252, x, y + 0.45, 1, 0.08, 0.7); p.r(0xcfc3ad, x, y + 0.53, 1, 0.05, 0.6); }
    else if (h < 0.3) p.c(shade(PALETTE[t], k < 0.5 ? 0.8 : 1.15), x + k, y + h * 3, 0.06 + h * 0.08);
    return true;
  }
  if (t === T.seabed || t === T.seagrass || t === T.abyss || t === T.coral) {
    if (h < 0.15) p.c(shade(PALETTE[t], k < 0.5 ? 0.85 : 1.12), x + k, y + h * 6, 0.08 + h * 0.3, 0.6);
    else if (t === T.seabed && h > 0.97) p.p(0xa89870, [x + k * 0.6, y + 0.3, x + 0.9, y + 0.5, x + k * 0.6, y + 0.7], 0.6); // рябь песка
    return true;
  }
  return false;
}

// ---------------------------------------------------------------- Растительность и мелкие объекты (украшения D5 с номерами 47+)
export function nature6(m, top, ground, kind, x, y, cx, cy, size, n, ang, h, k) {
  switch (kind) {
    case D5.willow: { const r = 0.85 * size + 0.3; blob(top, 0x000000, cx + 0.3, cy + 0.35, r, n, 14, 0.2);
      for (let i = 0; i < 12; i++) { const q = i / 12 * 6.283; poly(top, i % 2 ? 0x5c7f3a : 0x6f9446, rot(cx, cy, q), [[0, -0.08], [r * 1.05, -0.03], [r * 1.12, 0.06], [0, 0.08]]); }
      blob(top, 0x7fa24f, cx - 0.06, cy - 0.06, r * 0.45, n + 1, 10); break; }
    case D5.swamptree: { const r = 0.6 * size + 0.2; // болотный кипарис: тёмная крона, корни-колени
      for (let i = 0; i < 5; i++) { const q = i * 1.256 + h; ground.c(0x4a3a28, cx + Math.cos(q) * r * 0.8, cy + Math.sin(q) * r * 0.8, 0.1); }
      blob(top, 0x000000, cx + 0.25, cy + 0.3, r, n, 12, 0.2); blob(top, 0x2e4a2e, cx, cy, r, n); blob(top, 0x46653d, cx - 0.08, cy - 0.1, r * 0.65, n + 1);
      for (let i = 0; i < 5; i++) top.p(0x8a9a78, [cx + (hash(i, n, 3) - 0.5) * r, cy + (hash(n, i, 4) - 0.5) * r, cx + (hash(i, n, 3) - 0.5) * r + 0.04, cy + (hash(n, i, 4) - 0.5) * r + 0.45, cx + (hash(i, n, 3) - 0.5) * r - 0.04, cy + (hash(n, i, 4) - 0.5) * r + 0.45], 0.7); // мох-бородач
      break; }
    case D5.bloodtree: { const r = 0.65 * size + 0.25; // тёмная кора, красная листва
      blob(top, 0x000000, cx + 0.3, cy + 0.35, r, n, 14, 0.25); blob(top, 0x2a1216, cx, cy, r * 1.02, n); blob(top, 0x7a1a1e, cx, cy, r * 0.92, n + 1); blob(top, 0xa8282a, cx - 0.1, cy - 0.12, r * 0.6, n + 2); blob(top, 0xd0463c, cx - 0.2, cy - 0.24, r * 0.26, n + 3);
      for (let i = 0; i < 3; i++) { const q = i * 2.1 + h * 3; ground.p(0x2a1a18, [cx, cy, cx + Math.cos(q) * r * 1.3, cy + Math.sin(q) * r * 1.3, cx + Math.cos(q + 0.15) * r * 1.2, cy + Math.sin(q + 0.15) * r * 1.2]); }
      break; }
    case D5.redbush: blob(top, 0x000000, cx + 0.12, cy + 0.15, 0.36 * size, n, 10, 0.2); blob(top, 0x5a1418, cx, cy, 0.36 * size, n, 10); blob(top, 0x9a2a2a, cx - 0.07, cy - 0.07, 0.22 * size, n + 1, 9); break;
    case D5.roots: { // 0.46: корни — тонкие изогнутые плети, вылезающие из земли (раньше — тёмный «крест» из клиньев)
      const col = m.at(x, y) === T.mire ? 0x4a2a22 : 0x4b3a26;
      for (let i = 0; i < 3; i++) {
        const q = ang + i * 2.1 + hash(i, n, 7) * 0.6, l = 0.35 + hash(i, n, 6) * 0.3, bend = (hash(i, n, 8) - 0.5) * 0.9;
        line(ground, col, [[cx, cy], [cx + Math.cos(q) * l * 0.5, cy + Math.sin(q) * l * 0.5], [cx + Math.cos(q + bend) * l, cy + Math.sin(q + bend) * l]], 0.045, 0.75);
      }
      ground.c(col, cx, cy, 0.07, 0.75);
      break;
    }
    case D5.lily: { const red = m.at(x, y) === T.bloodwater; for (const [a, b, r] of [[0, 0, 0.22], [0.3, 0.2, 0.16], [-0.25, 0.25, 0.13]]) { ground.c(red ? 0x5a2a20 : 0x3f7a32, cx + a, cy + b, r); ground.p(red ? 0x3a1a14 : 0x2f5a26, [cx + a, cy + b, cx + a + r, cy + b - 0.04, cx + a + r, cy + b + 0.04]); }
      if (h > 0.6) { top.c(red ? 0xe8e0d0 : 0xf0b8d0, cx + 0.02, cy - 0.02, 0.1); top.c(0xffe46a, cx + 0.02, cy - 0.02, 0.04); } break; }
    case D5.moss: blob(ground, 0x4f7a3a, cx, cy, 0.35 * size, n, 10, 0.55, 0.7); break;
    case D5.bigtree: { const r = 1.05 * size + 0.5; // исполин джунглей: широкая крона, корни-подпорки
      blob(top, 0x000000, cx + 0.45, cy + 0.5, r, n, 16, 0.25); blob(top, 0x1c4a20, cx, cy, r, n, 16); blob(top, 0x2d6a2a, cx - 0.15, cy - 0.15, r * 0.75, n + 1, 14); blob(top, 0x46883a, cx - 0.3, cy - 0.32, r * 0.42, n + 2, 12);
      for (let i = 0; i < 5; i++) top.c(0x5f9e48, cx + (hash(i, n, 2) - 0.5) * r * 1.2, cy + (hash(n, i, 3) - 0.5) * r * 1.2, 0.18, 0.8); break; }
    case D5.jpalm: { const f = rot(cx, cy, ang); for (let i = 0; i < 7; i++) { const q = i * 0.9; poly(top, i % 2 ? 0x3f8a3a : 0x2e6f2c, f, [[0, 0], [Math.cos(q) * 1.1 * size, Math.sin(q) * 1.1 * size], [Math.cos(q + 0.22) * 0.9 * size, Math.sin(q + 0.22) * 0.9 * size]]); } top.c(0x6a4a2a, cx, cy, 0.13); break; }
    case D5.liana: for (let i = 0; i < 3; i++) { const q = ang + i * 2; top.p(0x3d7a2e, [cx, cy, cx + Math.cos(q) * 1.2, cy + Math.sin(q) * 1.2 + 0.2, cx + Math.cos(q) * 1.2 + 0.05, cy + Math.sin(q) * 1.2 + 0.25], 0.8); top.c(0x5aa84a, cx + Math.cos(q) * 0.6, cy + Math.sin(q) * 0.6, 0.08); } break;
    case D5.giantmush: { const c = h > 0.5 ? 0xc8643c : 0xd6b46a, r = 0.7 * size; top.c(0x000000, cx + 0.2, cy + 0.25, r, 0.25); top.c(shade(c, 0.7), cx, cy, r); top.c(c, cx - 0.05, cy - 0.05, r * 0.85); for (let i = 0; i < 5; i++) top.c(0xf6ecd8, cx + (hash(i, n, 7) - 0.5) * r, cy + (hash(n, i, 8) - 0.5) * r, 0.08); break; }
    case D5.spruce: case D5.fir: case D5.cedar: { // хвойные: ель — узкая звезда, пихта — ярусы, кедр — широкая тёмная крона
      const r = (kind === D5.cedar ? 0.85 : kind === D5.fir ? 0.55 : 0.62) * size + 0.2, f = rot(cx, cy, ang);
      blob(top, 0x000000, cx + 0.3, cy + 0.35, r, n, 10, 0.22);
      const cols = kind === D5.cedar ? [0x173826, 0x22492f, 0x31603c] : kind === D5.fir ? [0x1a4030, 0x24543c, 0x2f6a48] : [0x143424, 0x1d4530, 0x28583b];
      const points = kind === D5.fir ? 7 : kind === D5.cedar ? 11 : 9;
      for (let i = 0; i < 3; i++) { const rr = r * (1 - i * 0.27), pts = []; for (let j = 0; j < points * 2; j++) { const q = j / (points * 2) * Math.PI * 2, l = rr * (j % 2 ? (kind === D5.cedar ? 0.78 : 0.55) : 1); pts.push([Math.cos(q) * l, Math.sin(q) * l]); } poly(top, cols[i], f, pts); }
      top.c(0x3b2815, cx, cy, 0.06); break; }
    case D5.needles: for (let i = 0; i < 6; i++) ground.r(0x7a6040, x + hash(i, n, 9) * 0.9, y + hash(n, i, 10) * 0.9, 0.16, 0.03, 0.7); break;
    case D5.charred: { // обгоревший ствол: чёрные сучья, угли у корней
      const limb = (ax, ay, bx, by, w) => { const l = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / l * w, ny = (bx - ax) / l * w; top.p(0x16120f, [ax + nx, ay + ny, bx, by, ax - nx, ay - ny]); };
      for (let i = 0; i < 4; i++) { const q = i * 1.57 + h * 5, r = 0.4 + hash(i, n, 3) * 0.45; limb(cx, cy, cx + Math.cos(q) * r, cy + Math.sin(q) * r, 0.1); }
      top.c(0x1a1512, cx, cy, 0.18); if ((m.stage ?? 0) === 0 && h > 0.6) top.c(0xff6a2a, cx + 0.05, cy + 0.05, 0.06); break; }
    case D5.fallen: { const f = rot(cx, cy, ang); poly(top, 0x16120f, f, [[-0.9, -0.15], [0.9, -0.15], [0.9, 0.15], [-0.9, 0.15]]); poly(top, 0x3a2a22, f, [[-0.7, -0.05], [0.7, -0.05], [0.7, 0.03], [-0.7, 0.03]], 0.6); break; }
    case D5.ember: if ((m.stage ?? 0) === 0) { ground.c(0xff6a2a, cx, cy, 0.4, 0.15); ground.c(0xff8a3a, cx, cy, 0.12); ground.c(0xffd06a, cx, cy, 0.05); } else ground.c(0x2a2420, cx, cy, 0.2, 0.6); break;
    case D5.sapling: if ((m.stage ?? 0) >= 1) { const r = 0.18 + (m.stage ?? 1) * 0.08; blob(top, 0x3f7a32, cx, cy, r, n, 8); blob(top, 0x6aa84a, cx - 0.04, cy - 0.04, r * 0.55, n + 1, 7); } break;
    case D5.basaltcol: { // столбы базальта: шестигранники разной высоты
      for (let i = 0; i < 3; i++) { const px = cx + (i - 1) * 0.32, py = cy + (i % 2) * 0.2, r = 0.2; const pts = []; for (let j = 0; j < 6; j++) { const q = j * 1.047; pts.push(px + Math.cos(q) * r, py + Math.sin(q) * r); }
        top.p(0x1a181b, pts.map((v, j) => v + (j % 2 ? 0.12 : 0.08))); top.p(0x46424a, pts); top.p(0x5e5a63, pts.map((v, j) => j % 2 ? py + (v - py) * 0.5 - 0.03 : px + (v - px) * 0.5 - 0.03)); }
      break; }
    case D5.vent: { ground.c(0x1a1716, cx, cy, 0.18); ground.c(0xff7a2a, cx, cy, 0.06, 0.8); for (let i = 0; i < 4; i++) top.c(0xe8eef2, cx + i * 0.15, cy - i * 0.4, 0.3 + i * 0.16, 0.22 - i * 0.04); break; } // пар
    case D5.sparse: for (let i = 0; i < 4; i++) { const bx = cx + (i - 1.5) * 0.09, lean = (hash(i, n, 17) - 0.5) * 0.25; ground.p(i % 2 ? 0x6a7a3a : 0x55662e, [bx - 0.03, cy + 0.15, bx + lean, cy - 0.2 - hash(n, i, 18) * 0.12, bx + 0.03, cy + 0.15], 0.85); } break; // 0.42: пучок травинок, а не «вертушка»
    case D5.kelp: for (let i = 0; i < 4; i++) { const bx = x + 0.15 + hash(i, n, 13) * 0.7, by = y + 0.85; top.p(i % 2 ? 0x3f7a4a : 0x5a8a3a, [bx - 0.05, by, bx + Math.sin(h * 6 + i) * 0.25, by - 0.9, bx + 0.05, by], 0.85); } break;
    case D5.coralfan: { const c = [0xe8735a, 0xd95a8a, 0xf2a83a, 0x9a6ad0][(h * 4) | 0]; star(top, shade(c, 0.7), cx, cy, 0.45 * size, 6, 0.4, 1, ang); star(top, c, cx - 0.03, cy - 0.03, 0.32 * size, 6, 0.45, 1, ang + 0.3); top.c(shade(c, 1.3), cx, cy, 0.08); break; }
    case D5.shell: top.p(0xf0e2c8, [cx - 0.15, cy + 0.1, cx, cy - 0.15, cx + 0.15, cy + 0.1]); top.r(0xc8b08a, cx - 0.12, cy + 0.05, 0.24, 0.04, 0.8); break;
    case D5.glowweed: { const c = h > 0.5 ? 0x55f0e0 : 0x8ab0ff; top.c(c, cx, cy, 0.6, 0.12); for (let i = 0; i < 3; i++) top.p(c, [cx + i * 0.12 - 0.12, cy + 0.3, cx + i * 0.12 - 0.1 + Math.sin(i + h) * 0.15, cy - 0.4, cx + i * 0.12 - 0.08, cy + 0.3], 0.8); break; }
    case D5.stalag: top.p(0x3a4a5a, [cx - 0.3, cy + 0.3, cx, cy - 0.5, cx + 0.3, cy + 0.3]); top.p(0x5a6a7a, [cx - 0.12, cy + 0.2, cx, cy - 0.4, cx + 0.05, cy + 0.2]); break;
    case D5.bubble: for (let i = 0; i < 3; i++) ground.c(m.at(x, y) === T.mire || m.at(x, y) === T.bloodwater ? 0xb0504a : 0x8a9a6a, x + hash(i, n, 15), y + hash(n, i, 16), 0.05 + hash(i, i, n) * 0.06, 0.7); break;
    case D5.totem: totem(top, cx, cy); break;
    default: return false;
  }
  return true;
}
function totem(t, x, y) { // костяной тотем: шест, черепа, перья
  t.c(0x000000, x + 0.15, y + 0.2, 0.3, 0.2); t.r(0x4a3a2a, x - 0.08, y - 0.9, 0.16, 1.1);
  for (const [dy, r] of [[-0.85, 0.2], [-0.45, 0.17]]) { t.c(0xe3ddc9, x, y + dy, r); t.c(0x2a2422, x - 0.06, y + dy, 0.04); t.c(0x2a2422, x + 0.06, y + dy, 0.04); }
  t.p(0x8a2a24, [x + 0.1, y - 0.6, x + 0.45, y - 0.75, x + 0.15, y - 0.5]);
}

// ---------------------------------------------------------------- Уступы гор и вулкана (стенка, тень, светлая кромка)
export function cliffs6(p, sh, list, all = list) {
  // 0.42: стыки ломаной — клин между соседними кусками, иначе на изгибе уступа видна щель
  const key = q => `${Math.round(q[0] * 20)},${Math.round(q[1] * 20)}`, starts = new Map();
  for (const c of all) starts.set(key(c.a), c);
  for (const c of list) {
    const nb = starts.get(key(c.b));
    if (!nb || nb === c || nb.steep !== c.steep) continue;
    const P = c.b, FH = c.steep ? 1.15 + Math.max(c.k, nb.k) * 0.22 : 0.7, n1 = [c.nx, c.ny], n2 = [nb.nx, nb.ny];
    if (n1[0] * n2[0] + n1[1] * n2[1] > 0.9995) continue;
    const quad = (o1, o2) => [P[0] + n1[0] * o1, P[1] + n1[1] * o1, P[0] + n1[0] * o2, P[1] + n1[1] * o2, P[0] + n2[0] * o2, P[1] + n2[1] * o2, P[0] + n2[0] * o1, P[1] + n2[1] * o1];
    const lit = -((n1[0] + n2[0]) * 0.3 + (n1[1] + n2[1]) * 0.4);
    if (c.steep) {
      sh.p(0x000000, quad(FH - 0.1, FH + 0.9), 0.22);
      const base = lit > 0.3 ? 0x8a8790 : lit < -0.3 ? 0x3c3a40 : 0x5c5960;
      p.p(base, quad(0, FH)); p.p(shade(base, 0.7), quad(FH * 0.7, FH));
      p.p(0xdcdae0, quad(-0.14, 0.06), 0.95);
    } else p.p(0x000000, quad(0.1, FH), 0.13);
  }
  for (const c of list) {
    const { a, b, nx, ny, steep, k } = c, FH = steep ? 1.15 + k * 0.22 : 0.7;
    const quad = (o1, o2) => [a[0] + nx * o1, a[1] + ny * o1, b[0] + nx * o1, b[1] + ny * o1, b[0] + nx * o2, b[1] + ny * o2, a[0] + nx * o2, a[1] + ny * o2];
    const lit = -(nx * 0.6 + ny * 0.8); // свет с северо-запада
    if (steep) {
      sh.p(0x000000, quad(FH - 0.1, FH + 0.9), 0.22); // тень у подножия
      const base = lit > 0.3 ? 0x8a8790 : lit < -0.3 ? 0x3c3a40 : 0x5c5960;
      p.p(base, quad(0, FH));
      for (let i = 1; i < 4; i++) p.p(shade(base, 0.82), quad(FH * i / 4 - 0.05, FH * i / 4 + 0.05), 0.8); // пласты породы
      p.p(shade(base, 0.7), quad(FH * 0.7, FH));
      p.p(0xdcdae0, quad(-0.14, 0.06), 0.95); // светлая кромка обрыва
    } else {
      p.p(0x000000, quad(0.1, FH), 0.13);
      p.p(0xffffff, quad(-0.12, 0.05), lit > 0 ? 0.22 : 0.08);
    }
  }
}

// ---------------------------------------------------------------- Верёвочные мосты
// own(x, y): эта ли часть моста рисуется в текущем куске карты. Длинный мост проходит через несколько кусков,
// и каждый кусок рисует свою часть — тогда мост не пропадает, когда кусок с его началом уходит из вида.
export function rope6(o, d, t, r, own = () => true) {
  const [ax, ay] = r.a, [bx, by] = r.b, L = Math.hypot(bx - ax, by - ay) || 1, ux = (bx - ax) / L, uy = (by - ay) / L, nx = -uy, ny = ux, w = r.w / 2 + 0.15;
  const at = (s, q) => [ax + ux * s + nx * q, ay + uy * s + ny * q];
  const mine = s => own(ax + ux * s, ay + uy * s);
  const sag = s => Math.sin(Math.PI * s / L) * Math.min(0.6, L / 40); // провис к середине
  if (!r.air) for (let s = 0; s < L; s += 1) { // тень на воде — кусками по клетке
    const e = Math.min(L, s + 1);
    if (mine((s + e) / 2)) o.p(0x000000, [...at(s, w), ...at(e, w), ...at(e, w + 0.5), ...at(s, w + 0.5)].map((v, i) => v + (i % 2 ? 0.6 : 0.4)), 0.18);
  }
  for (let s = 0.2; s < L - 0.1; s += 0.42) { // доски
    const off = ax + ux * s, broken = r.kind === "broken" && s > L * 0.42 && s < L * 0.58;
    if (broken || !mine(s + 0.15)) continue;
    const y0 = sag(s), c = hash(Math.round(off * 10), r.seed, 3) > 0.85 ? 0x6b4a2b : 0x8b6a3e;
    d.p(c, [...at(s, -w + 0.05), ...at(s + 0.3, -w + 0.05), ...at(s + 0.3, w - 0.05), ...at(s, w - 0.05)].map((v, i) => v + (i % 2 ? y0 : 0)));
  }
  for (const q of [-w, w]) { // верёвки-перила: непрерывные участки внутри своего куска
    let pts = [];
    const flush = () => { if (pts.length > 1) t.p(0x3b2815, rail(pts)); pts = []; };
    const P = s => { const [x, y] = at(s, q); return [x, y + sag(s) * 0.6]; };
    for (let s = 0; s < L; s += 0.5) {
      const e = Math.min(L, s + 0.5), mid = (s + e) / 2;
      if ((r.kind === "broken" && mid > L * 0.44 && mid < L * 0.56) || !mine(mid)) { flush(); continue; }
      if (!pts.length) pts.push(P(s));
      pts.push(P(e));
    }
    flush();
  }
  for (const s of [0, L]) if (mine(s)) for (const q of [-w, w]) { const [x, y] = at(s, q); t.c(0x3b2815, x, y, 0.16); t.c(0x8a6a44, x, y, 0.09); } // столбики
}
const rail = pts => { const out = [], back = []; for (const [x, y] of pts) { out.push(x, y - 0.035); back.unshift(x, y + 0.035); } return [...out, ...back]; };

// ---------------------------------------------------------------- Айсберг: голубой лёд, снежная шапка, трещины, светлый ореол под водой
export function berg6(o, d, t, b) {
  const pts = b.pts, cx = b.x, cy = b.y, flat = pts.flat();
  o.p(0xcfeaf5, pts.flatMap(([x, y]) => [cx + (x - cx) * 1.18, cy + (y - cy) * 1.18 + 0.4]), 0.35); // подводная часть
  d.p(0x6fa9c9, pts.flatMap(([x, y]) => [x + 0.2, y + 0.55]));
  d.p(0xbfe3f2, flat);
  t.p(0xe9f6fb, pts.flatMap(([x, y]) => [cx + (x - cx) * 0.78 - 0.15, cy + (y - cy) * 0.74 - 0.25]));
  t.p(0xffffff, pts.flatMap(([x, y]) => [cx + (x - cx) * 0.5 - 0.3, cy + (y - cy) * 0.45 - 0.4]), 0.95);
  for (let i = 0; i < 3; i++) { // трещины: тонкие ломаные у края, а не клинья из центра
    const q = hash(i, b.seed, 1) * 6.283, r0 = b.R * 0.72, l = b.R * (0.2 + hash(b.seed, i, 2) * 0.18), pts = [];
    for (let s = 0; s <= 4; s++) { const r = r0 - l * s / 4, w = (hash(i, s, b.seed) - 0.5) * 0.5; pts.push([cx + Math.cos(q) * r - Math.sin(q) * w, cy + Math.sin(q) * r * 0.85 + Math.cos(q) * w]); }
    line(t, 0x8cc4dc, pts, 0.07, 0.8);
  }
}

// ---------------------------------------------------------------- Туман над водой (только картинка)
export function mist6(t, [x, y, r, s]) { blob(t, 0xf2f4f6, x, y, r, s, 14, 0.13, 0.55); blob(t, 0xffffff, x + r * 0.2, y - r * 0.08, r * 0.6, s + 1, 12, 0.1, 0.5); }

// ---------------------------------------------------------------- Сваи под домами на болоте
export function stilts6(d, b) { for (const [x, y] of [[b.x - 0.2, b.y - 0.2], [b.x + b.w - 0.1, b.y - 0.2], [b.x - 0.2, b.y + b.h - 0.1], [b.x + b.w - 0.1, b.y + b.h - 0.1]]) { d.c(0x2a1e12, x + 0.15, y + 0.15, 0.32); d.c(0x5e3f22, x + 0.15, y + 0.15, 0.22); } }

// ---------------------------------------------------------------- Реквизит построек новых биомов
export function prop6(d, t, [x, y, kind]) {
  switch (kind) {
    case "gallows": d.r(0x3b2815, x - 1.5, y - 0.1, 0.25, 2.2); d.r(0x3b2815, x - 1.5, y - 0.1, 2.4, 0.22); d.r(0x5e3f22, x - 1.3, y + 0.25, 0.7, 0.12); t.r(0xb8a888, x + 0.75, y + 0.1, 0.05, 0.9); t.c(0xb8a888, x + 0.77, y + 1.05, 0.14); break;
    case "totem": totem(t, x, y); break;
    case "mound": d.c(0x000000, x + 0.3, y + 0.4, 1.8, 0.2); d.c(0x4f5a3a, x, y, 1.7); d.c(0x66734a, x - 0.3, y - 0.3, 1.1); d.r(0x8a8a90, x - 0.15, y - 0.5, 0.3, 0.6); break;
    case "idol": d.c(0x000000, x + 0.2, y + 0.3, 0.8, 0.25); d.r(0x4a4a50, x - 0.5, y - 0.4, 1, 1.1); d.r(0x6d6d74, x - 0.4, y - 0.3, 0.8, 0.85); t.c(0xd0302a, x - 0.18, y - 0.05, 0.08); t.c(0xd0302a, x + 0.18, y - 0.05, 0.08); t.r(0x2a2a2e, x - 0.25, y + 0.2, 0.5, 0.08); break;
    case "boat": { const f = rot(x, y, 0.4); poly(d, 0x000000, (u, v) => f(u + 0.15, v + 0.2), [[1.3, 0], [0.5, 0.55], [-1.2, 0.5], [-1.2, -0.5], [0.5, -0.55]], 0.2); poly(d, 0x5e3f22, f, [[1.3, 0], [0.5, 0.55], [-1.2, 0.5], [-1.2, -0.5], [0.5, -0.55]]); poly(d, 0x8a6a44, f, [[1, 0], [0.4, 0.38], [-1, 0.35], [-1, -0.35], [0.4, -0.38]]); poly(d, 0x3b2815, f, [[-0.1, -0.4], [0.05, -0.4], [0.05, 0.4], [-0.1, 0.4]]); break; }
    case "statue": d.c(0x000000, x + 0.2, y + 0.3, 0.9, 0.22); d.r(0x6d6d74, x - 0.7, y - 0.2, 1.4, 1); d.c(0x9a9aa2, x, y - 0.4, 0.45); d.c(0xb8b8c0, x - 0.1, y - 0.5, 0.25); t.c(0x3f7a32, x + 0.4, y - 0.2, 0.25, 0.8); break;
    case "liana": for (let i = 0; i < 4; i++) t.p(0x3d7a2e, [x + i * 0.4, y, x + i * 0.4 + 0.08, y, x + i * 0.4 + 0.15, y + 2.2, x + i * 0.4 + 0.05, y + 2.2], 0.85); break;
    case "treehouse": { t.c(0x000000, x + 0.5, y + 0.6, 2.6, 0.22); t.c(0x1c4a20, x, y, 2.6); t.c(0x2d6a2a, x - 0.3, y - 0.3, 1.9);
      t.r(0x3b2815, x - 1.1, y - 0.9, 2.2, 1.8); t.r(0x8a6a44, x - 1, y - 0.8, 2, 1.6); t.p(0x7a5a2a, [x - 1.2, y - 0.9, x, y - 1.6, x + 1.2, y - 0.9]); t.r(0x5e3f22, x - 0.2, y + 0.9, 0.4, 1.2); break; }
    case "saw": d.r(0x5e3f22, x, y, 3, 0.6); t.c(0xc9ccd4, x + 1.5, y + 0.3, 0.55); t.c(0x8a8d95, x + 1.5, y + 0.3, 0.2); break;
    case "telescope": t.c(0x3b2815, x, y, 0.3); t.p(0xb08a3a, [x, y, x + 1, y - 0.6, x + 1.1, y - 0.45, x + 0.1, y + 0.15]); break;
    case "lantern": t.c(0xffd86a, x, y, 0.6, 0.18); t.c(0x2b2b30, x, y, 0.2); t.c(0xffe9a0, x, y, 0.1); break;
    case "bell": d.r(0x3b2815, x - 0.6, y - 0.6, 0.15, 1.4); d.r(0x3b2815, x + 0.45, y - 0.6, 0.15, 1.4); d.r(0x3b2815, x - 0.6, y - 0.65, 1.2, 0.15); t.c(0xb08a3a, x, y - 0.1, 0.35); break;
    case "anvil": d.r(0x2b2b30, x - 0.4, y - 0.15, 0.8, 0.35); d.r(0x4a4a50, x - 0.2, y + 0.2, 0.4, 0.25); break;
    case "burntcart": d.r(0x16120f, x - 0.7, y - 0.45, 1.4, 0.9); d.r(0x2e2420, x - 0.55, y - 0.3, 1.1, 0.6); for (const [i, j] of [[-0.7, -0.5], [0.7, 0.5]]) { d.c(0x16120f, x + i, y + j, 0.22); } d.r(0x2a2420, x + 0.7, y - 0.05, 1, 0.1); break;
    case "buoy": t.c(0x000000, x + 0.1, y + 0.15, 0.4, 0.2); t.c(0xc0302a, x, y, 0.38); t.c(0xf3ecd8, x, y, 0.2); t.c(0xc0302a, x, y, 0.08); break;
    case "seastatue": d.c(0x000000, x + 0.3, y + 0.4, 1.3, 0.25); d.c(0x5a7a78, x, y, 1.2); d.c(0x7a9a98, x - 0.2, y - 0.2, 0.8); t.c(0x8fb0ae, x - 0.1, y - 0.5, 0.45); t.p(0x3f7a4a, [x + 0.5, y + 0.6, x + 0.7, y - 0.6, x + 0.8, y + 0.6], 0.8); break;
    case "shellhut": d.c(0x000000, x + 0.3, y + 0.35, 1.5, 0.22); d.c(0xc8a89a, x, y, 1.4); d.c(0xe6cfc0, x - 0.15, y - 0.15, 1); for (let i = 0; i < 6; i++) t.p(0xb08878, [x, y, x + Math.cos(i * 1.05) * 1.3, y + Math.sin(i * 1.05) * 1.3, x + Math.cos(i * 1.05 + 0.12) * 1.3, y + Math.sin(i * 1.05 + 0.12) * 1.3], 0.8); t.c(0xd97a6a, x, y, 0.25); break;
    case "steam": for (let i = 0; i < 4; i++) t.c(0xe8eef2, x + i * 0.2, y - i * 0.5, 0.5 + i * 0.2, 0.18 - i * 0.03); break;
    default: return false;
  }
  return true;
}

// Подводная сцена: сине-зелёная толща воды поверх всего (чем глубже, тем темнее) и косые лучи света на отмели
export function sea6(t, m, x0, y0, x1, y1) {
  const D = m.depth; if (!D) return;
  t.r(D.tint, x0, y0, x1 - x0, y1 - y0, D.alpha);
  for (const [x, y, r, k] of m.rays ?? []) if (x >= x0 && x < x1 && y >= y0 && y < y1) t.p(0xdff6ff, [x - r * 0.15, y - r, x + r * 0.15, y - r, x + r * 0.45 + 0.6, y + r, x + r * 0.2, y + r], 0.07 + k * 0.05);
}
export function wreckUnder(o, d, t, w, drawShip) { drawShip(o, d, t, { x: w.x, y: w.y, ang: w.ang, type: "wreck", len: w.len, seed: w.seed }); }
