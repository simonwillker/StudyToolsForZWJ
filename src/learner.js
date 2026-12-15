/* ============================================================
   勉強者（だれが勉強しているか）

   起動するたびに勉強者を選んでから始める。選んだ人はそのタブの
   sessionStorage に持つので、タブを閉じるとまた選び直しになる。

   学習記録（localStorage）は勉強者ごとに別のキーへ保存する。
   ZWJ は以前からのキーをそのまま使うので、これまでの記録は
   移しかえなしで ZWJ の記録として残る。ほかの人は "<キー>::<名前>"。
   ============================================================ */

/* apps：その人のアプリ選択画面に出すアプリ（勉強履歴はだれでも見られる）。
   ZY は Claude勉強（claudeCert。v1.79.0 で「Claude 認定」から表示名だけ変更）と CapCut 学習（capcut、v1.79.0〜）と英语学习（english、v1.80.0〜）と休闲（leisure、ゲーム。v1.86.0〜）、ZWJ は小学漢字（kanji、v1.61.0〜）・小学知識点まとめ（shogaku、v1.85.0〜）・英検・Sapix、Guest はおためしなので全部。
   スケジュール管理（schedule、v1.48.0〜）と家族の伝言板（board、v1.63.0〜）は全員。
   v1.60.0〜：「きょうのドリル」（drill）はだれのアプリ選択画面にも出さない（コードと記録は残す。
   HIDDEN_APPS から外せば戻る）。最後に開いたアプリがドリルだった人はアプリ選択画面から始まる。 */
export const HIDDEN_APPS = ["drill"];
export const LEARNERS = [
  { id: "ZWJ", label: "ZWJ", color: "#2F7A4F", apps: ["drill", "kanji", "shogaku", "eiken", "sapix", "schedule", "board"], note: "漢字・知識点・英検・Sapix" },
  { id: "ZY", label: "ZY", color: "#2F5D8A", apps: ["claudeCert", "capcut", "english", "leisure", "schedule", "board"], note: "Claude勉強・CapCut 学習・英语学习・休闲" },
  { id: "Guest", label: "Guest", color: "#6B7280", apps: ["drill", "kanji", "shogaku", "eiken", "claudeCert", "capcut", "english", "leisure", "sapix", "schedule", "board"], note: "すべて（おためし）" },
];

/** これまでの記録の持ち主。この人だけはキーに名前をつけない */
const DEFAULT_LEARNER = "ZWJ";
const SESSION_KEY = "studyToolsLearner";
/** 前回選んだ人。選択画面で目立たせるだけに使う */
const LAST_KEY = "studyToolsLastLearner";

function isLearner(id) {
  return LEARNERS.some((l) => l.id === id);
}

/** その人が開けるアプリか。メニューと勉強履歴はだれでも開ける */
export function canUseApp(learner, app) {
  if (app === "menu" || app === "history") return true;
  if (HIDDEN_APPS.includes(app)) return false;
  const l = LEARNERS.find((x) => x.id === learner);
  return !!l && l.apps.includes(app);
}

/** このタブで選ばれている勉強者。まだ選んでいなければ null */
export function getLearner() {
  try {
    const id = window.sessionStorage.getItem(SESSION_KEY);
    return isLearner(id) ? id : null;
  } catch (e) {
    return null;
  }
}

export function setLearner(id) {
  if (!isLearner(id)) return;
  try {
    window.sessionStorage.setItem(SESSION_KEY, id);
    window.localStorage.setItem(LAST_KEY, id);
  } catch (e) {
    // 保存できなくても、この画面のあいだは選んだ人で動く
  }
}

export function clearLearner() {
  try {
    window.sessionStorage.removeItem(SESSION_KEY);
  } catch (e) {
    // 無視
  }
}

export function getLastLearner() {
  try {
    const id = window.localStorage.getItem(LAST_KEY);
    return isLearner(id) ? id : null;
  } catch (e) {
    return null;
  }
}

/** 勉強者 id の localStorage キー。learner を省くと今選ばれている人 */
export function learnerKey(baseKey, learner = getLearner()) {
  if (!learner || learner === DEFAULT_LEARNER) return baseKey;
  return `${baseKey}::${learner}`;
}
