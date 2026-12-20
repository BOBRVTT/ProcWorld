// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Новые биомы (0.41): рельеф и постройки локальной карты поверх базовой местности.
// Горы и вулканы — пять ярусов высоты, скалы (настоящие стены, которые нельзя пройти) и горные тропы с серпантинами, ступенями и мостами;
// туманные острова с верёвочными мостами; болотные гати; айсберги и льдины в холодном море; выжженные деревни.
// Всё повторяемо: зависит только от сида, координат гекса и сохранённых параметров. Старые карты сюда не попадают.
import { T, climate, fbm, noise, hash, groupOf5, HEX_DIRS, SNOW_LINE, volcanoInfo, volcanoHeight, mistIslands, lavaIsles, scorchStage } from "./gen.js";
import { pick, between } from "./rng.js";

const WATERS = new Set([T.water, T.swampwater, T.bloodwater]);
const FLOWING = new Set([T.river, T.stream]);
const MOUNT = new Set([T.stone, T.snow, T.ice, T.basalt, T.cinder, T.dirt, T.rubble]);
export const CAVE_GROUPS = new Set(["mountain", "volcano", "volcanic", "jungle"]);

// ---------------------------------------------------------------- Поиск пути (A*) по грубой сетке
function astar(W, H, start, goals, cost, maxNodes = 200000) {
  const INF = 1e30, dist = new Float64Array(W * H).fill(INF), prev = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H);
  const goalSet = new Set(goals.map(([x, y]) => y * W + x)), [gx, gy] = goals[0];
  const heap = [], push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let s = k; if (l < heap.length && heap[l][0] < heap[s][0]) s = l; if (r < heap.length && heap[r][0] < heap[s][0]) s = r; if (s === k) break; [heap[s], heap[k]] = [heap[k], heap[s]]; k = s; } } return top; };
  const s0 = start[1] * W + start[0];
  dist[s0] = 0; push(0, s0);
  let n = 0;
  while (heap.length && n++ < maxNodes) {
    const [, i] = pop();
    if (done[i]) continue;
    done[i] = 1;
    if (goalSet.has(i)) { const path = []; for (let k = i; k >= 0; k = prev[k]) path.push([k % W, (k / W) | 0]); return path.reverse(); }
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const j = Y * W + X;
      if (done[j]) continue;
      const c = cost(x, y, X, Y);
      if (!isFinite(c)) continue;
      const nd = dist[i] + c * (dx && dy ? 1.414 : 1);
      if (nd < dist[j]) { dist[j] = nd; prev[j] = i; push(nd + Math.hypot(X - gx, Y - gy) * 0.9, j); }
    }
  }
  return null;
}

// ---------------------------------------------------------------- Поле высоты (грубая сетка, шаг 4 клетки) и ярусы
function heightField(m, fn) {
  const S = 4, G = Math.ceil(m.N / S) + 1, v = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) v[j * G + i] = fn(Math.min(m.N - 0.5, i * S), Math.min(m.N - 0.5, j * S));
  const at = (x, y) => { // билинейно
    const fx = Math.max(0, Math.min(G - 1.001, x / S)), fy = Math.max(0, Math.min(G - 1.001, y / S)), i = fx | 0, j = fy | 0, u = fx - i, w = fy - j;
    return (v[j * G + i] * (1 - u) + v[j * G + i + 1] * u) * (1 - w) + (v[(j + 1) * G + i] * (1 - u) + v[(j + 1) * G + i + 1] * u) * w;
  };
  return { S, G, v, at };
}

// Суша/вода по каждой клетке (шаг 1): изолиния 0.5 проходит там же, где рисуется край земли
function coastField(m) {
  const N = m.N, G = N, v = new Float32Array(G * G);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) v[j * G + i] = WATERS.has(m.at(i, j)) ? 0 : 1;
  const at = (x, y) => { const i = Math.max(0, Math.min(G - 1, Math.round(x))), j = Math.max(0, Math.min(G - 1, Math.round(y))); return v[j * G + i]; };
  return { S: 1, G, v, at };
}
// Изолинии (марширующие квадраты) уровня lvl -> отрезки [x1,y1,x2,y2] в клетках
function contours(F, lvl) {
  const { S, G, v } = F, out = [];
  const P = (i, j, a, b) => { const va = v[j * G + i], vb = v[b * G + a]; const t = (lvl - va) / (vb - va); return [(i + (a - i) * t) * S, (j + (b - j) * t) * S]; };
  for (let j = 0; j < G - 1; j++) for (let i = 0; i < G - 1; i++) {
    const c = [v[j * G + i] > lvl, v[j * G + i + 1] > lvl, v[(j + 1) * G + i + 1] > lvl, v[(j + 1) * G + i] > lvl];
    const k = c[0] | c[1] << 1 | c[2] << 2 | c[3] << 3;
    if (k === 0 || k === 15) continue;
    const e = [() => P(i, j, i + 1, j), () => P(i + 1, j, i + 1, j + 1), () => P(i, j + 1, i + 1, j + 1), () => P(i, j, i, j + 1)];
    const pairs = { 1: [[0, 3]], 2: [[0, 1]], 3: [[1, 3]], 4: [[1, 2]], 5: [[0, 1], [2, 3]], 6: [[0, 2]], 7: [[2, 3]], 8: [[2, 3]], 9: [[0, 2]], 10: [[0, 3], [1, 2]], 11: [[1, 2]], 12: [[1, 3]], 13: [[0, 1]], 14: [[0, 3]] }[k];
    for (const [a, b] of pairs) out.push([...e[a](), ...e[b]()]);
  }
  return out;
}
// Склеивает отрезки в ломаные и упрощает их (Рамер — Дуглас — Пекер)
function chains(segs, eps = 1.2) {
  const key = (x, y) => `${Math.round(x * 8)},${Math.round(y * 8)}`, ends = new Map(), used = new Uint8Array(segs.length), out = [];
  segs.forEach((s, i) => { for (const k of [key(s[0], s[1]), key(s[2], s[3])]) { if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); } });
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const line = [[segs[i][0], segs[i][1]], [segs[i][2], segs[i][3]]];
    for (const dir of [1, 0]) for (;;) {
      const p = dir ? line[line.length - 1] : line[0], list = ends.get(key(p[0], p[1])) ?? [];
      const j = list.find(n => !used[n]);
      if (j === undefined) break;
      used[j] = 1;
      const s = segs[j], q = key(s[0], s[1]) === key(p[0], p[1]) ? [s[2], s[3]] : [s[0], s[1]];
      dir ? line.push(q) : line.unshift(q);
    }
    const h = line.length >> 1; // замкнутый контур упрощаем двумя половинами, иначе он схлопнется в точку
    out.push(line.length > 4 ? [...simplify(line.slice(0, h + 1), eps).slice(0, -1), ...simplify(line.slice(h), eps)] : simplify(line, eps));
  }
  return out;
}
// Замкнутый контур с малым периметром или почти без площади — шум высоты, а не уступ
function tinyLoop(line) {
  const n = line.length; if (n < 2) return true;
  let per = 0, area = 0;
  for (let i = 0; i + 1 < n; i++) { per += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]); area += line[i][0] * line[i + 1][1] - line[i + 1][0] * line[i][1]; }
  const closed = Math.hypot(line[n - 1][0] - line[0][0], line[n - 1][1] - line[0][1]) < 0.5;
  if (!closed) return per < 3;
  return per < 24 || Math.abs(area) / 2 < per * 1.2;
}
function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let far = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs((b[0] - a[0]) * (a[1] - pts[i][1]) - (a[0] - pts[i][0]) * (b[1] - a[1])) / l; if (d > far) { far = d; at = i; } }
  return far > eps ? [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)] : [a, b];
}

// ---------------------------------------------------------------- Рельеф: горы и вулканы
// Ярус 0 — предгорья, 1 — нижние склоны, 2 — средние высоты, 3 — верхние, 4 — пики со снегом и льдом.
// Скалы (m.cliffs) — уступы между ярусами: рисуются стенкой с тенью и в Foundry становятся стенами, через которые нельзя пройти.
function relief(m, ctx) {
  const { own, wx, wy, seed, settled } = ctx, N = m.N, mid = N >> 1;
  let F, levels;
  if (own === "volcano") {
    const v = m.volcano = volcanoInfo(wx, wy, seed);
    F = heightField(m, (x, y) => volcanoHeight(v, (x + 0.5) / N - 0.5, (y + 0.5) / N - 0.5) + (fbm((wx + x / N) * 7, (wy + y / N) * 7, seed + 14001, 3) - 0.5) * 0.14);
    levels = [0.14, 0.34, 0.54, 0.76];
  } else {
    F = heightField(m, (x, y) => climate(wx + (x + 0.5) / N - 0.5, wy + (y + 0.5) / N - 0.5, seed, true).e);
    const vals = []; // уровни по распределению высот на горной местности гекса — пять ярусов есть всегда
    for (let y = 2; y < N; y += 8) for (let x = 2; x < N; x += 8) if (MOUNT.has(m.at(x, y))) vals.push(F.at(x, y));
    if (vals.length < 50) return null;
    vals.sort((a, b) => a - b);
    levels = [0.15, 0.36, 0.57, 0.8].map(q => vals[Math.floor(q * (vals.length - 1))]);
  }
  const tierAt = (x, y) => { const h = F.at(x, y); let t = 0; while (t < 4 && h > levels[t]) t++; return t; };
  m.elev = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) m.elev[y * N + x] = tierAt(x + 0.5, y + 0.5);
  // пики: снег и лёд; у вулкана вершина — пепел и камень, а не снег (кроме потухшего в холодном краю)
  const cold = climate(wx, wy, seed).c;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = m.elev[y * N + x], c = m.at(x, y);
    if (!MOUNT.has(c) || c === T.rubble) continue;
    if (own !== "volcano" && t === 4) m.put(x, y, fbm((wx + x / N) * 14, (wy + y / N) * 14, seed + 14011, 2) > 0.66 ? T.ice : T.snow);
    else if (own !== "volcano" && t === 3 && cold < 0.5 && fbm((wx + x / N) * 10, (wy + y / N) * 10, seed + 14012, 2) > 0.58) m.put(x, y, T.snow);
    else if (own === "volcano" && t === 4 && cold < SNOW_LINE + 0.05 && m.volcano.kind === "extinct") m.put(x, y, T.snow);
  }
  // скалы: изолинии ярусов; часть уступов — пологие склоны (проходимы), остальное — отвесные скалы
  const cliffs = [];
  levels.forEach((lvl, k) => {
    for (const line of chains(contours(F, lvl))) {
      if (m.fx && tinyLoop(line)) continue; // 0.42: крошечные замкнутые контуры давали «клинья» посреди склона
      for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      if (mx < 1 || my < 1 || mx > N - 1 || my > N - 1) continue;
      const t = m.at(Math.floor(mx), Math.floor(my));
      if (m.fx ? WATERS.has(t) || FLOWING.has(t) || t === T.bridge || t === T.wall || t === T.floor || t === T.door || t === T.cwall // 0.42: уступ не рвётся на лесе и кустах
        : !MOUNT.has(t) && t !== T.lava && t !== T.grass) continue;
      if (settled && Math.hypot(mx - mid, my - mid) < 150) continue; // в поселении уступов нет
      const steep = own === "volcano" ? (k >= 2 || noise(mx / 30, my / 30, seed + 14021) > 0.42) : noise(mx / 34, my / 34, seed + 14022 + k) > 0.36 - k * 0.04;
      // куда смотрит склон: нормаль в сторону понижения
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
      if (F.at(mx + nx * 2, my + ny * 2) > F.at(mx - nx * 2, my - ny * 2)) { nx = -nx; ny = -ny; }
      cliffs.push({ a, b, k, steep, nx, ny });
      }
    }
  });
  m.cliffs = cliffs;
  m.levels = levels; m.heightAt = F.at; m.tierAt = tierAt;
  markCliffs(m);
  return F;
}
// Клетки у отвесной скалы: на них не строим
function markCliffs(m) {
  const N = m.N, mask = m.cliffMask = new Uint8Array(N * N);
  for (const c of m.cliffs ?? []) {
    if (!c.steep || c.coast) continue;
    const n = Math.ceil(Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) * 2) || 1;
    for (let s = 0; s <= n; s++) {
      const x = c.a[0] + (c.b[0] - c.a[0]) * s / n, y = c.a[1] + (c.b[1] - c.a[1]) * s / n;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const X = Math.floor(x) + i, Y = Math.floor(y) + j; if (X >= 0 && Y >= 0 && X < N && Y < N) mask[Y * N + X] = 1; }
    }
  }
}
// Прорезает скалы там, где идёт тропа (ступени), и превращает оставшиеся отвесные уступы в стены
export function cliffWalls(m) {
  if (!m.cliffs?.length) return;
  const N = m.N, open = m._trailCells ?? new Set(), near = (x, y) => {
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (open.has((Math.floor(y) + j) * N + Math.floor(x) + i)) return true;
    return false;
  };
  const kept = [];
  for (const c of m.cliffs) {
    if (!c.steep || c.coast) { kept.push(c); continue; }
    const len = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]), n = Math.max(1, Math.ceil(len * 2));
    let run = null;
    const flush = () => { if (run && run.length > 1) kept.push({ ...c, a: run[0], b: run[run.length - 1] }); run = null; };
    for (let s = 0; s <= n; s++) {
      const p = [c.a[0] + (c.b[0] - c.a[0]) * s / n, c.a[1] + (c.b[1] - c.a[1]) * s / n];
      if (near(p[0], p[1])) { flush(); continue; }
      (run ??= []).push(p);
    }
    flush();
  }
  m.cliffs = kept;
  for (const c of kept) if (c.steep && !c.coast && Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) > 0.4) { const q = [...c.a, ...c.b].map(v => Math.round((N < 500 ? Math.max(0, Math.min(N, v)) : v) * 10) / 10); if (Math.hypot(q[2] - q[0], q[3] - q[1]) > 0.3) m.walls.push({ c: q, door: 0, cliff: true, down: [c.nx, c.ny] }); } // 0.49: на малых картах — не за краем
  markCliffs(m);
}

// ---------------------------------------------------------------- Тропы
// Тропа: A* с ценой подъёма (серпантины сами получаются там, где круто), переход яруса — только ступенями,
// через реку — мост, на воде болота — гать. Каждые ~70 клеток — место привала.
export function trail(m, rand, from, to, { width = 2, rests = true, water = "bridge", avoidLava = true } = {}) {
  const N = m.N, S = 2, W = Math.ceil(N / S), H = W, hAt = m.heightAt, tierAt = m.tierAt;
  const span = m.levels ? Math.max(0.01, m.levels[3] - m.levels[0]) : 1;
  const cell = (gx, gy) => m.at(Math.min(N - 1, gx * S), Math.min(N - 1, gy * S));
  const cost = (x, y, X, Y) => {
    const t = cell(X, Y);
    if (t === T.lava && avoidLava) return Infinity;
    if (m.occ[Math.min(N - 1, Y * S) * N + Math.min(N - 1, X * S)] && !m._trailCells?.has(Math.min(N - 1, Y * S) * N + Math.min(N - 1, X * S)) && Math.hypot(X - to[0] / S, Y - to[1] / S) > 5) return Infinity;
    let c = 1 + noise(X / 9, Y / 9, 7177) * 1.6; // неровная местность: тропа петляет, а не идёт по линейке
    if (WATERS.has(t)) c += water === "boardwalk" ? 4 : 40;
    else if (FLOWING.has(t)) c += 6;
    else if (t === T.mud || t === T.mire) c += 1.5;
    else if (t === T.jungle || t === T.conifer || t === T.forest) c += 0.6;
    if (hAt) {
      const d = Math.abs(hAt(X * S, Y * S) - hAt(x * S, y * S)) / span;
      c += (d * 26) ** 2 * 6;
      if (tierAt(X * S, Y * S) !== tierAt(x * S, y * S)) c += 18;
    }
    if (m.cliffMask?.[Math.min(N - 1, Y * S) * N + Math.min(N - 1, X * S)]) c += 3;
    return c;
  };
  const g = (p) => [Math.max(0, Math.min(W - 1, Math.round(p[0] / S))), Math.max(0, Math.min(H - 1, Math.round(p[1] / S)))];
  const path = astar(W, H, g(from), [g(to)], cost);
  if (!path) return null;
  let pts = path.map(([x, y]) => [x * S, y * S]);
  for (let it = 0; it < 2; it++) { // сглаживание Чайкина: тропа без ступенек сетки
    const q = [pts[0]];
    for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]]; q.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); }
    q.push(pts[pts.length - 1]); pts = q;
  }
  const cells = m._trailCells ??= new Set();
  let lastTier = tierAt ? tierAt(pts[0][0], pts[0][1]) : 0, sinceRest = 0;
  const paintAt = (x, y, kind) => {
    if (!m.inb(x, y)) return;
    const t = m.at(x, y), i = y * N + x;
    if (t === T.wall || t === T.door || t === T.cwall || t === T.floor || t === T.floor2 || (m.occ[i] && !cells.has(i) && t !== T.road)) return;
    if (WATERS.has(t) || FLOWING.has(t)) m.put(x, y, T.bridge, true);
    else if (t !== T.bridge && t !== T.road && t !== T.plaza) m.put(x, y, kind, true);
    cells.add(i);
  };
  for (let n = 0; n + 1 < pts.length; n++) {
    const [ax, ay] = pts[n], [bx, by] = pts[n + 1], steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let s = 0; s < steps; s++) {
      const x = Math.round(ax + (bx - ax) * s / steps), y = Math.round(ay + (by - ay) * s / steps);
      const tier = tierAt ? tierAt(x, y) : 0, stair = tier !== lastTier;
      if (stair) { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (Math.abs(i) + Math.abs(j) <= 3) paintAt(x + i, y + j, T.steps); lastTier = tier; }
      else for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) paintAt(x + i - (width >> 1), y + j - (width >> 1), T.trail);
      if (rests && ++sinceRest > 110 && !stair && m.at(x + 4, y) !== T.water) { restArea(m, rand, x + 3, y + 2); sinceRest = 0; }
    }
  }
  (m.trails ??= []).push(pts);
  return pts;
}
// Привал у тропы: площадка, кострище, бревно-скамья
function restArea(m, rand, x, y) {
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const t = m.at(x + i, y + j); if (WATERS.has(t) || FLOWING.has(t) || t === T.lava || m.occ[(y + j) * m.N + x + i] || m.cliffMask?.[(y + j) * m.N + x + i]) return; }
  for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (Math.abs(i) + Math.abs(j) < 4) m.put(x + i, y + j, T.dirt, true);
  m.put(x, y, T.fire, true);
  (m.props ??= []).push([x - 2, y + 1.2, "logs"]);
  (m.rests ??= []).push([x, y]);
}

// ---------------------------------------------------------------- Море: маска открытой воды, айсберги, льдины
// Открытая (морская) вода — та, что соединена с краем карты со стороны водного гекса. Остальное — озёра и пруды.
function seaMask(m, hex) {
  const N = m.N, mid = N / 2, sea = new Uint8Array(N * N), q = [];
  const own = groupOf5(hex.own), dirs = HEX_DIRS.map((d, k) => groupOf5(hex.n[k]) === "water" || groupOf5(hex.n[k]) === "lavaisle" || groupOf5(hex.n[k]) === "mistisle" ? d : null);
  const facing = (x, y) => { if (own === "water" || own === "lavaisle" || own === "mistisle") return true; const l = Math.hypot(x - mid, y - mid) || 1; return dirs.some(d => d && ((x - mid) * d[0] + (y - mid) * d[1]) / l > 0.75); };
  for (let i = 0; i < N; i++) for (const [x, y] of [[i, 0], [i, N - 1], [0, i], [N - 1, i]]) if (m.at(x, y) === T.water && !sea[y * N + x] && facing(x, y)) { sea[y * N + x] = 1; q.push(y * N + x); }
  for (let h = 0; h < q.length; h++) {
    const c = q[h], x = c % N, y = (c / N) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; const k = Y * N + X; if (!sea[k] && (m.g[k] === T.water || m.g[k] === T.berg)) { sea[k] = 1; q.push(k); } }
  }
  let n = 0; for (let i = 0; i < N * N; i += 13) n += sea[i];
  if (n) m.sea = sea;
  return n;
}
// Холодное море: айсберги (крупные, с голубым льдом, снежной шапкой и трещинами) и плоские льдины. В тёплом море льда нет.
function seaIce(m, rand, { wx, wy, seed, hex }) {
  if (!m.sea) return;
  const c = climate(wx, wy, seed).c, snowN = hex.n.filter(t => groupOf5(t) === "snow").length + (groupOf5(hex.own) === "snow" ? 2 : 0);
  const coldness = Math.max(0, (SNOW_LINE + 0.08 - c) * 12) + snowN * 0.45; // 0 — тёплое море
  m.coldSea = coldness > 0.4;
  if (coldness < 0.4 || c > 0.52) return;
  const N = m.N, bergs = m.bergs = [];
  const nBerg = Math.min(14, Math.round(coldness * 2.2 + rand() * 2)), nFloe = Math.min(30, Math.round(coldness * 5 + rand() * 4));
  const shoreFar = (x, y, r) => { for (let j = -r; j <= r; j += 2) for (let i = -r; i <= r; i += 2) if (!m.sea[Math.max(0, Math.min(N - 1, y + j)) * N + Math.max(0, Math.min(N - 1, x + i))]) return false; return true; };
  for (let n = 0; n < nBerg * 30 && bergs.length < nBerg; n++) {
    const R = 3 + rand() * (rand() < 0.25 ? 13 : 6), x = between(rand, 15, N - 15), y = between(rand, 15, N - 15);
    if (!shoreFar(x, y, Math.ceil(R) + 4) || bergs.some(b => Math.hypot(b.x - x, b.y - y) < b.R + R + 6)) continue;
    const b = { x, y, R, seed: Math.floor(rand() * 1e6), ang: rand() * 6.283, pts: [] };
    const k = 9 + Math.floor(rand() * 5);
    for (let i = 0; i < k; i++) { const q = i / k * 6.283 + b.ang, r = R * (0.65 + rand() * 0.45); b.pts.push([x + Math.cos(q) * r, y + Math.sin(q) * r * 0.85]); }
    for (let j = -Math.ceil(R); j <= R; j++) for (let i = -Math.ceil(R); i <= R; i++) if (inPoly(b.pts, x + i + 0.5, y + j + 0.5)) m.put(x + i, y + j, T.berg, true);
    bergs.push(b);
  }
  for (let n = 0, made = 0; n < nFloe * 20 && made < nFloe; n++) {
    const R = 1.5 + rand() * 4, x = between(rand, 8, N - 8), y = between(rand, 8, N - 8);
    if (!shoreFar(x, y, Math.ceil(R) + 2) || bergs.some(b => Math.hypot(b.x - x, b.y - y) < b.R + R + 3)) continue;
    for (let j = -Math.ceil(R); j <= R; j++) for (let i = -Math.ceil(R); i <= R; i++) if (Math.hypot(i, j * 1.2) < R * (0.8 + 0.3 * hash(i, j, n))) m.put(x + i, y + j, T.ice, true);
    made++;
  }
}
const inPoly = (pts, x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };

// ---------------------------------------------------------------- Туманные острова: высота, верёвочные мосты, туман
function mistArchipelago(m, rand, { wx, wy, seed }) {
  const N = m.N, isles = mistIslands(wx, wy, seed).map(o => ({ ...o, cx: (o.x + 0.5) * N, cy: (o.y + 0.5) * N, r: o.R * N }));
  m.isles = isles;
  m.elev = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (WATERS.has(m.at(x, y))) continue;
    let best = null, bd = Infinity;
    for (const o of isles) { const d = Math.hypot(x - o.cx, y - o.cy) - o.r; if (d < bd) { bd = d; best = o; } }
    if (best && bd < 12) m.elev[y * N + x] = best.level;
  }
  // береговые обрывы: чем выше остров, тем выше стенка (только картинка — по воде к ним всё равно не подойти)
  const F = m.fx ? coastField(m) : heightField(m, (x, y) => WATERS.has(m.at(Math.floor(x), Math.floor(y))) ? 0 : 1);
  m.cliffs = [];
  // 0.42: берег по клеткам (а не по сетке 4×4) — обрыв идёт ровно по краю суши, без полосы воды и без разрывов
  for (const line of chains(contours(F, 0.5), m.fx ? 0.3 : 1.2).map(l => m.fx ? l.map(([x, y]) => [x + 0.5, y + 0.5]) : l)) for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    let o = null, bd = Infinity; for (const q of isles) { const d = Math.hypot(mx - q.cx, my - q.cy) - q.r; if (d < bd) { bd = d; o = q; } }
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    if (F.at(mx + nx * 2 - (m.fx ? 0.5 : 0), my + ny * 2 - (m.fx ? 0.5 : 0)) > F.at(mx - nx * 2 - (m.fx ? 0.5 : 0), my - ny * 2 - (m.fx ? 0.5 : 0))) { nx = -nx; ny = -ny; }
    m.cliffs.push({ a, b, k: (o?.level ?? 1) - 1, steep: true, coast: true, nx, ny });
  }
  // мосты: остовное дерево по расстоянию между краями + пара лишних (иногда разрушенных)
  const edges = [];
  for (let i = 0; i < isles.length; i++) for (let j = i + 1; j < isles.length; j++) edges.push([Math.hypot(isles[i].cx - isles[j].cx, isles[i].cy - isles[j].cy) - isles[i].r - isles[j].r, i, j]);
  edges.sort((a, b) => a[0] - b[0]);
  const root = isles.map((_, i) => i), find = i => root[i] === i ? i : (root[i] = find(root[i]));
  const chosen = [];
  for (const e of edges) { const a = find(e[1]), b = find(e[2]); if (a !== b) { root[a] = b; chosen.push([...e, false]); } }
  for (const e of edges) if (chosen.length < isles.length + 1 && !chosen.some(c => c[1] === e[1] && c[2] === e[2]) && e[0] < 90 && rand() < 0.5) chosen.push([...e, true]);
  m.ropes = [];
  const rope = m._ropeCells = new Set();
  for (const [, i, j, extra] of chosen) {
    const A = isles[i], B = isles[j], len = Math.hypot(B.cx - A.cx, B.cy - A.cy), ux = (B.cx - A.cx) / len, uy = (B.cy - A.cy) / len;
    // концы — последняя клетка суши острова A и первая клетка суши острова B вдоль линии
    let s0 = 0, s1 = len;
    for (let s = 0; s < len; s += 0.5) if (!WATERS.has(m.at(Math.round(A.cx + ux * s), Math.round(A.cy + uy * s)))) s0 = s; else if (s > A.r * 0.5) break;
    for (let s = len; s > 0; s -= 0.5) if (!WATERS.has(m.at(Math.round(A.cx + ux * s), Math.round(A.cy + uy * s)))) s1 = s; else if (s < len - B.r * 0.5) break;
    if (s1 - s0 < 2) continue;
    const kind = extra && rand() < 0.5 ? "broken" : s1 - s0 > 45 ? "narrow" : rand() < 0.3 ? "wide" : "plain";
    const w = kind === "wide" ? 3 : kind === "narrow" ? 1 : 2, gap = kind === "broken" ? [s0 + (s1 - s0) * 0.42, s0 + (s1 - s0) * 0.58] : null;
    for (let s = s0 - 1; s <= s1 + 1; s += 0.4) {
      if (gap && s > gap[0] && s < gap[1]) continue;
      for (let q = -(w - 1) / 2; q <= (w - 1) / 2 + 0.01; q += 0.5) {
        const x = Math.round(A.cx + ux * s - uy * q), y = Math.round(A.cy + uy * s + ux * q);
        if (!m.inb(x, y)) continue;
        if (WATERS.has(m.at(x, y))) { m.put(x, y, T.bridge, true); rope.add(y * N + x); }
      }
    }
    m.ropes.push({ a: [A.cx + ux * s0, A.cy + uy * s0], b: [A.cx + ux * s1, A.cy + uy * s1], w, kind, gap, seed: Math.floor(rand() * 1e6) });
  }
  // туман: полупрозрачные клубы над водой между островами (только картинка — зрение и проход не меняются)
  m.mist = [];
  for (let n = 0; n < 70; n++) { const x = rand() * N, y = rand() * N; if (WATERS.has(m.at(Math.floor(x), Math.floor(y)))) m.mist.push([x, y, 8 + rand() * 22, Math.floor(rand() * 1e6)]); }
  // герои появляются на самом большом острове
  const big = [...isles].sort((a, b) => b.r - a.r)[0];
  if (big) m.start = m.nearestLand(Math.round(big.cx), Math.round(big.cy), t => t === T.grass || t === T.forest || t === T.stone, 60);
}

// Пар там, где лава встречается с водой, и над горячими источниками
function steam(m, rand) {
  const N = m.N; let n = 0;
  for (let y = 2; y < N - 2 && n < 60; y += 3) for (let x = 2; x < N - 2 && n < 60; x += 3) {
    const t = m.at(x, y);
    if (t !== T.lava && t !== T.water) continue;
    const other = t === T.lava ? T.water : T.lava;
    if ([[3, 0], [-3, 0], [0, 3], [0, -3]].some(([i, j]) => m.at(x + i, y + j) === other) && rand() < 0.5) { (m.props ??= []).push([x + 0.5, y + 0.5, "steam"]); n++; }
  }
}

// ---------------------------------------------------------------- Главная точка входа: рельеф после заливки местности
export function terrain6(m, rand, ctx) {
  const { own, hex } = ctx;
  m.b2 = true;
  m.buildExtra = new Set([T.stone, T.basalt, T.cinder, T.mud, T.mire, T.jungle, T.conifer, T.scorched]);
  if (own === "scorched") m.stage = scorchStage(ctx.wx, ctx.wy, ctx.seed);
  if (own === "mountain" || own === "volcano") relief(m, ctx);
  if (own === "mistisle") mistArchipelago(m, rand, ctx);
  if (own === "lavaisle" || own === "volcano" || own === "volcanic") steam(m, rand);
  if (own === "lavaisle") m.lavaIsle = lavaIsles(ctx.wx, ctx.wy, ctx.seed);
  if (own === "water" || own === "lavaisle" || own === "mistisle" || hex.n.some(t => groupOf5(t) === "water")) { seaMask(m, hex); seaIce(m, rand, ctx); }
}

// ---------------------------------------------------------------- Постройки в глуши по биому
const WILD6 = {
  mire: ["gallows", "altar", "stilthut", "totems", "mounds", "idol", "sunken", "boat"],
  swamp: ["stilthut", "pier", "swamptower", "mill", "hamlet", "boat"],
  jungle: ["ziggurat", "overgrown", "treehouses", "jcamp", "stairs"],
  conifer: ["hut", "sawmill", "watchtower", "shrine", "lodge"],
  mountain: ["fortress", "tower", "mine", "monastery", "cave", "lair", "hamlet"],
  volcano: ["forge", "lavatemple", "observatory", "cave", "camp"],
  volcanic: ["forge", "cave", "lavatemple", "fortress", "camp", "hamlet"],
  lavaisle: ["forge", "lavatemple", "camp", "hamlet", "cave", "fortress"],
  scorched: ["burnedfarm", "burnedcart", "burnedruin", "refugees", "burnedfarm"],
  mistisle: ["shrine", "hut", "tower", "lighthouse"]
};
const HIGH = new Set(["fortress", "monastery", "tower", "observatory", "lavatemple", "watchtower"]);
const MID = new Set(["mine", "cave", "lair", "forge"]);
export function wild6(m, rand, ctx, count) {
  const { own, kind } = ctx, N = m.N, list = WILD6[own];
  if (!list) return false;
  m.wild = [];
  const sites = [];
  const wantDoor = kind === "dungeon" && CAVE_GROUPS.has(own);
  const n = Math.max(wantDoor ? 1 : 0, count + (own === "mountain" || own === "volcano" ? 1 : 0));
  for (let i = 0; i < n; i++) {
    const k = wantDoor && i === 0 ? "cave" : pick(rand, list);
    const site = place6(m, rand, k, ctx);
    if (site) { sites.push(site); m.wild.push({ kind: k, x: site.x, y: site.y }); if (wantDoor && i === 0 && site.door) m.door = site.door; }
  }
  // тропы: от края карты (откуда приходят герои) к каждой постройке; в горах — серпантином и ступенями
  if (own === "mountain" || own === "volcano" || own === "jungle" || own === "conifer" || own === "swamp" || own === "mire") {
    const start = entryPoint(m, ctx);
    m.start = start;
    for (const s of sites) trail(m, rand, start, [s.x, s.y + s.h], { water: own === "swamp" || own === "mire" ? "boardwalk" : "bridge", rests: own === "mountain" || own === "volcano" });
    if (!sites.length || own === "swamp" || own === "mire" || own === "conifer") { // сквозная тропа (лесная дорога, гать) через весь гекс
      const far = edgePoints(m).filter(p => !WATERS.has(m.at(p[0], p[1])) && !m.sea?.[p[1] * N + p[0]]).sort((a, b) => Math.hypot(b[0] - start[0], b[1] - start[1]) - Math.hypot(a[0] - start[0], a[1] - start[1]))[0];
      if (far) trail(m, rand, start, far, { water: own === "swamp" || own === "mire" ? "boardwalk" : "bridge", rests: false, width: own === "conifer" ? 3 : 2 });
    }
  }
  if (wantDoor && !m.door) { const c = place6(m, rand, "cave", ctx, true); if (c) m.door = c.door; }
  return true;
}
// Откуда приходят герои: край карты с самой низкой точкой (в горах) или середина края, обращённого к суше
function edgePoints(m) { const N = m.N, cand = []; for (let s = 20; s < N - 20; s += 10) cand.push([s, 6], [s, N - 7], [6, s], [N - 7, s]); return cand; }
function entryPoint(m, ctx) {
  const N = m.N, cand = edgePoints(m);
  const ok = ([x, y]) => !WATERS.has(m.at(x, y)) && !FLOWING.has(m.at(x, y)) && m.at(x, y) !== T.lava;
  const score = ([x, y]) => (m.heightAt ? m.heightAt(x, y) * 10 : 0) + hash(x, y, ctx.seed + 14100) * (m.heightAt ? 0.3 : 1);
  return cand.filter(ok).sort((a, b) => score(a) - score(b))[0] ?? [N >> 1, N - 8];
}
// Подбор места: ровная площадка нужного яруса без скал
function findSite(m, rand, w, h, want) {
  const N = m.N;
  for (let t = 0; t < 160; t++) {
    const x = between(rand, 40, N - 40 - w), y = between(rand, 40, N - 40 - h);
    if (!m.canBuild(x, y, w, h, 2)) continue;
    if (m.elev && want !== null) {
      const tier = m.elev[(y + (h >> 1)) * N + x + (w >> 1)];
      if (want === "high" && tier < 3 && t < 120) continue;
      if (want === "mid" && (tier < 1 || tier > 3) && t < 120) continue;
      if (want === "low" && tier > 1 && t < 120) continue;
      let flat = true; for (let j = 0; j < h && flat; j += 3) for (let i = 0; i < w; i += 3) if (m.elev[(y + j) * N + x + i] !== tier) { flat = false; break; }
      if (!flat && t < 140) continue;
    }
    return [x, y];
  }
  return null;
}
const P = (m, ...items) => (m.props ??= []).push(...items);
function place6(m, rand, kind, ctx, force = false) {
  const N = m.N, own = ctx.own;
  const size = { fortress: [26, 22], monastery: [22, 18], ziggurat: [22, 22], treehouses: [24, 20], hamlet: [26, 22], sawmill: [16, 14], lavatemple: [18, 16], overgrown: [20, 18], mounds: [18, 14] }[kind] ?? [14, 12];
  const want = HIGH.has(kind) ? "high" : MID.has(kind) ? "mid" : "low";
  const at = findSite(m, rand, size[0], size[1], force ? null : want);
  if (!at) return null;
  const [x, y] = at, cx = x + (size[0] >> 1), cy = y + (size[1] >> 1), face = pick(rand, ["S", "E", "W"]);
  const site = { x: cx, y: cy, w: size[0], h: size[1] >> 1 };
  const hut = (hx, hy, w = 6, h = 5, role = "hut", f = face) => { const b = m.building(hx, hy, w, h, { face: f, role }); m.npc.push({ role: "folk", x: b.out[0], y: b.out[1] }); return b; };
  switch (kind) {
    case "gallows": m.fill(cx - 2, cy - 1, 5, 3, T.floor, true); P(m, [cx, cy - 1, "gallows"]); m.put(cx + 4, cy + 2, T.grave, true); m.put(cx - 4, cy + 2, T.bones, true); break;
    case "altar": for (let k = 0; k < 6; k++) m.put(cx - 4 + between(rand, 0, 8), cy - 3 + between(rand, 0, 6), T.ruin, true); m.fill(cx - 1, cy - 1, 3, 2, T.altar, true); P(m, [cx + 3, cy, "totem"], [cx - 4, cy + 1, "totem"]); m.put(cx, cy + 2, T.soulfire, true); break;
    case "stilthut": { const b = hut(cx - 3, cy - 2); stilts(m, b); P(m, [cx + 5, cy + 3, "boat"]); break; }
    case "totems": for (let k = 0; k < 5; k++) P(m, [cx - 5 + k * 2.5, cy + (k % 2) * 2, "totem"]); m.put(cx, cy + 3, T.bones, true); break;
    case "mounds": for (let k = 0; k < 4; k++) P(m, [cx - 6 + k * 4, cy - 2 + (k % 2) * 4, "mound"]); P(m, [cx + 6, cy, "idol"]); break;
    case "idol": P(m, [cx, cy, "idol"]); for (let k = 0; k < 8; k++) { const a = k * 0.785; m.put(Math.round(cx + Math.cos(a) * 4), Math.round(cy + Math.sin(a) * 4), T.bones, true); } break;
    case "sunken": for (let k = 0; k < 5; k++) { const rx = cx - 6 + between(rand, 0, 9), ry = cy - 5 + between(rand, 0, 8); m.fill(rx, ry, between(rand, 3, 5), 1, T.ruin, true); m.fill(rx, ry, 1, between(rand, 2, 4), T.ruin, true); }
      for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (rand() < 0.5 && m.at(cx + i, cy + j) !== T.ruin) m.put(cx + i, cy + j, own === "mire" ? T.bloodwater : T.swampwater, true); break;
    case "boat": P(m, [cx, cy, "boat"], [cx + 3, cy + 2, "boat"]); m.fill(cx - 4, cy - 1, 3, 2, T.bridge, true); break;
    case "pier": { m.fill(cx - 1, cy - 6, 2, 12, T.bridge, true); P(m, [cx + 2, cy + 4, "boat"]); hut(cx - 8, cy - 2, 5, 4); break; }
    case "swamptower": m.fill(cx - 3, cy - 3, 6, 6, T.cwall, true); (m.towers ??= []).push([cx, cy]); for (let s = 4; s < 10; s++) m.put(cx, cy + s, T.bridge, true); break;
    case "mill": { const b = m.building(cx - 3, cy - 3, 7, 7, { face, role: "mill" }); P(m, [cx + 0.5, cy + 0.5, "windmill"]); stilts(m, b); site.abandoned = true; break; }
    case "hamlet": for (const [i, j] of [[-10, -8], [3, -8], [-10, 3], [3, 3]]) { const b = hut(cx + i, cy + j, 6, 5, rand() < 0.5 ? "house" : "hut"); if (own === "swamp" || own === "mire") stilts(m, b); } m.put(cx, cy, T.fire, true); break;
    case "ziggurat": for (let k = 0; k < 4; k++) m.fill(cx - 10 + k * 2, cy - 10 + k * 2, 20 - k * 4, 20 - k * 4, k % 2 ? T.floor2 : T.ruin, true);
      m.fill(cx - 2, cy - 2, 4, 4, T.altar, true); for (let s = 3; s < 11; s++) m.put(cx, cy + s, T.steps, true), m.put(cx - 1, cy + s, T.steps, true); P(m, [cx - 9, cy - 9, "liana"], [cx + 8, cy - 7, "liana"]); site.door = [cx, cy + 10]; break;
    case "overgrown": for (let k = 0; k < 7; k++) { const rx = cx - 8 + between(rand, 0, 14), ry = cy - 7 + between(rand, 0, 12); m.fill(rx, ry, between(rand, 3, 6), 1, T.ruin, true); m.fill(rx, ry, 1, between(rand, 2, 5), T.ruin, true); }
      P(m, [cx, cy, "statue"], [cx - 5, cy + 4, "liana"]); break;
    case "treehouses": for (const [i, j] of [[-8, -6], [4, -6], [-2, 4]]) P(m, [cx + i, cy + j, "treehouse"]);
      (m.ropes ??= []).push({ a: [cx - 8, cy - 6], b: [cx + 4, cy - 6], w: 1, kind: "narrow", air: true, seed: 1 }, { a: [cx + 4, cy - 6], b: [cx - 2, cy + 4], w: 1, kind: "narrow", air: true, seed: 2 });
      for (let k = 0; k < 3; k++) m.npc.push({ role: "folk", x: cx - 6 + k * 5, y: cy + 8 }); m.put(cx, cy + 7, T.fire, true); break;
    case "jcamp": case "camp": case "refugees": m.put(cx, cy, T.fire, true); for (const [i, j] of [[-4, -3], [3, -3], [-1, 3]]) m.fill(cx + i, cy + j, 3, 2, T.tent, true); P(m, [cx + 4, cy + 3, kind === "refugees" ? "cart" : "logs"]); if (kind !== "camp") m.npc.push({ role: "folk", x: cx + 1, y: cy + 1 }); break;
    case "stairs": m.fill(cx - 5, cy - 5, 10, 10, T.stone, true); for (let s = -5; s < 6; s++) m.fill(cx - 1, cy + s, 3, 1, T.steps, true); P(m, [cx, cy - 6, "statue"]); break;
    case "hut": { const b = hut(cx - 3, cy - 2); P(m, [cx - 6, cy + 4, "logs"]); if (own === "mistisle") site.island = true; break; }
    case "sawmill": { m.building(cx - 4, cy - 3, 9, 6, { face, role: "mill" }); P(m, [cx - 7, cy + 4, "logs"], [cx + 2, cy + 5, "logs"], [cx + 6, cy - 3, "stumps"], [cx - 6, cy - 5, "saw"]); m.npc.push({ role: "folk", x: cx, y: cy + 4 }); break; }
    case "watchtower": case "tower": case "observatory": m.fill(cx - 3, cy - 3, 6, 6, T.cwall, true); (m.towers ??= []).push([cx, cy]); if (kind === "observatory") P(m, [cx + 4, cy + 3, "telescope"]); break;
    case "shrine": m.fill(cx - 3, cy - 3, 7, 7, T.floor2, true); m.fill(cx - 1, cy - 1, 3, 2, T.altar, true); P(m, [cx - 3, cy - 3, "lantern"], [cx + 3, cy - 3, "lantern"]); break;
    case "lighthouse": m.fill(cx - 2, cy - 2, 4, 4, T.cwall, true); (m.lighthouses ??= []).push([cx, cy]); m.put(cx, cy, T.fire); break;
    case "lodge": { hut(cx - 4, cy - 3, 8, 6, "house"); P(m, [cx + 5, cy + 3, "rack"], [cx - 6, cy + 4, "logs"]); break; }
    case "fortress": { // крепость: стена с башнями по углам и донжон
      const [x0, y0, w, h] = [cx - 12, cy - 10, 24, 20];
      for (const [p, q] of [[[x0, y0], [x0 + w, y0]], [[x0 + w, y0], [x0 + w, y0 + h]], [[x0 + w, y0 + h], [cx + 2, y0 + h]], [[cx - 2, y0 + h], [x0, y0 + h]], [[x0, y0 + h], [x0, y0]]]) seg(m, p, q);
      for (const c of [[x0, y0], [x0 + w, y0], [x0, y0 + h], [x0 + w, y0 + h]]) tower(m, c);
      m.building(cx - 5, cy - 6, 10, 8, { face: "S", role: "keep" }); m.gates.push([cx, y0 + h]);
      for (let k = 0; k < 3; k++) m.npc.push({ role: "guard", x: cx - 3 + k * 3, y: cy + 5 }); site.h = h >> 1; break; }
    case "monastery": { const b = m.building(cx - 8, cy - 6, 16, 10, { face: "S", role: "temple" }); m.fill(cx - 8, cy + 5, 16, 3, T.garden, true); P(m, [cx + 9, cy - 3, "bell"]); m.npc.push({ role: "priest", x: b.out[0], y: b.out[1] }); break; }
    case "mine": case "cave": case "lair": { // вход в пещеру у подножия скалы
      m.fill(cx - 4, cy - 4, 9, 6, T.stone, true); m.fill(cx - 1, cy - 2, 3, 3, T.pit, true);
      if (kind === "mine") { P(m, [cx + 3, cy + 3, "cart"], [cx - 4, cy + 3, "beams"]); m.fill(cx, cy + 1, 1, 6, T.trail, true); }
      if (kind === "lair") for (let k = 0; k < 5; k++) m.put(cx - 4 + between(rand, 0, 8), cy + 2 + between(rand, 0, 3), T.bones, true);
      site.door = [cx, cy + 2]; break; }
    case "forge": { const b = m.building(cx - 4, cy - 3, 8, 6, { face, role: "forge" }); m.put(cx + 5, cy, T.fire, true); P(m, [cx - 6, cy + 4, "anvil"]); m.npc.push({ role: "smith", x: b.out[0], y: b.out[1] }); break; }
    case "lavatemple": { m.fill(cx - 8, cy - 7, 16, 14, T.floor2, true); for (const [i, j] of [[-6, -5], [5, -5], [-6, 4], [5, 4]]) (m.pillars ??= []).push([cx + i + 0.5, cy + j + 0.5, 0x5a4a48]);
      m.fill(cx - 2, cy - 5, 4, 3, T.altar, true); for (let j = -1; j <= 1; j++) for (let i = -2; i <= 2; i++) m.put(cx + i, cy + 1 + j, T.lava, true); break; }
    case "burnedfarm": { m._noWings = true; const b = m.building(cx - 4, cy - 3, 9, 6, { face, role: "house" }); m._noWings = false; burn(m, b, rand); m.fill(cx + 6, cy - 3, 2, 2, T.scorched, true); P(m, [cx - 7, cy + 4, "burntcart"]); break; }
    case "burnedcart": P(m, [cx, cy, "burntcart"], [cx + 3, cy + 2, "burntcart"]); m.put(cx - 3, cy, T.bones, true); break;
    case "burnedruin": { m._noWings = true; const b = m.building(cx - 5, cy - 4, 10, 8, { face, role: "house" }); m._noWings = false; burn(m, b, rand, true); break; }
    default: m.fill(cx - 3, cy - 3, 7, 7, T.floor2, true); m.fill(cx - 1, cy - 1, 3, 2, T.altar, true);
  }
  return site;
}
function seg(m, p, q) { m.wall(...p, ...q); (m.ramparts ??= []).push([p, q]); const n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1])) || 1; for (let i = 0; i <= n; i++) { const x = Math.round(p[0] + (q[0] - p[0]) * i / n), y = Math.round(p[1] + (q[1] - p[1]) * i / n); m.fill(x - 1, y - 1, 2, 2, T.cwall); for (const c of [-m.N - 1, -m.N, -1, 0]) (m.ramp ??= new Set()).add(y * m.N + x + c); } }
function tower(m, [x, y]) { m.fill(x - 3, y - 3, 6, 6, T.cwall); (m.towers ??= []).push([x, y]); for (let j = -3; j < 3; j++) for (let i = -3; i < 3; i++) (m.ramp ??= new Set()).add((y + j) * m.N + x + i); }
// Дом на сваях: сваи по углам и мостки к двери
function stilts(m, b) { (m.stilts ??= []).push(b); for (let s = 1; s < 5; s++) { const x = b.out[0] + (b.face === "E" ? s : b.face === "W" ? -s : 0), y = b.out[1] + (b.face === "S" ? s : b.face === "N" ? -s : 0); if (WATERS.has(m.at(x, y)) || m.at(x, y) === T.mud || m.at(x, y) === T.mire) m.put(x, y, T.bridge, true); } }

// Сгоревший дом: часть стен рухнула, пол — угли и пепел, крыши нет (дом убран из списка зданий, поэтому крыша и мебель не рисуются)
export function burn(m, b, rand, heavy = false) {
  const N = m.N, inside = (x, y) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
  const onB = w => { const [x1, y1, x2, y2] = w.c; return Math.min(x1, x2) >= b.x && Math.max(x1, x2) <= b.x + b.w && Math.min(y1, y2) >= b.y && Math.max(y1, y2) <= b.y + b.h; };
  m.walls = m.walls.filter(w => !(onB(w) && (w.part || rand() < (heavy ? 0.7 : 0.45))));
  for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) {
    const t = m.at(x, y);
    if (t === T.floor || t === T.floor2) m.put(x, y, rand() < 0.3 ? T.rubble : T.scorched, true);
    else if (t === T.wall) { if (rand() < (heavy ? 0.6 : 0.35)) m.put(x, y, T.ruin, true); }
    else if (t === T.door) m.put(x, y, T.scorched, true);
  }
  const i = m.blds.indexOf(b); if (i >= 0) m.blds.splice(i, 1);
  m.npc = m.npc.filter(p => !inside(p.x, p.y) && Math.hypot(p.x - b.out[0], p.y - b.out[1]) > 2);
  (m.burned ??= []).push({ x: b.x, y: b.y, w: b.w, h: b.h });
  void N;
}

// ---------------------------------------------------------------- Поселения в новых биомах
// Выжженная деревня: доля сгоревших домов зависит от стадии восстановления; болотная — дома на сваях и гати между ними.
export function settle6(m, rand, ctx) {
  const { own } = ctx;
  if (own === "scorched") {
    const share = [0.7, 0.45, 0.25, 0.1][m.stage ?? 0];
    for (const b of [...m.blds]) if (b.role !== "keep" && !b.castle && rand() < share) burn(m, b, rand, (m.stage ?? 0) === 0);
    for (let k = 0; k < 4 + (3 - (m.stage ?? 0)) * 3; k++) { const x = between(rand, 60, m.N - 60), y = between(rand, 60, m.N - 60); if (m.at(x, y) === T.road || m.at(x, y) === T.grass || m.at(x, y) === T.dirt) P(m, [x, y, "burntcart"]); }
    m.burnedVillage = true;
  }
  if (own === "swamp" || own === "mire") {
    for (const b of m.blds) if (b.role === "house" || b.role === "hut") stilts(m, b);
    const c = m.places.well ?? m.places.market ?? [m.N >> 1, m.N >> 1];
    const edge = [[c[0], 6], [c[0], m.N - 7], [6, c[1]], [m.N - 7, c[1]]][Math.floor(rand() * 4)];
    trail(m, rand, edge, c, { water: "boardwalk", rests: false });
  }
}
