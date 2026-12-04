/* ============================================================
   英検の面接（二次試験）練習のテスト（v1.58.0〜）
   - データ：準2級のカード 10 枚、必要な項目、イラスト A は 5 人、id の重複なし
   - 質問文・解答例の取り出し、音読の一致度 → ○△×、合計
   - 記録は勉強者ごと・10 回まで、質問ごとの平均、同期・バックアップの対象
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
  localStorage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
};

const I = await import("../src/eikenInterview.js");
const { parseRecordKey } = await import("../src/cloudSync.js");
const { BACKUP_KEYS } = await import("../src/eikenBackup.js");
const data = JSON.parse(readFileSync(new URL("../src/data/eikenInterview/pre2.json", import.meta.url), "utf8"));

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log("\n英検の面接練習のテスト\n");

test("準2級のカード：10 枚、必要な項目、イラスト A は 5 人、id の重複なし", () => {
  assert.equal(data.cards.length, 10);
  assert.equal(new Set(data.cards.map((c) => c.id)).size, 10);
  data.cards.forEach((c) => {
    ["title", "passage", "q1", "a1", "a2", "picB", "a3", "q4", "a4", "q5", "a5yes", "a5no"].forEach((k) => assert.ok(c[k], `${c.id} ${k}`));
    assert.equal(c.picA.length, 5, `${c.id} picA`);
    assert.match(c.q1, /^According to the passage/, `${c.id} q1`);
    assert.equal(c.a2.split(/(?<=\.)\s+/).length, 5, `${c.id} No.2 は 5 人ぶん`);
    const words = c.passage.split(/\s+/).length;
    assert.ok(words >= 40 && words <= 70, `${c.id} 本文 ${words}語`);
  });
  assert.equal(data.format.length, 7);
});

test("質問文と解答例：No.2・No.3 は決まった言い方、No.5 は Yes/No の 2 つ", () => {
  const c = data.cards[0];
  assert.equal(I.questionText(c, "q1"), c.q1);
  assert.match(I.questionText(c, "q2"), /Picture A/);
  assert.match(I.questionText(c, "q3"), /Picture B/);
  assert.deepEqual(I.modelAnswers(c, "q5"), [c.a5yes, c.a5no]);
});

test("音読の一致度 → ○△×、合計（12 点満点）", () => {
  assert.equal(I.readMark(90), 2);
  assert.equal(I.readMark(70), 1);
  assert.equal(I.readMark(30), 0);
  assert.equal(I.readMark(null), null);
  assert.equal(I.totalOf({ read: 2, q1: 2, q2: 1, q3: 0, q4: 2, q5: 1 }), 8);
});

test("記録：勉強者ごと・10 回まで、範囲外の点は直す、質問ごとの平均", () => {
  for (let i = 0; i < 11; i += 1) I.saveResult("pre2", "ipre2-01", { read: 2, q1: 2, q2: 1, q3: 0, q4: 5, q5: -1 }, { q1: "By showing videos." }, "ZWJ");
  const st = I.loadStore("ZWJ");
  const a = I.attemptsOf(st, "ipre2-01");
  assert.equal(a.length, 10);
  assert.deepEqual(a[0].marks, { read: 2, q1: 2, q2: 1, q3: 0, q4: 2, q5: 0 });
  assert.equal(a[0].total, 7);
  assert.equal(a[0].max, 12);
  assert.equal(I.attemptsOf(I.loadStore("ZY"), "ipre2-01").length, 0);
  const sum = I.summary(st, data.cards);
  assert.equal(sum.done, 1);
  assert.equal(sum.byStep.q2, 1);
  assert.equal(sum.byStep.q3, 0);
});

test("同期・英検のバックアップの対象", () => {
  assert.deepEqual(parseRecordKey(I.STORAGE_KEY), { base: "eikenInterviewV1", learner: "ZWJ" });
  assert.ok(BACKUP_KEYS.includes(I.STORAGE_KEY));
});

console.log(`\n✅ ${passed} 件すべて成功\n`);
