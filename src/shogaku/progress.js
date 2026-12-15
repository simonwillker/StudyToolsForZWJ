/* ============================================================
   小学知識点まとめ（v1.84.0〜、ZWJ と Guest）：教科の一覧・学習記録・検索・ふりがな

   データ：src/data/shogaku/<教科>/g<学年>.json（教科 → 学年 → 単元 → 知識点）
     id は「教科の頭文字＋学年-単元-番号」：m3-04-2（算数 3年 4単元目の 2 つ目）
       教科の頭文字 m＝算数 k＝国語 s＝社会 r＝理科
   記録：勉強者ごとの shogakuProgressV1（ZWJ は名前なし、ほかは "::Guest"）
     { points: { 知識点 id: { s: "ok" | "again", t: 印をつけた時刻 ms } } }
     ok＝わかった、again＝もう一度。印を外すと消える。
   GitHub 同期の対象（cloudSync.js の RECORD_RE に shogaku）、バックアップは下の buildBackup / parseBackup。
   印をつけるたびに勉強履歴（studyLog.js、アプリ名「小学知識点」）にも残す（わかった＝正解、もう一度＝不正解）。

   ふりがな：本文の {漢字|かんじ} はルビ。設定（端末ごと）で表示する・しないを切りかえる。
   ============================================================ */

import { learnerKey } from "../learner";

export const SHOGAKU_KEY = "shogakuProgressV1";
export const STUDY_APP = "小学知識点";
export const BACKUP_FORMAT = "shogaku-notes-backup";
/** ふりがなの表示（端末ごと。同期しない） */
export const RUBY_KEY = "studyToolsShogakuRuby";

/** 教科。grades はその教科を学ぶ学年（社会・理科は 3 年から。1・2 年は生活科） */
export const SUBJECTS = [
  { id: "math", prefix: "m", label: "算数", icon: "🔢", color: "#2F5D8A", grades: [1, 2, 3, 4, 5, 6] },
  { id: "kokugo", prefix: "k", label: "国語", icon: "📖", color: "#B5452F", grades: [1, 2, 3, 4, 5, 6] },
  { id: "shakai", prefix: "s", label: "社会", icon: "🗾", color: "#8A6A2F", grades: [3, 4, 5, 6], note: "社会は 3 年から（1・2 年は生活科で学びます）" },
  { id: "rika", prefix: "r", label: "理科", icon: "🔬", color: "#2F7A4F", grades: [3, 4, 5, 6], note: "理科は 3 年から（1・2 年は生活科で学びます）" },
];

export function subjectOf(id) {
  return SUBJECTS.find((s) => s.id === id) || null;
}

/** "m3-04-2" → { subject: "math", grade: 3, unit: "m3-04" }。形がちがえば null */
export function parsePointId(id) {
  const m = /^([mksr])([1-6])-(\d{2})-(\d+)$/.exec(id || "");
  if (!m) return null;
  const s = SUBJECTS.find((x) => x.prefix === m[1]);
  return { subject: s.id, grade: Number(m[2]), unit: `${m[1]}${m[2]}-${m[3]}` };
}

function storage() {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch (e) {
    return null;
  }
}

export function emptyState() {
  return { points: {} };
}

export function normalizeState(raw) {
  const s = emptyState();
  if (!raw || typeof raw !== "object" || !raw.points || typeof raw.points !== "object" || Array.isArray(raw.points)) return s;
  Object.entries(raw.points).forEach(([id, v]) => {
    if (v && (v.s === "ok" || v.s === "again") && typeof v.t === "number" && v.t > 0) s.points[id] = { s: v.s, t: v.t };
  });
  return s;
}

export function loadState(st = storage(), learner) {
  if (!st) return emptyState();
  try {
    return normalizeState(JSON.parse(st.getItem(learnerKey(SHOGAKU_KEY, learner)) || "null"));
  } catch (e) {
    return emptyState();
  }
}

export function saveState(state, st = storage(), learner) {
  if (!st) return;
  st.setItem(learnerKey(SHOGAKU_KEY, learner), JSON.stringify(normalizeState(state)));
}

/** 印をつける（同じ印をもう一度押すと外す）。新しい状態を返す（元は変えない） */
export function setMark(state, id, mark, now = Date.now()) {
  const next = normalizeState(state);
  const cur = next.points[id];
  if (cur && cur.s === mark) delete next.points[id];
  else next.points[id] = { s: mark, t: now };
  return next;
}

export function markOf(state, id) {
  const p = state && state.points && state.points[id];
  return p ? p.s : null;
}

export function pointsOfGrade(gradeData) {
  return ((gradeData && gradeData.units) || []).flatMap((u) => u.points || []);
}

/** 知識点の並び（ids）の達成状況。pct は「わかった」の割合 */
export function countMarks(ids, state) {
  let ok = 0;
  let again = 0;
  ids.forEach((id) => {
    const m = markOf(state, id);
    if (m === "ok") ok += 1;
    else if (m === "again") again += 1;
  });
  const total = ids.length;
  return { ok, again, total, pct: total ? Math.round((ok / total) * 100) : 0 };
}

export function unitStats(unit, state) {
  return countMarks((unit.points || []).map((p) => p.id), state);
}

export function gradeStats(gradeData, state) {
  return countMarks(pointsOfGrade(gradeData).map((p) => p.id), state);
}

/** 読み込んでいない学年でも、記録の id だけで「もう一度」の数を数える */
export function againCount(state, subject, grade) {
  return Object.entries(state.points).filter(([id, v]) => {
    if (v.s !== "again") return false;
    const p = parsePointId(id);
    return p && p.subject === subject && (grade == null || p.grade === grade);
  }).length;
}

/* ---------- ふりがな ---------- */

const RUBY_RE = /\{([^{}|]+)\|([^{}|]+)\}/g;

/** "{漢字|かんじ}を書く" → [{ base: "漢字", ruby: "かんじ" }, "を書く"] */
export function parseRuby(text) {
  const out = [];
  let last = 0;
  String(text || "").replace(RUBY_RE, (m, base, ruby, at) => {
    if (at > last) out.push(text.slice(last, at));
    out.push({ base, ruby });
    last = at + m.length;
    return m;
  });
  if (last < String(text || "").length) out.push(String(text).slice(last));
  return out;
}

/** ルビの印を外した文（検索・表示用）。reading=true なら読みに置きかえる（読み上げ用） */
export function plainText(text, reading = false) {
  return String(text || "").replace(RUBY_RE, (m, base, ruby) => (reading ? ruby : base));
}

export function loadRubyOn(st = storage()) {
  try {
    const v = st && st.getItem(RUBY_KEY);
    return v == null ? true : v === "1";
  } catch (e) {
    return true;
  }
}

export function saveRubyOn(on, st = storage()) {
  try {
    if (st) st.setItem(RUBY_KEY, on ? "1" : "0");
  } catch (e) {
    // 端末の設定なので保存できなくても動く
  }
}

/* ---------- 検索 ---------- */

/** 知識点 1 つの検索用の文（タイトル・概要・まとめ・注釈・キーワード・表） */
export function searchTextOf(point, unit) {
  const parts = [point.title, point.overview, ...(point.summary || []), ...(point.notes || []), ...(point.keywords || [])];
  if (unit) parts.push(unit.title);
  if (point.table) parts.push(...(point.table.head || []), ...(point.table.rows || []).flat());
  return plainText(parts.join(" ")).toLowerCase();
}

function normalizeQuery(q) {
  // 全角英数を半角に、空白で区切る
  return String(q || "")
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .toLowerCase()
    .split(/[\s　]+/)
    .filter(Boolean);
}

/**
 * 読み込んだ学年のデータ（[{ subject, grade, data }]）から知識点をさがす。すべての語をふくむもの。
 * タイトルに入っているものを先に。最大 limit 件
 */
export function searchPoints(loaded, query, limit = 60) {
  const words = normalizeQuery(query);
  if (!words.length) return [];
  const hits = [];
  loaded.forEach(({ subject, grade, data }) => {
    (data.units || []).forEach((unit) => {
      (unit.points || []).forEach((point) => {
        const text = searchTextOf(point, unit);
        if (!words.every((w) => text.includes(w))) return;
        const title = plainText(point.title + " " + unit.title).toLowerCase();
        const score = words.filter((w) => title.includes(w)).length;
        hits.push({ subject, grade, unit, point, score });
      });
    });
  });
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, limit);
}

/* ---------- バックアップ ---------- */

export function buildBackup(state, learner, now = new Date()) {
  return { format: BACKUP_FORMAT, version: 1, exportedAt: now.toISOString(), learner: learner || null, data: { [SHOGAKU_KEY]: normalizeState(state) } };
}

/** 読み込んだテキストを確かめる。{ ok, state, message } */
export function parseBackup(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    return { ok: false, message: "ファイルが JSON ではないので読めません。" };
  }
  if (!obj || obj.format !== BACKUP_FORMAT) return { ok: false, message: "小学知識点まとめのバックアップではありません。" };
  const raw = obj.data && obj.data[SHOGAKU_KEY];
  if (!raw || typeof raw !== "object") return { ok: false, message: "バックアップに学習記録がありません。" };
  return { ok: true, state: normalizeState(raw), message: "" };
}

/** バックアップと今の記録を合わせる（消さずに足す。同じ知識点は新しく印をつけたほう） */
export function mergeStates(a, b) {
  const out = normalizeState(a);
  const y = normalizeState(b);
  Object.entries(y.points).forEach(([id, v]) => {
    const p = out.points[id];
    if (!p || v.t > p.t) out.points[id] = v;
  });
  return out;
}

export function backupFileName(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `shogaku-notes-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
}
