import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./index.css";
import { installSyncTracking } from "./cloudSync";
import { installStorageGuard, requestPersistentStorage } from "./storageGuard";
import { ErrorBoundary, StorageWarning } from "./AppGuards";

// 保存の失敗（容量がいっぱいなど）を見張る。同期の見張りより先に入れる
installStorageGuard();
// Safari などが使っていないサイトの記録を消さないように頼む（だめでもそのまま動く）
requestPersistentStorage();

// 学習記録が書かれた時刻を覚えて、GitHub への同期を予約する（同期の設定がある端末だけ送る）
installSyncTracking();

// オフラインでも使えるように Service Worker を登録する。
// 開発サーバーでは登録しない（ビルド前のファイルをキャッシュしても混乱するだけ）。
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch(() => {
        // 登録できない環境（プライベートbrowsing等）でも、
        // オンラインであればアプリ自体は普通に動く
      });
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary name="root">
      <App />
    </ErrorBoundary>
    <StorageWarning />
  </React.StrictMode>
);
