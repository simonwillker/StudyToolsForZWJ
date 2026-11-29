/* ============================================================
   トップの「きょうやること」のテスト（v1.51.0〜、ブラウザなし）

   - 勉強者ごとに、使えるアプリの今日の復習だけを数える（ZWJ：英検・Sapix、ZY：Claude 認定）
   - きょうが期限（期限切れも含む）だけ。あすの分は数えない
   - 英検の使わなくなった問題（準2級の旧 500 語）は数えない
   - ZWJ 以外は名前つきのキー
   - きょうの予定（スケジュール）の件数と完了・進行中
   - 読むだけで、何も書きこまない
   ============================================================ */

import assert from "node:assert/strict";
import { register } from "node:module";

/* src/ の import は拡張子を省いている（vite 用）。node でも読めるよう .js を補う（testEikenReview.mjs と同じ） */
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
const { buildTodayPlan, countDue } = await import("../src/todayPlan.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const TODAY = "2026-11-30";
const LEVELS = [
  { level: "pre2", levelLabel: "準2級" },
  { level: "3", levelLabel: "3級" },
  { level: "5", levelLabel: "5級" },
];
const COURSES = [
  { grade: 4, subjectId: "math", subjectLabel: "算数", mistakesKey: "sapixMathMistakesV1" },
  { grade: 4, subjectId: "rika", subjectLabel: "理科", mistakesKey: "sapixRikaMistakesV1" },
];
const CERTS = [
  { id: "ccaof", code: "CCAO-F", prefix: "ccaof", status: "ready" },
  { id: "ccarf", code: "CCAR-F", prefix: "ccarf", status: "ready" },
  { id: "ccarp", code: "CCAR-P", prefix: "ccarp", status: "soon" },
];

const e = (due) => ({ due, streak: 0, corrects: 0, wrongCount: 1 });

function storageOf(obj) {
  const m = new Map(Object.entries(obj).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  const reads = [];
  return { m, reads, read: (k) => (reads.push(k), m.has(k) ? m.get(k) : null) };
}

const data = {
  eikenMistakesV1: {
    version: 1,
    migratedReview: true,
    levels: {
      pre2: { items: { "vocab::vpre2-0001": e("2026-11-30"), "vocab::vpre2-0002": e("2026-11-28"), "vocab::vpre2-001": e("2026-11-01"), "grammar::g1": e("2026-12-01") } },
      3: { items: { "vocab::v3-001": e("2026-11-29") } },
      5: { items: { "vocab::v5-001": e("2026-12-05") } },
    },
  },
  sapixMathMistakesV1: { version: 1, migratedReview: true, items: { q1: e("2026-11-30"), q2: e("2026-11-30"), q3: e("2026-12-02") } },
  sapixRikaMistakesV1: { version: 1, migratedReview: true, items: {} },
  ccaofMistakesV1: { version: 1, items: { a: e("2026-11-30") } },
  "ccaofMistakesV1::ZY": { version: 1, items: { a: e("2026-11-30"), b: e("2026-11-20"), c: e("2026-12-30") } },
  "ccarfMistakesV1::ZY": { version: 1, items: { x: e("2026-11-29") } },
  "ccarpMistakesV1::ZY": { version: 1, items: { x: e("2026-11-29") } },
  scheduleV1: {
    version: 1,
    days: {
      "2026-11-30": { items: [
        { id: "1", title: "英検 単語", status: "done", subject: "eiken", u: 1 },
        { id: "2", title: "Sapix 算数", status: "doing", subject: "sapix", u: 1 },
        { id: "3", title: "読書", status: "todo", subject: "other", u: 1 },
      ] },
      "2026-12-01": { items: [{ id: "4", title: "あした", status: "todo", u: 1 }] },
    },
    removed: {},
  },
};

console.log("\nきょうやることのテスト\n");

test("ZWJ：英検と Sapix の今日の復習（期限切れも含む・あすの分と旧 500 語は数えない）", () => {
  const s = storageOf(data);
  const p = buildTodayPlan({ learner: "ZWJ", read: s.read, today: TODAY, eikenLevels: LEVELS, sapixCourses: COURSES, certs: CERTS });
  assert.deepEqual(p.review.eiken, [
    { level: "pre2", label: "準2級", due: 2 },
    { level: "3", label: "3級", due: 1 },
  ]);
  assert.deepEqual(p.review.sapix, [{ grade: 4, subject: "math", label: "4年 算数", due: 2 }]);
  assert.deepEqual(p.review.claudeCert, [], "ZWJ は Claude 認定を使わない");
  assert.equal(p.reviewTotal, 5);
  assert.equal(p.empty, false);
});

test("ZWJ：きょうの予定の件数・完了・進行中（ほかの日は入れない）", () => {
  const p = buildTodayPlan({ learner: "ZWJ", read: storageOf(data).read, today: TODAY, eikenLevels: LEVELS, sapixCourses: COURSES, certs: CERTS });
  assert.equal(p.schedule.total, 3);
  assert.equal(p.schedule.done, 1);
  assert.equal(p.schedule.doing, 1);
  assert.deepEqual(p.schedule.items.map((x) => x.title), ["英検 単語", "Sapix 算数", "読書"]);
});

test("ZY：Claude 認定だけ（名前つきのキー・準備中の資格は数えない）", () => {
  const p = buildTodayPlan({ learner: "ZY", read: storageOf(data).read, today: TODAY, eikenLevels: LEVELS, sapixCourses: COURSES, certs: CERTS });
  assert.deepEqual(p.review.eiken, []);
  assert.deepEqual(p.review.sapix, []);
  assert.deepEqual(p.review.claudeCert, [
    { cert: "ccaof", label: "CCAO-F", due: 2 },
    { cert: "ccarf", label: "CCAR-F", due: 1 },
  ]);
  assert.equal(p.schedule.total, 0, "ZY の予定は scheduleV1::ZY（無い）");
});

test("Guest：記録が無ければ空", () => {
  const p = buildTodayPlan({ learner: "Guest", read: storageOf(data).read, today: TODAY, eikenLevels: LEVELS, sapixCourses: COURSES, certs: CERTS });
  assert.equal(p.reviewTotal, 0);
  assert.equal(p.empty, true);
});

test("壊れたデータでも止まらない・何も書きこまない", () => {
  const s = storageOf({ eikenMistakesV1: "{oops", sapixMathMistakesV1: { items: null }, scheduleV1: "null", ccaofMistakesV1: { items: { a: { due: 5 } } } });
  const p = buildTodayPlan({ learner: "Guest", read: s.read, today: TODAY, eikenLevels: LEVELS, sapixCourses: COURSES, certs: CERTS });
  assert.equal(p.empty, true);
  const p2 = buildTodayPlan({ learner: "ZWJ", read: s.read, today: TODAY, eikenLevels: LEVELS, sapixCourses: COURSES, certs: CERTS });
  assert.equal(p2.reviewTotal, 0);
  assert.equal(s.m.size, 4, "読むだけ");
});

test("countDue：期限の文字列で比べる", () => {
  assert.equal(countDue({ a: { due: "2026-11-30" }, b: { due: "2026-12-01" }, c: {} }, TODAY), 1);
  assert.equal(countDue(null, TODAY), 0);
});

console.log(`\n✅ ${passed} 件すべて成功\n`);
