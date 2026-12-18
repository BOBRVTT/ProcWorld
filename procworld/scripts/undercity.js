// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. See LICENSE.
// 0.48 (fx ≥ 5): большой подземный город — огромная пещера с улицами, площадью и рынком, храмом, таверной, кузницей,
// домами с пристройками и жителями (если город не заброшен). Строится внутри buildDungeon5 для стиля «city».
import { T, fbm } from "./gen.js";
import { between, pick } from "./rng.js";
import { houseDims } from "./local.js";
import { dressMarket } from "./parks.js";

export function undercity(m, rand, N, { seed, fx, floor = 1 }) {
  const cx = N >> 1, cy = N >> 1, R = N * 0.44, ns = (rand() * 1e6) | 0;
  m.seed = seed; m.fx = fx; m.buildExtra = new Set([T.dfloor]); m.wealth = between(rand, 3, 6);
  m.living = rand() < 0.68; // иначе город заброшен: дома пусты, по улицам бродят чудовища
  const dig = (x, y, t = T.dfloor) => { if (x > 0 && y > 0 && x < N - 1 && y < N - 1) m.put(x, y, t); };
  // пещера
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const d = Math.hypot(x - cx, (y - cy) * 1.08) / R, n = fbm(x * 0.06, y * 0.06, ns, 3);
    if (d + (0.5 - n) * 0.55 < 0.95) dig(x, y);
  }
  // улицы: крест и кольцо
  const road = (x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (m.at(x + i, y + j) === T.dfloor) m.put(x + i, y + j, T.plaza); };
  for (let k = -Math.round(R); k <= Math.round(R); k++) { road(cx + k, cy + Math.round(Math.sin(k / 9) * 2)); road(cx + Math.round(Math.sin(k / 11) * 2), cy + k); }
  for (let a = 0; a < 400; a++) { const t = a / 400 * Math.PI * 2; road(Math.round(cx + Math.cos(t) * R * 0.55), Math.round(cy + Math.sin(t) * R * 0.55)); }
  for (let j = -14; j <= 14; j++) for (let i = -14; i <= 14; i++) if (Math.hypot(i, j) <= 13.5 && m.at(cx + i, cy + j) !== T.void) m.put(cx + i, cy + j, T.plaza, true);
  m.fill(cx - 1, cy - 1, 4, 4, T.well, true); m.fill(cx, cy, 2, 2, T.water, true); (m.fountains ??= new Set()).add(cy * N + cx);
  if (m.living) dressMarket(m, cx, cy, 13, rand);
  // вход сверху: зал у северного края пещеры
  let ey = 2; while (ey < cy && m.at(cx, ey) === T.void) ey++;
  const entry = { x: cx - 4, y: ey + 1, w: 9, h: 6, kind: "entry" };
  const rooms = [entry];
  // особые здания у площади
  const special = [["temple", 12, 16, "priest"], ["tavern", 13, 9, "tavern"], ["forge", 9, 8, "smith"], ["barracks", 15, 8, "guard"], ["tavern", 11, 9, "tavern"]];
  const faceTo = (x, y) => Math.abs(x - cx) > Math.abs(y - cy) ? (x > cx ? "W" : "E") : (y > cy ? "N" : "S");
  for (const [role, w0, h0, job] of special) {
    for (let n = 0; n < 300; n++) {
      const a = rand() * Math.PI * 2, d = 20 + rand() * 14, px = Math.round(cx + Math.cos(a) * d), py = Math.round(cy + Math.sin(a) * d), face = faceTo(px, py);
      const [w, h] = role === "temple" && (face === "E" || face === "W") ? [h0, w0] : [w0, h0], x = px - (w >> 1), y = py - (h >> 1);
      if (!m.canBuild(x, y, w, h, 1)) continue;
      const b = m.building(x, y, w, h, { face, role, floor: role === "temple" ? T.floor2 : T.floor });
      m.places[role] ??= [x + (w >> 1), y + (h >> 1)];
      if (m.living) m.npc.push({ role: job === "priest" || job === "guard" ? job : "folk", job, x: b.out[0], y: b.out[1] });
      break;
    }
  }
  // дома по всей пещере
  let homes = 0;
  for (let n = 0; n < 6000 && homes < 110; n++) {
    const a = rand() * Math.PI * 2, d = 14 + Math.sqrt(rand()) * (R - 16), px = Math.round(cx + Math.cos(a) * d), py = Math.round(cy + Math.sin(a) * d);
    const hd = houseDims(m, rand, between(rand, 7, 10), between(rand, 6, 7)), x = px - (hd.w >> 1), y = py - (hd.h >> 1);
    if (!m.canBuild(x, y, hd.w, hd.h, 1)) continue;
    const b = m.building(x, y, hd.w, hd.h, { face: faceTo(px, py), role: "house", manor: !!hd.manor });
    homes++;
    if (m.living) m.npc.push({ role: "folk", x: b.out[0], y: b.out[1] });
  }
  // жаровни вдоль улиц, грибные сады и колонны-сталагнаты
  for (let y = 2; y < N - 2; y += 7) for (let x = 2; x < N - 2; x += 7) {
    const t = m.at(x, y);
    if (t === T.plaza && m.free(x, y) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => m.at(x + i, y + j) === T.dfloor)) { m.put(x, y, T.fire, true); m.lightsD.push({ x, y, kind: "brazier" }); }
    else if (t === T.dfloor && m.free(x, y) && rand() < 0.35) m.props.push([x + 0.5, y + 0.5, rand() < 0.5 ? "mushrooms" : "stalag"]);
  }
  for (const [px, py] of [[cx - 14, cy - 14], [cx + 14, cy - 14], [cx - 14, cy + 14], [cx + 14, cy + 14]]) if (m.at(px, py) === T.dfloor && m.free(px, py)) m.pillars.push([px + 0.5, py + 0.5, 0x8f8a80]);
  // кварталы — «комнаты» для сундуков, чудовищ и лестницы вниз
  for (let k = 0; k < 10; k++) {
    const a = k / 10 * Math.PI * 2 + 0.3, d = R * (0.35 + (k % 3) * 0.2), x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d);
    if ((m.at(x, y) !== T.dfloor && m.at(x, y) !== T.plaza) || !m.free(x, y)) continue;
    rooms.push({ x: x - 3, y: y - 3, w: 7, h: 7, kind: "district" });
  }
  for (const r of rooms) { r.cx = r.x + (r.w >> 1); r.cy = r.y + (r.h >> 1); r.cave = true; }
  // вход — свободная клетка у северного края
  for (let j = 0; j < 8; j++) { const y = ey + j; if (m.at(cx, y) !== T.void && m.free(cx, y)) { entry.cx = cx; entry.cy = y; break; } }
  m.rooms.push(...rooms);
  if (m.living) {
    m.npc.push({ role: "noble", job: "ruler", x: cx + 3, y: cy - 13 }, { role: "folk", job: "elder", x: cx - 3, y: cy + 13 });
    for (const [x, y] of [[entry.cx - 2, entry.cy + 2], [entry.cx + 2, entry.cy + 2], [cx + 12, cy], [cx - 12, cy]]) m.npc.push({ role: "guard", job: "guard", x, y });
    for (let n = 0; n < 16; n++) { const a = rand() * Math.PI * 2, d = rand() * R * 0.8, x = Math.round(cx + Math.cos(a) * d), y = Math.round(cy + Math.sin(a) * d); if (m.at(x, y) === T.plaza) m.npc.push({ role: "folk", x, y }); }
  } else for (let n = 0; n < 40; n++) { const x = between(rand, 5, N - 5), y = between(rand, 5, N - 5); if (m.at(x, y) === T.plaza || m.at(x, y) === T.dfloor) m.put(x, y, T.rubble); }
  return rooms;
}
