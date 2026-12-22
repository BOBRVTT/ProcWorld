// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// «Живая» отрисовка карты: никаких картинок в папке мира.
// Локальная карта режется на куски (чанки) по 25x25 клеток, куски рисуются только когда попадают в кадр,
// векторно — поэтому изображение остаётся чётким при любом приближении.
import { paintChunk } from "./art.js";
import { PALETTE, T, COLORS, decor, D, TYPES, climate, FEY_LAND as FEY } from "./gen.js";
import { Ink, ICON, dungeonIcon, decorateHex, shoreEdge, trail, mix, setSnow, feySparks } from "./mapart.js";
import { seeded } from "./rng.js";
import { settlementName, dungeonName } from "./names.js";
import { hash } from "./gen.js";
import { Tiles, canBake, viewRect } from "./raster.js";
import { meshOps } from "./tris.js";
import { offloadOn, paintRemote } from "./offload.js";

const CH = 25;            // клеток в куске
const BUDGET = 4;         // сколько кусков строим за кадр
const KEEP = 260;         // сколько кусков держим в памяти
const KEEP_VEC = 120;     // то же для вектора при быстрой отрисовке (готовые плитки хранит raster.js)
const ASKED = 40;         // сколько кусков одновременно заказываем фоновому потоку
const REACH = 5;          // на сколько клеток рисунок куска (кроны, тени) может выйти за его край
const NATURAL_JITTER = new Set([T.grass, T.forest, T.dirt, T.desert, T.sand, T.meadow, T.stone, T.garden, T.dfloor, T.snow]);
const TREE = [0x1f4d22, 0x275a28, 0x1a421d], TREE_HI = 0x35703a;
const FLOWERS = [0xffffff, 0xf2d54a, 0xe57fb0, 0x7fb0f2];

const v8 = () => "rect" in PIXI.Graphics.prototype; // PixiJS 8 — другой API рисования

function shade(c, f) {
  const r = Math.min(255, ((c >> 16) & 255) * f), g = Math.min(255, ((c >> 8) & 255) * f), b = Math.min(255, (c & 255) * f);
  return (r << 16) | (g << 8) | (b | 0);
}
const bucket = (map, color, item) => { let l = map.get(color); if (!l) map.set(color, l = []); l.push(item); };

function flush(g, rects, circles) {
  const modern = v8();
  for (const [color, list] of rects) {
    if (modern) { for (const [x, y, w, h] of list) g.rect(x, y, w, h); g.fill({ color }); }
    else { g.beginFill(color); for (const [x, y, w, h] of list) g.drawRect(x, y, w, h); g.endFill(); }
  }
  for (const [color, list] of circles) {
    if (modern) { for (const [x, y, r] of list) g.circle(x, y, r); g.fill({ color }); }
    else { g.beginFill(color); for (const [x, y, r] of list) g.drawCircle(x, y, r); g.endFill(); }
  }
}
// Фигуры рисуются строго по порядку, подряд идущие одного цвета — одной заливкой
export function draw(g, ops) {
  const modern = v8();
  for (let i = 0; i < ops.length;) {
    const [, color, alpha] = ops[i];
    if (!modern) g.beginFill(color, alpha);
    for (; i < ops.length && ops[i][1] === color && ops[i][2] === alpha; i++) {
      const [k, , , v] = ops[i];
      if (k === "r") modern ? g.rect(...v) : g.drawRect(...v);
      else if (k === "c") modern ? g.circle(...v) : g.drawCircle(...v);
      else modern ? g.poly(v) : g.drawPolygon(v);
    }
    modern ? g.fill({ color, alpha }) : g.endFill();
  }
}
// Готовые треугольники (tris.js) → объект PIXI: цвет хранится в вершинах, текстур нет
let paint = null;
function mesh({ pos, col, idx }) {
  paint ??= PIXI.Shader.from(`attribute vec2 aPos; attribute vec4 aCol; uniform mat3 projectionMatrix; uniform mat3 translationMatrix; varying vec4 vCol;
void main() { vCol = vec4(aCol.rgb * aCol.a, aCol.a); gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aPos, 1.0)).xy, 0.0, 1.0); }`,
  `varying vec4 vCol; void main() { gl_FragColor = vCol; }`);
  const geo = new PIXI.Geometry().addAttribute("aPos", pos, 2).addAttribute("aCol", col, 4, true, PIXI.TYPES.UNSIGNED_BYTE).addIndex(idx);
  return new PIXI.Mesh(geo, paint);
}
function polygon(g, flat, color) {
  if (v8()) { g.poly(flat); g.fill({ color }); } else { g.beginFill(color); g.drawPolygon(flat); g.endFill(); }
}

export class MapLayer {
  // fast — печатать карту в плитки-текстуры (см. raster.js); иначе каждый кадр рисуется вектор, как до 0.50
  constructor({ fast = true } = {}) {
    this.fast = fast && canBake(); this.tiles = null;
    this.root = new PIXI.Container();
    this.root.eventMode = "none";
    this.root.zIndex = -1e6;
    this.chunks = new Map();
    this.model = null; this.size = 50; this.signature = "";
    this.tick = () => {
      if (!this.fast) return this.update();
      try { this.update(); } catch (err) { this.fallback(err); }
    };
  }
  attach() {
    const d = canvas.dimensions;
    this.root.position.set(d.sceneX ?? 0, d.sceneY ?? 0);
    // Кладём слой в основную группу: выше заливки фона сцены, но ниже тайлов, токенов и т.д.
    const primary = canvas.primary, layers = primary?.constructor?.SORT_LAYERS;
    Object.assign(this.root, { elevation: -1e5, sortLayer: layers?.BACKGROUND ?? 0, sort: -1e6, zIndex: -1e6 });
    if (primary) { primary.addChild(this.root); primary.sortDirty = true; primary.sortChildren?.(); }
    else canvas.stage.addChildAt(this.root, 0);
    canvas.app.ticker.add(this.tick);
  }
  destroy() {
    canvas.app?.ticker?.remove(this.tick);
    this.tiles?.destroy(); this.tiles = null;
    this.root.parent?.removeChild(this.root);
    this.root.destroy({ children: true });
    this.chunks.clear();
  }
  // Быстрая отрисовка не сработала на этой видеокарте — рисуем вектором, как раньше
  fallback(err) {
    console.error("procworld", "быстрая отрисовка отключена:", err);
    this.fast = false;
    if (this.mode === "local") this.setLocal(...this.args); else if (this.mode === "world") this.setWorld(...this.args);
  }
  clear() { this.tiles?.destroy(); this.tiles = this.far = null; this.chunks.clear(); this.root.removeChildren().forEach(c => c.destroy({ children: true })); this.signature = ""; }

  // ---- локальная карта
  // remote — { key, desc, look } для фонового потока (offload.js); без него рисунок готовит сама страница
  setLocal(model, { size, seed, col, row, remote = null }) {
    this.clear();
    this.remote = this.fast ? remote : null; this.asked = new Set();
    this.args = [model, { size, seed, col, row }];
    this.mode = "local"; this.model = model; this.size = size; this.seed = seed;
    this.gx = col * model.N; this.gy = row * model.N;
    if (this.fast) return this.setTiles();
    this.layers = [0, 1, 2, 3, 4, 5].map(() => this.root.addChild(new PIXI.Container()));
    this.update(true);
  }
  setTiles() {
    const { N } = this.model, s = this.size, n = Math.ceil(N / CH), vec = new PIXI.Container();
    const ops = [];
    for (let y = 0; y < N; y += CH) for (let x = 0; x < N; x += CH) ops.push(...this.farOps(x, y, Math.min(N, x + CH), Math.min(N, y + CH), 5));
    this.far = this.root.addChild(mesh(meshOps(ops))); // вся карта одними цветами: издалека и пока плитки не готовы
    this.layers = [0, 1, 2, 3, 4, 5].map(() => vec.addChild(new PIXI.Container()));
    this.tiles = new Tiles({ root: this.root, vec, px: CH * s, cols: n, rows: n, width: N * s, height: N * s, reach: REACH * s,
      prepare: (i, j) => { if (this.chunks.get(`${i},${j}`)?.parts) return true; if (this.remote && offloadOn()) { this.order(i, j); return null; } this.build(i, j, 1); return false; },
      show: ([c0, r0, c1, r1]) => { for (const c of this.chunks.values()) { const on = c.i >= c0 && c.i <= c1 && c.j >= r0 && c.j <= r1; c.parts?.forEach(p => p.visible = on); } },
      trim: range => this.trim(range) });
    this.labels = this.root.addChild(new PIXI.Container());
    try { this.update(true); } catch (err) { this.fallback(err); }
  }
  // Заказать кусок фоновому потоку. Пока он готовится, под ним видны цвета карты.
  order(i, j) {
    const key = `${i},${j}`, { tiles, asked } = this;
    if (asked.has(key) || asked.size >= ASKED) return;
    asked.add(key);
    paintRemote({ ...this.remote, rect: this.rect(i, j) }).then(({ parts, labels }) => {
      if (this.tiles !== tiles) return; // карту уже сменили
      asked.delete(key); this.accept(i, j, parts.map(mesh), labels);
    }).catch(err => { if (this.tiles === tiles && this.remote) { console.warn("procworld", "рисунок готовит страница:", err); this.remote = null; asked.clear(); } });
  }
  rect(i, j) { const { N } = this.model; return { x0: i * CH, y0: j * CH, x1: Math.min(N, i * CH + CH), y1: Math.min(N, j * CH + CH), size: this.size, seed: this.seed, ox: this.gx, oy: this.gy }; }
  accept(i, j, parts, labels) {
    const key = `${i},${j}`, was = this.chunks.get(key);
    was?.parts?.forEach(p => p.destroy());
    parts.forEach((g, n) => { g.visible = false; this.layers[n].addChild(g); });
    this.chunks.set(key, { parts, lod: 1, i, j });
    if (!was) { this.addLabels(labels).forEach(t => this.labels.addChild(t)); this.labelSig = null; } // подписи не забываются вместе с вектором
  }
  // Вектор кусков вдали от кадра забываем: плитки уже напечатаны, а понадобится — построится заново. Подписи остаются.
  trim([c0, r0, c1, r1]) {
    let extra = -KEEP_VEC;
    for (const c of this.chunks.values()) if (c.parts) extra++;
    if (extra <= 0) return;
    for (const c of this.chunks.values()) {
      if (!c.parts || (c.i >= c0 - 1 && c.i <= c1 + 1 && c.j >= r0 - 1 && c.j <= r1 + 1)) continue;
      c.parts.forEach(p => p.destroy()); c.parts = null;
      if (--extra <= 0) break;
    }
  }
  updateTiles(force) {
    const local = this.mode === "local", hidden = local && canvas.stage.scale.x < 0.2; // издалека — только цвета
    const ready = this.tiles.update({ force, hidden });
    if (!local) return;
    this.far.visible = hidden || !ready;
    this.labels.visible = !hidden;
    if (hidden || !this.labels.children.length || this.tiles.sig === this.labelSig) return;
    this.labelSig = this.tiles.sig;
    const v = viewRect(this.root.position.x, this.root.position.y), pad = this.size * 8;
    for (const t of this.labels.children) t.visible = t.x > v.l - pad && t.x < v.r + pad && t.y > v.t - pad && t.y < v.b + pad;
  }

  update(force = false) {
    if (this.tiles) return this.updateTiles(force);
    if (this.mode !== "local" || !this.model) return;
    const st = canvas.stage, sc = st.scale.x, scr = canvas.app.screen;
    const l = (0 - st.position.x) / sc + st.pivot.x, t = (0 - st.position.y) / sc + st.pivot.y;
    const r = (scr.width - st.position.x) / sc + st.pivot.x, b = (scr.height - st.position.y) / sc + st.pivot.y;
    const sig = `${Math.round(l)},${Math.round(t)},${sc.toFixed(3)},${scr.width},${scr.height}`;
    if (!force && sig === this.signature && !this.pending) return;
    this.signature = sig;
    const lod = sc >= 0.2 ? 1 : 5, px = CH * this.size, N = this.model.N;
    const maxC = Math.ceil(N / CH) - 1, pad = px;
    const c0 = Math.max(0, Math.floor((l - pad) / px)), c1 = Math.min(maxC, Math.floor((r + pad) / px));
    const r0 = Math.max(0, Math.floor((t - pad) / px)), r1 = Math.min(maxC, Math.floor((b + pad) / px));
    const need = [];
    const cx = (l + r) / 2 / px, cy = (t + b) / 2 / px;
    for (let j = r0; j <= r1; j++) for (let i = c0; i <= c1; i++) {
      const c = this.chunks.get(`${i},${j}`);
      c?.parts.forEach(p => p.visible = true);
      if (!c || c.lod !== lod) need.push([i, j, Math.hypot(i + 0.5 - cx, j + 0.5 - cy)]);
    }
    need.sort((p, q) => p[2] - q[2]);
    for (const [i, j] of need.slice(0, BUDGET)) this.build(i, j, lod);
    this.pending = need.length > BUDGET;
    // невидимое прячем, лишнее выбрасываем
    for (const [k, c] of this.chunks) {
      const [i, j] = k.split(",").map(Number);
      c.on = i >= c0 && i <= c1 && j >= r0 && j <= r1;
      c.parts.forEach(p => p.visible = c.on);
    }
    if (this.chunks.size > KEEP) {
      const far = [...this.chunks.entries()].filter(([, c]) => !c.on).slice(0, this.chunks.size - KEEP);
      for (const [k, c] of far) { c.parts.forEach(p => p.destroy()); this.chunks.delete(k); }
    }
  }

  // Кусок карты одними цветами
  farOps(x0, y0, x1, y1, lod) {
    const m = this.model, N = m.N, s = this.size, ops = [];
    for (let y = y0; y < y1; y += lod) for (let x = x0; x < x1; x += lod)
      ops.push(["r", PALETTE[m.at(Math.min(N - 1, x + 2), Math.min(N - 1, y + 2))], 1, [x * s, y * s, lod * s + 1, lod * s + 1]]);
    return ops;
  }
  build(ci, cj, lod) {
    const key = `${ci},${cj}`, { x0, y0, x1, y1 } = this.rect(ci, cj);
    let layers, labels = [];
    if (lod === 1) ({ layers, labels } = paintChunk(this.model, this.rect(ci, cj)));
    else layers = [this.farOps(x0, y0, x1, y1, lod), [], [], [], [], []]; // издалека — только цвета
    if (this.tiles) return this.accept(ci, cj, layers.map(ops => mesh(meshOps(ops))), labels);
    this.chunks.get(key)?.parts.forEach(p => p.destroy({ children: true }));
    const parts = layers.map((ops, n) => { const g = new PIXI.Graphics(); draw(g, ops); this.layers[n].addChild(g); return g; });
    for (const text of this.addLabels(labels)) { this.layers[5].addChild(text); parts.push(text); }
    this.chunks.set(key, { parts, lod });
  }
  addLabels(labels) {
    const s = this.size, PT = foundry.canvas?.containers?.PreciseText ?? globalThis.PreciseText ?? PIXI.Text;
    const style = v8() ? { fontFamily: "Signika", fontSize: s * 0.26, fill: "#fff3d0", stroke: { color: "#2a1a0a", width: 3 } }
      : { fontFamily: "Signika", fontSize: s * 0.26, fill: "#fff3d0", stroke: "#2a1a0a", strokeThickness: 3 };
    return labels.map(l => { const text = new PT(l.text, style); text.anchor?.set(0.5, 0.5); text.position.set(l.x, l.y); return text; });
  }

  // ---- карта мира
  setWorld(opts) {
    const { scene, oc, or, seed, cols, rows, hexPos, terrainAt, poiAt, canSee = null, ruinedAt = null, deadAt = null, megaAt = null } = opts;
    this.clear();
    this.args = [opts];
    this.mode = "world"; this.model = null;
    const grid = scene.grid, cache = new Map();
    // Данные одного гекса: местность, высота, углы, центр (считаем по требованию, в том числе для соседей за краем)
    const cell = (i, j) => {
      const key = `${i},${j}`;
      let c = cache.get(key);
      if (c) return c;
      const pos = hexPos(scene, oc + j, or + i, oc, or), ctr = grid.getCenterPoint({ i, j });
      const seen = !canSee || canSee(i, j);
      c = { i, j, col: oc + j, row: or + i, x: ctr.x, y: ctr.y, seen, t: terrainAt(...pos, oc + j, or + i), e: climate(pos[0], pos[1], seed).e, pos };
      c.rnd = seeded(c.col, c.row, seed + 4242);
      cache.set(key, c);
      return c;
    };
    const verts = c => c.v ??= grid.getVertices({ i: c.i, j: c.j }).map(p => [p.x, p.y]);
    const near = c => c.n ??= (grid.getAdjacentOffsets?.({ i: c.i, j: c.j }) ?? (c.i & 1
      ? [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1]] : [[-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0]]
    ).map(([a, b]) => ({ i: c.i + a, j: c.j + b }))).map(o => cell(o.i, o.j));
    // сосед, лежащий за стороной k (ближайший центр к середине стороны)
    const across = (c, k) => {
      const v = verts(c), a = v[k], b = v[(k + 1) % v.length], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      let best = null, bd = 1e9;
      for (const n of near(c)) { const d = Math.hypot(n.x - mx, n.y - my); if (d < bd) { bd = d; best = n; } }
      return best;
    };

    const cells = [];
    for (let i = -1; i <= rows; i++) for (let j = -1; j <= cols; j++) cells.push(cell(i, j));

    // 1. заливка гексов: цвет с лёгкой «вышивкой» по высоте и случайному оттенку
    const fills = new Map();
    for (const c of cells) {
      let color;
      if (!c.seen) color = 0x26262a;
      else if (c.t === "water") color = mix(0x2a5f9e, 0x4d92cf, Math.max(0, Math.min(1, (c.e - 0.2) / 0.2)));
      else color = shade(parseInt(COLORS[c.t].slice(1), 16), 0.95 + (c.e - 0.5) * 0.3 + (c.rnd() - 0.5) * 0.07);
      c.color = color;
      const flat = verts(c).flat();
      if (!fills.has(color)) fills.set(color, []);
      fills.get(color).push(flat);
    }
    const base = new Ink();
    for (const [color, list] of fills) for (const flat of list) { base.poly(color, flat); base.line(color, 1.5, flat, 1, true); }
    const gBase = new PIXI.Graphics(); base.paint(gBase); const into = this.fast ? new PIXI.Container() : this.root; into.addChild(gBase);

    // 2. берега, границы местности и украшения
    const ink = new Ink();
    for (const c of cells) {
      if (!c.seen) continue;
      const v = verts(c);
      for (let k = 0; k < v.length; k++) {
        const n = across(c, k);
        if (!n?.seen) continue;
        const a = v[k], b = v[(k + 1) % v.length];
        if ((c.t === "water") !== (n.t === "water")) {
          if (c.t === "water") shoreEdge(ink, a, b, false);
          else { // пена чуть внутри суши
            const f = p => [p[0] + (c.x - p[0]) * 0.05, p[1] + (c.y - p[1]) * 0.05];
            shoreEdge(ink, f(a), f(b), true);
          }
        } else if (c.t !== n.t && c.t !== "water" && (c.i * 1000 + c.j) < (n.i * 1000 + n.j)) {
          ink.line(0x000000, 2.2, [a[0], a[1], b[0], b[1]], 0.1);
        }
      }
    }
    const icons = [];
    for (const c of cells) {
      if (!c.seen) continue;
      const kind = poiAt(c.col, c.row, ...c.pos);
      if (kind) { icons.push({ kind, x: c.x, y: c.y, col: c.col, row: c.row, c, dead: kind !== "dungeon" && !!deadAt?.(...c.pos), mega: kind === "city" && !!megaAt?.(c.col, c.row) }); continue; }
      const shore = c.t === "water" && near(c).some(n => n.t !== "water");
      const cold = c.t === "water" && (near(c).some(n => n.t === "snow") || climate(c.pos[0], c.pos[1], seed).c < 0.43); // холодное море: льдины
      c.deco = [c.y, () => decorateHex(ink, c.t, c.x, c.y, c.rnd, { e: c.e, shore, cold })];
    }
    cells.filter(c => c.deco).sort((p, q) => p.deco[0] - q.deco[0]).forEach(c => c.deco[1]());

    // 3. тропинки между соседними поселениями (по суше, к заброшенным не ведём)
    const living = icons.filter(o => o.kind !== "dungeon").map(o => ({ ...o, ruined: o.dead || !!ruinedAt?.(o.col, o.row, o.kind) }));
    const landAt = (x, y) => { let best = null, bd = 1e9; for (const c of cells) { const d = Math.hypot(c.x - x, c.y - y); if (d < bd) { bd = d; best = c; } } return best.t !== "water"; };
    const done = new Set();
    for (const a of living) {
      if (a.kind !== "village" || a.ruined) continue;
      let best = null, bd = 330;
      for (const b of living) { if (b === a || b.ruined) continue; const d = Math.hypot(a.x - b.x, a.y - b.y); if (d < bd) { bd = d; best = b; } }
      if (!best) continue;
      const key = [a.col + "," + a.row, best.col + "," + best.row].sort().join("|");
      if (done.has(key)) continue;
      done.add(key);
      let dry = true;
      for (let s = 1; s < 8; s++) dry &&= landAt(a.x + (best.x - a.x) * s / 8, a.y + (best.y - a.y) * s / 8);
      if (!dry) continue;
      const dx = best.x - a.x, dy = best.y - a.y, len = Math.hypot(dx, dy), ra = 28, rb = best.mega ? 56 : best.kind === "city" ? 40 : 28;
      trail(ink, [a.x + dx / len * ra, a.y + dy / len * ra], [best.x - dx / len * rb, best.y - dy / len * rb], seeded(a.col, a.row, seed + 77));
    }

    // 4. значки: заброшенные города и деревни рисуются иначе, чем живые
    const names = [];
    icons.sort((p, q) => p.y - q.y);
    for (const o of icons) {
      const ruined = o.kind !== "dungeon" && !o.dead && !!ruinedAt?.(o.col, o.row, o.kind);
      const text = o.kind === "dungeon" ? dungeonName(seed, o.col, o.row) : settlementName(o.kind, seed, o.col, o.row);
      const key = o.kind === "dungeon" ? dungeonIcon(text) : o.dead ? `${o.kind}_dead` : ruined ? `${o.kind}_ruin` : o.mega ? "metropolis" : o.kind;
      setSnow(o.c.t === "snow");
      ICON[key](ink, o.x, o.y, seeded(o.col, o.row, seed + 31));
      setSnow(false);
      if (FEY.has(o.c.t)) feySparks(ink, o.x, o.y, seeded(o.col, o.row, seed + 33));
      names.push({ ...o, text, ruined });
    }
    const gDecor = new PIXI.Graphics(); ink.paint(gDecor); into.addChild(gDecor);
    if (this.fast) {
      const b = into.getLocalBounds(), x = Math.floor(b.x), y = Math.floor(b.y), width = Math.ceil(b.right) - x, height = Math.ceil(b.bottom) - y, px = 1024;
      this.tiles = new Tiles({ root: this.root, vec: into, px, x, y, width, height, cols: Math.ceil(width / px), rows: Math.ceil(height / px) });
    }

    // 5. названия
    const PT = foundry.canvas?.containers?.PreciseText ?? globalThis.PreciseText ?? PIXI.Text;
    const mkStyle = (fill, italic) => v8()
      ? { fontFamily: "Signika", fontSize: 15, fontWeight: "600", fontStyle: italic ? "italic" : "normal", fill, align: "center", wordWrap: true, wordWrapWidth: 112, stroke: { color: "#1c110a", width: 4 } }
      : { fontFamily: "Signika", fontSize: 15, fontWeight: "600", fontStyle: italic ? "italic" : "normal", fill, align: "center", wordWrap: true, wordWrapWidth: 112, stroke: "#1c110a", strokeThickness: 4 };
    for (const o of names) {
      const big = o.mega && !o.ruined && !o.dead; // мегаполис: золотое название крупнее
      const style = mkStyle(o.dead ? "#a6f0b8" : o.ruined ? "#c9ccc0" : big ? "#ffd65c" : o.kind === "dungeon" ? "#f0dcc8" : "#fff6dc", o.ruined || o.dead);
      if (big) { style.fontSize = 19; style.fontWeight = "700"; style.wordWrapWidth = 150; }
      const label = new PT(big ? `★ ${o.text} ★` : o.text, style);
      label.anchor?.set(0.5, 0);
      label.position.set(o.x, o.y + (big ? 46 : o.kind === "city" ? 38 : o.kind === "village" ? 33 : 29));
      this.root.addChild(label);
    }
    if (this.fast) try { this.update(true); } catch (err) { this.fallback(err); }
  }
}
