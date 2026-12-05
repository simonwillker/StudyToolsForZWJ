/* ============================================================
   Claude 認定：資格の一覧

   資格ごとの「名前・保存キーの頭・画面の文言」だけを置く。
   問題データ（src/data/claudeCert/<id>/）は domains.js が読む。

   - prefix：localStorage のキーの頭。CCAO-F は以前からの "ccaof" の
     ままなので、v1.31.0 までの学習記録・錯題本・模試の結果は
     移しかえなしでそのまま使われる（キー名は 1 文字も変えない）。
   - status："ready" は選べる。"planned" は一覧に「準備中」と出すだけ。

   資格を足すときは、ここに 1 件足して src/data/claudeCert/<id>/ に
   meta.json・lessons.json・d1-*.json…・glossary.json を置く。
   ============================================================ */

export const CERTS = [
  {
    id: "ccaof",
    code: "CCAO-F",
    name: "Claude Certified Associate – Foundations",
    prefix: "ccaof",
    studyApp: "CCAO-F 対策",
    backupFormat: "ccaof-study-backup",
    backupFilePrefix: "ccaof-backup",
    color: "#C8743D",
    status: "ready",
    audience: "Claude を業務で使う人向け（プロンプト・出力の評価・機能とモデルの選び方・ワークフロー・設定・ガバナンス）",
    title: "CCAO-F 対策",
    eyebrow: "CCAO-F — CLAUDE CERTIFIED ASSOCIATE (FOUNDATIONS)",
    lead: "公式 Exam Guide v1.1（2026年12月7日発効）の6ドメイン・21 skill に沿った練習問題です。模擬試験は本番と同じ 70 問・120 分。問題文はすべてオリジナルで、公式の試験問題・サンプル問題は使っていません。",
    officialDesc:
      "受験料 ${fee}、Pearson VUE のオンライン監督またはテストセンターで受験します。申し込みは Anthropic Partner Academy から。問題はすべてオリジナルで、公式の試験問題（機密扱い）は一切含みません。",
    links: [
      { label: "Claude 認定プログラム（Pearson VUE） ↗", url: "https://www.pearsonvue.com/us/en/anthropic.html" },
      { label: "Claude ドキュメント ↗", url: "https://docs.claude.com/" },
      { label: "Anthropic 利用ポリシー ↗", url: "https://www.anthropic.com/legal/aup" },
    ],
  },
  {
    id: "ccarf",
    code: "CCAR-F",
    name: "Claude Certified Architect – Foundations",
    prefix: "ccarf",
    studyApp: "CCAR-F 対策",
    backupFormat: "ccarf-study-backup",
    backupFilePrefix: "ccarf-backup",
    color: "#2F5D8A",
    status: "ready",
    audience: "Claude で本番アプリを設計する人向け（Agent SDK・Claude Code・MCP・構造化出力・コンテキスト管理）",
    title: "CCAR-F 対策",
    eyebrow: "CCAR-F — CLAUDE CERTIFIED ARCHITECT (FOUNDATIONS)",
    lead: "公式 Exam Guide v1.0（2026年7月発効）の5ドメイン・30 task statement・6シナリオに沿った練習問題です。問題文はすべてオリジナルで、公式の試験問題・サンプル問題は使っていません。",
    officialDesc:
      "受験料 ${fee}、Pearson VUE のオンライン監督またはテストセンターで受験します。申し込みは Anthropic Partner Academy から。本番はシナリオ形式（6 シナリオから 4 つ）。問題はすべてオリジナルです。",
    links: [
      { label: "Claude Partner Network（CCAR-F 発表） ↗", url: "https://www.anthropic.com/news/claude-partner-network" },
      { label: "Claude Code ドキュメント ↗", url: "https://code.claude.com/docs/en/overview" },
      { label: "Claude API ドキュメント ↗", url: "https://platform.claude.com/docs/en/home" },
    ],
  },
  {
    id: "ccdvf",
    code: "CCDV-F",
    name: "Claude Certified Developer – Foundations",
    prefix: "ccdvf",
    studyApp: "CCDV-F 対策",
    backupFormat: "ccdvf-study-backup",
    backupFilePrefix: "ccdvf-backup",
    color: "#3F6F52",
    status: "ready",
    audience: "Claude で開発する人向け（API・Agent SDK・Claude Code・MCP・評価・セキュリティ・モデル選択）",
    title: "CCDV-F 対策",
    eyebrow: "CCDV-F — CLAUDE CERTIFIED DEVELOPER (FOUNDATIONS)",
    lead: "公式 Exam Guide v1.0（2026年7月発効）の 8 ドメイン・25 skill に沿った練習問題です。問題文はすべてオリジナルで、公式の試験問題・サンプル問題は使っていません。2026-12-07 から出題内容が改訂される予定なので、新しい Exam Guide（2026-11-17 公開予定）が出たら見直します。",
    officialDesc:
      "受験料 ${fee}、Pearson VUE のオンライン監督またはテストセンターで受験します。申し込みは Anthropic Partner Academy から。本番は 53 問・120 分、配点は Applications and Integration が 33.1% で最大です。問題はすべてオリジナルです。",
    links: [
      { label: "Claude 認定プログラム（Pearson VUE） ↗", url: "https://www.pearsonvue.com/us/en/anthropic.html" },
      { label: "Claude API ドキュメント ↗", url: "https://platform.claude.com/docs/en/home" },
      { label: "Claude Code ドキュメント ↗", url: "https://code.claude.com/docs/en/overview" },
    ],
  },
  {
    id: "ccarp",
    code: "CCAR-P",
    name: "Claude Certified Architect – Professional",
    prefix: "ccarp",
    studyApp: "CCAR-P 対策",
    backupFormat: "ccarp-study-backup",
    backupFilePrefix: "ccarp-backup",
    color: "#5A3B8A",
    status: "ready",
    audience: "大規模・本番の Claude システムを設計・統治する人向け（統合・評価・ガバナンス・ステークホルダー対応）",
    title: "CCAR-P 対策",
    eyebrow: "CCAR-P — CLAUDE CERTIFIED ARCHITECT (PROFESSIONAL)",
    lead: "公式 Exam Guide v1.0（2026年7月発効）の 7 ドメイン・38 objectives に沿った練習問題です。CCAR-F の上位資格として、本番運用の設計判断・評価・セキュリティとガバナンス・コストと性能のトレードオフを中心にしています。問題文はすべてオリジナルで、公式の試験問題・サンプル問題は使っていません。2026-12-07 から出題内容が更新される予定です。",
    officialDesc:
      "受験料 ${fee}、Pearson VUE のオンライン監督またはテストセンターで受験します。申し込みは Anthropic Partner Academy から（Claude Partner Network の企業向け）。本番は 63 問・120 分の多肢選択・複数選択（シナリオ形式ではない）。配点は Integration 19% が最大です。問題はすべてオリジナルです。",
    links: [
      { label: "Claude 認定の紹介（claude.com） ↗", url: "https://claude.com/resources/articles/four-role-based-claude-certifications" },
      { label: "Claude 認定プログラム（Pearson VUE） ↗", url: "https://www.pearsonvue.com/us/en/anthropic.html" },
      { label: "Claude API ドキュメント ↗", url: "https://platform.claude.com/docs/en/home" },
    ],
  },
];

export function findCert(id) {
  return CERTS.find((c) => c.id === id) || null;
}

/** トップで最後に開いていたアプリ。v1.31.0 までの "ccaof"（CCAO-F 対策）は
    "claudeCert" に直し、CCAO-F をそのまま開く（最初の 1 回だけ） */
export const LEGACY_CCAOF_APP = "ccaof";
export const CLAUDE_CERT_APP = "claudeCert";
export function migrateClaudeCertApp(stored) {
  if (stored === LEGACY_CCAOF_APP) return { app: CLAUDE_CERT_APP, cert: "ccaof" };
  return { app: stored, cert: null };
}
