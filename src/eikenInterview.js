/* ============================================================
   英検の面接（二次試験）練習（v1.58.0〜、いまは準2級）

   オリジナルの問題カード（src/data/eikenInterview/<級>.json）で、本番と同じ流れ
   （黙読 20 秒 → 音読 → No.1〜No.5）を練習する。答えは音声認識（使える端末）で文字にし、
   解答例と見比べて ○（2）・△（1）・×（0）で自己評価。音読は読み上げた文との一致度（目安）。
   記録は eikenInterviewV1（勉強者ごと、同期・英検のバックアップの対象）。
   ============================================================ */

import { learnerKey } from "./learner.js";

export const STORAGE_KEY = "eikenInterviewV1";
export const STEPS = ["read", "q1", "q2", "q3", "q4", "q5"];
export const STEP_LABEL = { read: "音読", q1: "No.1 本文", q2: "No.2 イラストA", q3: "No.3 イラストB", q4: "No.4 意見", q5: "No.5 自分のこと" };
export const MARKS = [
  { v: 2, label: "○", hint: "解答例と同じくらい言えた" },
  { v: 1, label: "△", hint: "言えたが、文法や内容が足りない" },
  { v: 0, label: "×", hint: "言えなかった" },
];
const MAX_ATTEMPTS = 10;

/** 試験官の質問文。No.2・No.3 は本番と同じ決まった言い方 */
export function questionText(card, step) {
  if (step === "q1") return card.q1;
  if (step === "q2") return "Now, please look at the people in Picture A. They are doing different things. Tell me as much as you can about what they are doing.";
  if (step === "q3") return "Now, look at the person in Picture B. Please describe the situation.";
  if (step === "q4") return card.q4;
  if (step === "q5") return card.q5;
  return "";
}

export function modelAnswers(card, step) {
  if (step === "q1") return [card.a1];
  if (step === "q2") return [card.a2];
  if (step === "q3") return [card.a3];
  if (step === "q4") return [card.a4];
  if (step === "q5") return [card.a5yes, card.a5no];
  return [card.passage];
}

/** 1 回の合計（音読は一致度 0〜100 を ○△× に直す） */
export function readMark(similarity) {
  if (similarity == null) return null;
  return similarity >= 85 ? 2 : similarity >= 60 ? 1 : 0;
}

export function totalOf(marks) {
  return STEPS.reduce((n, s) => n + (Number(marks && marks[s]) || 0), 0);
}

function ls() {
  return window.localStorage;
}

export function loadStore(learner, storage = ls()) {
  try {
    const v = JSON.parse(storage.getItem(learnerKey(STORAGE_KEY, learner)) || "null");
    if (v && typeof v === "object" && v.cards && typeof v.cards === "object") return { version: 1, cards: v.cards, updatedAt: v.updatedAt || null };
  } catch (e) {
    // 壊れていたら空から
  }
  return { version: 1, cards: {}, updatedAt: null };
}

export function attemptsOf(store, id) {
  const c = store.cards[id];
  return c && Array.isArray(c.attempts) ? c.attempts : [];
}

/** 1 枚ぶんの結果を残す。marks は { read, q1…q5: 0〜2 }、transcripts は認識した文 */
export function saveResult(level, id, marks, transcripts, learner, storage = ls(), now = new Date()) {
  const store = loadStore(learner, storage);
  const clean = {};
  STEPS.forEach((s) => {
    if (marks && marks[s] != null) clean[s] = Math.max(0, Math.min(2, Number(marks[s]) || 0));
  });
  const attempt = { at: now.toISOString(), level, marks: clean, total: totalOf(clean), max: STEPS.length * 2, transcripts: { ...(transcripts || {}) } };
  store.cards = { ...store.cards, [id]: { attempts: [attempt, ...attemptsOf(store, id)].slice(0, MAX_ATTEMPTS) } };
  try {
    storage.setItem(learnerKey(STORAGE_KEY, learner), JSON.stringify({ ...store, updatedAt: attempt.at }));
  } catch (e) {
    return null;
  }
  return attempt;
}

/** 質問ごとの平均（最新の結果どうし、0〜2）と、練習した枚数 */
export function summary(store, cards) {
  const latest = cards.map((c) => attemptsOf(store, c.id)[0]).filter(Boolean);
  const byStep = {};
  STEPS.forEach((s) => {
    const v = latest.map((a) => a.marks[s]).filter((x) => x != null);
    byStep[s] = v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  });
  return { done: latest.length, total: cards.length, byStep };
}
