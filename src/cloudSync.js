/* ============================================================
   学習記録の GitHub 同期

   学習記録は端末の localStorage にある。iPad・iPhone・PC のどれで
   使っても同じ記録になるように、非公開の GitHub リポジトリ
   （例：simonwillker/StudyToolsData）に勉強者ごとの JSON を置いて
   出し入れする。サーバーは持たず、ブラウザから GitHub API を直接呼ぶ。

   - 同期する記録：英検・Sapix・Claude 認定（考前准备・动手练习の claudeCertPrepV1 も、v1.70.0〜）・CapCut 学習（capcutProgressV1、v1.79.0〜）・英语学习（englishProgressV1、v1.80.0〜）・休闲のゲーム記録（leisureGamesV1、v1.89.0〜）・小学漢字（kanji…、v1.61.0〜）・小学知識点まとめ（shogakuProgressV1、v1.85.0〜）の学習記録と勉強履歴、スケジュール管理（scheduleV1）
     （isRecordKey）。最後に開いたアプリ・音声設定など端末の設定は同期しない。
   - ファイル：progress/<勉強者>.json
     { format, version, learner, updatedAt, keys: { 基本キー: { t, v } } }
     v は localStorage の値（文字列そのまま）、t は最後に書いた時刻（ms）。
     リセットなどで消した記録は v: null で残す（ほかの端末から生き返らないように）。
   - 合わせ方（v1.50.0〜）：記録の中身を項目ごとに合わせる（syncMerge.js）。
     この端末が前回そろえた値（base、IndexedDB）を共通の祖先にして、両方の端末で増えた答え・
     足した錯題・テスト結果をどちらも残し、片方で消したもの（卒業した錯題など）は消す。
     base が無いとき（この版で初めての同期）は消さない側（両方を残す・回数は大きいほう）。
     勉強履歴（studyLogV1）は両方の回を足し合わせる（mergeStudyLog）。
     スケジュール（scheduleV1）は項目ごとに新しいほう（schedule.js の mergeScheduleData）。
     中身を合わせられない記録（受験中の状態・音声の設定・JSON でないもの）と、
     消した記録（v: null）は、今までどおりキーごとに新しいほう（t が大きいほう）。
     ファイルの形（format・version 1・keys の { t, v }）は変えていないので、古い版の端末とも読み書きできる。
   - 移行前の控え：この版で初めて同期する前のこの端末の記録を IndexedDB に 1 回だけ残し（「移行前の控え」で
     ファイルに書き出せる）、GitHub 側も progress/before-item-merge/<勉強者>.json に 1 回だけ写す。
   - いつ：勉強者を選んだとき（先に取り込んでから開く）、記録が変わって
     しばらくしたとき、画面を閉じる・裏に回すとき、「今すぐ同期」。
   - トークン（fine-grained、そのリポジトリの Contents 読み書きだけ）は
     この端末の localStorage にだけ置く。リポジトリにもコードにも入れない。
   ============================================================ */

import { LEARNERS } from "./learner.js";
import { mergeScheduleData } from "./schedule.js";
import { mergeRecordValue } from "./syncMerge.js";
import { indexedDbBaseStore, baseKeyOf, PRE_MERGE_KEY } from "./syncBaseStore.js";

const CONFIG_KEY = "studyToolsSyncConfigV1";
/** フルキー → 最後に書いた時刻（ms）。同期の判定にだけ使う */
const META_KEY = "studyToolsSyncMetaV1";
const STATUS_KEY = "studyToolsSyncStatusV1";
const FORMAT = "studytools-sync";
const FORMAT_VERSION = 1;
const LOG_BASE = "studyLogV1";
const SCHEDULE_BASE = "scheduleV1";

/** 同期する学習記録の基本キー（勉強者の名前なし） */
const RECORD_RE = /^(eiken|sapix|ccaof|ccarf|ccdvf|ccarp|claudeCertPrep|capcut|english|leisure|studyLog|schedule|kanji|shogaku)[A-Za-z0-9]*V\d+$/;

/** "eikenProgressV1::ZY" → { base: "eikenProgressV1", learner: "ZY" }。記録でなければ null */
export function parseRecordKey(fullKey) {
  if (typeof fullKey !== "string") return null;
  const i = fullKey.indexOf("::");
  const base = i < 0 ? fullKey : fullKey.slice(0, i);
  const learner = i < 0 ? "ZWJ" : fullKey.slice(i + 2);
  if (!RECORD_RE.test(base)) return null;
  if (!LEARNERS.some((l) => l.id === learner)) return null;
  return { base, learner };
}

export function fullKeyOf(base, learner) {
  return learner === "ZWJ" ? base : `${base}::${learner}`;
}

/* ---------- 合わせ方（画面にも通信にも触らない） ---------- */

function parseJson(s) {
  try {
    return JSON.parse(s);
  } catch (e) {
    return null;
  }
}

/**
 * 同じ回の 2 つの版のどちらが新しいか。解いた数が多いほう。同じなら、書きかえた時刻（updatedAt、v1.94.0〜：
 * 小学漢字の「○×つけ途中」を「記録する」で置きかえたときなど）・終わりの時刻が新しいほう。
 */
function newerSession(s, cur) {
  const a = s.attempted || 0;
  const b = cur.attempted || 0;
  if (a !== b) return a > b;
  const ua = String(s.updatedAt || s.endAt || "");
  const ub = String(cur.updatedAt || cur.endAt || "");
  return ua > ub;
}

/** 勉強履歴を 2 つ足し合わせる。同じ回（アプリ・内容・始めた時刻が同じ）は解いた数が多いほうを残す */
export function mergeStudyLog(aStr, bStr) {
  const a = parseJson(aStr) || { days: {} };
  const b = parseJson(bStr) || { days: {} };
  const out = { days: {}, updatedAt: [a.updatedAt, b.updatedAt].filter(Boolean).sort().pop() || null };
  const dates = new Set([...Object.keys(a.days || {}), ...Object.keys(b.days || {})]);
  [...dates].sort().forEach((date) => {
    const da = (a.days || {})[date] || {};
    const db = (b.days || {})[date] || {};
    const day = {};
    const sessions = new Map();
    [...(da.sessions || []), ...(db.sessions || [])].forEach((s) => {
      const k = `${s.app}｜${s.label}｜${s.startAt}`;
      const cur = sessions.get(k);
      if (!cur || newerSession(s, cur)) sessions.set(k, s);
    });
    if (sessions.size) {
      day.sessions = [...sessions.values()].sort((x, y) => String(x.startAt).localeCompare(String(y.startAt)));
    }
    const entries = { ...(da.entries || {}) };
    Object.entries(db.entries || {}).forEach(([k, e]) => {
      if (!entries[k] || (e.attempted || 0) > (entries[k].attempted || 0)) entries[k] = e;
    });
    if (Object.keys(entries).length) day.entries = entries;
    out.days[date] = day;
  });
  return JSON.stringify(out);
}

/**
 * 1 人ぶんの記録を合わせる。local / remote は { 基本キー: { t, v } }、base は { 基本キー: 値の文字列 or null }
 * （この端末が前回そろえた値。無ければ null）。
 * 中身を項目ごとに合わせる（syncMerge.js）。合わせられない記録は新しいほう、
 * 時刻が同じ（どちらも同期前からの記録で時刻なし）なら中身の多いほう。
 */
export function mergeRecords(local, remote, base = null) {
  const out = {};
  const keys = new Set([...Object.keys(local || {}), ...Object.keys(remote || {})]);
  keys.forEach((k) => {
    const l = (local || {})[k];
    const r = (remote || {})[k];
    if (!l) return void (out[k] = r);
    if (!r) return void (out[k] = l);
    if (k === LOG_BASE && l.v != null && r.v != null) {
      const v = mergeStudyLog(l.v, r.v);
      return void (out[k] = { t: Math.max(l.t || 0, r.t || 0), v });
    }
    // スケジュールは項目ごとに合わせる（iPad で足した予定と PC で足した予定がどちらも残るように）
    if (k === SCHEDULE_BASE && l.v != null && r.v != null && l.v !== r.v) {
      const v = JSON.stringify(mergeScheduleData(parseJson(l.v), parseJson(r.v)));
      return void (out[k] = { t: Math.max(l.t || 0, r.t || 0), v });
    }
    if (l.v != null && r.v != null && l.v !== r.v) {
      const newer = (r.t || 0) > (l.t || 0) ? "remote" : "local";
      const bv = base && Object.prototype.hasOwnProperty.call(base, k) ? base[k] : undefined;
      const v = mergeRecordValue(k, bv, l.v, r.v, newer);
      if (v != null) return void (out[k] = { t: Math.max(l.t || 0, r.t || 0), v });
    }
    if ((l.t || 0) !== (r.t || 0)) return void (out[k] = (l.t || 0) > (r.t || 0) ? l : r);
    out[k] = (l.v || "").length >= (r.v || "").length ? l : r;
  });
  return out;
}

/* ---------- この端末の記録 ---------- */

function storage() {
  return window.localStorage;
}

function readMeta() {
  return parseJson(storage().getItem(META_KEY)) || {};
}

/** この端末にある、その人の記録 { 基本キー: { t, v } }。消した記録は v: null */
export function localRecords(learner, st = storage()) {
  const meta = parseJson(st.getItem(META_KEY)) || {};
  const out = {};
  const keys = new Set(Object.keys(meta));
  for (let i = 0; i < st.length; i += 1) keys.add(st.key(i));
  keys.forEach((k) => {
    const p = parseRecordKey(k);
    if (!p || p.learner !== learner) return;
    const v = st.getItem(k);
    if (v === null && !meta[k]) return;
    out[p.base] = { t: meta[k] || 0, v };
  });
  return out;
}

/* ---------- 書いた時刻の記録（各アプリの保存を横取りして時刻だけ残す） ---------- */

let dirty = false;
let applying = false;
const listeners = new Set();

/** main.jsx から 1 回だけ呼ぶ。学習記録が書かれたら、その時刻を覚えて同期を予約する */
export function installSyncTracking() {
  if (typeof Storage === "undefined" || Storage.prototype.__studySync) return;
  const origGet = Storage.prototype.getItem;
  const origSet = Storage.prototype.setItem;
  const origRemove = Storage.prototype.removeItem;
  const touch = (st, key) => {
    if (applying || st !== window.localStorage || !parseRecordKey(key)) return;
    try {
      const meta = parseJson(origGet.call(st, META_KEY)) || {};
      meta[key] = Date.now();
      origSet.call(st, META_KEY, JSON.stringify(meta));
    } catch (e) {
      // 時刻を残せなくても記録そのものは保存されている
    }
    dirty = true;
    scheduleSync();
  };
  Storage.prototype.setItem = function setItem(key, value) {
    origSet.call(this, key, value);
    touch(this, key);
  };
  Storage.prototype.removeItem = function removeItem(key) {
    origRemove.call(this, key);
    touch(this, key);
  };
  Storage.prototype.__studySync = true;

  // 画面を閉じる・裏に回すときに送っておく（iPhone はそのまま止まることがあるので）
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden" && dirty) syncNow().catch(() => {});
  });
}

let timer = null;
/** 記録が変わってから少し待って送る（1 問ごとに送らないため） */
function scheduleSync() {
  if (!getSyncConfig()) return;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow().catch(() => {}), 20000);
}

/* ---------- 設定 ---------- */

export function getSyncConfig() {
  const c = parseJson(storage().getItem(CONFIG_KEY));
  return c && c.owner && c.repo && c.token ? c : null;
}

export function setSyncConfig(c) {
  if (!c) storage().removeItem(CONFIG_KEY);
  else storage().setItem(CONFIG_KEY, JSON.stringify({ owner: c.owner.trim(), repo: c.repo.trim(), token: c.token.trim() }));
  notify();
}

export function getSyncStatus() {
  return parseJson(storage().getItem(STATUS_KEY)) || { at: null, ok: null, message: "" };
}

function setStatus(ok, message) {
  storage().setItem(STATUS_KEY, JSON.stringify({ at: new Date().toISOString(), ok, message }));
  notify();
}

export function onSyncStatus(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function notify() {
  listeners.forEach((fn) => fn(getSyncStatus()));
}

/* ---------- GitHub API ---------- */

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

function b64decode(b64) {
  const bin = atob(b64.replace(/\n/g, ""));
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function api(cfg, path, init = {}) {
  return fetch(`https://api.github.com/repos/${cfg.owner}/${cfg.repo}${path}`, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(init.headers || {}),
    },
  });
}

class SyncError extends Error {}

function explain(res) {
  if (res.status === 401) return "トークンが正しくないか、期限が切れています";
  if (res.status === 403) return "トークンにこのリポジトリの Contents 読み書きの権限がありません";
  if (res.status === 404) return "リポジトリが見つかりません（名前と、トークンの対象リポジトリを確認）";
  return `GitHub が ${res.status} を返しました`;
}

/* ---------- 共有ファイル（家族の伝言板など、勉強者に関係ない 1 ファイル、v1.63.0〜） ---------- */

/** リポジトリの path（例 "board/messages.json"）を読む。{ sha, data }（無ければ sha: null, data: null）。設定がなければ null */
export async function githubReadJson(path) {
  const cfg = getSyncConfig();
  if (!cfg) return null;
  const p = `/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  const res = await api(cfg, p);
  if (res.status === 404) {
    const repo = await api(cfg, "");
    if (!repo.ok) throw new SyncError(explain(repo));
    return { sha: null, data: null };
  }
  if (!res.ok) throw new SyncError(explain(res));
  const meta = await res.json();
  let text = meta.content ? b64decode(meta.content) : "";
  if (!text && meta.size > 0) {
    const raw = await api(cfg, p, { headers: { Accept: "application/vnd.github.raw+json" } });
    if (!raw.ok) throw new SyncError(explain(raw));
    text = await raw.text();
  }
  return { sha: meta.sha, data: parseJson(text) };
}

/** path に JSON を書く。ほかの端末が先に書いていたら false（読み直して合わせる） */
export async function githubWriteJson(path, data, sha, message) {
  const cfg = getSyncConfig();
  if (!cfg) return false;
  const res = await api(cfg, `/contents/${path.split("/").map(encodeURIComponent).join("/")}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, content: b64encode(JSON.stringify(data)), ...(sha ? { sha } : {}) }),
  });
  if (res.status === 409 || res.status === 422) return false;
  if (!res.ok) throw new SyncError(explain(res));
  return true;
}

/** progress/<learner>.json を読む。無ければ { sha: null, keys: {} } */
async function readRemote(cfg, learner) {
  const path = `/contents/progress/${encodeURIComponent(learner)}.json`;
  const res = await api(cfg, path);
  if (res.status === 404) {
    // リポジトリが無いのか、ファイルがまだ無いのかを分ける
    const repo = await api(cfg, "");
    if (!repo.ok) throw new SyncError(explain(repo));
    return { sha: null, keys: {}, pushes: {} };
  }
  if (!res.ok) throw new SyncError(explain(res));
  const meta = await res.json();
  let text = meta.content ? b64decode(meta.content) : "";
  if (!text && meta.size > 0) {
    // 1MB を超えると content が空で返るので、中身だけ取り直す
    const raw = await api(cfg, path, { headers: { Accept: "application/vnd.github.raw+json" } });
    if (!raw.ok) throw new SyncError(explain(raw));
    text = await raw.text();
  }
  const data = parseJson(text);
  if (!data || data.format !== FORMAT) return { sha: meta.sha, keys: {}, pushes: {} };
  return { sha: meta.sha, keys: data.keys || {}, pushes: data.pushes && typeof data.pushes === "object" ? data.pushes : {} };
}

async function writeRemote(cfg, learner, keys, sha, pushes) {
  const body = {
    format: FORMAT,
    version: FORMAT_VERSION,
    learner,
    updatedAt: new Date().toISOString(),
    keys,
    // v1.50.0〜：端末ごとに最後に送った base の世代（古い版の端末は読まずに落とすだけ）
    ...(pushes ? { pushes } : {}),
  };
  const res = await api(cfg, `/contents/progress/${encodeURIComponent(learner)}.json`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `学習記録を同期（${learner}）`,
      content: b64encode(JSON.stringify(body)),
      ...(sha ? { sha } : {}),
    }),
  });
  if (res.status === 409 || res.status === 422) return false; // ほかの端末が先に書いた
  if (!res.ok) throw new SyncError(explain(res));
  return true;
}

/** 合わせた結果をこの端末に書く。書いても「変わった」とは数えない */
function applyLocal(learner, merged) {
  const st = storage();
  const meta = readMeta();
  let changed = 0;
  applying = true;
  try {
    Object.entries(merged).forEach(([base, r]) => {
      const k = fullKeyOf(base, learner);
      if (st.getItem(k) !== r.v) {
        if (r.v == null) st.removeItem(k);
        else st.setItem(k, r.v);
        changed += 1;
      }
      meta[k] = r.t || 0;
    });
    st.setItem(META_KEY, JSON.stringify(meta));
  } finally {
    applying = false;
  }
  return changed;
}

function sameRecords(a, b) {
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => b[k] && b[k].v === a[k].v && (b[k].t || 0) === (a[k].t || 0));
}

/* ---------- 前回そろえた値（base）と移行前の控え ---------- */

/** テスト用：1 人ぶんの同期を、ほかの同期の実行中でも行う（2 台の割りこみを再現する） */
export function _syncLearnerForTest(cfg, learner) {
  return syncLearner(cfg, learner);
}

let baseStore = indexedDbBaseStore;

/** テスト用：base の置き場を差しかえる */
export function _setBaseStoreForTest(store) {
  baseStore = store;
}

function valuesOf(records) {
  const out = {};
  Object.entries(records || {}).forEach(([k, r]) => {
    out[k] = r ? (r.v == null ? null : r.v) : null;
  });
  return out;
}

/*
 * base（IndexedDB）とこの端末の記録（localStorage）は別の場所なので、同期の途中でアプリが止まっても
 * 食いちがわないように「世代」で結ぶ。
 * - base の置き場には世代ごとの値を最近の 3 つまで置く（entries）。
 * - この端末の記録がどの世代に合わせてあるかを localStorage（BASE_GEN_KEY）に書く。記録を取り込むのと同じ
 *   同期処理の中で書くので、途中で止まっても記録と世代がずれない。
 * - 送る前に、送る値を「送信中」の世代として置き、GitHub のファイルにも端末ごとの世代（pushes）を書く。
 *   送れたあと世代を書く前に止まっても、次に GitHub の pushes を見て、送れていたらその世代を使う。
 * 世代が分からない base は使わない（消さない側で合わせる）。
 */
const BASE_GEN_KEY = "studyToolsSyncBaseGenV1";
const DEVICE_KEY = "studyToolsDeviceIdV1";
const MAX_BASE_ENTRIES = 3;

function newGen() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** この端末の名前（同期のファイルの pushes に使うだけ。勉強者とは関係ない） */
function deviceId() {
  let id = storage().getItem(DEVICE_KEY);
  if (!id) {
    id = `d-${newGen()}`;
    try {
      storage().setItem(DEVICE_KEY, id);
    } catch (e) {
      // 覚えられなくても、その回だけの名前で動く
    }
  }
  return id;
}

function readGens() {
  return parseJson(storage().getItem(BASE_GEN_KEY)) || {};
}

function setLocalGen(learner, gen) {
  if (!gen) return;
  try {
    const g = readGens();
    g[learner] = gen;
    storage().setItem(BASE_GEN_KEY, JSON.stringify(g));
  } catch (e) {
    // 書けなければ次は base を使わない（消さない側）
  }
}

async function readBaseDoc(learner) {
  try {
    const d = await baseStore.get(baseKeyOf(learner));
    return d && d.entries && typeof d.entries === "object" ? d : { entries: {}, order: [] };
  } catch (e) {
    return { entries: {}, order: [] };
  }
}

/**
 * 今回使う base を決める。返り値 { keys, gen } または null。
 * 送ったあと世代を書く前に止まっていたら（GitHub の pushes がこの端末の送信中の世代）、その世代を使う。
 */
async function readBase(learner, remote) {
  const doc = await readBaseDoc(learner);
  const pushed = remote && remote.pushes ? remote.pushes[deviceId()] : null;
  if (doc.pending && pushed === doc.pending && doc.entries[doc.pending]) {
    setLocalGen(learner, doc.pending);
    return { keys: doc.entries[doc.pending], gen: doc.pending };
  }
  const gen = readGens()[learner];
  if (gen && doc.entries[gen]) return { keys: doc.entries[gen], gen };
  return null;
}

/** base に 1 つの世代を足す。書けたら世代を返す（書けなければ null） */
async function writeBase(learner, records, { pending = false } = {}) {
  const gen = newGen();
  try {
    const doc = await readBaseDoc(learner);
    const order = [...(doc.order || []).filter((g) => doc.entries[g]), gen];
    const entries = { ...doc.entries, [gen]: valuesOf(records) };
    while (order.length > MAX_BASE_ENTRIES) delete entries[order.shift()];
    const next = { at: Date.now(), entries, order, pending: pending ? gen : null };
    const ok = await baseStore.set(baseKeyOf(learner), next);
    return ok === false ? null : gen;
  } catch (e) {
    return null;
  }
}

/** この版で初めて同期する前の、この端末の全員ぶんの記録を 1 回だけ残す（上書きしない） */
async function savePreMergeSnapshot() {
  try {
    if (await baseStore.get(PRE_MERGE_KEY)) return;
    const learners = {};
    LEARNERS.forEach((l) => {
      learners[l.id] = localRecords(l.id);
    });
    await baseStore.set(PRE_MERGE_KEY, { format: "studytools-sync-premerge", at: new Date().toISOString(), learners });
  } catch (e) {
    // 残せなくても同期は続ける（合わせ方は消さない側から始まる）
  }
}

/** 移行前の控え（無ければ null）。同期の設定の画面からファイルに書き出す */
export async function getPreMergeSnapshot() {
  try {
    return await baseStore.get(PRE_MERGE_KEY);
  } catch (e) {
    return null;
  }
}

/** GitHub 側の移行前の控え：progress/before-item-merge/<勉強者>.json を、まだ無ければ 1 回だけ作る */
async function writeRemoteBackupOnce(cfg, learner, remote) {
  if (!remote.sha) return;
  try {
    await api(cfg, `/contents/progress/before-item-merge/${encodeURIComponent(learner)}.json`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: `項目ごとの同期に移る前の記録の控え（${learner}）`,
        content: b64encode(
          JSON.stringify({ format: FORMAT, version: FORMAT_VERSION, learner, updatedAt: new Date().toISOString(), note: "v1.50.0 の項目ごとの同期に移る前の記録", keys: remote.keys })
        ),
      }),
    });
    // すでにあれば 422 が返る。それでよい（最初の端末の控えを残す）
  } catch (e) {
    // 控えが作れなくても同期は続ける（GitHub の履歴にも前の版が残っている）
  }
}

async function syncLearner(cfg, learner) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const remote = await readRemote(cfg, learner);
    const base = await readBase(learner, remote);
    if (!base) await writeRemoteBackupOnce(cfg, learner, remote);
    // GitHub の中身を取り込むので、ここからの共通の祖先は GitHub の中身（送れなかったときもこれ）
    const genRemote = await writeBase(learner, remote.keys);
    // ここから applyLocal・世代の記録までは await をはさまない（途中で止まって食いちがわないように）
    const merged = mergeRecords(localRecords(learner), remote.keys, base ? base.keys : null);
    const pulled = applyLocal(learner, merged);
    setLocalGen(learner, genRemote);
    if (sameRecords(merged, remote.keys)) return { pulled, pushed: false };
    const genMerged = await writeBase(learner, merged, { pending: true });
    const pushes = { ...(remote.pushes || {}) };
    if (genMerged) pushes[deviceId()] = genMerged;
    else delete pushes[deviceId()];
    if (await writeRemote(cfg, learner, merged, remote.sha, pushes)) {
      setLocalGen(learner, genMerged);
      return { pulled, pushed: true };
    }
  }
  throw new SyncError("ほかの端末と同時に書いたため、同期できませんでした。もう一度お試しください");
}

let running = null;

/**
 * 全員ぶんを同期する（勉強履歴でほかの人の記録も見られるように）。
 * 返り値：{ ok, pulled（この端末で変わった記録の数）, message }
 */
export function syncNow() {
  const cfg = getSyncConfig();
  if (!cfg) return Promise.resolve({ ok: false, pulled: 0, message: "同期の設定がありません" });
  if (!navigator.onLine) return Promise.resolve({ ok: false, pulled: 0, message: "オフラインです" });
  if (running) return running;
  clearTimeout(timer);
  running = (async () => {
    try {
      dirty = false;
      await savePreMergeSnapshot();
      let pulled = 0;
      for (const l of LEARNERS) pulled += (await syncLearner(cfg, l.id)).pulled;
      setStatus(true, pulled ? `${pulled} 件の記録を取り込みました` : "同期しました");
      return { ok: true, pulled, message: "同期しました" };
    } catch (e) {
      dirty = true;
      const message = e instanceof SyncError ? e.message : "通信できませんでした";
      setStatus(false, message);
      return { ok: false, pulled: 0, message };
    } finally {
      running = null;
    }
  })();
  return running;
}
