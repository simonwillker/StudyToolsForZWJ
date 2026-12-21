/* ============================================================
   小学漢字テスト（v1.61.0〜）

   学校の漢字プリントと同じ 2 つの形式：
   ・書き取り：「次の―線のひらがなを漢字に直して、必要なときは送りがなも書きましょう。」
   ・読み：「―の読みがなを書きましょう。」
   データは src/data/kanji/g<学年>.json（学年別漢字配当表の漢字、例文はオリジナル）。
   文の中の【言葉】が問題の部分。
   記録（勉強者ごと、GitHub 同期の対象）：
   ・kanjiMistakesV1：錯題本（今日の復習。1日→3日→7日、2回続けて正解で外れる。英検・Sapix と同じ）
   ・kanjiResultsV1：テストの結果（新しい順、50 回まで）
   ============================================================ */

import { learnerKey } from "./learner.js";
import { applyMistakeAnswer, dueMistakeIds, normalizeMistakes, dateKeyOf } from "./claudeCert/studyCore.js";

export const MISTAKES_KEY = "kanjiMistakesV1";
export const RESULTS_KEY = "kanjiResultsV1";
const MAX_RESULTS = 50;

export const MODES = [
  { id: "write", label: "書き取り", instruction: "次の―線のひらがなを漢字に直して、必要なときは送りがなも書きましょう。" },
  { id: "read", label: "読み", instruction: "―の読みがなを書きましょう。" },
  { id: "mix", label: "まぜる", instruction: "" },
];

export function todayKey(d = new Date()) {
  return dateKeyOf(d);
}

/** 例文を 3 つに分ける：{ before, target, after }（target は【】の中の言葉） */
export function splitSentence(sentence) {
  const m = /^(.*?)【(.+?)】(.*)$/.exec(String(sentence || ""));
  return m ? { before: m[1], target: m[2], after: m[3] } : { before: String(sentence || ""), target: "", after: "" };
}

/** 問題の 1 問：{ key, item, type, shown（―線の部分に出す文字）, answer } */
export function makeQuestion(item, type) {
  return {
    key: `${item.id}:${type}`,
    item,
    type,
    shown: type === "write" ? item.reading : item.word,
    answer: type === "write" ? item.word : item.reading,
  };
}

/** 勉強履歴に出す、まちがえた問題の中身 { q: 問題（線の部分は［ ］）, a: 自分の答え, c: 正しい答え }（v1.64.0〜）。
    手書きの絵は大きいので残さない */
export function missDetail(q, answer) {
  const { before, after } = splitSentence(q.item.sentence);
  const a = answer || {};
  const given = a.text && a.text.trim() ? a.text.trim() : a.image ? "（手書き）" : "（答えなし）";
  return { q: `${q.type === "write" ? "書き" : "読み"}：${before}［${q.shown}］${after}`, a: given, c: q.answer };
}

/** 答え合わせを始めたときの ○×：入力は自動で判定、何も書いていなければ ×、手書きは未定（undefined） */
export function initialMarks(questions, answers) {
  const m = {};
  questions.forEach((q) => {
    const a = (answers && answers[q.key]) || {};
    if (a.text && a.text.trim()) m[q.key] = checkTyped(q, a.text);
    else if (!a.image) m[q.key] = false;
  });
  return m;
}

/**
 * 勉強履歴に書く 1 回ぶん（v1.94.0〜）。marks に無い問題（手書きで ○× をまだつけていない）は ❌ で数え、
 * 答えを「（手書き・○×をつけていない）」として pending に数える。
 * 「答え合わせ」を押した時点で書いておき（そのあと閉じても履歴に残る）、「記録する」で同じ回を置きかえる。
 */
export function kanjiRunItems(questions, answers, marks) {
  let pending = 0;
  const items = questions.map((q) => {
    const m = marks ? marks[q.key] : undefined;
    if (m == null) {
      pending += 1;
      return { ok: false, detail: { ...missDetail(q, answers && answers[q.key]), a: "（手書き・○×をつけていない）" } };
    }
    return { ok: !!m, detail: m ? null : missDetail(q, answers && answers[q.key]) };
  });
  return { items, pending };
}

/** 出題：items から count 問（0 なら全部）。mode が mix なら書き・読みを交互に */
export function buildQuestions(items, mode, count = 0, rand = Math.random) {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const picked = count > 0 ? pool.slice(0, count) : pool;
  return picked.map((it, i) => makeQuestion(it, mode === "mix" ? (i % 2 === 0 ? "write" : "read") : mode));
}

/** カタカナ→ひらがな、空白・句読点を除く */
export function normalizeKana(s) {
  return String(s || "")
    .normalize("NFKC")
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s、。・,.]/g, "");
}

/** 入力した答えの判定（読みはひらがな、書き取りは漢字と送りがな） */
export function checkTyped(q, input) {
  const a = normalizeKana(input);
  if (!a) return false;
  return q.type === "read" ? a === normalizeKana(q.answer) : a === String(q.answer).normalize("NFKC");
}

/* ---------- 保存（勉強者ごと） ---------- */

function ls() {
  return window.localStorage;
}

function readJson(storage, key) {
  try {
    return JSON.parse(storage.getItem(key) || "null");
  } catch (e) {
    return null;
  }
}

export function loadMistakes(learner, storage = ls()) {
  return normalizeMistakes(readJson(storage, learnerKey(MISTAKES_KEY, learner)));
}

/** 1 問の結果を錯題本に入れる（まちがい → 1日後、期限後の正解で間をのばし、2回続けて正解で外す） */
export function recordMistake(q, ok, learner, storage = ls(), today = todayKey()) {
  const next = applyMistakeAnswer(loadMistakes(learner, storage), { id: q.key, domain: `g${q.item.id.slice(1, 2)}` }, ok, today);
  try {
    storage.setItem(learnerKey(MISTAKES_KEY, learner), JSON.stringify(next));
  } catch (e) {
    // 保存できなくてもテストは続ける
  }
}

/** 今日の復習（期限の来た問題）を item の一覧から組み立てる */
export function dueQuestions(items, learner, storage = ls(), today = todayKey()) {
  const byId = new Map(items.map((it) => [it.id, it]));
  return dueMistakeIds(loadMistakes(learner, storage), today)
    .map((key) => {
      const [id, type] = key.split(":");
      const it = byId.get(id);
      return it && (type === "write" || type === "read") ? makeQuestion(it, type) : null;
    })
    .filter(Boolean);
}

export function loadResults(learner, storage = ls()) {
  const v = readJson(storage, learnerKey(RESULTS_KEY, learner));
  return v && Array.isArray(v.results) ? v.results : [];
}

export function saveResult(result, learner, storage = ls(), now = new Date()) {
  const rec = { ...result, at: now.toISOString() };
  const list = [rec, ...loadResults(learner, storage)].slice(0, MAX_RESULTS);
  try {
    storage.setItem(learnerKey(RESULTS_KEY, learner), JSON.stringify({ version: 1, results: list }));
  } catch (e) {
    return null;
  }
  return rec;
}

/** 単元ごとの最新・最高 { unitId: { last, best, count } } */
export function unitSummary(results, grade) {
  const out = {};
  results
    .filter((r) => r.grade === grade && r.unit)
    .forEach((r) => {
      const u = out[r.unit] || (out[r.unit] = { last: r.percent, best: r.percent, count: 0 });
      u.count += 1;
      u.best = Math.max(u.best, r.percent);
    });
  return out;
}
