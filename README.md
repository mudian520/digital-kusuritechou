# 電子お薬手帳（GitHub Pages + GAS）セットアップ

画面はGitHub Pages、データ処理はGoogle Apps Script（GAS）で実行します。GASの標準`DriveApp`・`SpreadsheetApp`を使うため、Google Drive APIとGoogle Sheets APIをCloud Consoleで有効にする必要はありません。

## A. GASバックエンドの準備
1. https://script.google.com/ でスタンドアロンのApps Scriptプロジェクトを作成
2. `gas/Code.js`の内容を`Code.gs`へ貼り付け
3. プロジェクトにHTMLファイル`Bridge`を追加し、`gas/Bridge.html`の内容を貼り付け
4. プロジェクト設定で「appsscript.json マニフェスト ファイルをエディタで表示」を有効にし、`gas/appsscript.json`の内容を反映
5. Apps Scriptの「プロジェクトの設定」→「スクリプト プロパティ」に次を登録
   - `PAGES_ORIGIN`：公開するGitHub Pagesのオリジン（例：`https://<GitHubユーザー名>.github.io`。リポジトリ名のパスは含めない）
   - `FOLDER_NAME`：`お薬手帳`
   - `SPREADSHEET_NAME`：`お薬手帳DB`
   - `MAX_IMAGE_SIDE`：`1600`（画像の最大辺。1〜4096）
   - `JPEG_QUALITY`：`0.85`（JPEG品質。0より大きく1以下）
6. 「デプロイ」→「新しいデプロイ」→「ウェブアプリ」で初回デプロイ
   - 次のユーザーとして実行：**ウェブアプリにアクセスしているユーザー**
   - アクセスできるユーザー：**Googleアカウントを持つ全員**（画面上の表記は環境で異なる場合があります）
   - 発行された末尾が`/exec`のURLとデプロイIDを控える（自動デプロイで同じデプロイを更新します）
   - プロジェクト設定にあるScript IDも控える
7. claspによる自動デプロイのため、https://script.google.com/home/usersettings で**Google Apps Script API**を有効化
   - これはApps Scriptのデプロイに必要なAPIで、Google Drive API・Google Sheets APIとは別です
8. ローカルで`npm install --global @google/clasp@3`を実行し、`clasp login`でGoogleアカウントにログインして`~/.clasprc.json`を取得
   - claspのOAuth認証情報はデプロイ権限を持つため、GitHubには必ずActions Secretとして登録し、リポジトリへコミットしない
   - clasp標準OAuthクライアントは2027年3月に無効化予定です。長期運用では独自のDesktop OAuthクライアントを用意し、`clasp login --creds <client-secret.json>`で認証してください

初回接続時、各利用者はGoogleの画面でDriveとスプレッドシートへのアクセスを許可します。データは接続した利用者自身のGoogleアカウントに保存されます。

### 権限について
GASの`DriveApp`が要求するDrive権限は`drive.file`より広く、利用者のDrive全体へのアクセスを許可する権限です。アプリのコードは「お薬手帳」フォルダとその中のスプレッドシート・写真を操作する設計ですが、Googleの許可画面では広い権限が表示されます。機微な健康情報を保存するため、公開前に権限とプライバシーポリシーを確認してください。一般公開時にGoogleのOAuth確認・審査が必要になる場合があります。

## B. GitHub Actionsの設定と両方の自動デプロイ
1. `index.html`、`style.css`、`privacy.html`、`gas/`、`.github/workflows/deploy.yml`をGitHubリポジトリの`main`ブランチに置く
2. Settings → Pages → Build and deployment → Source を **GitHub Actions** にする
3. Settings → Secrets and variables → Actions → **Secrets** に次を登録
   - `CLASPRC_JSON`：Aで取得した`~/.clasprc.json`の内容
   - `CLASP_JSON`：次の形式のJSON（`scriptId`はAで控えたScript ID）
     ```json
     {"scriptId":"YOUR_SCRIPT_ID","rootDir":"gas"}
     ```
4. 同じ設定画面の**Variables**に次を登録
   - `GAS_DEPLOYMENT_ID`：Aで初回デプロイしたウェブアプリのデプロイID
   - `GAS_WEB_APP_URL`：Aで控えた`/exec` URL
5. `main`へpushすると、ワークフローがclaspでGASのコードをpushし、既存ウェブアプリを更新した後、GitHub Pagesをデプロイ

`GAS_WEB_APP_URL`は既存デプロイのURLなので、更新後も同じ値を使います。初回のApps Scriptプロジェクト作成とウェブアプリデプロイだけは手動で行い、以降はGitHubへのpushでGASとPagesの両方が更新されます。Apps Scriptエディタで直接コードを変更するとGitHubの内容で上書きされるため、以後はGitHubをソース管理の正本にしてください。

## 使い方
- 初回はページ内の「Googleアカウントで接続」を押し、別タブのGAS画面でGoogleアカウントのアクセスを許可してから、GAS画面の「Googleアカウントで接続」も押します。「接続しました」と表示されたら、GASタブを開いたまま元のPages画面に戻ってください
- `PAGES_ORIGIN`不一致が表示される場合は、スクリプトプロパティを公開ページのオリジン（例：`https://<GitHubユーザー名>.github.io`。リポジトリ名のパスなし）に修正し、ページを再読み込みしてください
- 接続画面で「公開ページとの連携を確認できません」と表示される場合は、GASとPagesの両方に最新のコードがデプロイされているか確認してください
- 初回接続時に「お薬手帳」フォルダと「お薬手帳DB」スプレッドシートが各利用者のDriveに作成されます
  - `records`：ID / 日付 / 登録日時
  - `photos`：ID / ファイルID / ファイル名 / URL（IDで紐付け）
- 「設定」画面の日付が登録時に使用されます
- アプリの「ログアウト」は画面を閉じる操作です。GoogleアカウントからのApps Script権限取り消しは、Googleアカウントのセキュリティ設定から行ってください
- スマートフォンではブラウザーの「ホーム画面に追加」でアプリのように使えます
