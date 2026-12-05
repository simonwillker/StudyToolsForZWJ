import React, { useEffect, useMemo, useRef, useState } from "react";
import { newStudySession } from "./studyLog";
import {
  AVAILABLE_GRADES,
  coursesOfGrade,
  getCourse,
  findUnit,
  peekUnit,
  loadUnit,
  checkAnswer,
  isAnswerEmpty,
  choiceOrder,
} from "./sapixSubjects";
import { LEVEL_COLOR, shortDate, RichText, Figure, AnswerInput, AnswerText } from "./sapixParts.jsx";
import SapixTest, { loadUnits, TestTrend, TestHistory } from "./SapixTest.jsx";
import { dueMistakes, mistakeSummary, mistakeCountByUnit, loadTestResults, REVIEW_INTERVALS, GRADUATE_STREAK, missDetail } from "./sapixStudy";
import {
  recordAnswer,
  recordRun,
  getUnitStats,
  accuracyPercent,
  getReviewIds,
  getStreak,
  getTodayStats,
  resetProgress,
} from "./sapixProgress";
import { downloadBackup, parseBackup, applyBackup, describeBackup } from "./sapixBackup";

/* ============================================================
   Sapix：学年 → 科目 → 単元

   トップ画面のカードは「Sapix」1 枚。中で学年（1〜6年のうちデータが
   あるもの）→ 科目（算数・国語・理科・社会・英語のうちデータがあるもの）
   を選び、科目の画面（SapixCourse）で単元一覧 → 単元を選んで20問 →
   1問ずつ答え合わせと解説 → 結果 → まちがえた問題だけもう一度、の流れ。
   見た目と操作は Claude 認定（claudeCert/CertApp.jsx）にそろえてある。
   問題データは src/data/sapix/g<学年>/<科目>/（スキーマは各フォルダの README.md）。
   ============================================================ */

const APP_VERSION = __APP_VERSION__;
const BUILD_DATE = __BUILD_DATE__;

/** 単元をまたぐ出題（今日の復習・まとめテストの解き直し）では、問題に _unit（単元 id）がつく。
 *  unitsData：{ 単元: { questions, passages } }。1 単元のときは passages だけでよい。 */
function Quiz({ subject, unit, questions, passages, unitsData, review, logLabel, onFinish, onExit }) {
  const [index, setIndex] = useState(0);
  const [input, setInput] = useState({});
  const [result, setResult] = useState(null); // { ok, reason }
  const [wrongIds, setWrongIds] = useState([]);
  const [score, setScore] = useState(0);
  const topRef = useRef(null);

  const q = questions[index];
  const total = questions.length;
  const qUnit = q._unit ? findUnit(subject, q._unit) : unit;
  // 選択肢の並びは問題ごとに1回だけ決める（答え合わせの前後で入れかわらないように）
  const order = useMemo(() => (q.type === "choice" ? choiceOrder(subject, q) : []), [q, subject]);
  const qPassages = q._unit && unitsData && unitsData[q._unit] ? unitsData[q._unit].passages || {} : passages || {};
  const passage = q.passage ? qPassages[q.passage] : null;
  const [showPassage, setShowPassage] = useState(true);

  // 勉強履歴：出題が始まるたびに新しい回
  useEffect(() => {
    newStudySession();
  }, [questions]);

  useEffect(() => {
    if (topRef.current && topRef.current.scrollIntoView) topRef.current.scrollIntoView({ block: "start" });
  }, [index]);

  const submit = () => {
    if (result || isAnswerEmpty(q, input)) return;
    const r = checkAnswer(q, input);
    setResult(r);
    recordAnswer(subject, qUnit.id, q.id, r.ok, review, logLabel, r.ok ? null : missDetail(q, input));
    if (r.ok) setScore((s) => s + 1);
    else setWrongIds((w) => [...w, q.id]);
  };

  const next = () => {
    if (index + 1 >= total) {
      onFinish({ score, total, wrongIds });
      return;
    }
    setIndex(index + 1);
    setInput({});
    setResult(null);
  };

  return (
    <div className="sm-quiz" ref={topRef}>
      <div className="sm-quiz-head">
        <span>{index + 1} / {total} 問{review ? "（復習）" : ""}</span>
        <span className="sm-quiz-head-right">
          <span className="sm-level" style={{ "--c": LEVEL_COLOR[q.level] }}>{q.level}</span>
          <span style={{ color: qUnit.color }}>{qUnit.label}</span>
        </span>
      </div>
      <div className="sm-progress-bar"><div style={{ width: `${(index / total) * 100}%`, background: qUnit.color }} /></div>

      {passage && (
        <div className="sm-passage">
          <button className="sm-passage-head" onClick={() => setShowPassage((v) => !v)} aria-expanded={showPassage}>
            <span>📖 本文「{passage.title}」</span>
            <span className="sm-passage-toggle">{showPassage ? "とじる ▲" : "ひらく ▼"}</span>
          </button>
          {showPassage && <div className="sm-passage-text">{passage.text}</div>}
        </div>
      )}
      <div className="sm-stem"><RichText text={q.q} fractions={subject.fractions} /></div>
      <Figure q={q} />

      <AnswerInput q={q} order={order} input={input} setInput={setInput} disabled={!!result} onEnter={result ? next : submit} />

      {result && (
        <div className={`sm-judge ${result.ok ? "ok" : "ng"}`}>
          <div className="sm-judge-title">{result.ok ? "⭕ 正解！" : "❌ ざんねん"}</div>
          {result.reason && <div className="sm-judge-reason">{result.reason}</div>}
          <div className="sm-judge-answer">正解：<AnswerText q={q} /></div>
          <div className="sm-explain-title">{subject.fractions ? "解き方" : "解説"}</div>
          <div className="sm-explain"><RichText text={q.explain} fractions={subject.fractions} /></div>
        </div>
      )}

      <div className="sm-quiz-foot">
        <button className="sm-btn-ghost" onClick={onExit}>やめる</button>
        {result ? (
          <button className="sm-btn" style={{ "--c": qUnit.color }} onClick={next}>
            {index + 1 >= total ? "結果を見る" : "次の問題"}
          </button>
        ) : (
          <button className="sm-btn" style={{ "--c": qUnit.color }} onClick={submit} disabled={isAnswerEmpty(q, input)}>
            答え合わせ
          </button>
        )}
      </div>
    </div>
  );
}

function Result({ unit, run, questions, review, onRetryWrong, onBack }) {
  const pct = Math.round((run.score / run.total) * 100);
  const wrong = questions.filter((q) => run.wrongIds.includes(q.id));
  const msg = pct === 100 ? "全問正解！すばらしい！" : pct >= 80 ? "よくできました。まちがえた問題を見直そう。" : pct >= 50 ? "あと少し。解き方を読んでからもう一度やってみよう。" : "解説を読んで、まちがえた問題からやり直そう。";
  return (
    <div className="sm-result">
      <div className="sm-result-unit" style={{ color: unit.color }}>{unit.label}</div>
      <div className="sm-result-pct" style={{ color: unit.color }}>{pct}%</div>
      <div className="sm-result-sub">{run.total}問中 {run.score}問 正解</div>
      <div className="sm-result-note">
        {msg}
        {run.wrongIds.length > 0 && <><br />まちがえた問題は錯題本に入り、あした「今日の復習」に出ます。</>}
        {review && <><br />復習は、期限が来てから正解すると間があき、2回続けて正解すると錯題本から外れます。</>}
      </div>
      {wrong.length > 0 && (
        <div className="sm-wrong-list">
          <div className="sm-sub-head" style={{ margin: "0 0 6px" }}>まちがえた問題</div>
          {wrong.map((q) => (
            <div className="sm-wrong-row" key={q.id}>
              <span className="sm-level" style={{ "--c": LEVEL_COLOR[q.level] }}>{q.level}</span>
              <span className="sm-wrong-q">{q.q.replace(/\n/g, " ")}</span>
            </div>
          ))}
        </div>
      )}
      <div className="sm-result-btns">
        {wrong.length > 0 && (
          <button className="sm-btn" style={{ "--c": "#C8323D" }} onClick={() => onRetryWrong(wrong)}>
            まちがえた {wrong.length} 問だけもう一度
          </button>
        )}
        <button className="sm-btn-ghost" onClick={onBack}>単元一覧にもどる</button>
      </div>
    </div>
  );
}

function SapixCourse({ subject, onBack, onExitApp }) {
  const ACCENT = subject.accent;
  const [screen, setScreen] = useState("units"); // units | unit | quiz | result | progress | test | todayLoading
  const [unitId, setUnitId] = useState(null);
  const [unitData, setUnitData] = useState(null); // { questions（単元の全20問）, passages（読解の本文） }
  const [loadError, setLoadError] = useState(false);
  const [session, setSession] = useState(null); // { questions, review, unitsData?, title? }
  const [run, setRun] = useState(null);
  const [, setNonce] = useState(0);
  const [backupMsg, setBackupMsg] = useState(null);
  const backupInputRef = useRef(null);

  const unit = unitId ? findUnit(subject, unitId) : null;
  // 単元をまたぐ出題（今日の復習・テストの解き直し）では、見出しに使う仮の「単元」
  const crossUnit = session && session.title ? { id: null, label: session.title, color: ACCENT } : null;
  const questions = unitData ? unitData.questions : null;

  useEffect(() => {
    if (!unitId) return;
    const cached = peekUnit(subject, unitId);
    if (cached) {
      setUnitData(cached);
      return;
    }
    setUnitData(null);
    setLoadError(false);
    loadUnit(subject, unitId)
      .then(setUnitData)
      .catch(() => setLoadError(true));
  }, [subject, unitId]);

  const openUnit = (id) => {
    setUnitId(id);
    setScreen("unit");
  };

  const start = (qs, review) => {
    setSession({ id: Date.now(), questions: qs, review });
    setRun(null);
    setScreen("quiz");
  };

  /** 単元をまたいで出題する（今日の復習・まとめテストの解き直し） */
  const startCross = (qs, unitsData, title, review = true) => {
    setSession({ id: Date.now(), questions: qs, review, unitsData, title });
    setRun(null);
    setScreen("quiz");
  };

  /** 今日の復習：期限の来た錯題を、その単元の問題ファイルから集めて出す */
  const startToday = () => {
    const due = dueMistakes(subject);
    if (!due.length) return;
    setLoadError(false);
    setScreen("todayLoading");
    const ids = [...new Set(due.map((d) => d.unitId))].filter((id) => findUnit(subject, id));
    loadUnits(subject, ids)
      .then((unitsData) => {
        const qs = due
          .map((d) => {
            const found = unitsData[d.unitId] && unitsData[d.unitId].questions.find((x) => x.id === d.id);
            return found ? { ...found, _unit: d.unitId } : null;
          })
          .filter(Boolean);
        if (!qs.length) {
          setScreen("units");
          return;
        }
        startCross(qs, unitsData, "今日の復習");
      })
      .catch(() => setLoadError(true));
  };

  const finish = (r) => {
    // 通しの20問だけを「前回の点数」として残す（復習は数が少ないので混ぜない）
    if (!session.review && !session.title && unit && r.total === (questions || []).length) recordRun(subject, unit.id, r.score, r.total);
    setRun(r);
    setScreen("result");
  };

  const handleBackupExport = () => {
    const d = downloadBackup();
    setBackupMsg({ kind: "ok", text: `${d.attempted}問ぶんの記録を書き出しました。ファイルを安全な場所に保存してください。` });
  };

  const handleBackupImport = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // 同じファイルを続けて選べるようにする
    if (!file) return;
    const result = parseBackup(await file.text());
    if (!result.ok) {
      setBackupMsg({ kind: "ng", text: result.error });
      return;
    }
    const d = describeBackup(result.backup);
    const when = d.exportedAt ? new Date(d.exportedAt).toLocaleDateString() : "日付不明";
    const okToApply = window.confirm(
      `${when} のバックアップです。\n\n` +
        `・解いた問題　${d.attempted}問（正解 ${d.correct}問）\n` +
        (d.subjects.length ? `・学年・科目　${d.subjects.join("、")}\n` : "") +
        `・学習した日数　${d.days}日\n` +
        `・錯題本（復習）　${d.reviewCount}問\n` +
        `・まとめテスト　${d.tests}回\n\n` +
        `今この端末にある、バックアップに入っている学年・科目の Sapix の記録は、これで置き換えられます。よろしいですか？`
    );
    if (!okToApply) return;
    applyBackup(result.backup);
    window.location.reload();
  };

  /* 学習記録は localStorage から毎回読む（解いた直後の画面に古い値が残らないように） */
  const byUnit = screen === "units" || screen === "progress" ? mistakeCountByUnit(subject) : {};
  const allStats = screen === "units" || screen === "progress" ? subject.units.map((u) => ({ u, s: getUnitStats(subject, u.id), review: byUnit[u.id] || 0 })) : [];
  const mSum = screen === "units" || screen === "progress" ? mistakeSummary(subject) : null;
  const lastTest = screen === "units" ? loadTestResults(subject)[0] || null : null;
  const totalAttempted = allStats.reduce((n, x) => n + x.s.attempted, 0);

  return (
    <div className="sm-app">
      <style>{`
        .sm-app { min-height: 100vh; background: #F7F6F2; font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif; color: #2A2E27; padding: 28px 16px 60px; }
        .sm-inner { max-width: 720px; margin: 0 auto; }
        .sm-top-nav { display: flex; justify-content: space-between; align-items: center; max-width: 720px; margin: 0 auto 12px; }
        .sm-version { font-size: 11px; color: #9AA093; font-weight: 700; display: flex; flex-direction: column; align-items: flex-end; line-height: 1.3; }
        .sm-version span:last-child { font-weight: 400; }
        .sm-back-link { font-size: 13px; color: #6B7280; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; background: none; border: none; padding: 0; }
        .sm-title-block { text-align: center; margin-bottom: 20px; }
        .sm-eyebrow { font-size: 11px; letter-spacing: 2px; color: #9AA093; font-weight: 700; }
        .sm-serif { font-family: 'Shippori Mincho', serif; font-size: 28px; margin: 6px 0; }
        .sm-under { width: 40px; height: 3px; background: ${ACCENT}; margin: 0 auto; }
        .sm-lead { font-size: 12.5px; color: #6B7280; line-height: 1.7; max-width: 560px; margin: 12px auto 0; }

        .sm-facts { max-width: 720px; margin: 20px auto 0; display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
        @media (max-width: 480px) { .sm-facts { grid-template-columns: repeat(2, 1fr); } }
        .sm-fact { background: #fff; border: 1px solid #E4E2DA; border-radius: 8px; padding: 10px; text-align: center; }
        .sm-fact-num { font-size: 18px; font-weight: 800; color: ${ACCENT}; }
        .sm-fact-label { font-size: 10.5px; color: #9AA093; margin-top: 2px; }

        .sm-sub-head { font-size: 13px; font-weight: 800; color: #6B7280; max-width: 720px; margin: 24px auto 8px; display: flex; align-items: center; gap: 8px; }
        .sm-cat-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--c); display: inline-block; }
        .sm-unit-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; max-width: 720px; margin: 0 auto; }
        .sm-unit-card { border: 2px solid var(--c); border-radius: 10px; padding: 12px 14px; text-align: left; background: #fff; cursor: pointer; min-height: 84px; }
        .sm-unit-card:hover { transform: translateY(-1px); box-shadow: 0 3px 8px rgba(0,0,0,0.07); }
        .sm-unit-label { font-size: 15.5px; font-weight: 800; color: var(--c); line-height: 1.4; }
        .sm-unit-stat { font-size: 11.5px; color: #6B7280; margin-top: 6px; line-height: 1.6; }
        .sm-unit-review { color: #C8323D; font-weight: 700; }
        .sm-bar { height: 4px; background: #EDEBE3; border-radius: 2px; margin-top: 8px; overflow: hidden; }
        .sm-bar > div { height: 100%; background: var(--c); }

        .sm-unit-box { max-width: 720px; margin: 0 auto; background: #fff; border: 2px solid var(--c); border-radius: 10px; padding: 16px 18px; }
        .sm-unit-box-title { font-size: 20px; font-weight: 800; color: var(--c); }
        .sm-unit-box-desc { font-size: 12.5px; color: #6B7280; line-height: 1.8; margin: 6px 0 14px; }
        .sm-start-btns { display: flex; flex-direction: column; gap: 10px; }
        .sm-big-btn { border: none; background: var(--c); color: #fff; border-radius: 10px; padding: 16px; font-weight: 800; font-size: 16px; cursor: pointer; width: 100%; }
        .sm-big-btn.outline { background: #fff; color: #C8323D; border: 2px solid #C8323D; }
        .sm-big-btn:disabled { background: #D8D5CB; cursor: default; }
        .sm-level-row { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 12px; }
        .sm-item-dots { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 10px; }
        .sm-item-dot { width: 26px; height: 26px; border-radius: 6px; font-size: 11px; display: flex; align-items: center; justify-content: center; border: 1px solid #D8D5CB; color: #9AA093; background: #fff; }
        .sm-item-dot.o { background: #EAF3EC; border-color: #7DB592; color: #1F6B45; font-weight: 700; }
        .sm-item-dot.x { background: #FCF2F2; border-color: #E2A0A5; color: #C8323D; font-weight: 700; }

        .sm-quiz { max-width: 720px; margin: 0 auto; scroll-margin-top: 12px; }
        .sm-quiz-head { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; color: #9AA093; font-weight: 700; margin-bottom: 8px; }
        .sm-quiz-head-right { display: flex; align-items: center; gap: 8px; }
        .sm-level { display: inline-block; font-size: 11px; font-weight: 800; color: var(--c); border: 1.5px solid var(--c); border-radius: 999px; padding: 1px 8px; background: #fff; white-space: nowrap; }
        .sm-progress-bar { height: 4px; background: #EDEBE3; border-radius: 2px; overflow: hidden; margin-bottom: 16px; }
        .sm-progress-bar > div { height: 100%; transition: width 0.2s ease; }
        .sm-stem { font-size: 17px; line-height: 2; font-weight: 600; margin-bottom: 14px; white-space: pre-wrap; background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 14px 16px; }
        .sm-figure { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 10px; margin-bottom: 14px; text-align: center; }
        .sm-figure svg { width: 100%; max-width: 340px; height: auto; display: inline-block; }

        .sm-frac { display: inline-flex; flex-direction: column; align-items: center; vertical-align: middle; line-height: 1.15; margin: 0 2px; font-size: 0.92em; }
        .sm-frac-bar { display: block; height: 1.5px; background: currentColor; width: 100%; min-width: 0.9em; margin: 1px 0; }
        .sm-frac-line { display: inline-flex; align-items: center; }
        .sm-frac-alt { font-size: 12px; color: #6B7280; margin-left: 8px; display: inline-flex; align-items: center; }

        .sm-answer-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: #FBFAF6; border: 1px solid #E4E2DA; border-radius: 10px; padding: 12px 14px; }
        .sm-answer-label { font-size: 13px; font-weight: 800; color: #6B7280; }
        .sm-input { font-size: 20px; padding: 8px 10px; width: 140px; border: 2px solid #D8D5CB; border-radius: 8px; background: #fff; font-family: inherit; text-align: center; }
        .sm-input:focus { outline: none; border-color: ${ACCENT}; }
        .sm-input:disabled { background: #F2F1EC; color: #4B5563; }
        .sm-input-whole { width: 72px; }
        .sm-input-small { width: 72px; font-size: 18px; padding: 5px 6px; }
        .sm-frac-input { display: inline-flex; flex-direction: column; align-items: center; gap: 2px; }
        .sm-frac-bar.wide { width: 80px; height: 2px; background: #2A2E27; }
        .sm-unit { font-size: 16px; font-weight: 700; }
        .sm-answer-hint { font-size: 11px; color: #9AA093; flex-basis: 100%; }
        .sm-choices { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 8px; }
        .sm-choices.list { grid-template-columns: 1fr; }
        .sm-choices.list .sm-choice { text-align: left; font-size: 15.5px; font-weight: 600; line-height: 1.6; padding: 12px 14px; }
        .sm-input-text { width: min(260px, 100%); font-size: 20px; }
        .sm-passage { background: #FFFDF7; border: 1px solid #E4D9BF; border-radius: 10px; margin-bottom: 12px; overflow: hidden; }
        .sm-passage-head { width: 100%; display: flex; justify-content: space-between; align-items: center; gap: 8px; background: #FBF5E6; border: none; padding: 10px 14px; font-size: 13.5px; font-weight: 800; color: #6B5A2E; cursor: pointer; font-family: inherit; text-align: left; }
        .sm-passage-toggle { font-size: 12px; font-weight: 700; white-space: nowrap; }
        .sm-passage-text { font-size: 15.5px; line-height: 2.1; white-space: pre-wrap; padding: 12px 16px 16px; max-height: 46vh; overflow-y: auto; }
        .sm-choice { border: 2px solid #D8D5CB; background: #fff; border-radius: 10px; padding: 14px 10px; font-size: 17px; font-weight: 700; cursor: pointer; font-family: inherit; color: #2A2E27; }
        .sm-choice.picked { border-color: ${ACCENT}; background: #EEF3F8; }
        .sm-choice.correct { border-color: #1F6B45; background: #F1F8F3; }
        .sm-choice.wrong { border-color: #C8323D; background: #FCF2F2; }

        .sm-judge { margin-top: 14px; border-radius: 10px; padding: 14px 16px; border: 2px solid; }
        .sm-judge.ok { border-color: #7DB592; background: #F1F8F3; }
        .sm-judge.ng { border-color: #E2A0A5; background: #FCF2F2; }
        .sm-judge-title { font-size: 18px; font-weight: 800; }
        .sm-judge.ok .sm-judge-title { color: #1F6B45; }
        .sm-judge.ng .sm-judge-title { color: #C8323D; }
        .sm-judge-reason { font-size: 13px; color: #8A3324; margin-top: 4px; }
        .sm-judge-answer { font-size: 16px; font-weight: 800; margin-top: 8px; display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
        .sm-explain-title { font-size: 11px; font-weight: 800; color: #6B7280; letter-spacing: 1px; margin-top: 12px; }
        .sm-explain { font-size: 14.5px; line-height: 2; white-space: pre-wrap; margin-top: 4px; background: #fff; border-radius: 8px; padding: 10px 12px; }

        .sm-quiz-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 16px; gap: 10px; }
        .sm-btn { border: none; background: var(--c); color: #fff; border-radius: 8px; padding: 13px 22px; font-weight: 800; font-size: 15px; cursor: pointer; font-family: inherit; }
        .sm-btn:disabled { background: #D8D5CB; cursor: not-allowed; }
        .sm-btn-ghost { border: 1px solid #D8D5CB; background: #fff; border-radius: 8px; padding: 11px 16px; font-size: 13.5px; cursor: pointer; font-family: inherit; color: #2A2E27; }

        .sm-result { max-width: 560px; margin: 24px auto; text-align: center; }
        .sm-result-unit { font-size: 14px; font-weight: 800; }
        .sm-result-pct { font-size: 56px; font-weight: 800; }
        .sm-result-sub { font-size: 14px; color: #6B7280; margin-top: 4px; }
        .sm-result-note { font-size: 13px; color: #6B7280; line-height: 1.8; margin: 12px 0 18px; }
        .sm-wrong-list { text-align: left; background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 12px 14px; margin-bottom: 18px; }
        .sm-wrong-row { display: flex; gap: 8px; align-items: baseline; padding: 6px 0; border-top: 1px solid #EEE; font-size: 13px; line-height: 1.6; }
        .sm-wrong-q { color: #4B5563; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
        .sm-result-btns { display: flex; flex-direction: column; gap: 10px; align-items: center; }

        .sm-stat-row { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
        .sm-stat-name { font-size: 12.5px; width: 170px; flex-shrink: 0; }
        .sm-stat-track { flex: 1; height: 8px; background: #EDEBE3; border-radius: 4px; overflow: hidden; }
        .sm-stat-fill { height: 100%; background: var(--c); }
        .sm-stat-num { font-size: 11.5px; color: #6B7280; width: 120px; text-align: right; flex-shrink: 0; }
        @media (max-width: 480px) { .sm-stat-name { width: 110px; } .sm-stat-num { width: 92px; } }
        .sm-box { max-width: 720px; margin: 24px auto 0; background: #FBFAF6; border: 1px solid #E4E2DA; border-radius: 10px; padding: 16px 18px; }
        .sm-box-desc { font-size: 12.5px; color: #6B7280; line-height: 1.7; margin-bottom: 10px; }
        .sm-backup-row { display: flex; gap: 8px; flex-wrap: wrap; }
        .sm-backup-msg { margin-top: 8px; padding: 8px 10px; border-radius: 8px; font-size: 13px; line-height: 1.6; }
        .sm-backup-msg.ok { background: #EAF3EC; color: #2F5D3A; }
        .sm-backup-msg.ng { background: #F7E9E7; color: #8A3324; }
        .sm-empty { text-align: center; padding: 40px 20px; color: #9AA093; }
        .sm-empty-note { font-size: 12.5px; color: #9AA093; padding: 4px 0 8px; }

        /* ── 今日の復習・まとめテスト ── */
        .st-actions { max-width: 720px; margin: 14px auto 0; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        @media (max-width: 480px) { .st-actions { grid-template-columns: 1fr; } }
        .st-action { text-align: left; border-radius: 10px; padding: 12px 14px; cursor: pointer; font-family: inherit; background: #fff; border: 2px solid var(--c, #C8323D); }
        .st-action.review { background: #FFF7ED; border-color: #F59E0B; }
        .st-action.review.idle { background: #fff; border-color: #E4E2DA; cursor: default; }
        .st-action-title { font-size: 15px; font-weight: 800; color: #2A2E27; display: flex; align-items: center; gap: 6px; }
        .st-action.review:not(.idle) .st-action-title { color: #B45309; }
        .st-action.test .st-action-title { color: var(--c); }
        .st-action-desc { font-size: 12px; color: #6B7280; margin-top: 4px; line-height: 1.5; }
        .st-badge { background: #C8323D; color: #fff; font-size: 11px; border-radius: 999px; padding: 1px 7px; }
        .st-row-head { display: flex; justify-content: space-between; align-items: center; font-size: 12.5px; font-weight: 800; color: #6B7280; margin-bottom: 6px; }
        .st-row-tools { display: flex; gap: 12px; font-weight: 400; }
        .st-cat { margin-bottom: 8px; }
        .st-cat-head { display: flex; align-items: center; gap: 6px; border: none; background: none; padding: 4px 0; font-size: 12.5px; font-weight: 700; color: #4B5563; cursor: pointer; font-family: inherit; }
        .st-chips { display: flex; flex-wrap: wrap; gap: 6px; }
        .st-chip { border: 1.5px solid #D8D5CB; background: #fff; border-radius: 999px; padding: 6px 12px; font-size: 13px; cursor: pointer; font-family: inherit; color: #2A2E27; }
        .st-chip.on { border-color: var(--c); background: var(--c); color: #fff; font-weight: 700; }
        .st-summary { text-align: center; font-size: 13.5px; margin-top: 16px; }
        .st-timer { font-variant-numeric: tabular-nums; color: #2A2E27; }
        .st-timer.warn { color: #C8323D; }
        .st-sheet { display: flex; flex-wrap: wrap; gap: 6px; max-width: 720px; margin: 0 auto; }
        .st-cell { min-width: 34px; height: 34px; border-radius: 8px; border: 1.5px solid #D8D5CB; background: #fff; font-size: 12.5px; color: #9AA093; cursor: pointer; font-family: inherit; }
        .st-cell.done { background: #EDEBE3; color: #2A2E27; font-weight: 700; }
        .st-cell.current { border-color: var(--c); box-shadow: inset 0 0 0 1px var(--c); }
        .st-wrongs { max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 10px; }
        .st-wrong { background: #fff; border: 1px solid #E4E2DA; border-left: 4px solid #C8323D; border-radius: 8px; padding: 12px 14px; }
        .st-wrong-top { display: flex; gap: 8px; align-items: center; margin-bottom: 6px; }
        .st-wrong-unit { font-size: 12px; font-weight: 700; }
        .st-wrong-passage { font-size: 12px; color: #6B5A2E; margin-bottom: 4px; }
        .st-wrong-q { font-size: 14.5px; line-height: 1.9; white-space: pre-wrap; margin-bottom: 6px; }
        .st-wrong-yours { font-size: 13px; color: #C8323D; display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
        .st-wrong-answer { font-size: 14px; font-weight: 800; margin: 2px 0 6px; display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
        .st-history { margin-top: 10px; display: flex; flex-direction: column; gap: 4px; }
        .st-history-row { display: flex; gap: 10px; flex-wrap: wrap; font-size: 12px; color: #6B7280; }
        .st-history-row b { margin-left: auto; color: #2A2E27; }
        /* 得点推移：1系列の縦棒。グリッドは控えめ、値はキャプションとツールチップで出す */
        .st-chart { position: relative; height: 96px; display: flex; align-items: flex-end; gap: 2px; padding-right: 26px; border-bottom: 1px solid #D8DCD3; }
        .st-grid { position: absolute; left: 0; right: 26px; border-top: 1px dashed #EDEBE3; }
        .st-col { flex: 1; max-width: 28px; height: 100%; display: flex; align-items: flex-end; cursor: pointer; position: relative; z-index: 1; }
        .st-bar { width: 100%; background: var(--c); border-radius: 4px 4px 0 0; opacity: 0.85; }
        .st-col.hover .st-bar { opacity: 1; outline: 2px solid #2A2E27; outline-offset: 1px; }
        .st-axis { position: absolute; right: 0; top: -6px; bottom: -6px; display: flex; flex-direction: column; justify-content: space-between; font-size: 9.5px; color: #9AA093; }
        .st-caption { font-size: 11.5px; color: #6B7280; margin-top: 6px; }
        .st-caption b { color: #2A2E27; white-space: nowrap; }
      `}</style>

      <div className="sm-top-nav">
        <div style={{ display: "flex", gap: 12 }}>
          <button className="sm-back-link" onClick={onBack}>← 科目を選ぶ</button>
          <button className="sm-back-link" onClick={onExitApp}>他のアプリへ</button>
          <button className="sm-back-link" onClick={() => setScreen("progress")}>📊 学習記録</button>
        </div>
        <div className="sm-version">
          <span>v{APP_VERSION}</span>
          <span>{BUILD_DATE}</span>
        </div>
      </div>

      {screen === "units" && (
        <>
          <div className="sm-title-block">
            <div className="sm-eyebrow">{subject.eyebrow}</div>
            <h1 className="sm-serif">{subject.title}</h1>
            <div className="sm-under" />
            <div className="sm-lead">{subject.lead}</div>
          </div>
          <div className="sm-facts">
            <div className="sm-fact"><div className="sm-fact-num">{getStreak(subject)}</div><div className="sm-fact-label">日連続</div></div>
            <div className="sm-fact"><div className="sm-fact-num">{getTodayStats(subject).attempted}</div><div className="sm-fact-label">きょう解いた</div></div>
            <div className="sm-fact"><div className="sm-fact-num">{totalAttempted}</div><div className="sm-fact-label">のべ解答数</div></div>
            <div className="sm-fact"><div className="sm-fact-num">{mSum.total}</div><div className="sm-fact-label">錯題本</div></div>
          </div>
          <div className="st-actions">
            <button className={`st-action review${mSum.due ? "" : " idle"}`} onClick={startToday} disabled={!mSum.due}>
              <div className="st-action-title">🔁 今日の復習{mSum.due > 0 && <span className="st-badge">{mSum.due}</span>}</div>
              <div className="st-action-desc">
                {mSum.due > 0
                  ? `期限が来た ${mSum.due}問（錯題本 ${mSum.total}問）`
                  : mSum.total
                  ? `きょうの分はおわり。次は ${mSum.next.slice(5).replace("-", "/")}（錯題本 ${mSum.total}問）`
                  : "まちがえた問題がここに入ります"}
              </div>
            </button>
            <button className="st-action test" style={{ "--c": ACCENT }} onClick={() => setScreen("test")}>
              <div className="st-action-title">📝 まとめテスト</div>
              <div className="st-action-desc">
                {lastTest ? `前回 ${lastTest.correct}/${lastTest.total}（${lastTest.percent}%）・${shortDate(lastTest.at)}` : "単元をえらんで、最後にまとめて採点"}
              </div>
            </button>
          </div>
          {subject.categories.map((c) => (
            <React.Fragment key={c.id}>
              <div className="sm-sub-head"><span className="sm-cat-dot" style={{ "--c": c.color }} />{c.label}</div>
              <div className="sm-unit-grid">
                {allStats.filter((x) => x.u.category === c.id).map(({ u, s, review }) => {
                  const pct = accuracyPercent(s);
                  return (
                    <button key={u.id} className="sm-unit-card" style={{ "--c": u.color }} onClick={() => openUnit(u.id)}>
                      <div className="sm-unit-label">{u.label}</div>
                      <div className="sm-unit-stat">
                        {pct === null ? "未学習" : `正答率 ${pct}%・最終 ${shortDate(s.lastAt)}`}
                        {s.lastRun && <>　前回 {s.lastRun.correct}/{s.lastRun.total}</>}
                        {review > 0 && <span className="sm-unit-review">　錯題 {review}問</span>}
                      </div>
                      <div className="sm-bar"><div style={{ width: `${pct ?? 0}%` }} /></div>
                    </button>
                  );
                })}
              </div>
            </React.Fragment>
          ))}
        </>
      )}

      {screen === "unit" && unit && (
        <div className="sm-inner">
          <button className="sm-back-link" style={{ marginBottom: 12 }} onClick={() => { setUnitId(null); setScreen("units"); }}>← 単元を選び直す</button>
          <div className="sm-unit-box" style={{ "--c": unit.color }}>
            <div className="sm-unit-box-title">{unit.label}</div>
            {(() => {
              const s = getUnitStats(subject, unit.id);
              const pct = accuracyPercent(s);
              return (
                <div className="sm-unit-box-desc">
                  {pct === null ? "まだ解いていません。" : `これまで ${s.attempted} 問・正答率 ${pct}%・最終学習日 ${shortDate(s.lastAt)}`}
                  {s.bestRun && <><br />いちばんよかった回：{s.bestRun.correct} / {s.bestRun.total} 問</>}
                </div>
              );
            })()}
            {loadError && <div className="sm-empty">問題を読みこめませんでした。通信を確かめてからもう一度開いてください。</div>}
            {!loadError && !questions && <div className="sm-empty">読み込んでいます…</div>}
            {questions && (
              <>
                <div className="sm-start-btns">
                  <button className="sm-big-btn" onClick={() => start(questions, false)}>{questions.length} 問を解く</button>
                  {(() => {
                    const ids = getReviewIds(subject, unit.id);
                    const qs = questions.filter((q) => ids.includes(q.id));
                    return (
                      <button className="sm-big-btn outline" disabled={!qs.length} onClick={() => start(qs, true)}>
                        {qs.length ? `この単元の錯題を解く（${qs.length}問）` : "この単元の錯題はありません"}
                      </button>
                    );
                  })()}
                </div>
                <div className="sm-level-row">
                  {["基本", "標準", "発展"].map((lv) => (
                    <span key={lv} className="sm-level" style={{ "--c": LEVEL_COLOR[lv] }}>
                      {lv} {questions.filter((q) => q.level === lv).length}問
                    </span>
                  ))}
                </div>
                {(() => {
                  const items = getUnitStats(subject, unit.id).items;
                  return (
                    <div className="sm-item-dots" aria-label="問題ごとの最後の結果">
                      {questions.map((q, i) => {
                        const it = items[q.id];
                        return <span key={q.id} className={`sm-item-dot ${it ? it.last : ""}`}>{i + 1}</span>;
                      })}
                    </div>
                  );
                })()}
              </>
            )}
          </div>
        </div>
      )}

      {screen === "quiz" && session && (crossUnit || unit) && (
        <Quiz
          key={session.id}
          subject={subject}
          unit={crossUnit || unit}
          questions={session.questions}
          passages={unitData ? unitData.passages : {}}
          unitsData={session.unitsData}
          review={session.review}
          logLabel={session.title || null}
          onFinish={finish}
          onExit={() => { setNonce((n) => n + 1); setScreen(crossUnit ? "units" : "unit"); }}
        />
      )}

      {screen === "result" && run && session && (crossUnit || unit) && (
        <Result
          unit={crossUnit || unit}
          run={run}
          questions={session.questions}
          review={session.review}
          onRetryWrong={(qs) => (crossUnit ? startCross(qs, session.unitsData, session.title) : start(qs, true))}
          onBack={() => { setUnitId(null); setSession(null); setScreen("units"); }}
        />
      )}

      {screen === "todayLoading" && (
        <div className="sm-inner">
          {loadError ? (
            <div className="sm-empty">
              問題を読みこめませんでした。通信を確かめてからもう一度ためしてください。
              <div style={{ marginTop: 10 }}><button className="sm-btn-ghost" onClick={() => setScreen("units")}>もどる</button></div>
            </div>
          ) : (
            <div className="sm-empty">今日の復習を用意しています…</div>
          )}
        </div>
      )}

      {screen === "test" && (
        <>
          <div className="sm-inner"><button className="sm-back-link" style={{ marginBottom: 12 }} onClick={() => setScreen("units")}>← 単元一覧にもどる</button></div>
          <SapixTest
            subject={subject}
            onBack={() => { setNonce((n) => n + 1); setScreen("units"); }}
            onRetryWrong={(qs, unitsData) => startCross(qs, unitsData, "テストの解き直し")}
          />
        </>
      )}

      {screen === "progress" && (
        <div className="sm-inner">
          <button className="sm-back-link" style={{ marginBottom: 12 }} onClick={() => setScreen(unitId ? "unit" : "units")}>← もどる</button>
          <div className="sm-title-block">
            <h1 className="sm-serif">学習記録</h1>
            <div className="sm-under" />
          </div>
          <div className="sm-facts">
            <div className="sm-fact"><div className="sm-fact-num">{getStreak(subject)}</div><div className="sm-fact-label">日連続</div></div>
            <div className="sm-fact"><div className="sm-fact-num">{getTodayStats(subject).attempted}</div><div className="sm-fact-label">きょう解いた</div></div>
            <div className="sm-fact"><div className="sm-fact-num">{totalAttempted}</div><div className="sm-fact-label">のべ解答数</div></div>
            <div className="sm-fact"><div className="sm-fact-num">{mSum.total}</div><div className="sm-fact-label">錯題本</div></div>
          </div>
          <div className="sm-sub-head">まとめテストの得点推移（直近20回）</div>
          <div style={{ maxWidth: 720, margin: "0 auto" }}>
            <TestTrend subject={subject} />
            <TestHistory subject={subject} limit={10} />
          </div>
          <div className="sm-sub-head">錯題本（今日の復習）</div>
          <div className="sm-box" style={{ marginTop: 0 }}>
            <div className="sm-box-desc" style={{ marginBottom: 0 }}>
              いま {mSum.total}問（きょう出す {mSum.due}問）。まちがえた問題は {REVIEW_INTERVALS[0]}日後に出し、期限が来てから正解すると
              {REVIEW_INTERVALS.slice(1).join("日後 → ")}日後と間をあけます。{GRADUATE_STREAK}回続けて正解すると外れます（期限前の正解は数えません）。
            </div>
          </div>
          <div className="sm-sub-head">単元ごとの正答率と最終学習日</div>
          <div style={{ maxWidth: 720, margin: "0 auto" }}>
            {allStats.map(({ u, s }) => {
              const pct = accuracyPercent(s);
              return (
                <div className="sm-stat-row" key={u.id} style={{ "--c": u.color }}>
                  <div className="sm-stat-name">{u.label}</div>
                  <div className="sm-stat-track"><div className="sm-stat-fill" style={{ width: `${pct ?? 0}%` }} /></div>
                  <div className="sm-stat-num">{pct === null ? "未学習" : `${pct}%（${s.attempted}問）${shortDate(s.lastAt)}`}</div>
                </div>
              );
            })}
          </div>
          <div className="sm-box">
            <div className="sm-box-desc">
              学習記録はこの端末のブラウザにだけ保存されます。別の端末に替えたときや、閲覧データを消したときに失われるので、
              ときどき書き出しておいてください。
            </div>
            <div className="sm-backup-row">
              <button className="sm-btn-ghost" onClick={handleBackupExport}>⬇ ファイルに書き出す</button>
              <button className="sm-btn-ghost" onClick={() => backupInputRef.current?.click()}>⬆ ファイルから戻す</button>
              <input ref={backupInputRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={handleBackupImport} />
            </div>
            {backupMsg && <div className={`sm-backup-msg ${backupMsg.kind}`}>{backupMsg.text}</div>}
          </div>
          <div className="sm-box">
            <div className="sm-box-desc">{subject.title}の記録（学習記録・錯題本・まとめテストの結果）だけを消します（ほかの学年・科目や英検・CCAO-F の記録はそのまま）。</div>
            <button className="sm-btn-ghost" onClick={() => { if (window.confirm(`${subject.title}の学習記録・錯題本・まとめテストの結果をすべて消します。よろしいですか？`)) { resetProgress(subject); setNonce((n) => n + 1); } }}>
              学習記録をリセット
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- 学年と科目を選ぶ画面 ---------- */

/** 科目カードの小さな集計（のべ解答数・今日の復習の件数） */
function courseSummary(course) {
  const attempted = course.units.reduce((n, u) => n + getUnitStats(course, u.id).attempted, 0);
  return { attempted, review: mistakeSummary(course).due };
}

export default function SapixApp({ initialCourse = null, onExitApp }) {
  const initial = initialCourse ? getCourse(initialCourse.grade, initialCourse.subject) : null;
  // 学年が 1 つしかなくても学年の画面は出す（ほかの学年を足したときに迷わないように）
  const [grade, setGrade] = useState(initial ? initial.grade : null);
  const [course, setCourse] = useState(initial);

  if (course)
    return <SapixCourse key={course.id} subject={course} onBack={() => setCourse(null)} onExitApp={onExitApp} />;

  const courses = grade ? coursesOfGrade(grade) : [];
  return (
    <div className="sx-app">
      <style>{`
        .sx-app { min-height: 100vh; background: #F7F6F2; font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif; color: #2A2E27; padding: 28px 16px 60px; }
        .sx-inner { max-width: 720px; margin: 0 auto; }
        .sx-top-nav { display: flex; justify-content: space-between; align-items: center; max-width: 720px; margin: 0 auto 12px; }
        .sx-back-link { font-size: 13px; color: #6B7280; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; background: none; border: none; padding: 0; }
        .sx-version { font-size: 11px; color: #9AA093; font-weight: 700; display: flex; flex-direction: column; align-items: flex-end; line-height: 1.3; }
        .sx-version span:last-child { font-weight: 400; }
        .sx-title-block { text-align: center; margin-bottom: 20px; }
        .sx-eyebrow { font-size: 11px; letter-spacing: 2px; color: #9AA093; font-weight: 700; }
        .sx-serif { font-family: 'Shippori Mincho', serif; font-size: 28px; margin: 6px 0; }
        .sx-under { width: 40px; height: 3px; background: #2F5D8A; margin: 0 auto; }
        .sx-lead { font-size: 12.5px; color: #6B7280; line-height: 1.7; max-width: 560px; margin: 12px auto 0; }
        .sx-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
        .sx-card { border: 2px solid var(--c); border-radius: 12px; padding: 16px; text-align: left; background: #fff; cursor: pointer; }
        .sx-card:hover { transform: translateY(-1px); box-shadow: 0 3px 8px rgba(0,0,0,0.07); }
        .sx-card-label { font-size: 20px; font-weight: 800; color: var(--c); }
        .sx-card-desc { font-size: 12px; color: #6B7280; margin-top: 6px; line-height: 1.6; }
        .sx-card-review { color: #C8323D; font-weight: 700; }
      `}</style>
      <div className="sx-top-nav">
        <div style={{ display: "flex", gap: 12 }}>
          {grade && <button className="sx-back-link" onClick={() => setGrade(null)}>← 学年を選ぶ</button>}
          <button className="sx-back-link" onClick={onExitApp}>他のアプリへ</button>
        </div>
        <div className="sx-version">
          <span>v{APP_VERSION}</span>
          <span>{BUILD_DATE}</span>
        </div>
      </div>
      <div className="sx-inner">
        <div className="sx-title-block">
          <div className="sx-eyebrow">SAPIX</div>
          <h1 className="sx-serif">{grade ? `Sapix ${grade}年` : "Sapix"}</h1>
          <div className="sx-under" />
          <div className="sx-lead">{grade ? "科目を選んでください。" : "学年を選んでください。"}</div>
        </div>
        {!grade && (
          <div className="sx-grid">
            {AVAILABLE_GRADES.map((g) => (
              <button key={g} className="sx-card" style={{ "--c": "#2F5D8A" }} onClick={() => setGrade(g)}>
                <div className="sx-card-label">{g}年</div>
                <div className="sx-card-desc">{coursesOfGrade(g).map((c) => c.subjectLabel).join("・")}</div>
              </button>
            ))}
          </div>
        )}
        {grade && (
          <div className="sx-grid">
            {courses.map((c) => {
              const s = courseSummary(c);
              return (
                <button key={c.id} className="sx-card" style={{ "--c": c.card }} onClick={() => setCourse(c)}>
                  <div className="sx-card-label">{c.subjectLabel}</div>
                  <div className="sx-card-desc">
                    {c.target && <>{c.target}・</>}{c.units.length}単元
                    <br />
                    {s.attempted ? `のべ ${s.attempted}問` : "未学習"}
                    {s.review > 0 && <span className="sx-card-review">　今日の復習 {s.review}問</span>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
