/* ============================================================
   休闲 → 五子棋（人机对战）のロジック（v1.91.0〜）

   画面にも時計にも触らない純粋な関数だけ（`npm run test:leisure` で確かめる）。
   - 15×15 の交点。board[i] は 0＝空き、1＝黑、2＝白（i = y * 15 + x）。黑が先手
   - 縦・横・斜めに 5 つ以上並べたら勝ち（禁じ手なし）。盤が埋まったら引き分け
   - 電脳（AI）は、置ける点ごとに「自分が並べられる形」と「相手の形をふさぐ値」を点数にして選ぶ
     ・普通：いちばん点の高い点（同点は真ん中に近いほう）
     ・简单：守りを弱くし、上位の数点からまぜて選ぶ（ただし勝てる手・負けを防ぐ手は見逃さない）
   - 悔棋：自分の手と電脳の手を 1 組もどす
   ============================================================ */

export const N = 15;
export const BLACK = 1;
export const WHITE = 2;
export const LEVELS = {
  easy: { id: "easy", label: "简单" },
  normal: { id: "normal", label: "普通" },
};
export const LEVEL_IDS = ["easy", "normal"];

const DIRS = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

export const other = (c) => (c === BLACK ? WHITE : BLACK);
const idx = (x, y) => y * N + x;
const inside = (x, y) => x >= 0 && x < N && y >= 0 && y < N;

/** player：人の色（黑＝先手、白＝後手） */
export function createGame({ level = "normal", player = BLACK } = {}) {
  return { board: Array(N * N).fill(0), turn: BLACK, player, level, history: [], winner: 0, winLine: [], draw: false };
}

/** i から (dx, dy) 方向に同じ色が何個続くか（i は数えない） */
function run(board, i, dx, dy, color) {
  let x = (i % N) + dx;
  let y = Math.floor(i / N) + dy;
  let n = 0;
  while (inside(x, y) && board[idx(x, y)] === color) {
    n += 1;
    x += dx;
    y += dy;
  }
  return n;
}

/** i に置いた color が 5 つ以上並んだら、その並び（マスの番号）を返す。なければ null */
export function fiveAt(board, i, color) {
  const x0 = i % N;
  const y0 = Math.floor(i / N);
  for (const [dx, dy] of DIRS) {
    const a = run(board, i, dx, dy, color);
    const b = run(board, i, -dx, -dy, color);
    if (a + b + 1 >= 5) {
      const line = [];
      for (let k = -b; k <= a; k += 1) line.push(idx(x0 + dx * k, y0 + dy * k));
      return line;
    }
  }
  return null;
}

/** 石を置く。置けなければ同じ状態を返す */
export function place(state, i) {
  if (state.winner || state.draw || i < 0 || i >= N * N || state.board[i] !== 0) return state;
  const board = state.board.slice();
  const color = state.turn;
  board[i] = color;
  const line = fiveAt(board, i, color);
  const history = [...state.history, i];
  return {
    ...state,
    board,
    history,
    turn: other(color),
    winner: line ? color : 0,
    winLine: line || [],
    draw: !line && history.length === N * N,
  };
}

/** 悔棋：人の番にもどるまで（ふつうは自分の手と電脳の手の 2 手）もどす */
export function undo(state) {
  if (!state.history.length) return state;
  let s = state;
  do {
    const history = s.history.slice(0, -1);
    const board = s.board.slice();
    board[s.history[s.history.length - 1]] = 0;
    s = { ...s, board, history, turn: other(s.turn), winner: 0, winLine: [], draw: false };
  } while (s.history.length && s.turn !== s.player);
  // 電脳が先手で、電脳の 1 手目だけ残ったときはそのまま（人の番）
  return s;
}

/* ---------- 電脳 ---------- */

/** 連の長さと、両端が空いている数から点数 */
function shapeScore(count, open) {
  if (count >= 5) return 1000000;
  if (open === 0) return 0;
  if (count === 4) return open === 2 ? 100000 : 12000;
  if (count === 3) return open === 2 ? 10000 : 600;
  if (count === 2) return open === 2 ? 500 : 60;
  if (count === 1) return open === 2 ? 20 : 4;
  return 0;
}

/** i に color を置いたとしたときの形の点数（4 方向の合計） */
export function pointScore(board, i, color) {
  let total = 0;
  const x0 = i % N;
  const y0 = Math.floor(i / N);
  for (const [dx, dy] of DIRS) {
    const a = run(board, i, dx, dy, color);
    const b = run(board, i, -dx, -dy, color);
    const ex = x0 + dx * (a + 1);
    const ey = y0 + dy * (a + 1);
    const bx = x0 - dx * (b + 1);
    const by = y0 - dy * (b + 1);
    const open = (inside(ex, ey) && board[idx(ex, ey)] === 0 ? 1 : 0) + (inside(bx, by) && board[idx(bx, by)] === 0 ? 1 : 0);
    total += shapeScore(a + b + 1, open);
  }
  return total;
}

/** 石の近く（2 マス以内）の空き点。盤が空なら真ん中 */
export function candidates(board) {
  const out = [];
  const any = board.some((v) => v !== 0);
  if (!any) return [idx(7, 7)];
  for (let i = 0; i < N * N; i += 1) {
    if (board[i] !== 0) continue;
    const x = i % N;
    const y = Math.floor(i / N);
    let near = false;
    for (let dy = -2; dy <= 2 && !near; dy += 1) {
      for (let dx = -2; dx <= 2 && !near; dx += 1) {
        if ((dx || dy) && inside(x + dx, y + dy) && board[idx(x + dx, y + dy)] !== 0) near = true;
      }
    }
    if (near) out.push(i);
  }
  return out;
}

const centerDist = (i) => Math.abs((i % N) - 7) + Math.abs(Math.floor(i / N) - 7);

/** 電脳の手（state.turn の色で置く点の番号） */
export function aiMove(state, rand = Math.random) {
  const me = state.turn;
  const you = other(me);
  const easy = state.level === "easy";
  const scored = candidates(state.board).map((i) => {
    const attack = pointScore(state.board, i, me);
    const defend = pointScore(state.board, i, you);
    return { i, attack, defend, score: attack + defend * (easy ? 0.6 : 0.95) };
  });
  // 勝てる手・相手の五をふさぐ手は、どの難しさでも最優先
  const win = scored.find((s) => s.attack >= 1000000);
  if (win) return win.i;
  const block = scored.filter((s) => s.defend >= 1000000);
  if (block.length) return block[0].i;
  scored.sort((a, b) => b.score - a.score || centerDist(a.i) - centerDist(b.i) || a.i - b.i);
  if (easy) {
    const top = scored.slice(0, Math.min(4, scored.length));
    return top[Math.floor(rand() * top.length)].i;
  }
  return scored[0].i;
}

/** 記録に残す 1 局の結果（人から見た勝ち負け。引き分けは win なし） */
export function gameResult(state, ms, at = Date.now()) {
  const r = { score: 0, moves: Math.ceil(state.history.length / 2), ms: Math.round(ms), at };
  if (state.winner) r.win = state.winner === state.player;
  return r;
}
