import React, { useState, useEffect, Suspense, lazy } from "react";
import { LEARNERS, getLearner, setLearner, clearLearner, getLastLearner, learnerKey, canUseApp } from "./learner";
import { migrateActiveApp } from "./sapixStorage";
import { copyClaudeRecordsToZY } from "./learnerCopy";
import { getSyncConfig, syncNow } from "./cloudSync";
import CloudSyncPanel from "./CloudSyncPanel";
import { ErrorBoundary } from "./AppGuards";
import { getMe as getBoardMe, loadLocal as loadBoard, unreadFor, onBoardChange } from "./familyBoard";
import { migrateClaudeCertApp } from "./claudeCert/certs";

/* アプリ本体は選んだほうだけ読む。
   きょうのドリルを使う日に英検の問題まで読み込む必要はない。 */
const DailyDrill = lazy(() => import("./DailyDrill.jsx"));
const KanjiApp = lazy(() => import("./KanjiApp.jsx"));
const ShogakuApp = lazy(() => import("./shogaku/ShogakuApp.jsx"));
const FamilyBoard = lazy(() => import("./FamilyBoard.jsx"));
const EikenApp = lazy(() => import("./EikenApp.jsx"));
const ClaudeCertApp = lazy(() => import("./claudeCert/ClaudeCertApp.jsx"));
const CapcutApp = lazy(() => import("./capcut/CapcutApp.jsx"));
const EnglishApp = lazy(() => import("./english/EnglishApp.jsx"));
const LeisureApp = lazy(() => import("./leisure/LeisureApp.jsx"));
const SapixApp = lazy(() => import("./SapixApp.jsx"));
const StudyHistory = lazy(() => import("./StudyHistory.jsx"));
const ScheduleApp = lazy(() => import("./ScheduleApp.jsx"));
// 「きょうやること」は各アプリの錯題本の形を読むので、最初の読み込みを軽くするため別ファイルに
const TodayPanel = lazy(() => import("./TodayPanel.jsx"));

/** 同期を待つのはここまで。電波が弱くても勉強を始められるように */
const SYNC_WAIT_MS = 10000;

function syncWithTimeout() {
  return Promise.race([syncNow(), new Promise((resolve) => setTimeout(resolve, SYNC_WAIT_MS))]);
}

function AppLoading({ text = "読み込んでいます…" }) {
  return (
    <div style={{ minHeight: "100vh", background: "#F7F6F2", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif", color: "#6B7280", fontSize: 14 }}>
      {text}
    </div>
  );
}

const APP_STORAGE_KEY = "studyToolsActiveApp";

/**
 * その勉強者が最後に開いたアプリ（勉強者ごとに覚える。ZWJ は以前からのキー）。
 * その人が使わないアプリだったときはアプリ選択画面から。v1.28.0 までの Sapix の科目別の値（"sapixMath" など）は
 * "sapix" に直して保存し直し、その科目（4年）を開く。
 * v1.31.0 までの "ccaof"（CCAO-F 対策）は "claudeCert"（Claude 認定）に直し、CCAO-F を開く。
 */
function loadInitialApp(learner) {
  try {
    const key = learnerKey(APP_STORAGE_KEY, learner);
    const stored = window.localStorage.getItem(key);
    const c = migrateClaudeCertApp(stored);
    const m = { ...migrateActiveApp(c.app), cert: c.cert };
    if (stored && m.app !== stored) window.localStorage.setItem(key, m.app);
    if (learner && !canUseApp(learner, m.app)) return { app: "menu", course: null, cert: null };
    return m;
  } catch (e) {
    return { app: "menu", course: null, cert: null };
  }
}

/** アプリの中でも、だれの記録になっているかが見えるように画面のすみに出す */
function LearnerBadge({ learner }) {
  const l = LEARNERS.find((x) => x.id === learner);
  if (!l) return null;
  return (
    <div
      style={{
        position: "fixed", left: 10, bottom: 10, zIndex: 50, background: "#fff", border: `1.5px solid ${l.color}`,
        color: l.color, borderRadius: 999, padding: "3px 10px", fontSize: 12, fontWeight: 800,
        fontFamily: "'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif", boxShadow: "0 1px 4px rgba(0,0,0,0.08)", pointerEvents: "none",
      }}
    >
      👤 {l.label}
    </div>
  );
}

/** 起動したら、まずだれが勉強するかを選ぶ */
function LearnerPicker({ onPick }) {
  const last = getLastLearner();
  return (
    <div className="app-switcher">
      <style>{`
        .app-switcher { min-height: 100vh; background: #F7F6F2; font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif; display: flex; align-items: center; justify-content: center; padding: 24px 16px; }
        .app-switcher-inner { max-width: 520px; width: 100%; text-align: center; }
        .app-switcher-eyebrow { font-size: 11px; letter-spacing: 2px; color: #9AA093; font-weight: 700; }
        .app-switcher-title { font-family: 'Shippori Mincho', serif; font-size: 30px; margin: 8px 0 24px; }
        .learner-grid { display: flex; flex-direction: column; gap: 14px; }
        .learner-card { border: 2px solid var(--c); border-radius: 12px; padding: 20px; background: #fff; cursor: pointer; font-size: 24px; font-weight: 800; color: var(--c); display: flex; align-items: center; justify-content: space-between; }
        .learner-card:hover { box-shadow: 0 4px 12px rgba(0,0,0,0.08); }
        .learner-card small { font-size: 12px; font-weight: 700; color: #9AA093; }
      `}</style>
      <div className="app-switcher-inner">
        <div className="app-switcher-eyebrow">STUDY TOOLS FOR ZWJ</div>
        <div className="app-switcher-title">だれが勉強しますか？</div>
        <div className="learner-grid">
          {LEARNERS.map((l) => (
            <button key={l.id} className="learner-card" style={{ "--c": l.color }} onClick={() => onPick(l.id)}>
              <span>👤 {l.label}</span>
              <small>{last === l.id ? "前回・" : ""}{l.note}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  // 伝言板の通知から開いたとき（?app=board）は伝言板から
  const [initial] = useState(() => {
    const fromUrl = typeof location !== "undefined" && new URLSearchParams(location.search).get("app") === "board";
    return fromUrl ? { app: "board", course: null, cert: null } : loadInitialApp(getLearner());
  });
  // 伝言板の未読（この端末の人あて）。アプリ選択画面のしるしに使う
  const [boardUnread, setBoardUnread] = useState(() => (getBoardMe() ? unreadFor(loadBoard(), getBoardMe()).length : 0));
  useEffect(() => onBoardChange((b) => setBoardUnread(getBoardMe() ? unreadFor(b, getBoardMe()).length : 0)), []);
  const [activeApp, setActive] = useState(initial.app);
  // 旧形式から移したときだけ、開いていた科目をそのまま開く（最初の 1 回だけ）
  const [sapixCourse, setSapixCourse] = useState(initial.course);
  const [initialCert, setInitialCert] = useState(initial.cert);
  // 「きょうやること」から英検の級を開くとき（その級のモード選択＝一番上が今日の復習）
  const [eikenLevel, setEikenLevel] = useState(null);
  const [learner, setLearnerState] = useState(getLearner);
  // GitHub と同期している端末では、ほかの端末の記録を取り込んでからアプリを開く
  const [syncing, setSyncing] = useState(() => !!getLearner() && !!getSyncConfig());

  useEffect(() => {
    // 開き直したとき（勉強者はもう選んである）
    if (syncing) syncWithTimeout().finally(() => setSyncing(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 人によって使うアプリがちがうので、選んだ人が前回開いていたアプリから始める
  const pickLearner = async (id) => {
    if (getSyncConfig()) {
      setSyncing(true);
      await syncWithTimeout();
      setSyncing(false);
    }
    // Claude 認定は ZY だけになったので、ZWJ で解いていた記録を最初の 1 回だけ ZY に写す
    // （同期のあと。ほかの端末から ZY の記録が来ていれば写さない）
    if (id === "ZY") copyClaudeRecordsToZY();
    setLearner(id);
    setLearnerState(id);
    const m = loadInitialApp(id);
    setActive(m.app);
    setSapixCourse(m.course);
    setInitialCert(m.cert);
  };

  const switchLearner = () => {
    clearLearner();
    setLearnerState(null);
  };

  const choose = (id) => {
    setActive(id);
    setSapixCourse(null);
    setInitialCert(null);
    setEikenLevel(null);
    // 勉強履歴は次に開いたときの最初の画面にはしない
    if (id === "history") return;
    try {
      window.localStorage.setItem(learnerKey(APP_STORAGE_KEY, learner), id);
    } catch (e) {
      // 無視（localStorageが使えない環境）
    }
  };

  const backToMenu = () => choose("menu");

  /** 「きょうやること」から、その級・科目・資格の画面を直接開く */
  const openFromToday = ({ app, level = null, course = null, cert = null }) => {
    choose(app);
    if (level) setEikenLevel(level);
    if (course) setSapixCourse(course);
    if (cert) setInitialCert(cert);
  };

  if (syncing) return <AppLoading text="☁️ 記録を同期しています…" />;
  // 学習記録は勉強者ごとに分けて保存するので、選ぶまではアプリを開かない
  if (!learner) return <LearnerPicker onPick={pickLearner} />;
  // その人が使わないアプリは開かない（念のため。メニューには出していない）
  const active = canUseApp(learner, activeApp) ? activeApp : "menu";
  const show = (app) => canUseApp(learner, app);

  if (active === "drill")
    return (
      <ErrorBoundary key="drill" name="drill" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <DailyDrill onExitApp={backToMenu} />
          <LearnerBadge learner={learner} />
        </Suspense>
      </ErrorBoundary>
    );
  if (active === "board")
    return (
      <ErrorBoundary key="board" name="board" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <FamilyBoard onExitApp={backToMenu} />
        </Suspense>
      </ErrorBoundary>
    );
  if (active === "kanji")
    return (
      <ErrorBoundary key="kanji" name="kanji" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <KanjiApp onExitApp={backToMenu} />
          <LearnerBadge learner={learner} />
        </Suspense>
      </ErrorBoundary>
    );
  if (active === "shogaku")
    return (
      <ErrorBoundary key="shogaku" name="shogaku" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <ShogakuApp onExitApp={backToMenu} />
          <LearnerBadge learner={learner} />
        </Suspense>
      </ErrorBoundary>
    );
  if (active === "eiken")
    return (
      <ErrorBoundary key="eiken" name="eiken" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <EikenApp initialLevel={eikenLevel} onExitApp={backToMenu} />
          <LearnerBadge learner={learner} />
        </Suspense>
      </ErrorBoundary>
    );
  if (active === "claudeCert")
    return (
      <ErrorBoundary key="claudeCert" name="claudeCert" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <ClaudeCertApp initialCert={initialCert} onExitApp={backToMenu} />
          <LearnerBadge learner={learner} />
        </Suspense>
      </ErrorBoundary>
    );
  if (active === "english")
    return (
      <ErrorBoundary key="english" name="english" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <EnglishApp onExitApp={backToMenu} />
          <LearnerBadge learner={learner} />
        </Suspense>
      </ErrorBoundary>
    );
  // 休闲（ゲーム）は画面いっぱいに使うので、勉強者のしるしは出さない（ボタンに重なる）
  if (active === "leisure")
    return (
      <ErrorBoundary key="leisure" name="leisure" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <LeisureApp onExitApp={backToMenu} />
        </Suspense>
      </ErrorBoundary>
    );
  if (active === "capcut")
    return (
      <ErrorBoundary key="capcut" name="capcut" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <CapcutApp onExitApp={backToMenu} />
          <LearnerBadge learner={learner} />
        </Suspense>
      </ErrorBoundary>
    );
  if (active === "sapix")
    return (
      <ErrorBoundary key="sapix" name="sapix" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <SapixApp initialCourse={sapixCourse} onExitApp={backToMenu} />
          <LearnerBadge learner={learner} />
        </Suspense>
      </ErrorBoundary>
    );
  if (active === "schedule")
    return (
      <ErrorBoundary key="schedule" name="schedule" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <ScheduleApp key={learner} learner={learner} onBack={backToMenu} />
          <LearnerBadge learner={learner} />
        </Suspense>
      </ErrorBoundary>
    );
  if (active === "history")
    return (
      <ErrorBoundary key="history" name="history" onBack={backToMenu}>
        <Suspense fallback={<AppLoading />}>
          <StudyHistory learner={learner} onBack={backToMenu} />
        </Suspense>
      </ErrorBoundary>
    );

  return (
    <div className="app-switcher">
      <style>{`
        .app-switcher {
          min-height: 100vh;
          background: #F7F6F2;
          font-family: 'Zen Kaku Gothic New', 'Hiragino Sans', sans-serif;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px 16px;
        }
        .app-switcher-inner { max-width: 520px; width: 100%; text-align: center; }
        .app-switcher-eyebrow { font-size: 11px; letter-spacing: 2px; color: #9AA093; font-weight: 700; }
        .app-switcher-title { font-family: 'Shippori Mincho', serif; font-size: 30px; margin: 8px 0 24px; }
        .app-switcher-grid { display: flex; flex-direction: column; gap: 14px; }
        .app-switcher-card {
          border: 2px solid var(--c); border-radius: 12px; padding: 22px; background: #fff;
          cursor: pointer; text-align: left; transition: transform 0.1s ease, box-shadow 0.15s ease;
        }
        .app-switcher-card:hover { transform: translateY(-2px); box-shadow: 0 4px 12px rgba(0,0,0,0.08); }
        .app-switcher-card .label { font-size: 19px; font-weight: 800; color: var(--c); }
        .app-badge { display: inline-block; margin-left: 8px; min-width: 22px; padding: 1px 7px; border-radius: 999px; background: #DC2626; color: #fff; font-size: 13px; text-align: center; vertical-align: 2px; }
        .app-switcher-learner { display: flex; align-items: center; justify-content: center; gap: 12px; margin: -10px 0 20px; font-size: 15px; color: #2B2E28; }
        .app-switcher-learner button { background: none; border: none; color: #6B7280; text-decoration: underline; cursor: pointer; font-size: 13px; }
        .app-switcher-card .desc { font-size: 13px; color: #6B7280; margin-top: 6px; line-height: 1.6; }
      `}</style>
      <div className="app-switcher-inner">
        <div className="app-switcher-eyebrow">STUDY TOOLS FOR {learner.toUpperCase()}</div>
        <div className="app-switcher-title">学習アプリを選ぶ</div>
        <div className="app-switcher-learner">
          <span>👤 <b>{learner}</b> さん</span>
          <button onClick={switchLearner}>勉強者を切りかえる</button>
        </div>
        <ErrorBoundary key={`today-${learner}`} name="today" fallback={null}>
          <Suspense fallback={<div style={{ minHeight: 120 }} />}>
            <TodayPanel learner={learner} onOpen={openFromToday} />
          </Suspense>
        </ErrorBoundary>
        <div className="app-switcher-grid">
          {show("drill") && (
            <button className="app-switcher-card" style={{ "--c": "#2F5D8A" }} onClick={() => choose("drill")}>
              <div className="label">きょうのドリル</div>
              <div className="desc">小学生向けの算数・国語・理科・社会ドリル、カスタム単語・漢字テスト</div>
            </button>
          )}
          {show("board") && (
            <button className="app-switcher-card" style={{ "--c": "#1F2937" }} onClick={() => choose("board")}>
              <div className="label">
                💬 家族の伝言板
                {boardUnread > 0 && <span className="app-badge">{boardUnread}</span>}
              </div>
              <div className="desc">こども・パパ・ママで、送る人と受け取る人をえらんでメッセージ。受け取る人の端末に知らせる</div>
            </button>
          )}
          {show("kanji") && (
            <button className="app-switcher-card" style={{ "--c": "#B5452F" }} onClick={() => choose("kanji")}>
              <div className="label">✏️ 小学漢字テスト</div>
              <div className="desc">学校の漢字プリントと同じ形（縦書き・―線）で、書き取り（手書き）と読みのテスト。まちがえた漢字は今日の復習に。いまは6年</div>
            </button>
          )}
          {show("shogaku") && (
            <button className="app-switcher-card" style={{ "--c": "#3B6E8A" }} onClick={() => choose("shogaku")}>
              <div className="label">📚 小学知識点まとめ</div>
              <div className="desc">小学校 1〜6 年の算数・国語・社会・理科で学ぶ知識点を、教科 → 学年 → 単元でまとめて確認。概要・まとめ・注釈・例題と解答、「わかった／もう一度」と学年ごとの達成率、キーワード検索</div>
            </button>
          )}
          {show("eiken") && (
            <button className="app-switcher-card" style={{ "--c": "#8A3B2F" }} onClick={() => choose("eiken")}>
              <div className="label">英検マスター</div>
              <div className="desc">英検5級〜1級対応。単語・文法穴うめ・長文読解・リスニング・会話文・発音練習、学習記録つき</div>
            </button>
          )}
          {show("claudeCert") && (
            <button className="app-switcher-card" style={{ "--c": "#C8743D" }} onClick={() => choose("claudeCert")}>
              <div className="label">Claude勉強</div>
              <div className="desc">Claude を体系的に勉強する。4 つの認定資格（CCAO-F・CCDV-F・CCAR-F・CCAR-P）のドメイン別練習・模擬試験・考点讲义・錯題本・合格予測・頻出単語と、考前准备・动手练习つき</div>
            </button>
          )}
          {show("capcut") && (
            <button className="app-switcher-card" style={{ "--c": "#E0457B" }} onClick={() => choose("capcut")}>
              <div className="label">🎬 CapCut 学習</div>
              <div className="desc">CapCut（剪映国际版）の使い方を中国語で。功能介绍（剪辑・字幕・特效・音频・关键帧・抠像・导出）と编辑の手順・実戦レシピ・よくあるトラブル。章ごとの確認クイズと進み具合つき</div>
            </button>
          )}
          {show("english") && (
            <button className="app-switcher-card" style={{ "--c": "#2F5D8A" }} onClick={() => choose("english")}>
              <div className="label">📘 英语学习</div>
              <div className="desc">面向中文母语者的英语学习：英语六级（CET-6）单词、日常听力、财经・IT 阅读、日常会话。中文解说和翻译，进度・正确率・错题本</div>
            </button>
          )}
          {show("leisure") && (
            <button className="app-switcher-card" style={{ "--c": "#7A5A2F" }} onClick={() => choose("leisure")}>
              <div className="label">🎮 休闲</div>
              <div className="desc">学习累了放松一下的小游戏。现在有俄罗斯方块（触屏按钮・滑动・键盘都能玩，最高分和最近成绩会保存）。可离线玩</div>
            </button>
          )}
          {show("sapix") && (
            <button className="app-switcher-card" style={{ "--c": "#2F7A8A" }} onClick={() => choose("sapix")}>
              <div className="label">Sapix</div>
              <div className="desc">学年 → 科目（算数・国語・理科・社会・英語）→ 単元の順に選ぶ。いまは4年（冬期講習相当、英語は英検5級〜4級程度）。解説・まちがえた問題の復習・単元ごとの正答率つき</div>
            </button>
          )}
          {show("schedule") && (
            <button className="app-switcher-card" style={{ "--c": "#3B6E5A" }} onClick={() => choose("schedule")}>
              <div className="label">🗓 スケジュール管理</div>
              <div className="desc">週ごとに毎日の学習内容を決めて、開始・終了の時刻と状態（完了・一部完了など）を記録する。日ごと・週ごとの合計時間と達成率つき</div>
            </button>
          )}
          <button className="app-switcher-card" style={{ "--c": "#5A3B8A" }} onClick={() => choose("history")}>
            <div className="label">📅 勉強履歴</div>
            <div className="desc">毎日、何をどれだけ勉強したか（解いた数・正解率・時間帯）を勉強者ごとに見られる</div>
          </button>
        </div>
        <CloudSyncPanel />
      </div>
    </div>
  );
}
