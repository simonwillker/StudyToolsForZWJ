import React, { useEffect, useState } from "react";
import { getStorageError, subscribeStorageErrors, clearStorageError } from "./storageGuard";

const FONT = "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif";
const LAST_ERROR_KEY = "studyToolsLastErrorV1";

/** 動的 import（アプリ本体のファイル）が取れなかったとき。オフラインで未キャッシュの画面を開いたときなど */
function isChunkLoadError(error) {
  const m = String((error && (error.message || error)) || "");
  return /dynamically imported module|Importing a module script failed|Failed to fetch|Loading chunk|error loading dynamically/i.test(m);
}

/**
 * 画面の描画エラーを受け止める（v1.48.4〜）。
 * 1 つの問題のデータの不備などで画面全体が真っ白にならないよう、「もどる」「再読み込み」を出す。
 * 学習記録は答えるたびに保存済みなので、ここで消えることはない。
 */
export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // あとで原因を見られるように、最後のエラーだけ端末に残す（同期しない）
    try {
      window.localStorage.setItem(
        LAST_ERROR_KEY,
        JSON.stringify({
          at: new Date().toISOString(),
          where: this.props.name || "app",
          message: String((error && error.message) || error).slice(0, 500),
          stack: String((info && info.componentStack) || "").slice(0, 1500),
        })
      );
    } catch (e) {
      // 残せなくてもよい
    }
    if (typeof console !== "undefined") console.error(error);
  }

  reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    // 画面の一部（「きょうやること」など）は、こわれたら何も出さずにほかを使えるようにする
    if (this.props.fallback !== undefined) return this.props.fallback;
    const { onBack } = this.props;
    const chunk = isChunkLoadError(error);
    return (
      <div role="alert" style={{ minHeight: "100vh", background: "#F7F6F2", display: "flex", alignItems: "center", justifyContent: "center", padding: "24px 16px", fontFamily: FONT, color: "#2B2E28" }}>
        <div style={{ maxWidth: 460, width: "100%", background: "#fff", border: "2px solid #C8743D", borderRadius: 12, padding: 22, textAlign: "center" }}>
          <div style={{ fontSize: 34 }}>🙇</div>
          <div style={{ fontSize: 19, fontWeight: 800, margin: "8px 0" }}>
            {chunk ? "画面を読み込めませんでした" : "画面の表示でエラーが起きました"}
          </div>
          <div style={{ fontSize: 14, color: "#4B5563", lineHeight: 1.7 }}>
            {chunk
              ? "インターネットにつないでから「再読み込み」を押してください。"
              : "これまでの学習記録は保存されています。「もどる」か「再読み込み」を押してください。"}
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 16, flexWrap: "wrap" }}>
            {onBack && (
              <button
                onClick={() => {
                  this.reset();
                  onBack();
                }}
                style={btn("#fff", "#2B2E28")}
              >
                ← もどる
              </button>
            )}
            <button onClick={() => window.location.reload()} style={btn("#C8743D", "#fff")}>
              🔄 再読み込み
            </button>
          </div>
          <details style={{ marginTop: 14, fontSize: 11, color: "#9AA093", textAlign: "left" }}>
            <summary style={{ cursor: "pointer" }}>くわしく（おうちの人向け）</summary>
            <div style={{ marginTop: 6, wordBreak: "break-all" }}>{String((error && error.message) || error)}</div>
          </details>
        </div>
      </div>
    );
  }
}

function btn(bg, color) {
  return { minHeight: 44, minWidth: 120, padding: "10px 16px", borderRadius: 10, border: "1.5px solid #C8743D", background: bg, color, fontSize: 15, fontWeight: 800, cursor: "pointer", fontFamily: FONT };
}

/** 保存できなかったときに画面の上に出す（v1.48.4〜） */
export function StorageWarning() {
  const [err, setErr] = useState(getStorageError);
  useEffect(() => subscribeStorageErrors(setErr), []);
  if (!err) return null;
  return (
    <div role="alert" style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 1000, background: "#FDECEC", borderBottom: "2px solid #B42318", color: "#7A1A12", fontFamily: FONT, fontSize: 13, lineHeight: 1.6, padding: "10px 14px", paddingTop: "max(10px, env(safe-area-inset-top))", display: "flex", gap: 10, alignItems: "flex-start" }}>
      <div style={{ flex: 1 }}>
        <b>⚠️ 記録を保存できませんでした</b>
        {err.count > 1 ? `（${err.count} 回）` : ""}
        <div>
          {err.quota
            ? "この端末の保存できる量がいっぱいです。バックアップを取ってから、使っていない級・科目の記録をリセットするか、☁️ 同期を設定してください。"
            : "ブラウザが保存を受けつけませんでした。プライベートブラウズをやめるか、ホーム画面に追加したアプリから開いてください。"}
        </div>
      </div>
      <button onClick={clearStorageError} aria-label="閉じる" style={{ minWidth: 44, minHeight: 44, border: "none", background: "transparent", fontSize: 18, cursor: "pointer", color: "#7A1A12" }}>
        ✕
      </button>
    </div>
  );
}
