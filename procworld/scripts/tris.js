// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Фигуры рисунка (прямоугольник, круг, многоугольник) → треугольники для видеокарты. Без PIXI, работает и в фоновом потоке.
// Круги делятся на столько же частей, сколько у PixiJS 7, поэтому картинка та же.
import earcut from "./earcut.js";

const spokes = new Map(); // число четвертей → углы круга
function circle(n) {
  let a = spokes.get(n);
  if (!a) { a = new Float64Array(n * 8); for (let i = 0; i < n * 4; i++) { const f = Math.PI / 2 * (i / n); a[i * 2] = Math.cos(f); a[i * 2 + 1] = Math.sin(f); } spokes.set(n, a); }
  return a;
}
// ops: [вид, цвет, прозрачность, числа] в порядке рисования → { pos, col, idx }
export function meshOps(ops) {
  const pos = [], col = [], idx = [];
  for (const [kind, color, alpha, v] of ops) {
    const base = pos.length / 2;
    if (kind === "r") {
      const [x, y, w, h] = v;
      pos.push(x, y, x + w, y, x + w, y + h, x, y + h);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    } else if (kind === "c") {
      const [x, y, r] = v, n = Math.ceil(2.3 * Math.sqrt(r + r));
      if (!(r > 0)) continue;
      const a = circle(n), k = n * 4;
      pos.push(x, y);
      for (let i = 0; i < k; i++) { pos.push(x + a[i * 2] * r, y + a[i * 2 + 1] * r); idx.push(base, base + 1 + i, base + 1 + (i + 1) % k); }
    } else {
      if (v.length < 6) continue;
      for (const n of v) pos.push(n);
      if (v.length === 6) idx.push(base, base + 1, base + 2); else for (const i of earcut(v, null, 2)) idx.push(base + i);
    }
    const R = color >> 16 & 255, G = color >> 8 & 255, B = color & 255, A = Math.round(Math.max(0, Math.min(1, alpha ?? 1)) * 255);
    for (let i = pos.length / 2 - base; i > 0; i--) col.push(R, G, B, A);
  }
  return { pos: new Float32Array(pos), col: new Uint8Array(col), idx: new Uint32Array(idx) };
}
