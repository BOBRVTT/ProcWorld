// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Строительство (0.44): окно, разметка места на карте, оплата, доход построек и шпаргалка мастера.
// Карта постройки — buildmap.js. Всё, что меняет мир (стены, состояние, предметы), выполняет мастер: игроки шлют запрос.
import { ID, esc, report } from "./core.js";
import { readHex, mutate } from "./life.js";
import { PRESETS, CATS, RES, dims, checkPlace, applyBuilds, units, dayYield, parseRes, resText } from "./buildmap.js";

let api = null; // { modelFor, wallDoc, refresh }
const setting = k => game.settings.get(ID, k);
const sock = msg => game.socket.emit(`module.${ID}`, msg);
const keyOf = scene => `h:${scene.flags[ID].hex}`;
const ft = n => n * 5;

// ---------------------------------------------------------------- Настройки
export function registerBuildSettings(init) {
  api = init;
  game.settings.register(ID, "buildCosts", { scope: "world", config: false, type: Object, default: {} });
  game.settings.register(ID, "buildSheet", { scope: "world", config: false, type: String, default: "" });
}
// Цены и доход с учётом правок мастера
export function costOf(p) {
  const P = PRESETS[p], c = setting("buildCosts")?.[p];
  return { gold: c?.gold ?? P.cost.gold, res: c?.res ?? P.cost.res ?? {}, prod: c?.prod ?? P.prod ?? null, days: c?.days ?? P.days ?? 0 };
}
const times = (cost, n) => ({ gold: Math.round(cost.gold * n * 100) / 100, res: Object.fromEntries(Object.entries(cost.res).map(([k, v]) => [k, Math.ceil(v * n)])) });
const priceText = c => [c.gold ? `${c.gold} зм` : "", resText(c.res)].filter(Boolean).join(" или ") || "бесплатно";

// ---------------------------------------------------------------- Окно
export function openBuilder() {
  const scene = canvas.scene;
  if (scene?.flags?.[ID]?.type !== "local") return ui.notifications.warn("ProcWorld: строить можно на карте местности (гекса).");
  if (!game.user.isGM && setting("buildWho") !== "players") return ui.notifications.warn("ProcWorld: строить может только мастер.");
  const app = Object.values(ui.windows ?? {}).find(w => w.id === "procworld-build") ?? foundry.applications.instances?.get("procworld-build");
  if (app) return app.render({ force: true });
  new (builderClass())().render({ force: true });
}

let Cls = null;
function builderClass() {
  if (Cls) return Cls;
  const { ApplicationV2 } = foundry.applications.api;
  Cls = class Builder extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: "procworld-build", tag: "div", classes: ["procworld", "pw-app"], window: { title: "ProcWorld: строительство", icon: "fa-solid fa-trowel-bricks", resizable: true },
      position: { width: 640, height: 700 }
    };
    tab = "build";
    async _renderHTML() {
      const scene = canvas.scene, gm = game.user.isGM, f = scene?.flags?.[ID];
      if (f?.type !== "local") return `<div class="pw-body"><p>Откройте карту местности, чтобы строить.</p></div>`;
      const st = readHex(keyOf(scene)), here = st.builds ?? [];
      const actors = game.actors.filter(a => a.type === "character" && (gm ? a.hasPlayerOwner : a.isOwner));
      const payer = this.payer ?? game.user.character?.id ?? actors[0]?.id ?? "";
      const pay = setting("buildPay"), modes = { gold: "Золотом", res: "Ресурсами" };
      const allowed = pay === "choose" ? ["gold", "res"] : pay === "free" ? [] : [pay];
      if (gm || pay === "free") allowed.push("free");
      this.mode = allowed.includes(this.mode) ? this.mode : allowed[0];
      const tabs = [["build", "Построить"], ["here", `Постройки здесь (${here.length})`], ...(gm ? [["prices", "Цены"]] : [])]
        .map(([k, l]) => `<button type="button" data-tab="${k}" class="${this.tab === k ? "active" : ""}">${l}</button>`).join("");
      let body = "";
      if (this.tab === "build") {
        body = `<div class="form-group"><label>Кто платит</label><div class="form-fields"><select name="payer">${actors.map(a => `<option value="${a.id}" ${a.id === payer ? "selected" : ""}>${esc(a.name)}</option>`).join("") || `<option value="">— нет персонажей —</option>`}</select>
          <select name="mode">${allowed.map(k => `<option value="${k}" ${k === this.mode ? "selected" : ""}>${k === "free" ? "Бесплатно" : modes[k]}</option>`).join("")}</select></div></div>
          <p class="hint">Нажмите «Поставить», затем на карте: <strong>щелчок</strong> — поставить, <strong>R</strong> — повернуть, <strong>Esc</strong> или правая кнопка — отмена.
          У заборов, стен и дорог щелчками ставятся точки, <strong>Enter</strong> — готово, <strong>Backspace</strong> — убрать последнюю точку. Цена линий — за каждые 5 фт.</p>`
          + Object.entries(CATS).map(([cat, title]) => `<h3 class="pw-h">${title}</h3><table class="pw-build"><tbody>${Object.entries(PRESETS).filter(([, P]) => P.cat === cat).map(([p, P]) => {
            const c = costOf(p), size = P.kind === "line" ? "" : `${ft(P.w)}×${ft(P.h)} фт`;
            return `<tr><td><strong>${esc(P.name)}</strong><br><small>${size}${c.days ? ` · ${c.days} дн. работы` : ""}${c.prod ? ` · доход в сутки: ${esc(resText(c.prod, true))}` : ""}</small></td>
              <td><small>${esc(priceText(c))}</small></td><td><button type="button" data-place="${p}"><i class="fa-solid fa-hammer"></i> Поставить</button></td></tr>`;
          }).join("")}</tbody></table>`).join("");
      } else if (this.tab === "here") {
        body = here.length ? `<table class="pw-build"><tbody>${here.map(b => {
          const stock = resText(b.stock ?? {}), own = game.actors.get(b.owner)?.name ?? "—";
          return `<tr><td><strong>${esc(b.name ?? PRESETS[b.p]?.name ?? b.p)}</strong><br><small>Владелец: ${esc(own)}${PRESETS[b.p]?.prod || costOf(b.p).prod ? ` · на складе: ${esc(stock || "пусто")}` : ""}</small></td>
            <td>${stock ? `<button type="button" data-collect="${b.id}"><i class="fa-solid fa-box-open"></i> Забрать</button>` : ""}
            <button type="button" data-goto="${b.id}" title="Показать на карте"><i class="fa-solid fa-location-crosshairs"></i></button>
            ${canDemolish(b, game.user) ? `<button type="button" data-demolish="${b.id}" title="Снести${b.day === dayNow() && b.paid ? " (в тот же день — с возвратом оплаты)" : ""}"><i class="fa-solid fa-trash"></i></button>` : ""}</td></tr>`;
        }).join("")}</tbody></table>` : `<p>На этом гексе героями ещё ничего не построено.</p>`;
        body += `<div class="form-group"><label>Забирает</label><div class="form-fields"><select name="payer">${actors.map(a => `<option value="${a.id}" ${a.id === payer ? "selected" : ""}>${esc(a.name)}</option>`).join("")}</select></div></div>
          <p class="hint">Постройки с доходом (лесопилка, ферма, огород, каменоломня, рудник, охотничья и рыбацкая хижины) раз в сутки кладут доход в свой сундук на карте — откройте его и заберите ресурсы. Свою постройку можно снести (корзина); снесённая в тот же день — с возвратом оплаты.</p>`;
        if (gm) body += `<footer class="pw-footer"><button type="button" data-act="day"><i class="fa-solid fa-sun"></i> Прошли сутки (все постройки)</button><button type="button" data-act="sheet"><i class="fa-solid fa-book"></i> Шпаргалка в журнал</button></footer>`;
      } else {
        body = `<p class="hint">Цены и доход для шпаргалки и оплаты. Ресурсы через запятую: <code>брёвна 20, доски 10, камень 5</code>; доход — диапазоном: <code>брёвна 2-3</code>. Ресурсы: ${Object.values(RES).map(r => esc(r.name)).join(", ")}.</p>
          <table class="pw-build"><thead><tr><th>Постройка</th><th>Золото</th><th>Ресурсы</th><th>Доход в сутки</th></tr></thead><tbody>${Object.entries(PRESETS).map(([p, P]) => {
            const c = costOf(p);
            return `<tr><td>${esc(P.name)}</td><td><input type="number" min="0" step="0.1" name="g.${p}" value="${c.gold}" style="width:70px"></td>
              <td><input type="text" name="r.${p}" value="${esc(resText(c.res))}"></td><td><input type="text" name="d.${p}" value="${esc(resText(c.prod ?? {}, true))}"></td></tr>`;
          }).join("")}</tbody></table>
          <footer class="pw-footer"><button type="button" data-act="resetPrices"><i class="fa-solid fa-rotate-left"></i> Цены по умолчанию</button><button type="button" data-act="savePrices"><i class="fa-solid fa-floppy-disk"></i> Сохранить цены</button></footer>`;
      }
      return `<nav class="pw-tabs">${tabs}</nav><div class="pw-body">${body}</div>`;
    }
    _replaceHTML(result, content) {
      // перерисовка (доход построек, обновление мира) не должна сбрасывать прокрутку списка
      const old = content.querySelector(".pw-body"), keep = old && this._scrollTab === this.tab ? old.scrollTop : 0;
      content.innerHTML = result;
      this._scrollTab = this.tab;
      const body = content.querySelector(".pw-body");
      if (body && keep) body.scrollTop = keep;
      const val = n => content.querySelector(`[name="${n}"]`)?.value;
      content.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => { this.tab = b.dataset.tab; this.render(); }));
      content.querySelector("[name=payer]")?.addEventListener("change", ev => { this.payer = ev.target.value; });
      content.querySelector("[name=mode]")?.addEventListener("change", ev => { this.mode = ev.target.value; });
      content.querySelectorAll("[data-place]").forEach(b => b.addEventListener("click", () => {
        this.payer = val("payer") ?? this.payer; this.mode = val("mode") ?? this.mode;
        this.minimize?.();
        new Placer(b.dataset.place, data => request({ op: "place", b: data, payer: this.payer, mode: this.mode }), () => this.maximize?.()).start();
      }));
      content.querySelectorAll("[data-collect]").forEach(b => b.addEventListener("click", () => request({ op: "collect", id: b.dataset.collect, payer: val("payer") })));
      content.querySelectorAll("[data-demolish]").forEach(b => b.addEventListener("click", async () => {
        const r = (readHex(keyOf(canvas.scene)).builds ?? []).find(x => x.id === b.dataset.demolish), back = r?.paid && r.day === dayNow();
        const ok = await foundry.applications.api.DialogV2.confirm({ window: { title: "Снести постройку?" }, content: `<p>Постройка и её склад исчезнут с карты насовсем.${back ? " Её поставили сегодня, поэтому оплата вернётся тому, кто платил." : ""}</p>`, rejectClose: false });
        if (ok) request({ op: "demolish", id: b.dataset.demolish });
      }));
      content.querySelectorAll("[data-goto]").forEach(b => b.addEventListener("click", () => {
        const r = (readHex(keyOf(canvas.scene)).builds ?? []).find(x => x.id === b.dataset.goto); if (!r) return;
        const s = canvas.scene.grid.size, [x, y] = r.pts?.[0] ?? [r.x, r.y];
        canvas.animatePan({ x: x * s, y: y * s, scale: 0.6 });
      }));
      content.querySelector("[data-act=day]")?.addEventListener("click", () => passDay().then(() => this.render()));
      content.querySelector("[data-act=sheet]")?.addEventListener("click", () => cheatSheet());
      content.querySelector("[data-act=savePrices]")?.addEventListener("click", async () => {
        const out = {};
        for (const p of Object.keys(PRESETS)) {
          const gold = Number(val(`g.${p}`)) || 0, res = parseRes(val(`r.${p}`)), prod = parseRes(val(`d.${p}`), true);
          out[p] = { gold, res, prod: Object.keys(prod).length ? prod : null };
        }
        await game.settings.set(ID, "buildCosts", out);
        ui.notifications.info("ProcWorld: цены построек сохранены.");
        this.render();
      });
      content.querySelector("[data-act=resetPrices]")?.addEventListener("click", async () => { await game.settings.set(ID, "buildCosts", {}); this.render(); });
    }
  };
  return Cls;
}
const refreshWindow = () => { const app = foundry.applications.instances?.get("procworld-build"); if (app?.rendered) app.render(); };

// ---------------------------------------------------------------- Разметка на карте
class Placer {
  constructor(p, done, after) { this.p = p; this.P = PRESETS[p]; this.face = "S"; this.pts = []; this.done = done; this.after = after; }
  start() {
    const scene = canvas.scene; this.scene = scene; this.size = scene.grid.size; this.model = api.modelFor(scene);
    this.g = new PIXI.Graphics(); (canvas.interface ?? canvas.stage).addChild(this.g);
    this.view = canvas.app.canvas ?? canvas.app.view;
    this.onDown = ev => this.down(ev); this.onKey = ev => this.key(ev); this.onCtx = ev => ev.preventDefault();
    this.view.addEventListener("pointerdown", this.onDown, true); this.view.addEventListener("contextmenu", this.onCtx, true);
    window.addEventListener("keydown", this.onKey, true);
    this.tick = () => this.draw(); canvas.app.ticker.add(this.tick);
    ui.notifications.info(this.P.kind === "line" ? `${this.P.name}: щелчками отметьте точки, Enter — готово, Esc — отмена.` : `${this.P.name}: щелчок — поставить, R — повернуть, Esc — отмена.`);
  }
  stop() {
    canvas.app.ticker.remove(this.tick); this.g.destroy();
    this.view.removeEventListener("pointerdown", this.onDown, true); this.view.removeEventListener("contextmenu", this.onCtx, true);
    window.removeEventListener("keydown", this.onKey, true);
    this.after?.();
  }
  cell() { const p = canvas.mousePosition; return [Math.floor(p.x / this.size), Math.floor(p.y / this.size)]; }
  current() {
    const [cx, cy] = this.cell();
    if (this.P.kind === "line") return { p: this.p, pts: [...this.pts, [cx, cy]] };
    const [w, h] = dims(this.p, this.face);
    return { p: this.p, face: this.face, x: cx - (w >> 1), y: cy - (h >> 1) };
  }
  draw() {
    const b = this.current(), why = checkPlace(this.model, b), s = this.size, g = this.g, c = why ? 0xd04040 : 0x40c060;
    const v8 = "rect" in PIXI.Graphics.prototype;
    g.clear();
    if (this.P.kind === "line") {
      const pts = b.pts.flatMap(([x, y]) => [(x + 0.5) * s, (y + 0.5) * s]);
      if (v8) { g.poly(pts, false).stroke({ width: 6, color: c, alpha: 0.85 }); for (let i = 0; i < pts.length; i += 2) g.circle(pts[i], pts[i + 1], 6).fill({ color: c }); }
      else { g.lineStyle(6, c, 0.85); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); g.lineStyle(0); g.beginFill(c); for (let i = 0; i < pts.length; i += 2) g.drawCircle(pts[i], pts[i + 1], 6); g.endFill(); }
    } else {
      const [w, h] = dims(this.p, this.face), round = false;
      if (v8) { (round ? g.circle((b.x + w / 2) * s, (b.y + h / 2) * s, w / 2 * s) : g.rect(b.x * s, b.y * s, w * s, h * s)).fill({ color: c, alpha: 0.3 }).stroke({ width: 4, color: c }); }
      else { g.lineStyle(4, c, 1); g.beginFill(c, 0.3); round ? g.drawCircle((b.x + w / 2) * s, (b.y + h / 2) * s, w / 2 * s) : g.drawRect(b.x * s, b.y * s, w * s, h * s); g.endFill(); }
      if (this.P.kind === "bld") { // где дверь
        const d = { S: [b.x + w / 2, b.y + h], N: [b.x + w / 2, b.y], E: [b.x + w, b.y + h / 2], W: [b.x, b.y + h / 2] }[this.face];
        if (v8) g.circle(d[0] * s, d[1] * s, s * 0.6).fill({ color: 0xffd65c }); else { g.beginFill(0xffd65c); g.drawCircle(d[0] * s, d[1] * s, s * 0.6); g.endFill(); }
      }
    }
    this.why = why;
  }
  down(ev) {
    if (ev.button === 2) { ev.stopPropagation(); ev.preventDefault(); this.stop(); return; }
    if (ev.button !== 0) return;
    ev.stopPropagation(); ev.preventDefault();
    if (this.P.kind === "line") { const c = this.cell(), last = this.pts.at(-1); if (last && last[0] === c[0] && last[1] === c[1]) return this.finish(); this.pts.push(c); return; }
    this.finish();
  }
  key(ev) {
    const k = ev.key;
    if (!["Escape", "Enter", "Backspace", "r", "R", "к", "К"].includes(k)) return;
    ev.stopPropagation(); ev.preventDefault();
    if (k === "Escape") return this.stop();
    if (k === "Enter" && this.P.kind === "line") return this.finish(true);
    if (k === "Backspace") { this.pts.pop(); return; }
    if (/^[rRкК]$/.test(k) && this.P.kind !== "line" && this.P.rot !== false) this.face = { S: "W", W: "N", N: "E", E: "S" }[this.face];
  }
  finish(enter = false) {
    const b = enter ? { p: this.p, pts: this.pts } : this.current();
    const why = checkPlace(this.model, b);
    if (why) return ui.notifications.warn(`ProcWorld: здесь нельзя — ${why}.`);
    this.stop();
    this.done(b);
  }
}

// ---------------------------------------------------------------- Запросы (выполняет мастер)
function request(msg) {
  const scene = canvas.scene;
  const full = { act: "build", ...msg, sceneId: scene.id, userId: game.user.id };
  if (game.user.isGM) return handle(full);
  if (!game.users.activeGM) return ui.notifications.warn("ProcWorld: нужен мастер в игре.");
  sock(full);
}

export function buildSocket(msg) {
  if (msg.act !== "build") return false;
  if (msg.op === "refresh") { setTimeout(() => { api.refresh(msg.sceneId); refreshWindow(); }, 300); return true; }
  if (game.users.activeGM?.isSelf) handle(msg);
  return true;
}

const tell = (userId, text, warn = false) => { if (userId === game.user.id) ui.notifications[warn ? "warn" : "info"](text); else sock({ act: "say", userId, text, level: warn ? "warn" : "info" }); };

async function handle(msg) {
  try {
    const scene = game.scenes.get(msg.sceneId), user = game.users.get(msg.userId);
    if (scene?.flags?.[ID]?.type !== "local" || !user) return;
    if (!user.isGM && setting("buildWho") !== "players") return tell(msg.userId, "ProcWorld: строить может только мастер.", true);
    const key = keyOf(scene), actor = msg.payer ? game.actors.get(msg.payer) : null;
    if (actor && !user.isGM && !actor.testUserPermission(user, "OWNER")) return tell(msg.userId, "ProcWorld: это не ваш персонаж.", true);
    if (msg.op === "place") return await place(scene, key, user, actor, msg);
    if (msg.op === "collect") return await collect(scene, key, user, actor, msg.id);
    if (msg.op === "demolish") { // мастер — любую; игрок — свою (поставил сам или владеет персонажем-владельцем)
      const rec = (readHex(key).builds ?? []).find(x => x.id === msg.id);
      if (!rec || !canDemolish(rec, user)) return tell(msg.userId, "ProcWorld: снести можно только свою постройку.", true);
      return await demolish(scene, key, msg.id, rec);
    }
  } catch (err) { report("Строительство", err); tell(msg.userId, `ProcWorld: не получилось (${err.message}).`, true); }
}

async function place(scene, key, user, actor, { b, mode, userId }) {
  const P = PRESETS[b.p]; if (!P) return;
  const m = api.modelFor(scene), why = checkPlace(m, b);
  if (why) return tell(userId, `ProcWorld: здесь нельзя — ${why}.`, true);
  const pay = setting("buildPay");
  if (!user.isGM) mode = pay === "free" ? "free" : pay !== "choose" ? pay : mode === "res" ? "res" : "gold"; // игрок платит так, как велит настройка
  else if (!["gold", "res", "free"].includes(mode)) mode = "free";
  const cost = times(costOf(b.p), units(b));
  let paid = "бесплатно";
  if (mode !== "free") {
    if (!actor) return tell(userId, "ProcWorld: выберите, кто платит.", true);
    const lack = mode === "res" ? await payRes(actor, cost.res) : await payGold(actor, cost.gold);
    if (lack) return tell(userId, `ProcWorld: ${actor.name} не хватает: ${lack}.`, true);
    paid = mode === "res" ? resText(cost.res) || "ничего" : `${cost.gold} зм`;
  }
  const rec = { id: foundry.utils.randomID(), v: 2, p: b.p, name: P.name, owner: actor?.id ?? null, by: user.id, day: dayNow(), stock: {},
    ...(mode !== "free" && actor ? { paid: { mode, actor: actor.id, gold: mode === "gold" ? cost.gold : 0, res: mode === "res" ? cost.res : null } } : {}),
    ...(P.kind === "line" ? { pts: b.pts.map(([x, y]) => [x | 0, y | 0]) } : { x: b.x | 0, y: b.y | 0, face: b.face ?? "S" }) };
  await mutate(key, st => { (st.builds ??= []).push(rec); });
  // стены новой постройки — сразу на сцену (остальное нарисует обновлённая карта)
  const w0 = m.walls.length; applyBuilds(m, [rec]);
  const docs = m.walls.slice(w0).map(w => api.wallDoc(w, scene.grid.size));
  if (docs.length) await scene.createEmbeddedDocuments("Wall", docs);
  if (costOf(b.p).prod) await placeChests(scene);
  refreshAll(scene.id);
  await ChatMessage.create({ speaker: { alias: "ProcWorld" }, content: `<p><strong>Построено:</strong> ${esc(P.name)}${actor ? ` — ${esc(actor.name)}` : ""}.<br>Оплата: ${esc(paid)}.</p>` });
}

function canDemolish(b, user) {
  if (user.isGM) return true;
  if (setting("buildWho") !== "players") return false;
  return b.by === user.id || !!game.actors.get(b.owner)?.testUserPermission(user, "OWNER");
}
async function demolish(scene, key, id, rec) {
  await mutate(key, st => { st.builds = (st.builds ?? []).filter(b => b.id !== id); });
  let back = "";
  const payer = rec?.paid && rec.day === dayNow() ? game.actors.get(rec.paid.actor ?? rec.owner) : null; // ошибка исправлена в тот же день — оплата возвращается
  if (payer) {
    if (rec.paid.mode === "gold" && rec.paid.gold > 0) { await addGold(payer, rec.paid.gold); back = `${rec.paid.gold} зм`; }
    else if (rec.paid.mode === "res" && rec.paid.res) { await giveRes(payer, rec.paid.res); back = resText(rec.paid.res); }
  }
  if (rec) await ChatMessage.create({ speaker: { alias: "ProcWorld" }, content: `<p><strong>Снесено:</strong> ${esc(rec.name ?? PRESETS[rec.p]?.name ?? rec.p)}.${back ? `<br>Возвращено ${esc(payer.name)}: ${esc(back)}.` : ""}</p>` });
  const chestTok = scene.tokens.filter(t => t.getFlag(ID, "buildChest") === id).map(t => t.id);
  if (chestTok.length) await scene.deleteEmbeddedDocuments("Token", chestTok);
  const ids = scene.walls.filter(w => w.getFlag(ID, "build") === id).map(w => w.id);
  if (ids.length) await scene.deleteEmbeddedDocuments("Wall", ids);
  refreshAll(scene.id);
}

function refreshAll(sceneId) { sock({ act: "build", op: "refresh", sceneId }); setTimeout(() => { api.refresh(sceneId); refreshWindow(); }, 300); }

// ---------------------------------------------------------------- Оплата и склад
async function payGold(actor, gold) {
  const c = actor.system?.currency; if (!c) return "кошелька";
  const rate = { pp: 1000, gp: 100, ep: 50, sp: 10, cp: 1 };
  let total = Object.entries(rate).reduce((s, [k, r]) => s + (Number(c[k]) || 0) * r, 0);
  const need = Math.round(gold * 100);
  if (total < need) return `${Math.ceil((need - total) / 100)} зм`;
  let rest = total - need; const out = {};
  out.pp = Math.min(Number(c.pp) || 0, Math.floor(rest / 1000)); rest -= out.pp * 1000;
  out.gp = Math.floor(rest / 100); rest -= out.gp * 100; out.ep = 0; out.sp = Math.floor(rest / 10); out.cp = rest - out.sp * 10;
  await actor.update({ "system.currency": out });
  return "";
}
const resItems = (actor, k) => actor.items.filter(i => i.flags?.[ID]?.res === k || RES[k].words.some(w => i.name.toLowerCase().includes(w)));
const qty = i => Number(i.system?.quantity ?? 1) || 0;
async function payRes(actor, res) {
  const lack = Object.entries(res).filter(([k, n]) => resItems(actor, k).reduce((s, i) => s + qty(i), 0) < n).map(([k, n]) => `${RES[k].name} (${n - resItems(actor, k).reduce((s, i) => s + qty(i), 0)})`);
  if (lack.length) return lack.join(", ");
  const upd = [], del = [];
  for (const [k, n] of Object.entries(res)) {
    let left = n;
    for (const i of resItems(actor, k)) { if (left <= 0) break; const q = qty(i), take = Math.min(q, left); left -= take; if (q - take <= 0) del.push(i.id); else upd.push({ _id: i.id, "system.quantity": q - take }); }
  }
  if (upd.length) await actor.updateEmbeddedDocuments("Item", upd);
  if (del.length) await actor.deleteEmbeddedDocuments("Item", del);
  return "";
}
async function addGold(actor, gold) {
  const c = actor.system?.currency; if (!c) return;
  const gp = Math.floor(gold), sp = Math.round((gold - gp) * 10);
  await actor.update({ "system.currency.gp": (Number(c.gp) || 0) + gp, "system.currency.sp": (Number(c.sp) || 0) + sp });
}
async function giveRes(actor, stock) {
  const upd = [], add = [];
  for (const [k, n] of Object.entries(stock)) {
    if (!n || !RES[k]) continue;
    const have = actor.items.find(i => i.flags?.[ID]?.res === k);
    if (have) upd.push({ _id: have.id, "system.quantity": qty(have) + n });
    else add.push({ name: RES[k].name, type: "loot", img: "icons/svg/item-bag.svg", system: { quantity: n, price: { value: RES[k].price, denomination: "gp" } }, flags: { [ID]: { res: k } } });
  }
  if (upd.length) await actor.updateEmbeddedDocuments("Item", upd);
  if (add.length) await actor.createEmbeddedDocuments("Item", add);
}
async function collect(scene, key, user, actor, id) {
  if (!actor) return tell(user.id, "ProcWorld: выберите персонажа, который забирает.", true);
  const b = (readHex(key).builds ?? []).find(x => x.id === id);
  if (!b || !Object.keys(b.stock ?? {}).length) return;
  const stock = { ...b.stock };
  await mutate(key, st => { const r = (st.builds ?? []).find(x => x.id === id); if (r) r.stock = {}; });
  await giveRes(actor, stock);
  refreshWindow(); sock({ act: "build", op: "refresh", sceneId: scene.id });
  await ChatMessage.create({ speaker: { alias: "ProcWorld" }, content: `<p>${esc(actor.name)} забирает со склада «${esc(b.name)}»: ${esc(resText(stock))}.</p>` });
}

// ---------------------------------------------------------------- Сутки и доход
const dayNow = () => setting("buildClock") === "time" ? Math.floor((game.time?.worldTime ?? 0) / 86400) : 0;
function addYield(b, days, startDay) {
  const prod = costOf(b.p).prod; if (!prod) return false;
  b.stock ??= {};
  for (let d = 0; d < days; d++) for (const [k, n] of Object.entries(dayYield(b, startDay + d, prod))) b.stock[k] = Math.min((b.stock[k] ?? 0) + n, 999);
  return true;
}
// По часам мира: сколько суток прошло с прошлого раза (не больше 60 за раз)
export async function worldTimeTick() {
  if (!game.users.activeGM?.isSelf || setting("buildClock") !== "time") return;
  const now = dayNow(), all = setting("state") ?? {};
  let changed = false;
  for (const [key, st] of Object.entries(all)) {
    if (!st?.builds?.some(b => costOf(b.p).prod && (b.day ?? now) < now)) continue;
    changed = true;
    await mutate(key, s => { for (const b of s.builds ?? []) { const from = b.day ?? now; if (from < now) { addYield(b, Math.min(60, now - from), from + 1); b.day = now; } } });
  }
  if (changed) { await flushChests(); refreshWindow(); } // окно перерисовываем, только если сутки действительно сменились
}

// ---------------------------------------------------------------- Сундук постройки (0.46)
// У каждой постройки с доходом — сундук на карте (актор «Сундук: <постройка>»). Доход за сутки сам ложится в него,
// герои забирают ресурсы прямо из сундука, как из любого контейнера. Владельцы персонажа-хозяина — владельцы сундука.
const CHEST_IMG = `modules/${ID}/assets/containers/chest.png`;
async function chestActor(b) {
  let a = game.actors.find(x => x.getFlag(ID, "buildChest") === b.id);
  if (a) return a;
  const owner = game.actors.get(b.owner), own = { default: 0 };
  if (owner) for (const [u, lvl] of Object.entries(owner.ownership ?? {})) if (u !== "default" && lvl >= 3) own[u] = 3;
  if (b.by && !own[b.by]) own[b.by] = 3;
  const dir = game.folders.find(f => f.type === "Actor" && f.getFlag(ID, "buildChests")) ?? await Folder.create({ name: "Сундуки построек", type: "Actor", flags: { [ID]: { buildChests: true } } });
  return Actor.create({ name: `Сундук: ${b.name ?? PRESETS[b.p]?.name ?? b.p}`, type: "npc", img: CHEST_IMG, folder: dir.id, ownership: own,
    system: { attributes: { hp: { value: 10, max: 10 } } },
    prototypeToken: { actorLink: true, disposition: 0, width: 1, height: 1, texture: { src: CHEST_IMG } }, flags: { [ID]: { buildChest: b.id } } });
}
// Склад всех построек с доходом — в их сундуки (только мастер)
export async function flushChests() {
  if (!game.users.activeGM?.isSelf) return;
  const all = setting("state") ?? {};
  for (const [key, st] of Object.entries(all)) {
    const full = (st?.builds ?? []).filter(b => costOf(b.p).prod && Object.values(b.stock ?? {}).some(n => n > 0));
    if (!full.length) continue;
    for (const b of full) { try { await giveRes(await chestActor(b), b.stock); } catch (err) { report("Сундук постройки", err); } }
    await mutate(key, s => { for (const b of s.builds ?? []) if (full.some(f => f.id === b.id)) b.stock = {}; });
    const scene = game.scenes.find(sc => sc.flags?.[ID]?.type === "local" && keyOf(sc) === key);
    if (scene) await placeChests(scene);
  }
}
// Токены сундуков на сцене гекса: у каждой постройки с доходом, в её углу внутри
export async function placeChests(scene) {
  if (!game.users.activeGM?.isSelf || scene?.flags?.[ID]?.type !== "local") return;
  const key = keyOf(scene), size = scene.grid.size, list = (readHex(key).builds ?? []).filter(b => costOf(b.p).prod && b.x !== undefined), add = [];
  for (const b of list) {
    const a = await chestActor(b);
    if (scene.tokens.some(t => t.actorId === a.id)) continue;
    const [w] = dims(b.p, b.face ?? "S"), td = await a.getTokenDocument({ x: (b.x + 1) * size, y: (b.y + 1) * size, level: scene.firstLevel?.id, flags: { [ID]: { buildChest: b.id, villager: false, container: "chest" } } });
    add.push(td.toObject());
  }
  if (add.length) await scene.createEmbeddedDocuments("Token", add);
}
async function passDay() {
  const all = setting("state") ?? {}; let n = 0;
  for (const [key, st] of Object.entries(all)) {
    if (!st?.builds?.some(b => costOf(b.p).prod)) continue;
    await mutate(key, s => { for (const b of s.builds ?? []) { b.manual = (b.manual ?? 0) + 1; if (addYield(b, 1, 100000 + b.manual)) n++; } });
  }
  await flushChests();
  ui.notifications.info(`ProcWorld: прошли сутки — доход получили построек: ${n}. Ресурсы лежат в сундуках построек.`);
}

// ---------------------------------------------------------------- Шпаргалка мастера
export async function cheatSheet() {
  const rows = Object.entries(CATS).map(([cat, title]) => `<h2>${title}</h2><table><thead><tr><th>Постройка</th><th>Размер</th><th>Золото</th><th>Или ресурсами</th><th>Срок</th><th>Доход в сутки</th></tr></thead><tbody>${
    Object.entries(PRESETS).filter(([, P]) => P.cat === cat).map(([p, P]) => { const c = costOf(p); return `<tr><td>${esc(P.name)}</td><td>${P.kind === "line" ? "5 фт" : `${ft(P.w)}×${ft(P.h)} фт`}</td><td>${c.gold} зм</td><td>${esc(resText(c.res)) || "—"}</td><td>${c.days ? `${c.days} дн.` : "часы"}</td><td>${c.prod ? esc(resText(c.prod, true)) : "—"}</td></tr>`; }).join("")
  }</tbody></table>`).join("");
  const res = `<h2>Ресурсы (примерная цена)</h2><table><tbody>${Object.values(RES).map(r => `<tr><td>${esc(r.name)}</td><td>${r.price} зм за штуку</td></tr>`).join("")}</tbody></table>`;
  const notes = `<h2>Как пользоваться</h2><ul>
    <li>Кнопка «Строительство» (молоток) на карте местности. Выберите постройку, наведите на место и щёлкните. R — повернуть дверь, Esc — отмена.</li>
    <li>Оплата золотом или ресурсами списывается у выбранного героя. Ресурсы — предметы с названием «Бревно», «Доска», «Камень», «Железо», «Ткань», «Сухой паёк», «Шкура».</li>
    <li>Сроки — сколько дней работы для артели из 4–6 работников; модуль ставит постройку сразу, а ждать ли срок — решает мастер.</li>
    <li>Доход копится на складе постройки раз в игровые сутки (или по кнопке «Прошли сутки»). Забрать — вкладка «Постройки здесь».</li>
    <li>Цены ориентированы на Руководство мастера (форпост, башня, крепость) и цены товаров из Книги игрока. Меняются во вкладке «Цены».</li></ul>`;
  const html = `<p>Приблизительные цены построек ProcWorld.</p>${rows}${res}${notes}`;
  let j = game.journal.get(setting("buildSheet"));
  if (j) { const page = j.pages.contents[0]; if (page) await page.update({ "text.content": html }); else await j.createEmbeddedDocuments("JournalEntryPage", [{ name: "Цены", type: "text", text: { content: html } }]); }
  else { j = await JournalEntry.create({ name: "ProcWorld: строительство — шпаргалка", pages: [{ name: "Цены", type: "text", text: { content: html } }] }); await game.settings.set(ID, "buildSheet", j.id); }
  j.sheet.render(true);
}

// 0.45.1: крепости, построенные героями раньше, были круглыми — заменяем их стены на стены новой квадратной крепости (один раз)
export async function migrateFortresses(scene) {
  if (!game.users.activeGM?.isSelf || scene?.flags?.[ID]?.type !== "local") return;
  const key = keyOf(scene), old = (readHex(key).builds ?? []).filter(b => b.p === "fortress" && !(b.v >= 2) && !b.sq);
  if (!old.length) return;
  await mutate(key, st => { for (const b of st.builds ?? []) if (old.some(o => o.id === b.id)) b.sq = true; });
  api.refresh(scene.id);
  const m = api.modelFor(scene), ids = new Set(old.map(b => b.id));
  const del = scene.walls.filter(w => ids.has(w.getFlag(ID, "build"))).map(w => w.id);
  if (del.length) await scene.deleteEmbeddedDocuments("Wall", del);
  const docs = m.walls.filter(w => ids.has(w.build)).map(w => api.wallDoc(w, scene.grid.size));
  if (docs.length) await scene.createEmbeddedDocuments("Wall", docs);
  sock({ act: "build", op: "refresh", sceneId: scene.id });
}
