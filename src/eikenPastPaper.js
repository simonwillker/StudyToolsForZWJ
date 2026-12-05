/* ============================================================
   英検の過去問（自分で用意した問題）の答案と採点（v1.55.0〜）

   問題そのもの（PDF・音声）は英検協会に著作権があるので、アプリやリポジトリには入れない。
   ・PDF・音声：勉強者が公式サイトなどから自分で入手し、この端末だけに保存する（pastPaperFiles.js）
   ・ここで扱うのは「答案」だけ：正解の番号（自分で 1 回入力）と、解答した番号・採点結果
     → 記録 eikenPastPaperV1（勉強者ごと、GitHub 同期・バックアップの対象）

   答案の形（大問ごとの問題数・選択肢の数）は、その級の模擬テストのデータ（eikenTest/<級>.json）の
   officialCount（本番の問題数）から作る。番号は本番の解答用紙と同じく、筆記・リスニングそれぞれ通し番号。
   ============================================================ */

import { learnerKey } from "./learner.js";

export const STORAGE_KEY = "eikenPastPaperV1";
/** 解答中の下書き（この端末だけ。同期しない） */
export const DRAFT_KEY = "studyToolsPastPaperDraftV1";
const MAX_ATTEMPTS = 20;

export const OFFICIAL_PAST_URL = "https://www.eiken.or.jp/eiken/exam/exam_past/";

/** 一覧に出す回（新しい順）。v1.66.0〜 使う回だけ（2026年度 第2回・第1回、2025年度 第3回） */
export const ROUND_IDS = ["2026-2", "2026-1", "2025-3"];

function roundOf(id) {
  const m = /^(\d{4})-(\d)$/.exec(String(id));
  return m ? { id, year: Number(m[1]), n: Number(m[2]), label: `${m[1]}年度 第${m[2]}回` } : null;
}

/**
 * 過去問の回の一覧（新しい順）。ROUND_IDS に加えて、一覧から外した回でも
 * 記録やファイルが残っている回（extraIds）は消えないように出す
 */
export function roundList(extraIds = []) {
  const ids = [...new Set([...ROUND_IDS, ...extraIds.filter((id) => roundOf(id))])];
  return ids.map(roundOf).sort((a, b) => b.year - a.year || b.n - a.n);
}

/** その級で記録（正解・解答）が残っている回の id */
export function roundsWithRecords(store, level) {
  const prefix = `${level}:`;
  return Object.entries((store && store.rounds) || {})
    .filter(([k, r]) => k.startsWith(prefix) && r && ((Array.isArray(r.attempts) && r.attempts.length) || (r.key && Object.keys(r.key).length)))
    .map(([k]) => k.slice(prefix.length));
}

export function roundLabel(roundId) {
  const m = /^(\d{4})-(\d)$/.exec(String(roundId));
  return m ? `${m[1]}年度 第${m[2]}回` : String(roundId);
}

/**
 * 模擬テストのデータから答案の形を作る。ライティングは採点しないので入れない。
 * 返り値 [{ id, phase, part, title, count, choices, start, qids: ["w1", ...] }]
 * 番号（start〜）は筆記・リスニングそれぞれの通し番号。
 */
export function answerFormat(test) {
  const counters = { written: 0, listening: 0 };
  return ((test && test.sections) || [])
    .filter((s) => s.type !== "writing" && Number(s.officialCount) > 0)
    .map((s) => {
      const phase = s.phase === "listening" ? "listening" : "written";
      const start = counters[phase] + 1;
      counters[phase] += Number(s.officialCount);
      const prefix = phase === "listening" ? "l" : "w";
      const qids = Array.from({ length: Number(s.officialCount) }, (_, i) => `${prefix}${start + i}`);
      return {
        id: s.id,
        phase,
        part: s.part,
        title: s.title,
        count: Number(s.officialCount),
        choices: phase === "listening" && s.listeningStyle === "response" ? 3 : 4,
        start,
        qids,
      };
    });
}

/** 問題 id → 画面の番号（筆記は (1)、リスニングは No.1） */
export function qLabel(qid) {
  const n = String(qid).slice(1);
  return qid[0] === "l" ? `No.${n}` : `(${n})`;
}

export function allQids(format) {
  return format.flatMap((s) => s.qids);
}

/** 正解が何問ぶん登録されているか */
export function keyCount(format, key) {
  return allQids(format).filter((q) => validChoice(key && key[q])).length;
}

function validChoice(v) {
  return Number.isInteger(v) && v >= 1 && v <= 4;
}

/**
 * 採点。正解が登録されている問題だけを数える。
 * 返り値 { correct, total, answered, percent, sections: [{ id, part, title, correct, total }], wrong: [qid], unanswered: [qid] }
 */
export function grade(format, key, answers) {
  const sections = [];
  const wrong = [];
  const unanswered = [];
  let correct = 0;
  let total = 0;
  let answered = 0;
  format.forEach((s) => {
    let c = 0;
    let t = 0;
    s.qids.forEach((q) => {
      if (!validChoice(key && key[q])) return;
      t += 1;
      const a = answers && answers[q];
      if (!validChoice(a)) unanswered.push(q);
      else answered += 1;
      if (a === key[q]) c += 1;
      else wrong.push(q);
    });
    if (t) sections.push({ id: s.id, part: s.part, title: s.title, correct: c, total: t });
    correct += c;
    total += t;
  });
  return { correct, total, answered, percent: total ? Math.round((correct / total) * 100) : 0, sections, wrong, unanswered };
}

/* ---------- 保存（勉強者ごと） ---------- */

function emptyStore() {
  return { version: 1, rounds: {}, updatedAt: null };
}

export function roundKey(level, roundId) {
  return `${level}:${roundId}`;
}

function read(storage, key) {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function ls() {
  return window.localStorage;
}

export function loadStore(learner, storage = ls()) {
  const v = read(storage, learnerKey(STORAGE_KEY, learner));
  if (!v || typeof v !== "object" || !v.rounds || typeof v.rounds !== "object") return emptyStore();
  return { version: 1, rounds: v.rounds, updatedAt: v.updatedAt || null };
}

function saveStore(store, learner, storage = ls()) {
  try {
    storage.setItem(learnerKey(STORAGE_KEY, learner), JSON.stringify({ ...store, updatedAt: new Date().toISOString() }));
    return true;
  } catch (e) {
    return false;
  }
}

export function getRound(store, level, roundId) {
  const r = store.rounds[roundKey(level, roundId)] || {};
  return { key: r.key && typeof r.key === "object" ? r.key : {}, attempts: Array.isArray(r.attempts) ? r.attempts : [] };
}

/** 正解の番号を 1 つ登録・変更・消去（choice が null なら消す） */
export function setKeyAnswer(level, roundId, qid, choice, learner, storage = ls()) {
  const store = loadStore(learner, storage);
  const k = roundKey(level, roundId);
  const r = { ...(store.rounds[k] || {}) };
  const key = { ...(r.key || {}) };
  if (validChoice(choice)) key[qid] = choice;
  else delete key[qid];
  r.key = key;
  store.rounds = { ...store.rounds, [k]: r };
  saveStore(store, learner, storage);
  return key;
}

/** 採点した 1 回ぶんを残す（新しい順、20 回まで） */
export function saveAttempt(level, roundId, answers, result, learner, storage = ls(), now = new Date()) {
  const store = loadStore(learner, storage);
  const k = roundKey(level, roundId);
  const r = { ...(store.rounds[k] || {}) };
  const attempt = {
    at: now.toISOString(),
    answers: { ...answers },
    correct: result.correct,
    total: result.total,
    percent: result.percent,
    sections: result.sections,
    wrong: result.wrong,
  };
  r.attempts = [attempt, ...(Array.isArray(r.attempts) ? r.attempts : [])].slice(0, MAX_ATTEMPTS);
  store.rounds = { ...store.rounds, [k]: r };
  saveStore(store, learner, storage);
  return attempt;
}

/* ---------- 解答中の下書き（この端末だけ） ---------- */

export function loadDraft(level, roundId, learner, storage = ls()) {
  const all = read(storage, learnerKey(DRAFT_KEY, learner)) || {};
  const d = all[roundKey(level, roundId)];
  return d && typeof d === "object" ? d : {};
}

export function saveDraft(level, roundId, answers, learner, storage = ls()) {
  try {
    const key = learnerKey(DRAFT_KEY, learner);
    const all = read(storage, key) || {};
    const k = roundKey(level, roundId);
    if (answers && Object.keys(answers).length) all[k] = answers;
    else delete all[k];
    storage.setItem(key, JSON.stringify(all));
  } catch (e) {
    // 下書きが残せなくても解答はできる
  }
}

/* ---------- 正解のまとめ入力（v1.56.0〜） ---------- */

/**
 * 「2 3 1 4 …」のような正解の番号の並びを、筆記またはリスニングの問題に順に当てはめる。
 * (1)・No.1・1. のような番号の書きこみは取りのぞき、残った 1 けたの数字を順に読む。
 * 返り値 { entries: { qid: 番号 }, count, expected, errors: [文] }
 */
export function parseAnswerString(format, phase, text) {
  const secs = format.filter((s) => s.phase === phase);
  const slots = secs.flatMap((s) => s.qids.map((q) => ({ q, max: s.choices })));
  const cleaned = String(text || "")
    .normalize("NFKC")
    .replace(/No\.?\s*\d+/gi, " ")
    .replace(/\(\s*\d+\s*\)/g, " ")
    .replace(/\b\d+\s*[.:：)](?=\s|$)/g, " ");
  const digits = cleaned.match(/\d/g) || [];
  const errors = [];
  const entries = {};
  digits.forEach((d, i) => {
    const slot = slots[i];
    if (!slot) return;
    const v = Number(d);
    if (v < 1 || v > slot.max) errors.push(`${qLabel(slot.q)} の「${d}」は 1〜${slot.max} ではありません`);
    else entries[slot.q] = v;
  });
  if (digits.length > slots.length) errors.push(`数字が ${digits.length} 個あります（${slots.length} 問ぶんだけ使います）`);
  return { entries, count: Math.min(digits.length, slots.length), expected: slots.length, errors };
}

/** まとめて正解を登録する（entries の問題だけを上書き） */
export function setKeyBulk(level, roundId, entries, learner, storage = ls()) {
  const store = loadStore(learner, storage);
  const k = roundKey(level, roundId);
  const r = { ...(store.rounds[k] || {}) };
  r.key = { ...(r.key || {}), ...entries };
  store.rounds = { ...store.rounds, [k]: r };
  saveStore(store, learner, storage);
  return r.key;
}
