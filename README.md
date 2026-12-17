# RE:GAME v1.0

レビューをもとに全員が共有するゲームが進化する、オンラインゲームラボです。

## 特徴

- WASD・矢印キー・スマートフォンのタッチで移動。敵を自動攻撃。
- 星評価と自由記述のレビューをサーバーの共通データベースへ保存。
- レビューは1件ずつ最新設定に反映し、過去のレビューと変更履歴を維持します。同時投稿はデータベースの一意制約による競合回避で順番に処理します。
- 全員が同じゲームバージョン・設定・レビューを参照します。新しいバージョンは4秒間隔で取得し、次のプレイ開始直前にも最新設定を取得します。
- プレイ中のゲームは途中で強制変更しません。更新後に「最新版で再開」を押すか、次のプレイを開始すると最新バージョンが適用されます。
- これは共通のゲーム内容を利用する仕組みです。同じ盤面に複数人が同時参加するマルチプレイ対戦ではありません。

## GitHub / Render への公開手順

### 1. GitHub

1. ZIPを解凍します。
2. GitHubで新規リポジトリを作ります。
3. 解凍したフォルダの中身をリポジトリのルートにアップロードします（server.js、package.json、public、worker、scripts、drizzleなど）。
4. DATABASE_URL・OPENAI_API_KEYなどの秘密情報はGitHubに登録しないでください。

### 2. 永続データベース

PostgreSQLのデータベースを作成し、接続文字列を控えてください。
Renderの有料PostgreSQLや外部PostgreSQLサービスなどが使用できます。
無料Render Web Serviceのローカルファイルには永続性がないため、DATABASE_URLを設定してください。無料Render PostgreSQLは30日で期限切れになるため長期運用には適しません。
サーバー起動時に必要なテーブルを自動作成するので、SQLを手動で実行する必要はありません。

### 3. Render

1. Renderにログインし、New → Web Serviceを選択してGitHubリポジトリを選びます。
2. Runtime: Node / Build Command: npm install --omit=dev / Start Command: npm start
3. Health Check Path: /health
4. Environment Variablesに DATABASE_URL を設定。
5. デプロイを実行します。
6. Renderから発行されたURLを参加者に共有してください。
render.yamlも付属しています。Blueprintによる作成時はDATABASE_URLを入力してください。

### 4. 実際の生成AIを使う場合（任意）

Renderの環境変数に OPENAI_API_KEY を追加して再デプロイします。
任意で OPENAI_MODEL を指定できます（初期値 gpt-4o-mini）。
設定するとレビュー本文と直近のレビュー、ゲーム設定をOpenAI APIへ送信し、モデルの提案を範囲チェックして反映します。
APIキーがない場合や接続失敗時はルールベースの自動調整を使います。
AIモデルは許可されたゲーム設定・3種類のモードを変更できますが、任意のソースコードを書き換えたり、未知のゲームジャンルをゼロから生成する機能はありません。
外部API料金が発生する場合があります。秘密のキーは公開しないでください。公開前に利用上限を設定してください。

## ローカルで試す

Node.js 24 をインストールし、フォルダをターミナルで開いて以下を実行します。

```bash
npm install
npm start
```

http://localhost:3000 を開きます。
DATABASE_URLを指定しないローカル起動ではSQLiteを使用します（data/regame.sqlite）。
RenderではDATABASE_URLが設定されていないと起動しません。ただし有料の永続ディスクを利用する場合はDB_PATHを永続領域内のファイルに指定可能です。
同一ネットワークの端末は起動PCのIPアドレス:3000を利用できます。

## 検証

```bash
npm test
node scripts/integration-test.mjs
```

インメモリSQLiteによるAPIテストと、Nodeサーバー間の共有・同時更新・再起動後の永続化をテストします。
外部PostgreSQLおよびOpenAI APIとの実接続には、それぞれの環境変数が必要です。
