/* ============================================================
   英语学习（v1.80.0〜）のテスト

   - ZY・Guest だけが英语学习を開ける（ZWJ は開けない）
   - 学習記録（englishProgressV1）は勉強者ごと・GitHub 同期の対象
   - 答えの記録・部分ごとの集計・錯題本（1→3→7 日、2 回続けて正解で外れる）
   - バックアップの読み込み（合わせる）
   - データの id の頭が部分と合う（錯題本から元の問題を引ける）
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

const { canUseApp, learnerKey } = await import("../src/learner.js");
const { parseRecordKey } = await import("../src/cloudSync.js");
const P = await import("../src/english/progress.js");

const data = (f) => JSON.parse(readFileSync(new URL(`../src/data/english/${f}`, import.meta.url), "utf8"));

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

console.log("\n英语学习のテスト\n");

test("ZY・Guest は開ける、ZWJ は開けない", () => {
  assert.equal(canUseApp("ZY", "english"), true);
  assert.equal(canUseApp("Guest", "english"), true);
  assert.equal(canUseApp("ZWJ", "english"), false);
});

test("記録のキーは勉強者ごと・同期の対象", () => {
  assert.equal(learnerKey(P.ENGLISH_KEY, "ZY"), "englishProgressV1::ZY");
  const r = parseRecordKey("englishProgressV1::ZY");
  assert.ok(r && r.learner === "ZY", JSON.stringify(r));
});

test("id の頭で部分を見分ける", () => {
  assert.equal(P.partOf("cet6-0001"), "vocab");
  ["cet4-0001", "biz-0001", "it-0001", "day-0001"].forEach((x) => assert.equal(P.partOf(x), "vocab"));
  assert.equal(P.partOf("el-001"), "listening");
  assert.equal(P.partOf("er-f01-q1"), "reading");
  assert.equal(P.partOf("ed-001-p2"), "dialogue");
  assert.equal(P.partOf("x-1"), null);
});

test("答えを記録し、部分ごとに数える", () => {
  const t = new Date(2026, 11, 14, 10);
  let s = P.emptyState();
  s = P.recordAnswer(s, "cet6-0001", true, t);
  s = P.recordAnswer(s, "cet6-0001", false, t);
  s = P.recordAnswer(s, "cet6-0002", true, t);
  s = P.recordAnswer(s, "el-001", false, t);
  const v = P.partStats(s, "vocab", ["cet6-0001", "cet6-0002", "cet6-0003"]);
  assert.deepEqual([v.attempted, v.seen, v.correct, v.pct, v.total, v.mistakes], [2, 3, 2, 67, 3, 1]);
  const l = P.partStats(s, "listening");
  assert.deepEqual([l.attempted, l.mistakes], [1, 1]);
  assert.equal(P.partStats(s, "reading").pct, null);
});

test("錯題本：翌日に出て、2 回続けて正解で外れる", () => {
  const d = (n) => new Date(2026, 11, 14 + n, 9);
  let s = P.recordAnswer(P.emptyState(), "ed-001-p1", false, d(0));
  assert.deepEqual(P.dueIds(s, null, "2026-12-14"), []);
  assert.deepEqual(P.dueIds(s, "dialogue", "2026-12-15"), ["ed-001-p1"]);
  assert.deepEqual(P.dueIds(s, "vocab", "2026-12-15"), []);
  s = P.recordAnswer(s, "ed-001-p1", true, d(1));
  assert.deepEqual(P.mistakeIds(s, "dialogue"), ["ed-001-p1"]);
  assert.deepEqual(P.dueIds(s, null, "2026-12-15"), []);
  s = P.recordAnswer(s, "ed-001-p1", true, d(4));
  assert.deepEqual(P.mistakeIds(s, "dialogue"), []);
});

test("保存と読み込み（勉強者ごと）", () => {
  const st = memStorage();
  const s = P.recordAnswer(P.emptyState(), "er-f01-q1", true);
  P.saveState(s, st, "ZY");
  assert.ok(st.map.has("englishProgressV1::ZY"));
  assert.equal(P.loadState(st, "ZY").items["er-f01-q1"].c, 1);
  assert.deepEqual(P.loadState(st, "Guest").items, {});
  st.setItem("englishProgressV1::ZY", "{broken");
  assert.deepEqual(P.loadState(st, "ZY").items, {});
});

test("バックアップ：形のちがうファイルは読まない、読むと合わせる", () => {
  assert.equal(P.parseBackup("nope").ok, false);
  assert.equal(P.parseBackup(JSON.stringify({ format: "capcut-study-backup" })).ok, false);
  const a = P.recordAnswer(P.emptyState(), "cet6-0001", true, new Date(2026, 11, 1));
  let b = P.recordAnswer(P.emptyState(), "cet6-0001", false, new Date(2026, 11, 2));
  b = P.recordAnswer(b, "cet6-0001", false, new Date(2026, 11, 2));
  b = P.recordAnswer(b, "el-001", false, new Date(2026, 11, 2));
  const r = P.parseBackup(JSON.stringify(P.buildBackup(b, "ZY")));
  assert.ok(r.ok);
  const m = P.mergeStates(a, r.state);
  assert.deepEqual(m.items["cet6-0001"], { s: 2, c: 1, l: 0, t: new Date(2026, 11, 2).getTime() });
  assert.ok(m.mistakes.items["el-001"]);
  assert.match(P.backupFileName(new Date(2026, 0, 5)), /^english-study-20260105\.json$/);
});

test("データの id はどれも部分を見分けられる（錯題本から引ける）", () => {
  data("books.json").books.forEach((b) => data(b.file).vocab.forEach((w) => assert.equal(P.partOf(w.id), "vocab")));
  data("listening.json").listening.forEach((l) => assert.equal(P.partOf(l.id), "listening"));
  data("reading.json").reading.forEach((a) => a.questions.forEach((q) => assert.equal(P.partOf(q.id), "reading")));
  data("dialogue.json").dialogue.forEach((s) => s.practice.forEach((p) => assert.equal(P.partOf(p.id), "dialogue")));
});

console.log(`\n${passed} 件 OK\n`);
