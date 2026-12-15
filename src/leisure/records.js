/* ============================================================
   休闲（v1.85.0〜）：ゲームの記録

   記録：勉強者ごとの leisureGamesV1（ZWJ は名前なし、ほかは "::ZY" など）
     { games: { ゲーム id: { top: [結果…最高 10 件、得点の高い順], recent: [結果…最近 20 件、新しい順] } } }
     結果 = { score, lines, level, ms（遊んだ時間）, at（終わった時刻 ms） }
   最高得点は top の 1 件目。数字 1 つで持たないのは、GitHub 同期（cloudSync.js の RECORD_RE に leisure）で
   2 台の記録を合わせたとき、一覧は両方の行が残る（syncMerge.js）ので最高得点が消えないようにするため。
   読み込むたびに並べ直して件数をそろえる（normalizeState）。
   勉強履歴（studyLog）には入れない（遊びなので）。
   バックアップ（書き出し・読み込み）は下の buildBackup / parseBackup。
   ============================================================ */

import { learnerKey } from "../learner";

export const LEISURE_KEY = "leisureGamesV1";
export const BACKUP_FORMAT = "leisure-games-backup";
export const TOP_MAX = 10;
export const RECENT_MAX = 20;

function storage() {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch (e) {
    return null;
  }
}

export function emptyState() {
  return { games: {} };
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

function normalizeResult(r) {
  if (!r || typeof r !== "object" || !isNum(r.score) || !isNum(r.at) || r.at <= 0) return null;
  return {
    score: Math.floor(r.score),
    lines: isNum(r.lines) ? Math.floor(r.lines) : 0,
    level: isNum(r.level) && r.level >= 1 ? Math.floor(r.level) : 1,
    ms: isNum(r.ms) ? Math.floor(r.ms) : 0,
    at: Math.floor(r.at),
  };
}

const sameResult = (a, b) => a.at === b.at && a.score === b.score;

function uniq(list) {
  const out = [];
  list.forEach((r) => {
    if (r && !out.some((x) => sameResult(x, r))) out.push(r);
  });
  return out;
}

const byScore = (a, b) => b.score - a.score || b.lines - a.lines || a.at - b.at;
const byNewest = (a, b) => b.at - a.at;

function normalizeGame(g) {
  const all = [];
  if (g && typeof g === "object") {
    ["top", "recent"].forEach((k) => {
      if (Array.isArray(g[k])) g[k].forEach((r) => all.push(normalizeResult(r)));
    });
  }
  const rows = uniq(all.filter(Boolean));
  const recentRows = uniq((g && Array.isArray(g.recent) ? g.recent : []).map(normalizeResult).filter(Boolean));
  return {
    // 最高得点は recent にしか残っていない行（古い版・合わせた直後）からも拾う
    top: rows.slice().sort(byScore).slice(0, TOP_MAX),
    recent: recentRows.sort(byNewest).slice(0, RECENT_MAX),
  };
}

export function normalizeState(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== "object" || !raw.games || typeof raw.games !== "object" || Array.isArray(raw.games)) return s;
  Object.entries(raw.games).forEach(([id, g]) => {
    const n = normalizeGame(g);
    if (n.top.length || n.recent.length) s.games[id] = n;
  });
  return s;
}

export function loadState(st = storage(), learner) {
  if (!st) return emptyState();
  try {
    return normalizeState(JSON.parse(st.getItem(learnerKey(LEISURE_KEY, learner)) || "null"));
  } catch (e) {
    return emptyState();
  }
}

export function saveState(state, st = storage(), learner) {
  if (!st) return;
  st.setItem(learnerKey(LEISURE_KEY, learner), JSON.stringify(normalizeState(state)));
}

/** 1 局の結果を足す。新しい状態を返す（元は変えない） */
export function addResult(state, gameId, result) {
  const r = normalizeResult(result);
  const s = normalizeState(state);
  if (!r) return s;
  const g = s.games[gameId] || { top: [], recent: [] };
  s.games[gameId] = normalizeGame({ top: [...g.top, r], recent: [r, ...g.recent] });
  return s;
}

export function bestScore(state, gameId) {
  const g = state && state.games && state.games[gameId];
  return g && g.top.length ? g.top[0].score : 0;
}

/** その結果が何位か（1〜TOP_MAX、入らなければ null） */
export function rankOf(state, gameId, result) {
  const g = state && state.games && state.games[gameId];
  if (!g) return null;
  const i = g.top.findIndex((r) => sameResult(r, result));
  return i < 0 ? null : i + 1;
}

/** 遊んだ時間の表示（中国語） */
export function formatDuration(ms) {
  const sec = Math.max(0, Math.round((ms || 0) / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m ? `${m}分${String(s).padStart(2, "0")}秒` : `${s}秒`;
}

export function formatDate(at) {
  const d = new Date(at);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* ---------- バックアップ ---------- */

export function buildBackup(state, learner, now = new Date()) {
  return { format: BACKUP_FORMAT, version: 1, exportedAt: now.toISOString(), learner: learner || null, data: { [LEISURE_KEY]: normalizeState(state) } };
}

/** 読み込んだテキストを確かめる。{ ok, state, message } */
export function parseBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    return { ok: false, message: "文件不是 JSON，无法读取。" };
  }
  if (!obj || obj.format !== BACKUP_FORMAT) return { ok: false, message: "这不是休闲游戏的备份文件。" };
  const raw = obj.data && obj.data[LEISURE_KEY];
  if (!raw || typeof raw !== "object") return { ok: false, message: "备份里没有游戏记录。" };
  return { ok: true, state: normalizeState(raw), message: "" };
}

/** 2 つの記録を合わせる（消さずに足す） */
export function mergeStates(a, b) {
  const x = normalizeState(a);
  const y = normalizeState(b);
  const out = emptyState();
  new Set([...Object.keys(x.games), ...Object.keys(y.games)]).forEach((id) => {
    const p = x.games[id] || { top: [], recent: [] };
    const q = y.games[id] || { top: [], recent: [] };
    out.games[id] = normalizeGame({ top: [...p.top, ...q.top], recent: [...p.recent, ...q.recent] });
  });
  return out;
}

export function backupFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `leisure-games-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
}
