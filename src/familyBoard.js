/* ============================================================
   家族の伝言板（v1.63.0〜）

   こども・パパ・ママの 3 人で、送る人と受け取る人をえらんでメッセージを送る。
   ・この端末がだれか（me）は端末ごとに覚える（studyToolsBoardMeV1、同期しない）
   ・メッセージはこの端末（studyToolsBoardV1）と、GitHub 同期を設定していれば
     StudyToolsData の board/messages.json に置き、家族の端末どうしで合わせる
     （勉強者ごとの記録とは別。学習記録の同期とは関係なく、このファイルだけ読み書きする）
   ・合わせ方：メッセージは id ごとに足し合わせ（消したものは消した印が残る）、既読は人ごと・メッセージごとに新しいほう
   ・通知：アプリを開いている間（裏に回っていても動いている間）は 1 分ごとに確かめ、
     自分あての新しいメッセージがあれば知らせる（画面のお知らせ・端末の通知・アイコンのバッジ）
   ============================================================ */

import { getSyncConfig, githubReadJson, githubWriteJson } from "./cloudSync.js";

export const MEMBERS = [
  { id: "child", label: "こども", icon: "🧒", color: "#2F7A4F" },
  { id: "papa", label: "パパ", icon: "👨", color: "#2F5D8A" },
  { id: "mama", label: "ママ", icon: "👩", color: "#B5452F" },
];
export const STAMPS = ["👍 了解！", "ありがとう！", "おつかれさま", "いま帰るよ", "宿題おわった？", "ごはんだよ", "がんばったね！", "あとで電話して"];

const LOCAL_KEY = "studyToolsBoardV1";
const ME_KEY = "studyToolsBoardMeV1";
const NOTIFIED_KEY = "studyToolsBoardNotifiedV1";
export const REMOTE_PATH = "board/messages.json";
const FORMAT = "studytools-board";
export const MAX_MESSAGES = 500;
export const MAX_TEXT = 500;

export function memberOf(id) {
  return MEMBERS.find((m) => m.id === id) || null;
}

/* ---------- 合わせ方（画面にも通信にも触らない） ---------- */

export function emptyBoard() {
  return { format: FORMAT, version: 1, messages: {}, reads: {} };
}

export function normalizeBoard(raw) {
  const out = emptyBoard();
  if (!raw || typeof raw !== "object") return out;
  Object.values(raw.messages || {}).forEach((m) => {
    if (!m || typeof m.id !== "string" || !memberOf(m.from) || typeof m.at !== "string") return;
    const to = (Array.isArray(m.to) ? m.to : []).filter((x) => memberOf(x) && x !== m.from);
    if (!to.length) return;
    out.messages[m.id] = { id: m.id, from: m.from, to, text: String(m.text || "").slice(0, MAX_TEXT), at: m.at, ...(m.deletedAt ? { deletedAt: m.deletedAt } : {}) };
  });
  Object.entries(raw.reads || {}).forEach(([who, map]) => {
    if (!memberOf(who) || !map || typeof map !== "object") return;
    out.reads[who] = {};
    Object.entries(map).forEach(([id, at]) => {
      if (typeof at === "string") out.reads[who][id] = at;
    });
  });
  return out;
}

/** 2 つの伝言板を合わせる（どちらの端末のメッセージも残る。消した印・既読は新しいほう） */
export function mergeBoards(a, b) {
  const x = normalizeBoard(a);
  const y = normalizeBoard(b);
  const out = emptyBoard();
  const ids = new Set([...Object.keys(x.messages), ...Object.keys(y.messages)]);
  ids.forEach((id) => {
    const m1 = x.messages[id];
    const m2 = y.messages[id];
    if (!m1 || !m2) return void (out.messages[id] = m1 || m2);
    const del = [m1.deletedAt, m2.deletedAt].filter(Boolean).sort().pop();
    out.messages[id] = { ...m1, ...(del ? { deletedAt: del } : {}) };
  });
  MEMBERS.forEach(({ id: who }) => {
    const r = { ...(x.reads[who] || {}) };
    Object.entries(y.reads[who] || {}).forEach(([id, at]) => {
      if (!r[id] || at > r[id]) r[id] = at;
    });
    if (Object.keys(r).length) out.reads[who] = r;
  });
  return prune(out);
}

/** 古いものから捨てて最大 500 件（既読もそれに合わせて） */
export function prune(board) {
  const list = Object.values(board.messages).sort((p, q) => (p.at < q.at ? 1 : p.at > q.at ? -1 : 0));
  if (list.length <= MAX_MESSAGES) return board;
  const keep = new Set(list.slice(0, MAX_MESSAGES).map((m) => m.id));
  const messages = {};
  keep.forEach((id) => (messages[id] = board.messages[id]));
  const reads = {};
  Object.entries(board.reads).forEach(([who, map]) => {
    reads[who] = Object.fromEntries(Object.entries(map).filter(([id]) => keep.has(id)));
  });
  return { ...board, messages, reads };
}

export function newId(now = Date.now()) {
  return `m${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** 送る。from は送る人、to は受け取る人の配列（自分は除く） */
export function addMessage(board, { from, to, text }, now = new Date()) {
  const t = String(text || "").trim().slice(0, MAX_TEXT);
  const dest = [...new Set(to || [])].filter((x) => memberOf(x) && x !== from);
  if (!memberOf(from) || !dest.length || !t) return { board, message: null };
  const message = { id: newId(now.getTime()), from, to: dest, text: t, at: now.toISOString() };
  const next = normalizeBoard(board);
  next.messages[message.id] = message;
  // 送った人は自分のメッセージを読んだことに
  next.reads[from] = { ...(next.reads[from] || {}), [message.id]: message.at };
  return { board: prune(next), message };
}

export function deleteMessage(board, id, now = new Date()) {
  const next = normalizeBoard(board);
  if (next.messages[id]) next.messages[id] = { ...next.messages[id], deletedAt: now.toISOString() };
  return next;
}

/** me あての未読を既読にする */
export function markAllRead(board, me, now = new Date()) {
  const next = normalizeBoard(board);
  const r = { ...(next.reads[me] || {}) };
  Object.values(next.messages).forEach((m) => {
    if (!m.deletedAt && m.to.includes(me) && !r[m.id]) r[m.id] = now.toISOString();
  });
  next.reads[me] = r;
  return next;
}

/** 表示用：新しい順。filter = all（自分に関係するもの全部）／ inbox（自分あて）／ sent（自分が送った） */
export function listMessages(board, me, filter = "all") {
  return Object.values(normalizeBoard(board).messages)
    .filter((m) => !m.deletedAt)
    .filter((m) => (filter === "inbox" ? m.to.includes(me) : filter === "sent" ? m.from === me : m.to.includes(me) || m.from === me))
    .sort((p, q) => (p.at < q.at ? 1 : p.at > q.at ? -1 : 0));
}

export function unreadFor(board, me) {
  if (!memberOf(me)) return [];
  const b = normalizeBoard(board);
  const r = b.reads[me] || {};
  return Object.values(b.messages).filter((m) => !m.deletedAt && m.to.includes(me) && m.from !== me && !r[m.id]);
}

/** だれが読んだか（受け取る人のうち既読の人） */
export function readersOf(board, message) {
  const b = normalizeBoard(board);
  return message.to.filter((who) => b.reads[who] && b.reads[who][message.id]);
}

/** まだ知らせていない、me あての未読（知らせた時刻 notifiedAt より新しいもの） */
export function toNotify(board, me, notifiedAt) {
  return unreadFor(board, me).filter((m) => !notifiedAt || m.at > notifiedAt);
}

/* ---------- この端末 ---------- */

function ls() {
  return window.localStorage;
}

export function getMe(storage = ls()) {
  try {
    const v = storage.getItem(ME_KEY);
    return memberOf(v) ? v : null;
  } catch (e) {
    return null;
  }
}

export function setMe(id, storage = ls()) {
  try {
    if (memberOf(id)) storage.setItem(ME_KEY, id);
    else storage.removeItem(ME_KEY);
  } catch (e) {
    // 覚えられなくても、その場では使える
  }
}

export function loadLocal(storage = ls()) {
  try {
    return normalizeBoard(JSON.parse(storage.getItem(LOCAL_KEY) || "null"));
  } catch (e) {
    return emptyBoard();
  }
}

export function saveLocal(board, storage = ls()) {
  try {
    storage.setItem(LOCAL_KEY, JSON.stringify(board));
    notifyListeners(board);
    return true;
  } catch (e) {
    return false;
  }
}

export function getNotifiedAt(storage = ls()) {
  try {
    return storage.getItem(NOTIFIED_KEY) || null;
  } catch (e) {
    return null;
  }
}

export function setNotifiedAt(at, storage = ls()) {
  try {
    storage.setItem(NOTIFIED_KEY, at);
  } catch (e) {
    // 無視
  }
}

const listeners = new Set();
export function onBoardChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function notifyListeners(board) {
  listeners.forEach((fn) => {
    try {
      fn(board);
    } catch (e) {
      // 無視
    }
  });
}

/* ---------- 同期 ---------- */

let running = null;

/**
 * GitHub の board/messages.json と合わせる。同期の設定が無ければこの端末だけ。
 * 返り値 { ok, synced（GitHub と合わせたか）, message }
 */
export function syncBoard(storage = ls()) {
  if (!getSyncConfig()) return Promise.resolve({ ok: true, synced: false, message: "この端末だけ（同期の設定なし）" });
  if (typeof navigator !== "undefined" && navigator.onLine === false) return Promise.resolve({ ok: false, synced: false, message: "オフラインです" });
  if (running) return running;
  running = (async () => {
    try {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const remote = await githubReadJson(REMOTE_PATH);
        const merged = mergeBoards(loadLocal(storage), remote && remote.data);
        saveLocal(merged, storage);
        if (remote && remote.data && JSON.stringify(normalizeBoard(remote.data)) === JSON.stringify(merged)) {
          return { ok: true, synced: true, message: "同期しました" };
        }
        const ok = await githubWriteJson(REMOTE_PATH, { ...merged, updatedAt: new Date().toISOString() }, remote ? remote.sha : null, "家族の伝言板を同期");
        if (ok) return { ok: true, synced: true, message: "同期しました" };
      }
      return { ok: false, synced: false, message: "ほかの端末と同時に書いたため同期できませんでした" };
    } catch (e) {
      return { ok: false, synced: false, message: e && e.message ? e.message : "通信できませんでした" };
    } finally {
      running = null;
    }
  })();
  return running;
}
