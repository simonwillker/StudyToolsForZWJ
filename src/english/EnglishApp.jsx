/* ============================================================
   📘 英语学习（トップの 1 枚のカード。v1.80.0〜、ZY と Guest）

   中国語話者の大人向け。画面と解説は中国語（简体），英文には中文翻译。
   - 单词：英语六级（CET-6）。20 語 1 組。单词卡片（认识／不认识）・英→中・中→英・听音选词・错词本
   - 听力：日常水平。20 問 1 組。音声はブラウザの読み上げ（eikenSpeech.js）。スクリプト・中文翻译・解说
   - 阅读：财经・IT。本文（段落ごとに中文翻译）・重要语汇・設問・解说
   - 会话：日常水平の場面。会話文（1 行ずつ読み上げ・中文）・重要表达・練習（空所補充・応答選択）
   見た目は英検マスター（eikenStyles.js の EIKEN_CSS）と同じ。記録は progress.js（englishProgressV1）。
   データは src/data/english/*.json（追加のしかたは src/data/english/README.md）。
   ============================================================ */

import React, { useEffect, useMemo, useRef, useState } from "react";
import BOOK_LIST from "../data/english/books.json";
import VOCAB_CET6 from "../data/english/vocab.json";
import VOCAB_CET4 from "../data/english/vocab-cet4.json";
import VOCAB_BIZ from "../data/english/vocab-business.json";
import VOCAB_IT from "../data/english/vocab-it.json";
import VOCAB_DAILY from "../data/english/vocab-daily.json";
import LISTENING from "../data/english/listening.json";
import READING from "../data/english/reading.json";
import DIALOGUE from "../data/english/dialogue.json";
import { EIKEN_CSS } from "../eikenStyles";
import { speak, speakLines, stopSpeaking, isSpeechSynthesisSupported } from "../eikenSpeech";
import { recordStudy, newStudySession } from "../studyLog";
import { getLearner } from "../learner";
import {
  loadState, saveState, recordAnswer, partStats, dueIds, mistakeIds, itemRecord, shuffle, partOf,
  buildBackup, parseBackup, mergeStates, backupFileName, STUDY_APP, PART_LABELS,
} from "./progress";

const APP_VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "";
const ACCENT = "#2F5D8A";
const L_UNIT = LISTENING.unitSize || 20;

/* 単語帳（books.json の順）。単語の id の頭で単語帳がわかる */
const VOCAB_FILES = { "vocab.json": VOCAB_CET6, "vocab-cet4.json": VOCAB_CET4, "vocab-business.json": VOCAB_BIZ, "vocab-it.json": VOCAB_IT, "vocab-daily.json": VOCAB_DAILY };
const BOOKS = BOOK_LIST.books
  .map((b) => ({ ...b, unit: VOCAB_FILES[b.file].unitSize || 20, words: VOCAB_FILES[b.file].vocab, title: VOCAB_FILES[b.file].meta.title }))
  .filter((b) => b.words.length);
const BOOK_OF = (id) => BOOKS.find((b) => String(id).startsWith(b.prefix));
const WORDS = BOOKS.flatMap((b) => b.words);
const BOOK_KEY = "englishVocabBookV1";
function loadBook() {
  try {
    const v = window.localStorage.getItem(BOOK_KEY);
    if (BOOKS.some((b) => b.id === v)) return v;
  } catch {}
  return BOOKS.some((b) => b.id === BOOK_LIST.default) ? BOOK_LIST.default : BOOKS[0].id;
}
const LISTEN = LISTENING.listening;
const ARTICLES = READING.reading;
const SCENES = DIALOGUE.dialogue;
const READING_CATS = READING.categories || {};
const SCENE_CATS = DIALOGUE.categories || {};

/* ---------- 問題 id → 中身 ---------- */
const WORD_BY_ID = Object.fromEntries(WORDS.map((w) => [w.id, w]));
const LISTEN_BY_ID = Object.fromEntries(LISTEN.map((l) => [l.id, l]));
const READQ_BY_ID = {};
ARTICLES.forEach((a) => a.questions.forEach((q) => (READQ_BY_ID[q.id] = { a, q })));
const PRACT_BY_ID = {};
SCENES.forEach((s) => s.practice.forEach((p) => (PRACT_BY_ID[p.id] = { s, p })));

const unitCount = (n, size) => Math.max(1, Math.ceil(n / size));
const unitLabel = (u, size, n) => `第 ${u + 1} 组（${u * size + 1}–${Math.min(n, (u + 1) * size)}）`;

/** 文字列の選択肢＋正解の番号 → クイズの選択肢（まぜる） */
function toChoices(choices, answer, explainRight, explainWrong) {
  return shuffle(choices.map((text, i) => ({ text, correct: i === answer, explain: i === answer ? explainRight : explainWrong || "" })));
}

/* ---------- 単語のクイズ ---------- */
function distractors(word, key, n = 3) {
  const pool = (BOOK_OF(word.id) || { words: WORDS }).words;
  const same = pool.filter((w) => w.id !== word.id && w.pos === word.pos && w[key] !== word[key]);
  const other = pool.filter((w) => w.id !== word.id && w.pos !== word.pos && w[key] !== word[key]);
  const picked = [];
  const seen = new Set([word[key]]);
  [...shuffle(same), ...shuffle(other)].forEach((w) => {
    if (picked.length < n && !seen.has(w[key])) {
      seen.add(w[key]);
      picked.push(w);
    }
  });
  return picked;
}

function WordDetail({ w }) {
  return (
    <div className="eiken-example-box">
      <div>
        <b>{w.word}</b> <span className="en-phon">/{w.phonetic}/</span> <span className="en-pos">{w.pos}</span> {w.meaning}
      </div>
      <div className="en-ex">
        {w.example.en}
        {isSpeechSynthesisSupported() && (
          <button className="eiken-speak-btn tiny" onClick={() => speak(w.example.en)} aria-label="朗读例句">🔊</button>
        )}
      </div>
      <div className="eiken-note-ja">{w.example.zh}</div>
    </div>
  );
}

function ListenWordHead({ w, answered }) {
  useEffect(() => {
    speak(w.word, { rate: 0.85 });
  }, [w]);
  return (
    <div className="eiken-qhead">
      <div className="eiken-qhead-eyebrow">听发音，选出听到的单词</div>
      <button className="eiken-play-btn" onClick={() => speak(w.word, { rate: 0.85 })}>🔁 再听一遍</button>
      {answered && <div className="eiken-qhead-sub">/{w.phonetic}/ {w.meaning}</div>}
    </div>
  );
}

function vocabItem(w, dir) {
  const wrong = distractors(w, dir === "zh2en" || dir === "listen" ? "word" : "meaning");
  const right = `${w.word}：${w.pos} ${w.meaning}`;
  const base = { id: w.id, label: "单词", extra: <WordDetail w={w} /> };
  if (dir === "en2zh") {
    return {
      ...base,
      prompt: w.word,
      header: () => (
        <div className="eiken-qhead">
          <div className="eiken-qhead-eyebrow">选出正确的中文意思</div>
          <div className="eiken-qhead-main">
            <span>{w.word}</span>
            {isSpeechSynthesisSupported() && <button className="eiken-speak-btn" onClick={() => speak(w.word)} aria-label="发音">🔊</button>}
          </div>
          <div className="eiken-qhead-sub">/{w.phonetic}/ {w.pos}</div>
        </div>
      ),
      choices: shuffle([
        { text: w.meaning, correct: true, explain: right },
        ...wrong.map((x) => ({ text: x.meaning, correct: false, explain: `这是 ${x.word} 的意思` })),
      ]),
    };
  }
  const choices = shuffle([
    { text: w.word, correct: true, explain: right },
    ...wrong.map((x) => ({ text: x.word, correct: false, explain: `${x.pos} ${x.meaning}` })),
  ]);
  if (dir === "listen") return { ...base, prompt: `（听音）${w.word}`, header: (answered) => <ListenWordHead w={w} answered={answered} />, choices };
  return {
    ...base,
    prompt: w.meaning,
    header: () => (
      <div className="eiken-qhead">
        <div className="eiken-qhead-eyebrow">选出对应的英文单词</div>
        <div className="eiken-qhead-main"><span>{w.meaning}</span></div>
        <div className="eiken-qhead-sub">{w.pos}</div>
      </div>
    ),
    choices,
  };
}

/* ---------- 听力 ---------- */
const LISTEN_TYPES = { conversation: "对话", announcement: "广播通知", message: "语音留言", talk: "短文独白" };

function scriptLines(l) {
  return Array.isArray(l.script) ? l.script.map((x) => ({ speaker: x.speaker, text: x.text })) : [{ speaker: "N", text: l.script }];
}

function ListeningHead({ l, answered }) {
  const [played, setPlayed] = useState(false);
  const play = () => {
    speakLines(scriptLines(l));
    setPlayed(true);
  };
  return (
    <div className="eiken-qhead">
      <div className="eiken-qhead-eyebrow">
        <span className="eiken-part-tag">{LISTEN_TYPES[l.type] || "听力"}</span>
        {l.topic}
      </div>
      <button className="eiken-play-btn" onClick={play}>{played ? "🔁 再听一遍" : "▶ 播放音频"}</button>
      {!isSpeechSynthesisSupported() && <div className="eiken-warn">这个浏览器不支持朗读。答题后可以看原文。</div>}
      <div className="eiken-qhead-main sentence" style={{ marginTop: 12 }}>{l.question}</div>
      <div className="eiken-qhead-sub">{l.questionZh}</div>
      {!answered && <div className="eiken-hint">※ 答题后显示原文、中文翻译和解说</div>}
    </div>
  );
}

function listeningItem(l) {
  return {
    id: l.id,
    label: "听力",
    prompt: l.question,
    header: (answered) => <ListeningHead l={l} answered={answered} />,
    choices: toChoices(l.choices, l.answer, l.explanation),
    extra: (
      <div className="eiken-note-box">
        <div className="eiken-note-point">📜 原文</div>
        {scriptLines(l).map((x, i) => (
          <div key={i} className="en-line">{x.speaker !== "N" && <b>{x.speaker}: </b>}{x.text}</div>
        ))}
        <div className="eiken-note-point" style={{ marginTop: 8 }}>🀄 中文翻译</div>
        <div className="eiken-note-ja">{l.translation}</div>
        <div className="eiken-note-point" style={{ marginTop: 8 }}>💡 解说</div>
        <div className="eiken-note-ja">{l.explanation}</div>
      </div>
    ),
  };
}

/* ---------- 阅读・会话の設問 ---------- */
function readingItem(a, q, withPassage) {
  return {
    id: q.id,
    label: "阅读",
    prompt: q.q,
    header: () => (
      <div className="eiken-qhead">
        {withPassage && (
          <details className="en-details">
            <summary>📄 {a.title}（展开原文）</summary>
            {a.passage.map((p, i) => <p key={i} className="en-para">{p}</p>)}
          </details>
        )}
        <div className="eiken-qhead-main sentence">{q.q}</div>
        <div className="eiken-qhead-sub">{q.qZh}</div>
      </div>
    ),
    choices: toChoices(q.choices, q.answer, q.explain),
    extra: null,
  };
}

function practiceItem(s, p, withLines) {
  return {
    id: p.id,
    label: "会话",
    prompt: p.q,
    header: () => (
      <div className="eiken-qhead">
        {withLines && (
          <details className="en-details">
            <summary>💬 {s.titleZh}（展开会话）</summary>
            {s.lines.map((x, i) => <div key={i} className="en-line"><b>{x.speaker}: </b>{x.en}</div>)}
          </details>
        )}
        <div className="eiken-qhead-eyebrow">{p.type === "fill" ? "选出填入空格的最佳表达" : "选出最合适的回答"}</div>
        <div className="eiken-qhead-main sentence">{p.q}</div>
        <div className="eiken-qhead-sub">{p.qZh}</div>
      </div>
    ),
    choices: toChoices(p.choices, p.answer, p.explain),
    extra: null,
  };
}

/** 錯題 id → クイズ（部分ごとに作り方がちがう） */
function reviewItem(id) {
  const part = partOf(id);
  if (part === "vocab" && WORD_BY_ID[id]) return vocabItem(WORD_BY_ID[id], "en2zh");
  if (part === "listening" && LISTEN_BY_ID[id]) return listeningItem(LISTEN_BY_ID[id]);
  if (part === "reading" && READQ_BY_ID[id]) return readingItem(READQ_BY_ID[id].a, READQ_BY_ID[id].q, true);
  if (part === "dialogue" && PRACT_BY_ID[id]) return practiceItem(PRACT_BY_ID[id].s, PRACT_BY_ID[id].p, true);
  return null;
}

/* ---------- クイズ（英検マスターの ChoiceQuiz と同じ見た目） ---------- */
function Quiz({ items, onAnswer, onExit, exitLabel = "返回" }) {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState(null);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [finished, setFinished] = useState(false);
  const explainRef = useRef(null);

  useEffect(() => {
    newStudySession();
    setIndex(0);
    setSelected(null);
    setScore({ correct: 0, total: 0 });
    setFinished(false);
  }, [items]);

  if (!items.length) return <div className="eiken-empty">这里还没有题目。</div>;
  const item = items[Math.min(index, items.length - 1)];
  const answered = selected !== null;

  const pick = (ci) => {
    if (answered) return;
    const c = item.choices[ci];
    const right = item.choices.find((x) => x.correct);
    setSelected(ci);
    setScore((s) => ({ correct: s.correct + (c.correct ? 1 : 0), total: s.total + 1 }));
    onAnswer(item, !!c.correct, { q: item.prompt, a: c.text, c: right && right.text });
    window.requestAnimationFrame(() => {
      const el = explainRef.current;
      if (!el || typeof el.scrollIntoView !== "function") return;
      if (el.getBoundingClientRect().bottom <= window.innerHeight) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };
  const next = () => {
    stopSpeaking();
    if (index + 1 < items.length) {
      setIndex(index + 1);
      setSelected(null);
    } else setFinished(true);
  };

  if (finished) {
    return (
      <div className="eiken-result" style={{ "--c": ACCENT }} data-testid="quiz-result">
        <div className="eiken-result-big">{score.correct} / {score.total}</div>
        <div className="eiken-result-sub">答对的题数（答错的题已放进错题本）</div>
        <div className="eiken-result-actions">
          <button className="eiken-btn" onClick={() => { newStudySession(); setIndex(0); setSelected(null); setScore({ correct: 0, total: 0 }); setFinished(false); }}>再做一次</button>
          <button className="eiken-btn-ghost" onClick={onExit}>{exitLabel}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="eiken-quiz" style={{ "--c": ACCENT }}>
      <div className="eiken-progressbar">
        <div className="eiken-progressbar-track">
          <div className="eiken-progressbar-fill" style={{ width: `${(index / items.length) * 100}%` }} />
        </div>
        <div className="eiken-progressbar-label">{index + 1} / {items.length} 题</div>
      </div>
      <div key={`${item.id}-${index}`}>{item.header(answered)}</div>
      <div className="eiken-choices">
        {item.choices.map((c, ci) => {
          let cls = "eiken-choice-btn";
          if (answered) {
            if (c.correct) cls += " correct";
            else if (ci === selected) cls += " wrong";
          }
          return (
            <button key={ci} className={cls} onClick={() => pick(ci)} disabled={answered} data-testid="choice">
              {c.text}
            </button>
          );
        })}
      </div>
      {answered && (
        <div className="eiken-explain" ref={explainRef}>
          <div className="eiken-explain-title" data-testid="verdict">{item.choices[selected].correct ? "✅ 回答正确！" : "❌ 回答错误"}</div>
          <div className="eiken-explain-list">
            {item.choices.filter((c) => c.correct || c.explain).map((c, ci) => (
              <div className="eiken-explain-item" key={ci}>
                <span className={`eiken-explain-mark ${c.correct ? "ok" : "ng"}`}>{c.correct ? "◎" : "×"}</span>
                <span><b>{c.text}</b>{c.explain ? `：${c.explain}` : ""}</span>
              </div>
            ))}
          </div>
          {item.extra}
          <div className="eiken-next-row">
            <button className="eiken-btn" onClick={next} data-testid="next">{index + 1 < items.length ? "下一题" : "看结果"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- 単語カード ---------- */
function WordCards({ words, onAnswer }) {
  const [idx, setIdx] = useState(0);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    newStudySession();
    setIdx(0);
    setShown(false);
  }, [words]);
  if (!words.length) return <div className="eiken-empty">这里还没有单词。</div>;
  const i = Math.min(idx, words.length - 1);
  const w = words[i];
  const go = (n) => {
    stopSpeaking();
    setIdx((n + words.length) % words.length);
    setShown(false);
  };
  const mark = (ok) => {
    onAnswer({ id: w.id, label: "单词卡片", prompt: w.word }, ok, { q: w.word, a: "不认识", c: w.meaning });
    go(i + 1);
  };
  return (
    <div className="eiken-pronounce" style={{ "--c": ACCENT }}>
      <div className="eiken-word-grid">
        {words.map((x, k) => (
          <button key={x.id} className={`eiken-word-chip ${k === i ? "active" : ""}`} onClick={() => go(k)}>{k + 1}</button>
        ))}
      </div>
      <div className="eiken-pronounce-card" data-testid="word-card">
        <div className="eiken-qhead-main">
          <span>{w.word}</span>
          {isSpeechSynthesisSupported() && <button className="eiken-speak-btn" onClick={() => speak(w.word)} aria-label="发音">🔊</button>}
        </div>
        <div className="eiken-qhead-sub">/{w.phonetic}/</div>
        {shown ? (
          <>
            <WordDetail w={w} />
            <div className="eiken-pronounce-actions">
              <button className="eiken-btn" onClick={() => mark(true)}>✓ 认识</button>
              <button className="eiken-btn-ghost" onClick={() => mark(false)}>✗ 不认识（放进错词本）</button>
            </div>
          </>
        ) : (
          <div className="eiken-pronounce-actions">
            <button className="eiken-btn" onClick={() => setShown(true)} data-testid="reveal">显示释义</button>
          </div>
        )}
        <div className="eiken-pronounce-actions">
          <button className="eiken-btn-ghost" onClick={() => go(i - 1)}>← 上一个</button>
          <span className="eiken-control-label">{i + 1} / {words.length}</span>
          <button className="eiken-btn-ghost" onClick={() => go(i + 1)}>下一个 →</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 部分ごとの画面 ---------- */
function UnitSelect({ value, onChange, count, size, n }) {
  return (
    <div className="eiken-control-row" style={{ justifyContent: "center" }}>
      <span className="eiken-control-label">范围</span>
      <select className="eiken-unit-select" value={value} onChange={(e) => onChange(Number(e.target.value))} data-testid="unit-select">
        {Array.from({ length: count }, (_, u) => (
          <option key={u} value={u}>{unitLabel(u, size, n)}</option>
        ))}
      </select>
    </div>
  );
}

function ModeCard({ icon, label, desc, onClick, testid, disabled }) {
  return (
    <button className="eiken-mode-card" style={{ "--c": ACCENT }} onClick={onClick} data-testid={testid} disabled={disabled}>
      <div className="icon">{icon}</div>
      <div className="label">{label}</div>
      <div className="desc">{desc}</div>
    </button>
  );
}

function VocabPart({ state, onAnswer }) {
  const [bookId, setBookId] = useState(loadBook);
  const [unit, setUnit] = useState(0);
  const [mode, setMode] = useState(null);
  const book = BOOKS.find((b) => b.id === bookId) || BOOKS[0];
  const UNIT = book.unit;
  const BOOK_WORDS = book.words;
  const words = useMemo(() => BOOK_WORDS.slice(unit * UNIT, (unit + 1) * UNIT), [BOOK_WORDS, UNIT, unit]);
  const wrongIds = mistakeIds(state, "vocab").filter((id) => id.startsWith(book.prefix));
  const chooseBook = (id) => {
    setBookId(id);
    setUnit(0);
    try { window.localStorage.setItem(BOOK_KEY, id); } catch {}
  };
  const items = useMemo(() => {
    if (mode === "en2zh" || mode === "zh2en" || mode === "listen") return shuffle(words).map((w) => vocabItem(w, mode));
    if (mode === "mistakes") return shuffle(wrongIds.filter((id) => WORD_BY_ID[id])).map((id) => vocabItem(WORD_BY_ID[id], "en2zh"));
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, words]);
  const learned = words.filter((w) => itemRecord(state, w.id)).length;

  if (mode === "cards") return <><Back onClick={() => setMode(null)} label="← 返回单词" /><WordCards words={words} onAnswer={onAnswer} /></>;
  if (mode) return <><Back onClick={() => setMode(null)} label="← 返回单词" /><Quiz items={items} onAnswer={onAnswer} onExit={() => setMode(null)} exitLabel="返回单词" /></>;
  return (
    <>
      <PartTitle eyebrow={book.eyebrow} title={`单词：${book.label}`} />
      <div className="en-chips" data-testid="vocab-books">
        {BOOKS.map((b) => (
          <button key={b.id} className={`eiken-word-chip en-chip ${b.id === book.id ? "active" : ""}`} style={{ "--c": ACCENT }} onClick={() => chooseBook(b.id)} data-testid={`book-${b.id}`}>{b.label}</button>
        ))}
      </div>
      <div className="en-sub">{book.title}</div>
      <UnitSelect key={book.id} value={unit} onChange={setUnit} count={unitCount(BOOK_WORDS.length, UNIT)} size={UNIT} n={BOOK_WORDS.length} />
      <div className="en-sub">本组已练习 {learned} / {words.length} 词 · 本词库共收录 {BOOK_WORDS.length} 词</div>
      <div className="eiken-mode-grid">
        <ModeCard icon="📇" label="单词卡片" desc="看单词、听发音，翻开看释义和例句，标记认识／不认识" onClick={() => setMode("cards")} testid="mode-cards" />
        <ModeCard icon="🇬🇧→🇨🇳" label="英 → 中" desc="看英文单词，选中文意思" onClick={() => setMode("en2zh")} testid="mode-en2zh" />
        <ModeCard icon="🇨🇳→🇬🇧" label="中 → 英" desc="看中文意思，选英文单词" onClick={() => setMode("zh2en")} testid="mode-zh2en" />
        <ModeCard icon="🎧" label="听音选词" desc="听发音，选出听到的单词" onClick={() => setMode("listen")} testid="mode-listen" />
        <ModeCard icon="📕" label={`错词本（${wrongIds.length}）`} desc={wrongIds.length ? "把答错和不认识的单词再练一遍" : "还没有错词"} onClick={() => setMode("mistakes")} testid="mode-mistakes" disabled={!wrongIds.length} />
      </div>
    </>
  );
}

function ListeningPart({ state, onAnswer }) {
  const [unit, setUnit] = useState(0);
  const [mode, setMode] = useState(null);
  const list = useMemo(() => LISTEN.slice(unit * L_UNIT, (unit + 1) * L_UNIT), [unit]);
  const wrongIds = mistakeIds(state, "listening");
  const items = useMemo(() => {
    if (mode === "unit") return list.map(listeningItem);
    if (mode === "mistakes") return wrongIds.filter((id) => LISTEN_BY_ID[id]).map((id) => listeningItem(LISTEN_BY_ID[id]));
    return [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, list]);
  if (mode) return <><Back onClick={() => { stopSpeaking(); setMode(null); }} label="← 返回听力" /><Quiz items={items} onAnswer={onAnswer} onExit={() => setMode(null)} exitLabel="返回听力" /></>;
  const done = list.filter((l) => itemRecord(state, l.id)).length;
  return (
    <>
      <PartTitle eyebrow="DAILY LISTENING" title="听力：日常水平" />
      <UnitSelect value={unit} onChange={setUnit} count={unitCount(LISTEN.length, L_UNIT)} size={L_UNIT} n={LISTEN.length} />
      <div className="en-sub">本组已做 {done} / {list.length} 题 · 共 {LISTEN.length} 题（对话・广播・留言・短文）</div>
      <div className="eiken-mode-grid">
        <ModeCard icon="🎧" label="开始练习" desc="听音频，回答问题。答题后看原文、中文翻译和解说" onClick={() => setMode("unit")} testid="mode-listening" />
        <ModeCard icon="📕" label={`错题本（${wrongIds.length}）`} desc={wrongIds.length ? "再听一遍答错的题" : "还没有错题"} onClick={() => setMode("mistakes")} testid="mode-listening-mistakes" disabled={!wrongIds.length} />
      </div>
    </>
  );
}

function ArticleView({ a, state, onAnswer, onBack }) {
  const [showZh, setShowZh] = useState(false);
  const [quiz, setQuiz] = useState(false);
  const items = useMemo(() => a.questions.map((q) => readingItem(a, q, false)), [a]);
  if (quiz) return <><Back onClick={() => setQuiz(false)} label="← 返回文章" /><Quiz items={items} onAnswer={onAnswer} onExit={() => setQuiz(false)} exitLabel="返回文章" /></>;
  const done = a.questions.filter((q) => itemRecord(state, q.id)).length;
  return (
    <div className="eiken-pronounce-card en-article" data-testid="article">
      <Back onClick={() => { stopSpeaking(); onBack(); }} label="← 返回文章列表" />
      <div className="eiken-qhead-eyebrow"><span className="eiken-part-tag">{READING_CATS[a.category] || a.category}</span>{a.passage.join(" ").split(/\s+/).length} 词</div>
      <h2 className="en-h2">{a.title}</h2>
      <div className="eiken-qhead-sub">{a.titleZh}</div>
      <div className="en-toolbar">
        <button className="eiken-btn-ghost" onClick={() => setShowZh((v) => !v)} data-testid="toggle-zh">{showZh ? "隐藏中文翻译" : "显示中文翻译"}</button>
        {isSpeechSynthesisSupported() && <button className="eiken-btn-ghost" onClick={() => speakLines(a.passage.map((t) => ({ speaker: "N", text: t })))}>🔊 朗读全文</button>}
        {isSpeechSynthesisSupported() && <button className="eiken-btn-ghost" onClick={stopSpeaking}>⏹ 停止</button>}
      </div>
      {a.passage.map((p, i) => (
        <div key={i} className="en-para-block">
          <p className="en-para">{p}</p>
          {showZh && <p className="en-para-zh">{a.translation[i]}</p>}
        </div>
      ))}
      <div className="eiken-note-box">
        <div className="eiken-note-point">📌 重要语汇</div>
        <div className="en-vocab-list">
          {a.vocab.map((v) => (
            <div key={v.en}><b>{v.en}</b>　{v.zh}</div>
          ))}
        </div>
      </div>
      <details className="en-details">
        <summary>💡 解说（文章结构与要点）</summary>
        <div className="eiken-note-ja">{a.explanation}</div>
      </details>
      <div className="eiken-next-row">
        <button className="eiken-btn" onClick={() => setQuiz(true)} data-testid="start-reading-quiz">做题（{a.questions.length} 题，已做 {done}）</button>
      </div>
    </div>
  );
}

function ReadingPart({ state, onAnswer }) {
  const [cat, setCat] = useState("all");
  const [open, setOpen] = useState(null);
  const [review, setReview] = useState(false);
  const wrongIds = mistakeIds(state, "reading");
  const reviewItems = useMemo(() => (review ? wrongIds.filter((id) => READQ_BY_ID[id]).map((id) => reviewItem(id)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [review]);
  if (review) return <><Back onClick={() => setReview(false)} label="← 返回阅读" /><Quiz items={reviewItems} onAnswer={onAnswer} onExit={() => setReview(false)} exitLabel="返回阅读" /></>;
  const a = open && ARTICLES.find((x) => x.id === open);
  if (a) return <ArticleView a={a} state={state} onAnswer={onAnswer} onBack={() => setOpen(null)} />;
  const list = ARTICLES.filter((x) => cat === "all" || x.category === cat);
  return (
    <>
      <PartTitle eyebrow="READING — FINANCE & IT" title="阅读：财经・IT" />
      <div className="en-chips">
        {[["all", "全部"], ...Object.entries(READING_CATS)].map(([k, v]) => (
          <button key={k} className={`eiken-word-chip en-chip ${cat === k ? "active" : ""}`} style={{ "--c": ACCENT }} onClick={() => setCat(k)}>{v}</button>
        ))}
        <button className="eiken-word-chip en-chip" onClick={() => setReview(true)} disabled={!wrongIds.length} data-testid="reading-mistakes">📕 错题本（{wrongIds.length}）</button>
      </div>
      <div className="en-list">
        {list.map((x) => {
          const done = x.questions.filter((q) => itemRecord(state, q.id)).length;
          const right = x.questions.filter((q) => (itemRecord(state, q.id) || {}).l).length;
          return (
            <button key={x.id} className="en-list-item" onClick={() => setOpen(x.id)} data-testid={`article-${x.id}`}>
              <span className="eiken-part-tag">{READING_CATS[x.category] || x.category}</span>
              <b>{x.title}</b>
              <span className="en-list-sub">{x.titleZh}{done ? ` · 已做 ${done}/${x.questions.length}，上次答对 ${right}` : ""}</span>
            </button>
          );
        })}
        {!list.length && <div className="eiken-empty">这里还没有文章。</div>}
      </div>
    </>
  );
}

function SceneView({ s, state, onAnswer, onBack }) {
  const [showZh, setShowZh] = useState(true);
  const [quiz, setQuiz] = useState(false);
  const items = useMemo(() => s.practice.map((p) => practiceItem(s, p, false)), [s]);
  if (quiz) return <><Back onClick={() => setQuiz(false)} label="← 返回会话" /><Quiz items={items} onAnswer={onAnswer} onExit={() => setQuiz(false)} exitLabel="返回会话" /></>;
  const done = s.practice.filter((p) => itemRecord(state, p.id)).length;
  return (
    <div className="eiken-pronounce-card en-article" data-testid="scene">
      <Back onClick={() => { stopSpeaking(); onBack(); }} label="← 返回场景列表" />
      <div className="eiken-qhead-eyebrow"><span className="eiken-part-tag">{SCENE_CATS[s.category] || s.category}</span>{s.setting}</div>
      <h2 className="en-h2">{s.title}</h2>
      <div className="eiken-qhead-sub">{s.titleZh}</div>
      <div className="en-toolbar">
        {isSpeechSynthesisSupported() && <button className="eiken-btn-ghost" onClick={() => speakLines(s.lines.map((x) => ({ speaker: x.speaker, text: x.en })))} data-testid="play-all">▶ 播放整段会话</button>}
        {isSpeechSynthesisSupported() && <button className="eiken-btn-ghost" onClick={stopSpeaking}>⏹ 停止</button>}
        <button className="eiken-btn-ghost" onClick={() => setShowZh((v) => !v)}>{showZh ? "隐藏中文" : "显示中文"}</button>
      </div>
      <div className="en-dialog">
        {s.lines.map((x, i) => (
          <div key={i} className={`en-bubble ${x.speaker === s.lines[0].speaker ? "l" : "r"}`}>
            <div>
              <b>{x.speaker}</b>　{x.en}
              {isSpeechSynthesisSupported() && <button className="eiken-speak-btn tiny" onClick={() => speakLines([{ speaker: x.speaker, text: x.en }])} aria-label="朗读">🔊</button>}
            </div>
            {showZh && <div className="en-bubble-zh">{x.zh}</div>}
          </div>
        ))}
      </div>
      <div className="eiken-note-box">
        <div className="eiken-note-point">📌 重要表达</div>
        {s.expressions.map((e) => (
          <div key={e.en} className="en-expr">
            <b>{e.en}</b>　{e.zh}{e.note ? <span className="en-list-sub">　{e.note}</span> : null}
          </div>
        ))}
      </div>
      <div className="eiken-next-row">
        <button className="eiken-btn" onClick={() => { stopSpeaking(); setQuiz(true); }} data-testid="start-practice">练习（{s.practice.length} 题，已做 {done}）</button>
      </div>
    </div>
  );
}

function DialoguePart({ state, onAnswer }) {
  const [cat, setCat] = useState("all");
  const [open, setOpen] = useState(null);
  const [review, setReview] = useState(false);
  const wrongIds = mistakeIds(state, "dialogue");
  const reviewItems = useMemo(() => (review ? wrongIds.filter((id) => PRACT_BY_ID[id]).map((id) => reviewItem(id)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [review]);
  if (review) return <><Back onClick={() => setReview(false)} label="← 返回会话" /><Quiz items={reviewItems} onAnswer={onAnswer} onExit={() => setReview(false)} exitLabel="返回会话" /></>;
  const s = open && SCENES.find((x) => x.id === open);
  if (s) return <SceneView s={s} state={state} onAnswer={onAnswer} onBack={() => setOpen(null)} />;
  const list = SCENES.filter((x) => cat === "all" || x.category === cat);
  return (
    <>
      <PartTitle eyebrow="DAILY CONVERSATION" title="会话：日常水平" />
      <div className="en-chips">
        {[["all", "全部"], ...Object.entries(SCENE_CATS)].map(([k, v]) => (
          <button key={k} className={`eiken-word-chip en-chip ${cat === k ? "active" : ""}`} style={{ "--c": ACCENT }} onClick={() => setCat(k)}>{v}</button>
        ))}
        <button className="eiken-word-chip en-chip" onClick={() => setReview(true)} disabled={!wrongIds.length} data-testid="dialogue-mistakes">📕 错题本（{wrongIds.length}）</button>
      </div>
      <div className="en-list">
        {list.map((x) => {
          const done = x.practice.filter((p) => itemRecord(state, p.id)).length;
          return (
            <button key={x.id} className="en-list-item" onClick={() => setOpen(x.id)} data-testid={`scene-${x.id}`}>
              <span className="eiken-part-tag">{SCENE_CATS[x.category] || x.category}</span>
              <b>{x.titleZh}</b>
              <span className="en-list-sub">{x.title}{done ? ` · 已练习 ${done}/${x.practice.length}` : ""}</span>
            </button>
          );
        })}
        {!list.length && <div className="eiken-empty">这里还没有场景。</div>}
      </div>
    </>
  );
}

function Back({ onClick, label }) {
  return <button className="eiken-back-link" style={{ marginBottom: 12, display: "block" }} onClick={onClick}>{label}</button>;
}

function PartTitle({ eyebrow, title }) {
  return (
    <div className="eiken-title-block">
      <div className="eiken-eyebrow">{eyebrow}</div>
      <h1 className="eiken-serif">{title}</h1>
      <div className="eiken-under" />
    </div>
  );
}

function BackupPanel({ state, setAndSave }) {
  const [msg, setMsg] = useState("");
  const fileRef = useRef(null);
  const exportIt = () => {
    try {
      const blob = new Blob([JSON.stringify(buildBackup(state, getLearner()), null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = backupFileName();
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMsg("已导出备份文件。");
    } catch (e) {
      setMsg("导出失败。");
    }
  };
  const importIt = (e) => {
    const f = e.target.files && e.target.files[0];
    if (!f) return;
    f.text().then((text) => {
      const r = parseBackup(text);
      if (!r.ok) return setMsg(r.message);
      setAndSave(mergeStates(state, r.state));
      setMsg("已读取备份（和现在的记录合并，不会删除）。");
    });
    e.target.value = "";
  };
  return (
    <div className="eiken-official-box">
      <div className="eiken-official-title">💾 学习记录备份</div>
      <div className="eiken-official-desc">学习记录按学习者分别保存在这台设备上；设置了 GitHub 同步时会自动同步。也可以手动导出／读取（读取时与现有记录合并）。</div>
      <div className="eiken-backup-row">
        <button className="eiken-backup-btn" onClick={exportIt}>导出</button>
        <button className="eiken-backup-btn" onClick={() => fileRef.current && fileRef.current.click()}>读取</button>
        <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={importIt} />
      </div>
      {msg && <div className="eiken-official-desc" style={{ marginTop: 8 }}>{msg}</div>}
    </div>
  );
}

const PART_META = [
  { id: "vocab", icon: "📖", title: `单词：${BOOKS.map((b) => b.short).join("・")}`, desc: "四级・六级・商务英语・IT 英语・日常英语 5 个词库，20 词一组。单词卡片、英→中、中→英、听音选词、错词本", ids: WORDS.map((w) => w.id), unitWord: "词", extra: `${BOOKS.length} 个词库` },
  { id: "listening", icon: "🎧", title: "听力：日常水平", desc: "日常对话、广播通知、语音留言。听后作答，看原文、中文翻译和解说", ids: LISTEN.map((l) => l.id), unitWord: "题" },
  { id: "reading", icon: "📰", title: "阅读：财经・IT", desc: "300–500 词的财经・IT 文章，全文中文翻译、重要语汇、解说和练习题", ids: Object.keys(READQ_BY_ID), unitWord: "题", extra: `${ARTICLES.length} 篇` },
  { id: "dialogue", icon: "💬", title: "会话：日常水平", desc: "打招呼、购物、餐厅、交通、医院、工作、电话、旅行等场景。会话朗读、重要表达、练习", ids: Object.keys(PRACT_BY_ID), unitWord: "题", extra: `${SCENES.length} 个场景` },
];

export default function EnglishApp({ onExitApp }) {
  const [state, setState] = useState(() => loadState());
  const [screen, setScreen] = useState("home");
  const [reviewing, setReviewing] = useState(false);
  const setAndSave = (next) => {
    setState(next);
    saveState(next);
  };
  // 答えるたびに最新の記録を読み直してから足す（同期で外から変わっていても消さない）
  const onAnswer = (item, ok, detail) => {
    const next = recordAnswer(loadState(), item.id, ok);
    setAndSave(next);
    recordStudy(STUDY_APP, `${PART_LABELS[partOf(item.id)] || ""}${item.label && item.label !== PART_LABELS[partOf(item.id)] ? `・${item.label}` : ""}`, ok, detail);
  };
  const due = dueIds(state);
  const reviewItems = useMemo(() => (reviewing ? due.map(reviewItem).filter(Boolean) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reviewing]);
  const goHome = () => {
    stopSpeaking();
    setReviewing(false);
    setScreen("home");
  };

  return (
    <div className="eiken-app en-app">
      <style>{EIKEN_CSS}</style>
      <style>{`
        .en-app { font-family: 'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Hiragino Sans', sans-serif; }
        .en-app .eiken-inner, .en-app .en-inner { max-width: 720px; margin: 0 auto; }
        .en-sub { text-align: center; font-size: 12.5px; color: #6B7280; margin: 6px 0 14px; }
        .en-phon { color: #6B7280; font-size: 13px; }
        .en-pos { color: ${ACCENT}; font-size: 12px; font-weight: 700; margin-right: 4px; }
        .en-ex { margin-top: 6px; font-style: italic; }
        .en-line { margin: 2px 0; line-height: 1.6; }
        .en-details { margin: 8px 0 12px; font-size: 14px; }
        .en-details summary { cursor: pointer; color: ${ACCENT}; font-weight: 700; }
        .en-para { line-height: 1.75; font-size: 15.5px; margin: 10px 0 4px; }
        .en-para-zh { line-height: 1.7; font-size: 14px; color: #555F52; background: #F5F4EE; border-radius: 6px; padding: 8px 10px; margin: 0 0 10px; }
        .en-h2 { font-size: 21px; margin: 6px 0 2px; font-weight: 800; }
        .en-toolbar { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
        .en-vocab-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 4px 12px; font-size: 13.5px; }
        .en-chips { display: flex; flex-wrap: wrap; gap: 6px; justify-content: center; margin-bottom: 14px; }
        .en-chip { width: auto !important; padding: 0 12px; }
        .en-list { display: flex; flex-direction: column; gap: 8px; }
        .en-list-item { text-align: left; background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 12px 14px; cursor: pointer; display: flex; flex-direction: column; gap: 3px; font-size: 15px; }
        .en-list-item:hover { border-color: ${ACCENT}; }
        .en-list-item .eiken-part-tag { align-self: flex-start; }
        .en-list-sub { font-size: 12.5px; color: #6B7280; }
        .en-dialog { display: flex; flex-direction: column; gap: 8px; margin: 10px 0 14px; }
        .en-bubble { max-width: 88%; border-radius: 12px; padding: 8px 12px; font-size: 15px; line-height: 1.6; }
        .en-bubble.l { align-self: flex-start; background: #EEF3F9; }
        .en-bubble.r { align-self: flex-end; background: #F5F4EE; }
        .en-bubble-zh { font-size: 13px; color: #555F52; margin-top: 2px; }
        .en-expr { font-size: 14px; margin: 4px 0; line-height: 1.6; }
        .en-stat { font-size: 12px; color: #4B5563; margin-top: 6px; }
        .en-stat b { color: ${ACCENT}; }
      `}</style>

      <div className="eiken-top-nav">
        {screen === "home" && !reviewing ? <span /> : <button className="eiken-back-link" onClick={goHome}>🏠 英语学习首页</button>}
        <div className="eiken-top-nav-right">
          {APP_VERSION && <span className="eiken-version-badge">v{APP_VERSION}</span>}
          {onExitApp && <button className="eiken-back-link" onClick={() => { stopSpeaking(); onExitApp(); }}>其他应用</button>}
        </div>
      </div>

      <div className="en-inner">
        {reviewing && (
          <>
            <PartTitle eyebrow="REVIEW" title="今日复习" />
            <Quiz items={reviewItems} onAnswer={onAnswer} onExit={goHome} exitLabel="返回首页" />
          </>
        )}

        {!reviewing && screen === "home" && (
          <>
            <div className="eiken-title-block">
              <div className="eiken-eyebrow">ENGLISH — CET-6 · LISTENING · READING · CONVERSATION</div>
              <h1 className="eiken-serif">📘 英语学习</h1>
              <div className="eiken-under" />
            </div>
            <div className="eiken-mode-grid">
              <button
                className={`eiken-mode-card wide eiken-review-card${due.length ? "" : " idle"}`}
                style={{ "--c": ACCENT }}
                onClick={() => due.length && setReviewing(true)}
                disabled={!due.length}
                data-testid="review-card"
              >
                <div className="icon">🔁</div>
                <div className="label">今日复习{due.length ? `（${due.length} 题）` : ""}</div>
                <div className="desc">
                  {due.length ? "错题本里今天该复习的题（单词・听力・阅读・会话）" : "今天没有要复习的题。"}
                  {" "}答错的题 1→3→7 天后再出，连续答对 2 次就从错题本毕业。
                </div>
              </button>
              {PART_META.map((p) => {
                const st = partStats(state, p.id, p.ids);
                return (
                  <button key={p.id} className="eiken-mode-card" style={{ "--c": ACCENT }} onClick={() => setScreen(p.id)} data-testid={`part-${p.id}`}>
                    <div className="icon">{p.icon}</div>
                    <div className="label">{p.title}</div>
                    <div className="desc">{p.desc}</div>
                    <div className="en-stat">
                      已练 <b>{st.attempted}</b> / {st.total} {p.unitWord}{p.extra ? `（${p.extra}）` : ""}
                      {" · "}正确率 <b>{st.pct === null ? "—" : `${st.pct}%`}</b>
                      {" · "}错题 <b>{st.mistakes}</b>
                    </div>
                  </button>
                );
              })}
            </div>
            <BackupPanel state={state} setAndSave={setAndSave} />
          </>
        )}

        {!reviewing && screen === "vocab" && <VocabPart state={state} onAnswer={onAnswer} />}
        {!reviewing && screen === "listening" && <ListeningPart state={state} onAnswer={onAnswer} />}
        {!reviewing && screen === "reading" && <ReadingPart state={state} onAnswer={onAnswer} />}
        {!reviewing && screen === "dialogue" && <DialoguePart state={state} onAnswer={onAnswer} />}
      </div>
    </div>
  );
}
