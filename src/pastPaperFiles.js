/* ============================================================
   過去問の PDF・音声をこの端末だけに保存する（v1.55.0〜）

   勉強者が英検の公式サイトなどから自分で入手したファイルを、ブラウザの IndexedDB に置く。
   ・サーバーにも GitHub にも送らない（同期しない・バックアップにも入らない）。端末ごとに追加する
   ・オフラインでも開ける
   ・1 件 = { id, level, round, kind（question / answer / listening / other）, name, type, size, addedAt, blob }
   ============================================================ */

const DB_NAME = "studyToolsPastPapers";
const STORE = "files";

export const KINDS = [
  // v1.56.0〜：PDF のほか、写真・スキャンの画像（JPG・PNG など）も。複数ページの写真は何枚でも
  { id: "question", label: "問題", icon: "📄", accept: "application/pdf,.pdf,image/*", multiple: true },
  { id: "answer", label: "解答", icon: "✅", accept: "application/pdf,.pdf,image/*", multiple: true },
  { id: "listening", label: "リスニング音声", icon: "🎧", accept: "audio/*,.mp3,.m4a,.wav,.aac", multiple: true },
];

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("この端末ではファイルを保存できません（IndexedDB が使えません）"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("保存領域を開けませんでした"));
  });
}

let dbp = null;
function db() {
  if (!dbp) dbp = openDb().catch((e) => {
    dbp = null;
    throw e;
  });
  return dbp;
}

function run(mode, fn) {
  return db().then(
    (d) =>
      new Promise((resolve, reject) => {
        const t = d.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => resolve(req ? req.result : undefined);
        t.onerror = () => reject(t.error || new Error("保存できませんでした"));
        t.onabort = () => reject(t.error || new Error("保存できませんでした（容量が足りないかもしれません）"));
      })
  );
}

function newId() {
  return `pp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 画像のファイルか */
export function isImage(f) {
  return /^image\//.test(f.type || "") || /\.(jpe?g|png|gif|webp|heic|heif)$/i.test(f.name || "");
}

/** ファイルを足す。multiple でない種類は、前のファイルを置きかえる */
export async function addFiles(level, round, kind, files) {
  const list = [...files];
  if (!list.length) return [];
  const def = KINDS.find((k) => k.id === kind);
  if (def && !def.multiple) {
    const old = await listFiles(level, round);
    await Promise.all(old.filter((f) => f.kind === kind).map((f) => deleteFile(f.id)));
  }
  const now = new Date().toISOString();
  const recs = (def && !def.multiple ? list.slice(0, 1) : list).map((f) => ({
    id: newId(),
    level,
    round,
    kind,
    name: f.name || "file",
    type: f.type || "",
    size: f.size || 0,
    addedAt: now,
    blob: f,
  }));
  await run("readwrite", (s) => {
    recs.forEach((r) => s.put(r));
    return null;
  });
  return recs;
}

/** その級・その回のファイル（音声は名前順） */
export async function listFiles(level, round) {
  const all = (await run("readonly", (s) => s.getAll())) || [];
  return all
    .filter((f) => f.level === level && (round == null || f.round === round))
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, "ja", { numeric: true }) : a.kind.localeCompare(b.kind)));
}

export function deleteFile(id) {
  return run("readwrite", (s) => s.delete(id));
}

/** その級のファイルの件数を回ごとに { round: { question, answer, listening } } */
export async function countByRound(level) {
  const out = {};
  (await listFiles(level, null)).forEach((f) => {
    const c = out[f.round] || (out[f.round] = { question: 0, answer: 0, listening: 0, other: 0 });
    c[f.kind] = (c[f.kind] || 0) + 1;
  });
  return out;
}

/** 使っている容量と、使える目安（わかる端末だけ） */
export async function storageUsage() {
  try {
    if (navigator.storage && navigator.storage.estimate) {
      const { usage, quota } = await navigator.storage.estimate();
      return { usage: usage || 0, quota: quota || 0 };
    }
  } catch (e) {
    // わからなければ出さない
  }
  return null;
}

export function formatBytes(n) {
  if (!n) return "0 MB";
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(1)} GB`;
}
