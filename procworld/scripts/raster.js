// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Быстрая отрисовка карты (0.50). Foundry перерисовывает основную группу сцены каждый кадр, а векторная карта — это сотни тысяч
// треугольников. Поэтому векторный рисунок один раз «печатается» в плитки-текстуры, и в кадре остаётся по одному спрайту на плитку.
// Плотность плитки подбирается под приближение (с запасом до ×2), так что картинка остаётся чёткой; на самом крупном приближении,
// где в кадр попадает всего несколько кусков, показывается сам вектор.
const TIERS = [0.125, 0.25, 0.5, 1, 2]; // пикселей текстуры на пиксель сцены
const PASS = 1280;        // сторона буфера печати: сглаживание (MSAA) дорого по памяти, поэтому крупная плитка печатается частями
const MAX_PX = 48e6;      // сколько пикселей плиток держим вне кадра (около 190 МБ видеопамяти)
const FRAME_MS = 7;       // сколько миллисекунд кадра можно потратить на подготовку плиток
const FIRST_MS = 150;     // то же при открытии карты: её ещё не видно
const IDLE_MS = 100;      // как часто в простое готовим плитки за краем кадра
const SETTLE_MS = 180;    // плотность меняем, когда приближение перестало меняться

// PixiJS 7 (Foundry 13–14). В другой версии карта рисуется вектором, как раньше.
export const canBake = () => !!PIXI.RenderTexture?.create && !("rect" in PIXI.Graphics.prototype) && !!canvas.app?.renderer?.framebuffer && !!PIXI.Matrix;

// Видимая часть сцены в координатах слоя
export function viewRect(ox = 0, oy = 0) {
  const st = canvas.stage, sc = st.scale.x, scr = canvas.app.screen;
  return { sc, l: -st.position.x / sc + st.pivot.x - ox, t: -st.position.y / sc + st.pivot.y - oy,
    r: (scr.width - st.position.x) / sc + st.pivot.x - ox, b: (scr.height - st.position.y) / sc + st.pivot.y - oy };
}

// o: root — куда класть спрайты; vec — контейнер с вектором (на сцене его нет, пока не нужен); px — сторона плитки; cols, rows;
//    x, y — начало сетки; width, height — размер рисунка; reach — на сколько пикселей рисунок куска выходит за его край;
//    prepare(i, j) — true, если вектор куска готов; false — построен этот шаг, спросить ещё раз; null — готовится в фоне, зайти позже;
//    show(range) — какие куски вектора видимы ([c0, r0, c1, r1]); trim(range) — можно забыть вектор вне диапазона.
export class Tiles {
  constructor(o) {
    Object.assign(this, { x: 0, y: 0, reach: 0, prepare: () => true, show() {}, trim() {} }, o);
    this.box = this.root.addChild(new PIXI.Container());
    this.map = new Map(); this.total = 0; this.scratch = null; this.pending = true; this.vector = false;
    this.sig = ""; this.scale = 0; this.scaleAt = 0; this.idleAt = 0; this.ctx = canvas.app.renderer.CONTEXT_UID;
  }
  destroy() {
    for (const t of this.map.values()) this.drop(t);
    this.map.clear(); this.freeScratch();
    if (!this.vec.destroyed) this.vec.destroy({ children: true });
    if (!this.box.destroyed) this.box.destroy({ children: true });
  }
  freeScratch() { this.scratch?.destroy(true); this.scratch = null; }
  drop(t) { this.total -= t.tw * t.th; t.sprite.destroy(); t.tex.destroy(true); }

  // Диапазон плиток, попадающих в прямоугольник с запасом pad
  range(v, pad) {
    const { px, cols, rows, x, y } = this, cl = (n, hi) => Math.max(0, Math.min(hi, n));
    return [cl(Math.floor((v.l - x - pad) / px), cols), cl(Math.floor((v.t - y - pad) / px), rows),
      cl(Math.floor((v.r - x + pad) / px), cols - 1), cl(Math.floor((v.b - y + pad) / px), rows - 1)];
  }
  // Плитки диапазона, ближайшие к центру кадра — первыми
  list([c0, r0, c1, r1], v) {
    const out = [], cx = ((v.l + v.r) / 2 - this.x) / this.px, cy = ((v.t + v.b) / 2 - this.y) / this.px;
    for (let j = r0; j <= r1; j++) for (let i = c0; i <= c1; i++) out.push([i, j, Math.hypot(i + 0.5 - cx, j + 0.5 - cy)]);
    return out.sort((a, b) => a[2] - b[2]);
  }

  // Возвращает true, если всё видимое уже готово
  update({ force = false, hidden = false } = {}) {
    const renderer = canvas.app.renderer, now = performance.now(), v = viewRect(this.root.position.x, this.root.position.y);
    if (renderer.CONTEXT_UID !== this.ctx) { // видеокарта сбросила контекст — содержимое текстур пропало
      this.ctx = renderer.CONTEXT_UID; for (const t of this.map.values()) this.drop(t); this.map.clear(); this.freeScratch(); this.pending = true;
    }
    const sig = `${Math.round(v.l * v.sc)},${Math.round(v.t * v.sc)},${v.sc.toFixed(4)},${Math.round(v.r)},${Math.round(v.b)},${hidden}`;
    if (v.sc !== this.scale) { this.scale = v.sc; this.scaleAt = now; }
    const same = sig === this.sig && !force;
    if (same && !this.pending) { if (!hidden) this.idle(v, now); return true; }
    this.sig = sig;
    if (hidden) { this.setVector(false); this.box.visible = false; this.pending = false; return true; }
    this.box.visible = !this.vector;

    const need = v.sc * (renderer.resolution || 1), end = now + (force ? FIRST_MS : FRAME_MS);
    const vis = this.range(v, 0);
    for (const t of this.map.values()) t.sprite.visible = t.i >= vis[0] && t.i <= vis[2] && t.j >= vis[1] && t.j <= vis[3];

    if (need > TIERS.at(-1) * 1.05) { // крупно: в кадре несколько кусков — рисуем вектор
      const near = this.range(v, this.reach);
      let ready = true;
      for (const [i, j] of this.list(near, v)) for (let r; (r = this.prepare(i, j)) !== true;) if (r === null || performance.now() > end) { ready = false; break; }
      this.pending = !ready;
      this.show(near);
      if (ready) { this.setVector(true); this.trim(near); }
      return ready;
    }
    this.setVector(false);
    const res = this.tier = TIERS.find(t => t >= need / 1.05) ?? TIERS.at(-1), settled = force || now - this.scaleAt > SETTLE_MS;
    let ready = true, wait = false, first = true;
    for (const [i, j] of this.list(vis, v)) {
      const t = this.map.get(`${i},${j}`);
      if (t && t.res === res) continue;
      if (t && !settled) { wait = true; continue; } // пока крутят колесо, показываем прежнюю плотность
      if ((first || performance.now() < end) && this.make(i, j, res, vis, end)) { first = false; continue; }
      first = false;
      if (t) wait = true; else ready = false;
    }
    this.pending = !ready || wait;
    if (!this.pending) this.trim(this.range(v, this.px));
    return ready;
  }

  // Печатает плитку; если вектор её самой и соседей не готов, строит его, пока не выйдет время (хотя бы один кусок за вызов)
  make(i, j, res, keep, end) {
    let wait = false;
    for (let b = Math.max(0, j - 1); b <= Math.min(this.rows - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(this.cols - 1, i + 1); a++)
      for (let r; (r = this.prepare(a, b)) !== true;) { if (r === null) { wait = true; break; } if (performance.now() > end) return false; }
    if (wait) return false;
    this.bake(i, j, res, keep);
    return true;
  }
  // В простое по одной готовим плитки сразу за краем кадра, чтобы при прокрутке их не ждать
  idle(v, now) {
    if (now - this.idleAt < IDLE_MS || this.vector) return;
    this.idleAt = now;
    const ring = this.range(v, this.px / 2);
    for (const [i, j] of this.list(ring, v)) {
      if (this.map.has(`${i},${j}`)) continue;
      if (!this.room((this.px * this.tier) ** 2, ring)) break;
      this.make(i, j, this.tier, ring, now + FRAME_MS / 2);
      const t = this.map.get(`${i},${j}`); if (t) t.sprite.visible = false;
      return;
    }
    this.freeScratch(); // печатать больше нечего
  }
  // Освобождает место под новую плитку, выбрасывая самые давние вне диапазона
  room(px, [c0, r0, c1, r1]) {
    if (this.total + px <= MAX_PX) return true;
    for (const [k, t] of this.map) {
      if (t.i >= c0 && t.i <= c1 && t.j >= r0 && t.j <= r1) continue;
      this.drop(t); this.map.delete(k);
      if (this.total + px <= MAX_PX) return true;
    }
    return false;
  }
  setVector(on) {
    if (on === this.vector) return;
    this.vector = on; this.box.visible = !on;
    if (on) this.root.addChildAt(this.vec, this.root.getChildIndex(this.box) + 1); else this.root.removeChild(this.vec);
  }

  bake(i, j, res, keep) {
    const { px } = this, renderer = canvas.app.renderer, key = `${i},${j}`;
    const x = this.x + i * px, y = this.y + j * px, w = Math.min(px, this.x + this.width - x), h = Math.min(px, this.y + this.height - y);
    const tw = Math.max(1, Math.ceil(w * res)), th = Math.max(1, Math.ceil(h * res)), sx = tw / w, sy = th / h;
    this.room(tw * th, keep);
    if (!this.scratch) this.scratch = PIXI.RenderTexture.create({ width: PASS, height: PASS, resolution: 1, multisample: PIXI.MSAA_QUALITY?.MEDIUM ?? 0, scaleMode: PIXI.SCALE_MODES.NEAREST });
    const tex = PIXI.RenderTexture.create({ width: tw, height: th, resolution: 1, scaleMode: PIXI.SCALE_MODES.LINEAR });
    this.show([i - 1, j - 1, i + 1, j + 1]);
    for (let q = 0; q < th; q += PASS) for (let p = 0; p < tw; p += PASS) {
      renderer.render(this.vec, { renderTexture: this.scratch, clear: true, blit: true, transform: new PIXI.Matrix(sx, 0, 0, sy, -x * sx - p, -y * sy - q) });
      const part = new PIXI.Texture(this.scratch.baseTexture, new PIXI.Rectangle(0, 0, Math.min(PASS, tw - p), Math.min(PASS, th - q))), copy = new PIXI.Sprite(part);
      copy.position.set(p, q);
      renderer.render(copy, { renderTexture: tex, clear: !p && !q });
      copy.destroy(); part.destroy();
    }
    renderer.renderTexture.bind(null);
    const old = this.map.get(key); if (old) { this.drop(old); this.map.delete(key); }
    const sprite = new PIXI.Sprite(tex); sprite.position.set(x, y); sprite.width = w; sprite.height = h;
    this.box.addChild(sprite); this.total += tw * th;
    this.map.set(key, { i, j, res, tw, th, tex, sprite });
  }
}
