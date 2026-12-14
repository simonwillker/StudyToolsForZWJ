/* ============================================================
   英语学习：六级单词をまとめて追加する（v1.80.0〜）

     node scripts/addEnglishVocab.mjs <ファイル>      # JSON 配列 または 1 行 1 語の「|」区切り
     node scripts/addEnglishVocab.mjs - < new.txt

   JSON：[{ "word": "…", "phonetic": "…", "pos": "v.", "meaning": "…", "example": { "en": "…", "zh": "…" } }]
   「|」区切り：word|phonetic|pos|meaning|例文（英語）|例文の中文翻译（# で始まる行と空行は飛ばす）
   - id はスクリプトが末尾から続けて振る（cet6-0001・cet4-0001・biz-0001・it-0001・day-0001…、単語帳は --book で選ぶ）。今ある語と同じ語（大文字小文字は区別しない）は飛ばす
   - 書き出しは 2 スペースのインデント。追加したあと npm run validate:english と npm run build
   ============================================================ */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BOOKS = JSON.parse(readFileSync(join(root, "src/data/english/books.json"), "utf8")).books;
const args = process.argv.slice(2);
const bi = args.indexOf("--book");
const bookId = bi >= 0 ? args.splice(bi, 2)[1] : "cet6";
const book = BOOKS.find((b) => b.id === bookId);
const src = args[0];
if (!src || !book) {
  console.error(`使い方: node scripts/addEnglishVocab.mjs [--book ${BOOKS.map((b) => b.id).join("|")}] <ファイル | ->（--book なしは cet6）`);
  process.exit(1);
}
const file = join(root, "src/data/english", book.file);
const text = readFileSync(src === "-" ? 0 : src, "utf8");

function parse(t) {
  const s = t.trim();
  if (s.startsWith("[")) return JSON.parse(s);
  return s
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"))
    .map((l, i) => {
      const f = l.split("|").map((x) => x.trim());
      if (f.length !== 6) throw new Error(`${i + 1} 行目：6 項目ではありません（${f.length}）：${l}`);
      return { word: f[0], phonetic: f[1].replace(/^\/|\/$/g, ""), pos: f[2], meaning: f[3], example: { en: f[4], zh: f[5] } };
    });
}

const data = JSON.parse(readFileSync(file, "utf8"));
const have = new Set(data.vocab.map((w) => w.word.toLowerCase()));
let n = data.vocab.reduce((m, w) => Math.max(m, Number(w.id.slice(book.prefix.length)) || 0), 0);
const added = [];
const skipped = [];
for (const w of parse(text)) {
  const key = String(w.word || "").toLowerCase();
  if (!key || have.has(key)) {
    skipped.push(w.word);
    continue;
  }
  have.add(key);
  n += 1;
  const item = { id: `${book.prefix}${String(n).padStart(4, "0")}`, word: w.word, phonetic: w.phonetic, pos: w.pos, meaning: w.meaning, example: { en: w.example.en, zh: w.example.zh } };
  data.vocab.push(item);
  added.push(item.word);
}
writeFileSync(file, JSON.stringify(data, null, 2) + "\n");
console.log(`${book.label}：追加 ${added.length} 語（計 ${data.vocab.length} 語・${Math.ceil(data.vocab.length / (data.unitSize || 20))} 組）`);
if (skipped.length) console.log(`すでにあるので飛ばした ${skipped.length} 語：${skipped.slice(0, 30).join(", ")}${skipped.length > 30 ? " …" : ""}`);
