import React, { useMemo } from "react";
import { learnerKey, getLearner } from "./learner";
import { buildWeakness, MIN_COUNT } from "./eikenWeakness";

/* ============================================================
   英検の弱点チェック（v1.59.0〜）：その級の記録を分野ごとに集め、弱い分野と練習の入口を出す
   ============================================================ */

function read(key, learner) {
  try {
    return JSON.parse(window.localStorage.getItem(learnerKey(key, learner)) || "null");
  } catch (e) {
    return null;
  }
}

export default function EikenWeakness({ level, availableModes, onGo, onExit }) {
  const learner = getLearner();
  const w = useMemo(
    () =>
      buildWeakness({
        level: level.level,
        progress: read("eikenProgressV1", learner),
        testResults: read("eikenTestResultsV1", learner),
        pastPaper: read("eikenPastPaperV1", learner),
        writing: read("eikenWritingV1", learner),
        interview: read("eikenInterviewV1", learner),
      }),
    [level.level, learner]
  );
  const can = (mode) => availableModes.includes(mode);

  return (
    <div className="wk" style={{ "--c": level.color }}>
      <style>{CSS}</style>
      <button className="eiken-back-link" style={{ marginBottom: 10 }} onClick={onExit}>← モード選択にもどる</button>
      <div className="wk-title">📊 {level.levelLabel} 弱点チェック</div>
      <div className="wk-note">
        分野別練習（最近の 50 問）・模擬テストと過去問（最近の 5 回）・ライティングと面接（最新の自己採点）を分野ごとにまとめました。
      </div>
      {!w.hasData ? (
        <div className="wk-empty">まだ記録がありません。分野別練習や模擬テストを解くと、ここに分野ごとの正答率が出ます。</div>
      ) : (
        <>
          {w.weakest.length > 0 && (
            <div className="wk-alert">
              <div className="wk-alert-title">いちばん伸ばしたい分野</div>
              {w.weakest.map((id) => {
                const a = w.areas.find((x) => x.id === id);
                return (
                  <div key={id} className="wk-alert-row">
                    <span>{a.icon} {a.label}　<b>{a.pct}%</b></span>
                    {can(a.mode) && <button className="wk-go" onClick={() => onGo(a.mode)}>練習する →</button>}
                  </div>
                );
              })}
            </div>
          )}
          <div className="wk-list">
            {w.areas.map((a) => (
              <div key={a.id} className={`wk-area ${w.weakest.includes(a.id) ? "weak" : ""}`}>
                <div className="wk-area-top">
                  <span className="wk-area-label">{a.icon} {a.label}</span>
                  <span className="wk-area-pct">
                    {a.pct == null ? "—" : `${a.pct}%`}
                    <small>{a.total ? (a.kind === "self" ? `自己採点 ${a.correct}/${a.total}点` : `${a.correct}/${a.total}問`) : "記録なし"}</small>
                  </span>
                </div>
                <div className="wk-bar"><i style={{ width: `${a.pct || 0}%` }} /></div>
                <div className="wk-src">
                  {Object.entries(a.sources).map(([k, v]) => (
                    <span key={k}>{k} {Math.round((v.correct / v.total) * 100)}%</span>
                  ))}
                  {a.kind === "choice" && a.total > 0 && !a.enough && <span className="wk-few">あと {MIN_COUNT - a.total}問で判定</span>}
                  {can(a.mode) && <button className="wk-mini" onClick={() => onGo(a.mode)}>練習</button>}
                </div>
              </div>
            ))}
          </div>
          <div className="wk-note small">
            目安：70% 以上なら合格圏に近い分野です。ライティングと面接は自己採点の割合です。
          </div>
        </>
      )}
    </div>
  );
}

const CSS = `
.wk-title { font-size: 18px; font-weight: 800; margin: 4px 0 8px; }
.wk-note { font-size: 13px; color: #4B5563; line-height: 1.7; margin-bottom: 10px; }
.wk-note.small { font-size: 12px; color: #6B7280; margin-top: 10px; }
.wk-empty { background: #fff; border: 1px dashed #C9CDC3; border-radius: 10px; padding: 14px; font-size: 13.5px; color: #6B7280; }
.wk-alert { background: #FEF3C7; border: 1.5px solid #E8C96A; border-radius: 12px; padding: 10px 12px; margin-bottom: 12px; }
.wk-alert-title { font-size: 12.5px; font-weight: 800; color: #92400E; margin-bottom: 4px; }
.wk-alert-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 15px; padding: 3px 0; }
.wk-go { min-height: 40px; border: none; border-radius: 10px; background: var(--c); color: #fff; font-weight: 800; padding: 0 14px; cursor: pointer; font-family: inherit; }
.wk-list { display: flex; flex-direction: column; gap: 8px; }
.wk-area { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 10px 12px; }
.wk-area.weak { border: 2px solid #D97706; }
.wk-area-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.wk-area-label { font-weight: 800; font-size: 15px; }
.wk-area-pct { font-size: 18px; font-weight: 800; color: var(--c); font-variant-numeric: tabular-nums; }
.wk-area-pct small { font-size: 11.5px; color: #9AA093; margin-left: 6px; font-weight: 700; }
.wk-bar { height: 8px; background: #EEECE6; border-radius: 4px; overflow: hidden; margin: 6px 0; }
.wk-bar i { display: block; height: 100%; background: var(--c); }
.wk-area.weak .wk-bar i { background: #D97706; }
.wk-src { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; font-size: 12px; color: #6B7280; }
.wk-few { color: #92400E; }
.wk-mini { margin-left: auto; min-height: 34px; border: 1.5px solid var(--c); color: var(--c); background: #fff; border-radius: 8px; padding: 2px 12px; font-weight: 800; font-size: 12.5px; cursor: pointer; font-family: inherit; }
`;
