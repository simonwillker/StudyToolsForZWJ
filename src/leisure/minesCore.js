/* ============================================================
   休闲 → 扫雷のロジック（v1.91.0〜）

   画面にも時計にも触らない純粋な関数だけ（`npm run test:leisure` で確かめる）。
   - 難しさ：初级 9×9・10 個、中级 16×16・40 個、高级 16×30・99 個（スマホの縦向きに合わせて縦長）
   - cells[i] = { mine, adj（周りの雷の数）, open, flag }。i = y * w + x
   - 最初に開けたマスとその周り 8 マスには雷を置かない（最初の 1 手で負けない）
   - 0 のマスを開けると周りも続けて開く。数字のマスで、周りの旗の数がその数字と同じなら周りを一度に開く（chord）
   - 雷でないマスを全部開けたら成功。雷を開けたら失敗
   ============================================================ */

export const LEVELS = {
  easy: { id: "easy", label: "初级", w: 9, h: 9, mines: 10 },
  medium: { id: "medium", label: "中级", w: 16, h: 16, mines: 40 },
  hard: { id: "hard", label: "高级", w: 16, h: 30, mines: 99 },
};
export const LEVEL_IDS = ["easy", "medium", "hard"];

export function neighbors(w, h, i) {
  const x = i % w;
  const y = Math.floor(i / w);
  const out = [];
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      if (!dx && !dy) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h) out.push(ny * w + nx);
    }
  }
  return out;
}

export function createGame(levelId = "easy") {
  const lv = LEVELS[levelId] || LEVELS.easy;
  const cells = Array.from({ length: lv.w * lv.h }, () => ({ mine: false, adj: 0, open: false, flag: false }));
  return { level: lv.id, w: lv.w, h: lv.h, mines: lv.mines, cells, status: "ready", exploded: -1, opened: 0 };
}

/** 雷の位置を決めて数字を数える（safe のマスには置かない） */
export function placeMines(state, positions) {
  const cells = state.cells.map((c) => ({ ...c, mine: false, adj: 0 }));
  positions.forEach((i) => {
    cells[i].mine = true;
  });
  cells.forEach((c, i) => {
    c.adj = neighbors(state.w, state.h, i).filter((j) => cells[j].mine).length;
  });
  return { ...state, cells, status: "playing" };
}

/** 最初に開けたマス first とその周りを避けて、雷をまぜて置く位置 */
export function randomMinePositions(state, first, rand = Math.random) {
  const avoid = new Set([first, ...neighbors(state.w, state.h, first)]);
  let pool = state.cells.map((_, i) => i).filter((i) => !avoid.has(i));
  // 盤面が小さく避けきれないときは、最初のマスだけ避ける
  if (pool.length < state.mines) pool = state.cells.map((_, i) => i).filter((i) => i !== first);
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, state.mines);
}

function finishCheck(state) {
  const safe = state.w * state.h - state.mines;
  if (state.status === "playing" && state.opened >= safe) {
    // 成功したら残りの雷に旗を立てて見せる
    const cells = state.cells.map((c) => (c.mine ? { ...c, flag: true } : c));
    return { ...state, cells, status: "won" };
  }
  return state;
}

/** i を開ける（0 なら広げる）。雷なら失敗 */
function openCells(state, start) {
  const cells = state.cells.slice();
  let opened = state.opened;
  const stack = [...start];
  let exploded = -1;
  while (stack.length) {
    const i = stack.pop();
    const c = cells[i];
    if (c.open || c.flag) continue;
    cells[i] = { ...c, open: true };
    if (c.mine) {
      exploded = i;
      continue;
    }
    opened += 1;
    if (c.adj === 0) neighbors(state.w, state.h, i).forEach((j) => !cells[j].open && !cells[j].flag && stack.push(j));
  }
  if (exploded >= 0) {
    // 失敗：雷を全部見せる
    const shown = cells.map((c) => (c.mine && !c.flag ? { ...c, open: true } : c));
    return { ...state, cells: shown, opened, status: "lost", exploded };
  }
  return finishCheck({ ...state, cells, opened });
}

/** マスを開ける。最初の 1 回で雷を置く。開いている数字なら chord */
export function reveal(state, i, rand = Math.random) {
  if (state.status === "won" || state.status === "lost") return state;
  let s = state;
  if (s.status === "ready") s = placeMines(s, randomMinePositions(s, i, rand));
  const c = s.cells[i];
  if (!c || c.flag) return s;
  if (c.open) return chord(s, i);
  return openCells(s, [i]);
}

/** 数字のマスの周りの旗がその数字と同じなら、旗のない周りを一度に開ける */
export function chord(state, i) {
  if (state.status !== "playing") return state;
  const c = state.cells[i];
  if (!c || !c.open || c.adj === 0) return state;
  const around = neighbors(state.w, state.h, i);
  const flags = around.filter((j) => state.cells[j].flag).length;
  if (flags !== c.adj) return state;
  const targets = around.filter((j) => !state.cells[j].open && !state.cells[j].flag);
  if (!targets.length) return state;
  return openCells(state, targets);
}

/** 旗を立てる・外す（開いたマスには立てない） */
export function toggleFlag(state, i) {
  if (state.status === "won" || state.status === "lost") return state;
  const c = state.cells[i];
  if (!c || c.open) return state;
  const cells = state.cells.slice();
  cells[i] = { ...c, flag: !c.flag };
  return { ...state, cells };
}

export function flagCount(state) {
  return state.cells.filter((c) => c.flag).length;
}

/** 記録に残す 1 局の結果 */
export function gameResult(state, ms, at = Date.now()) {
  return { score: 0, win: state.status === "won", ms: Math.round(ms), at };
}
