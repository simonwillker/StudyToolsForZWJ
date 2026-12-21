/* ============================================================
   勉強履歴の実ブラウザ確認（v1.94.0〜。Playwright・iPhone／iPad の画面の大きさ）

   使い方：npm run build のあと npm run e2e:history
   （Playwright が入っていない環境では何もせずに終わる。validate には入れていない）

   1. 小学漢字：手書きで解いて「答え合わせ」→ ○× をつけずにアプリを閉じる → 履歴に「○×つけ途中」の回が出る
   2. 小学漢字：○× をつけて「記録する」→ 履歴は 1 回だけ（置きかわる）
   3. 英検 準2級 ライティング：書いて自己採点 →「記録する」→ 履歴に出る
   4. 英検 準2級 面接練習：最後まで →「終わる」→ 履歴に出る
   5. 英検 準2級 単語テスト・模擬テスト（練習モード）：採点 → 履歴に出る
   6. 2 台（iPad と iPhone）と GitHub（にせもの）：iPad の漢字テストが iPhone の履歴に出る
   ============================================================ */

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require("playwright");
} catch (e) {
  try {
    pw = require(`${process.env.NODE_PATH || "/usr/local/lib/node_modules"}/playwright`);
  } catch (e2) {
    console.log("Playwright が無いので勉強履歴の実ブラウザ確認はとばします");
    process.exit(0);
  }
}
const { chromium, devices } = pw;

const PORT = 4318;
const BASE = `http://localhost:${PORT}/StudyToolsForZWJ/`;
const server = spawn("npx", ["vite", "preview", "--port", String(PORT), "--strictPort"], { stdio: "ignore" });
const stop = () => server.kill();
process.on("exit", stop);
for (let i = 0; i < 50; i += 1) {
  try {
    if ((await fetch(BASE)).ok) break;
  } catch (e) {
    // まだ起動中
  }
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch();
let passed = 0;

/** にせの GitHub（Contents API）。2 台の同期を確かめる */
const ghFiles = new Map();
let shaN = 0;
async function routeGitHub(ctx) {
  await ctx.route("https://api.github.com/**", async (route) => {
    const req = route.request();
    const m = new URL(req.url()).pathname.match(/^\/repos\/[^/]+\/[^/]+(\/contents\/(.+))?$/);
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (!m) return json(404, {});
    if (!m[1]) return json(200, {});
    const path = decodeURIComponent(m[2]);
    if (req.method() === "GET") {
      const f = ghFiles.get(path);
      return f ? json(200, { sha: f.sha, size: f.text.length, content: Buffer.from(f.text).toString("base64") }) : json(404, {});
    }
    const body = JSON.parse(req.postData());
    const cur = ghFiles.get(path);
    if (cur && body.sha !== cur.sha) return json(409, {});
    ghFiles.set(path, { sha: `sha${++shaN}`, text: Buffer.from(body.content, "base64").toString("utf8") });
    return json(200, {});
  });
}

async function openApp(device, { sync = false } = {}) {
  const ctx = await browser.newContext({ ...devices[device] });
  if (sync) {
    await routeGitHub(ctx);
    await ctx.addInitScript(() => {
      localStorage.setItem("studyToolsSyncConfigV1", JSON.stringify({ owner: "me", repo: "StudyToolsData", token: "x" }));
    });
  }
  const p = await ctx.newPage();
  p.on("dialog", (d) => d.accept());
  p.on("pageerror", (e) => console.log(`  （画面のエラー：${e.message}）`));
  await p.goto(BASE);
  return { ctx, p };
}
const btn = (p, text) => p.locator("button:visible", { hasText: text }).first();
async function pickLearner(p, who = "ZWJ") {
  const picker = p.locator(".learner-card", { hasText: `👤 ${who}` });
  const back = btn(p, "アプリの選択にもどる");
  await Promise.race([picker.waitFor(), back.waitFor()]);
  if (await picker.isVisible()) await picker.click();
  else await back.click(); // 開き直したときは、前に開いていたアプリから始まる
  await btn(p, "勉強履歴").waitFor();
}
/** 履歴の画面に出ている回（内容・⭕❌） */
async function historyRuns(p) {
  await btn(p, "勉強履歴").click();
  await p.locator(".sh-title").waitFor();
  const runs = await p.locator(".sh-run").allInnerTexts();
  await btn(p, "アプリの選択にもどる").click();
  return runs.map((s) => s.replace(/\s+/g, " "));
}
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

/** 小学漢字：手書きで 10 問ぜんぶ書いて「答え合わせ」まで */
async function kanjiToCheck(p) {
  await btn(p, "小学漢字テスト").click();
  await btn(p, "プリントの範囲 1").click();
  for (let i = 0; i < 30; i += 1) {
    const c = p.locator("canvas:visible").first();
    const bb = await c.boundingBox();
    if (bb) {
      await p.mouse.move(bb.x + 20, bb.y + 20);
      await p.mouse.down();
      await p.mouse.move(bb.x + 60, bb.y + 80, { steps: 4 });
      await p.mouse.up();
    }
    if (await btn(p, "次 →").isVisible()) await btn(p, "次 →").click();
    else {
      await btn(p, "答え合わせ").click();
      break;
    }
  }
  await p.locator(".kj-score").waitFor();
}

console.log("\n勉強履歴の実ブラウザ確認\n");

for (const device of ["iPhone 13", "iPad (gen 7)"]) {
  await test(`${device}：小学漢字 答え合わせのあと ○× をつけずに閉じても、履歴に回が出る`, async () => {
    const { ctx, p } = await openApp(device);
    await pickLearner(p);
    await kanjiToCheck(p);
    await p.reload(); // アプリを閉じて開き直す（勉強者はそのまま、漢字テストの最初の画面から）
    await pickLearner(p);
    const runs = await historyRuns(p);
    assert.equal(runs.length, 1, runs.join("\n"));
    assert.match(runs[0], /6年 プリントの範囲 1/);
    assert.match(runs[0], /○× がまだ/);
    await ctx.close();
  });

  await test(`${device}：小学漢字 ○× をつけて「記録する」→ 履歴は 1 回（置きかわる）`, async () => {
    const { ctx, p } = await openApp(device);
    await pickLearner(p);
    await kanjiToCheck(p);
    const ok = p.locator(".kj-mark", { hasText: "○" });
    for (let i = 0; i < (await ok.count()); i += 1) await ok.nth(i).click();
    await btn(p, "記録する").click();
    await btn(p, "もどる").click();
    await btn(p, "アプリの選択にもどる").click();
    const runs = await historyRuns(p);
    assert.equal(runs.length, 1, runs.join("\n"));
    assert.match(runs[0], /⭕ 10 ❌ 0/);
    assert.doesNotMatch(runs[0], /○× がまだ/);
    await ctx.close();
  });

  await test(`${device}：英検 ライティング・面接練習・単語テスト・模擬テストが履歴に出る`, async () => {
    const { ctx, p } = await openApp(device);
    await pickLearner(p);
    await btn(p, "英検マスター").click();
    await btn(p, "準2級").click();
    // ライティング
    await btn(p, "ライティング").click();
    await p.locator(".ew-item").first().click();
    await p.locator("textarea").fill("Hello. I think it is a good idea because it is fun.");
    await btn(p, "書き終えた").click();
    const crit = p.locator(".ew-crit");
    for (let i = 0; i < (await crit.count()); i += 1) await crit.nth(i).locator(".ew-score", { hasText: "3" }).click();
    await btn(p, "記録する").click();
    await btn(p, "問題の一覧へ").click();
    await btn(p, "モード選択にもどる").click();
    // 面接練習
    await btn(p, "面接練習").click();
    await p.locator(".iv-item").first().click();
    await btn(p, "すぐに音読へ").click();
    for (let step = 0; step < 6; step += 1) {
      const answered = p.locator("button:visible", { hasText: /声に出して答えた|マイクを使わずに次へ/ }).first();
      await answered.click();
      await p.locator(".iv-mark", { hasText: "○" }).first().click();
      await p.locator(".iv-btn.next").click();
    }
    await btn(p, "カードの一覧へ").click();
    await btn(p, "モード選択にもどる").click();
    // 単語テスト
    await btn(p, "単語テスト").click();
    await btn(p, "テストを始める").click();
    await p.locator("button:visible", { hasText: "ここで採点する" }).click();
    await btn(p, "モード選択にもどる").click();
    // 模擬テスト（練習モード・ぜんぶ）
    await btn(p, "模擬テスト").click();
    await btn(p, "2026年度 第1回").click();
    await btn(p, "練習モード").click();
    await p.locator(".et-actions .et-btn").click();
    while (await p.locator(".et-nav .et-btn").count()) await p.locator(".et-nav .et-btn").click();
    await btn(p, "もどる").click();
    await btn(p, "モード選択にもどる").click();
    await btn(p, "他のアプリへ").click();
    const runs = (await historyRuns(p)).join("\n");
    for (const label of ["準2級 ライティング", "準2級 面接練習", "準2級 単語テスト", "準2級 模擬テスト"]) assert.match(runs, new RegExp(label), `${label} が履歴に無い\n${runs}`);
    await ctx.close();
  });
}

await test("2 台：iPad の小学漢字（記録する）が、同期で iPhone の履歴に出る", async () => {
  const ipad = await openApp("iPad (gen 7)", { sync: true });
  await pickLearner(ipad.p);
  await kanjiToCheck(ipad.p);
  const ok = ipad.p.locator(".kj-mark", { hasText: "○" });
  for (let i = 0; i < (await ok.count()); i += 1) await ok.nth(i).click();
  await btn(ipad.p, "記録する").click();
  await ipad.p.evaluate(async () => {
    // 画面を裏に回したときと同じく、すぐに送る
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  for (let i = 0; i < 50 && !(ghFiles.get("progress/ZWJ.json") || { text: "" }).text.includes("小学漢字"); i += 1) await ipad.p.waitForTimeout(100);
  const iphone = await openApp("iPhone 13", { sync: true });
  await pickLearner(iphone.p); // 選ぶと取り込んでから開く
  const runs = await historyRuns(iphone.p);
  assert.equal(runs.length, 1, runs.join("\n"));
  assert.match(runs[0], /小学漢字/);
  assert.match(runs[0], /⭕ 10/);
  await ipad.ctx.close();
  await iphone.ctx.close();
});

await browser.close();
stop();
console.log(`\n${passed} 件の確認がすべて通りました`);
process.exit(0);
