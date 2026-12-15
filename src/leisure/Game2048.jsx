/* ============================================================
   休闲 → 2048 数字合并の画面（v1.91.0〜）

   ロジックは g2048Core.js。ここは描画と操作だけ。
   - 盤面を上下左右にスワイプ（PC は矢印キー・WASD）
   - 2048 ができたら「成功」を出し、続けるか新しく始めるかを選ぶ
   - 動けなくなったら終わり。結果（得点・最大の数字・手数・時間）を記録（records.js、記録の id "g2048"）。
     途中で「新游戏」にしたときも、1 手以上動かしていれば記録する
   ============================================================ */

import React, { useEffect, useRef, useState } from "react";
import { createGame, move, gameResult, SIZE, GOAL } from "./g2048Core";
import { loadState, bestScore, recordResult, formatDuration } from "./records";
import { GameTopBar, KIT_CSS, useActiveClock } from "./gameKit";

const KEY = "g2048";
const COLOR = "#B7791F";

/** 数字ごとの色（自作） */
const TILE = {
  2: ["#EEE4DA", "#5B4636"],
  4: ["#EDE0C8", "#5B4636"],
  8: ["#F2B179", "#fff"],
  16: ["#F59563", "#fff"],
  32: ["#F67C5F", "#fff"],
  64: ["#F65E3B", "#fff"],
  128: ["#EDCF72", "#fff"],
  256: ["#EDCC61", "#fff"],
  512: ["#EDC850", "#fff"],
  1024: ["#EDC53F", "#fff"],
  2048: ["#EDC22E", "#fff"],
};
const tileColor = (v) => TILE[v] || ["#3C3A32", "#fff"];

function boardSize() {
  const w = typeof window !== "undefined" ? window.innerWidth : 400;
  const h = typeof window !== "undefined" ? window.innerHeight : 700;
  return Math.max(240, Math.min(440, w - 28, h - 250));
}

export default function Game2048({ onExit }) {
  const [game, setGame] = useState(() => createGame());
  const [best, setBest] = useState(() => bestScore(loadState(), KEY));
  const [result, setResult] = useState(null);
  const [winSeen, setWinSeen] = useState(false);
  const [size, setSize] = useState(boardSize);
  const clock = useActiveClock();
  const recorded = useRef(false);
  const swipe = useRef(null);

  useEffect(() => {
    const onResize = () => setSize(boardSize());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const save = (g) => {
    if (recorded.current || g.moves === 0) return null;
    recorded.current = true;
    clock.stop();
    const r = gameResult(g, clock.get());
    const out = recordResult(KEY, r);
    setBest(bestScore(out.state, KEY));
    return { ...r, rank: out.rank, newBest: out.best };
  };

  // 状態は ref にも持つ（キー連打でも 1 手ずつ確実に進めるため。更新関数の中で記録しない）
  const gameRef = useRef(game);
  const setBoth = (g) => {
    gameRef.current = g;
    setGame(g);
  };

  const doMove = (dir) => {
    const g = gameRef.current;
    if (g.over) return;
    const n = move(g, dir);
    if (n === g) return;
    clock.start();
    setBoth(n);
    if (n.over) setResult(save(n));
  };

  const restart = () => {
    if (!gameRef.current.over) save(gameRef.current);
    recorded.current = false;
    clock.reset();
    setResult(null);
    setWinSeen(false);
    setBoth(createGame());
  };

  useEffect(() => {
    const onKey = (e) => {
      const map = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", a: "left", d: "right", w: "up", s: "down" };
      const dir = map[e.key] || map[e.key.toLowerCase && e.key.toLowerCase()];
      if (!dir) return;
      e.preventDefault();
      doMove(dir);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const onDown = (e) => {
    e.preventDefault();
    swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
      // 取れなくても動く
    }
  };
  const onUp = (e) => {
    const s = swipe.current;
    swipe.current = null;
    if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) doMove(dx > 0 ? "right" : "left");
    else doMove(dy > 0 ? "down" : "up");
  };

  const gap = Math.round(size * 0.025);
  const cell = (size - gap * (SIZE + 1)) / SIZE;
  const showWin = game.won && !winSeen && !game.over;

  return (
    <div className="gk-root" style={{ "--c": COLOR }}>
      <style>{KIT_CSS + `
        .g2-board { position: relative; background: #BBADA0; border-radius: 10px; touch-action: none; margin-top: 4px; }
        .g2-cell { position: absolute; border-radius: 6px; display: flex; align-items: center; justify-content: center; font-weight: 800; font-variant-numeric: tabular-nums; transition: background 0.08s; }
        .g2-pop { animation: g2pop 0.16s ease-out; }
        .g2-merge { animation: g2merge 0.16s ease-out; }
        @keyframes g2pop { from { transform: scale(0.3); opacity: 0.3; } to { transform: scale(1); opacity: 1; } }
        @keyframes g2merge { 0% { transform: scale(1); } 50% { transform: scale(1.12); } 100% { transform: scale(1); } }
      `}</style>
      <GameTopBar title="🔢 2048 数字合并" color={COLOR} onExit={onExit} right={<button className="gk-small" onClick={restart}>新游戏</button>} />
      <div className="gk-hud">
        <div className="gk-stat">
          <b data-testid="g2-score">{game.score}</b>
          <span>得分</span>
        </div>
        <div className="gk-stat">
          <b>{Math.max(best, game.score)}</b>
          <span>最高分</span>
        </div>
        <div className="gk-stat">
          <b>{game.max}</b>
          <span>最大数字</span>
        </div>
      </div>
      <div className="g2-board" style={{ width: size, height: size }} onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => (swipe.current = null)} data-testid="g2-board">
        {game.grid.map((v, i) => {
          const x = i % SIZE;
          const y = Math.floor(i / SIZE);
          const [bg, fg] = v ? tileColor(v) : ["rgba(238,228,218,0.35)", "#000"];
          const digits = String(v).length;
          const cls = v && game.spawned.includes(i) ? " g2-pop" : v && game.merged.includes(i) ? " g2-merge" : "";
          return (
            <div
              key={`${i}-${v}-${game.moves}`}
              className={`g2-cell${cls}`}
              style={{ left: gap + x * (cell + gap), top: gap + y * (cell + gap), width: cell, height: cell, background: bg, color: fg, fontSize: cell * (digits <= 2 ? 0.45 : digits === 3 ? 0.36 : 0.28) }}
            >
              {v || ""}
            </div>
          );
        })}
        {showWin && (
          <div className="gk-overlay">
            <h2>🎉 拼出 {GOAL} 了！</h2>
            <p>还可以继续合并，挑战更大的数字。</p>
            <button className="gk-btn" onClick={() => setWinSeen(true)} data-testid="g2-continue">
              继续挑战
            </button>
            <button className="gk-btn ghost" onClick={restart}>
              新游戏
            </button>
          </div>
        )}
        {game.over && (
          <div className="gk-overlay" data-testid="g2-over">
            <h2>没有可以移动的地方了</h2>
            <div style={{ fontSize: 34, fontWeight: 800 }}>{game.score}</div>
            {result && result.newBest && <div className="gk-new">🎉 新纪录！</div>}
            <p>
              <span className="gk-nw">最大数字 {game.max}</span>　<span className="gk-nw">{game.moves} 步</span>{"　"}
              <span className="gk-nw">用时 {formatDuration(result ? result.ms : clock.get())}</span>
            </p>
            <button className="gk-btn" onClick={restart} data-testid="g2-retry">
              ↻ 再来一局
            </button>
            <button className="gk-btn ghost" onClick={onExit}>
              返回游戏列表
            </button>
          </div>
        )}
      </div>
      <div className="gk-help">
        <b>玩法</b>：在棋盘上向上下左右滑动（电脑可用方向键或 WASD），所有数字一起朝那个方向移动，相同的数字碰在一起合并成两倍，合并的数字就是得分。每走一步会出现一个新的 2 或 4。中途点「新游戏」时，这一局也会记下来。
      </div>
    </div>
  );
}
