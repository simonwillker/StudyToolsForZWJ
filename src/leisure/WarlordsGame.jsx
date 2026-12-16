/* ============================================================
   休闲 → 乱世争霸の画面（v1.92.0〜）

   ルールは warlordsCore.js、世界は warlordsData.js（すべて架空）。ここは描画と操作だけ。
   - はじめ：君主（勢力）を選ぶ。保存してある局があれば「继续」
   - 地図（SVG）：城をタップして選ぶ。色は勢力、数字は兵力
   - 自分の城：命令（开发农业・开发商业・修筑城防・征兵・搜索・出征・移动）→ 武将を選ぶ（出征・移动は行き先・武将・兵力も）
   - 在野・俘虏：登用（武将を選ぶ）・释放
   - 「结束本月」で電脳が動き、月が進む。その月の出来事を出す
   - 途中の局は毎回自動で保存（leisureWarlordsInProgressV1、勉強者ごと。同期では新しいほうを丸ごと使う）
   - 统一天下か滅亡で終わり、結果を記録（records.js、記録の id "warlords"、統一までの月数の少ない順）
   ============================================================ */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { learnerKey } from "../learner";
import { CITIES, ROADS, FACTIONS, GENERALS, TITLE } from "./warlordsData";
import {
  newGame, endTurn, develop, draft, search, employ, release, moveTroops, attack, battleOdds, employChance,
  neighbors, generalsIn, citiesOf, totalTroops, monthlyIncome, cityName, genName, factionName, factionInfo, genInfo, isLord,
  gameResult, validSave, DEV_COST, DRAFT_COST, MAX_ATTACKERS,
} from "./warlordsCore";
import { recordResult, loadState, bestOf, statsOf, formatDuration } from "./records";
import { GameTopBar, KIT_CSS, useActiveClock } from "./gameKit";

const COLOR = "#8B3A2E";
const SAVE_KEY = "leisureWarlordsInProgressV1";
const NEUTRAL = "#9CA3AF";
const CITY = Object.fromEntries(CITIES.map((c) => [c.id, c]));

function loadSave() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(learnerKey(SAVE_KEY)) || "null");
    return validSave(raw);
  } catch (e) {
    return null;
  }
}
function writeSave(s) {
  try {
    if (s) window.localStorage.setItem(learnerKey(SAVE_KEY), JSON.stringify(s));
    else window.localStorage.removeItem(learnerKey(SAVE_KEY));
  } catch (e) {
    // 保存できなくても遊べる
  }
}

const colorOf = (owner) => (owner ? factionInfo(owner).color : NEUTRAL);
const odds = (p) => (p >= 0.7 ? ["胜算很高", "#15803D"] : p >= 0.55 ? ["胜算较高", "#65A30D"] : p >= 0.4 ? ["胜负难料", "#B45309"] : ["胜算很低", "#B91C1C"]);

function Bar({ v, color = "#5B8C5A" }) {
  return (
    <span className="wl-bar">
      <span style={{ width: `${v}%`, background: color }} />
    </span>
  );
}

function GenRow({ g, right = null, dim = false }) {
  return (
    <div className={`wl-gen${dim ? " dim" : ""}`}>
      <span className="wl-gen-name">
        {isLord(g.id) ? "👑" : ""}
        {g.name}
      </span>
      <span className="wl-gen-stats">
        武{g.war} 智{g.int} 统{g.lead} 政{g.pol}
      </span>
      {right}
    </div>
  );
}

/* ---------- 地図 ---------- */

function WorldMap({ s, selected, targets, onPick, width }) {
  const h = (width * 128) / 112;
  return (
    <svg className="wl-map" width={width} height={h} viewBox="-6 -4 112 128" data-testid="wl-map">
      <rect x="-6" y="-4" width="112" height="128" fill="#EFE6CF" />
      {ROADS.map(([a, b]) => (
        <line key={a + b} x1={CITY[a].x} y1={CITY[a].y} x2={CITY[b].x} y2={CITY[b].y} stroke="#B9A77E" strokeWidth="1.2" strokeDasharray="2 1.5" />
      ))}
      {CITIES.map((c) => {
        const st = s.cities[c.id];
        const isT = targets.includes(c.id);
        const isS = selected === c.id;
        return (
          <g key={c.id} onClick={() => onPick(c.id)} style={{ cursor: "pointer" }} data-testid={`wl-city-${c.id}`}>
            <circle cx={c.x} cy={c.y} r="9" fill="transparent" />
            {(isS || isT) && <circle cx={c.x} cy={c.y} r="6.6" fill="none" stroke={isS ? "#111827" : "#DC2626"} strokeWidth="1.2" strokeDasharray={isT && !isS ? "1.6 1" : "none"} />}
            <rect x={c.x - 4.6} y={c.y - 4.6} width="9.2" height="9.2" rx="1.5" fill={colorOf(st.owner)} stroke={st.owner === s.player ? "#FDE68A" : "#fff"} strokeWidth={st.owner === s.player ? 1.2 : 0.6} />
            <text x={c.x} y={c.y + 1.4} textAnchor="middle" fontSize="3.6" fontWeight="800" fill="#fff">
              {st.owner ? factionName(st.owner) : "空"}
            </text>
            <text x={c.x} y={c.y + 9} textAnchor="middle" fontSize="3.6" fontWeight="700" fill="#3F3A2E">
              {c.name}
            </text>
            <text x={c.x} y={c.y + 13} textAnchor="middle" fontSize="3" fill="#6B5E44">
              {Math.round(st.troops / 100) / 10}千
            </text>
          </g>
        );
      })}
    </svg>
  );
}

/* ---------- 下から出る選択 ---------- */

function Sheet({ title, onClose, children }) {
  return (
    <div className="wl-sheet-bg" onClick={onClose}>
      <div className="wl-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="wl-sheet-head">
          <b>{title}</b>
          <button className="gk-link" onClick={onClose}>
            关闭
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const SIMPLE = {
  agri: { label: "开发农业", hint: `金 ${DEV_COST}・看政治`, stat: "pol" },
  comm: { label: "开发商业", hint: `金 ${DEV_COST}・看政治`, stat: "pol" },
  def: { label: "修筑城防", hint: `金 ${DEV_COST}・看统率`, stat: "lead" },
  draft: { label: "征兵", hint: `金 ${DRAFT_COST}・看统率`, stat: "lead" },
  search: { label: "搜索", hint: "找人才或金・看智力", stat: "int" },
};

export default function WarlordsGame({ onExit }) {
  const [save] = useState(loadSave);
  const [s, setS] = useState(null); // null＝はじめの画面
  const [pickFaction, setPickFaction] = useState("cang");
  const [selected, setSelected] = useState(null);
  const [sheet, setSheet] = useState(null); // { type, ... }
  const [popup, setPopup] = useState(null); // { title, lines }
  const [toast, setToast] = useState("");
  const [records, setRecords] = useState(() => loadState());
  const [width, setWidth] = useState(() => Math.max(260, Math.min(520, (typeof window !== "undefined" ? window.innerWidth : 400) - 24)));
  const clock = useActiveClock();
  const baseMs = useRef(0);
  const finished = useRef(false);

  useEffect(() => {
    const onResize = () => setWidth(Math.max(260, Math.min(520, window.innerWidth - 24)));
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const playedMs = () => baseMs.current + clock.get();

  /** 状態を変えて保存。終わったら記録 */
  const commit = (next) => {
    setS(next);
    if (!next) return;
    if (next.over && !finished.current) {
      finished.current = true;
      clock.stop();
      const r = gameResult(next, playedMs());
      const out = recordResult("warlords", r);
      setRecords(out.state);
      writeSave(null);
      setPopup({
        title: next.over === "win" ? "🎉 统一天下！" : "势力灭亡……",
        lines: next.over === "win" ? [`用了 ${next.turns} 个月（第 ${next.year} 年 ${next.month} 月）统一了天下！`, out.best ? "🏆 最快统一新纪录！" : ""] : [`坚持了 ${next.turns} 个月。下次换个打法再来吧！`],
        over: true,
      });
    } else if (!next.over) {
      writeSave({ ...next, playMs: playedMs() });
    }
  };

  const start = (fid) => {
    finished.current = false;
    baseMs.current = 0;
    clock.reset();
    clock.start();
    const g = newGame(fid);
    setSelected(FACTIONS.find((f) => f.id === fid).cities[0]);
    commit(g);
  };
  const resume = () => {
    finished.current = false;
    baseMs.current = save.playMs || 0;
    clock.reset();
    clock.start();
    setSelected(citiesOf(save, save.player)[0] ? citiesOf(save, save.player)[0].id : null);
    setS(save);
  };

  const flash = (msg) => {
    setToast(msg);
    setTimeout(() => setToast((t) => (t === msg ? "" : t)), 2600);
  };
  const run = (r) => {
    if (!r.ok) return flash(r.message);
    setSheet(null);
    commit(r.state);
    if (r.report) setPopup({ title: r.won ? "🏯 攻城成功" : "⚔ 攻城失败", lines: r.report });
    else flash(r.message);
  };

  const finishMonth = () => {
    const before = s.log.length ? s.log[0] : null;
    const next = endTurn(s);
    const fresh = [];
    for (const e of next.log) {
      if (before && e === before) break;
      if (before && e.t === before.t && e.text === before.text) break;
      fresh.push(e);
    }
    commit(next);
    if (!next.over) setPopup({ title: `第 ${next.year} 年 ${next.month} 月`, lines: fresh.reverse().map((e) => e.text) });
  };

  /* ---------- はじめの画面 ---------- */
  if (!s) {
    const best = bestOf(records, "warlords");
    const st = statsOf(records, "warlords");
    return (
      <div className="gk-root" style={{ "--c": COLOR }}>
        <style>{KIT_CSS + CSS}</style>
        <GameTopBar title={`🏯 ${TITLE}`} color={COLOR} onExit={onExit} />
        <div className="wl-wrap">
          <p className="gk-msg">群雄割据的乱世。选择一位君主，开发城池、招募人才、出兵攻城，统一 15 座城池就是胜利。</p>
          {save && (
            <div className="wl-card wl-continue">
              <div>
                <b>继续上次的游戏</b>
                <div className="wl-small">
                  {factionName(save.player)}・第 {save.year} 年 {save.month} 月・城池 {citiesOf(save, save.player).length}／{CITIES.length}
                </div>
              </div>
              <button className="gk-btn" onClick={resume} data-testid="wl-resume">
                继续
              </button>
            </div>
          )}
          <h3 className="wl-h3">选择君主{save ? "（重新开始会覆盖存档）" : ""}</h3>
          {FACTIONS.map((f) => (
            <button key={f.id} className={`wl-card wl-faction${pickFaction === f.id ? " on" : ""}`} style={{ "--f": f.color }} onClick={() => setPickFaction(f.id)} data-testid={`wl-faction-${f.id}`}>
              <span className="wl-flag" style={{ background: f.color }}>
                {f.name}
              </span>
              <span style={{ flex: 1, textAlign: "left" }}>
                <b>
                  {f.name}・{genName(f.lord)}
                </b>
                <span className="wl-small">
                  {" "}
                  城 {f.cities.length}・武将 {GENERALS_COUNT[f.id]}
                </span>
                <span className="wl-small" style={{ display: "block" }}>
                  {f.lead}
                </span>
              </span>
            </button>
          ))}
          <div className="gk-row">
            <button className="gk-btn" onClick={() => start(pickFaction)} data-testid="wl-start">
              ▶ 以「{factionName(pickFaction)}」开始
            </button>
          </div>
          <div className="gk-msg">
            统一天下 {st.correct} 次／共 {st.attempted} 局{best ? `　最快 ${best.moves} 个月统一` : ""}
          </div>
          <div className="gk-help">
            <b>玩法</b>：每个月，每位武将可以执行一次命令——开发农业（粮）、开发商业（金）、修筑城防、征兵、搜索人才、移动、出征。月底按「结束本月」，其他势力也会行动。金和粮由整个势力共用；粮不够时士兵会逃走。攻下城池可以俘虏敌将，再用「登用」收为己用。开局前 6 个月电脑不会攻打你的城。游戏会自动存档。
            <br />
            本游戏的世界、城池、势力和人物都是原创的虚构内容。
          </div>
        </div>
      </div>
    );
  }

  /* ---------- 対局の画面 ---------- */
  const me = s.factions[s.player];
  const inc = monthlyIncome(s, s.player);
  const city = selected ? s.cities[selected] : null;
  const mine = city && city.owner === s.player;
  const gens = city ? generalsIn(s, selected) : [];
  const idle = mine ? gens.filter((g) => g.faction === s.player && !g.done) : [];
  const free = city ? generalsIn(s, selected, "free") : [];
  const captives = city ? generalsIn(s, selected, "captive") : [];
  const targets = sheet && (sheet.type === "attack" || sheet.type === "move") && !sheet.to ? sheet.options : [];

  const onPickCity = (id) => {
    if (targets.includes(id)) return setSheet({ ...sheet, to: id, gids: idle.slice(0, 1).map((g) => g.id), troops: Math.floor(city.troops * 0.7) });
    setSheet(null);
    setSelected(id);
  };

  const openArmy = (type) => {
    const options = neighbors(selected).filter((n) => (type === "attack" ? s.cities[n].owner !== s.player : s.cities[n].owner === s.player));
    if (!options.length) return flash(type === "attack" ? "附近没有可以攻打的城" : "附近没有我方的城");
    if (!idle.length) return flash("这座城没有可以行动的武将");
    setSheet({ type, options, to: null });
  };

  return (
    <div className="gk-root" style={{ "--c": COLOR }}>
      <style>{KIT_CSS + CSS}</style>
      <GameTopBar title={`🏯 ${TITLE}`} color={COLOR} onExit={onExit} right={<span className="wl-date">第{s.year}年{s.month}月</span>} />
      <div className="wl-res" data-testid="wl-res">
        <span style={{ color: factionInfo(s.player).color, fontWeight: 800 }}>
          {factionName(s.player)}
        </span>
        <span>
          💰 {me.gold}
          <small>+{inc.gold}</small>
        </span>
        <span>
          🌾 {me.food}
          <small>
            {inc.food - inc.eat >= 0 ? "+" : ""}
            {inc.food - inc.eat}
          </small>
        </span>
        <span>⚔ {totalTroops(s, s.player)}</span>
        <span>
          🏯 {citiesOf(s, s.player).length}/{CITIES.length}
        </span>
      </div>
      {targets.length > 0 && <div className="wl-hint">在地图上点红圈的城（或在下面选择）作为{sheet.type === "attack" ? "攻打" : "移动"}目标</div>}
      <WorldMap s={s} selected={selected} targets={targets} onPick={onPickCity} width={width} />

      {city && (
        <div className="wl-panel" data-testid="wl-panel">
          <div className="wl-panel-head">
            <span className="wl-flag" style={{ background: colorOf(city.owner) }}>
              {city.owner ? factionName(city.owner) : "空"}
            </span>
            <b style={{ fontSize: 18 }}>{cityName(selected)}</b>
            <span className="wl-small">兵 {city.troops}</span>
          </div>
          <div className="wl-stats">
            <span>
              农业 {city.agri} <Bar v={city.agri} />
            </span>
            <span>
              商业 {city.comm} <Bar v={city.comm} color="#B7791F" />
            </span>
            <span>
              城防 {city.def} <Bar v={city.def} color="#6B7280" />
            </span>
          </div>
          {gens.length > 0 && <div className="wl-sub">武将</div>}
          {gens.map((g) => (
            <GenRow key={g.id} g={g} dim={mine && g.done} right={mine ? <span className="wl-tag">{g.done ? "已行动" : "待命"}</span> : null} />
          ))}
          {!city.owner && !gens.length && <div className="wl-small">无人守卫的空城。攻下后就归你所有。</div>}
          {mine && free.length > 0 && <div className="wl-sub">在野人才</div>}
          {mine &&
            free.map((g) => (
              <GenRow key={g.id} g={g} right={<button className="wl-mini" onClick={() => setSheet({ type: "employ", target: g.id })} disabled={!idle.length}>登用</button>} />
            ))}
          {mine && captives.length > 0 && <div className="wl-sub">俘虏</div>}
          {mine &&
            captives.map((g) => (
              <GenRow
                key={g.id}
                g={g}
                right={
                  <span style={{ display: "flex", gap: 4 }}>
                    <button className="wl-mini" onClick={() => setSheet({ type: "employ", target: g.id })} disabled={!idle.length}>
                      登用
                    </button>
                    <button className="wl-mini ghost" onClick={() => run(release(s, g.id))}>
                      释放
                    </button>
                  </span>
                }
              />
            ))}
          {mine && (
            <div className="wl-cmds">
              {Object.entries(SIMPLE).map(([k, v]) => (
                <button key={k} className="wl-cmd" onClick={() => (idle.length ? setSheet({ type: k }) : flash("这座城的武将本月都已行动"))} data-testid={`wl-cmd-${k}`}>
                  {v.label}
                  <small>{v.hint}</small>
                </button>
              ))}
              <button className="wl-cmd war" onClick={() => openArmy("attack")} data-testid="wl-cmd-attack">
                ⚔ 出征
                <small>攻打相邻的城</small>
              </button>
              <button className="wl-cmd" onClick={() => openArmy("move")} data-testid="wl-cmd-move">
                移动
                <small>武将和兵去我方城</small>
              </button>
            </div>
          )}
        </div>
      )}

      <div className="gk-row" style={{ width: "100%", maxWidth: 520 }}>
        <button className="gk-btn" style={{ flex: 1 }} onClick={finishMonth} data-testid="wl-end">
          结束本月 ▶
        </button>
      </div>

      <details className="wl-log">
        <summary>📜 记录（最近 {s.log.length} 条）</summary>
        {s.log.map((e, i) => (
          <div key={i}>
            <small>{e.t}</small> {e.text}
          </div>
        ))}
      </details>

      {/* ---------- 選択 ---------- */}
      {sheet && SIMPLE[sheet.type] && (
        <Sheet title={`${SIMPLE[sheet.type].label}：选择武将`} onClose={() => setSheet(null)}>
          {idle
            .slice()
            .sort((a, b) => b[SIMPLE[sheet.type].stat] - a[SIMPLE[sheet.type].stat])
            .map((g) => (
              <button
                key={g.id}
                className="wl-pick"
                onClick={() => {
                  const k = sheet.type;
                  if (k === "draft") run(draft(s, g.id));
                  else if (k === "search") run(search(s, g.id));
                  else run(develop(s, g.id, k));
                }}
                data-testid={`wl-pick-${g.id}`}
              >
                <GenRow g={g} />
              </button>
            ))}
        </Sheet>
      )}
      {sheet && sheet.type === "employ" && (
        <Sheet title={`登用 ${genName(sheet.target)}：派谁去说服？`} onClose={() => setSheet(null)}>
          {idle
            .slice()
            .sort((a, b) => b.pol - a.pol)
            .map((g) => (
              <button key={g.id} className="wl-pick" onClick={() => run(employ(s, g.id, sheet.target))}>
                <GenRow g={g} right={<span className="wl-tag">成功率约 {Math.round(employChance(g.id, sheet.target, s.generals[sheet.target].status) * 100)}%</span>} />
              </button>
            ))}
        </Sheet>
      )}
      {sheet && (sheet.type === "attack" || sheet.type === "move") && !sheet.to && (
        <Sheet title={sheet.type === "attack" ? "出征：攻打哪座城？" : "移动：去哪座城？"} onClose={() => setSheet(null)}>
          {sheet.options.map((id) => (
            <button key={id} className="wl-pick" onClick={() => onPickCity(id)} data-testid={`wl-target-${id}`}>
              <span className="wl-flag" style={{ background: colorOf(s.cities[id].owner) }}>
                {s.cities[id].owner ? factionName(s.cities[id].owner) : "空"}
              </span>{" "}
              <b>{cityName(id)}</b> <span className="wl-small">兵 {s.cities[id].troops}・城防 {s.cities[id].def}・武将 {generalsIn(s, id).length}</span>
            </button>
          ))}
        </Sheet>
      )}
      {sheet && (sheet.type === "attack" || sheet.type === "move") && sheet.to && (
        <ArmySheet s={s} sheet={sheet} setSheet={setSheet} idle={idle} from={selected} onGo={(gids, troops) => run(sheet.type === "attack" ? attack(s, selected, sheet.to, gids, troops) : moveTroops(s, selected, sheet.to, gids, troops))} />
      )}

      {popup && (
        <div className="wl-sheet-bg">
          <div className="wl-popup" data-testid="wl-popup">
            <h3>{popup.title}</h3>
            <div className="wl-popup-body">
              {popup.lines.filter(Boolean).map((l, i) => (
                <div key={i}>{l}</div>
              ))}
              {!popup.lines.filter(Boolean).length && <div>平静的一个月。</div>}
            </div>
            {popup.over ? (
              <div className="gk-row">
                <button
                  className="gk-btn"
                  onClick={() => {
                    setPopup(null);
                    setS(null);
                  }}
                >
                  再来一局
                </button>
                <button className="gk-btn ghost" onClick={onExit}>
                  返回游戏列表
                </button>
              </div>
            ) : (
              <button className="gk-btn" onClick={() => setPopup(null)} data-testid="wl-popup-ok">
                知道了
              </button>
            )}
          </div>
        </div>
      )}
      {toast && <div className="wl-toast">{toast}</div>}
      <div className="gk-msg">用时 {formatDuration(playedMs())}・自动存档</div>
    </div>
  );
}

/** 出征・移动：武将（最多 3 人）と兵力を選ぶ */
function ArmySheet({ s, sheet, setSheet, idle, from, onGo }) {
  const max = s.cities[from].troops;
  const gids = sheet.gids || [];
  const troops = Math.min(max, sheet.troops == null ? Math.floor(max * 0.7) : sheet.troops);
  const toggle = (id) => {
    const has = gids.includes(id);
    const next = has ? gids.filter((x) => x !== id) : gids.length < MAX_ATTACKERS ? [...gids, id] : gids;
    setSheet({ ...sheet, gids: next });
  };
  const isAttack = sheet.type === "attack";
  const p = isAttack && gids.length ? battleOdds(s, from, sheet.to, gids, troops) : null;
  const [label, color] = p != null ? odds(p) : ["", ""];
  const target = s.cities[sheet.to];
  return (
    <Sheet title={`${isAttack ? "出征" : "移动"}：${cityName(from)} → ${cityName(sheet.to)}`} onClose={() => setSheet(null)}>
      {isAttack && (
        <div className="wl-small" style={{ marginBottom: 6 }}>
          守军 {target.troops}・城防 {target.def}・守将 {generalsIn(s, sheet.to).map((g) => g.name).join("、") || "无"}
        </div>
      )}
      <div className="wl-sub">选择武将（最多 {MAX_ATTACKERS} 位）</div>
      {idle.map((g) => (
        <label key={g.id} className={`wl-pick check${gids.includes(g.id) ? " on" : ""}`}>
          <input type="checkbox" checked={gids.includes(g.id)} onChange={() => toggle(g.id)} />
          <GenRow g={g} />
        </label>
      ))}
      <div className="wl-sub">
        兵力 {troops}／{max}
        {isAttack ? `（军粮 ${Math.ceil(troops / 20)}）` : ""}
      </div>
      <input type="range" min="0" max={max} step="100" value={troops} onChange={(e) => setSheet({ ...sheet, troops: Number(e.target.value) })} style={{ width: "100%" }} data-testid="wl-troops" />
      {p != null && (
        <div style={{ fontWeight: 800, color, margin: "6px 0" }} data-testid="wl-odds">
          {label}
        </div>
      )}
      <div className="gk-row">
        <button className="gk-btn" disabled={!gids.length || (isAttack && troops < 500)} onClick={() => onGo(gids, troops)} data-testid="wl-go">
          {isAttack ? "⚔ 出征！" : "出发"}
        </button>
        <button className="gk-btn ghost" onClick={() => setSheet({ ...sheet, to: null })}>
          换目标
        </button>
      </div>
    </Sheet>
  );
}

/** 勢力ごとの最初の武将の数（はじめの画面） */
const GENERALS_COUNT = Object.fromEntries(FACTIONS.map((f) => [f.id, GENERALS.filter((g) => g.faction === f.id).length]));

const CSS = `
  .wl-wrap { width: 100%; max-width: 520px; }
  .wl-h3 { font-size: 15px; margin: 14px 0 8px; color: ${COLOR}; }
  .wl-card { display: flex; align-items: center; gap: 10px; width: 100%; background: #fff; border: 2px solid #E5E7EB; border-radius: 12px; padding: 10px 12px; margin-bottom: 8px; font: inherit; color: inherit; cursor: pointer; box-sizing: border-box; }
  .wl-continue { justify-content: space-between; border-color: ${COLOR}; cursor: default; }
  .wl-faction.on { border-color: var(--f); box-shadow: 0 0 0 2px var(--f) inset; }
  .wl-flag { display: inline-flex; align-items: center; justify-content: center; min-width: 26px; height: 26px; border-radius: 6px; color: #fff; font-weight: 800; font-size: 14px; padding: 0 4px; }
  .wl-small { font-size: 12px; color: #6B7280; }
  .wl-date { font-weight: 800; font-size: 13px; color: ${COLOR}; white-space: nowrap; }
  .wl-res { width: 100%; max-width: 520px; display: flex; justify-content: space-between; gap: 6px; font-size: 13px; font-weight: 700; background: #fff; border: 1px solid #E5E7EB; border-radius: 10px; padding: 6px 10px; margin: 6px 0; box-sizing: border-box; flex-wrap: wrap; }
  .wl-res small { color: #15803D; margin-left: 2px; font-size: 10.5px; }
  .wl-hint { font-size: 12.5px; color: #B91C1C; font-weight: 800; margin-bottom: 4px; }
  .wl-map { display: block; border-radius: 10px; box-shadow: 0 2px 8px rgba(0,0,0,0.12); touch-action: manipulation; }
  .wl-panel { width: 100%; max-width: 520px; background: #fff; border: 1px solid #E5E7EB; border-radius: 12px; padding: 10px 12px; margin-top: 10px; box-sizing: border-box; }
  .wl-panel-head { display: flex; align-items: center; gap: 8px; }
  .wl-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; font-size: 12px; margin: 8px 0; }
  .wl-bar { display: block; height: 5px; background: #E5E7EB; border-radius: 3px; overflow: hidden; margin-top: 2px; }
  .wl-bar span { display: block; height: 100%; }
  .wl-sub { font-size: 12px; font-weight: 800; color: #4B5563; margin: 8px 0 4px; }
  .wl-gen { display: flex; align-items: center; gap: 8px; font-size: 13px; padding: 4px 0; border-top: 1px solid #F3F4F6; }
  .wl-gen.dim { opacity: 0.5; }
  .wl-gen-name { font-weight: 800; min-width: 64px; }
  .wl-gen-stats { flex: 1; font-size: 11.5px; color: #4B5563; font-variant-numeric: tabular-nums; }
  .wl-tag { font-size: 11px; color: #6B7280; white-space: nowrap; }
  .wl-mini { font: inherit; font-size: 12px; font-weight: 800; padding: 4px 10px; border-radius: 8px; border: 1.5px solid ${COLOR}; background: ${COLOR}; color: #fff; cursor: pointer; }
  .wl-mini.ghost { background: #fff; color: ${COLOR}; }
  .wl-mini:disabled { opacity: 0.4; }
  .wl-cmds { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 10px; }
  .wl-cmd { font: inherit; font-weight: 800; font-size: 13.5px; padding: 8px 4px; border-radius: 10px; border: 1.5px solid ${COLOR}; background: #fff; color: ${COLOR}; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 2px; }
  .wl-cmd small { font-size: 10px; font-weight: 600; color: #6B7280; }
  .wl-cmd.war { background: ${COLOR}; color: #fff; }
  .wl-cmd.war small { color: #FDE68A; }
  .wl-log { width: 100%; max-width: 520px; font-size: 12px; color: #374151; margin-top: 10px; background: #fff; border-radius: 10px; padding: 8px 10px; box-sizing: border-box; line-height: 1.7; }
  .wl-log summary { font-weight: 800; cursor: pointer; }
  .wl-log small { color: #9CA3AF; }
  .wl-sheet-bg { position: fixed; inset: 0; background: rgba(0,0,0,0.35); z-index: 40; display: flex; align-items: flex-end; justify-content: center; }
  .wl-sheet { width: 100%; max-width: 560px; max-height: 78vh; overflow-y: auto; background: #fff; border-radius: 16px 16px 0 0; padding: 12px 14px calc(env(safe-area-inset-bottom, 0px) + 16px); box-sizing: border-box; }
  .wl-sheet-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 15px; }
  .wl-pick { display: flex; align-items: center; gap: 8px; width: 100%; font: inherit; color: inherit; text-align: left; background: #FAFAF7; border: 1.5px solid #E5E7EB; border-radius: 10px; padding: 6px 10px; margin-bottom: 6px; cursor: pointer; box-sizing: border-box; }
  .wl-pick .wl-gen { border: none; flex: 1; }
  .wl-pick.check.on { border-color: ${COLOR}; background: #FBF1EE; }
  .wl-popup { width: calc(100% - 32px); max-width: 440px; margin: auto; background: #fff; border-radius: 14px; padding: 14px; max-height: 80vh; display: flex; flex-direction: column; }
  .wl-popup h3 { margin: 0 0 8px; color: ${COLOR}; }
  .wl-popup-body { overflow-y: auto; font-size: 13px; line-height: 1.8; margin-bottom: 10px; }
  .wl-toast { position: fixed; left: 50%; top: calc(env(safe-area-inset-top, 0px) + 56px); transform: translateX(-50%); background: #1F2937; color: #fff; padding: 8px 14px; border-radius: 999px; font-size: 13px; z-index: 60; max-width: 90%; text-align: center; }
`;
