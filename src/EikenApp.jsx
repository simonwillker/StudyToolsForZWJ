import React, { useMemo, useState, useCallback, useEffect, useRef } from "react";
import EikenTest from "./EikenTest.jsx";
import EikenVocabTest, { VocabTestTrend, NumberRangePicker } from "./EikenVocabTest.jsx";
import EikenPastPapers from "./EikenPastPapers.jsx";
import EikenWriting, { WRITING_LEVELS } from "./EikenWriting.jsx";
import EikenInterview, { INTERVIEW_LEVELS } from "./EikenInterview.jsx";
import EikenWeakness from "./EikenWeakness.jsx";
import {
  VOCAB_TEST_LEVELS,
  hasVocabTest,
  summarizeVocabTests,
  unitSizeOf,
  hasBookNumbers,
  clampNumberRange,
  wordsInNumberRange,
} from "./eikenVocabTest";
import { newStudySession } from "./studyLog";
import { LEVEL_META, findLevelMeta, peekLevel, peekTest, loadLevel, loadTest, testSetsOf } from "./eikenLevels";
import {
  recordAnswer,
  getDailySeries,
  getStreak,
  getTodayStats,
  getModeTotals,
  getLevelStats,
  getAllStats,
  accuracyPercent,
  resetProgress,
  resetLevelProgress,
} from "./eikenProgress";
import {
  recordReviewResult,
  getDueReviewEntries,
  getReviewSummary,
  getReviewCountByMode,
  clearLevelReview,
  REVIEW_INTERVALS,
  GRADUATE_STREAK,
} from "./eikenReview";
import ScoreTrend from "./ScoreTrend.jsx";
import { getTestResults } from "./eikenTestResults";
import { isFullResult } from "./eikenTestScope";
import { downloadBackup, parseBackup, applyBackup, describeBackup } from "./eikenBackup";
import {
  isSpeechSynthesisSupported,
  isSpeechRecognitionSupported,
  speak,
  stopSpeaking,
  listenOnce,
  scoreSimilarity,
  similarityFeedback,
} from "./eikenSpeech";

/* ============================================================
   ユーティリティ
   ============================================================ */

/* vite.config.js が package.json から流し込む。ここに数字を書かないこと。 */
const APP_VERSION = __APP_VERSION__;
const BUILD_DATE = __BUILD_DATE__;

const OFFICIAL_LINKS = [
  { label: "日本英語検定協会（英検）公式サイト ↗", url: "https://www.eiken.or.jp/eiken/" },
  { label: "英検 公式の過去問一覧 ↗", url: "https://www.eiken.or.jp/eiken/exam/exam_past/" },
  { label: "英検 受験案内・申し込み ↗", url: "https://www.eiken.or.jp/eiken/exam/" },
];

const MODES = [
  { id: "vocab", label: "単語・熟語", desc: "4択クイズで語彙を覚える", icon: "📘" },
  // 3級・準2級・2級だけ（eikenVocabTest.js の VOCAB_TEST_LEVELS）
  { id: "vocabTest", label: "単語テスト", desc: "範囲と問題数をえらび、最後にまとめて採点", icon: "💯", levels: VOCAB_TEST_LEVELS },
  { id: "phrases", label: "常用短句", desc: "会話でそのまま使えるフレーズを覚える", icon: "🗣️" },
  { id: "grammar", label: "文法・穴うめ", desc: "空所に入る正しい語句を選ぶ", icon: "✏️" },
  { id: "reading", label: "長文読解", desc: "英文を読んで内容を答える", icon: "📖" },
  { id: "listening", label: "リスニング", desc: "音声を聞いて内容を答える", icon: "🎧" },
  { id: "dialogue", label: "会話文", desc: "会話の流れを聞いて応答を選ぶ", icon: "💬" },
  { id: "pronunciation", label: "発音練習", desc: "単語をまねして発音する", icon: "🎤" },
  // v1.57.0〜：Eメール・意見論述のオリジナル問題（いまは準2級）
  { id: "writing", label: "ライティング", desc: "Eメール・意見論述を書いて、自動チェックと解答例で見直す", icon: "✍️", levels: WRITING_LEVELS },
  // v1.58.0〜：二次試験（面接）の練習。オリジナルの問題カード（いまは準2級）
  { id: "interview", label: "面接練習", desc: "二次試験と同じ流れ（黙読→音読→No.1〜5）で、声に出して答える", icon: "🗣", levels: INTERVIEW_LEVELS },
  { id: "test", label: "模擬テスト", desc: "過去問の構成どおりに1回分を通しで受験する", icon: "📝", wide: true },
  // v1.55.0〜：自分で用意した過去問（PDF・音声はこの端末だけに保存）＋解答用紙で採点
  // v1.59.0〜：分野ごとの正答率をまとめ、弱い分野の練習へ
  { id: "weakness", label: "弱点チェック", desc: "練習・模試・過去問・ライティング・面接の記録を分野ごとにまとめる", icon: "📊", wide: true },
  { id: "past", label: "過去問（自分で用意）", desc: "公式サイトの過去問 PDF・音声をこの端末に保存し、解答用紙で答えて採点", icon: "📂", wide: true },
];

function randInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 単語は20語ずつの「組」に分けて出題する（CLAUDE.mdの出題範囲の考え方に合わせる） */
const VOCAB_UNIT_SIZE = 20;
/** 文法問題も20問ずつの「組」に分けて出題する */
const GRAMMAR_UNIT_SIZE = 20;
/** 長文読解は5問（＝1パッセージぶん）ずつの「組」に分けて出題する */
const READING_UNIT_SIZE = 5;

/** その級の単語の1組の語数。級のデータに vocabUnitSize があればそれ（準2級は単語帳に合わせて 35） */
function vocabUnitSize(level) {
  return unitSizeOf(level);
}

function vocabUnitCount(level) {
  return Math.ceil(level.vocab.length / vocabUnitSize(level));
}

/** 番号で指定した範囲（単語帳の番号つきの級：準2級）。{ type: "numbers", from, to } */
const isNumberRange = (unit) => !!unit && typeof unit === "object" && unit.type === "numbers";

/** unit が "all" なら全語、数値ならその組（0始まり）、番号の範囲ならその番号の単語だけを返す */
function vocabOfUnit(level, unit) {
  if (unit === "all") return level.vocab;
  if (isNumberRange(unit)) return wordsInNumberRange(level.vocab, unit.from, unit.to);
  const size = vocabUnitSize(level);
  const start = unit * size;
  return level.vocab.slice(start, start + size);
}

function vocabUnitLabel(level, unit) {
  if (unit === "all") return `すべて（${level.vocab.length}語）`;
  const size = vocabUnitSize(level);
  const start = unit * size;
  const end = Math.min(start + size, level.vocab.length);
  // 単語帳の番号つきの級（準2級）は、組の範囲を単語帳の番号で見せる
  const first = level.vocab[start];
  const last = level.vocab[end - 1];
  if (first && last && first.number != null && last.number != null) {
    const n4 = (n) => String(n).padStart(4, "0");
    return `${unit + 1}組（No.${n4(first.number)}〜${n4(last.number)}）`;
  }
  return `${unit + 1}組（${start + 1}〜${end}）`;
}

/** 級を切りかえて組の数が減ったときなど、範囲外の組は1組目にもどす */
function clampVocabUnit(level, unit) {
  if (isNumberRange(unit)) {
    return hasBookNumbers(level.vocab) ? { type: "numbers", ...clampNumberRange(level.vocab, unit.from, unit.to) } : 0;
  }
  return unit === "all" || unit < vocabUnitCount(level) ? unit : 0;
}

/** 常用短句（よく使う英語フレーズ）も単語と同じく20個ずつの「組」に分ける */
const PHRASE_UNIT_SIZE = 20;

function phrasesOf(level) {
  return level.phrases || [];
}

function phraseUnitCount(level) {
  return Math.ceil(phrasesOf(level).length / PHRASE_UNIT_SIZE);
}

/** unit が "all" なら全フレーズ、数値ならその組（0始まり）のフレーズだけを返す */
function phrasesOfUnit(level, unit) {
  if (unit === "all") return phrasesOf(level);
  const start = unit * PHRASE_UNIT_SIZE;
  return phrasesOf(level).slice(start, start + PHRASE_UNIT_SIZE);
}

function phraseUnitLabel(level, unit) {
  const total = phrasesOf(level).length;
  if (unit === "all") return `すべて（${total}個）`;
  const start = unit * PHRASE_UNIT_SIZE;
  const end = Math.min(start + PHRASE_UNIT_SIZE, total);
  return `${unit + 1}組（${start + 1}〜${end}）`;
}

function clampPhraseUnit(level, unit) {
  return unit === "all" || unit < phraseUnitCount(level) ? unit : 0;
}

function grammarUnitCount(level) {
  return Math.ceil(level.grammar.length / GRAMMAR_UNIT_SIZE);
}

/** unit が "all" なら全問、数値ならその組（0始まり）の問題だけを返す */
function grammarOfUnit(level, unit) {
  if (unit === "all") return level.grammar;
  const start = unit * GRAMMAR_UNIT_SIZE;
  return level.grammar.slice(start, start + GRAMMAR_UNIT_SIZE);
}

function grammarUnitLabel(level, unit) {
  if (unit === "all") return `すべて（${level.grammar.length}問）`;
  const start = unit * GRAMMAR_UNIT_SIZE;
  const end = Math.min(start + GRAMMAR_UNIT_SIZE, level.grammar.length);
  return `${unit + 1}組（${start + 1}〜${end}）`;
}

/** 級を切りかえて組の数が減ったときなど、範囲外の組は1組目にもどす */
function clampGrammarUnit(level, unit) {
  return unit === "all" || unit < grammarUnitCount(level) ? unit : 0;
}

function readingUnitCount(level) {
  return Math.ceil(flattenReading(level).length / READING_UNIT_SIZE);
}

/** unit が "all" なら全設問、数値ならその組（0始まり）の設問だけを返す */
function readingOfUnit(level, unit) {
  const flat = flattenReading(level);
  if (unit === "all") return flat;
  const start = unit * READING_UNIT_SIZE;
  return flat.slice(start, start + READING_UNIT_SIZE);
}

function readingUnitLabel(level, unit) {
  const flat = flattenReading(level);
  if (unit === "all") return `すべて（${flat.length}問）`;
  const start = unit * READING_UNIT_SIZE;
  const end = Math.min(start + READING_UNIT_SIZE, flat.length);
  return `${unit + 1}組（${start + 1}〜${end}）`;
}

/** 級を切りかえて組の数が減ったときなど、範囲外の組は1組目にもどす */
function clampReadingUnit(level, unit) {
  return unit === "all" || unit < readingUnitCount(level) ? unit : 0;
}

/** 会話文も20問ずつの「組」に分けて出題する（1回で60問は多すぎるため） */
const DIALOGUE_UNIT_SIZE = 20;

function dialogueUnitCount(level) {
  return Math.ceil((level.dialogue || []).length / DIALOGUE_UNIT_SIZE);
}

/** unit が "all" なら全問、数値ならその組（0始まり）の会話だけを返す */
function dialogueOfUnit(level, unit) {
  const all = level.dialogue || [];
  if (unit === "all") return all;
  const start = unit * DIALOGUE_UNIT_SIZE;
  return all.slice(start, start + DIALOGUE_UNIT_SIZE);
}

function dialogueUnitLabel(level, unit) {
  const all = level.dialogue || [];
  if (unit === "all") return `すべて（${all.length}問）`;
  const start = unit * DIALOGUE_UNIT_SIZE;
  const end = Math.min(start + DIALOGUE_UNIT_SIZE, all.length);
  return `${unit + 1}組（${start + 1}〜${end}）`;
}

/** 級を切りかえて組の数が減ったときなど、範囲外の組は1組目にもどす */
function clampDialogueUnit(level, unit) {
  return unit === "all" || unit < dialogueUnitCount(level) ? unit : 0;
}

/* ------------------------------------------------------------------
   リスニングは「題型 → 20問ずつの組」の二段階で選ぶ。

   他のモードと違い、リスニングは題型（応答文選択・会話の内容一致など）
   ごとに解き方がまったく違う。まとめて出題すると、聞き方を切りかえ続ける
   ことになって練習にならないため、まず題型を選んでもらう。
   ------------------------------------------------------------------ */
const LISTENING_UNIT_SIZE = 20;

/** 本番の出題順。データに無い題型は出さない。 */
const LISTENING_PART_ORDER = ["response", "dialogue", "passage", "reallife", "interview"];

/** その級に実際に問題がある題型だけを、本番の順で返す */
function listeningParts(level) {
  const present = new Set((level.listening || []).map((l) => l.part));
  return LISTENING_PART_ORDER.filter((p) => present.has(p));
}

function listeningOfPart(level, part) {
  return (level.listening || []).filter((l) => l.part === part);
}

/** 級を切りかえて題型が無くなったときは、その級の最初の題型にもどす */
function clampListeningPart(level, part) {
  const parts = listeningParts(level);
  return parts.includes(part) ? part : parts[0] || null;
}

function listeningUnitCount(level, part) {
  return Math.ceil(listeningOfPart(level, part).length / LISTENING_UNIT_SIZE);
}

/** unit が "all" ならその題型の全問、数値ならその組（0始まり）だけを返す */
function listeningOfUnit(level, part, unit) {
  const all = listeningOfPart(level, part);
  if (unit === "all") return all;
  const start = unit * LISTENING_UNIT_SIZE;
  return all.slice(start, start + LISTENING_UNIT_SIZE);
}

function listeningUnitLabel(level, part, unit) {
  const all = listeningOfPart(level, part);
  if (unit === "all") return `すべて（${all.length}問）`;
  const start = unit * LISTENING_UNIT_SIZE;
  const end = Math.min(start + LISTENING_UNIT_SIZE, all.length);
  return `${unit + 1}組（${start + 1}〜${end}）`;
}

function clampListeningUnit(level, part, unit) {
  return unit === "all" || unit < listeningUnitCount(level, part) ? unit : 0;
}

/** 出題範囲（組）の選択リスト。組が増えても1行に収まる。
 *  単語帳の番号つきの級（準2級）は「番号で指定」もえらべ、はじめ・おわりの番号を入れる */
function VocabUnitSelect({ level, value, onChange, allowAll }) {
  const numbered = hasBookNumbers(level.vocab);
  const isRange = isNumberRange(value);
  return (
    <>
      <label className="eiken-control-row">
        <span className="eiken-control-label">出題範囲</span>
        <select
          className="eiken-unit-select"
          value={isRange ? "numbers" : String(value)}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "numbers") onChange({ type: "numbers", ...clampNumberRange(level.vocab) });
            else onChange(v === "all" ? "all" : Number(v));
          }}
        >
          {Array.from({ length: vocabUnitCount(level) }, (_, u) => (
            <option key={u} value={u}>
              {vocabUnitLabel(level, u)}
            </option>
          ))}
          {allowAll && <option value="all">{vocabUnitLabel(level, "all")}</option>}
          {numbered && <option value="numbers">番号で指定…</option>}
        </select>
      </label>
      {isRange && (
        <NumberRangePicker
          vocab={level.vocab}
          from={value.from}
          to={value.to}
          color={level.color}
          onChange={(r) => onChange({ type: "numbers", from: r.from, to: r.to })}
        />
      )}
    </>
  );
}

/** 常用短句の出題範囲（組）の選択リスト */
function PhraseUnitSelect({ level, value, onChange, allowAll }) {
  return (
    <label className="eiken-control-row">
      <span className="eiken-control-label">出題範囲</span>
      <select
        className="eiken-unit-select"
        value={String(value)}
        onChange={(e) => onChange(e.target.value === "all" ? "all" : Number(e.target.value))}
      >
        {Array.from({ length: phraseUnitCount(level) }, (_, u) => (
          <option key={u} value={u}>
            {phraseUnitLabel(level, u)}
          </option>
        ))}
        {allowAll && <option value="all">{phraseUnitLabel(level, "all")}</option>}
      </select>
    </label>
  );
}

/** 文法問題の出題範囲（組）の選択リスト */
function GrammarUnitSelect({ level, value, onChange, allowAll }) {
  return (
    <label className="eiken-control-row">
      <span className="eiken-control-label">出題範囲</span>
      <select
        className="eiken-unit-select"
        value={String(value)}
        onChange={(e) => onChange(e.target.value === "all" ? "all" : Number(e.target.value))}
      >
        {Array.from({ length: grammarUnitCount(level) }, (_, u) => (
          <option key={u} value={u}>
            {grammarUnitLabel(level, u)}
          </option>
        ))}
        {allowAll && <option value="all">{grammarUnitLabel(level, "all")}</option>}
      </select>
    </label>
  );
}

/** 会話文の出題範囲（組）の選択リスト */
function DialogueUnitSelect({ level, value, onChange, allowAll }) {
  return (
    <label className="eiken-control-row">
      <span className="eiken-control-label">出題範囲</span>
      <select
        className="eiken-unit-select"
        value={String(value)}
        onChange={(e) => onChange(e.target.value === "all" ? "all" : Number(e.target.value))}
      >
        {Array.from({ length: dialogueUnitCount(level) }, (_, u) => (
          <option key={u} value={u}>
            {dialogueUnitLabel(level, u)}
          </option>
        ))}
        {allowAll && <option value="all">{dialogueUnitLabel(level, "all")}</option>}
      </select>
    </label>
  );
}

/** 長文読解の出題範囲（組）の選択リスト */
function ReadingUnitSelect({ level, value, onChange, allowAll }) {
  return (
    <label className="eiken-control-row">
      <span className="eiken-control-label">出題範囲</span>
      <select
        className="eiken-unit-select"
        value={String(value)}
        onChange={(e) => onChange(e.target.value === "all" ? "all" : Number(e.target.value))}
      >
        {Array.from({ length: readingUnitCount(level) }, (_, u) => (
          <option key={u} value={u}>
            {readingUnitLabel(level, u)}
          </option>
        ))}
        {allowAll && <option value="all">{readingUnitLabel(level, "all")}</option>}
      </select>
    </label>
  );
}

/** リスニングの題型えらび。短い名前で出し、長い正式名は下のヒントに出る。 */
function ListeningPartSelect({ level, value, onChange }) {
  const parts = listeningParts(level);
  if (parts.length < 2) return null;
  return (
    <div className="eiken-control-row">
      <span className="eiken-control-label">題型</span>
      {parts.map((p) => (
        <button
          key={p}
          className={`eiken-word-chip ${value === p ? "active" : ""}`}
          style={{ "--c": level.color }}
          onClick={() => onChange(p)}
        >
          {LISTENING_PARTS[p].short}
        </button>
      ))}
    </div>
  );
}

/** リスニングの出題範囲（組）の選択リスト */
function ListeningUnitSelect({ level, part, value, onChange, allowAll }) {
  return (
    <label className="eiken-control-row">
      <span className="eiken-control-label">出題範囲</span>
      <select
        className="eiken-unit-select"
        value={String(value)}
        onChange={(e) => onChange(e.target.value === "all" ? "all" : Number(e.target.value))}
      >
        {Array.from({ length: listeningUnitCount(level, part) }, (_, u) => (
          <option key={u} value={u}>
            {listeningUnitLabel(level, part, u)}
          </option>
        ))}
        {allowAll && <option value="all">{listeningUnitLabel(level, part, "all")}</option>}
      </select>
    </label>
  );
}

/* ============================================================
   問題セット生成
   ============================================================ */

function buildVocabItems(level, direction, words) {
  const questions = words && words.length ? words : level.vocab;
  return shuffle(questions).map((w) => {
    const pool = level.vocab.filter((x) => x.id !== w.id);
    const wrongs = shuffle(pool).slice(0, 3);
    let choices;
    let headerWord;
    if (direction === "en2ja") {
      headerWord = w.word;
      choices = shuffle([
        { text: w.meaning, correct: true, explain: `正解：${w.word} = ${w.meaning}` },
        ...wrongs.map((x) => ({ text: x.meaning, correct: false, explain: `「${x.meaning}」は "${x.word}" の意味です。` })),
      ]);
    } else {
      headerWord = w.meaning;
      choices = shuffle([
        { text: w.word, correct: true, explain: `正解：${w.word} = ${w.meaning}` },
        ...wrongs.map((x) => ({ text: x.word, correct: false, explain: `"${x.word}" は「${x.meaning}」という意味です。` })),
      ]);
    }
    return {
      // 復習リストは itemId で単語を引き直すので、出題方向をつけずに単語の id をそのまま使う
      // （以前は "v3-001-en2ja" のように方向つきで記録していて、復習ドリルに出てこなかった）
      id: w.id,
      prompt: headerWord,
      header: () => (
        <div className="eiken-qhead">
          <div className="eiken-qhead-eyebrow">{direction === "en2ja" ? "この単語の意味は？" : "この意味を表す単語は？"}</div>
          <div className="eiken-qhead-main">
            <span>{headerWord}</span>
            {direction === "en2ja" && isSpeechSynthesisSupported() && (
              <button className="eiken-speak-btn" onClick={() => speak(w.word)} aria-label="発音を聞く">🔊</button>
            )}
          </div>
          {w.pos && <div className="eiken-qhead-sub">{w.pos}{w.phonetic ? ` ／ [${w.phonetic}]` : ""}</div>}
        </div>
      ),
      choices,
      extra: (
        <div className="eiken-example-box">
          <div className="eiken-example-row">
            <span className="eiken-example-en">{w.example.en}</span>
            {isSpeechSynthesisSupported() && (
              <button className="eiken-speak-btn small" onClick={() => speak(w.example.en)} aria-label="例文を聞く">🔊</button>
            )}
          </div>
          <div className="eiken-example-ja">{w.example.ja}</div>
        </div>
      ),
    };
  });
}

/** フレーズの使う場面（note）と例文。クイズの解答後とカードの裏面で共通 */
function PhraseDetail({ p }) {
  return (
    <>
      {p.note && <div className="eiken-note-box">💡 {p.note}</div>}
      <div className="eiken-example-box">
        <div className="eiken-example-row">
          <span className="eiken-example-en">{p.example.en}</span>
          {isSpeechSynthesisSupported() && (
            <button className="eiken-speak-btn small" onClick={() => speak(p.example.en)} aria-label="例文を聞く">🔊</button>
          )}
        </div>
        <div className="eiken-example-ja">{p.example.ja}</div>
      </div>
    </>
  );
}

/** 常用短句の4択。作りは buildVocabItems と同じで、誤答は同じ級の他のフレーズから選ぶ */
function buildPhraseItems(level, direction, phrases) {
  const questions = phrases && phrases.length ? phrases : phrasesOf(level);
  return shuffle(questions).map((p) => {
    const pool = phrasesOf(level).filter((x) => x.id !== p.id);
    const wrongs = shuffle(pool).slice(0, 3);
    let choices;
    if (direction === "en2ja") {
      choices = shuffle([
        { text: p.meaning, correct: true, explain: `正解：${p.phrase} = ${p.meaning}` },
        ...wrongs.map((x) => ({ text: x.meaning, correct: false, explain: `「${x.meaning}」は "${x.phrase}" の意味です。` })),
      ]);
    } else {
      choices = shuffle([
        { text: p.phrase, correct: true, explain: `正解：${p.phrase} = ${p.meaning}` },
        ...wrongs.map((x) => ({ text: x.phrase, correct: false, explain: `"${x.phrase}" は「${x.meaning}」という意味です。` })),
      ]);
    }
    return {
      // 復習リストは itemId でフレーズを引き直すので、出題方向をつけずにフレーズの id をそのまま使う
      id: p.id,
      prompt: direction === "en2ja" ? p.phrase : p.meaning,
      header: () => (
        <div className="eiken-qhead">
          <div className="eiken-qhead-eyebrow">{direction === "en2ja" ? "このフレーズの意味は？" : "この意味を表すフレーズは？"}</div>
          <div className="eiken-qhead-main">
            <span>{direction === "en2ja" ? p.phrase : p.meaning}</span>
            {direction === "en2ja" && isSpeechSynthesisSupported() && (
              <button className="eiken-speak-btn" onClick={() => speak(p.phrase)} aria-label="発音を聞く">🔊</button>
            )}
          </div>
        </div>
      ),
      choices,
      extra: <PhraseDetail p={p} />,
    };
  });
}

function buildGrammarItems(level, items) {
  return shuffle(items && items.length ? items : level.grammar).map((g) => ({
    id: g.id,
    prompt: g.sentence,
    header: () => (
      <div className="eiken-qhead">
        <div className="eiken-qhead-eyebrow">空所に入る最も適切なものを選びましょう</div>
        <div className="eiken-qhead-main sentence">{g.sentence}</div>
      </div>
    ),
    // 選択肢はデータ上ほぼ常に正解が先頭に置かれているため、出題時に必ずシャッフルする
    choices: shuffle(g.choices),
    extra: (
      <div className="eiken-note-box">
        <div className="eiken-note-point">📌 {g.point}</div>
        <div className="eiken-note-ja">訳：{g.ja}</div>
      </div>
    ),
  }));
}

/** 全パッセージの設問を1本の配列にフラット化する（出題範囲の組分けに使う） */
function flattenReading(level) {
  const flat = [];
  level.reading.forEach((passage) => {
    passage.questions.forEach((q, qi) => {
      flat.push({ passage, q, qi });
    });
  });
  return flat;
}

function buildReadingItems(level, flatItems) {
  const flat = flatItems && flatItems.length ? flatItems : flattenReading(level);
  return flat.map(({ passage, q, qi }) => ({
    id: q.id,
    prompt: q.q,
    header: () => (
      <div className="eiken-qhead">
        <div className="eiken-passage-box">
          <div className="eiken-passage-title-row">
            <span className="eiken-passage-title">{passage.title}</span>
            {isSpeechSynthesisSupported() && (
              <button className="eiken-speak-btn small" onClick={() => speak(passage.passage)} aria-label="本文を読み上げる">🔊 読み上げ</button>
            )}
          </div>
          <div className="eiken-passage-text">{passage.passage}</div>
        </div>
        <div className="eiken-qhead-sub" style={{ marginTop: 10 }}>設問 {qi + 1} / {passage.questions.length}</div>
        <div className="eiken-qhead-main sentence">{q.q}</div>
      </div>
    ),
    choices: shuffle(q.choices),
    // 解答後に本文ぜんたいの意味を日本語で出す（まだ用意できていない級は出さない）
    extra: passage.summaryJa ? (
      <div className="eiken-note-box">
        <div className="eiken-note-point">📖 この文章ぜんたいの意味</div>
        <div className="eiken-note-ja">{passage.summaryJa}</div>
      </div>
    ) : null,
  }));
}

function buildListeningItems(level, list = level.listening) {
  return list.map((l) => ({
    id: l.id,
    prompt: l.question || "",
    header: (answered) => <ListeningHeader item={l} answered={answered} />,
    choices: shuffle(l.choices),
    extra: (
      <div className="eiken-note-box">
        <div className="eiken-note-point">📝 スクリプト</div>
        {Array.isArray(l.script) ? (
          l.script.map((line, i) => (
            <div className="eiken-example-en" key={i}>
              <b>{line.speaker}：</b>{line.text}
            </div>
          ))
        ) : (
          <div className="eiken-example-en">{l.script}</div>
        )}
        <div className="eiken-note-ja" style={{ marginTop: 6 }}>訳：{l.translation}</div>
      </div>
    ),
  }));
}

/** 会話形式のスクリプトを、話者ごとに声色を変えて順に読み上げる。
 *  1文字列のときは1人のナレーションとして読む。 */
function speakScript(script) {
  if (!isSpeechSynthesisSupported()) return;
  stopSpeaking();
  const lines = Array.isArray(script) ? script : [{ speaker: "N", text: script }];
  let i = 0;
  const next = () => {
    if (i >= lines.length) return;
    const u = new SpeechSynthesisUtterance(lines[i].text);
    u.lang = "en-US";
    u.rate = 0.92;
    u.pitch = lines[i].speaker === "A" ? 1.15 : lines[i].speaker === "B" ? 0.85 : 1;
    u.onend = () => { i += 1; next(); };
    window.speechSynthesis.speak(u);
  };
  next();
}

/** 英検の出題形式に合わせた見出し。データの part に対応させる。 */
const LISTENING_PARTS = {
  response: { short: "応答", label: "会話の応答文選択", hint: "会話の最後の発言に対する応答として最も適切なものを選びましょう" },
  dialogue: { short: "会話", label: "会話の内容一致選択", hint: "会話を聞いて、質問の答えを選びましょう" },
  passage: { short: "文", label: "文の内容一致選択", hint: "英文を聞いて、質問の答えを選びましょう" },
  reallife: { short: "Real-Life", label: "Real-Life形式の内容一致選択", hint: "状況と質問を読んでから放送を聞き、答えを選びましょう" },
  interview: { short: "インタビュー", label: "インタビューの内容一致選択", hint: "インタビューを聞いて、質問の答えを選びましょう" },
};

function ListeningHeader({ item, answered }) {
  const [played, setPlayed] = useState(false);
  const fmt = LISTENING_PARTS[item.part] || LISTENING_PARTS.passage;
  const isDialogue = Array.isArray(item.script);
  return (
    <div className="eiken-qhead">
      <div className="eiken-qhead-eyebrow">
        <span className="eiken-part-tag">{fmt.label}</span>
        {fmt.hint}
      </div>
      {/* Real-Life形式は本番でも状況説明が印刷されるため、音声より先に見せる */}
      {item.situation && <div className="eiken-situation">{item.situation}</div>}
      <button
        className="eiken-play-btn"
        onClick={() => { speakScript(item.script); setPlayed(true); }}
      >
        {played ? "🔁 もう一度再生する" : isDialogue ? "▶ 会話を再生する" : "▶ 音声を再生する"}
      </button>
      {!isSpeechSynthesisSupported() && (
        <div className="eiken-warn">このブラウザは読み上げに対応していません。下の「スクリプト」を確認してください（回答後に表示されます）。</div>
      )}
      {/* 応答文選択には質問文が無い。本番でも選択肢は読み上げのみだが、
          ドリルでは学習のため画面にも表示する（本番形式は模擬テストで体験できる）。 */}
      {item.question && (
        <div className="eiken-qhead-main sentence" style={{ marginTop: 12 }}>{item.question}</div>
      )}
      {!answered && <div className="eiken-hint">※ スクリプトと日本語訳は回答後に表示されます</div>}
    </div>
  );
}

function buildDialogueItems(level, list = level.dialogue) {
  return list.map((d) => ({
    id: d.id,
    prompt: Array.isArray(d.lines) ? d.lines.map((x, i) => (i === d.blankIndex ? "（　）" : x.text)).join(" / ") : "",
    header: (answered) => <DialogueHeader item={d} answered={answered} />,
    choices: shuffle(d.choices),
    extra: (
      <div className="eiken-note-box">
        <div className="eiken-note-point">📝 日本語訳</div>
        <div className="eiken-note-ja">{d.translation}</div>
      </div>
    ),
  }));
}

function DialogueHeader({ item, answered }) {
  const correctChoice = item.choices.find((c) => c.correct);
  const playAll = () => {
    if (!isSpeechSynthesisSupported()) return;
    stopSpeaking();
    const utterances = item.lines.map((line, i) => {
      const text = i === item.blankIndex ? (answered ? correctChoice.text : null) : line.text;
      return text ? { speaker: line.speaker, text } : null;
    }).filter(Boolean);
    let i = 0;
    const playNext = () => {
      if (i >= utterances.length) return;
      const u = utterances[i];
      const utter = new SpeechSynthesisUtterance(u.text);
      utter.lang = "en-US";
      utter.rate = 0.92;
      utter.pitch = u.speaker === "A" ? 1.15 : 0.85;
      utter.onend = () => {
        i += 1;
        playNext();
      };
      window.speechSynthesis.speak(utter);
    };
    playNext();
  };

  return (
    <div className="eiken-qhead">
      <div className="eiken-qhead-eyebrow">{item.title}</div>
      <div className="eiken-dialogue-box">
        {item.lines.map((line, i) => (
          <div className="eiken-dialogue-line" key={i}>
            <span className={`eiken-speaker eiken-speaker-${line.speaker}`}>{line.speaker}</span>
            {i === item.blankIndex ? (
              <span className="eiken-dialogue-blank">{answered ? correctChoice.text : "＿＿＿＿＿＿（空所）"}</span>
            ) : (
              <span className="eiken-dialogue-text">
                {line.text}
                {isSpeechSynthesisSupported() && (
                  <button className="eiken-speak-btn tiny" onClick={() => speak(line.text)} aria-label="この行を聞く">🔊</button>
                )}
              </span>
            )}
          </div>
        ))}
      </div>
      {isSpeechSynthesisSupported() && (
        <button className="eiken-play-btn" onClick={playAll}>▶ 会話をとおして再生する</button>
      )}
      <div className="eiken-qhead-sub" style={{ marginTop: 10 }}>空所に入る最も自然な発言を選びましょう</div>
    </div>
  );
}

/* ============================================================
   復習ドリル：まちがえた問題だけを集めて出題する
   ============================================================ */

/** 今日の復習：錯題本のうち、きょうが期限の問題だけを元のモードの出題形式で組み立て直す。
 *  どの問題も元のモードを reviewMode として持ち回り、解答時の記録に使う。 */
function buildReviewItems(level, vocabDirection) {
  const entries = getDueReviewEntries(level.level);
  if (!entries.length) return [];

  const idsOf = (mode) => new Set(entries.filter((e) => e.mode === mode).map((e) => e.itemId));
  const tag = (list, mode) => list.map((it) => ({ ...it, reviewMode: mode }));
  const out = [];

  const vocabIds = idsOf("vocab");
  if (vocabIds.size) {
    const words = level.vocab.filter((w) => vocabIds.has(w.id));
    if (words.length) out.push(...tag(buildVocabItems(level, vocabDirection, words), "vocab"));
  }

  const phraseIds = idsOf("phrases");
  if (phraseIds.size) {
    const ps = phrasesOf(level).filter((p) => phraseIds.has(p.id));
    if (ps.length) out.push(...tag(buildPhraseItems(level, vocabDirection, ps), "phrases"));
  }

  const grammarIds = idsOf("grammar");
  if (grammarIds.size) {
    const gs = level.grammar.filter((g) => grammarIds.has(g.id));
    if (gs.length) out.push(...tag(buildGrammarItems(level, gs), "grammar"));
  }

  const readingIds = idsOf("reading");
  if (readingIds.size) {
    const flat = flattenReading(level).filter((f) => readingIds.has(f.q.id));
    if (flat.length) out.push(...tag(buildReadingItems(level, flat), "reading"));
  }

  const listeningIds = idsOf("listening");
  if (listeningIds.size) {
    out.push(...tag(buildListeningItems(level).filter((it) => listeningIds.has(it.id)), "listening"));
  }

  const dialogueIds = idsOf("dialogue");
  if (dialogueIds.size) {
    out.push(...tag(buildDialogueItems(level).filter((it) => dialogueIds.has(it.id)), "dialogue"));
  }

  return shuffle(out);
}

/* ============================================================
   共通クイズ画面
   ============================================================ */

function ChoiceQuiz({ level, mode, items, accent, onExit }) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState(null);
  const [answered, setAnswered] = useState(false);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [finished, setFinished] = useState(false);
  // スマホでは解説と「次の問題へ」が画面の下にはみ出すため、答えたら自動で見える位置まで送る
  const explainRef = useRef(null);

  useEffect(() => {
    newStudySession(); // 勉強履歴：出題が変わったら新しい回
    setIndex(0);
    setSelected(null);
    setAnswered(false);
    setScore({ correct: 0, total: 0 });
    setFinished(false);
  }, [items]);

  if (!items.length) {
    return (
      <div className="eiken-empty">このレベルにはまだ問題が登録されていません。</div>
    );
  }

  const item = items[Math.min(index, items.length - 1)];

  const handleSelect = (ci) => {
    if (answered) return;
    const choice = item.choices[ci];
    setSelected(ci);
    setAnswered(true);
    // 復習ドリルでは、問題ごとに元のモード（文法・単語など）で記録する
    const answeredMode = item.reviewMode || mode;
    const right = item.choices.find((c) => c.correct);
    recordAnswer(level.level, answeredMode, item.id, !!choice.correct, { q: item.prompt, a: choice.text, c: right && right.text });
    recordReviewResult(level.level, answeredMode, item.id, !!choice.correct);
    setScore((s) => ({ correct: s.correct + (choice.correct ? 1 : 0), total: s.total + 1 }));
    // 解説が描画されてからスクロールする
    window.requestAnimationFrame(() => {
      const el = explainRef.current;
      if (!el || typeof el.scrollIntoView !== "function") return;
      const rect = el.getBoundingClientRect();
      // すでに画面内に収まっているときは動かさない
      if (rect.bottom <= window.innerHeight) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  const handleNext = () => {
    stopSpeaking();
    if (index + 1 < items.length) {
      setIndex(index + 1);
      setSelected(null);
      setAnswered(false);
    } else {
      setFinished(true);
    }
  };

  const handleRetry = () => {
    newStudySession();
    setIndex(0);
    setSelected(null);
    setAnswered(false);
    setScore({ correct: 0, total: 0 });
    setFinished(false);
  };

  if (finished) {
    return (
      <div className="eiken-result" style={{ "--c": accent }}>
        <div className="eiken-result-big">{score.correct} / {score.total}</div>
        <div className="eiken-result-sub">正解できました</div>
        <div className="eiken-result-actions">
          <button className="eiken-btn" onClick={handleRetry}>もう一度挑戦する</button>
          <button className="eiken-btn-ghost" onClick={onExit}>モード選択にもどる</button>
        </div>
      </div>
    );
  }

  return (
    <div className="eiken-quiz" style={{ "--c": accent }}>
      <div className="eiken-progressbar">
        <div className="eiken-progressbar-track">
          <div className="eiken-progressbar-fill" style={{ width: `${((index) / items.length) * 100}%` }} />
        </div>
        <div className="eiken-progressbar-label">{index + 1} / {items.length} 問</div>
      </div>

      {item.header(answered)}

      <div className="eiken-choices">
        {item.choices.map((c, ci) => {
          let cls = "eiken-choice-btn";
          if (answered) {
            if (c.correct) cls += " correct";
            else if (ci === selected) cls += " wrong";
          }
          return (
            <button key={ci} className={cls} onClick={() => handleSelect(ci)} disabled={answered}>
              {c.text}
            </button>
          );
        })}
      </div>

      {answered && (
        <div className="eiken-explain" ref={explainRef}>
          <div className="eiken-explain-title">{item.choices[selected]?.correct ? "✅ 正解です！" : "❌ 不正解です"}</div>
          <div className="eiken-explain-list">
            {item.choices.map((c, ci) => (
              <div className="eiken-explain-item" key={ci}>
                <span className={`eiken-explain-mark ${c.correct ? "ok" : "ng"}`}>{c.correct ? "◎" : "×"}</span>
                <span><b>{c.text}</b>：{c.explain}</span>
              </div>
            ))}
          </div>
          {item.extra}
          <div className="eiken-next-row">
            <button className="eiken-btn" onClick={handleNext}>{index + 1 < items.length ? "次の問題へ" : "結果を見る"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   常用短句：カードで覚える
   発音練習と同じく組の中から1つずつ選び、タップで意味を表示する。
   ここでは正誤がないので学習記録はつけない（記録はクイズでつく）。
   ============================================================ */

function PhraseCards({ level, phrases }) {
  const [idx, setIdx] = useState(0);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    setIdx(0);
    setShown(false);
  }, [phrases]);

  if (!phrases.length) {
    return <div className="eiken-empty">このレベルにはまだフレーズが登録されていません。</div>;
  }

  const i = Math.min(idx, phrases.length - 1);
  const p = phrases[i];
  const go = (n) => {
    stopSpeaking();
    setIdx((n + phrases.length) % phrases.length);
    setShown(false);
  };

  return (
    <div className="eiken-pronounce" style={{ "--c": level.color }}>
      <div className="eiken-qhead-eyebrow">覚えるフレーズを選びましょう</div>
      <div className="eiken-word-grid">
        {phrases.map((x, k) => (
          <button key={x.id} className={`eiken-word-chip ${k === i ? "active" : ""}`} onClick={() => go(k)}>
            {k + 1}
          </button>
        ))}
      </div>

      <div className="eiken-pronounce-card">
        <div className="eiken-qhead-main">
          <span>{p.phrase}</span>
          {isSpeechSynthesisSupported() && (
            <button className="eiken-speak-btn" onClick={() => speak(p.phrase)} aria-label="発音を聞く">🔊</button>
          )}
        </div>
        {shown ? (
          <>
            <div className="eiken-qhead-sub">{p.meaning}</div>
            <PhraseDetail p={p} />
          </>
        ) : (
          <div className="eiken-pronounce-actions">
            <button className="eiken-btn" onClick={() => setShown(true)}>意味を見る</button>
          </div>
        )}
        <div className="eiken-pronounce-actions">
          <button className="eiken-btn-ghost" onClick={() => go(i - 1)}>← 前へ</button>
          <span className="eiken-control-label">{i + 1} / {phrases.length}</span>
          <button className="eiken-btn-ghost" onClick={() => go(i + 1)}>次へ →</button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   発音練習モード
   ============================================================ */

function PronunciationMode({ level, accent }) {
  const [unit, setUnit] = useState(0);
  const [idx, setIdx] = useState(0);
  const [status, setStatus] = useState("idle"); // idle | listening | done | error
  const [transcript, setTranscript] = useState("");
  const [score, setScore] = useState(null);
  const words = vocabOfUnit(level, clampVocabUnit(level, unit));
  const word = words[Math.min(idx, words.length - 1)];

  const speechOK = isSpeechRecognitionSupported();

  const reset = () => {
    setStatus("idle");
    setTranscript("");
    setScore(null);
  };

  const handlePick = (i) => {
    setIdx(i);
    reset();
  };

  const handleListen = () => {
    reset();
    setStatus("listening");
    listenOnce({
      onResult: (text) => {
        const s = scoreSimilarity(word.word, text);
        setTranscript(text);
        setScore(s);
        setStatus("done");
        recordAnswer(level.level, "pronunciation", word.id, s >= 70, { q: word.word, a: `${text}（${s}点）`, c: word.word });
      },
      onError: (msg) => {
        setTranscript(msg);
        setStatus("error");
      },
    });
  };

  return (
    <div className="eiken-pronounce" style={{ "--c": accent }}>
      <div style={{ marginBottom: 12 }}>
        <VocabUnitSelect
          level={level}
          value={clampVocabUnit(level, unit)}
          onChange={(u) => {
            setUnit(u);
            setIdx(0);
            setStatus("idle");
            setTranscript("");
            setScore(null);
          }}
        />
      </div>
      <div className="eiken-qhead-eyebrow">練習する単語を選びましょう</div>
      <div className="eiken-word-grid">
        {words.map((w, i) => (
          <button key={w.id} className={`eiken-word-chip ${i === idx ? "active" : ""}`} onClick={() => handlePick(i)}>
            {w.word}
          </button>
        ))}
      </div>

      <div className="eiken-pronounce-card">
        <div className="eiken-qhead-main">
          <span>{word.word}</span>
          {isSpeechSynthesisSupported() && (
            <button className="eiken-speak-btn" onClick={() => speak(word.word)} aria-label="お手本を聞く">🔊</button>
          )}
        </div>
        <div className="eiken-qhead-sub">{word.pos} ／ [{word.phonetic}] ／ {word.meaning}</div>

        <div className="eiken-pronounce-actions">
          <button className="eiken-btn" onClick={() => speak(word.word)}>▶ お手本を聞く</button>
          {speechOK ? (
            <button className="eiken-btn-ghost" onClick={handleListen} disabled={status === "listening"}>
              {status === "listening" ? "🎤 聞き取り中…" : "🎤 発音してみる"}
            </button>
          ) : (
            <span className="eiken-warn">このブラウザは音声認識に対応していません（お手本を聞いてまねしましょう）。</span>
          )}
        </div>

        {status === "done" && (
          <div className="eiken-note-box">
            <div>認識結果：「{transcript}」</div>
            <div style={{ marginTop: 6, fontWeight: 700 }}>近さスコア：{score} / 100</div>
            <div style={{ marginTop: 4 }}>{similarityFeedback(score)}</div>
          </div>
        )}
        {status === "error" && <div className="eiken-warn" style={{ marginTop: 10 }}>{transcript}</div>}
      </div>
    </div>
  );
}

/* ============================================================
   進捗ダッシュボード
   ============================================================ */

function ProgressDashboard({ onBack }) {
  const [, forceRefresh] = useState(0);
  const stats = useMemo(() => getAllStats(LEVEL_META.map((l) => l.level)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const daily = useMemo(() => getDailySeries(14), []); // eslint-disable-line react-hooks/exhaustive-deps
  const streak = useMemo(() => getStreak(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const today = useMemo(() => getTodayStats(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const modeTotals = useMemo(() => getModeTotals(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const totalAttempted = stats.reduce((s, x) => s + x.attempted, 0);
  const totalCorrect = stats.reduce((s, x) => s + x.correct, 0);
  const twoWeekTotal = daily.reduce((s, d) => s + d.attempted, 0);

  // モード別。出題形式の順に並べ、まだ解いていないモードは出さない。
  const modeRows = MODES.map((m) => ({ ...m, ...(modeTotals[m.id] || { attempted: 0, correct: 0 }) }))
    .filter((m) => m.attempted > 0)
    .map((m) => ({ ...m, pct: accuracyPercent(m) }));

  // 「弱い」と言い切るには数が要る。5問以上やったモードが3つ以上あるときだけ指摘する。
  const judgeable = modeRows.filter((m) => m.attempted >= 5);
  const weakest = judgeable.length >= 3
    ? judgeable.reduce((a, b) => (b.pct < a.pct ? b : a))
    : null;

  const fileInputRef = useRef(null);
  const [backupMsg, setBackupMsg] = useState(null);

  const handleExport = () => {
    const d = downloadBackup();
    setBackupMsg({
      kind: "ok",
      text: `${d.attempted}問ぶんの記録を書き出しました。ファイルを安全な場所に保存してください。`,
    });
  };

  const handleImportFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = ""; // 同じファイルを続けて選べるようにする
    if (!file) return;
    const result = parseBackup(await file.text());
    if (!result.ok) {
      setBackupMsg({ kind: "ng", text: result.error });
      return;
    }
    const d = describeBackup(result.backup);
    const when = d.exportedAt ? new Date(d.exportedAt).toLocaleDateString() : "日付不明";
    // 復元は今の記録を置き換える。取り返しがつかないので必ず中身を見せて確認する。
    const okToApply = window.confirm(
      `${when} のバックアップです。\n\n` +
        `・解いた問題　${d.attempted}問（正解 ${d.correct}問）\n` +
        `・学習した日数　${d.days}日\n` +
        `・錯題本（今日の復習）　${d.reviewCount}問\n` +
        `・模擬テスト　${d.tests}回\n` +
        `・単語テスト　${d.vocabTests}回\n\n` +
        `今この端末にある記録は、これで置き換えられます。よろしいですか？`
    );
    if (!okToApply) return;
    applyBackup(result.backup);
    window.location.reload();
  };

  const handleReset = () => {
    if (window.confirm("すべての学習記録を削除します。よろしいですか？")) {
      resetProgress();
      forceRefresh((n) => n + 1);
      window.location.reload();
    }
  };

  // 解いた数に応じた4段階の濃さ。色だけに頼らないよう、マスの中に数字も出す。
  const levelOfCount = (n) => (n === 0 ? 0 : n < 5 ? 1 : n < 10 ? 2 : n < 20 ? 3 : 4);
  const WEEKDAY = ["日", "月", "火", "水", "木", "金", "土"];

  return (
    <div className="eiken-progress">
      <div className="eiken-title-block">
        <div className="eiken-eyebrow">STUDY LOG</div>
        <h1 className="eiken-serif">学習記録</h1>
        <div className="eiken-under" />
      </div>

      {/* ── 子ども向け：続けられているかどうかが一目で分かる部分 ── */}
      <div className="eiken-report-section">
        <div className="eiken-report-head">きみの記録</div>

        <div className="eiken-stat-row">
          <div className="eiken-stat-tile primary">
            <div className="eiken-stat-num">{streak}</div>
            <div className="eiken-stat-unit">日れんぞく</div>
          </div>
          <div className="eiken-stat-tile">
            <div className="eiken-stat-num">{today.attempted}</div>
            <div className="eiken-stat-unit">きょう解いた数</div>
          </div>
          <div className="eiken-stat-tile">
            <div className="eiken-stat-num">{twoWeekTotal}</div>
            <div className="eiken-stat-unit">2週間の合計</div>
          </div>
        </div>

        <div className="eiken-cal-label">この2週間</div>
        <div className="eiken-cal">
          {WEEKDAY.map((w, i) => (
            <div className="eiken-cal-wd" key={`wd${i}`}>{WEEKDAY[daily[i].weekday]}</div>
          ))}
          {daily.map((d, i) => {
            const lv = levelOfCount(d.attempted);
            const isToday = i === daily.length - 1;
            return (
              <div
                className={`eiken-cal-cell lv${lv}${isToday ? " today" : ""}`}
                key={d.date}
                title={`${d.date}：${d.attempted}問`}
              >
                <span className="eiken-cal-day">{d.day}</span>
                <span className="eiken-cal-count">{d.attempted > 0 ? d.attempted : "·"}</span>
              </div>
            );
          })}
        </div>
        <div className="eiken-cal-legend">
          <span>すくない</span>
          {[1, 2, 3, 4].map((n) => <i className={`eiken-cal-chip lv${n}`} key={n} />)}
          <span>おおい</span>
          <span className="eiken-cal-legend-note">マスの数字＝その日に解いた問題数</span>
        </div>
      </div>

      {/* ── 保護者向け：どこが弱いか、どれだけ正解できているか ── */}
      <div className="eiken-report-section">
        <div className="eiken-report-head">くわしい記録</div>

        <div className="eiken-total-card">
          <div className="eiken-total-num">{totalAttempted === 0 ? "-" : `${accuracyPercent({ attempted: totalAttempted, correct: totalCorrect })}%`}</div>
          <div className="eiken-total-sub">全体正答率（のべ{totalAttempted}問中{totalCorrect}問正解）</div>
        </div>

        <div className="eiken-sub-head">出題形式べつの正答率</div>
        {modeRows.length === 0 ? (
          <div className="eiken-empty-note">まだ記録がありません。</div>
        ) : (
          <div className="eiken-level-stats">
            {modeRows.map((m) => (
              <div className="eiken-mode-stat" key={m.id} style={{ "--c": "#1F6B45" }}>
                <div className="eiken-mode-stat-top">
                  <span className="eiken-mode-stat-name">{m.label}</span>
                  {weakest && weakest.id === m.id && <span className="eiken-weak-tag">ここが弱い</span>}
                  <span className="eiken-mode-stat-num">{m.pct}%（{m.attempted}問）</span>
                </div>
                <div className="eiken-level-stat-bar-track">
                  <div className="eiken-level-stat-bar-fill" style={{ width: `${m.pct ?? 0}%` }} />
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="eiken-sub-head">級べつの正答率</div>
        <div className="eiken-level-stats">
          {stats.map((s) => {
            const level = findLevelMeta(s.level);
            const pct = accuracyPercent(s);
            return (
              <div className="eiken-level-stat-row" key={s.level} style={{ "--c": level.color }}>
                <div className="eiken-level-stat-name">{level.levelLabel}</div>
                <div className="eiken-level-stat-bar-track">
                  <div className="eiken-level-stat-bar-fill" style={{ width: `${pct ?? 0}%` }} />
                </div>
                <div className="eiken-level-stat-num">{pct === null ? "未学習" : `${pct}%（${s.attempted}問）`}</div>
              </div>
            );
          })}
        </div>

        <div className="eiken-sub-head">模擬テストの得点推移</div>
        {LEVEL_META.every((lv) => !getTestResults(lv.level).some(isFullResult)) ? (
          <div className="eiken-empty-note">まだ模擬テストを受けていません。</div>
        ) : (
          LEVEL_META.map((lv) => {
            const all = getTestResults(lv.level);
            const list = all.filter(isFullResult);
            if (!list.length) return null;
            const best = list.reduce((b, r) => (r.percent > b.percent ? r : b), list[0]);
            return (
              <div className="eiken-vt-dash" key={lv.level}>
                <div className="eiken-mode-stat-top">
                  <span className="eiken-mode-stat-name" style={{ color: lv.color }}>{lv.levelLabel}</span>
                  <span className="eiken-mode-stat-num">{list.length}回 ／ 最高 {best.percent}%</span>
                </div>
                <ScoreTrend
                  results={list.slice(0, 20).reverse()}
                  color={lv.color}
                  describe={(r) => `${r.setLabel ? `${r.setLabel}　` : ""}${r.examMode === "honban" ? "本番" : "練習"}モード　`}
                />
              </div>
            );
          })
        )}

        <div className="eiken-sub-head">単語テストの得点推移（3級・準2級・2級）</div>
        {VOCAB_TEST_LEVELS.every((lv) => !summarizeVocabTests(lv)) ? (
          <div className="eiken-empty-note">まだ単語テストを受けていません（級を選んで「単語テスト」から受けられます）。</div>
        ) : (
          VOCAB_TEST_LEVELS.map((lv) => {
            const sum = summarizeVocabTests(lv);
            if (!sum) return null;
            const meta = findLevelMeta(lv);
            return (
              <div className="eiken-vt-dash" key={lv}>
                <div className="eiken-mode-stat-top">
                  <span className="eiken-mode-stat-name" style={{ color: meta.color }}>{meta.levelLabel}</span>
                  <span className="eiken-mode-stat-num">
                    {sum.count}回 ／ 最高 {sum.best.percent}% ／ 直近5回の平均 {sum.recentAvg}%
                  </span>
                </div>
                <VocabTestTrend level={lv} color={meta.color} />
              </div>
            );
          })
        )}

        <div className="eiken-sub-head">記録のバックアップ</div>
        <div className="eiken-backup-row">
          <button className="eiken-backup-btn" onClick={handleExport}>
            ⬇ ファイルに書き出す
          </button>
          <button className="eiken-backup-btn" onClick={() => fileInputRef.current?.click()}>
            ⬆ ファイルから戻す
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            style={{ display: "none" }}
            onChange={handleImportFile}
          />
        </div>
        {backupMsg && (
          <div className={`eiken-backup-msg ${backupMsg.kind}`}>{backupMsg.text}</div>
        )}

        <div className="eiken-storage-note">
          この記録はこの端末のブラウザだけに保存されます。別の端末に替えたときや、
          ブラウザの閲覧データを消したときには引き継がれません。
          ときどき書き出して保存しておくと、そうなっても戻せます。
        </div>
      </div>

      <div className="eiken-footer-row">
        <button className="eiken-link-btn danger" onClick={handleReset}>学習記録をすべてリセット</button>
        <button className="eiken-btn-ghost" onClick={onBack}>もどる</button>
      </div>
    </div>
  );
}

/* 級ごとの JSON を import() で読んでいる間に出す表示。
   分割前は同期で取れていたので、この待ち時間は分割で新しく生まれたもの。 */
function LevelLoading({ label }) {
  return (
    <div className="eiken-loading">
      <div className="eiken-spinner" />
      <div className="eiken-loading-text">{label}</div>
    </div>
  );
}

/* ============================================================
   メイン
   ============================================================ */

/** 模擬テストの回をえらぶ（回が複数ある級だけ）。各回の受験回数と最高点を出す */
function TestSetPicker({ level, sets, onPick, onBack }) {
  const results = getTestResults(level.level);
  return (
    <div>
      <button className="eiken-back-link" style={{ marginBottom: 12 }} onClick={onBack}>← モード選択にもどる</button>
      <div className="eiken-set-head">📝 {level.levelLabel} 模擬テスト — 回をえらぶ</div>
      <div className="eiken-set-note">
        2026年度の一次試験と同じ大問構成・問題数・制限時間でつくったオリジナルの問題です（本物の過去問ではありません）。
      </div>
      <div className="eiken-set-list">
        {sets.map((st) => {
          const mineAll = results.filter((r) => (r.setId || level.level) === st.id);
          const mine = mineAll.filter(isFullResult);
          const parts = mineAll.length - mine.length;
          const best = mine.reduce((b, r) => (b == null || r.percent > b ? r.percent : b), null);
          return (
            <button key={st.id} className="eiken-set-card" style={{ "--c": level.color }} onClick={() => onPick(st.id)}>
              <div className="eiken-set-label">{st.label}</div>
              {st.sub && <div className="eiken-set-sub">{st.sub}</div>}
              <div className="eiken-set-score">
                {mine.length ? `受験 ${mine.length}回・最高 ${best}%（前回 ${mine[0].percent}%）` : parts ? "ぜんぶはまだ" : "まだ受けていません"}
                {parts > 0 ? `・部分 ${parts}回` : ""}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function EikenApp({ onExitApp, initialLevel = null }) {
  // トップの「きょうやること」から級を指定して開いたときは、その級のモード選択（一番上が今日の復習）から
  const startLevel = initialLevel && LEVEL_META.some((l) => l.level === initialLevel) ? initialLevel : null;
  const [screen, setScreen] = useState(startLevel ? "modeSelect" : "levelSelect"); // levelSelect | modeSelect | quiz | pronunciation | test | vocabTest | progress
  const [levelId, setLevelId] = useState(startLevel);
  const [mode, setMode] = useState(null);
  const [vocabDirection, setVocabDirection] = useState("en2ja");
  const [vocabUnit, setVocabUnit] = useState(0);
  const [phraseDirection, setPhraseDirection] = useState("en2ja");
  const [phraseUnit, setPhraseUnit] = useState(0);
  const [phraseStyle, setPhraseStyle] = useState("quiz"); // quiz | card
  const [grammarUnit, setGrammarUnit] = useState(0);
  const [dialogueUnit, setDialogueUnit] = useState(0);
  const [listeningPart, setListeningPart] = useState("response");
  const [listeningUnit, setListeningUnit] = useState(0);
  const [readingUnit, setReadingUnit] = useState(0);
  // 復習リストは解答のたびに変わるので、画面を戻るたびに数え直すためのカウンタ
  const [reviewNonce, setReviewNonce] = useState(0);
  // 読み込みに失敗したときの「もう一度」用。増やすと import() をやり直す
  const [loadNonce, setLoadNonce] = useState(0);

  /* 級の本体は import() で読む。読み込み中は level が null になるので、
     その間はスピナーを出す（以前は static import で必ず同期に取れていた）。 */
  const [level, setLevel] = useState(null);
  const [levelError, setLevelError] = useState(false);

  useEffect(() => {
    if (!levelId) {
      setLevel(null);
      setLevelError(false);
      return undefined;
    }
    const cached = peekLevel(levelId);
    if (cached) {
      setLevel(cached);
      setLevelError(false);
      return undefined;
    }
    let alive = true;
    setLevel(null);
    setLevelError(false);
    loadLevel(levelId)
      .then((data) => {
        if (alive) setLevel(data);
      })
      .catch(() => {
        if (alive) setLevelError(true);
      });
    return () => {
      alive = false;
    };
  }, [levelId, loadNonce]);

  /* 模擬テストは別ファイル。模試を開いたときだけ読む。
     回（セット）が複数ある級（準2級）は、先に回をえらぶ（testSetId）。1 回分だけの級は級の id のまま */
  const [test, setTest] = useState(null);
  const [testError, setTestError] = useState(false);
  const [testSetId, setTestSetId] = useState(null);
  const testSets = levelId ? testSetsOf(levelId) : [];
  const activeTestId = testSets.length > 1 ? testSetId : levelId;

  useEffect(() => {
    if (screen !== "test" || !activeTestId) return undefined;
    const cached = peekTest(activeTestId);
    if (cached) {
      setTest(cached);
      setTestError(false);
      return undefined;
    }
    let alive = true;
    setTest(null);
    setTestError(false);
    loadTest(activeTestId)
      .then((data) => {
        if (alive) setTest(data);
      })
      .catch(() => {
        if (alive) setTestError(true);
      });
    return () => {
      alive = false;
    };
  }, [screen, activeTestId, loadNonce]);

  // { total：錯題本の件数, due：きょう出す件数, next：次の期限 }
  const review = useMemo(
    () => (level ? getReviewSummary(level.level) : { total: 0, due: 0, next: null }),
    [level, reviewNonce]
  );
  const reviewCount = review.total;
  const reviewByMode = useMemo(
    () => (level ? getReviewCountByMode(level.level, true) : {}),
    [level, reviewNonce]
  );

  const items = useMemo(() => {
    if (!level || !mode) return [];
    if (mode === "vocab") return buildVocabItems(level, vocabDirection, vocabOfUnit(level, clampVocabUnit(level, vocabUnit)));
    if (mode === "phrases")
      return buildPhraseItems(level, phraseDirection, phrasesOfUnit(level, clampPhraseUnit(level, phraseUnit)));
    if (mode === "grammar") return buildGrammarItems(level, grammarOfUnit(level, clampGrammarUnit(level, grammarUnit)));
    if (mode === "reading") return buildReadingItems(level, readingOfUnit(level, clampReadingUnit(level, readingUnit)));
    if (mode === "listening") {
      const part = clampListeningPart(level, listeningPart);
      if (!part) return [];
      return buildListeningItems(level, listeningOfUnit(level, part, clampListeningUnit(level, part, listeningUnit)));
    }
    if (mode === "dialogue")
      return buildDialogueItems(level, dialogueOfUnit(level, clampDialogueUnit(level, dialogueUnit)));
    if (mode === "review") return buildReviewItems(level, vocabDirection);
    return [];
  }, [
    level,
    mode,
    vocabDirection,
    vocabUnit,
    phraseDirection,
    phraseUnit,
    grammarUnit,
    readingUnit,
    dialogueUnit,
    listeningPart,
    listeningUnit,
    reviewNonce,
  ]);

  // カード表示は配列が変わると先頭にもどるので、組を変えたときだけ作り直す
  const phraseCardList = useMemo(
    () => (level ? phrasesOfUnit(level, clampPhraseUnit(level, phraseUnit)) : []),
    [level, phraseUnit]
  );

  const goModeSelect = useCallback((lvId) => {
    stopSpeaking();
    loadLevel(lvId).catch(() => null); // 先に走らせておく。結果は useEffect が拾う
    setLevelId(lvId);
    setReviewNonce((n) => n + 1);
    setScreen("modeSelect");
  }, []);

  const goMode = useCallback((m) => {
    stopSpeaking();
    setMode(m);
    if (m === "pronunciation") setScreen("pronunciation");
    else if (m === "test") {
      setTestSetId(null);
      setScreen("test");
    }
    else if (m === "vocabTest") setScreen("vocabTest");
    else if (m === "past") setScreen("past");
    else if (m === "writing") setScreen("writing");
    else if (m === "interview") setScreen("interview");
    else if (m === "weakness") setScreen("weakness");
    else setScreen("quiz");
  }, []);

  const backToModeSelect = useCallback(() => {
    stopSpeaking();
    setReviewNonce((n) => n + 1);
    setScreen("modeSelect");
  }, []);

  const backToLevelSelect = useCallback(() => {
    stopSpeaking();
    setScreen("levelSelect");
    setLevelId(null);
  }, []);

  return (
    <div className="eiken-app">
      <style>{`
        .eiken-app {
          --bg: #F7F6F2;
          min-height: 100vh;
          background: var(--bg);
          font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif;
          color: #2A2E27;
          padding: 28px 16px 60px;
        }
        .eiken-inner { max-width: 720px; margin: 0 auto; }
        .eiken-title-block { text-align: center; margin-bottom: 24px; }
        .eiken-eyebrow { font-size: 11px; letter-spacing: 2px; color: #9AA093; font-weight: 700; }
        .eiken-serif { font-family: 'Shippori Mincho', serif; font-size: 30px; margin: 6px 0; }
        .eiken-under { width: 40px; height: 3px; background: #C8323D; margin: 0 auto; }

        .eiken-top-nav { display: flex; justify-content: space-between; align-items: center; max-width: 720px; margin: 0 auto 12px; }
        .eiken-top-nav-right { display: flex; align-items: center; gap: 12px; }
        .eiken-version-badge { font-size: 11px; color: #9AA093; font-weight: 700; letter-spacing: 0.5px; display: flex; flex-direction: column; align-items: flex-end; line-height: 1.3; }
        .eiken-build-date { font-weight: 400; letter-spacing: 0; }
        .eiken-back-link { font-size: 13px; color: #6B7280; cursor: pointer; text-decoration: underline; text-underline-offset: 3px; background: none; border: none; padding: 0; }

        .eiken-loading { max-width: 720px; margin: 40px auto; display: flex; flex-direction: column; align-items: center; gap: 14px; }
        .eiken-spinner { width: 28px; height: 28px; border: 3px solid #E4E2DA; border-top-color: #C8323D; border-radius: 50%; animation: eiken-spin 0.8s linear infinite; }
        @keyframes eiken-spin { to { transform: rotate(360deg); } }
        @media (prefers-reduced-motion: reduce) { .eiken-spinner { animation-duration: 2.4s; } }
        .eiken-loading-text { font-size: 13px; color: #6B7280; }

        .eiken-official-box { max-width: 720px; margin: 24px auto 0; background: #FBFAF6; border: 1px solid #E4E2DA; border-radius: 10px; padding: 16px 18px; }
        .eiken-official-title { font-weight: 800; font-size: 14px; margin-bottom: 6px; }
        .eiken-official-desc { font-size: 12.5px; color: #6B7280; line-height: 1.6; margin-bottom: 10px; }
        .eiken-official-links { display: flex; flex-direction: column; gap: 6px; }
        .eiken-official-link { font-size: 13px; color: #2F5D8A; text-decoration: underline; text-underline-offset: 2px; }
        .eiken-official-link:hover { color: #1E3F63; }

        .eiken-level-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; max-width: 720px; margin: 0 auto; }
        @media (max-width: 480px) { .eiken-level-grid { grid-template-columns: 1fr; } }
        .eiken-level-card {
          border: 2px solid var(--c); border-radius: 10px; padding: 16px; text-align: left;
          background: #fff; cursor: pointer; transition: transform 0.1s ease, box-shadow 0.15s ease;
        }
        .eiken-level-card:hover { transform: translateY(-2px); box-shadow: 0 4px 10px rgba(0,0,0,0.08); }
        .eiken-level-card .lv-label { font-size: 20px; font-weight: 800; color: var(--c); }
        .eiken-level-card .lv-sub { font-size: 12.5px; color: #6B7280; margin-top: 4px; }
        .eiken-level-card .lv-stat { font-size: 11.5px; color: #9AA093; margin-top: 8px; }

        .eiken-mode-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; max-width: 720px; margin: 0 auto; }
        @media (max-width: 480px) { .eiken-mode-grid { grid-template-columns: 1fr; } }
        .eiken-mode-card {
          border: 2px solid var(--c); border-radius: 10px; padding: 16px; text-align: left;
          background: #fff; cursor: pointer;
        }
        .eiken-mode-card:hover { opacity: 0.9; }
        .eiken-mode-card .icon { font-size: 22px; }
        .eiken-mode-card .label { font-weight: 800; color: var(--c); margin-top: 6px; }
        .eiken-mode-card .desc { font-size: 12px; color: #6B7280; margin-top: 2px; }
        .eiken-mode-card.wide { grid-column: 1 / -1; border-width: 3px; background: #FBFAF6; }
        /* 復習カードは最優先でやってほしいので、他のモードより目立たせる */
        .eiken-review-card { background: #FFF7ED; border-color: #F59E0B; }
        .eiken-review-card .label { color: #B45309; }
        .eiken-review-card .desc { color: #92400E; }
        .eiken-review-card.idle { background: #fff; border-color: #E4E2DA; cursor: default; }
        .eiken-review-card.idle .label { color: #6B7280; }
        .eiken-review-card.idle .desc { color: #6B7280; }
        .eiken-set-head { font-size: 18px; font-weight: 800; margin-bottom: 6px; }
        .eiken-set-note { font-size: 12.5px; color: #6B7280; line-height: 1.6; margin-bottom: 12px; }
        .eiken-set-list { display: flex; flex-direction: column; gap: 10px; }
        .eiken-set-card { text-align: left; background: #fff; border: 2px solid var(--c); border-radius: 12px; padding: 14px 16px; cursor: pointer; font-family: inherit; min-height: 44px; }
        .eiken-set-label { font-size: 17px; font-weight: 800; color: var(--c); }
        .eiken-set-sub { font-size: 12px; color: #6B7280; margin-top: 2px; }
        .eiken-set-score { font-size: 13px; color: #2B2E28; margin-top: 6px; font-variant-numeric: tabular-nums; }
        .eiken-level-card .lv-due { color: #C8323D; font-weight: 700; }

        .eiken-quiz, .eiken-pronounce, .eiken-progress { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #E4E2DA; border-radius: 12px; padding: 22px; }

        /* ── 学習記録（レポート）── */
        .eiken-report-section { margin-bottom: 26px; }
        .eiken-report-head {
          font-weight: 800; font-size: 15px; color: #1A1A1A;
          padding-bottom: 6px; margin-bottom: 12px; border-bottom: 2px solid #E4E2DA;
        }
        .eiken-sub-head { font-size: 13px; font-weight: 700; color: #6B7280; margin: 18px 0 8px; }
        .eiken-empty-note { font-size: 13px; color: #6B7280; padding: 8px 0; }

        .eiken-stat-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        .eiken-stat-tile {
          background: #fff; border: 1px solid #E4E2DA; border-radius: 10px;
          padding: 12px 8px; text-align: center;
        }
        .eiken-stat-tile.primary { border-color: #1F6B45; border-width: 2px; background: #F2F8F4; }
        .eiken-stat-num { font-size: 28px; font-weight: 800; color: #1F6B45; line-height: 1.1; }
        .eiken-stat-tile:not(.primary) .eiken-stat-num { color: #1A1A1A; }
        .eiken-stat-unit { font-size: 11px; color: #6B7280; margin-top: 4px; }

        .eiken-cal-label { font-size: 13px; font-weight: 700; color: #6B7280; margin: 18px 0 8px; }
        .eiken-cal { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
        .eiken-cal-wd { text-align: center; font-size: 11px; color: #6B7280; padding-bottom: 2px; }
        .eiken-cal-cell {
          aspect-ratio: 1 / 1; border-radius: 8px; display: flex; flex-direction: column;
          align-items: center; justify-content: center; gap: 1px; border: 1px solid transparent;
        }
        .eiken-cal-day { font-size: 9px; opacity: 0.75; line-height: 1; }
        .eiken-cal-count { font-size: 14px; font-weight: 800; line-height: 1; }
        /* 解いた数の4段階。1色を薄→濃で使う（虹色にしない） */
        .eiken-cal-cell.lv0 { background: #EDEBE3; color: #9CA3AF; }
        .eiken-cal-cell.lv1 { background: #D6E7DC; color: #24513C; }
        .eiken-cal-cell.lv2 { background: #A7CDB8; color: #1C4433; }
        .eiken-cal-cell.lv3 { background: #5DA582; color: #FFFFFF; }
        .eiken-cal-cell.lv4 { background: #1F6B45; color: #FFFFFF; }
        .eiken-cal-cell.today { border-color: #1A1A1A; }

        .eiken-cal-legend {
          display: flex; align-items: center; gap: 4px; flex-wrap: wrap;
          font-size: 11px; color: #6B7280; margin-top: 8px;
        }
        .eiken-cal-chip { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
        .eiken-cal-chip.lv1 { background: #D6E7DC; }
        .eiken-cal-chip.lv2 { background: #A7CDB8; }
        .eiken-cal-chip.lv3 { background: #5DA582; }
        .eiken-cal-chip.lv4 { background: #1F6B45; }
        .eiken-cal-legend-note { width: 100%; margin-top: 2px; }

        /* モード名は「5級」より長いので、ラベル行とバーを縦に積んで折り返しを防ぐ */
        .eiken-mode-stat { margin-bottom: 12px; }
        .eiken-mode-stat-top {
          display: flex; align-items: baseline; gap: 6px; margin-bottom: 5px;
        }
        .eiken-mode-stat-name { font-size: 13px; font-weight: 700; color: #1A1A1A; white-space: nowrap; }
        .eiken-mode-stat-num { margin-left: auto; font-size: 12px; color: #6B7280; white-space: nowrap; }
        .eiken-weak-tag {
          display: inline-block; padding: 1px 6px; border-radius: 4px; white-space: nowrap;
          background: #FEF3C7; color: #92400E; font-size: 10px; font-weight: 700;
        }
        /* スマホ幅では横並びにすると文字が折り返すため、縦に積んで全幅にする */
        .eiken-backup-row { display: flex; flex-direction: column; gap: 8px; }
        .eiken-backup-btn {
          width: 100%; padding: 11px 12px; border-radius: 8px; white-space: nowrap;
          border: 1px solid #1F6B45; background: #fff; color: #1F6B45;
          font-size: 13px; font-weight: 700; cursor: pointer;
        }
        .eiken-backup-btn:hover { background: #F2F8F4; }
        .eiken-backup-msg {
          margin-top: 8px; padding: 8px 10px; border-radius: 6px;
          font-size: 12px; line-height: 1.6;
        }
        .eiken-backup-msg.ok { background: #F2F8F4; color: #1C4433; }
        .eiken-backup-msg.ng { background: #FEF2F2; color: #991B1B; }

        .eiken-storage-note {
          font-size: 11px; color: #9CA3AF; line-height: 1.6; margin-top: 18px;
          padding-top: 12px; border-top: 1px dashed #E4E2DA;
        }

        /* リスニングの出題形式ラベルと、Real-Life形式の状況説明 */
        /* 形式ラベルは独立した行にする（説明文と並べると中途半端に折り返す） */
        .eiken-part-tag {
          display: block; width: fit-content; margin-bottom: 6px; padding: 2px 8px; border-radius: 4px;
          background: #1F6B45; color: #fff; font-size: 11px; font-weight: 700;
        }
        .eiken-situation {
          margin: 10px 0; padding: 10px 12px; border-left: 3px solid #1F6B45;
          background: #F2F8F4; font-size: 13px; line-height: 1.7; color: #1A1A1A;
        }

        .eiken-progressbar { margin-bottom: 16px; }
        .eiken-progressbar-track { height: 6px; background: #EDEBE3; border-radius: 4px; overflow: hidden; }
        .eiken-progressbar-fill { height: 100%; background: var(--c); transition: width 0.2s ease; }
        .eiken-progressbar-label { font-size: 11.5px; color: #9AA093; margin-top: 6px; text-align: right; }

        .eiken-qhead-eyebrow { font-size: 12px; color: #9AA093; font-weight: 700; margin-bottom: 6px; }
        .eiken-qhead-main { font-size: 22px; font-weight: 800; display: flex; align-items: center; gap: 8px; }
        .eiken-qhead-main.sentence { font-size: 17px; font-weight: 600; line-height: 1.6; font-family: 'Space Mono', monospace; }
        .eiken-qhead-sub { font-size: 12.5px; color: #6B7280; margin-top: 4px; }

        .eiken-speak-btn { border: none; background: #F0EFE9; border-radius: 50%; width: 32px; height: 32px; cursor: pointer; font-size: 15px; }
        .eiken-speak-btn.small { width: 26px; height: 26px; font-size: 12px; margin-left: 8px; }
        .eiken-speak-btn.tiny { width: 20px; height: 20px; font-size: 10px; margin-left: 6px; border-radius: 50%; }
        .eiken-play-btn {
          margin-top: 10px; border: 1.5px solid var(--c); color: var(--c); background: #fff;
          border-radius: 20px; padding: 8px 16px; font-weight: 700; font-size: 13px; cursor: pointer;
        }
        .eiken-hint { font-size: 11.5px; color: #9AA093; margin-top: 8px; }
        .eiken-warn { font-size: 12px; color: #8A6D2F; margin-top: 8px; }

        .eiken-passage-box { background: #FAFAF6; border-left: 3px solid var(--c); padding: 12px 14px; border-radius: 4px; }
        .eiken-passage-title-row { display: flex; justify-content: space-between; align-items: center; }
        .eiken-passage-title { font-weight: 800; }
        .eiken-passage-text { font-size: 14px; line-height: 1.8; margin-top: 8px; font-family: 'Space Mono', monospace; }

        .eiken-dialogue-box { background: #FAFAF6; border-left: 3px solid var(--c); padding: 12px 14px; border-radius: 4px; margin-top: 8px; display: flex; flex-direction: column; gap: 8px; }
        .eiken-dialogue-line { font-size: 14px; line-height: 1.6; }
        .eiken-speaker { font-weight: 800; margin-right: 8px; }
        .eiken-speaker-A { color: #2F5D8A; }
        .eiken-speaker-B { color: #8A3B2F; }
        .eiken-dialogue-blank { font-weight: 800; color: var(--c); background: #FFF3D6; padding: 2px 8px; border-radius: 4px; }
        .eiken-dialogue-text { font-family: 'Space Mono', monospace; }

        .eiken-choices { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 18px; }
        @media (max-width: 480px) { .eiken-choices { grid-template-columns: 1fr; } }
        .eiken-choice-btn {
          text-align: left; padding: 12px 14px; border: 2px solid #D8DCD3; border-radius: 8px; background: #fff;
          cursor: pointer; font-size: 14.5px; transition: border-color 0.15s ease;
        }
        .eiken-choice-btn:hover:not(:disabled) { border-color: var(--c); }
        .eiken-choice-btn.correct { border-color: #2F7A4F; background: #EAF6EE; color: #2F7A4F; font-weight: 700; }
        .eiken-choice-btn.wrong { border-color: #C8323D; background: #F8EEEA; color: #C8323D; font-weight: 700; }
        .eiken-choice-btn:disabled { cursor: default; }

        .eiken-explain { margin-top: 20px; border-top: 1px dashed #D8DCD3; padding-top: 16px; }
        .eiken-explain-title { font-weight: 800; margin-bottom: 10px; }
        .eiken-explain-list { display: flex; flex-direction: column; gap: 8px; margin-bottom: 12px; }
        .eiken-explain-item { display: flex; gap: 8px; font-size: 13.5px; line-height: 1.6; }
        .eiken-explain-mark { flex-shrink: 0; font-weight: 800; width: 16px; }
        .eiken-explain-mark.ok { color: #2F7A4F; }
        .eiken-explain-mark.ng { color: #C8323D; }

        .eiken-example-box, .eiken-note-box {
          background: #F5F6F1; border-left: 3px solid var(--c); padding: 10px 14px; border-radius: 4px; margin-bottom: 12px; font-size: 13.5px;
        }
        .eiken-example-row { display: flex; align-items: center; }
        .eiken-example-en { font-family: 'Space Mono', monospace; }
        .eiken-example-ja { color: #6B7280; margin-top: 4px; font-size: 12.5px; }
        .eiken-note-point { font-weight: 700; margin-bottom: 4px; }
        .eiken-note-ja { color: #555F52; }

        .eiken-next-row { display: flex; justify-content: flex-end; }
        .eiken-btn {
          font-weight: 700; font-size: 14.5px; border: none; border-radius: 20px; padding: 10px 22px;
          cursor: pointer; color: #fff; background: var(--c);
        }
        .eiken-btn:hover { opacity: 0.9; }
        .eiken-btn:disabled { background: #C9CDC4; cursor: not-allowed; }
        .eiken-btn-ghost {
          background: #fff; color: var(--c); border: 1.5px solid var(--c); font-weight: 700;
          border-radius: 20px; padding: 10px 22px; cursor: pointer;
        }
        .eiken-link-btn { background: none; border: none; font-size: 12.5px; text-decoration: underline; cursor: pointer; color: #6B7280; }
        .eiken-link-btn.danger { color: #C8323D; }

        .eiken-result { text-align: center; padding: 20px; }
        .eiken-result-big { font-family: 'Shippori Mincho', serif; font-size: 48px; font-weight: 800; color: var(--c); }
        .eiken-result-sub { font-size: 13px; color: #6B7280; margin-top: 6px; }
        .eiken-result-actions { display: flex; gap: 10px; justify-content: center; margin-top: 22px; flex-wrap: wrap; }

        .eiken-empty { text-align: center; padding: 40px 20px; color: #9AA093; }

        .eiken-word-grid { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; margin-bottom: 18px; }
        .eiken-word-chip {
          border: 1.5px solid #D8DCD3; border-radius: 20px; padding: 6px 14px; background: #fff; cursor: pointer; font-size: 13px;
        }
        .eiken-word-chip.active { border-color: var(--c); background: var(--c); color: #fff; font-weight: 700; }
        .eiken-vocab-controls { max-width: 720px; margin: 0 auto 12px; display: flex; flex-direction: column; gap: 8px; }
        .eiken-control-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .eiken-control-label { font-size: 11.5px; font-weight: 700; color: #9AA093; width: 56px; flex-shrink: 0; }
        .eiken-unit-select { font: inherit; font-size: 16px; font-weight: 600; color: #2B2E28; background: #fff; border: 1.5px solid #D8DCD3; border-radius: 10px; padding: 8px 12px; flex: 1; min-width: 0; max-width: 280px; cursor: pointer; }
        .eiken-no-input { flex: 0 0 104px; max-width: 120px; cursor: text; }
        .eiken-no-range { margin-top: 2px; }
        .eiken-unit-select:focus { outline: 2px solid var(--c, #2F7A4F); outline-offset: 1px; }
        .eiken-pronounce-card { border-top: 1px dashed #D8DCD3; padding-top: 16px; }
        .eiken-pronounce-actions { display: flex; gap: 10px; margin-top: 14px; flex-wrap: wrap; align-items: center; }

        .eiken-total-card { text-align: center; background: #FAFAF6; border-radius: 10px; padding: 20px; margin-bottom: 20px; }
        .eiken-total-num { font-family: 'Shippori Mincho', serif; font-size: 40px; font-weight: 800; color: #C8323D; }
        .eiken-total-sub { font-size: 12.5px; color: #6B7280; margin-top: 6px; }
        .eiken-level-stats { display: flex; flex-direction: column; gap: 10px; }
        .eiken-level-stat-row { display: grid; grid-template-columns: 60px 1fr 110px; align-items: center; gap: 10px; }
        .eiken-level-stat-name { font-weight: 800; color: var(--c); font-size: 13px; }
        .eiken-level-stat-bar-track { height: 8px; background: #EDEBE3; border-radius: 4px; overflow: hidden; }
        .eiken-level-stat-bar-fill { height: 100%; background: var(--c); }
        .eiken-level-stat-num { font-size: 11.5px; color: #6B7280; text-align: right; }
        /* ── 単語テスト ── */
        .eiken-vt-lead { font-size: 13px; color: #555F52; line-height: 1.7; }
        .eiken-word-chip:disabled { opacity: 0.45; cursor: not-allowed; }
        .eiken-vt-unit { max-width: 130px; }
        .eiken-vt-tilde { color: #6B7280; }
        .eiken-vt-summary { text-align: center; font-size: 13.5px; color: #2A2E27; margin-top: 4px; }
        .eiken-choice-btn.selected { border-color: var(--c); background: #F5F4EE; font-weight: 700; box-shadow: inset 0 0 0 1px var(--c); }
        .eiken-vt-hint { font-family: 'Space Mono', monospace; letter-spacing: 1px; color: #2A2E27; }
        .eiken-vt-input {
          width: 100%; box-sizing: border-box; margin-top: 14px; font: inherit; font-size: 18px;
          font-family: 'Space Mono', monospace; padding: 12px 14px; border: 2px solid #D8DCD3; border-radius: 8px;
        }
        .eiken-vt-input:focus { outline: none; border-color: var(--c); }
        .eiken-vt-sheet { display: flex; flex-wrap: wrap; gap: 6px; }
        .eiken-vt-cell {
          min-width: 34px; height: 34px; border-radius: 8px; border: 1.5px solid #D8DCD3; background: #fff;
          font-size: 12.5px; color: #6B7280; cursor: pointer;
        }
        .eiken-vt-cell.done { background: #EDEBE3; color: #2A2E27; font-weight: 700; }
        .eiken-vt-cell.current { border-color: var(--c); box-shadow: inset 0 0 0 1px var(--c); }
        .eiken-vt-percent { font-size: 16px; font-weight: 800; color: #2A2E27; margin-top: 2px; }
        .eiken-vt-words { display: flex; flex-direction: column; gap: 10px; }
        .eiken-vt-word { border: 1px solid #E4E2DA; border-left: 4px solid #C8323D; border-radius: 8px; padding: 10px 12px; }
        .eiken-vt-word.ok { border-left-color: #2F7A4F; }
        .eiken-vt-word-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .eiken-vt-word-en { font-size: 17px; font-weight: 800; }
        .eiken-vt-word-meta { font-size: 12px; color: #6B7280; }
        .eiken-vt-word-meaning { font-size: 14px; margin-top: 4px; }
        .eiken-vt-yours { font-size: 12.5px; color: #C8323D; margin-top: 2px; }
        .eiken-vt-history { margin-top: 10px; display: flex; flex-direction: column; gap: 4px; }
        .eiken-vt-history-row { display: flex; gap: 10px; flex-wrap: wrap; font-size: 12px; color: #6B7280; }
        .eiken-vt-history-row b { margin-left: auto; color: #2A2E27; }
        .eiken-vt-dash { margin-bottom: 14px; }
        /* 得点推移：1系列の縦棒。グリッドは控えめ、値はキャプションとツールチップで出す */
        .eiken-vt-chart { position: relative; height: 96px; display: flex; align-items: flex-end; gap: 2px; padding-right: 26px; border-bottom: 1px solid #D8DCD3; }
        .eiken-vt-grid { position: absolute; left: 0; right: 26px; border-top: 1px dashed #EDEBE3; }
        .eiken-vt-col { flex: 1; max-width: 28px; height: 100%; display: flex; align-items: flex-end; cursor: pointer; position: relative; z-index: 1; }
        .eiken-vt-bar { width: 100%; background: var(--c); border-radius: 4px 4px 0 0; opacity: 0.85; }
        .eiken-vt-col.hover .eiken-vt-bar { opacity: 1; outline: 2px solid #2A2E27; outline-offset: 1px; }
        .eiken-vt-axis { position: absolute; right: 0; top: -6px; bottom: -6px; display: flex; flex-direction: column; justify-content: space-between; font-size: 9.5px; color: #9AA093; }
        .eiken-vt-caption { font-size: 11.5px; color: #6B7280; margin-top: 6px; }
        .eiken-vt-caption b { color: #2A2E27; white-space: nowrap; }
        .eiken-footer-row { display: flex; justify-content: space-between; align-items: center; margin-top: 22px; }
      `}</style>

      <div className="eiken-top-nav">
        <button className="eiken-back-link" onClick={() => setScreen("progress")}>📊 学習記録</button>
        <div className="eiken-top-nav-right">
          <span className="eiken-version-badge">v{APP_VERSION}<span className="eiken-build-date">{BUILD_DATE}</span></span>
          {onExitApp && <button className="eiken-back-link" onClick={onExitApp}>他のアプリへ</button>}
        </div>
      </div>

      {screen === "levelSelect" && (
        <>
          <div className="eiken-title-block">
            <div className="eiken-eyebrow">EIKEN MASTER — 英検 5級〜1級 総合対策</div>
            <h1 className="eiken-serif">英検マスター</h1>
            <div className="eiken-under" />
          </div>
          <div className="eiken-level-grid">
            {LEVEL_META.map((lv) => {
              const stats = getLevelStats(lv.level);
              const pct = accuracyPercent(stats);
              const due = getReviewSummary(lv.level).due;
              return (
                <button key={lv.level} className="eiken-level-card" style={{ "--c": lv.color }} onClick={() => goModeSelect(lv.level)}>
                  <div className="lv-label">{lv.levelLabel}</div>
                  <div className="lv-sub">{lv.levelSub}</div>
                  <div className="lv-stat">
                    {pct === null ? "まだ未学習" : `正答率 ${pct}%（${stats.attempted}問）`}
                    {due > 0 && <span className="lv-due">　今日の復習 {due}問</span>}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="eiken-official-box">
            <div className="eiken-official-title">📄 官方真题（公式の過去問）</div>
            <div className="eiken-official-desc">
              本アプリの模擬テストはすべてオリジナル問題です。著作権保護対象の実際の過去問は、日本英語検定協会の公式サイトで確認できます。
            </div>
            <div className="eiken-official-links">
              {OFFICIAL_LINKS.map((link) => (
                <a key={link.url} className="eiken-official-link" href={link.url} target="_blank" rel="noopener noreferrer">
                  {link.label}
                </a>
              ))}
            </div>
          </div>
        </>
      )}

      {levelId && !level && screen !== "levelSelect" && screen !== "progress" && (
        <>
          <button className="eiken-back-link" style={{ marginBottom: 12 }} onClick={backToLevelSelect}>← 級を選び直す</button>
          {levelError ? (
            <div className="eiken-empty">
              この級の問題を読み込めませんでした。通信を確認して、もう一度ためしてください。
              <div style={{ marginTop: 10 }}>
                <button className="eiken-btn-ghost" onClick={() => setLoadNonce((n) => n + 1)}>もう一度</button>
              </div>
            </div>
          ) : (
            <LevelLoading label={`${findLevelMeta(levelId).levelLabel}の問題を読み込んでいます…`} />
          )}
        </>
      )}

      {screen === "modeSelect" && level && (
        <>
          <button className="eiken-back-link" style={{ marginBottom: 12 }} onClick={backToLevelSelect}>← 級を選び直す</button>
          <div className="eiken-title-block">
            <div className="eiken-eyebrow">{level.levelLabel} — {level.levelSub}</div>
            <h1 className="eiken-serif">学習モードを選ぶ</h1>
            <div className="eiken-under" />
          </div>
          <div className="eiken-mode-grid">
            {reviewCount > 0 && (
              <button
                className={`eiken-mode-card wide eiken-review-card${review.due ? "" : " idle"}`}
                style={{ "--c": level.color }}
                onClick={() => review.due && goMode("review")}
                disabled={!review.due}
              >
                <div className="icon">🔁</div>
                <div className="label">
                  今日の復習{review.due > 0 ? `（${review.due}問）` : ""}
                </div>
                <div className="desc">
                  {review.due > 0
                    ? MODES.filter((m) => reviewByMode[m.id])
                        .map((m) => `${m.label} ${reviewByMode[m.id]}`)
                        .join(" ／ ")
                    : `きょうの分はおわり。次は ${review.next ? review.next.slice(5).replace("-", "/") : "—"}`}
                  {` ・ 錯題本 ${reviewCount}問（${REVIEW_INTERVALS.join("→")}日後に出し、${GRADUATE_STREAK}回続けて正解で外れる）`}
                </div>
              </button>
            )}
            {MODES.filter((m) => !m.levels || m.levels.includes(level.level)).map((m) => (
              <button
                key={m.id}
                className={`eiken-mode-card ${m.wide ? "wide" : ""}`}
                style={{ "--c": level.color }}
                onClick={() => goMode(m.id)}
              >
                <div className="icon">{m.icon}</div>
                <div className="label">{m.label}</div>
                <div className="desc">{m.desc}</div>
              </button>
            ))}
          </div>
          {reviewCount > 0 && (
            <button
              className="eiken-back-link"
              style={{ marginTop: 14 }}
              onClick={() => {
                if (window.confirm(`${level.levelLabel} の錯題本${reviewCount}問をすべて消します。よろしいですか？`)) {
                  clearLevelReview(level.level);
                  setReviewNonce((n) => n + 1);
                }
              }}
            >
              錯題本を空にする
            </button>
          )}
        </>
      )}

      {screen === "quiz" && level && mode && (
        <>
          <button className="eiken-back-link" style={{ marginBottom: 12 }} onClick={backToModeSelect}>← モード選択にもどる</button>
          {mode === "vocab" && (
            <div className="eiken-vocab-controls">
              <div className="eiken-control-row">
                <span className="eiken-control-label">出題方向</span>
                <button
                  className={`eiken-word-chip ${vocabDirection === "en2ja" ? "active" : ""}`}
                  style={{ "--c": level.color }}
                  onClick={() => setVocabDirection("en2ja")}
                >
                  英語 → 日本語
                </button>
                <button
                  className={`eiken-word-chip ${vocabDirection === "ja2en" ? "active" : ""}`}
                  style={{ "--c": level.color }}
                  onClick={() => setVocabDirection("ja2en")}
                >
                  日本語 → 英語
                </button>
              </div>
              <VocabUnitSelect level={level} value={clampVocabUnit(level, vocabUnit)} onChange={setVocabUnit} allowAll />
            </div>
          )}
          {mode === "phrases" && (
            <div className="eiken-vocab-controls">
              <div className="eiken-control-row">
                <span className="eiken-control-label">学び方</span>
                <button
                  className={`eiken-word-chip ${phraseStyle === "quiz" ? "active" : ""}`}
                  style={{ "--c": level.color }}
                  onClick={() => setPhraseStyle("quiz")}
                >
                  クイズ
                </button>
                <button
                  className={`eiken-word-chip ${phraseStyle === "card" ? "active" : ""}`}
                  style={{ "--c": level.color }}
                  onClick={() => { stopSpeaking(); setPhraseStyle("card"); }}
                >
                  カード
                </button>
              </div>
              {phraseStyle === "quiz" && (
                <div className="eiken-control-row">
                  <span className="eiken-control-label">出題方向</span>
                  <button
                    className={`eiken-word-chip ${phraseDirection === "en2ja" ? "active" : ""}`}
                    style={{ "--c": level.color }}
                    onClick={() => setPhraseDirection("en2ja")}
                  >
                    英語 → 日本語
                  </button>
                  <button
                    className={`eiken-word-chip ${phraseDirection === "ja2en" ? "active" : ""}`}
                    style={{ "--c": level.color }}
                    onClick={() => setPhraseDirection("ja2en")}
                  >
                    日本語 → 英語
                  </button>
                </div>
              )}
              <PhraseUnitSelect level={level} value={clampPhraseUnit(level, phraseUnit)} onChange={setPhraseUnit} allowAll />
            </div>
          )}
          {mode === "grammar" && grammarUnitCount(level) > 1 && (
            <div className="eiken-vocab-controls">
              <GrammarUnitSelect level={level} value={clampGrammarUnit(level, grammarUnit)} onChange={setGrammarUnit} allowAll />
            </div>
          )}
          {mode === "reading" && readingUnitCount(level) > 1 && (
            <div className="eiken-vocab-controls">
              <ReadingUnitSelect level={level} value={clampReadingUnit(level, readingUnit)} onChange={setReadingUnit} allowAll />
            </div>
          )}
          {mode === "dialogue" && dialogueUnitCount(level) > 1 && (
            <div className="eiken-vocab-controls">
              <DialogueUnitSelect level={level} value={clampDialogueUnit(level, dialogueUnit)} onChange={setDialogueUnit} allowAll />
            </div>
          )}
          {mode === "listening" && listeningParts(level).length > 0 && (
            <div className="eiken-vocab-controls">
              <ListeningPartSelect
                level={level}
                value={clampListeningPart(level, listeningPart)}
                onChange={(p) => { stopSpeaking(); setListeningPart(p); setListeningUnit(0); }}
              />
              <ListeningUnitSelect
                level={level}
                part={clampListeningPart(level, listeningPart)}
                value={clampListeningUnit(level, clampListeningPart(level, listeningPart), listeningUnit)}
                onChange={(u) => { stopSpeaking(); setListeningUnit(u); }}
                allowAll
              />
            </div>
          )}
          {mode === "phrases" && phraseStyle === "card" ? (
            <PhraseCards level={level} phrases={phraseCardList} />
          ) : (
            <ChoiceQuiz level={level} mode={mode} items={items} accent={level.color} onExit={backToModeSelect} />
          )}
        </>
      )}

      {screen === "test" && level && !activeTestId && (
        <TestSetPicker level={level} sets={testSets} onPick={setTestSetId} onBack={backToModeSelect} />
      )}

      {screen === "test" && level && activeTestId && (
        <>
          {testSets.length > 1 ? (
            <button className="eiken-back-link" style={{ marginBottom: 12 }} onClick={() => { stopSpeaking(); setTestSetId(null); }}>← 回をえらびなおす</button>
          ) : (
            <button className="eiken-back-link" style={{ marginBottom: 12 }} onClick={backToModeSelect}>← モード選択にもどる</button>
          )}
          {test && (test.setId || test.level) === activeTestId ? (
            <EikenTest key={activeTestId} test={test} onExit={testSets.length > 1 ? () => setTestSetId(null) : backToModeSelect} />
          ) : testError ? (
            <div className="eiken-empty">
              模擬テストの読み込みに失敗しました。通信を確認して、もう一度ためしてください。
              <div style={{ marginTop: 10 }}>
                <button className="eiken-btn-ghost" onClick={() => setLoadNonce((n) => n + 1)}>もう一度</button>
              </div>
            </div>
          ) : (
            <LevelLoading label="模擬テストを読み込んでいます…" />
          )}
        </>
      )}

      {screen === "past" && level && <EikenPastPapers key={level.level} level={level} onExit={backToModeSelect} />}
      {screen === "writing" && level && <EikenWriting key={level.level} level={level} onExit={backToModeSelect} />}
      {screen === "interview" && level && <EikenInterview key={level.level} level={level} onExit={backToModeSelect} />}
      {screen === "weakness" && level && (
        <EikenWeakness
          key={level.level}
          level={level}
          availableModes={MODES.filter((m) => !m.levels || m.levels.includes(level.level)).map((m) => m.id)}
          onGo={goMode}
          onExit={backToModeSelect}
        />
      )}

      {screen === "vocabTest" && level && hasVocabTest(level.level) && (
        <>
          <button className="eiken-back-link" style={{ marginBottom: 12 }} onClick={backToModeSelect}>← モード選択にもどる</button>
          <EikenVocabTest key={level.level} level={level} onExit={backToModeSelect} />
        </>
      )}

      {screen === "pronunciation" && level && (
        <>
          <button className="eiken-back-link" style={{ marginBottom: 12 }} onClick={backToModeSelect}>← モード選択にもどる</button>
          <PronunciationMode level={level} accent={level.color} />
        </>
      )}

      {screen === "progress" && (
        <ProgressDashboard onBack={() => setScreen(levelId ? "modeSelect" : "levelSelect")} />
      )}
    </div>
  );
}
