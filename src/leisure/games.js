/* ============================================================
   休闲（v1.89.0〜）：ゲームの一覧

   ゲームを足すときは、ここに 1 つ足して LeisureApp.jsx の GAME_VIEWS に画面をつなぐ。
   id は記録（leisureGamesV1 の games の下）のキーなので、あとから変えない。
   ============================================================ */

/*
  variants：難しさなどで記録を分けるゲーム（記録の id は "ゲーム id:variant id"）。なければゲーム id のまま。
  summary：入口のカードに出す一言の種類（records.js の並べ方 rankModeOf と合わせる）
    score＝最高分、time＝最快（勝った局の時間）、wins＝战绩（胜・局数）
*/
export const GAMES = [
  {
    id: "blocks",
    icon: "🧱",
    title: "俄罗斯方块",
    lead: "把落下的方块左右移动、旋转，排满一整行就会消除。消得越多分越高，等级越高下落越快。",
    color: "#2F5D8A",
    summary: "score",
  },
  {
    id: "g2048",
    icon: "🔢",
    title: "2048 数字合并",
    lead: "上下左右滑动，相同的数字碰在一起就会合并成两倍。目标是拼出 2048，拼出后还可以继续挑战更大的数字。",
    color: "#B7791F",
    summary: "score",
  },
  {
    id: "mines",
    icon: "💣",
    title: "扫雷",
    lead: "点开格子，数字表示周围 8 格里有几颗雷；确定是雷的地方插上旗。把所有不是雷的格子都点开就赢了。",
    color: "#4B6B3C",
    summary: "time",
    variants: [
      { id: "easy", label: "初级" },
      { id: "medium", label: "中级" },
      { id: "hard", label: "高级" },
    ],
  },
  {
    id: "gomoku",
    icon: "⚫",
    title: "五子棋",
    lead: "和电脑轮流在棋盘上落子，横、竖、斜任意方向先连成五颗的一方获胜。可以选难度和先后手，也能悔棋。",
    color: "#6B4F3A",
    summary: "wins",
    variants: [
      { id: "easy", label: "简单" },
      { id: "normal", label: "普通" },
    ],
  },
  {
    id: "warlords",
    icon: "🏯",
    title: "乱世争霸",
    lead: "原创的群雄争霸战略游戏。选择一位君主，开发城池、招募人才、出兵攻城，统一 15 座城池。会自动存档，可以分几次玩完。",
    color: "#8B3A2E",
    summary: "wins",
  },
];

export function findGame(id) {
  return GAMES.find((g) => g.id === id) || null;
}

/** 記録の id（難しさで分けるゲームは "mines:easy" など） */
export function recordKey(gameId, variantId) {
  return variantId ? `${gameId}:${variantId}` : gameId;
}
