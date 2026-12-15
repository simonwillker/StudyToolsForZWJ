/* ============================================================
   休闲 → 扫雷の画面（v1.91.0〜）

   ロジックは minesCore.js。ここは描画と操作だけ。
   - 難しさ：初级・中级・高级（上のタブ。変えると新しく始める）
   - 操作：タップ＝挖开（開いた数字をタップすると周りを一度に開ける）、長押し＝插旗。
     「⛏ 挖开／🚩 插旗」の切りかえで、タップで旗を立てることもできる。PC は右クリックで旗
   - 時間は最初に開けたときから。裏に回っている時間は数えない
   - 終わったら結果を記録（records.js、記録の id "mines:easy" など。勝った局だけ最快の一覧に入る）
   ============================================================ */

import React, { useEffect, useRef, useState } from "react";
import { createGame, reveal, toggleFlag, flagCount, gameResult, LEVELS, LEVEL_IDS } from "./minesCore";
import { loadState, bestOf, recordResult, statsOf, formatDuration } from "./records";
import { GameTopBar, KIT_CSS, useActiveClock, secondsText } from "./gameKit";

const COLOR = "#4B6B3C";
const LONG_PRESS = 420;
const NUM_COLORS = ["", "#1D4ED8", "#15803D", "#DC2626", "#6D28D9", "#B45309", "#0E7490", "#111827", "#6B7280"];
const key = (lv) => `mines:${lv}`;

function cellSizeFor(w) {
  const vw = typeof window !== "undefined" ? window.innerWidth : 400;
  return Math.max(18, Math.min(38, Math.floor((Math.min(vw, 620) - 24) / w)));
}

export default function MinesGame({ onExit }) {
  const [level, setLevel] = useState("easy");
  const [game, setGame] = useState(() => createGame("easy"));
  const [flagMode, setFlagMode] = useState(false);
  const [result, setResult] = useState(null);
  const [records, setRecords] = useState(() => loadState());
  const [cell, setCell] = useState(() => cellSizeFor(LEVELS.easy.w));
  const clock = useActiveClock();
  const gameRef = useRef(game);
  const press = useRef(null);

  useEffect(() => {
    const onResize = () => setCell(cellSizeFor(gameRef.current.w));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const setBoth = (g) => {
    gameRef.current = g;
    setGame(g);
  };

  const finish = (g) => {
    clock.stop();
    const r = gameResult(g, clock.get());
    const out = recordResult(key(g.level), r);
    setRecords(out.state);
    setResult({ ...r, rank: out.rank, newBest: out.best });
  };

  const apply = (fn) => {
    const g = gameRef.current;
    if (g.status === "won" || g.status === "lost") return;
    const n = fn(g);
    if (n === g) return;
    if (g.status === "ready" && n.status !== "ready") clock.start();
    setBoth(n);
    if (n.status === "won" || n.status === "lost") finish(n);
  };

  const restart = (lv = level) => {
    clock.reset();
    setResult(null);
    setLevel(lv);
    setCell(cellSizeFor(LEVELS[lv].w));
    setBoth(createGame(lv));
  };

  /* ---------- タップ・長押し ---------- */

  const onDown = (i) => (e) => {
    if (e.button === 2) return; // 右クリックは onContextMenu で
    const timer = setTimeout(() => {
      if (press.current && press.current.i === i) {
        press.current.long = true;
        apply((g) => toggleFlag(g, i));
        if (navigator.vibrate) navigator.vibrate(15);
      }
    }, LONG_PRESS);
    press.current = { i, timer, long: false, x: e.clientX, y: e.clientY };
  };
  const onMove = (e) => {
    const p = press.current;
    if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) {
      clearTimeout(p.timer);
      press.current = null; // スクロールしたときは開けない
    }
  };
  const onUp = (i) => () => {
    const p = press.current;
    press.current = null;
    if (!p || p.i !== i) return;
    clearTimeout(p.timer);
    if (p.long) return;
    const c = gameRef.current.cells[i];
    if (flagMode && !c.open) apply((g) => toggleFlag(g, i));
    else apply((g) => reveal(g, i));
  };
  // 指がはずれた・スクロールになったときは何もしない
  const cancelPress = (i) => () => {
    const p = press.current;
    if (p && p.i === i) {
      clearTimeout(p.timer);
      press.current = null;
    }
  };
  const onRight = (i) => (e) => {
    e.preventDefault();
    if (press.current) clearTimeout(press.current.timer);
    press.current = null;
    apply((g) => toggleFlag(g, i));
  };

  const ended = game.status === "won" || game.status === "lost";
  const best = bestOf(records, key(level));
  const stats = statsOf(records, key(level));
  const face = game.status === "lost" ? "😵" : game.status === "won" ? "😎" : "🙂";

  return (
    <div className="gk-root" style={{ "--c": COLOR }}>
      <style>{KIT_CSS + `
        .ms-bar { display: flex; align-items: center; justify-content: center; gap: 10px; margin: 6px 0; }
        .ms-count { font-variant-numeric: tabular-nums; font-weight: 800; font-size: 18px; background: #1F2937; color: #F87171; border-radius: 6px; padding: 2px 10px; min-width: 52px; text-align: center; }
        .ms-face { font-size: 26px; width: 46px; height: 46px; border-radius: 10px; border: 2px solid #9CA3AF; background: #fff; cursor: pointer; }
        .ms-mode { font: inherit; font-size: 13px; font-weight: 800; padding: 8px 12px; border-radius: 10px; border: 2px solid ${COLOR}; background: #fff; color: ${COLOR}; cursor: pointer; }
        .ms-mode.on { background: #B91C1C; border-color: #B91C1C; color: #fff; }
        .ms-board { display: grid; background: #9CA3AF; gap: 1px; border: 3px solid #9CA3AF; border-radius: 6px; touch-action: manipulation; }
        .ms-cell { border: none; padding: 0; margin: 0; font: inherit; font-weight: 800; display: flex; align-items: center; justify-content: center; cursor: pointer; background: #D1D5DB; box-shadow: inset 2px 2px 0 #F3F4F6, inset -2px -2px 0 #9CA3AF; -webkit-tap-highlight-color: transparent; }
        .ms-cell.open { background: #F3F4F6; box-shadow: none; cursor: default; }
        .ms-cell.boom { background: #F87171; }
        .ms-cell.wrong { background: #FDE68A; }
      `}</style>
      <GameTopBar title="💣 扫雷" color={COLOR} onExit={onExit} />
      <div className="gk-tabs">
        {LEVEL_IDS.map((id) => (
          <button key={id} className={`gk-tab${level === id ? " on" : ""}`} onClick={() => restart(id)} data-testid={`ms-level-${id}`}>
            {LEVELS[id].label}
            <small style={{ fontWeight: 600 }}>
              {" "}
              {LEVELS[id].w}×{LEVELS[id].h}・{LEVELS[id].mines}雷
            </small>
          </button>
        ))}
      </div>
      <div className="ms-bar">
        <span className="ms-count" title="剩余的雷" data-testid="ms-left">
          {game.mines - flagCount(game)}
        </span>
        <button className="ms-face" onClick={() => restart()} aria-label="重新开始" data-testid="ms-restart">
          {face}
        </button>
        <span className="ms-count" title="用时（秒）">
          {secondsText(clock.get())}
        </span>
        <button className={`ms-mode${flagMode ? " on" : ""}`} onClick={() => setFlagMode((v) => !v)} data-testid="ms-mode">
          {flagMode ? "🚩 插旗" : "⛏ 挖开"}
        </button>
      </div>
      <div className="gk-msg" data-testid="ms-msg">
        {game.status === "won" && (
          <>
            🎉 成功！用时 {formatDuration(result ? result.ms : clock.get())}
            {result && result.newBest ? <span className="gk-new">　新纪录！</span> : result && result.rank ? `　第 ${result.rank} 名` : ""}
          </>
        )}
        {game.status === "lost" && <>💥 踩到雷了。点 {face} 再来一局</>}
        {!ended && (
          <>
            {LEVELS[level].label}　最快 {best ? formatDuration(best.ms) : "—"}{"　"}
            <span className="gk-nw">
              成功 {stats.correct}/{stats.attempted} 局
            </span>
          </>
        )}
      </div>
      <div className="ms-board" style={{ gridTemplateColumns: `repeat(${game.w}, ${cell}px)`, gridAutoRows: `${cell}px` }} onPointerMove={onMove} data-testid="ms-board">
        {game.cells.map((c, i) => {
          let text = "";
          let cls = "ms-cell";
          if (c.open) {
            cls += " open";
            if (c.mine) {
              text = "💣";
              if (i === game.exploded) cls += " boom";
            } else if (c.adj) text = c.adj;
          } else if (c.flag) {
            text = "🚩";
            if (game.status === "lost" && !c.mine) cls += " wrong";
          }
          return (
            <button
              key={i}
              className={cls}
              style={{ color: NUM_COLORS[c.adj] || "#111", fontSize: Math.round(cell * 0.55) }}
              onPointerDown={onDown(i)}
              onPointerUp={onUp(i)}
              onPointerLeave={cancelPress(i)}
              onPointerCancel={cancelPress(i)}
              onContextMenu={onRight(i)}
              data-testid={`ms-cell-${i}`}
              aria-label={c.open ? (c.mine ? "雷" : `${c.adj}`) : c.flag ? "旗" : "未开"}
            >
              {text}
            </button>
          );
        })}
      </div>
      {ended && (
        <div className="gk-row">
          <button className="gk-btn" onClick={() => restart()} data-testid="ms-retry">
            ↻ 再来一局
          </button>
          <button className="gk-btn ghost" onClick={onExit}>
            返回游戏列表
          </button>
        </div>
      )}
      <div className="gk-help">
        <b>玩法</b>：点一下格子＝挖开；数字表示周围 8 格里有几颗雷。长按（电脑用右键）＝插旗／拔旗，也可以切换到「🚩 插旗」后点一下插旗。点已经打开的数字，如果周围的旗数和数字一样，会把其余的格子一起打开。第一下点开的格子周围一定没有雷。
      </div>
    </div>
  );
}
