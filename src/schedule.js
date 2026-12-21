/* ============================================================
   スケジュール管理（v1.48.0）

   週（月〜日）ごとに、毎日の学習内容を自分で決めて、
   開始・終了の時刻と状態（未着手／進行中／完了／一部完了／やらなかった）を残す。

   - 保存：localStorage の scheduleV1（勉強者ごと。ZWJ は名前なし、ほかは "::ZY" など）
     { version: 1, days: { "2026-11-30": { items: [項目…] } }, removed: { 項目id: 消した時刻(ms) }, updatedAt }
     項目：{ id, title, memo, subject, status, start: "HH:MM" | "", end: "HH:MM" | "", plan: "HH:MM" | "", planMin, u: 最後に変えた時刻(ms) }
     start・end は実際にやった時刻、plan・planMin は「🧱 ブロック」で置いた予定の時刻と長さ（v1.74.0〜）
     random: true は「🎲 ランダム」のくじ引きで決めた項目（v1.94.0〜。くじで決めていない項目にはキーが無い）
     checkedAt・checkedBy は「✅ 確認済み」（v1.76.0〜）：おうちの人が終わった宿題を確かめた時刻(ms、0 は未確認)と、
     確かめた人（家族の伝言板の「この端末はだれ？」の papa・mama など。わからなければ ""）
   - 端末をまたいだ同期（v1.48.1〜）は項目ごとに合わせる（mergeScheduleData）。
     同じ項目は u が新しいほう、消した項目は removed に残して、ほかの端末から生き返らないようにする
   - GitHub 同期（cloudSync.js の対象キー）とバックアップ（scheduleBackup.js）の対象
   - 画面（ScheduleApp.jsx）からはこのファイルの関数だけを使う。node のテストでも動く
   ============================================================ */

import { learnerKey } from "./learner.js";

export const STORAGE_KEY = "scheduleV1";

export const STATUSES = [
  { id: "todo", label: "未着手", color: "#6B7280", bg: "#F3F4F6" },
  { id: "doing", label: "進行中", color: "#1D4ED8", bg: "#DBEAFE" },
  { id: "done", label: "完了", color: "#166534", bg: "#DCFCE7" },
  { id: "partial", label: "一部完了", color: "#92400E", bg: "#FEF3C7" },
  { id: "skipped", label: "やらなかった", color: "#991B1B", bg: "#FEE2E2" },
];

/** 終了したときに選べる状態（先頭が既定） */
export const FINISH_STATUSES = ["done", "partial", "skipped"];

export const SUBJECTS = [
  { id: "", label: "分類なし" },
  // v1.94.0〜 教科（🎲 ランダムのくじ引きで決まる項目など）
  { id: "math", label: "算数", color: "#2563EB" },
  { id: "japanese", label: "国語", color: "#DC2626" },
  { id: "social", label: "社会", color: "#B45309" },
  { id: "science", label: "理科", color: "#059669" },
  { id: "english", label: "英語", color: "#7C3AED" },
  { id: "eiken", label: "英検", color: "#8A3B2F" },
  { id: "sapix", label: "Sapix", color: "#2F7A8A" },
  { id: "claude", label: "Claude勉強", color: "#C8743D" },
  // v1.78.0〜 学校（柏小学）の宿題など
  { id: "kashiwa", label: "柏小学", color: "#2F6FB0" },
  { id: "other", label: "その他", color: "#5A3B8A" },
];

export const WEEKDAY = ["日", "月", "火", "水", "木", "金", "土"];

export function statusOf(id) {
  return STATUSES.find((s) => s.id === id) || STATUSES[0];
}

export function subjectOf(id) {
  return SUBJECTS.find((s) => s.id === id) || SUBJECTS[0];
}

/* ---------- 日付（すべて端末の時刻で数える） ---------- */

function pad(n) {
  return String(n).padStart(2, "0");
}

/** Date → "2026-11-30" */
export function ymd(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "2026-11-30" → Date（その日の 0:00） */
export function parseYmd(s) {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(dateStr, n) {
  const d = parseYmd(dateStr);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

/** その日をふくむ週の月曜日 */
export function weekStart(dateStr) {
  const d = parseYmd(dateStr);
  const back = (d.getDay() + 6) % 7; // 月=0 … 日=6
  return addDays(dateStr, -back);
}

/** 月曜日から 7 日ぶん */
export function weekDays(mondayStr) {
  return Array.from({ length: 7 }, (_, i) => addDays(mondayStr, i));
}

/** "11月30日（月）" */
export function dayLabel(dateStr) {
  const d = parseYmd(dateStr);
  return `${d.getMonth() + 1}月${d.getDate()}日（${WEEKDAY[d.getDay()]}）`;
}

/** "2026年11月30日〜12月6日" */
export function weekLabel(mondayStr) {
  const a = parseYmd(mondayStr);
  const b = parseYmd(addDays(mondayStr, 6));
  const right = a.getFullYear() === b.getFullYear() ? `${b.getMonth() + 1}月${b.getDate()}日` : `${b.getFullYear()}年${b.getMonth() + 1}月${b.getDate()}日`;
  return `${a.getFullYear()}年${a.getMonth() + 1}月${a.getDate()}日〜${right}`;
}

/* ---------- 時刻と所要時間 ---------- */

/** Date → "HH:MM" */
export function clockOf(d = new Date()) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toMinutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/** "9:05" → "09:05"。時刻でなければ "" */
function normClock(hhmm) {
  const m = toMinutes(hhmm);
  return m === null ? "" : `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** 所要時間（分）。開始か終了が無ければ null。終了が開始より前なら日をまたいだとみなす */
export function durationMinutes(item) {
  const s = toMinutes(item && item.start);
  const e = toMinutes(item && item.end);
  if (s === null || e === null) return null;
  return e >= s ? e - s : e + 24 * 60 - s;
}

/** 95 → "1時間35分"、40 → "40分"、0 → "0分" */
export function formatMinutes(min) {
  if (!min) return "0分";
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (!h) return `${m}分`;
  return m ? `${h}時間${m}分` : `${h}時間`;
}

/* ---------- 集計 ---------- */

export function daySummary(items) {
  const list = items || [];
  const counts = Object.fromEntries(STATUSES.map((s) => [s.id, 0]));
  let minutes = 0;
  list.forEach((it) => {
    counts[statusOf(it.status).id] += 1;
    minutes += durationMinutes(it) || 0;
  });
  const checkable = list.filter(canCheck).length;
  const checked = list.filter((it) => canCheck(it) && isChecked(it)).length;
  return { total: list.length, done: counts.done, counts, minutes, checkable, checked };
}

/** 週の合計。達成率は「完了」の数 ÷ 予定の数 */
export function weekSummary(data, mondayStr) {
  const counts = Object.fromEntries(STATUSES.map((s) => [s.id, 0]));
  let total = 0;
  let minutes = 0;
  weekDays(mondayStr).forEach((d) => {
    const s = daySummary(itemsOf(data, d));
    total += s.total;
    minutes += s.minutes;
    STATUSES.forEach((st) => (counts[st.id] += s.counts[st.id]));
  });
  const rate = total ? Math.round((counts.done / total) * 100) : 0;
  return { total, done: counts.done, counts, minutes, rate };
}

/* ---------- 毎日の学習時間（v1.73.0〜） ---------- */

/** その日の学習時間（分）と、分類ごとの内訳。開始・終了の両方がある項目だけ数える */
export function dayMinutes(items) {
  const bySubject = {};
  let minutes = 0;
  (items || []).forEach((it) => {
    const m = durationMinutes(it);
    if (!m) return;
    minutes += m;
    const sub = subjectOf(it.subject).id;
    bySubject[sub] = (bySubject[sub] || 0) + m;
  });
  return { minutes, bySubject };
}

/** from〜to（両端ふくむ、古い順）の毎日の学習時間 [{ date, minutes, bySubject }] */
export function dailyTotals(data, from, to) {
  const out = [];
  for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i += 1) {
    out.push({ date: d, ...dayMinutes(itemsOf(data, d)) });
  }
  return out;
}

/**
 * 期間のまとめ。平均は今日までの日数で割る（先の日は数えない）
 * { minutes, days, studiedDays, avg, best: { date, minutes } | null, bySubject }
 */
export function totalsSummary(list, today) {
  const past = (list || []).filter((x) => x.date <= today);
  const bySubject = {};
  let minutes = 0;
  let best = null;
  past.forEach((x) => {
    minutes += x.minutes;
    Object.entries(x.bySubject || {}).forEach(([k, v]) => (bySubject[k] = (bySubject[k] || 0) + v));
    if (x.minutes > 0 && (!best || x.minutes > best.minutes)) best = { date: x.date, minutes: x.minutes };
  });
  const studiedDays = past.filter((x) => x.minutes > 0).length;
  return { minutes, days: past.length, studiedDays, avg: past.length ? Math.round(minutes / past.length) : 0, best, bySubject };
}

/* ---------- 🧱 ブロック：時間割に置く予定（v1.74.0〜） ---------- */

/** 時間割の範囲（分）と 1 マス（分） */
export const GRID_START = 6 * 60;
export const GRID_END = 24 * 60;
export const SLOT_MIN = 15;
export const DEFAULT_PLAN_MIN = 30;
export const MAX_PLAN_MIN = 4 * 60;

export function clampPlanMin(v) {
  const n = Math.round(Number(v) / SLOT_MIN) * SLOT_MIN;
  if (!Number.isFinite(n) || n < SLOT_MIN) return DEFAULT_PLAN_MIN;
  return Math.min(MAX_PLAN_MIN, n);
}

/** "HH:MM" → 分（置いていなければ null） */
export function planStartMin(item) {
  return toMinutes(item && item.plan);
}

/** 分 → "HH:MM" */
export function minToClock(min) {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

/** 時間割に置いた項目（開始の早い順） */
export function placedItems(items) {
  return (items || []).filter((it) => planStartMin(it) !== null).sort((a, b) => planStartMin(a) - planStartMin(b));
}

/** まだ置いていない項目（並びはそのまま） */
export function unplacedItems(items) {
  return (items || []).filter((it) => planStartMin(it) === null);
}

/**
 * 長さ len の項目を want（分）のあたりに置ける開始時刻。ほかのブロックと重ねない。
 * want から下（あと）へ詰めて探し、入らなければ上（まえ）へ。どこにも入らなければ null
 */
export function findFreeStart(items, id, want, len) {
  const busy = placedItems(items)
    .filter((it) => it.id !== id)
    .map((it) => [planStartMin(it), planStartMin(it) + clampPlanMin(it.planMin)]);
  const fits = (s) => s >= GRID_START && s + len <= GRID_END && busy.every(([a, b]) => s + len <= a || s >= b);
  const w = Math.min(Math.max(GRID_START, Math.round(want / SLOT_MIN) * SLOT_MIN), GRID_END - len);
  for (let s = w; s + len <= GRID_END; s += SLOT_MIN) if (fits(s)) return s;
  for (let s = w - SLOT_MIN; s >= GRID_START; s -= SLOT_MIN) if (fits(s)) return s;
  return null;
}

/** 項目を時間割に置く（動かす）。入らなければ data をそのまま返す。{ data, placedAt: 分 | null } */
export function placeItem(data, date, id, want, len) {
  const items = itemsOf(data, date);
  const it = items.find((x) => x.id === id);
  if (!it) return { data, placedAt: null };
  const size = clampPlanMin(len || it.planMin);
  const at = findFreeStart(items, id, want, size);
  if (at === null) return { data, placedAt: null };
  return { data: updateItem(data, date, id, { plan: minToClock(at), planMin: size }), placedAt: at };
}

/** 長さを変える（15 分ずつ）。下のブロックにぶつかるなら、入る長さまで */
export function resizeItem(data, date, id, len) {
  const items = itemsOf(data, date);
  const it = items.find((x) => x.id === id);
  if (!it) return data;
  const size = clampPlanMin(len);
  const s = planStartMin(it);
  if (s === null) return updateItem(data, date, id, { planMin: size });
  for (let L = size; L >= SLOT_MIN; L -= SLOT_MIN) {
    if (findFreeStart(items, id, s, L) === s) return updateItem(data, date, id, { planMin: L });
  }
  return data;
}

/** 時間割から外す（トレーにもどす） */
export function unplaceItem(data, date, id) {
  return updateItem(data, date, id, { plan: "" });
}

/** その日に置いた予定の合計（分） */
export function plannedMinutes(items) {
  return placedItems(items).reduce((n, it) => n + clampPlanMin(it.planMin), 0);
}

/* ---------- データ（変更はすべて新しいオブジェクトを返す） ---------- */

export function emptyData() {
  return { version: 1, days: {}, removed: {}, updatedAt: null };
}

/** 壊れたデータ・知らない値は直して読む */
export function normalize(raw) {
  const out = emptyData();
  if (!raw || typeof raw !== "object" || !raw.days || typeof raw.days !== "object") return out;
  out.updatedAt = raw.updatedAt || null;
  if (raw.removed && typeof raw.removed === "object") {
    Object.entries(raw.removed).forEach(([id, t]) => {
      if (Number(t) > 0) out.removed[id] = Number(t);
    });
  }
  Object.entries(raw.days).forEach(([date, day]) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const items = (day && Array.isArray(day.items) ? day.items : [])
      .filter((it) => it && typeof it.title === "string" && it.title.trim())
      .map((it) => ({
        id: String(it.id || newId()),
        title: it.title.trim(),
        memo: typeof it.memo === "string" ? it.memo : "",
        subject: subjectOf(it.subject).id,
        status: statusOf(it.status).id,
        start: normClock(it.start),
        end: normClock(it.end),
        plan: normClock(it.plan),
        planMin: clampPlanMin(it.planMin),
        checkedAt: Number(it.checkedAt) > 0 ? Number(it.checkedAt) : 0,
        checkedBy: typeof it.checkedBy === "string" ? it.checkedBy.slice(0, 20) : "",
        u: Number(it.u) > 0 ? Number(it.u) : 0,
        ...(it.random === true ? { random: true } : {}),
      }));
    if (items.length) out.days[date] = { items };
  });
  return out;
}

let seq = 0;
export function newId() {
  seq += 1;
  return `s${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function itemsOf(data, date) {
  return (data && data.days && data.days[date] && data.days[date].items) || [];
}

/** 変えた時刻。同じミリ秒に 2 回変えても後のほうが新しくなるように */
let lastStamp = 0;
function stamp() {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return lastStamp;
}

function withItems(data, date, items, removedIds = []) {
  const days = { ...data.days };
  if (items.length) days[date] = { items };
  else delete days[date];
  const removed = { ...(data.removed || {}) };
  removedIds.forEach((id) => (removed[id] = stamp()));
  return { ...data, days, removed, updatedAt: new Date().toISOString() };
}

export function addItem(data, date, fields) {
  const title = String((fields && fields.title) || "").trim();
  if (!title) return data;
  const item = {
    id: newId(),
    title,
    memo: String((fields && fields.memo) || ""),
    subject: subjectOf(fields && fields.subject).id,
    status: "todo",
    start: "",
    end: "",
    plan: "",
    planMin: DEFAULT_PLAN_MIN,
    checkedAt: 0,
    checkedBy: "",
    u: stamp(),
  };
  if (fields && fields.random === true) item.random = true;
  return withItems(data, date, [...itemsOf(data, date), item]);
}

export function updateItem(data, date, id, patch) {
  const items = itemsOf(data, date).map((it) => {
    if (it.id !== id) return it;
    const next = { ...it, ...patch, u: stamp() };
    if (patch.title !== undefined) next.title = String(patch.title).trim() || it.title;
    if (patch.subject !== undefined) next.subject = subjectOf(patch.subject).id;
    if (patch.status !== undefined) next.status = statusOf(patch.status).id;
    ["start", "end", "plan"].forEach((k) => {
      if (patch[k] !== undefined) next[k] = normClock(patch[k]);
    });
    if (patch.planMin !== undefined) next.planMin = clampPlanMin(patch.planMin);
    // くじで決めた印（v1.94.0〜）：true のときだけキーを持つ
    if (patch.random !== undefined) {
      if (patch.random === true) next.random = true;
      else delete next.random;
    }
    if (patch.checkedAt !== undefined) next.checkedAt = Number(patch.checkedAt) > 0 ? Number(patch.checkedAt) : 0;
    // 終わっていない状態にもどしたら、確認は取り消す
    if (patch.status !== undefined && !CHECKABLE_STATUSES.includes(next.status)) {
      next.checkedAt = 0;
      next.checkedBy = "";
    }
    return next;
  });
  return withItems(data, date, items);
}

export function removeItem(data, date, id) {
  if (!itemsOf(data, date).some((it) => it.id === id)) return data;
  return withItems(data, date, itemsOf(data, date).filter((it) => it.id !== id), [id]);
}

/** dir: -1 で上へ、+1 で下へ */
export function moveItem(data, date, id, dir) {
  const items = [...itemsOf(data, date)];
  const i = items.findIndex((it) => it.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= items.length) return data;
  // 並べた順もほかの端末に伝わるように、動かした 2 つの時刻を新しくする
  [items[i], items[j]] = [{ ...items[j], u: stamp() }, { ...items[i], u: stamp() }];
  return withItems(data, date, items);
}

/** 「開始」：今の時刻を開始に入れて進行中に（終了はいったん消す） */
export function startItem(data, date, id, now = new Date()) {
  // やり直すときは確認も取り消す
  return updateItem(data, date, id, { start: clockOf(now), end: "", status: "doing", checkedAt: 0, checkedBy: "" });
}

/* ---------- ✅ 確認済み（v1.76.0〜） ---------- */

/** 確認できる状態（終わったもの：完了・一部完了） */
export const CHECKABLE_STATUSES = ["done", "partial"];

export function canCheck(item) {
  return !!item && CHECKABLE_STATUSES.includes(item.status);
}

export function isChecked(item) {
  return !!item && Number(item.checkedAt) > 0;
}

/** 確認済みにする（by：確かめた人の id）。終わっていない項目はそのまま */
export function checkItem(data, date, id, by = "", now = Date.now()) {
  const it = itemsOf(data, date).find((x) => x.id === id);
  if (!canCheck(it)) return data;
  return updateItem(data, date, id, { checkedAt: now, checkedBy: by || "" });
}

/** 確認を取り消す */
export function uncheckItem(data, date, id) {
  return updateItem(data, date, id, { checkedAt: 0, checkedBy: "" });
}

/** 「終了」：今の時刻を終了に入れて、えらんだ状態に（既定は完了）。開始が無ければ終了と同じ時刻 */
export function finishItem(data, date, id, status = "done", now = new Date()) {
  const it = itemsOf(data, date).find((x) => x.id === id);
  if (!it) return data;
  const end = clockOf(now);
  return updateItem(data, date, id, { start: it.start || end, end, status });
}

/** 前の週の予定を、同じ曜日にコピー（今週の予定に足す）。足した数を返す。
    v1.71.0〜 コピーするのは項目名（と科目の印）だけ。メモ・状態・時刻はコピーしない（未着手・空） */
export function copyPreviousWeek(data, mondayStr) {
  const prev = addDays(mondayStr, -7);
  let next = data;
  let added = 0;
  for (let i = 0; i < 7; i += 1) {
    const from = itemsOf(data, addDays(prev, i));
    if (!from.length) continue;
    const date = addDays(mondayStr, i);
    const copies = from.map((it) => ({ id: newId(), title: it.title, memo: "", subject: it.subject, status: "todo", start: "", end: "", plan: "", planMin: DEFAULT_PLAN_MIN, checkedAt: 0, checkedBy: "", u: stamp() }));
    next = withItems(next, date, [...itemsOf(next, date), ...copies]);
    added += copies.length;
  }
  return { data: next, added };
}

/* ---------- 端末どうしの合わせ方（GitHub 同期から使う） ---------- */

/** 消した印は 180 日で捨てる（それより古い端末の記録が戻ることはまずない） */
const REMOVED_KEEP_MS = 180 * 86400000;

/**
 * 2 台ぶんのスケジュールを項目ごとに合わせる。
 * - 同じ項目（id）は u が新しいほう
 * - どちらかで消した項目は、消したあとに直されていなければ消す
 * - 日の中の順番は、その日を最後にさわった端末の順。もう一方にしか無い項目は後ろに足す
 */
export function mergeScheduleData(aRaw, bRaw, now = Date.now()) {
  const a = normalize(aRaw);
  const b = normalize(bRaw);
  const removed = {};
  [a.removed, b.removed].forEach((r) =>
    Object.entries(r).forEach(([id, t]) => {
      if (now - t < REMOVED_KEEP_MS) removed[id] = Math.max(removed[id] || 0, t);
    })
  );
  const out = { version: 1, days: {}, removed, updatedAt: [a.updatedAt, b.updatedAt].filter(Boolean).sort().pop() || null };
  const dates = new Set([...Object.keys(a.days), ...Object.keys(b.days)]);
  const newest = (list) => list.reduce((m, it) => Math.max(m, it.u || 0), 0);
  [...dates].sort().forEach((date) => {
    const la = itemsOf(a, date);
    const lb = itemsOf(b, date);
    const pick = new Map();
    [...la, ...lb].forEach((it) => {
      const cur = pick.get(it.id);
      if (!cur || (it.u || 0) > (cur.u || 0)) pick.set(it.id, it);
    });
    const [first, second] = newest(lb) > newest(la) ? [lb, la] : [la, lb];
    const order = [...first.map((it) => it.id), ...second.map((it) => it.id).filter((id) => !first.some((x) => x.id === id))];
    const items = order.map((id) => pick.get(id)).filter((it) => !(removed[it.id] && removed[it.id] >= (it.u || 0)));
    if (items.length) out.days[date] = { items };
  });
  return out;
}

/* ---------- 保存 ---------- */

export function loadSchedule(learner) {
  try {
    const raw = window.localStorage.getItem(learnerKey(STORAGE_KEY, learner));
    return normalize(raw ? JSON.parse(raw) : null);
  } catch (e) {
    return emptyData();
  }
}

export function saveSchedule(data, learner) {
  try {
    window.localStorage.setItem(learnerKey(STORAGE_KEY, learner), JSON.stringify(data));
    return true;
  } catch (e) {
    return false;
  }
}

/* ---------- 日ごとの折りたたみ（v1.52.0〜） ----------
   画面を短くするため、各日の学習内容を折りたためる。
   既定は「今日だけ開く」。手で開いた・閉じた日はこの端末に覚える（同期しない端末の表示設定）。
   キーは studyTools… で始めるので同期の対象（schedule… で始まる記録）にならない。 */

export const FOLD_KEY = "studyToolsScheduleFoldV1";
const MAX_FOLD_DATES = 60;

/** その日を開いて表示するか。folds は { 日付: true（開く）/ false（閉じる） } */
export function isDayOpen(date, today, folds = {}) {
  if (folds && Object.prototype.hasOwnProperty.call(folds, date)) return !!folds[date];
  return date === today;
}

/** 1 日の開閉を変えた folds を返す。既定と同じになったら覚えない。古い日付から捨てて最大 60 日 */
export function setDayOpen(folds, date, open, today) {
  const next = { ...(folds || {}) };
  if (open === (date === today)) delete next[date];
  else next[date] = !!open;
  const dates = Object.keys(next).sort();
  while (dates.length > MAX_FOLD_DATES) delete next[dates.shift()];
  return next;
}

/** 週の 7 日をまとめて開く・閉じる */
export function setWeekOpen(folds, days, open, today) {
  return days.reduce((f, d) => setDayOpen(f, d, open, today), folds || {});
}

export function loadFolds(learner) {
  try {
    const v = JSON.parse(window.localStorage.getItem(learnerKey(FOLD_KEY, learner)) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch (e) {
    return {};
  }
}

export function saveFolds(folds, learner) {
  try {
    window.localStorage.setItem(learnerKey(FOLD_KEY, learner), JSON.stringify(folds));
  } catch (e) {
    // 覚えられなくても表示は変わる（次に開いたときは既定にもどるだけ）
  }
}

/* ---------- 公示版（勉強のルール、v1.53.0〜） ----------
   スケジュール管理の一番上に出す掲示板。勉強のルールなどを自由に書く。
   勉強者ごとに scheduleBoardV1（schedule… で始まるので GitHub 同期の対象。ほかの端末にも同じルールが出る）。 */

export const BOARD_KEY = "scheduleBoardV1";
export const BOARD_MAX_LENGTH = 4000;

export function emptyBoard() {
  return { text: "", updatedAt: null };
}

/** 壊れたデータ・長すぎる文は直して読む */
export function normalizeBoard(raw) {
  if (!raw || typeof raw !== "object") return emptyBoard();
  const text = typeof raw.text === "string" ? raw.text.replace(/\r\n?/g, "\n").slice(0, BOARD_MAX_LENGTH) : "";
  return { text, updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null };
}

export function loadBoard(learner) {
  try {
    const raw = window.localStorage.getItem(learnerKey(BOARD_KEY, learner));
    return normalizeBoard(raw ? JSON.parse(raw) : null);
  } catch (e) {
    return emptyBoard();
  }
}

/** 書いた内容を保存する。前後の空行は落とす。保存できたら新しい中身、できなければ null */
export function saveBoard(text, learner, now = new Date()) {
  const board = normalizeBoard({ text: String(text || "").replace(/^\s*\n|\s+$/g, ""), updatedAt: now.toISOString() });
  try {
    window.localStorage.setItem(learnerKey(BOARD_KEY, learner), JSON.stringify(board));
    return board;
  } catch (e) {
    return null;
  }
}
