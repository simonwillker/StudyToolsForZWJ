## 画面構成
1. 算数
　①選択リストより小学３年から６年の問題集範囲を選べます
　②選択リストより問題数を選べます
　③選択リストより問題類型をえらべます
2. 理科
　①選択リストより小学３年から６年の問題集範囲を選べます
　②選択リストより問題数を選べます
　③選択リストより問題類型をえらべます
3. 社会
　①選択リストより小学３年から６年の問題集範囲を選べます
　②選択リストより問題数を選べます
　③選択リストより問題類型をえらべます
4. 英検２級　単語テスト
  ①テストによく出る単語をテスト範囲ですが（２０単語が組、３０組単語を準備する、重複不要）
  ②全部選択問題です。英検を見ながら、日本を選ぶ。日本語を見ながら、英語を選ぶ
  ③解答を見せる場合に、発音、例文、解答を全部ご用意する
5. カスタム単語テスト
　テスト対象が入力欄に貼り付け、問題を作成する
　テスト方式が４と同じです
6. カスタム漢字テスト
　テスト対象が入力欄に貼り付け、問題を作成する
　テスト方式が４と同じです

## データ
できれば、データがJsonで格納する。重複しないために 
各課目の問題集に対して、個人でも編集できる

## 画面参照 
サーバー上にupdateする。Ipad、Iphone、PCどれでも確認とれる

## 英検準2級の単語（単語帳に合わせる）
準2級の「単語・熟語」「単語テスト」「今日の復習」「発音練習」は、単語帳の見出し番号順の単語で動く（`src/data/eikenApp/pre2.json` の `vocab`）。
各語は `number`（単語帳の番号）を持ち、id は `vpre2-0001` のように番号の4桁。**35語ずつが1組**（1つの学習内容。`pre2.json` の `vocabUnitSize: 35`、ほかの級は 20 語＝`VOCAB_UNIT_SIZE`）で、組には「1組（No.0001〜0035）」と番号が出る。単語・熟語、発音練習、単語テストの組はすべてこの区切り。
範囲は組のほかに **「番号で指定」**（はじめ・おわりの番号を入れる。例 No.0015〜0060）でも自由にえらべる（単語・熟語、発音練習、単語テスト）。逆順は入れかえ、収録外の番号は端におさめる。

次の写真（0101〜）が来たら：
1. 写真から 番号・見出し語・品詞・意味 を読み取る。例文と和訳は書籍の文を写さずオリジナルで作る（サイトは公開）
2. 次の形の配列を JSON で用意する（id は書かない）
   `[{ "number": 101, "word": "…", "phonetic": "…", "pos": "動詞", "meaning": "…", "example": { "en": "…", "ja": "…" } }]`
3. `node scripts/addVocab.mjs pre2 <ファイル>` で末尾に追加（番号順に並べ、id を振る。同じ番号はスキップ、抜けている番号を表示）
4. `npm run validate` と `npm run build` を通す
- 他の級にもある単語もそのまま入れる（検証は「他の級にもある単語：N語」と1行で知らせるだけ）
- 単語を外すときは `node scripts/removeVocab.mjs pre2 <単語>`（番号と id は振り直さない）
- 読み取りに自信がない語は PR に書いて確認してもらう

## 状態
- 最新バージョン：v1.55.0（2026-11-29）
- v1.55.0：英検マスターに「📂 過去問（自分で用意）」（全級）。過去問の問題・解答・音声は英検協会に著作権があるのでアプリには入れず、勉強者が公式サイトなどから自分で入手したファイルを使う。①PDF・音声をこの端末だけに保存（IndexedDB `studyToolsPastPapers`、同期・バックアップの対象外、オフラインで開ける、PDF は新しいタブで開く、音声は 0.8〜1.2 倍速）②解答用紙：2026〜2022 年度の第1〜3回ごとに正解の番号を 1 回登録し、答えて採点（大問ごとの正答率・まちがえた番号・正解の表示、勉強履歴に記録、解答中の下書きは端末に保存）。答案の形は模擬テストのデータの本番の問題数から作る（準2級：筆記 29・リスニング 30、第1部は 3 択）③英検公式サイトの過去問ページへのリンク。記録は `eikenPastPaperV1`（勉強者ごと、同期・英検のバックアップの対象）。`src/eikenPastPaper.js`・`src/pastPaperFiles.js`・`src/EikenPastPapers.jsx`、`npm run test:eiken-past-paper` で確認
- v1.54.0：英検マスター準2級の模擬テストに「2026年度 第1〜3回 形式」の 3 回分を追加。2026年度の一次試験と同じ大問構成・問題数・制限時間（筆記 80分：短文語句空所補充 15・会話文 5・長文語句空所補充 2・長文内容一致 7（Eメール 3＋説明文 4）・ライティング 2（Eメール 40〜50語・意見論述 50〜60語）、リスニング約25分：第1〜3部 各10）で、問題はすべてオリジナル（本物の過去問は著作権があり公開サイトに載せられないため）。全選択肢に解説、全文に訳。準2級の模擬テストは最初に回をえらぶ（各回の受験回数・最高点）。結果は級ごとに保存し各回の結果に `setId`・`setLabel`（受験履歴は回ごと、得点推移は級全体で回名つき）。回の一覧は `eikenLevels.js` の `TEST_SETS`、データは `src/data/eikenTest/pre2-2026-1〜3.json`。検証（`validateEikenTest.mjs`）は回のファイル名・本番と同じ問題数・`TEST_SETS` のファイルを確認。以前からの準2級の模試（基本）の本番問題数・時間の表示を 2024年度からの形式（大問1 15問・大問3 2問・筆記 80分）に直した
- v1.53.1：スケジュール管理を開いたときに今日の欄まで自動で動かすのをやめた（iPhone では一番上の公示版が画面の外に流れて見えなかった）。開くと一番上（公示版）から表示し、「すべて開く／閉じる」の左に「↓ 今日へ」（今週のとき）
- v1.53.0：スケジュール管理の一番上に「📌 公示版（勉強のルール）」。「✎ 書く／書きかえる」で自由に書き（最大 4000 字、改行そのまま）、更新した日時を表示。勉強者ごとに `scheduleBoardV1`（GitHub 同期の対象なので iPad・iPhone で同じルール。両方で書きかえたら新しく書いたほう）。予定のバックアップにも入る（古いバックアップを戻しても公示版は消えない）。`schedule.js` の `loadBoard`・`saveBoard`・`normalizeBoard`、`npm run test:schedule` で確認
- v1.52.0：スケジュール管理で日ごとの学習内容を折りたためるように。日の見出しを押すと開く／閉じる（▾／▸）。既定は今日だけ開き、閉じた日は見出しに「完了 N／M・合計時間」と状態の色の小さな四角（予定なしの日は「予定なし」）。週の上に「すべて開く」「すべて閉じる」。手で変えた開け閉めは勉強者ごとにこの端末に覚える（`studyToolsScheduleFoldV1`、最大 60 日、同期しない）。`schedule.js` の `isDayOpen`・`setDayOpen`・`setWeekOpen`、`npm run test:schedule` で確認
- v1.51.1：CI とオフライン用キャッシュの掃除（A6＋A7）。公開（`deploy.yml`）を `npm ci` → `npm run validate` → `npm run build` にし、検証が失敗したら公開しない。PR ごとに同じ検証（`.github/workflows/ci.yml`）。Service Worker は新しい index.html が取れたとき（1 時間に 1 回まで）と activate のときに、今の `asset-manifest.json` に無い `/assets/` をキャッシュから消す（manifest と index.html が食いちがうとき・オフラインのときは消さない）。install ではすでに持っているファイルを取り直さない
- v1.51.0：トップ（アプリ選択画面）の一番上に「✅ きょうやること」（B1）。その勉強者が使えるアプリの今日の復習（錯題本で期限が来た問題の数：英検は級ごと、Sapix は学年×科目ごと、Claude 認定は資格ごと）と、スケジュール管理のきょうの予定（件数・完了・進行中・項目名）を 1 画面に。ワンタップで英検はその級の学習モード（一番上が今日の復習）、Sapix はその科目、Claude 認定はその資格、予定はスケジュールを開く（`EikenApp` に `initialLevel`）。読むだけで錯題本の移行などの書きこみはしない。同期のあと・画面にもどったときに数え直す。別ファイルで遅延読み込み（こわれても ErrorBoundary で消えるだけ）。`src/todayPlan.js`・`src/TodayPanel.jsx`、`npm run test:today-plan` で確認
- v1.50.0：同期を項目ごとに合わせる（A1）。英検・Sapix・Claude 認定の学習記録・錯題本・テスト結果・頻出単語・聞いた記録を、キーごとの「新しいほう」でなく中身で合わせる（`src/syncMerge.js`）。各端末が前回そろえた値（base）を IndexedDB に持ち（`src/syncBaseStore.js`）、3 方向で合わせる：回数は 2 台で増えた分を足す、履歴・結果は両方の行、錯題本の 1 問は最後に答えたほう、卒業した問題は生き返らない、片方のリセットはリセット後の分だけ残す。base が無いとき（初回・IndexedDB なし）は消さない側（項目は両方・回数は大きいほう）。途中で止まっても二重に数えないよう base と記録を「世代」で結び（`studyToolsSyncBaseGenV1`）、GitHub のファイルに端末ごとの世代 `pushes` を追加（形は version 1 のまま、古い版も読める）。移行前の控え：端末の記録を IndexedDB に 1 回（同期の設定から書き出し）、GitHub に `progress/before-item-merge/<勉強者>.json` を 1 回。`npm run test:sync-merge`（32 件）・`npm run test:cloud-sync` で確認
- v1.49.2：保存の保護とエラーの受け止め。起動時に `navigator.storage.persist()`（Safari などが使っていないサイトの記録を消さないように頼む）。localStorage への書き込みが失敗したら（容量がいっぱいなど）画面の上に「⚠️ 記録を保存できませんでした」（例外は今までどおり呼び出し元へ投げ直す。同期の見張りより先に包む）。描画エラーは ErrorBoundary で受け止め「← もどる」「🔄 再読み込み」（アプリごと＋全体、オフラインで画面ファイルが取れないときは別の案内、最後のエラーを端末の `studyToolsLastErrorV1` に残す）。`src/storageGuard.js`・`src/AppGuards.jsx`、`npm run test:storage-guard` で確認
- v1.49.1：CCAR-F `ar2-045` の重複選択肢（D と E が同じ「Claude stops using tools entirely.」）を直した（D を「Each tool call takes noticeably longer to execute.」に）。全データ共通の選択肢の重複チェック `scripts/validateChoices.mjs`（`src/data` の全 JSON の `choices`、空白・大文字小文字の違いは同じとみなす）を `npm run validate` の最初に追加。単独は `npm run validate:choices`
- v1.49.0：Claude 認定に CCAR-P（Claude Certified Architect – Professional）を追加。公式 Exam Guide v1.0 の 7 ドメイン・38 objectives・63 問／120 分／720 点／$175 に沿って 387 問（中国語訳・中文注解・選択肢ごとの解説・出典つき）、38 讲义、頻出単語 170 語、配点どおりの 63 問模擬試験。本番はシナリオ形式ではないので、7 つの練習用ケース（`scenarioMode: "practice"`）で「ケース別に練習」だけ用意。2026-12-07 の出題改定（v1.1）は `updateNote` で画面に表示（今まで出ていなかった CCDV-F の案内も出るようにした）。検証に「正解がいつも一番長い選択肢」の警告を追加（CCAO-F・CCDV-F はいま警告が出る）。`npm run validate:ccarp`・`npm run test:ccaof-study` で確認
- v1.48.2：スケジュール画面で同期が失敗しているとき（トークンの期限切れなど）・同期の設定が無いときに「⚙️ 同期の設定を直す／同期を設定する」ボタン。押すとその画面の中に同期の設定（`CloudSyncPanel` の `startEditing`）が開き、新しいトークンを貼って「保存して同期」で直る。同期の設定に「トークンの作り方」（GitHub での手順、期限は長めに）を追加
- v1.48.1：スケジュール管理の同期を直した。v1.48.0 は勉強者を選んだときにしか取り込まず、開いている画面も読み直さず、スケジュール全体を「新しいほう」で置きかえていたので、iPad で足した予定がほかの端末に出ない・消えることがあった。スケジュールの画面を開いたとき・画面にもどったとき・1 分ごとに同期して読み直し、画面に同期の状態と「今すぐ同期」。合わせ方は項目ごと（各項目に変えた時刻 `u`、消した項目は `removed` に 180 日残す。`schedule.js` の `mergeScheduleData`、`cloudSync.js` の `mergeRecords` から使う）。`npm run test:schedule`・`npm run test:cloud-sync` で確認
- v1.48.0：新しいモジュール「🗓 スケジュール管理」（全員が使える）。週（月〜日）ごとに毎日の学習項目（名前・メモ・分類：英検／Sapix／Claude 認定／その他）を追加・編集・削除・並べ替え、前の週の予定のコピー。「▶ 開始」で開始時刻と進行中、「■ 終了」で終了時刻と状態（完了が既定・一部完了・やらなかった）、時刻は手でも直せる。状態（未着手／進行中／完了／一部完了／やらなかった）は色分けし、あとからいつでも変えられる。日ごと・週ごとの合計時間と週の達成率（完了の割合）。保存は `scheduleV1`（勉強者ごと、GitHub 同期の対象）、バックアップはスケジュール画面の「予定のバックアップ」（`schedule-backup`。英検・Sapix・Claude 認定のバックアップはアプリごとに別なので、同じ形でスケジュール用を用意）。`src/schedule.js`・`src/scheduleBackup.js`・`src/ScheduleApp.jsx`、`npm run test:schedule` で確認
- v1.47.0：英検マスター準2級の単語に単語帳 Section 2 の No.0101〜0200 の 100 語を追加（計 200 語・35 語ずつ 6 組、最後の組は No.0176〜0200 の 25 語）。写真はチャットに直接添付（横向き 6 枚）。例文と和訳はオリジナル。0127 bear・0145 skill は訳語の赤字が薄く、前後と例文から判断
- v1.46.0：英検マスター準2級の単語で、学習とテストの範囲を「番号で指定」できるように（はじめ・おわりの番号を入れる。例 No.0015〜0060、語数と最初・最後の単語を表示）。単語・熟語と発音練習は「出題範囲」のリストの「番号で指定…」、単語テストは「番号で指定」。番号つきの級（各語に `number`）だけに出る。`src/eikenVocabTest.js` の `wordsInNumberRange`・`clampNumberRange`、入力は `EikenVocabTest.jsx` の `NumberRangePicker`、`npm run test:eiken-vocab-test` で確認
- v1.45.0：英検マスター準2級の単語を 35 語ずつの組に（No.0001〜0035／0036〜0070／0071〜0100 の 3 組。0101〜 を足すと 0071〜0105 が 3 組目になる）。級のデータの `vocabUnitSize` で決め、単語・熟語・発音練習・単語テストが同じ区切り。ほかの級と準2級のほかのモードは 20 のまま。`npm run test:eiken-vocab-test` で確認
- v1.44.0：英検マスター準2級の単語を、単語帳（写真 1〜6）の見出し番号 0001〜0100 の 100 語に入れかえ（旧 500 語→100 語・5組）。番号つきの単語（`number`、id `vpre2-0001`）に対応し、組の表示に No. を出す（単語・熟語、単語テスト）。例文と和訳はオリジナル。旧 500 語（`vpre2-001` 形式）の錯題本の記録は読むときに外す（今日の復習・苦手な単語に出ない。古いバックアップ・同期で戻っても同じ）。`scripts/addVocab.mjs` に番号つきの追加と `--replace`、`npm run test:eiken-review` で確認。追加手順は上の「英検準2級の単語」
- v1.43.0：Claude 認定の音声読み上げ（讲义など）の中文を標準の普通话に。声は普通话（中国大陆）の中から聞きやすいもの（Edge の Natural・Online、Chrome の Google 普通话、Apple の Tingting など）を先にえらび、粤语（zh-HK・yue）は使わない、台湾の国語は最後の手段。古い機械的な声（Huihui など）はあとに回す。音声モードの設定に「中文の声」（えらんだ声は端末ごとに `ccaofVoiceV1`）と試聴の🔊。中文は「——」「→」「／」「＋」「」などの記号を間や読み方に置きかえて読む（`speakableZh`）。`src/claudeCert/voicePick.js`、`npm run test:ccaof-audio` で確認
- v1.42.0：英検マスターの復習を CCAO-F と同じ錯題本（今日の復習）に。まちがえた問題は 1日→3日→7日、2回続けて正解で外れる（期限前の正解は数えない、間隔の計算は `claudeCert/studyCore.js` を共用）。v1.41.0 までの復習リスト（`eikenReviewV1`）は初回に `eikenMistakesV1` へ移す（旧リストは残す）。級カードに「今日の復習 N問」、学習モード画面の一番上に「🔁 今日の復習」。模擬テストの得点推移を模擬テストの最初の画面と学習記録に表示（`src/ScoreTrend.jsx`、単語テストと共用）。`src/eikenReview.js`、`npm run test:eiken-review` で確認（PR #64）
- v1.41.0：Sapix（全学年・全科目）に CCAO-F と同じ「🔁 今日の復習（錯題本）」と「📝 まとめテスト」。錯題本は 1日→3日→7日、2回続けて正解で外れる（期限前の正解は数えない、間隔の計算は `claudeCert/studyCore.js` を共用）。v1.40.0 までの復習リスト（`<科目>ReviewV1`）は初回に錯題本へ移す。まとめテストは単元・問題数（10/20/30）・制限時間（なし/10/20/30分）をえらび、回答中は正解を出さず最後に採点、単元ごとの正答率・まちがえた問題・得点推移。キーは `<科目>MistakesV1`・`<科目>TestResultsV1`（バックアップ・同期の対象）。`src/sapixStudy.js`・`src/SapixTest.jsx`・`src/sapixParts.jsx`、`npm run test:sapix-study` で確認（PR #63）。英検マスターの同じ対応は次の PR
- v1.40.0：学習記録の GitHub 同期。非公開リポジトリ（StudyToolsData）の `progress/<勉強者>.json` に、英検・Sapix・Claude 認定の記録と勉強履歴を置き、端末ごとにトークンを設定すると iPad・iPhone・PC で同じ記録になる。キーごとに新しいほう、勉強履歴は回を足し合わせる、消した記録も伝わる。localStorage への書き込みを横取りして時刻を残す（`installSyncTracking`）。ZY への Claude 記録コピーは同期のあとに行う。`src/cloudSync.js`・`src/CloudSyncPanel.jsx`、`npm run test:cloud-sync` で確認
- v1.39.0：Claude 認定の模擬試験に「英文のみで受ける（本番どおり）」と「中文訳つきで受ける（練習）」の 2 つの始め方。英文のみでは中文訳の設定に関係なく訳を出さない。1問ごとの解答時間を記録し（1回の表示は最大10分まで数える）、結果に「解答ペース」（1問あたりの目安 120分÷問数との比較・目安を超えた問題数・ドメイン別の平均・時間がかかった問題）、間違えた問題の見直しに各問の時間、受験履歴に「英文のみ」と平均時間。集計は `src/claudeCert/studyCore.js` の `paceSummary`、`npm run test:ccaof-study` で確認（未マージ）
- v1.38.0：勉強者ごとに使うアプリを分けた。ZY は Claude 認定だけ、ZWJ は Claude 認定以外（ドリル・英検・Sapix）、Guest は全部。勉強者の選択画面に各人のアプリを表示し、アプリ選択画面にはその人のアプリと📅勉強履歴だけを出す。「最後に開いたアプリ」も勉強者ごと（ZWJ は従来キー）。ZY をはじめて選んだときに ZWJ の Claude 認定の記録と履歴の Claude 回を ZY に 1 回だけコピー（`src/learnerCopy.js`、ZWJ 側は残す）。`src/learner.js` の `canUseApp`、`npm run test:learner-apps` で確認
- v1.36.0：Claude 認定に CCDV-F（Claude Certified Developer – Foundations）を追加。公式 Exam Guide v1.0 の 8 ドメイン（配点は小数：33.1%・16.8% など）・25 スキルに沿って 171 問（mcq 146・multi 25、中国語訳・中文注解・選択肢ごとの解説・出典つき）、25 讲义、頻出単語 145 語、本番と同じ 53 問・120 分の模擬試験。配点の合計チェックと合格予測を小数の配点に対応。2026-12-07 の範囲改定（新ガイド 11-17 公開予定）は `meta.json` の `updateNote` で画面に表示。`npm run validate:ccdvf`・`npm run test:ccaof-study` で確認
- v1.34.0：英検マスターの 3級・準2級・2級に「💯 単語テスト」。範囲（組〜組／すべて／苦手な単語）・問題数（10・20・50・範囲すべて）・形式（英→日／日→英／スペル入力／まぜる）を選び、回答中は正解を出さず最後に採点。結果に点数・正答率・まちがえた単語（意味・例文・🔊）。まちがえた単語は復習リスト（mode `vocab`）へ、答えは学習記録・勉強履歴（「3級 単語テスト」）へ。結果は `eikenVocabTestResultsV1`（バックアップ対象）、級ごとの得点推移を表示。`src/eikenVocabTest.js`・`src/EikenVocabTest.jsx`、`npm run test:eiken-vocab-test` で確認（PR #56）
- v1.33.0：トップの「CCAO-F 対策」を「Claude 認定」にし、中で資格を選ぶ構成に（`src/claudeCert/`、データは `src/data/claudeCert/<資格>/`）。CCAR-F（Claude Certified Architect – Foundations）を追加：公式 Exam Guide v1.0 の 5 ドメイン・30 task statement・6 シナリオ、400 問（シナリオ型中心、中国語訳・注解つき）、30 讲义、頻出単語 158 語、シナリオ別練習、4 シナリオ抽選の模擬試験。音声読み上げ（v1.32.0）も資格共通にし、CCAR-F のシナリオは変わり目で説明を読み上げる。CCAO-F の保存キーは変えず、旧アプリ id `ccaof` は `claudeCert` に移行。`npm run validate:claude-cert`・`npm run test:ccaof-study` で確認
- v1.32.0：CCAO-F に音声読み上げ。問題文・選択肢・解説・中文注解・頻出単語・讲义の横に🔊、音声モード（ハンズフリー連続再生：単語→意味→例文／問題→選択肢→考える間→正解→解説／讲义の節ごと）、一時停止・前へ・次へ・速度 0.75〜1.25 倍・間・読む言語（英語／日本語／中文）。Web Speech API のみ（外部 API なし）、非対応端末は表示しない。聞いた分は正答率に入れず `ccaofListenV1`（バックアップ対象）と頻出単語の「学習した単語」に記録。台本は `src/claudeCert/audioCore.js`（v1.33.0 で移動。CCAR-F でも使える）、`npm run test:ccaof-audio` で確認
- v1.31.0：CCAO-F に 4 機能。考点讲义（30 objectives、中国語、`src/data/ccaof/lessons.json`）→ その考点だけの練習／考点別の成績と「弱い 3 考点だけ練習」／錯題本（1日→3日→7日、2回連続正解で外れる、`ccaofMistakesV1`）と今日の復習／合格予測（模試＋考点別正答率を配点で加重）。計算は `src/ccaofStudyCore.js`、`npm run test:ccaof-study` で確認
- v1.30.0：4年に追加 16 単元（算数：速さ・グラフの読み取り・水そうとグラフ・数のせいしつ／理科：太陽高度・蒸散と光合成・食物連鎖・動物の分類と骨格・回路／社会：森林と林業・自然災害と防災・伝統工業・工業地域と太平洋ベルト・日本の地名と地形／国語：敬語・擬態語と擬音語）。教材（41B-33 など）の範囲に合わせたオリジナル問題
- Sapix は v1.29.0 からトップのカード 1 枚に統合し、中で 学年 → 科目 → 単元 を選ぶ。データは `src/data/sapix/g<学年>/<科目>/`（追加手順は同じ場所の README.md、meta.json を置けば自動で出る）。4年の学習記録キーは以前のまま（`src/sapixStorage.js`、`npm run test:sapix-storage` で確認）
- CCAO-F 対策：全7ドメイン 560問＋頻出単語 291語（勉強・復習・テスト）。単語データは `scripts/buildCcaofVocab.mjs` で問題から生成
- Sapix 算数（小4 冬期講習相当）：19単元×20問＝380問（すべてオリジナル）。データは `src/data/sapix/g4/math/`、`npm run validate:sapix-math` で全問の正解を検算
- Sapix 国語・社会・理科（小4 冬期講習相当）：国語12・社会15・理科15単元×20問＝840問（すべてオリジナル）。4教科とも `src/SapixApp.jsx` を共用、データは `src/data/sapix/g4/kokugo|shakai|rika/`、`npm run validate:sapix-subjects` で検証
- Sapix 英語（英検5級〜4級程度）：10単元×20問＝200問（すべてオリジナル）。`src/SapixApp.jsx` を共用、データは `src/data/sapix/g4/eigo/`、`npm run validate:sapix-subjects` で検証
