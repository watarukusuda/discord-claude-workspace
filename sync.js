import { google } from 'googleapis';
import { Client } from '@notionhq/client';
import dotenv from 'dotenv';
import fs from 'fs';

dotenv.config();

// Google Sheets setup
const SPREADSHEET_ID = process.env.GOOGLE_SPREADSHEET_ID;
const SHEET_NAME = process.env.GOOGLE_SHEET_NAME || '出勤予定';

// Notion setup
const NOTION_API_KEY = process.env.NOTION_API_KEY;
const NOTION_DATABASE_ID = process.env.NOTION_DATABASE_ID;

const notion = new Client({ auth: NOTION_API_KEY });

async function getGoogleSheetsData() {
  try {
    // Try to use service account if credentials file exists
    let auth;
    if (fs.existsSync('./credentials.json')) {
      const credentials = JSON.parse(fs.readFileSync('./credentials.json', 'utf8'));
      auth = new google.auth.GoogleAuth({
        credentials,
        scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
      });
    } else if (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY) {
      auth = new google.auth.GoogleAuth({
        credentials: {
          client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
          private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
        },
        scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
      });
    } else {
      // Try API key for public spreadsheets
      if (!process.env.GOOGLE_API_KEY) {
        throw new Error('Google認証情報が設定されていません。credentials.jsonまたは環境変数を設定してください。');
      }
      auth = process.env.GOOGLE_API_KEY;
    }

    const sheets = google.sheets({ version: 'v4', auth });

    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${SHEET_NAME}!A:Z`, // A列からZ列まで取得
    });

    const rows = response.data.values;
    if (!rows || rows.length === 0) {
      console.log('データが見つかりません。');
      return null;
    }

    console.log(`${rows.length}行のデータを取得しました。`);
    console.log('ヘッダー:', rows[0]);
    console.log('最初の数行:');
    rows.slice(1, 5).forEach((row, index) => {
      console.log(`行${index + 2}:`, row);
    });

    return rows;
  } catch (error) {
    console.error('Googleスプレッドシートの読み取りエラー:', error.message);
    throw error;
  }
}

async function getNotionDatabaseStructure() {
  try {
    const database = await notion.databases.retrieve({
      database_id: NOTION_DATABASE_ID,
    });

    console.log('\nNotionデータベースの構造:');
    console.log('タイトル:', database.title[0]?.plain_text || 'なし');
    console.log('\nプロパティ:');

    const properties = {};
    Object.entries(database.properties).forEach(([name, prop]) => {
      console.log(`  - ${name}: ${prop.type}`);
      properties[name] = prop.type;
    });

    return { database, properties };
  } catch (error) {
    console.error('Notionデータベースの取得エラー:', error.message);
    throw error;
  }
}

async function syncToNotion(sheetsData, notionProperties) {
  if (!sheetsData || sheetsData.length < 2) {
    console.log('転記するデータがありません。');
    return;
  }

  const headers = sheetsData[0];
  const dataRows = sheetsData.slice(1);

  console.log(`\n${dataRows.length}件のデータをNotionに転記します...`);

  // ヘッダーとNotionプロパティのマッピングを自動検出
  const columnMapping = {};
  headers.forEach((header, index) => {
    const normalizedHeader = header.trim();
    // Notionのプロパティ名と完全一致または類似のものを探す
    const notionProp = Object.keys(notionProperties).find(
      prop => prop === normalizedHeader || prop.toLowerCase() === normalizedHeader.toLowerCase()
    );
    if (notionProp) {
      columnMapping[index] = { header: normalizedHeader, notionProp, type: notionProperties[notionProp] };
    }
  });

  console.log('\n列マッピング:');
  Object.entries(columnMapping).forEach(([index, mapping]) => {
    console.log(`  列${index} "${mapping.header}" -> Notion "${mapping.notionProp}" (${mapping.type})`);
  });

  let successCount = 0;
  let errorCount = 0;

  for (let i = 0; i < dataRows.length; i++) {
    const row = dataRows[i];

    try {
      const properties = {};

      // 各列をNotionのプロパティにマッピング
      Object.entries(columnMapping).forEach(([colIndex, mapping]) => {
        const value = row[colIndex];
        if (!value) return;

        const { notionProp, type } = mapping;

        // プロパティタイプに応じて適切な形式に変換
        switch (type) {
          case 'title':
            properties[notionProp] = {
              title: [{ text: { content: String(value) } }],
            };
            break;
          case 'rich_text':
            properties[notionProp] = {
              rich_text: [{ text: { content: String(value) } }],
            };
            break;
          case 'number':
            const num = parseFloat(value);
            if (!isNaN(num)) {
              properties[notionProp] = { number: num };
            }
            break;
          case 'select':
            properties[notionProp] = { select: { name: String(value) } };
            break;
          case 'multi_select':
            properties[notionProp] = {
              multi_select: String(value).split(',').map(v => ({ name: v.trim() })),
            };
            break;
          case 'date':
            // 日付形式を試みる
            const dateStr = String(value).trim();
            if (dateStr) {
              properties[notionProp] = { date: { start: dateStr } };
            }
            break;
          case 'checkbox':
            properties[notionProp] = {
              checkbox: value === 'true' || value === '1' || value === 'TRUE' || value === true,
            };
            break;
          case 'url':
            properties[notionProp] = { url: String(value) };
            break;
          case 'email':
            properties[notionProp] = { email: String(value) };
            break;
          case 'phone_number':
            properties[notionProp] = { phone_number: String(value) };
            break;
          default:
            // その他のタイプはrich_textとして扱う
            properties[notionProp] = {
              rich_text: [{ text: { content: String(value) } }],
            };
        }
      });

      // Notionにページを作成
      await notion.pages.create({
        parent: { database_id: NOTION_DATABASE_ID },
        properties,
      });

      successCount++;
      process.stdout.write(`\r進捗: ${successCount + errorCount}/${dataRows.length} (成功: ${successCount}, エラー: ${errorCount})`);
    } catch (error) {
      errorCount++;
      console.error(`\n行${i + 2}のエラー:`, error.message);
    }
  }

  console.log(`\n\n転記完了: ${successCount}件成功, ${errorCount}件エラー`);
}

async function main() {
  try {
    console.log('=== Googleスプレッドシート → Notion 転記ツール ===\n');

    // Googleスプレッドシートからデータ取得
    console.log('1. Googleスプレッドシートからデータを取得中...');
    const sheetsData = await getGoogleSheetsData();

    // Notionデータベースの構造を確認
    console.log('\n2. Notionデータベースの構造を確認中...');
    const { properties } = await getNotionDatabaseStructure();

    // Notionにデータを転記
    console.log('\n3. Notionにデータを転記中...');
    await syncToNotion(sheetsData, properties);

    console.log('\n✓ すべての処理が完了しました。');
  } catch (error) {
    console.error('\nエラーが発生しました:', error);
    process.exit(1);
  }
}

main();
