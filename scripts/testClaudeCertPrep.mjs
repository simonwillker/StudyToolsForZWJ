/* ============================================================
   Claude 認定：考前准备・动手练习（prep.json・labs.json・prep.js）のテスト（v1.70.0〜）

   - データの形：id が重複しない、リンクは https、certs は実在する資格、
     動手練習の domains・skills は CCDV-F の meta.json（v1.1）にある、各練習に手順と要点
   - 記録：完成のチェックを入れる／外す、勉強者ごとに別キー（claudeCertPrepV1::ZY）、
     壊れた記録は空として読む、資格で絞った進み具合
   - 同期：claudeCertPrepV1 は GitHub 同期の対象、資格を選ぶ画面の設定は対象外
   ============================================================ */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { register } from "node:module";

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

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    clear: () => m.clear(),
  };
}
globalThis.window = { localStorage: makeStorage(), sessionStorage: makeStorage() };

const here = dirname(fileURLToPath(import.meta.url));
const certRoot = join(here, "..", "src", "data", "claudeCert");
const PREP = JSON.parse(readFileSync(join(certRoot, "prep.json"), "utf8"));
const LABS = JSON.parse(readFileSync(join(certRoot, "labs.json"), "utf8"));
const dvMeta = JSON.parse(readFileSync(join(certRoot, "ccdvf", "meta.json"), "utf8"));

const prep = await import("../src/claudeCert/prep.js");
const learner = await import("../src/learner.js");
const certs = await import("../src/claudeCert/certs.js");
const { parseRecordKey } = await import("../src/cloudSync.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

const certIds = new Set(certs.CERTS.map((c) => c.id));

function allLinks(x, out = []) {
  if (Array.isArray(x)) x.forEach((v) => allLinks(v, out));
  else if (x && typeof x === "object") {
    if (typeof x.url === "string") out.push(x);
    Object.values(x).forEach((v) => allLinks(v, out));
  }
  return out;
}

test("考前准备：項目 id が重複せず、文と説明があり、certs は実在する資格", () => {
  const ids = new Set();
  PREP.sections.forEach((sec) => {
    assert.ok(sec.id && sec.title, `section ${sec.id}`);
    (sec.items || []).forEach((it) => {
      assert.ok(!ids.has(it.id), `重複 id ${it.id}`);
      ids.add(it.id);
      assert.ok(it.text && it.text.length >= 4, it.id);
      (it.certs || []).forEach((c) => assert.ok(certIds.has(c), `${it.id}: 不明な資格 ${c}`));
    });
    (sec.links || []).forEach((l) => (l.certs || []).forEach((c) => assert.ok(certIds.has(c), `${l.label}: 不明な資格 ${c}`)));
  });
  assert.ok(ids.size >= 20, `項目 ${ids.size}`);
  /* 報名条件（Partner Network・公司邮箱）は必ずある */
  const reg = PREP.sections.find((s) => s.id === "register");
  assert.ok(reg && reg.items.some((it) => /Partner Network/.test(it.text + it.detail) || /公司邮箱/.test(it.text)));
});

test("リンクはすべて https で、ラベルがある", () => {
  [...allLinks(PREP), ...allLinks(LABS)].forEach((l) => {
    assert.ok(/^https:\/\//.test(l.url), l.url);
    assert.ok(l.label, l.url);
  });
});

test("动手练习：id が重複せず、domains・skills は CCDV-F（v1.1）の meta.json にある", () => {
  assert.equal(dvMeta.blueprintVersion, "1.1");
  const domains = new Map(dvMeta.domains.map((d) => [d.id, new Set(d.objectives)]));
  const allSkills = new Set(dvMeta.domains.flatMap((d) => d.objectives));
  const ids = new Set();
  LABS.labs.forEach((lab) => {
    assert.ok(!ids.has(lab.id), `重複 ${lab.id}`);
    ids.add(lab.id);
    assert.ok(certIds.has(lab.cert), lab.id);
    lab.domains.forEach((d) => assert.ok(domains.has(d), `${lab.id}: 不明なドメイン ${d}`));
    lab.skills.forEach((s) => assert.ok(allSkills.has(s), `${lab.id}: 不明な skill ${s}`));
    lab.skills.forEach((s) => assert.ok(lab.domains.some((d) => domains.get(d).has(s)), `${lab.id}: skill ${s} が domains のどれにも入っていない`));
    assert.ok(lab.steps.length >= 2 && lab.check.length >= 2, lab.id);
    assert.ok(lab.minutes > 0 && lab.minutes <= 90, lab.id);
  });
  /* 8 ドメインすべてに少なくとも 1 つ練習がある */
  dvMeta.domains.forEach((d) => assert.ok(LABS.labs.some((l) => l.domains.includes(d.id)), `${d.id} の練習が無い`));
});

test("动手练习のコードに API キーをそのまま書いていない（sk-ant- が無い）", () => {
  LABS.labs.forEach((lab) => lab.steps.forEach((s) => assert.ok(!/sk-ant-/.test(s.code || ""), lab.id)));
});

test("チェックを入れる・外す。元の状態は変えない", () => {
  const s0 = prep.emptyPrepState();
  const s1 = prep.togglePrep(s0, "items", "reg-partner", 1000);
  assert.deepEqual(s0, { items: {}, labs: {} });
  assert.equal(s1.items["reg-partner"], 1000);
  const s2 = prep.togglePrep(s1, "items", "reg-partner", 2000);
  assert.equal(s2.items["reg-partner"], undefined);
  const s3 = prep.togglePrep(s2, "labs", "lab-01-first-call", 3000);
  assert.equal(s3.labs["lab-01-first-call"], 3000);
});

test("勉強者ごとに別キーで保存し、壊れた記録は空として読む", () => {
  const ls = window.localStorage;
  ls.clear();
  learner.setLearner("ZY");
  prep.savePrepState(prep.togglePrep(prep.emptyPrepState(), "items", "env-git", 5));
  assert.ok(ls.getItem("claudeCertPrepV1::ZY"));
  assert.equal(ls.getItem("claudeCertPrepV1"), null);
  assert.equal(prep.loadPrepState().items["env-git"], 5);
  learner.setLearner("Guest");
  assert.deepEqual(prep.loadPrepState(), { items: {}, labs: {} });
  ls.setItem("claudeCertPrepV1::Guest", "{broken");
  assert.deepEqual(prep.loadPrepState(), { items: {}, labs: {} });
  ls.setItem("claudeCertPrepV1::Guest", JSON.stringify({ items: { a: "x", b: 3 }, labs: [] }));
  assert.deepEqual(prep.loadPrepState(), { items: { b: 3 }, labs: {} });
  learner.setLearner("ZY");
});

test("資格で絞った進み具合（certs の無い項目はどの資格にも数える）", () => {
  const all = prep.prepItems(PREP, "all");
  const aof = prep.prepItems(PREP, "ccaof");
  const dvf = prep.prepItems(PREP, "ccdvf");
  assert.ok(aof.length < all.length && dvf.length < all.length);
  assert.ok(aof.every((it) => !it.certs || it.certs.includes("ccaof")));
  let st = prep.emptyPrepState();
  st = prep.togglePrep(st, "items", "reg-partner", 1);
  st = prep.togglePrep(st, "items", "tool-console", 1); /* 開発系だけ */
  assert.equal(prep.prepProgress(PREP, st, "ccaof").done, 1);
  assert.equal(prep.prepProgress(PREP, st, "ccdvf").done, 2);
  const lp0 = prep.labsProgress(LABS, st, "ccdvf");
  assert.equal(lp0.done, 0);
  assert.equal(lp0.total, LABS.labs.length);
  st = prep.togglePrep(st, "labs", LABS.labs[0].id, 1);
  const lp1 = prep.labsProgress(LABS, st, "ccdvf");
  assert.equal(lp1.done, 1);
  assert.equal(lp1.minutesLeft, lp0.minutesLeft - LABS.labs[0].minutes);
  assert.equal(prep.labsProgress(LABS, st, "ccaof").total, 0);
});

test("claudeCertPrepV1 は同期の対象、最後に開いた資格（claudeCertLastCert）は対象外", () => {
  assert.deepEqual(parseRecordKey("claudeCertPrepV1::ZY"), { base: "claudeCertPrepV1", learner: "ZY" });
  assert.equal(parseRecordKey("claudeCertLastCert"), null);
});

console.log(`\n考前准备・动手练习：${passed} 件 OK`);
