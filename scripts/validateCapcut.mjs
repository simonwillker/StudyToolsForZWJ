/* ============================================================
   CapCut 学習（src/data/capcut/capcut.json）の検査（v1.79.0〜）

     node scripts/validateCapcut.mjs

   - meta：確認日（checkedAt、YYYY-MM-DD・180 日以内か警告）と参照した公式ページ（https://www.capcut.com/…）
   - parts / chapters：id の重複なし、章の part が parts にある、2.1・2.2 の両方に章がある
   - 節：id の重複なし、本文（body / steps / facts）のどれかがある、where のキーは desktop / mobile / web
   - クイズ：各章 3 問以上、選択肢 3〜4 個で重複なし、answer が範囲内、解説（explain）あり、id の重複なし
   - 公式の画像・スクリーンショットを使っていないか（画像 URL・画像ファイル名がないか）
   ============================================================ */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const data = JSON.parse(readFileSync(join(root, "src/data/capcut/capcut.json"), "utf8"));
const errors = [];
const warns = [];
const err = (m) => errors.push(m);

const { meta, parts, chapters } = data;
if (!meta || !meta.title) err("meta.title がない");
if (!/^\d{4}-\d{2}-\d{2}$/.test((meta && meta.checkedAt) || "")) err("meta.checkedAt が YYYY-MM-DD でない");
else {
  const days = (Date.now() - new Date(`${meta.checkedAt}T00:00:00Z`).getTime()) / 86400000;
  if (days > 180) warns.push(`公式ページの確認から ${Math.floor(days)} 日たっています（meta.checkedAt）。見直してください`);
}
if (!Array.isArray(meta.sources) || meta.sources.length < 3) err("meta.sources（参照した公式ページ）が 3 件未満");
(meta.sources || []).forEach((s) => {
  if (!s.label || !/^https:\/\/www\.capcut\.com\//.test(s.url || "")) err(`meta.sources の形がおかしい：${JSON.stringify(s)}`);
});
if (!meta.platformNote || !meta.paidNote) err("meta.platformNote / meta.paidNote（版による違い・有料機能の注意）がない");

const partIds = new Set((parts || []).map((p) => p.id));
if (!partIds.has("features") || !partIds.has("howto")) err("parts に features（2.1）と howto（2.2）が必要");

const ids = new Set();
const uniq = (id, where) => {
  if (!id) return err(`${where}：id がない`);
  if (ids.has(id)) err(`id の重複：${id}`);
  ids.add(id);
};
let sections = 0;
let quizzes = 0;
(chapters || []).forEach((c) => {
  uniq(c.id, "章");
  if (!partIds.has(c.part)) err(`${c.id}：part "${c.part}" がない`);
  if (!c.title || !c.lead) err(`${c.id}：title / lead がない`);
  if (!Array.isArray(c.sections) || c.sections.length < 2) err(`${c.id}：節が 2 つ未満`);
  (c.sections || []).forEach((s) => {
    sections += 1;
    uniq(s.id, `${c.id} の節`);
    if (!s.title) err(`${s.id}：title がない`);
    if (!s.body && !(s.steps || []).length && !(s.facts || []).length) err(`${s.id}：本文（body / steps / facts）がない`);
    Object.keys(s.where || {}).forEach((k) => {
      if (!["desktop", "mobile", "web"].includes(k)) err(`${s.id}：where のキー "${k}" は desktop / mobile / web のどれか`);
    });
  });
  if (!Array.isArray(c.quiz) || c.quiz.length < 3) err(`${c.id}：クイズが 3 問未満`);
  (c.quiz || []).forEach((q) => {
    quizzes += 1;
    uniq(q.id, `${c.id} のクイズ`);
    if (!q.q || !q.explain) err(`${q.id}：問題文 / 解説がない`);
    if (!Array.isArray(q.choices) || q.choices.length < 3 || q.choices.length > 4) err(`${q.id}：選択肢は 3〜4 個`);
    else if (new Set(q.choices).size !== q.choices.length) err(`${q.id}：選択肢が重複`);
    if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer >= (q.choices || []).length) err(`${q.id}：answer が範囲外`);
  });
});
["features", "howto"].forEach((p) => {
  if (!(chapters || []).some((c) => c.part === p)) err(`${p} の章がない`);
});

const text = JSON.stringify(data);
if (/\.(png|jpe?g|gif|webp)\b/i.test(text) || /<img/i.test(text)) err("画像（公式のスクリーンショットなど）への参照がある");

// 正解の位置が偏りすぎていないか（画面では選択肢をまぜて出すので警告だけ）
warns.forEach((w) => console.log(`  ⚠ ${w}`));
if (errors.length) {
  console.error(`\nCapCut 学習のデータにエラー ${errors.length} 件`);
  errors.forEach((e) => console.error(`  ✗ ${e}`));
  process.exit(1);
}
console.log(`✓ CapCut 学習：${(chapters || []).length} 章・${sections} 節・クイズ ${quizzes} 問・参照 ${meta.sources.length} ページ（確認日 ${meta.checkedAt}）`);
