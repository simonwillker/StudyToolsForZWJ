/* ============================================================
   休闲 → 乱世争霸のルール（v1.92.0〜）

   画面にも時計にも触らない純粋な関数だけ（`npm run test:leisure` で確かめる）。乱数 rand は渡せる。
   世界のデータは warlordsData.js（すべて架空）。

   1 ターン＝1 か月。
   - 金・粮は勢力ごと（国庫）。毎月はじめに 金 ＋ 商业の合計×1.2、粮 ＋ 农业の合計×2.5、粮 − 兵力の合計÷100。
     粮が足りないと各城の兵が 1 割逃げる
   - 武将は 1 か月に 1 回だけ命令を実行できる（done）。命令：
     开发农业・开发商业・修筑城防（金 50）、征兵（金 100）、搜索（在野の武将・金を探す）、
     登用（在野・俘虏を味方に）、移动（となりの自分の城へ武将と兵）、出征（となりの他勢力・空城を攻める）
   - 戦い：兵力・統率・武力・城防で数回ぶつかり合う。武力の差が大きいと最初に单挑で敵の兵が減る。
     守る側の兵が 0 になれば城を取り、守っていた武将は となりの自分の城へ逃げるか俘虏になる
   - 電脳の勢力も毎月、出征・征兵・开发・兵の移動を行う（はじめの PEACE_MONTHS か月はプレイヤーの城を攻めない）
   - 全部の城を取れば勝ち（统一天下）、城が 0 になれば負け
   武将の status：active（仕えている）・hidden（在野・まだ見つかっていない）・free（在野・見つかった）・captive（俘虏）
   ============================================================ */

import { CITIES, ROADS, FACTIONS, GENERALS } from "./warlordsData";

export const DEV_COST = 50;
export const DRAFT_COST = 100;
export const STAT_MAX = 100;
export const MAX_TROOPS = 30000;
export const MAX_ATTACKERS = 3;
export const LOG_MAX = 40;
/** はじめの何か月は、電脳がプレイヤーの城を攻めない（準備の時間） */
export const PEACE_MONTHS = 6;

const NEIGHBORS = {};
CITIES.forEach((c) => (NEIGHBORS[c.id] = []));
ROADS.forEach(([a, b]) => {
  NEIGHBORS[a].push(b);
  NEIGHBORS[b].push(a);
});

export function neighbors(cityId) {
  return NEIGHBORS[cityId] || [];
}

export function isAdjacent(a, b) {
  return neighbors(a).includes(b);
}

const clone = (s) => JSON.parse(JSON.stringify(s));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const between = (rand, lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));

export function newGame(playerFaction, rand = Math.random) {
  if (!FACTIONS.some((f) => f.id === playerFaction)) throw new Error(`unknown faction ${playerFaction}`);
  const cities = {};
  CITIES.forEach((c) => {
    const owner = (FACTIONS.find((f) => f.cities.includes(c.id)) || {}).id || null;
    cities[c.id] = { id: c.id, owner, troops: c.troops, agri: c.agri, comm: c.comm, def: c.def };
  });
  const factions = {};
  FACTIONS.forEach((f) => {
    factions[f.id] = { id: f.id, gold: 600, food: 3000, alive: true };
  });
  const generals = {};
  GENERALS.forEach((g) => {
    generals[g.id] = { id: g.id, faction: g.faction, city: g.city, status: g.faction ? "active" : "hidden", done: false };
  });
  const s = { version: 1, player: playerFaction, year: 1, month: 1, turns: 0, cities, factions, generals, log: [], over: null, seed: Math.floor(rand() * 1e9) };
  return addLog(s, `乱世争霸开始。你是「${factionName(playerFaction)}」的君主${genName(FACTIONS.find((f) => f.id === playerFaction).lord)}，目标是统一天下！`);
}

/* ---------- 参照 ---------- */

export const cityName = (id) => (CITIES.find((c) => c.id === id) || {}).name || id;
export const genName = (id) => (GENERALS.find((g) => g.id === id) || {}).name || id;
export const factionName = (id) => (FACTIONS.find((f) => f.id === id) || {}).name || "空城";
export const factionInfo = (id) => FACTIONS.find((f) => f.id === id) || null;
export const genInfo = (id) => GENERALS.find((g) => g.id === id);
export const isLord = (gid) => FACTIONS.some((f) => f.lord === gid);

/** その城にいる武将（status で絞る） */
export function generalsIn(s, cityId, status = "active") {
  return Object.values(s.generals)
    .filter((g) => g.city === cityId && g.status === status)
    .map((g) => ({ ...genInfo(g.id), ...g }));
}

export function citiesOf(s, factionId) {
  return Object.values(s.cities).filter((c) => c.owner === factionId);
}

export function totalTroops(s, factionId) {
  return citiesOf(s, factionId).reduce((n, c) => n + c.troops, 0);
}

export function monthlyIncome(s, factionId) {
  const cs = citiesOf(s, factionId);
  const gold = Math.round(cs.reduce((n, c) => n + c.comm, 0) * 1.2);
  const food = Math.round(cs.reduce((n, c) => n + c.agri, 0) * 2.5);
  const eat = Math.ceil(totalTroops(s, factionId) / 100);
  return { gold, food, eat };
}

function addLog(s, text) {
  s.log = [{ t: `${s.year}年${s.month}月`, text }, ...s.log].slice(0, LOG_MAX);
  return s;
}

/** 命令できる武将か（自分の勢力・その城・まだ動いていない） */
function readyGeneral(s, gid, factionId) {
  const g = s.generals[gid];
  return !!g && g.status === "active" && g.faction === factionId && !g.done && s.cities[g.city] && s.cities[g.city].owner === factionId;
}

const fail = (s, message) => ({ ok: false, state: s, message });
const done = (s, message, extra = {}) => ({ ok: true, state: s, message, ...extra });

/* ---------- 内政 ---------- */

const DEV = {
  agri: { label: "农业", stat: "pol" },
  comm: { label: "商业", stat: "pol" },
  def: { label: "城防", stat: "lead" },
};

/** 开发（农业・商业・城防）。金 50 */
export function develop(state, gid, kind, rand = Math.random, factionId = state.player) {
  if (!DEV[kind]) return fail(state, "不明的命令");
  if (!readyGeneral(state, gid, factionId)) return fail(state, "这位武将本月不能行动");
  const f = state.factions[factionId];
  if (f.gold < DEV_COST) return fail(state, `金不够（需要 ${DEV_COST}）`);
  const s = clone(state);
  const g = s.generals[gid];
  const c = s.cities[g.city];
  if (c[kind] >= STAT_MAX) return fail(state, `${DEV[kind].label}已经到上限了`);
  const gain = 2 + Math.floor(genInfo(gid)[DEV[kind].stat] / 20) + between(rand, 0, 2);
  c[kind] = clamp(c[kind] + gain, 0, STAT_MAX);
  s.factions[factionId].gold -= DEV_COST;
  g.done = true;
  const msg = `${genName(gid)}在${cityName(c.id)}开发${DEV[kind].label}，${DEV[kind].label} +${gain}`;
  if (factionId === s.player) addLog(s, msg);
  return done(s, msg);
}

/** 征兵。金 100、兵 ＋ 300 ＋ 统率×8 */
export function draft(state, gid, factionId = state.player) {
  if (!readyGeneral(state, gid, factionId)) return fail(state, "这位武将本月不能行动");
  if (state.factions[factionId].gold < DRAFT_COST) return fail(state, `金不够（需要 ${DRAFT_COST}）`);
  const s = clone(state);
  const g = s.generals[gid];
  const c = s.cities[g.city];
  if (c.troops >= MAX_TROOPS) return fail(state, "兵力已经到上限了");
  const add = Math.min(MAX_TROOPS - c.troops, 300 + genInfo(gid).lead * 8);
  c.troops += add;
  s.factions[factionId].gold -= DRAFT_COST;
  g.done = true;
  const msg = `${genName(gid)}在${cityName(c.id)}征兵，兵力 +${add}`;
  if (factionId === s.player) addLog(s, msg);
  return done(s, msg);
}

/** 搜索：隠れている在野の武将が見つかることがある（智力が高いほど）。いなければ金 */
export function search(state, gid, rand = Math.random, factionId = state.player) {
  if (!readyGeneral(state, gid, factionId)) return fail(state, "这位武将本月不能行动");
  const s = clone(state);
  const g = s.generals[gid];
  g.done = true;
  const hidden = Object.values(s.generals).filter((x) => x.city === g.city && x.status === "hidden");
  let msg;
  if (hidden.length && rand() < 0.35 + genInfo(gid).int / 200) {
    const found = hidden[Math.floor(rand() * hidden.length)];
    found.status = "free";
    msg = `${genName(gid)}在${cityName(g.city)}发现了在野的人才「${genName(found.id)}」！可以登用。`;
  } else {
    const gold = between(rand, 20, 40) + Math.floor(genInfo(gid).int / 4);
    s.factions[factionId].gold += gold;
    msg = `${genName(gid)}在${cityName(g.city)}搜索，没有找到人才，得到金 ${gold}`;
  }
  if (factionId === s.player) addLog(s, msg);
  return done(s, msg);
}

/** 登用の成功しやすさ（0〜1）。君主は応じない */
export function employChance(gid, targetId, targetStatus) {
  if (isLord(targetId)) return 0;
  const pol = genInfo(gid).pol;
  return targetStatus === "free" ? clamp(0.45 + pol / 200, 0, 0.95) : clamp(0.25 + pol / 250, 0, 0.8);
}

/** 登用：同じ城の在野（free）か俘虏を味方にする */
export function employ(state, gid, targetId, rand = Math.random, factionId = state.player) {
  if (!readyGeneral(state, gid, factionId)) return fail(state, "这位武将本月不能行动");
  const t = state.generals[targetId];
  const g = state.generals[gid];
  if (!t || t.city !== g.city || (t.status !== "free" && t.status !== "captive")) return fail(state, "这里没有可以登用的人");
  const s = clone(state);
  s.generals[gid].done = true;
  const ok = rand() < employChance(gid, targetId, t.status);
  let msg;
  if (ok) {
    Object.assign(s.generals[targetId], { status: "active", faction: factionId, done: true });
    msg = `${genName(targetId)}答应出仕，成为我军武将！`;
  } else {
    msg = isLord(targetId) ? `${genName(targetId)}身为一方君主，拒绝出仕。` : `${genName(targetId)}拒绝了${genName(gid)}的邀请。`;
  }
  if (factionId === s.player) addLog(s, msg);
  return done(s, msg, { success: ok });
}

/** 俘虏を放す（在野にもどる） */
export function release(state, targetId, factionId = state.player) {
  const t = state.generals[targetId];
  if (!t || t.status !== "captive" || !state.cities[t.city] || state.cities[t.city].owner !== factionId) return fail(state, "不能释放");
  const s = clone(state);
  Object.assign(s.generals[targetId], { status: "free", faction: null });
  const msg = `释放了俘虏${genName(targetId)}。`;
  if (factionId === s.player) addLog(s, msg);
  return done(s, msg);
}

/* ---------- 軍事 ---------- */

function checkGroup(state, from, gids, factionId) {
  if (!gids.length) return "至少要选一位武将";
  if (gids.length > MAX_ATTACKERS) return `最多 ${MAX_ATTACKERS} 位武将`;
  for (const id of gids) {
    if (!readyGeneral(state, id, factionId) || state.generals[id].city !== from) return `${genName(id)}不能行动`;
  }
  return null;
}

/** 移动：となりの自分の城へ、武将（1〜3 人）と兵を送る */
export function moveTroops(state, from, to, gids, troops, factionId = state.player) {
  const cf = state.cities[from];
  const ct = state.cities[to];
  if (!cf || !ct || cf.owner !== factionId || ct.owner !== factionId || !isAdjacent(from, to)) return fail(state, "只能移动到相邻的我方城池");
  const err = checkGroup(state, from, gids, factionId);
  if (err) return fail(state, err);
  const n = clamp(Math.floor(troops), 0, cf.troops);
  const s = clone(state);
  s.cities[from].troops -= n;
  s.cities[to].troops = Math.min(MAX_TROOPS, s.cities[to].troops + n);
  gids.forEach((id) => Object.assign(s.generals[id], { city: to, done: true }));
  const msg = `${gids.map(genName).join("、")}带兵 ${n} 从${cityName(from)}移动到${cityName(to)}`;
  if (factionId === s.player) addLog(s, msg);
  return done(s, msg);
}

/** 部隊の強さ（统率の平均と武力の最大） */
export function teamPower(gens) {
  if (!gens.length) return 30;
  const lead = gens.reduce((n, g) => n + g.lead, 0) / gens.length;
  const war = Math.max(...gens.map((g) => g.war));
  return lead * 0.6 + war * 0.4;
}

/** 攻める前の見こみ（画面の目安・電脳の判断） */
export function battleOdds(state, from, to, gids, troops) {
  const att = gids.map(genInfo);
  const def = generalsIn(state, to);
  const a = troops * (1 + teamPower(att) / 100);
  const d = state.cities[to].troops * (1 + teamPower(def) / 100) * (1 + state.cities[to].def / 150);
  return a / Math.max(1, a + d);
}

/** 出征：となりの他勢力・空城を攻める。戦いの結果 report（文の一覧）を返す */
export function attack(state, from, to, gids, troops, rand = Math.random, factionId = state.player) {
  const cf = state.cities[from];
  const ct = state.cities[to];
  if (!cf || !ct || cf.owner !== factionId || ct.owner === factionId || !isAdjacent(from, to)) return fail(state, "只能攻打相邻的敌城或空城");
  const err = checkGroup(state, from, gids, factionId);
  if (err) return fail(state, err);
  let A = clamp(Math.floor(troops), 0, cf.troops);
  if (A < 500) return fail(state, "出征至少需要 500 兵");
  const needFood = Math.ceil(A / 20);
  if (state.factions[factionId].food < needFood) return fail(state, `军粮不够（需要 ${needFood}）`);

  const s = clone(state);
  const defender = ct.owner;
  s.cities[from].troops -= A;
  s.factions[factionId].food -= needFood;
  gids.forEach((id) => (s.generals[id].done = true));
  const att = gids.map(genInfo);
  const def = generalsIn(s, to);
  let D = s.cities[to].troops;
  const report = [`${factionName(factionId)}军 ${att.map((g) => g.name).join("、")} 率兵 ${A} 攻打${defender ? factionName(defender) : ""}${cityName(to)}（守军 ${D}）`];

  // 单挑：いちばん強い武将どうしの武力の差が大きいと、最初に敵の兵が減る
  const topA = att.slice().sort((x, y) => y.war - x.war)[0];
  const topD = def.slice().sort((x, y) => y.war - x.war)[0];
  if (topD && Math.abs(topA.war - topD.war) >= 12) {
    if (topA.war > topD.war) {
      const cut = Math.floor(D * 0.12);
      D -= cut;
      report.push(`⚔ ${topA.name}在阵前单挑中击败了${topD.name}！守军士气大跌（-${cut}）`);
    } else {
      const cut = Math.floor(A * 0.12);
      A -= cut;
      report.push(`⚔ ${topD.name}在阵前单挑中击败了${topA.name}！我军士气受挫（-${cut}）`);
    }
  }

  const pa = teamPower(att);
  const pd = teamPower(def) * (1 + s.cities[to].def / 150);
  for (let round = 1; round <= 8 && A > 0 && D > 0; round += 1) {
    const r1 = 0.85 + rand() * 0.3;
    const r2 = 0.85 + rand() * 0.3;
    const toD = Math.floor(A * (0.05 + pa / 1500) * r1);
    const toA = Math.floor(D * (0.05 + pd / 1500) * r2);
    D = Math.max(0, D - toD);
    A = Math.max(0, A - toA);
    report.push(`第 ${round} 回合：守军 -${toD}（剩 ${D}），攻军 -${toA}（剩 ${A}）`);
  }

  let won = false;
  if (D <= 0 && A > 0) {
    won = true;
    takeCity(s, to, factionId, gids, A, rand, report);
  } else {
    s.cities[to].troops = D;
    s.cities[from].troops = Math.min(MAX_TROOPS, s.cities[from].troops + A);
    report.push(A > 0 ? `攻城未果，${att[0].name}带着剩下的 ${A} 兵退回${cityName(from)}。` : `攻军全军覆没，武将们逃回${cityName(from)}。`);
  }
  // 勢力が滅びたか
  if (defender) checkFaction(s, defender, report);
  checkOver(s);
  if (factionId === s.player || defender === s.player) {
    addLog(s, won ? `${factionName(factionId)}军攻占了${cityName(to)}！` : `${factionName(factionId)}军攻打${cityName(to)}失败。`);
  }
  return done(s, report[report.length - 1], { won, report });
}

function takeCity(s, to, factionId, gids, troops, rand, report) {
  const prev = s.cities[to].owner;
  s.cities[to].owner = factionId;
  s.cities[to].troops = troops;
  s.cities[to].def = Math.max(10, s.cities[to].def - 10);
  gids.forEach((id) => (s.generals[id].city = to));
  report.push(`🏯 攻占了${cityName(to)}！`);
  Object.values(s.generals).forEach((g) => {
    if (g.city !== to) return;
    if (g.status === "active" && g.faction === prev) {
      const escape = neighbors(to).filter((c) => s.cities[c].owner === prev);
      if (escape.length && rand() < 0.5) {
        g.city = escape[Math.floor(rand() * escape.length)];
        report.push(`${genName(g.id)}逃往${cityName(g.city)}。`);
      } else {
        Object.assign(g, { status: "captive", done: true });
        report.push(`俘虏了${genName(g.id)}！`);
      }
    } else if (g.status === "captive") {
      // 前の持ち主の俘虏：味方なら救い出し、ほかは在野に
      if (g.faction === factionId) {
        g.status = "active";
        report.push(`救出了被俘的${genName(g.id)}！`);
      } else {
        Object.assign(g, { status: "free", faction: null });
      }
    }
  });
}

/** 城がなくなった勢力は滅ぶ：残った武将は在野に */
function checkFaction(s, factionId, report) {
  if (citiesOf(s, factionId).length) return;
  if (!s.factions[factionId].alive) return;
  s.factions[factionId].alive = false;
  Object.values(s.generals).forEach((g) => {
    if (g.faction === factionId && g.status === "active") Object.assign(g, { status: "free", faction: null });
  });
  report.push(`「${factionName(factionId)}」势力灭亡了。`);
  addLog(s, `「${factionName(factionId)}」势力灭亡了。`);
}

function checkOver(s) {
  const mine = citiesOf(s, s.player).length;
  if (!mine) s.over = "lose";
  else if (mine === Object.keys(s.cities).length) s.over = "win";
}

/* ---------- 電脳 ---------- */

/** 電脳の 1 か月の行動（テストではプレイヤーの代わりにも使う） */
export function aiFaction(s, fid, rand) {
  let st = s;
  const order = citiesOf(st, fid).map((c) => c.id);
  for (const cid of order) {
    if (st.over || st.cities[cid].owner !== fid) continue;
    const idle = () => generalsIn(st, cid).filter((g) => g.faction === fid && !g.done).sort((a, b) => b.lead + b.war - (a.lead + a.war));
    // 1) 出征：勝てそうなとなりの城
    const team = idle().slice(0, MAX_ATTACKERS);
    const c = st.cities[cid];
    if (team.length && c.troops >= 3000) {
      const send = Math.floor(c.troops * 0.75);
      const targets = neighbors(cid)
        .filter((t) => st.cities[t].owner !== fid && !(st.cities[t].owner === st.player && st.turns < PEACE_MONTHS))
        .map((t) => ({ t, odds: battleOdds(st, cid, t, team.map((g) => g.id), send) }))
        .sort((a, b) => b.odds - a.odds);
      if (targets.length && targets[0].odds > 0.62 && rand() < 0.8) {
        const r = attack(st, cid, targets[0].t, team.map((g) => g.id), send, rand, fid);
        if (r.ok) {
          st = r.state;
          continue;
        }
      }
    }
    // 2) 後ろの城の兵を前線へ
    const front = (id) => neighbors(id).some((n) => st.cities[n].owner !== fid);
    if (!front(cid) && st.cities[cid].troops > 2500) {
      const dest = neighbors(cid).find((n) => st.cities[n].owner === fid && front(n)) || neighbors(cid).find((n) => st.cities[n].owner === fid);
      const g = idle()[0];
      if (dest && g) {
        const r = moveTroops(st, cid, dest, [g.id], Math.floor(st.cities[cid].troops * 0.7), fid);
        if (r.ok) st = r.state;
      }
    }
    // 3) 残りの武将：俘虏の登用・征兵・开发
    for (const g of idle()) {
      const cap = generalsIn(st, cid, "captive")[0];
      let r = null;
      if (cap && !isLord(cap.id) && rand() < 0.5) r = employ(st, g.id, cap.id, rand, fid);
      else if (
        st.cities[cid].troops < MAX_TROOPS &&
        ((st.cities[cid].troops < (front(cid) ? 6000 : 2500) && st.factions[fid].gold >= DRAFT_COST + 50) || (front(cid) && st.factions[fid].gold > 800))
      )
        r = draft(st, g.id, fid);
      else if (st.factions[fid].gold >= DEV_COST + 50) {
        const cc = st.cities[cid];
        const kind = ["agri", "comm", "def"].filter((k) => cc[k] < STAT_MAX).sort((a, b) => cc[a] - cc[b])[0];
        if (kind) r = develop(st, g.id, kind, rand, fid);
      } else if (rand() < 0.3) r = search(st, g.id, rand, fid);
      if (r && r.ok) st = r.state;
    }
  }
  return st;
}

/* ---------- 月の終わり ---------- */

/** 「结束本月」：電脳が動き、月が進み、収入と兵糧を計算する */
export function endTurn(state, rand = Math.random) {
  if (state.over) return state;
  let s = clone(state);
  FACTIONS.map((f) => f.id)
    .filter((id) => id !== s.player && s.factions[id].alive)
    .forEach((id) => {
      if (!s.over) s = aiFaction(s, id, rand);
    });
  if (s.over) return s;
  s = clone(s);
  s.month += 1;
  if (s.month > 12) {
    s.month = 1;
    s.year += 1;
  }
  s.turns += 1;
  Object.values(s.generals).forEach((g) => (g.done = false));
  Object.keys(s.factions).forEach((fid) => {
    const f = s.factions[fid];
    if (!f.alive) return;
    const inc = monthlyIncome(s, fid);
    f.gold += inc.gold;
    f.food += inc.food - inc.eat;
    if (f.food < 0) {
      f.food = 0;
      citiesOf(s, fid).forEach((c) => (c.troops = Math.floor(c.troops * 0.9)));
      if (fid === s.player) addLog(s, "军粮不足，各城有一成士兵逃走了！");
    }
  });
  const inc = monthlyIncome(s, s.player);
  addLog(s, `新的一个月：金 +${inc.gold}，粮 +${inc.food}，军粮消耗 ${inc.eat}`);
  checkOver(s);
  return s;
}

/** 記録に残す 1 局の結果（moves＝かかった月数） */
export function gameResult(s, ms, at = Date.now()) {
  return { score: citiesOf(s, s.player).length, win: s.over === "win", moves: s.turns, ms: Math.round(ms), at };
}

/** 保存データを確かめる（形が違えば null） */
export function validSave(s) {
  if (!s || s.version !== 1 || !s.cities || !s.generals || !s.factions || !FACTIONS.some((f) => f.id === s.player)) return null;
  if (Object.keys(s.cities).length !== CITIES.length) return null;
  return s;
}
