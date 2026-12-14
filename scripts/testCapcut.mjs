/* ============================================================
   CapCut 学習（v1.79.0〜）と Claude勉強の表示名のテスト

   - ZY・Guest だけが CapCut 学習を開ける（ZWJ は開けない）
   - 学習記録（capcutProgressV1）は勉強者ごと・GitHub 同期の対象
   - 「学过了」・クイズの最高点・全体の進み具合・バックアップの読み込み（合わせる）
   - 勉強履歴の Claude 認定の回は「Claude勉強（CCAO-F）」と出す（保存してある名前は変えない）
   ============================================================ */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

// src は拡張子なしで import しているので、テストでは .js を補う（testStudyLogMisses.mjs と同じ）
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
const { displayAppName } = await import("../src/studyLog.js");
const {
  CAPCUT_KEY, loadState, saveState, toggleSection, recordQuiz, chapterProgress, overallProgress,
  shuffleChoices, buildBackup, parseBackup, mergeStates, normalizeState,
} = await import("../src/capcut/progress.js");

const DATA = JSON.parse(readFileSync(new URL("../src/data/capcut/capcut.json", import.meta.url), "utf8"));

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

console.log("\nCapCut 学習のテスト\n");

test("CapCut 学習は ZY と Guest だけ（ZWJ には出さない）", () => {
  assert.equal(canUseApp("ZY", "capcut"), true);
  assert.equal(canUseApp("Guest", "capcut"), true);
  assert.equal(canUseApp("ZWJ", "capcut"), false);
});

test("Claude勉強（claudeCert）は今までどおり ZY と Guest", () => {
  assert.equal(canUseApp("ZY", "claudeCert"), true);
  assert.equal(canUseApp("Guest", "claudeCert"), true);
  assert.equal(canUseApp("ZWJ", "claudeCert"), false);
});

test("記録は勉強者ごとのキーで、同期の対象", () => {
  assert.equal(learnerKey(CAPCUT_KEY, "ZY"), "capcutProgressV1::ZY");
  assert.deepEqual(parseRecordKey("capcutProgressV1::ZY"), { base: "capcutProgressV1", learner: "ZY" });
  assert.deepEqual(parseRecordKey("capcutProgressV1::Guest"), { base: "capcutProgressV1", learner: "Guest" });
  // Claude勉強のキーは変えていない
  assert.deepEqual(parseRecordKey("ccaofProgressV1::ZY"), { base: "ccaofProgressV1", learner: "ZY" });
  assert.deepEqual(parseRecordKey("claudeCertPrepV1::ZY"), { base: "claudeCertPrepV1", learner: "ZY" });
});

test("学过了・クイズの記録を保存して読み直せる（ZY と Guest は別）", () => {
  const st = memStorage();
  let s = toggleSection(loadState(st, "ZY"), "basics-ui", 1000);
  s = recordQuiz(s, "basics", 3, 4, 2000);
  saveState(s, st, "ZY");
  const back = loadState(st, "ZY");
  assert.equal(back.sections["basics-ui"], 1000);
  assert.deepEqual(back.quiz.basics, { best: 3, last: 3, total: 4, at: 2000, count: 1 });
  assert.deepEqual(loadState(st, "Guest"), { sections: {}, quiz: {} });
  // もう一度押すと外れる
  assert.equal(toggleSection(back, "basics-ui").sections["basics-ui"], undefined);
});

test("クイズの最高点は下がらない・前回の点は残る", () => {
  let s = recordQuiz(normalizeState(null), "text", 3, 3, 1);
  s = recordQuiz(s, "text", 1, 3, 2);
  assert.equal(s.quiz.text.best, 3);
  assert.equal(s.quiz.text.last, 1);
  assert.equal(s.quiz.text.count, 2);
});

test("章の完成＝全部の節が学过了 かつ クイズ 8 割以上", () => {
  const ch = DATA.chapters[0];
  let s = normalizeState(null);
  ch.sections.forEach((x) => (s = toggleSection(s, x.id, 5)));
  assert.equal(chapterProgress(ch, s).done, false);
  s = recordQuiz(s, ch.id, ch.quiz.length - 1, ch.quiz.length);
  assert.equal(chapterProgress(ch, s).passed, ch.quiz.length - 1 >= ch.quiz.length * 0.8);
  s = recordQuiz(s, ch.id, ch.quiz.length, ch.quiz.length);
  assert.equal(chapterProgress(ch, s).done, true);
  const all = overallProgress(DATA.chapters, s);
  assert.equal(all.chaptersDone, 1);
  assert.equal(all.total, DATA.chapters.reduce((n, c) => n + c.sections.length + 1, 0));
});

test("選択肢をまぜても正解は同じ文", () => {
  DATA.chapters.flatMap((c) => c.quiz).forEach((q) => {
    let r = 0.1;
    const sh = shuffleChoices(q, () => (r = (r * 7.3) % 1));
    assert.equal(sh.choices[sh.answer], q.choices[q.answer]);
    assert.deepEqual([...sh.choices].sort(), [...q.choices].sort());
  });
});

test("バックアップ：書き出し → 読み込み、ほかの形式は断る、合わせても消えない", () => {
  const s = recordQuiz(toggleSection(normalizeState(null), "wf-new", 10), "workflow", 4, 4, 20);
  const r = parseBackup(JSON.stringify(buildBackup(s, "ZY")));
  assert.equal(r.ok, true);
  assert.deepEqual(r.state, s);
  assert.equal(parseBackup(JSON.stringify({ format: "ccaof-study-backup" })).ok, false);
  assert.equal(parseBackup("not json").ok, false);
  const now = recordQuiz(toggleSection(normalizeState(null), "rc-vlog", 30), "workflow", 2, 4, 40);
  const m = mergeStates(now, r.state);
  assert.ok(m.sections["wf-new"] && m.sections["rc-vlog"]);
  assert.equal(m.quiz.workflow.best, 4);
  assert.equal(m.quiz.workflow.last, 2);
});

test("勉強履歴の表示名：Claude 認定の回は「Claude勉強（資格）」、ほかはそのまま", () => {
  assert.equal(displayAppName("CCAO-F 対策"), "Claude勉強（CCAO-F）");
  assert.equal(displayAppName("CCAR-P 対策"), "Claude勉強（CCAR-P）");
  assert.equal(displayAppName("英検マスター"), "英検マスター");
  assert.equal(displayAppName("CapCut 学習"), "CapCut 学習");
});

console.log(`\n${passed} 件 OK\n`);
