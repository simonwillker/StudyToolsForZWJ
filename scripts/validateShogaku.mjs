/* ============================================================
   小学知識点まとめ（src/data/shogaku/<教科>/g<学年>.json）の検査（v1.84.0〜）

     node scripts/validateShogaku.mjs

   - ファイル：教科のフォルダ名・学年（g1〜g6）が SUBJECTS と合う（社会・理科は 3〜6 年だけ）、subject・grade が合う
   - 単元：id は「教科の頭文字＋学年-2 けた」（m3-04）で重複なし、title がある、知識点が 1 つ以上
   - 知識点（必須項目）：id は「単元 id-番号」、title・overview（概要、120 字まで）・summary（まとめ 2 つ以上）・
     notes（注釈 1 つ以上）・examples（例題 1〜3、q・a・how がすべてある）
   - 重複：id、同じ学年の知識点のタイトル、例題の問題文（全データで）
   - 表（table）：head と各 rows の数がそろう。図（figure）：src/shogaku/figures.jsx の FIGURES にある名前
   - 関連（links）：{ id, label }、id が実在し自分自身でない
   - ふりがな {漢字|かんじ} の書き方（{ } が対になっている、読みはひらがな・カタカナ）
   ============================================================ */

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = join(root, "src/data/shogaku");

const SUBJECTS = {
  math: { prefix: "m", label: "算数", grades: [1, 2, 3, 4, 5, 6] },
  kokugo: { prefix: "k", label: "国語", grades: [1, 2, 3, 4, 5, 6] },
  shakai: { prefix: "s", label: "社会", grades: [3, 4, 5, 6] },
  rika: { prefix: "r", label: "理科", grades: [3, 4, 5, 6] },
};

const figSrc = readFileSync(join(root, "src/shogaku/figures.jsx"), "utf8");
const figBlock = /export const FIGURES = \{([\s\S]*?)\};/.exec(figSrc);
const FIGURES = new Set([...(figBlock ? figBlock[1] : "").matchAll(/^\s*"?([a-z-]+)"?\s*:/gm)].map((m) => m[1]));

const errors = [];
const warns = [];
const err = (m) => errors.push(m);

const ids = new Set();
const allLinks = [];
const exampleQs = new Map();
const counts = [];

function checkRuby(text, where) {
  const s = String(text);
  const stripped = s.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, (m, base, ruby) => {
    if (!/^[ぁ-んァ-ヶー・]+$/.test(ruby)) err(`${where}：ふりがな「${m}」の読みがひらがな・カタカナでない`);
    return base;
  });
  if (/[{}]/.test(stripped)) err(`${where}：{ } の書き方がおかしい（{漢字|かんじ} の形）：${s.slice(0, 40)}`);
}

function nonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

if (!existsSync(dataDir)) {
  console.error("src/data/shogaku がありません");
  process.exit(1);
}

for (const dir of readdirSync(dataDir, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  const subj = SUBJECTS[dir.name];
  if (!subj) {
    err(`知らない教科のフォルダ：${dir.name}`);
    continue;
  }
  for (const file of readdirSync(join(dataDir, dir.name))) {
    if (!file.endsWith(".json")) continue;
    const fm = /^g([1-6])\.json$/.exec(file);
    const where0 = `${dir.name}/${file}`;
    if (!fm) {
      err(`${where0}：ファイル名は g1.json〜g6.json`);
      continue;
    }
    const grade = Number(fm[1]);
    if (!subj.grades.includes(grade)) err(`${where0}：${subj.label}は ${subj.grades[0]} 年から（1・2 年は生活科）`);
    let data;
    try {
      data = JSON.parse(readFileSync(join(dataDir, dir.name, file), "utf8"));
    } catch (e) {
      err(`${where0}：JSON として読めない（${e.message}）`);
      continue;
    }
    if (data.subject !== dir.name) err(`${where0}：subject が "${dir.name}" でない`);
    if (data.grade !== grade) err(`${where0}：grade が ${grade} でない`);
    if (!Array.isArray(data.units) || !data.units.length) {
      err(`${where0}：units がない`);
      continue;
    }
    const titles = new Set();
    let points = 0;
    let examples = 0;
    data.units.forEach((u, ui) => {
      const uw = `${where0} 単元${ui + 1}`;
      const uidRe = new RegExp(`^${subj.prefix}${grade}-\\d{2}$`);
      if (!uidRe.test(u.id || "")) err(`${uw}：単元 id "${u.id}" は ${subj.prefix}${grade}-01 の形`);
      if (ids.has(u.id)) err(`id の重複：${u.id}`);
      ids.add(u.id);
      if (!nonEmptyString(u.title)) err(`${uw}：title がない`);
      else checkRuby(u.title, `${u.id} title`);
      if (!Array.isArray(u.points) || !u.points.length) {
        err(`${uw}：知識点（points）がない`);
        return;
      }
      u.points.forEach((p, pi) => {
        const pw = `${p.id || `${u.id}の${pi + 1}つ目`}`;
        points += 1;
        if (!new RegExp(`^${u.id}-\\d+$`).test(p.id || "")) err(`${pw}：知識点 id は "${u.id}-番号" の形`);
        if (ids.has(p.id)) err(`id の重複：${p.id}`);
        ids.add(p.id);
        ["title", "overview"].forEach((k) => {
          if (!nonEmptyString(p[k])) err(`${pw}：${k} がない`);
          else checkRuby(p[k], `${pw} ${k}`);
        });
        if (nonEmptyString(p.title)) {
          const t = p.title.replace(/\{([^{}|]+)\|[^{}]+\}/g, "$1");
          if (titles.has(t)) err(`${pw}：同じ学年にタイトルの重複「${t}」`);
          titles.add(t);
        }
        if (nonEmptyString(p.overview) && p.overview.replace(/\{([^{}|]+)\|[^{}]+\}/g, "$1").length > 120) warns.push(`${pw}：概要が 120 字をこえている`);
        if (!Array.isArray(p.summary) || p.summary.length < 2) err(`${pw}：summary（まとめ）が 2 つ未満`);
        (p.summary || []).forEach((s, i) => (nonEmptyString(s) ? checkRuby(s, `${pw} summary${i + 1}`) : err(`${pw}：summary${i + 1} が空`)));
        if (!Array.isArray(p.notes) || p.notes.length < 1) err(`${pw}：notes（注釈）がない`);
        (p.notes || []).forEach((s, i) => (nonEmptyString(s) ? checkRuby(s, `${pw} notes${i + 1}`) : err(`${pw}：notes${i + 1} が空`)));
        if (!Array.isArray(p.examples) || p.examples.length < 1 || p.examples.length > 3) err(`${pw}：例題は 1〜3 問`);
        (p.examples || []).forEach((ex, i) => {
          examples += 1;
          ["q", "a", "how"].forEach((k) => {
            if (!nonEmptyString(ex && ex[k])) err(`${pw} 例題${i + 1}：${k === "a" ? "解答" : k === "q" ? "問題" : "解き方"}（${k}）がない`);
            else checkRuby(ex[k], `${pw} 例題${i + 1} ${k}`);
          });
          if (ex && nonEmptyString(ex.q)) {
            const key = ex.q.replace(/\s/g, "");
            if (exampleQs.has(key)) err(`${pw} 例題${i + 1}：問題文が ${exampleQs.get(key)} と重複`);
            else exampleQs.set(key, `${pw} 例題${i + 1}`);
          }
        });
        if (p.table) {
          const t = p.table;
          if (!Array.isArray(t.head) || !Array.isArray(t.rows) || !t.rows.length) err(`${pw}：table は { head, rows }`);
          else
            t.rows.forEach((r, i) => {
              if (!Array.isArray(r) || r.length !== t.head.length) err(`${pw}：table の ${i + 1} 行目の数が head（${t.head.length}）と合わない`);
              (r || []).forEach((c) => checkRuby(c, `${pw} table`));
            });
        }
        if (p.figure && !FIGURES.has(p.figure)) err(`${pw}：図 "${p.figure}" は figures.jsx の FIGURES にない`);
        if (p.keywords && !Array.isArray(p.keywords)) err(`${pw}：keywords は配列`);
        (p.links || []).forEach((l) => {
          if (!l || !nonEmptyString(l.id) || !nonEmptyString(l.label)) err(`${pw}：links は { id, label }`);
          else if (l.id === p.id) err(`${pw}：links に自分自身`);
          else allLinks.push({ from: pw, id: l.id });
        });
      });
    });
    counts.push({ subject: dir.name, label: subj.label, grade, units: data.units.length, points, examples });
  }
}

allLinks.forEach((l) => {
  if (!ids.has(l.id)) err(`${l.from}：links の ${l.id} がない`);
});

counts.sort((a, b) => Object.keys(SUBJECTS).indexOf(a.subject) - Object.keys(SUBJECTS).indexOf(b.subject) || a.grade - b.grade);
console.log("\n小学知識点まとめの検査\n");
const bySubject = {};
counts.forEach((c) => {
  console.log(`  ${c.label} ${c.grade}年：${c.units} 単元・${c.points} 知識点・例題 ${c.examples}`);
  const s = (bySubject[c.label] ||= { units: 0, points: 0, examples: 0 });
  s.units += c.units;
  s.points += c.points;
  s.examples += c.examples;
});
Object.entries(bySubject).forEach(([k, s]) => console.log(`  ── ${k} 計：${s.units} 単元・${s.points} 知識点・例題 ${s.examples}`));
console.log(`  関連リンク ${allLinks.length}・図の種類 ${FIGURES.size}`);
warns.forEach((w) => console.log(`  ⚠ ${w}`));
if (errors.length) {
  errors.slice(0, 80).forEach((e) => console.error(`  ✗ ${e}`));
  if (errors.length > 80) console.error(`  …ほか ${errors.length - 80} 件`);
  console.error(`\n✗ ${errors.length} 件のエラー\n`);
  process.exit(1);
}
console.log("\n✓ 小学知識点まとめのデータに問題はありません\n");
