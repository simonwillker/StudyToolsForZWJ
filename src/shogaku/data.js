/* 小学知識点まとめのデータの読み込み（学年ごとのファイルを使うときだけ読む）。
   src/data/shogaku/<教科>/g<学年>.json を置けば自動で出る（無い学年は「準備中」）。 */

import { SUBJECTS } from "./progress";

const LOADERS = import.meta.glob("../data/shogaku/*/g*.json");

function pathOf(subject, grade) {
  return `../data/shogaku/${subject}/g${grade}.json`;
}

export function hasGrade(subject, grade) {
  return !!LOADERS[pathOf(subject, grade)];
}

const cache = new Map();

/** その教科・学年のデータ。無ければ null */
export async function loadGrade(subject, grade) {
  const key = `${subject}/${grade}`;
  if (cache.has(key)) return cache.get(key);
  const loader = LOADERS[pathOf(subject, grade)];
  if (!loader) return null;
  const mod = await loader();
  const data = mod.default || mod;
  cache.set(key, data);
  return data;
}

/** 検索用に、ある学年をすべて読む。[{ subject, grade, data }] */
export async function loadAll() {
  const jobs = [];
  SUBJECTS.forEach((s) => s.grades.forEach((g) => {
    if (hasGrade(s.id, g)) jobs.push(loadGrade(s.id, g).then((data) => ({ subject: s.id, grade: g, data })));
  }));
  return Promise.all(jobs);
}
