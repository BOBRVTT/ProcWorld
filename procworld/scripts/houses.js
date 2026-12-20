// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// 0.45: из чего построены дома (только картинка, одинаково на всех клиентах): дерево, камень, глина (саман), плетень с соломой.
// По биому, достатку и назначению здания; у каждого дома свой материал, но повторяемо.
export function houseMat(b, m) {
  if (b.pid >= 0 && m.blds?.[b.pid]) b = m.blds[b.pid]; // 0.48: пристройка — из того же материала, что и дом
  if (b.castle || b.role === "keep" || b.role === "tower") return "stone";
  const g = m.biome5 ?? m.biome, w = m.wealth ?? (m.kind === "city" ? 4 : 3);
  const r = b.matR ?? ((((b.x * 73856093) ^ (b.y * 19349663) ^ 0x5bd1e995) >>> 0) % 1000) / 1000; // 0.49: у постройки героев — свой случайный материал
  if (["temple", "barracks"].includes(b.role)) return "stone";
  if (b.role === "forge") return r < 0.6 ? "stone" : "wood";
  if (g === "desert") return r < 0.72 ? "clay" : "stone";
  if (g === "volcanic" || g === "volcano" || g === "lavaisle" || g === "scorched") return r < 0.65 ? "stone" : "clay";
  if (g === "snow" || g === "mountain") return r < (w >= 4 ? 0.6 : 0.4) ? "stone" : "wood";
  if (g === "swamp" || g === "wetland" || g === "mire" || g === "jungle") return r < 0.5 ? "wood" : "wattle";
  if (w <= 2) return r < 0.5 ? "wattle" : r < 0.95 ? "wood" : "stone";
  if (w >= 5) return r < 0.5 ? "stone" : r < 0.9 ? "wood" : "wattle";
  if (m.kind === "village") return r < 0.35 ? "wattle" : r < 0.85 ? "wood" : "stone";
  return r < 0.5 ? "wood" : r < 0.78 ? "stone" : "wattle";
}
// Материал по клетке (дома без материала — дерево)
export function matAt(m, x, y) {
  if (!m._mat) {
    m._mat = new Uint8Array(m.N * m.N);
    const code = { wood: 0, stone: 1, clay: 2, wattle: 3 };
    for (const b of m.blds ?? []) {
      if (b.castle) continue;
      const c = code[houseMat(b, m)];
      for (let j = b.y; j < b.y + b.h; j++) for (let i = b.x; i < b.x + b.w; i++) if (i >= 0 && j >= 0 && i < m.N && j < m.N) m._mat[j * m.N + i] = c;
    }
  }
  return m._mat[y * m.N + x] ?? 0;
}
// Цвета: стена (рамка, заливка), пол (основа, швы)
export const MAT = [
  { frame: 0x24170c, fill: 0x6b4a2b, floor: null },                                        // дерево — как раньше
  { frame: 0x2e2e33, fill: 0x8f8c86, floor: 0x9d988e, seam: 0x74716b },                    // камень
  { frame: 0x5a4128, fill: 0xc9a26e, floor: 0xc2a57a, seam: 0xa88a5e },                    // глина, саман
  { frame: 0x4a3620, fill: 0xd8c79c, floor: 0xc9b27a, seam: 0xa8904f }                     // плетень, мазанка, солома
];
