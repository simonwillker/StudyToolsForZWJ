/* ============================================================
   小学知識点まとめ（トップの 1 枚のカード。v1.84.0〜、ZWJ と Guest）

   教科（算数・国語・社会・理科）→ 学年 → 単元 → 知識点。
   知識点ごとに ①概要 ②まとめ（要点・表・図）③注釈（つまずき・覚え方・関連する単元）④例題と解答（「解答を見る」で開く）。
   「わかった／もう一度」の印と学年ごとの達成率、キーワード検索、ふりがなの表示切りかえ、🔊 読み上げ。
   見た目は CapCut 学習（capcut/CapcutApp.jsx）にそろえてある。記録・検索・ふりがなは progress.js、
   データの読み込みは data.js、図は figures.jsx。
   ============================================================ */

import React, { useEffect, useRef, useState } from "react";
import { recordStudy, newStudySession } from "../studyLog";
import { getLearner } from "../learner";
import { isSpeechSupported, toggleSpeak, onSpeakingKeyChange, speakingKey, stopSpeech } from "../claudeCert/speech";
import {
  SUBJECTS, subjectOf, parsePointId, loadState, saveState, setMark, markOf, unitStats, gradeStats, againCount,
  parseRuby, plainText, loadRubyOn, saveRubyOn, searchPoints, buildBackup, parseBackup, mergeStates, backupFileName, STUDY_APP,
} from "./progress";
import { hasGrade, loadGrade, loadAll } from "./data";
import { Figure } from "./figures";

const ACCENT = "#3B6E8A";

/** {漢字|かんじ} をルビにして出す */
function R({ text, ruby }) {
  const parts = parseRuby(text);
  return (
    <>
      {parts.map((p, i) =>
        typeof p === "string" ? (
          <React.Fragment key={i}>{p}</React.Fragment>
        ) : ruby ? (
          <ruby key={i}>
            {p.base}
            <rt>{p.ruby}</rt>
          </ruby>
        ) : (
          <React.Fragment key={i}>{p.base}</React.Fragment>
        )
      )}
    </>
  );
}

function Bar({ ok, again = 0, total }) {
  return (
    <div className="sg-bar">
      <span style={{ width: `${total ? (ok / total) * 100 : 0}%` }} />
      <span className="sg-bar-again" style={{ width: `${total ? (again / total) * 100 : 0}%` }} />
    </div>
  );
}

function MarkBadge({ mark }) {
  if (mark === "ok") return <span className="sg-badge is-ok">✅ わかった</span>;
  if (mark === "again") return <span className="sg-badge is-again">🔁 もう一度</span>;
  return null;
}

function SpeakButton({ id, segments }) {
  const [cur, setCur] = useState(speakingKey());
  useEffect(() => onSpeakingKeyChange(setCur), []);
  if (!isSpeechSupported()) return null;
  const on = cur === id;
  return (
    <button className={`sg-speak${on ? " is-on" : ""}`} onClick={() => toggleSpeak(id, segments, 1)} aria-label={on ? "読み上げを止める" : "読み上げる"}>
      {on ? "⏹ 止める" : "🔊 読み上げ"}
    </button>
  );
}

function Example({ ex, n, ruby }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="sg-example">
      <div className="sg-ex-q">
        <b>例題 {n}</b> <R text={ex.q} ruby={ruby} />
      </div>
      {open ? (
        <div className="sg-ex-a">
          <div>
            <b>解答</b> <R text={ex.a} ruby={ruby} />
          </div>
          {ex.how && (
            <div className="sg-ex-how">
              <b>解き方</b> <R text={ex.how} ruby={ruby} />
            </div>
          )}
          <button className="sg-mini" onClick={() => setOpen(false)}>
            解答をかくす
          </button>
        </div>
      ) : (
        <button className="sg-mini sg-show" onClick={() => setOpen(true)} data-testid={`show-answer-${n}`}>
          解答を見る
        </button>
      )}
    </div>
  );
}

function PointDetail({ point, unit, grade, subject, state, ruby, onMark, onOpenId, onPrev, onNext }) {
  const mark = markOf(state, point.id);
  const speech = [point.title, point.overview, ...(point.summary || []), ...(point.notes || [])].map((t) => ({ lang: "ja", text: plainText(t, true) }));
  return (
    <article className="sg-point" data-testid={`point-${point.id}`}>
      <div className="sg-eyebrow">
        {subject.label} {grade}年 ・ {plainText(unit.title)}
      </div>
      <h1 className="sg-title">
        <R text={point.title} ruby={ruby} />
      </h1>
      <SpeakButton id={`sg-${point.id}`} segments={speech} />
      <section className="sg-block">
        <h3 className="sg-h3">① 概要</h3>
        <p className="sg-body">
          <R text={point.overview} ruby={ruby} />
        </p>
      </section>
      <section className="sg-block">
        <h3 className="sg-h3">② まとめ</h3>
        <ul className="sg-list">
          {point.summary.map((s, i) => (
            <li key={i}>
              <R text={s} ruby={ruby} />
            </li>
          ))}
        </ul>
        {point.table && (
          <div className="sg-table-wrap">
            <table className="sg-table">
              {point.table.caption && <caption>{plainText(point.table.caption)}</caption>}
              <thead>
                <tr>
                  {point.table.head.map((h, i) => (
                    <th key={i}>
                      <R text={h} ruby={ruby} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {point.table.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((c, j) => (
                      <td key={j}>
                        <R text={c} ruby={ruby} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {point.figure && <Figure name={point.figure} />}
      </section>
      <section className="sg-block">
        <h3 className="sg-h3">③ 注釈</h3>
        <ul className="sg-list sg-notes">
          {point.notes.map((s, i) => (
            <li key={i}>
              <R text={s} ruby={ruby} />
            </li>
          ))}
        </ul>
        {point.links && point.links.length > 0 && (
          <div className="sg-links">
            <b>関連する単元：</b>
            {point.links.map((l) => {
              const p = parsePointId(l.id);
              const s = p && subjectOf(p.subject);
              return (
                <button key={l.id} className="sg-link" onClick={() => onOpenId(l.id)}>
                  {s ? `${s.label}${p.grade}年` : ""}「{plainText(l.label)}」→
                </button>
              );
            })}
          </div>
        )}
      </section>
      <section className="sg-block">
        <h3 className="sg-h3">④ 例題と解答</h3>
        {point.examples.map((ex, i) => (
          <Example key={`${point.id}-${i}`} ex={ex} n={i + 1} ruby={ruby} />
        ))}
      </section>
      <div className="sg-marks">
        <button className={`sg-mark is-ok${mark === "ok" ? " is-on" : ""}`} onClick={() => onMark(point.id, "ok")} data-testid="mark-ok">
          {mark === "ok" ? "✅ わかった" : "わかった"}
        </button>
        <button className={`sg-mark is-again${mark === "again" ? " is-on" : ""}`} onClick={() => onMark(point.id, "again")} data-testid="mark-again">
          {mark === "again" ? "🔁 もう一度" : "もう一度"}
        </button>
      </div>
      <div className="sg-nav">
        <button className="sg-mini" onClick={onPrev} disabled={!onPrev}>
          ← 前の知識点
        </button>
        <button className="sg-mini" onClick={onNext} disabled={!onNext}>
          次の知識点 →
        </button>
      </div>
    </article>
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
      setMsg("バックアップを書き出しました。");
    } catch (e) {
      setMsg("書き出せませんでした。");
    }
  };
  const importIt = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    f.text().then((text) => {
      const r = parseBackup(text);
      if (!r.ok) return setMsg(r.message);
      setAndSave(mergeStates(state, r.state));
      setMsg("バックアップを読み込みました（今の記録と合わせました。消してはいません）。");
    });
    e.target.value = "";
  };
  return (
    <div className="sg-backup">
      <b>💾 学習記録のバックアップ</b>
      <div className="sg-backup-row">
        <button className="sg-mini" onClick={exportIt}>
          書き出す
        </button>
        <button className="sg-mini" onClick={() => fileRef.current && fileRef.current.click()}>
          読み込む
        </button>
        <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={importIt} />
      </div>
      {msg && <div className="sg-small">{msg}</div>}
      <div className="sg-small">記録は勉強者ごとにこの端末に保存します。GitHub 同期を設定していれば、ほかの端末とも同じ記録になります。</div>
    </div>
  );
}

function SearchView({ ruby, state, onOpenId }) {
  const [q, setQ] = useState("");
  const [all, setAll] = useState(null);
  useEffect(() => {
    let alive = true;
    loadAll().then((d) => alive && setAll(d));
    return () => {
      alive = false;
    };
  }, []);
  const hits = all && q.trim() ? searchPoints(all, q) : [];
  return (
    <>
      <input className="sg-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="キーワード（例：面積、てこ、敬語）" autoFocus data-testid="search-input" />
      {!all && <div className="sg-small">読み込んでいます…</div>}
      {all && q.trim() && <div className="sg-small">{hits.length} 件{hits.length >= 60 ? "（多いので 60 件まで）" : ""}</div>}
      {hits.map((h) => {
        const s = subjectOf(h.subject);
        return (
          <button key={h.point.id} className="sg-card" style={{ "--c": s.color }} onClick={() => onOpenId(h.point.id)}>
            <div className="sg-card-top">
              <span className="sg-card-title">
                <R text={h.point.title} ruby={ruby} />
              </span>
              <MarkBadge mark={markOf(state, h.point.id)} />
            </div>
            <div className="sg-card-lead">
              {s.icon} {s.label} {h.grade}年 ・ {plainText(h.unit.title)}
            </div>
            <div className="sg-card-lead">{plainText(h.point.overview)}</div>
          </button>
        );
      })}
    </>
  );
}

export default function ShogakuApp({ onExitApp }) {
  const [state, setState] = useState(() => loadState());
  const [ruby, setRuby] = useState(() => loadRubyOn());
  // view: top / subject / grade / unit / point / search
  const [nav, setNav] = useState({ view: "top" });
  const [gradeData, setGradeData] = useState({}); // "math/3" → データ
  const [onlyAgain, setOnlyAgain] = useState(false);
  const started = useRef(false);

  const subject = nav.subject ? subjectOf(nav.subject) : null;
  const gd = subject && nav.grade ? gradeData[`${subject.id}/${nav.grade}`] : null;

  const ensure = (s, g) => {
    const key = `${s}/${g}`;
    if (gradeData[key]) return Promise.resolve(gradeData[key]);
    return loadGrade(s, g).then((d) => {
      if (d) setGradeData((x) => ({ ...x, [key]: d }));
      return d;
    });
  };

  // 教科を開いたら、その教科の学年をすべて読む（達成率を出すため。1 学年は小さい）
  useEffect(() => {
    if (subject) subject.grades.forEach((g) => hasGrade(subject.id, g) && ensure(subject.id, g));
  }, [nav.subject]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => stopSpeech(), []);

  const go = (next) => {
    stopSpeech();
    setNav(next);
    window.scrollTo(0, 0);
  };

  const setAndSave = (next) => {
    setState(next);
    try {
      saveState(next);
    } catch (e) {
      // 保存できなくても画面は動かす（storageGuard が画面に知らせる）
    }
  };

  const onMark = (id, mark) => {
    const before = markOf(state, id);
    const next = setMark(state, id, mark);
    setAndSave(next);
    // 新しく印をつけたときだけ勉強履歴へ（外したときは残さない）
    if (before !== mark) {
      const p = parsePointId(id);
      const s = p && subjectOf(p.subject);
      if (s) {
        if (!started.current) {
          newStudySession();
          started.current = true;
        }
        recordStudy(STUDY_APP, `${s.label} ${p.grade}年`, mark === "ok");
      }
    }
  };

  const openId = (id) => {
    const p = parsePointId(id);
    if (!p) return;
    ensure(p.subject, p.grade).then((d) => {
      if (d) go({ view: "point", subject: p.subject, grade: p.grade, unit: p.unit, point: id });
    });
  };

  const toggleRuby = () => {
    saveRubyOn(!ruby);
    setRuby(!ruby);
  };

  const rubyToggle = (
    <label className="sg-ruby-toggle">
      <input type="checkbox" checked={ruby} onChange={toggleRuby} /> ふりがな
    </label>
  );

  let content;
  if (nav.view === "search") {
    content = (
      <>
        <button className="sg-back" onClick={() => go({ view: "top" })}>
          ← 教科をえらぶ
        </button>
        <h1 className="sg-title">🔍 キーワード検索</h1>
        <SearchView ruby={ruby} state={state} onOpenId={openId} />
      </>
    );
  } else if (nav.view === "point" && gd) {
    const unit = gd.units.find((u) => u.id === nav.unit);
    const pts = unit ? unit.points : [];
    const idx = pts.findIndex((p) => p.id === nav.point);
    const point = pts[idx];
    content = point ? (
      <>
        <button className="sg-back" onClick={() => go({ ...nav, view: "unit" })}>
          ← 単元「{plainText(unit.title)}」
        </button>
        <div className="sg-toolbar">{rubyToggle}</div>
        <PointDetail
          key={point.id}
          point={point}
          unit={unit}
          grade={nav.grade}
          subject={subject}
          state={state}
          ruby={ruby}
          onMark={onMark}
          onOpenId={openId}
          onPrev={idx > 0 ? () => go({ ...nav, point: pts[idx - 1].id }) : null}
          onNext={idx < pts.length - 1 ? () => go({ ...nav, point: pts[idx + 1].id }) : null}
        />
      </>
    ) : null;
  } else if (nav.view === "unit" && gd) {
    const unit = gd.units.find((u) => u.id === nav.unit);
    const st = unitStats(unit, state);
    content = (
      <>
        <button className="sg-back" onClick={() => go({ ...nav, view: "grade" })}>
          ← {subject.label} {nav.grade}年
        </button>
        <div className="sg-eyebrow">
          {subject.label} {nav.grade}年
        </div>
        <h1 className="sg-title">
          <R text={unit.title} ruby={ruby} />
        </h1>
        <div className="sg-toolbar">{rubyToggle}</div>
        <div className="sg-progress">
          わかった {st.ok}/{st.total}　もう一度 {st.again}
          <Bar ok={st.ok} again={st.again} total={st.total} />
        </div>
        {unit.points.map((p, i) => (
          <button key={p.id} className="sg-card" style={{ "--c": subject.color }} onClick={() => go({ ...nav, view: "point", point: p.id })} data-testid={`open-${p.id}`}>
            <div className="sg-card-top">
              <span className="sg-card-title">
                {i + 1}. <R text={p.title} ruby={ruby} />
              </span>
              <MarkBadge mark={markOf(state, p.id)} />
            </div>
            <div className="sg-card-lead">
              <R text={p.overview} ruby={ruby} />
            </div>
          </button>
        ))}
      </>
    );
  } else if (nav.view === "grade" && gd) {
    const st = gradeStats(gd, state);
    const units = onlyAgain ? gd.units.filter((u) => u.points.some((p) => markOf(state, p.id) === "again")) : gd.units;
    content = (
      <>
        <button className="sg-back" onClick={() => go({ view: "subject", subject: subject.id })}>
          ← {subject.label}の学年
        </button>
        <div className="sg-eyebrow">{subject.label}</div>
        <h1 className="sg-title">
          {subject.icon} {subject.label} {nav.grade}年
        </h1>
        {gd.lead && <p className="sg-sub">{plainText(gd.lead)}</p>}
        <div className="sg-progress" data-testid="grade-progress">
          達成率 {st.pct}%（わかった {st.ok}/{st.total}・もう一度 {st.again}）
          <Bar ok={st.ok} again={st.again} total={st.total} />
        </div>
        <div className="sg-toolbar">
          {rubyToggle}
          <label className="sg-ruby-toggle">
            <input type="checkbox" checked={onlyAgain} onChange={() => setOnlyAgain(!onlyAgain)} /> もう一度の単元だけ
          </label>
        </div>
        {units.length === 0 && <div className="sg-small">「もう一度」の印がついた知識点はありません。</div>}
        {units.map((u, i) => {
          const us = unitStats(u, state);
          return (
            <button key={u.id} className={`sg-card${us.ok === us.total ? " is-done" : ""}`} style={{ "--c": subject.color }} onClick={() => go({ ...nav, view: "unit", unit: u.id })} data-testid={`unit-${u.id}`}>
              <div className="sg-card-top">
                <span className="sg-card-title">
                  {gd.units.indexOf(u) + 1}. <R text={u.title} ruby={ruby} />
                </span>
                <span className="sg-card-stat">
                  {us.ok}/{us.total}
                  {us.again > 0 ? ` 🔁${us.again}` : ""}
                </span>
              </div>
              <div className="sg-card-lead">{u.points.map((p) => plainText(p.title)).join(" ／ ")}</div>
            </button>
          );
        })}
      </>
    );
  } else if (nav.view === "subject" || ((nav.view === "grade" || nav.view === "unit" || nav.view === "point") && !gd)) {
    content = (
      <>
        <button className="sg-back" onClick={() => go({ view: "top" })}>
          ← 教科をえらぶ
        </button>
        <h1 className="sg-title">
          {subject.icon} {subject.label}
        </h1>
        {subject.note && <div className="sg-notebox">{subject.note}</div>}
        {subject.grades.map((g) => {
          const avail = hasGrade(subject.id, g);
          const d = gradeData[`${subject.id}/${g}`];
          const st = d ? gradeStats(d, state) : null;
          return (
            <button
              key={g}
              className="sg-card"
              style={{ "--c": avail ? subject.color : "#9CA3AF" }}
              disabled={!avail}
              onClick={() => avail && ensure(subject.id, g).then(() => go({ view: "grade", subject: subject.id, grade: g }))}
              data-testid={`grade-${g}`}
            >
              <div className="sg-card-top">
                <span className="sg-card-title">{g}年</span>
                <span className="sg-card-stat">{avail ? (st ? `達成率 ${st.pct}%` : "…") : "準備中"}</span>
              </div>
              {d && (
                <>
                  <div className="sg-card-lead">
                    {d.units.length} 単元・{st.total} 知識点{st.again ? `・もう一度 ${st.again}` : ""}
                  </div>
                  <Bar ok={st.ok} again={st.again} total={st.total} />
                </>
              )}
            </button>
          );
        })}
      </>
    );
  } else {
    content = (
      <>
        <button className="sg-back" onClick={onExitApp}>
          他のアプリへ
        </button>
        <div className="sg-head">
          <div className="sg-eyebrow">ELEMENTARY SCHOOL NOTES</div>
          <h1 className="sg-title">📚 小学知識点まとめ</h1>
          <div className="sg-under" />
          <p className="sg-sub">日本の小学校（1〜6 年）で学ぶ知識点を、教科 → 学年 → 単元の順にまとめました。概要・まとめ・注釈・例題と解答つき。学習指導要領（2017 年告示・2020 年度から全面実施）に沿っています。</p>
        </div>
        <button className="sg-searchbtn" onClick={() => go({ view: "search" })} data-testid="open-search">
          🔍 キーワードでさがす
        </button>
        <div className="sg-toolbar">{rubyToggle}</div>
        {SUBJECTS.map((s) => {
          const ready = s.grades.filter((g) => hasGrade(s.id, g));
          const again = againCount(state, s.id);
          return (
            <button key={s.id} className="sg-card" style={{ "--c": s.color }} onClick={() => go({ view: "subject", subject: s.id })} data-testid={`subject-${s.id}`}>
              <div className="sg-card-top">
                <span className="sg-card-title">
                  {s.icon} {s.label}
                </span>
                <span className="sg-card-stat">{ready.length ? `${ready[0]}〜${ready[ready.length - 1]}年` : "準備中"}</span>
              </div>
              <div className="sg-card-lead">
                {s.grades[0]}〜{s.grades[s.grades.length - 1]}年{s.note ? "（1・2 年は生活科で学ぶので 3 年から）" : ""}
                {again > 0 ? `・もう一度 ${again}` : ""}
              </div>
            </button>
          );
        })}
        <BackupPanel state={state} setAndSave={setAndSave} />
        <div className="sg-meta">
          文章・例題はすべてこのアプリのためのオリジナルです（教科書・参考書の文は使っていません）。学校によって単元の順番や学年がちがうことがあります。
        </div>
      </>
    );
  }

  return (
    <div className="sg-root">
      <style>{`
        .sg-root { min-height: 100vh; background: #F7F6F2; font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif; color: #2A2E27; padding: 24px 14px 70px; }
        .sg-inner { max-width: 760px; margin: 0 auto; }
        .sg-back { font-size: 13px; color: #6B7280; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; background: none; border: none; padding: 0; }
        .sg-head { text-align: center; margin: 12px 0 16px; }
        .sg-eyebrow { font-size: 11px; letter-spacing: 2px; color: #9AA093; font-weight: 700; margin-top: 10px; }
        .sg-title { font-family: 'Shippori Mincho', serif; font-size: 24px; margin: 8px 0 6px; line-height: 1.6; }
        .sg-head .sg-title { font-size: 28px; }
        .sg-under { width: 40px; height: 3px; background: ${ACCENT}; margin: 0 auto; }
        .sg-sub { font-size: 12.5px; color: #6B7280; line-height: 1.7; margin: 8px 0 12px; }
        .sg-head .sg-sub { max-width: 560px; margin: 12px auto 0; }
        .sg-progress { font-size: 12.5px; color: #4B5563; margin-bottom: 12px; }
        .sg-bar { height: 6px; border-radius: 3px; background: #E5E7EB; overflow: hidden; margin-top: 4px; display: flex; }
        .sg-bar > span { display: block; height: 100%; background: #5B8C5A; }
        .sg-bar > .sg-bar-again { background: #F59E0B; }
        .sg-notebox { font-size: 12.5px; color: #6B7280; line-height: 1.7; background: #fff; border: 1px dashed #D1D5DB; border-radius: 8px; padding: 8px 10px; margin-bottom: 12px; }
        .sg-toolbar { display: flex; gap: 14px; flex-wrap: wrap; margin: 4px 0 12px; }
        .sg-ruby-toggle { font-size: 13px; color: #4B5563; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; }
        .sg-card { display: block; width: 100%; text-align: left; font: inherit; color: inherit; border: 2px solid var(--c); border-radius: 12px; padding: 12px 14px; background: #fff; cursor: pointer; margin-bottom: 10px; }
        .sg-card:hover:not(:disabled) { box-shadow: 0 4px 12px rgba(0,0,0,0.08); transform: translateY(-1px); }
        .sg-card:disabled { cursor: default; opacity: 0.7; }
        .sg-card.is-done { background: #F0FDF4; }
        .sg-card-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
        .sg-card-title { font-size: 16px; font-weight: 800; color: var(--c); line-height: 1.7; }
        .sg-card-stat { font-size: 12px; font-weight: 800; color: #4B5563; white-space: nowrap; }
        .sg-card-lead { font-size: 12px; color: #6B7280; margin-top: 4px; line-height: 1.7; }
        .sg-badge { font-size: 11.5px; font-weight: 800; white-space: nowrap; }
        .sg-badge.is-ok { color: #5B8C5A; }
        .sg-badge.is-again { color: #B45309; }
        .sg-searchbtn { display: block; width: 100%; padding: 12px; border-radius: 10px; border: 2px solid ${ACCENT}; background: #fff; color: ${ACCENT}; font-weight: 800; font-size: 15px; cursor: pointer; margin-bottom: 10px; }
        .sg-search { width: 100%; box-sizing: border-box; font-size: 16px; padding: 10px 12px; border-radius: 10px; border: 2px solid ${ACCENT}; margin: 8px 0; }
        .sg-point { margin-top: 6px; }
        .sg-block { background: #fff; border: 1px solid #E5E7EB; border-radius: 12px; padding: 12px 14px; margin-top: 12px; }
        .sg-h3 { font-size: 15px; margin: 0 0 6px; color: ${ACCENT}; }
        .sg-body { font-size: 14px; line-height: 1.9; margin: 0; }
        .sg-list { padding-left: 20px; margin: 0; font-size: 14px; line-height: 1.9; }
        .sg-list li { margin-bottom: 4px; white-space: pre-line; }
        .sg-notes li::marker { content: "💡 "; }
        .sg-table-wrap { overflow-x: auto; margin-top: 8px; }
        .sg-table { border-collapse: collapse; font-size: 13px; min-width: 60%; }
        .sg-table caption { font-size: 12px; color: #6B7280; text-align: left; padding-bottom: 4px; }
        .sg-table th, .sg-table td { border: 1px solid #D1D5DB; padding: 5px 8px; text-align: left; line-height: 1.6; vertical-align: top; }
        .sg-table th { background: #F3F4F6; }
        .sg-figure { width: 100%; max-width: 420px; display: block; margin: 10px auto 4px; }
        .sg-links { margin-top: 8px; font-size: 13px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
        .sg-link { font: inherit; font-size: 12.5px; border: 1px solid ${ACCENT}; color: ${ACCENT}; background: #fff; border-radius: 999px; padding: 3px 10px; cursor: pointer; }
        .sg-example { border-top: 1px solid #F3F4F6; padding: 8px 0; font-size: 14px; line-height: 1.8; }
        .sg-example:first-of-type { border-top: none; }
        .sg-ex-q { white-space: pre-line; }
        .sg-ex-a { background: #F0F9FF; border-radius: 8px; padding: 8px 10px; margin-top: 6px; white-space: pre-line; }
        .sg-ex-how { margin-top: 4px; color: #374151; }
        .sg-mini { padding: 7px 12px; border-radius: 8px; border: 1.5px solid #6B7280; background: #fff; font-weight: 700; cursor: pointer; font-size: 13px; margin-top: 6px; }
        .sg-mini:disabled { opacity: 0.4; cursor: default; }
        .sg-show { border-color: ${ACCENT}; color: ${ACCENT}; }
        .sg-speak { margin-top: 2px; padding: 5px 12px; border-radius: 999px; border: 1.5px solid ${ACCENT}; background: #fff; color: ${ACCENT}; font-weight: 700; cursor: pointer; font-size: 12.5px; }
        .sg-speak.is-on { background: ${ACCENT}; color: #fff; }
        .sg-marks { display: flex; gap: 10px; margin-top: 16px; }
        .sg-mark { flex: 1; padding: 12px; border-radius: 10px; font-weight: 800; font-size: 15px; cursor: pointer; background: #fff; }
        .sg-mark.is-ok { border: 2px solid #5B8C5A; color: #5B8C5A; }
        .sg-mark.is-ok.is-on { background: #5B8C5A; color: #fff; }
        .sg-mark.is-again { border: 2px solid #D97706; color: #B45309; }
        .sg-mark.is-again.is-on { background: #F59E0B; color: #fff; border-color: #F59E0B; }
        .sg-nav { display: flex; justify-content: space-between; gap: 10px; margin-top: 8px; }
        .sg-backup { background: #fff; border: 1px solid #E5E7EB; border-radius: 12px; padding: 12px 14px; margin-top: 18px; font-size: 13px; }
        .sg-backup-row { display: flex; gap: 8px; }
        .sg-backup-row .sg-mini { flex: 1; }
        .sg-small { font-size: 11.5px; color: #6B7280; margin-top: 6px; line-height: 1.6; }
        .sg-meta { font-size: 12px; color: #6B7280; line-height: 1.7; margin-top: 18px; }
        ruby rt { font-size: 0.55em; color: #6B7280; }
      `}</style>
      <div className="sg-inner">{content}</div>
    </div>
  );
}
