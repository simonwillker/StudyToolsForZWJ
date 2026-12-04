/* ============================================================
   家族の伝言板の通知（v1.63.0〜）

   サーバーを持たないので、アプリが動いている間（開いている・裏に回っている）だけ確かめる：
   ・1 分ごとと、画面にもどったときに board/messages.json と同期
   ・この端末の人あての新しいメッセージがあれば
     - 画面の上にお知らせ（onBoardToast を見ている画面が出す）
     - 通知を許可していれば端末の通知（Service Worker の showNotification。押すと伝言板が開く）
     - ホーム画面のアイコンに未読の数のバッジ（対応している端末だけ）
   アプリを完全に閉じているときは届かない（次に開いたときに知らせる）。
   ============================================================ */

import { getMe, loadLocal, syncBoard, toNotify, unreadFor, getNotifiedAt, setNotifiedAt, memberOf, onBoardChange } from "./familyBoard.js";

const POLL_MS = 60 * 1000;
const toastListeners = new Set();

export function onBoardToast(fn) {
  toastListeners.add(fn);
  return () => toastListeners.delete(fn);
}

export function notificationSupported() {
  return typeof window !== "undefined" && "Notification" in window;
}

export function notificationPermission() {
  return notificationSupported() ? Notification.permission : "unsupported";
}

/** 通知の許可をもらう（ボタンを押したときだけ呼ぶ。iPhone・iPad はホーム画面に追加したアプリでのみ） */
export async function requestNotificationPermission() {
  if (!notificationSupported()) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch (e) {
    return Notification.permission;
  }
}

export function updateBadge(count) {
  try {
    if (count > 0 && navigator.setAppBadge) navigator.setAppBadge(count);
    else if (navigator.clearAppBadge) navigator.clearAppBadge();
  } catch (e) {
    // 対応していない端末では何もしない
  }
}

async function showSystemNotification(list) {
  if (notificationPermission() !== "granted") return;
  const latest = list[list.length - 1];
  const from = memberOf(latest.from);
  const title = list.length > 1 ? `💬 伝言板に新しいメッセージ ${list.length} 件` : `💬 ${from.label}から`;
  const body = list.length > 1 ? list.map((m) => `${memberOf(m.from).label}：${m.text}`).join("\n").slice(0, 180) : latest.text.slice(0, 180);
  const url = `${location.pathname}?app=board`;
  try {
    const reg = navigator.serviceWorker && (await navigator.serviceWorker.getRegistration());
    if (reg && reg.showNotification) await reg.showNotification(title, { body, tag: "family-board", renotify: true, data: { url } });
    else new Notification(title, { body, tag: "family-board" });
  } catch (e) {
    // 出せなくても画面のお知らせとバッジはある
  }
}

/** 同期して、知らせるものがあれば知らせる。返り値：知らせたメッセージ */
export async function checkBoard() {
  const me = getMe();
  if (!me) return [];
  await syncBoard();
  const board = loadLocal();
  updateBadge(unreadFor(board, me).length);
  const list = toNotify(board, me, getNotifiedAt()).sort((a, b) => (a.at < b.at ? -1 : 1));
  if (!list.length) return [];
  setNotifiedAt(list[list.length - 1].at);
  toastListeners.forEach((fn) => fn(list));
  if (document.visibilityState !== "visible") await showSystemNotification(list);
  return list;
}

let started = false;
/** main.jsx から 1 回だけ呼ぶ */
export function startBoardWatcher() {
  if (started || typeof window === "undefined") return;
  started = true;
  const tick = () => checkBoard().catch(() => {});
  setTimeout(tick, 3000);
  setInterval(tick, POLL_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") tick();
  });
  // 既読にしたらバッジを直す
  onBoardChange((board) => {
    const me = getMe();
    if (me) updateBadge(unreadFor(board, me).length);
  });
}
