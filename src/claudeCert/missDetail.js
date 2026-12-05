/* 勉強履歴に出す、まちがえた問題の中身（v1.64.0〜）。画面にも Vite にも頼らない */

/** 勉強履歴に出す、まちがえた問題の中身 { q: 問題, a: 自分の答え, c: 正しい答え }（v1.64.0〜）。picked は選んだ番号の配列 */
export function missDetail(question, picked) {
  const list = (idx) => idx.map((i) => (question.choices[i] || {}).text).filter(Boolean).join(" ／ ");
  const right = question.choices.map((c, i) => (c.correct ? i : -1)).filter((i) => i >= 0);
  return { q: question.stem || "", a: Array.isArray(picked) && picked.length ? list(picked) : "（未回答）", c: list(right) };
}
