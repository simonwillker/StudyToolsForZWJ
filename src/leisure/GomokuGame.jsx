/* ============================================================
   休闲 → 五子棋（人机对战）の画面（v1.91.0〜）

   ロジックと電脳は gomokuCore.js。ここは描画と操作だけ。
   - 始める前に 难度（简单・普通）と 先后手（执黑先下・执白后下）を選ぶ
   - 触屏：1 回目のタップで置く場所に印（半透明の石）、同じ点をもう一度タップするか「落子」で置く（押しまちがい防止）
     PC（マウス）はクリックでそのまま置く
   - 悔棋（自分と電脳の 1 組をもどす）・认输・重新开始
   - 終わったら結果を記録（records.js、記録の id "gomoku:easy" など。勝った局は手数の少ない順）
   ============================================================ */

import React, { useEffect, useRef, useState } from "react";
import { createGame, place, undo, aiMove, gameResult, N, BLACK, WHITE, LEVELS, LEVEL_IDS } from "./gomokuCore";
import { loadState, statsOf, bestOf, recordResult, formatDuration } from "./records";
import { GameTopBar, KIT_CSS, useActiveClock } from "./gameKit";

const COLOR = "#6B4F3A";
const AI_DELAY = 280;
const key = (lv) => `gomoku:${lv}`;
const STARS = [
  [3, 3],
  [11, 3],
  [7, 7],
  [3, 11],
  [11, 11],
];

function boardPx() {
  const w = typeof window !== "undefined" ? window.innerWidth : 400;
  const h = typeof window !== "undefined" ? window.innerHeight : 700;
  return Math.max(260, Math.min(560, w - 20, h - 230));
}

export default function GomokuGame({ onExit }) {
  const [level, setLevel] = useState("normal");
  const [player, setPlayer] = useState(BLACK);
  const [game, setGame] = useState(null); // null＝設定の画面
  const [cursor, setCursor] = useState(-1);
  const [thinking, setThinking] = useState(false);
  const [result, setResult] = useState(null);
  const [records, setRecords] = useState(() => loadState());
  const [size, setSize] = useState(boardPx);
  const clock = useActiveClock();
  const gameRef = useRef(null);
  const aiTimer = useRef(null);

  useEffect(() => {
    const onResize = () => setSize(boardPx());
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      clearTimeout(aiTimer.current);
    };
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

  /** 電脳の番なら少し待ってから打つ */
  const aiTurn = (g) => {
    if (g.winner || g.draw || g.turn === g.player) return;
    setThinking(true);
    clearTimeout(aiTimer.current);
    aiTimer.current = setTimeout(() => {
      const cur = gameRef.current;
      setThinking(false);
      if (!cur || cur !== g) return;
      const n = place(cur, aiMove(cur));
      setBoth(n);
      if (n.winner || n.draw) finish(n);
    }, AI_DELAY);
  };

  const start = () => {
    clearTimeout(aiTimer.current);
    setThinking(false);
    setResult(null);
    setCursor(-1);
    clock.reset();
    clock.start();
    const g = createGame({ level, player });
    setBoth(g);
    aiTurn(g);
  };

  const playAt = (i) => {
    const g = gameRef.current;
    if (!g || g.winner || g.draw || g.turn !== g.player || g.board[i] !== 0) return;
    setCursor(-1);
    const n = place(g, i);
    setBoth(n);
    if (n.winner || n.draw) finish(n);
    else aiTurn(n);
  };

  const onBoard = (e) => {
    const g = gameRef.current;
    if (!g || g.winner || g.draw || g.turn !== g.player) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const step = rect.width / N;
    const x = Math.floor((e.clientX - rect.left) / step);
    const y = Math.floor((e.clientY - rect.top) / step);
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    const i = y * N + x;
    if (g.board[i] !== 0) return;
    // マウスはそのまま、指は 2 回で置く
    if (e.pointerType === "mouse" || cursor === i) playAt(i);
    else setCursor(i);
  };

  const doUndo = () => {
    const g = gameRef.current;
    if (!g || g.winner || g.draw || thinking) return;
    const n = undo(g);
    setCursor(-1);
    setBoth(n);
    aiTurn(n);
  };

  const resign = () => {
    const g = gameRef.current;
    if (!g || g.winner || g.draw || !g.history.length) return;
    const n = { ...g, winner: g.player === BLACK ? WHITE : BLACK, winLine: [] };
    clearTimeout(aiTimer.current);
    setThinking(false);
    setBoth(n);
    finish(n);
  };

  /** 設定の画面にもどる（途中の局は記録しない） */
  const toSettings = () => {
    clearTimeout(aiTimer.current);
    setThinking(false);
    setCursor(-1);
    setResult(null);
    clock.reset();
    setBoth(null);
  };

  const stats = statsOf(records, key(level));
  const best = bestOf(records, key(level));

  /* ---------- 設定の画面 ---------- */
  if (!game) {
    return (
      <div className="gk-root" style={{ "--c": COLOR }}>
        <style>{KIT_CSS}</style>
        <GameTopBar title="⚫ 五子棋" color={COLOR} onExit={onExit} />
        <div style={{ maxWidth: 420, width: "100%", marginTop: 16, textAlign: "center" }}>
          <div className="gk-msg" style={{ fontWeight: 800 }}>
            难度
          </div>
          <div className="gk-tabs">
            {LEVEL_IDS.map((id) => (
              <button key={id} className={`gk-tab${level === id ? " on" : ""}`} onClick={() => setLevel(id)} data-testid={`gm-level-${id}`}>
                {LEVELS[id].label}
              </button>
            ))}
          </div>
          <div className="gk-msg" style={{ fontWeight: 800, marginTop: 12 }}>
            先后手
          </div>
          <div className="gk-tabs">
            <button className={`gk-tab${player === BLACK ? " on" : ""}`} onClick={() => setPlayer(BLACK)}>
              ⚫ 执黑先下
            </button>
            <button className={`gk-tab${player === WHITE ? " on" : ""}`} onClick={() => setPlayer(WHITE)} data-testid="gm-white">
              ⚪ 执白后下
            </button>
          </div>
          <div className="gk-msg">
            {LEVELS[level].label}：赢 {stats.correct} 局／共 {stats.attempted} 局
            {best ? `　最快 ${best.moves} 手获胜` : ""}
          </div>
          <div className="gk-row">
            <button className="gk-btn" onClick={start} data-testid="gm-start">
              ▶ 开始对局
            </button>
          </div>
          <div className="gk-help">
            <b>玩法</b>：和电脑轮流在交叉点上落子，横、竖、斜任意方向先连成五颗（或更多）的一方获胜，没有禁手。手机上点一下会先出现半透明的预览，再点同一个位置（或按「落子」）才真正落子；电脑上直接点击就落子。
          </div>
        </div>
      </div>
    );
  }

  /* ---------- 対局の画面 ---------- */
  const step = size / N;
  const pos = (i) => [(i % N) * step + step / 2, Math.floor(i / N) * step + step / 2];
  const last = game.history.length ? game.history[game.history.length - 1] : -1;
  const ended = !!(game.winner || game.draw);
  const myTurn = !ended && game.turn === game.player;
  let msg;
  if (game.winner && game.winner === game.player) msg = "🎉 你赢了！";
  else if (game.winner) msg = "电脑赢了，再接再厉！";
  else if (game.draw) msg = "平局";
  else if (thinking || !myTurn) msg = "电脑思考中…";
  else msg = cursor >= 0 ? "再点一次同一位置，或按「落子」" : `轮到你了（${game.player === BLACK ? "⚫ 黑" : "⚪ 白"}）`;

  return (
    <div className="gk-root" style={{ "--c": COLOR }}>
      <style>{KIT_CSS + `
        .gm-board { touch-action: manipulation; display: block; border-radius: 6px; box-shadow: 0 2px 10px rgba(0,0,0,0.15); cursor: pointer; }
      `}</style>
      <GameTopBar
        title={`⚫ 五子棋・${LEVELS[game.level].label}`}
        color={COLOR}
        onExit={onExit}
        right={
          <button className="gk-small" onClick={toSettings}>
            设置
          </button>
        }
      />
      <div className="gk-msg" style={{ fontWeight: 800 }} data-testid="gm-msg">
        {msg}
        {ended && result && result.win && result.newBest ? <span className="gk-new">　最少手数新纪录！</span> : null}
      </div>
      <svg className="gm-board" width={size} height={size} viewBox={`0 0 ${size} ${size}`} onPointerUp={onBoard} data-testid="gm-board">
        <rect x="0" y="0" width={size} height={size} fill="#E6C084" />
        {Array.from({ length: N }, (_, k) => (
          <g key={k} stroke="#5B4A33" strokeWidth={k === 0 || k === N - 1 ? 1.6 : 0.9}>
            <line x1={step / 2} y1={step / 2 + k * step} x2={size - step / 2} y2={step / 2 + k * step} />
            <line x1={step / 2 + k * step} y1={step / 2} x2={step / 2 + k * step} y2={size - step / 2} />
          </g>
        ))}
        {STARS.map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={step / 2 + x * step} cy={step / 2 + y * step} r={Math.max(2, step * 0.1)} fill="#5B4A33" />
        ))}
        {game.board.map((v, i) => {
          if (!v) return null;
          const [cx, cy] = pos(i);
          const win = game.winLine.includes(i);
          return (
            <g key={i}>
              <circle cx={cx} cy={cy} r={step * 0.44} fill={v === BLACK ? "#1F1F1F" : "#FAFAFA"} stroke={v === BLACK ? "#000" : "#9CA3AF"} strokeWidth="1" />
              {win && <circle cx={cx} cy={cy} r={step * 0.2} fill="#EF4444" />}
              {!win && i === last && <circle cx={cx} cy={cy} r={step * 0.12} fill={v === BLACK ? "#F9FAFB" : "#DC2626"} />}
            </g>
          );
        })}
        {cursor >= 0 && game.board[cursor] === 0 && (
          <circle cx={pos(cursor)[0]} cy={pos(cursor)[1]} r={step * 0.44} fill={game.player === BLACK ? "#1F1F1F" : "#FAFAFA"} opacity="0.45" stroke="#DC2626" strokeWidth="1.5" />
        )}
      </svg>
      <div className="gk-row">
        {!ended && (
          <>
            <button className="gk-btn" onClick={() => playAt(cursor)} disabled={cursor < 0 || !myTurn} data-testid="gm-place">
              落子
            </button>
            <button className="gk-btn ghost" onClick={doUndo} disabled={thinking || game.history.length === 0 || (game.player === WHITE && game.history.length <= 1)} data-testid="gm-undo">
              ↶ 悔棋
            </button>
            <button className="gk-btn ghost" onClick={resign} disabled={game.history.length === 0}>
              认输
            </button>
          </>
        )}
        {ended && (
          <>
            <button className="gk-btn" onClick={start} data-testid="gm-retry">
              ↻ 再来一局
            </button>
            <button className="gk-btn ghost" onClick={toSettings}>
              改设置
            </button>
          </>
        )}
      </div>
      <div className="gk-msg">
        {LEVELS[game.level].label}：赢 {stats.correct}／{stats.attempted} 局　用时 {formatDuration(result ? result.ms : clock.get())}
      </div>
    </div>
  );
}
