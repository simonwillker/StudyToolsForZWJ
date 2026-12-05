/* ============================================================
   英検の模擬テスト：受ける範囲（v1.65.0〜）

   ぜんぶ（本番どおり）・筆記だけ・リスニングだけ・大問をえらぶ、から選んで受けられる。
   - 制限時間：その試験（筆記・リスニング）をぜんぶ受けるときは本番どおり。
     一部の大問だけのときは、その試験の問題数の割合で分ける（切り上げ、1 分以上。
     ライティングは 1 題を 8 問ぶんとして数える）
   - 結果：一部だけの回は partial: true と scopeLabel を残す。
     得点推移・最高点は「ぜんぶ」の回だけで出す（部分の点とまぜない）。大問ごとの記録は弱点チェックにも使う
   画面にも Vite にも頼らない（`npm run test:eiken-test-scope`）。
   ============================================================ */

export const SCOPES = [
  { id: "all", label: "ぜんぶ（本番どおり）" },
  { id: "written", label: "筆記だけ" },
  { id: "listening", label: "リスニングだけ" },
  { id: "custom", label: "大問をえらぶ" },
];

export const PHASE_NAMES = { written: "筆記", listening: "リスニング" };

/** その大問の問題数（ライティングは題の数） */
export function sectionCount(sec) {
  if (sec.type === "reading" || sec.type === "cloze") return (sec.passages || []).reduce((n, p) => n + (p.questions || []).length, 0);
  if (sec.type === "writing") return (sec.prompts || []).length;
  return (sec.questions || []).length;
}

/** 範囲 → 受ける大問の id（テストの並び順）。custom は picked（id の配列）から */
export function scopeSectionIds(test, scope, picked = []) {
  const secs = test.sections || [];
  if (scope === "written" || scope === "listening") return secs.filter((s) => s.phase === scope).map((s) => s.id);
  if (scope === "custom") return secs.filter((s) => picked.includes(s.id)).map((s) => s.id);
  return secs.map((s) => s.id);
}

/** 時間を分けるときの重み：ライティング 1 題は 8 問ぶん */
export const WRITING_WEIGHT = 8;
function timeWeight(sec) {
  return sec.type === "writing" ? sectionCount(sec) * WRITING_WEIGHT : sectionCount(sec);
}

/** 大問の短い名前（「筆記 1」→「1」、「リスニング 第1部」→「第1部」） */
export function shortPart(sec) {
  return String(sec.part || sec.id).replace(/^(筆記|リスニング)\s*/, "") || sec.part;
}

/** ぜんぶの大問を受けるか */
export function isFullScope(test, ids) {
  return (test.sections || []).every((s) => ids.includes(s.id));
}

/** 試験（筆記・リスニング）ごとの制限時間（分）。受けない試験は入れない */
export function scopeMinutes(test, ids) {
  const out = {};
  ["written", "listening"].forEach((phase) => {
    const secs = (test.sections || []).filter((s) => s.phase === phase);
    const total = secs.reduce((n, s) => n + timeWeight(s), 0);
    const chosen = secs.filter((s) => ids.includes(s.id)).reduce((n, s) => n + timeWeight(s), 0);
    if (!chosen) return;
    const full = phase === "listening" ? test.exam.listeningMinutes : test.exam.writtenMinutes;
    out[phase] = chosen >= total ? full : Math.max(1, Math.ceil((full * chosen) / total));
  });
  return out;
}

/** 結果や画面に出す範囲の名前 */
export function scopeLabel(test, ids) {
  if (isFullScope(test, ids)) return "ぜんぶ";
  const secs = test.sections || [];
  const parts = [];
  ["written", "listening"].forEach((phase) => {
    const all = secs.filter((s) => s.phase === phase);
    const chosen = all.filter((s) => ids.includes(s.id));
    if (!chosen.length) return;
    if (chosen.length === all.length) parts.push(`${PHASE_NAMES[phase]}だけ`);
    else parts.push(`${PHASE_NAMES[phase]} ${chosen.map(shortPart).join("・")}`);
  });
  return parts.length === 2 && parts.every((p) => p.endsWith("だけ")) ? "ぜんぶ" : parts.join("＋");
}

/** 得点推移・最高点に入れる回（ぜんぶ受けた回。v1.64 までの結果は全部ぜんぶ） */
export function isFullResult(r) {
  return !!r && !r.partial;
}
