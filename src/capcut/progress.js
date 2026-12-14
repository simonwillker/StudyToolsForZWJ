/* ============================================================
   CapCut 学習（v1.79.0〜）：学習記録

   データ：src/data/capcut/capcut.json（中国語）
   記録：勉強者ごとの capcutProgressV1（ZWJ は名前なし、ほかは "::ZY" など）
     {
       sections: { 節 id: 「学过了」にした時刻 ms },
       quiz: { 章 id: { best: 最高の正解数, last: 前回の正解数, total: 問題数, at: 前回の時刻 ms, count: 回数 } }
     }
   GitHub 同期の対象（cloudSync.js の RECORD_RE に capcut）。
   クイズの 1 問ごとの正誤は勉強履歴（studyLog.js、アプリ名「CapCut 学習」）にも残す。
   バックアップ（書き出し・読み込み）は下の buildBackup / parseBackup。
   ============================================================ */

import { learnerKey } from "../learner";

export const CAPCUT_KEY = "capcutProgressV1";
export const STUDY_APP = "CapCut 学習";
export const BACKUP_FORMAT = "capcut-study-backup";
/** 章のクイズに「合格」とするのは何割から */
export const PASS_RATE = 0.8;

function storage() {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch (e) {
    return null;
  }
}

export function emptyState() {
  return { sections: {}, quiz: {} };
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0;

export function normalizeState(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== "object") return s;
  if (raw.sections && typeof raw.sections === "object" && !Array.isArray(raw.sections)) {
    Object.entries(raw.sections).forEach(([id, t]) => {
      if (typeof t === "number" && t > 0) s.sections[id] = t;
    });
  }
  if (raw.quiz && typeof raw.quiz === "object" && !Array.isArray(raw.quiz)) {
    Object.entries(raw.quiz).forEach(([id, q]) => {
      if (q && isNum(q.best) && isNum(q.total) && q.total > 0) {
        s.quiz[id] = {
          best: Math.min(q.best, q.total),
          last: isNum(q.last) ? Math.min(q.last, q.total) : q.best,
          total: q.total,
          at: isNum(q.at) ? q.at : 0,
          count: isNum(q.count) ? q.count : 1,
        };
      }
    });
  }
  return s;
}

export function loadState(st = storage(), learner) {
  if (!st) return emptyState();
  try {
    return normalizeState(JSON.parse(st.getItem(learnerKey(CAPCUT_KEY, learner)) || "null"));
  } catch (e) {
    return emptyState();
  }
}

export function saveState(state, st = storage(), learner) {
  if (!st) return;
  st.setItem(learnerKey(CAPCUT_KEY, learner), JSON.stringify(normalizeState(state)));
}

/** 「学过了」の入れかえ。新しい状態を返す（元は変えない） */
export function toggleSection(state, id, now = Date.now()) {
  const next = normalizeState(state);
  if (next.sections[id]) delete next.sections[id];
  else next.sections[id] = now;
  return next;
}

/** クイズ 1 回ぶんの結果を記録する。新しい状態を返す */
export function recordQuiz(state, chapterId, correct, total, now = Date.now()) {
  const next = normalizeState(state);
  const prev = next.quiz[chapterId];
  next.quiz[chapterId] = {
    best: Math.max(prev && prev.total === total ? prev.best : 0, correct),
    last: correct,
    total,
    at: now,
    count: ((prev && prev.count) || 0) + 1,
  };
  return next;
}

export function quizPassed(q) {
  return !!q && q.total > 0 && q.best / q.total >= PASS_RATE;
}

/** 章ごとの進み具合 */
export function chapterProgress(chapter, state) {
  const ids = (chapter.sections || []).map((s) => s.id);
  const learned = ids.filter((id) => state.sections[id]).length;
  const q = state.quiz[chapter.id] || null;
  const passed = quizPassed(q);
  return { learned, sections: ids.length, quiz: q, passed, done: learned === ids.length && passed };
}

/** 全体の進み具合（節の「学过了」＋ 合格した章のクイズ を 1 つずつ数える） */
export function overallProgress(chapters, state) {
  let done = 0;
  let total = 0;
  let chaptersDone = 0;
  chapters.forEach((c) => {
    const p = chapterProgress(c, state);
    done += p.learned + (p.passed ? 1 : 0);
    total += p.sections + 1;
    if (p.done) chaptersDone += 1;
  });
  return { done, total, chaptersDone, chapters: chapters.length, pct: total ? Math.round((done / total) * 100) : 0 };
}

/** 選択肢の並びをまぜる（正解の位置も一緒に動かす）。rand は 0〜1 を返す関数 */
export function shuffleChoices(q, rand = Math.random) {
  const order = q.choices.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return { ...q, choices: order.map((i) => q.choices[i]), answer: order.indexOf(q.answer) };
}

/* ---------- バックアップ ---------- */

export function buildBackup(state, learner, now = new Date()) {
  return { format: BACKUP_FORMAT, version: 1, exportedAt: now.toISOString(), learner: learner || null, data: { [CAPCUT_KEY]: normalizeState(state) } };
}

/** 読み込んだテキストを確かめる。{ ok, state, message } */
export function parseBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    return { ok: false, message: "文件不是 JSON，无法读取。" };
  }
  if (!obj || obj.format !== BACKUP_FORMAT) {
    return { ok: false, message: "这不是 CapCut 学习的备份文件。" };
  }
  const raw = obj.data && obj.data[CAPCUT_KEY];
  if (!raw || typeof raw !== "object") return { ok: false, message: "备份里没有学习记录。" };
  return { ok: true, state: normalizeState(raw), message: "" };
}

/** バックアップと今の記録を合わせる（消さずに足す：早いほうの学习时刻・高いほうの最高点） */
export function mergeStates(a, b) {
  const x = normalizeState(a);
  const y = normalizeState(b);
  const out = normalizeState(x);
  Object.entries(y.sections).forEach(([id, t]) => {
    out.sections[id] = out.sections[id] ? Math.min(out.sections[id], t) : t;
  });
  Object.entries(y.quiz).forEach(([id, q]) => {
    const p = out.quiz[id];
    if (!p || p.total !== q.total) out.quiz[id] = p && p.at > q.at ? p : q;
    else out.quiz[id] = { ...(p.at >= q.at ? p : q), best: Math.max(p.best, q.best), count: Math.max(p.count, q.count) };
  });
  return out;
}

export function backupFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `capcut-study-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
}
