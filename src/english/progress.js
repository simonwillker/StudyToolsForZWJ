/* ============================================================
   英语学习（v1.80.0〜、ZY と Guest）：学習記録

   データ：src/data/english/（vocab.json・listening.json・reading.json・dialogue.json、中国語の訳・解説）
   記録：勉強者ごとの englishProgressV1（ZWJ は名前なし、ほかは "::ZY" など）
     {
       items: { 問題 id: { s: 答えた回数, c: 正解の回数, l: 前回正解なら 1, t: 前回の時刻 ms } },
       mistakes: 錯題本（claudeCert/studyCore.js と同じ形。domain は部分 vocab / listening / reading / dialogue）
     }
   問題 id は部分ごとに頭がちがう（cet6-・cet4-・biz-・it-・day- 単語（単語帳ごと）、el- 听力、er- 阅读の設問、ed- 会话の練習）。
   GitHub 同期の対象（cloudSync.js の RECORD_RE に english）。1 問ごとの正誤は勉強履歴（アプリ名「英语学习」）にも残す。
   錯題本は英検・Claude勉強と同じしくみ（まちがえると 1→3→7 日後に出し、2 回続けて正解で外れる）。
   ============================================================ */

import { learnerKey } from "../learner";
import { applyMistakeAnswer, normalizeMistakes, dueMistakeIds, dateKeyOf } from "../claudeCert/studyCore";

export const ENGLISH_KEY = "englishProgressV1";
export const STUDY_APP = "英语学习";
export const BACKUP_FORMAT = "english-study-backup";
export const PARTS = ["vocab", "listening", "reading", "dialogue"];
export const PART_LABELS = { vocab: "单词", listening: "听力", reading: "阅读", dialogue: "会话" };

const PREFIX = [
  ["cet6-", "vocab"],
  ["cet4-", "vocab"],
  ["biz-", "vocab"],
  ["it-", "vocab"],
  ["day-", "vocab"],
  ["el-", "listening"],
  ["er-", "reading"],
  ["ed-", "dialogue"],
];

export function partOf(id) {
  const hit = PREFIX.find(([p]) => String(id || "").startsWith(p));
  return hit ? hit[1] : null;
}

function storage() {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch (e) {
    return null;
  }
}

export function emptyState() {
  return { items: {}, mistakes: normalizeMistakes(null) };
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

export function normalizeState(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== "object") return s;
  if (raw.items && typeof raw.items === "object" && !Array.isArray(raw.items)) {
    Object.entries(raw.items).forEach(([id, r]) => {
      if (!r || !isNum(r.s) || r.s < 1) return;
      s.items[id] = { s: r.s, c: isNum(r.c) ? Math.min(r.c, r.s) : 0, l: r.l ? 1 : 0, t: isNum(r.t) ? r.t : 0 };
    });
  }
  s.mistakes = normalizeMistakes(raw.mistakes);
  return s;
}

export function loadState(st = storage(), learner) {
  if (!st) return emptyState();
  try {
    return normalizeState(JSON.parse(st.getItem(learnerKey(ENGLISH_KEY, learner)) || "null"));
  } catch (e) {
    return emptyState();
  }
}

export function saveState(state, st = storage(), learner) {
  if (!st) return;
  try {
    st.setItem(learnerKey(ENGLISH_KEY, learner), JSON.stringify(normalizeState(state)));
  } catch (e) {
    // 保存できなくても学習は続けられる
  }
}

/** 1 問答えた結果を記録する。新しい状態を返す（元は変えない） */
export function recordAnswer(state, id, ok, now = new Date()) {
  const next = normalizeState(state);
  const prev = next.items[id] || { s: 0, c: 0, l: 0, t: 0 };
  next.items[id] = { s: prev.s + 1, c: prev.c + (ok ? 1 : 0), l: ok ? 1 : 0, t: now.getTime() };
  next.mistakes = applyMistakeAnswer(next.mistakes, { id, domain: partOf(id) }, !!ok, dateKeyOf(now));
  return next;
}

/** 部分ごとの記録。ids を渡すとその問題の数（総数）も出す */
export function partStats(state, part, ids = null) {
  let attempted = 0;
  let seen = 0;
  let correct = 0;
  Object.entries(state.items).forEach(([id, r]) => {
    if (partOf(id) !== part) return;
    attempted += 1;
    seen += r.s;
    correct += r.c;
  });
  const mistakeIds = Object.keys(state.mistakes.items).filter((id) => partOf(id) === part);
  return {
    attempted,
    seen,
    correct,
    pct: seen ? Math.round((correct / seen) * 100) : null,
    total: ids ? ids.length : null,
    mistakes: mistakeIds.length,
    due: dueIds(state, part).length,
  };
}

/** 今日までに復習する錯題（部分を指定するとその部分だけ） */
export function dueIds(state, part = null, today = dateKeyOf()) {
  return dueMistakeIds(state.mistakes, today).filter((id) => !part || partOf(id) === part);
}

/** 錯題本にある問題（期限に関係なく、部分ごと） */
export function mistakeIds(state, part) {
  return Object.keys(state.mistakes.items).filter((id) => partOf(id) === part);
}

/** その問題を答えたことがあるか・前回正解か */
export function itemRecord(state, id) {
  return state.items[id] || null;
}

/** 配列をまぜる。rand は 0〜1 を返す関数 */
export function shuffle(arr, rand = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- バックアップ ---------- */

export function buildBackup(state, learner, now = new Date()) {
  return { format: BACKUP_FORMAT, version: 1, exportedAt: now.toISOString(), learner: learner || null, data: { [ENGLISH_KEY]: normalizeState(state) } };
}

/** 読み込んだテキストを確かめる。{ ok, state, message } */
export function parseBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    return { ok: false, message: "文件不是 JSON，无法读取。" };
  }
  if (!obj || obj.format !== BACKUP_FORMAT) return { ok: false, message: "这不是英语学习的备份文件。" };
  const raw = obj.data && obj.data[ENGLISH_KEY];
  if (!raw || typeof raw !== "object") return { ok: false, message: "备份里没有学习记录。" };
  return { ok: true, state: normalizeState(raw), message: "" };
}

/** バックアップと今の記録を合わせる（消さずに足す：回数は大きいほう、錯題は最後に答えたほう） */
export function mergeStates(a, b) {
  const x = normalizeState(a);
  const y = normalizeState(b);
  const out = normalizeState(x);
  Object.entries(y.items).forEach(([id, r]) => {
    const p = out.items[id];
    if (!p) out.items[id] = r;
    else {
      const newer = r.t > p.t ? r : p;
      out.items[id] = { s: Math.max(p.s, r.s), c: Math.max(p.c, r.c), l: newer.l, t: newer.t };
    }
  });
  Object.entries(y.mistakes.items).forEach(([id, e]) => {
    const p = out.mistakes.items[id];
    if (!p || String(e.lastAt || "") > String(p.lastAt || "")) out.mistakes.items[id] = e;
  });
  return out;
}

export function backupFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `english-study-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
}
