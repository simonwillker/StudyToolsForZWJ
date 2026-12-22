/* ============================================================
   スケジュール管理のテスト（src/schedule.js・src/scheduleBackup.js）

   - 週は月曜はじまり、前後の週へ動ける
   - 項目の追加・編集・削除・並べ替え、開始・終了で時刻と状態
   - 所要時間（日をまたぐときも）、日ごと・週ごとの合計と達成率
   - 前の週の予定をコピー（状態と時刻は空）
   - 保存は勉強者ごと、バックアップの書き出し・読み込み
   ============================================================ */

import assert from "node:assert/strict";

/** localStorage の代わり（learner.js・schedule.js は window.localStorage を使う） */
const mem = new Map();
globalThis.window = {
  localStorage: {
    get length() { return mem.size; },
    key: (i) => [...mem.keys()][i] ?? null,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  },
  sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
};

const S = await import("../src/schedule.js");
const B = await import("../src/scheduleBackup.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log("\nスケジュール管理のテスト\n");

test("週は月曜はじまり（日曜はその前の月曜の週）", () => {
  assert.equal(S.weekStart("2026-11-29"), "2026-11-23"); // 日曜
  assert.equal(S.weekStart("2026-11-30"), "2026-11-30"); // 月曜
  assert.equal(S.weekStart("2026-12-05"), "2026-11-30"); // 土曜
  const days = S.weekDays("2026-11-30");
  assert.equal(days.length, 7);
  assert.equal(days[6], "2026-12-06");
  assert.equal(S.addDays("2026-11-30", -7), "2026-11-23");
  assert.equal(S.addDays("2026-12-28", 7), "2027-01-04", "年をまたぐ");
  assert.equal(S.dayLabel("2026-11-30"), "11月30日（月）");
  assert.equal(S.weekLabel("2026-12-28"), "2026年12月28日〜2027年1月3日");
});

test("追加・編集・並べ替え・削除", () => {
  let d = S.emptyData();
  d = S.addItem(d, "2026-11-30", { title: "  英検 単語 1組 ", subject: "eiken" });
  d = S.addItem(d, "2026-11-30", { title: "Sapix 算数 速さ", memo: "p.12〜", subject: "sapix" });
  d = S.addItem(d, "2026-11-30", { title: "   " }); // 名前なしは足さない
  let items = S.itemsOf(d, "2026-11-30");
  assert.equal(items.length, 2);
  assert.equal(items[0].title, "英検 単語 1組");
  assert.equal(items[0].status, "todo");
  assert.equal(items[1].memo, "p.12〜");
  const [a, b] = items;
  d = S.moveItem(d, "2026-11-30", b.id, -1);
  assert.deepEqual(S.itemsOf(d, "2026-11-30").map((x) => x.id), [b.id, a.id]);
  assert.equal(S.moveItem(d, "2026-11-30", b.id, -1), d, "一番上はそれ以上上がらない");
  d = S.updateItem(d, "2026-11-30", a.id, { title: "英検 単語 2組", subject: "nope", start: "25:00" });
  const a2 = S.itemsOf(d, "2026-11-30").find((x) => x.id === a.id);
  assert.equal(a2.title, "英検 単語 2組");
  assert.equal(a2.subject, "", "知らない分類は分類なし");
  assert.equal(a2.start, "", "おかしな時刻は入れない");
  d = S.removeItem(d, "2026-11-30", a.id);
  d = S.removeItem(d, "2026-11-30", b.id);
  assert.equal(d.days["2026-11-30"], undefined, "空になった日は消す");
});

test("開始で進行中、終了で時刻と状態（既定は完了、えらべる）", () => {
  let d = S.addItem(S.emptyData(), "2026-11-30", { title: "国語" });
  const id = S.itemsOf(d, "2026-11-30")[0].id;
  d = S.startItem(d, "2026-11-30", id, new Date(2026, 10, 30, 9, 5));
  let it = S.itemsOf(d, "2026-11-30")[0];
  assert.equal(it.status, "doing");
  assert.equal(it.start, "09:05");
  assert.equal(it.end, "");
  d = S.finishItem(d, "2026-11-30", id, undefined, new Date(2026, 10, 30, 9, 50));
  it = S.itemsOf(d, "2026-11-30")[0];
  assert.equal(it.status, "done");
  assert.equal(it.end, "09:50");
  assert.equal(S.durationMinutes(it), 45);
  d = S.finishItem(d, "2026-11-30", id, "partial", new Date(2026, 10, 30, 10, 0));
  assert.equal(S.itemsOf(d, "2026-11-30")[0].status, "partial");
  // あとから状態だけ変える
  d = S.updateItem(d, "2026-11-30", id, { status: "skipped" });
  assert.equal(S.itemsOf(d, "2026-11-30")[0].status, "skipped");
});

test("所要時間：日をまたぐとき・記録が足りないとき", () => {
  assert.equal(S.durationMinutes({ start: "23:30", end: "00:15" }), 45);
  assert.equal(S.durationMinutes({ start: "09:00", end: "" }), null);
  assert.equal(S.formatMinutes(95), "1時間35分");
  assert.equal(S.formatMinutes(120), "2時間");
  assert.equal(S.formatMinutes(40), "40分");
  assert.equal(S.formatMinutes(0), "0分");
});

test("日ごと・週ごとの合計と達成率（完了の割合）", () => {
  let d = S.emptyData();
  const add = (date, title, patch) => {
    d = S.addItem(d, date, { title });
    const it = S.itemsOf(d, date).at(-1);
    d = S.updateItem(d, date, it.id, patch);
  };
  add("2026-11-30", "a", { status: "done", start: "09:00", end: "09:30" });
  add("2026-11-30", "b", { status: "partial", start: "10:00", end: "10:20" });
  add("2026-12-02", "c", { status: "done", start: "18:00", end: "19:00" });
  add("2026-12-06", "d", { status: "skipped" });
  add("2026-12-07", "次の週", { status: "done", start: "08:00", end: "09:00" });
  const day = S.daySummary(S.itemsOf(d, "2026-11-30"));
  assert.equal(day.total, 2);
  assert.equal(day.done, 1);
  assert.equal(day.minutes, 50);
  const w = S.weekSummary(d, "2026-11-30");
  assert.equal(w.total, 4);
  assert.equal(w.done, 2);
  assert.equal(w.rate, 50);
  assert.equal(w.minutes, 110);
  assert.equal(w.counts.skipped, 1);
  assert.equal(S.weekSummary(S.emptyData(), "2026-11-30").rate, 0);
});

test("✅ 確認済み：終わった項目だけ・だれが・取り消し・やり直しや未着手にもどすと消える・集計・保存で残る", () => {
  const D = "2026-12-12";
  let d = S.emptyData();
  d = S.addItem(d, D, { title: "漢字ドリル" });
  d = S.addItem(d, D, { title: "英単語" });
  const [a, b] = S.itemsOf(d, D);
  assert.equal(S.isChecked(a), false);
  // 未着手は確認できない
  assert.equal(S.checkItem(d, D, a.id, "mama"), d);
  d = S.finishItem(d, D, a.id, "done");
  d = S.finishItem(d, D, b.id, "partial");
  assert.equal(S.daySummary(S.itemsOf(d, D)).checkable, 2);
  d = S.checkItem(d, D, a.id, "mama", 1700000000000);
  let it = S.itemsOf(d, D)[0];
  assert.equal(S.isChecked(it), true);
  assert.equal(it.checkedBy, "mama");
  assert.equal(it.checkedAt, 1700000000000);
  assert.deepEqual([S.daySummary(S.itemsOf(d, D)).checked, S.daySummary(S.itemsOf(d, D)).checkable], [1, 2]);
  // 保存・同期で残る
  const n = S.normalize(JSON.parse(JSON.stringify(d)));
  assert.equal(S.itemsOf(n, D)[0].checkedBy, "mama");
  assert.equal(S.itemsOf(S.mergeScheduleData(d, S.emptyData()), D)[0].checkedAt, 1700000000000);
  // 取り消し
  assert.equal(S.isChecked(S.itemsOf(S.uncheckItem(d, D, a.id), D)[0]), false);
  // 状態を未着手にもどすと消える。一部完了→完了は残る
  assert.equal(S.isChecked(S.itemsOf(S.updateItem(d, D, a.id, { status: "todo" }), D)[0]), false);
  d = S.checkItem(d, D, b.id, "", 1700000000001);
  assert.equal(S.isChecked(S.itemsOf(S.updateItem(d, D, b.id, { status: "done" }), D)[1]), true);
  // やり直し（開始）で消える
  assert.equal(S.isChecked(S.itemsOf(S.startItem(d, D, a.id), D)[0]), false);
  // 古いデータ（checkedAt なし）は未確認
  assert.equal(S.itemsOf(S.normalize({ days: { [D]: { items: [{ id: "x", title: "古い", status: "done" }] } } }), D)[0].checkedAt, 0);
});

test("分類に「柏小学」（v1.78.0〜）：えらべる・保存で残る", () => {
  assert.equal(S.subjectOf("kashiwa").label, "柏小学");
  let d = S.addItem(S.emptyData(), "2026-12-12", { title: "音読", subject: "kashiwa" });
  assert.equal(S.itemsOf(S.normalize(JSON.parse(JSON.stringify(d))), "2026-12-12")[0].subject, "kashiwa");
});

test("🧱 ブロック：時間割に置く・重ねない（あとへ詰める、入らなければまえ）・長さ・外す・同期で残る", () => {
  const D = "2026-12-10";
  let d = S.emptyData();
  ["英単語", "算数", "読書", "漢字"].forEach((t) => (d = S.addItem(d, D, { title: t })));
  const [a, b, c, k] = S.itemsOf(d, D);
  assert.equal(a.plan, "");
  assert.equal(a.planMin, 30);
  assert.equal(S.unplacedItems(S.itemsOf(d, D)).length, 4);
  // 18:00 に 30 分
  let r = S.placeItem(d, D, a.id, 18 * 60, 30);
  d = r.data;
  assert.equal(r.placedAt, 18 * 60);
  assert.equal(S.itemsOf(d, D)[0].plan, "18:00");
  // 18:10 あたりに 45 分 → 重なるので 18:30 へ詰める（15 分にそろえる）
  r = S.placeItem(d, D, b.id, 18 * 60 + 10, 45);
  d = r.data;
  assert.equal(S.itemsOf(d, D)[1].plan, "18:30");
  // 23:30 に 60 分 → 下に入らないので上（22:45 以前で、空いている 23:00）へ
  r = S.placeItem(d, D, c.id, 23 * 60 + 30, 60);
  d = r.data;
  assert.equal(S.itemsOf(d, D)[2].plan, "23:00");
  assert.deepEqual(S.placedItems(S.itemsOf(d, D)).map((x) => x.title), ["英単語", "算数", "読書"]);
  assert.equal(S.plannedMinutes(S.itemsOf(d, D)), 135);
  // 動かす：英単語を 18:30 へ → 算数とぶつかるので 19:15
  d = S.placeItem(d, D, a.id, 18 * 60 + 30).data;
  assert.equal(S.itemsOf(d, D)[0].plan, "19:15");
  assert.equal(S.itemsOf(d, D)[0].planMin, 30, "長さはそのまま");
  // 長さ：算数（18:30〜19:15）を 90 分に → 19:15 に英単語があるので 45 分のまま
  d = S.resizeItem(d, D, b.id, 90);
  assert.equal(S.itemsOf(d, D)[1].planMin, 45);
  d = S.resizeItem(d, D, b.id, 15);
  assert.equal(S.itemsOf(d, D)[1].planMin, 15);
  // 外す
  d = S.unplaceItem(d, D, c.id);
  assert.equal(S.itemsOf(d, D)[2].plan, "");
  assert.equal(S.unplacedItems(S.itemsOf(d, D)).map((x) => x.title).join(), "読書,漢字");
  // 範囲外の値はそろえる
  assert.equal(S.clampPlanMin(7), 30);
  assert.equal(S.clampPlanMin(500), 240);
  assert.equal(S.clampPlanMin(50), 45);
  // 1 日がいっぱいなら置けない
  let full = S.emptyData();
  full = S.addItem(full, D, { title: "長い" });
  full = S.addItem(full, D, { title: "入らない" });
  const [l1, l2] = S.itemsOf(full, D);
  for (let h = 6; h < 24; h += 4) {
    full = S.addItem(full, D, { title: `枠${h}` });
    const it = S.itemsOf(full, D).at(-1);
    full = S.placeItem(full, D, it.id, h * 60, 240).data;
  }
  full = S.placeItem(full, D, l1.id, 22 * 60, 120).data;
  const none = S.placeItem(full, D, l2.id, 12 * 60, 15);
  assert.equal(none.placedAt, null);
  assert.equal(none.data, full);
  // 保存・同期で plan と planMin が残る
  const n = S.normalize(JSON.parse(JSON.stringify(d)));
  assert.equal(S.itemsOf(n, D)[1].plan, "18:30");
  assert.equal(S.itemsOf(n, D)[1].planMin, 15);
  const m = S.mergeScheduleData(d, S.normalize({ days: {} }));
  assert.equal(S.itemsOf(m, D)[0].plan, "19:15");
  void k;
});

test("毎日の学習時間：時刻のある項目だけ足す・分類ごと・期間のまとめ（平均は今日まで）", () => {
  let d = S.emptyData();
  const add = (date, f) => {
    d = S.addItem(d, date, f);
    const items = S.itemsOf(d, date);
    if (f.start) d = S.updateItem(d, date, items[items.length - 1].id, { start: f.start, end: f.end, status: "done" });
  };
  add("2026-12-07", { title: "英単語", subject: "eiken", start: "09:00", end: "09:30" });
  add("2026-12-07", { title: "算数", subject: "sapix", start: "10:00", end: "11:15" });
  add("2026-12-07", { title: "時刻なし", subject: "eiken" });
  add("2026-12-08", { title: "読書", start: "20:00", end: "20:20" });
  add("2026-12-10", { title: "先の日", subject: "eiken", start: "09:00", end: "10:00" });
  const day = S.dayMinutes(S.itemsOf(d, "2026-12-07"));
  assert.deepEqual(day, { minutes: 105, bySubject: { eiken: 30, sapix: 75 } });
  assert.deepEqual(S.dayMinutes(S.itemsOf(d, "2026-12-08")).bySubject, { "": 20 });
  const list = S.dailyTotals(d, "2026-12-07", "2026-12-13");
  assert.equal(list.length, 7);
  assert.deepEqual(list.map((x) => x.minutes), [105, 20, 0, 60, 0, 0, 0]);
  const sum = S.totalsSummary(list, "2026-12-09");
  assert.equal(sum.minutes, 125, "先の日（12/10）は数えない");
  assert.equal(sum.days, 3);
  assert.equal(sum.studiedDays, 2);
  assert.equal(sum.avg, 42);
  assert.deepEqual(sum.best, { date: "2026-12-07", minutes: 105 });
  assert.deepEqual(sum.bySubject, { eiken: 30, sapix: 75, "": 20 });
  const empty = S.totalsSummary(S.dailyTotals(S.emptyData(), "2026-12-01", "2026-12-03"), "2026-12-09");
  assert.equal(empty.avg, 0);
  assert.equal(empty.best, null);
});

test("前の週の予定をコピー（同じ曜日、項目名だけ：メモは空・状態は未着手・時刻は空、今ある予定は残す）", () => {
  let d = S.emptyData();
  d = S.addItem(d, "2026-11-23", { title: "月の予定", subject: "eiken", memo: "m" });
  d = S.addItem(d, "2026-11-29", { title: "日の予定" });
  const first = S.itemsOf(d, "2026-11-23")[0];
  d = S.updateItem(d, "2026-11-23", first.id, { status: "done", start: "09:00", end: "10:00" });
  d = S.addItem(d, "2026-11-30", { title: "もとからある" });
  const r = S.copyPreviousWeek(d, "2026-11-30");
  assert.equal(r.added, 2);
  const mon = S.itemsOf(r.data, "2026-11-30");
  assert.deepEqual(mon.map((x) => x.title), ["もとからある", "月の予定"]);
  assert.equal(mon[1].status, "todo");
  assert.equal(mon[1].start, "");
  assert.equal(mon[1].subject, "eiken");
  assert.equal(mon[1].memo, "");
  assert.notEqual(mon[1].id, first.id);
  assert.equal(S.itemsOf(r.data, "2026-12-06")[0].title, "日の予定");
  assert.equal(S.itemsOf(r.data, "2026-11-23")[0].status, "done", "前の週はそのまま");
});

test("保存は勉強者ごと（ZWJ は名前なしのキー）、壊れたデータは直して読む", () => {
  mem.clear();
  const d = S.addItem(S.emptyData(), "2026-11-30", { title: "ZWJ の予定" });
  S.saveSchedule(d, "ZWJ");
  assert.ok(mem.has("scheduleV1"));
  assert.equal(S.loadSchedule("ZY").days["2026-11-30"], undefined);
  S.saveSchedule(S.addItem(S.emptyData(), "2026-11-30", { title: "ZY の予定" }), "ZY");
  assert.ok(mem.has("scheduleV1::ZY"));
  assert.equal(S.itemsOf(S.loadSchedule("ZWJ"), "2026-11-30")[0].title, "ZWJ の予定");
  mem.set("scheduleV1::Guest", "{壊れている");
  assert.deepEqual(S.loadSchedule("Guest").days, {});
  const n = S.normalize({ days: { bad: { items: [] }, "2026-11-30": { items: [{ title: "x", status: "??", start: "9:00" }, { title: "" }] } } });
  assert.deepEqual(Object.keys(n.days), ["2026-11-30"]);
  assert.equal(n.days["2026-11-30"].items.length, 1);
  assert.equal(n.days["2026-11-30"].items[0].status, "todo");
  assert.equal(n.days["2026-11-30"].items[0].start, "09:00", "時刻は 2 けたにそろえる");
});

test("バックアップ：書き出し・確認・読み込み（ほかのアプリのファイルは断る）", () => {
  mem.clear();
  let d = S.addItem(S.emptyData(), "2026-11-30", { title: "a" });
  d = S.addItem(d, "2026-12-01", { title: "b" });
  d = S.updateItem(d, "2026-12-01", S.itemsOf(d, "2026-12-01")[0].id, { status: "done" });
  S.saveSchedule(d, "ZWJ");
  const backup = B.buildBackup("ZWJ");
  const desc = B.describeBackup(backup);
  assert.deepEqual([desc.days, desc.items, desc.done, desc.from, desc.to], [2, 2, 1, "2026-11-30", "2026-12-01"]);
  const parsed = B.parseBackup(JSON.stringify(backup));
  assert.ok(parsed.ok);
  mem.clear();
  B.applyBackup(parsed.backup, "Guest");
  assert.equal(S.itemsOf(S.loadSchedule("Guest"), "2026-12-01")[0].status, "done");
  assert.equal(B.parseBackup("{").ok, false);
  const other = B.parseBackup(JSON.stringify({ format: "eiken-study-backup", version: 1, data: {} }));
  assert.equal(other.ok, false);
  assert.match(other.error, /英検/);
  assert.equal(B.parseBackup(JSON.stringify({ format: "schedule-backup", version: 99, data: {} })).ok, false);
  assert.match(B.backupFileName(new Date(2026, 10, 30)), /^schedule-backup-20261130\.json$/);
});

test("同期：2 台で足した予定はどちらも残る（項目ごとに合わせる）", () => {
  const base = S.addItem(S.emptyData(), "2026-11-30", { title: "共通" });
  const ipad = S.addItem(base, "2026-11-30", { title: "iPad で追加" });
  const pc = S.addItem(base, "2026-12-01", { title: "PC で追加" });
  const m = S.mergeScheduleData(ipad, pc);
  assert.deepEqual(S.itemsOf(m, "2026-11-30").map((x) => x.title), ["共通", "iPad で追加"]);
  assert.deepEqual(S.itemsOf(m, "2026-12-01").map((x) => x.title), ["PC で追加"]);
  assert.deepEqual(S.mergeScheduleData(pc, ipad).days, m.days, "どちらから合わせても同じ");
});

test("同期：同じ項目は新しく変えたほう、消した項目は生き返らない", () => {
  let base = S.addItem(S.emptyData(), "2026-11-30", { title: "a" });
  base = S.addItem(base, "2026-11-30", { title: "b" });
  const [a, b] = S.itemsOf(base, "2026-11-30");
  const ipad = S.finishItem(base, "2026-11-30", a.id, "done", new Date(2026, 10, 30, 10, 0));
  const pc = S.removeItem(base, "2026-11-30", b.id);
  const m = S.mergeScheduleData(ipad, pc);
  const items = S.itemsOf(m, "2026-11-30");
  assert.deepEqual(items.map((x) => x.title), ["a"], "消した b は戻らない");
  assert.equal(items[0].status, "done", "iPad で完了にしたのが残る");
  // 消したあとにもう一方で直した項目は残す
  const later = S.updateItem(base, "2026-11-30", b.id, { memo: "あとで直した" });
  assert.equal(S.itemsOf(S.mergeScheduleData(pc, later), "2026-11-30").length, 2);
});

test("同期：v1.48.0 の記録（項目の時刻なし）も合わせられる", () => {
  const old = { version: 1, days: { "2026-11-30": { items: [{ id: "x1", title: "前の版で追加", status: "todo" }] } } };
  const now = S.addItem(S.emptyData(), "2026-11-30", { title: "新しい版で追加" });
  const m = S.mergeScheduleData(old, now);
  assert.equal(S.itemsOf(m, "2026-11-30").length, 2);
});

test("折りたたみ：既定は今日だけ開く。手で変えた日だけ覚え、既定にもどしたら忘れる", () => {
  const today = "2026-12-03";
  assert.equal(S.isDayOpen(today, today, {}), true);
  assert.equal(S.isDayOpen("2026-12-02", today, {}), false);
  let f = S.setDayOpen({}, "2026-12-02", true, today);
  assert.deepEqual(f, { "2026-12-02": true });
  assert.equal(S.isDayOpen("2026-12-02", today, f), true);
  f = S.setDayOpen(f, today, false, today);
  assert.equal(S.isDayOpen(today, today, f), false, "今日も閉じられる");
  f = S.setDayOpen(f, "2026-12-02", false, today);
  assert.deepEqual(f, { [today]: false }, "既定と同じになった日は覚えない");
  // 日付が変わると、覚えていない日は新しい「今日」だけが開く
  assert.equal(S.isDayOpen("2026-12-04", "2026-12-04", f), true);
});

test("折りたたみ：週をまとめて開く・閉じる、覚えるのは最大 60 日（古い日から捨てる）", () => {
  const today = "2026-12-03";
  const days = S.weekDays(S.weekStart(today));
  const open = S.setWeekOpen({}, days, true, today);
  assert.ok(days.every((d) => S.isDayOpen(d, today, open)));
  const closed = S.setWeekOpen(open, days, false, today);
  assert.ok(days.every((d) => !S.isDayOpen(d, today, closed)));
  assert.deepEqual(closed, { [today]: false });
  let f = {};
  for (let i = 0; i < 70; i += 1) f = S.setDayOpen(f, S.addDays("2026-09-01", i), true, today);
  assert.equal(Object.keys(f).length, 60);
  assert.equal(f["2026-09-01"], undefined);
});

const { parseRecordKey, mergeRecords } = await import("../src/cloudSync.js");
test("折りたたみ：勉強者ごとに端末に覚え、同期の対象にしない", () => {
  S.saveFolds({ "2026-12-02": true }, "ZY");
  assert.deepEqual(S.loadFolds("ZY"), { "2026-12-02": true });
  assert.deepEqual(S.loadFolds("ZWJ"), {});
  assert.equal(parseRecordKey(S.FOLD_KEY), null);
  assert.equal(parseRecordKey(`${S.FOLD_KEY}::ZY`), null);
});

test("公示版：勉強者ごとに保存・読み直し、壊れたデータ・長すぎる文は直す", () => {
  assert.deepEqual(S.loadBoard("ZWJ"), { text: "", updatedAt: null });
  const b = S.saveBoard("\n・宿題は 19:00 まで\r\n・英検 35 語\n\n", "ZWJ", new Date("2026-12-03T10:00:00Z"));
  assert.equal(b.text, "・宿題は 19:00 まで\n・英検 35 語");
  assert.deepEqual(S.loadBoard("ZWJ"), b);
  assert.equal(S.loadBoard("ZY").text, "", "ほかの勉強者とは別");
  assert.equal(S.normalizeBoard({ text: "x".repeat(5000) }).text.length, S.BOARD_MAX_LENGTH);
  assert.deepEqual(S.normalizeBoard("oops"), { text: "", updatedAt: null });
  assert.deepEqual(S.normalizeBoard({ text: 5 }), { text: "", updatedAt: null });
});

test("公示版：同期の対象（ほかの端末にも同じルール）、新しく書いたほうが残る", () => {
  assert.deepEqual(parseRecordKey(S.BOARD_KEY), { base: "scheduleBoardV1", learner: "ZWJ" });
  assert.deepEqual(parseRecordKey(`${S.BOARD_KEY}::ZY`), { base: "scheduleBoardV1", learner: "ZY" });
  const base = JSON.stringify({ text: "A", updatedAt: "2026-12-01T00:00:00.000Z" });
  const ipad = JSON.stringify({ text: "A（iPad で書きかえ）", updatedAt: "2026-12-03T09:00:00.000Z" });
  const m = mergeRecords({ scheduleBoardV1: { t: 100, v: base } }, { scheduleBoardV1: { t: 200, v: ipad } }, { scheduleBoardV1: base });
  assert.equal(JSON.parse(m.scheduleBoardV1.v).text, "A（iPad で書きかえ）");
});

test("公示版：バックアップに入り、戻せる。古いバックアップ（予定だけ）でも公示版は消えない", () => {
  S.saveBoard("ルール1", "Guest");
  const backup = B.buildBackup("Guest");
  assert.equal(backup.data.scheduleBoardV1.text, "ルール1");
  assert.equal(B.describeBackup(backup).hasBoard, true);
  S.saveBoard("べつのルール", "Guest");
  B.applyBackup(B.parseBackup(JSON.stringify(backup)).backup, "Guest");
  assert.equal(S.loadBoard("Guest").text, "ルール1");
  const old = { format: "schedule-backup", version: 1, data: { scheduleV1: { version: 1, days: {} } } };
  assert.equal(B.parseBackup(JSON.stringify(old)).ok, true);
  B.applyBackup(old, "Guest");
  assert.equal(S.loadBoard("Guest").text, "ルール1");
  assert.equal(B.describeBackup(old).hasBoard, false);
});

/* ---------- 🎲 ランダム（くじ引き、v1.95.0〜） ---------- */

const L = await import("../src/scheduleLottery.js");

test("くじ：分類に 算数・国語・社会・理科・英語 があり、「ランダム」は保存する分類にはならない", () => {
  ["math", "japanese", "social", "science", "english"].forEach((id) => assert.equal(S.subjectOf(id).id, id));
  assert.equal(S.subjectOf(L.RANDOM_SUBJECT).id, "");
  const d = S.addItem(S.emptyData(), "2026-12-21", { title: "x", subject: L.RANDOM_SUBJECT });
  assert.equal(S.itemsOf(d, "2026-12-21")[0].subject, "");
});

test("くじ：はじめの候補は 8 つ（算数／国語 漢字テスト／社会／理科／英語 4 つ）", () => {
  const set = L.defaultSettings();
  assert.deepEqual(set.items.map(L.candidateLabel), ["算数", "国語 漢字テスト", "社会", "理科", "英語 聴力", "英語 文法・穴埋め", "英語 文章読む", "英語 作文"]);
  set.items.forEach((c) => assert.ok(S.subjectOf(c.subject).id, c.title));
});

test("くじ：drawIndex は 0〜n-1 におさまり、どれも出る", () => {
  assert.equal(L.drawIndex(8, () => 0), 0);
  assert.equal(L.drawIndex(8, () => 0.999999), 7);
  assert.equal(L.drawIndex(8, () => 1), 7); // 1 を返す壊れた乱数でもはみ出さない
  assert.equal(L.drawIndex(8, () => NaN), 0);
  assert.equal(L.drawIndex(0), -1);
  const seen = new Set();
  for (let i = 0; i < 8; i += 1) seen.add(L.drawIndex(8, () => (i + 0.5) / 8));
  assert.equal(seen.size, 8);
  // 本物の乱数でもかたよりすぎない（8000 回でどれも 700〜1300 回）
  const counts = Array(8).fill(0);
  for (let i = 0; i < 8000; i += 1) counts[L.drawIndex(8)] += 1;
  counts.forEach((n) => assert.ok(n > 700 && n < 1300, String(counts)));
  assert.equal(L.drawCandidate(L.DEFAULT_CANDIDATES, () => 0.15).candidate.title, "漢字テスト");
  assert.equal(L.drawCandidate([], () => 0.5), null);
});

test("くじ：演出は 2〜4 秒、何周か回って引いた候補で止まり、だんだんゆっくり", () => {
  for (let n = 2; n <= 12; n += 1) {
    for (let target = 0; target < n; target += 1) {
      [-1, 0, target].forEach((from) => {
        const plan = L.spinPlan(n, target, { from, loops: 3, total: 3000 });
        assert.equal(plan[plan.length - 1].index, target);
        assert.ok(plan.length >= 3 * n + 1);
        const sum = plan.reduce((a, p) => a + p.delay, 0);
        assert.equal(sum, 3000);
        plan.forEach((p) => assert.ok(p.index >= 0 && p.index < n && p.delay > 0));
        // 光は 1 つずつ隣へ
        plan.slice(1).forEach((p, k) => assert.equal(p.index, (plan[k].index + 1) % n));
        assert.ok(plan[plan.length - 1].delay > plan[0].delay * 3);
      });
    }
  }
  const sum = (p) => p.reduce((a, x) => a + x.delay, 0);
  assert.equal(sum(L.spinPlan(8, 3, { total: 99999 })), L.SPIN_MAX_MS);
  assert.equal(sum(L.spinPlan(8, 3, { total: 10 })), L.SPIN_MIN_MS);
  assert.deepEqual(L.spinPlan(8, 8), []);
  assert.deepEqual(L.spinPlan(0, 0), []);
});

test("くじ：決まった候補が分類と項目名でスケジュールに入り、印は保存・同期・バックアップで残る", () => {
  const f = L.itemFieldsFromCandidate({ subject: "japanese", title: "漢字テスト" }, "20 問");
  assert.deepEqual(f, { title: "漢字テスト", subject: "japanese", memo: "20 問", random: true });
  let d = S.addItem(S.emptyData(), "2026-12-21", f);
  d = S.addItem(d, "2026-12-21", { title: "ふつう", subject: "eiken" });
  const [a, b] = S.itemsOf(d, "2026-12-21");
  assert.equal(a.subject, "japanese");
  assert.equal(a.title, "漢字テスト");
  assert.equal(a.random, true);
  assert.equal("random" in b, false); // くじで決めていない項目の形は今までどおり
  // 開始・終了・状態はいつもどおり
  d = S.startItem(d, "2026-12-21", a.id, new Date(2026, 11, 21, 17, 0));
  d = S.finishItem(d, "2026-12-21", a.id, "done", new Date(2026, 11, 21, 17, 30));
  const done = S.itemsOf(d, "2026-12-21")[0];
  assert.equal(done.status, "done");
  assert.equal(S.durationMinutes(done), 30);
  assert.equal(done.random, true);
  // normalize（読み込み・同期）で残る。壊れた値は付けない
  assert.equal(S.normalize(JSON.parse(JSON.stringify(d))).days["2026-12-21"].items[0].random, true);
  const odd = S.normalize({ days: { "2026-12-21": { items: [{ id: "x", title: "t", random: "yes" }] } } });
  assert.equal("random" in odd.days["2026-12-21"].items[0], false);
  // 編集で分類を手で変えたら印は外れる（random: false）、印のない項目に false を渡してもキーは増えない
  const off = S.updateItem(d, "2026-12-21", a.id, { subject: "math", random: false });
  assert.equal("random" in S.itemsOf(off, "2026-12-21")[0], false);
  const off2 = S.updateItem(d, "2026-12-21", b.id, { title: "ふつう2", random: false });
  assert.equal("random" in S.itemsOf(off2, "2026-12-21")[1], false);
  assert.equal(S.updateItem(off, "2026-12-21", a.id, { random: true }).days["2026-12-21"].items[0].random, true);
  const m = S.mergeScheduleData(d, S.emptyData());
  assert.equal(m.days["2026-12-21"].items[0].random, true);
  // 前の週のコピーには印を付けない（コピーしたのはくじで決めていない）
  const c = S.copyPreviousWeek(d, S.addDays(S.weekStart("2026-12-21"), 7));
  const copied = S.itemsOf(c.data, "2026-12-28");
  assert.equal(copied[0].subject, "japanese");
  assert.equal("random" in copied[0], false);
});

test("くじ：候補の編集は勉強者ごとに保存、2 つ未満・壊れた値ははじめの候補、同じものは 1 つ", () => {
  assert.equal(L.loadLotterySettings("ZY").items.length, 8);
  const saved = L.saveLotterySettings([
    { subject: "math", title: " 計算 ドリル " },
    { subject: "math", title: "計算 ドリル" },
    { subject: "science", title: "" },
    { subject: "nope", title: "" },
    { subject: "english", title: "x".repeat(50) },
  ], "ZY", new Date("2026-12-21T00:00:00Z"));
  assert.deepEqual(saved.items, [
    { subject: "math", title: "計算 ドリル" },
    { subject: "science", title: "理科" },
    { subject: "english", title: "x".repeat(L.MAX_TITLE) },
  ]);
  assert.equal(L.loadLotterySettings("ZY").items.length, 3);
  assert.equal(L.loadLotterySettings("Guest").items.length, 8); // ほかの勉強者はそのまま
  assert.equal(window.localStorage.getItem("scheduleLotterySettingsV1::ZY") !== null, true);
  assert.equal(L.saveLotterySettings([{ subject: "math", title: "a" }], "ZY"), null);
  assert.equal(L.loadLotterySettings("ZY").items.length, 3); // 失敗したら前のまま
  const many = Array.from({ length: 20 }, (_, i) => ({ subject: "math", title: `t${i}` }));
  assert.equal(L.saveLotterySettings(many, "ZY").items.length, L.MAX_CANDIDATES);
  assert.equal(L.normalizeLotterySettings({ items: "x" }).items.length, 8);
  assert.equal(L.normalizeLotterySettings(null).items.length, 8);
  assert.equal(L.resetLotterySettings("ZY").items.length, 8);
  assert.equal(L.loadLotterySettings("ZY").items.length, 8);
});

test("くじ：候補は同期の対象（キーまるごと新しいほう）で、バックアップに入り戻せる", () => {
  const a = JSON.stringify({ version: 1, items: [{ subject: "math", title: "A" }, { subject: "math", title: "B" }] });
  const b = JSON.stringify({ version: 1, items: [{ subject: "english", title: "C" }, { subject: "english", title: "D" }] });
  const m = mergeRecords({ scheduleLotterySettingsV1: { t: 100, v: a } }, { scheduleLotterySettingsV1: { t: 200, v: b } }, { scheduleLotterySettingsV1: a });
  assert.equal(JSON.parse(m.scheduleLotterySettingsV1.v).items[0].title, "C");
  L.saveLotterySettings([{ subject: "math", title: "X" }, { subject: "social", title: "Y" }], "Guest");
  const backup = B.buildBackup("Guest");
  assert.equal(backup.data.scheduleLotterySettingsV1.items.length, 2);
  L.resetLotterySettings("Guest");
  B.applyBackup(B.parseBackup(JSON.stringify(backup)).backup, "Guest");
  assert.equal(L.loadLotterySettings("Guest").items[1].title, "Y");
  // 候補の入っていない古いバックアップを戻しても候補は消えない
  B.applyBackup({ format: "schedule-backup", version: 1, data: { scheduleV1: { version: 1, days: {} } } }, "Guest");
  assert.equal(L.loadLotterySettings("Guest").items[1].title, "Y");
});

console.log(`\n✅ ${passed} 件すべて成功\n`);
