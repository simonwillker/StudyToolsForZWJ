/* ============================================================
   小学知識点まとめ（v1.84.0〜）のテスト

     node scripts/testShogaku.mjs

   - ZWJ と Guest だけが開ける（ZY は開けない）
   - 記録（shogakuProgressV1）は勉強者ごと・GitHub 同期の対象
   - 「わかった／もう一度」の印（同じ印でもう一度押すと外す）・単元と学年の達成率・もう一度の数
   - ふりがな {漢字|かんじ} の分解・検索・バックアップの読み込み（合わせる）
   ============================================================ */

import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { register } from "node:module";

// src は拡張子なしで import しているので、テストでは .js を補う（testCapcut.mjs と同じ）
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

const { canUseApp, learnerKey } = await import("../src/learner.js");
const { parseRecordKey } = await import("../src/cloudSync.js");
const {
  SHOGAKU_KEY, SUBJECTS, parsePointId, loadState, saveState, setMark, markOf, unitStats, gradeStats, againCount,
  parseRuby, plainText, searchPoints, buildBackup, parseBackup, mergeStates, normalizeState,
} = await import("../src/shogaku/progress.js");

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log("\n小学知識点まとめのテスト\n");

test("ZWJ と Guest だけが開ける（ZY には出さない）", () => {
  assert.equal(canUseApp("ZWJ", "shogaku"), true);
  assert.equal(canUseApp("Guest", "shogaku"), true);
  assert.equal(canUseApp("ZY", "shogaku"), false);
});

test("記録は勉強者ごとのキーで、同期の対象", () => {
  assert.equal(learnerKey(SHOGAKU_KEY, "ZWJ"), "shogakuProgressV1");
  assert.equal(learnerKey(SHOGAKU_KEY, "Guest"), "shogakuProgressV1::Guest");
  assert.deepEqual(parseRecordKey("shogakuProgressV1"), { base: "shogakuProgressV1", learner: "ZWJ" });
  assert.deepEqual(parseRecordKey("shogakuProgressV1::Guest"), { base: "shogakuProgressV1", learner: "Guest" });
  // ふりがなの表示は端末の設定なので同期しない
  assert.equal(parseRecordKey("studyToolsShogakuRuby"), null);
});

test("教科：社会・理科は 3〜6 年、算数・国語は 1〜6 年", () => {
  const g = Object.fromEntries(SUBJECTS.map((s) => [s.id, s.grades.join(",")]));
  assert.deepEqual(g, { math: "1,2,3,4,5,6", kokugo: "1,2,3,4,5,6", shakai: "3,4,5,6", rika: "3,4,5,6" });
  assert.ok(SUBJECTS.find((s) => s.id === "rika").note.includes("生活科"));
});

test("知識点 id から教科・学年・単元がわかる", () => {
  assert.deepEqual(parsePointId("m3-04-2"), { subject: "math", grade: 3, unit: "m3-04" });
  assert.deepEqual(parsePointId("r6-10-1"), { subject: "rika", grade: 6, unit: "r6-10" });
  assert.equal(parsePointId("x3-04-2"), null);
  assert.equal(parsePointId("m7-01-1"), null);
});

test("わかった／もう一度の印：同じ印をもう一度押すと外れる、ちがう印は入れかわる", () => {
  let s = setMark(normalizeState(null), "m1-01-1", "ok", 100);
  assert.equal(markOf(s, "m1-01-1"), "ok");
  s = setMark(s, "m1-01-1", "again", 200);
  assert.deepEqual(s.points["m1-01-1"], { s: "again", t: 200 });
  s = setMark(s, "m1-01-1", "again", 300);
  assert.equal(markOf(s, "m1-01-1"), null);
});

test("保存して読み直せる（ZWJ と Guest は別）、こわれた値は捨てる", () => {
  const st = memStorage();
  saveState(setMark(loadState(st, "ZWJ"), "m2-01-1", "ok", 5), st, "ZWJ");
  assert.equal(markOf(loadState(st, "ZWJ"), "m2-01-1"), "ok");
  assert.deepEqual(loadState(st, "Guest"), { points: {} });
  st.setItem("shogakuProgressV1::Guest", JSON.stringify({ points: { a: { s: "maybe", t: 1 }, b: { s: "ok" } } }));
  assert.deepEqual(loadState(st, "Guest"), { points: {} });
  st.setItem("shogakuProgressV1::Guest", "{こわれた");
  assert.deepEqual(loadState(st, "Guest"), { points: {} });
});

test("単元・学年の達成率とまだ読み込んでいない学年のもう一度の数", () => {
  const grade = { units: [{ id: "m1-01", points: [{ id: "m1-01-1" }, { id: "m1-01-2" }] }, { id: "m1-02", points: [{ id: "m1-02-1" }, { id: "m1-02-2" }] }] };
  let s = setMark(normalizeState(null), "m1-01-1", "ok", 1);
  s = setMark(s, "m1-02-1", "again", 2);
  s = setMark(s, "m3-01-1", "again", 3);
  assert.deepEqual(unitStats(grade.units[0], s), { ok: 1, again: 0, total: 2, pct: 50 });
  assert.deepEqual(gradeStats(grade, s), { ok: 1, again: 1, total: 4, pct: 25 });
  assert.equal(againCount(s, "math"), 2);
  assert.equal(againCount(s, "math", 1), 1);
  assert.equal(againCount(s, "kokugo"), 0);
});

test("ふりがな：{漢字|かんじ} を分けて、印を外した文・読みの文を作る", () => {
  assert.deepEqual(parseRuby("{直径|ちょっけい}は{半径|はんけい}の2倍"), [{ base: "直径", ruby: "ちょっけい" }, "は", { base: "半径", ruby: "はんけい" }, "の2倍"]);
  assert.equal(plainText("{直径|ちょっけい}は2倍"), "直径は2倍");
  assert.equal(plainText("{直径|ちょっけい}は2倍", true), "ちょっけいは2倍");
  assert.deepEqual(parseRuby("ふつうの文"), ["ふつうの文"]);
});

test("検索：すべての語をふくむ知識点、タイトルに入っているものが先、全角英数も", () => {
  const loaded = [
    {
      subject: "math", grade: 5, data: { units: [
        { id: "m5-01", title: "面積", points: [
          { id: "m5-01-1", title: "三角形の面積", overview: "底辺×高さ÷2", summary: ["公式"], notes: [] },
          { id: "m5-01-2", title: "台形", overview: "三角形 2 つに分けて面積を求める", summary: ["公式"], notes: [], keywords: ["ABC"] },
        ] },
      ] },
    },
  ];
  const r = searchPoints(loaded, "三角形");
  assert.deepEqual(r.map((h) => h.point.id), ["m5-01-1", "m5-01-2"]);
  assert.deepEqual(searchPoints(loaded, "三角形 2 つ").map((h) => h.point.id), ["m5-01-2"]);
  assert.deepEqual(searchPoints(loaded, "ａｂｃ").map((h) => h.point.id), ["m5-01-2"]);
  assert.deepEqual(searchPoints(loaded, "  "), []);
});

test("バックアップ：書き出して読み込める、ちがう形は断る、合わせると新しい印が残る", () => {
  const a = setMark(setMark(normalizeState(null), "m1-01-1", "ok", 10), "m1-01-2", "again", 10);
  const b = setMark(setMark(normalizeState(null), "m1-01-1", "again", 20), "m1-02-1", "ok", 5);
  const text = JSON.stringify(buildBackup(b, "ZWJ"));
  const r = parseBackup(text);
  assert.equal(r.ok, true);
  const m = mergeStates(a, r.state);
  assert.equal(markOf(m, "m1-01-1"), "again");
  assert.equal(markOf(m, "m1-01-2"), "again");
  assert.equal(markOf(m, "m1-02-1"), "ok");
  assert.equal(parseBackup("{}").ok, false);
  assert.equal(parseBackup("not json").ok, false);
});

test("データ：ファイルの知識点 id が parsePointId で読める", () => {
  const dir = new URL("../src/data/shogaku/", import.meta.url);
  assert.ok(existsSync(dir), "src/data/shogaku がない");
  let n = 0;
  readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).forEach((d) => {
    readdirSync(new URL(`${d.name}/`, dir)).filter((f) => f.endsWith(".json")).forEach((f) => {
      const data = JSON.parse(readFileSync(new URL(`${d.name}/${f}`, dir), "utf8"));
      data.units.forEach((u) => u.points.forEach((p) => {
        const r = parsePointId(p.id);
        assert.ok(r, p.id);
        assert.equal(r.subject, d.name);
        assert.equal(r.grade, data.grade);
        assert.equal(r.unit, u.id);
        n += 1;
      }));
    });
  });
  assert.ok(n > 0);
});

console.log(`\n✓ ${passed} 件のテストに通りました\n`);
