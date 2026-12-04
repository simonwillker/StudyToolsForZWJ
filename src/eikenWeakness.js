/* ============================================================
   英検の弱点まとめ（v1.59.0〜）

   その級の記録を分野ごとに集めて、正答率の低い分野を見つける。
   分野：語い・文法／会話文／長文／リスニング／ライティング／面接
   材料（どれも勉強者ごとの記録。読むだけ）：
   ・分野別練習（eikenProgressV1 の級×モード。最近の 50 問を優先）
   ・模擬テスト（eikenTestResultsV1。最近の 5 回の大問ごと）
   ・過去問（eikenPastPaperV1。その級の最近の 5 回の大問ごと）
   ・ライティング（eikenWritingV1。最新の自己採点 / 16）
   ・面接（eikenInterviewV1。最新の自己評価 / 2）
   計算は画面・保存に触らない（Node のテスト `npm run test:eiken-weakness`）。
   ============================================================ */

export const AREAS = [
  { id: "vocab", label: "語い・文法", icon: "📘", mode: "vocab", modes: ["vocab", "vocabTest", "grammar", "phrases"] },
  { id: "dialogue", label: "会話文", icon: "💬", mode: "dialogue", modes: ["dialogue"] },
  { id: "reading", label: "長文", icon: "📖", mode: "reading", modes: ["reading"] },
  { id: "listening", label: "リスニング", icon: "🎧", mode: "listening", modes: ["listening"] },
  { id: "writing", label: "ライティング", icon: "✍️", mode: "writing", modes: [] },
  { id: "interview", label: "面接", icon: "🗣", mode: "interview", modes: [] },
];

/** 「弱い」と言い切るのに必要な問題数（選択式の分野） */
export const MIN_COUNT = 10;
const RECENT_PRACTICE = 50;
const RECENT_TESTS = 5;

/** 大問の名前から分野を決める（模擬テスト・過去問の大問） */
export function areaOfSection(part, title) {
  const p = String(part || "");
  const t = String(title || "");
  if (/リスニング/.test(p)) return "listening";
  if (/ライティング|英作文/.test(t)) return "writing";
  if (/会話文/.test(t)) return "dialogue";
  if (/長文/.test(t)) return "reading";
  if (/語句|語い|短文|整序/.test(t)) return "vocab";
  return null;
}

function emptyAcc() {
  return Object.fromEntries(AREAS.map((a) => [a.id, { correct: 0, total: 0, sources: {} }]));
}

function add(acc, area, source, correct, total) {
  if (!area || !acc[area] || !(total > 0)) return;
  acc[area].correct += correct;
  acc[area].total += total;
  const s = acc[area].sources[source] || (acc[area].sources[source] = { correct: 0, total: 0 });
  s.correct += correct;
  s.total += total;
}

/**
 * 分野ごとのまとめ。
 * input = { level, progress, testResults, pastPaper, writing, interview }（各記録の中身。無ければ省略可）
 * 返り値 { areas: [{ id, label, icon, mode, pct, correct, total, sources, enough, kind }], weakest: [id…], hasData }
 *   kind: "choice"（正答率）／ "self"（自己採点の割合）
 */
export function buildWeakness({ level, progress, testResults, pastPaper, writing, interview } = {}) {
  const acc = emptyAcc();

  // 分野別練習：最近の 50 問（履歴が無ければ合計）
  const lv = (progress && progress.levels && progress.levels[level]) || {};
  AREAS.forEach((a) => {
    a.modes.forEach((m) => {
      const b = lv[m];
      if (!b) return;
      const hist = Array.isArray(b.history) ? b.history.slice(0, RECENT_PRACTICE) : [];
      if (hist.length) add(acc, a.id, "練習", hist.filter((h) => h.correct).length, hist.length);
      else add(acc, a.id, "練習", Number(b.correct) || 0, Number(b.attempted) || 0);
    });
  });

  // 模擬テスト：最近の 5 回
  const tests = (testResults && testResults.levels && testResults.levels[level]) || [];
  tests.slice(0, RECENT_TESTS).forEach((r) => {
    (r.sections || []).forEach((s) => add(acc, areaOfSection(s.part, s.title), "模擬テスト", Number(s.correct) || 0, Number(s.total) || 0));
  });

  // 過去問：その級の最近の 5 回
  const pastAttempts = Object.entries((pastPaper && pastPaper.rounds) || {})
    .filter(([k]) => k.startsWith(`${level}:`))
    .flatMap(([, r]) => (Array.isArray(r.attempts) ? r.attempts : []))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, RECENT_TESTS);
  pastAttempts.forEach((a) => {
    (a.sections || []).forEach((s) => add(acc, areaOfSection(s.part, s.title), "過去問", Number(s.correct) || 0, Number(s.total) || 0));
  });

  // ライティング・面接：最新の自己採点（その級のもの）
  const latest = (store, key) =>
    Object.values((store && store[key]) || {})
      .map((x) => (Array.isArray(x.attempts) ? x.attempts[0] : null))
      .filter((a) => a && (!a.level || a.level === level));
  latest(writing, "prompts").forEach((a) => add(acc, "writing", "ライティング", Number(a.total) || 0, 16));
  latest(interview, "cards").forEach((a) => add(acc, "interview", "面接", Number(a.total) || 0, Number(a.max) || 12));

  const areas = AREAS.map((a) => {
    const v = acc[a.id];
    const kind = a.id === "writing" || a.id === "interview" ? "self" : "choice";
    const enough = kind === "self" ? v.total > 0 : v.total >= MIN_COUNT;
    return { ...a, kind, correct: v.correct, total: v.total, pct: v.total ? Math.round((v.correct / v.total) * 100) : null, sources: v.sources, enough };
  });
  const ranked = areas.filter((a) => a.enough && a.pct != null).sort((x, y) => x.pct - y.pct);
  // いちばん低い分野と、それと 5 ポイント以内の分野を「弱点」に（ほかより 70% 未満のものだけ）
  const weakest = ranked.length >= 2 ? ranked.filter((a) => a.pct < 70 && a.pct <= ranked[0].pct + 5).map((a) => a.id) : ranked.filter((a) => a.pct < 60).map((a) => a.id);
  return { areas, weakest, hasData: areas.some((a) => a.total > 0) };
}
