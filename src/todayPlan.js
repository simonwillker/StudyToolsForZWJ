/* ============================================================
   トップの「きょうやること」（v1.51.0〜）

   アプリ選択画面の一番上に、その勉強者の
   - 今日の復習（錯題本で、きょうが期限の問題の数）：英検（級ごと）・Sapix（学年×科目ごと）・Claude 認定（資格ごと）
   - きょうの予定（スケジュール管理の今日の項目と、終わった数）
   をまとめて出し、ワンタップでその画面を開く。

   ここは読むだけ（各アプリの loadMistakes のような移行の書きこみはしない）。
   一覧（級・Sapix の科目・資格）は呼び出し側から渡す（Node のテスト `npm run test:today-plan` のため）。
   ============================================================ */

import { canUseApp, learnerKey } from "./learner.js";
import { normalize as normalizeSchedule, itemsOf, STORAGE_KEY as SCHEDULE_KEY } from "./schedule.js";
import { isRetiredItem } from "./eikenReview.js";

function readJson(read, key) {
  try {
    const raw = read(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

/** 錯題本の items（{ id: { due, ... } }）のうち、きょうが期限（期限切れも含む）の数 */
export function countDue(items, today, skip = () => false) {
  if (!items || typeof items !== "object") return 0;
  return Object.entries(items).filter(([id, e]) => e && typeof e.due === "string" && e.due <= today && !skip(id, e)).length;
}

/** 英検：級ごとの今日の復習 [{ level, label, due }]（0 の級は出さない） */
export function eikenDue(read, learner, levels, today) {
  const store = readJson(read, learnerKey("eikenMistakesV1", learner));
  const byLevel = (store && store.levels) || {};
  return levels
    .map((lv) => {
      const items = byLevel[lv.level] && byLevel[lv.level].items;
      const due = countDue(items, today, (key, e) => {
        const i = key.indexOf("::");
        const mode = e.domain || key.slice(0, i);
        return isRetiredItem(lv.level, mode, key.slice(i + 2));
      });
      return { level: lv.level, label: lv.levelLabel, due };
    })
    .filter((x) => x.due > 0);
}

/** Sapix：学年×科目ごとの今日の復習 [{ grade, subject, label, due }] */
export function sapixDue(read, learner, courses, today) {
  return courses
    .map((c) => {
      const store = readJson(read, learnerKey(c.mistakesKey, learner));
      return { grade: c.grade, subject: c.subjectId, label: `${c.grade}年 ${c.subjectLabel}`, due: countDue(store && store.items, today) };
    })
    .filter((x) => x.due > 0);
}

/** Claude 認定：資格ごとの今日の復習 [{ cert, label, due }] */
export function certDue(read, learner, certs, today) {
  return certs
    .filter((c) => c.status === "ready")
    .map((c) => {
      const store = readJson(read, learnerKey(`${c.prefix}MistakesV1`, learner));
      return { cert: c.id, label: c.code, due: countDue(store && store.items, today) };
    })
    .filter((x) => x.due > 0);
}

/** 小学漢字：今日の復習の数（kanjiMistakesV1、学年ごと）[{ grade, label, due }] */
export function kanjiDue(read, learner, today) {
  const store = readJson(read, learnerKey("kanjiMistakesV1", learner));
  const byGrade = {};
  Object.entries((store && store.items) || {}).forEach(([key, e]) => {
    if (!e || typeof e.due !== "string" || e.due > today) return;
    const m = /^[kp](\d)-/.exec(key);
    if (m) byGrade[m[1]] = (byGrade[m[1]] || 0) + 1;
  });
  return Object.keys(byGrade).sort().map((g) => ({ grade: Number(g), label: `${g}年`, due: byGrade[g] }));
}

/** きょうの予定 { total, done, doing, items: [{ title, status, subject }] } */
export function scheduleToday(read, learner, today) {
  const data = normalizeSchedule(readJson(read, learnerKey(SCHEDULE_KEY, learner)));
  const items = itemsOf(data, today);
  return {
    total: items.length,
    done: items.filter((it) => it.status === "done").length,
    doing: items.filter((it) => it.status === "doing").length,
    items: items.map((it) => ({ id: it.id, title: it.title, status: it.status, subject: it.subject })),
  };
}

/**
 * その勉強者の「きょうやること」をまとめる。使えないアプリは入れない。
 * { review: { eiken: [...], sapix: [...], claudeCert: [...] }, reviewTotal, schedule, empty }
 */
export function buildTodayPlan({ learner, read, today, eikenLevels = [], sapixCourses = [], certs = [] }) {
  const review = {
    eiken: canUseApp(learner, "eiken") ? eikenDue(read, learner, eikenLevels, today) : [],
    sapix: canUseApp(learner, "sapix") ? sapixDue(read, learner, sapixCourses, today) : [],
    claudeCert: canUseApp(learner, "claudeCert") ? certDue(read, learner, certs, today) : [],
    kanji: canUseApp(learner, "kanji") ? kanjiDue(read, learner, today) : [],
  };
  const reviewTotal = [...review.eiken, ...review.sapix, ...review.claudeCert, ...review.kanji].reduce((n, x) => n + x.due, 0);
  const schedule = canUseApp(learner, "schedule") ? scheduleToday(read, learner, today) : { total: 0, done: 0, doing: 0, items: [] };
  return { today, review, reviewTotal, schedule, empty: reviewTotal === 0 && schedule.total === 0 };
}
