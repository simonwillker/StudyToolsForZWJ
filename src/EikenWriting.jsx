import React, { useEffect, useMemo, useState } from "react";
import { getLearner } from "./learner";
import { recordStudyRun, writingRun } from "./studyLog";
import { CRITERIA, WORD_RANGE, countWords, wordStatus, autoChecks, totalScore, loadStore, attemptsOf, saveAttempt, summary } from "./eikenWriting";

/* ============================================================
   英検のライティング練習（v1.57.0〜）。問題はオリジナル（src/data/eikenWriting/<級>.json）
   ============================================================ */

const LOADERS = {
  pre2: () => import("./data/eikenWriting/pre2.json"),
};
export const WRITING_LEVELS = Object.keys(LOADERS);

const KIND_LABEL = { email: "Eメール", opinion: "意見論述" };

function fmtDate(iso) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function Guide({ guide }) {
  return (
    <details className="ew-guide">
      <summary>📐 {guide.title} の書き方</summary>
      <ol>{guide.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
    </details>
  );
}

function WriteScreen({ data, prompt, level, onBack }) {
  const learner = getLearner();
  const draftKey = `studyToolsWritingDraftV1::${learner}::${prompt.id}`;
  const [text, setText] = useState(() => {
    try {
      return window.localStorage.getItem(draftKey) || "";
    } catch (e) {
      return "";
    }
  });
  const [stage, setStage] = useState("write"); // write | check | done
  const [scores, setScores] = useState({});
  const [startedAt] = useState(() => Date.now());
  const [elapsed, setElapsed] = useState(0);
  const prev = attemptsOf(loadStore(learner), prompt.id);
  useEffect(() => {
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  useEffect(() => {
    try {
      if (text) window.localStorage.setItem(draftKey, text);
      else window.localStorage.removeItem(draftKey);
    } catch (e) {
      // 下書きが残せなくても書ける
    }
  }, [text, draftKey]);

  const n = countWords(text);
  const st = wordStatus(prompt.kind, n);
  const [lo, hi] = WORD_RANGE[prompt.kind];
  const checks = useMemo(() => autoChecks(prompt.kind, text), [prompt.kind, text]);
  const allScored = CRITERIA.every((c) => scores[c.id] != null);

  const save = () => {
    const attempt = saveAttempt(level.level, prompt.id, prompt.kind, text, scores, learner);
    // 勉強履歴にも 1 回として残す（v1.93 までは書いていなかった。v1.94.0〜）
    if (attempt) {
      const r = writingRun(prompt.id, attempt);
      recordStudyRun(r.app, r.label, r.items, r.opts);
    }
    try {
      window.localStorage.removeItem(draftKey);
    } catch (e) {
      // 無視
    }
    setStage("done");
  };

  return (
    <div>
      <button className="eiken-back-link" style={{ marginBottom: 10 }} onClick={onBack}>← 問題の一覧にもどる</button>
      <div className="ew-kind">{KIND_LABEL[prompt.kind]}問題　<small>{lo}〜{hi}語</small></div>
      <Guide guide={data.guide[prompt.kind]} />
      <div className="ew-prompt">
        {prompt.kind === "email" ? (
          <>
            <div className="ew-prompt-label">友だちからのEメール</div>
            <div className="ew-prompt-text">{prompt.topic}</div>
            <div className="ew-prompt-task">下線部：<b>{prompt.underline}</b> について、具体的な質問を 2 つ入れて返信を書く</div>
          </>
        ) : (
          <>
            <div className="ew-prompt-label">QUESTION</div>
            <div className="ew-prompt-text q">{prompt.topic}</div>
            <div className="ew-prompt-task">あなたの意見と、その理由を 2 つ書く</div>
          </>
        )}
      </div>

      {stage === "write" && (
        <>
          <textarea
            className="ew-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={prompt.kind === "email" ? "Hi, ～! Thanks for your e-mail. …" : "I think ～. First, ～. Second, ～. For these reasons, ～."}
            autoCapitalize="sentences"
            spellCheck={false}
          />
          <div className="ew-counter">
            <span className={`ew-words ${st}`}>{n}語</span>
            <span>（目安 {lo}〜{hi}語）</span>
            <span className="ew-time">⏱ {Math.floor(elapsed / 60)}分{String(elapsed % 60).padStart(2, "0")}秒</span>
          </div>
          <button className="ew-btn" disabled={n === 0} onClick={() => setStage("check")}>書き終えた → 見直し</button>
        </>
      )}

      {stage !== "write" && (
        <>
          <div className="ew-box">
            <div className="ew-box-title">あなたの答え（{n}語）</div>
            <div className="ew-answer">{text}</div>
            {stage === "check" && <button className="ew-link" onClick={() => setStage("write")}>✎ 書き直す</button>}
          </div>
          <div className="ew-box">
            <div className="ew-box-title">自動チェック（目安）</div>
            {checks.map((c) => (
              <div key={c.id} className={`ew-check ${c.ok ? "ok" : "ng"}`}>
                {c.ok ? "✅" : "⚠️"} {c.label}
                {!c.ok && c.hint && <div className="ew-check-hint">{c.hint}</div>}
              </div>
            ))}
          </div>
          <div className="ew-box">
            <div className="ew-box-title">解答例と見比べる</div>
            <div className="ew-model">{prompt.model}</div>
            <div className="ew-model-ja">{prompt.modelJa}</div>
            <div className="ew-model-words">（解答例は {countWords(prompt.model)}語）</div>
            <ul className="ew-points">{prompt.points.map((p, i) => <li key={i}>{p}</li>)}</ul>
          </div>
          {stage === "check" && (
            <div className="ew-box">
              <div className="ew-box-title">自己採点（英検と同じ 4 観点 × 4 点）</div>
              {CRITERIA.map((c) => (
                <div key={c.id} className="ew-crit">
                  <div className="ew-crit-label">{c.label}<small>{c.hint}</small></div>
                  <div className="ew-crit-btns">
                    {[0, 1, 2, 3, 4].map((v) => (
                      <button key={v} className={`ew-score ${scores[c.id] === v ? "on" : ""}`} onClick={() => setScores({ ...scores, [c.id]: v })}>{v}</button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="ew-total">合計 {totalScore(scores)} / 16 点</div>
              <button className="ew-btn" disabled={!allScored} onClick={save}>記録する</button>
            </div>
          )}
          {stage === "done" && (
            <div className="ew-box done">
              記録しました（{totalScore(scores)} / 16 点）。
              <button className="ew-btn" onClick={onBack}>問題の一覧へ</button>
            </div>
          )}
          {prev.length > 0 && (
            <div className="ew-hist">
              前回までの記録：{prev.slice(0, 5).map((a) => `${fmtDate(a.at)} ${a.total}点`).join("　")}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function EikenWriting({ level, onExit }) {
  const learner = getLearner();
  const [data, setData] = useState(null);
  const [err, setErr] = useState(false);
  const [tab, setTab] = useState("email");
  const [current, setCurrent] = useState(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const ld = LOADERS[level.level];
    if (!ld) return setErr(true);
    ld().then((m) => setData(m.default || m)).catch(() => setErr(true));
  }, [level.level]);
  const store = useMemo(() => loadStore(learner), [learner, nonce, current]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = useMemo(() => (data ? summary(store, data.prompts) : null), [store, data]);

  return (
    <div className="ew" style={{ "--c": level.color }}>
      <style>{CSS}</style>
      {err && <div className="ew-help">ライティングの問題を読み込めませんでした。通信を確認してもう一度開いてください。</div>}
      {!err && !data && <div className="ew-help">読み込んでいます…</div>}
      {data && current && (
        <WriteScreen key={current.id} data={data} prompt={current} level={level} onBack={() => { setCurrent(null); setNonce((n) => n + 1); }} />
      )}
      {data && !current && (
        <div>
          <button className="eiken-back-link" style={{ marginBottom: 10 }} onClick={onExit}>← モード選択にもどる</button>
          <div className="ew-title">✍️ {level.levelLabel} ライティング練習</div>
          <div className="ew-help">
            Eメール（{WORD_RANGE.email[0]}〜{WORD_RANGE.email[1]}語）と意見論述（{WORD_RANGE.opinion[0]}〜{WORD_RANGE.opinion[1]}語）のオリジナル問題です。書いたら自動チェックと解答例で見直し、英検と同じ 4 観点で自己採点します。
          </div>
          {sum && (
            <div className="ew-sum">
              <div>Eメール {sum.email.done}/{sum.email.total}題{sum.email.avg != null ? `・平均 ${sum.email.avg}点` : ""}</div>
              <div>意見論述 {sum.opinion.done}/{sum.opinion.total}題{sum.opinion.avg != null ? `・平均 ${sum.opinion.avg}点` : ""}</div>
              {CRITERIA.some((c) => sum.byCriterion[c.id] != null) && (
                <div className="ew-sum-crit">
                  {CRITERIA.map((c) => <span key={c.id}>{c.label} {sum.byCriterion[c.id] ?? "—"}</span>)}
                </div>
              )}
            </div>
          )}
          <div className="ew-tabs">
            {[["email", "✉️ Eメール"], ["opinion", "💭 意見論述"], ["phrases", "📚 表現集"]].map(([id, label]) => (
              <button key={id} className={`ew-tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>{label}</button>
            ))}
          </div>
          {tab === "phrases" ? (
            <div className="ew-phrases">
              {data.phrases.map((p, i) => (
                <div key={i} className="ew-phrase">
                  <div className="ew-phrase-en">{p.en}</div>
                  <div className="ew-phrase-ja">{p.ja}<small>{p.use}</small></div>
                </div>
              ))}
            </div>
          ) : (
            <>
              <Guide guide={data.guide[tab]} />
              <div className="ew-list">
                {data.prompts.filter((p) => p.kind === tab).map((p, i) => {
                  const a = attemptsOf(store, p.id);
                  return (
                    <button key={p.id} className={`ew-item ${a.length ? "done" : ""}`} onClick={() => setCurrent(p)}>
                      <span className="ew-item-no">{i + 1}</span>
                      <span className="ew-item-text">{p.kind === "email" ? p.underline : p.topic}</span>
                      <span className="ew-item-score">{a.length ? `${a[0].total}点` : "未"}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

const CSS = `
.ew-title { font-size: 18px; font-weight: 800; margin: 4px 0 8px; }
.ew-help { font-size: 13px; color: #4B5563; line-height: 1.7; margin-bottom: 10px; }
.ew-sum { background: #fff; border: 1.5px solid var(--c); border-radius: 10px; padding: 10px 12px; font-size: 13.5px; font-weight: 700; margin-bottom: 10px; display: flex; flex-wrap: wrap; gap: 4px 16px; }
.ew-sum-crit { flex-basis: 100%; display: flex; flex-wrap: wrap; gap: 10px; font-size: 12px; color: #6B7280; font-weight: 700; }
.ew-tabs { display: flex; gap: 6px; margin-bottom: 10px; }
.ew-tab { flex: 1; min-height: 44px; border: 1.5px solid #D8DCD3; background: #fff; border-radius: 10px; font-weight: 800; font-size: 13.5px; cursor: pointer; font-family: inherit; color: #4B5563; }
.ew-tab.on { background: var(--c); border-color: var(--c); color: #fff; }
.ew-guide { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 8px 12px; margin-bottom: 10px; font-size: 13px; }
.ew-guide summary { cursor: pointer; font-weight: 800; color: var(--c); }
.ew-guide ol { margin: 6px 0 0; padding-left: 20px; list-style: decimal; line-height: 1.7; }
.ew-list { display: flex; flex-direction: column; gap: 6px; }
.ew-item { display: flex; align-items: center; gap: 10px; text-align: left; background: #fff; border: 1.5px solid #E4E2DA; border-radius: 10px; padding: 10px 12px; min-height: 44px; cursor: pointer; font-family: inherit; }
.ew-item.done { border-color: var(--c); }
.ew-item-no { width: 22px; font-weight: 800; color: #9AA093; }
.ew-item-text { flex: 1; font-size: 14px; color: #2B2E28; }
.ew-item-score { font-size: 12.5px; font-weight: 800; color: var(--c); white-space: nowrap; }
.ew-item:not(.done) .ew-item-score { color: #9AA093; }
.ew-kind { font-size: 17px; font-weight: 800; color: var(--c); margin-bottom: 8px; }
.ew-kind small { color: #6B7280; font-size: 12px; }
.ew-prompt { background: #fff; border: 2px solid var(--c); border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; }
.ew-prompt-label { font-size: 11px; font-weight: 800; letter-spacing: 1px; color: #9AA093; }
.ew-prompt-text { font-size: 15px; line-height: 1.7; margin: 4px 0 8px; }
.ew-prompt-text.q { font-weight: 800; }
.ew-prompt-task { font-size: 12.5px; color: #4B5563; }
.ew-input { display: block; width: 100%; box-sizing: border-box; padding: 10px 12px; font-size: 16px; line-height: 1.7; border: 1.5px solid #D8DCD3; border-radius: 10px; font-family: inherit; resize: vertical; }
.ew-counter { display: flex; gap: 8px; align-items: baseline; font-size: 13px; color: #6B7280; margin: 6px 0 10px; }
.ew-words { font-size: 18px; font-weight: 800; }
.ew-words.ok { color: #166534; }
.ew-words.under { color: #92400E; }
.ew-words.over { color: #B42318; }
.ew-time { margin-left: auto; font-variant-numeric: tabular-nums; }
.ew-btn { display: block; width: 100%; min-height: 48px; border: none; border-radius: 12px; background: var(--c); color: #fff; font-size: 16px; font-weight: 800; cursor: pointer; font-family: inherit; margin-top: 8px; }
.ew-btn:disabled { opacity: 0.45; cursor: default; }
.ew-link { background: none; border: none; color: var(--c); text-decoration: underline; cursor: pointer; font-size: 13px; padding: 6px 0 0; font-family: inherit; }
.ew-box { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 10px 12px; margin-bottom: 10px; }
.ew-box.done { font-weight: 800; color: #166534; }
.ew-box-title { font-size: 13px; font-weight: 800; color: #555F52; margin-bottom: 6px; }
.ew-answer, .ew-model { white-space: pre-wrap; font-size: 15px; line-height: 1.7; }
.ew-model { background: #F7F6F2; border-radius: 8px; padding: 8px 10px; }
.ew-model-ja { font-size: 12.5px; color: #6B7280; line-height: 1.7; margin-top: 6px; }
.ew-model-words { font-size: 11.5px; color: #9AA093; margin-top: 2px; }
.ew-points { margin: 8px 0 0; padding-left: 18px; font-size: 13px; line-height: 1.7; list-style: disc; }
.ew-check { font-size: 13.5px; padding: 3px 0; }
.ew-check.ng { color: #92400E; }
.ew-check-hint { font-size: 12px; color: #6B7280; padding-left: 24px; }
.ew-crit { padding: 6px 0; border-top: 1px dashed #EEECE6; }
.ew-crit-label { font-weight: 800; font-size: 14px; }
.ew-crit-label small { display: block; font-weight: 400; font-size: 11.5px; color: #6B7280; }
.ew-crit-btns { display: flex; gap: 6px; margin-top: 4px; }
.ew-score { width: 44px; height: 40px; border-radius: 10px; border: 1.5px solid #C9CDC3; background: #fff; font-weight: 800; font-size: 15px; cursor: pointer; font-family: inherit; }
.ew-score.on { background: var(--c); border-color: var(--c); color: #fff; }
.ew-total { font-size: 16px; font-weight: 800; margin-top: 8px; color: var(--c); }
.ew-hist { font-size: 12px; color: #6B7280; margin-top: 6px; }
.ew-phrases { display: flex; flex-direction: column; gap: 6px; }
.ew-phrase { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 8px 12px; }
.ew-phrase-en { font-weight: 800; font-size: 15px; }
.ew-phrase-ja { font-size: 13px; color: #4B5563; }
.ew-phrase-ja small { margin-left: 8px; color: #9AA093; }
`;
