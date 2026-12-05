/* ============================================================
   小学漢字テストのテスト（v1.61.0〜）
   - データ：6年の配当漢字 191 字すべて、言葉に漢字を含む、例文に【言葉】、読みはひらがな、id・漢字の重複なし、20 単元
   - 問題：書き取り（―線はひらがな、答えは漢字）・読み（―線は漢字、答えはひらがな）、まぜる
   - 判定：読みはカタカナ・空白を許す、書き取りの入力は送りがなまで一致
   - 錯題本：まちがえた問題が今日の復習（翌日）に、2 回続けて正解で外れる。結果の保存・単元ごと
   - 同期の対象（kanji…）、ZWJ・Guest が使える、きょうやることに漢字の復習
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

const K = await import("../src/kanjiStudy.js");
const { parseRecordKey } = await import("../src/cloudSync.js");
const { canUseApp } = await import("../src/learner.js");
const { buildTodayPlan } = await import("../src/todayPlan.js");
const data = JSON.parse(readFileSync(new URL("../src/data/kanji/g6.json", import.meta.url), "utf8"));

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const G6 = "胃異遺域宇映延沿恩我灰拡革閣割株干巻看簡危机揮貴疑吸供胸郷勤筋系敬警劇激穴券絹権憲源厳己呼誤后孝皇紅降鋼刻穀骨困砂座済裁策冊蚕至私姿視詞誌磁射捨尺若樹収宗就衆従縦縮熟純処署諸除承将傷障蒸針仁垂推寸盛聖誠舌宣専泉洗染銭善奏窓創装層操蔵臓存尊退宅担探誕段暖値宙忠著庁頂腸潮賃痛敵展討党糖届難乳認納脳派拝背肺俳班晩否批秘俵腹奮並陛閉片補暮宝訪亡忘棒枚幕密盟模訳郵優預幼欲翌乱卵覧裏律臨朗論";

console.log("\n小学漢字テストのテスト\n");

test("6年のデータ：配当漢字 191 字すべて・重複なし・言葉と例文と読みの形・20 単元", () => {
  assert.equal(data.items.length, 191);
  assert.deepEqual([...data.items.map((x) => x.kanji)].sort(), [...G6].sort());
  assert.equal(new Set(data.items.map((x) => x.id)).size, 191);
  data.items.forEach((x) => {
    assert.ok(x.word.includes(x.kanji), `${x.id} ${x.word}`);
    assert.equal(K.splitSentence(x.sentence).target, x.word, `${x.id} 例文に【${x.word}】`);
    assert.match(x.reading, /^[ぁ-ゖー]+$/, `${x.id} 読み`);
  });
  assert.equal(data.units.length, 20);
  assert.equal(data.units.flatMap((u) => u.items).length, 191);
});

test("学校のプリントの範囲：5 単元・60 語、例文に【言葉】、読みはひらがな、id は p6-、配当表とは別", () => {
  assert.equal(data.printUnits.length, 5);
  assert.equal(data.printItems.length, 60);
  assert.equal(data.printUnits.flatMap((u) => u.items).length, 60);
  assert.equal(new Set(data.printItems.map((x) => x.id)).size, 60);
  data.printItems.forEach((x) => {
    assert.match(x.id, /^p6-\d{3}$/);
    assert.equal(K.splitSentence(x.sentence).target, x.word, x.id);
    assert.match(x.reading, /^[ぁ-ゖー]+$/, x.id);
    assert.ok(x.word.includes(x.kanji), x.id);
  });
  const ids = new Set(data.printItems.map((x) => x.id));
  data.items.forEach((x) => assert.ok(!ids.has(x.id)));
});

test("問題の形：書き取りは―線がひらがな・答えは漢字、読みはその逆、まぜるは交互", () => {
  const it = data.items.find((x) => x.word === "捨てる");
  const w = K.makeQuestion(it, "write");
  assert.deepEqual([w.shown, w.answer, w.key], ["すてる", "捨てる", `${it.id}:write`]);
  const r = K.makeQuestion(it, "read");
  assert.deepEqual([r.shown, r.answer], ["捨てる", "すてる"]);
  const qs = K.buildQuestions(data.items.slice(0, 10), "mix", 6, () => 0.5);
  assert.equal(qs.length, 6);
  assert.deepEqual(qs.map((q) => q.type), ["write", "read", "write", "read", "write", "read"]);
  assert.equal(K.buildQuestions(data.items.slice(0, 10), "write", 0).length, 10, "0 は全部");
});

test("判定：読みはカタカナ・空白も可、書き取りの入力は送りがなまで一致", () => {
  const it = data.items.find((x) => x.word === "捨てる");
  assert.equal(K.checkTyped(K.makeQuestion(it, "read"), "すてる"), true);
  assert.equal(K.checkTyped(K.makeQuestion(it, "read"), " ステル "), true);
  assert.equal(K.checkTyped(K.makeQuestion(it, "read"), "すて"), false);
  assert.equal(K.checkTyped(K.makeQuestion(it, "write"), "捨てる"), true);
  assert.equal(K.checkTyped(K.makeQuestion(it, "write"), "捨る"), false, "送りがながちがう");
  assert.equal(K.checkTyped(K.makeQuestion(it, "write"), ""), false);
});

test("錯題本：まちがいは翌日の今日の復習に、期限後に 2 回続けて正解で外れる", () => {
  const it = data.items[0];
  const q = K.makeQuestion(it, "write");
  K.recordMistake(q, false, "ZWJ", undefined, "2026-12-04");
  assert.equal(K.dueQuestions(data.items, "ZWJ", undefined, "2026-12-04").length, 0, "当日はまだ");
  const due = K.dueQuestions(data.items, "ZWJ", undefined, "2026-12-05");
  assert.deepEqual(due.map((x) => x.key), [q.key]);
  assert.equal(due[0].type, "write");
  K.recordMistake(q, true, "ZWJ", undefined, "2026-12-05");
  assert.equal(K.dueQuestions(data.items, "ZWJ", undefined, "2026-12-07").length, 0, "1 回正解で 3 日後へ");
  K.recordMistake(q, true, "ZWJ", undefined, "2026-12-08");
  assert.equal(Object.keys(K.loadMistakes("ZWJ").items).length, 0, "2 回続けて正解で外れる");
  assert.equal(Object.keys(K.loadMistakes("ZY").items).length, 0, "勉強者ごと");
});

test("結果：新しい順・50 回まで、単元ごとの前回と最高", () => {
  for (let i = 0; i < 52; i += 1) K.saveResult({ grade: 6, unit: "u01", correct: i % 10, total: 10, percent: (i % 10) * 10 }, "Guest");
  const r = K.loadResults("Guest");
  assert.equal(r.length, 50);
  const s = K.unitSummary(r, 6);
  assert.equal(s.u01.last, 10);
  assert.equal(s.u01.best, 90);
  assert.equal(s.u01.count, 50);
});

test("同期の対象・使える人・きょうやることに漢字の復習", () => {
  assert.deepEqual(parseRecordKey("kanjiMistakesV1"), { base: "kanjiMistakesV1", learner: "ZWJ" });
  assert.deepEqual(parseRecordKey("kanjiResultsV1::Guest"), { base: "kanjiResultsV1", learner: "Guest" });
  assert.equal(canUseApp("ZWJ", "kanji"), true);
  assert.equal(canUseApp("Guest", "kanji"), true);
  assert.equal(canUseApp("ZY", "kanji"), false);
  const store = { kanjiMistakesV1: JSON.stringify({ version: 1, items: { "k6-001:write": { due: "2026-12-04" }, "k6-002:read": { due: "2026-12-09" } } }) };
  const p = buildTodayPlan({ learner: "ZWJ", read: (k) => store[k] ?? null, today: "2026-12-04" });
  assert.deepEqual(p.review.kanji, [{ grade: 6, label: "6年", due: 1 }]);
  assert.equal(p.reviewTotal, 1);
  const store2 = { kanjiMistakesV1: JSON.stringify({ version: 1, items: { "k6-001:write": { due: "2026-12-04" }, "p6-003:read": { due: "2026-12-01" } } }) };
  const p2 = buildTodayPlan({ learner: "ZWJ", read: (k) => store2[k] ?? null, today: "2026-12-04" });
  assert.deepEqual(p2.review.kanji, [{ grade: 6, label: "6年", due: 2 }], "プリントの範囲の復習も数える");
  const pq = K.makeQuestion(data.printItems[2], "read");
  K.recordMistake(pq, false, "ZY", undefined, "2026-12-04");
  assert.deepEqual(K.dueQuestions([...data.items, ...data.printItems], "ZY", undefined, "2026-12-05").map((q) => q.key), [pq.key]);
});

console.log(`\n✅ ${passed} 件すべて成功\n`);
