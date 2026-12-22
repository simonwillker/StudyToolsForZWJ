/* ============================================================
   スケジュール管理のバックアップ（書き出し・読み込み）

   英検（eikenBackup.js）・Sapix（sapixBackup.js）と同じ仕組み。
   予定と記録は localStorage にしか無いので、ファイルに書き出して戻せるようにする。
   書き出すのは今の勉強者のスケジュールだけ。
   ============================================================ */

import { learnerKey } from "./learner.js";
import { STORAGE_KEY, normalize, BOARD_KEY, normalizeBoard } from "./schedule.js";
import { LOTTERY_KEY, normalizeLotterySettings } from "./scheduleLottery.js";

const FORMAT = "schedule-backup";
const FORMAT_VERSION = 1;

// v1.53.0〜 公示版（勉強のルール）もいっしょに書き出す。古いバックアップ（予定だけ）もそのまま読める
// v1.95.0〜 🎲 くじ引きの候補も。入っていないバックアップを戻しても候補はそのまま
export const BACKUP_KEYS = [STORAGE_KEY, BOARD_KEY, LOTTERY_KEY];
const NORMALIZERS = { [STORAGE_KEY]: normalize, [BOARD_KEY]: normalizeBoard, [LOTTERY_KEY]: normalizeLotterySettings };

const OTHER_FORMATS = {
  "eiken-study-backup": "これは英検マスターのバックアップです。英検の画面から読み込んでください。",
  "sapix-study-backup": "これは Sapix のバックアップです。Sapix の画面から読み込んでください。",
  "ccaof-study-backup": "これは Claude勉強のバックアップです。Claude勉強の画面から読み込んでください。",
  "capcut-study-backup": "これは CapCut 学習のバックアップです。CapCut 学習の画面から読み込んでください。",
  "english-study-backup": "これは英语学习のバックアップです。英语学习の画面から読み込んでください。",
};

function readKey(key, learner) {
  try {
    const raw = window.localStorage.getItem(learnerKey(key, learner));
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

export function buildBackup(learner) {
  const data = {};
  BACKUP_KEYS.forEach((k) => {
    const v = readKey(k, learner);
    if (v !== null) data[k] = v;
  });
  return { format: FORMAT, version: FORMAT_VERSION, exportedAt: new Date().toISOString(), data };
}

/** 読み込む前の確認用：何日ぶん・何項目・完了いくつ */
export function describeBackup(backup) {
  const s = normalize(backup && backup.data && backup.data[STORAGE_KEY]);
  const dates = Object.keys(s.days).sort();
  let items = 0;
  let done = 0;
  dates.forEach((d) =>
    s.days[d].items.forEach((it) => {
      items += 1;
      if (it.status === "done") done += 1;
    })
  );
  return {
    days: dates.length,
    items,
    done,
    from: dates[0] || null,
    to: dates[dates.length - 1] || null,
    exportedAt: (backup && backup.exportedAt) || null,
    hasBoard: !!normalizeBoard(backup && backup.data && backup.data[BOARD_KEY]).text,
  };
}

export function parseBackup(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: "ファイルを読み取れませんでした（JSONとして壊れています）。" };
  }
  if (!parsed || typeof parsed !== "object") return { ok: false, error: "ファイルの中身が正しくありません。" };
  if (parsed.format !== FORMAT) {
    return { ok: false, error: OTHER_FORMATS[parsed.format] || "スケジュール管理のバックアップファイルではないようです。" };
  }
  if (typeof parsed.version !== "number" || parsed.version > FORMAT_VERSION)
    return { ok: false, error: "新しい形式のバックアップです。アプリを最新にしてからもう一度お試しください。" };
  if (!parsed.data || typeof parsed.data !== "object") return { ok: false, error: "バックアップに予定が入っていません。" };
  const known = Object.keys(parsed.data).filter((k) => BACKUP_KEYS.includes(k));
  if (known.length === 0) return { ok: false, error: "復元できる予定が見つかりませんでした。" };
  return { ok: true, backup: parsed, keys: known };
}

/** 検証済みのバックアップを書き戻す（今の勉強者のスケジュールを置き換える） */
export function applyBackup(backup, learner) {
  const restored = [];
  BACKUP_KEYS.forEach((k) => {
    const v = backup.data[k];
    if (v === undefined) return;
    try {
      window.localStorage.setItem(learnerKey(k, learner), JSON.stringify(NORMALIZERS[k](v)));
      restored.push(k);
    } catch (e) {
      // 容量超過など
    }
  });
  return restored;
}

function pad(n) {
  return String(n).padStart(2, "0");
}

export function backupFileName(d = new Date()) {
  return `schedule-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.json`;
}

export function downloadBackup(learner) {
  const backup = buildBackup(learner);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = backupFileName();
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return describeBackup(backup);
}
