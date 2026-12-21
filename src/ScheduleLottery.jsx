import React, { useEffect, useRef, useState } from "react";
import { subjectOf } from "./schedule";
import {
  loadLotterySettings, saveLotterySettings, resetLotterySettings,
  loadSoundOn, saveSoundOn,
  drawIndex, spinPlan, candidateLabel, itemFieldsFromCandidate, candidateSubjects,
  MAX_CANDIDATES, MIN_CANDIDATES, MAX_TITLE,
} from "./scheduleLottery";

/* ============================================================
   🎲 くじ引き（v1.94.0〜）：スケジュールの分類で「ランダム」を選ぶと開く。
   光が候補のカードを回って止まり、決まった候補を項目にする。
   「🔄 もう一回」は何回でも。候補は「✎ 候補を編集」で変えられる（勉強者ごと・同期）。
   ロジックは scheduleLottery.js。外部ライブラリなし・オフラインで動く。
   ============================================================ */

const FONT = "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif";

/* ---------- 効果音（Web Audio。端末の音量に従う。🔇 で OFF） ---------- */

let audioCtx = null;
function ctx() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  } catch (e) {
    return null;
  }
}

function beep(freq, len = 0.05, type = "square", vol = 0.05, at = 0) {
  const ac = ctx();
  if (!ac) return;
  try {
    const t = ac.currentTime + at;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + len + 0.02);
  } catch (e) {
    // 音が出せなくても抽選は続ける
  }
}

function fanfare() {
  [523, 659, 784, 1047].forEach((f, i) => beep(f, i === 3 ? 0.45 : 0.14, "triangle", 0.12, i * 0.12));
}

function buzz(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (e) {
    // 振動できない端末（iPhone・iPad など）は何もしない
  }
}

function reducedMotion() {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {
    return false;
  }
}

/* ---------- 候補の編集 ---------- */

function CandidateEditor({ items, onSave, onReset, onCancel }) {
  const [rows, setRows] = useState(() => items.map((c) => ({ ...c })));
  const [err, setErr] = useState("");
  const subjects = candidateSubjects();
  const set = (i, k, v) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const filled = rows.filter((r) => r.title.trim() || r.subject).length;
  const save = () => {
    if (!onSave(rows)) setErr(`候補は ${MIN_CANDIDATES} つ以上にしてください（同じものは 1 つにまとめます）。`);
  };
  return (
    <div className="lot-editor">
      <div className="lot-editor-head">✎ くじの候補（{rows.length}／{MAX_CANDIDATES}）</div>
      <div className="lot-editor-note">分類と項目名を決めます。くじで決まると、この分類・項目名でスケジュールに入ります。</div>
      {rows.map((r, i) => (
        <div className="lot-editor-row" key={i}>
          <select value={r.subject} onChange={(e) => set(i, "subject", e.target.value)} aria-label="分類">
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          <input value={r.title} maxLength={MAX_TITLE} placeholder="項目名" onChange={(e) => set(i, "title", e.target.value)} aria-label="項目名" />
          <button className="lot-x" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label="この候補を消す">✕</button>
        </div>
      ))}
      {rows.length < MAX_CANDIDATES && (
        <button className="lot-add" onClick={() => setRows((x) => [...x, { subject: subjects[0].id, title: "" }])}>＋ 候補を追加</button>
      )}
      {err && <div className="lot-err">{err}</div>}
      <div className="lot-editor-btns">
        <button className="lot-btn go" onClick={save} disabled={filled < MIN_CANDIDATES}>保存</button>
        <button className="lot-btn" onClick={onCancel}>やめる</button>
        <button
          className="lot-btn link"
          onClick={() => {
            if (window.confirm("くじの候補をはじめの 8 つにもどします。よろしいですか？")) onReset();
          }}
        >
          はじめの 8 つにもどす
        </button>
      </div>
    </div>
  );
}

/* ---------- くじ引きの画面 ---------- */

/**
 * props
 *  - learner：候補を読む勉強者
 *  - onDecide(fields)：{ title, subject, memo, random: true } で決定
 *  - onClose()：やめる
 */
export default function ScheduleLottery({ learner, onDecide, onClose }) {
  const [settings, setSettings] = useState(() => loadLotterySettings(learner));
  const items = settings.items;
  const [phase, setPhase] = useState("ready"); // ready | spinning | result | edit
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState(-1);
  const [round, setRound] = useState(0);
  const [sound, setSound] = useState(loadSoundOn);
  const timer = useRef(null);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  // 開いているあいだは後ろの画面を動かさない。閉じたら元にもどす
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      clearTimeout(timer.current);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const spin = () => {
    if (phase === "spinning" || items.length < 2) return;
    if (soundRef.current) ctx(); // iPhone は押したときに音の準備をしないと鳴らない
    const target = drawIndex(items.length);
    const calm = reducedMotion();
    const total = calm ? 2000 : 2600 + Math.floor(Math.random() * 1000);
    const plan = spinPlan(items.length, target, { from: active, loops: calm ? 1 : 3, total });
    setPhase("spinning");
    setResult(-1);
    let k = 0;
    const step = () => {
      const s = plan[k];
      setActive(s.index);
      if (soundRef.current) beep(k === plan.length - 1 ? 880 : 660, 0.04, "square", 0.035);
      k += 1;
      if (k < plan.length) {
        timer.current = setTimeout(step, s.delay);
      } else {
        timer.current = setTimeout(() => {
          setResult(target);
          setPhase("result");
          setRound((r) => r + 1);
          if (soundRef.current) fanfare();
          buzz([40, 60, 80]);
        }, s.delay);
      }
    };
    step();
  };

  const toggleSound = () => {
    const next = !sound;
    setSound(next);
    saveSoundOn(next);
    if (next) beep(880, 0.06, "triangle", 0.08);
  };

  const decide = () => {
    const c = items[result];
    const fields = c && itemFieldsFromCandidate(c);
    if (fields) onDecide(fields);
  };

  const shown = phase === "result" ? items[result] : active >= 0 ? items[active] : null;
  const shownSub = shown ? subjectOf(shown.subject) : null;

  return (
    <div className="lot-wrap" role="dialog" aria-modal="true" aria-label="くじ引きで学習項目を決める">
      <style>{`
        .lot-wrap { position: fixed; inset: 0; z-index: 1000; overflow-y: auto; -webkit-overflow-scrolling: touch;
          background: radial-gradient(circle at 20% 0%, #FDE68A 0, transparent 45%), radial-gradient(circle at 100% 30%, #FBCFE8 0, transparent 50%), linear-gradient(170deg, #FEF3C7, #EDE9FE 60%, #DBEAFE);
          font-family: ${FONT}; color: #2B2E28;
          padding: max(14px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left)); box-sizing: border-box; }
        .lot-inner { max-width: 560px; margin: 0 auto; min-height: 100%; display: flex; flex-direction: column; gap: 14px; }
        .lot-top { display: flex; align-items: center; gap: 8px; }
        .lot-title { flex: 1; font-size: 22px; font-weight: 900; color: #6D28D9; letter-spacing: .02em; }
        .lot-icon { min-width: 44px; min-height: 44px; border-radius: 999px; border: 2px solid #C4B5FD; background: #fff; font-size: 20px; cursor: pointer; }
        .lot-window { position: relative; overflow: hidden; background: #fff; border: 4px solid #7C3AED; border-radius: 24px; padding: 18px 14px; text-align: center; box-shadow: 0 6px 0 #5B21B6, 0 10px 24px rgba(91,33,182,.25); min-height: 120px; display: flex; flex-direction: column; justify-content: center; }
        .lot-window small { display: block; font-size: 13px; font-weight: 800; color: #7C3AED; margin-bottom: 6px; }
        .lot-big { font-size: clamp(26px, 8.5vw, 40px); font-weight: 900; line-height: 1.25; word-break: break-word; }
        .lot-big .lot-sub { display: inline-block; font-size: .5em; vertical-align: .35em; color: #fff; background: var(--sc); border-radius: 999px; padding: 2px 12px; margin-right: 8px; }
        .lot-window.hit { border-color: #F59E0B; box-shadow: 0 6px 0 #B45309, 0 0 0 6px rgba(245,158,11,.25), 0 12px 30px rgba(180,83,9,.3); animation: lot-pop .5s cubic-bezier(.2,1.6,.4,1); }
        @keyframes lot-pop { 0% { transform: scale(.85); } 100% { transform: scale(1); } }
        .lot-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
        @media (min-width: 520px) { .lot-grid { grid-template-columns: repeat(3, 1fr); } }
        .lot-card { position: relative; background: #fff; border: 3px solid var(--sc); border-radius: 18px; padding: 12px 10px; min-height: 64px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; text-align: center; transition: transform .08s, background .08s; box-shadow: 0 4px 0 rgba(0,0,0,.08); }
        .lot-card b { font-size: 17px; line-height: 1.3; word-break: break-word; }
        .lot-card span { font-size: 12px; font-weight: 800; color: var(--sc); }
        .lot-card.on { background: var(--sc); color: #fff; transform: scale(1.06); box-shadow: 0 0 0 4px #FDE047, 0 6px 16px rgba(0,0,0,.2); z-index: 1; }
        .lot-card.on span { color: #fff; }
        .lot-card.win { animation: lot-blink .5s ease-in-out 3; }
        @keyframes lot-blink { 50% { transform: scale(1.12); } }
        .lot-grid.done .lot-card:not(.win) { opacity: .45; }
        .lot-btns { display: flex; flex-direction: column; gap: 10px; }
        .lot-btn { min-height: 52px; border-radius: 16px; border: 2.5px solid #C4B5FD; background: #fff; color: #5B21B6; font-size: 17px; font-weight: 900; cursor: pointer; font-family: inherit; padding: 8px 14px; }
        .lot-btn:disabled { opacity: .5; cursor: default; }
        .lot-btn.spin { min-height: 68px; font-size: 24px; color: #fff; border: none; background: linear-gradient(180deg, #F472B6, #DB2777); box-shadow: 0 6px 0 #9D174D; }
        .lot-btn.spin:active:not(:disabled) { transform: translateY(4px); box-shadow: 0 2px 0 #9D174D; }
        .lot-btn.go { color: #fff; border: none; background: linear-gradient(180deg, #34D399, #059669); box-shadow: 0 5px 0 #065F46; font-size: 20px; }
        .lot-btn.go:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 2px 0 #065F46; }
        .lot-btn.link { border: none; background: none; min-height: 40px; font-size: 14px; font-weight: 700; text-decoration: underline; color: #6B7280; }
        .lot-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .lot-confetti { position: absolute; inset: 0; pointer-events: none; }
        .lot-confetti i { position: absolute; top: -10%; font-style: normal; font-size: 20px; animation: lot-fall 1.4s ease-in forwards; }
        @keyframes lot-fall { to { transform: translateY(170px) rotate(300deg); opacity: 0; } }
        .lot-editor { background: #fff; border-radius: 18px; border: 2.5px solid #C4B5FD; padding: 14px; display: flex; flex-direction: column; gap: 8px; }
        .lot-editor-head { font-weight: 900; font-size: 17px; color: #5B21B6; }
        .lot-editor-note { font-size: 12.5px; color: #6B7280; line-height: 1.6; }
        .lot-editor-row { display: flex; gap: 6px; align-items: center; }
        .lot-editor-row select { flex: 0 0 auto; width: 7.5em; }
        .lot-editor-row input { flex: 1; min-width: 0; }
        .lot-editor-row select, .lot-editor-row input { box-sizing: border-box; border: 1.5px solid #D8DCD3; border-radius: 10px; padding: 9px 8px; font-size: 16px; font-family: inherit; background: #fff; color: #2B2E28; }
        .lot-x { min-width: 40px; min-height: 40px; border-radius: 10px; border: 1.5px solid #E3B3AA; background: #fff; color: #991B1B; cursor: pointer; font-size: 15px; }
        .lot-add { min-height: 44px; border-radius: 12px; border: 2px dashed #C4B5FD; background: #FAF5FF; color: #6D28D9; font-weight: 800; font-size: 15px; cursor: pointer; font-family: inherit; }
        .lot-err { font-size: 13px; color: #B42318; font-weight: 700; }
        .lot-editor-btns { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 4px; }
        .lot-editor-btns .lot-btn { min-height: 46px; font-size: 16px; }
        .lot-hint { font-size: 12.5px; color: #6B7280; text-align: center; line-height: 1.6; }
      `}</style>
      <div className="lot-inner">
        <div className="lot-top">
          <div className="lot-title">🎲 くじ引き</div>
          <button className="lot-icon" onClick={toggleSound} aria-label={sound ? "効果音を消す" : "効果音を出す"} title={sound ? "効果音 ON" : "効果音 OFF"}>
            {sound ? "🔊" : "🔇"}
          </button>
          <button className="lot-icon" onClick={onClose} aria-label="とじる">✕</button>
        </div>

        {phase === "edit" ? (
          <CandidateEditor
            items={items}
            onCancel={() => setPhase("ready")}
            onReset={() => {
              setSettings(resetLotterySettings(learner));
              setActive(-1);
              setResult(-1);
              setPhase("ready");
            }}
            onSave={(rows) => {
              const s = saveLotterySettings(rows, learner);
              if (!s) return false;
              setSettings(s);
              setActive(-1);
              setResult(-1);
              setPhase("ready");
              return true;
            }}
          />
        ) : (
          <>
            <div className={`lot-window ${phase === "result" ? "hit" : ""}`} key={phase === "result" ? `hit${round}` : "w"} aria-live="polite">
              {phase === "result" && (
                <div className="lot-confetti" aria-hidden="true">
                  {["🎉", "⭐", "🎊", "✨", "🌟", "🎉", "✨", "⭐"].map((e, i) => (
                    <i key={i} style={{ left: `${6 + i * 12}%`, animationDelay: `${(i % 4) * 0.12}s` }}>{e}</i>
                  ))}
                </div>
              )}
              <small>{phase === "result" ? "🎉 きまり！" : phase === "spinning" ? "どれかな…？" : "なにを勉強するか、くじで決めよう！"}</small>
              <div className="lot-big" style={{ "--sc": shownSub && shownSub.color ? shownSub.color : "#7C3AED" }}>
                {shown ? (
                  <>
                    {shownSub && shownSub.id && shown.title !== shownSub.label && <span className="lot-sub">{shownSub.label}</span>}
                    {shown.title}
                  </>
                ) : (
                  "❓❓❓"
                )}
              </div>
            </div>

            <div className={`lot-grid ${phase === "result" ? "done" : ""}`} aria-hidden={phase === "spinning"}>
              {items.map((c, i) => {
                const s = subjectOf(c.subject);
                return (
                  <div
                    key={`${c.subject}|${c.title}`}
                    className={`lot-card ${active === i ? "on" : ""} ${phase === "result" && result === i ? "win" : ""}`}
                    style={{ "--sc": s.color || "#7C3AED" }}
                    title={candidateLabel(c)}
                  >
                    {s.id && c.title !== s.label && <span>{s.label}</span>}
                    <b>{c.title}</b>
                  </div>
                );
              })}
            </div>

            <div className="lot-btns">
              {phase === "result" ? (
                <>
                  <button className="lot-btn go" onClick={decide}>✅ これにする！</button>
                  <button className="lot-btn" onClick={spin}>🔄 もう一回</button>
                </>
              ) : (
                <button className="lot-btn spin" onClick={spin} disabled={phase === "spinning"}>
                  {phase === "spinning" ? "まわっています…" : "🎲 くじを引く！"}
                </button>
              )}
              <div className="lot-row">
                <button className="lot-btn" onClick={() => setPhase("edit")} disabled={phase === "spinning"}>✎ 候補を編集</button>
                <button className="lot-btn" onClick={onClose} disabled={phase === "spinning"}>やめる</button>
              </div>
              <div className="lot-hint">「これにする！」で、決まった分類と項目名がスケジュールに入ります。開始・終了や状態はいつもどおり使えます。</div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
