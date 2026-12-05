import React, { useEffect, useMemo, useRef, useState } from "react";
import { loadTest, peekTest } from "./eikenLevels";
import { getLearner } from "./learner";
import { recordStudy, newStudySession } from "./studyLog";
import {
  OFFICIAL_PAST_URL, roundList, roundsWithRecords, roundLabel, answerFormat, qLabel, allQids, keyCount, grade,
  loadStore, getRound, setKeyAnswer, saveAttempt, loadDraft, saveDraft, parseAnswerString, setKeyBulk,
} from "./eikenPastPaper";
import { KINDS, addFiles, listFiles, deleteFile, countByRound, storageUsage, formatBytes, isImage } from "./pastPaperFiles";

/* ============================================================
   英検の過去問（v1.55.0〜）：自分で用意した PDF・音声をこの端末に保存して開き、
   答案（解答用紙）で答えて採点する。問題そのものはアプリに入っていない。
   ============================================================ */

function fmtDate(iso) {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

/** PDF を新しいタブで開く（iPhone・iPad でも全ページ見られるように、アプリの中には埋めこまない） */
function openBlob(file) {
  const url = URL.createObjectURL(file.blob);
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60 * 1000);
}

/** 写真・スキャンの画像（v1.56.0〜）。押すと大きく（新しいタブ）、ページ順に並べる */
function ImageList({ files, onDelete }) {
  const [urls, setUrls] = useState({});
  useEffect(() => {
    const m = {};
    files.forEach((f) => (m[f.id] = URL.createObjectURL(f.blob)));
    setUrls(m);
    return () => Object.values(m).forEach((u) => URL.revokeObjectURL(u));
  }, [files]);
  if (!files.length) return null;
  return (
    <div className="pp-images">
      {files.map((f, i) => (
        <figure key={f.id} className="pp-image">
          {urls[f.id] && <img src={urls[f.id]} alt={`${i + 1}枚目 ${f.name}`} loading="lazy" onClick={() => openBlob(f)} />}
          <figcaption>
            <span>{i + 1}. {f.name} <small>{formatBytes(f.size)}</small></span>
            <button className="pp-mini danger" onClick={() => onDelete(f)}>削除</button>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

function AudioRow({ file, onDelete }) {
  const [url, setUrl] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    const u = URL.createObjectURL(file.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return (
    <div className="pp-audio">
      <div className="pp-file-name">🎧 {file.name} <small>{formatBytes(file.size)}</small></div>
      {url && <audio ref={ref} controls preload="metadata" src={url} />}
      <div className="pp-audio-tools">
        {[0.8, 1, 1.2].map((r) => (
          <button key={r} className="pp-mini" onClick={() => { if (ref.current) ref.current.playbackRate = r; }}>{r}倍</button>
        ))}
        <button className="pp-mini danger" onClick={onDelete}>削除</button>
      </div>
    </div>
  );
}

/** ファイルの欄（問題・解答・リスニング音声） */
function FilesPanel({ level, round, onChanged }) {
  const [files, setFiles] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const inputs = useRef({});
  const refresh = () =>
    listFiles(level, round)
      .then((f) => setFiles(f))
      .catch((e) => setMsg({ ng: true, text: e.message }));
  useEffect(() => {
    refresh();
  }, [level, round]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (kind, fileList) => {
    if (!fileList || !fileList.length) return;
    setBusy(true);
    try {
      const recs = await addFiles(level, round, kind, fileList);
      setMsg({ text: `${recs.length} 件をこの端末に保存しました。` });
      await refresh();
      onChanged && onChanged();
    } catch (e) {
      setMsg({ ng: true, text: `保存できませんでした：${e.message || e}` });
    }
    setBusy(false);
  };
  const remove = async (f) => {
    if (!window.confirm(`「${f.name}」をこの端末から削除します。よろしいですか？`)) return;
    await deleteFile(f.id);
    await refresh();
    onChanged && onChanged();
  };

  return (
    <div className="pp-files">
      {KINDS.map((k) => {
        const mine = files.filter((f) => f.kind === k.id);
        return (
          <div key={k.id} className="pp-kind">
            <div className="pp-kind-head">
              <span>{k.icon} {k.label}</span>
              <button className="pp-mini" disabled={busy} onClick={() => inputs.current[k.id] && inputs.current[k.id].click()}>
                {mine.length && !k.multiple ? "入れかえる" : k.id === "listening" ? "＋ 追加" : "＋ PDF・写真"}
              </button>
              <input
                ref={(el) => (inputs.current[k.id] = el)}
                type="file"
                accept={k.accept}
                multiple={k.multiple}
                style={{ display: "none" }}
                onChange={(e) => {
                  const fl = e.target.files;
                  add(k.id, fl).finally(() => (e.target.value = ""));
                }}
              />
            </div>
            {mine.length === 0 && <div className="pp-none">まだありません</div>}
            {k.id === "listening" ? (
              mine.map((f) => <AudioRow key={f.id} file={f} onDelete={() => remove(f)} />)
            ) : (
              <>
                {mine.filter((f) => !isImage(f)).map((f) => (
                  <div key={f.id} className="pp-file">
                    <button className="pp-open" onClick={() => openBlob(f)}>開く</button>
                    <span className="pp-file-name">{f.name} <small>{formatBytes(f.size)}</small></span>
                    <button className="pp-mini danger" onClick={() => remove(f)}>削除</button>
                  </div>
                ))}
                <ImageList files={mine.filter(isImage)} onDelete={remove} />
              </>
            )}
          </div>
        );
      })}
      {msg && <div className={`pp-msg ${msg.ng ? "ng" : ""}`}>{msg.text}</div>}
      <div className="pp-note">
        ファイルはこの端末のブラウザの中だけに保存され、どこにも送られません（同期・バックアップの対象外）。iPad と iPhone では、それぞれで追加してください。
      </div>
    </div>
  );
}

/** 解答用紙。mode = answer（解答する）／ key（正解を登録する） */
function AnswerSheet({ format, values, keyMap, reveal, onPick }) {
  return (
    <div className="pp-sheet">
      {format.map((s) => (
        <div key={s.id} className="pp-sec">
          <div className="pp-sec-head">{s.part}　<small>{s.title}（{s.count}問）</small></div>
          {s.qids.map((q) => {
            const v = values[q];
            const k = keyMap && keyMap[q];
            return (
              <div key={q} className={`pp-row ${reveal && k ? (v === k ? "ok" : "ng") : ""}`}>
                <span className="pp-qno">{qLabel(q)}</span>
                {Array.from({ length: s.choices }, (_, i) => i + 1).map((c) => (
                  <button
                    key={c}
                    className={`pp-bubble ${v === c ? "on" : ""} ${reveal && k === c ? "key" : ""}`}
                    onClick={() => onPick(q, v === c ? null : c)}
                    aria-pressed={v === c}
                  >
                    {c}
                  </button>
                ))}
                {reveal && k && v !== k && <span className="pp-correct">正解 {k}</span>}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** 正解のまとめ入力（v1.56.0〜）：「2 3 1 4 …」を貼りつけて、筆記・リスニングごとに一度に登録 */
function BulkKeyInput({ format, onApply }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState({ written: "", listening: "" });
  const [done, setDone] = useState(null);
  const phases = [
    ["written", "筆記", "(1)"],
    ["listening", "リスニング", "No.1"],
  ].filter(([ph]) => format.some((s) => s.phase === ph));
  if (!open) {
    return (
      <button className="pp-mini" style={{ marginBottom: 10 }} onClick={() => setOpen(true)}>
        📋 まとめて入力（番号を貼りつける）
      </button>
    );
  }
  return (
    <div className="pp-bulk">
      <div className="pp-help">
        正解の番号を順に入力・貼りつけてください（例：<code>2 3 1 4 2 …</code>、<code>2314 2…</code> でも可）。「(1)」「No.1」などの番号が混ざっていても読みとばします。
      </div>
      {phases.map(([ph, label, first]) => {
        const p = parseAnswerString(format, ph, text[ph]);
        return (
          <div key={ph} className="pp-bulk-row">
            <label>
              {label}の正解（{first} から順に・{p.expected}問）
              <textarea
                rows={2}
                value={text[ph]}
                inputMode="numeric"
                onChange={(e) => {
                  setText({ ...text, [ph]: e.target.value });
                  setDone(null);
                }}
              />
            </label>
            <div className={`pp-bulk-count ${p.errors.length ? "ng" : ""}`}>
              読みとり {p.count}／{p.expected}問{p.errors.length ? `　⚠ ${p.errors.slice(0, 3).join("／")}` : ""}
            </div>
          </div>
        );
      })}
      <div style={{ display: "flex", gap: 8 }}>
        <button
          className="pp-open"
          style={{ padding: "0 14px" }}
          onClick={() => {
            const entries = Object.assign({}, ...phases.map(([ph]) => parseAnswerString(format, ph, text[ph]).entries));
            const n = Object.keys(entries).length;
            if (!n) return setDone("番号が読みとれませんでした。");
            onApply(entries);
            setDone(`${n} 問の正解を登録しました。下の表で確かめてください。`);
          }}
        >
          登録する
        </button>
        <button className="pp-mini" onClick={() => setOpen(false)}>閉じる</button>
      </div>
      {done && <div className="pp-msg" style={{ marginTop: 8 }}>{done}</div>}
    </div>
  );
}

function RoundView({ level, round, format, onBack, onChanged }) {
  const learner = getLearner();
  const [tab, setTab] = useState("answer"); // answer | key | files
  const [store, setStore] = useState(() => loadStore(learner));
  const r = getRound(store, level.level, round.id);
  const [answers, setAnswers] = useState(() => loadDraft(level.level, round.id, learner));
  const [result, setResult] = useState(null);
  const nKey = keyCount(format, r.key);
  const nAll = allQids(format).length;

  const pickAnswer = (q, c) => {
    const next = { ...answers };
    if (c) next[q] = c;
    else delete next[q];
    setAnswers(next);
    saveDraft(level.level, round.id, next, learner);
  };
  const pickKey = (q, c) => {
    setKeyAnswer(level.level, round.id, q, c, learner);
    setStore(loadStore(learner));
    onChanged && onChanged();
  };
  const submit = () => {
    const g = grade(format, r.key, answers);
    if (g.total === 0) return window.alert("先に「正解を登録」で答えを入れてください。");
    if (g.unanswered.length && !window.confirm(`まだ答えていない問題が ${g.unanswered.length} 問あります。採点しますか？`)) return;
    saveAttempt(level.level, round.id, answers, g, learner);
    // 勉強履歴にも 1 問ずつ入れる
    newStudySession();
    const label = `${level.levelLabel} 過去問 ${round.label}`;
    allQids(format).forEach((q) => {
      if (r.key[q]) recordStudy("英検マスター", label, answers[q] === r.key[q], { q: qLabel(q), a: answers[q] ? `${answers[q]}` : "（未回答）", c: `${r.key[q]}` });
    });
    saveDraft(level.level, round.id, {}, learner);
    setStore(loadStore(learner));
    setResult(g);
    onChanged && onChanged();
    window.scrollTo(0, 0);
  };
  const again = () => {
    setAnswers({});
    setResult(null);
  };

  return (
    <div>
      <button className="eiken-back-link" style={{ marginBottom: 10 }} onClick={onBack}>← 回の一覧にもどる</button>
      <div className="pp-title">{level.levelLabel} 過去問　{round.label}</div>
      <div className="pp-tabs" role="tablist">
        {[
          ["answer", "✏️ 解答する"],
          ["key", `🔑 正解を登録（${nKey}/${nAll}）`],
          ["files", "📂 PDF・音声"],
        ].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={`pp-tab ${tab === id ? "on" : ""}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "files" && <FilesPanel level={level.level} round={round.id} onChanged={onChanged} />}

      {tab === "key" && (
        <div>
          <div className="pp-help">
            公式サイトの「解答」（または問題集の解答）を見て、正解の番号を押してください。1 回入れれば、次からは入れなくてよいです。押し直すと消えます。
          </div>
          <BulkKeyInput
            format={format}
            onApply={(entries) => {
              setKeyBulk(level.level, round.id, entries, learner);
              setStore(loadStore(learner));
              onChanged && onChanged();
            }}
          />
          <AnswerSheet format={format} values={r.key} onPick={pickKey} />
        </div>
      )}

      {tab === "answer" && !result && (
        <div>
          {nKey === 0 ? (
            <div className="pp-help warn">まだ正解が登録されていません。解答はできますが、採点の前に「🔑 正解を登録」で答えを入れてください。</div>
          ) : nKey < nAll ? (
            <div className="pp-help">正解が登録されている {nKey} 問だけを採点します。</div>
          ) : null}
          <div className="pp-help">問題は「📂 PDF・音声」から開いてください。答えは自動で下書きに残ります。</div>
          <AnswerSheet format={format} values={answers} onPick={pickAnswer} />
          <button className="pp-submit" style={{ "--c": level.color }} onClick={submit}>採点する</button>
          {r.attempts.length > 0 && (
            <div className="pp-hist">
              <div className="pp-hist-title">この回の記録</div>
              {r.attempts.slice(0, 10).map((a, i) => (
                <div key={i} className="pp-hist-row">
                  <span>{fmtDate(a.at)}</span>
                  <b>{a.correct} / {a.total}（{a.percent}%）</b>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "answer" && result && (
        <div>
          <div className="pp-result" style={{ "--c": level.color }}>
            <div className="pp-result-score">{result.correct} / {result.total}<small>（{result.percent}%）</small></div>
            {result.sections.map((s) => (
              <div key={s.id} className="pp-result-row">
                <span>{s.part}</span>
                <span>{s.correct} / {s.total}</span>
                <span className="pp-bar"><i style={{ width: `${Math.round((s.correct / s.total) * 100)}%` }} /></span>
              </div>
            ))}
            {result.wrong.length > 0 && (
              <div className="pp-wrong">まちがえた問題：{result.wrong.map(qLabel).join("、")}</div>
            )}
          </div>
          <AnswerSheet format={format} values={answers} keyMap={r.key} reveal onPick={() => {}} />
          <button className="pp-submit" style={{ "--c": level.color }} onClick={again}>もう一度解く</button>
        </div>
      )}
    </div>
  );
}

export default function EikenPastPapers({ level, onExit }) {
  const learner = getLearner();
  const [test, setTest] = useState(() => peekTest(level.level));
  const [err, setErr] = useState(false);
  const [round, setRound] = useState(null);
  const [counts, setCounts] = useState({});
  const [usage, setUsage] = useState(null);
  const [nonce, setNonce] = useState(0);
  const format = useMemo(() => answerFormat(test), [test]);
  const store = useMemo(() => loadStore(learner), [learner, nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  // 使う回だけ。一覧から外した回でも、記録やファイルが残っていれば出す（消えないように）
  const rounds = useMemo(
    () => roundList([...roundsWithRecords(store, level.level), ...Object.keys(counts).filter((id) => Object.values(counts[id] || {}).some((n) => n > 0))]),
    [store, counts, level.level]
  );

  useEffect(() => {
    if (test) return;
    loadTest(level.level).then(setTest).catch(() => setErr(true));
  }, [level.level, test]);
  useEffect(() => {
    countByRound(level.level).then(setCounts).catch(() => setCounts({}));
    storageUsage().then(setUsage);
  }, [level.level, nonce]);

  const refresh = () => setNonce((n) => n + 1);

  return (
    <div className="pp" style={{ "--c": level.color }}>
      <style>{CSS}</style>
      {err && <div className="pp-help warn">答案の形を読み込めませんでした。通信を確認してもう一度開いてください。</div>}
      {!err && !test && <div className="pp-help">読み込んでいます…</div>}
      {test && round && (
        <RoundView key={round.id} level={level} round={round} format={format} onBack={() => { setRound(null); refresh(); }} onChanged={refresh} />
      )}
      {test && !round && (
        <div>
          <button className="eiken-back-link" style={{ marginBottom: 10 }} onClick={onExit}>← モード選択にもどる</button>
          <div className="pp-title">📂 {level.levelLabel} 過去問（自分で用意した問題）</div>
          <div className="pp-help">
            英検の公式サイトで公開されている過去問（問題・解答・リスニング音声）を自分でダウンロードし、回ごとにこの端末へ保存して使います。
            アプリには問題そのものは入っていません。解答用紙で答えると、登録した正解で採点し、大問ごとの正答率を記録します。
          </div>
          <a className="pp-official" href={OFFICIAL_PAST_URL} target="_blank" rel="noopener noreferrer">🌐 英検 公式サイトの過去問ページを開く ↗</a>
          <div className="pp-help small">使う回（2026年度 第2回・第1回、2025年度 第3回）だけを出しています。</div>
          <div className="pp-rounds">
            {rounds.map((rd) => {
              const c = counts[rd.id] || {};
              const r = getRound(store, level.level, rd.id);
              const nKey = keyCount(format, r.key);
              const best = r.attempts.reduce((b, a) => (b == null || a.percent > b ? a.percent : b), null);
              const has = c.question || c.answer || c.listening || nKey || r.attempts.length;
              return (
                <button key={rd.id} className={`pp-round ${has ? "has" : ""}`} onClick={() => setRound(rd)}>
                  <div className="pp-round-label">{roundLabel(rd.id)}</div>
                  <div className="pp-round-meta">
                    <span className={c.question ? "on" : ""}>📄</span>
                    <span className={c.answer ? "on" : ""}>✅</span>
                    <span className={c.listening ? "on" : ""}>🎧{c.listening ? c.listening : ""}</span>
                    <span>🔑 {nKey}/{allQids(format).length}</span>
                    {r.attempts.length > 0 && <span>最高 {best}%</span>}
                  </div>
                </button>
              );
            })}
          </div>
          {usage && usage.quota > 0 && (
            <div className="pp-note">この端末で使っている容量：{formatBytes(usage.usage)}（使える目安 {formatBytes(usage.quota)}）</div>
          )}
        </div>
      )}
    </div>
  );
}

const CSS = `
.pp-title { font-size: 18px; font-weight: 800; margin: 4px 0 8px; }
.pp-help { font-size: 13px; color: #4B5563; line-height: 1.7; margin-bottom: 10px; }
.pp-help.small { font-size: 12px; color: #6B7280; }
.pp-help.warn { background: #FEF3C7; color: #92400E; border-radius: 8px; padding: 8px 10px; }
.pp-official { display: block; text-align: center; background: #fff; border: 2px solid var(--c); color: var(--c); border-radius: 10px; padding: 11px; font-weight: 800; text-decoration: none; margin: 4px 0 10px; }
.pp-rounds { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
.pp-round { text-align: left; background: #fff; border: 1.5px solid #D8DCD3; border-radius: 10px; padding: 10px 12px; cursor: pointer; font-family: inherit; min-height: 44px; }
.pp-round.has { border-color: var(--c); }
.pp-round-label { font-weight: 800; font-size: 15px; color: #2B2E28; }
.pp-round-meta { display: flex; flex-wrap: wrap; gap: 6px; font-size: 12px; color: #9AA093; margin-top: 4px; }
.pp-round-meta span { opacity: 0.45; }
.pp-round-meta span.on, .pp-round-meta span:nth-child(n+4) { opacity: 1; }
.pp-tabs { display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 12px; }
.pp-tab { flex: 1; min-height: 44px; border: 1.5px solid #D8DCD3; background: #fff; border-radius: 10px; font-size: 13px; font-weight: 800; color: #4B5563; cursor: pointer; font-family: inherit; padding: 6px 8px; }
.pp-tab.on { border-color: var(--c); color: #fff; background: var(--c); }
.pp-files { display: flex; flex-direction: column; gap: 10px; }
.pp-kind { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 10px 12px; }
.pp-kind-head { display: flex; align-items: center; justify-content: space-between; font-weight: 800; margin-bottom: 6px; }
.pp-none { font-size: 12.5px; color: #9AA093; }
.pp-file { display: flex; align-items: center; gap: 8px; padding: 4px 0; }
.pp-file-name { flex: 1; font-size: 13px; word-break: break-all; }
.pp-file-name small, .pp-audio small { color: #9AA093; }
.pp-open { min-height: 40px; min-width: 64px; border: none; background: var(--c); color: #fff; border-radius: 8px; font-weight: 800; cursor: pointer; font-family: inherit; }
.pp-mini { min-height: 36px; border: 1.5px solid #D8DCD3; background: #fff; border-radius: 8px; padding: 4px 10px; font-size: 12.5px; font-weight: 700; cursor: pointer; font-family: inherit; color: #2B2E28; }
.pp-mini.danger { color: #991B1B; border-color: #E3B3AA; }
.pp-mini:disabled { opacity: 0.5; }
.pp-images { display: flex; flex-direction: column; gap: 8px; margin-top: 6px; }
.pp-image { margin: 0; border: 1px solid #E4E2DA; border-radius: 8px; overflow: hidden; background: #FAFAF7; }
.pp-image img { display: block; width: 100%; height: auto; cursor: zoom-in; }
.pp-image figcaption { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 4px 8px; font-size: 12px; }
.pp-bulk { background: #fff; border: 1.5px dashed var(--c); border-radius: 10px; padding: 10px 12px; margin-bottom: 12px; }
.pp-bulk-row { margin-bottom: 8px; }
.pp-bulk-row label { display: block; font-size: 13px; font-weight: 800; }
.pp-bulk-row textarea { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px; border: 1.5px solid #D8DCD3; border-radius: 8px; font-size: 16px; letter-spacing: 2px; font-family: inherit; }
.pp-bulk-count { font-size: 12px; color: #166534; margin-top: 2px; }
.pp-bulk-count.ng { color: #991B1B; }
.pp-audio { border-top: 1px dashed #E4E2DA; padding: 8px 0; }
.pp-audio audio { width: 100%; margin: 6px 0; }
.pp-audio-tools { display: flex; gap: 6px; flex-wrap: wrap; }
.pp-msg { font-size: 12.5px; background: #F2F8F4; color: #1C4433; border-radius: 8px; padding: 8px 10px; }
.pp-msg.ng { background: #FEF2F2; color: #991B1B; }
.pp-note { font-size: 11.5px; color: #9CA3AF; line-height: 1.6; margin-top: 10px; }
.pp-sheet { display: flex; flex-direction: column; gap: 10px; }
.pp-sec { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 8px 10px; }
.pp-sec-head { font-weight: 800; font-size: 14px; margin-bottom: 4px; }
.pp-sec-head small { color: #6B7280; font-weight: 700; }
.pp-row { display: flex; align-items: center; gap: 6px; padding: 3px 0; border-top: 1px dashed #EEECE6; }
.pp-row.ok { background: #F2F8F4; }
.pp-row.ng { background: #FEF2F2; }
.pp-qno { width: 52px; font-size: 13px; font-weight: 800; color: #4B5563; font-variant-numeric: tabular-nums; }
.pp-bubble { width: 44px; height: 40px; border-radius: 999px; border: 1.5px solid #C9CDC3; background: #fff; font-size: 15px; font-weight: 800; color: #4B5563; cursor: pointer; font-family: inherit; }
.pp-bubble.on { background: var(--c); border-color: var(--c); color: #fff; }
.pp-bubble.key { box-shadow: 0 0 0 3px #22C55E; }
.pp-correct { font-size: 12px; font-weight: 800; color: #166534; margin-left: 4px; }
.pp-submit { display: block; width: 100%; min-height: 48px; margin: 14px 0; border: none; border-radius: 12px; background: var(--c); color: #fff; font-size: 16px; font-weight: 800; cursor: pointer; font-family: inherit; }
.pp-hist { background: #fff; border: 1px solid #E4E2DA; border-radius: 10px; padding: 8px 12px; }
.pp-hist-title { font-size: 12px; font-weight: 800; color: #555F52; margin-bottom: 4px; }
.pp-hist-row { display: flex; justify-content: space-between; font-size: 13px; color: #6B7280; padding: 2px 0; }
.pp-result { background: #fff; border: 2px solid var(--c); border-radius: 12px; padding: 12px 14px; margin-bottom: 12px; }
.pp-result-score { font-size: 28px; font-weight: 800; color: var(--c); }
.pp-result-score small { font-size: 15px; color: #4B5563; }
.pp-result-row { display: grid; grid-template-columns: 1fr 64px 90px; align-items: center; gap: 8px; font-size: 13px; padding: 3px 0; }
.pp-bar { height: 8px; background: #EEECE6; border-radius: 4px; overflow: hidden; }
.pp-bar i { display: block; height: 100%; background: var(--c); }
.pp-wrong { font-size: 12.5px; color: #991B1B; margin-top: 8px; line-height: 1.6; }
`;
