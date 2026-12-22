/* ============================================================
   勉強履歴：毎日、何をどれだけ勉強したかの概要

   各アプリが1問答えるたびに recordStudy() を呼ぶ。日付ごと・
   「アプリ＋内容」ごとに、解いた数・正解数・最初と最後の時刻を
   まとめて残す。まちがえた問題は、問題・自分の答え・正しい答えも残す（v1.64.0〜、1回 100 問まで）。勉強者ごとに別に保存する。
   ============================================================ */

import { learnerKey } from "./learner";
import { LEVEL_META } from "./eikenLevels";
import { CRITERIA as WRITING_CRITERIA } from "./eikenWriting.js";
import { STEPS as INTERVIEW_STEPS, STEP_LABEL as INTERVIEW_STEP_LABEL } from "./eikenInterview.js";

/** 英検マスターのモード名。EikenApp.jsx の MODES と同じ表記 */
export const EIKEN_MODE_LABELS = {
  vocab: "単語・熟語",
  vocabTest: "単語テスト",
  phrases: "常用短句",
  grammar: "文法・穴うめ",
  reading: "長文読解",
  listening: "リスニング",
  dialogue: "会話文",
  pronunciation: "発音練習",
  test: "模擬テスト",
  writing: "ライティング",
  interview: "面接練習",
};

/**
 * 勉強履歴に出すアプリ名（v1.79.0〜）。保存してある名前はそのまま（同期・ZY への写し・回の続きが変わらないように）、
 * 画面に出すときだけ Claude 認定の回（"CCAO-F 対策" など）を「Claude勉強（CCAO-F）」と出す。
 */
export function displayAppName(app) {
  const m = /^(CCAO-F|CCAR-F|CCDV-F|CCAR-P) 対策$/.exec(app || "");
  return m ? `Claude勉強（${m[1]}）` : app;
}

const STORAGE_KEY = "studyLogV1";
/** これより古い日の記録は捨てる */
const MAX_DAYS = 365;

function localDateKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function emptyStore() {
  return { days: {}, updatedAt: null };
}

/** learner を省くと今選ばれている人の履歴 */
export function loadStudyLog(learner) {
  try {
    const raw = window.localStorage.getItem(learnerKey(STORAGE_KEY, learner));
    if (!raw) return emptyStore();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.days) return emptyStore();
    return parsed;
  } catch (e) {
    return emptyStore();
  }
}

/** 次に答えた問題から新しい回（テスト1回ぶん）として記録する。各アプリが出題を始めるときに呼ぶ */
let forceNewSession = true;
/**
 * この端末でいま続けている回（v1.94.0〜）。以前は「その日の最後の回」に足していたが、同期でほかの端末の回が
 * 後ろに並ぶと、その回に答えを足してしまい（同期の合わせ方で片方の答えが消える）、自分の回が 2 つに分かれた。
 * 回の始めの時刻・アプリ・内容・勉強者で、自分が始めた回を探して続ける。
 */
let currentRef = null;
export function newStudySession() {
  forceNewSession = true;
  currentRef = null;
}

/** 呼び忘れても回が分かれるように、内容が変わったときと、これだけ間があいたときも新しい回にする */
const SESSION_GAP_MS = 30 * 60 * 1000;
/** 1回ぶんの ⭕❌ を何問まで残すか（「すべて」で500問解くような場合に備えて） */
const MAX_MARKS = 200;
/** 1回ぶんで、まちがえた問題（問題・自分の答え・正しい答え）を何問まで残すか（v1.64.0〜） */
export const MAX_MISSES = 100;
const MAX_TEXT = 120;

function clip(v) {
  if (v == null) return "";
  const t = String(v).replace(/\s+/g, " ").trim();
  return t.length > MAX_TEXT ? `${t.slice(0, MAX_TEXT - 1)}…` : t;
}

/** まちがえた問題の記録 { n（その回の何問目）, q（問題）, a（自分の答え）, c（正しい答え） }。中身がなければ null */
export function makeMiss(n, detail) {
  if (!detail || typeof detail !== "object") return null;
  const m = { n, q: clip(detail.q), a: clip(detail.a), c: clip(detail.c) };
  return m.q || m.a || m.c ? m : null;
}

/**
 * 1問ぶんを記録する。日ごとに「回」（sessions）として残し、
 * 各回に内容・始めと終わりの時刻・⭕❌の並びを持つ。
 * @param {string} app   アプリ名（例：「英検マスター」）
 * @param {string} label 内容（例：「3級 単語・熟語」）
 * @param {{q?:string,a?:string,c?:string}} [detail] まちがえたときに残す、問題・自分の答え・正しい答え
 */
export function recordStudy(app, label, isCorrect, detail) {
  const store = loadStudyLog();
  const now = new Date();
  const date = localDateKey(now);
  const at = now.toISOString();
  const day = store.days[date] || (store.days[date] = {});
  if (!Array.isArray(day.sessions)) day.sessions = [];

  const who = learnerKey(STORAGE_KEY);
  let cur =
    !forceNewSession && currentRef && currentRef.key === who && currentRef.date === date
      ? day.sessions.find((x) => x.startAt === currentRef.startAt && x.app === currentRef.app && x.label === currentRef.label && !x.id)
      : null;
  const continues = cur && cur.app === app && cur.label === label && now - new Date(cur.endAt) < SESSION_GAP_MS;
  if (!continues) {
    cur = { app, label, startAt: at, endAt: at, attempted: 0, correct: 0, marks: "" };
    day.sessions.push(cur);
  }
  forceNewSession = false;
  currentRef = { key: who, date, startAt: cur.startAt, app, label };
  cur.attempted += 1;
  if (isCorrect) cur.correct += 1;
  cur.endAt = at;
  if (cur.marks.length < MAX_MARKS) cur.marks += isCorrect ? "o" : "x";
  if (!isCorrect) {
    const miss = makeMiss(cur.attempted, detail);
    if (miss) {
      if (!Array.isArray(cur.misses)) cur.misses = [];
      if (cur.misses.length < MAX_MISSES) cur.misses.push(miss);
    }
  }
  return saveStore(store, at);
}

function saveStore(store, at) {
  const dates = Object.keys(store.days).sort();
  dates.slice(0, Math.max(0, dates.length - MAX_DAYS)).forEach((d) => delete store.days[d]);
  store.updatedAt = at;
  try {
    window.localStorage.setItem(learnerKey(STORAGE_KEY), JSON.stringify(store));
    return true;
  } catch (e2) {
    // 保存できなくても学習そのものは続けられる（容量がいっぱいなどは storageGuard が画面に知らせる）
    return false;
  }
}

/**
 * テスト 1 回ぶんをまとめて記録する（v1.94.0〜）。items：[{ ok, detail? }]。
 * opts.id を渡すと、同じ id の回がすでにあればその回を置きかえる（小学漢字の「○×つけ途中」→「記録する」など）。
 * opts.ref：その回の元になった記録（ライティングの 1 回など）。履歴を補うときに二重に出さないために使う。
 * opts.pending：まだ ○× をつけ終わっていない問題の数（画面に「○×つけ途中」と出す）。
 * 返り値：保存できたら true
 */
export function recordStudyRun(app, label, items, opts = {}) {
  const list = Array.isArray(items) ? items : [];
  if (!list.length) return false;
  const store = loadStudyLog();
  const now = new Date();
  const at = now.toISOString();
  let found = null;
  if (opts.id) {
    Object.entries(store.days).forEach(([date, d]) => {
      (d.sessions || []).forEach((x, i) => {
        if (x.id === opts.id) found = { date, i, x };
      });
    });
  }
  const startAt = (found && found.x.startAt) || opts.startAt || at;
  const run = { app, label, startAt, endAt: found ? found.x.endAt : at, attempted: 0, correct: 0, marks: "", updatedAt: at };
  if (opts.id) run.id = opts.id;
  if (opts.ref) run.ref = opts.ref;
  if (opts.pending) run.pending = opts.pending;
  list.forEach((it) => {
    const ok = !!(it && it.ok);
    run.attempted += 1;
    if (ok) run.correct += 1;
    if (run.marks.length < MAX_MARKS) run.marks += ok ? "o" : "x";
    if (!ok) {
      const miss = makeMiss(run.attempted, it && it.detail);
      if (miss) {
        if (!Array.isArray(run.misses)) run.misses = [];
        if (run.misses.length < MAX_MISSES) run.misses.push(miss);
      }
    }
  });
  if (found) {
    store.days[found.date].sessions[found.i] = run;
  } else {
    const date = localDateKey(new Date(startAt));
    const day = store.days[date] || (store.days[date] = {});
    if (!Array.isArray(day.sessions)) day.sessions = [];
    day.sessions.push(run);
  }
  // 次に 1 問ずつ記録するアプリは新しい回から
  forceNewSession = true;
  currentRef = null;
  return saveStore(store, at);
}

const levelLabelOf = (level) => (LEVEL_META.find((l) => l.level === level) || {}).levelLabel || level;
const WRITING_KIND = { email: "Eメール", opinion: "意見論述" };

/**
 * ライティング 1 回を勉強履歴の回にする（v1.94.0〜）。観点（内容・構成・語い・文法、各 4 点）ごとに 1 問とし、3 点以上を ⭕。
 * attempt：eikenWriting.js の saveAttempt が返す { at, level, kind, scores }
 */
export function writingRun(promptId, attempt) {
  const kind = WRITING_KIND[attempt.kind] || "";
  return {
    app: "英検マスター",
    label: `${levelLabelOf(attempt.level)} ${EIKEN_MODE_LABELS.writing}`,
    items: WRITING_CRITERIA.map((c) => {
      const v = Number(attempt.scores && attempt.scores[c.id]) || 0;
      return { ok: v >= 3, detail: { q: `${kind}・${c.label}`, a: `${v}点`, c: "3点以上" } };
    }),
    opts: { startAt: attempt.at, ref: `writing:${promptId}:${attempt.at}` },
  };
}

/** 面接練習 1 回を勉強履歴の回にする（v1.94.0〜）。音読・No.1〜5 を 1 問ずつ、○（2）を ⭕、△・× を ❌ */
export function interviewRun(cardId, attempt) {
  return {
    app: "英検マスター",
    label: `${levelLabelOf(attempt.level)} ${EIKEN_MODE_LABELS.interview}`,
    items: INTERVIEW_STEPS.map((st) => {
      const m = attempt.marks ? attempt.marks[st] : null;
      return { ok: m === 2, detail: { q: INTERVIEW_STEP_LABEL[st], a: m === 1 ? "△" : m === 0 ? "×" : "（つけていない）", c: "○" } };
    }),
    opts: { startAt: attempt.at, ref: `interview:${cardId}:${attempt.at}` },
  };
}

/**
 * v1.93 まで勉強履歴に入らなかったテストを、それぞれの記録から補う（画面に出すときだけ。保存はしない）。
 * - 英検のライティング・面接練習（記録はあるのに勉強履歴に書いていなかった）
 * - 英検の模擬テストで、自動採点の問題がない範囲（ライティングだけ）を受けた回
 * v1.94.0 からは受けたときに勉強履歴にも書くので、ref が同じ回はくり返さない。
 */
function recoveredRuns(learner, haveRefs) {
  const out = [];
  const add = (run) => {
    if (!run.opts.ref || haveRefs.has(run.opts.ref) || !run.opts.startAt) return;
    const s = { app: run.app, label: run.label, startAt: run.opts.startAt, endAt: run.opts.startAt, attempted: 0, correct: 0, marks: "", recovered: true };
    run.items.forEach((it) => {
      s.attempted += 1;
      if (it.ok) s.correct += 1;
      s.marks += it.ok ? "o" : "x";
      if (!it.ok) {
        const m = makeMiss(s.attempted, it.detail);
        if (m) (s.misses || (s.misses = [])).push(m);
      }
    });
    out.push(s);
  };
  const w = readJson(learnerKey("eikenWritingV1", learner));
  Object.entries((w && w.prompts) || {}).forEach(([id, p]) => (p.attempts || []).forEach((a) => a && a.at && add(writingRun(id, a))));
  const iv = readJson(learnerKey("eikenInterviewV1", learner));
  Object.entries((iv && iv.cards) || {}).forEach(([id, c]) => (c.attempts || []).forEach((a) => a && a.at && add(interviewRun(id, a))));
  const tr = readJson(learnerKey("eikenTestResultsV1", learner));
  Object.entries((tr && tr.levels) || {}).forEach(([level, list]) =>
    (list || []).forEach((r) => {
      if (!r || !r.at || r.total) return;
      add({
        app: "英検マスター",
        label: `${levelLabelOf(level)} ${EIKEN_MODE_LABELS.test}`,
        items: [{ ok: true }],
        opts: { startAt: r.at, ref: `test:${level}:${r.at}` },
      });
    })
  );
  return out;
}

function readJson(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

/**
 * 勉強履歴を記録し始める前の日を、各アプリの既存の記録から組み立てる（日付 → 回の配列）。
 * 英検マスターは問題ごとの履歴（級・モード・正誤・時刻つき、各100問まで）があるので、
 * 30分以上あいだがあくか内容が変わるところで回に分け、⭕❌も復元する。
 * 履歴に残っていない分は日別合計との差を「内訳なし」としてまとめる。
 * CCAO-F は日別合計しかないので合計だけ。
 */
function legacyDays(learner) {
  const out = {};
  const push = (date, session) => (out[date] || (out[date] = [])).push({ ...session, legacy: true });

  const eiken = readJson(learnerKey("eikenProgressV1", learner));
  if (eiken && eiken.levels) {
    const counted = {};
    Object.entries(eiken.levels).forEach(([level, modes]) => {
      const levelLabel = (LEVEL_META.find((l) => l.level === level) || {}).levelLabel || level;
      Object.entries(modes || {}).forEach(([mode, bucket]) => {
        const label = `${levelLabel} ${EIKEN_MODE_LABELS[mode] || mode}`;
        // history は新しい順なので、古い順に並べ直して回に分ける
        const hs = (bucket.history || []).filter((h) => h.at).slice().reverse();
        let cur = null;
        let curDate = null;
        hs.forEach((h) => {
          const date = localDateKey(new Date(h.at));
          const c = counted[date] || (counted[date] = { attempted: 0, correct: 0 });
          c.attempted += 1;
          if (h.correct) c.correct += 1;
          if (!cur || curDate !== date || new Date(h.at) - new Date(cur.endAt) >= SESSION_GAP_MS) {
            cur = { app: "英検マスター", label, startAt: h.at, endAt: h.at, attempted: 0, correct: 0, marks: "" };
            curDate = date;
            push(date, cur);
            cur = out[date][out[date].length - 1];
          }
          cur.attempted += 1;
          if (h.correct) cur.correct += 1;
          cur.endAt = h.at;
          if (cur.marks.length < MAX_MARKS) cur.marks += h.correct ? "o" : "x";
        });
      });
    });
    Object.entries(eiken.daily || {}).forEach(([date, d]) => {
      const c = counted[date] || { attempted: 0, correct: 0 };
      const rest = (d.attempted || 0) - c.attempted;
      const restCorrect = Math.min(rest, Math.max(0, (d.correct || 0) - c.correct));
      if (rest > 0) push(date, { app: "英検マスター", label: "（内訳なし）", startAt: null, endAt: null, attempted: rest, correct: restCorrect, marks: null });
    });
  }

  const ccaof = readJson(learnerKey("ccaofProgressV1", learner));
  Object.entries((ccaof && ccaof.daily) || {}).forEach(([date, d]) => {
    if (d.attempted) push(date, { app: "CCAO-F 対策", label: "（内訳なし）", startAt: null, endAt: null, attempted: d.attempted, correct: d.correct || 0, marks: null });
  });
  return out;
}

/** 古い形（日ごとの合計 entries）を、⭕❌の並びのない「回」に直す */
function entriesToSessions(entries) {
  return Object.values(entries || {}).map((e) => ({
    app: e.app,
    label: e.label,
    startAt: e.firstAt || null,
    endAt: e.lastAt || null,
    attempted: e.attempted,
    correct: e.correct,
    marks: null,
    legacy: !!e.legacy,
  }));
}

/**
 * 画面表示用：新しい日から順に、その日の回の一覧（新しい回から）と合計。
 * 各回には、その日のうちで同じ内容を何回目にやったか（round）をつける。
 */
export function getDailySummaries(learner) {
  const log = loadStudyLog(learner).days;
  // 記録を始めた日より前だけ、既存の記録から補う（同じ日を二重に数えないため）
  const started = Object.keys(log).sort()[0] || "9999-99-99";
  const days = {};
  Object.entries(log).forEach(([date, d]) => {
    days[date] = [...entriesToSessions(d.entries), ...(d.sessions || [])];
  });
  Object.entries(legacyDays(learner)).forEach(([date, sessions]) => {
    if (date < started) days[date] = sessions;
  });
  const refs = new Set();
  Object.values(days).forEach((list) => list.forEach((x) => x.ref && refs.add(x.ref)));
  recoveredRuns(learner, refs).forEach((x) => {
    const date = localDateKey(new Date(x.startAt));
    (days[date] || (days[date] = [])).push(x);
  });
  return Object.keys(days)
    .sort()
    .reverse()
    .map((date) => {
      // 時刻順。時刻のない「内訳なし」は最後
      const sessions = days[date].sort((a, b) => {
        const x = a.startAt || "~";
        const y = b.startAt || "~";
        return x < y ? -1 : x > y ? 1 : 0;
      });
      const rounds = {};
      sessions.forEach((x) => {
        const k = `${x.app}｜${x.label}`;
        rounds[k] = (rounds[k] || 0) + 1;
        x.round = rounds[k];
      });
      // 表示は新しい回から（降順、v1.75.0〜）。「第N回」は古い順に数えたまま。時刻のない「内訳なし」は最後
      const timed = sessions.filter((x) => x.startAt).reverse();
      sessions.splice(0, sessions.length, ...timed, ...sessions.filter((x) => !x.startAt));
      const attempted = sessions.reduce((n, x) => n + x.attempted, 0);
      const correct = sessions.reduce((n, x) => n + x.correct, 0);
      const firstAt = sessions.reduce((m, x) => (x.startAt && (!m || x.startAt < m) ? x.startAt : m), null);
      const lastAt = sessions.reduce((m, x) => (x.endAt && (!m || x.endAt > m) ? x.endAt : m), null);
      const legacy = sessions.some((x) => x.legacy);
      const recovered = sessions.some((x) => x.recovered);
      return { date, sessions, tests: sessions.length, attempted, correct, firstAt, lastAt, legacy, recovered };
    });
}
