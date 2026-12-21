/* ============================================================
   スケジュール管理の「🎲 ランダム（くじ引き）」（v1.94.0〜）

   学習項目の分類で「🎲 ランダム」を選ぶと、くじ引きの画面（ScheduleLottery.jsx）が開き、
   候補の中から 1 つを選んで、その分類と項目名でスケジュールの項目にする。

   - 候補：{ subject: 分類 id（schedule.js の SUBJECTS）, title: 項目名 }
     はじめは算数／国語 漢字テスト／社会／理科／英語 聴力／英語 文法・穴埋め／英語 文章読む／英語 作文
   - 候補の編集は勉強者ごとに scheduleLotterySettingsV1
     （schedule… で始まるので GitHub 同期の対象。…SettingsV1 なので同期はキーまるごと新しいほう）
     { version: 1, items: [候補…], updatedAt }
   - 効果音の ON／OFF は端末ごと（studyToolsLotterySoundV1、同期しない）
   - 抽選と演出の段取りはこのファイルの関数（node のテスト npm run test:schedule で確かめる）
   ============================================================ */

import { learnerKey } from "./learner.js";
import { SUBJECTS, subjectOf } from "./schedule.js";

export const LOTTERY_KEY = "scheduleLotterySettingsV1";
export const SOUND_KEY = "studyToolsLotterySoundV1";

/** 分類の選択に出す「ランダム」の値（項目には保存しない） */
export const RANDOM_SUBJECT = "random";
export const RANDOM_LABEL = "🎲 ランダム（くじ引き）";

export const MAX_CANDIDATES = 12;
export const MIN_CANDIDATES = 2;
export const MAX_TITLE = 30;

export const DEFAULT_CANDIDATES = [
  { subject: "math", title: "算数" },
  { subject: "japanese", title: "漢字テスト" },
  { subject: "social", title: "社会" },
  { subject: "science", title: "理科" },
  { subject: "english", title: "聴力" },
  { subject: "english", title: "文法・穴埋め" },
  { subject: "english", title: "文章読む" },
  { subject: "english", title: "作文" },
];

/** 候補の表示名：分類名と項目名が同じなら 1 つだけ（「算数」）、ちがえば「国語 漢字テスト」 */
export function candidateLabel(c) {
  const s = subjectOf(c && c.subject);
  const title = String((c && c.title) || "").trim();
  if (!s.id) return title;
  return !title || title === s.label ? s.label : `${s.label} ${title}`;
}

/** 候補 1 つを直す。使えなければ null */
export function normalizeCandidate(raw) {
  if (!raw || typeof raw !== "object") return null;
  const subject = subjectOf(raw.subject).id;
  let title = typeof raw.title === "string" ? raw.title.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE) : "";
  if (!title) title = subject ? subjectOf(subject).label : "";
  if (!title) return null;
  return { subject, title };
}

/** 候補の一覧を直す（同じものは 1 つ、多すぎたら切る）。使える候補が 2 つ未満なら null */
export function normalizeCandidates(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  const out = [];
  list.forEach((raw) => {
    const c = normalizeCandidate(raw);
    if (!c) return;
    const k = `${c.subject}|${c.title}`;
    if (seen.has(k) || out.length >= MAX_CANDIDATES) return;
    seen.add(k);
    out.push(c);
  });
  return out.length >= MIN_CANDIDATES ? out : null;
}

export function defaultSettings() {
  return { version: 1, items: DEFAULT_CANDIDATES.map((c) => ({ ...c })), updatedAt: null };
}

/** 壊れた設定・知らない値は直して読む（候補が足りなければはじめの 8 つ） */
export function normalizeLotterySettings(raw) {
  if (!raw || typeof raw !== "object") return defaultSettings();
  const items = normalizeCandidates(raw.items);
  if (!items) return defaultSettings();
  return { version: 1, items, updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : null };
}

export function loadLotterySettings(learner) {
  try {
    const raw = window.localStorage.getItem(learnerKey(LOTTERY_KEY, learner));
    return normalizeLotterySettings(raw ? JSON.parse(raw) : null);
  } catch (e) {
    return defaultSettings();
  }
}

/** 候補を保存する。保存できたら新しい設定、候補が足りない・保存できなければ null */
export function saveLotterySettings(items, learner, now = new Date()) {
  const list = normalizeCandidates(items);
  if (!list) return null;
  const settings = { version: 1, items: list, updatedAt: now.toISOString() };
  try {
    window.localStorage.setItem(learnerKey(LOTTERY_KEY, learner), JSON.stringify(settings));
    return settings;
  } catch (e) {
    return null;
  }
}

/** はじめの 8 つにもどす（保存したものを消す） */
export function resetLotterySettings(learner) {
  try {
    window.localStorage.removeItem(learnerKey(LOTTERY_KEY, learner));
  } catch (e) {
    // 消せなくても画面ははじめの候補を出す
  }
  return defaultSettings();
}

/** 効果音（端末ごと。はじめは ON） */
export function loadSoundOn() {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== "0";
  } catch (e) {
    return true;
  }
}

export function saveSoundOn(on) {
  try {
    window.localStorage.setItem(SOUND_KEY, on ? "1" : "0");
  } catch (e) {
    // 覚えられなくても今は切りかわる
  }
}

/* ---------- 抽選 ---------- */

/** 0〜n-1 のどれか（rng は 0 以上 1 未満を返す関数。テストでは決まった値を渡す） */
export function drawIndex(n, rng = Math.random) {
  if (!(n > 0)) return -1;
  const r = Number(rng());
  const i = Math.floor((Number.isFinite(r) ? r : 0) * n);
  return Math.min(n - 1, Math.max(0, i));
}

/** 候補から 1 つ引く。{ index, candidate }（候補が無ければ null） */
export function drawCandidate(items, rng = Math.random) {
  const list = items || [];
  const index = drawIndex(list.length, rng);
  return index < 0 ? null : { index, candidate: list[index] };
}

/* ---------- 演出（ルーレットの光が回って止まる） ---------- */

export const SPIN_MIN_MS = 2000;
export const SPIN_MAX_MS = 4000;

/**
 * 光が候補を順に回って target で止まるまでの段取り [{ index, delay }]。
 * delay はその 1 コマを見せる時間（ms）。はじめは速く、だんだんゆっくり（ease-out）。
 * from（今光っている所）の次から回り、少なくとも loops 周してから target で止まる。
 * 合計の時間は total（2〜4 秒におさめる）。
 */
export function spinPlan(n, target, { from = -1, loops = 3, total = 3000 } = {}) {
  if (!(n > 0) || target < 0 || target >= n) return [];
  const ms = Math.min(SPIN_MAX_MS, Math.max(SPIN_MIN_MS, Number(total) || 3000));
  const start = ((from % n) + n) % n;
  const dist = (target - start + n) % n || n; // 1〜n コマ（同じ所でも 1 周する）
  const steps = Math.max(1, Math.floor(loops)) * n + dist;
  // コマ k（0 始まり）の重み：ゆっくりになっていく（1 → 約 7 倍）
  const weights = Array.from({ length: steps }, (_, k) => 1 + 6 * Math.pow(k / Math.max(1, steps - 1), 2.2));
  const sum = weights.reduce((a, b) => a + b, 0);
  const delays = weights.map((w) => Math.round((w / sum) * ms));
  // 丸めのずれは最後のコマで合わせる
  delays[steps - 1] += ms - delays.reduce((a, b) => a + b, 0);
  return delays.map((delay, k) => ({ index: (start + 1 + k) % n, delay }));
}

/** 決まった候補 → スケジュールの項目に入れる値（くじで決めた印つき） */
export function itemFieldsFromCandidate(c, memo = "") {
  const x = normalizeCandidate(c);
  if (!x) return null;
  return { title: x.title, subject: x.subject, memo: String(memo || ""), random: true };
}

/** 編集画面の分類の選択肢（「分類なし」は除く。くじの候補は分類つき） */
export function candidateSubjects() {
  return SUBJECTS.filter((s) => s.id);
}
