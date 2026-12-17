// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Общие вещи модуля: идентификатор, централизованная обработка ошибок и журнал ошибок для панели мастера.
// Без обращения к Foundry при импорте: файл можно подключать и в тестах Node.
export const ID = "procworld";

const LOG_MAX = 60;
const log = [];                 // последние ошибки: { t, component, message, stack }
const listeners = new Set();    // окна, которые показывают журнал (панель NPC)
let lastToast = new Map();      // компонент -> время последнего всплывающего сообщения (чтобы не засыпать мастера)

const hasUI = () => typeof ui !== "undefined" && ui?.notifications;

// Записать ошибку: подробности в консоль, понятное сообщение мастеру (не чаще раза в 20 с для одного компонента)
export function report(component, err, { quiet = false, hint = "" } = {}) {
  const message = err?.message ?? String(err);
  console.error(`${ID} [${component}]`, err);
  log.push({ t: Date.now(), component, message, stack: err?.stack ?? "" });
  if (log.length > LOG_MAX) log.splice(0, log.length - LOG_MAX);
  for (const fn of listeners) { try { fn(); } catch (e) { /* окно закрыто */ } }
  if (quiet || !hasUI()) return;
  const now = Date.now();
  if (now - (lastToast.get(component) ?? 0) < 20000) return;
  lastToast.set(component, now);
  try { if (game.user?.isGM) ui.notifications.error(`ProcWorld (${component}): ${message}${hint ? `. ${hint}` : ""}`); } catch (e) { /* интерфейс ещё не готов */ }
}

// Выполнить функцию так, чтобы её сбой не уронил остальной модуль
export function safe(component, fn, fallback = undefined) {
  try {
    const r = fn();
    if (r && typeof r.then === "function") return r.catch(err => { report(component, err); return fallback; });
    return r;
  } catch (err) { report(component, err); return fallback; }
}
// Обёртка для обработчиков хуков и таймеров
export const guard = (component, fn) => (...args) => safe(component, () => fn(...args));

export const errors = () => log.slice().reverse();
export const clearErrors = () => { log.length = 0; for (const fn of listeners) { try { fn(); } catch (e) { /* */ } } };
export const onErrors = fn => { listeners.add(fn); return () => listeners.delete(fn); };

// Чтение настройки без падения (если её ещё не зарегистрировали или она удалена)
export function setting(key, fallback) {
  try { const v = game.settings.get(ID, key); return v === undefined ? fallback : v; } catch (e) { return fallback; }
}

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Шёпот мастерам
export function whisperGM(content, extra = {}) {
  const gms = game.users.filter(u => u.isGM).map(u => u.id);
  return ChatMessage.create({ content, speaker: { alias: "ProcWorld" }, whisper: gms, ...extra });
}
