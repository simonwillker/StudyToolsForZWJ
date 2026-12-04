/* ============================================================
   英検の弱点まとめのテスト（v1.59.0〜）
   - 大問の名前 → 分野（語い・文法／会話文／長文／リスニング／ライティング）
   - 練習（最近の 50 問）・模擬テスト／過去問（最近の 5 回、その級だけ）・ライティング・面接を分野ごとに合計
   - 10 問未満の分野は判定しない、いちばん低い分野（70% 未満）を弱点に
   - 記録が無ければ hasData: false
   ============================================================ */

import assert from "node:assert/strict";
import { areaOfSection, buildWeakness, MIN_COUNT } from "../src/eikenWeakness.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const hist = (n, ok) => Array.from({ length: n }, (_, i) => ({ itemId: `x${i}`, correct: i < ok, at: "2026-12-01T00:00:00Z" }));

console.log("\n英検の弱点まとめのテスト\n");

test("大問の名前 → 分野（準2級・3級・1級の大問の名前）", () => {
  assert.equal(areaOfSection("筆記 1", "短文の語句空所補充"), "vocab");
  assert.equal(areaOfSection("筆記 2", "会話文の文空所補充"), "dialogue");
  assert.equal(areaOfSection("筆記 3", "長文の語句空所補充"), "reading");
  assert.equal(areaOfSection("筆記 4", "長文の内容一致選択"), "reading");
  assert.equal(areaOfSection("筆記 3", "日本文つき語句整序"), "vocab");
  assert.equal(areaOfSection("リスニング 第2部", "会話の内容一致選択"), "listening");
  assert.equal(areaOfSection("リスニング Part 3", "Real-Life形式の内容一致選択"), "listening");
  assert.equal(areaOfSection("筆記 5・6", "ライティング（Eメール・意見論述）"), "writing");
  assert.equal(areaOfSection("?", "?"), null);
});

test("記録が無ければ hasData: false、弱点なし", () => {
  const w = buildWeakness({ level: "pre2" });
  assert.equal(w.hasData, false);
  assert.deepEqual(w.weakest, []);
  assert.equal(w.areas.length, 6);
});

const input = {
  level: "pre2",
  progress: {
    levels: {
      pre2: {
        vocab: { attempted: 200, correct: 100, history: hist(60, 45) }, // 最近の 50 問 → 45/50
        grammar: { attempted: 20, correct: 16 }, // 履歴なし → 合計
        listening: { attempted: 30, correct: 12, history: hist(30, 12) },
        dialogue: { attempted: 5, correct: 5, history: hist(5, 5) },
        test: { attempted: 99, correct: 0, history: hist(99, 0) }, // 模試の 1 問ずつの記録は練習に数えない
      },
      3: { reading: { attempted: 40, correct: 0, history: hist(40, 0) } }, // ほかの級は入れない
    },
  },
  testResults: {
    levels: {
      pre2: [
        { sections: [{ part: "筆記 1", title: "短文の語句空所補充", correct: 10, total: 15 }, { part: "筆記 4", title: "長文の内容一致選択", correct: 3, total: 7 }, { part: "リスニング 第1部", title: "会話の応答文選択", correct: 4, total: 10 }] },
      ],
    },
  },
  pastPaper: {
    rounds: {
      "pre2:2025-1": { attempts: [{ at: "2026-12-02T00:00:00Z", sections: [{ part: "筆記 4", title: "長文の内容一致選択", correct: 2, total: 7 }] }] },
      "3:2025-1": { attempts: [{ at: "2026-12-02T00:00:00Z", sections: [{ part: "筆記 4", title: "長文の内容一致選択", correct: 7, total: 7 }] }] },
    },
  },
  writing: { prompts: { a: { attempts: [{ level: "pre2", total: 12 }, { level: "pre2", total: 4 }] }, b: { attempts: [{ level: "2", total: 0 }] } } },
  interview: { cards: { c: { attempts: [{ level: "pre2", total: 9, max: 12 }] } } },
};

test("分野ごとの合計：練習（最近 50 問／合計）＋模試＋過去問（その級だけ）", () => {
  const w = buildWeakness(input);
  const a = Object.fromEntries(w.areas.map((x) => [x.id, x]));
  assert.equal(a.vocab.total, 50 + 20 + 15);
  assert.equal(a.vocab.correct, 45 + 16 + 10);
  assert.deepEqual(a.vocab.sources["練習"], { correct: 61, total: 70 });
  assert.equal(a.listening.correct, 16);
  assert.equal(a.listening.total, 40);
  assert.equal(a.reading.total, 14, "模試 7 ＋ pre2 の過去問 7（3級の過去問・練習は入らない）");
  assert.equal(a.reading.correct, 5);
  assert.equal(a.dialogue.total, 5);
  assert.equal(a.dialogue.enough, false, `${MIN_COUNT} 問未満は判定しない`);
});

test("ライティング・面接は最新の自己採点（その級だけ）", () => {
  const w = buildWeakness(input);
  const a = Object.fromEntries(w.areas.map((x) => [x.id, x]));
  assert.deepEqual([a.writing.correct, a.writing.total, a.writing.pct], [12, 16, 75]);
  assert.deepEqual([a.interview.correct, a.interview.total, a.interview.pct], [9, 12, 75]);
});

test("弱点：いちばん低い分野（と 5 ポイント以内、70% 未満）", () => {
  const w = buildWeakness(input);
  assert.deepEqual(w.weakest, ["reading", "listening"], "長文 36% がいちばん低く、リスニング 40% も 5 ポイント以内");
  const w2 = buildWeakness({ ...input, pastPaper: {} });
  // 長文 3/7（判定なし）→ リスニング 40% がいちばん低い
  assert.deepEqual(w2.weakest, ["listening"]);
  const good = buildWeakness({ level: "pre2", progress: { levels: { pre2: { vocab: { history: hist(20, 18) }, listening: { history: hist(20, 17) } } } } });
  assert.deepEqual(good.weakest, [], "どれも 70% 以上なら弱点なし");
});

console.log(`\n✅ ${passed} 件すべて成功\n`);
