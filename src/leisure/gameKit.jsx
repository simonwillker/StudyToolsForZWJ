/* ============================================================
   休闲（v1.91.0〜）：ゲーム画面の共通部品

   - GameTopBar：上の帯（← 游戏列表・タイトル・右の小さなボタン）
   - useActiveClock：画面が見えているあいだだけ時間を数える（裏に回っている時間は数えない）
   - KIT_CSS：画面の土台の見た目（俄罗斯方块の BlocksGame.jsx とそろえてある）
   ============================================================ */

import React, { useCallback, useEffect, useRef, useState } from "react";

export const KIT_CSS = `
  .gk-root { min-height: 100vh; background: #F7F6F2; font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', 'PingFang SC', sans-serif; color: #2A2E27; display: flex; flex-direction: column; align-items: center; padding: calc(env(safe-area-inset-top, 0px) + 8px) 12px calc(env(safe-area-inset-bottom, 0px) + 16px); box-sizing: border-box; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
  .gk-top { width: 100%; max-width: 560px; display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 36px; }
  .gk-top-title { font-weight: 800; font-size: 16px; }
  .gk-link { font-size: 13px; color: #6B7280; text-decoration: underline; text-underline-offset: 3px; background: none; border: none; padding: 4px 0; cursor: pointer; font-family: inherit; }
  .gk-small { font: inherit; font-size: 13px; font-weight: 800; padding: 5px 12px; border-radius: 8px; border: 1.5px solid var(--c); background: #fff; color: var(--c); cursor: pointer; }
  .gk-small:disabled { opacity: 0.4; cursor: default; }
  .gk-hud { width: 100%; max-width: 560px; display: flex; justify-content: space-around; gap: 6px; margin: 8px 0; }
  .gk-stat { background: #fff; border: 1px solid #E5E7EB; border-radius: 8px; padding: 4px 10px; text-align: center; min-width: 64px; }
  .gk-stat b { display: block; font-size: 18px; font-variant-numeric: tabular-nums; }
  .gk-stat span { font-size: 10.5px; color: #6B7280; }
  .gk-tabs { display: flex; gap: 6px; margin: 4px 0; flex-wrap: wrap; justify-content: center; }
  .gk-tab { font: inherit; font-size: 13px; font-weight: 800; padding: 6px 14px; border-radius: 999px; border: 1.5px solid var(--c); background: #fff; color: var(--c); cursor: pointer; }
  .gk-tab.on { background: var(--c); color: #fff; }
  .gk-btn { font: inherit; font-weight: 800; font-size: 15px; padding: 10px 18px; border-radius: 10px; border: 2px solid var(--c); background: var(--c); color: #fff; cursor: pointer; }
  .gk-btn.ghost { background: #fff; color: var(--c); }
  .gk-btn:disabled { opacity: 0.4; cursor: default; }
  .gk-row { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; margin-top: 10px; }
  .gk-msg { font-size: 13px; color: #4B5563; text-align: center; min-height: 20px; margin: 6px 0; line-height: 1.6; }
  .gk-overlay { position: absolute; inset: 0; background: rgba(20,24,34,0.78); color: #F9FAFB; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 14px; text-align: center; border-radius: inherit; z-index: 5; }
  .gk-overlay h2 { margin: 0; font-size: 22px; }
  .gk-overlay p { margin: 0; font-size: 13px; line-height: 1.7; color: #E5E7EB; }
  .gk-overlay .gk-btn { background: #fff; color: var(--c); border-color: #fff; min-width: 140px; }
  .gk-overlay .gk-btn.ghost { background: transparent; color: #fff; }
  .gk-new { color: #FBBF24; font-weight: 800; }
  .gk-nw { white-space: nowrap; }
  .gk-help { font-size: 11.5px; color: #6B7280; line-height: 1.7; max-width: 560px; margin-top: 10px; text-align: left; }
`;

export function GameTopBar({ title, color, onExit, right = null }) {
  return (
    <div className="gk-top">
      <button className="gk-link" onClick={onExit}>
        ← 游戏列表
      </button>
      <span className="gk-top-title" style={{ color }}>
        {title}
      </span>
      <span style={{ minWidth: 60, display: "flex", justifyContent: "flex-end" }}>{right}</span>
    </div>
  );
}

/**
 * 見えているあいだだけ進む時計。start() で動かし、stop() で止める、reset() で 0 に。
 * get() で今までの ms。tick を返すので、1 秒ごとに画面の表示を更新できる。
 */
export function useActiveClock() {
  const acc = useRef(0);
  const since = useRef(null);
  const running = useRef(false);
  const [tick, setTick] = useState(0);

  const get = useCallback(() => acc.current + (since.current ? performance.now() - since.current : 0), []);
  const pauseNow = useCallback(() => {
    if (since.current) acc.current += performance.now() - since.current;
    since.current = null;
  }, []);
  const start = useCallback(() => {
    running.current = true;
    if (!since.current && document.visibilityState !== "hidden") since.current = performance.now();
  }, []);
  const stop = useCallback(() => {
    running.current = false;
    pauseNow();
    setTick((t) => t + 1);
  }, [pauseNow]);
  const reset = useCallback(() => {
    running.current = false;
    acc.current = 0;
    since.current = null;
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") pauseNow();
      else if (running.current && !since.current) since.current = performance.now();
    };
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(() => running.current && setTick((x) => x + 1), 1000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(t);
    };
  }, [pauseNow]);

  return { get, start, stop, reset, tick };
}

export function secondsText(ms) {
  return String(Math.floor((ms || 0) / 1000));
}
