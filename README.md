# 電子お薬手帳（GitHub Pages版）セットアップ

## A. Google側の準備（最初の1回）
1. https://console.cloud.google.com/ で新しいプロジェクトを作成
2. 「APIとサービス」→「ライブラリ」で次の2つを有効化
   - Google Drive API
   - Google Sheets API
3. Google Auth Platform の「ブランディング」「対象」「データアクセス」を設定
   - 対象（Audience）：**外部**
   - アプリ名・サポートメール・連絡先メールを入力
   - データアクセス：追加スコープ不要（`drive.file` はコード側で要求します）
   - ブランディングにホームページURL（`https://<ユーザー名>.github.io/<リポジトリ名>/`）とプライバシーポリシーURL（末尾に`privacy.html`）を設定
   - 一般公開時は対象を**本番環境（In production）**にして公開する
   - 開発・動作確認中は「テスト」のままにし、テストユーザーを登録する
4. 「認証情報」→「認証情報を作成」→「OAuthクライアントID」
   - アプリケーションの種類：ウェブアプリケーション
   - 承認済みのJavaScript生成元：`https://<GitHubユーザー名>.github.io`
     （末尾のスラッシュやリポジトリ名のパスは付けない）
   - 承認済みのリダイレクトURIは不要
5. 発行された「クライアントID」をコピー

## B. GitHub Pagesに公開（GitHub Actions）
ファイル構成：
```
index.html
style.css
privacy.html
.github/workflows/deploy.yml
```
1. GitHubで新規リポジトリを作成（例：yakutecho）し、上のファイルを `main` ブランチに置く
2. Settings → Pages → Build and deployment → Source を **GitHub Actions** にする
3. Settings → Secrets and variables → Actions → **Variables** タブ → New repository variable
   - Name: `GOOGLE_CLIENT_ID`
   - Value: AでコピーしたクライアントID（`xxxx.apps.googleusercontent.com`）
4. `main` にpush（または Actions タブから「Deploy to GitHub Pages」を Run workflow）
5. 完了後、`https://<ユーザー名>.github.io/yakutecho/` で開ける

ワークフローは、デプロイ時に `index.html` 内の `YOUR_CLIENT_ID.apps.googleusercontent.com` を変数の値に置き換えます。ソースにIDを直書きする必要はありません。`GOOGLE_CLIENT_ID` が未設定だとビルドが失敗します。

## 使い方
- 一般公開する場合はOAuth同意画面を本番環境にします。テスト環境では、登録済みテストユーザーだけが利用でき、認証が約7日で切れる場合があります
- OAuth確認画面が表示される場合は、画面の案内に従ってください。スコープやGoogleの審査状況によっては、公開前に追加の確認・審査が必要です
- ログイン後、マイドライブに「お薬手帳」フォルダと「お薬手帳DB」スプレッドシートが自動作成されます
  - `records`：ID / 日付 / 登録日時
  - `photos`：ID / ファイルID / ファイル名 / URL（IDで紐付け）
- 「設定」画面の日付が登録時に使用されます。写真を撮影・選択後、登録画面で保存します
- スマホではブラウザの「ホーム画面に追加」でアプリのように使えます

## 補足
- クライアントIDは公開されても問題ない値です。データはログインした本人のGoogleアカウントに保存され、自動的には他アカウントと共有されません（Google Drive側の共有設定に従います）
- このアプリが作成したファイルしか操作できない権限（drive.file）のみ使うため、Drive内の他のファイルには触れません
- アプリはログインした人自身のGoogle Driveとスプレッドシートにデータを保存します。Googleアカウント間でデータは共有されません
