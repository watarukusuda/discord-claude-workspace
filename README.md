# Googleスプレッドシート → Notion 同期ツール

このツールは、Googleスプレッドシートの「出勤予定」タブのデータをNotionデータベースに転記します。

## セットアップ手順

### 1. パッケージのインストール

```bash
npm install
```

### 2. 環境変数の設定

`.env`ファイルを作成し、以下の情報を設定してください：

```bash
cp .env.example .env
```

#### 必須設定

- **NOTION_API_KEY**: NotionのAPIキー
  1. https://www.notion.so/my-integrations にアクセス
  2. 「新しいインテグレーション」を作成
  3. APIキーをコピー
  4. 対象のNotionデータベースページで「共有」→インテグレーションを追加

- **NOTION_DATABASE_ID**: 既に設定済み（29e80f52b5fa808baf1fe8704d4497ba）

#### Googleスプレッドシートの認証方法（3つのオプション）

**オプション1: Google APIキー（公開スプレッドシートの場合）**
- `.env`に `GOOGLE_API_KEY=your_api_key` を追加
- Google Cloud ConsoleでAPIキーを作成し、Google Sheets APIを有効化

**オプション2: サービスアカウント（JSONファイル）**
1. Google Cloud Consoleでサービスアカウントを作成
2. JSONキーファイルをダウンロード
3. `credentials.json`として保存

**オプション3: サービスアカウント（環境変数）**
- `.env`に以下を追加：
  ```
  GOOGLE_SERVICE_ACCOUNT_EMAIL=your-service-account@project.iam.gserviceaccount.com
  GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
  ```

### 3. 実行

```bash
npm run sync
```

## 動作

1. Googleスプレッドシートの「出勤予定」タブからすべてのデータを取得
2. Notionデータベースの構造を確認
3. 列名を自動的にマッピング
4. 各行をNotionページとして作成

## 注意事項

- スクリプトは既存のNotionデータを削除しません（追加のみ）
- 重複を避けるため、実行前にNotionデータベースの状態を確認してください
