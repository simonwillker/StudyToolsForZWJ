/* ============================================================
   英语学习（src/data/english/*.json）の検査（v1.80.0〜）

     node scripts/validateEnglish.mjs

   共通：id の形と重複なし（4 つのファイルをまたいで）、中文（翻訳・解説）に漢字があるか、英文に漢字が混ざっていないか
   - vocab：word・phonetic・pos・meaning・example.en・example.zh が必須、同じ語の重複なし、id は cet6-0001 から連番
   - listening：type、script（文字列か {speaker,text} の配列）、question・questionZh、選択肢 4 個で重複なし、answer、translation・explanation
   - reading：category、passage と translation の段落数が同じ、本文 300〜500 語、設問 3〜5、重要语汇、explanation
   - dialogue：category、lines 4 行以上（en・zh）、expressions 2 つ以上、practice 2 問以上（選択肢 3〜4・重複なし・answer・explain）
   最後に件数（目標 meta.target と比べて）を 1 行ずつ出す
   ============================================================ */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const load = (f) => JSON.parse(readFileSync(join(root, "src/data/english", f), "utf8"));
const BOOKS = load("books.json").books;
const L = load("listening.json");
const R = load("reading.json");
const D = load("dialogue.json");

const errors = [];
const warns = [];
const err = (m) => errors.push(m);
const ids = new Set();
const CJK = /[一-鿿]/;
const str = (v) => typeof v === "string" && v.trim().length > 0;
function id(x, re, where) {
  if (!str(x) || !re.test(x)) return err(`${where}：id「${x}」の形がちがう`);
  if (ids.has(x)) err(`id の重複：${x}`);
  ids.add(x);
}
function zh(v, where) {
  if (!str(v) || !CJK.test(v)) err(`${where}：中文がない`);
}
function en(v, where) {
  if (!str(v)) err(`${where}：英文がない`);
  else if (CJK.test(v)) err(`${where}：英文に漢字が混ざっている`);
}
function choices(list, answer, where, min = 3, max = 4) {
  if (!Array.isArray(list) || list.length < min || list.length > max) return err(`${where}：選択肢は ${min}〜${max} 個`);
  list.forEach((c, i) => en(c, `${where} 選択肢${i + 1}`));
  if (new Set(list.map((c) => String(c).trim().toLowerCase())).size !== list.length) err(`${where}：選択肢が重複`);
  if (!Number.isInteger(answer) || answer < 0 || answer >= list.length) err(`${where}：answer が範囲外`);
}

/* ---------- 単語（単語帳ごと。同じ語は単語帳の中だけで見る） ---------- */
const POS = /^(n|v|vt|vi|adj|adv|prep|conj|pron|num|int)\.(\/(n|v|vt|vi|adj|adv|prep|conj|pron|num|int)\.)*$/;
const VB = {};
if (new Set(BOOKS.map((b) => b.prefix)).size !== BOOKS.length) err("books.json：prefix が重複");
for (const b of BOOKS) {
  const V = (VB[b.id] = load(b.file));
  const words = new Set();
  if (!Number.isInteger(V.unitSize) || V.unitSize < 1) err(`${b.file}.unitSize がない`);
  if (!Array.isArray(V.vocab) || !V.vocab.length) { err(`${b.file}：vocab がない（単語帳は 1 語以上）`); continue; }
  const re = new RegExp(`^${b.prefix}\\d{4}$`);
  V.vocab.forEach((w, i) => {
    const where = `単語 ${w.id || `${b.id} ${i}`}`;
    id(w.id, re, where);
    if (w.id !== `${b.prefix}${String(i + 1).padStart(4, "0")}`) err(`${where}：id が連番でない（${i + 1} 番目）`);
    en(w.word, `${where} word`);
    const k = String(w.word || "").toLowerCase();
    if (words.has(k)) err(`${where}：同じ語「${w.word}」がある`);
    words.add(k);
    if (!str(w.phonetic) || /^\/|\/$/.test(w.phonetic)) err(`${where}：phonetic がない（前後の / は書かない）`);
    if (!str(w.pos) || !POS.test(w.pos)) err(`${where}：pos「${w.pos}」の形がちがう（n. v. adj. adv. など）`);
    zh(w.meaning, `${where} meaning`);
    if (!w.example) err(`${where}：example がない`);
    else {
      en(w.example.en, `${where} example.en`);
      zh(w.example.zh, `${where} example.zh`);
      const stem = k.split(" ")[0].replace(/(e|y)$/, "").slice(0, Math.max(3, Math.min(5, k.length - 1)));
      if (str(w.example.en) && !w.example.en.toLowerCase().includes(stem)) warns.push(`${where}：例文に「${w.word}」が見当たらない`);
    }
  });
}

/* ---------- 听力 ---------- */
const TYPES = ["conversation", "announcement", "message", "talk"];
L.listening.forEach((l, i) => {
  const where = `听力 ${l.id || i}`;
  id(l.id, /^el-\d{3}$/, where);
  if (!TYPES.includes(l.type)) err(`${where}：type「${l.type}」`);
  zh(l.topic, `${where} topic`);
  if (Array.isArray(l.script)) {
    if (l.script.length < 2) err(`${where}：会話は 2 行以上`);
    l.script.forEach((x, j) => {
      if (!["M", "W", "A", "B"].includes(x.speaker)) err(`${where} ${j + 1} 行目：speaker は M/W/A/B`);
      en(x.text, `${where} ${j + 1} 行目`);
    });
  } else en(l.script, `${where} script`);
  en(l.question, `${where} question`);
  zh(l.questionZh, `${where} questionZh`);
  choices(l.choices, l.answer, where, 4, 4);
  zh(l.translation, `${where} translation`);
  zh(l.explanation, `${where} explanation`);
});

/* ---------- 阅读 ---------- */
const RCATS = Object.keys(R.categories || {});
R.reading.forEach((a, i) => {
  const where = `阅读 ${a.id || i}`;
  id(a.id, /^er-[a-z]\d{2}$/, where);
  if (!RCATS.includes(a.category)) err(`${where}：category「${a.category}」`);
  en(a.title, `${where} title`);
  zh(a.titleZh, `${where} titleZh`);
  if (!Array.isArray(a.passage) || !a.passage.length) err(`${where}：passage がない`);
  else {
    a.passage.forEach((p, j) => en(p, `${where} 第${j + 1}段`));
    const n = a.passage.join(" ").split(/\s+/).filter(Boolean).length;
    if (n < 300 || n > 500) err(`${where}：本文 ${n} 語（300〜500 語）`);
    if (!Array.isArray(a.translation) || a.translation.length !== a.passage.length) err(`${where}：translation の段落数が passage とちがう`);
    else a.translation.forEach((t, j) => zh(t, `${where} 第${j + 1}段の訳`));
  }
  if (!Array.isArray(a.vocab) || a.vocab.length < 5) err(`${where}：重要语汇は 5 つ以上`);
  else a.vocab.forEach((v, j) => { en(v.en, `${where} 语汇${j + 1}`); zh(v.zh, `${where} 语汇${j + 1}`); });
  zh(a.explanation, `${where} explanation`);
  if (!Array.isArray(a.questions) || a.questions.length < 3 || a.questions.length > 5) err(`${where}：設問は 3〜5`);
  else a.questions.forEach((q, j) => {
    const w2 = `${where} 設問${j + 1}`;
    id(q.id, new RegExp(`^${a.id}-q\\d$`), w2);
    en(q.q, `${w2} q`);
    zh(q.qZh, `${w2} qZh`);
    choices(q.choices, q.answer, w2, 4, 4);
    zh(q.explain, `${w2} explain`);
  });
});

/* ---------- 会话 ---------- */
const DCATS = Object.keys(D.categories || {});
D.dialogue.forEach((s, i) => {
  const where = `会话 ${s.id || i}`;
  id(s.id, /^ed-\d{3}$/, where);
  if (!DCATS.includes(s.category)) err(`${where}：category「${s.category}」`);
  en(s.title, `${where} title`);
  zh(s.titleZh, `${where} titleZh`);
  zh(s.setting, `${where} setting`);
  if (!Array.isArray(s.lines) || s.lines.length < 4) err(`${where}：会話は 4 行以上`);
  else s.lines.forEach((x, j) => {
    if (!str(x.speaker)) err(`${where} ${j + 1} 行目：speaker がない`);
    en(x.en, `${where} ${j + 1} 行目`);
    zh(x.zh, `${where} ${j + 1} 行目の訳`);
  });
  if (!Array.isArray(s.expressions) || s.expressions.length < 2) err(`${where}：重要表达は 2 つ以上`);
  else s.expressions.forEach((e, j) => { en(e.en, `${where} 表达${j + 1}`); zh(e.zh, `${where} 表达${j + 1}`); });
  if (!Array.isArray(s.practice) || s.practice.length < 2) err(`${where}：練習は 2 問以上`);
  else s.practice.forEach((p, j) => {
    const w2 = `${where} 練習${j + 1}`;
    id(p.id, new RegExp(`^${s.id}-p\\d$`), w2);
    if (!["fill", "respond"].includes(p.type)) err(`${w2}：type は fill / respond`);
    en(p.q, `${w2} q`);
    if (p.type === "fill" && !String(p.q).includes("___")) err(`${w2}：空所（___）がない`);
    zh(p.qZh, `${w2} qZh`);
    choices(p.choices, p.answer, w2);
    zh(p.explain, `${w2} explain`);
  });
});

/* ---------- 結果 ---------- */
const nScenes = D.dialogue.length;
const cats = (list) => Object.entries(list.reduce((m, x) => ((m[x.category] = (m[x.category] || 0) + 1), m), {})).map(([k, v]) => `${k} ${v}`).join("・");
BOOKS.forEach((b) => { const V = VB[b.id]; console.log(`单词・${b.label} ${V.vocab.length} 語（${Math.ceil(V.vocab.length / V.unitSize)} 組、目標 ${V.meta.target}）`); });
console.log(`听力 ${L.listening.length} 問（目標 ${L.meta.target}）`);
console.log(`阅读 ${R.reading.length} 篇（${cats(R.reading)}、目標 ${R.meta.target}）・設問 ${R.reading.reduce((n, a) => n + a.questions.length, 0)}`);
console.log(`会话 ${nScenes} 場面（${cats(D.dialogue)}、目標 ${D.meta.target}）・練習 ${D.dialogue.reduce((n, s) => n + s.practice.length, 0)}`);
if (warns.length) {
  console.log(`\n注意 ${warns.length} 件：`);
  warns.slice(0, 20).forEach((w) => console.log("  - " + w));
}
if (errors.length) {
  console.error(`\nエラー ${errors.length} 件：`);
  errors.slice(0, 50).forEach((e) => console.error("  ✗ " + e));
  process.exit(1);
}
console.log("\n英语学习のデータ：OK");
