/* ============================================================
   休闲（v1.85.0〜）：ゲームの一覧

   ゲームを足すときは、ここに 1 行足して LeisureApp.jsx の GAME_VIEWS に画面をつなぐ。
   id は記録（leisureGamesV1 の games の下）のキーなので、あとから変えない。
   ============================================================ */

export const GAMES = [
  {
    id: "blocks",
    icon: "🧱",
    title: "俄罗斯方块",
    lead: "把落下的方块左右移动、旋转，排满一整行就会消除。消得越多分越高，等级越高下落越快。",
    color: "#2F5D8A",
  },
];

export function findGame(id) {
  return GAMES.find((g) => g.id === id) || null;
}
