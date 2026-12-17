// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Мосты (0.42): рисуются как тропинки — та же форма, что у дорог, но настилом из досок поперёк хода, с бортами у воды.
// Здесь — поиск мостов, их оси и отрисовка куска настила (вызывается из art.js при отрисовке земли).
import { T, hash } from "./gen.js";

const DECK0 = 0x9b7446, GAP0 = 0x5e4427, BEAM0 = 0x2e1f10, RAIL0 = 0x6b4a2b, POST0 = 0xb99566;
const shade = (c, f) => { const k = v => Math.min(255, v * f) | 0; return (k(c >> 16 & 255) << 16) | (k(c >> 8 & 255) << 8) | k(c & 255); };
const ROAD = new Set([T.bridge, T.road, T.plaza]);
const WET = new Set([T.water, T.river, T.stream, T.swampwater, T.bloodwater]);

// Выпуклый многоугольник, обрезанный выпуклым многоугольником (Сазерленд — Ходжман)
export function clipConvex(subject, clip) {
  const sa = clip.reduce((t, p, i) => { const q = clip[(i + 1) % clip.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0);
  if (sa < 0) clip = [...clip].reverse(); // знак проверки «внутри» зависит от направления обхода
  let out = subject;
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length], inp = out; out = [];
    const side = p => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    for (let j = 0; j < inp.length; j++) {
      const p = inp[j], q = inp[(j + 1) % inp.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) { const k = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
    }
  }
  return out;
}
const area = pts => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

// 0.42: мост рисуется как тропинка — той же «марширующей» формой земли, что дороги, только настилом из досок
// (art.js, ground). Здесь — только разметка: у каждой клетки моста ось (вдоль неё идут, доски — поперёк),
// цвет (дерево или камень) и клетки вокруг, где не растут деревья.
export function bridgesOf(m) {
  if (m._bridges) return m._bridges;
  const N = m.N, seen = new Uint8Array(N * N), list = [], info = new Map(), rope = m._ropeCells;
  for (let y0 = 0; y0 < N; y0++) for (let x0 = 0; x0 < N; x0++) {
    if (seen[y0 * N + x0] || m.at(x0, y0) !== T.bridge || rope?.has(y0 * N + x0)) continue;
    const cells = [], stack = [[x0, y0]]; seen[y0 * N + x0] = 1;
    while (stack.length) {
      const [x, y] = stack.pop(); cells.push([x, y]);
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const X = x + i, Y = y + j;
        if (X < 0 || Y < 0 || X >= N || Y >= N || seen[Y * N + X] || m.at(X, Y) !== T.bridge || rope?.has(Y * N + X)) continue;
        seen[Y * N + X] = 1; stack.push([X, Y]);
      }
    }
    // 0.46: «мост» без воды рядом (вода ушла при застройке) — это просто дорога, без настила
    if (!cells.some(([x, y]) => { for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (WET.has(m.at(x + i, y + j)) || m.at(x + i, y + j) === T.water) return true; return false; })) {
      const k = new Map(); for (const [x, y] of cells) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = m.at(x + i, y + j); if (t === T.road || t === T.trail || t === T.plaza) k.set(t, (k.get(t) ?? 0) + 1); }
      const t = k.size ? [...k].sort((a, b) => b[1] - a[1])[0][0] : T.road;
      for (const [x, y] of cells) (m._dryBridge ??= new Map()).set(y * N + x, t);
      continue;
    }
    const br = axisOf(m, cells);
    const r = deckRect(m, cells, br); // 0.45.3: вид мостов — настройка (по умолчанию прежний, как тропа)
    list.push(br);
    for (const [x, y] of cells) info.set(y * N + x, br);
    if (r && m.bridgeStyle === "straight") br.rect = r;
    else if (r && r.endA && r.endB) { // как тропа: настил — те клетки воды и моста, что лежат в полосе тропы между её концами
      const add = [], keep = new Set(), x0 = Math.floor(r.box[0]) - 1, y0 = Math.floor(r.box[1]) - 1, x1 = Math.ceil(r.box[2]) + 1, y1 = Math.ceil(r.box[3]) + 1;
      const hw = r.pw / 2 - 0.4;
      for (let y = Math.max(0, y0); y <= Math.min(N - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) {
        const t = m.at(x, y), c = y * N + x; if (t !== T.bridge && !WET.has(t)) continue;
        if (t === T.bridge && (rope?.has(c) || (info.has(c) && info.get(c) !== br))) continue;
        const px = x + 0.5, py = y + 0.5, S = px * r.ux + py * r.uy, Q = px * r.nx + py * r.ny;
        if (S < r.sa - 0.2 || S > r.sb + 0.2 || Math.abs(Q - r.pq) > hw) continue;
        keep.add(c); if (t !== T.bridge) add.push(c);
      }
      if (keep.size >= cells.length * 0.5) {
        for (const c of add) { info.set(c, br); (m._deckAdd ??= new Set()).add(c); }
        for (const [x, y] of cells) if (!keep.has(y * N + x)) { (m._deckDrop ??= new Map()).set(y * N + x, r.under); info.delete(y * N + x); }
      }
    }
  }
  const clear = new Set();
  for (const k of info.keys()) { const x = k % N, y = (k / N) | 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (x + i >= 0 && y + j >= 0 && x + i < N && y + j < N) clear.add((y + j) * N + x + i); }
  m._bridgeClear = clear;
  m._bridgeCells = new Set(info.keys());
  m._bridgeInfo = info;
  return m._bridges = list;
}

// Главная ось облака точек: [ux, uy, вытянутость]
function pca(pts) {
  const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of pts) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  const tr = sxx + syy, det = sxx * syy - sxy * sxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det)), l1 = tr / 2 + disc, l2 = tr / 2 - disc;
  const a = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return [Math.cos(a), Math.sin(a), l1 / Math.max(l2, 1e-6)];
}
// Ось моста: по дороге, которая на него выходит (мост + 8 клеток вокруг), иначе по форме самого настила,
// иначе — поперёк воды (если вода слева и справа — идут сверху вниз)
function axisOf(m, cells) {
  const cx = cells.reduce((s, c) => s + c[0] + 0.5, 0) / cells.length, cy = cells.reduce((s, c) => s + c[1] + 0.5, 0) / cells.length;
  const R = 8, win = [];
  for (let y = Math.floor(cy - R); y <= cy + R; y++) for (let x = Math.floor(cx - R); x <= cx + R; x++)
    if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) <= R && (ROAD.has(m.at(x, y)) || m.at(x, y) === T.trail || m.at(x, y) === T.steps)) win.push([x + 0.5, y + 0.5]);
  let ux = 1, uy = 0;
  const a = win.length >= 6 ? pca(win) : null, b = cells.length >= 3 ? pca(cells.map(([x, y]) => [x + 0.5, y + 0.5])) : null;
  if (a && a[2] >= 2.2) [ux, uy] = a;
  else if (b && b[2] >= 1.6) [ux, uy] = b;
  else {
    let h = 0, v = 0;
    for (const [x, y] of cells) { if (WET.has(m.at(x - 1, y)) || WET.has(m.at(x + 1, y))) h++; if (WET.has(m.at(x, y - 1)) || WET.has(m.at(x, y + 1))) v++; }
    if (h > v) [ux, uy] = [0, 1];
  }
  const sea = cells.some(([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => m.at(x + i, y + j) === T.water)); // причал у моря или озера
  const stone = !!m.v5 && !sea && (m.kind === "city" || (m.wealth ?? 4) >= 5);
  return { cx, cy, ux, uy, nx: -uy, ny: ux, sea, stone, seed: cells[0][0] * 131 + cells[0][1] };
}

// 0.45.2: мост — один прямой настил от тропы на одном берегу до тропы на другом (раньше — кусками по клеткам,
// и концы не стыковались с тропой: косые срезы, щели воды, углы на траве). Ось — от конца тропы к концу тропы,
// ширина — по клеткам моста, концы заходят на тропу. Если прямоугольник плохо ложится на клетки — старый способ.
const PATH_END = new Set([T.road, T.trail, T.plaza, T.steps].filter(v => v !== undefined));
function deckRect(m, cells, br) {
  if (cells.length < 2) return null;
  const N = m.N, own = new Set(cells.map(([x, y]) => y * N + x)), ends = new Map();
  for (const [x, y] of cells) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= N || Y >= N || own.has(Y * N + X)) continue;
    if (PATH_END.has(m.at(X, Y))) ends.set(Y * N + X, [X + 0.5, Y + 0.5]);
  }
  let { ux, uy } = br;
  const S = v => v[0] * ux + v[1] * uy, ctr = [br.cx, br.cy];
  const E = [...ends.values()], A = E.filter(v => S(v) < S(ctr)), B = E.filter(v => S(v) >= S(ctr));
  const mean = l => [l.reduce((t, v) => t + v[0], 0) / l.length, l.reduce((t, v) => t + v[1], 0) / l.length];
  if (A.length && B.length) { const a = mean(A), b = mean(B), l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > 1.5) { ux = (b[0] - a[0]) / l; uy = (b[1] - a[1]) / l; } }
  const nx = -uy, ny = ux, Sx = v => v[0] * ux + v[1] * uy, Qx = v => v[0] * nx + v[1] * ny;
  const pts = cells.map(([x, y]) => [x + 0.5, y + 0.5]), ss = pts.map(Sx), qs = pts.map(Qx).sort((a, b) => a - b);
  const half = (Math.abs(ux) + Math.abs(uy)) / 2, pc = k => qs[Math.min(qs.length - 1, Math.max(0, Math.round(k * (qs.length - 1))))];
  const cand = [[(pc(0.1) + pc(0.9)) / 2, Math.max(1.6, Math.min(5, pc(0.9) - pc(0.1) + 1.1))]];
  if (A.length && B.length) { // лучше всего — по оси тропы и не шире её концов: углы не вылезают на траву
    const a = mean(A), b = mean(B), span = l => { const v = l.map(Qx); return Math.max(...v) - Math.min(...v) + 1; };
    cand.unshift([(Qx(a) + Qx(b)) / 2, Math.max(1.6, Math.min(cand[0][1], Math.max(span(A), span(B)) * 0.8 + 0.3))]);
  }
  const endA = A.length > 0, endB = B.length > 0, lip = 0.45;
  const s0 = Math.min(...ss) - half - (endA ? lip : 0), s1 = Math.max(...ss) + half + (endB ? lip : 0);
  if (s1 - s0 < 1.5) return null;
  // проверка: клетки моста под настилом, а под настилом — мост, вода или тропа (не трава и не дом)
  const fits = ([qc, w]) => {
    const q0 = qc - w / 2, q1 = qc + w / 2;
    const inside = pts.filter(v => Qx(v) >= q0 - 1 && Qx(v) <= q1 + 1).length / pts.length;
    let ok = 0, all = 0;
    for (let s = s0 + 0.25; s < s1; s += 0.5) for (let q = q0 + 0.25; q < q1; q += 0.5) {
      const x = Math.floor(ux * s + nx * q), y = Math.floor(uy * s + ny * q), t = m.at(Math.max(0, Math.min(N - 1, x)), Math.max(0, Math.min(N - 1, y)));
      all++; if (t === T.bridge || WET.has(t) || PATH_END.has(t)) ok++;
    }
    return inside >= 0.85 && ok / all >= 0.85;
  };
  const best = cand.find(fits);
  if (!best) return null;
  const q0 = best[0] - best[1] / 2, q1 = best[0] + best[1] / 2;
  const P = (s, q) => [ux * s + nx * q, uy * s + ny * q];
  const r = { ux, uy, nx, ny, s0, s1, q0, q1, endA, endB };
  if (A.length && B.length) { // полоса тропы: ось, ширина и концы (для моста «как тропа»)
    const a = mean(A), b = mean(B), span = l => { const v = l.map(Qx); return Math.max(...v) - Math.min(...v) + 1; };
    const isP = (x, y) => { const X = Math.floor(x), Y = Math.floor(y); return X >= 0 && Y >= 0 && X < N && Y < N && PATH_END.has(m.at(X, Y)); };
    const across = c => { let w = 0; for (const sg of [1, -1]) { let d = 0; while (d < 4 && isP(c[0] + nx * (d + 0.25) * sg, c[1] + ny * (d + 0.25) * sg)) d += 0.25; w += d; } return w + 0.25; };
    // ширина тропы — поперёк хода у каждого конца, чуть отступив от воды (в сторону суши)
    const back = (c, sg) => [c[0] + ux * sg * 1.2, c[1] + uy * sg * 1.2];
    r.sa = Sx(a); r.sb = Sx(b); r.pq = (Qx(a) + Qx(b)) / 2;
    r.pw = Math.max(1.6, Math.min(5, Math.max(across(back(a, -1)), across(back(b, 1)), span(A) * 0.6)));
  }
  r.poly = [P(s0, q0), P(s1, q0), P(s1, q1), P(s0, q1)];
  r.box = [Math.min(...r.poly.map(v => v[0])), Math.min(...r.poly.map(v => v[1])), Math.max(...r.poly.map(v => v[0])), Math.max(...r.poly.map(v => v[1]))];
  // под настилом — вода, что вокруг (её и рисует земля)
  const ws = new Map();
  for (const [x, y] of cells) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = m.at(Math.max(0, Math.min(N - 1, x + i)), Math.max(0, Math.min(N - 1, y + j))); if (WET.has(t)) ws.set(t, (ws.get(t) ?? 0) + 1); }
  r.under = ws.size ? [...ws].sort((a, b) => b[1] - a[1])[0][0] : T.river;
  return r;
}
// Весь прямой настил, обрезанный куском карты [x0, x1)×[y0, y1): каждый кусок рисует свою часть, швов нет
export function deckRectPaint(p, br, x0, y0, x1, y1) {
  const r = br.rect, [bx0, by0, bx1, by1] = r.box;
  if (bx1 < x0 || by1 < y0 || bx0 > x1 || by0 > y1) return;
  const box = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const q = { p: (c, pts, a) => { const poly = []; for (let i = 0; i < pts.length; i += 2) poly.push([pts[i], pts[i + 1]]); const cut = clipConvex(poly, box); if (cut.length >= 3 && area(cut) > 1e-4) p.p(c, cut.flat(), a); } };
  const { ux, uy, nx, ny, s0, s1, q0, q1, endA, endB } = r, P = (s, qq) => [ux * s + nx * qq, uy * s + ny * qq];
  const rb = { ...br, ux, uy, nx, ny };
  const a0 = s0 + (endA ? 0.35 : 0), a1 = s1 - (endB ? 0.35 : 0), edges = [[...P(a0, q0), ...P(a1, q0)], [...P(a1, q1), ...P(a0, q1)]];
  if (!endA) edges.push([...P(s0, q1), ...P(s0, q0)]);
  if (!endB) edges.push([...P(s1, q0), ...P(s1, q1)]);
  deckPiece(q, r.poly.flat(), rb, edges);
  const POST = br.stone ? 0x6f6a62 : 0x3b2815;
  for (const s of [a0, a1]) for (const qq of [q0 + 0.12, q1 - 0.12]) { // столбы на концах перил
    const [x, y] = P(s, qq);
    q.p(POST, [x - 0.11, y - 0.11, x + 0.11, y - 0.11, x + 0.11, y + 0.11, x - 0.11, y + 0.11]);
  }
}

// Настил одного куска моста (выпуклый многоугольник из ground): доски поперёк оси, щели между ними,
// по краям у воды — балка с перилами. pts — [x, y, ...] в клетках, wetEdges — отрезки края, выходящие к воде.
export function deckPiece(p, pts, br, wetEdges) {
  const DECK = br.stone ? 0xa39a8c : DECK0, GAP = br.stone ? 0x6d675e : GAP0, BEAM = br.stone ? 0x5a554e : BEAM0, RAIL = br.stone ? 0x8a847a : RAIL0;
  const poly = []; for (let i = 0; i < pts.length; i += 2) poly.push([pts[i], pts[i + 1]]);
  if (poly.length < 3) return;
  const { ux, uy, nx, ny } = br, S = v => v[0] * ux + v[1] * uy, Q = v => v[0] * nx + v[1] * ny;
  const s0 = Math.min(...poly.map(S)), s1 = Math.max(...poly.map(S)), q0 = Math.min(...poly.map(Q)) - 0.1, q1 = Math.max(...poly.map(Q)) + 0.1;
  const P = (s, q) => [ux * s + nx * q, uy * s + ny * q];
  const step = br.stone ? 0.62 : 0.5;
  p.p(GAP, pts);
  for (let k = Math.floor(s0 / step); k * step < s1; k++) {
    const a = k * step + 0.03, b = (k + 1) * step - 0.03;
    const band = clipConvex([P(a, q0), P(b, q0), P(b, q1), P(a, q1)], poly);
    if (band.length >= 3 && area(band) > 0.003) p.p(shade(DECK, 0.88 + hash(br.seed, k, 3) * 0.24), band.flat());
  }
  for (const [ax, ay, bx, by] of wetEdges) { // борт: балка и перила вдоль края, внутрь настила
    const l = Math.hypot(bx - ax, by - ay) || 1; let ex = -(by - ay) / l, ey = (bx - ax) / l;
    const mx = (ax + bx) / 2, my = (ay + by) / 2, c = poly.reduce((t, v) => [t[0] + v[0] / poly.length, t[1] + v[1] / poly.length], [0, 0]);
    if ((c[0] - mx) * ex + (c[1] - my) * ey < 0) { ex = -ex; ey = -ey; }
    const strip = (o1, o2, col) => p.p(col, [ax + ex * o1, ay + ey * o1, bx + ex * o1, by + ey * o1, bx + ex * o2, by + ey * o2, ax + ex * o2, ay + ey * o2]);
    strip(-0.04, 0.22, BEAM);
    strip(0.07, 0.14, RAIL);
  }
}

// ---------------------------------------------------------------- Генерация (0.42, только новые карты)
// Дорога или тропа, идущая вдоль реки или по краю озера, раньше становилась длинным «мостом» вдоль воды.
// Теперь: если оба конца такого моста на одном берегу — моста нет, дорога идёт по берегу. Если дорога переходит
// на другой берег, а мост намного длиннее ширины воды, — дорога по берегам и один короткий мост поперёк воды.
const NATURAL = new Set([T.grass, T.forest, T.meadow, T.dirt, T.desert, T.sand, T.snow, T.stone, T.mud, T.jungle, T.conifer, T.garden, T.ash, T.deadwood,
  T.feygrass, T.feywood, T.scorched, T.cinder, T.basalt, T.mire].filter(v => v !== undefined));
const PATHS = new Set([T.road, T.trail, T.plaza, T.steps].filter(v => v !== undefined));
const D8 = [[1, 0], [0, 1], [1, 1], [1, -1]];
export function straightenBridges(m) {
  const N = m.N, rope = m._ropeCells;
  const wet = (x, y) => WET.has(m.at(x, y)), isBridge = (x, y) => m.at(x, y) === T.bridge && !rope?.has(y * N + x);
  const water = (x, y) => m.inb(x, y) && (wet(x, y) || m.at(x, y) === T.bridge);
  const seen = new Uint8Array(N * N), comps = [];
  for (let y0 = 0; y0 < N; y0++) for (let x0 = 0; x0 < N; x0++) {
    if (seen[y0 * N + x0] || !isBridge(x0, y0)) continue;
    const cells = [], stack = [[x0, y0]]; seen[y0 * N + x0] = 1;
    while (stack.length) {
      const [x, y] = stack.pop(); cells.push([x, y]);
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const X = x + i, Y = y + j; if (m.inb(X, Y) && !seen[Y * N + X] && isBridge(X, Y)) { seen[Y * N + X] = 1; stack.push([X, Y]); } }
    }
    if (cells.length >= 6) comps.push(cells);
  }
  const region = new Int32Array(N * N).fill(-1);
  for (const cells of comps) {
    // берега рядом с мостом: суша в окне вокруг него, разделённая водой (ручей может начинаться за окном — поэтому окно, а не вся карта)
    const xs = cells.map(c => c[0]), ys = cells.map(c => c[1]), M = 10;
    const bx0 = Math.max(0, Math.min(...xs) - M), bx1 = Math.min(N - 1, Math.max(...xs) + M), by0 = Math.max(0, Math.min(...ys) - M), by1 = Math.min(N - 1, Math.max(...ys) + M);
    for (let y = by0; y <= by1; y++) region.fill(-1, y * N + bx0, y * N + bx1 + 1);
    let rid = 0;
    for (let y0 = by0; y0 <= by1; y0++) for (let x0 = bx0; x0 <= bx1; x0++) {
      const s0 = y0 * N + x0; if (region[s0] >= 0 || water(x0, y0)) continue;
      const q = [s0]; region[s0] = rid;
      for (let h = 0; h < q.length; h++) { const c = q[h], x = c % N, y = (c / N) | 0; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Y = y + j; if (X < bx0 || Y < by0 || X > bx1 || Y > by1) continue; const k = Y * N + X; if (region[k] < 0 && !water(X, Y)) { region[k] = rid; q.push(k); } } }
      rid++;
    }
    const [ux, uy, ratio] = pca(cells.map(([x, y]) => [x + 0.5, y + 0.5]));
    const S = (x, y) => (x + 0.5) * ux + (y + 0.5) * uy;
    const ss = cells.map(([x, y]) => S(x, y)), L = Math.max(...ss) - Math.min(...ss);
    if (L < 5) continue;
    // концы: дорога, примыкающая к мосту, с меньшим и с большим s
    const ends = [];
    for (const [x, y] of cells) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Y = y + j; if (m.inb(X, Y) && PATHS.has(m.at(X, Y)) && region[Y * N + X] >= 0) ends.push([X, Y, S(X, Y)]); }
    if (ends.length < 2) continue; // причал или мостки без дороги — не трогаем
    const regs = [...new Set(ends.map(([X, Y]) => region[Y * N + X]))];
    if (regs.length > 2) continue; // развилка на три берега — оставляем как есть
    const [A, B = regs[0]] = regs;
    // ширина воды: у каждой клетки — самый короткий отрезок воды через неё по 4 направлениям; берём медиану
    const runs = cells.map(([x, y]) => Math.min(...D8.map(([i, j]) => { let n = 1; for (const sg of [1, -1]) for (let d = 1; d < 30 && water(x + i * d * sg, y + j * d * sg); d++) n++; return n * Math.hypot(i, j); }))).sort((a, b) => a - b);
    const W = runs[runs.length >> 1];
    // вдоль ли берега: суша рядом поперёк хода
    const nx = -uy, ny = ux, hug = cells.filter(([x, y]) => [1, -1].some(sg => { for (let d = 1; d <= 3; d++) if (!water(Math.round(x + nx * d * sg), Math.round(y + ny * d * sg))) return true; return false; })).length / cells.length;
    // переправа (если нужна): самый короткий прямой отрезок воды между берегами A и B через клетки моста
    let best = null;
    if (A !== B && L > W * 1.6 + 4) for (const [x, y] of cells) for (const [i, j] of [...D8, [2, 1], [1, 2], [2, -1], [1, -2]]) {
      const l = Math.hypot(i, j), di = i / l, dj = j / l, walk = sg => { for (let d = 1; d < 40; d++) { const X = Math.round(x + di * d * sg), Y = Math.round(y + dj * d * sg); if (X < bx0 || Y < by0 || X > bx1 || Y > by1) return null; if (!water(X, Y)) return [d, region[Y * N + X]]; } return null; };
      const f = walk(1), b = walk(-1);
      if (!f || !b || !((f[1] === A && b[1] === B) || (f[1] === B && b[1] === A))) continue;
      const len = f[0] + b[0];
      if (!best || len < best.len) best = { x, y, di, dj, f: f[0], b: b[0], len, s: S(x, y) };
    }
    // мост вдоль воды: на один берег (оба конца на одном берегу) или намного длиннее самой короткой переправы
    const same = A === B && hug >= 0.6 && ratio >= 1.6, cross = !!best && L > best.len * 2.6 + 3;
    if (!same && !cross) continue;
    // под мостом снова вода — та, что вокруг
    const ws = new Map();
    for (const [x, y] of cells) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = m.at(x + i, y + j); if (WET.has(t)) ws.set(t, (ws.get(t) ?? 0) + 1); }
    const under = ws.size ? [...ws].sort((a, b) => b[1] - a[1])[0][0] : T.river;
    for (const [x, y] of cells) { m.g[y * N + x] = under; m.occ[y * N + x] = 0; }
    const kinds = new Map(); for (const [X, Y] of ends) { const t = m.at(X, Y); if (t === T.road || t === T.trail) kinds.set(t, (kinds.get(t) ?? 0) + 1); }
    const kind = kinds.size ? [...kinds].sort((a, b) => b[1] - a[1])[0][0] : T.road;
    // дорога по берегу: каждая клетка бывшего моста — на ближайшую сушу своего берега
    for (const [x, y] of cells) {
      let hit = null;
      for (let r = 1; r <= 4 && !hit; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const X = x + i, Y = y + j;
        if (!m.inb(X, Y) || X < bx0 || Y < by0 || X > bx1 || Y > by1 || (region[Y * N + X] !== A && region[Y * N + X] !== B)) continue;
        const d = Math.hypot(i, j); if (!hit || d < hit[2]) hit = [X, Y, d];
      }
      if (!hit) continue;
      const [X, Y] = hit, want = region[Y * N + X], ox = Math.sign(X - x) || 1, oy = Math.sign(Y - y) || 1;
      for (const [cx, cy] of [[X, Y], [X + ox, Y], [X, Y + oy], [X + ox, Y + oy]]) { // 2×2: дорога без разрывов и на диагоналях
        if (!m.inb(cx, cy) || cx < bx0 || cy < by0 || cx > bx1 || cy > by1 || region[cy * N + cx] !== want) continue;
        const t = m.at(cx, cy);
        if (PATHS.has(t)) continue;
        if (NATURAL.has(t) && !m.occ[cy * N + cx]) m.put(cx, cy, kind, true);
      }
    }
    const wid = Math.max(2, Math.min(4, Math.round(cells.length / Math.max(1, L))));
    if (cross) for (let d = -best.b; d <= best.f; d++) { // мост поперёк воды, шириной с дорогу (2–4 клетки)
      const X = best.x + best.di * d, Y = best.y + best.dj * d;
      for (let j = 0; j < wid; j++) for (let i = 0; i < wid; i++) {
        const cx = Math.round(X) + i, cy = Math.round(Y) + j;
        if (m.inb(cx, cy) && water(cx, cy)) m.put(cx, cy, T.bridge, true);
      }
    }
  }
  m._bridges = null;
}
