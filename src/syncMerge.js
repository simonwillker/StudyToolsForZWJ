/* ============================================================
   同期の合わせ方：記録の中身を項目ごとに合わせる（v1.49.0〜）

   v1.48 までは、勉強履歴とスケジュール以外は「キーごとに新しいほう」を使っていたので、
   iPad と iPhone で別々に解くと、あとから書いた端末の記録が丸ごと勝ち、もう一方の分が消えた。
   ここでは 1 つのキーの中身（JSON）を項目ごとに合わせる。

   3 方向の合わせ方（base があるとき）
     base ＝ この端末が前回の同期で GitHub と同じにした値（共通の祖先）。
     - 片方だけ変わった項目 → 変わったほう
     - 片方で消え、もう片方は base のまま → 消す（錯題本で卒業した問題が生き返らない）
     - 片方で消え、もう片方で変わった → 変わったほう（新しい答えを残す）
     - 回数（attempted・correct・seen など） → base ＋ 両方の増えた分（2 台で解いた数を足す）
     - 一覧（履歴・テスト結果） → 両方の行を合わせる（同じ行は 1 つ。base から消した行は消す）
     - 錯題本の 1 問・最後の結果など「ひとまとまり」の項目 → 最後に答えたほう
     - それ以外の値 → キーの書いた時刻が新しいほう
   base が無いとき（この版で初めての同期・保存領域が使えない端末）
     消さない側に倒す：項目は両方を残し、回数は大きいほう、一覧は両方の行。

   画面にも通信にも触らない（Node のテスト `npm run test:sync-merge` で確かめる）。
   ============================================================ */

/** base が分からない（「base に無い」とは別） */
export const NO_BASE = Symbol("noBase");

/** キーまるごと新しいほうを使う記録（中身を混ぜると壊れるもの・端末の設定） */
const WHOLE_KEY_RE = /(InProgress|Voice|Settings?|Config)V\d+$/;

/** 足し合わせる回数の名前 */
const COUNTER_FIELDS = new Set(["attempted", "correct", "seen", "n", "items", "lessons", "words"]);

/** 一覧の行の時刻（並べ直しに使う） */
const TIME_FIELDS = ["at", "finishedAt", "startAt", "takenAt", "savedAt", "date"];

/** 「最後に答えたほう」を丸ごと使う項目の時刻 */
const ATOMIC_TIME_FIELDS = ["lastAt", "lastWrongAt", "at", "finishedAt", "updatedAt"];

export function isPlainObject(x) {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

export function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
}

/** キーの順番によらない文字列（一覧の同じ行を見分ける） */
export function stableStringify(x) {
  if (Array.isArray(x)) return `[${x.map(stableStringify).join(",")}]`;
  if (isPlainObject(x)) {
    return `{${Object.keys(x)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(x[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(x === undefined ? null : x);
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;

function timeOf(row, fields) {
  if (!isPlainObject(row)) return null;
  for (const f of fields) {
    const v = row[f];
    if (typeof v === "string" && v) return v;
    if (typeof v === "number" && Number.isFinite(v)) return new Date(v).toISOString();
  }
  return null;
}

/**
 * その記録のどこが「ひとまとまり」か。path は基本キーの下の道すじ（例 ["levels", "3", "items", "vocab:v3-001"]）
 * - 錯題本の 1 問（…MistakesV1 の items の下）、頻出単語の復習（…VocabV1 の review の下）
 * - 単元の最後の結果・最高点（lastRun・bestRun）
 */
function isAtomicPath(baseKey, path) {
  const n = path.length;
  if (n === 0) return false;
  const parent = path[n - 2];
  const last = path[n - 1];
  if (/MistakesV\d+$/.test(baseKey) && parent === "items") return true;
  if (/VocabV\d+$/.test(baseKey) && parent === "review") return true;
  if (last === "lastRun" || last === "bestRun") return true;
  return false;
}

/** ひとまとまりの項目の、どちらを使うか */
function pickAtomic(l, r, path, ctx) {
  if (!isPlainObject(l) || !isPlainObject(r)) return ctx.newer === "remote" ? r : l;
  if (path[path.length - 1] === "bestRun") return (r.correct || 0) > (l.correct || 0) ? r : l;
  const tl = timeOf(l, ATOMIC_TIME_FIELDS);
  const tr = timeOf(r, ATOMIC_TIME_FIELDS);
  if (tl && tr && tl !== tr) return tr > tl ? r : l;
  // 錯題本は日付だけなので、同じ日なら答えた回数の多いほう
  const al = (l.wrongCount || 0) + (l.corrects || 0);
  const ar = (r.wrongCount || 0) + (r.corrects || 0);
  if (al !== ar) return ar > al ? r : l;
  return ctx.newer === "remote" ? r : l;
}

function mergeArrays(b, l, r) {
  const sig = (x) => stableStringify(x);
  const baseSigs = Array.isArray(b) ? new Set(b.map(sig)) : null;
  const lSigs = new Set(l.map(sig));
  const rSigs = new Set(r.map(sig));
  const out = [];
  const seen = new Set();
  const add = (x) => {
    const s = sig(x);
    if (seen.has(s)) return;
    // base にあって片方で消された行は消す
    if (baseSigs && baseSigs.has(s) && (!lSigs.has(s) || !rSigs.has(s))) return;
    seen.add(s);
    out.push(x);
  };
  l.forEach(add);
  r.forEach(add);
  // 時刻のある行は、元の並び（新しい順／古い順）にそろえる
  const times = out.map((x) => timeOf(x, TIME_FIELDS));
  if (out.length > 1 && times.every(Boolean)) {
    const ref = l.length > 1 ? l : r;
    const t0 = timeOf(ref[0], TIME_FIELDS);
    const t1 = timeOf(ref[ref.length - 1], TIME_FIELDS);
    const desc = ref.length > 1 && t0 && t1 ? t0 > t1 : true;
    const idx = out.map((x, i) => [x, times[i], i]);
    idx.sort((p, q) => (p[1] === q[1] ? p[2] - q[2] : (p[1] < q[1]) === desc ? 1 : -1));
    return idx.map((p) => p[0]);
  }
  return out;
}

/**
 * 値を 3 方向で合わせる。b は base の値（undefined＝base に無い、NO_BASE＝分からない）。
 * l・r は undefined＝その側に無い。返り値 undefined＝消す。
 */
export function merge3(b, l, r, path, ctx) {
  const known = b !== NO_BASE;
  const field = path[path.length - 1];
  // 回数は両方で同じだけ増えたときも足す（同じ値でも「同じ答え」とはかぎらない）
  if (known && typeof l === "number" && typeof r === "number" && COUNTER_FIELDS.has(field) && (typeof b === "number" || b === undefined)) {
    return Math.max(0, l + r - (b || 0));
  }
  if (deepEqual(l, r)) return l;
  if (known && deepEqual(b, l)) return r;
  if (known && deepEqual(b, r)) return l;
  const atomic = isAtomicPath(ctx.baseKey, path);
  // 片方で消し（リセット）、もう片方で変えていた：消したあとに増えた分だけを残す
  // （単元の回数は「base からの増えた分」、一覧は base に無かった行）。ひとまとまりの項目は変えたほうを丸ごと残す
  if (known && b !== undefined && !atomic && (l === undefined || r === undefined)) {
    const present = l === undefined ? r : l;
    const empty = isPlainObject(b) && isPlainObject(present) ? {} : Array.isArray(b) && Array.isArray(present) ? [] : null;
    if (empty) return l === undefined ? merge3(b, empty, r, path, ctx) : merge3(b, l, empty, path, ctx);
    // 消した側の回数は 0 とみなし、もう片方で増えた分だけ
    if (typeof b === "number" && typeof present === "number" && COUNTER_FIELDS.has(path[path.length - 1])) {
      return Math.max(0, present - b);
    }
  }
  // 片方に無い：新しく足したもの・消したけれどもう片方が変えたものは残す
  if (l === undefined) return r;
  if (r === undefined) return l;

  if (atomic) return pickAtomic(l, r, path, ctx);

  if (isPlainObject(l) && isPlainObject(r)) {
    const out = {};
    const keys = [...Object.keys(l), ...Object.keys(r).filter((k) => !(k in l))];
    for (const k of keys) {
      const bk = known ? (isPlainObject(b) ? b[k] : undefined) : NO_BASE;
      const v = merge3(bk, l[k], r[k], [...path, k], ctx);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }

  if (Array.isArray(l) && Array.isArray(r)) return mergeArrays(known && Array.isArray(b) ? b : null, l, r);

  // base が分からないときの回数は大きいほう（足すと二重に数えるおそれがある）
  if (typeof l === "number" && typeof r === "number" && COUNTER_FIELDS.has(field)) return Math.max(l, r);

  if (typeof l === "string" && typeof r === "string" && ISO_RE.test(l) && ISO_RE.test(r)) return l > r ? l : r;

  return ctx.newer === "remote" ? r : l;
}

function parseJson(s) {
  if (typeof s !== "string") return undefined;
  try {
    return JSON.parse(s);
  } catch (e) {
    return undefined;
  }
}

/**
 * 1 つの記録（localStorage の値の文字列）を合わせる。
 * 合わせられないとき（JSON でない・キーまるごとの記録）は null を返す（呼び出し側が新しいほうを使う）。
 * 結果が片方と同じ中身なら、その側の文字列をそのまま返す（並び順だけの差で送り直さないように）。
 */
export function mergeRecordValue(baseKey, baseStr, lStr, rStr, newer) {
  if (WHOLE_KEY_RE.test(baseKey)) return null;
  const l = parseJson(lStr);
  const r = parseJson(rStr);
  if (l === undefined || r === undefined || l === null || r === null || typeof l !== "object" || typeof r !== "object") return null;
  if (Array.isArray(l) !== Array.isArray(r)) return null;
  let b = NO_BASE;
  if (typeof baseStr === "string") {
    const pb = parseJson(baseStr);
    if (pb !== undefined) b = pb;
  } else if (baseStr === null) {
    // base では消えていた（リセット後など）：中身は「無かった」とみなす
    b = Array.isArray(l) ? [] : {};
  }
  const merged = merge3(b, l, r, [], { baseKey, newer });
  if (merged === undefined) return null;
  if (deepEqual(merged, l)) return lStr;
  if (deepEqual(merged, r)) return rStr;
  return JSON.stringify(merged);
}

export function isWholeKey(baseKey) {
  return WHOLE_KEY_RE.test(baseKey);
}
