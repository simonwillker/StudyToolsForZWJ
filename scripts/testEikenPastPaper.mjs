/* ============================================================
   英検の過去問（自分で用意した問題）の答案と採点のテスト（v1.55.0〜）

   - 答案の形は模擬テストのデータの本番の問題数から作る（準2級：筆記 29・リスニング 30、第1部は 3 択）
   - 番号は筆記・リスニングそれぞれ通し番号
   - 正解が登録された問題だけを採点、大問ごとの正答率、まちがえた・答えていない問題
   - 正解の登録・採点の記録は勉強者ごと、同期・バックアップの対象（eiken…）。下書きは端末だけ（同期しない）
   - PDF・音声はこの記録に入らない
   ============================================================ */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

register(
  "data:text/javascript," +
    encodeURIComponent(`
      export async function resolve(spec, ctx, next) {
        if ((spec.startsWith("./") || spec.startsWith("../")) && !/\\.[a-z]+$/.test(spec)) {
          try { return await next(spec + ".js", ctx); } catch (e) { /* fallthrough */ }
        }
        return next(spec, ctx);
      }
    `)
);

const mem = new Map();
globalThis.window = {
  localStorage: {
    get length() { return mem.size; },
    key: (i) => [...mem.keys()][i] ?? null,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
};

const P = await import("../src/eikenPastPaper.js");
const { parseRecordKey } = await import("../src/cloudSync.js");
const { BACKUP_KEYS } = await import("../src/eikenBackup.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const pre2 = JSON.parse(readFileSync(new URL("../src/data/eikenTest/pre2.json", import.meta.url), "utf8"));
const fmt = P.answerFormat(pre2);

console.log("\n英検の過去問（答案と採点）のテスト\n");

test("準2級の答案の形：筆記 15・5・2・7（29問）、リスニング 10・10・10（30問）、第1部は 3 択", () => {
  assert.deepEqual(fmt.map((s) => s.count), [15, 5, 2, 7, 10, 10, 10]);
  assert.equal(fmt.filter((s) => s.phase === "written").reduce((n, s) => n + s.count, 0), 29);
  assert.equal(fmt.filter((s) => s.phase === "listening").reduce((n, s) => n + s.count, 0), 30);
  assert.deepEqual(fmt.map((s) => s.choices), [4, 4, 4, 4, 3, 4, 4]);
  assert.ok(!fmt.some((s) => /ライティング/.test(s.title)), "ライティングは採点しない");
});

test("番号は筆記・リスニングそれぞれ通し番号（筆記 (1)〜(29)、リスニング No.1〜No.30）", () => {
  assert.equal(fmt[0].qids[0], "w1");
  assert.equal(fmt[1].qids[0], "w16");
  assert.equal(fmt[3].qids.at(-1), "w29");
  assert.equal(fmt[4].qids[0], "l1");
  assert.equal(fmt[6].qids.at(-1), "l30");
  assert.equal(P.qLabel("w16"), "(16)");
  assert.equal(P.qLabel("l21"), "No.21");
  assert.equal(P.allQids(fmt).length, 59);
});

test("回の一覧：使う回だけ（2026-2・2026-1・2025-3）、記録の残る回は消さない", () => {
  assert.deepEqual(P.roundList().map((r) => r.id), ["2026-2", "2026-1", "2025-3"]);
  assert.equal(P.roundList()[0].label, "2026年度 第2回");
  // 外した回でも記録・ファイルがあれば、新しい順にまぜて出す（重複なし、変な id は出さない）
  assert.deepEqual(P.roundList(["2023-1", "2026-1", "x"]).map((r) => r.id), ["2026-2", "2026-1", "2025-3", "2023-1"]);
  const store = { rounds: { "pre2:2024-2": { key: { w1: 1 } }, "pre2:2022-1": { key: {}, attempts: [] }, "3:2023-3": { attempts: [{ percent: 50 }] } } };
  assert.deepEqual(P.roundsWithRecords(store, "pre2"), ["2024-2"]);
  assert.deepEqual(P.roundsWithRecords(store, "3"), ["2023-3"]);
  assert.equal(P.roundLabel("2025-2"), "2025年度 第2回");
});

test("採点：正解が登録された問題だけ、大問ごと、まちがい・未解答", () => {
  const key = { w1: 2, w2: 3, w16: 1, l1: 3, l2: 1 };
  const ans = { w1: 2, w2: 1, l1: 3 };
  const g = P.grade(fmt, key, ans);
  assert.equal(g.total, 5);
  assert.equal(g.correct, 2);
  assert.equal(g.percent, 40);
  assert.deepEqual(g.wrong, ["w2", "w16", "l2"]);
  assert.deepEqual(g.unanswered, ["w16", "l2"]);
  assert.deepEqual(g.sections.map((s) => [s.part, s.correct, s.total]), [["筆記 1", 1, 2], ["筆記 2", 0, 1], ["リスニング 第1部", 1, 2]]);
  assert.equal(P.grade(fmt, {}, ans).total, 0);
  assert.equal(P.keyCount(fmt, { ...key, w99: 1, w3: 7 }), 5, "範囲外の番号・選択肢は数えない");
});

test("正解の登録と採点の記録：勉強者ごと・級と回ごと、20 回まで", () => {
  P.setKeyAnswer("pre2", "2025-1", "w1", 2, "ZWJ");
  P.setKeyAnswer("pre2", "2025-1", "w2", 4, "ZWJ");
  P.setKeyAnswer("pre2", "2025-1", "w2", null, "ZWJ");
  let s = P.loadStore("ZWJ");
  assert.deepEqual(P.getRound(s, "pre2", "2025-1").key, { w1: 2 });
  assert.deepEqual(P.getRound(s, "pre2", "2025-2").key, {});
  assert.deepEqual(P.getRound(P.loadStore("ZY"), "pre2", "2025-1").key, {}, "ほかの勉強者とは別");
  for (let i = 0; i < 22; i += 1) P.saveAttempt("pre2", "2025-1", { w1: 2 }, P.grade(fmt, { w1: 2 }, { w1: 2 }), "ZWJ");
  s = P.loadStore("ZWJ");
  assert.equal(P.getRound(s, "pre2", "2025-1").attempts.length, 20);
  assert.equal(P.getRound(s, "pre2", "2025-1").attempts[0].percent, 100);
});

test("下書きは端末だけ（同期しない）、記録は同期とバックアップの対象", () => {
  P.saveDraft("pre2", "2025-1", { w1: 3 }, "ZWJ");
  assert.deepEqual(P.loadDraft("pre2", "2025-1", "ZWJ"), { w1: 3 });
  P.saveDraft("pre2", "2025-1", {}, "ZWJ");
  assert.deepEqual(P.loadDraft("pre2", "2025-1", "ZWJ"), {});
  assert.equal(parseRecordKey(P.DRAFT_KEY), null);
  assert.deepEqual(parseRecordKey(P.STORAGE_KEY), { base: "eikenPastPaperV1", learner: "ZWJ" });
  assert.ok(BACKUP_KEYS.includes(P.STORAGE_KEY));
  const saved = window.localStorage.getItem(P.STORAGE_KEY);
  assert.ok(!/blob|pdf|mp3/i.test(saved), "ファイルの中身は記録に入らない");
});

test("壊れた記録でも止まらない", () => {
  window.localStorage.setItem("eikenPastPaperV1::Guest", "{oops");
  assert.deepEqual(P.loadStore("Guest").rounds, {});
  assert.deepEqual(P.answerFormat(null), []);
});

test("まとめ入力：番号の並びを順に当てはめる（(1)・No.1 などは読みとばす、第1部は 1〜3）", () => {
  const w = P.parseAnswerString(fmt, "written", "2 3 1 4\n(5) 2 (6) 1");
  assert.deepEqual(w.entries, { w1: 2, w2: 3, w3: 1, w4: 4, w5: 2, w6: 1 });
  assert.equal(w.count, 6);
  assert.equal(w.expected, 29);
  assert.deepEqual(P.parseAnswerString(fmt, "written", "2314").entries, { w1: 2, w2: 3, w3: 1, w4: 4 });
  assert.deepEqual(P.parseAnswerString(fmt, "written", "1. 3, 2. 4、３").entries, { w1: 3, w2: 4, w3: 3 }, "1. などの番号と全角数字");
  const l = P.parseAnswerString(fmt, "listening", "No.1 3 No.2 4 No.3 1");
  assert.deepEqual(l.entries, { l1: 3, l3: 1 });
  assert.equal(l.errors.length, 1, "第1部に 4 は入らない");
  assert.match(l.errors[0], /No\.2/);
  const many = P.parseAnswerString(fmt, "listening", "1".repeat(31));
  assert.equal(many.count, 30);
  assert.match(many.errors[0], /31 個/);
  P.setKeyBulk("pre2", "2024-3", { ...w.entries, ...l.entries }, "ZY");
  assert.equal(P.keyCount(fmt, P.getRound(P.loadStore("ZY"), "pre2", "2024-3").key), 8);
});

console.log(`\n✅ ${passed} 件すべて成功\n`);
