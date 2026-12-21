import React, { useEffect, useMemo, useRef, useState } from "react";
import { getLearner } from "./learner";
import { recordStudyRun, interviewRun } from "./studyLog";
import { speak, stopSpeaking, listenOnce, isSpeechRecognitionSupported, isSpeechSynthesisSupported, scoreSimilarity } from "./eikenSpeech";
import { STEPS, STEP_LABEL, MARKS, questionText, modelAnswers, readMark, totalOf, loadStore, attemptsOf, saveResult, summary } from "./eikenInterview";

/* ============================================================
   英検の面接（二次試験）練習（v1.58.0〜）。問題カードはオリジナル（src/data/eikenInterview/<級>.json）
   ============================================================ */

const LOADERS = {
  pre2: () => import("./data/eikenInterview/pre2.json"),
};
export const INTERVIEW_LEVELS = Object.keys(LOADERS);
const SILENT_SECONDS = 20;

function fmtDate(iso) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

/** 🎤 で答えを録る（音声認識が使えない端末では「声に出して答えた」ボタン） */
function Answer({ onDone, transcript }) {
  const [listening, setListening] = useState(false);
  const [err, setErr] = useState(null);
  const ref = useRef(null);
  useEffect(() => () => ref.current && ref.current.stop(), []);
  if (!isSpeechRecognitionSupported()) {
    return (
      <div>
        <div className="iv-note">この端末では音声を文字にできません。声に出して答えてから押してください。</div>
        <button className="iv-btn" onClick={() => onDone("")}>声に出して答えた</button>
      </div>
    );
  }
  return (
    <div>
      <button
        className={`iv-btn ${listening ? "rec" : ""}`}
        onClick={() => {
          if (listening) return ref.current && ref.current.stop();
          setErr(null);
          stopSpeaking();
          setListening(true);
          ref.current = listenOnce({
            onResult: (t) => onDone(t),
            onError: (m) => setErr(m),
            onEnd: () => setListening(false),
          });
          if (!ref.current) setListening(false);
        }}
      >
        {listening ? "● 聞いています…（押すと止める）" : transcript != null ? "🎤 もう一度答える" : "🎤 答える"}
      </button>
      {err && <div className="iv-note ng">{err}</div>}
      {transcript != null && (
        <div className="iv-transcript">あなたの答え：{transcript || "（文字にできませんでした）"}</div>
      )}
      {transcript == null && <button className="iv-link" onClick={() => onDone("")}>マイクを使わずに次へ</button>}
    </div>
  );
}

function Session({ data, card, level, onEnd }) {
  const learner = getLearner();
  const [phase, setPhase] = useState("silent"); // silent | read | q1..q5 | done
  const [left, setLeft] = useState(SILENT_SECONDS);
  const [showText, setShowText] = useState(false);
  const [transcripts, setTranscripts] = useState({});
  const [marks, setMarks] = useState({});
  const [revealed, setRevealed] = useState(false);
  const [saved, setSaved] = useState(null);
  const tts = isSpeechSynthesisSupported();

  useEffect(() => {
    if (phase !== "silent") return undefined;
    if (left <= 0) {
      setPhase("read");
      return undefined;
    }
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, left]);
  useEffect(() => () => stopSpeaking(), []);
  // 質問に進んだら試験官の質問を読み上げる
  useEffect(() => {
    setShowText(!tts);
    setRevealed(false);
    if (/^q\d$/.test(phase) && tts) speak(questionText(card, phase), { rate: 0.9 });
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = () => {
    stopSpeaking();
    const i = STEPS.indexOf(phase);
    if (i >= 0 && i + 1 < STEPS.length) setPhase(STEPS[i + 1]);
    else {
      const attempt = saveResult(level.level, card.id, marks, transcripts, learner);
      // 勉強履歴にも 1 回として残す（v1.93 までは書いていなかった。v1.94.0〜）
      if (attempt) {
        const r = interviewRun(card.id, attempt);
        recordStudyRun(r.app, r.label, r.items, r.opts);
      }
      setSaved(attempt);
      setPhase("done");
    }
  };

  const passageBox = (
    <div className="iv-passage">
      <div className="iv-passage-title">{card.title}</div>
      <div>{card.passage}</div>
    </div>
  );

  if (phase === "done") {
    return (
      <div>
        <div className="iv-title">{card.title}　結果</div>
        <div className="iv-result">
          <div className="iv-result-total">{totalOf(marks)} / {STEPS.length * 2}</div>
          {STEPS.map((s) => (
            <div key={s} className="iv-result-row">
              <span>{STEP_LABEL[s]}</span>
              <b>{marks[s] == null ? "—" : MARKS.find((m) => m.v === marks[s]).label}</b>
            </div>
          ))}
        </div>
        <button className="iv-btn" onClick={() => onEnd(saved)}>カードの一覧へ</button>
      </div>
    );
  }

  return (
    <div>
      <div className="iv-progress">
        {["silent", ...STEPS].map((s) => (
          <span key={s} className={s === phase ? "on" : (STEPS.indexOf(s) < STEPS.indexOf(phase) || (s === "silent" && phase !== "silent")) ? "past" : ""}>
            {s === "silent" ? "黙読" : STEP_LABEL[s].split(" ")[0]}
          </span>
        ))}
      </div>

      {phase === "silent" && (
        <>
          <div className="iv-step">黙読（{left}秒）</div>
          <div className="iv-note">パッセージを 20 秒間、黙って読みましょう。</div>
          {passageBox}
          <button className="iv-link" onClick={() => setLeft(0)}>すぐに音読へ</button>
        </>
      )}

      {phase === "read" && (
        <>
          <div className="iv-step">音読</div>
          <div className="iv-note">タイトルから声に出して読みましょう。🎤 で読むと、読み上げた文との一致度（目安）がわかります。</div>
          {passageBox}
          {tts && <button className="iv-link" onClick={() => speak(`${card.title}. ${card.passage}`, { rate: 0.9 })}>🔊 お手本を聞く</button>}
          <Answer
            transcript={transcripts.read}
            onDone={(t) => {
              setTranscripts({ ...transcripts, read: t });
              const sim = t ? scoreSimilarity(`${card.title} ${card.passage}`, t) : null;
              if (sim != null) setMarks({ ...marks, read: readMark(sim) });
              setRevealed(true);
            }}
          />
          {revealed && transcripts.read ? (
            <div className="iv-model">一致度 {scoreSimilarity(`${card.title} ${card.passage}`, transcripts.read)}（85 以上で ○、60 以上で △）</div>
          ) : null}
          {revealed && !transcripts.read && (
            <MarkPicker value={marks.read} onPick={(v) => setMarks({ ...marks, read: v })} />
          )}
          <button className="iv-btn next" disabled={!revealed} onClick={next}>No.1 へ →</button>
        </>
      )}

      {/^q\d$/.test(phase) && (
        <>
          <div className="iv-step">{STEP_LABEL[phase]}</div>
          {phase === "q1" && passageBox}
          {phase === "q2" && (
            <div className="iv-pic">
              <div className="iv-pic-title">イラスト A（場面の説明）</div>
              {card.picA.map(([emoji, ja], i) => (
                <div key={i} className="iv-pic-row"><span className="iv-emoji">{emoji}</span>{ja}</div>
              ))}
            </div>
          )}
          {phase === "q3" && (
            <div className="iv-pic">
              <div className="iv-pic-title">イラスト B（場面の説明）</div>
              <div className="iv-pic-row">{card.picB}</div>
            </div>
          )}
          <div className="iv-question">
            <div className="iv-question-head">
              <span>試験官の質問</span>
              {tts && <button className="iv-mini" onClick={() => speak(questionText(card, phase), { rate: 0.9 })}>🔊 もう一度</button>}
              {tts && <button className="iv-mini" onClick={() => setShowText(!showText)}>{showText ? "文字をかくす" : "文字を見る"}</button>}
            </div>
            {showText && <div className="iv-question-text">{questionText(card, phase)}</div>}
          </div>
          <Answer
            transcript={transcripts[phase]}
            onDone={(t) => {
              setTranscripts({ ...transcripts, [phase]: t });
              setRevealed(true);
            }}
          />
          {revealed && (
            <div className="iv-model">
              <div className="iv-model-title">解答例</div>
              {modelAnswers(card, phase).map((m, i) => <div key={i} className="iv-model-text">{m}</div>)}
              <MarkPicker value={marks[phase]} onPick={(v) => setMarks({ ...marks, [phase]: v })} />
            </div>
          )}
          <button className="iv-btn next" disabled={!revealed || marks[phase] == null} onClick={next}>
            {phase === "q5" ? "終わる" : `${STEP_LABEL[STEPS[STEPS.indexOf(phase) + 1]].split(" ")[0]} へ →`}
          </button>
        </>
      )}
      <button className="iv-link" onClick={() => { stopSpeaking(); onEnd(null); }}>やめる</button>
    </div>
  );
}

function MarkPicker({ value, onPick }) {
  return (
    <div className="iv-marks">
      <span>自己評価：</span>
      {MARKS.map((m) => (
        <button key={m.v} title={m.hint} className={`iv-mark ${value === m.v ? "on" : ""}`} onClick={() => onPick(m.v)}>{m.label}</button>
      ))}
    </div>
  );
}

export default function EikenInterview({ level, onExit }) {
  const learner = getLearner();
  const [data, setData] = useState(null);
  const [err, setErr] = useState(false);
  const [card, setCard] = useState(null);
  const [nonce, setNonce] = useState(0);
  useEffect(() => {
    const ld = LOADERS[level.level];
    if (!ld) return setErr(true);
    ld().then((m) => setData(m.default || m)).catch(() => setErr(true));
  }, [level.level]);
  const store = useMemo(() => loadStore(learner), [learner, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const sum = useMemo(() => (data ? summary(store, data.cards) : null), [store, data]);

  return (
    <div className="iv" style={{ "--c": level.color }}>
      <style>{CSS}</style>
      {err && <div className="iv-note">面接の問題を読み込めませんでした。通信を確認してもう一度開いてください。</div>}
      {!err && !data && <div className="iv-note">読み込んでいます…</div>}
      {data && card && (
        <Session key={card.id} data={data} card={card} level={level} onEnd={() => { setCard(null); setNonce((n) => n + 1); }} />
      )}
      {data && !card && (
        <div>
          <button className="eiken-back-link" style={{ marginBottom: 10 }} onClick={onExit}>← モード選択にもどる</button>
          <div className="iv-title">🗣 {level.levelLabel} 面接（二次試験）練習</div>
          <div className="iv-note">本番と同じ流れ（黙読 20 秒 → 音読 → No.1〜No.5）で練習します。問題カードはオリジナルで、イラストは場面の説明で代わりにしています。</div>
          <details className="iv-guide">
            <summary>📐 面接の流れとコツ</summary>
            <ol>{data.format.map((f, i) => <li key={i}><b>{f.step}</b>：{f.text}</li>)}</ol>
            <ul>{data.tips.map((t, i) => <li key={i}>{t}</li>)}</ul>
          </details>
          {sum && sum.done > 0 && (
            <div className="iv-sum">
              <div>練習したカード {sum.done}/{sum.total}</div>
              <div className="iv-sum-steps">
                {STEPS.map((s) => <span key={s}>{STEP_LABEL[s].split(" ")[0]} {sum.byStep[s] == null ? "—" : `${sum.byStep[s]}/2`}</span>)}
              </div>
            </div>
          )}
          <div className="iv-list">
            {data.cards.map((c, i) => {
              const a = attemptsOf(store, c.id);
              return (
                <button key={c.id} className={`iv-item ${a.length ? "done" : ""}`} onClick={() => setCard(c)}>
                  <span className="iv-item-no">{i + 1}</span>
                  <span className="iv-item-title">{c.title}</span>
                  <span className="iv-item-score">{a.length ? `${a[0].total}/${a[0].max}（${fmtDate(a[0].at)}）` : "未"}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

const CSS = `
.iv-title { font-size: 18px; font-weight: 800; margin: 4px 0 8px; }
.iv-note { font-size: 13px; color: #4B5563; line-height: 1.7; margin-bottom: 10px; }
.iv-note.ng { color: #991B1B; }
.iv-guide { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 8px 12px; margin-bottom: 10px; font-size: 13px; line-height: 1.7; }
.iv-guide summary { cursor: pointer; font-weight: 800; color: var(--c); }
.iv-guide ol { list-style: decimal; padding-left: 20px; margin: 6px 0; }
.iv-guide ul { list-style: disc; padding-left: 20px; margin: 6px 0 0; color: #4B5563; }
.iv-sum { background: #fff; border: 1.5px solid var(--c); border-radius: 10px; padding: 10px 12px; font-size: 13.5px; font-weight: 700; margin-bottom: 10px; }
.iv-sum-steps { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 12px; color: #6B7280; margin-top: 4px; }
.iv-list { display: flex; flex-direction: column; gap: 6px; }
.iv-item { display: flex; align-items: center; gap: 10px; text-align: left; background: #fff; border: 1.5px solid #E4E2DA; border-radius: 10px; padding: 10px 12px; min-height: 44px; cursor: pointer; font-family: inherit; }
.iv-item.done { border-color: var(--c); }
.iv-item-no { width: 22px; font-weight: 800; color: #9AA093; }
.iv-item-title { flex: 1; font-weight: 800; color: #2B2E28; }
.iv-item-score { font-size: 12px; font-weight: 800; color: var(--c); }
.iv-item:not(.done) .iv-item-score { color: #9AA093; }
.iv-progress { display: flex; gap: 4px; flex-wrap: wrap; margin-bottom: 10px; }
.iv-progress span { font-size: 11.5px; font-weight: 800; padding: 3px 8px; border-radius: 999px; background: #EEECE6; color: #9AA093; }
.iv-progress span.on { background: var(--c); color: #fff; }
.iv-progress span.past { color: var(--c); }
.iv-step { font-size: 17px; font-weight: 800; color: var(--c); margin-bottom: 6px; }
.iv-passage { background: #fff; border: 2px solid var(--c); border-radius: 12px; padding: 12px 14px; font-size: 16px; line-height: 1.8; margin-bottom: 10px; }
.iv-passage-title { font-weight: 800; text-align: center; margin-bottom: 4px; }
.iv-pic { background: #FFFBEA; border: 1.5px solid #E8C96A; border-radius: 12px; padding: 10px 12px; margin-bottom: 10px; }
.iv-pic-title { font-size: 12px; font-weight: 800; color: #7A5A00; margin-bottom: 4px; }
.iv-pic-row { font-size: 14px; padding: 3px 0; display: flex; align-items: center; gap: 8px; }
.iv-emoji { font-size: 22px; }
.iv-question { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 8px 12px; margin-bottom: 10px; }
.iv-question-head { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 800; color: #555F52; flex-wrap: wrap; }
.iv-question-head span { margin-right: auto; }
.iv-question-text { font-size: 15px; line-height: 1.7; margin-top: 6px; }
.iv-mini { min-height: 36px; border: 1.5px solid #D8DCD3; background: #fff; border-radius: 8px; padding: 4px 10px; font-size: 12.5px; font-weight: 700; cursor: pointer; font-family: inherit; }
.iv-btn { display: block; width: 100%; min-height: 48px; border: none; border-radius: 12px; background: var(--c); color: #fff; font-size: 16px; font-weight: 800; cursor: pointer; font-family: inherit; margin: 8px 0; }
.iv-btn.rec { background: #B42318; }
.iv-btn.next { background: #2B2E28; }
.iv-btn:disabled { opacity: 0.4; cursor: default; }
.iv-link { background: none; border: none; color: #6B7280; text-decoration: underline; cursor: pointer; font-size: 13px; padding: 6px 0; font-family: inherit; display: block; }
.iv-transcript { background: #F7F6F2; border-radius: 8px; padding: 8px 10px; font-size: 14px; line-height: 1.6; margin: 4px 0 8px; }
.iv-model { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 8px 12px; margin-bottom: 8px; font-size: 13.5px; }
.iv-model-title { font-size: 12px; font-weight: 800; color: #555F52; }
.iv-model-text { font-size: 15px; line-height: 1.7; padding: 3px 0; }
.iv-marks { display: flex; align-items: center; gap: 8px; margin-top: 8px; font-size: 13px; font-weight: 800; }
.iv-mark { width: 48px; height: 44px; border-radius: 10px; border: 1.5px solid #C9CDC3; background: #fff; font-size: 18px; font-weight: 800; cursor: pointer; font-family: inherit; }
.iv-mark.on { background: var(--c); border-color: var(--c); color: #fff; }
.iv-result { background: #fff; border: 2px solid var(--c); border-radius: 12px; padding: 12px 14px; margin-bottom: 10px; }
.iv-result-total { font-size: 28px; font-weight: 800; color: var(--c); }
.iv-result-row { display: flex; justify-content: space-between; font-size: 14px; padding: 3px 0; border-top: 1px dashed #EEECE6; }
`;
