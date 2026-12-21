import React, { useEffect, useMemo, useRef, useState } from "react";
import { getLearner } from "./learner";
import { recordStudyRun, newStudySession } from "./studyLog";
import {
  MODES, splitSentence, buildQuestions, recordMistake, dueQuestions, loadMistakes, initialMarks, kanjiRunItems,
  loadResults, saveResult, unitSummary, todayKey,
} from "./kanjiStudy";
import { dueMistakeIds } from "./claudeCert/studyCore";

/* ============================================================
   小学漢字テスト（v1.61.0〜）
   学校の漢字プリントと同じ形式（縦書き・―線・たて長の答えの枠）で、書き取りと読みを練習する。
   書き取りは指・ペンで手書き（または入力）し、答え合わせで自分で ○×。読みは入力して自動で採点。
   ============================================================ */

const GRADES = [1, 2, 3, 4, 5, 6];
const LOADERS = {
  6: () => import("./data/kanji/g6.json"),
};
const FONT = "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif";
const CIRCLED = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳";
const num = (i) => CIRCLED[i] || `(${i + 1})`;

/** 手書きの枠（指・Apple Pencil）。書いたら画像（dataURL）を返す */
function HandwritingBox({ value, onChange, height = 260 }) {
  const ref = useRef(null);
  const drawing = useRef(false);
  const last = useRef(null);
  useEffect(() => {
    const c = ref.current;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth;
    const h = c.clientHeight;
    c.width = w * dpr;
    c.height = h * dpr;
    const ctx = c.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#1F2937";
    if (value) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0, w, h);
      img.src = value;
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pos = (e) => {
    const r = ref.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e) => {
    e.preventDefault();
    ref.current.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = pos(e);
    const ctx = ref.current.getContext("2d");
    ctx.beginPath();
    ctx.arc(last.current.x, last.current.y, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = "#1F2937";
    ctx.fill();
  };
  const move = (e) => {
    if (!drawing.current) return;
    e.preventDefault();
    const p = pos(e);
    const ctx = ref.current.getContext("2d");
    ctx.lineWidth = e.pressure && e.pointerType === "pen" ? 2 + e.pressure * 4 : 4;
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    onChange(ref.current.toDataURL("image/png"));
  };
  const clear = () => {
    const c = ref.current;
    c.getContext("2d").clearRect(0, 0, c.width, c.height);
    onChange(null);
  };
  return (
    <div className="kj-hw">
      <canvas
        ref={ref}
        className="kj-hw-canvas"
        style={{ height }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        aria-label="ここに漢字を書く"
      />
      <button className="kj-mini" onClick={clear}>消す</button>
    </div>
  );
}

/** 縦書きの問題文（―線つき）。プリントと同じ見た目 */
function VerticalQuestion({ q, index }) {
  const { before, after } = splitSentence(q.item.sentence);
  return (
    <div className="kj-vq">
      <span className="kj-vq-no">{num(index)}</span>
      <span className="kj-vq-text">
        {before}
        <span className="kj-sideline">{q.shown}</span>
        {after}
      </span>
    </div>
  );
}

function TestScreen({ title, questions, onFinish, onQuit }) {
  const [i, setI] = useState(0);
  const [answers, setAnswers] = useState({}); // key → { image?, text? }
  const [typing, setTyping] = useState({});
  const q = questions[i];
  const a = answers[q.key] || {};
  const set = (patch) => setAnswers({ ...answers, [q.key]: { ...a, ...patch } });
  const mode = MODES.find((m) => m.id === q.type);
  const answered = questions.filter((x) => {
    const v = answers[x.key];
    return v && (v.image || (v.text && v.text.trim()));
  }).length;

  return (
    <div>
      <div className="kj-print-head">
        <span className="kj-print-title">{title}</span>
        <span className="kj-print-count">{i + 1} / {questions.length}</span>
      </div>
      <div className="kj-instruction">{mode.instruction}</div>
      <div className="kj-sheet">
        <VerticalQuestion q={q} index={i} />
        <div className="kj-answer">
          {q.type === "write" && !typing[q.key] && (
            <>
              <HandwritingBox key={q.key} value={a.image} onChange={(image) => set({ image })} />
              <button className="kj-link" onClick={() => setTyping({ ...typing, [q.key]: true })}>⌨ 入力で答える</button>
            </>
          )}
          {(q.type === "read" || typing[q.key]) && (
            <div className="kj-typed">
              <input
                key={q.key}
                className="kj-input"
                value={a.text || ""}
                onChange={(e) => set({ text: e.target.value })}
                placeholder={q.type === "read" ? "ひらがなで" : "漢字（送りがなも）"}
                lang="ja"
                autoComplete="off"
              />
              {q.type === "write" && (
                <button className="kj-link" onClick={() => setTyping({ ...typing, [q.key]: false })}>✍ 手書きにもどす</button>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="kj-nav">
        <button className="kj-btn ghost" disabled={i === 0} onClick={() => setI(i - 1)}>← 前</button>
        {i + 1 < questions.length ? (
          <button className="kj-btn" onClick={() => setI(i + 1)}>次 →</button>
        ) : (
          <button className="kj-btn" onClick={() => onFinish(answers)}>答え合わせ</button>
        )}
      </div>
      <div className="kj-dots">
        {questions.map((x, j) => {
          const v = answers[x.key];
          return (
            <button key={x.key} className={`kj-dot ${j === i ? "on" : ""} ${v && (v.image || (v.text && v.text.trim())) ? "done" : ""}`} onClick={() => setI(j)}>
              {j + 1}
            </button>
          );
        })}
      </div>
      <div className="kj-foot">
        答えた数 {answered} / {questions.length}
        <button className="kj-link" onClick={() => window.confirm("テストをやめます。答えは保存されません。よろしいですか？") && onQuit()}>やめる</button>
      </div>
    </div>
  );
}

/** 答えふりかえり：正解を赤で出し、手書きは自分で ○×、入力は自動で判定（直せる） */
function CheckScreen({ title, questions, answers, onSave }) {
  const [marks, setMarks] = useState(() => initialMarks(questions, answers));
  const undecided = questions.filter((q) => marks[q.key] == null).length;
  const correct = questions.filter((q) => marks[q.key]).length;
  return (
    <div>
      <div className="kj-print-head">
        <span className="kj-print-title">答えふりかえり　{title}</span>
      </div>
      <div className="kj-help">赤い字が正解です。手書きの答えは正解と見くらべて ○ か × を押してください（とめ・はね・送りがなにも気をつけよう）。</div>
      <div className="kj-check-list">
        {questions.map((q, i) => {
          const a = answers[q.key] || {};
          const { before, after } = splitSentence(q.item.sentence);
          const m = marks[q.key];
          return (
            <div key={q.key} className={`kj-check ${m === true ? "ok" : m === false ? "ng" : ""}`}>
              <div className="kj-check-q">
                <span className="kj-check-no">{num(i)}</span>
                {before}<span className="kj-underline">{q.shown}</span>{after}
                <span className="kj-check-type">{q.type === "write" ? "書き" : "読み"}</span>
              </div>
              <div className="kj-check-row">
                <div className="kj-check-mine">
                  {a.image ? <img src={a.image} alt="あなたの答え" /> : a.text ? <span className="kj-check-text">{a.text}</span> : <span className="kj-check-empty">（答えなし）</span>}
                </div>
                <div className="kj-check-answer">{q.answer}</div>
                <div className="kj-check-marks">
                  <button className={`kj-mark ${m === true ? "on ok" : ""}`} onClick={() => setMarks({ ...marks, [q.key]: true })}>○</button>
                  <button className={`kj-mark ${m === false ? "on ng" : ""}`} onClick={() => setMarks({ ...marks, [q.key]: false })}>×</button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <div className="kj-score">
        {correct} / {questions.length} 問正解{undecided ? `（あと ${undecided} 問 ○× をつけてください）` : ""}
      </div>
      <button className="kj-btn wide" disabled={undecided > 0} onClick={() => onSave(marks)}>記録する</button>
    </div>
  );
}

export default function KanjiApp({ onExitApp }) {
  const learner = getLearner();
  const [grade, setGrade] = useState(6);
  const [data, setData] = useState(null);
  const [err, setErr] = useState(false);
  const [mode, setMode] = useState("write");
  const [count, setCount] = useState(10);
  const [run, setRun] = useState(null); // { title, unit, questions, review }
  const [stage, setStage] = useState("test"); // test | check | done
  const [answers, setAnswers] = useState({});
  const [done, setDone] = useState(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    setData(null);
    setErr(false);
    const ld = LOADERS[grade];
    if (!ld) return;
    ld().then((m) => setData(m.default || m)).catch(() => setErr(true));
  }, [grade]);

  // 配当表の漢字＋学校のプリントで出た言葉（v1.62.0〜、printItems）
  const allItems = useMemo(() => (data ? [...data.items, ...(data.printItems || [])] : []), [data]);
  const itemsById = useMemo(() => new Map(allItems.map((it) => [it.id, it])), [allItems]);
  const results = useMemo(() => loadResults(learner), [learner, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const summary = useMemo(() => unitSummary(results, grade), [results, grade]);
  const due = useMemo(() => (data ? dueQuestions(allItems, learner) : []), [data, allItems, learner, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const mistakeTotal = useMemo(() => Object.keys(loadMistakes(learner).items).filter((k) => k.startsWith(`k${grade}-`) || k.startsWith(`p${grade}-`)).length, [learner, grade, nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = (title, items, unit = null) => {
    newStudySession();
    setRun({ id: `kanji-${Date.now()}`, title, unit, questions: buildQuestions(items, mode, count), review: false });
    setStage("test");
    setAnswers({});
  };
  const startReview = () => {
    newStudySession();
    setRun({ id: `kanji-${Date.now()}`, title: `${grade}年 今日の復習`, unit: null, questions: due, review: true });
    setStage("test");
    setAnswers({});
  };
  const save = (marks) => {
    const qs = run.questions;
    const today = todayKey();
    qs.forEach((q) => recordMistake(q, !!marks[q.key], learner, undefined, today));
    // 「答え合わせ」で書いておいた回（○×つけ途中）を、つけ終わった ○× で置きかえる
    recordStudyRun("小学漢字", run.title, kanjiRunItems(qs, answers, marks).items, { id: run.id });
    const correct = qs.filter((q) => marks[q.key]).length;
    const rec = saveResult(
      {
        grade,
        unit: run.unit,
        title: run.title,
        mode: run.review ? "review" : mode,
        correct,
        total: qs.length,
        percent: Math.round((correct / qs.length) * 100),
        wrong: qs.filter((q) => !marks[q.key]).map((q) => q.key),
      },
      learner
    );
    setDone(rec);
    setStage("done");
    setNonce((n) => n + 1);
  };

  return (
    <div className="kj" style={{ fontFamily: FONT }}>
      <style>{CSS}</style>
      <div className="kj-inner">
        {!run && (
          <>
            <button className="kj-back" onClick={onExitApp}>← アプリの選択にもどる</button>
            <h1 className="kj-title">✏️ 小学漢字テスト</h1>
            <div className="kj-grades">
              {GRADES.map((g) => (
                <button key={g} className={`kj-grade ${g === grade ? "on" : ""}`} disabled={!LOADERS[g]} onClick={() => setGrade(g)}>
                  {g}年{!LOADERS[g] && <small>準備中</small>}
                </button>
              ))}
            </div>
            {err && <div className="kj-help">読み込めませんでした。通信を確認してもう一度開いてください。</div>}
            {data && (
              <>
                <div className="kj-help">{data.label}の漢字 {data.items.length}字（{data.source}）。</div>
                {due.length > 0 ? (
                  <button className="kj-review" onClick={startReview}>🔁 今日の復習　{due.length}問<small>まちがえた漢字は 1日→3日→7日後にもう一度。2回続けて正解で外れる（錯題本 {mistakeTotal}問）</small></button>
                ) : (
                  mistakeTotal > 0 && <div className="kj-help small">今日の復習はおわり（錯題本 {mistakeTotal}問）</div>
                )}
                <div className="kj-settings">
                  <div className="kj-set">
                    <span>形式</span>
                    {MODES.map((m) => (
                      <button key={m.id} className={`kj-chip ${mode === m.id ? "on" : ""}`} onClick={() => setMode(m.id)}>{m.label}</button>
                    ))}
                  </div>
                  <div className="kj-set">
                    <span>問題数</span>
                    {[[10, "10問"], [0, "全部"]].map(([n, l]) => (
                      <button key={n} className={`kj-chip ${count === n ? "on" : ""}`} onClick={() => setCount(n)}>{l}</button>
                    ))}
                  </div>
                </div>
                {data.printUnits && data.printUnits.length > 0 && (
                  <>
                    <div className="kj-sec">📄 学校のプリントの範囲<small>{data.printNote}</small></div>
                    <div className="kj-units">
                      {data.printUnits.map((u) => {
                        const s = summary[u.id];
                        return (
                          <button key={u.id} className={`kj-unit print ${s ? "done" : ""}`} onClick={() => start(`${data.label} ${u.label}`, u.items.map((id) => itemsById.get(id)), u.id)}>
                            <div className="kj-unit-label">{u.label}（{u.items.length}語）</div>
                            <div className="kj-unit-words">{u.items.slice(0, 6).map((id) => itemsById.get(id).word).join("・")}…</div>
                            <div className="kj-unit-score">{s ? `前回 ${s.last}%・最高 ${s.best}%` : "まだ"}</div>
                          </button>
                        );
                      })}
                    </div>
                    <div className="kj-sec">📘 {data.label}の漢字（配当表 {data.items.length}字）</div>
                  </>
                )}
                <button className="kj-random" onClick={() => start(`${data.label} 全範囲`, data.items)}>🎲 全範囲からテスト</button>
                <div className="kj-units">
                  {data.units.map((u) => {
                    const s = summary[u.id];
                    return (
                      <button key={u.id} className={`kj-unit ${s ? "done" : ""}`} onClick={() => start(`${data.label} ${u.label}`, u.items.map((id) => itemsById.get(id)), u.id)}>
                        <div className="kj-unit-label">{u.label}</div>
                        <div className="kj-unit-kanji">{u.items.map((id) => itemsById.get(id).kanji).join("")}</div>
                        <div className="kj-unit-score">{s ? `前回 ${s.last}%・最高 ${s.best}%` : "まだ"}</div>
                      </button>
                    );
                  })}
                </div>
                {results.filter((r) => r.grade === grade).length > 0 && (
                  <div className="kj-hist">
                    <div className="kj-hist-title">最近の記録</div>
                    {results.filter((r) => r.grade === grade).slice(0, 8).map((r, i) => (
                      <div key={i} className="kj-hist-row">
                        <span>{new Date(r.at).getMonth() + 1}/{new Date(r.at).getDate()} {r.title}（{r.mode === "review" ? "復習" : (MODES.find((m) => m.id === r.mode) || {}).label}）</span>
                        <b>{r.correct}/{r.total}</b>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </>
        )}

        {run && stage === "test" && (
          <TestScreen
            title={run.title}
            questions={run.questions}
            onQuit={() => setRun(null)}
            onFinish={(a) => {
              setAnswers(a);
              // 答え合わせの時点で勉強履歴に書いておく（○× をつけ終わる前にアプリを閉じても、受けた回が残るように。v1.94.0〜）。
              // 手書きでまだ ○× のない問題は ❌ で数え、「記録する」で同じ回を置きかえる
              const pre = kanjiRunItems(run.questions, a, initialMarks(run.questions, a));
              recordStudyRun("小学漢字", run.title, pre.items, { id: run.id, pending: pre.pending });
              setStage("check");
              window.scrollTo(0, 0);
            }}
          />
        )}
        {run && stage === "check" && <CheckScreen title={run.title} questions={run.questions} answers={answers} onSave={save} />}
        {run && stage === "done" && done && (
          <div className="kj-done">
            <div className="kj-done-score">{done.correct} / {done.total}<small>（{done.percent}点）</small></div>
            {done.wrong.length > 0 ? (
              <div className="kj-help">まちがえた {done.wrong.length}問は錯題本に入れました。あした「🔁 今日の復習」に出ます。</div>
            ) : (
              <div className="kj-help">全問正解！</div>
            )}
            <button className="kj-btn wide" onClick={() => setRun(null)}>もどる</button>
          </div>
        )}
      </div>
    </div>
  );
}

export function kanjiDueCount(learner, today = todayKey()) {
  return dueMistakeIds(loadMistakes(learner), today).length;
}

const CSS = `
.kj { min-height: 100vh; background: #F7F6F2; color: #1F2937; padding: 20px 16px 60px; }
.kj-inner { max-width: 640px; margin: 0 auto; }
.kj-back { background: none; border: none; color: #6B7280; text-decoration: underline; cursor: pointer; font-size: 13px; padding: 0; font-family: inherit; }
.kj-title { font-size: 26px; margin: 10px 0 12px; font-family: 'Shippori Mincho', serif; }
.kj-grades { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
.kj-grade { min-width: 56px; min-height: 44px; border: 1.5px solid #C9CDC3; background: #fff; border-radius: 10px; font-weight: 800; font-size: 15px; cursor: pointer; font-family: inherit; display: flex; flex-direction: column; align-items: center; justify-content: center; }
.kj-grade small { font-size: 9.5px; color: #9AA093; font-weight: 700; }
.kj-grade.on { background: #B5452F; border-color: #B5452F; color: #fff; }
.kj-grade:disabled { opacity: 0.55; cursor: default; }
.kj-help { font-size: 13px; color: #4B5563; line-height: 1.7; margin: 6px 0 10px; }
.kj-help.small { font-size: 12px; color: #6B7280; }
.kj-review { display: block; width: 100%; text-align: left; background: #FFF4F1; border: 2px solid #B5452F; color: #B5452F; border-radius: 12px; padding: 12px 14px; font-size: 17px; font-weight: 800; cursor: pointer; font-family: inherit; margin-bottom: 12px; }
.kj-review small { display: block; font-size: 11.5px; color: #6B7280; font-weight: 700; margin-top: 2px; }
.kj-settings { background: #fff; border: 1px solid #E4E2DA; border-radius: 12px; padding: 8px 12px; margin-bottom: 10px; }
.kj-set { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 4px 0; }
.kj-set > span { width: 52px; font-size: 13px; font-weight: 800; color: #4B5563; }
.kj-chip { min-height: 40px; border: 1.5px solid #D8DCD3; background: #fff; border-radius: 999px; padding: 4px 14px; font-weight: 800; font-size: 14px; cursor: pointer; font-family: inherit; color: #4B5563; }
.kj-chip.on { background: #1F2937; border-color: #1F2937; color: #fff; }
.kj-random { display: block; width: 100%; min-height: 48px; border: 1.5px dashed #B5452F; background: #fff; color: #B5452F; border-radius: 12px; font-weight: 800; font-size: 15px; cursor: pointer; font-family: inherit; margin-bottom: 10px; }
.kj-units { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
.kj-unit { text-align: left; background: #fff; border: 1.5px solid #E4E2DA; border-radius: 12px; padding: 10px 12px; cursor: pointer; font-family: inherit; min-height: 44px; }
.kj-unit.done { border-color: #B5452F; }
.kj-unit-label { font-size: 12.5px; font-weight: 800; color: #6B7280; }
.kj-unit-kanji { font-size: 19px; letter-spacing: 1px; margin: 2px 0; color: #1F2937; word-break: break-all; }
.kj-sec { font-size: 15px; font-weight: 800; margin: 14px 0 8px; }
.kj-sec small { display: block; font-size: 11.5px; color: #6B7280; font-weight: 700; }
.kj-unit.print { background: #FFFDF5; }
.kj-unit-words { font-size: 13px; margin: 2px 0; color: #1F2937; line-height: 1.5; }
.kj-unit-score { font-size: 11.5px; color: #B5452F; font-weight: 700; }
.kj-unit:not(.done) .kj-unit-score { color: #9AA093; }
.kj-hist { background: #fff; border: 1px solid #E4E2DA; border-radius: 12px; padding: 8px 12px; margin-top: 12px; }
.kj-hist-title { font-size: 12px; font-weight: 800; color: #555F52; margin-bottom: 4px; }
.kj-hist-row { display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px; color: #6B7280; padding: 2px 0; }
.kj-print-head { display: flex; align-items: center; justify-content: space-between; background: #1F2937; color: #fff; border-radius: 10px; padding: 8px 14px; margin-bottom: 8px; }
.kj-print-title { font-weight: 800; font-size: 15px; }
.kj-print-count { font-size: 13px; font-variant-numeric: tabular-nums; }
.kj-instruction { font-size: 14px; font-weight: 700; margin: 4px 0 10px; line-height: 1.6; }
.kj-sheet { display: flex; flex-direction: row-reverse; justify-content: center; align-items: flex-start; gap: 24px; background: #fff; border: 1px solid #D8DCD3; border-radius: 4px; padding: 20px 12px; min-height: 360px; box-shadow: 0 1px 4px rgba(0,0,0,0.05); }
.kj-vq { writing-mode: vertical-rl; font-family: "Hiragino Mincho ProN", "Yu Mincho", "YuMincho", "Hiragino Sans", "Noto Sans JP", "IPAGothic", serif; font-size: 24px; line-height: 2.1; letter-spacing: 2px; max-height: 420px; }
.kj-vq-no { display: block; font-size: 20px; margin-bottom: 10px; }
.kj-vq-text { display: block; }
.kj-sideline { text-decoration: underline; text-decoration-thickness: 2px; text-underline-position: right; text-underline-offset: 6px; }
.kj-answer { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.kj-hw { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.kj-hw-canvas { width: 110px; border: 2px solid #1F2937; border-radius: 2px; background-image: linear-gradient(#E5E7EB 1px, transparent 1px); background-size: 100% 86.66px; touch-action: none; background-color: #fff; }
.kj-typed { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.kj-input { width: 180px; font-size: 22px; padding: 10px; border: 2px solid #1F2937; border-radius: 4px; text-align: center; font-family: inherit; }
.kj-mini { min-height: 36px; border: 1.5px solid #D8DCD3; background: #fff; border-radius: 8px; padding: 4px 14px; font-size: 13px; font-weight: 700; cursor: pointer; font-family: inherit; }
.kj-link { background: none; border: none; color: #6B7280; text-decoration: underline; cursor: pointer; font-size: 12.5px; padding: 4px 0; font-family: inherit; }
.kj-nav { display: flex; gap: 10px; margin: 12px 0 8px; }
.kj-btn { flex: 1; min-height: 48px; border: none; border-radius: 12px; background: #B5452F; color: #fff; font-size: 16px; font-weight: 800; cursor: pointer; font-family: inherit; }
.kj-btn.ghost { background: #fff; color: #1F2937; border: 1.5px solid #D8DCD3; }
.kj-btn.wide { display: block; width: 100%; margin-top: 12px; }
.kj-btn:disabled { opacity: 0.4; cursor: default; }
.kj-dots { display: flex; flex-wrap: wrap; gap: 4px; }
.kj-dot { width: 34px; height: 34px; border-radius: 8px; border: 1.5px solid #D8DCD3; background: #fff; font-size: 12px; font-weight: 800; color: #9AA093; cursor: pointer; font-family: inherit; }
.kj-dot.done { color: #1F2937; border-color: #1F2937; }
.kj-dot.on { background: #1F2937; color: #fff; }
.kj-foot { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: #6B7280; margin-top: 8px; }
.kj-check-list { display: flex; flex-direction: column; gap: 8px; }
.kj-check { background: #fff; border: 1.5px solid #E4E2DA; border-radius: 10px; padding: 8px 10px; }
.kj-check.ok { border-color: #16A34A; }
.kj-check.ng { border-color: #DC2626; background: #FFF8F7; }
.kj-check-q { font-size: 14.5px; line-height: 1.7; }
.kj-check-no { font-weight: 800; margin-right: 4px; }
.kj-underline { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px; }
.kj-check-type { font-size: 11px; color: #9AA093; margin-left: 6px; }
.kj-check-row { display: flex; align-items: center; gap: 10px; margin-top: 6px; }
.kj-check-mine { width: 80px; height: 120px; border: 1px solid #D8DCD3; border-radius: 4px; display: flex; align-items: center; justify-content: center; overflow: hidden; background: #fff; }
.kj-check-mine img { width: 100%; height: 100%; object-fit: contain; }
.kj-check-text { font-size: 18px; writing-mode: vertical-rl; }
.kj-check-empty { font-size: 11px; color: #9AA093; }
.kj-check-answer { flex: 1; color: #DC2626; font-size: 28px; font-weight: 800; letter-spacing: 2px; }
.kj-check-marks { display: flex; gap: 6px; }
.kj-mark { width: 48px; height: 48px; border-radius: 50%; border: 2px solid #D8DCD3; background: #fff; font-size: 22px; font-weight: 800; cursor: pointer; font-family: inherit; color: #9AA093; }
.kj-mark.on.ok { border-color: #16A34A; background: #16A34A; color: #fff; }
.kj-mark.on.ng { border-color: #DC2626; background: #DC2626; color: #fff; }
.kj-score { font-size: 18px; font-weight: 800; margin-top: 12px; }
.kj-done { background: #fff; border: 2px solid #B5452F; border-radius: 12px; padding: 16px; }
.kj-done-score { font-size: 32px; font-weight: 800; color: #B5452F; }
.kj-done-score small { font-size: 16px; color: #4B5563; }
`;
