# LIFTER Editorial

代表が自分のXアカウントで経営者向けに発信するための編集アプリです。
テーマを検索 → 気になる記事・X投稿を選ぶ → 自分の一言を足して3案を作る → 直して保存 → コピーして手動で投稿、までを1画面ずつで行えます。

- **探す**:検索窓と保存テーマ。記事・調査とX投稿をまとめて表示し、重複はまとめ、記事を紹介したX投稿は記事に紐づけます。
- **書く**:元情報を見ながら、コメントを「自動で3案を作る」か「自分で書く」かを選べます。自動の場合は切り口の違う3案(A 注目点 / B 経営者の行動 / C 自分の経験、未入力なら現場への問い)を作成。編集・保存・コピー・「Xで投稿」。
- **下書き**:1週間分を日付ごとに確認。本文と予定日の編集、「下書き/投稿待ち/投稿済み」の切り替え。

## 起動

```bash
cd editorial
npm install
cp .env.example .env.local   # キーは空のままでも起動できます
npm run dev                  # http://localhost:3000
```

iPhoneから試す場合は、同じWi-Fiで `npm run dev -- -H 0.0.0.0` として、`http://<PCのIPアドレス>:3000` を開きます。

本番ビルド: `npm run build && npm start`

### インターネットに公開する(iPhoneからURLで使う)

Google Cloud Run に公開する手順は `docs/setup/07_editorial_cloud_run.md` にあります。
Cloud Shell で `bash deploy/setup.sh` を実行すると、保存先(非公開の Cloud Storage)・パスワードログイン・APIキー(Secret Manager)を含めて一度に設定されます。

| 変数(サーバー公開時) | 用途 |
| --- | --- |
| `EDITORIAL_PASSWORD` | ログイン用パスワード。設定するとログインが必須になる(未設定ならローカル用にログインなし) |
| `EDITORIAL_SESSION_SECRET` | ログイン状態の署名用の秘密値 |
| `EDITORIAL_GCS_BUCKET` | 保存先の Cloud Storage バケット。未設定ならローカルの JSON ファイル |
確認用: `npm run typecheck` / `npm test`

## APIキー(すべて任意・サーバー側の `.env.local` のみで管理)

| 変数 | 用途 | 未設定のとき |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | コメント案の生成(Claude、既定モデル `claude-opus-5-5`) | テンプレートによる「デモ生成」(画面にデモと表示) |
| `X_BEARER_TOKEN` | X投稿の検索(X API v2 Recent Search・直近7日) | X検索は「未接続」。X投稿URLの貼り付け取り込みと手動の引用投稿は使えます |

記事検索は公開RSS(Google ニュース検索、ITmedia ビジネスオンライン、ITmedia AI+、PR TIMES)を使うため、キーは不要です。
検索対象の媒体は、検索結果の「検索対象の媒体」と右上の「接続状況」で確認できます。

### X APIについて(2026年11月時点の公式ドキュメントで確認)

- 料金は従量課金(クレジット制)。投稿の読み取りは1件あたり $0.005。1回の検索件数は `X_SEARCH_MAX_RESULTS`(既定10)で抑えています。
- Recent Search は全開発者が利用可能。全期間検索は従量課金/Enterpriseのみ。
- 投稿作成APIは URL付き投稿が $0.20/件 と高いため、初期版では自動投稿を実装していません。

## Xへの投稿(無料)

「Xで投稿」は、X公式の Web Intent(https://docs.x.com/x-for-websites/web-intents/overview)で、本文と記事URL(引用投稿なら元投稿のURL)を入れた状態のXの投稿画面を開きます。APIの契約・キー・料金は不要で、iPhoneではXアプリの投稿画面が開きます。投稿ボタンは本人が押します。投稿後に「投稿済みにする」を押すと状態が変わります。

完全な自動投稿(押さなくても時刻に投稿される)は、X APIの投稿料金(URL付き1件 $0.20)と常時動くサーバーが必要なため、初期版には入れていません。

## データ

- 保存テーマ・保存した候補・下書きは `data/editorial.json` に保存します(Gitには入りません)。PCとiPhoneで同じサーバーを開けば共有されます。
- 書きかけの原稿は端末内(localStorage)にもバックアップし、保存失敗や再読み込みでも消えません。
- 検索結果に戻ったときは、検索語・絞り込み・スクロール位置を復元します。

## 守っていること

- ライブ検索が失敗しても、サンプルを実際の検索結果として出しません(「デモデータで試す」を明示的に選ぶ形)。デモは媒体名に「(デモ)」、画面に「デモ」バッジを付けます。
- 生成では本人の体験・顧客事例・数字・発言を創作しません。経験として使うのは「自分の一言」に書いた内容だけです。取得できたのが見出しだけの場合は、その旨を表示します。
- 原稿の表現チェック(定型句・ハッシュタグ・絵文字・元記事からの長い転載・文字数超過)を表示します。
- コピーや画面移動で「投稿済み」にはしません。予定日は編集計画で、「予約済み」とは表示しません。
- Google ニュースのRSSは利用条件上、個人のフィードリーダー用途に限られます。代表個人の情報収集として使う前提です。

## 構成

```
src/app/                 画面(/ 探す, /saved 保存, /write 書く, /drafts 下書き)とAPIルート
src/app/api/search       記事RSS・X検索をまとめて検索(ソースごとに独立して成否を返す)
src/app/api/generate     コメント案の生成(Claude / デモ)
src/app/api/import       URL取り込み(X投稿は公式oEmbed、記事はページのメタ情報)
src/app/api/state        保存データの読み書き
src/lib/sources/         検索ソース(feeds, xApi, importUrl, demo)と重複統合(merge)
src/lib/generate/        生成の指示(prompt)、Claude呼び出し、デモ生成
src/lib/store/           保存(ローカルはJSONファイル、公開時はCloud Storage。競合時は読み直して再保存)
src/proxy.ts             ログインの入口チェック(EDITORIAL_PASSWORD 設定時のみ)
deploy/setup.sh          Cloud Run への公開スクリプト(Cloud Shell で実行)
src/lib/text/            Xの文字数、表現チェック、正規化、日付
```

## 次に追加する機能(初期版には含めていません)

1. 保存テーマの毎朝の新着収集
2. 承認した記事リンク投稿の自動予約(X APIの投稿権限と課金の確認が必要)
