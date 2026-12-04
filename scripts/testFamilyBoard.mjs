/* ============================================================
   家族の伝言板のテスト（v1.63.0〜）
   - 送る：送る人・受け取る人（自分は除く）・空はだめ・500 字まで
   - 合わせ方：2 台のメッセージはどちらも残る、消した印・既読は新しいほう、500 件まで
   - 未読・既読・だれが読んだか、通知するもの（知らせた時刻より新しい未読だけ）
   - 2 台（こども・ママ）＋にせの GitHub で syncBoard：送ると相手に届く、既読が返る、同時に書いても両方残る
   - 端末の人・伝言板は学習記録の同期の対象外（studyTools… のキー）
   ============================================================ */

import assert from "node:assert/strict";

class FakeStorage {
  constructor() { this.m = new Map(); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
globalThis.window = { localStorage: new FakeStorage(), sessionStorage: new FakeStorage() };
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true, writable: true });

const B = await import("../src/familyBoard.js");
const { setSyncConfig, parseRecordKey } = await import("../src/cloudSync.js");

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log("\n家族の伝言板のテスト\n");

const T = (h) => new Date(`2026-12-04T${String(h).padStart(2, "0")}:00:00Z`);

await test("送る：受け取る人から自分を除く、受け取る人なし・空・不明な人はだめ、500 字まで", () => {
  let b = B.emptyBoard();
  let r = B.addMessage(b, { from: "mama", to: ["child", "mama"], text: " 宿題おわった？ " }, T(1));
  assert.deepEqual(r.message.to, ["child"]);
  assert.equal(r.message.text, "宿題おわった？");
  assert.ok(r.board.reads.mama[r.message.id], "送った人は既読");
  assert.equal(B.addMessage(b, { from: "mama", to: ["mama"], text: "x" }).message, null);
  assert.equal(B.addMessage(b, { from: "mama", to: ["child"], text: "  " }).message, null);
  assert.equal(B.addMessage(b, { from: "ghost", to: ["child"], text: "x" }).message, null);
  assert.equal(B.addMessage(b, { from: "papa", to: ["child"], text: "あ".repeat(600) }).message.text.length, 500);
});

await test("未読・既読・だれが読んだか・一覧の絞りこみ", () => {
  let b = B.emptyBoard();
  const m1 = B.addMessage(b, { from: "mama", to: ["child", "papa"], text: "ごはんだよ" }, T(1));
  b = m1.board;
  const m2 = B.addMessage(b, { from: "child", to: ["mama"], text: "いま行く" }, T(2));
  b = m2.board;
  assert.deepEqual(B.unreadFor(b, "child").map((m) => m.id), [m1.message.id]);
  assert.deepEqual(B.unreadFor(b, "mama").map((m) => m.id), [m2.message.id]);
  b = B.markAllRead(b, "child", T(3));
  assert.equal(B.unreadFor(b, "child").length, 0);
  assert.deepEqual(B.readersOf(b, m1.message), ["child"], "パパはまだ");
  assert.deepEqual(B.listMessages(b, "child", "inbox").map((m) => m.text), ["ごはんだよ"]);
  assert.deepEqual(B.listMessages(b, "child", "sent").map((m) => m.text), ["いま行く"]);
  assert.deepEqual(B.listMessages(b, "papa", "all").map((m) => m.text), ["ごはんだよ"], "パパに関係のないものは出ない");
});

await test("通知するもの：知らせた時刻より新しい自分あての未読だけ", () => {
  let b = B.emptyBoard();
  b = B.addMessage(b, { from: "papa", to: ["child"], text: "a" }, T(1)).board;
  b = B.addMessage(b, { from: "mama", to: ["child"], text: "b" }, T(2)).board;
  assert.equal(B.toNotify(b, "child", null).length, 2);
  assert.deepEqual(B.toNotify(b, "child", T(1).toISOString()).map((m) => m.text), ["b"]);
  assert.equal(B.toNotify(b, "papa", null).length, 0);
});

await test("合わせ方：2 台のメッセージはどちらも残る、消した印・既読は新しいほう、壊れたものは捨てる", () => {
  const a = B.addMessage(B.emptyBoard(), { from: "child", to: ["papa"], text: "A" }, T(1));
  const c = B.addMessage(B.emptyBoard(), { from: "mama", to: ["child"], text: "C" }, T(2));
  let m = B.mergeBoards(a.board, c.board);
  assert.equal(Object.keys(m.messages).length, 2);
  const del = B.deleteMessage(m, a.message.id, T(5));
  const read = B.markAllRead(m, "papa", T(4));
  m = B.mergeBoards(del, read);
  assert.ok(m.messages[a.message.id].deletedAt, "消した印は残る");
  assert.ok(m.reads.papa[a.message.id]);
  assert.equal(B.listMessages(m, "child", "all").length, 1);
  assert.deepEqual(B.mergeBoards(m, m), m, "同じものを合わせても変わらない");
  const broken = { messages: { x: { id: "x", from: "child", to: [], text: "y", at: "2026" }, y: null, z: { id: "z", from: "nobody", to: ["papa"], at: "2026" } } };
  assert.equal(Object.keys(B.normalizeBoard(broken).messages).length, 0);
});

await test("500 件まで（古いものから捨てる）", () => {
  let b = B.emptyBoard();
  for (let i = 0; i < 505; i += 1) b = B.addMessage(b, { from: "papa", to: ["mama"], text: `n${i}` }, new Date(Date.UTC(2026, 0, 1, 0, i))).board;
  assert.equal(Object.keys(b.messages).length, 500);
  assert.ok(!B.listMessages(b, "mama", "all").some((m) => m.text === "n0"));
});

await test("端末の人・伝言板・知らせた時刻は学習記録の同期の対象外", () => {
  ["studyToolsBoardV1", "studyToolsBoardMeV1", "studyToolsBoardNotifiedV1"].forEach((k) => assert.equal(parseRecordKey(k), null, k));
  B.setMe("mama");
  assert.equal(B.getMe(), "mama");
  B.setMe("nobody");
  assert.equal(B.getMe(), null);
});

/* ---------- 2 台＋にせの GitHub ---------- */

function fakeGitHub() {
  const files = new Map();
  let n = 0;
  const gh = { files, beforePut: null };
  const res = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body, text: async () => JSON.stringify(body) });
  gh.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const m = u.pathname.match(/^\/repos\/[^/]+\/[^/]+(\/contents\/(.+))?$/);
    if (!m) return res(404, {});
    if (!m[1]) return res(200, {});
    const path = decodeURIComponent(m[2]);
    if ((init.method || "GET") === "GET") {
      const f = files.get(path);
      return f ? res(200, { sha: f.sha, size: f.text.length, content: Buffer.from(f.text).toString("base64") }) : res(404, {});
    }
    if (gh.beforePut) { const fn = gh.beforePut; gh.beforePut = null; await fn(); }
    const body = JSON.parse(init.body);
    const cur = files.get(path);
    if (cur && body.sha !== cur.sha) return res(409, {});
    files.set(path, { sha: `s${++n}`, text: Buffer.from(body.content, "base64").toString() });
    return res(200, {});
  };
  return gh;
}
const gh = fakeGitHub();
globalThis.fetch = gh.fetch;
const child = new FakeStorage();
const mama = new FakeStorage();
const on = (st) => (globalThis.window = { localStorage: st, sessionStorage: new FakeStorage() });
on(child); setSyncConfig({ owner: "me", repo: "StudyToolsData", token: "t" }); B.setMe("child");
on(mama); setSyncConfig({ owner: "me", repo: "StudyToolsData", token: "t" }); B.setMe("mama");

await test("2 台：ママが送ると、こどもの端末に届いて未読になる", async () => {
  on(mama);
  B.saveLocal(B.addMessage(B.loadLocal(), { from: "mama", to: ["child"], text: "おやつは冷蔵庫だよ" }).board);
  assert.equal((await B.syncBoard()).synced, true);
  assert.ok(gh.files.get(B.REMOTE_PATH), "board/messages.json に書いた");
  on(child);
  await B.syncBoard();
  assert.deepEqual(B.unreadFor(B.loadLocal(), "child").map((m) => m.text), ["おやつは冷蔵庫だよ"]);
});

await test("2 台：こどもが読むと、ママの端末に既読が返る", async () => {
  on(child);
  B.saveLocal(B.markAllRead(B.loadLocal(), "child"));
  await B.syncBoard();
  on(mama);
  await B.syncBoard();
  const b = B.loadLocal();
  const m = B.listMessages(b, "mama", "sent")[0];
  assert.deepEqual(B.readersOf(b, m), ["child"]);
});

await test("2 台：同時に送っても（送る直前にほかの端末が書いても）両方のメッセージが残る", async () => {
  on(child);
  B.saveLocal(B.addMessage(B.loadLocal(), { from: "child", to: ["mama", "papa"], text: "テスト100点！" }).board);
  gh.beforePut = async () => {
    // こどもが送る直前に、ママの端末が別のメッセージを書く
    const saved = globalThis.window;
    on(mama);
    B.saveLocal(B.addMessage(B.loadLocal(), { from: "mama", to: ["child"], text: "7時に帰るね" }).board);
    const remote = JSON.parse(gh.files.get(B.REMOTE_PATH).text);
    const merged = B.mergeBoards(B.loadLocal(), remote);
    B.saveLocal(merged);
    const cur = gh.files.get(B.REMOTE_PATH);
    gh.files.set(B.REMOTE_PATH, { sha: cur.sha + "x", text: JSON.stringify(merged) });
    globalThis.window = saved;
  };
  await B.syncBoard();
  on(mama);
  await B.syncBoard();
  const texts = B.listMessages(B.loadLocal(), "mama", "all").map((m) => m.text).sort();
  assert.deepEqual(texts, ["7時に帰るね", "おやつは冷蔵庫だよ", "テスト100点！"].sort());
  on(child);
  await B.syncBoard();
  assert.deepEqual(B.unreadFor(B.loadLocal(), "child").map((m) => m.text), ["7時に帰るね"]);
});

await test("同期の設定がない端末：この端末だけで使える", async () => {
  const solo = new FakeStorage();
  on(solo);
  const r = await B.syncBoard();
  assert.equal(r.ok, true);
  assert.equal(r.synced, false);
});

console.log(`\n✅ ${passed} 件すべて成功\n`);
