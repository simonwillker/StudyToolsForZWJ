/* ============================================================
   保存の保護のテスト（v1.49.2〜、ブラウザなし）

   - 書き込みの失敗（容量がいっぱい）を覚えて知らせ、例外は呼び出し元に投げ直す
   - 成功した書き込み・同期の見張りとの重ね方は今までどおり
   - navigator.storage.persist() を頼む／すでに許可済み／未対応／失敗
   ============================================================ */

import assert from "node:assert/strict";
import {
  installStorageGuard,
  requestPersistentStorage,
  subscribeStorageErrors,
  getStorageError,
  clearStorageError,
  isQuotaError,
  _resetStorageGuardForTest,
} from "../src/storageGuard.js";

let passed = 0;
async function test(name, fn) {
  _resetStorageGuardForTest();
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

/** 容量つきのにせ Storage（1 文字 = 1 単位） */
function makeStorageClass(limit) {
  class FakeStorage {
    constructor() {
      this.map = new Map();
    }
    getItem(k) {
      return this.map.has(k) ? this.map.get(k) : null;
    }
    setItem(k, v) {
      const size = [...this.map].reduce((n, [kk, vv]) => n + (kk === k ? 0 : kk.length + vv.length), 0) + k.length + String(v).length;
      if (size > limit) {
        const e = new Error("The quota has been exceeded.");
        e.name = "QuotaExceededError";
        e.code = 22;
        throw e;
      }
      this.map.set(k, String(v));
    }
    removeItem(k) {
      this.map.delete(k);
    }
  }
  return FakeStorage;
}

console.log("\n保存の保護のテスト\n");

await test("成功した書き込みはそのまま。エラーも出さない", () => {
  const S = makeStorageClass(100);
  assert.equal(installStorageGuard(S), true);
  const st = new S();
  st.setItem("a", "1");
  assert.equal(st.getItem("a"), "1");
  assert.equal(getStorageError(), null);
});

await test("2 回入れても包むのは 1 回だけ", () => {
  const S = makeStorageClass(100);
  installStorageGuard(S);
  const once = S.prototype.setItem;
  assert.equal(installStorageGuard(S), false);
  assert.equal(S.prototype.setItem, once);
});

await test("容量があふれたら覚えて知らせ、例外は呼び出し元へ投げ直す（今の try/catch の動きは変わらない）", () => {
  const S = makeStorageClass(10);
  installStorageGuard(S);
  const st = new S();
  const seen = [];
  const off = subscribeStorageErrors((e) => seen.push(e));
  st.setItem("k", "123");
  assert.throws(() => st.setItem("big", "x".repeat(50)), { name: "QuotaExceededError" });
  assert.equal(st.getItem("big"), null, "失敗した書き込みは入らない");
  assert.equal(st.getItem("k"), "123", "前の記録は残る");
  const err = getStorageError();
  assert.equal(err.key, "big");
  assert.equal(err.quota, true);
  assert.equal(err.count, 1);
  assert.equal(seen.length, 1);
  assert.throws(() => st.setItem("big", "x".repeat(50)));
  assert.equal(getStorageError().count, 2, "続けて失敗したら回数が増える");
  clearStorageError();
  assert.equal(getStorageError(), null);
  assert.equal(seen.at(-1), null, "閉じたことも知らせる");
  off();
  assert.throws(() => st.setItem("big", "x".repeat(50)));
  assert.equal(seen.length, 3, "やめたあとは知らせない（失敗 2 回＋閉じた 1 回のまま）");
});

await test("同期の見張り（あとから包む）と重ねても、失敗したら同期の予約まで進まない", () => {
  const S = makeStorageClass(10);
  installStorageGuard(S);
  // installSyncTracking と同じ形で包む
  const inner = S.prototype.setItem;
  let touched = 0;
  S.prototype.setItem = function (k, v) {
    inner.call(this, k, v);
    touched += 1;
  };
  const st = new S();
  st.setItem("a", "1");
  assert.equal(touched, 1);
  assert.throws(() => st.setItem("b", "x".repeat(50)));
  assert.equal(touched, 1);
  assert.equal(getStorageError().key, "b");
});

await test("容量あふれの見分け方（Safari・Firefox・古い番号）", () => {
  assert.equal(isQuotaError({ name: "QuotaExceededError" }), true);
  assert.equal(isQuotaError({ name: "NS_ERROR_DOM_QUOTA_REACHED" }), true);
  assert.equal(isQuotaError({ code: 22 }), true);
  assert.equal(isQuotaError({ code: 1014 }), true);
  assert.equal(isQuotaError({ name: "SecurityError", message: "denied" }), false);
  assert.equal(isQuotaError(null), false);
});

await test("ほかの失敗（SecurityError など）も知らせるが、容量とは分ける", () => {
  class S {
    setItem() {
      const e = new Error("denied");
      e.name = "SecurityError";
      throw e;
    }
  }
  installStorageGuard(S);
  assert.throws(() => new S().setItem("a", "1"), { name: "SecurityError" });
  assert.equal(getStorageError().quota, false);
});

await test("persist：未許可なら頼む", async () => {
  let asked = 0;
  const nav = { storage: { persisted: async () => false, persist: async () => (asked++, true) } };
  assert.equal(await requestPersistentStorage(nav), "persisted");
  assert.equal(asked, 1);
});

await test("persist：すでに許可済みなら頼まない", async () => {
  let asked = 0;
  const nav = { storage: { persisted: async () => true, persist: async () => (asked++, true) } };
  assert.equal(await requestPersistentStorage(nav), "persisted");
  assert.equal(asked, 0);
});

await test("persist：断られた・失敗した・未対応でも例外を出さない", async () => {
  assert.equal(await requestPersistentStorage({ storage: { persisted: async () => false, persist: async () => false } }), "not-persisted");
  assert.equal(
    await requestPersistentStorage({ storage: { persist: async () => { throw new Error("x"); } } }),
    "not-persisted"
  );
  assert.equal(await requestPersistentStorage({}), "unsupported");
  assert.equal(await requestPersistentStorage(undefined), "unsupported");
});

console.log(`\n✅ ${passed} 件すべて成功\n`);
