/* ============================================================
   休闲（v1.87.0〜）のテスト：俄罗斯方块のロジックと記録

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

test("ゲームの一覧に俄罗斯方块があり、商標の名前は使わない", () => {
  assert.equal(GAMES[0].id, "blocks");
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

console.log(`\n${passed} 件のテストがすべて通りました\n`);
