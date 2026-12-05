/* ============================================================
   英検のライティング練習（v1.57.0〜、いまは準2級）

   Eメール（40〜50語）・意見論述（50〜60語）のオリジナル問題（src/data/eikenWriting/<級>.json）に答え、
   ・自動チェック：語数、Eメールは質問 2 つ（? の数）・書き出し・結び、意見論述は意見の書き出し・理由 2 つ・まとめ
   ・自己採点：英検と同じ 4 観点（内容・構成・語い・文法）× 0〜4 点＝16 点
   ・解答例・訳・ポイント
   記録は eikenWritingV1（勉強者ごと、同期・英検のバックアップの対象）。採点の自動判定は目安で、AI 添削はしない。
   ============================================================ */

import { learnerKey } from "./learner.js";

export const STORAGE_KEY = "eikenWritingV1";
const MAX_ATTEMPTS = 10;

export const WORD_RANGE = { email: [40, 50], opinion: [50, 60] };

export const CRITERIA = [
  { id: "content", label: "内容", hint: "問いに答えているか（Eメールは下線部への質問 2 つ、意見論述は理由 2 つ）" },
  { id: "structure", label: "構成", hint: "流れがわかりやすいか（つなぎの語・順序）" },
  { id: "vocabulary", label: "語い", hint: "場面に合った語を、くり返しすぎずに使えているか" },
  { id: "grammar", label: "文法", hint: "時制・三単現・冠詞・複数形などのまちがいが少ないか" },
];

/** 語数（英単語・数字・短縮形を 1 語） */
export function countWords(text) {
  return (String(text || "").match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
}

/** 語数が範囲の中か：under / ok / over */
export function wordStatus(kind, n) {
  const [lo, hi] = WORD_RANGE[kind] || [0, Infinity];
  return n < lo ? "under" : n > hi ? "over" : "ok";
}

/** 自動チェック（目安）。[{ id, label, ok, hint }] */
export function autoChecks(kind, text) {
  const t = String(text || "");
  const n = countWords(t);
  const [lo, hi] = WORD_RANGE[kind] || [0, 0];
  const out = [{ id: "words", label: `語数 ${n}語（目安 ${lo}〜${hi}語）`, ok: n >= lo && n <= hi, hint: n < lo ? "語数が足りません。理由や質問に説明を 1 文足しましょう" : n > hi ? "語数が多すぎます。くり返しを減らしましょう" : "" }];
  if (kind === "email") {
    const q = (t.match(/\?/g) || []).length;
    out.push({ id: "questions", label: `質問 ${q}個（? の数。下線部について 2 つ）`, ok: q >= 2, hint: q < 2 ? "下線部について具体的な質問を 2 つ書きましょう（What / How / Which … ?）" : "" });
    out.push({ id: "opening", label: "書き出し（Hi / Thank you for your e-mail など）", ok: /^\s*(hi|hello|dear)\b|thank(s| you) for your (e-?mail|message|letter)/i.test(t), hint: "あいさつかお礼で始めると自然です" });
    // 結び：質問で終わらず、ある程度の文の数がある（「Good luck!」「Please tell me more!」など）
    const sentences = t.split(/(?<=[.!?])\s+/).filter((x) => x.trim());
    out.push({ id: "closing", label: "結びの一文（質問で終わらない）", ok: sentences.length >= 4 && !/\?\s*$/.test(t.trim()), hint: "最後は質問で終えず、Please tell me more! / Good luck! などの一文で結ぶと自然です" });
  } else {
    out.push({ id: "opinion", label: "はじめに意見（I think ～. / I do not think ～.）", ok: /^\s*(i (do not|don't) think|i think|in my opinion|i (agree|disagree)|i believe)/i.test(t), hint: "1 文目で賛成・反対をはっきり書きましょう" });
    const reasons = (t.match(/\b(first|second|also|in addition|moreover|besides|another reason)\b/gi) || []).length;
    out.push({ id: "reasons", label: `理由のつなぎの語 ${reasons}個（First / Second など）`, ok: reasons >= 2, hint: reasons < 2 ? "理由を 2 つ、First, ～. Second, ～. のように分けて書きましょう" : "" });
    out.push({ id: "conclusion", label: "まとめ（For these reasons ～ など）", ok: /(for these (two )?reasons|that is why|this is why|therefore|in conclusion)/i.test(t), hint: "最後に For these reasons, I believe ～. で意見をまとめましょう" });
  }
  return out;
}

export function totalScore(scores) {
  return CRITERIA.reduce((n, c) => n + (Number(scores && scores[c.id]) || 0), 0);
}

/* ---------- 保存（勉強者ごと） ---------- */

function ls() {
  return window.localStorage;
}

export function loadStore(learner, storage = ls()) {
  try {
    const v = JSON.parse(storage.getItem(learnerKey(STORAGE_KEY, learner)) || "null");
    if (v && typeof v === "object" && v.prompts && typeof v.prompts === "object") return { version: 1, prompts: v.prompts, updatedAt: v.updatedAt || null };
  } catch (e) {
    // 壊れていたら空から
  }
  return { version: 1, prompts: {}, updatedAt: null };
}

export function attemptsOf(store, id) {
  const p = store.prompts[id];
  return p && Array.isArray(p.attempts) ? p.attempts : [];
}

/** 書いた答えと自己採点を 1 回ぶん残す（新しい順、10 回まで） */
export function saveAttempt(level, id, kind, text, scores, learner, storage = ls(), now = new Date()) {
  const store = loadStore(learner, storage);
  const attempt = { at: now.toISOString(), level, kind, text: String(text || ""), words: countWords(text), scores: { ...scores }, total: totalScore(scores) };
  const prev = attemptsOf(store, id);
  store.prompts = { ...store.prompts, [id]: { attempts: [attempt, ...prev].slice(0, MAX_ATTEMPTS) } };
  try {
    storage.setItem(learnerKey(STORAGE_KEY, learner), JSON.stringify({ ...store, updatedAt: attempt.at }));
  } catch (e) {
    return null;
  }
  return attempt;
}

/** 級ごと・種類ごとのまとめ { email: { done, total, avg }, opinion: {...}, byCriterion: { content: 平均 } } */
export function summary(store, prompts) {
  const out = {};
  const crit = Object.fromEntries(CRITERIA.map((c) => [c.id, []]));
  ["email", "opinion"].forEach((kind) => {
    const list = prompts.filter((p) => p.kind === kind);
    const latest = list.map((p) => attemptsOf(store, p.id)[0]).filter(Boolean);
    latest.forEach((a) => CRITERIA.forEach((c) => crit[c.id].push(Number(a.scores[c.id]) || 0)));
    out[kind] = { done: latest.length, total: list.length, avg: latest.length ? Math.round((latest.reduce((n, a) => n + a.total, 0) / latest.length) * 10) / 10 : null };
  });
  out.byCriterion = Object.fromEntries(Object.entries(crit).map(([k, v]) => [k, v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null]));
  return out;
}
