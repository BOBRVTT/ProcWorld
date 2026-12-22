// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Связь страницы с фоновым потоком (worker.js). Если поток не запустился или замолчал, всё считается на странице, как до 0.52.
import { ID } from "./core.js";
import { revive } from "./model.js";

const SILENCE = 30000; // столько миллисекунд ждём ответа, прежде чем считать поток сломанным
let worker = null, broken = false, last = 0, heard = 0, timer = null;
const calls = new Map(); // номер запроса -> { resolve, reject }

export const offloadOn = () => !broken && typeof Worker === "function";
function fail(err) {
  if (broken) return;
  broken = true; clearInterval(timer);
  console.warn(ID, "фоновый поток недоступен, карта считается на странице:", err);
  worker?.terminate(); worker = null;
  for (const c of calls.values()) c.reject(err);
  calls.clear();
}
function call(msg) {
  if (!offloadOn()) return Promise.reject(new Error("фоновый поток недоступен"));
  try {
    if (!worker) {
      worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }) => {
        heard = Date.now();
        const c = calls.get(data.id); calls.delete(data.id);
        if (data.error) c?.reject(new Error(data.error)); else c?.resolve(data.result);
      };
      worker.onerror = ev => { ev.preventDefault?.(); fail(new Error(ev.message || "worker.js не загрузился")); };
      worker.onmessageerror = () => fail(new Error("не удалось прочитать ответ потока"));
      timer = setInterval(() => { if (calls.size && Date.now() - heard > SILENCE) fail(new Error("нет ответа")); }, 5000);
    }
    if (!calls.size) heard = Date.now();
    const id = ++last;
    return new Promise((resolve, reject) => { calls.set(id, { resolve, reject }); worker.postMessage({ id, ...msg }); });
  } catch (err) { fail(err); return Promise.reject(err); }
}
export const buildRemote = async desc => revive(await call({ act: "build", desc }));
// Кусок карты: { parts: [{ pos, col, idx }] по слоям, labels }
export const paintRemote = job => call({ act: "paint", ...job });
// Та же карта под другим описанием (после создания сцены) — чтобы не строить её второй раз
export const aliasRemote = (from, to) => { if (from !== to && offloadOn()) call({ act: "alias", from, to }).catch(() => {}); };
