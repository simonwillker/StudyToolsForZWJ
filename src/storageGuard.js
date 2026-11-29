/**
 * 保存の保護（v1.49.2〜）
 *
 * 1. requestPersistentStorage()：ブラウザに「この端末の保存領域を消さないで」と頼む（navigator.storage.persist()）。
 *    Safari は使っていないサイトの保存領域を消すことがあるので、起動のたびに 1 回だけ確かめる。
 * 2. installStorageGuard()：localStorage への書き込みが失敗したとき（容量がいっぱい＝QuotaExceededError など）、
 *    それを覚えて画面に知らせる。失敗そのものは今までどおり呼び出し元に投げ直すので、各アプリの try/catch の動きは変わらない。
 *
 * window や navigator に直接さわらず、引数で受け取れるようにしてある（Node のテスト `npm run test:storage-guard` のため）。
 */

const listeners = new Set();
let lastError = null; // { at, key, name, message, count }
let persistState = "unknown"; // "unknown" | "persisted" | "not-persisted" | "unsupported"

export function isQuotaError(e) {
  if (!e) return false;
  const name = e.name || "";
  return (
    name === "QuotaExceededError" ||
    name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    e.code === 22 ||
    e.code === 1014 ||
    /quota/i.test(e.message || "")
  );
}

/** 失敗を記録してリスナーに知らせる（同じ失敗が続けば回数だけ増やす） */
export function reportStorageError(key, e) {
  const quota = isQuotaError(e);
  lastError = {
    at: Date.now(),
    key: String(key),
    quota,
    name: (e && e.name) || "Error",
    message: (e && e.message) || String(e),
    count: lastError ? lastError.count + 1 : 1,
  };
  for (const fn of [...listeners]) {
    try {
      fn(lastError);
    } catch (err) {
      // 知らせる側のエラーで保存の流れを止めない
    }
  }
}

export function getStorageError() {
  return lastError;
}

export function clearStorageError() {
  lastError = null;
  for (const fn of [...listeners]) {
    try {
      fn(null);
    } catch (err) {
      // 無視
    }
  }
}

export function subscribeStorageErrors(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Storage.prototype.setItem を包む。installSyncTracking（同期の時刻記録）より先に呼ぶこと。
 * そうすると同期の記録も同じ見張りを通り、失敗したときに同期の予約もしない。
 */
export function installStorageGuard(StorageClass = typeof Storage === "undefined" ? undefined : Storage) {
  if (!StorageClass || StorageClass.prototype.__storageGuard) return false;
  const origSet = StorageClass.prototype.setItem;
  StorageClass.prototype.setItem = function guardedSetItem(key, value) {
    try {
      return origSet.call(this, key, value);
    } catch (e) {
      reportStorageError(key, e);
      throw e;
    }
  };
  StorageClass.prototype.__storageGuard = true;
  return true;
}

/**
 * 保存領域を「消されにくく」する。すでに許可されていれば何もしない。
 * 結果は "persisted" / "not-persisted" / "unsupported"。失敗しても例外は出さない。
 */
export async function requestPersistentStorage(nav = typeof navigator === "undefined" ? undefined : navigator) {
  const st = nav && nav.storage;
  if (!st || typeof st.persist !== "function") {
    persistState = "unsupported";
    return persistState;
  }
  try {
    if (typeof st.persisted === "function" && (await st.persisted())) {
      persistState = "persisted";
      return persistState;
    }
    persistState = (await st.persist()) ? "persisted" : "not-persisted";
  } catch (e) {
    persistState = "not-persisted";
  }
  return persistState;
}

export function getPersistState() {
  return persistState;
}

/** テスト用 */
export function _resetStorageGuardForTest() {
  lastError = null;
  listeners.clear();
  persistState = "unknown";
}
