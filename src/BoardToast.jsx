import React, { useEffect, useState } from "react";
import { onBoardToast } from "./boardNotify";
import { memberOf } from "./familyBoard";

/** 家族の伝言板の新しいメッセージを、どの画面でも上に出す（v1.63.0〜）。「開く」で伝言板へ */
export default function BoardToast() {
  const [list, setList] = useState(null);
  useEffect(() => onBoardToast((l) => setList(l)), []);
  useEffect(() => {
    if (!list) return undefined;
    const t = setTimeout(() => setList(null), 15000);
    return () => clearTimeout(t);
  }, [list]);
  if (!list || !list.length) return null;
  const last = list[list.length - 1];
  const from = memberOf(last.from);
  return (
    <div
      role="status"
      style={{
        position: "fixed", top: 10, left: 10, right: 10, zIndex: 1100, maxWidth: 520, margin: "0 auto",
        background: "#1F2937", color: "#fff", borderRadius: 14, padding: "10px 12px", boxShadow: "0 6px 20px rgba(0,0,0,0.25)",
        display: "flex", alignItems: "center", gap: 10, fontFamily: "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif",
      }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>💬 {list.length > 1 ? `新しいメッセージ ${list.length} 件` : `${from.icon} ${from.label}から`}</div>
        <div style={{ fontSize: 13.5, opacity: 0.9, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{last.text}</div>
      </div>
      <button
        onClick={() => (window.location.href = `${window.location.pathname}?app=board`)}
        style={{ minHeight: 40, border: "none", borderRadius: 10, background: "#fff", color: "#1F2937", fontWeight: 800, padding: "0 14px", cursor: "pointer", fontFamily: "inherit" }}
      >
        開く
      </button>
      <button onClick={() => setList(null)} aria-label="閉じる" style={{ minWidth: 36, minHeight: 40, border: "none", background: "transparent", color: "#fff", fontSize: 18, cursor: "pointer" }}>✕</button>
    </div>
  );
}
