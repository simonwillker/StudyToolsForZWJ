/* ============================================================
   勉強履歴の「まちがえた問題」のテスト（v1.64.0〜）
   - recordStudy にまちがえた問題の中身（問題・自分の答え・正しい答え）を渡すと、その回の misses に残る
   - 正解の問題・中身のない記録は残さない。長い文は切る。1 回 100 問まで
   - 同期で 2 台の履歴を合わせても misses が消えない
   - 各アプリの missDetail：英検の単語テスト・模擬テスト、Sapix（選択・数・分数・記述）、小学漢字、Claude 認定
   ============================================================ */

import assert from "node:assert/strict";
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

const { recordStudy, newStudySession, getDailySummaries, MAX_MISSES, makeMiss } = await import("../src/studyLog.js");
const { mergeStudyLog } = await import("../src/cloudSync.js");
const { vocabMissDetail } = await import("../src/eikenVocabTest.js");
const sapix = await import("../src/sapixStudy.js");
const kanji = await import("../src/kanjiStudy.js");
const cert = await import("../src/claudeCert/missDetail.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

test("まちがえた問題だけ、問題・自分の答え・正しい答えを残す", () => {
  mem.clear();
  newStudySession();
  recordStudy("英検マスター", "準2級 単語・熟語", true, { q: "apple", a: "りんご", c: "りんご" });
  recordStudy("英検マスター", "準2級 単語・熟語", false, { q: "borrow", a: "貸す", c: "借りる" });
  recordStudy("英検マスター", "準2級 単語・熟語", false); // 中身なし（古い呼び方）
  recordStudy("英検マスター", "準2級 単語・熟語", false, { q: "  lend ", a: "借りる", c: "貸す" });
  const [day] = getDailySummaries();
  const s = day.sessions[0];
  assert.equal(s.marks, "oxxx");
  assert.deepEqual(s.misses, [
    { n: 2, q: "borrow", a: "貸す", c: "借りる" },
    { n: 4, q: "lend", a: "借りる", c: "貸す" },
  ]);
});

test("長い文は切り、1 回 100 問まで", () => {
  mem.clear();
  newStudySession();
  for (let i = 0; i < MAX_MISSES + 20; i += 1) recordStudy("Sapix", "まとめテスト", false, { q: "あ".repeat(300), a: "1", c: "2" });
  const s = getDailySummaries()[0].sessions[0];
  assert.equal(s.attempted, MAX_MISSES + 20);
  assert.equal(s.misses.length, MAX_MISSES);
  assert.ok(s.misses[0].q.length <= 120 && s.misses[0].q.endsWith("…"));
  assert.equal(makeMiss(1, { q: "", a: "", c: "" }), null);
  assert.equal(makeMiss(1, null), null);
});

test("同期で合わせても misses が残る", () => {
  const a = { days: { "2026-12-05": { sessions: [{ app: "小学漢字", label: "6年", startAt: "2026-12-05T01:00:00.000Z", endAt: "x", attempted: 2, correct: 1, marks: "ox", misses: [{ n: 2, q: "q", a: "x", c: "y" }] }] } } };
  const b = { days: { "2026-12-05": { sessions: [{ app: "英検マスター", label: "3級", startAt: "2026-12-05T02:00:00.000Z", endAt: "x", attempted: 1, correct: 1, marks: "o" }] } } };
  const out = JSON.parse(mergeStudyLog(JSON.stringify(a), JSON.stringify(b)));
  const s = out.days["2026-12-05"].sessions.find((x) => x.app === "小学漢字");
  assert.deepEqual(s.misses, [{ n: 2, q: "q", a: "x", c: "y" }]);
});

test("英検の単語テスト：意味・つづり・未回答", () => {
  const word = { id: "w1", word: "borrow", meaning: "借りる" };
  const en2ja = { wordId: "w1", kind: "en2ja", choices: [{ text: "貸す" }, { text: "借りる", correct: true }] };
  assert.deepEqual(vocabMissDetail(en2ja, 0, word), { q: "borrow", a: "貸す", c: "借りる" });
  assert.deepEqual(vocabMissDetail({ wordId: "w1", kind: "spell" }, "borow", word), { q: "借りる", a: "borow", c: "borrow" });
  assert.deepEqual(vocabMissDetail({ wordId: "w1", kind: "ja2en", choices: [] }, null, word), { q: "借りる", a: "（未回答）", c: "borrow" });
});

test("Sapix：選択・数・分数・記述", () => {
  assert.deepEqual(sapix.missDetail({ type: "choice", q: "どれ？", choices: ["ア", "イ"], answer: 1 }, { choice: 0 }), { q: "どれ？", a: "ア", c: "イ" });
  assert.deepEqual(sapix.missDetail({ type: "number", q: "何cm？", answer: 12, unit: "cm" }, { value: "13" }), { q: "何cm？", a: "13 cm", c: "12 cm" });
  assert.deepEqual(sapix.missDetail({ type: "fraction", q: "計算", answer: "19/12" }, { whole: "1", n: "6", d: "12" }), { q: "計算", a: "1と6/12", c: "1と7/12" });
  assert.deepEqual(sapix.missDetail({ type: "fraction", q: "計算", answer: "3/4" }, {}), { q: "計算", a: "（未回答）", c: "3/4" });
  assert.deepEqual(sapix.missDetail({ type: "text", q: "読み", accepted: ["けいさん"] }, { value: "けいざん" }), { q: "読み", a: "けいざん", c: "けいさん" });
});

test("小学漢字：線の部分を［ ］で、手書きは（手書き）", () => {
  const item = { id: "k6-001", word: "営業", reading: "えいぎょう", sentence: "店は朝から【営業】している。" };
  const w = kanji.makeQuestion(item, "write");
  assert.deepEqual(kanji.missDetail(w, { image: "data:image/png;base64,xx" }), { q: "書き：店は朝から［えいぎょう］している。", a: "（手書き）", c: "営業" });
  const r = kanji.makeQuestion(item, "read");
  assert.deepEqual(kanji.missDetail(r, { text: "えいごう" }), { q: "読み：店は朝から［営業］している。", a: "えいごう", c: "えいぎょう" });
  assert.equal(kanji.missDetail(r, undefined).a, "（答えなし）");
});

test("Claude 認定：選んだ選択肢と正解（複数選択は ／ でつなぐ）", () => {
  const q = { stem: "Which?", choices: [{ text: "A", correct: true }, { text: "B" }, { text: "C", correct: true }] };
  assert.deepEqual(cert.missDetail(q, [1]), { q: "Which?", a: "B", c: "A ／ C" });
  assert.equal(cert.missDetail(q, []).a, "（未回答）");
});

test("1日の回は新しい順（降順）、第N回は古い順に数える、内訳なしは最後", () => {
  mem.clear();
  const mk = (label, h) => ({ app: "英検マスター", label, startAt: `2026-12-10T0${h}:00:00.000Z`, endAt: `2026-12-10T0${h}:10:00.000Z`, attempted: 1, correct: 1, marks: "o" });
  mem.set("studyLogV1", JSON.stringify({ days: { "2026-12-10": { sessions: [mk("単語", 1), mk("文法", 2), mk("単語", 3)] } } }));
  const s = getDailySummaries()[0].sessions;
  assert.deepEqual(s.map((x) => `${x.label}${x.round}`), ["単語2", "文法1", "単語1"]);
});

console.log(`\n勉強履歴（まちがえた問題）：${passed} 件 OK`);
