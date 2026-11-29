// 全データ共通：1 つの問題の中に同じ選択肢が 2 つ以上ないかを調べる（v1.48.3〜）。
// src/data 以下のすべての JSON を見て、`choices` の配列（文字列、または { text } のオブジェクト）を検査する。
// 前後の空白・連続する空白・大文字小文字の違いは同じとみなす。
// 使い方：node scripts/validateChoices.mjs [ディレクトリ]（既定は src/data）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function normalizeChoice(c) {
  const s = typeof c === 'string' ? c : c && typeof c === 'object' ? c.text ?? c.en ?? '' : String(c ?? '');
  return String(s).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
}

// 配列 choices の中の重複を [{ text, indexes }] で返す（空文字は数えない）
export function findDuplicateChoices(choices) {
  const seen = new Map();
  choices.forEach((c, i) => {
    const key = normalizeChoice(c);
    if (!key) return;
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key).push(i);
  });
  return [...seen.entries()].filter(([, idx]) => idx.length > 1).map(([text, indexes]) => ({ text, indexes }));
}

// JSON の値をたどり、choices を持つ問題ごとに重複を集める
export function scanForDuplicates(data, file) {
  const problems = [];
  const visit = (node, trail) => {
    if (Array.isArray(node)) {
      node.forEach((x, i) => visit(x, `${trail}[${i}]`));
      return;
    }
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node.choices)) {
      for (const d of findDuplicateChoices(node.choices)) {
        const label = node.id ? `id=${node.id}` : trail;
        const letters = d.indexes.map((i) => String.fromCharCode(65 + i)).join('・');
        problems.push(`${file} ${label}: 選択肢 ${letters} が同じ（"${d.text}"）`);
      }
    }
    for (const [k, v] of Object.entries(node)) visit(v, trail ? `${trail}.${k}` : k);
  };
  visit(data, '');
  return problems;
}

function listJson(dir) {
  const out = [];
  for (const name of fs.readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) out.push(...listJson(p));
    else if (name.endsWith('.json')) out.push(p);
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(root, process.argv[2] || 'src/data');
  const files = listJson(dir);
  const problems = [];
  let questions = 0;
  for (const f of files) {
    const data = JSON.parse(fs.readFileSync(f, 'utf8'));
    const rel = path.relative(root, f);
    const count = (n) => {
      if (Array.isArray(n)) return n.forEach(count);
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n.choices)) questions++;
      Object.values(n).forEach(count);
    };
    count(data);
    problems.push(...scanForDuplicates(data, rel));
  }
  if (problems.length) {
    console.error(`✗ 同じ選択肢がある問題：${problems.length} 件`);
    for (const p of problems) console.error('  ' + p);
    process.exit(1);
  }
  console.log(`✓ 選択肢の重複なし（${files.length} ファイル・選択式 ${questions} 問）`);
}
