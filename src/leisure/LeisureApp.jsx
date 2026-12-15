/* ============================================================
   休闲（トップの 1 枚のカード。v1.85.0〜、ZY と Guest）

   画面（中国語）：
   - 游戏列表：games.js のゲームをカードで並べる（最高分・玩过的局数）。いまは俄罗斯方块だけ
   - ゲームごとの記録：最高分 TOP 10・最近 20 局
   - 记录备份：書き出し・読み込み（読み込みは今の記録と合わせる）。GitHub 同期の対象（leisureGamesV1）
   見た目は CapCut 学習（capcut/CapcutApp.jsx）にそろえてある。記録は records.js。
   ゲームを足すときは games.js に 1 行足して、下の GAME_VIEWS に画面をつなぐ。
   ============================================================ */

import React, { lazy, Suspense, useRef, useState } from "react";
import { getLearner } from "../learner";
import { GAMES, findGame } from "./games";
import { loadState, saveState, bestScore, buildBackup, parseBackup, mergeStates, backupFileName, formatDate, formatDuration } from "./records";

const GAME_VIEWS = {
  blocks: lazy(() => import("./BlocksGame.jsx")),
};

const ACCENT = "#2F5D8A";

function Loading() {
  return <div style={{ padding: 40, textAlign: "center", color: "#6B7280", fontSize: 14 }}>加载中…</div>;
}

function BackupPanel({ state, setAndSave }) {
  const [msg, setMsg] = useState("");
  const fileRef = useRef(null);
  const exportIt = () => {
    try {
      const blob = new Blob([JSON.stringify(buildBackup(state, getLearner()), null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = backupFileName();
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMsg("已导出备份文件。");
    } catch (e) {
      setMsg("导出失败。");
    }
  };
  const importIt = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    f.text().then((text) => {
      const r = parseBackup(text);
      if (!r.ok) return setMsg(r.message);
      setAndSave(mergeStates(state, r.state));
      setMsg("已读取备份（和现在的记录合并，不会删除）。");
    });
    e.target.value = "";
  };
  return (
    <div className="lz-backup">
      <b>💾 游戏记录备份</b>
      <div className="lz-backup-row">
        <button className="lz-mini" onClick={exportIt}>
          导出
        </button>
        <button className="lz-mini" onClick={() => fileRef.current && fileRef.current.click()}>
          读取
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={importIt} />
      </div>
      {msg && <div className="lz-backup-msg">{msg}</div>}
      <div className="lz-backup-msg">记录（最高分・最近的成绩）按学习者分开保存在这台设备上；开启 GitHub 同期时也会一起同步。</div>
    </div>
  );
}

function ResultTable({ rows, numbered }) {
  if (!rows.length) return <div className="lz-empty">还没有记录</div>;
  return (
    <table className="lz-table">
      <thead>
        <tr>
          {numbered && <th>#</th>}
          <th>得分</th>
          <th>等级</th>
          <th>行</th>
          <th>用时</th>
          <th>日期</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={`${r.at}-${r.score}`}>
            {numbered && <td>{i + 1}</td>}
            <td className="lz-num">{r.score}</td>
            <td>{r.level}</td>
            <td>{r.lines}</td>
            <td>{formatDuration(r.ms)}</td>
            <td>{formatDate(r.at)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function LeisureApp({ onExitApp }) {
  const [state, setState] = useState(() => loadState());
  const [playing, setPlaying] = useState(null);
  const [recordsOf, setRecordsOf] = useState(null);

  const setAndSave = (next) => {
    setState(next);
    try {
      saveState(next);
    } catch (e) {
      // 保存できなくても画面は動かす
    }
  };

  if (playing && GAME_VIEWS[playing]) {
    const View = GAME_VIEWS[playing];
    return (
      <Suspense fallback={<Loading />}>
        <View
          onExit={() => {
            setPlaying(null);
            setState(loadState());
          }}
        />
      </Suspense>
    );
  }

  const rec = recordsOf ? findGame(recordsOf) : null;
  let content;
  if (rec) {
    const g = state.games[rec.id] || { top: [], recent: [] };
    content = (
      <>
        <button className="lz-back" onClick={() => setRecordsOf(null)}>
          ← 游戏列表
        </button>
        <h1 className="lz-title">
          {rec.icon} {rec.title}・记录
        </h1>
        <h2 className="lz-h2">🏆 最高分 TOP {g.top.length || 10}</h2>
        <ResultTable rows={g.top} numbered />
        <h2 className="lz-h2">🕒 最近的成绩</h2>
        <ResultTable rows={g.recent} />
        <button className="lz-btn" onClick={() => setPlaying(rec.id)}>
          ▶ 开始游戏
        </button>
      </>
    );
  } else {
    content = (
      <>
        <button className="lz-back" onClick={onExitApp}>
          他のアプリへ
        </button>
        <div className="lz-head">
          <div className="lz-eyebrow">LEISURE</div>
          <h1 className="lz-title">🎮 休闲</h1>
          <div className="lz-under" />
          <p className="lz-sub">学习累了就来放松一下。不需要网络，也可以离线玩。</p>
        </div>
        {GAMES.map((g) => {
          const data = state.games[g.id];
          const plays = data ? data.recent.length : 0;
          return (
            <div key={g.id} className="lz-card" style={{ "--c": g.color }} data-testid={`game-${g.id}`}>
              <div className="lz-card-top">
                <span className="lz-card-title">
                  {g.icon} {g.title}
                </span>
                <span className="lz-card-best">最高分 {bestScore(state, g.id)}</span>
              </div>
              <div className="lz-card-lead">{g.lead}</div>
              <div className="lz-card-row">
                <button className="lz-play" onClick={() => setPlaying(g.id)} data-testid={`play-${g.id}`}>
                  ▶ 开始
                </button>
                <button className="lz-rec" onClick={() => setRecordsOf(g.id)}>
                  记录{plays ? `（最近 ${plays} 局）` : ""}
                </button>
              </div>
            </div>
          );
        })}
        <p className="lz-sub">更多游戏以后会陆续加入。</p>
        <BackupPanel state={state} setAndSave={setAndSave} />
      </>
    );
  }

  return (
    <div className="lz-root">
      <style>{`
        .lz-root { min-height: 100vh; background: #F7F6F2; font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', 'PingFang SC', sans-serif; color: #2A2E27; padding: 24px 14px 70px; }
        .lz-inner { max-width: 760px; margin: 0 auto; }
        .lz-back { font-size: 13px; color: #6B7280; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; background: none; border: none; padding: 0; font-family: inherit; }
        .lz-head { text-align: center; margin: 12px 0 16px; }
        .lz-eyebrow { font-size: 11px; letter-spacing: 2px; color: #9AA093; font-weight: 700; margin-top: 10px; }
        .lz-title { font-family: 'Shippori Mincho', serif; font-size: 24px; margin: 8px 0 4px; }
        .lz-head .lz-title { font-size: 28px; }
        .lz-under { width: 40px; height: 3px; background: ${ACCENT}; margin: 0 auto; }
        .lz-sub { font-size: 12.5px; color: #6B7280; line-height: 1.7; margin: 8px 0 12px; }
        .lz-head .lz-sub { max-width: 560px; margin: 12px auto 0; }
        .lz-h2 { font-size: 16px; margin: 18px 0 8px; color: ${ACCENT}; }
        .lz-card { border: 2px solid var(--c); border-radius: 12px; padding: 12px 14px; background: #fff; margin-bottom: 10px; }
        .lz-card-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
        .lz-card-title { font-size: 17px; font-weight: 800; color: var(--c); }
        .lz-card-best { font-size: 12.5px; font-weight: 800; color: #4B5563; white-space: nowrap; }
        .lz-card-lead { font-size: 12.5px; color: #6B7280; margin-top: 4px; line-height: 1.7; }
        .lz-card-row { display: flex; gap: 8px; margin-top: 10px; }
        .lz-play { flex: 2; font: inherit; font-weight: 800; font-size: 15px; padding: 10px; border-radius: 10px; border: 2px solid var(--c); background: var(--c); color: #fff; cursor: pointer; }
        .lz-rec { flex: 1; font: inherit; font-weight: 700; font-size: 13px; padding: 10px; border-radius: 10px; border: 2px solid var(--c); background: #fff; color: var(--c); cursor: pointer; }
        .lz-btn { display: block; width: 100%; margin-top: 16px; padding: 12px; border-radius: 10px; border: 2px solid ${ACCENT}; background: ${ACCENT}; color: #fff; font-weight: 800; cursor: pointer; font-size: 15px; font-family: inherit; }
        .lz-table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 10px; overflow: hidden; font-size: 12.5px; }
        .lz-table th, .lz-table td { padding: 7px 6px; text-align: center; border-bottom: 1px solid #F3F4F6; white-space: nowrap; }
        .lz-table th { background: #EEF2F7; color: #4B5563; font-size: 11.5px; }
        .lz-num { font-weight: 800; font-variant-numeric: tabular-nums; }
        .lz-empty { font-size: 12.5px; color: #9CA3AF; background: #fff; border: 1px dashed #D1D5DB; border-radius: 8px; padding: 10px; text-align: center; }
        .lz-backup { background: #fff; border: 1px solid #E5E7EB; border-radius: 12px; padding: 12px 14px; margin-top: 18px; font-size: 13px; }
        .lz-backup-row { display: flex; gap: 8px; margin-top: 8px; }
        .lz-mini { flex: 1; padding: 8px; border-radius: 8px; border: 1.5px solid #6B7280; background: #fff; font-weight: 700; cursor: pointer; font-family: inherit; }
        .lz-backup-msg { font-size: 11.5px; color: #6B7280; margin-top: 6px; }
      `}</style>
      <div className="lz-inner">{content}</div>
    </div>
  );
}
