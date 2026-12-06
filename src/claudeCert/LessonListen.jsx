/* ============================================================
   讲义を選んで聞く（v1.71.0〜）

   聞く讲义を自分でチェックし、読む言語（中文 / English / 中英对照）と
   読む節をえらんで、音声モード（AudioPlayer）で続けて聞く。
   選んだ内容は資格ごとにこの端末に覚える（lessonPick.js）。
   ============================================================ */

import React, { useMemo, useState } from "react";
import { DOMAINS } from "./domains";
import { LESSON_LANGS, LESSON_SECTIONS } from "./audioCore";
import { loadPick, savePick, toggleIds } from "./lessonPick";
import { loadListenStore } from "./listen";

const Style = () => <style>{`
  .ccaof-lp-set { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 10px 14px; }
  .ccaof-lp-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding: 6px 0; }
  .ccaof-lp-row + .ccaof-lp-row { border-top: 1px solid #F0EEE7; }
  .ccaof-lp-label { font-size: 12px; font-weight: 800; color: #6B7280; min-width: 64px; }
  .ccaof-lp-chip { border: 1px solid #D8D5CB; background: #fff; border-radius: 999px; padding: 5px 12px; font-size: 12.5px; cursor: pointer; color: #4B5563; font-weight: 700; }
  .ccaof-lp-chip.on { background: #5B4B8A; border-color: #5B4B8A; color: #fff; }
  .ccaof-lp-note { font-size: 11.5px; color: #9AA093; line-height: 1.7; margin-top: 4px; }
  .ccaof-lp-domain { background: #fff; border: 1px solid #E4E2DA; border-left: 4px solid var(--c); border-radius: 10px; margin-top: 10px; overflow: hidden; }
  .ccaof-lp-dhead { display: flex; align-items: center; gap: 8px; padding: 10px 12px; background: #FBFAF6; }
  .ccaof-lp-dtitle { flex: 1; font-size: 13px; font-weight: 800; color: var(--c); }
  .ccaof-lp-mini { border: 1px solid #D8D5CB; background: #fff; border-radius: 6px; padding: 3px 8px; font-size: 11.5px; cursor: pointer; color: #4B5563; }
  .ccaof-lp-item { display: flex; align-items: flex-start; gap: 10px; padding: 9px 12px; border-top: 1px solid #F0EEE7; cursor: pointer; }
  .ccaof-lp-item input { width: 18px; height: 18px; margin-top: 2px; accent-color: #5B4B8A; flex-shrink: 0; }
  .ccaof-lp-name { font-size: 13.5px; line-height: 1.5; color: #1F2937; }
  .ccaof-lp-en { font-size: 12px; color: #6B7280; line-height: 1.5; }
  .ccaof-lp-heard { margin-left: auto; font-size: 11px; color: #9AA093; white-space: nowrap; padding-top: 2px; }
  .ccaof-lp-bar { position: sticky; bottom: 0; background: rgba(250,249,245,0.96); padding: 10px 0 12px; margin-top: 12px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; border-top: 1px solid #E4E2DA; }
  .ccaof-lp-bar .ccaof-btn { flex: 1; min-width: 200px; }
`}</style>;

/**
 * @param {{ lessons: object[], lessonsEn: Record<string, object>|null,
 *   onStart: (pick: {ids: string[], lang: string, sections: string[]}) => void, onBack: () => void }} props
 */
export default function LessonListen({ lessons, lessonsEn, onStart, onBack }) {
  const allIds = useMemo(() => lessons.map((l) => l.id), [lessons]);
  const [pick, setPick] = useState(() => loadPick(allIds));
  const heard = useMemo(() => loadListenStore().lessons || {}, []);
  const en = lessonsEn || {};
  const enCount = lessons.filter((l) => en[l.id]).length;

  const update = (patch) => {
    const next = { ...pick, ...patch };
    setPick(next);
    savePick(next);
  };
  const toggle = (ids, on) => update({ ids: toggleIds(pick.ids, ids, on, allIds) });
  const toggleSection = (id) => {
    const has = pick.sections.includes(id);
    if (has && pick.sections.length === 1) return; // 1つは残す
    update({ sections: LESSON_SECTIONS.map((s) => s.id).filter((s) => (s === id ? !has : pick.sections.includes(s))) });
  };
  const selected = new Set(pick.ids);
  const allOn = pick.ids.length === allIds.length;

  return (
    <div className="ccaof-inner">
      <Style />
      <button className="ccaof-back-link" style={{ marginBottom: 12 }} onClick={onBack}>← もどる</button>
      <div className="ccaof-title-block">
        <div className="ccaof-eyebrow">LISTEN — 讲义を選んで聞く</div>
        <h1 className="ccaof-serif">🎧 选择讲义来听</h1>
        <div className="ccaof-under" />
        <div className="ccaof-lead">
          听哪几篇讲义、用什么语言、听哪些部分，都可以自己选。选好后按下面的「▶ 开始听」，会按顺序自动读下去。
          English 版有助于熟悉考试用的英文表达。
        </div>
      </div>

      <div className="ccaof-lp-set">
        <div className="ccaof-lp-row">
          <span className="ccaof-lp-label">语言</span>
          {LESSON_LANGS.map((l) => (
            <button key={l.id} className={"ccaof-lp-chip" + (pick.lang === l.id ? " on" : "")} aria-pressed={pick.lang === l.id} onClick={() => update({ lang: l.id })}>
              {l.label}
            </button>
          ))}
        </div>
        {pick.lang !== "zh" && (
          <div className="ccaof-lp-note">
            {enCount === lessons.length
              ? `全部 ${lessons.length} 篇都有 English 版。`
              : `English 版：${enCount} / ${lessons.length} 篇（没有的讲义用中文读）。`}
            中英对照＝每一句先读英文、再读中文。
          </div>
        )}
        <div className="ccaof-lp-row">
          <span className="ccaof-lp-label">听的部分</span>
          {LESSON_SECTIONS.map((s) => (
            <button key={s.id} className={"ccaof-lp-chip" + (pick.sections.includes(s.id) ? " on" : "")} aria-pressed={pick.sections.includes(s.id)} onClick={() => toggleSection(s.id)}>
              {pick.sections.includes(s.id) ? "✓ " : ""}{pick.lang === "en" ? s.en : s.zh}
            </button>
          ))}
        </div>
        <div className="ccaof-lp-row">
          <span className="ccaof-lp-label">讲义</span>
          <button className="ccaof-lp-chip" onClick={() => update({ ids: allOn ? [] : allIds })}>{allOn ? "全部取消" : "全选"}</button>
          <button
            className="ccaof-lp-chip"
            onClick={() => update({ ids: allIds.filter((id) => !heard[id]) })}
            title="还没听过的讲义"
          >
            只选没听过的
          </button>
          <span className="ccaof-lp-note" style={{ marginTop: 0 }}>已选 {pick.ids.length} / {allIds.length} 篇</span>
        </div>
      </div>

      {DOMAINS.map((d) => {
        const ls = lessons.filter((l) => l.domain === d.id);
        if (!ls.length) return null;
        const ids = ls.map((l) => l.id);
        const on = ids.filter((id) => selected.has(id)).length;
        return (
          <div key={d.id} className="ccaof-lp-domain" style={{ "--c": d.color }}>
            <div className="ccaof-lp-dhead">
              <span className="ccaof-lp-dtitle">{d.id} {d.label}（{on}/{ids.length}）</span>
              <button className="ccaof-lp-mini" onClick={() => toggle(ids, on < ids.length)}>{on < ids.length ? "全选" : "取消"}</button>
            </div>
            {ls.map((l) => {
              const e = en[l.id];
              const h = heard[l.id];
              return (
                <label key={l.id} className="ccaof-lp-item">
                  <input type="checkbox" checked={selected.has(l.id)} onChange={(ev) => toggle([l.id], ev.target.checked)} />
                  <div>
                    <div className="ccaof-lp-name">{l.id} {l.titleZh}</div>
                    <div className="ccaof-lp-en">{e ? e.title : l.objective}</div>
                  </div>
                  <span className="ccaof-lp-heard">{h ? `🎧 ${h.n}回` : ""}</span>
                </label>
              );
            })}
          </div>
        );
      })}

      <div className="ccaof-lp-bar">
        <button className="ccaof-btn" style={{ "--c": "#5B4B8A" }} disabled={!pick.ids.length} onClick={() => onStart(pick)}>
          ▶ 开始听（{pick.ids.length} 篇 · {(LESSON_LANGS.find((l) => l.id === pick.lang) || {}).label}）
        </button>
      </div>
    </div>
  );
}
