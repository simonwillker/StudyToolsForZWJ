/* ============================================================
   英検の模擬テスト：受ける範囲のテスト（v1.65.0〜）
   - ぜんぶ・筆記だけ・リスニングだけ・大問をえらぶ → 受ける大問
   - 制限時間：試験ぜんぶなら本番どおり、一部なら問題数の割合（ライティング 1 題 = 8 問）
   - 範囲の名前、得点推移に入れるのは「ぜんぶ」の回だけ
   - 収録しているすべての模擬テストで、どの範囲でも 1 問以上・時間 1 分以上
   ============================================================ */

import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { SCOPES, scopeSectionIds, scopeMinutes, scopeLabel, isFullScope, isFullResult, sectionCount } from "../src/eikenTestScope.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const dir = new URL("../src/data/eikenTest/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
const load = (f) => JSON.parse(readFileSync(new URL(f, dir), "utf8"));
const pre2 = load("pre2-2026-1.json");

test("範囲 → 受ける大問", () => {
  assert.equal(SCOPES.length, 4);
  assert.deepEqual(scopeSectionIds(pre2, "all"), pre2.sections.map((s) => s.id));
  assert.ok(scopeSectionIds(pre2, "written").every((id) => pre2.sections.find((s) => s.id === id).phase === "written"));
  assert.ok(scopeSectionIds(pre2, "listening").every((id) => pre2.sections.find((s) => s.id === id).phase === "listening"));
  // custom はテストの並び順（えらんだ順ではない）
  assert.deepEqual(scopeSectionIds(pre2, "custom", ["pre2-261-l1", "pre2-261-p2"]), ["pre2-261-p2", "pre2-261-l1"]);
  assert.deepEqual(scopeSectionIds(pre2, "custom", []), []);
});

test("制限時間：試験ぜんぶは本番どおり、一部は割合", () => {
  assert.deepEqual(scopeMinutes(pre2, scopeSectionIds(pre2, "all")), { written: 80, listening: 25 });
  assert.deepEqual(scopeMinutes(pre2, scopeSectionIds(pre2, "written")), { written: 80 });
  assert.deepEqual(scopeMinutes(pre2, scopeSectionIds(pre2, "listening")), { listening: 25 });
  const p1 = pre2.sections.find((s) => s.id === "pre2-261-p1");
  const written = pre2.sections.filter((s) => s.phase === "written");
  const weight = written.reduce((n, s) => n + (s.type === "writing" ? sectionCount(s) * 8 : sectionCount(s)), 0);
  assert.deepEqual(scopeMinutes(pre2, [p1.id]), { written: Math.ceil((80 * sectionCount(p1)) / weight) });
  // ライティングだけ：2 題 × 8 問ぶん
  const w = written.find((s) => s.type === "writing");
  assert.equal(scopeMinutes(pre2, [w.id]).written, Math.ceil((80 * 16) / weight));
  assert.ok(scopeMinutes(pre2, [w.id]).written >= 20);
});

test("範囲の名前", () => {
  assert.equal(scopeLabel(pre2, scopeSectionIds(pre2, "all")), "ぜんぶ");
  assert.equal(scopeLabel(pre2, scopeSectionIds(pre2, "written")), "筆記だけ");
  assert.equal(scopeLabel(pre2, scopeSectionIds(pre2, "listening")), "リスニングだけ");
  assert.equal(scopeLabel(pre2, ["pre2-261-p1", "pre2-261-p2", "pre2-261-l1"]), "筆記 1・2＋リスニング 第1部");
  assert.equal(scopeLabel(pre2, [...scopeSectionIds(pre2, "written"), "pre2-261-l3"]), "筆記だけ＋リスニング 第3部");
  assert.ok(isFullScope(pre2, scopeSectionIds(pre2, "all")));
  assert.ok(!isFullScope(pre2, scopeSectionIds(pre2, "written")));
});

test("得点推移には「ぜんぶ」の回だけ（以前の結果はぜんぶ扱い）", () => {
  assert.ok(isFullResult({ percent: 70 }));
  assert.ok(!isFullResult({ percent: 90, partial: true }));
  assert.ok(!isFullResult(null));
});

test(`すべての模擬テスト（${files.length} 本）で、どの範囲でも 1 問以上・1 分以上`, () => {
  files.forEach((f) => {
    const t = load(f);
    ["all", "written", "listening"].forEach((sc) => {
      const ids = scopeSectionIds(t, sc);
      if (!ids.length) return;
      const m = scopeMinutes(t, ids);
      assert.ok(Object.values(m).every((x) => x >= 1), `${f} ${sc}`);
    });
    t.sections.forEach((sec) => {
      assert.ok(sectionCount(sec) >= 1, `${f} ${sec.id}`);
      const m = scopeMinutes(t, [sec.id]);
      assert.equal(Object.keys(m).length, 1, `${f} ${sec.id}`);
      assert.ok(Object.values(m)[0] >= 1);
      assert.ok(scopeLabel(t, [sec.id]).length > 0);
    });
  });
});

console.log(`\n模擬テストの範囲：${passed} 件 OK`);
