/* ============================================================
   勉強履歴に「最後までやったテストが出ない」の再発防止テスト（v1.94.0〜、ブラウザ・通信なし）

   1. 小学漢字：「答え合わせ」を押した時点で回が残る（○× をつけ終わる前に閉じても消えない）。
      「記録する」で同じ回を置きかえ、二重にならない
   2. 英検のライティング・面接練習が勉強履歴に入る。v1.93 までの記録は画面で補う（二重にしない）
   3. 英検の模擬テストで自動採点の問題がない範囲（ライティングだけ）も補う
   4. 同期でほかの端末の回が後ろに並んでも、自分の回に答えを足し続ける（ほかの端末の回に足して消えない）
   5. 2 台の端末と GitHub（にせもの）：「○×つけ途中」の回が、「記録する」の版で置きかわってそろう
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

class FakeStorage {
  constructor(init = {}) {
    this.m = new Map(Object.entries(init));
  }
  get length() {
    return this.m.size;
  }
  key(i) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k) {
    return this.m.has(k) ? this.m.get(k) : null;
  }
  setItem(k, v) {
    this.m.set(k, String(v));
  }
  removeItem(k) {
    this.m.delete(k);
  }
}

const session = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = { localStorage: new FakeStorage(), sessionStorage: session };

const { recordStudy, recordStudyRun, newStudySession, getDailySummaries, loadStudyLog, writingRun, interviewRun } = await import("../src/studyLog.js");
const { mergeStudyLog, syncNow, setSyncConfig, _setBaseStoreForTest } = await import("../src/cloudSync.js");
const { memoryBaseStore } = await import("../src/syncBaseStore.js");
const { kanjiRunItems, initialMarks } = await import("../src/kanjiStudy.js");
const { saveAttempt } = await import("../src/eikenWriting.js");
const { saveResult: saveInterview } = await import("../src/eikenInterview.js");

let passed = 0;
async function test(name, fn) {
  window.localStorage = new FakeStorage();
  newStudySession();
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

const sessions = () => Object.values(loadStudyLog().days).flatMap((d) => d.sessions || []);
const shown = () => getDailySummaries().flatMap((d) => d.sessions);

/** 小学漢字の問題（手書き 2 問・入力 1 問・答えなし 1 問） */
const q = (key, type = "write") => ({ key, type, shown: "かく", answer: "書く", item: { sentence: "字を―かく―。" } });
const qs = [q("a"), q("b"), q("c"), q("d")];
const answers = { a: { image: "data:x" }, b: { image: "data:y" }, c: { text: "書く" } };

console.log("\n勉強履歴の再発防止テスト\n");

await test("小学漢字：答え合わせの時点で回が残る（手書きの ○× がまだの問題は ❌・pending）", () => {
  const pre = kanjiRunItems(qs, answers, initialMarks(qs, answers));
  assert.equal(pre.pending, 2);
  assert.ok(recordStudyRun("小学漢字", "6年 プリントの範囲 1", pre.items, { id: "kanji-1", pending: pre.pending }));
  // ここでアプリを閉じても、受けた回は履歴に出る
  const s = shown();
  assert.equal(s.length, 1);
  assert.equal(s[0].attempted, 4);
  assert.equal(s[0].correct, 1, "入力の 1 問だけ自動で ⭕");
  assert.equal(s[0].pending, 2);
  assert.match(s[0].misses[0].a, /○×をつけていない/);
});

await test("小学漢字：「記録する」で同じ回を置きかえ、二重にならない", () => {
  const pre = kanjiRunItems(qs, answers, initialMarks(qs, answers));
  recordStudyRun("小学漢字", "6年 プリントの範囲 1", pre.items, { id: "kanji-1", pending: pre.pending });
  const first = sessions()[0];
  const fin = kanjiRunItems(qs, answers, { a: true, b: false, c: true, d: false });
  assert.equal(fin.pending, 0);
  recordStudyRun("小学漢字", "6年 プリントの範囲 1", fin.items, { id: "kanji-1" });
  const all = sessions();
  assert.equal(all.length, 1, "置きかえ");
  assert.equal(all[0].correct, 2);
  assert.equal(all[0].pending, undefined);
  assert.equal(all[0].startAt, first.startAt, "始めの時刻は同じ（同期で同じ回として合わせる）");
  assert.equal(all[0].misses[0].a, "（手書き）");
});

await test("ライティング・面接練習：保存した回が勉強履歴に入る", () => {
  const w = saveAttempt("pre2", "pre2-email-1", "email", "Hi Tom, thanks.", { content: 4, structure: 3, vocabulary: 2, grammar: 1 }, "ZWJ");
  const r = writingRun("pre2-email-1", w);
  recordStudyRun(r.app, r.label, r.items, r.opts);
  const iv = saveInterview("pre2", "card-1", { read: 2, q1: 2, q2: 1, q3: 0, q4: 2 }, {}, "ZWJ");
  const r2 = interviewRun("card-1", iv);
  recordStudyRun(r2.app, r2.label, r2.items, r2.opts);
  const s = shown();
  const ws = s.find((x) => x.label === "準2級 ライティング");
  assert.ok(ws, "ライティングの回");
  assert.equal(ws.attempted, 4);
  assert.equal(ws.correct, 2, "3 点以上の観点");
  const is = s.find((x) => x.label === "準2級 面接練習");
  assert.ok(is, "面接練習の回");
  assert.equal(is.attempted, 6);
  assert.equal(is.correct, 3);
  assert.equal(s.length, 2, "記録から補う分と二重にならない");
  assert.ok(!s.some((x) => x.recovered));
});

await test("v1.93 までのライティング・面接・ライティングだけの模擬テストは、記録から補って出す", () => {
  saveAttempt("pre2", "pre2-op-1", "opinion", "I think so.", { content: 3, structure: 3, vocabulary: 3, grammar: 3 }, "ZWJ");
  saveInterview("pre2", "card-2", { read: 2 }, {}, "ZWJ");
  window.localStorage.setItem(
    "eikenTestResultsV1",
    JSON.stringify({ levels: { pre2: [{ at: "2026-12-20T01:00:00.000Z", correct: 0, total: 0, percent: 0, partial: true }, { at: "2026-12-19T01:00:00.000Z", correct: 30, total: 59 }] } })
  );
  const before = window.localStorage.getItem("studyLogV1");
  const s = shown();
  assert.deepEqual(s.map((x) => x.label).sort(), ["準2級 ライティング", "準2級 模擬テスト", "準2級 面接練習"], "採点のある模擬テストは勉強履歴にあるはずなので補わない");
  assert.ok(s.every((x) => x.recovered));
  assert.equal(window.localStorage.getItem("studyLogV1"), before, "画面に出すだけで、記録は書きかえない");
  // そのあと同じ回を記録しても二重に出ない（ref が同じ）
  recordStudyRun("英検マスター", "準2級 模擬テスト", [{ ok: true }], { startAt: "2026-12-20T01:00:00.000Z", ref: "test:pre2:2026-12-20T01:00:00.000Z" });
  assert.equal(shown().filter((x) => x.label === "準2級 模擬テスト").length, 1);
});

await test("同期でほかの端末の回が後ろに並んでも、自分の回に足し続ける（答えが消えない）", () => {
  // この端末：単語・熟語を 2 問
  recordStudy("英検マスター", "3級 単語・熟語", true);
  recordStudy("英検マスター", "3級 単語・熟語", false);
  const mine = loadStudyLog();
  const date = Object.keys(mine.days)[0];
  const myStart = mine.days[date].sessions[0].startAt;
  // 同期で、ほかの端末が少しあとに始めた同じ内容の回（3 問）が届く
  const other = { app: "英検マスター", label: "3級 単語・熟語", startAt: new Date(Date.parse(myStart) + 1000).toISOString(), endAt: new Date(Date.parse(myStart) + 2000).toISOString(), attempted: 3, correct: 3, marks: "ooo" };
  const remote = JSON.stringify({ days: { [date]: { sessions: [other] } } });
  window.localStorage.setItem("studyLogV1", mergeStudyLog(JSON.stringify(mine), remote));
  // この端末で続けて 2 問
  recordStudy("英検マスター", "3級 単語・熟語", true);
  recordStudy("英検マスター", "3級 単語・熟語", true);
  const ss = loadStudyLog().days[date].sessions;
  assert.equal(ss.length, 2);
  assert.equal(ss.find((x) => x.startAt === myStart).attempted, 4, "自分の回に足す");
  assert.equal(ss.find((x) => x.startAt === other.startAt).attempted, 3, "ほかの端末の回はそのまま");
  // ほかの端末で 1 問ふえた版と合わせても、どちらの答えも残る
  const other2 = { ...other, attempted: 4, correct: 4, marks: "oooo" };
  const merged = JSON.parse(mergeStudyLog(window.localStorage.getItem("studyLogV1"), JSON.stringify({ days: { [date]: { sessions: [other2] } } })));
  const total = merged.days[date].sessions.reduce((n, x) => n + x.attempted, 0);
  assert.equal(total, 8, "4（この端末）＋ 4（ほかの端末）");
});

await test("同期の合わせ方：同じ回で解いた数が同じなら、書きかえた新しいほう（どちらの向きでも）", () => {
  const base = { app: "小学漢字", label: "6年", startAt: "2026-12-21T01:00:00.000Z", endAt: "2026-12-21T01:00:00.000Z", attempted: 4, correct: 1, marks: "xxox", id: "k", pending: 2, updatedAt: "2026-12-21T01:00:00.000Z" };
  const fin = { ...base, correct: 2, marks: "oxox", updatedAt: "2026-12-21T01:03:00.000Z" };
  delete fin.pending;
  const L = (s) => JSON.stringify({ days: { "2026-12-21": { sessions: [s] } } });
  for (const [a, b] of [[base, fin], [fin, base]]) {
    const m = JSON.parse(mergeStudyLog(L(a), L(b))).days["2026-12-21"].sessions;
    assert.equal(m.length, 1);
    assert.equal(m[0].correct, 2);
  }
});

/* ---------- 2 台の端末と GitHub（にせもの） ---------- */

function fakeGitHub() {
  const files = new Map();
  let shaN = 0;
  const res = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body, text: async () => JSON.stringify(body) });
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    const m = u.pathname.match(/^\/repos\/[^/]+\/[^/]+(\/contents\/(.+))?$/);
    if (!m) return res(404, {});
    if (!m[1]) return res(200, {});
    const path = decodeURIComponent(m[2]);
    if ((init.method || "GET") === "GET") {
      const f = files.get(path);
      return f ? res(200, { sha: f.sha, size: f.text.length, content: Buffer.from(f.text, "utf8").toString("base64") }) : res(404, {});
    }
    const body = JSON.parse(init.body);
    const cur = files.get(path);
    if (cur && body.sha !== cur.sha) return res(409, {});
    files.set(path, { sha: `sha${++shaN}`, text: Buffer.from(body.content, "base64").toString("utf8") });
    return res(200, {});
  };
  return { files, fetch };
}

await test("2 台：iPad で「○×つけ途中」→ 同期 →「記録する」→ 同期。iPhone の履歴も「記録する」の版になる", async () => {
  const gh = fakeGitHub();
  globalThis.fetch = gh.fetch;
  Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true, writable: true });
  const ipad = { storage: new FakeStorage(), base: memoryBaseStore() };
  const iphone = { storage: new FakeStorage(), base: memoryBaseStore() };
  const on = (d) => {
    window.localStorage = d.storage;
    _setBaseStoreForTest(d.base);
  };
  const sync = async (d) => {
    on(d);
    const r = await syncNow();
    assert.equal(r.ok, true, r.message);
  };
  for (const d of [ipad, iphone]) {
    on(d);
    setSyncConfig({ owner: "me", repo: "StudyToolsData", token: "x" });
  }
  on(ipad);
  const pre = kanjiRunItems(qs, answers, initialMarks(qs, answers));
  recordStudyRun("小学漢字", "6年 プリントの範囲 1", pre.items, { id: "kanji-2", pending: pre.pending });
  await sync(ipad); // 途中の版が GitHub へ
  await sync(iphone); // iPhone にも途中の版
  on(iphone);
  assert.equal(shown()[0].pending, 2);
  on(ipad);
  await new Promise((r) => setTimeout(r, 5));
  recordStudyRun("小学漢字", "6年 プリントの範囲 1", kanjiRunItems(qs, answers, { a: true, b: true, c: true, d: false }).items, { id: "kanji-2" });
  await sync(ipad);
  await sync(iphone);
  for (const d of [ipad, iphone]) {
    on(d);
    const s = shown();
    assert.equal(s.length, 1, "1 回だけ");
    assert.equal(s[0].correct, 3, "「記録する」の版");
    assert.equal(s[0].pending, undefined);
  }
});

console.log(`\n${passed} 件のテストがすべて通りました`);
