/* ============================================================
   休闲 → 俄罗斯方块（落ちものパズル）のロジック（v1.85.0〜）

   画面にも時計にも触らない純粋な関数だけ（Node のテスト `npm run test:leisure` で確かめる）。
   状態はふつうのオブジェクトで、操作ごとに新しい状態を返す（元は変えない）。

   - 盤面 10 列 × 20 行。board[y][x] は空なら null、埋まっていればブロックの種類（"I" など）
     出たばかりのブロックは盤面より上（y < 0）にはみ出してよい。
   - 7 種（I O T S Z J L）を 7 個 1 袋でまぜて順に出す（同じ形が続きすぎない）
   - 回転は 4 向き。壁や床に当たったら少しずらして試す（壁蹴り。よく使われる表どおり）
   - 得点：1〜4 行消し＝100・300・500・800 × レベル、ソフトドロップ 1 点／マス、ハードドロップ 2 点／マス
   - レベル：10 行消すごとに 1 上がる（はじめは 1）。上がるほど落ちるのが速い
   - 着地してから 0.5 秒で固定（動かすと待ち直し。ただし 15 回まで）
   - ホールド：今のブロックを取っておく（1 個のブロックにつき 1 回）
   名前・ロゴ・色は自作（商標の名前や公式のデザインは使わない）。
   ============================================================ */

export const COLS = 10;
export const ROWS = 20;
export const KINDS = ["I", "O", "T", "S", "Z", "J", "L"];
/** 次のブロックを何個先まで見せるか */
export const PREVIEW = 3;
/** 着地してから固定するまで（ms） */
export const LOCK_DELAY = 500;
/** 着地中に動かして固定を待ち直せる回数 */
export const MAX_LOCK_RESETS = 15;
export const LINES_PER_LEVEL = 10;
export const MAX_LEVEL = 20;
export const LINE_SCORES = [0, 100, 300, 500, 800];

/* 各形の 4 向き（0：出たとき、1：右回り、2：逆さ、3：左回り）。[x, y] は形の箱の中の位置 */
const SHAPES = {
  I: [
    [[0, 1], [1, 1], [2, 1], [3, 1]],
    [[2, 0], [2, 1], [2, 2], [2, 3]],
    [[0, 2], [1, 2], [2, 2], [3, 2]],
    [[1, 0], [1, 1], [1, 2], [1, 3]],
  ],
  O: [
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [2, 1]],
  ],
  T: [
    [[1, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [2, 1], [1, 2]],
    [[0, 1], [1, 1], [2, 1], [1, 2]],
    [[1, 0], [0, 1], [1, 1], [1, 2]],
  ],
  S: [
    [[1, 0], [2, 0], [0, 1], [1, 1]],
    [[1, 0], [1, 1], [2, 1], [2, 2]],
    [[1, 1], [2, 1], [0, 2], [1, 2]],
    [[0, 0], [0, 1], [1, 1], [1, 2]],
  ],
  Z: [
    [[0, 0], [1, 0], [1, 1], [2, 1]],
    [[2, 0], [1, 1], [2, 1], [1, 2]],
    [[0, 1], [1, 1], [1, 2], [2, 2]],
    [[1, 0], [0, 1], [1, 1], [0, 2]],
  ],
  J: [
    [[0, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [2, 0], [1, 1], [1, 2]],
    [[0, 1], [1, 1], [2, 1], [2, 2]],
    [[1, 0], [1, 1], [0, 2], [1, 2]],
  ],
  L: [
    [[2, 0], [0, 1], [1, 1], [2, 1]],
    [[1, 0], [1, 1], [1, 2], [2, 2]],
    [[0, 1], [1, 1], [2, 1], [0, 2]],
    [[0, 0], [1, 0], [1, 1], [1, 2]],
  ],
};

/* 壁蹴り：回転できないとき順に試すずらし [dx, dy]（dy は下が正）。キーは「元の向き>新しい向き」 */
const KICKS_JLSTZ = {
  "0>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "1>0": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "1>2": [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
  "2>1": [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "2>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
  "3>2": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "3>0": [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "0>3": [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
};
const KICKS_I = {
  "0>1": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "1>0": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "1>2": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
  "2>1": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "2>3": [[0, 0], [2, 0], [-1, 0], [2, -1], [-1, 2]],
  "3>2": [[0, 0], [-2, 0], [1, 0], [-2, 1], [1, -2]],
  "3>0": [[0, 0], [1, 0], [-2, 0], [1, 2], [-2, -1]],
  "0>3": [[0, 0], [-1, 0], [2, 0], [-1, -2], [2, 1]],
};

/** その形・向きの 4 マス（箱の中の位置） */
export function shapeCells(kind, rot = 0) {
  return SHAPES[kind][((rot % 4) + 4) % 4];
}

/** 盤面の上のマス [x, y] の一覧 */
export function pieceCells(piece) {
  return shapeCells(piece.kind, piece.rot).map(([x, y]) => [piece.x + x, piece.y + y]);
}

export function emptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

/** 0 以上 1 未満を返す、種から決まる乱数（テストで同じ並びを出すため） */
export function seededRandom(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 7 種を 1 つずつまぜた袋 */
export function newBag(rand = Math.random) {
  const bag = KINDS.slice();
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag;
}

/** 盤面に置けるか（壁・床・埋まったマスに重ならない。上へのはみ出しはよい） */
export function fits(board, piece) {
  return pieceCells(piece).every(([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || board[y][x] === null));
}

/** 出たばかりのブロックの位置（上の真ん中。I は 1 行上から出るので盤面の一番上の行に横一列） */
export function spawnPiece(kind) {
  return { kind, rot: 0, x: 3, y: kind === "I" ? -1 : 0 };
}

/** 1 マス落ちる時間（ms）。レベルが上がるほど速い（下限 30ms） */
export function gravityMs(level) {
  const l = Math.max(1, Math.min(MAX_LEVEL, level));
  return Math.max(30, Math.round(Math.pow(0.8 - (l - 1) * 0.007, l - 1) * 1000));
}

export function levelFor(lines, startLevel = 1) {
  return Math.min(MAX_LEVEL, startLevel + Math.floor(lines / LINES_PER_LEVEL));
}

export function lineClearScore(count, level) {
  return (LINE_SCORES[count] || 0) * level;
}

/** そろった行を消して上を下ろす。{ board, cleared: 消した行の番号（上から） } */
export function clearLines(board) {
  const cleared = [];
  const kept = [];
  board.forEach((row, y) => {
    if (row.every((c) => c !== null)) cleared.push(y);
    else kept.push(row.slice());
  });
  const fresh = Array.from({ length: cleared.length }, () => Array(COLS).fill(null));
  return { board: [...fresh, ...kept], cleared };
}

/** 新しいゲーム。rand を渡すとブロックの並びが決まる */
export function createGame({ rand = Math.random, startLevel = 1 } = {}) {
  const queue = [...newBag(rand), ...newBag(rand)];
  const first = queue.shift();
  const state = {
    board: emptyBoard(),
    piece: spawnPiece(first),
    queue,
    hold: null,
    canHold: true,
    score: 0,
    lines: 0,
    level: startLevel,
    startLevel,
    pieces: 1,
    status: "playing", // playing | paused | over
    fallAcc: 0, // 前に落ちてからの時間
    lockAcc: 0, // 着地してからの時間
    lockResets: 0,
    lastClear: null, // 直前に消した行 { count, at: 何個目のブロックで }
    elapsed: 0,
    rand,
  };
  return state;
}

function withQueue(state) {
  if (state.queue.length > 7) return state.queue;
  return [...state.queue, ...newBag(state.rand)];
}

/** 次のブロックを出す。置けなければゲームオーバー */
function spawnNext(state, kind = null) {
  let queue = state.queue;
  let next = kind;
  if (!next) {
    queue = withQueue(state);
    next = queue[0];
    queue = queue.slice(1);
  }
  const piece = spawnPiece(next);
  const s = { ...state, queue, piece, fallAcc: 0, lockAcc: 0, lockResets: 0 };
  if (!fits(s.board, piece)) return { ...s, status: "over" };
  return s;
}

export function isGrounded(state) {
  return !fits(state.board, { ...state.piece, y: state.piece.y + 1 });
}

/** 動かしたあと：着地中なら固定の待ちをやり直す（回数に上限） */
function afterMove(prev, next) {
  if (!isGrounded(next)) return { ...next, lockAcc: 0 };
  if (prev.lockResets >= MAX_LOCK_RESETS) return next;
  return { ...next, lockAcc: 0, lockResets: prev.lockResets + 1 };
}

const playing = (s) => s && s.status === "playing";

/** 左右に 1 マス（dx は -1 か 1）。動けなければ同じ状態を返す */
export function move(state, dx) {
  if (!playing(state)) return state;
  const piece = { ...state.piece, x: state.piece.x + dx };
  if (!fits(state.board, piece)) return state;
  return afterMove(state, { ...state, piece });
}

/** 回転（dir 1＝右回り、-1＝左回り）。壁蹴りを順に試す */
export function rotate(state, dir = 1) {
  if (!playing(state)) return state;
  const p = state.piece;
  if (p.kind === "O") return state;
  const from = p.rot;
  const to = (((from + dir) % 4) + 4) % 4;
  const table = p.kind === "I" ? KICKS_I : KICKS_JLSTZ;
  const kicks = table[`${from}>${to}`] || [[0, 0]];
  for (const [dx, dy] of kicks) {
    const piece = { ...p, rot: to, x: p.x + dx, y: p.y + dy };
    if (fits(state.board, piece)) return afterMove(state, { ...state, piece });
  }
  return state;
}

/** 置き場所（いちばん下まで落とした位置）。ゴースト表示にも使う */
export function dropPosition(state) {
  let piece = state.piece;
  while (fits(state.board, { ...piece, y: piece.y + 1 })) piece = { ...piece, y: piece.y + 1 };
  return piece;
}

/** ブロックを盤面に固定し、行を消して得点し、次を出す */
export function lockPiece(state) {
  const cells = pieceCells(state.piece);
  // 全部が盤面の外（上）で固定された＝積み上がりすぎ
  if (cells.every(([, y]) => y < 0)) return { ...state, status: "over" };
  const board = state.board.map((r) => r.slice());
  cells.forEach(([x, y]) => {
    if (y >= 0) board[y][x] = state.piece.kind;
  });
  const { board: after, cleared } = clearLines(board);
  const lines = state.lines + cleared.length;
  const score = state.score + lineClearScore(cleared.length, state.level);
  const level = levelFor(lines, state.startLevel);
  const s = {
    ...state,
    board: after,
    lines,
    score,
    level,
    canHold: true,
    pieces: state.pieces + 1,
    lastClear: cleared.length ? { count: cleared.length, rows: cleared, piece: state.pieces } : state.lastClear,
  };
  // 一部が上にはみ出したまま固定し、何も消えなかったときも終わり
  if (!cleared.length && cells.some(([, y]) => y < 0)) return { ...s, status: "over" };
  return spawnNext(s);
}

/** 1 マス下へ（ソフトドロップ。1 点）。着地していたら何もしない（固定は時間で） */
export function softDrop(state) {
  if (!playing(state)) return state;
  const piece = { ...state.piece, y: state.piece.y + 1 };
  if (!fits(state.board, piece)) return state;
  return { ...state, piece, score: state.score + 1, fallAcc: 0, lockAcc: 0 };
}

/** 一気に下まで落として固定（2 点／マス） */
export function hardDrop(state) {
  if (!playing(state)) return state;
  const piece = dropPosition(state);
  const dist = piece.y - state.piece.y;
  return lockPiece({ ...state, piece, score: state.score + dist * 2 });
}

/** ホールド：今のブロックを取っておき、取ってあったもの（なければ次）を出す */
export function holdPiece(state) {
  if (!playing(state) || !state.canHold) return state;
  const cur = state.piece.kind;
  const s = { ...state, hold: cur, canHold: false };
  return state.hold ? spawnNext(s, state.hold) : spawnNext(s);
}

/** 時間を進める（ms）。落下と着地後の固定 */
export function tick(state, dt) {
  if (!playing(state)) return state;
  let s = { ...state, elapsed: state.elapsed + dt };
  if (isGrounded(s)) {
    const lockAcc = s.lockAcc + dt;
    if (lockAcc >= LOCK_DELAY) return lockPiece(s);
    return { ...s, lockAcc, fallAcc: 0 };
  }
  let fallAcc = s.fallAcc + dt;
  const g = gravityMs(s.level);
  while (fallAcc >= g) {
    fallAcc -= g;
    const piece = { ...s.piece, y: s.piece.y + 1 };
    if (!fits(s.board, piece)) {
      fallAcc = 0;
      break;
    }
    s = { ...s, piece };
  }
  return { ...s, fallAcc };
}

export function pause(state) {
  return playing(state) ? { ...state, status: "paused" } : state;
}

export function resume(state) {
  return state && state.status === "paused" ? { ...state, status: "playing" } : state;
}

/** 次に出るブロック（見せる分） */
export function nextKinds(state, n = PREVIEW) {
  // 出したあとは 7 個より多く並べてあるので、ここで乱数は使わない
  return state.queue.slice(0, n);
}

/** 記録に残す 1 局の結果 */
export function gameResult(state, at = Date.now()) {
  return { score: state.score, lines: state.lines, level: state.level, ms: Math.round(state.elapsed), at };
}
