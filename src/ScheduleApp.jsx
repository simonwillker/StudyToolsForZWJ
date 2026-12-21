import React, { useEffect, useMemo, useRef, useState } from "react";
import { LEARNERS } from "./learner";
import {
  STATUSES, FINISH_STATUSES, SUBJECTS, statusOf, subjectOf,
  ymd, parseYmd, addDays, clockOf, weekStart, weekDays, dayLabel, weekLabel,
  durationMinutes, formatMinutes, daySummary, weekSummary,
  itemsOf, addItem, updateItem, removeItem, moveItem, startItem, finishItem, copyPreviousWeek,
  loadSchedule, saveSchedule,
  isDayOpen, setDayOpen, setWeekOpen, loadFolds, saveFolds,
  loadBoard, saveBoard, BOARD_MAX_LENGTH,
  dailyTotals, totalsSummary,
  placeItem, resizeItem, unplaceItem, plannedMinutes, planStartMin, minToClock, clampPlanMin,
  canCheck, isChecked, checkItem, uncheckItem,
} from "./schedule";
import { getMe, memberOf } from "./familyBoard";
import ScheduleBlocks from "./ScheduleBlocks";
import ScheduleLottery from "./ScheduleLottery";
import { RANDOM_SUBJECT, RANDOM_LABEL, candidateLabel } from "./scheduleLottery";
import { downloadBackup, parseBackup, applyBackup, describeBackup } from "./scheduleBackup";
import { getSyncConfig, getSyncStatus, onSyncStatus, syncNow } from "./cloudSync";
import CloudSyncPanel from "./CloudSyncPanel";

/* ============================================================
   スケジュール管理：週（月〜日）ごとに毎日の学習内容を決めて、
   開始・終了の時刻と状態を記録する。ロジックは schedule.js。
   ============================================================ */

const FONT = "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif";

/** 表示のしかた（📋 リスト／🧱 ブロック）。端末ごとに覚える（v1.74.0〜） */
const VIEW_KEY = "studyToolsScheduleViewV1";
function loadView() {
  try {
    return window.localStorage.getItem(VIEW_KEY) === "blocks" ? "blocks" : "list";
  } catch (e) {
    return "list";
  }
}

function todayStr() {
  return ymd(new Date());
}

/** 状態の色つきの選択（あとからいつでも変えられる） */
function StatusSelect({ value, onChange }) {
  const st = statusOf(value);
  return (
    <select
      className="sc-status"
      style={{ color: st.color, background: st.bg, borderColor: st.color }}
      value={st.id}
      onChange={(e) => onChange(e.target.value)}
      aria-label="状態"
    >
      {STATUSES.map((s) => (
        <option key={s.id} value={s.id}>{s.label}</option>
      ))}
    </select>
  );
}

/** 項目名と分類名が同じ（「算数」の分類で項目名も「算数」など）。v1.94.0〜 そのときは分類の印を出さない */
function sameAsSubject(item) {
  const s = subjectOf(item && item.subject);
  return !!s.id && String((item && item.title) || "").trim() === s.label;
}

function SubjectTag({ id, title }) {
  const s = subjectOf(id);
  if (!s.id || sameAsSubject({ subject: id, title })) return null;
  return <span className="sc-subject" style={{ "--sc": s.color }}>{s.label}</span>;
}

/** 分類の選択。最後に「🎲 ランダム（くじ引き）」（v1.94.0〜）。ランダムのときだけ項目名の横に 🎲 が出る */
function SubjectSelect({ value, onChange, ...rest }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {SUBJECTS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
      <option value={RANDOM_SUBJECT}>{RANDOM_LABEL}</option>
    </select>
  );
}

/**
 * 項目名の入力。分類が「🎲 ランダム」のときだけ横に 🎲 のボタン（v1.94.0〜）。
 * 押すとくじ引きの画面が開き、決まった項目名がここに入る（分類も決まった科目になるので 🎲 は消える）
 */
function TitleInput({ random, onDice, ...rest }) {
  return (
    <div className="sc-title-in">
      <input {...rest} />
      {random && (
        <button type="button" className="sc-dice" onClick={onDice} aria-label="くじ引きで項目名を決める" title="くじ引きで決める">🎲</button>
      )}
    </div>
  );
}

/** くじで決めた項目の小さな印（v1.94.0〜） */
function RandomMark({ item }) {
  if (!item.random) return null;
  return <span className="sc-random" title="くじ引きで決めた項目">🎲 くじ</span>;
}

/** 項目の編集（名前・メモ・分類・時刻・状態・削除） */
function ItemEditor({ item, onSave, onCancel, onDelete, onLottery }) {
  const [f, setF] = useState({ ...item });
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const isRandom = f.subject === RANDOM_SUBJECT;
  const lottery = () => onLottery((r) => setF((x) => ({ ...x, title: r.title, subject: r.subject, random: true })));
  // 分類を手で変えたら、くじで決めた印は外す
  const setSubject = (v) => setF((x) => ({ ...x, subject: v, random: false }));
  return (
    <div className="sc-edit">
      <label>項目名<TitleInput random={isRandom} onDice={lottery} value={f.title} onChange={set("title")} maxLength={60} /></label>
      {isRandom && <div className="sc-dice-hint">🎲 を押して、くじで項目を決めよう</div>}
      <label>メモ（任意）<textarea value={f.memo} onChange={set("memo")} rows={2} maxLength={300} /></label>
      <div className="sc-edit-row">
        <label>分類
          <SubjectSelect value={f.subject} onChange={setSubject} />
        </label>
        <label>状態
          <select value={f.status} onChange={set("status")}>
            {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
      </div>
      <div className="sc-edit-row">
        <label>開始<input type="time" value={f.start} onChange={set("start")} /></label>
        <label>終了<input type="time" value={f.end} onChange={set("end")} /></label>
      </div>
      {f.random && <div className="sc-edit-dur"><RandomMark item={f} /> くじ引きで決めた項目</div>}
      {f.start && f.end && <div className="sc-edit-dur">所要時間：{formatMinutes(durationMinutes(f))}</div>}
      <div className="sc-edit-btns">
        <button className="sc-btn primary" onClick={() => onSave(f)} disabled={!f.title.trim() || isRandom}>保存</button>
        <button className="sc-btn" onClick={onCancel}>やめる</button>
        <button className="sc-btn danger" onClick={onDelete}>削除</button>
      </div>
    </div>
  );
}

/** ✅ 確認済みの表示（だれが・いつ）。v1.76.0〜 */
function checkedLabel(item) {
  const who = memberOf(item.checkedBy);
  const d = new Date(item.checkedAt);
  const when = `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `✅ 確認済み${who ? `（${who.icon} ${who.label}・${when}）` : `（${when}）`}`;
}

/** 項目ぜんたいの色（v1.77.0〜）：確認済み＝緑、完了（確認まち）＝ピンク、やらなかった＝グレー、ほかは白 */
function itemTone(item) {
  if (isChecked(item)) return "checked";
  if (item.status === "done") return "waiting";
  if (item.status === "skipped") return "skipped";
  return "";
}

function CheckButton({ item, actions }) {
  if (!canCheck(item)) return null;
  if (isChecked(item)) {
    return (
      <div className="sc-checked">
        <span>{checkedLabel(item)}</span>
        <button className="sc-btn link" onClick={() => actions.uncheck(item)}>取り消す</button>
      </div>
    );
  }
  return <button className="sc-btn check" onClick={() => actions.check(item)}>✔ 確認する</button>;
}

function ItemRow({ item, index, count, editing, finishing, actions }) {
  const dur = durationMinutes(item);
  if (editing) {
    return (
      <ItemEditor
        item={item}
        onSave={(f) => actions.save(item.id, f)}
        onCancel={actions.closeEdit}
        onDelete={() => actions.remove(item)}
        onLottery={actions.openLottery}
      />
    );
  }
  const st = statusOf(item.status);
  return (
    <div className={`sc-item ${itemTone(item)}`} style={{ "--st": st.color, "--stbg": st.bg }}>
      <div className="sc-item-top">
        <div className="sc-item-main">
          <div className="sc-item-title">
            <SubjectTag id={item.subject} title={item.title} />
            {/* 分類名と同じ項目名は、分類の印のかわりに項目名を分類の色で */}
            <span style={sameAsSubject(item) ? { color: subjectOf(item.subject).color } : undefined}>{item.title}</span>
            <RandomMark item={item} />
          </div>
          {item.memo && <div className="sc-item-memo">{item.memo}</div>}
          {planStartMin(item) !== null && (
            <div className="sc-item-plan">🧱 予定 {item.plan}〜{minToClock(planStartMin(item) + clampPlanMin(item.planMin))}</div>
          )}
          <div className="sc-item-time">
            {item.start || item.end ? `${item.start || "--:--"}〜${item.end || (item.status === "doing" ? "（進行中）" : "--:--")}` : "時刻の記録なし"}
            {dur !== null && <b>　{formatMinutes(dur)}</b>}
          </div>
        </div>
        <StatusSelect value={item.status} onChange={(v) => actions.patch(item.id, { status: v })} />
      </div>
      {finishing ? (
        <div className="sc-finish">
          <span>どうでしたか？</span>
          {FINISH_STATUSES.map((id, i) => (
            <button
              key={id}
              className={`sc-btn ${i === 0 ? "primary" : ""}`}
              onClick={() => actions.finish(item.id, id)}
            >
              {statusOf(id).label}
            </button>
          ))}
          <button className="sc-btn link" onClick={actions.closeFinish}>やめる</button>
        </div>
      ) : (
        <div className="sc-item-btns">
          {item.status === "doing" ? (
            <button className="sc-btn primary" onClick={() => actions.openFinish(item.id)}>■ 終了</button>
          ) : (
            <button className="sc-btn" onClick={() => actions.start(item)}>▶ 開始</button>
          )}
          <button className="sc-btn" onClick={() => actions.openEdit(item.id)}>✎ 編集</button>
          <CheckButton item={item} actions={actions} />
          <button className="sc-btn icon" onClick={() => actions.move(item.id, -1)} disabled={index === 0} aria-label="上へ">↑</button>
          <button className="sc-btn icon" onClick={() => actions.move(item.id, 1)} disabled={index === count - 1} aria-label="下へ">↓</button>
        </div>
      )}
    </div>
  );
}

function AddForm({ onAdd, onLottery }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [memo, setMemo] = useState("");
  const [subject, setSubjectState] = useState("");
  const [picked, setPicked] = useState(false); // くじで決めた
  const isRandom = subject === RANDOM_SUBJECT;
  const setSubject = (v) => {
    setSubjectState(v);
    setPicked(false);
  };
  const submit = (e) => {
    e.preventDefault();
    if (!title.trim() || isRandom) return;
    onAdd({ title, memo, subject, ...(picked ? { random: true } : {}) });
    setTitle("");
    setMemo("");
    setPicked(false);
  };
  // 🎲：くじで決まった項目名と分類をフォームに入れる（「追加」で確定）
  const lottery = () =>
    onLottery((r) => {
      setTitle(r.title);
      setSubjectState(r.subject);
      setPicked(true);
    });
  if (!open) return <button className="sc-add-open" onClick={() => setOpen(true)}>＋ 学習項目を追加</button>;
  return (
    <form className="sc-add" onSubmit={submit}>
      <TitleInput random={isRandom} onDice={lottery} autoFocus placeholder={isRandom ? "🎲 を押してくじ引き" : "項目名（例：英検 単語 1組）"} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} />
      {isRandom && <div className="sc-dice-hint">🎲 を押して、くじで項目を決めよう</div>}
      {picked && !isRandom && <div className="sc-dice-hint"><RandomMark item={{ random: true }} /> くじで決まりました。「追加」で入ります</div>}
      <input placeholder="メモ（任意）" value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={300} />
      <div className="sc-add-row">
        <SubjectSelect value={subject} onChange={setSubject} aria-label="分類" />
        <button type="submit" className="sc-btn primary" disabled={!title.trim() || isRandom}>追加</button>
        <button type="button" className="sc-btn link" onClick={() => setOpen(false)}>閉じる</button>
      </div>
    </form>
  );
}

/**
 * 公示版（v1.53.0〜）：スケジュールの一番上に出す、勉強のルールなどの掲示板。
 * 「✎ 書く」で書きかえ、勉強者ごとに保存（同期の対象）。
 */
function BulletinBoard({ board, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const start = () => {
    setDraft(board.text);
    setEditing(true);
  };
  const save = () => {
    if (onSave(draft)) setEditing(false);
  };
  const updated = board.updatedAt ? new Date(board.updatedAt) : null;
  return (
    <section className="sc-board" aria-label="公示版">
      <div className="sc-board-head">
        <div className="sc-board-title">📌 公示版<small>勉強のルール</small></div>
        {!editing && (
          <button className="sc-btn" onClick={start}>✎ {board.text ? "書きかえる" : "書く"}</button>
        )}
      </div>
      {editing ? (
        <div>
          <textarea
            className="sc-board-input"
            value={draft}
            maxLength={BOARD_MAX_LENGTH}
            rows={Math.min(14, Math.max(5, draft.split("\n").length + 1))}
            placeholder={"例）\n・平日は 19:00 までに宿題を終わらせる\n・英検の単語は毎日 35 語\n・まちがえた問題は「今日の復習」でその日のうちに\n・ゲームは勉強が全部終わってから 30 分"}
            onChange={(e) => setDraft(e.target.value)}
            autoFocus
          />
          <div className="sc-board-actions">
            <button className="sc-btn primary" onClick={save}>保存</button>
            <button className="sc-btn" onClick={() => setEditing(false)}>やめる</button>
            <span className="sc-board-count">{draft.length}／{BOARD_MAX_LENGTH}</span>
          </div>
        </div>
      ) : board.text ? (
        <>
          <div className="sc-board-text">{board.text}</div>
          {updated && (
            <div className="sc-board-when">
              {updated.getMonth() + 1}/{updated.getDate()} {clockOf(updated)} に更新
            </div>
          )}
        </>
      ) : (
        <div className="sc-board-empty">まだルールが書かれていません。「✎ 書く」で、勉強の決まりごとを書いておけます。</div>
      )}
    </section>
  );
}

/** 📊 毎日の学習時間（v1.73.0〜）：日ごとの合計を、分類の色で積んだ横棒で並べる。期間は表示中の週・直近 30 日 */
const TIME_RANGES = [
  { id: "week", label: "この週" },
  { id: "30", label: "直近30日" },
];
const TIME_OPEN_KEY = "studyToolsScheduleTimeOpenV1";

function StudyTimeLog({ data, monday, today }) {
  const [open, setOpen] = useState(() => {
    try {
      return window.localStorage.getItem(TIME_OPEN_KEY) !== "0";
    } catch (e) {
      return true;
    }
  });
  const [range, setRange] = useState("week");
  const toggle = () => {
    const next = !open;
    setOpen(next);
    try {
      window.localStorage.setItem(TIME_OPEN_KEY, next ? "1" : "0");
    } catch (e) {
      // 覚えられなくても動く
    }
  };
  const list = useMemo(() => {
    if (range === "30") return dailyTotals(data, addDays(today, -29), today).reverse();
    return dailyTotals(data, monday, addDays(monday, 6));
  }, [data, monday, today, range]);
  const sum = useMemo(() => totalsSummary(list, today), [list, today]);
  const max = Math.max(60, ...list.map((x) => x.minutes));
  const subjects = SUBJECTS.filter((sb) => sum.bySubject[sb.id]);

  return (
    <div className="sc-time">
      <button className="sc-time-head" onClick={toggle} aria-expanded={open}>
        <span>{open ? "▾" : "▸"} 📊 毎日の学習時間</span>
        <span className="sc-time-head-sum">
          {range === "week" ? "この週" : "30日"} 合計 <b>{formatMinutes(sum.minutes)}</b>
        </span>
      </button>
      {open && (
        <div className="sc-time-body">
          <div className="sc-time-ranges">
            {TIME_RANGES.map((r) => (
              <button key={r.id} className={`sc-time-range ${range === r.id ? "on" : ""}`} onClick={() => setRange(r.id)}>{r.label}</button>
            ))}
          </div>
          <div className="sc-time-stats">
            <div><small>合計</small><b>{formatMinutes(sum.minutes)}</b></div>
            <div><small>1日平均</small><b>{formatMinutes(sum.avg)}</b></div>
            <div><small>勉強した日</small><b>{sum.studiedDays}<span>／{sum.days}日</span></b></div>
            <div><small>いちばん長い日</small><b>{sum.best ? formatMinutes(sum.best.minutes) : "—"}</b>{sum.best && <span className="sc-time-best">{dayLabel(sum.best.date)}</span>}</div>
          </div>
          <div className="sc-time-rows">
            {list.map((x) => (
              <div key={x.date} className={`sc-time-row ${x.date === today ? "today" : ""} ${x.date > today ? "future" : ""}`}>
                <div className="sc-time-date">{dayLabel(x.date)}</div>
                <div className="sc-time-track" aria-hidden="true">
                  {SUBJECTS.map((sb) =>
                    x.bySubject[sb.id] ? (
                      <span key={sb.id} style={{ width: `${(x.bySubject[sb.id] / max) * 100}%`, background: sb.color || "#9AA093" }} />
                    ) : null
                  )}
                </div>
                <div className="sc-time-min">{x.minutes ? formatMinutes(x.minutes) : x.date > today ? "" : "0分"}</div>
              </div>
            ))}
          </div>
          {subjects.length > 0 && (
            <div className="sc-time-legend">
              {subjects.map((sb) => (
                <span key={sb.id}><i style={{ background: sb.color || "#9AA093" }} />{sb.label} {formatMinutes(sum.bySubject[sb.id])}</span>
              ))}
            </div>
          )}
          <div className="sc-time-note">開始と終了の時刻を記録した項目の時間を、日ごとに足しています（「▶ 開始」「■ 終了」か「✎ 編集」で時刻を入れた項目）。</div>
        </div>
      )}
    </div>
  );
}

export default function ScheduleApp({ learner, onBack }) {
  const [data, setData] = useState(() => loadSchedule(learner));
  const [board, setBoard] = useState(() => loadBoard(learner));
  const [monday, setMonday] = useState(() => weekStart(todayStr()));
  const [today, setToday] = useState(todayStr);
  const [editing, setEditing] = useState(null); // "date|id"
  const [view, setView] = useState(loadView);
  const changeView = (v) => {
    setView(v);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch (e) {
      // 覚えられなくても動く
    }
  };
  const [finishing, setFinishing] = useState(null); // "date|id"
  // 🎲 くじ引き（v1.94.0〜）：開いているときは { onDecide }
  const [lottery, setLottery] = useState(null);
  const openLottery = (onDecide) => setLottery({ onDecide });
  const [msg, setMsg] = useState(null);
  // 日ごとの折りたたみ（v1.52.0〜）。既定は今日だけ開く。開け閉めはこの端末に覚える
  const [folds, setFolds] = useState(() => loadFolds(learner));
  const changeFolds = (next) => {
    setFolds(next);
    saveFolds(next, learner);
  };
  const fileRef = useRef(null);
  const [sync, setSync] = useState(getSyncStatus);
  const [syncing, setSyncing] = useState(false);
  // 「同期の設定を直す」で、この画面の中に同期の設定を開く
  const [showSyncSettings, setShowSyncSettings] = useState(false);
  const syncOn = !!getSyncConfig();

  /* 同期（v1.48.1〜）：開いたとき・画面にもどったとき・開いているあいだ 1 分ごとに、
     ほかの端末の予定を取り込む。取り込んだら画面を読み直す。 */
  const runSync = async () => {
    if (!getSyncConfig()) return;
    setSyncing(true);
    await syncNow();
    setSyncing(false);
  };
  useEffect(() => {
    const off = onSyncStatus((s) => {
      setSync(s);
      setData(loadSchedule(learner));
      setBoard(loadBoard(learner));
    });
    if (!getSyncConfig()) return off;
    runSync();
    const onVisible = () => {
      if (document.visibilityState === "visible") runSync();
    };
    document.addEventListener("visibilitychange", onVisible);
    const t = setInterval(() => {
      if (document.visibilityState === "visible") syncNow();
    }, 60000);
    return () => {
      off();
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(t);
    };
  }, [learner]); // eslint-disable-line react-hooks/exhaustive-deps
  const color = (LEARNERS.find((l) => l.id === learner) || LEARNERS[0]).color;

  /* v1.53.1〜：開いたときに今日の欄まで自動で動かすのはやめた（一番上の公示版が見えなくなるため）。
     ほかの日は折りたたまれているので今日の欄は近く、「↓ 今日へ」でも動ける。 */
  const scrollToToday = () => {
    const el = document.querySelector(".sc-day.today");
    if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  // 日付が変わったら「今日」を動かす（開きっぱなしの iPad でも）
  useEffect(() => {
    const t = setInterval(() => setToday(todayStr()), 60000);
    return () => clearInterval(t);
  }, []);

  const commit = (next) => {
    setData(next);
    if (!saveSchedule(next, learner)) setMsg({ kind: "ng", text: "保存できませんでした（端末の容量がいっぱいかもしれません）。" });
  };

  const days = weekDays(monday);
  const week = useMemo(() => weekSummary(data, monday), [data, monday]);
  const isThisWeek = monday === weekStart(today);
  const prevWeekCount = weekDays(addDays(monday, -7)).reduce((n, d) => n + itemsOf(data, d).length, 0);

  const actionsFor = (date) => ({
    patch: (id, p) => commit(updateItem(data, date, id, p)),
    save: (id, f) => {
      commit(updateItem(data, date, id, { title: f.title, memo: f.memo, subject: f.subject, status: f.status, start: f.start, end: f.end, random: f.random === true }));
      setEditing(null);
    },
    remove: (item) => {
      if (!window.confirm(`「${item.title}」を削除します。よろしいですか？`)) return;
      commit(removeItem(data, date, item.id));
      setEditing(null);
    },
    move: (id, dir) => commit(moveItem(data, date, id, dir)),
    start: (item) => {
      if (item.end && !window.confirm("開始し直すと、記録した時刻は今の時刻に置きかわります。よろしいですか？")) return;
      commit(startItem(data, date, item.id));
    },
    finish: (id, status) => {
      commit(finishItem(data, date, id, status));
      setFinishing(null);
    },
    place: (id, want, len) => {
      const r = placeItem(data, date, id, want, len);
      if (r.placedAt === null) return false;
      commit(r.data);
      return true;
    },
    resize: (id, len) => commit(resizeItem(data, date, id, len)),
    check: (item) => {
      const me = getMe();
      if (me === "child" && !window.confirm("この端末は「こども」になっています。おうちの人が確かめましたか？")) return;
      commit(checkItem(data, date, item.id, me || ""));
    },
    uncheck: (item) => {
      if (!window.confirm(`「${item.title}」の確認を取り消します。よろしいですか？`)) return;
      commit(uncheckItem(data, date, item.id));
    },
    unplace: (id) => commit(unplaceItem(data, date, id)),
    openEdit: (id) => { setEditing(`${date}|${id}`); setFinishing(null); },
    closeEdit: () => setEditing(null),
    openFinish: (id) => setFinishing(`${date}|${id}`),
    closeFinish: () => setFinishing(null),
    openLottery,
  });

  const handleCopy = () => {
    const thisCount = week.total;
    const q = thisCount
      ? `前の週の予定（${prevWeekCount}項目）の項目名を、今の週の予定に足します（今ある ${thisCount} 項目はそのまま。メモ・時刻・状態はコピーしません）。よろしいですか？`
      : `前の週の予定（${prevWeekCount}項目）の項目名を、同じ曜日にコピーします（メモ・時刻・状態はコピーしません）。よろしいですか？`;
    if (!window.confirm(q)) return;
    const r = copyPreviousWeek(data, monday);
    commit(r.data);
    setMsg({ kind: "ok", text: `${r.added} 項目をコピーしました（項目名だけ。メモ・時刻は空、状態は未着手）。` });
  };

  const handleExport = () => {
    const d = downloadBackup(learner);
    setMsg({ kind: "ok", text: `${d.days}日ぶん・${d.items}項目の予定を書き出しました。ファイルを安全な場所に保存してください。` });
  };

  const handleImport = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const r = parseBackup(await file.text());
    if (!r.ok) return setMsg({ kind: "ng", text: r.error });
    const d = describeBackup(r.backup);
    const when = d.exportedAt ? new Date(d.exportedAt).toLocaleDateString() : "日付不明";
    const ok = window.confirm(
      `${when} のバックアップです。\n\n` +
        `・予定のある日　${d.days}日${d.from ? `（${d.from}〜${d.to}）` : ""}\n` +
        `・学習項目　${d.items}項目（完了 ${d.done}）\n` +
        (d.hasBoard ? `・公示版（勉強のルール）あり\n` : "") +
        `\n` +
        `今この端末にある ${learner} さんのスケジュールは、これで置き換えられます。よろしいですか？`
    );
    if (!ok) return;
    applyBackup(r.backup, learner);
    setData(loadSchedule(learner));
    setBoard(loadBoard(learner));
    setMsg({ kind: "ok", text: "スケジュールを戻しました。" });
  };

  return (
    <div className="schedule-app" style={{ "--c": color }}>
      <style>{`
        .schedule-app { min-height: 100vh; background: #F7F6F2; font-family: ${FONT}; padding: 20px 16px 60px; color: #2B2E28; }
        .sc-inner { max-width: 640px; margin: 0 auto; }
        .sc-back { background: none; border: none; color: #6B7280; font-size: 14px; cursor: pointer; padding: 0; text-decoration: underline; }
        .sc-title { font-family: 'Shippori Mincho', serif; font-size: 26px; margin: 14px 0 4px; }
        .sc-who { font-size: 15px; margin-bottom: 12px; color: #6B7280; }
        .sc-who b { color: var(--c); font-size: 18px; }
        .sc-nav { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
        .sc-nav-label { flex: 1; text-align: center; font-weight: 800; font-size: 15px; }
        .sc-nav button { background: #fff; border: 1.5px solid #D8DCD3; border-radius: 10px; padding: 7px 12px; cursor: pointer; font-size: 14px; white-space: nowrap; color: #2B2E28; }
        .sc-nav-today { text-align: center; margin-bottom: 12px; min-height: 22px; }
        .sc-nav-today button { background: none; border: none; color: var(--c); font-weight: 800; text-decoration: underline; cursor: pointer; font-size: 13px; }
        .sc-time { background: #fff; border: 1px solid #E4E2DA; border-radius: 12px; margin-bottom: 12px; }
        .sc-time-head { width: 100%; display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; background: none; border: none; padding: 12px 16px; font-size: 15px; font-weight: 800; color: #2B2E28; cursor: pointer; text-align: left; font-family: inherit; }
        .sc-time-head-sum { font-size: 13px; font-weight: 400; color: #6B7280; }
        .sc-time-head-sum b { color: #2F7A4F; font-size: 15px; }
        .sc-time-body { padding: 0 16px 14px; }
        .sc-time-ranges { display: flex; gap: 8px; margin-bottom: 10px; }
        .sc-time-range { border: 1.5px solid #2F7A4F; background: #fff; color: #2F7A4F; border-radius: 999px; padding: 5px 14px; font-weight: 800; font-size: 13px; cursor: pointer; font-family: inherit; }
        .sc-time-range.on { background: #2F7A4F; color: #fff; }
        .sc-time-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
        @media (max-width: 560px) { .sc-time-stats { grid-template-columns: repeat(2, 1fr); } }
        .sc-time-stats > div { background: #F7F6F2; border-radius: 10px; padding: 8px 10px; }
        .sc-time-stats small { display: block; font-size: 11.5px; color: #6B7280; }
        .sc-time-stats b { font-size: 17px; color: #2B2E28; }
        .sc-time-stats b span { font-size: 12px; font-weight: 400; color: #6B7280; }
        .sc-time-best { display: block; font-size: 11.5px; color: #6B7280; }
        .sc-time-rows { display: flex; flex-direction: column; gap: 4px; }
        .sc-time-row { display: grid; grid-template-columns: 7.5em 1fr 6.5em; align-items: center; gap: 8px; font-size: 13px; }
        .sc-time-row.today .sc-time-date { font-weight: 800; color: #2F7A4F; }
        .sc-time-row.future { opacity: .45; }
        .sc-time-date { white-space: nowrap; color: #4B5563; }
        .sc-time-track { height: 14px; background: #F0EFE9; border-radius: 999px; overflow: hidden; display: flex; }
        .sc-time-track span { height: 100%; }
        .sc-time-min { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .sc-time-legend { display: flex; flex-wrap: wrap; gap: 6px 12px; margin-top: 10px; font-size: 12px; color: #4B5563; }
        .sc-time-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; }
        .sc-time-note { margin-top: 8px; font-size: 11.5px; color: #9AA093; }
        .sc-sum { background: #fff; border: 1px solid #E4E2DA; border-radius: 12px; padding: 14px 16px; margin-bottom: 12px; }
        .sc-sum-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; }
        .sc-sum-rate { font-size: 28px; font-weight: 800; color: var(--c); font-variant-numeric: tabular-nums; }
        .sc-sum-rate small { font-size: 13px; color: #6B7280; font-weight: 700; margin-left: 6px; }
        .sc-sum-time { font-size: 14px; color: #6B7280; }
        .sc-sum-time b { color: #2B2E28; font-size: 16px; }
        .sc-bar { display: flex; height: 10px; border-radius: 999px; overflow: hidden; background: #EEE; margin: 10px 0 8px; }
        .sc-bar span { display: block; height: 100%; }
        .sc-legend { display: flex; flex-wrap: wrap; gap: 6px 12px; font-size: 12px; color: #4B5563; }
        .sc-legend i { display: inline-block; width: 10px; height: 10px; border-radius: 3px; margin-right: 4px; vertical-align: -1px; }
        .sc-copy { display: block; width: 100%; background: #fff; border: 1.5px dashed #C9CDC3; border-radius: 10px; padding: 9px; cursor: pointer; font-size: 13px; color: #4B5563; margin-bottom: 12px; }
        .sc-msg { margin-bottom: 12px; padding: 8px 10px; border-radius: 6px; font-size: 12.5px; line-height: 1.6; display: flex; justify-content: space-between; gap: 8px; }
        .sc-msg.ok { background: #F2F8F4; color: #1C4433; }
        .sc-msg.ng { background: #FEF2F2; color: #991B1B; }
        .sc-msg button { background: none; border: none; cursor: pointer; color: inherit; }
        .sc-day { background: #fff; border: 1px solid #E4E2DA; border-radius: 12px; padding: 12px 14px; margin-bottom: 12px; }
        .sc-day.today { border: 2px solid var(--c); box-shadow: 0 2px 10px rgba(0,0,0,0.06); }
        .sc-day-head { display: flex; justify-content: space-between; align-items: baseline; gap: 4px 8px; flex-wrap: wrap; padding: 0 0 6px; width: 100%; min-height: 44px; background: none; border: none; text-align: left; cursor: pointer; font-family: inherit; color: inherit; }
        .sc-day.closed { padding: 4px 14px; }
        .sc-day.closed .sc-day-head { padding: 6px 0; align-items: center; }
        .sc-fold-mark { display: inline-block; width: 18px; color: #9AA093; font-size: 13px; }
        .sc-day-dots { flex-basis: 100%; display: flex; gap: 4px; padding-left: 18px; }
        .sc-day-dots i { width: 10px; height: 10px; border-radius: 3px; }
        .sc-fold-all { display: flex; justify-content: flex-end; gap: 8px; margin-bottom: 8px; }
        .sc-fold-all { flex-wrap: wrap; align-items: center; }
        .sc-btn.check { border-color: #2F7A4F; color: #2F7A4F; font-weight: 800; }
        .sc-checked { display: inline-flex; align-items: center; gap: 4px; flex-wrap: wrap; background: #DCFCE7; color: #166534; border-radius: 8px; padding: 4px 8px; font-size: 13px; font-weight: 800; }
        .sc-checked .sc-btn.link { font-size: 12px; font-weight: 400; min-height: 0; padding: 0 4px; }
        /* v1.77.0〜 完了（確認まち）＝全体ピンク、確認済み＝全体緑、やらなかった＝全体グレー、ほかは白 */
        .sc-item.waiting, .sc-item.checked, .sc-item.skipped { border-radius: 10px; padding-right: 10px; margin: 6px 0 6px -4px; border-top: none; }
        .sc-item.waiting { background: #FCE7F3; border-left-color: #EC4899; }
        .sc-item.checked { background: #DCFCE7; border-left-color: #22C55E; }
        .sc-item.skipped { background: #E5E7EB; border-left-color: #9CA3AF; }
        .sc-item.waiting .sc-btn, .sc-item.checked .sc-btn, .sc-item.skipped .sc-btn { background: rgba(255,255,255,.85); }
        .sc-item.checked .sc-checked { background: #fff; }
        .sc-item-plan { font-size: 12.5px; color: var(--c); font-weight: 700; margin-top: 2px; }
        .sc-view { display: inline-flex; margin-right: auto; border: 1.5px solid var(--c); border-radius: 999px; overflow: hidden; }
        .sc-fold-all .sc-view button { border: none; border-radius: 0; min-height: 36px; background: #fff; color: var(--c); }
        .sc-fold-all .sc-view button.on { background: var(--c); color: #fff; }
        .sc-fold-all .sc-to-today { margin-right: auto; }
        .sc-fold-all button { min-height: 36px; background: #fff; border: 1.5px solid #D8DCD3; border-radius: 8px; padding: 4px 10px; font-size: 12.5px; font-weight: 700; color: #4B5563; cursor: pointer; font-family: inherit; }
        .sc-day-date { font-weight: 800; font-size: 16px; }
        .sc-day-date.sat { color: #2F5D8A; }
        .sc-day-date.sun { color: #B5452F; }
        .sc-today-badge { display: inline-block; margin-left: 6px; background: var(--c); color: #fff; font-size: 11px; font-weight: 800; border-radius: 999px; padding: 1px 8px; vertical-align: 2px; }
        .sc-day-total { font-size: 12.5px; color: #6B7280; font-variant-numeric: tabular-nums; }
        .sc-day-total b { color: var(--c); }
        .sc-empty { font-size: 13px; color: #9AA093; padding: 4px 0 6px; }
        .sc-item { border-top: 1px dashed #E4E2DA; padding: 10px 0 10px 10px; border-left: 4px solid var(--st); margin-left: -4px; }
        .sc-item-top { display: flex; gap: 8px; align-items: flex-start; justify-content: space-between; }
        .sc-item-main { min-width: 0; flex: 1; }
        .sc-item-title { font-weight: 800; font-size: 15px; word-break: break-word; }
        .sc-subject { display: inline-block; font-size: 11px; font-weight: 800; color: var(--sc); border: 1px solid var(--sc); border-radius: 999px; padding: 0 7px; margin-right: 6px; vertical-align: 1px; }
        .sc-title-in { display: flex; gap: 6px; align-items: stretch; }
        .sc-title-in input { flex: 1; min-width: 0; }
        .sc-dice { flex: 0 0 auto; min-width: 48px; border: none; border-radius: 10px; background: linear-gradient(180deg, #F472B6, #DB2777); box-shadow: 0 3px 0 #9D174D; font-size: 24px; cursor: pointer; animation: sc-dice-wiggle 1.6s ease-in-out infinite; }
        .sc-dice:active { transform: translateY(2px); box-shadow: 0 1px 0 #9D174D; }
        @keyframes sc-dice-wiggle { 0%, 70%, 100% { transform: rotate(0); } 78% { transform: rotate(-14deg); } 86% { transform: rotate(12deg); } 94% { transform: rotate(-6deg); } }
        @media (prefers-reduced-motion: reduce) { .sc-dice { animation: none; } }
        .sc-dice-hint { font-size: 12.5px; font-weight: 700; color: #7C3AED; }
        .sc-random { display: inline-block; margin-left: 6px; font-size: 10.5px; font-weight: 800; color: #7C3AED; background: #F3E8FF; border-radius: 999px; padding: 0 6px; vertical-align: 1px; white-space: nowrap; }
        .sc-item-memo { font-size: 12.5px; color: #6B7280; margin-top: 2px; white-space: pre-wrap; word-break: break-word; }
        .sc-item-time { font-size: 12.5px; color: #6B7280; margin-top: 3px; font-variant-numeric: tabular-nums; }
        .sc-item-time b { color: #2B2E28; }
        .sc-status { border: 1.5px solid; border-radius: 999px; padding: 3px 6px; font-size: 12px; font-weight: 800; cursor: pointer; flex-shrink: 0; font-family: inherit; }
        .sc-item-btns, .sc-finish { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; align-items: center; }
        .sc-finish span { font-size: 13px; font-weight: 700; margin-right: 2px; }
        .sc-btn { background: #fff; border: 1.5px solid #D8DCD3; border-radius: 8px; padding: 6px 11px; font-size: 13px; cursor: pointer; color: #2B2E28; font-family: inherit; }
        .sc-btn.primary { background: var(--c); border-color: var(--c); color: #fff; font-weight: 800; }
        .sc-btn.danger { border-color: #E3B3AA; color: #991B1B; margin-left: auto; }
        .sc-btn.link { border: none; background: none; text-decoration: underline; color: #6B7280; }
        .sc-btn.icon { padding: 6px 10px; }
        .sc-btn:disabled { opacity: 0.4; cursor: default; }
        .sc-add-open { background: none; border: none; color: var(--c); font-weight: 800; font-size: 14px; cursor: pointer; padding: 8px 0 2px; }
        .sc-add, .sc-edit { display: flex; flex-direction: column; gap: 8px; border-top: 1px dashed #E4E2DA; padding-top: 10px; margin-top: 4px; }
        .sc-add input, .sc-edit input, .sc-edit textarea, .sc-add select, .sc-edit select { width: 100%; box-sizing: border-box; border: 1.5px solid #D8DCD3; border-radius: 8px; padding: 8px 10px; font-size: 16px; font-family: inherit; background: #fff; color: #2B2E28; }
        .sc-add-row { display: flex; gap: 8px; align-items: center; }
        .sc-add-row select { flex: 1; width: auto; }
        .sc-add-row select { min-width: 0; }
        .sc-add-row .sc-btn { white-space: nowrap; flex-shrink: 0; }
        .sc-edit label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 700; color: #6B7280; flex: 1; min-width: 0; }
        .sc-edit-row { display: flex; gap: 8px; }
        .sc-edit-dur { font-size: 13px; color: #4B5563; }
        .sc-edit-btns { display: flex; gap: 8px; align-items: center; }
        .sc-sub-head { font-weight: 800; font-size: 14px; margin: 22px 0 8px; }
        .sc-backup { display: flex; flex-direction: column; gap: 8px; }
        .sc-backup button { width: 100%; padding: 11px 12px; border-radius: 8px; border: 1px solid #1F6B45; background: #fff; color: #1F6B45; font-size: 13px; font-weight: 700; cursor: pointer; }
        .sc-sync { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; color: #6B7280; margin-bottom: 10px; }
        .sc-sync.ng { color: #B42318; }
        .sc-sync button { background: #fff; border: 1.5px solid #D8DCD3; border-radius: 8px; padding: 4px 10px; font-size: 12px; cursor: pointer; color: #2B2E28; white-space: nowrap; }
        .sc-fix-sync { display: block; width: 100%; margin: -2px 0 12px; padding: 10px; border-radius: 10px; border: 1.5px solid #B42318; background: #FEF2F2; color: #B42318; font-weight: 800; font-size: 14px; cursor: pointer; font-family: inherit; }
        .sc-sync-settings { margin: -6px 0 12px; }
        .sc-sync-settings .cloud-sync { margin-top: 0; }
        .sc-board { background: #FFFBEA; border: 2px solid #E8C96A; border-radius: 12px; padding: 12px 14px; margin-bottom: 14px; box-shadow: 0 1px 0 rgba(0,0,0,0.04); }
        .sc-board-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .sc-board-title { font-weight: 800; font-size: 16px; color: #7A5A00; }
        .sc-board-title small { margin-left: 8px; font-size: 12px; font-weight: 700; color: #A08840; }
        .sc-board-text { margin-top: 8px; white-space: pre-wrap; word-break: break-word; font-size: 15px; line-height: 1.75; color: #2B2E28; }
        .sc-board-when { margin-top: 6px; font-size: 11px; color: #A08840; text-align: right; }
        .sc-board-empty { margin-top: 6px; font-size: 13px; color: #8A7A50; line-height: 1.6; }
        .sc-board-input { display: block; width: 100%; box-sizing: border-box; margin-top: 8px; padding: 10px; border: 1.5px solid #E8C96A; border-radius: 8px; font-size: 16px; line-height: 1.6; font-family: inherit; background: #fff; resize: vertical; }
        .sc-board-actions { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
        .sc-board-count { margin-left: auto; font-size: 11px; color: #A08840; }
        .sc-note { font-size: 11px; color: #9CA3AF; line-height: 1.6; margin-top: 12px; }
      `}</style>
      {lottery && (
        <ScheduleLottery
          learner={learner}
          onClose={() => setLottery(null)}
          onDecide={(r) => {
            lottery.onDecide(r);
            setLottery(null);
            setMsg({ kind: "ok", text: `🎲 くじ引きで「${candidateLabel(r)}」に決まりました。「追加」（編集なら「保存」）で確定します。` });
          }}
        />
      )}
      <div className="sc-inner">
        <button className="sc-back" onClick={onBack}>← アプリの選択にもどる</button>
        <h1 className="sc-title">🗓 スケジュール管理</h1>
        <div className="sc-who">勉強者：<b>👤 {learner}</b></div>

        <BulletinBoard
          board={board}
          onSave={(text) => {
            const b = saveBoard(text, learner);
            if (!b) {
              setMsg({ kind: "ng", text: "公示版を保存できませんでした（端末の容量がいっぱいかもしれません）。" });
              return false;
            }
            setBoard(b);
            return true;
          }}
        />

        <div className="sc-nav">
          <button onClick={() => setMonday(addDays(monday, -7))}>‹ 前の週</button>
          <div className="sc-nav-label">{weekLabel(monday)}</div>
          <button onClick={() => setMonday(addDays(monday, 7))}>次の週 ›</button>
        </div>
        <div className="sc-nav-today">
          {isThisWeek ? <span style={{ fontSize: 12, color: "#9AA093" }}>今週</span> : <button onClick={() => setMonday(weekStart(today))}>今週にもどる</button>}
        </div>

        {syncOn ? (
          <div className={`sc-sync ${sync.ok === false ? "ng" : ""}`}>
            <span>
              ☁️ {syncing ? "同期しています…" : sync.at ? `${clockOf(new Date(sync.at))} ${sync.message}` : "まだ同期していません"}
            </span>
            <button onClick={runSync} disabled={syncing}>今すぐ同期</button>
          </div>
        ) : (
          <div className="sc-sync">☁️ この端末は同期の設定がありません。設定すると、ほかの端末と同じ予定になります。</div>
        )}
        {(!syncOn || sync.ok === false) && !showSyncSettings && (
          <button className="sc-fix-sync" onClick={() => setShowSyncSettings(true)}>
            ⚙️ {syncOn ? "同期の設定を直す" : "同期を設定する"}
          </button>
        )}
        {showSyncSettings && (
          <div className="sc-sync-settings">
            <CloudSyncPanel startEditing />
            <button className="sc-btn link" onClick={() => setShowSyncSettings(false)}>閉じる</button>
          </div>
        )}

        <div className="sc-sum">
          <div className="sc-sum-top">
            <div className="sc-sum-rate">
              {week.rate}%<small>達成率（完了 {week.done} ／ {week.total}項目）</small>
            </div>
            <div className="sc-sum-time">週の合計 <b>{formatMinutes(week.minutes)}</b></div>
          </div>
          <div className="sc-bar" aria-hidden="true">
            {week.total > 0 && STATUSES.map((s) => (
              week.counts[s.id] ? <span key={s.id} style={{ width: `${(week.counts[s.id] / week.total) * 100}%`, background: s.color }} /> : null
            ))}
          </div>
          <div className="sc-legend">
            {STATUSES.map((s) => (
              <span key={s.id}><i style={{ background: s.color }} />{s.label} {week.counts[s.id]}</span>
            ))}
          </div>
        </div>

        <StudyTimeLog data={data} monday={monday} today={today} />

        {prevWeekCount > 0 && (
          <button className="sc-copy" onClick={handleCopy}>📋 前の週の項目名をこの週にコピー（{prevWeekCount}項目）</button>
        )}
        {msg && (
          <div className={`sc-msg ${msg.kind}`}>
            <span>{msg.text}</span>
            <button onClick={() => setMsg(null)} aria-label="閉じる">×</button>
          </div>
        )}

        <div className="sc-fold-all">
          <div className="sc-view" role="group" aria-label="表示のしかた">
            <button className={view === "list" ? "on" : ""} onClick={() => changeView("list")}>📋 リスト</button>
            <button className={view === "blocks" ? "on" : ""} onClick={() => changeView("blocks")}>🧱 ブロック</button>
          </div>
          {isThisWeek && <button className="sc-to-today" onClick={scrollToToday}>↓ 今日へ</button>}
          <button onClick={() => changeFolds(setWeekOpen(folds, days, true, today))}>▾ すべて開く</button>
          <button onClick={() => changeFolds(setWeekOpen(folds, days, false, today))}>▸ すべて閉じる</button>
        </div>

        {days.map((date) => {
          const items = itemsOf(data, date);
          const sum = daySummary(items);
          const dow = parseYmd(date).getDay();
          const actions = actionsFor(date);
          const open = isDayOpen(date, today, folds);
          return (
            <div key={date} className={`sc-day ${date === today ? "today" : ""} ${open ? "open" : "closed"}`}>
              <button
                type="button"
                className="sc-day-head"
                aria-expanded={open}
                onClick={() => changeFolds(setDayOpen(folds, date, !open, today))}
              >
                <div className={`sc-day-date ${dow === 6 ? "sat" : dow === 0 ? "sun" : ""}`}>
                  <span className="sc-fold-mark" aria-hidden="true">{open ? "▾" : "▸"}</span>
                  {dayLabel(date)}
                  {date === today && <span className="sc-today-badge">今日</span>}
                </div>
                {sum.total > 0 ? (
                  <div className="sc-day-total">
                    完了 <b>{sum.done}</b>／{sum.total}　合計 <b>{formatMinutes(sum.minutes)}</b>
                    {plannedMinutes(items) > 0 && <>　🧱 予定 <b>{formatMinutes(plannedMinutes(items))}</b></>}
                    {sum.checkable > 0 && <>　✅ 確認 <b>{sum.checked}</b>／{sum.checkable}</>}
                  </div>
                ) : (
                  !open && <div className="sc-day-total">予定なし</div>
                )}
                {!open && sum.total > 0 && (
                  <div className="sc-day-dots" aria-hidden="true">
                    {items.map((it) => (
                      <i key={it.id} title={it.title} style={{ background: statusOf(it.status).color }} />
                    ))}
                  </div>
                )}
              </button>
              {open && view === "blocks" && <>
              <ScheduleBlocks
                date={date}
                items={items}
                isToday={date === today}
                onPlace={actions.place}
                onResize={actions.resize}
                onUnplace={actions.unplace}
                onStart={actions.start}
                onFinish={actions.finish}
                onCheck={actions.check}
                onUncheck={actions.uncheck}
              />
              <AddForm onAdd={(f) => commit(addItem(data, date, f))} onLottery={openLottery} />
              </>}
              {open && view === "list" && <>
              {items.length === 0 && <div className="sc-empty">まだ予定がありません。</div>}
              {items.map((it, i) => (
                <ItemRow
                  key={it.id}
                  item={it}
                  index={i}
                  count={items.length}
                  editing={editing === `${date}|${it.id}`}
                  finishing={finishing === `${date}|${it.id}`}
                  actions={actions}
                />
              ))}
              <AddForm onAdd={(f) => commit(addItem(data, date, f))} onLottery={openLottery} />
              </>}
            </div>
          );
        })}

        <div className="sc-sub-head">予定のバックアップ</div>
        <div className="sc-backup">
          <button onClick={handleExport}>⬇ ファイルに書き出す</button>
          <button onClick={() => fileRef.current?.click()}>⬆ ファイルから戻す</button>
          <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={handleImport} />
        </div>
        <div className="sc-note">
          予定と記録はこの端末のブラウザに保存されます（オフラインでも使えます）。
          「☁️ 記録の同期（GitHub）」を設定した端末どうしでは同じスケジュールになります。
          ときどき書き出して保存しておくと、端末を替えても戻せます。
        </div>
      </div>
    </div>
  );
}
