# 電子お薬手帳（GitHub Pages + GAS）セットアップ

画面はGitHub Pages、データ処理はGoogle Apps Script（GAS）で実行します。GASの標準`DriveApp`・`SpreadsheetApp`を使うため、Google Drive APIとGoogle Sheets APIをCloud Consoleで有効にする必要はありません。

## A. GASバックエンドの準備
1. https://script.google.com/ でスタンドアロンのApps Scriptプロジェクトを作成
2. `gas/Code.js`の内容を`Code.gs`へ貼り付け
3. プロジェクトにHTMLファイル`Host`を追加し、`gas/Host.html`の内容を貼り付け（旧`Bridge`は不要なので削除）
4. プロジェクト設定で「appsscript.json マニフェスト ファイルをエディタで表示」を有効にし、`gas/appsscript.json`の内容を反映
5. Apps Scriptの「プロジェクトの設定」→「スクリプト プロパティ」に次を登録
   - `PAGES_ORIGIN`：公開するGitHub Pagesのオリジン（例：`https://<GitHubユーザー名>.github.io`。リポジトリ名のパスは含めない）
   - `FOLDER_NAME`：`お薬手帳`
   - `PHOTO_FOLDER_NAME`（任意）：写真フォルダ名。未設定なら`写真`（`FOLDER_NAME`の中に作成）
   - `PAGES_URL`（任意）：公開ページのURL（`PAGES_ORIGIN`配下・末尾`/`）。設定すると、表示中のGASのURLをブックマークやホーム画面に追加しても開けます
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
- 最初の画面の「Googleアカウントで接続」を押すと、同じ画面でGoogleの認証画面へ移動します。初回はアクセスを許可してください。許可が終わると自動でアプリ画面（登録）が表示されます（別タブや2回目のボタン操作は不要です）
- **登録**：処方日を選び、写真を撮影または選択して保存します。処方日はスプレッドシートの`処方日`列に登録されます。メモ（任意・500文字まで）は`メモ`列に登録され、参照画面の各記録に表示されます。保存の前には確認ダイアログが開きます。記録のIDは`YKT-`＋登録日時（`yyyyMMddHHmmss`）＋`-`＋ランダム英数字（例：`YKT-20261211183205-0a1b2c3d-…`）です。以前のIDはそのまま使えます
- **参照**：開始月と終了月（初期値は当月）を指定して「検索」を押すと、処方日がその期間に入る記録を表示します。「並び順」で、処方日の新しい順／古い順、登録の新しい順／古い順を切り替えられます（初期値は処方日の新しい順。検索し直さなくても即座に並べ替わります）。画面表示時の自動検索はありません。「クリア」で条件（期間・並び順）を初期値に戻し、結果を消します。検索結果があるときは右下の▲▼ボタンで先頭・末尾へ移動できます。写真は画面に近づいたものから順に読み込みます
- ログイン後、無操作が30分続くと接続が終了し、最初の画面に戻ります（サーバー側でも30分で無効になります）。もう一度「Googleアカウントで接続」を押すとアプリ画面へ戻ります。「ログアウト」は接続（セッション）を終了する操作で、Googleアカウントの許可は取り消しません。許可の取り消しはGoogleアカウントのセキュリティ設定から行ってください
- 初回接続時に次のものが各利用者のDriveに作成されます
  - `お薬手帳`フォルダ（`FOLDER_NAME`）
    - `写真`フォルダ：保存した写真（`PHOTO_FOLDER_NAME`）
    - `お薬手帳DB`スプレッドシート
      - `records`：ID / 処方日 / 登録日時 / メモ
      - `photos`：ID / ファイルID / ファイル名 / URL（IDで紐付け）
- 写真は参照画面の「この写真を削除」で削除できます。写真はDriveのごみ箱へ移動し、シートの行も削除します。記録の最後の1枚を削除すると、その記録（ID）も削除します
- アイコンは`images/`（`favicon-32.png`、`icon-192.png`、`apple-touch-icon.png`）です
- フォルダ・スプレッドシートのIDと最終操作時刻は、利用者ごとのApps Scriptユーザープロパティ（`ROOT_FOLDER_ID`、`PHOTO_FOLDER_ID`、`SPREADSHEET_ID`、`SESSION_AT`）に保存します。フォルダやシートを削除すると、次回の接続時に作り直してIDを更新します
- スプレッドシートの列の位置は固定ではなく、1行目の**見出し名**で判断します。列の並び替えや、間への別の列（備考など）の追加ができます。見出し名（`records`：ID / 処方日 / 登録日時 / メモ、`photos`：ID / ファイルID / ファイル名 / URL）は変更しないでください。足りない見出しは右端に自動で追加されます。同じ見出しが2つあるとエラーになります
- 以前の版で作った`records`シートの見出し`日付`は、接続時に自動で`処方日`へ変更され、`メモ`列も追加されます。以前に保存した写真（`お薬手帳`フォルダ直下）もそのまま表示できます
- スマートフォンではブラウザーの「ホーム画面に追加」でアプリのように使えます

## 画面とGASの連携
スマートフォンのブラウザーは、別サイトの埋め込み画面でのGoogleログインや第三者Cookieを制限します。そのため、認証は最上位の画面（同じタブ）でGASを開いて行い、認証後にGASの画面の中へ公開ページ（GitHub Pages）を埋め込んで表示します。

1. 最初の画面（Pages）→ `GAS_WEB_APP_URL?return=<公開ページのURL>`へ同じタブで移動
2. GASがGoogle認証を行い、`initialize`でフォルダ・シートを準備してセッションを開始
3. 公開ページを埋め込み、画面とGASは`postMessage`でやり取り（送信元オリジンを双方で検証）

`return`は`PAGES_ORIGIN`配下のURLだけを受け付けます。GASのURLを直接開いた場合は、最初の画面から開くよう案内を表示します。

## うまくいかないとき
- 「公開ページの『Googleアカウントで接続』ボタンから開いてください」：GASのURLを直接開いています。公開ページから開いてください。`PAGES_ORIGIN`が公開ページのオリジンと違う場合も、この表示になります
- 「スクリプトプロパティ○○を設定してください」：Aの手順5の項目を確認してください
- アプリ画面が表示されない：GASとPagesの両方に最新のコードがデプロイされているか確認してください（`gas/`と`index.html`・`style.css`は同じ版で使います）
