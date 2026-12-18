// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// 0.48: картинки для рынков, садов и пещер: торговые навесы, бочки, ящики, мешки, корзины, скамьи, беседки,
// палатки и следы стоянок. Чистая отрисовка (только примитивы r/c/p), одинаково у всех клиентов.
const rot = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return (u, v) => [x + u * c - v * s, y + u * s + v * c]; };
const poly = (p, c, f, pts, a = 1) => p.p(c, pts.flatMap(([u, v]) => f(u, v)), a);
const box = (p, c, f, u, v, w, h, a = 1) => poly(p, c, f, [[u, v], [u + w, v], [u + w, v + h], [u, v + h]], a);
const WOOD = 0x5e3f22, OAK = 0x9a6c3f, DARK = 0x3b2815;
const FRUIT = [0xd8462a, 0xe8b23a, 0x6aa83a, 0x8a3b6c, 0xe07a2a, 0xc9c26a];

function barrel(d, x, y) { d.c(0x000000, x + 0.08, y + 0.08, 0.42, 0.25); d.c(DARK, x, y, 0.42); d.c(OAK, x, y, 0.36); d.c(DARK, x, y, 0.26); d.c(0x7a5530, x, y, 0.22); d.c(DARK, x, y, 0.05); }
function crate(d, f, u, v, s = 0.8) { box(d, DARK, f, u, v, s, s); box(d, OAK, f, u + 0.06, v + 0.06, s - 0.12, s - 0.12); poly(d, DARK, f, [[u + 0.06, v + 0.12], [u + 0.12, v + 0.06], [u + s - 0.06, v + s - 0.12], [u + s - 0.12, v + s - 0.06]]); }

export function prop8(d, t, p) {
  const [x, y, kind] = p;
  switch (kind) {
    case "stall5": { // торговый навес: прилавок с товаром и полосатая ткань сверху
      const [, , , ang = 0, w = 3, h = 2, c1 = 0xc0563a, c2 = 0xead9b0, s = 0] = p, f = rot(x, y, ang);
      box(d, 0x000000, f, -w / 2 + 0.2, -h / 2 + 0.25, w, h, 0.25);
      box(d, WOOD, f, -w / 2 + 0.1, h / 2 - 0.15, w - 0.2, 0.55); box(d, OAK, f, -w / 2 + 0.15, h / 2 - 0.1, w - 0.3, 0.45); // прилавок впереди
      for (let i = 0; i < Math.round(w * 2.2); i++) { const [gx, gy] = f(-w / 2 + 0.35 + i * 0.42, h / 2 + 0.12); d.c(FRUIT[(s + i) % FRUIT.length], gx, gy, 0.13); }
      const n = 6, sw = w / n; // полосы навеса
      for (let i = 0; i < n; i++) box(t, i % 2 ? c2 : c1, f, -w / 2 + i * sw, -h / 2, sw + 0.01, h - 0.05);
      box(t, 0x000000, f, -w / 2, h / 2 - 0.2, w, 0.15, 0.25); // свес
      for (let i = 0; i < n; i++) { const [a1, b1] = f(-w / 2 + (i + 0.5) * sw, h / 2 - 0.05); t.c(i % 2 ? c2 : c1, a1, b1, sw / 2); } // фестоны
      break;
    }
    case "barrel5": { const f = rot(x, y, p[3] ?? 0); for (const [u, v] of [[0, 0], [0.85, 0.1], [0.4, 0.75]]) { const [bx, by] = f(u, v); barrel(d, bx, by); } break; }
    case "crates5": { const f = rot(x, y, p[3] ?? 0); crate(d, f, -0.8, -0.4); crate(d, f, 0.1, -0.5); crate(d, f, -0.35, 0.45, 0.7); break; }
    case "sacks5": { const f = rot(x, y, p[3] ?? 0); for (const [u, v] of [[-0.4, 0], [0.3, -0.1], [0, 0.55], [0.7, 0.5]]) { const [sx, sy] = f(u, v); d.c(0x8a744c, sx, sy, 0.36); d.c(0xc9b07c, sx, sy, 0.3); d.c(0x8a744c, sx, sy - 0.12, 0.08); } break; }
    case "baskets5": { const f = rot(x, y, p[3] ?? 0); [[-0.5, 0], [0.4, -0.1], [0, 0.7]].forEach(([u, v], i) => { const [bx, by] = f(u, v); d.c(0x6b4a2b, bx, by, 0.4); d.c(0xb08a52, bx, by, 0.33); for (let k = 0; k < 5; k++) d.c(FRUIT[(i * 2 + k) % FRUIT.length], bx + Math.cos(k * 1.3) * 0.15, by + Math.sin(k * 1.3) * 0.15, 0.1); }); break; }
    case "bench5": { const f = rot(x, y, p[3] ?? 0); box(d, 0x000000, f, -0.9, -0.2, 1.8, 0.5, 0.2); box(d, DARK, f, -0.9, -0.3, 1.8, 0.5); box(d, OAK, f, -0.85, -0.25, 1.7, 0.18); box(d, OAK, f, -0.85, -0.02, 1.7, 0.18); break; }
    case "gazebo": { // беседка: восьмиугольная крыша на столбиках
      t.c(0x000000, x + 0.15, y + 0.15, 1.05, 0.25);
      const ring = (r, c) => t.p(c, Array.from({ length: 8 }, (_, k) => [x + Math.cos(k * Math.PI / 4 + Math.PI / 8) * r, y + Math.sin(k * Math.PI / 4 + Math.PI / 8) * r]).flat());
      ring(1.05, 0x6b3a2a); ring(0.85, 0x8a4a36); ring(0.45, 0x6b3a2a); t.c(0xc9a23a, x, y, 0.12);
      for (let k = 0; k < 8; k++) t.c(0x4a2a1e, x + Math.cos(k * Math.PI / 4 + Math.PI / 8) * 0.98, y + Math.sin(k * Math.PI / 4 + Math.PI / 8) * 0.98, 0.07);
      break;
    }
    case "tent5": { // палатка (лагерь, пещера): двускатная, ang — вход
      const [, , , ang = 0, c = 0x8a7a5a, w = 2.4, h = 1.8] = p, f = rot(x, y, ang);
      box(t, 0x000000, f, -w / 2 + 0.15, -h / 2 + 0.15, w, h, 0.25);
      box(t, c, f, -w / 2, -h / 2, w, h / 2); box(t, (c & 0xfefefe) >> 1 | 0x202020, f, -w / 2, 0, w, h / 2);
      box(t, 0x3b2815, f, -w / 2, -0.04, w, 0.08);
      poly(t, 0x2a1c10, f, [[w / 2 - 0.05, -0.3], [w / 2 + 0.2, 0], [w / 2 - 0.05, 0.3]]);
      break;
    }
    case "cart5": { // телега с товаром
      const f = rot(x, y, p[3] ?? 0);
      box(d, 0x000000, f, -1.1, -0.55, 2.4, 1.2, 0.22);
      box(d, DARK, f, 0.9, -0.08, 1, 0.16); // оглобли
      box(d, WOOD, f, -1.2, -0.65, 2.1, 1.3); box(d, OAK, f, -1.1, -0.55, 1.9, 1.1);
      for (const u of [-0.75, 0.45]) for (const v of [-0.72, 0.72]) { const [wx, wy] = f(u, v); d.c(DARK, wx, wy, 0.2); d.c(0x8a6a44, wx, wy, 0.1); }
      for (let i = 0; i < 4; i++) { const [gx, gy] = f(-0.75 + i * 0.45, -0.15 + (i % 2) * 0.3); d.c(i % 2 ? 0xc9b07c : 0x8a744c, gx, gy, 0.25); }
      break;
    }
    case "bedroll": { const f = rot(x, y, p[3] ?? 0); box(d, 0x5a3a2a, f, -0.35, -0.9, 0.7, 1.8); box(d, 0x8a5a3a, f, -0.3, -0.85, 0.6, 0.5); box(d, 0xd8c9a0, f, -0.25, -0.8, 0.5, 0.3); break; }
    case "bones5": { const f = rot(x, y, p[3] ?? 0); for (const [u, v, a] of [[-0.4, 0, 0.3], [0.3, 0.3, 1.2], [0.1, -0.4, 2.2], [0.6, -0.1, 0.8]]) { const g = rot(...f(u, v), a); box(d, 0xe8e0c8, g, -0.35, -0.05, 0.7, 0.1); d.c(0xe8e0c8, ...g(-0.35, 0), 0.08); d.c(0xe8e0c8, ...g(0.35, 0), 0.08); } d.c(0xe8e0c8, ...f(-0.1, 0.5), 0.2); d.c(0x2a2a2a, ...f(-0.15, 0.48), 0.05); d.c(0x2a2a2a, ...f(-0.03, 0.48), 0.05); break; }
    case "nest": { d.c(0x5e3f22, x, y, 1.1); d.c(0x8a6a3a, x, y, 0.9); d.c(0xb89a5a, x, y, 0.6); for (let k = 0; k < 3; k++) d.c(0xf0ead8, x + Math.cos(k * 2.1) * 0.25, y + Math.sin(k * 2.1) * 0.25, 0.14); break; }
    case "pack": { d.c(0x5a3a2a, x, y, 0.32); d.c(0x8a5a3a, x, y - 0.05, 0.24); d.r(0x3b2815, x - 0.3, y - 0.05, 0.6, 0.07); break; }
    case "stalag": { d.c(0x000000, x + 0.1, y + 0.1, 0.4, 0.25); d.c(0x5f5c58, x, y, 0.4); d.c(0x8d8a84, x - 0.05, y - 0.05, 0.25); d.c(0xb5b0a6, x - 0.08, y - 0.08, 0.1); break; }
    case "mushrooms": for (let k = 0; k < 4; k++) { const u = x + Math.cos(k * 1.7) * 0.4, v = y + Math.sin(k * 1.7) * 0.35; d.c(0xe8e0c8, u, v + 0.05, 0.06); d.c(k % 2 ? 0x8a6aa8 : 0x6aa8a8, u, v, 0.16); } break;
    default: return false;
  }
  return true;
}
