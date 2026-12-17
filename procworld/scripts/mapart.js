// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Векторное оформление карты мира: украшения местности и значки поселений и подземелий.
// Всё рисуется кодом, картинок нет. Фигуры собираются в список «чернил» (Ink) и рисуются пачками.
import { seeded } from "./rng.js";

const v8 = () => "rect" in PIXI.Graphics.prototype;

export function shade(c, f) {
  const r = Math.min(255, ((c >> 16) & 255) * f), g = Math.min(255, ((c >> 8) & 255) * f), b = Math.min(255, (c & 255) * f);
  return ((r | 0) << 16) | ((g | 0) << 8) | (b | 0);
}
export function mix(a, b, t) {
  const ch = s => ((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t;
  return ((ch(16) | 0) << 16) | ((ch(8) | 0) << 8) | (ch(0) | 0);
}

// ---------------------------------------------------------------- Ink: список фигур
export class Ink {
  constructor() { this.ops = []; this.ox = 0; this.oy = 0; }
  at(x, y) { this.ox = x; this.oy = y; return this; }
  _p(flat) { const o = []; for (let i = 0; i < flat.length; i += 2) o.push(flat[i] + this.ox, flat[i + 1] + this.oy); return o; }
  poly(color, flat, a = 1) { this.ops.push(["p", color, a, this._p(flat)]); }
  circle(color, x, y, r, a = 1) { this.ops.push(["c", color, a, [x + this.ox, y + this.oy, r]]); }
  oval(color, x, y, rx, ry, a = 1) { this.ops.push(["e", color, a, [x + this.ox, y + this.oy, rx, ry]]); }
  rect(color, x, y, w, h, a = 1) { this.ops.push(["r", color, a, [x + this.ox, y + this.oy, w, h]]); }
  line(color, w, flat, a = 1, closed = false) { this.ops.push(["l", color, a, this._p(flat), w, closed]); }
  // Нарисовать всё в Graphics (PixiJS 7 и 8)
  paint(g) {
    const modern = v8(), ops = this.ops;
    for (let i = 0; i < ops.length;) {
      const [k0, color, alpha, , w0] = ops[i];
      if (k0 === "l") {
        if (!modern) g.lineStyle({ width: w0, color, alpha, cap: "round", join: "round" });
        for (; i < ops.length && ops[i][0] === "l" && ops[i][1] === color && ops[i][2] === alpha && ops[i][4] === w0; i++) {
          const f = ops[i][3];
          g.moveTo(f[0], f[1]);
          for (let n = 2; n < f.length; n += 2) g.lineTo(f[n], f[n + 1]);
          if (ops[i][5]) g.lineTo(f[0], f[1]);
        }
        if (modern) g.stroke({ width: w0, color, alpha, cap: "round", join: "round" }); else g.lineStyle(0);
        continue;
      }
      if (!modern) g.beginFill(color, alpha);
      for (; i < ops.length && ops[i][0] !== "l" && ops[i][1] === color && ops[i][2] === alpha; i++) {
        const [k, , , v] = ops[i];
        if (k === "p") modern ? g.poly(v) : g.drawPolygon(v);
        else if (k === "c") modern ? g.circle(...v) : g.drawCircle(...v);
        else if (k === "e") modern ? g.ellipse(...v) : g.drawEllipse(...v);
        else modern ? g.rect(...v) : g.drawRect(...v);
      }
      modern ? g.fill({ color, alpha }) : g.endFill();
    }
  }
}

const INK = 0x2b1b10; // общий цвет контуров
// Снежные поселения: значки рисуются с белыми крышами и сугробами (флаг выставляет карта перед вызовом значка)
let SNOW = false;
export const setSnow = v => { SNOW = !!v; };
const gr = c => SNOW ? 0xb8c8dc : c;
const roofOf = c => SNOW ? mix(c, 0xf3f7fb, 0.5) : c;
function drifts(k, w = 40) {
  if (!SNOW) return;
  for (const [x, y, rx, ry] of [[-w, 14, 12, 4], [w - 4, 18, 13, 4.5], [-w * 0.45, 28, 14, 4], [w * 0.5, 29, 12, 3.6], [0, 31, 16, 3.6]]) {
    k.oval(0xaebfd3, x, y + 1.2, rx, ry, 0.5); k.oval(0xffffff, x, y, rx, ry, 0.95);
  }
}

// ---------------------------------------------------------------- Украшения гексов
function spot(r, R) { const a = r() * 6.2832, d = Math.sqrt(r()) * R; return [Math.cos(a) * d, Math.sin(a) * d * 0.9]; }

function pine(k, x, y, s, col, snowy = false) {
  k.oval(0x000000, x, y + 1, 5 * s, 2 * s, 0.22);
  k.rect(0x4a3320, x - 0.8 * s, y - 2 * s, 1.6 * s, 3 * s);
  for (let n = 0; n < 3; n++) {
    const w = (6.5 - n * 1.5) * s, top = y - (6 + n * 4.2) * s, bot = y - (1 + n * 4) * s;
    k.poly(shade(col, 0.82), [x - w, bot, x + w, bot, x, top]);
    k.poly(shade(col, 1.12), [x - w, bot, x, bot, x, top]);
    if (snowy) { const mid = top + (bot - top) * 0.58; k.poly(0xf4f8fc, [x, top, x - w * 0.62, mid, x - w * 0.2, mid + 1, x + w * 0.2, mid, x + w * 0.62, mid + 0.5]); }
  }
}
function oak(k, x, y, s, col) {
  k.oval(0x000000, x, y + 1, 5.5 * s, 2 * s, 0.22);
  k.rect(0x5a3d24, x - 1 * s, y - 4 * s, 2 * s, 5 * s);
  k.circle(shade(col, 0.82), x, y - 7 * s, 5.2 * s);
  k.circle(col, x - 1.3 * s, y - 8 * s, 4 * s);
  k.circle(shade(col, 1.25), x - 2 * s, y - 9 * s, 1.8 * s, 0.8);
}

const FLOWER = [0xffffff, 0xf4d24c, 0xe879b0, 0x8ab6f5, 0xf08a4a];

const FEYC = [0xf06bb4, 0x9b6cf0, 0x35cfd0, 0xf5c542, 0x6fd66a];
export function feySparks(k, x, y, rnd) {
  for (let i = 0; i < 7; i++) {
    const [dx, dy] = spot(rnd, 40), c = FEYC[(rnd() * 5) | 0];
    k.circle(c, x + dx, y + dy - 6, 3.4, 0.25); k.circle(0xfffbe0, x + dx, y + dy - 6, 1.1);
  }
}

export function decorateHex(k, kind, cx, cy, rnd, { e = 0.5, shore = false, cold = false } = {}) {
  const R = 40;
  k.at(0, 0);
  if (kind === "feygrass" || kind === "feywood") { // разноцветные кроны, грибы, цветы, искры
    for (let i = 0; i < 12; i++) { const [dx, dy] = spot(rnd, R); k.circle(FEYC[(rnd() * 5) | 0], cx + dx, cy + dy, 1.6); }
    const list = [];
    for (let i = 0, n = kind === "feywood" ? 7 : 2; i < n; i++) { const [dx, dy] = spot(rnd, R); list.push([cy + dy, cx + dx, 0.8 + rnd() * 0.5, FEYC[(rnd() * 5) | 0]]); }
    for (const [y, x, s, col] of list.sort((a, b) => a[0] - b[0])) { k.circle(col, x, y - 7 * s, 9 * s, 0.22); oak(k, x, y, s, col); }
    if (rnd() < 0.6) { const [dx, dy] = spot(rnd, 26), x = cx + dx, y = cy + dy; k.rect(0xf3ead2, x - 1.5, y - 5, 3, 6); k.oval(0xe8457f, x, y - 6, 6, 3.6); k.circle(0xffffff, x - 2, y - 7, 1); k.circle(0xffffff, x + 2.5, y - 6, 0.8); }
    feySparks(k, cx, cy, rnd);
  } else if (kind === "ash" || kind === "deadwood") { // трещины, сухие деревья, кости, надгробия, туман
    for (let i = 0; i < 4; i++) { const [dx, dy] = spot(rnd, R), x = cx + dx, y = cy + dy; k.line(0x3d3739, 1.2, [x - 7, y + rnd() * 4, x, y, x + 3, y + 4, x + 8, y + 3], 0.7); }
    const list = [];
    for (let i = 0, n = kind === "deadwood" ? 8 : 1 + (rnd() * 2 | 0); i < n; i++) { const [dx, dy] = spot(rnd, R); list.push([cy + dy, cx + dx, 0.7 + rnd() * 0.6]); }
    for (const [y, x, s] of list.sort((a, b) => a[0] - b[0])) deadTree(k, x, y, s);
    if (rnd() < 0.45) { const [dx, dy] = spot(rnd, 26), x = cx + dx, y = cy + dy; k.circle(0xd9d3c2, x, y, 2.6); k.circle(0x222222, x - 1, y, 0.7); k.circle(0x222222, x + 1, y, 0.7); k.line(0xd9d3c2, 1.4, [x + 4, y + 2, x + 10, y + 5]); }
    if (rnd() < 0.3) { const [dx, dy] = spot(rnd, 24); for (const i of [-7, 0, 7]) { k.rect(0x9a9aa0, cx + dx + i - 2, cy + dy - 5, 4, 7); k.circle(0x9a9aa0, cx + dx + i, cy + dy - 5, 2); } }
    if (rnd() < 0.5) { const [dx, dy] = spot(rnd, 22); k.oval(0x8fe0a8, cx + dx, cy + dy, 22, 6, 0.13); }
  } else if (kind === "forest") {
    const n = 6 + (rnd() * 4 | 0), list = [];
    for (let i = 0; i < n; i++) { const [dx, dy] = spot(rnd, R); list.push([cy + dy, cx + dx, rnd(), rnd()]); }
    list.sort((a, b) => a[0] - b[0]);
    for (const [y, x, a, b] of list) {
      const col = [0x1f5a2a, 0x2b6b30, 0x1b4d28, 0x3a7a34][(b * 4) | 0];
      if (a < 0.62) pine(k, x, y, 0.85 + b * 0.5, col); else oak(k, x, y, 0.85 + b * 0.45, mix(col, 0x4d8a3a, 0.25));
    }
  } else if (kind === "grass") {
    for (let i = 0; i < 7; i++) { // пучки травы
      const [dx, dy] = spot(rnd, R + 4), x = cx + dx, y = cy + dy;
      k.line(0x4f8a36, 1.3, [x - 2, y, x - 3, y - 4, x, y, x, y - 5, x + 1, y, x + 3, y - 4], 0.8);
    }
    for (let i = 0; i < 5; i++) { const [dx, dy] = spot(rnd, R); k.circle(FLOWER[(rnd() * 5) | 0], cx + dx, cy + dy, 1.5, 0.9); }
    if (rnd() < 0.55) { const [dx, dy] = spot(rnd, 26); oak(k, cx + dx, cy + dy, 0.9 + rnd() * 0.4, 0x4d9440); }
    if (rnd() < 0.5) { const [dx, dy] = spot(rnd, 30); k.oval(0x000000, cx + dx, cy + dy + 1, 4, 1.5, 0.2); k.circle(0x3f7d34, cx + dx, cy + dy - 2, 3.2); k.circle(0x57a047, cx + dx - 1, cy + dy - 3, 2); }
  } else if (kind === "dirt") {
    for (let i = 0; i < 8; i++) { // камешки и сухая трава
      const [dx, dy] = spot(rnd, R), x = cx + dx, y = cy + dy, s = 1.5 + rnd() * 2;
      k.poly(0x6a5236, [x - s, y + 0.8, x - s * 0.6, y - s * 0.7, x + s * 0.8, y - s * 0.6, x + s, y + 0.8], 0.9);
      k.poly(0xb59a74, [x - s * 0.6, y - s * 0.7, x + s * 0.8, y - s * 0.6, x + s * 0.2, y - 0.1], 0.8);
    }
    for (let i = 0; i < 3; i++) { const [dx, dy] = spot(rnd, R), x = cx + dx, y = cy + dy; k.line(0xb9a560, 1.2, [x, y, x - 2, y - 4, x, y, x + 2, y - 4], 0.9); }
  } else if (kind === "desert" || kind === "sand") {
    const dune = kind === "desert" ? 0xb98d44 : 0xc9b878, hi = kind === "desert" ? 0xf2d594 : 0xf3eac0;
    const n = kind === "desert" ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const [dx, dy] = spot(rnd, 30), x = cx + dx, y = cy + dy, w = 9 + rnd() * 9;
      k.line(dune, 1.6, [x - w, y + 1, x - w * 0.4, y - 3, x + w * 0.2, y - 1.5, x + w, y + 1], 0.7);
      k.line(hi, 1.4, [x - w, y + 3.5, x - w * 0.4, y - 0.5, x + w * 0.2, y + 1, x + w, y + 3.5], 0.65);
    }
    if (kind === "desert" && rnd() < 0.5) { // кактус
      const [dx, dy] = spot(rnd, 26), x = cx + dx, y = cy + dy;
      k.oval(0x000000, x, y + 1, 4, 1.5, 0.2);
      k.line(0x3f7a3a, 2.6, [x, y, x, y - 9]); k.line(0x3f7a3a, 2.2, [x, y - 4, x - 4, y - 4, x - 4, y - 7]); k.line(0x3f7a3a, 2.2, [x, y - 5, x + 4, y - 5, x + 4, y - 8]);
    } else for (let i = 0; i < 6; i++) { const [dx, dy] = spot(rnd, R); k.circle(hi, cx + dx, cy + dy, 0.9, 0.7); }
  } else if (kind === "stone") { // горы
    const n = 2 + (rnd() < 0.55 ? 1 : 0), peaks = [];
    for (let i = 0; i < n; i++) peaks.push([cx + (i - (n - 1) / 2) * 20 + (rnd() - 0.5) * 8, cy + 8 + (rnd() - 0.5) * 10 - (i % 2) * 6, 17 + rnd() * 9]);
    peaks.sort((a, b) => a[1] - b[1]);
    for (const [x, y, h] of peaks) {
      const w = h * 0.9;
      k.oval(0x000000, x + 3, y + 1, w * 0.9, 3, 0.25);
      k.poly(0x6d6d74, [x - w, y, x, y - h, x + w, y]);
      k.poly(0x9b9ba3, [x - w, y, x, y - h, x - 1, y]);           // освещённая грань
      k.poly(0x56565d, [x, y - h, x + w, y, x + w * 0.2, y]);     // тень
      k.poly(0xf4f6fa, [x - h * 0.26, y - h * 0.74, x, y - h, x + h * 0.22, y - h * 0.78, x + h * 0.05, y - h * 0.68, x - h * 0.08, y - h * 0.8]);
      k.line(INK, 1, [x - w, y, x, y - h, x + w, y], 0.35);
    }
  } else if (kind === "snow") { // снега: заснеженные ели, сугробы, искорки
    for (let i = 0; i < 4; i++) { // сугробы
      const [dx, dy] = spot(rnd, 32), x = cx + dx, y = cy + dy, w = 8 + rnd() * 9;
      k.line(0xb7c8dc, 1.7, [x - w, y + 1, x - w * 0.45, y - 3, x + w * 0.2, y - 1.5, x + w, y + 1], 0.8);
      k.line(0xffffff, 1.6, [x - w, y + 3.2, x - w * 0.4, y - 0.4, x + w * 0.2, y + 1, x + w, y + 3.2], 0.9);
    }
    const n = 2 + (rnd() * 4 | 0), list = [];
    for (let i = 0; i < n; i++) { const [dx, dy] = spot(rnd, R); list.push([cy + dy, cx + dx, rnd()]); }
    list.sort((a, b) => a[0] - b[0]);
    for (const [y, x, b] of list) pine(k, x, y, 0.8 + b * 0.5, [0x2a5545, 0x1f4a3c, 0x2f5f4e][(b * 3) | 0], true);
    if (rnd() < 0.35) { const [dx, dy] = spot(rnd, 26); k.poly(0x7c7c88, [cx + dx - 5, cy + dy + 1, cx + dx - 3, cy + dy - 4, cx + dx + 3, cy + dy - 4, cx + dx + 5, cy + dy + 1]); k.poly(0xffffff, [cx + dx - 3, cy + dy - 4, cx + dx + 3, cy + dy - 4, cx + dx + 2, cy + dy - 1.5, cx + dx - 2, cy + dy - 2]); }
    for (let i = 0; i < 6; i++) { const [dx, dy] = spot(rnd, R); k.circle(0xcfe4f7, cx + dx, cy + dy, 0.9, 0.9); }
  } else if (kind === "mud" || kind === "mire") { // болото и кровавая топь: окна воды, камыш, кривые деревья
    const red = kind === "mire", wat = red ? 0x7d1f1d : 0x4a6150;
    for (let i = 0; i < 5; i++) { const [dx, dy] = spot(rnd, 30); k.oval(wat, cx + dx, cy + dy, 6 + rnd() * 7, 3 + rnd() * 2.5, 0.85); }
    for (let i = 0; i < 6; i++) { const [dx, dy] = spot(rnd, R), x = cx + dx, y = cy + dy; k.line(red ? 0x5a2a20 : 0x4f6b2a, 1.2, [x, y, x - 1, y - 5, x, y, x + 1, y - 6, x + 2, y, x + 3, y - 4], 0.9); }
    const list = []; for (let i = 0; i < 3; i++) { const [dx, dy] = spot(rnd, R); list.push([cy + dy, cx + dx, 0.7 + rnd() * 0.4]); }
    for (const [y, x, s] of list.sort((a, b) => a[0] - b[0])) red ? oak(k, x, y, s, 0x9a2a2a) : oak(k, x, y, s, 0x46653d);
    if (red && rnd() < 0.5) { const [dx, dy] = spot(rnd, 22), x = cx + dx, y = cy + dy; k.line(0x3b2815, 1.6, [x, y, x, y - 12, x + 7, y - 12]); k.line(0xb8a888, 1, [x + 6, y - 12, x + 6, y - 7]); } // виселица
    if (rnd() < 0.5) k.oval(red ? 0xd8a8a0 : 0xe8f0e0, cx, cy, 26, 7, 0.14); // туман над топью
  } else if (kind === "jungle") {
    const list = []; for (let i = 0; i < 9; i++) { const [dx, dy] = spot(rnd, R); list.push([cy + dy, cx + dx, rnd()]); }
    for (const [y, x, b] of list.sort((a, b) => a[0] - b[0])) { if (b < 0.35) { for (let j = 0; j < 6; j++) { const q = j * 1.05; k.line(0x2e7a2c, 2, [x, y - 6, x + Math.cos(q) * 7, y - 6 + Math.sin(q) * 4]); } k.line(0x6a4a2a, 1.6, [x, y, x, y - 6]); } else oak(k, x, y, 1 + b * 0.5, 0x1f6a2a); }
    if (rnd() < 0.35) { const [dx, dy] = spot(rnd, 20), x = cx + dx, y = cy + dy; for (let s2 = 0; s2 < 3; s2++) k.rect(0x8a8a7a, x - 8 + s2 * 2.5, y - s2 * 3, 16 - s2 * 5, 3); } // ступенчатый храм
  } else if (kind === "conifer") {
    const n = 7 + (rnd() * 4 | 0), list = [];
    for (let i = 0; i < n; i++) { const [dx, dy] = spot(rnd, R); list.push([cy + dy, cx + dx, rnd()]); }
    for (const [y, x, b] of list.sort((a, b) => a[0] - b[0])) pine(k, x, y, 0.8 + b * 0.6, [0x173826, 0x1d4530, 0x22492f][(b * 3) | 0]);
  } else if (kind === "scorched") {
    for (let i = 0; i < 5; i++) { const [dx, dy] = spot(rnd, R), x = cx + dx, y = cy + dy; k.line(0x1a1512, 1.2, [x - 6, y + rnd() * 3, x, y, x + 4, y + 3], 0.8); }
    const list = []; for (let i = 0; i < 5; i++) { const [dx, dy] = spot(rnd, R); list.push([cy + dy, cx + dx, 0.7 + rnd() * 0.5]); }
    for (const [y, x, s] of list.sort((a, b) => a[0] - b[0])) deadTree(k, x, y, s);
    if (rnd() < 0.5) { const [dx, dy] = spot(rnd, 20); smoke(k, cx + dx, cy + dy - 4); k.circle(0xff6a2a, cx + dx, cy + dy, 1.8, 0.8); }
  } else if (kind === "basalt" || kind === "volcano") {
    if (kind === "volcano") { // конус, кратер, лава
      const h = 30, w = 30;
      k.oval(0x000000, cx + 3, cy + 12, w, 5, 0.25);
      k.poly(0x3a3436, [cx - w, cy + 12, cx - 7, cy - h + 12, cx + 7, cy - h + 12, cx + w, cy + 12]);
      k.poly(0x5a5254, [cx - w, cy + 12, cx - 7, cy - h + 12, cx - 2, cy - h + 12, cx - 6, cy + 12]);
      k.oval(0xff5a1a, cx, cy - h + 12, 7, 2.2);
      k.line(0xff7a2a, 2, [cx + 2, cy - h + 13, cx + 6, cy - 8, cx + 3, cy, cx + 9, cy + 10], 0.9);
      smoke(k, cx - 1, cy - h + 6); smoke(k, cx + 3, cy - h + 2);
    } else for (let i = 0; i < 6; i++) { const [dx, dy] = spot(rnd, R), x = cx + dx, y = cy + dy; k.poly(0x1e1c1f, [x - 3, y + 2, x - 3, y - 3, x, y - 5, x + 3, y - 3, x + 3, y + 2]); k.poly(0x4a464c, [x - 2, y - 3, x, y - 4.5, x + 2, y - 3, x, y - 2]); }
    if (kind === "basalt" && rnd() < 0.6) { const [dx, dy] = spot(rnd, 26), x = cx + dx, y = cy + dy; k.line(0xff5a1a, 1.4, [x - 8, y, x - 2, y + 2, x + 3, y - 1, x + 9, y + 1], 0.9); }
  } else if (kind === "lavaisle" || kind === "mistisle") { // острова в море
    const isles = kind === "lavaisle" ? [[0, 0, 20]] : [[-16, -10, 9], [14, -12, 8], [-4, 12, 11], [18, 12, 6]];
    for (const [dx, dy, r] of isles) { k.oval(0x7fb7e6, cx + dx, cy + dy + 1, r + 3, r * 0.75 + 2, 0.5); k.oval(kind === "lavaisle" ? 0x5b5352 : 0x6f6a5a, cx + dx, cy + dy, r, r * 0.75); k.oval(kind === "lavaisle" ? 0x323034 : 0x6f9a5a, cx + dx - 1, cy + dy - 2, r * 0.8, r * 0.55); }
    if (kind === "lavaisle") { k.poly(0x2a2628, [cx - 9, cy + 2, cx - 3, cy - 12, cx + 3, cy - 12, cx + 9, cy + 2]); k.oval(0xff5a1a, cx, cy - 12, 3.5, 1.2); smoke(k, cx, cy - 16); }
    else { k.line(0x8b6a3e, 1.2, [cx - 16, cy - 10, cx + 14, cy - 12], 0.9); k.line(0x8b6a3e, 1.2, [cx - 4, cy + 12, cx - 16, cy - 10], 0.9); for (let i = 0; i < 3; i++) k.oval(0xffffff, cx + (rnd() - 0.5) * 50, cy + (rnd() - 0.5) * 40, 16, 5, 0.22); }
  } else if (kind === "water") {
    if (cold) { // льдины у холодных берегов
      const n = 2 + (rnd() * 3 | 0);
      for (let i = 0; i < n; i++) {
        const [dx, dy] = spot(rnd, 32), x = cx + dx, y = cy + dy, w = 6 + rnd() * 8, h = w * 0.5;
        k.oval(0x1d4f86, x + 1, y + 2, w, h, 0.3);
        k.poly(0xe9f4fb, [x - w, y, x - w * 0.5, y - h, x + w * 0.4, y - h * 0.9, x + w, y, x + w * 0.5, y + h * 0.8, x - w * 0.4, y + h * 0.9]);
        k.poly(0xb7d6ea, [x + w * 0.1, y - h * 0.9, x + w, y, x + w * 0.5, y + h * 0.8, x + w * 0.1, y + h * 0.3]);
      }
    }
    if (e < 0.4 && !shore) {
      const n = 1 + (rnd() * 3 | 0);
      for (let i = 0; i < n; i++) {
        const [dx, dy] = spot(rnd, 32), x = cx + dx, y = cy + dy, w = 6 + rnd() * 5;
        k.line(0xffffff, 1.3, [x - w, y, x - w / 2, y - 2, x, y, x + w / 2, y - 2, x + w, y], 0.2);
      }
    }
  }
}

// Берег: светлая пена на суше и светлая отмель на воде вдоль общей стороны
export function shoreEdge(k, a, b, landSide) {
  if (landSide) {
    k.line(0xf6f2d8, 3.2, [a[0], a[1], b[0], b[1]], 0.85);
  } else {
    k.line(0x7fb7e6, 9, [a[0], a[1], b[0], b[1]], 0.35);
    k.line(0xa9d3f2, 4, [a[0], a[1], b[0], b[1]], 0.45);
  }
}

// ---------------------------------------------------------------- Значки
function house(k, x, y, w, h, roof, wall = 0xe3d2ae, ruined = false) {
  roof = roofOf(roof);
  k.oval(0x000000, x + 2, y + 1, w * 0.62, 2.4, 0.25);
  if (!ruined) {
    k.rect(wall, x - w / 2, y - h, w, h);
    k.rect(shade(wall, 0.8), x + w * 0.1, y - h, w * 0.4, h);
    const top = y - h - h * 0.75;
    k.poly(roof, [x - w / 2 - 2, y - h, x, top, x + w / 2 + 2, y - h]);
    k.poly(shade(roof, 0.74), [x, top, x + w / 2 + 2, y - h, x, y - h]);
    k.rect(0x4a2f1b, x - w * 0.12, y - h * 0.5, w * 0.24, h * 0.5);
    k.rect(0xf2cf6a, x - w * 0.42, y - h * 0.78, w * 0.2, h * 0.24);
    k.line(INK, 1, [x - w / 2 - 2, y - h, x, top, x + w / 2 + 2, y - h], 0.55);
    k.line(INK, 1, [x - w / 2, y - h, x - w / 2, y, x + w / 2, y, x + w / 2, y - h], 0.55);
  } else {
    const c = 0x9d968a;
    k.poly(c, [x - w / 2, y, x - w / 2, y - h * 0.9, x - w * 0.2, y - h * 0.6, x, y - h * 1.1, x + w * 0.22, y - h * 0.5, x + w / 2, y - h * 0.8, x + w / 2, y]);
    k.poly(shade(c, 0.78), [x + w * 0.1, y, x + w * 0.1, y - h * 0.7, x + w * 0.22, y - h * 0.5, x + w / 2, y - h * 0.8, x + w / 2, y]);
    k.rect(0x1f1a16, x - w * 0.14, y - h * 0.55, w * 0.28, h * 0.55);
    k.line(0x4a3220, 1.6, [x - w / 2 - 1, y - h * 0.9, x - w * 0.1, y - h * 1.5], 0.95); // торчащие стропила
    k.line(0x4a3220, 1.6, [x + w / 2 + 1, y - h * 0.8, x + w * 0.2, y - h * 1.3], 0.95);
    k.line(INK, 1, [x - w / 2, y, x - w / 2, y - h * 0.9, x - w * 0.2, y - h * 0.6, x, y - h * 1.1, x + w * 0.22, y - h * 0.5, x + w / 2, y - h * 0.8, x + w / 2, y], 0.5);
  }
}

function tower(k, x, y, w, h, roof, stone, ruined = false) {
  roof = roofOf(roof);
  k.oval(0x000000, x + 2, y + 1, w * 0.75, 2.6, 0.28);
  if (!ruined) {
    k.rect(stone, x - w / 2, y - h, w, h);
    k.rect(shade(stone, 0.78), x + w * 0.05, y - h, w * 0.45, h);
    const top = y - h - w * 1.05;
    k.poly(roof, [x - w / 2 - 2, y - h, x, top, x + w / 2 + 2, y - h]);
    k.poly(shade(roof, 0.72), [x, top, x + w / 2 + 2, y - h, x, y - h]);
    k.rect(0x2a1c12, x - 1, y - h * 0.72, 2, h * 0.3);
    k.line(INK, 1, [x - w / 2, y, x - w / 2, y - h, x + w / 2, y - h, x + w / 2, y], 0.5);
  } else {
    const c = stone;
    k.poly(c, [x - w / 2, y, x - w / 2, y - h * 0.9, x - w * 0.2, y - h * 0.7, x - w * 0.05, y - h, x + w * 0.2, y - h * 0.6, x + w / 2, y - h * 0.75, x + w / 2, y]);
    k.poly(shade(c, 0.76), [x + w * 0.05, y, x + w * 0.05, y - h * 0.85, x + w * 0.2, y - h * 0.6, x + w / 2, y - h * 0.75, x + w / 2, y]);
    k.rect(0x1d1814, x - 1.2, y - h * 0.62, 2.4, h * 0.3);
    k.line(INK, 1, [x - w / 2, y, x - w / 2, y - h * 0.9, x - w * 0.2, y - h * 0.7, x - w * 0.05, y - h, x + w * 0.2, y - h * 0.6, x + w / 2, y - h * 0.75, x + w / 2, y], 0.5);
  }
}

function wallSeg(k, x0, x1, y, h, col, crenel = true) {
  k.rect(col, x0, y - h, x1 - x0, h);
  k.rect(shade(col, 0.78), x0, y - h * 0.3, x1 - x0, h * 0.3);
  if (crenel) for (let x = x0 + 1; x < x1 - 3; x += 7) k.rect(col, x, y - h - 3, 4, 3.2);
  for (let x = x0 + 5; x < x1 - 3; x += 9) k.line(INK, 0.8, [x, y - h * 0.7, x, y - h * 0.4], 0.3);
  k.line(INK, 1, [x0, y, x0, y - h, x1, y - h, x1, y], 0.45);
}

function rubble(k, rnd, x, y, n, rx, ry, col) {
  for (let i = 0; i < n; i++) {
    const dx = (rnd() - 0.5) * 2 * rx, dy = (rnd() - 0.5) * 2 * ry, s = 1.6 + rnd() * 2.4;
    k.poly(shade(col, 0.7 + rnd() * 0.4), [x + dx - s, y + dy + s * 0.6, x + dx - s * 0.7, y + dy - s * 0.6, x + dx + s * 0.6, y + dy - s * 0.7, x + dx + s, y + dy + s * 0.5]);
  }
}
function moss(k, rnd, x, y, n, rx, ry) {
  for (let i = 0; i < n; i++) k.circle(rnd() < 0.5 ? 0x5f8a3a : 0x4b7330, x + (rnd() - 0.5) * 2 * rx, y + (rnd() - 0.5) * 2 * ry, 1.2 + rnd() * 1.5, 0.85);
}
function deadTree(k, x, y, s = 1) {
  k.oval(0x000000, x, y + 1, 5 * s, 2 * s, 0.22);
  k.line(0x3a2a1c, 2 * s, [x, y, x, y - 11 * s]);
  k.line(0x3a2a1c, 1.3 * s, [x, y - 6 * s, x - 5 * s, y - 11 * s]);
  k.line(0x3a2a1c, 1.3 * s, [x, y - 8 * s, x + 5 * s, y - 13 * s]);
  k.line(0x3a2a1c, 1 * s, [x - 3 * s, y - 8.5 * s, x - 6 * s, y - 8 * s]);
}
function crows(k, x, y) {
  for (const [dx, dy] of [[0, 0], [8, 4], [-7, 6]]) k.line(0x1a1a1a, 1.3, [x + dx - 3, y + dy - 1.5, x + dx, y + dy, x + dx + 3, y + dy - 1.5], 0.9);
}
function smoke(k, x, y) { for (let i = 0; i < 3; i++) k.circle(0xe9e9e9, x + i * 2.5, y - i * 5, 2 + i * 0.9, 0.5 - i * 0.1); }
function banner(k, x, y, col, h = 12) {
  k.line(0x3a2a1c, 1.4, [x, y, x, y - h]);
  k.poly(col, [x, y - h, x + 9, y - h + 2.2, x + 6, y - h + 4.2, x + 9, y - h + 6.4, x, y - h + 6.4]);
}

export const ICON = {
  // --- живой город: стена с башнями, дома, собор
  city(k, x, y, rnd) {
    k.at(x, y);
    k.oval(gr(0xd8c9a0), 0, 20, 46, 17, 0.4);
    k.oval(0x000000, 0, 24, 44, 9, 0.3);
    const stone = 0xd9cfb6;
    wallSeg(k, -30, 30, -2, 9, shade(stone, 0.88));
    house(k, -19, 2, 14, 9, 0xb5412c); house(k, 19, 2, 14, 9, 0xc9663a);
    house(k, -9, 10, 11, 8, 0x9c3a2c, 0xdccaa0); house(k, 10, 10, 11, 8, 0xb5412c, 0xdccaa0);
    // собор
    k.rect(0xe6dcc4, -8, -22, 16, 24); k.rect(shade(0xe6dcc4, 0.8), 1, -22, 7, 24);
    k.poly(roofOf(0x3d5a8f), [-10, -22, 0, -41, 10, -22]); k.poly(roofOf(0x2d4573), [0, -41, 10, -22, 0, -22]);
    k.rect(0x2a1c12, -2, -16, 4, 7); k.circle(0xf2cf6a, 0, -26, 2.2);
    k.line(INK, 1, [-8, 2, -8, -22, 8, -22, 8, 2], 0.5);
    banner(k, 0, -41, 0xf0c33c, 11);
    // передняя стена с воротами
    wallSeg(k, -37, 37, 24, 15, stone);
    k.rect(0x2a1a10, -6, 11, 12, 13); k.circle(0x2a1a10, 0, 11, 6);
    k.rect(0x6b4a2b, -4.5, 13, 9, 11); k.line(0x2a1a10, 1, [0, 8, 0, 24], 0.8);
    tower(k, -38, 26, 14, 30, 0xb5412c, stone);
    tower(k, 38, 26, 14, 30, 0xb5412c, stone);
    banner(k, -38, -22, 0xc0392b, 8); banner(k, 38, -22, 0xc0392b, 8);
    drifts(k, 44);
  },
  // --- мегаполис (0.44): широкая двойная стена, кварталы ярусами, собор и цитадель, золотые знамёна
  metropolis(k, x, y, rnd) {
    k.at(x, y);
    k.oval(0xf0c33c, 0, 22, 66, 24, 0.22); // золотое сияние — видно издалека
    k.oval(gr(0xd8c9a0), 0, 20, 62, 21, 0.45);
    k.oval(0x000000, 0, 26, 60, 11, 0.3);
    const stone = 0xd9cfb6, roofs = [0xb5412c, 0xc9663a, 0x9c3a2c, 0xa8482f];
    wallSeg(k, -50, 50, -6, 9, shade(stone, 0.85)); // дальняя стена
    for (let i = 0; i < 9; i++) house(k, -44 + i * 11, -4 + (i % 2) * 2, 10, 8, roofs[i % 4]);
    // верхний город: цитадель слева, собор справа
    wallSeg(k, -28, 28, 4, 8, shade(stone, 0.92));
    tower(k, -16, 2, 13, 30, 0x3d5a8f, 0xe6dcc4); banner(k, -16, -42, 0xf0c33c, 12);
    tower(k, -6, 4, 9, 22, 0x3d5a8f, 0xe6dcc4);
    k.rect(0xe6dcc4, 6, -24, 16, 28); k.rect(shade(0xe6dcc4, 0.8), 15, -24, 7, 28);
    k.poly(roofOf(0x3d5a8f), [4, -24, 14, -44, 24, -24]); k.poly(roofOf(0x2d4573), [14, -44, 24, -24, 14, -24]);
    k.circle(0xf2cf6a, 14, -29, 2.4); banner(k, 14, -44, 0xf0c33c, 11);
    for (let i = 0; i < 8; i++) house(k, -48 + i * 13.5, 14 + (i % 2) * 2, 11, 8, roofs[(i + 1) % 4], 0xdccaa0);
    // передняя стена с воротами и башнями
    wallSeg(k, -58, 58, 28, 16, stone);
    k.rect(0x2a1a10, -7, 14, 14, 14); k.circle(0x2a1a10, 0, 14, 7);
    k.rect(0x6b4a2b, -5, 16, 10, 12);
    for (const tx of [-58, -20, 20, 58]) tower(k, tx, 30, 14, 32, 0xb5412c, stone);
    banner(k, -58, -20, 0xf0c33c, 8); banner(k, 58, -20, 0xf0c33c, 8);
    drifts(k, 64);
  },
  // --- заброшенный город: проломы в стене, обвалившиеся башни, руины, мох, вороны
  city_ruin(k, x, y, rnd) {
    k.at(x, y);
    k.oval(gr(0x6e6a55), 0, 20, 46, 17, 0.4);
    k.oval(0x000000, 0, 24, 44, 9, 0.28);
    const st = 0x9a948a;
    wallSeg(k, -30, -12, -2, 8, shade(st, 0.88), false); wallSeg(k, 8, 28, -2, 5, shade(st, 0.88), false);
    house(k, -18, 3, 14, 9, 0, st, true); house(k, 17, 3, 14, 8, 0, st, true);
    house(k, -8, 11, 11, 8, 0, st, true);
    // обломок собора
    k.poly(0xb3ab9a, [-8, 2, -8, -20, -4, -15, 0, -26, 3, -13, 8, -18, 8, 2]);
    k.poly(0x8a8374, [1, 2, 1, -14, 3, -13, 8, -18, 8, 2]);
    k.poly(0x1d1814, [-2.5, 2, -2.5, -9, 0, -12, 2.5, -9, 2.5, 2]);
    k.line(INK, 1, [-8, 2, -8, -20, -4, -15, 0, -26, 3, -13, 8, -18, 8, 2], 0.5);
    // передняя стена с проломом
    wallSeg(k, -37, -12, 24, 14, st, false); wallSeg(k, 12, 37, 24, 11, st, false);
    rubble(k, rnd, 0, 21, 9, 12, 3, st);
    tower(k, -38, 26, 14, 28, 0, st, true);
    tower(k, 38, 26, 12, 16, 0, st, true);
    rubble(k, rnd, 36, 26, 6, 9, 2.5, st);
    moss(k, rnd, -30, 14, 7, 8, 5); moss(k, rnd, 24, 16, 6, 8, 4); moss(k, rnd, 0, -6, 4, 6, 3);
    deadTree(k, 26, -4, 1.05);
    k.oval(0xdfe6e8, 0, 6, 40, 9, 0.12); // туман
    drifts(k, 44);
    crows(k, -12, -34);
  },
  // --- живая деревня: домики, дымок, дерево, стог
  village(k, x, y, rnd) {
    k.at(x, y);
    k.oval(gr(0xc9a96b), 0, 14, 34, 15, 0.45);
    k.oval(0x000000, 0, 18, 32, 8, 0.25);
    house(k, -15, 3, 16, 11, 0xb5412c);
    house(k, 15, 1, 14, 10, 0xc79a43, 0xe8d6a6);
    smoke(k, -10, -14);
    house(k, -1, 20, 20, 13, 0xa83c2a);
    k.oval(0xe0b83e, -30, 20, 6, 4.5); k.oval(0xf4d466, -31, 18.5, 4, 2.6);
    k.oval(0x000000, 30, 21, 6, 2, 0.22); k.rect(0x5a3d24, 29, 14, 2.4, 8);
    if (SNOW) pine(k, 30, 22, 1.5, 0x2a5545, true);
    else { k.circle(0x2f6f33, 30, 10, 7); k.circle(0x4a9142, 28, 8, 5); k.circle(0x78bd5e, 26.5, 6.5, 2, 0.8); }
    drifts(k, 34);
  },
  // --- заброшенная деревня: остовы домов, обугленные балки, воронья стая
  village_ruin(k, x, y, rnd) {
    k.at(x, y);
    k.oval(gr(0x6a6048), 0, 14, 34, 15, 0.4);
    k.oval(0x000000, 0, 18, 32, 8, 0.25);
    house(k, -15, 3, 16, 11, 0, 0xa59c8a, true);
    house(k, 16, 2, 14, 9, 0, 0xa59c8a, true);
    k.oval(0x2d2a28, -1, 20, 14, 5, 0.7); // пепелище
    k.line(0x3a2a1c, 2.2, [-10, 18, 6, 14]); k.line(0x3a2a1c, 2.2, [-6, 23, 9, 21]); k.line(0x2a1c12, 2, [-9, 15, -2, 24]);
    rubble(k, rnd, 0, 20, 5, 10, 3, 0x8a8374);
    moss(k, rnd, -28, 18, 6, 6, 4); moss(k, rnd, 26, 20, 5, 6, 3);
    deadTree(k, 30, 20, 1);
    drifts(k, 34);
    crows(k, 4, -24);
  },
  // --- подземелья: разные значки по названию
  dungeon_cave(k, x, y) { // грот, логово
    k.at(x, y);
    k.oval(0x000000, 0, 20, 34, 8, 0.3);
    k.poly(0x7c776e, [-34, 22, -28, -2, -16, -16, -2, -24, 14, -18, 28, -6, 34, 22]);
    k.poly(0x9b968b, [-28, -2, -16, -16, -2, -24, -6, -6, -20, 4]);
    k.poly(0x5b574f, [14, -18, 28, -6, 34, 22, 18, 22, 20, 0]);
    k.poly(0x14110f, [-15, 22, -15, 4, -9, -6, 0, -10, 9, -6, 15, 4, 15, 22]);
    k.poly(0x070605, [-8, 22, -8, 8, -4, 0, 4, 0, 8, 8, 8, 22]);
    k.line(INK, 1.2, [-34, 22, -28, -2, -16, -16, -2, -24, 14, -18, 28, -6, 34, 22], 0.55);
    k.circle(0xe9e2cf, -20, 22, 2.6); k.circle(0xe9e2cf, 20, 21, 2.2); k.line(0xe9e2cf, 2, [-26, 19, -22, 22]); // кости
    k.circle(0x4f7a32, -26, 6, 3, 0.85); k.circle(0x4f7a32, 27, 9, 3, 0.85);
    k.circle(0xffd24a, -3, 14, 1.2, 0.95); k.circle(0xffd24a, 3, 14, 1.2, 0.95); // глаза во тьме
  },
  dungeon_crypt(k, x, y) { // склеп, крипта, катакомбы
    k.at(x, y);
    k.oval(0x000000, 0, 22, 32, 8, 0.3);
    k.rect(0x9a9aa4, -26, -2, 52, 24); k.rect(0x7c7c86, 2, -2, 24, 24);
    k.poly(0x84848e, [-30, -2, 0, -26, 30, -2]); k.poly(0x666670, [0, -26, 30, -2, 0, -2]);
    k.poly(0x14110f, [-8, 22, -8, 7, 0, -1, 8, 7, 8, 22]);
    k.rect(0x777781, -12, 20, 24, 4);
    k.rect(0x777781, -20, -2, 5, 24); k.rect(0x777781, 15, -2, 5, 24);
    k.line(0xd8d8e0, 2.2, [0, -22, 0, -10]); k.line(0xd8d8e0, 2.2, [-4, -18, 4, -18]); // крест
    k.line(INK, 1.2, [-26, 22, -26, -2, 0, -26, 26, -2, 26, 22], 0.55);
    k.oval(0x000000, -33, 22, 5, 2, 0.25); k.rect(0x8a8a94, -35, 8, 5, 14); k.poly(0x8a8a94, [-35, 8, -32.5, 4, -30, 8]);
    k.oval(0x000000, 33, 22, 5, 2, 0.25); k.rect(0x8a8a94, 30, 10, 5, 12); k.poly(0x8a8a94, [30, 10, 32.5, 6, 35, 10]);
    k.circle(0xe9e9df, 0, 0, 3.4); k.rect(0xe9e9df, -2, 2, 4, 3); k.circle(0x14110f, -1.3, -0.3, 0.9); k.circle(0x14110f, 1.3, -0.3, 0.9); // череп
    moss(k, seeded(3, 5, 11), -16, 20, 3, 4, 2);
  },
  dungeon_mine(k, x, y) { // шахта
    k.at(x, y);
    k.oval(0x000000, 0, 22, 34, 8, 0.3);
    k.poly(0x7a6a58, [-34, 22, -26, -4, -10, -18, 8, -20, 24, -10, 34, 22]);
    k.poly(0x9a8a76, [-26, -4, -10, -18, 8, -20, -2, -4, -16, 6]);
    k.poly(0x5a4c3e, [24, -10, 34, 22, 16, 22, 18, -2]);
    k.rect(0x0e0c0a, -13, 2, 26, 20);
    k.rect(0x7a5230, -16, -2, 5, 24); k.rect(0x7a5230, 11, -2, 5, 24); k.rect(0x8f6238, -17, -4, 34, 5);
    k.line(INK, 1, [-16, 22, -16, -4, 16, -4, 16, 22], 0.6);
    k.line(0x8a8a90, 1.6, [-7, 22, -2, 8, 0, 22]); k.line(0x8a8a90, 1.6, [7, 22, 2, 8]); // рельсы
    k.line(0x6a4a2a, 1.4, [-9, 15, 9, 15]); k.line(0x6a4a2a, 1.4, [-7, 19, 7, 19]);
    k.rect(0x4a3a2a, 20, 14, 12, 8); k.poly(0x8a8a90, [20, 14, 32, 14, 30, 12, 22, 12]); // вагонетка
    k.circle(0x222222, 23, 23, 2); k.circle(0x222222, 29, 23, 2);
    k.circle(0x9ad7ee, -26, 12, 2, 0.9); k.circle(0xd88ae8, -22, 6, 1.7, 0.9); // самоцветы
    k.line(0x3a2a1c, 1.6, [-30, 18, -22, 10]); k.poly(0x8a8a90, [-24, 8, -20, 9, -22, 12]); // кирка
  },
  dungeon_ruins(k, x, y) { // руины
    k.at(x, y);
    k.oval(0x000000, 0, 22, 34, 8, 0.28);
    k.oval(0x8a8473, 0, 18, 34, 10, 0.5);
    const c = 0xcfc8b8;
    for (const [px, h, bro] of [[-26, 30, 1], [-10, 36, 0], [8, 22, 1], [24, 33, 0]]) {
      k.rect(shade(c, 0.78), px, 20 - h, 8, h); k.rect(c, px, 20 - h, 5, h);
      k.rect(0xe8e2d4, px - 2, 18, 12, 4);
      if (bro) k.poly(0x8a8473, [px - 1, 20 - h, px + 4, 20 - h - 4, px + 9, 20 - h]);
      else { k.rect(0xe8e2d4, px - 2, 20 - h - 4, 12, 4); }
      k.line(INK, 0.9, [px, 20, px, 20 - h, px + 8, 20 - h, px + 8, 20], 0.4);
    }
    k.rect(0xb9b2a0, -22, -10, 44, 4); k.rect(shade(0xb9b2a0, 0.8), -22, -6, 44, 2);
    k.oval(0x000000, 0, 24, 36, 4, 0.2);
    k.poly(0x14110f, [-5, 22, -5, 12, 0, 8, 5, 12, 5, 22]); // тёмный проход между колоннами
    k.circle(0xb9b2a0, -33, 22, 3); k.circle(0xa49d8c, 34, 21, 3.4); k.circle(0xb9b2a0, 2, 24, 2.4);
    moss(k, seeded(4, 9, 13), 0, 18, 6, 26, 3);
  },
  dungeon_gate(k, x, y) { // подземелье, лабиринт: каменная арка с лестницей вниз
    k.at(x, y);
    k.oval(0x000000, 0, 22, 34, 8, 0.3);
    k.poly(0x6a6a74, [-34, 22, -30, 0, -18, -14, 18, -14, 30, 0, 34, 22]);
    k.poly(0x8a8a96, [-30, 0, -18, -14, 18, -14, 12, -4, -14, -4]);
    k.rect(0x7a7a86, -22, -8, 44, 30);
    k.rect(0x5e5e68, 8, -8, 14, 30);
    k.poly(0x120f14, [-11, 22, -11, 2, -7, -5, 0, -8, 7, -5, 11, 2, 11, 22]);
    for (let i = 0; i < 4; i++) k.rect([0x4a4a54, 0x3a3a44, 0x2a2a34, 0x1a1a22][i], -11 + i * 1.6, 8 + i * 3.6, 22 - i * 3.2, 3.2);
    k.line(0xc8c8d2, 1.2, [-11, 2, -7, -5, 0, -8, 7, -5, 11, 2], 0.8);
    k.rect(0x5a3d24, -19, 2, 2, 8); k.circle(0xff9a2a, -18, 0, 3.2); k.circle(0xffd24a, -18, -0.8, 1.7);
    k.rect(0x5a3d24, 17, 2, 2, 8); k.circle(0xff9a2a, 18, 0, 3.2); k.circle(0xffd24a, 18, -0.8, 1.7);
    k.circle(0xff9a2a, -18, 0, 8, 0.15); k.circle(0xff9a2a, 18, 0, 8, 0.15);
    k.line(INK, 1.2, [-34, 22, -30, 0, -18, -14, 18, -14, 30, 0, 34, 22], 0.5);
  }
};

export { deadTree };
// --- мёртвые поселения: остовы + зелёное свечение, черепа на пиках
for (const kind of ["city", "village"]) ICON[`${kind}_dead`] = (k, x, y, rnd) => {
  k.at(x, y);
  const r = kind === "city" ? 46 : 34;
  k.oval(0x5fe08a, 0, 8, r + 4, r * 0.55, 0.22);
  ICON[`${kind}_ruin`](k, x, y, rnd);
  for (const sx of [-r + 8, r - 8]) {
    k.line(0x2b1b10, 1.6, [sx, 30, sx, 14]);
    k.circle(0xe9e4d2, sx, 12, 3.6); k.circle(0x1d5a30, sx - 1.3, 11.6, 1); k.circle(0x1d5a30, sx + 1.3, 11.6, 1);
  }
  for (const [dx, dy, s] of [[0, -28, 4], [-14, -14, 2.6], [15, -18, 2.2]]) { k.circle(0x8dffb0, dx, dy, s * 2.2, 0.18); k.circle(0xc8ffd8, dx, dy, s * 0.7, 0.9); }
};

export function dungeonIcon(name = "") {
  if (/Склеп|Крипта|Катакомбы/.test(name)) return "dungeon_crypt";
  if (/Грот|Логово/.test(name)) return "dungeon_cave";
  if (/Шахта/.test(name)) return "dungeon_mine";
  if (/Руины/.test(name)) return "dungeon_ruins";
  return "dungeon_gate";
}

// Тропинка между двумя точками: слегка извилистая
export function trail(k, a, b, rnd) {
  const pts = [], n = 7, dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  const bend = (rnd() - 0.5) * 24;
  for (let i = 0; i <= n; i++) {
    const t = i / n, w = Math.sin(t * Math.PI) * bend + (i > 0 && i < n ? (rnd() - 0.5) * 4 : 0);
    pts.push(a[0] + dx * t + nx * w, a[1] + dy * t + ny * w);
  }
  k.line(0x5a4128, 7, pts, 0.38);
  k.line(0xd1b57a, 4.2, pts, 0.9);
  k.line(0xeed9a2, 1.4, pts, 0.6);
  return pts;
}
export { seeded };
