// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// 0.44: свой вид у каждого стиля подземелий — пол, стены и мелкие детали.
// Только картинка: стены Foundry, проходы и всё остальное не меняются, поэтому действует и на уже созданные подземелья.
import { T, hash } from "./gen.js";

const shade = (c, f) => { const r = Math.min(255, ((c >> 16) & 255) * f), g = Math.min(255, ((c >> 8) & 255) * f), b = Math.min(255, (c & 255) * f); return (r << 16) | (g << 8) | b; };

// floor/wall — основные цвета; pat — узор пола; rim — облицовка стены со стороны прохода
export const DSTYLE = {
  ruins:     { floor: 0x7d766b, wall: 0x2a2724, mortar: 0x4f4a42, pat: "slabs",  rim: "blocks", face: 0x6a6358 },
  fortress:  { floor: 0x6f7378, wall: 0x22252a, mortar: 0x44484e, pat: "tiles",  rim: "brick",  face: 0x5d6168 },
  mine:      { floor: 0x6e5a44, wall: 0x2b2118, mortar: 0x4a3b2b, pat: "dirt",   rim: "rock",   face: 0x5a4632, beams: true },
  crypt:     { floor: 0x4d5552, wall: 0x161a19, mortar: 0x2c3331, pat: "diag",   rim: "blocks", face: 0x3e4644 },
  catacombs: { floor: 0x6d6352, wall: 0x1d1913, mortar: 0x4c4434, pat: "earth",  rim: "bones",  face: 0x5b5242 },
  caves:     { floor: 0x5f5d58, wall: 0x1f1e1c, mortar: 0x45433f, pat: "rocky",  rim: "rock",   face: 0x4d4b46 },
  temple:    { floor: 0xc9c2b2, wall: 0x2e2a25, mortar: 0x9a9384, pat: "checker", rim: "blocks", face: 0xb3ab99, alt: 0x8f897c },
  lab:       { floor: 0x3e4250, wall: 0x14151c, mortar: 0x2a2d38, pat: "arcane", rim: "metal",  face: 0x353947, glow: 0x5fb8ff },
  city:      { floor: 0x766c5f, wall: 0x24201b, mortar: 0x534b40, pat: "cobble", rim: "brick",  face: 0x645a4d },
  lair:      { floor: 0x5c4a3c, wall: 0x1a120d, mortar: 0x3e3026, pat: "earth",  rim: "rock",   face: 0x4a3a2e, gore: true },
  prison:    { floor: 0x5d5a55, wall: 0x1b1a18, mortar: 0x3b3935, pat: "brick",  rim: "brick",  face: 0x4f4c47, straw: true },
  sanctum:   { floor: 0x5b6f6a, wall: 0x1b2321, mortar: 0x3c4b47, pat: "mosaic", rim: "blocks", face: 0x4d605b, alt: 0xb59a52 }
};
export const styleLook = m => m.underwater ? null : DSTYLE[m.style] ?? DSTYLE.ruins;

// Цвета земли подземелья для ground(): пол и толща стен по стилю
export function dungeonPalette(m) {
  const s = styleLook(m);
  return s ? { [T.dirt]: s.floor, [T.void]: s.wall } : null;
}

const open = (m, x, y) => { const t = m.at(x, y); return t !== T.void && x >= 0 && y >= 0 && x < m.N && y < m.N; };

// Узор пола в клетке (k — слой над землёй)
export function dungeonFloor(m, k, x, y, seed) {
  const s = styleLook(m); if (!s || m.at(x, y) !== T.dfloor) return;
  const h = hash(x, y, seed + 701), q = hash(y, x, seed + 702), M = s.mortar;
  switch (s.pat) {
    case "slabs": { // крупные плиты 2×2 со сбитыми краями и трещинами
      k.r(shade(s.floor, 0.9 + hash(x >> 1, y >> 1, seed) * 0.2), x, y, 1, 1, 0.55);
      if (y % 2 === 0) k.r(M, x, y, 1, 0.05);
      if ((x + ((y >> 1) & 1)) % 2 === 0) k.r(M, x, y, 0.05, 1);
      if (h < 0.12) k.p(M, [x + 0.2, y + 0.3, x + 0.55, y + 0.5, x + 0.8, y + 0.45, x + 0.8, y + 0.5, x + 0.55, y + 0.55, x + 0.2, y + 0.34]);
      break;
    }
    case "tiles": // квадратная плитка с раствором
      k.r(shade(s.floor, 0.93 + h * 0.14), x + 0.04, y + 0.04, 0.92, 0.92);
      k.r(M, x, y, 1, 0.04); k.r(M, x, y, 0.04, 1);
      break;
    case "checker": { // мраморная шахматка с прожилками
      const dark = (x + y) % 2 === 1;
      k.r(dark ? s.alt : shade(s.floor, 1.02), x, y, 1, 1);
      if (h < 0.35) k.p(shade(dark ? s.alt : s.floor, 0.82), [x + 0.1, y + h, x + 0.9, y + q, x + 0.9, y + q + 0.03, x + 0.1, y + h + 0.03], 0.7);
      break;
    }
    case "diag": // плитка «ёлочкой» по диагонали
      k.p(shade(s.floor, 0.92 + h * 0.15), [x + 0.5, y + 0.05, x + 0.95, y + 0.5, x + 0.5, y + 0.95, x + 0.05, y + 0.5]);
      if (h < 0.06) k.c(0x2a3230, x + 0.5, y + 0.5, 0.12, 0.6);
      break;
    case "brick": // кирпич со сдвигом рядов
      for (const r of [0, 0.5]) { const off = ((y * 2 + r * 2) % 2) * 0.5; k.r(M, x, y + r, 1, 0.04); k.r(M, x + off, y + r, 0.04, 0.5); }
      if (s.straw && h < 0.1) for (let i = 0; i < 4; i++) k.r(0xb9a25a, x + hash(i, x, y) * 0.7, y + hash(y, i, x) * 0.8, 0.3, 0.04, 0.8);
      break;
    case "cobble": // булыжник
      for (let i = 0; i < 4; i++) { const cx = x + 0.25 + (i & 1) * 0.5 + (hash(i, x, y) - 0.5) * 0.12, cy = y + 0.25 + (i >> 1) * 0.5 + (hash(x, i, y) - 0.5) * 0.12; k.c(shade(s.floor, 0.85 + hash(i, y, x) * 0.3), cx, cy, 0.2); }
      break;
    case "dirt": case "earth": // утоптанная земля, камешки
      if (h < 0.5) k.c(shade(s.floor, 0.85 + q * 0.25), x + h * 2 * 0.8 + 0.1, y + q * 0.8 + 0.1, 0.12 + q * 0.15, 0.6);
      if (q < 0.15) k.c(shade(s.floor, 0.65), x + 0.3 + h * 0.4, y + 0.6, 0.06);
      if (s.pat === "earth" && h > 0.94) { k.r(0xd8cfb8, x + 0.2, y + 0.45, 0.55, 0.07); k.c(0xd8cfb8, x + 0.2, y + 0.48, 0.07); k.c(0xd8cfb8, x + 0.75, y + 0.48, 0.07); } // косточка
      if (s.gore && h > 0.9 && h <= 0.94) k.c(0x4a1a14, x + q, y + h - 0.4, 0.25, 0.5);
      if (s.beams && h > 0.97) { k.r(0x5e3f22, x + 0.1, y + 0.4, 0.8, 0.16); k.r(0x3b2815, x + 0.1, y + 0.54, 0.8, 0.03); } // обломок крепи
      break;
    case "rocky": // неровный каменный пол пещеры
      k.c(shade(s.floor, 0.88 + h * 0.2), x + 0.5 + (q - 0.5) * 0.4, y + 0.5 + (h - 0.5) * 0.4, 0.45, 0.5);
      if (h < 0.08) k.c(0x6f8a9a, x + q, y + 0.5, 0.18, 0.35); // лужица
      break;
    case "arcane": // тёмная плитка, светящиеся линии и руны
      k.r(shade(s.floor, 0.95 + h * 0.1), x + 0.03, y + 0.03, 0.94, 0.94);
      if (x % 4 === 0) k.r(s.glow, x + 0.47, y, 0.06, 1, 0.45);
      if (y % 4 === 0) k.r(s.glow, x, y + 0.47, 1, 0.06, 0.45);
      if (h < 0.025) { k.c(s.glow, x + 0.5, y + 0.5, 0.42, 0.25); k.c(s.floor, x + 0.5, y + 0.5, 0.34); k.c(s.glow, x + 0.5, y + 0.5, 0.08, 0.7); }
      break;
    case "mosaic": { // мозаика из мелких плиток, узор ромбами
      const d = (Math.abs((x % 6) - 3) + Math.abs((y % 6) - 3)) % 3;
      for (const [a, b] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]]) k.r(d === 0 && (a === b) ? s.alt : shade(s.floor, 0.9 + hash(x * 2 + a * 2, y * 2 + b * 2, seed) * 0.2), x + a + 0.03, y + b + 0.03, 0.44, 0.44);
      break;
    }
  }
}

// Облицовка стены со стороны прохода: полоса в толще «пустоты» вдоль каждого края, выходящего к полу (o — слой над полом)
export function dungeonWall(m, o, x, y, seed) {
  const s = styleLook(m); if (!s || m.at(x, y) !== T.void) return;
  const W = 0.34, h = hash(x, y, seed + 711);
  const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]].filter(([i, j]) => open(m, x + i, y + j) && m.at(x + i, y + j) !== T.void);
  if (!sides.length) {
    // внутренний угол: пол по диагонали — маленький квадратик облицовки, чтобы стык не был ступенькой
    for (const [i, j] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) if (open(m, x + i, y + j)) o.r(s.face, x + (i > 0 ? 1 - W : 0), y + (j > 0 ? 1 - W : 0), W, W);
    return;
  }
  for (const [i, j] of sides) {
    const vert = i !== 0, rx = i > 0 ? x + 1 - W : x, ry = j > 0 ? y + 1 - W : y, rw = vert ? W : 1, rh = vert ? 1 : W;
    o.r(s.face, rx, ry, rw, rh);
    o.r(0x000000, vert ? (i > 0 ? x + 1 - 0.05 : x) : x, vert ? y : (j > 0 ? y + 1 - 0.05 : y), vert ? 0.05 : 1, vert ? 1 : 0.05, 0.35); // тень у основания
    switch (s.rim) {
      case "brick": for (let k = 0; k < 2; k++) { const off = (x + y + k) % 2 ? 0.5 : 0; if (vert) { o.r(s.mortar, rx, y + k * 0.5, W, 0.04); o.r(s.mortar, rx + W / 2, y + k * 0.5 + off * 0.5, 0.03, 0.25); } else { o.r(s.mortar, x + k * 0.5, ry, 0.04, W); o.r(s.mortar, x + k * 0.5 + off * 0.5, ry + W / 2, 0.25, 0.03); } } break;
      case "blocks": if (vert) o.r(s.mortar, rx, y, W, 0.05); else o.r(s.mortar, x, ry, 0.05, W); if (h < 0.15) o.c(shade(s.face, 0.8), rx + rw / 2, ry + rh / 2, 0.08); break;
      case "rock": { // неровный край скалы
        const e = (a, b) => 0.08 + hash(a, b, seed + 9) * 0.16;
        if (vert) { const bx = i > 0 ? x + 1 - W : x + W; o.p(shade(s.face, 0.85), [bx, y, bx + (i > 0 ? -e(x, y) : e(x, y)), y + 0.5, bx, y + 1]); }
        else { const by = j > 0 ? y + 1 - W : y + W; o.p(shade(s.face, 0.85), [x, by, x + 0.5, by + (j > 0 ? -e(x, y) : e(x, y)), x + 1, by]); }
        break;
      }
      case "bones": { // ниши с черепами
        if ((vert ? y : x) % 2 === 0) { const cx = rx + rw / 2, cy = ry + rh / 2; o.c(0x120e0a, cx, cy, 0.15); o.c(0xd8cfb8, cx, cy, 0.11); o.c(0x2a2118, cx - 0.04, cy - 0.01, 0.025); o.c(0x2a2118, cx + 0.04, cy - 0.01, 0.025); }
        break;
      }
      case "metal": o.r(s.glow, vert ? rx + (i > 0 ? 0 : W - 0.04) : x, vert ? y : ry + (j > 0 ? 0 : W - 0.04), vert ? 0.04 : 1, vert ? 1 : 0.04, 0.6); if (h < 0.2) o.c(0x8a8f9a, rx + rw / 2, ry + rh / 2, 0.05); break;
    }
  }
}
