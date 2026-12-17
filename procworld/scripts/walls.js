// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Общий построитель кольцевых стен: многоугольник из отрезков, башни и большие ворота.
// Ворота строятся от центра дороги: башни стоят ровно по бокам, остальные вершины рядом выбрасываются,
// поэтому «хвостов» и наложенных башен, как раньше (когда ворота попадали на стык отрезков), быть не может.
import { T } from "./gen.js";

const TAU = Math.PI * 2;
const norm = a => ((a % TAU) + TAU) % TAU;

export function tower(m, x, y) {
  m.fill(x - 3, y - 3, 6, 6, T.cwall);
  (m.towers ??= []).push([x, y]);
  for (let j = -3; j < 3; j++) for (let i = -3; i < 3; i++) (m.ramp ??= new Set()).add((y + j) * m.N + x + i);
}

export function wallSeg(m, p, q) {
  m.wall(...p, ...q);
  (m.ramparts ??= []).push([p, q]);
  const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])) || 1;
  for (let i = 0; i <= n; i++) {
    const x = Math.round(p[0] + (q[0] - p[0]) * i / n), y = Math.round(p[1] + (q[1] - p[1]) * i / n);
    m.fill(x - 1, y - 1, 2, 2, T.cwall);
    for (const c of [-m.N - 1, -m.N, -1, 0]) (m.ramp ??= new Set()).add(y * m.N + x + c);
  }
}

// opts: cx, cy, K, radius(a), offset, gates: [угол], gateHalf, towerAt(k), isWet(x,y), skip(p,q)
// Возвращает список ворот [{c:[x,y], ux, uy, l, r, half}]
export function ringWall(m, o) {
  const { cx, cy, K, radius, gates = [], gateHalf = 6, offset = 0, towerAt = () => false } = o;
  const pt = (a, r) => [Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r)];
  const wet = (x, y) => (o.isWet ? o.isWet(x, y) : m.at(x, y) === T.water);

  // ворота: центр на кольце, башни по бокам строго перпендикулярно дороге
  const gh = gates.map(g => {
    const ux = Math.cos(g), uy = Math.sin(g), tx = -uy, ty = ux;
    let c = pt(g, radius(g));
    { // центр ворот — по оси реально проложенной дороги (кисть дороги даёт сдвиг до клетки)
      let sum = 0, cnt = 0;
      for (let s = -7; s <= 7; s += 0.5) { const t = m.at(Math.round(c[0] + tx * s), Math.round(c[1] + ty * s)); if (t === T.road || t === T.bridge) { sum += s; cnt++; } }
      if (cnt >= 4) { const sh = Math.max(-2, Math.min(2, sum / cnt)); c = [Math.round(c[0] + tx * sh), Math.round(c[1] + ty * sh)]; }
    }
    const l = [Math.round(c[0] - tx * gateHalf), Math.round(c[1] - ty * gateHalf)];
    const r = [Math.round(c[0] + tx * gateHalf), Math.round(c[1] + ty * gateHalf)];
    return { c, ux, uy, tx, ty, l, r, half: gateHalf };
  });
  const nearGate = ([x, y]) => gh.some(g => Math.abs((x - g.c[0]) * g.tx + (y - g.c[1]) * g.ty) < g.half + 7.5 && Math.abs((x - g.c[0]) * g.ux + (y - g.c[1]) * g.uy) < 16);

  // вершины кольца (без тех, что попали в створ ворот) и концы стен у ворот
  const nodes = [];
  for (let k = 0; k < K; k++) {
    const a = norm(offset + k / K * TAU), p = pt(a, radius(a));
    if (!nearGate(p)) nodes.push({ a, p, k, kind: "v" });
  }
  for (const g of gh) for (const [kind, p] of [["gl", g.l], ["gr", g.r]]) nodes.push({ a: norm(Math.atan2(p[1] - cy, p[0] - cx)), p, kind });
  nodes.sort((u, v) => u.a - v.a);

  const chains = []; let chain = null;
  const n = nodes.length;
  for (let i = 0; i < n; i++) {
    const A = nodes[i], B = nodes[(i + 1) % n];
    if (A.kind === "gl" && B.kind === "gr") { chain = null; continue; } // проём ворот
    const wa = wet(...A.p), wb = wet(...B.p);
    // морская стена (новые портовые города): участок, уходящий в воду, не обрывается у берега, а продолжается в воду
    // на всю длину и заканчивается башней-маяком — стена гавани остаётся одним целым с городской
    if (o.seaWalls && wa !== wb && !(o.skip && o.skip(A.p, B.p))) {
      wallSeg(m, A.p, B.p);
      if (!chain) chains.push(chain = [A.p]);
      chain.push(B.p);
      const end = wb ? B.p : A.p;
      (m.seaWallEnds ??= []).push(end);
      tower(m, ...end);
      chain = null;
      continue;
    }
    const broken = wa || wb || (o.skip && o.skip(A.p, B.p));
    if (broken) { chain = null; continue; }
    wallSeg(m, A.p, B.p);
    if (!chain) chains.push(chain = [A.p]);
    chain.push(B.p);
  }
  for (const A of nodes) {
    if (wet(...A.p)) continue;
    if (A.kind !== "v" || towerAt(A.k)) tower(m, ...A.p);
  }
  // одна цепочка могла начаться посреди кольца и закончиться на его начале — склеиваем
  if (chains.length > 1) {
    const f = chains[0], l = chains[chains.length - 1];
    if (f[0][0] === l[l.length - 1][0] && f[0][1] === l[l.length - 1][1]) { l.push(...f.slice(1)); chains.shift(); }
  }
  (m.wallChains ??= []).push(...chains);

  for (const g of gh) {
    (m.gatehouses ??= []).push({ c: g.c, ux: g.ux, uy: g.uy, l: g.l, r: g.r, half: g.half });
    (m.ramparts ??= []).push([g.l, g.r, { gate: true }]); // нужно, чтобы башни не рисовали зубцы в сторону ворот
  }
  return gh;
}
