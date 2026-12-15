/* ============================================================
   休闲 → 2048 数字合并のロジック（v1.91.0〜）

   画面にも時計にも触らない純粋な関数だけ（`npm run test:leisure` で確かめる）。
   - 4×4 のマス。grid は長さ 16 の配列（左上から横に、0 は空き）
   - 上下左右に寄せる。となりの同じ数字は 1 回だけ合わさって 2 倍になり、その数だけ得点
   - 動いたら空きマスに 2（1 割は 4）が 1 つ出る
   - 2048 ができたら「成功」（そのまま続けられる）。どこにも動けなくなったら終わり
   ============================================================ */

export const SIZE = 4;
export const GOAL = 2048;
export const DIRS = ["left", "right", "up", "down"];

/** 1 行を左へ寄せて合わせる。{ row, gained, moved, merged: 合わさった位置 } */
export function slideRow(row) {
  const nums = row.filter((v) => v !== 0);
  const out = [];
  const merged = [];
  let gained = 0;
  for (let i = 0; i < nums.length; i += 1) {
    if (i + 1 < nums.length && nums[i] === nums[i + 1]) {
      const v = nums[i] * 2;
      merged.push(out.length);
      out.push(v);
      gained += v;
      i += 1;
    } else {
      out.push(nums[i]);
    }
  }
  while (out.length < row.length) out.push(0);
  const moved = out.some((v, i) => v !== row[i]);
  return { row: out, gained, moved, merged };
}

/** その向きで読んだときの各行のマスの番号（左へ寄せる形にそろえる） */
function lines(dir) {
  const out = [];
  for (let a = 0; a < SIZE; a += 1) {
    const line = [];
    for (let b = 0; b < SIZE; b += 1) {
      if (dir === "left") line.push(a * SIZE + b);
      else if (dir === "right") line.push(a * SIZE + (SIZE - 1 - b));
      else if (dir === "up") line.push(b * SIZE + a);
      else line.push((SIZE - 1 - b) * SIZE + a);
    }
    out.push(line);
  }
  return out;
}

/** grid を寄せる。{ grid, gained, moved, merged: 合わさったマスの番号 } */
export function slide(grid, dir) {
  const next = grid.slice();
  let gained = 0;
  let moved = false;
  const merged = [];
  lines(dir).forEach((idx) => {
    const r = slideRow(idx.map((i) => grid[i]));
    r.row.forEach((v, k) => {
      next[idx[k]] = v;
    });
    r.merged.forEach((k) => merged.push(idx[k]));
    gained += r.gained;
    if (r.moved) moved = true;
  });
  return { grid: next, gained, moved, merged };
}

export function emptyCells(grid) {
  const out = [];
  grid.forEach((v, i) => {
    if (v === 0) out.push(i);
  });
  return out;
}

/** 空きマスに 2（1 割は 4）を 1 つ。{ grid, at: 出た位置（なければ -1） } */
export function addTile(grid, rand = Math.random) {
  const empty = emptyCells(grid);
  if (!empty.length) return { grid, at: -1 };
  const at = empty[Math.floor(rand() * empty.length)];
  const next = grid.slice();
  next[at] = rand() < 0.9 ? 2 : 4;
  return { grid: next, at };
}

export function canMove(grid) {
  if (grid.some((v) => v === 0)) return true;
  for (let i = 0; i < grid.length; i += 1) {
    const x = i % SIZE;
    if (x < SIZE - 1 && grid[i] === grid[i + 1]) return true;
    if (i + SIZE < grid.length && grid[i] === grid[i + SIZE]) return true;
  }
  return false;
}

export function maxTile(grid) {
  return Math.max(...grid);
}

export function createGame({ rand = Math.random } = {}) {
  let grid = Array(SIZE * SIZE).fill(0);
  const a = addTile(grid, rand);
  const b = addTile(a.grid, rand);
  grid = b.grid;
  return { grid, score: 0, moves: 0, max: maxTile(grid), won: false, over: false, spawned: [a.at, b.at], merged: [], rand };
}

/** 1 手。動かなければ同じ状態を返す */
export function move(state, dir, rand = state.rand || Math.random) {
  if (state.over || !DIRS.includes(dir)) return state;
  const r = slide(state.grid, dir);
  if (!r.moved) return state;
  const t = addTile(r.grid, rand);
  const max = maxTile(t.grid);
  return {
    ...state,
    grid: t.grid,
    score: state.score + r.gained,
    moves: state.moves + 1,
    max,
    won: state.won || max >= GOAL,
    over: !canMove(t.grid),
    spawned: t.at >= 0 ? [t.at] : [],
    merged: r.merged,
  };
}

/** 記録に残す 1 局の結果 */
export function gameResult(state, ms, at = Date.now()) {
  return { score: state.score, max: state.max, moves: state.moves, ms: Math.round(ms), at };
}
