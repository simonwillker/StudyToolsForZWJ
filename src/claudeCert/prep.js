/* ============================================================
   Claude 認定：考前准备（报名条件・账号工具・环境搭建・官方资料）と
   动手练习（CCDV-F の手を動かす練習）の記録

   データ：src/data/claudeCert/prep.json・labs.json（中国語）
   記録：勉強者ごとの claudeCertPrepV1
     { items: { 項目 id: 完了した時刻 ms }, labs: { 練習 id: 完了した時刻 ms } }
   GitHub 同期の対象（cloudSync.js の RECORD_RE に claudeCertPrep）。
   画面は CertPrep.jsx。
   ============================================================ */

import { learnerKey } from "../learner";

export const PREP_KEY = "claudeCertPrepV1";

function storage() {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch (e) {
    return null;
  }
}

export function emptyPrepState() {
  return { items: {}, labs: {} };
}

export function normalizePrepState(raw) {
  const s = emptyPrepState();
  if (!raw || typeof raw !== "object") return s;
  ["items", "labs"].forEach((k) => {
    const src = raw[k];
    if (src && typeof src === "object" && !Array.isArray(src)) {
      Object.entries(src).forEach(([id, t]) => {
        if (typeof id === "string" && typeof t === "number" && t > 0) s[k][id] = t;
      });
    }
  });
  return s;
}

export function loadPrepState(st = storage()) {
  if (!st) return emptyPrepState();
  try {
    return normalizePrepState(JSON.parse(st.getItem(learnerKey(PREP_KEY)) || "null"));
  } catch (e) {
    return emptyPrepState();
  }
}

export function savePrepState(state, st = storage()) {
  if (!st) return;
  st.setItem(learnerKey(PREP_KEY), JSON.stringify(normalizePrepState(state)));
}

/** kind は "items" か "labs"。完了・未完了を入れかえた新しい状態を返す（元は変えない） */
export function togglePrep(state, kind, id, now = Date.now()) {
  const next = normalizePrepState(state);
  if (next[kind][id]) delete next[kind][id];
  else next[kind][id] = now;
  return next;
}

/** 資格で絞る。certs が無い項目はどの資格にも出す。cert が "all" なら全部 */
export function forCert(list, cert) {
  if (!Array.isArray(list)) return [];
  if (!cert || cert === "all") return list;
  return list.filter((x) => !Array.isArray(x.certs) || x.certs.includes(cert));
}

/** チェックできる項目（考前准备）を資格で絞って並べる */
export function prepItems(prep, cert = "all") {
  return (prep.sections || []).flatMap((sec) => forCert(sec.items || [], cert));
}

export function labsFor(labs, cert = "all") {
  const list = labs.labs || [];
  return !cert || cert === "all" ? list : list.filter((l) => l.cert === cert);
}

/** { done, total } */
export function prepProgress(prep, state, cert = "all") {
  const items = prepItems(prep, cert);
  return { done: items.filter((it) => state.items[it.id]).length, total: items.length };
}

export function labsProgress(labs, state, cert = "all") {
  const list = labsFor(labs, cert);
  return {
    done: list.filter((l) => state.labs[l.id]).length,
    total: list.length,
    minutesLeft: list.filter((l) => !state.labs[l.id]).reduce((n, l) => n + (l.minutes || 0), 0),
  };
}
