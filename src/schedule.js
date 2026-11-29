/* ============================================================
   スケジュール管理（v1.48.0）

   週（月〜日）ごとに、毎日の学習内容を自分で決めて、
   開始・終了の時刻と状態（未着手／進行中／完了／一部完了／やらなかった）を残す。

   - 保存：localStorage の scheduleV1（勉強者ごと。ZWJ は名前なし、ほかは "::ZY" など）
     { version: 1, days: { "2026-11-30": { items: [項目…] } }, updatedAt }
     項目：{ id, title, memo, subject, status, start: "HH:MM" | "", end: "HH:MM" | "" }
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
  { id: "eiken", label: "英検", color: "#8A3B2F" },
  { id: "sapix", label: "Sapix", color: "#2F7A8A" },
  { id: "claude", label: "Claude 認定", color: "#C8743D" },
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
  return { total: list.length, done: counts.done, counts, minutes };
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

/* ---------- データ（変更はすべて新しいオブジェクトを返す） ---------- */

export function emptyData() {
  return { version: 1, days: {}, updatedAt: null };
}

/** 壊れたデータ・知らない値は直して読む */
export function normalize(raw) {
  const out = emptyData();
  if (!raw || typeof raw !== "object" || !raw.days || typeof raw.days !== "object") return out;
  out.updatedAt = raw.updatedAt || null;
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

function withItems(data, date, items) {
  const days = { ...data.days };
  if (items.length) days[date] = { items };
  else delete days[date];
  return { ...data, days, updatedAt: new Date().toISOString() };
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
  };
  return withItems(data, date, [...itemsOf(data, date), item]);
}

export function updateItem(data, date, id, patch) {
  const items = itemsOf(data, date).map((it) => {
    if (it.id !== id) return it;
    const next = { ...it, ...patch };
    if (patch.title !== undefined) next.title = String(patch.title).trim() || it.title;
    if (patch.subject !== undefined) next.subject = subjectOf(patch.subject).id;
    if (patch.status !== undefined) next.status = statusOf(patch.status).id;
    ["start", "end"].forEach((k) => {
      if (patch[k] !== undefined) next[k] = normClock(patch[k]);
    });
    return next;
  });
  return withItems(data, date, items);
}

export function removeItem(data, date, id) {
  return withItems(data, date, itemsOf(data, date).filter((it) => it.id !== id));
}

/** dir: -1 で上へ、+1 で下へ */
export function moveItem(data, date, id, dir) {
  const items = [...itemsOf(data, date)];
  const i = items.findIndex((it) => it.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= items.length) return data;
  [items[i], items[j]] = [items[j], items[i]];
  return withItems(data, date, items);
}

/** 「開始」：今の時刻を開始に入れて進行中に（終了はいったん消す） */
export function startItem(data, date, id, now = new Date()) {
  return updateItem(data, date, id, { start: clockOf(now), end: "", status: "doing" });
}

/** 「終了」：今の時刻を終了に入れて、えらんだ状態に（既定は完了）。開始が無ければ終了と同じ時刻 */
export function finishItem(data, date, id, status = "done", now = new Date()) {
  const it = itemsOf(data, date).find((x) => x.id === id);
  if (!it) return data;
  const end = clockOf(now);
  return updateItem(data, date, id, { start: it.start || end, end, status });
}

/** 前の週の予定を、同じ曜日にコピー（今週の予定に足す）。状態と時刻は空にする。足した数を返す */
export function copyPreviousWeek(data, mondayStr) {
  const prev = addDays(mondayStr, -7);
  let next = data;
  let added = 0;
  for (let i = 0; i < 7; i += 1) {
    const from = itemsOf(data, addDays(prev, i));
    if (!from.length) continue;
    const date = addDays(mondayStr, i);
    const copies = from.map((it) => ({ id: newId(), title: it.title, memo: it.memo, subject: it.subject, status: "todo", start: "", end: "" }));
    next = withItems(next, date, [...itemsOf(next, date), ...copies]);
    added += copies.length;
  }
  return { data: next, added };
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
