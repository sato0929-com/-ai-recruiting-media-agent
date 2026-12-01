# 手順7: LIFTER Editorial をインターネットに公開する(Google Cloud Run)

PCを開いていなくても、iPhoneからURLを開くだけで LIFTER Editorial を使えるようにします。
新しいサービスの契約はせず、既存の Google Cloud プロジェクト `recruiting-media-agent` に追加します。

所要時間: 15〜20分(初回のみ)。作業はブラウザだけで完結します。

## できあがる構成

| 役割 | 使うもの | 設定 |
|---|---|---|
| アプリの実行 | Cloud Run(東京) | 使っていない間は停止し、開いたときだけ起動 |
| 保存データ | Cloud Storage `recruiting-media-agent-editorial` | 非公開。過去の版を30日間保持(誤操作からの復元用) |
| パスワード・APIキー | Secret Manager | 画面・ログ・GitHubには出さない |
| アプリの組み立て | Cloud Build(専用サービスアカウント `editorial-build`) | Google Cloud の中で組み立て、Artifact Registry に保存。Cloud Shell から直接送る方式は組織のネットワーク設定で接続できなかったため不採用 |
| ログイン | アプリ内のパスワード認証 | 30日間ログイン保持。失敗が続くと一時的に受付停止 |

## 費用の目安

代表1人の利用であれば、各サービスの無料枠にほぼ収まる見込みです(月0円〜数十円程度)。
無料枠や料金は変わることがあるため、念のため Google Cloud の「お支払い」画面で予算アラート(例: 月500円)を設定しておくと安心です。

## 手順

### 1. Cloud Shell を開く

1. PCのブラウザで https://console.cloud.google.com/ を開き、`sato@lifterworks.com` でログインします。
2. 画面上部のプロジェクト選択で `recruiting-media-agent` を選びます。
3. 画面右上の「>_」(Cloud Shell をアクティブにする)を押します。画面下に黒い入力画面が開きます。

### 2. 次の3行を順に貼り付けて Enter

```bash
git clone -b claude/lifter-editorial-app-uy0l60 https://github.com/sato0929-com/-ai-recruiting-media-agent.git
cd ./-ai-recruiting-media-agent/editorial
bash deploy/setup.sh
```

途中で「承認」画面が出たら「承認」を押してください(Cloud Shell が操作を行う許可です)。

### 3. 質問に答える

| 質問 | 入力するもの |
|---|---|
| ログイン用のパスワード | 12文字以上の、他で使っていないパスワード(入力中の文字は表示されません) |
| Claude の APIキー | お持ちなら貼り付け。なければ何も入れずに Enter(自動の案はデモになります) |
| X API の Bearer Token | お持ちなら貼り付け。なければ Enter(X投稿はURL貼り付けで使えます) |

### 4. 表示されたURLを iPhone で開く

最後に `URL: https://editorial-....run.app` と表示されます。

1. iPhone の Safari でそのURLを開き、パスワードでログインします。
2. 共有ボタン →「ホーム画面に追加」で、アプリのように開けます。

## あとから変えたいとき(Cloud Shell で実行)

**アプリを最新版に更新する**
```bash
cd ~/-ai-recruiting-media-agent && git pull && cd editorial && bash deploy/setup.sh
```

**パスワードを変える**(1行目の `新しいパスワード` を書き換えてから実行)
```bash
printf '%s' '新しいパスワード' | gcloud secrets versions add editorial-password --data-file=-
cd ~/-ai-recruiting-media-agent/editorial && bash deploy/setup.sh
```

**Claude / X のキーを後から追加する**: `bash deploy/setup.sh` をもう一度実行すると、未設定のキーだけ質問されます。

**全員を強制ログアウトする**(端末を紛失したときなど)
```bash
printf '%s' "$(openssl rand -hex 32)" | gcloud secrets versions add editorial-session-secret --data-file=-
cd ~/-ai-recruiting-media-agent/editorial && bash deploy/setup.sh
```

**PCで使っていたデータを移す**(PCの `editorial/data/editorial.json` を Cloud Shell にアップロードしてから)
```bash
gcloud storage cp editorial.json gs://recruiting-media-agent-editorial/editorial/state.json
```

## うまくいかないとき

- **`--no-invoker-iam-check` に関するエラーで止まる**: 組織のポリシーで「認証なしの公開」が禁止されている場合に起きます。エラー文をそのまま共有してください。Google アカウントでのログインに限定する方式(IAP)に切り替えます。
- **`docker` のエラー**: Cloud Shell を一度閉じて開き直し、手順2の3行目からやり直してください。
- **画面が「ログインが必要です」から進まない**: パスワードを再設定(上記)してから、もう一度ログインしてください。

## 記事を無料で集める(Googleアラート)

公開したサーバー(Google Cloud)からは、Google ニュースの検索RSSが取得を拒否されます(HTTP 503)。
無料で記事を集めるには、保存テーマごとに Googleアラート のRSSを登録します(テーマごとに1回、約3分)。

1. https://www.google.com/alerts を開く(Googleアカウントでログイン)
2. テーマ名(例: 内定辞退)を入力し、「オプションを表示」
3. 配信先を「RSSフィード」、言語「日本語」、地域「日本」にして「アラートを作成」
4. 作成したアラートの右にあるRSSアイコンを長押し(PCは右クリック)→ リンクをコピー
5. LIFTER Editorial でそのテーマを検索 →「Googleアラート」の「登録する(無料)」→ 貼り付けて「登録」

## AIによる記事検索(有料・既定ではオフ)

Claude のWeb検索で記事を探す機能は、1回10〜40円程度かかる見込みのため、既定では使いません。
使う場合は、更新時に次のように実行します(付けずに更新するとオフに戻ります)。

```bash
EDITORIAL_AI_SEARCH=on bash deploy/setup.sh
```
