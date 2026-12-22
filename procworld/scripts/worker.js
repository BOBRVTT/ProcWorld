// ProcWorld © 2026 BOBRVTT. Все права защищены / All rights reserved. См. LICENSE.
// Фоновый поток (0.52): строит модель карты и готовит её рисунок, пока страница игры продолжает работать.
// Такой поток свой у каждого игрока и у мастера. Связь — через offload.js.
import { makeModel, modelKey, setBridgeStyle } from "./model.js";
import { meshOps } from "./tris.js";
import { paintChunk } from "./art.js";

const KEEP = 3; // сколько карт помним
const models = new Map();
function put(key, m) {
  models.delete(key); models.set(key, m);
  while (models.size > KEEP) models.delete(models.keys().next().value);
  return m;
}
const get = (key, desc) => put(key, models.get(key) ?? makeModel(desc));

const acts = {
  build({ desc }) { // пересылается копия, снятая до рисования: в модели ещё нет вспомогательных данных художника
    return [put(modelKey(desc), makeModel(desc)), []];
  },
  alias({ from, to }) { const m = models.get(from); if (m) put(to, m); return [null, []]; },
  paint({ key, desc, look, rect }) {
    const m = setBridgeStyle(get(key, desc), look.bridges);
    m.roofLabels = look.roofLabels;
    const { layers, labels } = paintChunk(m, rect), parts = layers.map(meshOps);
    return [{ parts, labels }, parts.flatMap(p => [p.pos.buffer, p.col.buffer, p.idx.buffer])];
  }
};
self.onmessage = ({ data }) => {
  try { const [result, move] = acts[data.act](data); self.postMessage({ id: data.id, result }, move); }
  catch (err) { self.postMessage({ id: data.id, error: err?.stack ?? String(err) }); }
};
