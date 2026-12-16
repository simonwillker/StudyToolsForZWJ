/* ============================================================
   休闲（v1.89.0〜）：ゲームの記録

   記録：勉強者ごとの leisureGamesV1（ZWJ は名前なし、ほかは "::ZY" など）
     { games: { 記録の id: { top: [結果…最高 10 件], recent: [結果…最近 20 件、新しい順], stats: { attempted, correct } } } }
     記録の id はゲーム（"blocks"・"g2048"）か、ゲーム:難しさ（"mines:easy"・"gomoku:normal"、v1.91.0〜）
     結果 = { score, ms（遊んだ時間）, at（終わった時刻 ms） ＋ ゲームによって lines・level・max（いちばん大きい数字）・
              moves（手数）・win（true＝勝ち／クリア、false＝負け、なし＝引き分け・勝ち負けのないゲーム） }
     stats.attempted＝遊んだ局数、stats.correct＝勝った局数（同期では 2 台で増えた分を足す名前。syncMerge.js の COUNTER_FIELDS）
   top の並べ方は記録の id で決まる（rankModeOf）
     - score：得点の高い順（俄罗斯方块・2048）
     - time ：勝った局だけ、時間の短い順（扫雷）
     - moves：勝った局だけ、手数の少ない順（五子棋。乱世争霸は統一までの月数、v1.92.0〜）
   いちばんの記録を数字 1 つで持たないのは、GitHub 同期（cloudSync.js の RECORD_RE に leisure）で
   2 台の記録を合わせたとき、一覧は両方の行が残る（syncMerge.js）ので最高記録が消えないようにするため。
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

/** 記録の id から並べ方 */
export function rankModeOf(key) {
  const game = String(key).split(":")[0];
  if (game === "mines") return "time";
  if (game === "gomoku" || game === "warlords") return "moves";
  return "score";
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;
const int = (v, d = 0) => (isNum(v) ? Math.floor(v) : d);

function normalizeResult(r) {
  if (!r || typeof r !== "object" || !isNum(r.at) || r.at <= 0) return null;
  if (r.score !== undefined && !isNum(r.score)) return null;
  const out = { score: int(r.score), ms: int(r.ms), at: Math.floor(r.at) };
  if (isNum(r.lines)) out.lines = Math.floor(r.lines);
  if (isNum(r.level) && r.level >= 1) out.level = Math.floor(r.level);
  if (isNum(r.max) && r.max > 0) out.max = Math.floor(r.max);
  if (isNum(r.moves)) out.moves = Math.floor(r.moves);
  if (typeof r.win === "boolean") out.win = r.win;
  return out;
}

const sameResult = (a, b) => a.at === b.at && a.score === b.score;

function uniq(list) {
  const out = [];
  list.forEach((r) => {
    if (r && !out.some((x) => sameResult(x, r))) out.push(r);
  });
  return out;
}

const SORTS = {
  score: (a, b) => b.score - a.score || (b.lines || 0) - (a.lines || 0) || (b.max || 0) - (a.max || 0) || a.at - b.at,
  time: (a, b) => a.ms - b.ms || a.at - b.at,
  moves: (a, b) => (a.moves || 0) - (b.moves || 0) || a.ms - b.ms || a.at - b.at,
};
const byNewest = (a, b) => b.at - a.at;

function normalizeStats(st, recent) {
  const att = st && isNum(st.attempted) ? Math.floor(st.attempted) : 0;
  const cor = st && isNum(st.correct) ? Math.floor(st.correct) : 0;
  // 古い版（局数を持っていなかった）でも、最近の一覧より少なくはしない
  const attempted = Math.max(att, recent.length);
  const correct = Math.min(attempted, Math.max(cor, recent.filter((r) => r.win === true).length));
  return { attempted, correct };
}

function normalizeGame(g, key) {
  const mode = rankModeOf(key);
  const all = [];
  if (g && typeof g === "object") {
    ["top", "recent"].forEach((k) => {
      if (Array.isArray(g[k])) g[k].forEach((r) => all.push(normalizeResult(r)));
    });
  }
  let rows = uniq(all.filter(Boolean));
  if (mode !== "score") rows = rows.filter((r) => r.win === true);
  const recent = uniq((g && Array.isArray(g.recent) ? g.recent : []).map(normalizeResult).filter(Boolean))
    .sort(byNewest)
    .slice(0, RECENT_MAX);
  return {
    // いちばんの記録は recent にしか残っていない行（古い版・合わせた直後）からも拾う
    top: rows.sort(SORTS[mode]).slice(0, TOP_MAX),
    recent,
    stats: normalizeStats(g && g.stats, recent),
  };
}

export function normalizeState(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== "object" || !raw.games || typeof raw.games !== "object" || Array.isArray(raw.games)) return s;
  Object.entries(raw.games).forEach(([id, g]) => {
    const n = normalizeGame(g, id);
    if (n.top.length || n.recent.length || n.stats.attempted) s.games[id] = n;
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

/** 1 局の結果を足す（局数・勝ち数も数える）。新しい状態を返す（元は変えない） */
export function addResult(state, key, result) {
  const r = normalizeResult(result);
  const s = normalizeState(state);
  if (!r) return s;
  const g = s.games[key] || { top: [], recent: [], stats: { attempted: 0, correct: 0 } };
  const stats = { attempted: g.stats.attempted + 1, correct: g.stats.correct + (r.win === true ? 1 : 0) };
  s.games[key] = normalizeGame({ top: [...g.top, r], recent: [r, ...g.recent], stats }, key);
  return s;
}

/** いちばんの記録（なければ null） */
export function bestOf(state, key) {
  const g = state && state.games && state.games[key];
  return g && g.top.length ? g.top[0] : null;
}

export function bestScore(state, key) {
  const b = bestOf(state, key);
  return b ? b.score : 0;
}

/** 局数・勝ち数 { attempted, correct } */
export function statsOf(state, key) {
  const g = state && state.games && state.games[key];
  return g ? g.stats : { attempted: 0, correct: 0 };
}

/** その結果が何位か（1〜TOP_MAX、入らなければ null） */
export function rankOf(state, key, result) {
  const g = state && state.games && state.games[key];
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
  const none = { top: [], recent: [], stats: { attempted: 0, correct: 0 } };
  new Set([...Object.keys(x.games), ...Object.keys(y.games)]).forEach((id) => {
    const p = x.games[id] || none;
    const q = y.games[id] || none;
    // 局数は同じ局が両方に入っていることがあるので、足さずに大きいほう
    const stats = { attempted: Math.max(p.stats.attempted, q.stats.attempted), correct: Math.max(p.stats.correct, q.stats.correct) };
    out.games[id] = normalizeGame({ top: [...p.top, ...q.top], recent: [...p.recent, ...q.recent], stats }, id);
  });
  return out;
}

export function backupFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `leisure-games-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
}

/** 1 局の結果を記録して保存する（画面から使う）。{ state, rank, best: いちばんの記録になったか } */
export function recordResult(key, result, st = storage(), learner) {
  const before = bestOf(loadState(st, learner), key);
  const state = addResult(loadState(st, learner), key, result);
  try {
    saveState(state, st, learner);
  } catch (e) {
    // 保存できなくても結果は見せる
  }
  const rank = rankOf(state, key, result);
  return { state, rank, best: rank === 1 && (!before || before.at !== result.at) };
}
