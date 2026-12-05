/* ============================================================
   Claude 認定：考前准备 ／ 动手练习（中文の画面）

   資格を選ぶ画面（ClaudeCertApp.jsx）のカードから開く。
   - 考前准备：报名条件・考试规则・账号工具・环境搭建・官方资料・Academy・英语。
     各項目にチェック（完成）をつけられる。
   - 动手练习：CCDV-F の練習 10 本。手順・コード（コピー）・要点・常见错误・官方链接。
   上の「资格」で絞りこむ（全部／CCAO-F／CCDV-F／CCAR-F／CCAR-P）。
   記録は prep.js（claudeCertPrepV1、勉強者ごと・同期の対象）。
   ============================================================ */

import React, { useState } from "react";
import PREP from "../data/claudeCert/prep.json";
import LABS from "../data/claudeCert/labs.json";
import { CERTS } from "./certs";
import { loadPrepState, savePrepState, togglePrep, forCert, prepProgress, labsFor, labsProgress } from "./prep";

const DOMAIN_NAMES = {
  D1: "D1 Agents and Workflows",
  D2: "D2 Applications and Integration",
  D3: "D3 Claude Code",
  D4: "D4 Eval, Testing, and Debugging",
  D5: "D5 Model Selection and Optimization",
  D6: "D6 Prompt and Context Engineering",
  D7: "D7 Security and Safety",
  D8: "D8 Tools and MCPs",
};

function CopyButton({ text }) {
  const [done, setDone] = useState(false);
  const copy = () => {
    const ok = () => {
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(ok, () => {});
      }
    } catch (e) {
      // コピーできない端末は何もしない
    }
  };
  return (
    <button className="cp-copy" onClick={copy}>
      {done ? "已复制" : "复制"}
    </button>
  );
}

function Code({ code }) {
  return (
    <div className="cp-code-wrap">
      <CopyButton text={code} />
      <pre className="cp-code">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function Links({ links }) {
  if (!links || !links.length) return null;
  return (
    <ul className="cp-links">
      {links.map((l) => (
        <li key={l.url}>
          <a href={l.url} target="_blank" rel="noopener noreferrer">
            {l.label} ↗
          </a>
        </li>
      ))}
    </ul>
  );
}

function CertTags({ certs }) {
  if (!Array.isArray(certs)) return null;
  return (
    <span className="cp-tags">
      {certs.map((id) => {
        const c = CERTS.find((x) => x.id === id);
        return c ? (
          <span key={id} className="cp-tag" style={{ "--c": c.color }}>
            {c.code}
          </span>
        ) : null;
      })}
    </span>
  );
}

function PrepView({ cert, state, toggle }) {
  return (
    <>
      <div className="cp-note">{PREP.note}</div>
      {PREP.sections.map((sec) => {
        const items = forCert(sec.items || [], cert);
        const links = forCert(sec.links || [], cert);
        if (!items.length && !links.length && !(sec.facts || []).length) return null;
        const done = items.filter((it) => state.items[it.id]).length;
        return (
          <section key={sec.id} className="cp-section">
            <h2 className="cp-h2">
              <span>
                {sec.icon} {sec.title}
              </span>
              {items.length > 0 && (
                <span className="cp-count">
                  {done}/{items.length}
                </span>
              )}
            </h2>
            {sec.lead && <p className="cp-lead">{sec.lead}</p>}
            {(sec.facts || []).length > 0 && (
              <dl className="cp-facts">
                {sec.facts.map((f) => (
                  <div key={f.label} className="cp-fact">
                    <dt>{f.label}</dt>
                    <dd>{f.text}</dd>
                  </div>
                ))}
              </dl>
            )}
            {items.map((it) => {
              const on = !!state.items[it.id];
              return (
                <label key={it.id} className={`cp-item${on ? " is-done" : ""}`}>
                  <input type="checkbox" checked={on} onChange={() => toggle("items", it.id)} />
                  <span className="cp-item-body">
                    <span className="cp-item-text">
                      {it.text} {cert === "all" && <CertTags certs={it.certs} />}
                    </span>
                    {it.detail && <span className="cp-item-detail">{it.detail}</span>}
                    {it.check && <span className="cp-item-check">确认命令：{it.check}</span>}
                  </span>
                </label>
              );
            })}
            <Links links={links} />
          </section>
        );
      })}
    </>
  );
}

function LabCard({ lab, done, toggle }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={`cp-lab${done ? " is-done" : ""}`}>
      <button className="cp-lab-head" onClick={() => setOpen((o) => !o)}>
        <span className="cp-lab-title">
          {done ? "✅" : "⬜"} {lab.title}
        </span>
        <span className="cp-lab-meta">
          约 {lab.minutes} 分钟 {open ? "▾" : "▸"}
        </span>
      </button>
      <div className="cp-lab-domains">
        {lab.domains.map((d) => (
          <span key={d} className="cp-dom">
            {DOMAIN_NAMES[d] || d}
          </span>
        ))}
      </div>
      {open && (
        <div className="cp-lab-body">
          <p className="cp-goal">
            <b>目标：</b>
            {lab.goal}
          </p>
          <p className="cp-skills">对应 skill：{lab.skills.join(" ／ ")}</p>
          <ol className="cp-steps">
            {lab.steps.map((s, i) => (
              <li key={i}>
                <div>{s.text}</div>
                {s.code && <Code code={s.code} />}
              </li>
            ))}
          </ol>
          <h3 className="cp-h3">✔ 做完要能说清楚</h3>
          <ul className="cp-list">
            {lab.check.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
          {lab.pitfalls && lab.pitfalls.length > 0 && (
            <>
              <h3 className="cp-h3">⚠ 常见错误（也是考题的错误选项）</h3>
              <ul className="cp-list">
                {lab.pitfalls.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            </>
          )}
          <Links links={lab.links} />
          <button className={`cp-done-btn${done ? " is-done" : ""}`} onClick={() => toggle("labs", lab.id)}>
            {done ? "✅ 已完成（点击取消）" : "做完了，标记为完成"}
          </button>
        </div>
      )}
    </section>
  );
}

function LabsView({ cert, state, toggle }) {
  const list = labsFor(LABS, cert);
  if (!list.length) {
    return <div className="cp-note">这个资格的动手练习还没有。现在有 CCDV-F 的练习，CCAR-F・CCAR-P 也可以参考（API、工具、MCP、Claude Code 是共通的）。</div>;
  }
  return (
    <>
      <div className="cp-note">{LABS.note}</div>
      <div className="cp-note cp-setup">
        <b>开始前：</b>
        {LABS.setup}
      </div>
      {list.map((lab) => (
        <LabCard key={lab.id} lab={lab} done={!!state.labs[lab.id]} toggle={toggle} />
      ))}
    </>
  );
}

export default function CertPrep({ onBack, initialTab = "prep" }) {
  const [tab, setTab] = useState(initialTab);
  const [cert, setCert] = useState("all");
  const [state, setState] = useState(() => loadPrepState());

  const toggle = (kind, id) => {
    const next = togglePrep(state, kind, id);
    setState(next);
    try {
      savePrepState(next);
    } catch (e) {
      // 保存できなくても画面は動かす（上に保存失敗の表示が出る）
    }
  };

  const pp = prepProgress(PREP, state, cert);
  const lp = labsProgress(LABS, state, cert === "all" ? "all" : cert);

  return (
    <div className="cp-root">
      <style>{`
        .cp-root { min-height: 100vh; background: #F7F6F2; font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', 'PingFang SC', sans-serif; color: #2A2E27; padding: 24px 14px 60px; }
        .cp-inner { max-width: 760px; margin: 0 auto; }
        .cp-back { font-size: 13px; color: #6B7280; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; background: none; border: none; padding: 0; }
        .cp-title { font-family: 'Shippori Mincho', serif; font-size: 24px; margin: 12px 0 4px; text-align: center; }
        .cp-sub { text-align: center; font-size: 12px; color: #6B7280; margin-bottom: 14px; }
        .cp-tabs { display: flex; gap: 8px; margin-bottom: 10px; }
        .cp-tab { flex: 1; padding: 10px; border-radius: 10px; border: 2px solid #C8743D; background: #fff; color: #C8743D; font-weight: 800; font-size: 14px; cursor: pointer; }
        .cp-tab.is-on { background: #C8743D; color: #fff; }
        .cp-filter { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
        .cp-chip { font-size: 12px; padding: 4px 10px; border-radius: 999px; border: 1px solid #CBD5C0; background: #fff; cursor: pointer; }
        .cp-chip.is-on { background: #2A2E27; color: #fff; border-color: #2A2E27; }
        .cp-progress { font-size: 12.5px; color: #4B5563; margin-bottom: 10px; }
        .cp-bar { height: 6px; border-radius: 3px; background: #E5E7EB; overflow: hidden; margin-top: 4px; }
        .cp-bar > span { display: block; height: 100%; background: #5B8C5A; }
        .cp-note { font-size: 12px; color: #6B7280; line-height: 1.7; background: #fff; border: 1px dashed #D1D5DB; border-radius: 8px; padding: 8px 10px; margin-bottom: 10px; }
        .cp-setup { border-style: solid; border-color: #C8743D55; color: #4B5563; }
        .cp-section, .cp-lab { background: #fff; border: 1px solid #E5E7EB; border-radius: 12px; padding: 12px 14px; margin-bottom: 12px; }
        .cp-h2 { display: flex; justify-content: space-between; align-items: baseline; font-size: 16px; margin: 0 0 6px; }
        .cp-count { font-size: 12px; color: #5B8C5A; font-weight: 800; }
        .cp-lead { font-size: 12.5px; color: #4B5563; line-height: 1.7; margin: 0 0 8px; }
        .cp-facts { margin: 0; }
        .cp-fact { display: grid; grid-template-columns: 64px 1fr; gap: 8px; font-size: 12.5px; line-height: 1.7; padding: 4px 0; border-top: 1px solid #F3F4F6; }
        .cp-fact dt { font-weight: 800; color: #C8743D; }
        .cp-fact dd { margin: 0; }
        .cp-item { display: flex; gap: 8px; align-items: flex-start; padding: 7px 0; border-top: 1px solid #F3F4F6; cursor: pointer; }
        .cp-item input { margin-top: 3px; width: 18px; height: 18px; flex-shrink: 0; }
        .cp-item-body { display: flex; flex-direction: column; gap: 2px; }
        .cp-item-text { font-size: 13.5px; font-weight: 700; }
        .cp-item.is-done .cp-item-text { color: #5B8C5A; text-decoration: line-through; text-decoration-color: #5B8C5A88; }
        .cp-item-detail { font-size: 12px; color: #4B5563; line-height: 1.7; word-break: break-word; }
        .cp-item-check { font-size: 11.5px; color: #374151; font-family: ui-monospace, Menlo, monospace; background: #F3F4F6; border-radius: 4px; padding: 2px 6px; align-self: flex-start; }
        .cp-tags { display: inline-flex; gap: 4px; margin-left: 4px; vertical-align: middle; }
        .cp-tag { font-size: 10px; font-weight: 800; color: var(--c); border: 1px solid var(--c); border-radius: 4px; padding: 0 4px; }
        .cp-links { list-style: disc; margin: 8px 0 0; padding-left: 18px; font-size: 12.5px; line-height: 1.9; }
        .cp-links a { color: #1D4ED8; word-break: break-word; }
        .cp-lab.is-done { border-color: #5B8C5A88; }
        .cp-lab-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; width: 100%; background: none; border: none; padding: 0; text-align: left; cursor: pointer; font: inherit; color: inherit; }
        .cp-lab-title { font-size: 15px; font-weight: 800; }
        .cp-lab-meta { font-size: 12px; color: #6B7280; white-space: nowrap; }
        .cp-lab-domains { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
        .cp-dom { font-size: 10.5px; background: #EEF2FF; color: #3730A3; border-radius: 4px; padding: 1px 6px; }
        .cp-lab-body { margin-top: 10px; font-size: 13px; line-height: 1.75; }
        .cp-goal { margin: 0 0 4px; }
        .cp-skills { margin: 0 0 8px; font-size: 11.5px; color: #6B7280; }
        .cp-steps { padding-left: 20px; margin: 0; list-style: decimal; }
        .cp-steps li { margin-bottom: 10px; }
        .cp-code-wrap { position: relative; margin-top: 6px; }
        .cp-code { background: #1F2937; color: #F9FAFB; border-radius: 8px; padding: 10px 12px; overflow-x: auto; font-size: 11.5px; line-height: 1.55; margin: 0; font-family: ui-monospace, Menlo, Consolas, monospace; }
        .cp-copy { position: absolute; top: 6px; right: 6px; font-size: 11px; padding: 2px 8px; border-radius: 6px; border: none; background: #374151; color: #E5E7EB; cursor: pointer; }
        .cp-h3 { font-size: 13.5px; margin: 12px 0 4px; }
        .cp-list { padding-left: 20px; margin: 0; list-style: disc; }
        .cp-done-btn { margin-top: 12px; width: 100%; padding: 10px; border-radius: 10px; border: 2px solid #5B8C5A; background: #fff; color: #5B8C5A; font-weight: 800; cursor: pointer; font-size: 14px; }
        .cp-done-btn.is-done { background: #5B8C5A; color: #fff; }
      `}</style>
      <div className="cp-inner">
        <button className="cp-back" onClick={onBack}>
          ← 资格一览
        </button>
        <h1 className="cp-title">{tab === "prep" ? "考前准备" : "动手练习"}</h1>
        <div className="cp-sub">资料确认日：{tab === "prep" ? PREP.checkedAt : LABS.checkedAt}</div>
        <div className="cp-tabs">
          <button className={`cp-tab${tab === "prep" ? " is-on" : ""}`} onClick={() => setTab("prep")} data-testid="prep-tab">
            📋 考前准备
          </button>
          <button className={`cp-tab${tab === "labs" ? " is-on" : ""}`} onClick={() => setTab("labs")} data-testid="labs-tab">
            🛠 动手练习
          </button>
        </div>
        <div className="cp-filter">
          {[{ id: "all", code: "全部" }, ...CERTS].map((c) => (
            <button key={c.id} className={`cp-chip${cert === c.id ? " is-on" : ""}`} onClick={() => setCert(c.id)}>
              {c.code}
            </button>
          ))}
        </div>
        {tab === "prep" ? (
          <div className="cp-progress">
            已完成 {pp.done} / {pp.total} 项
            <div className="cp-bar">
              <span style={{ width: `${pp.total ? (pp.done / pp.total) * 100 : 0}%` }} />
            </div>
          </div>
        ) : (
          lp.total > 0 && (
            <div className="cp-progress">
              已完成 {lp.done} / {lp.total} 个练习（剩下约 {lp.minutesLeft} 分钟）
              <div className="cp-bar">
                <span style={{ width: `${(lp.done / lp.total) * 100}%` }} />
              </div>
            </div>
          )
        )}
        {tab === "prep" ? <PrepView cert={cert} state={state} toggle={toggle} /> : <LabsView cert={cert} state={state} toggle={toggle} />}
      </div>
    </div>
  );
}
