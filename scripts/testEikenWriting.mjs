/* ============================================================
   英検のライティング練習のテスト（v1.57.0〜）

   - データ：準2級の Eメール・意見論述 各 20 題、id の重複なし、解答例は語数の範囲内（Eメール 40〜50・意見論述 50〜60）
   - 自動チェック：語数・質問 2 つ・書き出し・結び／意見・理由 2 つ・まとめ
   - 自己採点 4 観点 × 4 点、記録は勉強者ごと・10 回まで、同期・バックアップの対象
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

const W = await import("../src/eikenWriting.js");
const { parseRecordKey } = await import("../src/cloudSync.js");
const { BACKUP_KEYS } = await import("../src/eikenBackup.js");
const data = JSON.parse(readFileSync(new URL("../src/data/eikenWriting/pre2.json", import.meta.url), "utf8"));

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log("\n英検のライティング練習のテスト\n");

test("準2級のデータ：Eメール 20・意見論述 20、id の重複なし、必要な項目がある", () => {
  assert.equal(data.prompts.filter((p) => p.kind === "email").length, 20);
  assert.equal(data.prompts.filter((p) => p.kind === "opinion").length, 20);
  assert.equal(new Set(data.prompts.map((p) => p.id)).size, 40);
  data.prompts.forEach((p) => {
    ["topic", "model", "modelJa"].forEach((k) => assert.ok(p[k], `${p.id} ${k}`));
    assert.ok(Array.isArray(p.points) && p.points.length, `${p.id} points`);
    if (p.kind === "email") assert.ok(p.underline, `${p.id} underline`);
  });
  assert.ok(data.guide.email.steps.length && data.guide.opinion.steps.length && data.phrases.length >= 10);
});

test("解答例はすべて語数の範囲内で、自動チェックを全部満たす", () => {
  data.prompts.forEach((p) => {
    assert.equal(W.wordStatus(p.kind, W.countWords(p.model)), "ok", `${p.id}: ${W.countWords(p.model)}語`);
    const bad = W.autoChecks(p.kind, p.model).filter((c) => !c.ok);
    assert.deepEqual(bad.map((c) => c.id), [], `${p.id} の解答例が自動チェックを満たさない`);
  });
});

test("語数の数え方（短縮形・数字は 1 語）", () => {
  assert.equal(W.countWords("I'm happy. It's 20 minutes, isn't it?"), 7);
  assert.equal(W.countWords(""), 0);
  assert.equal(W.wordStatus("email", 39), "under");
  assert.equal(W.wordStatus("opinion", 61), "over");
});

test("自動チェック：足りないところを見つける", () => {
  const e = W.autoChecks("email", "Hi! That is nice. What do you eat?");
  assert.deepEqual(e.filter((c) => !c.ok).map((c) => c.id).sort(), ["closing", "questions", "words"].sort());
  const o = W.autoChecks("opinion", "Yes. Uniforms are good because they are cheap.");
  assert.deepEqual(o.filter((c) => !c.ok).map((c) => c.id).sort(), ["conclusion", "opinion", "reasons", "words"]);
});

test("自己採点と記録：4 観点 × 4 点、勉強者ごと・10 回まで、まとめ", () => {
  const sc = { content: 4, structure: 3, vocabulary: 3, grammar: 2 };
  assert.equal(W.totalScore(sc), 12);
  for (let i = 0; i < 12; i += 1) W.saveAttempt("pre2", "wpre2-e01", "email", "text", sc, "ZWJ");
  const st = W.loadStore("ZWJ");
  assert.equal(W.attemptsOf(st, "wpre2-e01").length, 10);
  assert.equal(W.attemptsOf(W.loadStore("ZY"), "wpre2-e01").length, 0);
  const sum = W.summary(st, data.prompts);
  assert.deepEqual(sum.email, { done: 1, total: 20, avg: 12 });
  assert.equal(sum.opinion.done, 0);
  assert.equal(sum.byCriterion.grammar, 2);
});

test("同期・英検のバックアップの対象", () => {
  assert.deepEqual(parseRecordKey(W.STORAGE_KEY), { base: "eikenWritingV1", learner: "ZWJ" });
  assert.ok(BACKUP_KEYS.includes(W.STORAGE_KEY));
  assert.equal(parseRecordKey("studyToolsWritingDraftV1::ZWJ::wpre2-e01"), null, "下書きは端末だけ");
});

console.log(`\n✅ ${passed} 件すべて成功\n`);
