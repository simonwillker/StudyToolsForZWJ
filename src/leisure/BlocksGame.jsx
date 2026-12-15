/* ============================================================
   休闲 → 俄罗斯方块の画面（v1.89.0〜）

   ロジックは blocksCore.js（純粋な関数）。ここは描画と操作だけ。
   - 盤面は canvas。画面の大きさに合わせてマスの大きさを決める（縦向きの iPhone でも全部見える）
   - 操作
     ・画面下のボタン（v1.90.0〜 ゲーム機の配置）：左に十字キー（◀ ▶ 移動・▼ 下へ・▲ 直接落下、◀ ▶ ▼ は押しっぱなしで連続）、
       右に丸い A（旋转）と B（暂存）を斜めに並べる
     ・盤面のスワイプ：左右になぞる＝移動、下へなぞる＝下へ、下へすばやく払う＝直接落下、上へ払う＝暂存、軽くタップ＝旋转
     ・キーボード：← → 移動、↓ 下へ、↑ / X 右回転、Z 左回転、スペース 直接落下、C / Shift 暂存、P / Esc 暂停
   - アプリが裏に回る・ほかのウィンドウに移ると自動で暂停
   - 終わったら結果を記録（records.js）。途中でやめた局は記録しない
   外部のライブラリ・画像・音は使わない（オフラインで遊べる）。
   ============================================================ */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  COLS, ROWS, createGame, move, rotate, softDrop, hardDrop, holdPiece, tick, pause, resume,
  dropPosition, pieceCells, shapeCells, nextKinds, gameResult,
} from "./blocksCore";
import { loadState, saveState, addResult, bestScore, rankOf, formatDuration } from "./records";

const GAME_ID = "blocks";
const ACCENT = "#2F5D8A";

/** ブロックの色（自作の配色） */
const COLORS = { I: "#3BA7C9", O: "#E3B23C", T: "#8E5BB5", S: "#5BA55B", Z: "#D65A4A", J: "#3F6FB5", L: "#E08A3C" };

/** 押しっぱなしの連続：最初の間（ms）と、そのあとの間隔 */
const DAS = 170;
const ARR = 50;
const SOFT_REPEAT = 45;

/** 盤面とボタン以外に使う高さ（上の帯・得点の帯・ボタン・余白） */
const RESERVED_H = 286;
const MAX_CELL = 34;
const MIN_CELL = 12;

function cellSizeFor(w, h) {
  const byH = Math.floor((h - RESERVED_H) / ROWS);
  const byW = Math.floor((Math.min(w, 560) - 32) / COLS);
  return Math.max(MIN_CELL, Math.min(MAX_CELL, byH, byW));
}

function viewport() {
  const vv = typeof window !== "undefined" && window.visualViewport;
  return { w: vv ? vv.width : window.innerWidth, h: vv ? vv.height : window.innerHeight };
}

function drawBlock(ctx, x, y, size, color, alpha = 1) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(x + 1, y + 1, size - 2, size - 2);
  // 少し立体に見えるように左上を明るく、右下を暗く
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.fillRect(x + 1, y + 1, size - 2, Math.max(2, size * 0.14));
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(x + 1, y + size - 1 - Math.max(2, size * 0.12), size - 2, Math.max(2, size * 0.12));
  ctx.globalAlpha = 1;
}

function setupCanvas(canvas, w, h) {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function drawBoard(canvas, state, cell) {
  if (!canvas || !state) return;
  const w = cell * COLS;
  const h = cell * ROWS;
  const ctx = setupCanvas(canvas, w, h);
  ctx.fillStyle = "#1B2130";
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  for (let x = 1; x < COLS; x += 1) {
    ctx.beginPath();
    ctx.moveTo(x * cell + 0.5, 0);
    ctx.lineTo(x * cell + 0.5, h);
    ctx.stroke();
  }
  for (let y = 1; y < ROWS; y += 1) {
    ctx.beginPath();
    ctx.moveTo(0, y * cell + 0.5);
    ctx.lineTo(w, y * cell + 0.5);
    ctx.stroke();
  }
  state.board.forEach((row, y) =>
    row.forEach((k, x) => {
      if (k) drawBlock(ctx, x * cell, y * cell, cell, COLORS[k]);
    })
  );
  if (state.status === "over") return;
  // ゴースト（落ちる先）
  const ghost = dropPosition(state);
  if (ghost.y !== state.piece.y) {
    pieceCells(ghost).forEach(([x, y]) => {
      if (y < 0) return;
      ctx.strokeStyle = COLORS[state.piece.kind];
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 2;
      ctx.strokeRect(x * cell + 2, y * cell + 2, cell - 4, cell - 4);
      ctx.globalAlpha = 1;
    });
  }
  pieceCells(state.piece).forEach(([x, y]) => {
    if (y >= 0) drawBlock(ctx, x * cell, y * cell, cell, COLORS[state.piece.kind]);
  });
}

/** 次・暂存の小さな絵 */
function MiniPiece({ kind, size = 11, dim = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const w = size * 4;
    const h = size * 2.5;
    const ctx = setupCanvas(c, w, h);
    ctx.clearRect(0, 0, w, h);
    if (!kind) return;
    const cells = shapeCells(kind, 0);
    const xs = cells.map(([x]) => x);
    const ys = cells.map(([, y]) => y);
    const cw = (Math.max(...xs) - Math.min(...xs) + 1) * size;
    const chh = (Math.max(...ys) - Math.min(...ys) + 1) * size;
    const ox = (w - cw) / 2 - Math.min(...xs) * size;
    const oy = (h - chh) / 2 - Math.min(...ys) * size;
    cells.forEach(([x, y]) => drawBlock(ctx, ox + x * size, oy + y * size, size, COLORS[kind], dim ? 0.35 : 1));
  }, [kind, size, dim]);
  return <canvas ref={ref} className="bk-mini" aria-hidden="true" />;
}

function hudOf(s) {
  return {
    score: s.score,
    lines: s.lines,
    level: s.level,
    hold: s.hold,
    canHold: s.canHold,
    next: nextKinds(s).join(""),
    status: s.status,
  };
}

const sameHud = (a, b) => Object.keys(a).every((k) => a[k] === b[k]);

export default function BlocksGame({ onExit }) {
  const stateRef = useRef(null);
  const canvasRef = useRef(null);
  const heldRef = useRef({}); // 押しっぱなしのボタン { left: { at, last } }
  const swipeRef = useRef(null);
  const recordedRef = useRef(false);
  const [cell, setCell] = useState(() => cellSizeFor(viewport().w, viewport().h));
  const cellRef = useRef(cell);
  const [hud, setHud] = useState(null); // null＝まだ始めていない
  const [records, setRecords] = useState(() => loadState());
  const [lastResult, setLastResult] = useState(null);

  cellRef.current = cell;

  useLayoutEffect(() => {
    const onResize = () => {
      const v = viewport();
      setCell(cellSizeFor(v.w, v.h));
    };
    onResize();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    const vv = window.visualViewport;
    if (vv) vv.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      if (vv) vv.removeEventListener("resize", onResize);
    };
  }, []);

  /** 状態を変えて、描画と得点の帯を更新する */
  const commit = useCallback((next) => {
    const prev = stateRef.current;
    stateRef.current = next;
    if (!next) return;
    if (next !== prev) drawBoard(canvasRef.current, next, cellRef.current);
    const h = hudOf(next);
    setHud((old) => (old && sameHud(old, h) ? old : h));
    if (next.status === "over" && !recordedRef.current) {
      recordedRef.current = true;
      heldRef.current = {};
      const result = gameResult(next);
      const before = bestScore(loadState(), GAME_ID);
      const updated = addResult(loadState(), GAME_ID, result);
      try {
        saveState(updated);
      } catch (e) {
        // 保存できなくても結果は見せる
      }
      setRecords(updated);
      setLastResult({ ...result, rank: rankOf(updated, GAME_ID, result), newBest: result.score > 0 && result.score > before });
    }
  }, []);

  const act = useCallback((fn) => {
    const s = stateRef.current;
    if (!s || s.status !== "playing") return;
    commit(fn(s));
  }, [commit]);

  const start = useCallback(() => {
    recordedRef.current = false;
    heldRef.current = {};
    setLastResult(null);
    commit(createGame());
  }, [commit]);

  const doPause = useCallback(() => {
    heldRef.current = {};
    const s = stateRef.current;
    if (s && s.status === "playing") commit(pause(s));
  }, [commit]);

  const doResume = useCallback(() => {
    const s = stateRef.current;
    if (s && s.status === "paused") commit(resume(s));
  }, [commit]);

  // マスの大きさが変わったら描き直す
  useEffect(() => {
    drawBoard(canvasRef.current, stateRef.current, cell);
  }, [cell, hud]);

  // ゲームの時計：落下・固定と、押しっぱなしのボタンの連続
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(100, now - last);
      last = now;
      let s = stateRef.current;
      if (s && s.status === "playing") {
        const held = heldRef.current;
        Object.entries(held).forEach(([key, h]) => {
          if (key !== "down" && now - h.at < DAS) return;
          if (now - h.last >= (key === "down" ? SOFT_REPEAT : ARR)) {
            h.last = now;
            if (key === "left") s = move(s, -1);
            else if (key === "right") s = move(s, 1);
            else if (key === "down") s = softDrop(s);
          }
        });
        s = tick(s, dt);
        if (s !== stateRef.current) commit(s);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [commit]);

  // 裏に回ったら自動で暂停
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") doPause();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("blur", doPause);
    window.addEventListener("pagehide", doPause);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("blur", doPause);
      window.removeEventListener("pagehide", doPause);
    };
  }, [doPause]);

  // キーボード（PC）
  useEffect(() => {
    const onKey = (e) => {
      const s = stateRef.current;
      const k = e.key;
      const handled = ["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp", " ", "Spacebar"].includes(k);
      if (handled) e.preventDefault();
      if (!s) {
        if ((k === "Enter" || k === " ") && !e.repeat) start();
        return;
      }
      if (s.status === "over") {
        if ((k === "Enter" || k === " ") && !e.repeat) start();
        return;
      }
      if (k === "p" || k === "P" || k === "Escape") {
        if (e.repeat) return;
        if (s.status === "paused") doResume();
        else doPause();
        return;
      }
      if (s.status !== "playing") return;
      if (k === "ArrowLeft") act((x) => move(x, -1));
      else if (k === "ArrowRight") act((x) => move(x, 1));
      else if (k === "ArrowDown") act(softDrop);
      else if (e.repeat) return;
      else if (k === "ArrowUp" || k === "x" || k === "X") act((x) => rotate(x, 1));
      else if (k === "z" || k === "Z") act((x) => rotate(x, -1));
      else if (k === " " || k === "Spacebar") act(hardDrop);
      else if (k === "c" || k === "C" || k === "Shift") act(holdPiece);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [act, start, doPause, doResume]);

  /* ---------- 画面下のボタン ---------- */

  const pressRepeat = (key, fn) => (e) => {
    e.preventDefault();
    act(fn);
    const now = performance.now();
    heldRef.current = { ...heldRef.current, [key]: { at: now, last: now } };
  };
  const release = (key) => () => {
    const h = { ...heldRef.current };
    delete h[key];
    heldRef.current = h;
  };
  const tap = (fn) => (e) => {
    e.preventDefault();
    act(fn);
  };
  const repeatProps = (key, fn) => ({
    onPointerDown: pressRepeat(key, fn),
    onPointerUp: release(key),
    onPointerLeave: release(key),
    onPointerCancel: release(key),
    onContextMenu: (e) => e.preventDefault(),
  });

  /* ---------- 盤面のスワイプ ---------- */

  const onBoardDown = (e) => {
    const s = stateRef.current;
    if (!s || s.status !== "playing") return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
      // 取れなくても動く
    }
    swipeRef.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), axis: null, moved: false };
  };
  const onBoardMove = (e) => {
    const sw = swipeRef.current;
    if (!sw || sw.id !== e.pointerId) return;
    e.preventDefault();
    const c = cellRef.current;
    const dx = e.clientX - sw.x0;
    const dy = e.clientY - sw.y0;
    if (!sw.axis && Math.hypot(dx, dy) > 10) sw.axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    if (sw.axis === "x") {
      let steps = Math.trunc((e.clientX - sw.x) / c);
      while (steps !== 0) {
        const dir = Math.sign(steps);
        act((s) => move(s, dir));
        sw.x += dir * c;
        steps -= dir;
        sw.moved = true;
      }
    } else if (sw.axis === "y") {
      let steps = Math.trunc((e.clientY - sw.y) / c);
      while (steps > 0) {
        act(softDrop);
        sw.y += c;
        steps -= 1;
        sw.moved = true;
      }
    }
  };
  const onBoardUp = (e) => {
    const sw = swipeRef.current;
    if (!sw || sw.id !== e.pointerId) return;
    swipeRef.current = null;
    const dt = performance.now() - sw.t0;
    const dx = e.clientX - sw.x0;
    const dy = e.clientY - sw.y0;
    const dist = Math.hypot(dx, dy);
    if (dist < 10 && dt < 300) return act((s) => rotate(s, 1));
    if (sw.axis === "y" && dy > 0 && dy / Math.max(1, dt) > 0.9) return act(hardDrop);
    if (sw.axis === "y" && dy < -cellRef.current * 1.5) act(holdPiece);
  };

  const status = hud ? hud.status : "ready";
  const best = bestScore(records, GAME_ID);
  const next = hud ? hud.next.split("") : [];
  const miniSize = Math.max(8, Math.min(13, Math.round(cell * 0.5)));

  return (
    <div className="bk-root">
      <style>{`
        .bk-root { position: fixed; inset: 0; background: #F7F6F2; font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', 'PingFang SC', sans-serif; color: #2A2E27; display: flex; flex-direction: column; align-items: center; overflow: hidden; padding: calc(env(safe-area-inset-top, 0px) + 8px) 12px calc(env(safe-area-inset-bottom, 0px) + 10px); box-sizing: border-box; -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; touch-action: manipulation; }
        .bk-top { width: 100%; max-width: 520px; display: flex; align-items: center; justify-content: space-between; gap: 8px; height: 36px; }
        .bk-top-title { font-weight: 800; font-size: 16px; color: ${ACCENT}; }
        .bk-link { font-size: 13px; color: #6B7280; text-decoration: underline; text-underline-offset: 3px; background: none; border: none; padding: 4px 0; cursor: pointer; font-family: inherit; }
        .bk-pause { font: inherit; font-size: 13px; font-weight: 800; padding: 5px 12px; border-radius: 8px; border: 1.5px solid ${ACCENT}; background: #fff; color: ${ACCENT}; cursor: pointer; }
        .bk-pause:disabled { opacity: 0.4; cursor: default; }
        .bk-hud { width: 100%; max-width: 520px; display: grid; grid-template-columns: auto 1fr auto; gap: 8px; align-items: center; margin: 6px 0; }
        .bk-box { background: #fff; border: 1px solid #E5E7EB; border-radius: 8px; padding: 3px 6px; text-align: center; }
        .bk-box-label { font-size: 10px; color: #9AA093; font-weight: 800; letter-spacing: 1px; }
        .bk-mini { display: block; margin: 0 auto; }
        .bk-next { display: flex; gap: 2px; align-items: center; }
        .bk-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; text-align: center; }
        .bk-stat b { display: block; font-size: 17px; font-variant-numeric: tabular-nums; }
        .bk-stat span { font-size: 10.5px; color: #6B7280; }
        .bk-board { position: relative; border-radius: 6px; overflow: hidden; box-shadow: 0 2px 10px rgba(0,0,0,0.12); touch-action: none; flex: none; }
        .bk-board canvas { display: block; }
        .bk-overlay { position: absolute; inset: 0; background: rgba(20,24,34,0.82); color: #F9FAFB; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 14px; text-align: center; touch-action: manipulation; }
        .bk-overlay h2 { margin: 0; font-size: 22px; }
        .bk-overlay p { margin: 0; font-size: 12.5px; line-height: 1.7; color: #D1D5DB; }
        .bk-big { font-size: 34px; font-weight: 800; font-variant-numeric: tabular-nums; }
        .bk-nw { white-space: nowrap; }
        .bk-new { color: #FBBF24; font-weight: 800; }
        .bk-obtn { font: inherit; font-weight: 800; font-size: 15px; padding: 10px 22px; border-radius: 10px; border: 2px solid #fff; background: #fff; color: ${ACCENT}; cursor: pointer; min-width: 150px; }
        .bk-obtn.ghost { background: transparent; color: #fff; }
        .bk-help { font-size: 11.5px; color: #D1D5DB; line-height: 1.7; text-align: left; max-width: 260px; }
        .bk-pad { width: 100%; max-width: 460px; display: flex; align-items: center; justify-content: space-between; margin-top: 10px; padding: 0 6px; box-sizing: border-box; }
        .bk-dpad { display: grid; grid-template-columns: repeat(3, 46px); grid-template-rows: repeat(3, 46px); }
        .bk-key { font: inherit; border: none; background: #3A4150; color: #F3F4F6; font-size: 18px; cursor: pointer; display: flex; align-items: center; justify-content: center; touch-action: none; -webkit-tap-highlight-color: transparent; box-shadow: inset 0 -3px 0 rgba(0,0,0,0.35); padding: 0; }
        .bk-key:active { background: #1F2430; box-shadow: none; transform: translateY(1px); }
        .bk-key.up { grid-area: 1 / 2; border-radius: 8px 8px 0 0; }
        .bk-key.left { grid-area: 2 / 1; border-radius: 8px 0 0 8px; }
        .bk-key.right { grid-area: 2 / 3; border-radius: 0 8px 8px 0; }
        .bk-key.down { grid-area: 3 / 2; border-radius: 0 0 8px 8px; }
        .bk-hub { grid-area: 2 / 2; background: #3A4150; }
        .bk-hub::after { content: ""; display: block; width: 14px; height: 14px; margin: 16px; border-radius: 50%; background: #2B313D; }
        .bk-ab { position: relative; width: 150px; height: 128px; }
        .bk-round { position: absolute; font: inherit; width: 64px; height: 64px; border-radius: 50%; border: none; background: #B83A4B; color: #fff; font-size: 22px; font-weight: 800; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1; touch-action: none; -webkit-tap-highlight-color: transparent; box-shadow: inset 0 -4px 0 rgba(0,0,0,0.3), 0 2px 6px rgba(0,0,0,0.15); padding: 0; }
        .bk-round small { font-size: 10px; margin-top: 3px; font-weight: 700; }
        .bk-round:active { filter: brightness(0.85); box-shadow: none; transform: translateY(2px); }
        .bk-round.a { right: 0; top: 0; }
        .bk-round.b { left: 0; bottom: 0; }
        .bk-pad button:disabled { opacity: 0.4; }
        .bk-keyhint { font-size: 10px; color: #9AA093; text-align: center; margin-top: 4px; font-weight: 700; letter-spacing: 1px; }
      `}</style>

      <div className="bk-top">
        <button className="bk-link" onClick={onExit}>
          ← 游戏列表
        </button>
        <span className="bk-top-title">🧱 俄罗斯方块</span>
        <button className="bk-pause" onClick={doPause} disabled={status !== "playing"} data-testid="bk-pause">
          ⏸ 暂停
        </button>
      </div>

      <div className="bk-hud">
        <div className="bk-box">
          <div className="bk-box-label">暂存</div>
          <MiniPiece kind={hud && hud.hold} size={miniSize} dim={hud && !hud.canHold} />
        </div>
        <div className="bk-stats">
          <div className="bk-stat">
            <b data-testid="bk-score">{hud ? hud.score : 0}</b>
            <span>得分</span>
          </div>
          <div className="bk-stat">
            <b>{hud ? hud.level : 1}</b>
            <span>等级</span>
          </div>
          <div className="bk-stat">
            <b>{hud ? hud.lines : 0}</b>
            <span>消除行</span>
          </div>
        </div>
        <div className="bk-box">
          <div className="bk-box-label">下一个</div>
          <div className="bk-next">
            <MiniPiece kind={next[0]} size={miniSize} />
          </div>
          <div className="bk-next" style={{ opacity: 0.6 }}>
            <MiniPiece kind={next[1]} size={Math.max(6, miniSize - 3)} />
            <MiniPiece kind={next[2]} size={Math.max(6, miniSize - 3)} />
          </div>
        </div>
      </div>

      <div
        className="bk-board"
        style={{ width: cell * COLS, height: cell * ROWS }}
        onPointerDown={onBoardDown}
        onPointerMove={onBoardMove}
        onPointerUp={onBoardUp}
        onPointerCancel={() => (swipeRef.current = null)}
        data-testid="bk-board"
      >
        <canvas ref={canvasRef} style={{ width: cell * COLS, height: cell * ROWS, background: "#1B2130" }} />
        {status === "ready" && (
          <div className="bk-overlay">
            <h2>🧱 俄罗斯方块</h2>
            <p>最高分 {best}</p>
            <button className="bk-obtn" onClick={start} data-testid="bk-start">
              ▶ 开始游戏
            </button>
            <div className="bk-help">
              <b>触屏</b>：左边十字键 ◀ ▶ 移动、▼ 下移、▲ 直接落下，右边 A 旋转、B 暂存；也可以在棋盘上滑动——左右滑＝移动，向下慢滑＝下移，向下快划＝直接落下，向上划＝暂存，轻点＝旋转
              <br />
              <b>键盘</b>：← → 移动，↓ 下移，↑ / X 旋转（Z 反向），空格 直接落下，C 暂存，P 暂停
            </div>
          </div>
        )}
        {status === "paused" && (
          <div className="bk-overlay">
            <h2>⏸ 已暂停</h2>
            <p>得分 {hud.score}　等级 {hud.level}　消除 {hud.lines} 行</p>
            <button className="bk-obtn" onClick={doResume} data-testid="bk-resume">
              ▶ 继续
            </button>
            <button className="bk-obtn ghost" onClick={start}>
              ↻ 重新开始
            </button>
            <button className="bk-obtn ghost" onClick={onExit}>
              退出（本局不记录）
            </button>
          </div>
        )}
        {status === "over" && (
          <div className="bk-overlay" data-testid="bk-over">
            <h2>游戏结束</h2>
            <div className="bk-big">{hud.score}</div>
            {lastResult && lastResult.newBest && <div className="bk-new">🎉 新纪录！</div>}
            <p>
              <span className="bk-nw">等级 {hud.level}</span>　<span className="bk-nw">消除 {hud.lines} 行</span>{"　"}
              <span className="bk-nw">用时 {lastResult ? formatDuration(lastResult.ms) : "-"}</span>
              <br />
              <span className="bk-nw">最高分 {best}</span>
              {lastResult && lastResult.rank ? <span className="bk-nw">　本局排第 {lastResult.rank} 名</span> : null}
            </p>
            <button className="bk-obtn" onClick={start} data-testid="bk-retry">
              ↻ 再来一局
            </button>
            <button className="bk-obtn ghost" onClick={onExit}>
              返回游戏列表
            </button>
          </div>
        )}
      </div>

      {/* ゲーム機の配置：左に十字キー、右に A・B */}
      <div className="bk-pad" aria-label="操作按钮">
        <div>
          <div className="bk-dpad">
            <button className="bk-key up" onPointerDown={tap(hardDrop)} onContextMenu={(e) => e.preventDefault()} disabled={status !== "playing"} aria-label="直接落下" data-testid="bk-drop">
              ▲
            </button>
            <button className="bk-key left" {...repeatProps("left", (x) => move(x, -1))} disabled={status !== "playing"} aria-label="左移" data-testid="bk-left">
              ◀
            </button>
            <span className="bk-hub" aria-hidden="true" />
            <button className="bk-key right" {...repeatProps("right", (x) => move(x, 1))} disabled={status !== "playing"} aria-label="右移" data-testid="bk-right">
              ▶
            </button>
            <button className="bk-key down" {...repeatProps("down", softDrop)} disabled={status !== "playing"} aria-label="下移" data-testid="bk-down">
              ▼
            </button>
          </div>
          <div className="bk-keyhint">▲ 落下　▼ 下移</div>
        </div>
        <div>
          <div className="bk-ab">
            <button className="bk-round b" onPointerDown={tap(holdPiece)} onContextMenu={(e) => e.preventDefault()} disabled={status !== "playing" || !hud.canHold} data-testid="bk-hold">
              B<small>暂存</small>
            </button>
            <button className="bk-round a" onPointerDown={tap((x) => rotate(x, 1))} onContextMenu={(e) => e.preventDefault()} disabled={status !== "playing"} data-testid="bk-rotate">
              A<small>旋转</small>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
