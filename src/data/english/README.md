# 英语学习 データ（v1.80.0〜）

ZY（中国語話者の大人）向けの英語学習アプリ「📘 英语学习」（`src/english/EnglishApp.jsx`）のデータです。
画面と解説は中国語（简体），英文にはすべて中文翻译をつけます。内容はすべてオリジナル（試験の過去問・市販教材の文章を写さない）。

| ファイル | 内容 | 目標 |
|---|---|---|
| `books.json` | 単語帳の一覧（id・id の頭・ファイル・表示名）。画面の単語帳の順もこの順 | — |
| `vocab-cet4.json` | 单词：英语四级（CET-4）の核心・高频词（id `cet4-`） | 約 2000 語（いま 200） |
| `vocab.json` | 单词：英语六级（CET-6）の核心・高频词（id `cet6-`）。20 語 1 組（`unitSize`） | 約 2000 語 |
| `vocab-business.json` | 单词：商务英语（会議・メール・貿易・財務・人事など、id `biz-`） | 600 語（いま 200） |
| `vocab-it.json` | 单词：IT 英语（開発・ネットワーク・データ・セキュリティなど、id `it-`） | 600 語（いま 200） |
| `vocab-daily.json` | 单词：日常英语（飲食・買い物・交通・住まい・健康・天気など、id `day-`） | 600 語（いま 200） |
| `listening.json` | 听力：日常水平（対話・広播・留言・短文）。20 問 1 組 | 200 問 |
| `reading.json` | 阅读：财经・IT（各 300〜500 語、設問 3〜5） | 40 篇（财经 20・IT 20） |
| `dialogue.json` | 会话：日常水平の場面（会話・重要表达・練習） | 80 場面 |

検証：`npm run validate:english`（必須項目・id の形と重複・同じ語の重複・中文の有無・本文の語数・件数）、`npm run test:english`（記録・錯題本・バックアップ・表示する勉強者）。

## 単語を追加する（第 2 期など）

単語帳を増やすときは `books.json` に 1 行足し（id の頭はほかと重ならないように）、`src/english/progress.js` の `PREFIX` と `EnglishApp.jsx` の `VOCAB_FILES` にも足す。

1. 1 行 1 語の「|」区切りのテキストを作る（`#` で始まる行と空行は飛ばす）。JSON 配列でもよい

   ```
   word|音标（前後の / なし）|词性（n. v. adj. adv. など、複数は n./v.）|中文释义|英文例句|例句的中文翻译
   ```
2. `node scripts/addEnglishVocab.mjs --book <cet4|cet6|biz|it|daily> <ファイル>`（`npm run add:english-vocab -- --book biz <ファイル>`。`--book` なしは cet6）で、その単語帳の末尾に追加。id（`cet4-0001`・`biz-0001` など）は自動で続きを振り、同じ単語帳にある語は飛ばして知らせる（ほかの単語帳と同じ語は入れてよい）
3. `npm run validate:english` と `npm run build` を通す

- 配列の順がそのまま組の区切り（20 語ずつ）。途中に差しこむと後ろの組がずれ、学習記録（id ごと）は語と合わなくなるので、**必ず末尾に追加**し、既存の id は振り直さない
- 例文は短い原創の文。例文に見出し語（変化形を含む）が入っていないと検証が「注意」を出す

## 听力・阅读・会话を追加する

配列の末尾に同じ形で足す（id は続き番号）。

- 听力 `el-NNN`：`type`（conversation / announcement / message / talk）、`topic`（中文）、`script`（文字列、または `[{ "speaker": "M|W|A|B", "text": "…" }]`）、`question`・`questionZh`、`choices`（英文 4 つ）・`answer`（0 始まり）、`translation`（中文）、`explanation`（中文の解说）
- 阅读 `er-f01`（财经）・`er-i01`（IT）：`category`、`title`・`titleZh`、`passage`（段落の配列）と `translation`（同じ段落数）、`vocab`（`{en, zh}` 5 つ以上）、`explanation`、`questions`（id `er-f01-q1`…、`q`・`qZh`・`choices` 4 つ・`answer`・`explain`）。时事的な固有の数値は架空か一般論にする
- 会话 `ed-NNN`：`category`（`categories` のキー）、`title`・`titleZh`・`setting`、`lines`（`{speaker, en, zh}` 4 行以上）、`expressions`（`{en, zh, note?}`）、`practice`（id `ed-001-p1`…、`type` fill（`q` に `___`）/ respond、`q`・`qZh`・`choices` 3〜4・`answer`・`explain`）

学習記録（`englishProgressV1`）は問題 id ごとなので、出した問題の id は変えないこと。
