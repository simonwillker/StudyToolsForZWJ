import React, { useEffect, useState } from "react";
import { buildTodayPlan } from "./todayPlan";
import { LEVEL_META } from "./eikenLevels";
import { COURSES } from "./sapixSubjects";
import { CERTS } from "./claudeCert/certs";
import { dateKeyOf } from "./claudeCert/studyCore";
import { statusOf, WEEKDAY } from "./schedule";
import { onSyncStatus } from "./cloudSync";

function readLocal(key) {
  try {
    return window.localStorage.getItem(key);
  } catch (e) {
    return null;
  }
}

function plan(learner) {
  return buildTodayPlan({ learner, read: readLocal, today: dateKeyOf(new Date()), eikenLevels: LEVEL_META, sapixCourses: COURSES, certs: CERTS });
}

/**
 * アプリ選択画面の一番上の「きょうやること」（v1.51.0〜）。
 * onOpen({ app, level?, course?, cert? }) でその画面を開く。
 */
export default function TodayPanel({ learner, onOpen }) {
  const [p, setP] = useState(() => plan(learner));
  // 同期でほかの端末の記録が来たら・画面にもどったら数え直す
  useEffect(() => {
    const refresh = () => setP(plan(learner));
    const off = onSyncStatus(refresh);
    const vis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", vis);
    return () => {
      off();
      document.removeEventListener("visibilitychange", vis);
    };
  }, [learner]);

  const d = new Date();
  const dateLabel = `${d.getMonth() + 1}/${d.getDate()}（${WEEKDAY[d.getDay()]}）`;
  const { review, schedule } = p;
  const chips = [
    ...review.kanji.map((x) => ({ key: `k${x.grade}`, app: "漢字", label: x.label, due: x.due, color: "#B5452F", open: { app: "kanji" } })),
    ...review.eiken.map((x) => ({ key: `e${x.level}`, app: "英検", label: x.label, due: x.due, color: "#8A3B2F", open: { app: "eiken", level: x.level } })),
    ...review.sapix.map((x) => ({ key: `s${x.grade}${x.subject}`, app: "Sapix", label: x.label, due: x.due, color: "#2F7A8A", open: { app: "sapix", course: { grade: x.grade, subject: x.subject } } })),
    ...review.claudeCert.map((x) => ({ key: `c${x.cert}`, app: "Claude 認定", label: x.label, due: x.due, color: "#C8743D", open: { app: "claudeCert", cert: x.cert } })),
  ];

  return (
    <div className="today-panel">
      <style>{`
        .today-panel { background: #fff; border: 2px solid #2B2E28; border-radius: 14px; padding: 16px; margin: 0 0 18px; text-align: left; }
        .today-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
        .today-title { font-size: 18px; font-weight: 800; color: #2B2E28; }
        .today-date { font-size: 13px; color: #6B7280; font-weight: 700; }
        .today-sec { margin-top: 12px; }
        .today-sec-title { font-size: 13px; font-weight: 800; color: #4B5563; margin-bottom: 6px; }
        .today-chips { display: flex; flex-wrap: wrap; gap: 8px; }
        .today-chip { min-height: 44px; display: inline-flex; align-items: center; gap: 6px; border: 1.5px solid var(--c); color: var(--c); background: #fff; border-radius: 999px; padding: 6px 14px; font-size: 14px; font-weight: 800; cursor: pointer; font-family: inherit; }
        .today-chip small { color: #6B7280; font-weight: 700; font-size: 12px; }
        .today-chip b { background: var(--c); color: #fff; border-radius: 999px; padding: 1px 8px; font-size: 13px; }
        .today-none { font-size: 13px; color: #6B7280; line-height: 1.6; }
        .today-sched { width: 100%; min-height: 44px; display: block; text-align: left; border: 1.5px solid #3B6E5A; border-radius: 10px; background: #fff; padding: 10px 12px; cursor: pointer; font-family: inherit; color: #2B2E28; }
        .today-sched-sum { font-size: 14px; font-weight: 800; color: #3B6E5A; }
        .today-sched ul { list-style: none; margin: 6px 0 0; padding: 0; }
        .today-sched li { display: flex; align-items: center; gap: 8px; font-size: 13.5px; padding: 3px 0; }
        .today-st { font-size: 11px; font-weight: 800; border-radius: 6px; padding: 1px 6px; white-space: nowrap; }
        .today-sched li.done span.t { color: #9AA093; text-decoration: line-through; }
      `}</style>
      <div className="today-head">
        <div className="today-title">✅ きょうやること</div>
        <div className="today-date">{dateLabel}</div>
      </div>

      <div className="today-sec">
        <div className="today-sec-title">🔁 今日の復習{p.reviewTotal > 0 ? `（${p.reviewTotal}問）` : ""}</div>
        {chips.length ? (
          <div className="today-chips">
            {chips.map((c) => (
              <button key={c.key} className="today-chip" style={{ "--c": c.color }} onClick={() => onOpen(c.open)}>
                <small>{c.app}</small> {c.label} <b>{c.due}問</b>
              </button>
            ))}
          </div>
        ) : (
          <div className="today-none">今日の復習はありません。まちがえた問題は 1日後・3日後・7日後にここに出ます。</div>
        )}
      </div>

      <div className="today-sec">
        <div className="today-sec-title">🗓 きょうの予定</div>
        <button className="today-sched" onClick={() => onOpen({ app: "schedule" })}>
          {schedule.total ? (
            <>
              <div className="today-sched-sum">
                {schedule.total} 件（完了 {schedule.done}
                {schedule.doing ? `・進行中 ${schedule.doing}` : ""}）
              </div>
              <ul>
                {schedule.items.slice(0, 6).map((it) => {
                  const st = statusOf(it.status);
                  return (
                    <li key={it.id} className={it.status === "done" ? "done" : ""}>
                      <span className="today-st" style={{ color: st.color, background: st.bg }}>{st.label}</span>
                      <span className="t">{it.title}</span>
                    </li>
                  );
                })}
                {schedule.items.length > 6 && <li>ほか {schedule.items.length - 6} 件</li>}
              </ul>
            </>
          ) : (
            <span className="today-none">きょうの予定はまだありません。押すとスケジュール管理で追加できます。</span>
          )}
        </button>
      </div>
    </div>
  );
}
