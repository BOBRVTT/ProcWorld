// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Внутренние перегородки: жилой дом делится на 2–3 комнаты стенами с дверными проёмами.
// Всё считается из сида и координат дома, поэтому у всех клиентов результат одинаков.
// Размеры на картинке: внешняя стена занимает 0.2 клетки с внутренней стороны контура, перегородка — 0.2 по линии сетки.
import { seeded } from "./rng.js";

export const WALL_T = 0.2;

export function partition(m, b) {
  const { x, y, w, h } = b, rand = seeded(x, y, m.seed + 4242);
  const lx = w >= h;                          // длинная ось дома горизонтальна
  const o = lx ? x : y, len = lx ? w : h;     // начало и длина вдоль длинной оси
  const c0 = lx ? y : x, span = lx ? h : w;   // то же поперёк
  const L = len - 2, S = span - 2;            // внутренние клетки
  if (L < 5 || S < 3) return;                 // слишком тесно для двух комнат
  const n = L >= 8 && rand() < 0.55 ? 3 : 2;  // комнат: 2 или 3

  // не ставим перегородку вплотную к наружной двери
  const dc = lx ? b.door[0] : b.door[1];
  const onLong = lx ? (b.face === "N" || b.face === "S") : (b.face === "E" || b.face === "W");
  const bad = p => onLong && (p === dc || p === dc + 1);

  const lines = [];
  for (let k = 1; k < n; k++) {
    const jitter = [-1, 0, 0, 1][rand() * 4 | 0], ideal = o + 1 + Math.round(L * k / n);
    for (const j of [jitter, 0, 1, -1, 2, -2]) {
      const p = ideal + j;
      if (p < o + 3 || p > o + len - 3 || bad(p) || (lines.length && p - lines.at(-1) < 3)) continue;
      lines.push(p); break;
    }
  }
  if (!lines.length) return;

  b.parts = []; b.gaps = [];
  const lo = S >= 4 ? 1 : 0, hi = S >= 4 ? S - 2 : S - 1;
  for (const p of lines) {
    const ci = c0 + 1 + lo + Math.floor(rand() * (hi - lo + 1)); // клетка дверного проёма
    const seg = (a, c, door = 0) => { const wl = lx ? m.wall(p, a, p, c, door) : m.wall(a, p, c, p, door); wl.part = true; return wl; };
    b.parts.push([seg(c0, ci), seg(ci, ci + 1, 1), seg(ci + 1, c0 + span)]);
    b.gaps.push(lx ? { x: p - 1.1, y: ci - 0.3, w: 2.2, h: 1.6 } : { x: ci - 0.3, y: p - 1.1, w: 1.6, h: 2.2 });
  }

  // комнаты как прямоугольники видимого пола (с учётом толщины стен)
  const bounds = [o, ...lines, o + len];
  b.rooms = bounds.slice(0, -1).map((s, k) => {
    const a1 = k === 0 ? o + WALL_T : lines[k - 1] + WALL_T / 2, a2 = k === lines.length ? o + len - WALL_T : lines[k] - WALL_T / 2;
    const b1 = c0 + WALL_T, b2 = c0 + span - WALL_T;
    return lx ? { x: a1, y: b1, w: a2 - a1, h: b2 - b1 } : { x: b1, y: a1, w: b2 - b1, h: a2 - a1 };
  });
  // вход — в комнате, где наружная дверь; остальные по порядку: спальня, кладовая/мастерская
  const entry = bounds.findIndex((s, k) => k < bounds.length - 1 && dc >= s && dc < bounds[k + 1]);
  const rest = ["bed", "work"];
  b.rooms.forEach((r, k) => { r.kind = k === entry ? "living" : rest.shift(); });
}
