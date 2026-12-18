// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Отрисовка объектов генерации версии 5: разнообразная природа, корабли, осадные орудия, колонны, маяки, реквизит в глуши,
// фонтаны и мощёные улицы богатых поселений. Только для новых карт (layout >= 5). Размеры в клетках (как в art.js).
import { T, hash, decor5, D5 } from "./gen.js";
import { SHIPS } from "./features.js";
import { nature6, prop6, calmAt, crack } from "./art6.js";
import { prop8 } from "./art8.js";

const shade = (c, f) => { const k = v => Math.min(255, v * f) | 0; return (k(c >> 16 & 255) << 16) | (k(c >> 8 & 255) << 8) | k(c & 255); };
const blob = (p, c, x, y, r, seed, n = 12, a = 1, sq = 1) => {
  const pts = [];
  for (let i = 0; i < n; i++) { const k = r * (0.8 + 0.34 * hash(i, seed, 5)), q = i / n * Math.PI * 2; pts.push(x + Math.cos(q) * k, y + Math.sin(q) * k * sq); }
  p.p(c, pts, a);
};
const rot = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return (u, v) => [x + u * c - v * s, y + u * s + v * c]; };
const poly = (p, c, f, pts, a = 1) => p.p(c, pts.flatMap(([u, v]) => f(u, v)), a);
const WET = new Set([T.water, T.river, T.stream]);

// ---------------------------------------------------------------- Природа: виды деревьев, кусты, камни, снег, лёд, пустыня
export function nature5(m, top, ground, x, y, ox, oy, seed) {
  const t = m.at(x, y);
  const wet = (i, j) => WET.has(m.at(i, j)) && (!m.b2 || calmAt(m, i, j));
  const wetNear = wet(x + 1, y) || wet(x - 1, y) || wet(x, y + 1) || wet(x, y - 1) || (m.b2 && (m.at(x + 1, y) === T.swampwater || m.at(x, y + 1) === T.swampwater));
  const kind = decor5(t, ox + x, oy + y, seed, m.deco, wetNear);
  if (!kind) return false;
  if (m.elev && m.elev[y * m.N + x] >= 3 && (kind === D5.pine || kind === D5.oak || kind === D5.birch || kind === D5.spruce || kind === D5.fir)) return false; // на вершинах деревья не растут
  const h = hash(ox + x, oy + y, seed + 77), k = hash(oy + y, ox + x, seed + 78), n = (ox + x) * 31 + oy + y;
  const cx = x + 0.25 + h * 0.5, cy = y + 0.25 + k * 0.5, size = 0.75 + hash(n, 3, seed) * 0.6, ang = h * Math.PI * 2;
  const snow = t === T.snow;
  switch (kind) {
    case D5.oak: case D5.pine: case D5.birch: drawTree(top, kind, cx, cy, size, n, ang, snow, h); break;
    case -1: { const r = 0.7 * size + 0.25;
      blob(top, 0x000000, cx + 0.3, cy + 0.35, r, n, 14, 0.2);
      blob(top, 0x2b5a26, cx, cy, r, n); blob(top, 0x3f7a33, cx - 0.1, cy - 0.12, r * 0.72, n + 1); blob(top, 0x5c9a46, cx - 0.22, cy - 0.24, r * 0.38, n + 2);
      if (h > 0.8) for (let i = 0; i < 4; i++) top.c(0xc23a2a, cx + (hash(i, n, 2) - 0.5) * r, cy + (hash(n, i, 3) - 0.5) * r, 0.06); // яблоки
      break; }
    case -2: { const r = 0.6 * size + 0.2, f = rot(cx, cy, ang);
      blob(top, 0x000000, cx + 0.28, cy + 0.32, r, n, 10, 0.2);
      for (let i = 0; i < 3; i++) { const rr = r * (1 - i * 0.28); const pts = []; for (let j = 0; j < 8; j++) { const q = j / 8 * Math.PI * 2, l = rr * (j % 2 ? 0.62 : 1); pts.push([Math.cos(q) * l, Math.sin(q) * l]); } poly(top, snow ? [0x1d3b2f, 0x2b5244, 0xe9f1f7][i] : [0x163a26, 0x1f4d31, 0x2d6640][i], f, pts); }
      break; }
    case -3: { const r = 0.5 * size + 0.15;
      blob(top, 0x000000, cx + 0.22, cy + 0.26, r, n, 12, 0.18);
      blob(top, 0x6f9a3a, cx, cy, r, n); blob(top, 0x9cc25a, cx - 0.08, cy - 0.1, r * 0.6, n + 1);
      top.c(0xeeeeea, cx + r * 0.2, cy + r * 0.25, 0.08); top.c(0x2a2a2a, cx + r * 0.2, cy + r * 0.2, 0.03);
      break; }
    case D5.palm: { const f = rot(cx, cy, ang);
      for (let i = 0; i < 6; i++) poly(top, i % 2 ? 0x4f8a3a : 0x3c6f2c, f, [[0, 0], [Math.cos(i) * 0.9 * size, Math.sin(i) * 0.9 * size - 0.1], [Math.cos(i + 0.25) * 0.8 * size, Math.sin(i + 0.25) * 0.8 * size]]);
      top.c(0x7a5a32, cx, cy, 0.12); break; }
    case D5.bush: blob(top, 0x000000, cx + 0.12, cy + 0.15, 0.34 * size, n, 10, 0.18); blob(top, 0x2f6128, cx, cy, 0.34 * size, n, 10); blob(top, 0x4d8a3c, cx - 0.07, cy - 0.07, 0.2 * size, n + 1, 9);
      if (h > 0.7) for (let i = 0; i < 3; i++) top.c(h > 0.85 ? 0x9b3b8a : 0xe8e05a, cx + (hash(i, n, 4) - 0.5) * 0.4, cy + (hash(n, i, 5) - 0.5) * 0.4, 0.05); break;
    case D5.deadbush: for (let i = 0; i < 6; i++) { const q = i * 1.05 + h * 3, l = 0.25 + hash(i, n, 6) * 0.2; ground.p(0x5a4630, [cx, cy, cx + Math.cos(q) * l, cy + Math.sin(q) * l, cx + Math.cos(q + 0.12) * l * 0.9, cy + Math.sin(q + 0.12) * l * 0.9]); } break;
    case D5.fern: for (let i = 0; i < 5; i++) { const q = i * 1.256 + h; ground.p(0x3f7a32, [cx, cy, cx + Math.cos(q - 0.2) * 0.35, cy + Math.sin(q - 0.2) * 0.35, cx + Math.cos(q) * 0.5, cy + Math.sin(q) * 0.5, cx + Math.cos(q + 0.2) * 0.35, cy + Math.sin(q + 0.2) * 0.35]); } break;
    case D5.tallgrass: for (let i = 0; i < 5; i++) { const bx = x + 0.15 + hash(i, n, 7) * 0.7, by = y + 0.3 + hash(n, i, 8) * 0.6; ground.p(i % 2 ? 0x6e9a3e : 0x58842f, [bx - 0.04, by, bx + (hash(i, n, 9) - 0.5) * 0.2, by - 0.35, bx + 0.04, by]); } break;
    case D5.wheat: for (let i = 0; i < 4; i++) { const bx = x + 0.1 + i * 0.25, by = y + 0.2 + (i % 2) * 0.35; ground.r(0xd9b64c, bx, by, 0.06, 0.32); ground.c(0xe8cc6a, bx + 0.03, by, 0.06); } break;
    case D5.boulder: { const f = rot(cx, cy, ang), r = 0.32 + size * 0.28;
      poly(top, 0x000000, (u, v) => f(u + 0.12, v + 0.14), [[-r, 0], [-r * 0.5, -r * 0.8], [r * 0.6, -r * 0.7], [r, 0.1], [r * 0.3, r * 0.8], [-r * 0.6, r * 0.6]], 0.2);
      poly(top, snow ? 0x7e8590 : 0x6c6c70, f, [[-r, 0], [-r * 0.5, -r * 0.8], [r * 0.6, -r * 0.7], [r, 0.1], [r * 0.3, r * 0.8], [-r * 0.6, r * 0.6]]);
      poly(top, snow ? 0xf3f7fb : 0x9b9ba2, f, [[-r * 0.5, -r * 0.6], [r * 0.4, -r * 0.55], [r * 0.2, -r * 0.1], [-r * 0.4, -r * 0.05]]);
      break; }
    case D5.pebbles: for (let i = 0; i < 5; i++) ground.c(shade(0x8a8a8e, 0.8 + hash(i, n, 10) * 0.4), x + hash(i, n, 11), y + hash(n, i, 12), 0.05 + hash(i, i, n) * 0.06); break;
    case D5.cairn: for (let i = 0; i < 4; i++) top.c(shade(0x8a8a8e, 1 - i * 0.07), cx, cy - i * 0.13, 0.3 - i * 0.06); break;
    case D5.stump: top.c(0x5e3f22, cx, cy, 0.3); top.c(0xb99566, cx, cy - 0.03, 0.22); top.c(0x8a6a44, cx, cy - 0.03, 0.08); break;
    case D5.log: { const f = rot(cx, cy, ang); poly(top, 0x000000, (u, v) => f(u + 0.1, v + 0.12), [[-0.9, -0.17], [0.9, -0.17], [0.9, 0.17], [-0.9, 0.17]], 0.2);
      poly(top, snow ? 0xdfe8f0 : 0x5e3f22, f, [[-0.9, -0.17], [0.9, -0.17], [0.9, 0.17], [-0.9, 0.17]]); const [ex, ey] = f(0.9, 0); top.c(0xb99566, ex, ey, 0.16); break; }
    case D5.mushroom: for (const [a, b, r] of [[0, 0, 0.13], [0.2, 0.1, 0.09], [-0.15, 0.15, 0.07]]) { top.c(0xe8dfc8, cx + a, cy + b + 0.05, r * 0.5); top.c(h > 0.5 ? 0xb5402f : 0xa9773f, cx + a, cy + b, r); top.c(0xffffff, cx + a - r * 0.3, cy + b - r * 0.3, r * 0.25); } break;
    case D5.reeds: for (let i = 0; i < 6; i++) { const bx = x + 0.1 + hash(i, n, 13) * 0.8, by = y + 0.3 + hash(n, i, 14) * 0.6; ground.r(0x4f6b2a, bx, by - 0.45, 0.04, 0.45); ground.r(0x6b4a2b, bx - 0.02, by - 0.5, 0.08, 0.14); } break;
    case D5.drift: blob(ground, 0xc3d3e4, cx, cy + 0.1, 0.55 * size, n, 12, 0.6, 0.55); blob(ground, 0xffffff, cx - 0.06, cy, 0.42 * size, n + 1, 12, 0.85, 0.5); break;
    case D5.icicle: { const f = rot(cx, cy, ang); for (let i = 0; i < 3; i++) poly(top, i ? 0xd8f1fb : 0x9fd3e6, f, [[i * 0.22 - 0.25, 0.25], [i * 0.22 - 0.15, -0.35 - i * 0.1], [i * 0.22 - 0.05, 0.25]], 0.9); break; }
    case D5.tracks: for (let i = 0; i < 4; i++) { const [px, py] = rot(x + 0.5, y + 0.5, ang)(i * 0.3 - 0.45, (i % 2) * 0.16 - 0.08); ground.c(0xa9bccf, px, py, 0.05, 0.8); } break;
    case D5.snowman: top.c(0x000000, cx + 0.1, cy + 0.12, 0.38, 0.15); top.c(0xffffff, cx, cy, 0.34); top.c(0xf6f9fc, cx, cy - 0.3, 0.22); top.c(0xe07a2a, cx + 0.06, cy - 0.3, 0.05); top.c(0x222222, cx - 0.05, cy - 0.35, 0.03); break;
    case D5.dune: ground.p(shade(0xd9b46c, 1.12), [x, y + 0.65, x + 0.3, y + 0.45 + h * 0.1, x + 0.7, y + 0.42, x + 1, y + 0.6, x + 1, y + 0.66, x + 0.6, y + 0.5, x + 0.3, y + 0.55], 0.8);
      ground.p(shade(0xd9b46c, 0.84), [x, y + 0.7, x + 0.35, y + 0.6, x + 0.7, y + 0.56, x + 1, y + 0.7, x + 1, y + 0.75, x + 0.4, y + 0.66], 0.6); break;
    case D5.crack: crack(ground, shade(m.at(x, y) === T.desert ? 0xd9b46c : 0x3d3739, 0.62), x, y, h, k, 0.75); break; // 0.42: тонкая трещина, а не тёмный клин
    case D5.bonepile: case D5.dryskull: top.p(0xcfc8b4, [cx - 0.3, cy, cx + 0.3, cy + 0.08, cx + 0.3, cy + 0.14, cx - 0.3, cy + 0.06]); top.c(0xe3ddc9, cx, cy - 0.1, 0.16); top.c(0x2a2422, cx - 0.05, cy - 0.1, 0.04); top.c(0x2a2422, cx + 0.06, cy - 0.1, 0.04); break;
    case D5.glowflower: { const c = [0x55f0e0, 0xd98cff, 0xfff27a][(h * 3) | 0]; top.c(c, cx, cy, 0.3, 0.15); for (let i = 0; i < 5; i++) top.c(c, cx + Math.cos(i * 1.256) * 0.12, cy + Math.sin(i * 1.256) * 0.12, 0.07); top.c(0xffffff, cx, cy, 0.05); break; }
    case D5.faering: for (let i = 0; i < 10; i++) { const q = i / 10 * Math.PI * 2; top.c(0xe0559a, cx + Math.cos(q) * 0.8, cy + Math.sin(q) * 0.8, 0.1); top.c(0xfff6e8, cx + Math.cos(q) * 0.8 - 0.03, cy + Math.sin(q) * 0.8 - 0.03, 0.03); } break;
    case D5.crystalrock: top.p(0x8fe8ff, [cx, cy - 0.45, cx + 0.2, cy, cx, cy + 0.2, cx - 0.2, cy]); top.p(0xc8f6ff, [cx, cy - 0.45, cx, cy + 0.2, cx - 0.2, cy]); top.c(0x8fe8ff, cx, cy, 0.5, 0.12); break;
    default: return kind >= 47 ? nature6(m, top, ground, kind, x, y, cx, cy, size, n, ang, h, k) : false;
  }
  return true;
}

// Деревья разных пород: лиственное (с яблоками), ель (на снегу — заснеженная), берёза
export function drawTree(top, kind, cx, cy, size, n, ang, snow, h) {
  if (kind === D5.pine) {
    const r = 0.6 * size + 0.2, f = rot(cx, cy, ang);
    blob(top, 0x000000, cx + 0.28, cy + 0.32, r, n, 10, 0.2);
    for (let i = 0; i < 3; i++) { const rr = r * (1 - i * 0.28), pts = []; for (let j = 0; j < 8; j++) { const q = j / 8 * Math.PI * 2, l = rr * (j % 2 ? 0.62 : 1); pts.push([Math.cos(q) * l, Math.sin(q) * l]); } poly(top, snow ? [0x1d3b2f, 0x2b5244, 0xe9f1f7][i] : [0x163a26, 0x1f4d31, 0x2d6640][i], f, pts); }
  } else if (kind === D5.birch) {
    const r = 0.5 * size + 0.15;
    blob(top, 0x000000, cx + 0.22, cy + 0.26, r, n, 12, 0.18);
    blob(top, 0x6f9a3a, cx, cy, r, n); blob(top, 0x9cc25a, cx - 0.08, cy - 0.1, r * 0.6, n + 1);
    top.c(0xeeeeea, cx + r * 0.2, cy + r * 0.25, 0.08); top.c(0x2a2a2a, cx + r * 0.2, cy + r * 0.2, 0.03);
  } else {
    const r = 0.7 * size + 0.25, tint = [0x2b5a26, 0x33602a, 0x2a5030, 0x3a5a22][(h * 4) | 0];
    blob(top, 0x000000, cx + 0.3, cy + 0.35, r, n, 14, 0.2);
    blob(top, tint, cx, cy, r, n); blob(top, shade(tint, 1.35), cx - 0.1, cy - 0.12, r * 0.72, n + 1); blob(top, shade(tint, 1.8), cx - 0.22, cy - 0.24, r * 0.38, n + 2);
    if (h > 0.85) for (let i = 0; i < 4; i++) top.c(0xc23a2a, cx + (hash(i, n, 2) - 0.5) * r, cy + (hash(n, i, 3) - 0.5) * r, 0.06);
  }
}

// ---------------------------------------------------------------- Улицы по достатку и прочая земля
// Мощёная улица у богатых, укатанная грунтовка с колеями у бедных
export function roadTone(m, color) {
  const w = m.wealth ?? 4;
  if (w <= 2) return shade(0x9a7f58, 0.95);
  if (w >= 6) return shade(0xa8a090, 1.0);
  if (w === 5) return shade(color, 1.03);
  return color;
}
export function roadDetail(m, p, x, y, h, k) {
  const w = m.wealth ?? 4;
  if (w >= 5) { // булыжник
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) p.r(shade(w >= 6 ? 0x8f887a : 0x8c7a62, 0.85 + hash(x * 3 + i, y * 3 + j, 9) * 0.3), x + i * 0.33 + 0.03, y + j * 0.33 + 0.03, 0.27, 0.27, 0.55);
  } else if (w <= 2) { // колеи и лужи
    if (h < 0.25) p.r(0x6e5a3e, x, y + 0.3 + k * 0.1, 1, 0.07, 0.6);
    if (h > 0.97) p.c(0x5a6e7a, x + k, y + 0.5, 0.22, 0.7);
  }
}
// Мусор и следы жизни у бедных домов
export function litter(m, p, x, y, h) {
  if ((m.wealth ?? 4) > 2 || h > 0.06) return;
  p.c(0x6b5a40, x + 0.3 + h * 4, y + 0.5, 0.12, 0.8); p.r(0x8a7a5a, x + 0.5, y + 0.3, 0.2, 0.08, 0.8);
}

// ---------------------------------------------------------------- Фонтан (вместо колодца у богатых)
export function fountain(p, x, y, k = 1, h = 0) { // 0.46: четыре вида — круглый ярусный, восьмигранный со статуей, квадратный с четырьмя струями, «цветок»
  const ring = (r, n, rot, c) => { const pts = []; for (let i = 0; i < n; i++) { const a = rot + i * 2 * Math.PI / n; pts.push(x + Math.cos(a) * r, y + Math.sin(a) * r); } p.p(c, pts); };
  const STONE = [[0x6d6d72, 0xbdbdc4], [0x7a6a55, 0xd2c3a2], [0x5f6670, 0xaab4be], [0x7c6f6a, 0xcbb9b0]][Math.floor(h * 97) % 4], [dark, light] = STONE;
  const style = Math.floor(h * 4) % 4;
  if (style === 0) { // круглый, два яруса
    p.c(dark, x, y, 1.6 * k); p.c(light, x, y, 1.45 * k); p.c(0x4a8fc7, x, y, 1.2 * k); p.c(0x7ab8e0, x - 0.2 * k, y - 0.2 * k, 0.5 * k, 0.6);
    p.c(light, x, y, 0.55 * k); p.c(0x4a8fc7, x, y, 0.4 * k); p.c(0xd8f1fb, x, y, 0.16 * k);
  } else if (style === 1) { // восьмигранный бассейн со статуей посередине
    ring(1.65 * k, 8, Math.PI / 8, dark); ring(1.5 * k, 8, Math.PI / 8, light); ring(1.25 * k, 8, Math.PI / 8, 0x3f84bd); p.c(0x7ab8e0, x + 0.35 * k, y - 0.4 * k, 0.4 * k, 0.5);
    p.c(dark, x, y, 0.42 * k); p.c(light, x, y, 0.32 * k); p.c(0xe8e8ee, x - 0.06, y - 0.06, 0.14 * k);
  } else if (style === 2) { // квадратный, четыре струи из углов
    const r = 1.5 * k; p.r(dark, x - r, y - r, 2 * r, 2 * r); p.r(light, x - r + 0.14, y - r + 0.14, 2 * r - 0.28, 2 * r - 0.28); p.r(0x4a8fc7, x - r + 0.35, y - r + 0.35, 2 * r - 0.7, 2 * r - 0.7);
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.c(light, x + i * (r - 0.3), y + j * (r - 0.3), 0.2); p.c(0xd8f1fb, x + i * (r - 0.75), y + j * (r - 0.75), 0.14, 0.8); }
    p.c(light, x, y, 0.38 * k); p.c(0xd8f1fb, x, y, 0.18 * k);
  } else { // «цветок»: четыре полукруглые чаши
    for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.c(dark, x + i * 0.75 * k, y + j * 0.75 * k, 0.95 * k);
    for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.c(light, x + i * 0.75 * k, y + j * 0.75 * k, 0.82 * k);
    for (const [i, j] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) p.c(0x4a8fc7, x + i * 0.75 * k, y + j * 0.75 * k, 0.64 * k);
    p.c(0x4a8fc7, x, y, 0.8 * k); p.c(light, x, y, 0.36 * k); p.c(0xd8f1fb, x, y, 0.17 * k);
  }
}

// ---------------------------------------------------------------- Корабли
export function drawShip(o, d, t, s) {
  const S = SHIPS[s.type]; if (!S) return;
  if (S.debris) return debris(o, d, s);
  if (S.wreck) return wreck(o, d, t, s, S);
  const L = S.len / 2, B = S.beam / 2, f = rot(s.x, s.y, s.ang), h = hash(s.seed, 1, 2);
  const hull = [[L, 0], [L * 0.55, B * 0.9], [-L * 0.85, B], [-L, B * 0.7], [-L, -B * 0.7], [-L * 0.85, -B], [L * 0.55, -B * 0.9]];
  poly(o, 0x000000, (u, v) => f(u + 0.25, v + 0.35), hull, 0.25);
  const wood = [0x5e3f22, 0x6b4a2b, 0x4a3018, 0x7a5030][(h * 4) | 0];
  poly(d, s.type === "war" ? 0x3a2416 : wood, f, hull);
  poly(d, shade(wood, 1.45), f, hull.map(([u, v]) => [u * 0.86, v * 0.78]));
  for (let u = -L * 0.75; u < L * 0.5; u += 0.4) poly(d, shade(wood, 1.2), f, [[u, -B * 0.7], [u + 0.04, -B * 0.7], [u + 0.04, B * 0.7], [u, B * 0.7]], 0.5);
  if (S.oars) for (let u = -L * 0.6; u < L * 0.4; u += 0.9) for (const sg of [-1, 1]) poly(d, 0x3b2815, f, [[u, sg * B * 0.9], [u + 0.08, sg * B * 0.9], [u - 0.3, sg * (B + 1.2)], [u - 0.38, sg * (B + 1.2)]]);
  if (s.type === "rowboat" || s.type === "skiff") {
    poly(d, 0x3b2815, f, [[-0.2, -B * 0.7], [0, -B * 0.7], [0, B * 0.7], [-0.2, B * 0.7]]);
    if (S.net) { poly(d, 0xcfc0a0, f, [[-L * 0.8, -B * 0.5], [-L * 0.3, -B * 0.5], [-L * 0.3, B * 0.5], [-L * 0.8, B * 0.5]], 0.6); for (let i = 0; i < 3; i++) poly(d, 0x8a7a5a, f, [[-L * 0.8, -B * 0.5 + i * B * 0.5], [-L * 0.3, -B * 0.5 + i * B * 0.5], [-L * 0.3, -B * 0.46 + i * B * 0.5], [-L * 0.8, -B * 0.46 + i * B * 0.5]]); }
    return;
  }
  // руль на корме, рубка, груз, шлюпка на палубе
  poly(d, 0x2e1f10, f, [[-L - 0.5, -0.12], [-L + 0.1, -0.12], [-L + 0.1, 0.12], [-L - 0.5, 0.12]]);
  if (S.len >= 6) { poly(d, 0x3b2815, f, [[-L * 0.82, -B * 0.55], [-L * 0.45, -B * 0.55], [-L * 0.45, B * 0.55], [-L * 0.82, B * 0.55]]); poly(d, shade(wood, 1.7), f, [[-L * 0.78, -B * 0.48], [-L * 0.49, -B * 0.48], [-L * 0.49, B * 0.48], [-L * 0.78, B * 0.48]]); }
  if (s.type === "cargo" || s.type === "trader") for (let i = 0; i < (s.type === "cargo" ? 4 : 2); i++) { const u = L * 0.1 + i * 0.75 - 0.5, v = (i % 2 ? 1 : -1) * B * 0.3; poly(d, 0x4a3018, f, [[u - 0.3, v - 0.3], [u + 0.3, v - 0.3], [u + 0.3, v + 0.3], [u - 0.3, v + 0.3]]); poly(d, 0xa7794a, f, [[u - 0.24, v - 0.24], [u + 0.24, v - 0.24], [u + 0.24, v + 0.24], [u - 0.24, v + 0.24]]); }
  if (S.len >= 10 && !S.torn) { poly(d, 0x5e3f22, f, [[L * 0.15, B * 0.15], [L * 0.45, B * 0.15], [L * 0.5, B * 0.45], [L * 0.1, B * 0.45]]); }
  if (S.len >= 8) poly(d, shade(wood, 0.8), f, [[-L, -B * 0.7], [-L * 0.6, -B * 0.75], [-L * 0.6, B * 0.75], [-L, B * 0.7]]); // ют
  const sail = s.type === "pirate" ? 0x2a2a2e : S.torn ? 0xa89c80 : s.type === "war" ? 0x8b2f2f : s.type === "galleon" ? 0xf3ecd8 : s.type === "passenger" ? 0xe8dfc8 : h > 0.5 ? 0xd8c9a0 : 0xcfc0a0;
  for (let i = 0; i < S.masts; i++) {
    const u = S.masts === 1 ? 0 : -L * 0.45 + i * (L * 0.95 / (S.masts - 1));
    const w = B * (1.5 - i * 0.1);
    poly(t, 0x000000, (a, b) => f(a + 0.2, b + 0.3), [[u - 0.25, -w], [u + 0.15, -w], [u + 0.15, w], [u - 0.25, w]], 0.15);
    if (S.torn) { poly(t, sail, f, [[u - 0.3, -w], [u + 0.1, -w * 0.92], [u + 0.1, -w * 0.2], [u - 0.3, w * 0.1]], 0.8); poly(t, sail, f, [[u - 0.3, w * 0.5], [u + 0.1, w * 0.6], [u + 0.1, w * 0.92], [u - 0.3, w]], 0.7); }
    else poly(t, sail, f, [[u - 0.3, -w], [u + 0.1, -w * 0.92], [u + 0.1, w * 0.92], [u - 0.3, w]]);
    if (s.type === "pirate") { const [px, py] = f(u - 0.1, 0); t.c(0xf3ecd8, px, py, 0.28); t.c(0x2a2a2e, px - 0.08, py - 0.04, 0.06); t.c(0x2a2a2e, px + 0.08, py - 0.04, 0.06); }
    if (s.type === "war") poly(t, 0xf3ecd8, f, [[u - 0.25, -0.15], [u + 0.05, -0.15], [u + 0.05, 0.15], [u - 0.25, 0.15]]);
    const [mx, my] = f(u, 0); t.c(0x3b2815, mx, my, 0.14);
  }
  if (S.len >= 9) { const [fx, fy] = f(L * 0.95, 0); t.c(s.type === "war" ? 0x8b2f2f : 0x3f5f8a, fx, fy, 0.12); }
  if (S.len >= 4.5 && !S.torn) { // флаг на корме: цвет по типу судна
    const col = s.type === "pirate" ? 0x111111 : s.type === "war" ? 0x8b2f2f : [0x3f5f8a, 0x2f7a4a, 0xb08a3a, 0x7a3f8a][(h * 4) | 0];
    poly(t, 0x3b2815, f, [[-L * 0.95, -0.05], [-L * 0.95 + 0.06, -0.05], [-L * 0.95 + 0.06, 0.05], [-L * 0.95, 0.05]]);
    poly(t, col, f, [[-L * 0.95, 0], [-L * 0.95 - 1.1, 0.25], [-L * 0.95 - 1.2, 0.7], [-L * 0.95 - 0.05, 0.5]]);
  }
}
// Разбитый корабль: корпус переломлен, накренён, мачта лежит поперёк, часть под водой
function wreck(o, d, t, s, S) {
  const L = (s.len ?? S.len) / 2, B = S.beam / 2, f = rot(s.x, s.y, s.ang);
  const hullA = [[L, 0], [L * 0.55, B * 0.9], [-L * 0.05, B], [0.1, -B * 0.2], [L * 0.55, -B * 0.9]];
  const hullB = [[-L * 0.15, B * 0.7], [-L * 0.85, B], [-L, B * 0.7], [-L, -B * 0.7], [-L * 0.85, -B], [-L * 0.25, -B * 0.4]];
  poly(o, 0x0d2a3a, f, [[L * 1.1, 0], [L * 0.6, B * 1.3], [-L * 1.1, B * 1.2], [-L * 1.1, -B * 1.2], [L * 0.6, -B * 1.3]], 0.25); // тень под водой
  for (const hull of [hullA, hullB]) { poly(d, 0x3a2614, f, hull); poly(d, 0x5a3e24, f, hull.map(([u, v]) => [u * 0.86, v * 0.75]), 0.8); }
  for (let u = -L * 0.8; u < L * 0.6; u += 0.55) poly(d, 0x24170c, f, [[u, -B * 0.6], [u + 0.07, -B * 0.6], [u + 0.07, B * 0.6], [u, B * 0.6]], 0.6); // рёбра шпангоутов
  poly(t, 0x4a3018, f, [[-L * 0.3, -B * 2.2], [-L * 0.3 + 0.25, -B * 2.2], [L * 0.2 + 0.25, B * 1.8], [L * 0.2, B * 1.8]]); // упавшая мачта
  poly(t, 0xa89c80, f, [[-L * 0.1, -B * 1.4], [L * 0.15, -B * 1.2], [L * 0.05, -B * 0.2], [-L * 0.2, -B * 0.4]], 0.7);
}
// Плавающие обломки: доски, бочки, обрывок паруса
function debris(o, d, s) {
  for (let i = 0; i < 7; i++) {
    const q = hash(i, s.seed, 4) * 6.283, r = hash(s.seed, i, 5) * 2, x = s.x + Math.cos(q) * r, y = s.y + Math.sin(q) * r, f = rot(x, y, hash(i, i, s.seed) * 3);
    if (i % 3 === 2) { d.c(0x3b2815, x, y, 0.34); d.c(0x8a5c32, x, y, 0.27); }
    else poly(d, i % 2 ? 0x6b4a2b : 0x5e3f22, f, [[-0.8, -0.12], [0.8, -0.12], [0.8, 0.12], [-0.8, 0.12]]);
  }
  o.c(0xcfe8f0, s.x, s.y, 2.4, 0.08);
}

// ---------------------------------------------------------------- Осадные орудия
export function drawSiege(d, t, s) {
  const f = rot(s.x, s.y, s.ang);
  if (s.type === "ballista") {
    poly(d, 0x3b2815, f, [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]);
    poly(t, 0x6b4a2b, f, [[-0.6, -0.08], [1.1, -0.08], [1.1, 0.08], [-0.6, 0.08]]);
    poly(t, 0x5e3f22, f, [[0.3, -0.9], [0.45, -0.9], [0.1, 0], [0.45, 0.9], [0.3, 0.9], [-0.05, 0]]);
    poly(t, 0xc9ccd4, f, [[1.1, -0.1], [1.35, 0], [1.1, 0.1]]);
  } else if (s.type === "catapult") {
    poly(d, 0x3b2815, f, [[-0.7, -0.55], [0.7, -0.55], [0.7, 0.55], [-0.7, 0.55]]);
    poly(d, 0x6b4a2b, f, [[-0.6, -0.45], [0.6, -0.45], [0.6, 0.45], [-0.6, 0.45]]);
    poly(t, 0x5e3f22, f, [[-0.5, -0.07], [0.9, -0.07], [0.9, 0.07], [-0.5, 0.07]]);
    const [bx, by] = f(-0.5, 0); t.c(0x3b2815, bx, by, 0.22); t.c(0x7a7a80, bx, by, 0.12);
  } else { // наблюдательный пост: настил и навес
    poly(d, 0x6b4a2b, f, [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]]);
    poly(t, 0x8b2f2f, f, [[-0.75, -0.75], [0.75, -0.75], [0, 0]], 0.9); poly(t, 0x6e2424, f, [[0.75, -0.75], [0.75, 0.75], [0, 0]], 0.9);
    poly(t, 0x8b2f2f, f, [[0.75, 0.75], [-0.75, 0.75], [0, 0]], 0.9); poly(t, 0x6e2424, f, [[-0.75, 0.75], [-0.75, -0.75], [0, 0]], 0.9);
  }
}

// ---------------------------------------------------------------- Маяк, колонны, реквизит
export function lighthouse(o, t, [x, y]) {
  t.c(0xffd86a, x + 0.5, y + 0.5, 3.2, 0.12); t.c(0xf3ecd8, x + 0.5, y + 0.5, 1.2); t.c(0x8b2f2f, x + 0.5, y + 0.5, 0.9); t.c(0xf3ecd8, x + 0.5, y + 0.5, 0.55); t.c(0xffe9a0, x + 0.5, y + 0.5, 0.3);
}
export function pillar(t, [x, y, c]) { t.c(0x000000, x + 0.12, y + 0.15, 0.42, 0.25); t.c(shade(c, 0.75), x, y, 0.42); t.c(c, x - 0.04, y - 0.04, 0.32); }
export function prop(d, t, [x, y, kind], full) {
  if (full && prop8(d, t, full)) return; // 0.48: навесы рынков, сады, стоянки
  if (kind === "logs" || kind === "beams") for (let i = 0; i < 3; i++) { d.r(0x5e3f22, x, y + i * 0.3, 2, 0.26); d.c(0xb99566, x + 2, y + i * 0.3 + 0.13, 0.13); }
  else if (kind === "stumps") for (let i = 0; i < 3; i++) { d.c(0x5e3f22, x + i * 0.8, y + (i % 2) * 0.5, 0.3); d.c(0xb99566, x + i * 0.8, y + (i % 2) * 0.5, 0.22); }
  else if (kind === "rack") { d.r(0x3b2815, x, y, 2, 0.12); for (let i = 0; i < 3; i++) d.r(0x8a5c32, x + 0.2 + i * 0.6, y + 0.12, 0.3, 0.6); }
  else if (kind === "cart") { d.r(0x5e3f22, x - 0.6, y - 0.4, 1.2, 0.8); d.r(0x3a3a3e, x - 0.5, y - 0.3, 1, 0.6); d.c(0x2b2b30, x - 0.6, y - 0.45, 0.18); d.c(0x2b2b30, x + 0.6, y - 0.45, 0.18); d.c(0x2b2b30, x - 0.6, y + 0.45, 0.18); d.c(0x2b2b30, x + 0.6, y + 0.45, 0.18); }
  else if (kind === "snowman") { t.c(0xffffff, x, y, 0.42); t.c(0xf6f9fc, x, y - 0.38, 0.28); t.c(0xe07a2a, x + 0.08, y - 0.38, 0.06); }
  else if (kind === "sled") { d.r(0x8a5c32, x - 0.5, y - 0.25, 1, 0.5); d.r(0x3b2815, x - 0.6, y - 0.32, 1.2, 0.07); d.r(0x3b2815, x - 0.6, y + 0.25, 1.2, 0.07); }
  else if (kind === "cairn") for (let i = 0; i < 4; i++) t.c(0x8a8a8e - i * 0x0a0a0a, x, y - i * 0.15, 0.36 - i * 0.07);
  else if (kind === "windmill") { for (let i = 0; i < 4; i++) { const q = i * Math.PI / 2 + 0.3; t.p(0xe8dfc8, [x, y, x + Math.cos(q) * 4.5 - Math.sin(q) * 0.5, y + Math.sin(q) * 4.5 + Math.cos(q) * 0.5, x + Math.cos(q) * 4.5, y + Math.sin(q) * 4.5]); } t.c(0x3b2815, x, y, 0.4); }
  else if (kind === "wreck") { const f = rot(x, y, 0.6); poly(d, 0x4a3018, f, [[3, 0], [1.5, 1.4], [-3, 1.5], [-3, -1.3], [1.5, -1.4]]); poly(d, 0x6b4a2b, f, [[2.4, 0], [1.2, 1], [-1, 1.1], [-0.4, -0.2], [1.2, -1]]); }
  else if (prop6(d, t, [x, y, kind])) return;
  else if (kind === "net") { for (let i = 0; i < 4; i++) { d.r(0x6b4a2b, x - 1 + i * 0.66, y - 0.8, 0.06, 1.6); } d.r(0x3b2815, x - 1.1, y - 0.85, 2.2, 0.08); for (let j = 0; j < 4; j++) d.r(0xcfc0a0, x - 1, y - 0.7 + j * 0.4, 2, 0.03, 0.8); }
}
