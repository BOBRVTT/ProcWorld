// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Модель карты по описанию из флагов сцены. Без обращения к Foundry: одинаково работает на странице и в фоновом потоке (worker.js).
import { LocalMap, buildLocal, buildDungeon } from "./local.js";
import { buildDungeon5 } from "./dungeon.js";
import { applyBuilds } from "./buildmap.js";
import { seeded } from "./rng.js";

// desc: { type: "local" | "dungeon5" | "dungeon", args, builds } — только данные, их можно переслать в поток
export function makeModel({ type, args, builds }) {
  if (type === "dungeon5") return buildDungeon5(args);
  if (type === "dungeon") return buildDungeon(seeded(args.col, args.row, args.seed + 7));
  return applyBuilds(buildLocal(args), builds); // постройки героев (0.44)
}
// При пересылке между потоками у модели остаются данные, но теряется класс
export const revive = data => Object.setPrototypeOf(data, LocalMap.prototype);
export const modelKey = desc => JSON.stringify(desc);

// Вид мостов (0.45.3) — только отрисовка, на всех картах; при смене настройки разметка мостов считается заново
export function setBridgeStyle(m, style) {
  if (m.bridgeStyle !== style) { m.bridgeStyle = style; m._bridges = m._bridgeInfo = m._bridgeCells = m._bridgeClear = m._deckAdd = m._deckDrop = m._dryBridge = null; }
  return m;
}
