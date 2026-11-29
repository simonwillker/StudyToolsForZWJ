/* ============================================================
   同期を項目ごとに合わせるテスト（v1.50.0〜、ブラウザ・通信なし）

   1. 記録の種類ごとの合わせ方（mergeRecordValue / mergeRecords）
      英検の学習記録・錯題本・模試／単語テストの結果、Sapix の学習記録・錯題本・まとめテスト、
      Claude 認定の学習記録・錯題本・模試・頻出単語・聞いた記録、旧復習リスト、キーまるごとの記録
   2. 2 台の端末と GitHub（にせもの）で syncNow を通した動き
      移行（base なし）・同時に解く・卒業・送信の失敗・競合・古い版の端末・移行前の控え
   ============================================================ */

import assert from "node:assert/strict";
import { mergeRecordValue, merge3, NO_BASE, deepEqual, stableStringify } from "../src/syncMerge.js";
import { mergeRecords, syncNow, setSyncConfig, _setBaseStoreForTest, _syncLearnerForTest, getPreMergeSnapshot, localRecords } from "../src/cloudSync.js";
import { memoryBaseStore, baseKeyOf } from "../src/syncBaseStore.js";

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const J = (x) => JSON.stringify(x);
const P = (s) => JSON.parse(s);
/** 合わせた結果（文字列）を読む */
const M = (key, b, l, r, newer = "local") => {
  const out = mergeRecordValue(key, b === undefined ? undefined : b === null ? null : J(b), J(l), J(r), newer);
  return out == null ? out : P(out);
};

console.log("\n同期を項目ごとに合わせるテスト\n");
console.log("1. 記録の種類ごとの合わせ方");

/* ---------- 英検の学習記録 ---------- */

const eBase = {
  levels: { 3: { vocab: { attempted: 10, correct: 7, lastStudied: "2026-11-28T10:00:00.000Z", history: [{ itemId: "v3-001", correct: true, at: "2026-11-28T10:00:00.000Z" }] } } },
  daily: { "2026-11-28": { attempted: 10, correct: 7 } },
  updatedAt: "2026-11-28T10:00:00.000Z",
};
// iPad：2 問（1 正解）
const eIpad = {
  levels: { 3: { vocab: { attempted: 12, correct: 8, lastStudied: "2026-11-29T09:01:00.000Z", history: [
    { itemId: "v3-003", correct: false, at: "2026-11-29T09:01:00.000Z" },
    { itemId: "v3-002", correct: true, at: "2026-11-29T09:00:00.000Z" },
    { itemId: "v3-001", correct: true, at: "2026-11-28T10:00:00.000Z" },
  ] } } },
  daily: { "2026-11-28": { attempted: 10, correct: 7 }, "2026-11-29": { attempted: 2, correct: 1 } },
  updatedAt: "2026-11-29T09:01:00.000Z",
};
// iPhone：3 問（3 正解）、べつの級も 1 問
const eIphone = {
  levels: {
    3: { vocab: { attempted: 13, correct: 10, lastStudied: "2026-11-29T09:30:00.000Z", history: [
      { itemId: "v3-012", correct: true, at: "2026-11-29T09:30:00.000Z" },
      { itemId: "v3-011", correct: true, at: "2026-11-29T09:20:00.000Z" },
      { itemId: "v3-010", correct: true, at: "2026-11-29T08:50:00.000Z" },
      { itemId: "v3-001", correct: true, at: "2026-11-28T10:00:00.000Z" },
    ] } },
    pre2: { grammar: { attempted: 1, correct: 0, lastStudied: "2026-11-29T09:31:00.000Z", history: [{ itemId: "g-1", correct: false, at: "2026-11-29T09:31:00.000Z" }] } },
  },
  daily: { "2026-11-28": { attempted: 10, correct: 7 }, "2026-11-29": { attempted: 4, correct: 3 } },
  updatedAt: "2026-11-29T09:31:00.000Z",
};

await test("英検の学習記録：2 台で解いた数を足し、履歴は両方を新しい順に（base あり）", () => {
  const m = M("eikenProgressV1", eBase, eIpad, eIphone);
  const v = m.levels[3].vocab;
  assert.equal(v.attempted, 15, "10 + 2 + 3");
  assert.equal(v.correct, 11, "7 + 1 + 3");
  assert.equal(v.lastStudied, "2026-11-29T09:30:00.000Z");
  assert.deepEqual(v.history.map((h) => h.itemId), ["v3-012", "v3-011", "v3-003", "v3-002", "v3-010", "v3-001"]);
  assert.deepEqual(m.levels.pre2, eIphone.levels.pre2, "片方だけの級も残る");
  assert.deepEqual(m.daily["2026-11-29"], { attempted: 6, correct: 4 }, "その日の数も足す（base に無い日は 0 から）");
  assert.deepEqual(m.daily["2026-11-28"], { attempted: 10, correct: 7 });
  assert.equal(m.updatedAt, "2026-11-29T09:31:00.000Z");
});

await test("英検の学習記録：base が無い（移行時）は消さない側（回数は大きいほう、履歴は両方）", () => {
  const m = M("eikenProgressV1", undefined, eIpad, eIphone);
  const v = m.levels[3].vocab;
  assert.equal(v.attempted, 13);
  assert.equal(v.correct, 10);
  assert.equal(v.history.length, 6, "どちらの答えの履歴も消えない");
  assert.deepEqual(m.daily["2026-11-29"], { attempted: 4, correct: 3 });
  assert.ok(m.levels.pre2);
});

await test("合わせた結果は入れかえても同じ・もう一度合わせても変わらない", () => {
  const a = M("eikenProgressV1", eBase, eIpad, eIphone);
  const b = M("eikenProgressV1", eBase, eIphone, eIpad);
  assert.equal(stableStringify(a.levels), stableStringify(b.levels));
  assert.equal(stableStringify(a.daily), stableStringify(b.daily));
  // 合わせた結果を両方が持ったあと（base＝結果）は何も変わらない
  assert.deepEqual(M("eikenProgressV1", a, a, a), a);
  // 片方だけが進んだら、そのまま
  assert.deepEqual(M("eikenProgressV1", eBase, eBase, eIpad), eIpad);
  assert.deepEqual(M("eikenProgressV1", eBase, eIpad, eBase), eIpad);
});

await test("結果が片方と同じ中身なら、その文字列をそのまま返す（並び順だけで送り直さない）", () => {
  const ipadStr = J(eIpad);
  assert.equal(mergeRecordValue("eikenProgressV1", J(eBase), ipadStr, J(eBase), "remote"), ipadStr);
});

/* ---------- 錯題本（英検・Sapix・Claude 認定は同じ形の項目） ---------- */

const entry = (o) => ({ domain: "vocab", addedAt: "2026-11-25", lastAt: "2026-11-25", due: "2026-11-26", streak: 0, corrects: 0, wrongCount: 1, ...o });
const mBase = { version: 1, migratedReview: true, levels: { 3: { items: { "vocab:a": entry(), "vocab:b": entry(), "vocab:c": entry() } } } };

await test("英検の錯題本：片方で卒業した問題は消える（もう片方が触っていなければ）", () => {
  const ipad = P(J(mBase));
  delete ipad.levels[3].items["vocab:a"]; // 2 回続けて正解で卒業
  const m = M("eikenMistakesV1", mBase, ipad, mBase);
  assert.deepEqual(Object.keys(m.levels[3].items).sort(), ["vocab:b", "vocab:c"]);
});

await test("英検の錯題本：卒業した問題をもう片方でまたまちがえたら残す", () => {
  const ipad = P(J(mBase));
  delete ipad.levels[3].items["vocab:a"];
  const iphone = P(J(mBase));
  iphone.levels[3].items["vocab:a"] = entry({ lastAt: "2026-11-29", due: "2026-11-30", wrongCount: 2 });
  const m = M("eikenMistakesV1", mBase, ipad, iphone);
  assert.equal(m.levels[3].items["vocab:a"].wrongCount, 2);
});

await test("英検の錯題本：両方で足した問題はどちらも残り、同じ問題は最後に答えたほう（1 問まるごと）", () => {
  const ipad = P(J(mBase));
  ipad.levels[3].items["vocab:x"] = entry({ addedAt: "2026-11-29", lastAt: "2026-11-29" });
  ipad.levels[3].items["vocab:b"] = entry({ lastAt: "2026-11-27", due: "2026-11-30", streak: 1, corrects: 1 });
  const iphone = P(J(mBase));
  iphone.levels[3].items["vocab:y"] = entry({ addedAt: "2026-11-29", lastAt: "2026-11-29" });
  iphone.levels[3].items["vocab:b"] = entry({ lastAt: "2026-11-29", due: "2026-11-30", streak: 0, wrongCount: 2 });
  iphone.levels.pre2 = { items: { "grammar:g1": entry({ domain: "grammar" }) } };
  const m = M("eikenMistakesV1", mBase, ipad, iphone);
  assert.deepEqual(Object.keys(m.levels[3].items).sort(), ["vocab:a", "vocab:b", "vocab:c", "vocab:x", "vocab:y"]);
  assert.deepEqual(m.levels[3].items["vocab:b"], iphone.levels[3].items["vocab:b"], "streak や corrects を混ぜない");
  assert.ok(m.levels.pre2.items["grammar:g1"]);
});

await test("錯題本：同じ日に両方で答えたら、答えた回数の多いほう", () => {
  const l = { version: 1, migratedReview: true, items: { q1: entry({ lastAt: "2026-11-29", wrongCount: 1, corrects: 1, streak: 1 }) } };
  const r = { version: 1, migratedReview: true, items: { q1: entry({ lastAt: "2026-11-29", wrongCount: 3 }) } };
  assert.equal(M("ccaofMistakesV1", { version: 1, migratedReview: true, items: {} }, l, r).items.q1.wrongCount, 3);
});

await test("錯題本：base が無いときは両方の問題を残す（卒業した問題が戻ることはあるが、消えることはない）", () => {
  const ipad = P(J(mBase));
  delete ipad.levels[3].items["vocab:a"];
  ipad.levels[3].items["vocab:x"] = entry();
  const m = M("eikenMistakesV1", undefined, ipad, mBase);
  assert.deepEqual(Object.keys(m.levels[3].items).sort(), ["vocab:a", "vocab:b", "vocab:c", "vocab:x"]);
});

/* ---------- テスト結果の一覧 ---------- */

await test("英検の模試・単語テストの結果：両方の回を新しい順に（同じ回は 1 つ）", () => {
  const r0 = { examMode: "full", correct: 20, total: 30, at: "2026-11-27T10:00:00.000Z" };
  const rA = { examMode: "full", correct: 25, total: 30, at: "2026-11-29T10:00:00.000Z" };
  const rB = { examMode: "full", correct: 22, total: 30, at: "2026-11-28T10:00:00.000Z" };
  const base = { levels: { 3: [r0] }, updatedAt: r0.at };
  const m = M("eikenTestResultsV1", base, { levels: { 3: [rA, r0] }, updatedAt: rA.at }, { levels: { 3: [rB, r0] }, updatedAt: rB.at });
  assert.deepEqual(m.levels[3], [rA, rB, r0]);
  assert.equal(m.updatedAt, rA.at);
  const v = M("eikenVocabTestResultsV1", undefined, { levels: { pre2: [rA] } }, { levels: { pre2: [rB], 3: [r0] } });
  assert.deepEqual(v.levels.pre2, [rA, rB]);
  assert.deepEqual(v.levels[3], [r0]);
});

await test("Claude 認定の模試の結果（一覧そのもの）：両方の回を残す", () => {
  const a = { finishedAt: "2026-11-29T01:00:00.000Z", total: 60, correct: 45 };
  const b = { finishedAt: "2026-11-28T01:00:00.000Z", total: 60, correct: 40 };
  const c = { finishedAt: "2026-11-20T01:00:00.000Z", total: 60, correct: 30 };
  assert.deepEqual(M("ccarfExamResultsV1", [c], [a, c], [b, c]), [a, b, c]);
  assert.deepEqual(M("ccarfExamResultsV1", undefined, [a], [b]), [a, b]);
});

await test("一覧：片方でリセット（空）にしたら、base にあった回は消え、そのあとの回は残る", () => {
  const old = { at: "2026-11-01T00:00:00.000Z", correct: 1 };
  const fresh = { at: "2026-11-29T00:00:00.000Z", correct: 9 };
  const m = M("sapixMathTestResultsV1", { version: 1, results: [old] }, { version: 1, results: [] }, { version: 1, results: [fresh, old] });
  assert.deepEqual(m.results, [fresh]);
});

/* ---------- Sapix の学習記録 ---------- */

await test("Sapix の学習記録：単元・問題ごとの回数を足し、最後の結果は新しいほう・最高点は高いほう", () => {
  const base = { units: { u1: { attempted: 20, correct: 15, lastAt: "2026-11-28T00:00:00.000Z", items: { q1: { seen: 1, correct: 1, last: "o" } }, lastRun: { correct: 15, total: 20, at: "2026-11-28T00:00:00.000Z" }, bestRun: { correct: 15, total: 20 } } }, daily: {} };
  const l = P(J(base));
  Object.assign(l.units.u1, { attempted: 40, correct: 33, lastAt: "2026-11-29T01:00:00.000Z", lastRun: { correct: 18, total: 20, at: "2026-11-29T01:00:00.000Z" }, bestRun: { correct: 18, total: 20 } });
  l.units.u1.items.q1 = { seen: 2, correct: 1, last: "x" };
  l.daily["2026-11-29"] = { attempted: 20, correct: 18 };
  const r = P(J(base));
  Object.assign(r.units.u1, { attempted: 21, correct: 15, lastAt: "2026-11-29T02:00:00.000Z", lastRun: { correct: 12, total: 20, at: "2026-11-29T02:00:00.000Z" } });
  r.units.u1.items.q2 = { seen: 1, correct: 0, last: "x" };
  r.units.u2 = { attempted: 5, correct: 5, lastAt: "2026-11-29T02:00:00.000Z", items: {} };
  r.daily["2026-11-29"] = { attempted: 1, correct: 0 };
  const m = M("sapixMathProgressV1", base, l, r, "remote");
  assert.equal(m.units.u1.attempted, 41);
  assert.equal(m.units.u1.correct, 33);
  assert.equal(m.units.u1.lastAt, "2026-11-29T02:00:00.000Z");
  assert.deepEqual(m.units.u1.items, { q1: { seen: 2, correct: 1, last: "x" }, q2: { seen: 1, correct: 0, last: "x" } });
  assert.deepEqual(m.units.u1.lastRun, r.units.u1.lastRun, "最後の結果は新しいほう");
  assert.deepEqual(m.units.u1.bestRun, { correct: 18, total: 20 }, "最高点は高いほう");
  assert.ok(m.units.u2);
  assert.deepEqual(m.daily["2026-11-29"], { attempted: 21, correct: 18 });
});

await test("Sapix：片方でリセットしたら、もう片方が base のままの分は消える", () => {
  const base = { units: { u1: { attempted: 20, correct: 15, items: {} } }, daily: { "2026-11-28": { attempted: 20, correct: 15 } } };
  const reset = { units: {}, daily: {} };
  assert.deepEqual(M("sapixG5MathProgressV1", base, reset, base), reset);
  // リセットのあと、もう片方で 2 問解いていたら、その 2 問は残る
  const r = P(J(base));
  r.units.u1.attempted = 22;
  r.units.u1.correct = 16;
  const m = M("sapixG5MathProgressV1", base, reset, r);
  assert.equal(m.units.u1.attempted, 2);
  assert.equal(m.units.u1.correct, 1);
});

/* ---------- Claude 認定 ---------- */

await test("Claude 認定の学習記録：ドメイン・問題ごとの回数を足す", () => {
  const base = { domains: { D1: { attempted: 5, correct: 3, items: { a: { seen: 1, correct: 1 } } } }, daily: {} };
  const l = { domains: { D1: { attempted: 7, correct: 4, items: { a: { seen: 2, correct: 1 }, b: { seen: 1, correct: 1 } } } }, daily: { "2026-11-29": { attempted: 2, correct: 1 } } };
  const r = { domains: { D1: { attempted: 6, correct: 4, items: { a: { seen: 1, correct: 1 }, c: { seen: 1, correct: 1 } } }, D2: { attempted: 1, correct: 0, items: { z: { seen: 1, correct: 0 } } } }, daily: { "2026-11-29": { attempted: 1, correct: 1 } } };
  const m = M("ccarfProgressV1", base, l, r);
  assert.deepEqual(m.domains.D1, { attempted: 8, correct: 5, items: { a: { seen: 2, correct: 1 }, b: { seen: 1, correct: 1 }, c: { seen: 1, correct: 1 } } });
  assert.ok(m.domains.D2);
  assert.deepEqual(m.daily["2026-11-29"], { attempted: 3, correct: 2 });
});

await test("頻出単語：回数は足し、復習リストは 1 語まるごと、覚えて外した語は消える", () => {
  const base = { words: { w1: { seen: 2, correct: 1, streak: 0, lastAt: "2026-11-28T00:00:00.000Z" } }, review: { w1: { wrongCount: 1, streak: 1, lastWrongAt: "2026-11-28T00:00:00.000Z" }, w2: { wrongCount: 1, streak: 0, lastWrongAt: "2026-11-27T00:00:00.000Z" } }, updatedAt: "2026-11-28T00:00:00.000Z" };
  const l = P(J(base));
  l.words.w1 = { seen: 3, correct: 2, streak: 1, lastAt: "2026-11-29T01:00:00.000Z" };
  delete l.review.w1; // 2 回続けて正解で外れた
  l.updatedAt = "2026-11-29T01:00:00.000Z";
  const r = P(J(base));
  r.words.w1 = { seen: 3, correct: 1, streak: 0, lastAt: "2026-11-29T00:30:00.000Z" };
  r.review.w3 = { wrongCount: 1, streak: 0, lastWrongAt: "2026-11-29T00:31:00.000Z" };
  r.updatedAt = "2026-11-29T00:31:00.000Z";
  const m = M("ccaofVocabV1", base, l, r);
  assert.equal(m.words.w1.seen, 4);
  assert.equal(m.words.w1.correct, 2);
  assert.equal(m.words.w1.lastAt, "2026-11-29T01:00:00.000Z");
  assert.deepEqual(Object.keys(m.review).sort(), ["w2", "w3"]);
});

await test("聞いた記録：回数（n・日ごとの数）を足す", () => {
  const base = { items: { q1: { n: 1, lastAt: "2026-11-28T00:00:00.000Z" } }, lessons: {}, words: {}, daily: {}, updatedAt: null };
  const l = { items: { q1: { n: 2, lastAt: "2026-11-29T00:00:00.000Z" } }, lessons: {}, words: {}, daily: { "2026-11-29": { items: 1, lessons: 0, words: 0 } }, updatedAt: "2026-11-29T00:00:00.000Z" };
  const r = { items: { q1: { n: 3, lastAt: "2026-11-29T01:00:00.000Z" } }, lessons: { L1: { n: 1, lastAt: "2026-11-29T01:00:00.000Z" } }, words: {}, daily: { "2026-11-29": { items: 2, lessons: 1, words: 0 } }, updatedAt: "2026-11-29T01:00:00.000Z" };
  const m = M("ccdvfListenV1", base, l, r);
  assert.equal(m.items.q1.n, 4);
  assert.deepEqual(m.daily["2026-11-29"], { items: 3, lessons: 1, words: 0 });
  assert.ok(m.lessons.L1);
});

await test("旧復習リスト（id の一覧）：両方で足した id は残り、片方で外した id は消える", () => {
  const base = { D1: ["a", "b"] };
  assert.deepEqual(M("ccaofReviewV1", base, { D1: ["b"] }, { D1: ["a", "b", "c"] }), { D1: ["b", "c"] });
});

await test("キーまるごとの記録（受験中の状態・声の設定）と JSON でない値は合わせない（新しいほうを使う）", () => {
  assert.equal(mergeRecordValue("ccaofExamInProgressV1", undefined, J({ i: 1 }), J({ i: 2 }), "local"), null);
  assert.equal(mergeRecordValue("ccaofVoiceV1", undefined, J({ name: "a" }), J({ name: "b" }), "local"), null);
  assert.equal(mergeRecordValue("eikenProgressV1", undefined, "abc", J({}), "local"), null);
  assert.equal(mergeRecordValue("eikenProgressV1", undefined, J([1]), J({}), "local"), null);
  const out = mergeRecords(
    { ccaofExamInProgressV1: { t: 5, v: J({ i: 1 }) } },
    { ccaofExamInProgressV1: { t: 9, v: J({ i: 2 }) } },
    { ccaofExamInProgressV1: J({ i: 0 }) }
  );
  assert.equal(out.ccaofExamInProgressV1.v, J({ i: 2 }));
});

await test("mergeRecords：中身を合わせ、時刻は新しいほう。消した記録（v: null）は今までどおり時刻で決める", () => {
  const out = mergeRecords(
    { eikenProgressV1: { t: 100, v: J(eIpad) }, ccaofProgressV1: { t: 300, v: null } },
    { eikenProgressV1: { t: 200, v: J(eIphone) }, ccaofProgressV1: { t: 250, v: J({ domains: {}, daily: {} }) } },
    { eikenProgressV1: J(eBase) }
  );
  assert.equal(out.eikenProgressV1.t, 200);
  assert.equal(P(out.eikenProgressV1.v).levels[3].vocab.attempted, 15);
  assert.equal(out.ccaofProgressV1.v, null, "新しいリセットが勝つ");
});

await test("merge3 の基本：片方だけの変更・消した項目・base 不明", () => {
  const ctx = { baseKey: "x", newer: "local" };
  assert.deepEqual(merge3({ a: 1, b: 2 }, { a: 1 }, { a: 1, b: 2 }, [], ctx), { a: 1 }, "消した項目は消える");
  assert.deepEqual(merge3(NO_BASE, { a: 1 }, { a: 1, b: 2 }, [], ctx), { a: 1, b: 2 }, "base 不明なら残す");
  assert.deepEqual(merge3({ s: "x" }, { s: "y" }, { s: "z" }, [], { baseKey: "x", newer: "remote" }), { s: "z" }, "それ以外の値は新しいほう");
  assert.equal(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), true);
});

/* ============================================================
   2. 2 台の端末と GitHub（にせもの）
   ============================================================ */

console.log("\n2. 2 台の端末と GitHub（にせもの）で同期");

class FakeStorage {
  constructor(init = {}) {
    this.m = new Map(Object.entries(init));
  }
  get length() {
    return this.m.size;
  }
  key(i) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k) {
    return this.m.has(k) ? this.m.get(k) : null;
  }
  setItem(k, v) {
    this.m.set(k, String(v));
  }
  removeItem(k) {
    this.m.delete(k);
  }
}

/** GitHub の Contents API のにせもの。files：path → { sha, text } */
function fakeGitHub() {
  const files = new Map();
  let shaN = 0;
  const gh = { files, puts: 0, failNextPut: null, beforeNextPut: null, log: [] };
  const res = (status, body, text) => ({ status, ok: status >= 200 && status < 300, json: async () => body, text: async () => text ?? JSON.stringify(body) });
  gh.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const m = u.pathname.match(/^\/repos\/[^/]+\/[^/]+(\/contents\/(.+))?$/);
    if (!m) return res(404, {});
    if (!m[1]) return res(200, {}); // リポジトリはある
    const path = decodeURIComponent(m[2]);
    if ((init.method || "GET") === "GET") {
      const f = files.get(path);
      if (!f) return res(404, {});
      return res(200, { sha: f.sha, size: f.text.length, content: Buffer.from(f.text, "utf8").toString("base64") });
    }
    // PUT
    gh.log.push(path);
    if (gh.beforeNextPut) {
      const fn = gh.beforeNextPut;
      gh.beforeNextPut = null;
      await fn();
    }
    if (gh.failNextPut) {
      const kind = gh.failNextPut;
      gh.failNextPut = null;
      if (kind === "network") throw new TypeError("Failed to fetch");
    }
    const body = JSON.parse(init.body);
    const cur = files.get(path);
    if (cur && body.sha !== cur.sha) return res(cur && !body.sha ? 422 : 409, {});
    if (!cur && body.sha) return res(409, {});
    gh.puts += 1;
    const text = Buffer.from(body.content, "base64").toString("utf8");
    files.set(path, { sha: `sha${++shaN}`, text });
    if (gh.crashAfterPut) {
      // 送れたが、その直後にアプリが止まった（このあとの処理が行われない）
      gh.crashAfterPut = false;
      throw new Error("app killed");
    }
    return res(200, {});
  };
  gh.read = (learner = "ZWJ") => {
    const f = files.get(`progress/${learner}.json`);
    return f ? JSON.parse(f.text) : null;
  };
  return gh;
}

const gh = fakeGitHub();
globalThis.fetch = gh.fetch;
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true, writable: true });

function makeDevice(name, init = {}) {
  return { name, storage: new FakeStorage(init), base: memoryBaseStore() };
}

/** その端末で何かする（localStorage と base の置き場を切りかえる） */
function on(dev) {
  globalThis.window = { localStorage: dev.storage };
  _setBaseStoreForTest(dev.base);
}

async function sync(dev) {
  on(dev);
  const r = await syncNow();
  assert.equal(r.ok, true, `${dev.name} の同期：${r.message}`);
  return r;
}

/** アプリと同じように書き、同期の時刻（meta）も残す */
function write(dev, key, value, t) {
  on(dev);
  dev.storage.setItem(key, typeof value === "string" ? value : J(value));
  const meta = JSON.parse(dev.storage.getItem("studyToolsSyncMetaV1") || "{}");
  meta[key] = t;
  dev.storage.setItem("studyToolsSyncMetaV1", J(meta));
}
const read = (dev, key) => {
  const v = dev.storage.getItem(key);
  return v == null ? v : P(v);
};

const CFG = { owner: "me", repo: "StudyToolsData", token: "x" };

// v1.48 までの同期で、キーごとに新しいほうを使っていた状態（GitHub は iPhone の版）
const oldRemote = {
  format: "studytools-sync",
  version: 1,
  learner: "ZWJ",
  updatedAt: "2026-11-29T00:00:00.000Z",
  keys: { eikenProgressV1: { t: 1000, v: J(eIphone) }, eikenMistakesV1: { t: 1000, v: J(mBase) } },
};
gh.files.set("progress/ZWJ.json", { sha: "sha0", text: J(oldRemote) });

const ipad = makeDevice("iPad", { eikenProgressV1: J(eIpad), studyToolsSyncMetaV1: J({ eikenProgressV1: 900 }) });
const iphone = makeDevice("iPhone", { eikenProgressV1: J(eIphone), eikenMistakesV1: J(mBase), studyToolsSyncMetaV1: J({ eikenProgressV1: 1000, eikenMistakesV1: 1000 }) });
on(ipad);
setSyncConfig(CFG);
on(iphone);
setSyncConfig(CFG);

await test("移行：v1.48 の GitHub の記録はそのまま読め、iPad だけの答えも消えない（base なし＝消さない側）", async () => {
  await sync(ipad);
  const v = read(ipad, "eikenProgressV1").levels[3].vocab;
  assert.equal(v.history.length, 6, "iPad の 2 問と iPhone の 3 問の履歴がどちらも残る");
  assert.ok(read(ipad, "eikenMistakesV1"), "iPad に無かった錯題本も入る");
  const remote = gh.read();
  assert.equal(remote.format, "studytools-sync");
  assert.equal(remote.version, 1, "ファイルの形は変えない（古い版の端末も読める）");
  assert.ok(remote.keys.eikenProgressV1.t >= 1000 && typeof remote.keys.eikenProgressV1.v === "string");
  assert.equal(P(remote.keys.eikenProgressV1.v).levels[3].vocab.history.length, 6);
});

await test("移行前の控え：この端末の記録を 1 回だけ残し、GitHub にも before-item-merge を 1 回だけ作る", async () => {
  on(ipad);
  const snap = await getPreMergeSnapshot();
  assert.equal(snap.format, "studytools-sync-premerge");
  assert.equal(P(snap.learners.ZWJ.eikenProgressV1.v).levels[3].vocab.attempted, 12, "移行前の iPad の記録");
  assert.equal(snap.learners.ZWJ.eikenMistakesV1, undefined);
  const backup = JSON.parse(gh.files.get("progress/before-item-merge/ZWJ.json").text);
  assert.equal(P(backup.keys.eikenProgressV1.v).levels[3].vocab.attempted, 13, "移行前の GitHub（iPhone の版）");
  // もう一度同期しても控えは上書きしない
  write(ipad, "eikenProgressV1", { ...read(ipad, "eikenProgressV1"), updatedAt: "2026-11-29T23:00:00.000Z" }, 5000);
  await sync(ipad);
  on(ipad);
  assert.equal(P((await getPreMergeSnapshot()).learners.ZWJ.eikenProgressV1.v).levels[3].vocab.attempted, 12);
  // 2 台目の移行でも GitHub の控えは最初のまま
  await sync(iphone);
  assert.equal(P(JSON.parse(gh.files.get("progress/before-item-merge/ZWJ.json").text).keys.eikenProgressV1.v).levels[3].vocab.attempted, 13);
  on(iphone);
  assert.equal(P((await getPreMergeSnapshot()).learners.ZWJ.eikenProgressV1.v).levels[3].vocab.attempted, 13, "iPhone の控えは iPhone の移行前");
  assert.ok(ipad.base.map.get(baseKeyOf("ZWJ")), "同期のあとは base を覚えている");
});

/** その端末で英検 3級 単語を n 問解いたことにする */
function answer(dev, n, correct, t, idPrefix) {
  on(dev);
  const p = read(dev, "eikenProgressV1");
  const v = p.levels[3].vocab;
  for (let i = 0; i < n; i += 1) {
    v.attempted += 1;
    if (i < correct) v.correct += 1;
    v.history.unshift({ itemId: `${idPrefix}-${i}`, correct: i < correct, at: new Date(t + i).toISOString() });
  }
  p.daily["2026-11-30"] = p.daily["2026-11-30"] || { attempted: 0, correct: 0 };
  p.daily["2026-11-30"].attempted += n;
  p.daily["2026-11-30"].correct += correct;
  write(dev, "eikenProgressV1", p, t);
}

await test("2 台で同時に解く：どちらの答えも数に入り、両方の端末と GitHub が同じになる", async () => {
  const before = read(ipad, "eikenProgressV1").levels[3].vocab;
  assert.deepEqual(read(iphone, "eikenProgressV1"), read(ipad, "eikenProgressV1"), "前提：そろっている");
  answer(ipad, 3, 2, Date.parse("2026-11-30T09:00:00Z"), "ipad");
  answer(iphone, 4, 4, Date.parse("2026-11-30T09:05:00Z"), "iphone");
  await sync(ipad);
  await sync(iphone);
  await sync(ipad);
  const a = read(ipad, "eikenProgressV1");
  const b = read(iphone, "eikenProgressV1");
  assert.deepEqual(a, b);
  assert.deepEqual(P(gh.read().keys.eikenProgressV1.v), a);
  assert.equal(a.levels[3].vocab.attempted, before.attempted + 7);
  assert.equal(a.levels[3].vocab.correct, before.correct + 6);
  assert.deepEqual(a.daily["2026-11-30"], { attempted: 7, correct: 6 });
  assert.equal(a.levels[3].vocab.history.filter((h) => /^(ipad|iphone)-/.test(h.itemId)).length, 7);
});

await test("何度同期しても数が増えない（二重に数えない）", async () => {
  const snap = read(ipad, "eikenProgressV1");
  for (let i = 0; i < 3; i += 1) {
    await sync(ipad);
    await sync(iphone);
  }
  assert.deepEqual(read(ipad, "eikenProgressV1"), snap);
  assert.deepEqual(read(iphone, "eikenProgressV1"), snap);
});

await test("錯題本：iPad で卒業した問題は iPhone からも消え、生き返らない", async () => {
  const ms = read(ipad, "eikenMistakesV1");
  delete ms.levels[3].items["vocab:a"];
  write(ipad, "eikenMistakesV1", ms, 9000);
  await sync(ipad);
  await sync(iphone);
  await sync(ipad);
  assert.equal(read(iphone, "eikenMistakesV1").levels[3].items["vocab:a"], undefined);
  assert.equal(read(ipad, "eikenMistakesV1").levels[3].items["vocab:a"], undefined);
  assert.ok(read(ipad, "eikenMistakesV1").levels[3].items["vocab:b"]);
});

await test("送れなかった（通信が切れた）あとでも、二重に数えない", async () => {
  const before = read(ipad, "eikenProgressV1").levels[3].vocab.attempted;
  answer(ipad, 2, 1, Date.parse("2026-11-30T10:00:00Z"), "ipad2");
  gh.failNextPut = "network";
  on(ipad);
  const r = await syncNow();
  assert.equal(r.ok, false, "1 回目は失敗");
  answer(iphone, 1, 1, Date.parse("2026-11-30T10:01:00Z"), "iphone2");
  await sync(iphone);
  await sync(ipad);
  await sync(iphone);
  assert.equal(read(ipad, "eikenProgressV1").levels[3].vocab.attempted, before + 3);
  assert.deepEqual(read(ipad, "eikenProgressV1"), read(iphone, "eikenProgressV1"));
});

await test("送れた直後にアプリが止まっても、次の同期で二重に数えない（GitHub の pushes で確かめる）", async () => {
  const before = read(ipad, "eikenProgressV1").levels[3].vocab.attempted;
  answer(ipad, 2, 1, Date.parse("2026-11-30T10:30:00Z"), "ipadK");
  gh.crashAfterPut = true;
  on(ipad);
  assert.equal((await syncNow()).ok, false);
  assert.equal(P(gh.read().keys.eikenProgressV1.v).levels[3].vocab.attempted, before + 2, "GitHub には届いている");
  assert.ok(Object.keys(gh.read().pushes || {}).length >= 1, "端末ごとの世代を書いている");
  answer(iphone, 3, 3, Date.parse("2026-11-30T10:31:00Z"), "iphoneK");
  await sync(iphone);
  await sync(ipad);
  await sync(iphone);
  assert.equal(read(ipad, "eikenProgressV1").levels[3].vocab.attempted, before + 5);
  assert.deepEqual(read(ipad, "eikenProgressV1"), read(iphone, "eikenProgressV1"));
});

await test("競合（送る直前にほかの端末が書いた）：読み直して合わせ、どちらの答えも残る", async () => {
  const before = read(ipad, "eikenProgressV1").levels[3].vocab.attempted;
  answer(ipad, 2, 2, Date.parse("2026-11-30T11:00:00Z"), "ipad3");
  answer(iphone, 5, 0, Date.parse("2026-11-30T11:01:00Z"), "iphone3");
  // iPad が読んでから送るまでのあいだに、iPhone の同期が割りこんで先に書く
  gh.beforeNextPut = async () => {
    const saved = { win: globalThis.window };
    on(iphone);
    await _syncLearnerForTest(CFG, "ZWJ");
    on(ipad);
    globalThis.window = saved.win;
  };
  const putsBefore = gh.log.length;
  await sync(ipad);
  assert.ok(gh.log.length - putsBefore >= 2, "1 回目は競合で送り直した");
  await sync(iphone);
  await sync(ipad);
  assert.equal(read(ipad, "eikenProgressV1").levels[3].vocab.attempted, before + 7);
  assert.deepEqual(read(ipad, "eikenProgressV1"), read(iphone, "eikenProgressV1"));
});

await test("新しい端末（記録なし）：GitHub の記録をそのまま取り込む", async () => {
  const pc = makeDevice("PC");
  on(pc);
  setSyncConfig(CFG);
  await sync(pc);
  assert.deepEqual(read(pc, "eikenProgressV1"), read(ipad, "eikenProgressV1"));
  assert.deepEqual(read(pc, "eikenMistakesV1"), read(ipad, "eikenMistakesV1"));
});

await test("base を覚えられない端末（IndexedDB なし）でも、記録は消えない", async () => {
  const noBase = { get: async () => null, set: async () => false };
  const old = makeDevice("古い iPhone", { eikenProgressV1: J(read(ipad, "eikenProgressV1")), studyToolsSyncMetaV1: J({ eikenProgressV1: 1 }) });
  old.base = noBase;
  on(old);
  setSyncConfig(CFG);
  answer(old, 2, 2, Date.parse("2026-11-30T12:00:00Z"), "old");
  const before = read(ipad, "eikenProgressV1").levels[3].vocab.attempted;
  await sync(old);
  await sync(ipad);
  const h = read(ipad, "eikenProgressV1").levels[3].vocab.history;
  assert.equal(h.filter((x) => /^old-/.test(x.itemId)).length, 2);
  assert.ok(read(ipad, "eikenProgressV1").levels[3].vocab.attempted >= before + 2 - 0);
});

await test("ほかの勉強者の記録は混ざらない", async () => {
  write(ipad, "eikenProgressV1::ZY", { levels: {}, daily: {}, updatedAt: null }, 1);
  await sync(ipad);
  assert.equal(gh.read("ZY").keys.eikenProgressV1.v, J({ levels: {}, daily: {}, updatedAt: null }));
  on(ipad);
  assert.deepEqual(Object.keys(localRecords("ZY")), ["eikenProgressV1"]);
});

console.log(`\n✅ ${passed} 件すべて成功\n`);
