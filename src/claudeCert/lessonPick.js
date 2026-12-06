/* ============================================================
   讲义を聞く：読む言語・節・讲义の選択を覚える（v1.71.0〜）

   - lang：中文 / English / 中英对照（audioCore の LESSON_LANGS）
   - sections：読む節（概要・核心概念・正例与反例・常见陷阱・考试怎么考・实务应用）
   - ids：聞く讲义（考点 id）。資格ごとに覚える
   この端末だけの設定（学習記録ではないので同期・バックアップには入れない）。
   ============================================================ */

import { certKey } from "./certState";
import { LESSON_LANGS, LESSON_SECTIONS } from "./audioCore";

export const pickKey = () => certKey("LessonPickV1");

const ALL_SECTIONS = LESSON_SECTIONS.map((s) => s.id);

/** 保存値を正しい形にそろえる。allIds にない id は捨て、順番は讲义の順にする */
export function normalizePick(raw, allIds) {
  const src = raw && typeof raw === "object" ? raw : {};
  const lang = LESSON_LANGS.some((l) => l.id === src.lang) ? src.lang : "zh";
  const secs = Array.isArray(src.sections) ? ALL_SECTIONS.filter((id) => src.sections.includes(id)) : ALL_SECTIONS;
  const ids = Array.isArray(src.ids) ? allIds.filter((id) => src.ids.includes(id)) : [];
  return { lang, sections: secs.length ? secs : ALL_SECTIONS, ids };
}

export function loadPick(allIds) {
  try {
    const raw = window.localStorage.getItem(pickKey());
    return normalizePick(raw ? JSON.parse(raw) : null, allIds);
  } catch (e) {
    return normalizePick(null, allIds);
  }
}

export function savePick(pick) {
  try {
    window.localStorage.setItem(pickKey(), JSON.stringify(pick));
  } catch (e) {
    // 保存できなくても今回の選択は効く
  }
}

/** 讲义の画面・一覧から聞くときの言語（選択画面で最後に選んだもの） */
export function loadLessonLang() {
  return loadPick([]).lang;
}

export function saveLessonLang(lang) {
  const cur = (() => {
    try {
      return JSON.parse(window.localStorage.getItem(pickKey()) || "null") || {};
    } catch (e) {
      return {};
    }
  })();
  savePick({ ...cur, lang });
}

/** チェックの切り替え。on なら足し、off なら外す。順番は allIds の順 */
export function toggleIds(ids, targets, on, allIds) {
  const set = new Set(ids);
  targets.forEach((id) => (on ? set.add(id) : set.delete(id)));
  return allIds.filter((id) => set.has(id));
}
