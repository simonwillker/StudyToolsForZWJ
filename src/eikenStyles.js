/* 英検マスターの見た目（v1.80.0 で EikenApp.jsx の中から取り出した。英语学习 src/english/ でも同じ見た目に使う） */
export const EIKEN_CSS = `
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
`;
