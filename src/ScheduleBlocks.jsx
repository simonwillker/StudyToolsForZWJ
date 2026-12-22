import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  GRID_START, GRID_END, SLOT_MIN, MAX_PLAN_MIN,
  FINISH_STATUSES, subjectOf, statusOf, formatMinutes, clampPlanMin,
  placedItems, unplacedItems, planStartMin, minToClock, findFreeStart, plannedMinutes,
  canCheck, isChecked,
} from "./schedule";

/* ============================================================
   🧱 ブロック（v1.74.0〜）：1 日の時間割（6:00〜24:00、15 分 1 マス）に、
   その日の学習項目をブロックとして積む。ブロックの高さ＝予定の長さ。
   - 下の「まだ置いていないブロック」から時間割へドラッグ（または、えらんでから時間割のマスをタップ）
   - 置いたブロックはドラッグで動かす。ほかのブロックとは重ならない（あいている所へ詰める）
   - えらんだブロックは ▲▼ で 15 分ずつ動かし、−／＋ で長さを変え、「外す」でトレーにもどす
   ロジックは schedule.js（placeItem・resizeItem・unplaceItem・findFreeStart）
   ============================================================ */

const ROW_PX = 14; // 15 分の高さ
const HOUR_PX = ROW_PX * (60 / SLOT_MIN);
const GRID_H = ((GRID_END - GRID_START) / SLOT_MIN) * ROW_PX;
const DRAG_START_PX = 6;

function colorOf(item) {
  return subjectOf(item.subject).color || "#6B7280";
}

function nowMin() {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
}

/** 長さの目盛り（15 分 = 1 マス）。トレーのブロックに出す */
function Cells({ min }) {
  const n = Math.min(16, Math.round(clampPlanMin(min) / SLOT_MIN));
  return (
    <span className="sb-cells" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <i key={i} />)}
    </span>
  );
}

export default function ScheduleBlocks({ date, items, isToday, onPlace, onResize, onUnplace, onStart, onFinish, onCheck, onUncheck }) {
  const [selected, setSelected] = useState(null);
  const [finishing, setFinishing] = useState(false);
  const [drag, setDrag] = useState(null); // { id, len, x, y, dy, moved }
  const [note, setNote] = useState("");
  const gridRef = useRef(null);
  const scrollRef = useRef(null);
  const trayRef = useRef(null);
  const press = useRef(null);

  const placed = useMemo(() => placedItems(items), [items]);
  const tray = useMemo(() => unplacedItems(items), [items]);
  const sel = items.find((it) => it.id === selected) || null;
  const total = plannedMinutes(items);

  // 最初に見せる位置：今日なら今の時刻、ほかの日は最初のブロック（なければ 16 時）
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const first = placed.length ? planStartMin(placed[0]) : null;
    const target = isToday ? nowMin() - 60 : first !== null ? first - 30 : 16 * 60;
    el.scrollTop = Math.max(0, ((target - GRID_START) / SLOT_MIN) * ROW_PX);
  }, [date]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!note) return undefined;
    const t = setTimeout(() => setNote(""), 3000);
    return () => clearTimeout(t);
  }, [note]);

  const minuteAt = (clientY, dy = 0) => {
    const rect = gridRef.current.getBoundingClientRect();
    return GRID_START + Math.floor((clientY - dy - rect.top) / ROW_PX) * SLOT_MIN;
  };
  const overGrid = (x, y) => {
    const r = scrollRef.current && scrollRef.current.getBoundingClientRect();
    return r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };
  const overTray = (x, y) => {
    const r = trayRef.current && trayRef.current.getBoundingClientRect();
    return r && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };

  const place = (id, want, len) => {
    const ok = onPlace(id, want, len);
    if (!ok) setNote("あいている時間がありません。ほかのブロックを動かすか、短くしてください。");
    return ok;
  };

  /* ---------- ドラッグ（指・マウス・ペン） ---------- */
  const onPointerDown = (e, item) => {
    if (e.button !== undefined && e.button !== 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    const isPlaced = planStartMin(item) !== null;
    press.current = { id: item.id, x0: e.clientX, y0: e.clientY, dy: isPlaced ? e.clientY - r.top : ROW_PX / 2, len: clampPlanMin(item.planMin), moved: false };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch (err) {
      // 取れなくても動く
    }
  };
  const onPointerMove = (e) => {
    const p = press.current;
    if (!p) return;
    if (!p.moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < DRAG_START_PX) return;
    p.moved = true;
    e.preventDefault();
    setDrag({ id: p.id, len: p.len, x: e.clientX, y: e.clientY, dy: p.dy });
  };
  const onPointerUp = (e) => {
    const p = press.current;
    press.current = null;
    setDrag(null);
    if (!p) return;
    if (!p.moved) {
      setSelected((s) => (s === p.id ? null : p.id));
      return;
    }
    if (overGrid(e.clientX, e.clientY)) {
      if (place(p.id, minuteAt(e.clientY, p.dy), p.len)) setSelected(p.id);
    } else if (overTray(e.clientX, e.clientY)) {
      onUnplace(p.id);
      setSelected(null);
    }
  };
  const dragProps = (item) => ({
    onPointerDown: (e) => onPointerDown(e, item),
    onPointerMove,
    onPointerUp,
    onPointerCancel: () => {
      press.current = null;
      setDrag(null);
    },
  });

  /* ---------- えらんでからマスをタップ ---------- */
  const onGridClick = (e) => {
    if (!sel || e.target !== gridRef.current) return;
    place(sel.id, minuteAt(e.clientY), clampPlanMin(sel.planMin));
  };

  const nudge = (delta) => {
    if (!sel) return;
    const s = planStartMin(sel);
    if (s === null) return;
    const want = s + delta;
    if (findFreeStart(items, sel.id, want, clampPlanMin(sel.planMin)) === want) onPlace(sel.id, want);
    else setNote(delta < 0 ? "上にあいている時間がありません。" : "下にあいている時間がありません。");
  };

  // ドラッグ中の影（落とす位置）
  let shadow = null;
  if (drag && gridRef.current && overGrid(drag.x, drag.y)) {
    const at = findFreeStart(items, drag.id, minuteAt(drag.y, drag.dy), drag.len);
    if (at !== null) shadow = { top: ((at - GRID_START) / SLOT_MIN) * ROW_PX, h: (drag.len / SLOT_MIN) * ROW_PX, at };
  }
  const dragItem = drag && items.find((it) => it.id === drag.id);
  const now = isToday ? nowMin() : null;

  return (
    <div className="sb">
      <style>{CSS}</style>
      <div className="sb-head">
        <span>🧱 予定 <b>{formatMinutes(total)}</b>（{placed.length} ブロック）</span>
        <span className="sb-help">ブロックを時間割へドラッグ。タップでえらんで、マスをタップしても置けます</span>
      </div>

      <div className="sb-scroll" ref={scrollRef}>
        <div className="sb-grid" ref={gridRef} style={{ height: GRID_H }} onClick={onGridClick}>
          {Array.from({ length: (GRID_END - GRID_START) / 60 }, (_, i) => (
            <div key={i} className="sb-hour" style={{ top: i * HOUR_PX, height: HOUR_PX }}>
              <span>{(GRID_START / 60 + i)}:00</span>
            </div>
          ))}
          {now !== null && now >= GRID_START && now < GRID_END && (
            <div className="sb-now" style={{ top: ((now - GRID_START) / SLOT_MIN) * ROW_PX }}><span>いま</span></div>
          )}
          {shadow && (
            <div className="sb-shadow" style={{ top: shadow.top, height: shadow.h }}>
              <span>{minToClock(shadow.at)}〜{minToClock(shadow.at + drag.len)}</span>
            </div>
          )}
          {placed.map((it) => {
            const s = planStartMin(it);
            const len = clampPlanMin(it.planMin);
            const st = statusOf(it.status);
            const small = len <= 2 * SLOT_MIN;
            return (
              <div
                key={it.id}
                className={`sb-block ${selected === it.id ? "sel" : ""} ${drag && drag.id === it.id ? "lifting" : ""} ${it.status} ${isChecked(it) ? "checked" : it.status === "done" ? "waiting" : ""}`}
                style={{ top: ((s - GRID_START) / SLOT_MIN) * ROW_PX, height: (len / SLOT_MIN) * ROW_PX, "--b": colorOf(it) }}
                {...dragProps(it)}
              >
                <div className={`sb-block-in ${small ? "small" : ""}`}>
                  <span className="sb-block-title">{isChecked(it) ? "✅ " : it.status === "done" ? "✓ " : ""}{it.random ? "🎲 " : ""}{it.title}</span>
                  <span className="sb-block-time">{minToClock(s)}〜{minToClock(s + len)}{st.id !== "todo" ? `・${st.label}` : ""}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {sel && (
        <div className="sb-tools" style={{ "--b": colorOf(sel) }}>
          <div className="sb-tools-title">
            <b>{sel.title}</b>
            <span>
              {planStartMin(sel) !== null
                ? `${minToClock(planStartMin(sel))}〜${minToClock(planStartMin(sel) + clampPlanMin(sel.planMin))}（${formatMinutes(clampPlanMin(sel.planMin))}）`
                : `長さ ${formatMinutes(clampPlanMin(sel.planMin))}・時間割のマスをタップして置く`}
            </span>
          </div>
          <div className="sb-tools-btns">
            {planStartMin(sel) !== null && (
              <>
                <button onClick={() => nudge(-SLOT_MIN)} aria-label="15分まえへ">▲</button>
                <button onClick={() => nudge(SLOT_MIN)} aria-label="15分あとへ">▼</button>
              </>
            )}
            <button onClick={() => onResize(sel.id, clampPlanMin(sel.planMin) - SLOT_MIN)} disabled={clampPlanMin(sel.planMin) <= SLOT_MIN} aria-label="短く">− 15分</button>
            <button onClick={() => onResize(sel.id, clampPlanMin(sel.planMin) + SLOT_MIN)} disabled={clampPlanMin(sel.planMin) >= MAX_PLAN_MIN} aria-label="長く">＋ 15分</button>
            {planStartMin(sel) !== null && <button onClick={() => { onUnplace(sel.id); setSelected(null); }}>↩ 外す</button>}
            {sel.status === "doing" ? (
              <button className="go" onClick={() => setFinishing(!finishing)}>■ 終了</button>
            ) : (
              <button className="go" onClick={() => onStart(sel)}>▶ 開始</button>
            )}
            {canCheck(sel) && (isChecked(sel)
              ? <button className="checked" onClick={() => onUncheck(sel)}>✅ 確認済み（取り消す）</button>
              : <button className="go" onClick={() => onCheck(sel)}>✔ 確認する</button>)}
            <button onClick={() => { setSelected(null); setFinishing(false); }}>閉じる</button>
          </div>
          {finishing && sel.status === "doing" && (
            <div className="sb-tools-btns">
              <span className="sb-tools-q">どうでしたか？</span>
              {FINISH_STATUSES.map((id) => (
                <button key={id} className={id === "done" ? "go" : ""} onClick={() => { onFinish(sel.id, id); setFinishing(false); }}>{statusOf(id).label}</button>
              ))}
            </div>
          )}
        </div>
      )}
      {note && <div className="sb-note">{note}</div>}

      <div className={`sb-tray ${drag ? "drop" : ""}`} ref={trayRef}>
        <div className="sb-tray-head">まだ置いていないブロック（{tray.length}）{drag && planStartMin(dragItem || {}) !== null ? "　← ここに落とすと外せます" : ""}</div>
        {tray.length === 0 ? (
          <div className="sb-tray-empty">{items.length ? "ぜんぶ時間割に置きました。" : "下の「＋ 予定を追加」で学習項目を足すと、ここにブロックが出ます。"}</div>
        ) : (
          <div className="sb-tray-list">
            {tray.map((it) => (
              <div
                key={it.id}
                className={`sb-piece ${selected === it.id ? "sel" : ""} ${drag && drag.id === it.id ? "lifting" : ""}`}
                style={{ "--b": colorOf(it) }}
                {...dragProps(it)}
              >
                <span className="sb-piece-title">{it.random ? "🎲 " : ""}{it.title}</span>
                <span className="sb-piece-len"><Cells min={it.planMin} />{formatMinutes(clampPlanMin(it.planMin))}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {drag && dragItem && (
        <div className="sb-ghost" style={{ left: drag.x, top: drag.y - drag.dy, height: Math.min(6, drag.len / SLOT_MIN) * ROW_PX, "--b": colorOf(dragItem) }}>
          {dragItem.title}
        </div>
      )}
    </div>
  );
}

const CSS = `
.sb { margin-top: 4px; }
.sb-head { display: flex; justify-content: space-between; align-items: baseline; gap: 4px 10px; flex-wrap: wrap; font-size: 13px; margin-bottom: 6px; }
.sb-head b { color: var(--c); font-size: 15px; }
.sb-help { font-size: 11.5px; color: #9AA093; }
.sb-scroll { position: relative; max-height: 460px; overflow-y: auto; border: 2px solid #2B2E28; border-radius: 10px; background: #1F2430; -webkit-overflow-scrolling: touch; }
.sb-grid { position: relative; margin-left: 46px; background-color: #262C3A;
  background-image: linear-gradient(rgba(255,255,255,.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.06) 1px, transparent 1px);
  background-size: ${ROW_PX}px ${ROW_PX}px; }
.sb-hour { position: absolute; left: -46px; right: 0; border-top: 1px solid rgba(255,255,255,.18); pointer-events: none; }
.sb-hour span { position: absolute; left: 4px; top: 1px; font-size: 11px; color: #C9CFDB; font-variant-numeric: tabular-nums; }
.sb-now { position: absolute; left: -46px; right: 0; border-top: 2px solid #F87171; pointer-events: none; z-index: 3; }
.sb-now span { position: absolute; right: 4px; top: -9px; font-size: 10px; color: #fff; background: #F87171; border-radius: 4px; padding: 0 4px; }
.sb-shadow { position: absolute; left: 4px; right: 4px; border: 2px dashed #fff; border-radius: 6px; background: rgba(255,255,255,.12); pointer-events: none; z-index: 1; }
.sb-shadow span { position: absolute; right: 6px; top: 2px; font-size: 11px; color: #fff; }
.sb-block { position: absolute; left: 4px; right: 4px; border-radius: 6px; background: var(--b); cursor: grab; touch-action: none; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; z-index: 2;
  border: 2px solid rgba(0,0,0,.35); box-shadow: inset 0 3px 0 rgba(255,255,255,.35), inset 0 -4px 0 rgba(0,0,0,.25), inset 3px 0 0 rgba(255,255,255,.15); }
.sb-block.sel { outline: 3px solid #FDE68A; outline-offset: 1px; z-index: 4; }
.sb-block.lifting { opacity: .35; }
.sb-block.done { filter: saturate(.55) brightness(1.05); }
.sb-block.waiting { border-color: #EC4899; border-width: 3px; }
.sb-block.checked { border-color: #22C55E; border-width: 3px; filter: none; }
.sb-block.doing { animation: sb-pulse 1.4s ease-in-out infinite; }
.sb-block.skipped { opacity: .55; background-image: repeating-linear-gradient(45deg, rgba(255,255,255,.18) 0 6px, transparent 6px 12px); }
@keyframes sb-pulse { 50% { outline: 3px solid #93C5FD; } }
.sb-block-in { height: 100%; overflow: hidden; padding: 3px 8px; display: flex; flex-direction: column; color: #fff; text-shadow: 0 1px 1px rgba(0,0,0,.35); }
.sb-block-in.small { flex-direction: row; align-items: center; gap: 8px; padding: 0 8px; }
.sb-block-title { font-size: 13px; font-weight: 800; line-height: 1.25; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sb-block-time { font-size: 11px; opacity: .9; font-variant-numeric: tabular-nums; white-space: nowrap; }
.sb-tools { margin-top: 8px; border: 2px solid var(--b); border-radius: 10px; padding: 8px 10px; background: #fff; }
.sb-tools-title { display: flex; flex-wrap: wrap; gap: 2px 10px; align-items: baseline; font-size: 13px; }
.sb-tools-title span { color: #6B7280; font-size: 12.5px; }
.sb-tools-btns { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.sb-tools-btns button { min-height: 40px; min-width: 44px; padding: 0 12px; border: 1.5px solid #D8DCD3; border-radius: 8px; background: #fff; font-size: 14px; cursor: pointer; font-family: inherit; }
.sb-tools-btns button.go { border-color: var(--c); color: var(--c); font-weight: 800; }
.sb-tools-btns button.checked { background: #DCFCE7; border-color: #22C55E; color: #166534; font-weight: 800; }
.sb-tools-btns button:disabled { opacity: .4; cursor: default; }
.sb-tools-q { align-self: center; font-size: 13px; color: #4B5563; }
.sb-note { margin-top: 6px; font-size: 12.5px; color: #92400E; background: #FEF3C7; border-radius: 8px; padding: 6px 10px; }
.sb-tray { margin-top: 10px; border: 2px dashed #D8DCD3; border-radius: 10px; padding: 8px 10px; background: #FBFAF6; }
.sb-tray.drop { border-color: var(--c); }
.sb-tray-head { font-size: 12.5px; font-weight: 800; color: #4B5563; margin-bottom: 6px; }
.sb-tray-empty { font-size: 12.5px; color: #9AA093; }
.sb-tray-list { display: flex; flex-wrap: wrap; gap: 8px; }
.sb-piece { touch-action: none; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; cursor: grab; background: var(--b); color: #fff; border-radius: 6px; padding: 6px 10px; min-height: 44px; display: flex; flex-direction: column; justify-content: center; gap: 2px; max-width: 100%;
  border: 2px solid rgba(0,0,0,.35); box-shadow: inset 0 3px 0 rgba(255,255,255,.35), inset 0 -4px 0 rgba(0,0,0,.25); text-shadow: 0 1px 1px rgba(0,0,0,.35); }
.sb-piece.sel { outline: 3px solid #F59E0B; outline-offset: 1px; }
.sb-piece.lifting { opacity: .35; }
.sb-piece-title { font-size: 13.5px; font-weight: 800; }
.sb-piece-len { font-size: 11.5px; display: flex; align-items: center; gap: 6px; opacity: .95; }
.sb-cells { display: inline-flex; gap: 2px; }
.sb-cells i { width: 8px; height: 8px; background: rgba(255,255,255,.75); border-radius: 2px; }
.sb-ghost { position: fixed; z-index: 1000; width: 180px; transform: translateX(-50%); pointer-events: none; background: var(--b); color: #fff; border-radius: 6px; padding: 4px 10px; font-size: 13px; font-weight: 800; opacity: .9;
  border: 2px solid rgba(0,0,0,.35); box-shadow: 0 8px 20px rgba(0,0,0,.3), inset 0 3px 0 rgba(255,255,255,.35); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-height: ${ROW_PX * 2}px; }
`;
