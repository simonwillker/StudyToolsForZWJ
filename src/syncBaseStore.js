/* ============================================================
   同期の「前回そろえた値」（base）と、移行前の控えの置き場（v1.49.0〜）

   base は勉強者ごとに { 基本キー: 値の文字列 or null }。localStorage（5MB 前後）を
   圧迫しないよう IndexedDB に置く。IndexedDB が使えない端末では覚えない（null を返す）。
   そのときの合わせ方は「消さない側」（syncMerge.js の base なし）になる。

   移行前の控え（preMerge）は、この版で初めて同期する直前のこの端末の記録。1 回だけ書き、上書きしない。
   ============================================================ */

const DB_NAME = "studyToolsSync";
const STORE = "kv";

function openDb() {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch (e) {
      resolve(null);
    }
  });
}

let dbPromise = null;
function db() {
  if (!dbPromise) dbPromise = openDb();
  return dbPromise;
}

function tx(mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve) => {
        if (!d) return resolve(undefined);
        try {
          const t = d.transaction(STORE, mode);
          const req = fn(t.objectStore(STORE));
          t.oncomplete = () => resolve(req ? req.result : true);
          t.onerror = () => resolve(undefined);
          t.onabort = () => resolve(undefined);
        } catch (e) {
          resolve(undefined);
        }
      })
  );
}

/** IndexedDB を使う置き場 */
export const indexedDbBaseStore = {
  async get(key) {
    const v = await tx("readonly", (s) => s.get(key));
    return v === undefined ? null : v;
  },
  async set(key, value) {
    return (await tx("readwrite", (s) => s.put(value, key))) !== undefined;
  },
};

/** テスト用・IndexedDB の無い環境用：メモリだけの置き場 */
export function memoryBaseStore() {
  const m = new Map();
  return {
    map: m,
    async get(key) {
      return m.has(key) ? JSON.parse(JSON.stringify(m.get(key))) : null;
    },
    async set(key, value) {
      m.set(key, JSON.parse(JSON.stringify(value)));
      return true;
    },
  };
}

export const baseKeyOf = (learner) => `base::${learner}`;
export const PRE_MERGE_KEY = "preMergeV1";
