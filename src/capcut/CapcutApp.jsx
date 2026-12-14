/* ============================================================
   CapCut 学習（トップの 1 枚のカード。v1.79.0〜、ZY と Guest）

   画面（中国語）：
   - 目次：2.1 功能介绍 ／ 2.2 如何使用・编辑 の章カード、全体の進み具合、参照した公式ページ、バックアップ
   - 章：節ごとに本文・どこにあるか（桌面版／手机版／网页版）・用途・小技巧、「学过了」チェック
   - 確認クイズ：章ごとに数問。1 問ごとに正誤と解説。結果は記録（最高点）と勉強履歴に残す
   見た目は Claude勉強の考前准备（claudeCert/CertPrep.jsx）にそろえてある。記録は progress.js。
   ============================================================ */

import React, { useMemo, useRef, useState } from "react";
import DATA from "../data/capcut/capcut.json";
import { recordStudy, newStudySession } from "../studyLog";
import { getLearner } from "../learner";
import {
  loadState, saveState, toggleSection, recordQuiz, chapterProgress, overallProgress, shuffleChoices,
  buildBackup, parseBackup, mergeStates, backupFileName, STUDY_APP, PASS_RATE,
} from "./progress";

const ACCENT = "#E0457B";
const PLATFORM_LABELS = { desktop: "桌面版", mobile: "手机版", web: "网页版" };

function Bar({ done, total }) {
  return (
    <div className="ck-bar">
      <span style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
    </div>
  );
}

/** 時間線の簡単な図（自作）。素材区・预览・时间线の位置関係だけを示す */
function LayoutDiagram() {
  return (
    <svg className="ck-diagram" viewBox="0 0 320 150" role="img" aria-label="CapCut 桌面版界面示意图（自制）">
      <rect x="2" y="2" width="316" height="146" rx="8" fill="#fff" stroke="#D1D5DB" />
      <rect x="10" y="10" width="95" height="70" rx="4" fill="#FDE7EF" />
      <text x="57" y="49" textAnchor="middle" fontSize="11" fill="#9D174D">素材・功能</text>
      <rect x="112" y="10" width="110" height="70" rx="4" fill="#1F2937" />
      <text x="167" y="49" textAnchor="middle" fontSize="11" fill="#F9FAFB">预览 Player</text>
      <rect x="229" y="10" width="81" height="70" rx="4" fill="#EEF2FF" />
      <text x="269" y="49" textAnchor="middle" fontSize="11" fill="#3730A3">属性面板</text>
      <rect x="10" y="88" width="300" height="54" rx="4" fill="#F3F4F6" />
      <rect x="40" y="94" width="90" height="10" rx="2" fill="#FBBF24" />
      <rect x="40" y="108" width="200" height="12" rx="2" fill="#60A5FA" />
      <rect x="60" y="124" width="220" height="10" rx="2" fill="#34D399" />
      <line x1="150" y1="88" x2="150" y2="142" stroke="#fff" strokeWidth="2" />
      <line x1="150" y1="88" x2="150" y2="142" stroke="#111827" strokeWidth="1" />
      <text x="16" y="102" fontSize="8" fill="#6B7280">文字</text>
      <text x="16" y="117" fontSize="8" fill="#6B7280">主轨</text>
      <text x="16" y="132" fontSize="8" fill="#6B7280">音频</text>
      <text x="154" y="98" fontSize="8" fill="#111827">播放头</text>
    </svg>
  );
}

function Section({ sec, done, onToggle }) {
  return (
    <section className={`ck-section${done ? " is-done" : ""}`} data-testid={`sec-${sec.id}`}>
      <h3 className="ck-h3">{sec.title}</h3>
      {sec.id === "basics-ui" && <LayoutDiagram />}
      {sec.body && <p className="ck-body">{sec.body}</p>}
      {sec.where && (
        <dl className="ck-where">
          {Object.entries(sec.where).map(([k, v]) => (
            <div key={k} className="ck-where-row">
              <dt>{PLATFORM_LABELS[k] || k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {sec.steps && (
        <ol className="ck-steps">
          {sec.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
      {sec.facts && (
        <dl className="ck-facts">
          {sec.facts.map((f) => (
            <div key={f.label} className="ck-fact">
              <dt>{f.label}</dt>
              <dd>{f.text}</dd>
            </div>
          ))}
        </dl>
      )}
      {sec.uses && (
        <p className="ck-uses">
          <b>用途：</b>
          {sec.uses.join(" ／ ")}
        </p>
      )}
      {sec.tips && (
        <ul className="ck-tips">
          {sec.tips.map((t, i) => (
            <li key={i}>💡 {t}</li>
          ))}
        </ul>
      )}
      {sec.note && <p className="ck-note">⚠ {sec.note}</p>}
      <label className={`ck-learned${done ? " is-on" : ""}`}>
        <input type="checkbox" checked={done} onChange={onToggle} data-testid={`learn-${sec.id}`} />
        {done ? "✅ 学过了" : "学过了（勾选）"}
      </label>
    </section>
  );
}

function Quiz({ chapter, onFinish, onBack }) {
  const questions = useMemo(() => chapter.quiz.map((q) => shuffleChoices(q)), [chapter]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState(null);
  const [correct, setCorrect] = useState(0);
  const [finished, setFinished] = useState(false);
  const started = useRef(false);
  const q = questions[i];

  const pick = (idx) => {
    if (picked != null) return;
    if (!started.current) {
      newStudySession();
      started.current = true;
    }
    const ok = idx === q.answer;
    setPicked(idx);
    if (ok) setCorrect((n) => n + 1);
    recordStudy(STUDY_APP, chapter.title, ok, ok ? null : { q: q.q, a: q.choices[idx], c: q.choices[q.answer] });
  };

  const next = () => {
    if (i + 1 < questions.length) {
      setI(i + 1);
      setPicked(null);
    } else {
      setFinished(true);
      onFinish(correct, questions.length);
    }
  };

  if (finished) {
    const pass = correct / questions.length >= PASS_RATE;
    return (
      <div className="ck-quiz" data-testid="quiz-result">
        <div className="ck-score">
          {correct} / {questions.length}
        </div>
        <p className="ck-body" style={{ textAlign: "center" }}>
          {pass ? "🎉 合格！这一章的测验通过了。" : `再复习一下，答对 ${Math.ceil(questions.length * PASS_RATE)} 题以上就算通过。`}
        </p>
        <button className="ck-btn" onClick={onBack}>
          返回本章
        </button>
      </div>
    );
  }

  return (
    <div className="ck-quiz" data-testid="quiz">
      <div className="ck-quiz-head">
        第 {i + 1} 题 / 共 {questions.length} 题
      </div>
      <p className="ck-q">{q.q}</p>
      <div className="ck-choices">
        {q.choices.map((c, idx) => {
          let cls = "ck-choice";
          if (picked != null && idx === q.answer) cls += " is-right";
          else if (picked === idx) cls += " is-wrong";
          return (
            <button key={idx} className={cls} onClick={() => pick(idx)} disabled={picked != null} data-testid={`choice-${idx}`} data-correct={idx === q.answer ? "1" : "0"}>
              {c}
            </button>
          );
        })}
      </div>
      {picked != null && (
        <>
          <p className={`ck-judge${picked === q.answer ? " is-right" : " is-wrong"}`}>{picked === q.answer ? "⭕ 正确" : "❌ 不对"}</p>
          <p className="ck-explain">{q.explain}</p>
          <button className="ck-btn" onClick={next} data-testid="quiz-next">
            {i + 1 < questions.length ? "下一题" : "看结果"}
          </button>
        </>
      )}
    </div>
  );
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
    <div className="ck-backup">
      <b>💾 学习记录备份</b>
      <div className="ck-backup-row">
        <button className="ck-mini" onClick={exportIt}>
          导出
        </button>
        <button className="ck-mini" onClick={() => fileRef.current && fileRef.current.click()}>
          读取
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={importIt} />
      </div>
      {msg && <div className="ck-backup-msg">{msg}</div>}
      <div className="ck-backup-msg">记录按学习者分开保存；开启 GitHub 同期时也会一起同步。</div>
    </div>
  );
}

export default function CapcutApp({ onExitApp }) {
  const [state, setState] = useState(() => loadState());
  const [chapterId, setChapterId] = useState(null);
  const [quizOn, setQuizOn] = useState(false);
  const chapters = DATA.chapters;
  const chapter = chapters.find((c) => c.id === chapterId) || null;
  const all = overallProgress(chapters, state);

  const setAndSave = (next) => {
    setState(next);
    try {
      saveState(next);
    } catch (e) {
      // 保存できなくても画面は動かす
    }
  };

  const openChapter = (id) => {
    setChapterId(id);
    setQuizOn(false);
    window.scrollTo(0, 0);
  };

  let content;
  if (chapter && quizOn) {
    content = (
      <>
        <button className="ck-back" onClick={() => setQuizOn(false)}>
          ← 返回「{chapter.title}」
        </button>
        <h1 className="ck-title">
          {chapter.icon} {chapter.title}・确认测验
        </h1>
        <Quiz chapter={chapter} onFinish={(c, t) => setAndSave(recordQuiz(state, chapter.id, c, t))} onBack={() => setQuizOn(false)} />
      </>
    );
  } else if (chapter) {
    const p = chapterProgress(chapter, state);
    const idx = chapters.indexOf(chapter);
    const nextCh = chapters[idx + 1];
    content = (
      <>
        <button className="ck-back" onClick={() => setChapterId(null)}>
          ← 目录
        </button>
        <div className="ck-eyebrow">{DATA.parts.find((x) => x.id === chapter.part).title}</div>
        <h1 className="ck-title">
          {chapter.icon} {chapter.title}
        </h1>
        <p className="ck-sub">{chapter.lead}</p>
        <div className="ck-progress">
          已学 {p.learned}/{p.sections} 节　测验 {p.quiz ? `最高 ${p.quiz.best}/${p.quiz.total}${p.passed ? " ✅" : ""}` : "未做"}
          <Bar done={p.learned + (p.passed ? 1 : 0)} total={p.sections + 1} />
        </div>
        {chapter.sections.map((sec) => (
          <Section key={sec.id} sec={sec} done={!!state.sections[sec.id]} onToggle={() => setAndSave(toggleSection(state, sec.id))} />
        ))}
        <button className="ck-btn ck-btn-quiz" onClick={() => setQuizOn(true)} data-testid="start-quiz">
          📝 做确认测验（{chapter.quiz.length} 题）
        </button>
        {nextCh && (
          <button className="ck-btn ck-btn-ghost" onClick={() => openChapter(nextCh.id)}>
            下一章：{nextCh.icon} {nextCh.title} →
          </button>
        )}
      </>
    );
  } else {
    content = (
      <>
        <button className="ck-back" onClick={onExitApp}>
          他のアプリへ
        </button>
        <div className="ck-head">
          <div className="ck-eyebrow">{DATA.meta.eyebrow}</div>
          <h1 className="ck-title">🎬 {DATA.meta.title}</h1>
          <div className="ck-under" />
          <p className="ck-sub">{DATA.meta.lead}</p>
        </div>
        <div className="ck-progress" data-testid="overall">
          全体进度 {all.pct}%（完成 {all.chaptersDone}/{all.chapters} 章）
          <Bar done={all.done} total={all.total} />
        </div>
        <div className="ck-notebox">{DATA.meta.platformNote}</div>
        {DATA.parts.map((part) => (
          <div key={part.id} className="ck-part">
            <h2 className="ck-h2">{part.title}</h2>
            <p className="ck-sub" style={{ textAlign: "left" }}>
              {part.lead}
            </p>
            {chapters
              .filter((c) => c.part === part.id)
              .map((c) => {
                const p = chapterProgress(c, state);
                return (
                  <button key={c.id} className={`ck-card${p.done ? " is-done" : ""}`} onClick={() => openChapter(c.id)} data-testid={`chapter-${c.id}`}>
                    <div className="ck-card-top">
                      <span className="ck-card-title">
                        {c.icon} {c.title}
                      </span>
                      <span className="ck-card-badge">{p.done ? "✅ 完成" : ""}</span>
                    </div>
                    <div className="ck-card-lead">{c.lead}</div>
                    <div className="ck-card-stat">
                      已学 {p.learned}/{p.sections} 节 ・ 测验 {p.quiz ? `${p.quiz.best}/${p.quiz.total}` : "未做"}
                    </div>
                  </button>
                );
              })}
          </div>
        ))}
        <BackupPanel state={state} setAndSave={setAndSave} />
        <div className="ck-meta">
          <p>{DATA.meta.paidNote}</p>
          <p>
            <b>参考的官方页面</b>（确认日 {DATA.meta.checkedAt}，只参考说明文字，没有使用官方截图）：
          </p>
          <ul>
            {DATA.meta.sources.map((s) => (
              <li key={s.url}>
                <a href={s.url} target="_blank" rel="noopener noreferrer">
                  {s.label} ↗
                </a>
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  }

  return (
    <div className="ck-root">
      <style>{`
        .ck-root { min-height: 100vh; background: #F7F6F2; font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', 'PingFang SC', sans-serif; color: #2A2E27; padding: 24px 14px 70px; }
        .ck-inner { max-width: 760px; margin: 0 auto; }
        .ck-back { font-size: 13px; color: #6B7280; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; background: none; border: none; padding: 0; }
        .ck-head { text-align: center; margin: 12px 0 16px; }
        .ck-eyebrow { font-size: 11px; letter-spacing: 2px; color: #9AA093; font-weight: 700; margin-top: 10px; }
        .ck-title { font-family: 'Shippori Mincho', serif; font-size: 24px; margin: 8px 0 4px; }
        .ck-head .ck-title { font-size: 28px; }
        .ck-under { width: 40px; height: 3px; background: ${ACCENT}; margin: 0 auto; }
        .ck-sub { font-size: 12.5px; color: #6B7280; line-height: 1.7; margin: 8px 0 12px; }
        .ck-head .ck-sub { max-width: 560px; margin: 12px auto 0; }
        .ck-progress { font-size: 12.5px; color: #4B5563; margin-bottom: 12px; }
        .ck-bar { height: 6px; border-radius: 3px; background: #E5E7EB; overflow: hidden; margin-top: 4px; }
        .ck-bar > span { display: block; height: 100%; background: #5B8C5A; }
        .ck-notebox { font-size: 12px; color: #6B7280; line-height: 1.7; background: #fff; border: 1px dashed #D1D5DB; border-radius: 8px; padding: 8px 10px; margin-bottom: 12px; }
        .ck-part { margin-top: 18px; }
        .ck-h2 { font-size: 18px; margin: 0; color: ${ACCENT}; }
        .ck-card { display: block; width: 100%; text-align: left; font: inherit; color: inherit; border: 2px solid ${ACCENT}; border-radius: 12px; padding: 12px 14px; background: #fff; cursor: pointer; margin-bottom: 10px; }
        .ck-card:hover { box-shadow: 0 4px 12px rgba(0,0,0,0.08); transform: translateY(-1px); }
        .ck-card.is-done { border-color: #5B8C5A; }
        .ck-card-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
        .ck-card-title { font-size: 16px; font-weight: 800; }
        .ck-card-badge { font-size: 11.5px; font-weight: 800; color: #5B8C5A; white-space: nowrap; }
        .ck-card-lead { font-size: 12px; color: #6B7280; margin-top: 4px; line-height: 1.6; }
        .ck-card-stat { font-size: 11.5px; color: #4B5563; margin-top: 6px; }
        .ck-section { background: #fff; border: 1px solid #E5E7EB; border-radius: 12px; padding: 12px 14px; margin-bottom: 12px; }
        .ck-section.is-done { border-color: #5B8C5A88; }
        .ck-h3 { font-size: 15.5px; margin: 0 0 6px; }
        .ck-body { font-size: 13.5px; line-height: 1.8; margin: 0 0 8px; }
        .ck-diagram { width: 100%; max-width: 420px; display: block; margin: 4px auto 10px; }
        .ck-where, .ck-facts { margin: 0 0 8px; }
        .ck-where-row, .ck-fact { display: grid; grid-template-columns: 64px 1fr; gap: 8px; font-size: 12.5px; line-height: 1.7; padding: 5px 0; border-top: 1px solid #F3F4F6; }
        .ck-fact { grid-template-columns: 92px 1fr; }
        .ck-where-row dt, .ck-fact dt { font-weight: 800; color: ${ACCENT}; word-break: break-word; }
        .ck-where-row dd, .ck-fact dd { margin: 0; word-break: break-word; }
        .ck-steps { padding-left: 20px; margin: 0 0 8px; font-size: 13px; line-height: 1.8; }
        .ck-steps li { margin-bottom: 4px; }
        .ck-uses { font-size: 12.5px; color: #374151; margin: 0 0 6px; line-height: 1.7; }
        .ck-tips { list-style: none; padding: 0; margin: 0 0 6px; font-size: 12.5px; color: #4B5563; line-height: 1.7; }
        .ck-note { font-size: 12px; color: #92400E; background: #FFFBEB; border-radius: 6px; padding: 6px 8px; margin: 4px 0 6px; line-height: 1.7; }
        .ck-learned { display: flex; align-items: center; gap: 8px; margin-top: 8px; padding: 8px 10px; border-radius: 10px; border: 2px solid #5B8C5A; color: #5B8C5A; font-weight: 800; font-size: 14px; cursor: pointer; }
        .ck-learned input { width: 18px; height: 18px; }
        .ck-learned.is-on { background: #5B8C5A; color: #fff; }
        .ck-btn { display: block; width: 100%; margin-top: 12px; padding: 12px; border-radius: 10px; border: 2px solid ${ACCENT}; background: ${ACCENT}; color: #fff; font-weight: 800; cursor: pointer; font-size: 15px; }
        .ck-btn-ghost { background: #fff; color: ${ACCENT}; }
        .ck-quiz { background: #fff; border: 1px solid #E5E7EB; border-radius: 12px; padding: 14px; margin-top: 12px; }
        .ck-quiz-head { font-size: 12px; color: #6B7280; font-weight: 700; }
        .ck-q { font-size: 15.5px; font-weight: 800; line-height: 1.7; margin: 8px 0 10px; }
        .ck-choices { display: flex; flex-direction: column; gap: 8px; }
        .ck-choice { text-align: left; font: inherit; font-size: 14px; padding: 12px; border-radius: 10px; border: 2px solid #E5E7EB; background: #fff; cursor: pointer; color: inherit; line-height: 1.6; }
        .ck-choice:hover:not(:disabled) { border-color: ${ACCENT}; }
        .ck-choice:disabled { cursor: default; }
        .ck-choice.is-right { border-color: #5B8C5A; background: #ECFDF5; }
        .ck-choice.is-wrong { border-color: #DC2626; background: #FEF2F2; }
        .ck-judge { font-weight: 800; margin: 12px 0 4px; }
        .ck-judge.is-right { color: #5B8C5A; }
        .ck-judge.is-wrong { color: #DC2626; }
        .ck-explain { font-size: 13px; line-height: 1.7; color: #374151; margin: 0; }
        .ck-score { font-size: 40px; font-weight: 800; text-align: center; color: ${ACCENT}; }
        .ck-backup { background: #fff; border: 1px solid #E5E7EB; border-radius: 12px; padding: 12px 14px; margin-top: 18px; font-size: 13px; }
        .ck-backup-row { display: flex; gap: 8px; margin-top: 8px; }
        .ck-mini { flex: 1; padding: 8px; border-radius: 8px; border: 1.5px solid #6B7280; background: #fff; font-weight: 700; cursor: pointer; }
        .ck-backup-msg { font-size: 11.5px; color: #6B7280; margin-top: 6px; }
        .ck-meta { font-size: 12px; color: #6B7280; line-height: 1.7; margin-top: 18px; }
        .ck-meta ul { padding-left: 18px; margin: 4px 0; }
        .ck-meta a { color: #1D4ED8; word-break: break-word; }
      `}</style>
      <div className="ck-inner">{content}</div>
    </div>
  );
}
