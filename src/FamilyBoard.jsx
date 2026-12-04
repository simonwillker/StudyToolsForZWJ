import React, { useEffect, useMemo, useState } from "react";
import {
  MEMBERS, STAMPS, MAX_TEXT, memberOf, getMe, setMe, loadLocal, saveLocal, addMessage, deleteMessage, markAllRead,
  listMessages, unreadFor, readersOf, syncBoard, onBoardChange,
} from "./familyBoard";
import { notificationPermission, requestNotificationPermission } from "./boardNotify";
import { getSyncConfig } from "./cloudSync";

/* ============================================================
   家族の伝言板（v1.63.0〜）：こども・パパ・ママで、送る人・受け取る人をえらんでメッセージを送る
   ============================================================ */

const FONT = "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif";

function when(iso) {
  const d = new Date(iso);
  const now = new Date();
  const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  return d.toDateString() === now.toDateString() ? `きょう ${hm}` : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
}

function Who({ id, small }) {
  const m = memberOf(id);
  if (!m) return null;
  return (
    <span className={`fb-who ${small ? "small" : ""}`} style={{ "--m": m.color }}>
      {m.icon} {m.label}
    </span>
  );
}

function MePicker({ onPick, current }) {
  return (
    <div className="fb-me">
      <div className="fb-me-title">この端末はだれの端末？</div>
      <div className="fb-me-note">えらんだ人あてのメッセージがこの端末に届きます（端末ごとに 1 回だけえらぶ。あとで変えられる）。</div>
      <div className="fb-me-list">
        {MEMBERS.map((m) => (
          <button key={m.id} className={`fb-me-btn ${current === m.id ? "on" : ""}`} style={{ "--m": m.color }} onClick={() => onPick(m.id)}>
            <span className="fb-me-icon">{m.icon}</span>
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function FamilyBoard({ onExitApp }) {
  const [me, setMeState] = useState(getMe);
  const [picking, setPicking] = useState(() => !getMe());
  const [board, setBoard] = useState(loadLocal);
  const [filter, setFilter] = useState("all");
  const [from, setFrom] = useState(() => getMe() || "child");
  const [to, setTo] = useState([]);
  const [text, setText] = useState("");
  const [status, setStatus] = useState(null);
  const [perm, setPerm] = useState(notificationPermission);
  const syncOn = !!getSyncConfig();

  useEffect(() => onBoardChange(setBoard), []);
  // 開いたら同期して、自分あての未読を既読に
  useEffect(() => {
    let alive = true;
    const run = async () => {
      const r = await syncBoard();
      if (!alive) return;
      setStatus(r);
      const m = getMe();
      if (m && unreadFor(loadLocal(), m).length) {
        saveLocal(markAllRead(loadLocal(), m));
        syncBoard();
      }
    };
    run();
    const t = setInterval(run, 30 * 1000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [me]);
  // 送る人を変えたら、受け取る人は「送る人以外の全員」から（そこから外す）
  useEffect(() => {
    setTo(MEMBERS.map((m) => m.id).filter((x) => x !== from));
  }, [from]);

  const list = useMemo(() => (me ? listMessages(board, me, filter) : []), [board, me, filter]);
  const unread = me ? unreadFor(board, me).length : 0;

  const pickMe = (id) => {
    setMe(id);
    setMeState(id);
    setFrom(id);
    setPicking(false);
  };
  const send = async (body) => {
    const t = (body ?? text).trim();
    if (!t || !to.length) return;
    const { board: next, message } = addMessage(loadLocal(), { from, to, text: t });
    if (!message) return;
    saveLocal(next);
    setText("");
    setStatus({ ok: true, message: "送っています…" });
    setStatus(await syncBoard());
  };
  const remove = async (m) => {
    if (!window.confirm("このメッセージを消します。よろしいですか？（ほかの端末からも消えます）")) return;
    saveLocal(deleteMessage(loadLocal(), m.id));
    setStatus(await syncBoard());
  };

  return (
    <div className="fb" style={{ fontFamily: FONT }}>
      <style>{CSS}</style>
      <div className="fb-inner">
        <button className="fb-back" onClick={onExitApp}>← アプリの選択にもどる</button>
        <h1 className="fb-title">💬 家族の伝言板</h1>

        {picking || !me ? (
          <MePicker current={me} onPick={pickMe} />
        ) : (
          <>
            <div className="fb-bar">
              <span>この端末：<Who id={me} /></span>
              <button className="fb-link" onClick={() => setPicking(true)}>変える</button>
            </div>
            <div className={`fb-sync ${status && status.ok === false ? "ng" : ""}`}>
              {syncOn
                ? `☁️ ${status ? status.message : "同期しています…"}`
                : "☁️ この端末は同期の設定がないため、メッセージはこの端末の中だけです。アプリ選択画面の「☁️ 記録の同期」を設定すると家族の端末に届きます。"}
            </div>
            {perm !== "granted" && perm !== "unsupported" && (
              <button
                className="fb-notify"
                onClick={async () => setPerm(await requestNotificationPermission())}
              >
                🔔 この端末で通知を受け取る
                <small>{perm === "denied" ? "通知がオフになっています。設定アプリの通知から、このアプリを許可してください" : "iPhone・iPad は「ホーム画面に追加」したアプリで使えます"}</small>
              </button>
            )}

            <div className="fb-compose">
              <div className="fb-row">
                <span className="fb-row-label">送る人</span>
                {MEMBERS.map((m) => (
                  <button key={m.id} className={`fb-chip ${from === m.id ? "on" : ""}`} style={{ "--m": m.color }} onClick={() => setFrom(m.id)}>
                    {m.icon} {m.label}
                  </button>
                ))}
              </div>
              <div className="fb-row">
                <span className="fb-row-label">受け取る人</span>
                {MEMBERS.filter((m) => m.id !== from).map((m) => (
                  <button
                    key={m.id}
                    className={`fb-chip ${to.includes(m.id) ? "on" : ""}`}
                    style={{ "--m": m.color }}
                    onClick={() => setTo(to.includes(m.id) ? to.filter((x) => x !== m.id) : [...to, m.id])}
                    aria-pressed={to.includes(m.id)}
                  >
                    {to.includes(m.id) ? "✓ " : ""}{m.icon} {m.label}
                  </button>
                ))}
              </div>
              <textarea
                className="fb-input"
                rows={3}
                maxLength={MAX_TEXT}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="メッセージを書く"
              />
              <div className="fb-stamps">
                {STAMPS.map((s) => (
                  <button key={s} className="fb-stamp" disabled={!to.length} onClick={() => send(s)}>{s}</button>
                ))}
              </div>
              <button className="fb-send" disabled={!text.trim() || !to.length} onClick={() => send()}>
                送る{to.length ? `（${to.map((x) => memberOf(x).label).join("・")}へ）` : ""}
              </button>
            </div>

            <div className="fb-tabs">
              {[["all", "すべて"], ["inbox", `自分あて${unread ? `（未読 ${unread}）` : ""}`], ["sent", "送ったもの"]].map(([id, label]) => (
                <button key={id} className={`fb-tab ${filter === id ? "on" : ""}`} onClick={() => setFilter(id)}>{label}</button>
              ))}
            </div>
            <div className="fb-list">
              {list.length === 0 && <div className="fb-empty">まだメッセージはありません。</div>}
              {list.map((m) => {
                const readers = readersOf(board, m);
                const mine = m.from === me;
                return (
                  <div key={m.id} className={`fb-msg ${mine ? "mine" : ""}`} style={{ "--m": memberOf(m.from).color }}>
                    <div className="fb-msg-head">
                      <Who id={m.from} small />
                      <span className="fb-arrow">→</span>
                      {m.to.map((x) => <Who key={x} id={x} small />)}
                      <span className="fb-time">{when(m.at)}</span>
                    </div>
                    <div className="fb-msg-text">{m.text}</div>
                    <div className="fb-msg-foot">
                      <span>{readers.length ? `既読：${readers.map((x) => memberOf(x).label).join("・")}` : "未読"}</span>
                      {mine && <button className="fb-link" onClick={() => remove(m)}>消す</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

const CSS = `
.fb { min-height: 100vh; background: #F7F6F2; color: #1F2937; padding: 20px 16px 60px; }
.fb-inner { max-width: 560px; margin: 0 auto; }
.fb-back { background: none; border: none; color: #6B7280; text-decoration: underline; cursor: pointer; font-size: 13px; padding: 0; font-family: inherit; }
.fb-title { font-size: 26px; margin: 10px 0 12px; font-family: 'Shippori Mincho', serif; }
.fb-me { background: #fff; border: 2px solid #1F2937; border-radius: 14px; padding: 16px; }
.fb-me-title { font-size: 18px; font-weight: 800; }
.fb-me-note { font-size: 13px; color: #6B7280; line-height: 1.6; margin: 6px 0 12px; }
.fb-me-list { display: flex; flex-direction: column; gap: 10px; }
.fb-me-btn { display: flex; align-items: center; gap: 12px; min-height: 60px; border: 2px solid var(--m); color: var(--m); background: #fff; border-radius: 12px; font-size: 20px; font-weight: 800; padding: 0 16px; cursor: pointer; font-family: inherit; }
.fb-me-btn.on { background: var(--m); color: #fff; }
.fb-me-icon { font-size: 28px; }
.fb-bar { display: flex; align-items: center; justify-content: space-between; font-size: 14px; margin-bottom: 6px; }
.fb-who { display: inline-flex; align-items: center; gap: 2px; font-weight: 800; color: var(--m); }
.fb-who.small { font-size: 13px; }
.fb-link { background: none; border: none; color: #6B7280; text-decoration: underline; cursor: pointer; font-size: 12.5px; font-family: inherit; padding: 4px; }
.fb-sync { font-size: 12px; color: #6B7280; margin-bottom: 8px; line-height: 1.6; }
.fb-sync.ng { color: #B42318; }
.fb-notify { display: block; width: 100%; text-align: left; background: #FFFBEA; border: 1.5px solid #E8C96A; color: #7A5A00; border-radius: 12px; padding: 10px 12px; font-weight: 800; font-size: 14px; cursor: pointer; font-family: inherit; margin-bottom: 10px; }
.fb-notify small { display: block; font-weight: 700; font-size: 11.5px; color: #8A7A50; margin-top: 2px; }
.fb-compose { background: #fff; border: 1.5px solid #D8DCD3; border-radius: 14px; padding: 12px; margin-bottom: 12px; }
.fb-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
.fb-row-label { width: 76px; font-size: 12.5px; font-weight: 800; color: #4B5563; }
.fb-chip { min-height: 40px; border: 1.5px solid var(--m); color: var(--m); background: #fff; border-radius: 999px; padding: 4px 12px; font-weight: 800; font-size: 14px; cursor: pointer; font-family: inherit; }
.fb-chip.on { background: var(--m); color: #fff; }
.fb-input { display: block; width: 100%; box-sizing: border-box; padding: 10px; font-size: 16px; line-height: 1.6; border: 1.5px solid #D8DCD3; border-radius: 10px; font-family: inherit; resize: vertical; }
.fb-stamps { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }
.fb-stamp { min-height: 36px; border: 1.5px solid #D8DCD3; background: #F7F6F2; border-radius: 999px; padding: 4px 10px; font-size: 13px; font-weight: 700; cursor: pointer; font-family: inherit; }
.fb-stamp:disabled { opacity: 0.4; }
.fb-send { display: block; width: 100%; min-height: 48px; border: none; border-radius: 12px; background: #1F2937; color: #fff; font-size: 16px; font-weight: 800; cursor: pointer; font-family: inherit; }
.fb-send:disabled { opacity: 0.4; cursor: default; }
.fb-tabs { display: flex; gap: 6px; margin-bottom: 8px; }
.fb-tab { flex: 1; min-height: 40px; border: 1.5px solid #D8DCD3; background: #fff; border-radius: 10px; font-weight: 800; font-size: 13px; cursor: pointer; font-family: inherit; color: #4B5563; }
.fb-tab.on { background: #1F2937; border-color: #1F2937; color: #fff; }
.fb-list { display: flex; flex-direction: column; gap: 8px; }
.fb-empty { font-size: 13px; color: #9AA093; padding: 16px; text-align: center; }
.fb-msg { background: #fff; border-left: 5px solid var(--m); border-radius: 10px; padding: 10px 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
.fb-msg.mine { background: #FAFAF7; }
.fb-msg-head { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.fb-arrow { color: #9AA093; font-size: 12px; }
.fb-time { margin-left: auto; font-size: 11.5px; color: #9AA093; }
.fb-msg-text { font-size: 16px; line-height: 1.7; margin: 6px 0 4px; white-space: pre-wrap; word-break: break-word; }
.fb-msg-foot { display: flex; justify-content: space-between; align-items: center; font-size: 11.5px; color: #9AA093; }
`;
