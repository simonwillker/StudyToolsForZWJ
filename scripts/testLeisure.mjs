/* ============================================================
   休闲（v1.89.0〜）のテスト：俄罗斯方块のロジックと記録

   - ZY・Guest だけが休闲を開ける（ZWJ は開けない）。記録 leisureGamesV1 は勉強者ごと・GitHub 同期の対象
   - 7 種が 1 袋ずつ出る・移動と壁・回転と壁蹴り・ライン消去と得点・レベルと落下速度
   - ソフトドロップ・ハードドロップの点・ゴースト（落ちる先）・ホールド（1 個に 1 回）・着地後の固定
   - 暂停中は動かない・積み上がるとゲームオーバー
   - 記録：最高分 TOP 10・最近 20 局、同期で合わせても最高分が消えない、バックアップ
   ============================================================ */

import assert from "node:assert/strict";
import { register } from "node:module";

// src は拡張子なしで import しているので、テストでは .js を補う（testCapcut.mjs と同じ）
register(
  "data:text/javascript," +
    encodeURIComponent(`
      export async function resolve(spec, ctx, next) {
        if ((spec.startsWith("./") || spec.startsWith("../")) && !/\\.[a-z]+$/.test(spec)) {
          try { return await next(spec + ".js", ctx); } catch (e) { /* fallthrough */ }
        }
        return next(spec, ctx);
      }
    `)
);

const { canUseApp, learnerKey } = await import("../src/learner.js");
const { parseRecordKey } = await import("../src/cloudSync.js");
const { mergeRecordValue } = await import("../src/syncMerge.js");
const B = await import("../src/leisure/blocksCore.js");
const R = await import("../src/leisure/records.js");
const { GAMES } = await import("../src/leisure/games.js");
const G = await import("../src/leisure/g2048Core.js");
const M = await import("../src/leisure/minesCore.js");
const W = await import("../src/leisure/gomokuCore.js");
const L = await import("../src/leisure/warlordsCore.js");
const LD = await import("../src/leisure/warlordsData.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), map: m };
}

/** 文字の絵から盤面を作る（下の行にそろえる）。"." は空、ほかは "X" で埋める */
function boardFrom(lines) {
  const board = B.emptyBoard();
  const top = B.ROWS - lines.length;
  lines.forEach((line, i) => {
    [...line].forEach((ch, x) => {
      if (ch !== ".") board[top + i][x] = "X";
    });
  });
  return board;
}

/** 決まったブロックで始める */
function gameWith(kind, board = B.emptyBoard(), extra = {}) {
  const g = B.createGame({ rand: B.seededRandom(7) });
  return { ...g, board, piece: B.spawnPiece(kind), ...extra };
}

const cellsKey = (p) => B.pieceCells(p).map(([x, y]) => `${x},${y}`).sort().join(" ");

console.log("\n休闲（俄罗斯方块）のテスト\n");

test("休闲は ZY・Guest だけ（ZWJ は開けない）", () => {
  assert.equal(canUseApp("ZY", "leisure"), true);
  assert.equal(canUseApp("Guest", "leisure"), true);
  assert.equal(canUseApp("ZWJ", "leisure"), false);
});

test("記録 leisureGamesV1 は勉強者ごと・GitHub 同期の対象", () => {
  assert.equal(learnerKey(R.LEISURE_KEY, "ZY"), "leisureGamesV1::ZY");
  assert.deepEqual(parseRecordKey("leisureGamesV1::ZY"), { base: "leisureGamesV1", learner: "ZY" });
});

test("ゲームの一覧：俄罗斯方块・2048・扫雷・五子棋、商標の名前は使わない", () => {
  assert.deepEqual(GAMES.map((g) => g.id), ["blocks", "g2048", "mines", "gomoku", "warlords"]);
  assert.equal(GAMES[0].title, "俄罗斯方块");
  GAMES.forEach((g) => assert.ok(!/tetris/i.test(JSON.stringify(g)), g.id));
});

test("7 種が 7 個ずつの袋で 1 回ずつ出る", () => {
  const rand = B.seededRandom(42);
  for (let i = 0; i < 20; i += 1) assert.deepEqual(B.newBag(rand).slice().sort(), B.KINDS.slice().sort());
  // 出たブロック＋並んでいる順（固定して次を出しても袋の区切りは変わらない）
  let g = B.createGame({ rand: B.seededRandom(3) });
  const seen = [g.piece.kind, ...g.queue];
  g = B.hardDrop(g);
  assert.equal(g.piece.kind, seen[1]);
  assert.deepEqual(seen.slice(0, 7).sort(), B.KINDS.slice().sort());
  assert.deepEqual(seen.slice(7, 14).sort(), B.KINDS.slice().sort());
});

test("同じ種なら同じ並び（乱数を渡せる）", () => {
  const a = B.createGame({ rand: B.seededRandom(9) });
  const b = B.createGame({ rand: B.seededRandom(9) });
  assert.equal(a.piece.kind, b.piece.kind);
  assert.deepEqual(a.queue, b.queue);
  assert.equal(B.nextKinds(a).length, B.PREVIEW);
});

test("各形は 4 マス・4 向き", () => {
  B.KINDS.forEach((k) => {
    for (let r = 0; r < 4; r += 1) assert.equal(B.shapeCells(k, r).length, 4, `${k}${r}`);
  });
});

test("出たブロックは上の真ん中に、盤面の中に収まる", () => {
  B.KINDS.forEach((k) => {
    const cells = B.pieceCells(B.spawnPiece(k));
    cells.forEach(([x, y]) => {
      assert.ok(x >= 3 && x <= 6, `${k} x=${x}`);
      assert.ok(y >= 0 && y <= 1, `${k} y=${y}`);
    });
  });
});

test("左右の移動は壁で止まる", () => {
  let g = gameWith("O");
  for (let i = 0; i < 10; i += 1) g = B.move(g, -1);
  assert.equal(Math.min(...B.pieceCells(g.piece).map(([x]) => x)), 0);
  const same = B.move(g, -1);
  assert.equal(same, g, "動けないときは同じ状態");
  for (let i = 0; i < 10; i += 1) g = B.move(g, 1);
  assert.equal(Math.max(...B.pieceCells(g.piece).map(([x]) => x)), B.COLS - 1);
});

test("埋まったマスにはぶつかる（衝突）", () => {
  const board = B.emptyBoard();
  board[1][2] = "X";
  const g = gameWith("T", board); // T は (4,0) (3,1) (4,1) (5,1)
  assert.equal(B.fits(board, g.piece), true);
  const left = B.move(g, -1); // (2,1) は埋まっている
  assert.equal(left, g);
  assert.equal(B.fits(board, { ...g.piece, y: B.ROWS - 1 }), false, "床の下には出られない");
  assert.equal(B.fits(board, { ...g.piece, y: -1 }), true, "上へのはみ出しはよい");
});

test("回転：右回り 4 回で元の向き、左回りは逆", () => {
  let g = gameWith("T", B.emptyBoard(), { piece: { kind: "T", rot: 0, x: 4, y: 8 } });
  const start = cellsKey(g.piece);
  const r1 = B.rotate(g, 1);
  assert.equal(r1.piece.rot, 1);
  assert.equal(B.rotate(r1, -1).piece.rot, 0);
  assert.equal(cellsKey(B.rotate(r1, -1).piece), start);
  for (let i = 0; i < 4; i += 1) g = B.rotate(g, 1);
  assert.equal(cellsKey(g.piece), start);
  const o = gameWith("O");
  assert.equal(B.rotate(o, 1), o, "O は回さない");
});

test("壁蹴り：壁ぎわの縦の I を回すと内側にずれて横になる", () => {
  // 縦の I（向き 1：箱の 2 列目）を右の壁につける
  let g = gameWith("I", B.emptyBoard(), { piece: { kind: "I", rot: 1, x: 7, y: 5 } });
  assert.deepEqual([...new Set(B.pieceCells(g.piece).map(([x]) => x))], [9]);
  g = B.rotate(g, 1);
  assert.equal(g.piece.rot, 2, "回せた");
  const xs = B.pieceCells(g.piece).map(([x]) => x);
  assert.ok(Math.max(...xs) <= B.COLS - 1 && Math.min(...xs) >= 0, "盤面の中");
});

test("壁蹴り：左の壁ぎわの T も回せる・どこにも入らなければ回らない", () => {
  const g = gameWith("T", B.emptyBoard(), { piece: { kind: "T", rot: 1, x: -1, y: 5 } }); // 縦向きで左の壁につけた T
  assert.ok(B.fits(g.board, g.piece));
  assert.equal(B.fits(g.board, { ...g.piece, rot: 2 }), false, "その場では回せない");
  const r = B.rotate(g, 1);
  assert.equal(r.piece.rot, 2);
  assert.equal(r.piece.x, 0, "1 マス右へずらして回した");
  assert.ok(B.fits(r.board, r.piece));
  // 周りが全部埋まっていると回らない
  const full = B.emptyBoard().map((row) => row.map(() => "X"));
  const pocket = { kind: "T", rot: 0, x: 3, y: 10 };
  B.pieceCells(pocket).forEach(([x, y]) => (full[y][x] = null));
  const boxed = { ...gameWith("T", full), piece: pocket };
  assert.ok(B.fits(full, pocket));
  assert.equal(B.rotate(boxed, 1), boxed);
});

test("ライン消去：そろった行だけ消えて上が下りる", () => {
  const board = boardFrom(["X.........", "XXXXXXXXXX", ".X.X.X.X.X", "XXXXXXXXXX"]);
  const { board: after, cleared } = B.clearLines(board);
  assert.deepEqual(cleared, [B.ROWS - 3, B.ROWS - 1]);
  assert.equal(after.length, B.ROWS);
  assert.deepEqual(after[B.ROWS - 1].map((c) => (c ? "X" : ".")).join(""), ".X.X.X.X.X");
  assert.deepEqual(after[B.ROWS - 2].map((c) => (c ? "X" : ".")).join(""), "X.........");
  assert.ok(after[0].every((c) => c === null));
});

test("得点：1〜4 行＝100・300・500・800 × レベル", () => {
  assert.equal(B.lineClearScore(1, 1), 100);
  assert.equal(B.lineClearScore(2, 1), 300);
  assert.equal(B.lineClearScore(3, 2), 1000);
  assert.equal(B.lineClearScore(4, 3), 2400);
  assert.equal(B.lineClearScore(0, 5), 0);
});

test("I を縦に落として 4 行消し（ハードドロップの点も入る）", () => {
  const rows = Array(4).fill("XXXXXXXXX.");
  const g0 = gameWith("I", boardFrom(rows), { piece: { kind: "I", rot: 1, x: 7, y: 0 } }); // 縦の I が x=9
  const dist = B.dropPosition(g0).y - g0.piece.y;
  const g = B.hardDrop(g0);
  assert.equal(g.lines, 4);
  assert.equal(g.score, 800 + dist * 2);
  assert.ok(g.board.every((row) => row.every((c) => c === null)), "盤面は空");
  assert.equal(g.status, "playing");
  assert.equal(g.pieces, 2);
});

test("ソフトドロップは 1 点／マス、着地していたら動かない", () => {
  let g = gameWith("O");
  g = B.softDrop(g);
  assert.equal(g.score, 1);
  assert.equal(g.piece.y, 1);
  const bottom = { ...g, piece: B.dropPosition(g) };
  assert.equal(B.softDrop(bottom), bottom);
});

test("ゴースト：落ちる先はいちばん下か、埋まったマスの上", () => {
  const g = gameWith("O");
  assert.equal(Math.max(...B.pieceCells(B.dropPosition(g)).map(([, y]) => y)), B.ROWS - 1);
  const board = B.emptyBoard();
  board[10][4] = "X";
  const g2 = gameWith("O", board);
  assert.equal(Math.max(...B.pieceCells(B.dropPosition(g2)).map(([, y]) => y)), 9);
});

test("ホールド：取っておき、次は入れかえ。1 個のブロックで 1 回だけ", () => {
  let g = B.createGame({ rand: B.seededRandom(5) });
  const first = g.piece.kind;
  const second = g.queue[0];
  g = B.holdPiece(g);
  assert.equal(g.hold, first);
  assert.equal(g.piece.kind, second);
  assert.equal(g.canHold, false);
  assert.equal(B.holdPiece(g), g, "続けてはできない");
  g = B.hardDrop(g);
  assert.equal(g.canHold, true, "固定したらまたできる");
  const cur = g.piece.kind;
  g = B.holdPiece(g);
  assert.equal(g.piece.kind, first, "取ってあったものが出る");
  assert.equal(g.hold, cur);
});

test("落下：時間がたつと 1 マス落ち、着地して 0.5 秒で固定", () => {
  let g = gameWith("O");
  const ms = B.gravityMs(1);
  g = B.tick(g, ms - 1);
  assert.equal(g.piece.y, 0);
  g = B.tick(g, 1);
  assert.equal(g.piece.y, 1);
  g = { ...g, piece: B.dropPosition(g) };
  g = B.tick(g, B.LOCK_DELAY - 1);
  assert.equal(g.pieces, 1, "まだ固定しない");
  g = B.tick(g, 1);
  assert.equal(g.pieces, 2, "固定して次のブロック");
  assert.equal(g.board[B.ROWS - 1][4], "O");
});

test("着地中に動かすと固定を待ち直す（15 回まで）", () => {
  let g = gameWith("T");
  g = { ...g, piece: B.dropPosition(g) };
  g = B.tick(g, B.LOCK_DELAY - 10);
  g = B.move(g, 1);
  assert.equal(g.lockAcc, 0);
  assert.equal(g.lockResets, 1);
  g = { ...g, lockResets: B.MAX_LOCK_RESETS };
  const before = B.tick(g, 100);
  const moved = B.move(before, -1);
  assert.equal(moved.lockAcc, before.lockAcc, "上限を超えたら待ち直さない");
});

test("レベル：10 行ごとに上がり、上がるほど速く落ちる", () => {
  assert.equal(B.levelFor(0), 1);
  assert.equal(B.levelFor(9), 1);
  assert.equal(B.levelFor(10), 2);
  assert.equal(B.levelFor(35), 4);
  assert.equal(B.levelFor(9999), B.MAX_LEVEL);
  for (let l = 1; l < B.MAX_LEVEL; l += 1) assert.ok(B.gravityMs(l + 1) <= B.gravityMs(l), `level ${l}`);
  assert.ok(B.gravityMs(1) >= 900 && B.gravityMs(1) <= 1000);
  assert.ok(B.gravityMs(B.MAX_LEVEL) >= 30);
  // 9 行消したあとに 1 行消すとレベル 2
  const g0 = gameWith("I", boardFrom(["XXXXXXXXX."]), { piece: { kind: "I", rot: 1, x: 7, y: 0 }, lines: 9 });
  const g = B.hardDrop(g0);
  assert.equal(g.lines, 10);
  assert.equal(g.level, 2);
});

test("暂停中は動かず時間も進まない、再開で戻る", () => {
  let g = B.pause(gameWith("T"));
  assert.equal(g.status, "paused");
  assert.equal(B.move(g, 1), g);
  assert.equal(B.rotate(g, 1), g);
  assert.equal(B.hardDrop(g), g);
  assert.equal(B.holdPiece(g), g);
  assert.equal(B.tick(g, 5000), g);
  g = B.resume(g);
  assert.equal(g.status, "playing");
});

test("積み上がって次のブロックが出せないとゲームオーバー", () => {
  // 上の 2 行だけ空けて、下は 1 列だけ空けて埋めておく（行はそろわない）
  const board = B.emptyBoard();
  for (let y = 2; y < B.ROWS; y += 1) for (let x = 0; x < B.COLS; x += 1) board[y][x] = x === 0 ? null : "X";
  let g = gameWith("O", board);
  g = B.hardDrop(g); // O は一番上の 2 行に置かれ、次のブロックの出る場所がない
  assert.equal(g.status, "over");
  assert.equal(B.move(g, 1), g);
  const r = B.gameResult(g, 1000);
  assert.deepEqual(Object.keys(r).sort(), ["at", "level", "lines", "ms", "score"]);
});

test("最後まで遊ぶとかならず終わる（ハードドロップだけ）", () => {
  let g = B.createGame({ rand: B.seededRandom(11) });
  let n = 0;
  while (g.status === "playing" && n < 500) {
    g = B.hardDrop(g);
    n += 1;
  }
  assert.equal(g.status, "over");
  assert.ok(n < 100);
});

/* ---------- 記録 ---------- */

const res = (score, at, extra = {}) => ({ score, lines: Math.floor(score / 100), level: 1, ms: 60000, at, ...extra });

test("記録：最高分 TOP 10 は得点順、最近 20 局は新しい順", () => {
  let s = R.emptyState();
  for (let i = 1; i <= 25; i += 1) s = R.addResult(s, "blocks", res(i * 10, 1000 + i));
  const g = s.games.blocks;
  assert.equal(g.top.length, R.TOP_MAX);
  assert.equal(g.recent.length, R.RECENT_MAX);
  assert.equal(g.top[0].score, 250);
  assert.equal(g.recent[0].at, 1025);
  assert.equal(R.bestScore(s, "blocks"), 250);
  assert.equal(R.bestScore(s, "other"), 0);
  assert.equal(R.rankOf(s, "blocks", res(240, 1024)), 2);
  assert.equal(R.rankOf(s, "blocks", res(10, 1001)), null);
});

test("記録は勉強者ごとに保存・読み込み、壊れた値は無視", () => {
  const st = memStorage();
  const s = R.addResult(R.emptyState(), "blocks", res(500, 2000));
  R.saveState(s, st, "ZY");
  assert.ok(st.map.has("leisureGamesV1::ZY"));
  assert.equal(R.bestScore(R.loadState(st, "ZY"), "blocks"), 500);
  assert.equal(R.bestScore(R.loadState(st, "Guest"), "blocks"), 0);
  st.setItem("leisureGamesV1::Guest", "{broken");
  assert.deepEqual(R.loadState(st, "Guest"), R.emptyState());
  const odd = R.normalizeState({ games: { blocks: { top: [{ score: -1, at: 1 }, { score: "x" }, null], recent: "no" } } });
  assert.deepEqual(odd, R.emptyState());
});

test("GitHub 同期で 2 台の記録を合わせても最高分が消えない", () => {
  const base = R.addResult(R.emptyState(), "blocks", res(100, 1000));
  const ipad = R.addResult(base, "blocks", res(9000, 2000));
  const phone = R.addResult(base, "blocks", res(300, 3000));
  const merged = mergeRecordValue("leisureGamesV1", JSON.stringify(base), JSON.stringify(ipad), JSON.stringify(phone), "remote");
  const s = R.normalizeState(JSON.parse(merged));
  assert.equal(R.bestScore(s, "blocks"), 9000);
  assert.deepEqual(s.games.blocks.recent.map((r) => r.at), [3000, 2000, 1000]);
});

test("バックアップ：書き出し→読み込みで合わせる、ほかの形式は断る", () => {
  const a = R.addResult(R.emptyState(), "blocks", res(700, 1000));
  const b = R.addResult(R.emptyState(), "blocks", res(200, 2000));
  const text = JSON.stringify(R.buildBackup(a, "ZY", new Date("2026-12-15T00:00:00Z")));
  const p = R.parseBackup(text);
  assert.equal(p.ok, true);
  const m = R.mergeStates(b, p.state);
  assert.equal(R.bestScore(m, "blocks"), 700);
  assert.equal(m.games.blocks.recent.length, 2);
  assert.equal(R.mergeStates(m, m).games.blocks.recent.length, 2, "同じ記録は重ねない");
  assert.equal(R.parseBackup("x").ok, false);
  assert.equal(R.parseBackup(JSON.stringify({ format: "capcut-study-backup" })).ok, false);
  assert.match(R.backupFileName(new Date(2026, 11, 5)), /^leisure-games-20261205\.json$/);
});

test("表示：遊んだ時間", () => {
  assert.equal(R.formatDuration(5000), "5秒");
  assert.equal(R.formatDuration(125000), "2分05秒");
});

/* ---------- 2048 ---------- */

test("2048：1 行を寄せて合わせる（1 回の手で同じマスは 1 回だけ）", () => {
  assert.deepEqual(G.slideRow([2, 2, 0, 0]).row, [4, 0, 0, 0]);
  assert.deepEqual(G.slideRow([2, 2, 2, 2]).row, [4, 4, 0, 0]);
  assert.deepEqual(G.slideRow([4, 4, 8, 0]).row, [8, 8, 0, 0], "合わさった 8 とすでにある 8 は合わさない");
  assert.deepEqual(G.slideRow([2, 0, 2, 4]).row, [4, 4, 0, 0]);
  assert.deepEqual(G.slideRow([2, 2, 2, 0]).row, [4, 2, 0, 0], "左から順に合わさる");
  assert.equal(G.slideRow([2, 2, 4, 4]).gained, 12);
  assert.equal(G.slideRow([2, 4, 8, 16]).moved, false);
});

test("2048：上下左右に寄せる", () => {
  const g = [2, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0];
  assert.deepEqual(G.slide(g, "left").grid.slice(0, 4), [4, 0, 0, 0]);
  assert.deepEqual(G.slide(g, "right").grid.slice(0, 4), [0, 0, 0, 4]);
  const up = G.slide(g, "up").grid;
  assert.deepEqual([up[0], up[4], up[8], up[12]], [4, 2, 0, 0]);
  const down = G.slide(g, "down").grid;
  assert.deepEqual([down[0], down[4], down[8], down[12]], [0, 0, 2, 4]);
  assert.equal(G.slide(g, "left").gained, 4);
});

test("2048：始めは 2 つ、動いたら 1 つ増えて得点、動かなければ何も変わらない", () => {
  const rand = B.seededRandom(1);
  const s0 = G.createGame({ rand });
  assert.equal(s0.grid.filter((v) => v).length, 2);
  const fixed = { ...s0, grid: [2, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  const s1 = G.move(fixed, "left", rand);
  assert.equal(s1.score, 4);
  assert.equal(s1.moves, 1);
  assert.equal(s1.grid[0], 4);
  assert.equal(s1.grid.filter((v) => v).length, 2, "合わさって 1 つ＋新しく 1 つ");
  const still = { ...s0, grid: [2, 4, 8, 16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  assert.equal(G.move(still, "left", rand), still);
});

test("2048：2048 ができたら成功、動けなくなったら終わり", () => {
  const near = { ...G.createGame({ rand: B.seededRandom(2) }), grid: [1024, 1024, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  const w = G.move(near, "left", B.seededRandom(3));
  assert.equal(w.won, true);
  assert.equal(w.max, 2048);
  assert.equal(w.over, false, "続けられる");
  const full = [2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2];
  assert.equal(G.canMove(full), false);
  assert.equal(G.canMove([2, 2, ...full.slice(2)]), true);
  // 最後の 1 マスを埋めて動けなくなる
  const almost = { ...G.createGame({ rand: B.seededRandom(4) }), grid: [0, 4, 2, 4, 2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4] };
  const end = G.move(almost, "left", () => 0.5); // 左へ寄せる → 右端が空き → 2 が入る
  assert.deepEqual(end.grid.slice(0, 4), [4, 2, 4, 2]);
  assert.equal(end.over, true);
  assert.equal(G.move(end, "up"), end);
  assert.deepEqual(Object.keys(G.gameResult(end, 1000, 5)).sort(), ["at", "max", "moves", "ms", "score"]);
});

/* ---------- 扫雷 ---------- */

test("扫雷：難しさは 初级 9×9・10、中级 16×16・40、高级 16×30・99", () => {
  assert.deepEqual([M.LEVELS.easy.w, M.LEVELS.easy.h, M.LEVELS.easy.mines], [9, 9, 10]);
  assert.deepEqual([M.LEVELS.medium.w, M.LEVELS.medium.h, M.LEVELS.medium.mines], [16, 16, 40]);
  assert.deepEqual([M.LEVELS.hard.w, M.LEVELS.hard.h, M.LEVELS.hard.mines], [16, 30, 99]);
  assert.equal(M.neighbors(9, 9, 0).length, 3);
  assert.equal(M.neighbors(9, 9, 40).length, 8);
});

test("扫雷：最初に開けたマスとその周りには雷がない、雷の数は決まった数", () => {
  for (let seed = 1; seed <= 30; seed += 1) {
    const s = M.reveal(M.createGame("medium"), 17, B.seededRandom(seed));
    assert.notEqual(s.status, "lost");
    assert.equal(s.cells.filter((c) => c.mine).length, 40);
    [17, ...M.neighbors(16, 16, 17)].forEach((i) => assert.equal(s.cells[i].mine, false));
    assert.equal(s.cells[17].adj, 0);
    assert.ok(s.opened > 1, "0 のマスから広がる");
  }
});

/** 決まった位置に雷を置いた 5×5 の盤 */
function minesBoard(positions) {
  const base = { ...M.createGame("easy"), w: 5, h: 5, mines: positions.length };
  base.cells = Array.from({ length: 25 }, () => ({ mine: false, adj: 0, open: false, flag: false }));
  return M.placeMines(base, positions);
}

test("扫雷：数字・広がり・旗・成功", () => {
  // 雷は右下の角 (4,4)=24 だけ
  let s = minesBoard([24]);
  assert.equal(s.cells[18].adj, 1);
  assert.equal(s.cells[0].adj, 0);
  s = M.reveal(s, 0);
  assert.equal(s.status, "won", "0 から広がって雷以外が全部開く");
  assert.equal(s.cells[24].flag, true, "成功したら雷に旗");
  assert.equal(M.gameResult(s, 12345, 9).win, true);
});

test("扫雷：旗のマスは開かない、雷を開けたら失敗", () => {
  let s = minesBoard([0, 24]);
  s = M.toggleFlag(s, 0);
  assert.equal(s.cells[0].flag, true);
  assert.equal(M.flagCount(s), 1);
  assert.equal(M.reveal(s, 0).cells[0].open, false, "旗のマスは開かない");
  s = M.toggleFlag(s, 0);
  s = M.reveal(s, 24);
  assert.equal(s.status, "lost");
  assert.equal(s.exploded, 24);
  assert.equal(s.cells[0].open, true, "雷を全部見せる");
  assert.equal(M.toggleFlag(s, 5), s, "終わったら何もしない");
  assert.equal(M.gameResult(s, 1, 2).win, false);
});

test("扫雷：数字のまわりの旗が合っていれば一度に開ける（chord）", () => {
  // 雷は (1,0)=1。(1,1)=6 は 1
  let s = minesBoard([1, 23]);
  s = M.reveal(s, 6);
  assert.equal(s.cells[6].open, true);
  assert.equal(s.cells[6].adj, 1);
  assert.equal(M.reveal(s, 6), s, "旗が足りなければ何もしない");
  s = M.toggleFlag(s, 1);
  s = M.reveal(s, 6);
  assert.equal(s.cells[0].open && s.cells[2].open && s.cells[5].open, true);
  assert.equal(s.status, "playing");
  // 旗をまちがえて chord すると失敗
  let t = M.reveal(minesBoard([1, 23]), 6);
  t = M.toggleFlag(t, 0);
  t = M.reveal(t, 6);
  assert.equal(t.status, "lost");
});

/* ---------- 五子棋 ---------- */

const at = (x, y) => y * W.N + x;
function stones(list) {
  // list: [[x, y, color], …] を順に置かず盤面だけ作る
  const g = W.createGame();
  const board = g.board.slice();
  list.forEach(([x, y, c]) => (board[at(x, y)] = c));
  return board;
}

test("五子棋：縦・横・斜めに 5 つで勝ち、4 つでは勝たない", () => {
  let s = W.createGame({ player: W.BLACK });
  const moves = [[3, 7], [3, 8], [4, 7], [4, 8], [5, 7], [5, 8], [6, 7], [6, 8]];
  moves.forEach(([x, y]) => (s = W.place(s, at(x, y))));
  assert.equal(s.winner, 0);
  s = W.place(s, at(7, 7));
  assert.equal(s.winner, W.BLACK);
  assert.deepEqual(s.winLine.slice().sort((a, b) => a - b), [3, 4, 5, 6, 7].map((x) => at(x, 7)));
  assert.equal(W.place(s, at(0, 0)), s, "終わったら置けない");
  const diag = stones([[0, 0, 2], [1, 1, 2], [2, 2, 2], [3, 3, 2]]);
  diag[at(4, 4)] = 2;
  assert.ok(W.fiveAt(diag, at(4, 4), 2));
  const anti = stones([[10, 0, 1], [9, 1, 1], [8, 2, 1], [7, 3, 1]]);
  anti[at(6, 4)] = 1;
  assert.ok(W.fiveAt(anti, at(6, 4), 1));
});

test("五子棋：同じ点には置けない、黑白が交代", () => {
  let s = W.createGame();
  s = W.place(s, at(7, 7));
  assert.equal(s.turn, W.WHITE);
  assert.equal(W.place(s, at(7, 7)), s);
});

test("五子棋：電脳は勝てる手を打ち、相手の四をふさぐ（简单でも）", () => {
  ["normal", "easy"].forEach((level) => {
    // 白（電脳）が 4 つ並んでいる → 5 つ目
    const g1 = { ...W.createGame({ level, player: W.BLACK }), turn: W.WHITE, board: stones([[2, 2, 2], [3, 2, 2], [4, 2, 2], [5, 2, 2], [9, 9, 1], [10, 10, 1]]) };
    const m1 = W.aiMove(g1, B.seededRandom(1));
    assert.ok([at(1, 2), at(6, 2)].includes(m1), level);
    // 黑（人）が 4 つ → ふさぐ
    const g2 = { ...W.createGame({ level, player: W.BLACK }), turn: W.WHITE, board: stones([[5, 5, 1], [5, 6, 1], [5, 7, 1], [5, 8, 1], [5, 4, 2], [0, 0, 2]]) };
    assert.equal(W.aiMove(g2, B.seededRandom(1)), at(5, 9), level);
  });
});

test("五子棋：普通の電脳は相手の活三（両端が空いた 3 つ）をふさぐ", () => {
  const g = { ...W.createGame({ level: "normal" }), turn: W.WHITE, board: stones([[6, 7, 1], [7, 7, 1], [8, 7, 1], [7, 8, 2]]) };
  const m = W.aiMove(g);
  assert.ok([at(5, 7), at(9, 7)].includes(m), `got ${m % 15},${Math.floor(m / 15)}`);
  assert.equal(W.aiMove(W.createGame()), at(7, 7), "最初は真ん中");
});

test("五子棋：悔棋で自分と電脳の手をもどす", () => {
  let s = W.createGame({ player: W.BLACK });
  s = W.place(s, at(7, 7));
  s = W.place(s, W.aiMove(s));
  assert.equal(s.history.length, 2);
  const u = W.undo(s);
  assert.equal(u.history.length, 0);
  assert.equal(u.turn, W.BLACK);
  assert.ok(u.board.every((v) => v === 0));
  assert.equal(W.undo(W.createGame()).history.length, 0);
});

test("五子棋：電脳どうしで打っても最後まで終わる（勝ちか引き分け）", () => {
  let s = W.createGame({ level: "normal", player: W.BLACK });
  let n = 0;
  while (!s.winner && !s.draw && n < 225) {
    s = W.place(s, W.aiMove(s));
    n += 1;
  }
  assert.ok(s.winner || s.draw);
  const r = W.gameResult({ ...s, player: s.winner || W.BLACK }, 1000, 3);
  if (s.winner) assert.equal(r.win, true);
});

/* ---------- 記録の並べ方 ---------- */

test("記録：扫雷は勝った局の速い順、五子棋は勝った局の手数の少ない順、局数と勝ち数", () => {
  assert.equal(R.rankModeOf("blocks"), "score");
  assert.equal(R.rankModeOf("g2048"), "score");
  assert.equal(R.rankModeOf("mines:easy"), "time");
  assert.equal(R.rankModeOf("gomoku:normal"), "moves");
  let s = R.emptyState();
  s = R.addResult(s, "mines:easy", { score: 0, win: true, ms: 30000, at: 1 });
  s = R.addResult(s, "mines:easy", { score: 0, win: false, ms: 5000, at: 2 });
  s = R.addResult(s, "mines:easy", { score: 0, win: true, ms: 12000, at: 3 });
  assert.equal(R.bestOf(s, "mines:easy").ms, 12000);
  assert.equal(s.games["mines:easy"].top.length, 2, "負けは入れない");
  assert.deepEqual(R.statsOf(s, "mines:easy"), { attempted: 3, correct: 2 });
  s = R.addResult(s, "gomoku:normal", { score: 0, win: true, moves: 30, ms: 1, at: 4 });
  s = R.addResult(s, "gomoku:normal", { score: 0, win: true, moves: 18, ms: 1, at: 5 });
  s = R.addResult(s, "gomoku:normal", { score: 0, moves: 113, ms: 1, at: 6 });
  assert.equal(R.bestOf(s, "gomoku:normal").moves, 18);
  assert.deepEqual(R.statsOf(s, "gomoku:normal"), { attempted: 3, correct: 2 });
  assert.equal(s.games["gomoku:normal"].recent[0].win, undefined, "引き分けは win なし");
  assert.equal(R.bestOf(s, "mines:hard"), null);
  assert.deepEqual(R.statsOf(s, "mines:hard"), { attempted: 0, correct: 0 });
  s = R.addResult(s, "g2048", { score: 2000, max: 256, moves: 200, ms: 60000, at: 7 });
  assert.equal(R.bestOf(s, "g2048").max, 256);
});

test("記録：局数は同期で 2 台の分を足し、バックアップの読み込みでは二重に数えない", () => {
  const base = R.addResult(R.emptyState(), "mines:easy", { win: true, ms: 9000, at: 1 });
  const a = R.addResult(base, "mines:easy", { win: false, ms: 1, at: 2 });
  const b = R.addResult(base, "mines:easy", { win: true, ms: 8000, at: 3 });
  const merged = R.normalizeState(JSON.parse(mergeRecordValue("leisureGamesV1", JSON.stringify(base), JSON.stringify(a), JSON.stringify(b), "local")));
  assert.deepEqual(R.statsOf(merged, "mines:easy"), { attempted: 3, correct: 2 });
  assert.equal(R.bestOf(merged, "mines:easy").ms, 8000);
  assert.deepEqual(R.statsOf(R.mergeStates(a, a), "mines:easy"), { attempted: 2, correct: 1 });
});

/* ---------- 乱世争霸 ---------- */

test("乱世争霸：世界のデータがそろっている（道は両方向・名前は重ならない・勢力の君主と城）", () => {
  assert.equal(LD.CITIES.length, 15);
  const ids = new Set(LD.CITIES.map((c) => c.id));
  LD.ROADS.forEach(([a, b]) => assert.ok(ids.has(a) && ids.has(b) && a !== b, `${a}-${b}`));
  LD.CITIES.forEach((c) => assert.ok(L.neighbors(c.id).length >= 2, c.name));
  assert.equal(new Set(LD.GENERALS.map((g) => g.name)).size, LD.GENERALS.length, "武将の名前は重ならない");
  assert.equal(new Set(LD.CITIES.map((c) => c.name)).size, LD.CITIES.length);
  LD.FACTIONS.forEach((f) => {
    const lord = LD.GENERALS.find((g) => g.id === f.lord);
    assert.equal(lord.faction, f.id, f.id);
    f.cities.forEach((c) => assert.ok(ids.has(c)));
  });
  // つながっている（どの城からでも全部の城へ行ける）
  const seen = new Set(["c1"]);
  const stack = ["c1"];
  while (stack.length) L.neighbors(stack.pop()).forEach((n) => !seen.has(n) && (seen.add(n), stack.push(n)));
  assert.equal(seen.size, 15);
});

test("乱世争霸：はじめの状態", () => {
  const s = L.newGame("cang", B.seededRandom(1));
  assert.equal(s.player, "cang");
  assert.deepEqual(L.citiesOf(s, "cang").map((c) => c.id), ["c6"]);
  assert.equal(L.generalsIn(s, "c6").length, 3);
  assert.equal(L.generalsIn(s, "c4", "hidden").length, 2, "在野は隠れている");
  assert.equal(s.cities.c4.owner, null);
  assert.throws(() => L.newGame("nope"));
});

test("乱世争霸：开发・征兵は金を使い、武将は 1 か月に 1 回だけ", () => {
  let s = L.newGame("cang", B.seededRandom(1));
  const gold = s.factions.cang.gold;
  let r = L.develop(s, "g7", "agri", () => 0);
  assert.equal(r.ok, true);
  assert.equal(r.state.cities.c6.agri, s.cities.c6.agri + 2 + Math.floor(82 / 20));
  assert.equal(r.state.factions.cang.gold, gold - L.DEV_COST);
  assert.equal(L.develop(r.state, "g7", "comm").ok, false, "同じ月にもう一度は動けない");
  r = L.draft(r.state, "g6");
  assert.equal(r.state.cities.c6.troops, s.cities.c6.troops + 300 + 80 * 8);
  assert.equal(L.draft(s, "g1").ok, false, "ほかの勢力の武将は動かせない");
  const poor = { ...s, factions: { ...s.factions, cang: { ...s.factions.cang, gold: 10 } } };
  assert.equal(L.draft(poor, "g6").ok, false);
  // 月が変わればまた動ける
  s = L.endTurn(r.state, B.seededRandom(2));
  assert.equal(s.month, 2);
  assert.equal(L.develop(s, "g7", "comm", () => 0).ok, true);
});

test("乱世争霸：月の収入と兵糧", () => {
  const s = L.newGame("cang", B.seededRandom(1));
  const inc = L.monthlyIncome(s, "cang");
  assert.equal(inc.gold, Math.round(45 * 1.2));
  assert.equal(inc.food, Math.round(55 * 2.5));
  assert.equal(inc.eat, Math.ceil(8000 / 100));
  const next = L.endTurn(s, B.seededRandom(3));
  assert.equal(next.factions.cang.gold, s.factions.cang.gold + inc.gold);
  // 粮が足りないと兵が逃げる
  const hungry = JSON.parse(JSON.stringify(s));
  hungry.factions.cang.food = 0;
  hungry.cities.c6.agri = 0;
  const after = L.endTurn(hungry, B.seededRandom(3));
  assert.equal(after.factions.cang.food, 0);
  assert.equal(after.cities.c6.troops, Math.floor(8000 * 0.9));
});

test("乱世争霸：搜索で在野の人材が見つかり、登用できる", () => {
  let s = L.newGame("cang", B.seededRandom(1));
  // 云阙（c4、在野 2 人）を自分の城にして武将を置く
  s.cities.c4.owner = "cang";
  s.generals.g7.city = "c4";
  let r = L.search(s, "g7", () => 0);
  assert.equal(L.generalsIn(r.state, "c4", "free").length, 1);
  const found = L.generalsIn(r.state, "c4", "free")[0].id;
  s = L.endTurn(r.state, B.seededRandom(4));
  r = L.employ(s, "g7", found, () => 0);
  assert.equal(r.success, true);
  assert.equal(r.state.generals[found].faction, "cang");
  assert.equal(r.state.generals[found].status, "active");
  // 見つからなかったときは金
  const t = L.newGame("cang", B.seededRandom(1));
  const r2 = L.search(t, "g7", () => 0.99);
  assert.ok(r2.state.factions.cang.gold > t.factions.cang.gold);
  assert.equal(L.employChance("g7", "g1", "captive"), 0, "君主は登用できない");
});

test("乱世争霸：出征はとなりの城だけ、勝てば城を取り守将を俘虏にする", () => {
  let s = L.newGame("cang", B.seededRandom(1));
  assert.equal(L.attack(s, "c6", "c7", ["g6"], 5000).ok, false, "となりでない城は攻められない");
  assert.equal(L.attack(s, "c6", "c9", ["g6", "g7", "g5", "g6"], 5000).ok, false, "武将は 3 人まで");
  assert.equal(L.attack(s, "c6", "c9", ["g6"], 300).ok, false, "500 兵から");
  // 空城の白鹭（守 1800）を 6000 で攻める
  const r = L.attack(s, "c6", "c9", ["g6", "g5"], 6000, B.seededRandom(5));
  assert.equal(r.ok, true);
  assert.equal(r.won, true);
  assert.equal(r.state.cities.c9.owner, "cang");
  assert.equal(r.state.generals.g6.city, "c9");
  assert.ok(r.report.length >= 2);
  assert.ok(r.state.factions.cang.food < s.factions.cang.food, "军粮を使う");
  // 敵の城：守将が俘虏になる（逃げ道がないとき）
  s = JSON.parse(JSON.stringify(r.state));
  s.cities.c7.troops = 600; // 赤岩をほとんど空に
  s.cities.c9.troops = 9000;
  s.generals.g6.done = false;
  s.generals.g5.done = false;
  const r2 = L.attack(s, "c9", "c7", ["g6", "g5"], 8000, B.seededRandom(6));
  assert.equal(r2.won, true);
  assert.equal(r2.state.factions.chi.alive, false, "城がなくなった勢力は滅ぶ");
  const lord = r2.state.generals.g8;
  assert.ok(lord.status === "captive" || lord.status === "free");
  assert.ok(r2.report.some((l) => /俘虏|灭亡/.test(l)));
});

test("乱世争霸：負けたら兵は元の城へもどる", () => {
  const s = L.newGame("cang", B.seededRandom(1));
  s.cities.c9.troops = 20000;
  const r = L.attack(s, "c6", "c9", ["g7"], 800, B.seededRandom(7));
  assert.equal(r.ok, true);
  assert.equal(r.won, false);
  assert.equal(r.state.cities.c9.owner, null);
  assert.equal(r.state.generals.g7.city, "c6");
  assert.ok(r.state.cities.c6.troops <= s.cities.c6.troops);
});

test("乱世争霸：移动はとなりの自分の城へ", () => {
  const s = L.newGame("jin", B.seededRandom(1));
  const r = L.moveTroops(s, "c1", "c3", ["g2"], 3000);
  assert.equal(r.ok, true);
  assert.equal(r.state.cities.c3.troops, 8000);
  assert.equal(r.state.cities.c1.troops, 5000);
  assert.equal(r.state.generals.g2.city, "c3");
  assert.equal(L.moveTroops(s, "c1", "c4", ["g2"], 100).ok, false, "空城へは移動できない");
});

test("乱世争霸：はじめの 6 か月は電脳がプレイヤーの城を攻めない", () => {
  let s = L.newGame("xuan", B.seededRandom(8));
  for (let i = 0; i < L.PEACE_MONTHS; i += 1) s = L.endTurn(s, B.seededRandom(100 + i));
  assert.deepEqual(L.citiesOf(s, "xuan").map((c) => c.id), ["c12"]);
});

test("乱世争霸：全部の城を取れば勝ち、なくなれば負け、記録の形", () => {
  const s = L.newGame("cang", B.seededRandom(1));
  const win = JSON.parse(JSON.stringify(s));
  Object.values(win.cities).forEach((c) => (c.owner = "cang"));
  win.cities.c7.owner = "chi";
  win.cities.c7.troops = 0;
  win.generals.g6.done = false;
  win.cities.c9.troops = 5000;
  const r = L.attack(win, "c6", "c9", ["g6"], 1000, B.seededRandom(1));
  assert.equal(r.ok, false, "自分の城は攻められない");
  win.generals.g6.city = "c4";
  win.cities.c4.troops = 5000;
  const r2 = L.attack(win, "c4", "c7", ["g6"], 3000, B.seededRandom(1));
  assert.equal(r2.won, true);
  assert.equal(r2.state.over, "win");
  assert.equal(L.endTurn(r2.state), r2.state, "終わったら進まない");
  const res = L.gameResult(r2.state, 5000, 9);
  assert.deepEqual([res.win, res.score, res.moves], [true, 15, 0]);
  assert.equal(R.rankModeOf("warlords"), "moves");
});

test("乱世争霸：電脳どうしで 20 年進めても壊れない（兵・金・粮は 0 以上、武将はどこかにいる）", () => {
  ["jin", "cang", "chi", "xuan", "bi"].forEach((fid, k) => {
    const rand = B.seededRandom(30 + k);
    let s = L.newGame(fid, rand);
    for (let t = 0; t < 240 && !s.over; t += 1) {
      s = L.aiFaction(s, fid, rand);
      s = L.endTurn(s, rand);
    }
    Object.values(s.cities).forEach((c) => assert.ok(c.troops >= 0 && c.troops <= L.MAX_TROOPS && c.agri <= 100));
    Object.values(s.factions).forEach((f) => assert.ok(f.gold >= 0 && f.food >= 0));
    Object.values(s.generals).forEach((g) => {
      assert.ok(s.cities[g.city], g.id);
      if (g.status === "active") assert.equal(s.factions[g.faction].alive, true, `${g.id} は滅んだ勢力に仕えていない`);
    });
    assert.ok(L.validSave(JSON.parse(JSON.stringify(s))));
  });
  assert.equal(L.validSave({ version: 2 }), null);
});

console.log(`\n${passed} 件のテストがすべて通りました\n`);
