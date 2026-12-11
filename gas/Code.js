/**
 * 電子お薬手帳 GASバックエンド
 *
 * - doGet        : 認証後に公開ページ（GitHub Pages）を埋め込むホスト画面を返す
 * - initialize   : ログイン（セッション開始）。Drive上のフォルダとスプレッドシートを準備する
 * - runAction    : 保存・検索・写真取得・写真削除（セッション有効時のみ）
 * - logout       : セッション終了
 */

const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const SESSION_TOUCH_INTERVAL_MS = 60 * 1000;
const SESSION_EXPIRED = 'SESSION_EXPIRED';

// ユーザーごとに保存するプロパティ（PropertiesService.getUserProperties）
const USER_PROP = {
  SESSION_AT: 'SESSION_AT',
  ROOT_FOLDER_ID: 'ROOT_FOLDER_ID',
  PHOTO_FOLDER_ID: 'PHOTO_FOLDER_ID',
  SPREADSHEET_ID: 'SPREADSHEET_ID'
};

const DEFAULT_PHOTO_FOLDER_NAME = '写真';
const MAX_MEMO_LENGTH = 500;

// 列の位置は固定せず、シート1行目の見出し名で判断する（列の並び替え・間への列追加が可能）
const RECORD_COLUMNS = { id: 'ID', date: '処方日', created: '登録日時', memo: 'メモ' };
const PHOTO_COLUMNS = { id: 'ID', fileId: 'ファイルID', name: 'ファイル名', url: 'URL' };
// 旧見出し → 現行の見出し（現行の見出しが無いときだけ名前を変更する）
const RECORD_RENAMED_HEADERS = { '日付': '処方日' };

/* ---------- Webアプリ入口 ---------- */

function doGet(e) {
  try {
    const config = getScriptConfig_();
    // 戻り先は、公開ページから渡された値を優先し、なければPAGES_URL（任意）を使う
    const returnUrl = parseReturnUrl_(e && e.parameter && e.parameter.return, config.PAGES_ORIGIN) ||
      config.PAGES_URL;
    if (!returnUrl) {
      throw new Error('公開ページの「Googleアカウントで接続」ボタンから開いてください');
    }
    const template = HtmlService.createTemplateFromFile('Host');
    template.hostConfigJson = jsonForScript_({
      pagesOrigin: config.PAGES_ORIGIN,
      returnUrl: returnUrl
    });
    template.styleUrl = returnUrl + 'style.css';
    return template.evaluate()
      .setTitle('電子お薬手帳')
      .setFaviconUrl(returnUrl + 'images/favicon-32.png')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } catch (error) {
    return HtmlService.createHtmlOutput(
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<p style="font:16px sans-serif;padding:16px;color:#a12b2b">' + escapeHtml_(error.message) + '</p>'
    ).setTitle('電子お薬手帳');
  }
}

/** 戻り先URL（公開ページのディレクトリURL）を検証する。不正なら null */
function parseReturnUrl_(value, pagesOrigin) {
  const url = String(value || '');
  if (url.indexOf(pagesOrigin + '/') !== 0) return null;
  if (url.charAt(url.length - 1) !== '/') return null;
  if (!/^[A-Za-z0-9\-._~%\/:@+=,;!$&*()]+$/.test(url)) return null;
  return url;
}

function jsonForScript_(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

function escapeHtml_(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ---------- ログイン / セッション ---------- */

function initialize() {
  return withUserLock_(function () {
    const config = getScriptConfig_();
    ensureDatabase_(config);
    startSession_();
    return {
      maxSide: config.MAX_IMAGE_SIDE,
      quality: config.JPEG_QUALITY,
      sessionMs: SESSION_TIMEOUT_MS
    };
  });
}

function logout() {
  PropertiesService.getUserProperties().deleteProperty(USER_PROP.SESSION_AT);
  return true;
}

function startSession_() {
  PropertiesService.getUserProperties()
    .setProperty(USER_PROP.SESSION_AT, String(Date.now()));
}

/** セッションが有効か確認し、最終操作時刻を更新する（無操作30分でタイムアウト） */
function requireSession_() {
  const props = PropertiesService.getUserProperties();
  const last = Number(props.getProperty(USER_PROP.SESSION_AT));
  const now = Date.now();
  if (!last || now - last > SESSION_TIMEOUT_MS) {
    props.deleteProperty(USER_PROP.SESSION_AT);
    throw new Error(SESSION_EXPIRED);
  }
  if (now - last > SESSION_TOUCH_INTERVAL_MS) {
    props.setProperty(USER_PROP.SESSION_AT, String(now));
  }
}

function runAction(action, payload) {
  requireSession_();
  payload = payload || {};
  switch (action) {
    case 'save':
      return withUserLock_(function () { return saveRecord_(payload); });
    case 'search':
      return searchRecords_(String(payload.startMonth || ''), String(payload.endMonth || ''));
    case 'getPhoto':
      return getPhoto_(String(payload.fileId || ''));
    case 'deletePhoto':
      return withUserLock_(function () { return deletePhoto_(String(payload.fileId || '')); });
    default:
      throw new Error('未対応の操作です');
  }
}

function withUserLock_(callback) {
  const lock = LockService.getUserLock();
  lock.waitLock(30000);
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

/* ---------- 設定（スクリプトプロパティ） ---------- */

function getScriptConfig_() {
  const properties = PropertiesService.getScriptProperties();
  const pagesOriginValue = requiredProperty_(properties, 'PAGES_ORIGIN');
  const originMatch = /^https:\/\/([a-z0-9.-]+)(:\d+)?\/?$/i.exec(pagesOriginValue);
  if (!originMatch || originMatch[1].startsWith('.') || originMatch[1].endsWith('.') ||
      originMatch[1].includes('..')) {
    throw new Error('スクリプトプロパティPAGES_ORIGINにはHTTPSのオリジンだけを設定してください');
  }
  const pagesOrigin = 'https://' + originMatch[1].toLowerCase() +
    (originMatch[2] && originMatch[2] !== ':443' ? originMatch[2] : '');

  // 任意：公開ページのURL（末尾は/）。設定すると、GASのURLを直接開いても（ブックマークなど）使える
  const pagesUrlValue = (properties.getProperty('PAGES_URL') || '').trim();
  const pagesUrl = pagesUrlValue ? parseReturnUrl_(pagesUrlValue, pagesOrigin) : '';
  if (pagesUrlValue && !pagesUrl) {
    throw new Error('スクリプトプロパティPAGES_URLは、PAGES_ORIGIN配下で末尾が/のURLにしてください');
  }

  const maxImageSide = Number(requiredProperty_(properties, 'MAX_IMAGE_SIDE'));
  if (!Number.isInteger(maxImageSide) || maxImageSide < 1 || maxImageSide > 4096) {
    throw new Error('スクリプトプロパティMAX_IMAGE_SIDEは1〜4096の整数にしてください');
  }
  const jpegQuality = Number(requiredProperty_(properties, 'JPEG_QUALITY'));
  if (!Number.isFinite(jpegQuality) || jpegQuality <= 0 || jpegQuality > 1) {
    throw new Error('スクリプトプロパティJPEG_QUALITYは0より大きく1以下にしてください');
  }

  const photoFolderName = (properties.getProperty('PHOTO_FOLDER_NAME') || '').trim();

  return {
    PAGES_ORIGIN: pagesOrigin,
    PAGES_URL: pagesUrl,
    FOLDER_NAME: requiredProperty_(properties, 'FOLDER_NAME'),
    PHOTO_FOLDER_NAME: photoFolderName || DEFAULT_PHOTO_FOLDER_NAME,
    SPREADSHEET_NAME: requiredProperty_(properties, 'SPREADSHEET_NAME'),
    MAX_IMAGE_SIDE: maxImageSide,
    JPEG_QUALITY: jpegQuality
  };
}

function requiredProperty_(properties, name) {
  const value = properties.getProperty(name);
  if (!value || !value.trim()) {
    throw new Error('スクリプトプロパティ' + name + 'を設定してください');
  }
  return value.trim();
}

/* ---------- Drive / スプレッドシートの準備 ---------- */

/** フォルダ・写真フォルダ・スプレッドシートを（なければ）作成し、IDをユーザープロパティに保存する */
function ensureDatabase_(config) {
  config = config || getScriptConfig_();
  const props = PropertiesService.getUserProperties();

  const rootFolder = findOrCreateFolder_(props, USER_PROP.ROOT_FOLDER_ID, null, config.FOLDER_NAME);
  const photoFolder = findOrCreateFolder_(
    props, USER_PROP.PHOTO_FOLDER_ID, rootFolder, config.PHOTO_FOLDER_NAME);
  const spreadsheet = findOrCreateSpreadsheet_(props, rootFolder, config.SPREADSHEET_NAME);

  const records = getOrCreateSheet_(spreadsheet, 'records');
  const photos = getOrCreateSheet_(spreadsheet, 'photos');
  return attachColumns_({
    rootFolder: rootFolder,
    photoFolder: photoFolder,
    spreadsheet: spreadsheet,
    records: records,
    photos: photos
  });
}

/** 各シートの見出しから列番号（1始まり）を求めて付ける。足りない見出しは右端に追加する */
function attachColumns_(db) {
  db.recordCols = resolveColumns_(db.records, RECORD_COLUMNS, RECORD_RENAMED_HEADERS);
  db.photoCols = resolveColumns_(db.photos, PHOTO_COLUMNS, {});
  return db;
}

/** 保存済みIDで素早くスプレッドシートを開く。使えなければ作り直す */
function openDatabase_() {
  const savedId = PropertiesService.getUserProperties().getProperty(USER_PROP.SPREADSHEET_ID);
  if (savedId) {
    try {
      const spreadsheet = SpreadsheetApp.openById(savedId);
      const records = spreadsheet.getSheetByName('records');
      const photos = spreadsheet.getSheetByName('photos');
      if (records && photos) {
        return attachColumns_({ spreadsheet: spreadsheet, records: records, photos: photos });
      }
    } catch (error) {
      // 削除・権限なし：下で作り直す
    }
  }
  return ensureDatabase_();
}

function findOrCreateFolder_(props, key, parent, name) {
  const savedId = props.getProperty(key);
  if (savedId) {
    const saved = getLiveFolder_(savedId);
    if (saved) return saved;
  }
  const iterator = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  let folder;
  if (iterator.hasNext()) {
    folder = iterator.next();
  } else {
    folder = parent ? parent.createFolder(name) : DriveApp.createFolder(name);
  }
  props.setProperty(key, folder.getId());
  return folder;
}

function getLiveFolder_(id) {
  try {
    const folder = DriveApp.getFolderById(id);
    return folder.isTrashed() ? null : folder;
  } catch (error) {
    return null;
  }
}

function findOrCreateSpreadsheet_(props, rootFolder, name) {
  const savedId = props.getProperty(USER_PROP.SPREADSHEET_ID);
  if (savedId) {
    try {
      if (!DriveApp.getFileById(savedId).isTrashed()) return SpreadsheetApp.openById(savedId);
    } catch (error) {
      // 見つからない：下で探し直す
    }
  }

  const files = rootFolder.getFilesByName(name);
  while (files.hasNext()) {
    const file = files.next();
    if (file.getMimeType() === MimeType.GOOGLE_SHEETS) {
      props.setProperty(USER_PROP.SPREADSHEET_ID, file.getId());
      return SpreadsheetApp.openById(file.getId());
    }
  }

  const spreadsheet = SpreadsheetApp.create(name);
  DriveApp.getFileById(spreadsheet.getId()).moveTo(rootFolder);
  props.setProperty(USER_PROP.SPREADSHEET_ID, spreadsheet.getId());
  return spreadsheet;
}

function getOrCreateSheet_(spreadsheet, name) {
  const sheet = spreadsheet.getSheetByName(name);
  if (sheet) return sheet;

  const sheets = spreadsheet.getSheets();
  if (name === 'records' && sheets.length === 1 &&
      sheets[0].getName() === 'Sheet1' && sheets[0].getLastRow() === 0) {
    sheets[0].setName(name);
    return sheets[0];
  }
  return spreadsheet.insertSheet(name);
}

/**
 * 1行目の見出し名から {キー: 列番号} を返す。
 * - 空のシートは見出し行を作る
 * - 旧見出し（日付）は現行の見出し（処方日）へ名前を変更する
 * - 足りない見出しは右端の列に追加する（既存の列・データは動かさない）
 * - 必要な見出しが1つもない、または同名の見出しが複数ある場合はエラー
 */
function resolveColumns_(sheet, columns, renames) {
  const keys = Object.keys(columns);
  const names = keys.map(function (key) { return columns[key]; });
  const lastColumn = sheet.getLastColumn();

  if (sheet.getLastRow() === 0 || lastColumn === 0) {
    sheet.getRange(1, 1, 1, names.length).setValues([names]);
    return columnMap_(keys, names, names);
  }

  const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(function (value) {
    return String(value == null ? '' : value).trim();
  });

  Object.keys(renames).forEach(function (oldName) {
    const index = headers.indexOf(oldName);
    if (index >= 0 && headers.indexOf(renames[oldName]) < 0) {
      headers[index] = renames[oldName];
      sheet.getRange(1, index + 1).setValue(renames[oldName]);
    }
  });

  const found = names.filter(function (name) { return headers.indexOf(name) >= 0; });
  if (!found.length) {
    throw new Error('スプレッドシートの列見出しが想定と異なります：' + sheet.getName());
  }
  found.forEach(function (name) {
    if (headers.indexOf(name) !== headers.lastIndexOf(name)) {
      throw new Error('列見出し「' + name + '」が重複しています：' + sheet.getName());
    }
  });

  const missing = names.filter(function (name) { return headers.indexOf(name) < 0; });
  if (missing.length) {
    sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
    missing.forEach(function (name) { headers.push(name); });
  }
  return columnMap_(keys, names, headers);
}

/** キー（id/dateなど）→ 見出し名 → 列番号（1始まり）の対応表を作る */
function columnMap_(keys, names, headers) {
  const map = {};
  keys.forEach(function (key, i) {
    map[key] = headers.indexOf(names[i]) + 1;
  });
  return map;
}

/** 列マップの中で最も右の列番号 */
function maxColumn_(cols) {
  return Math.max.apply(null, Object.keys(cols).map(function (key) { return cols[key]; }));
}

/** {キー: 値} を、列マップの位置に並べた1行分の配列にする（未使用の列は空文字） */
function buildRow_(cols, values) {
  const row = [];
  for (let i = 0; i < maxColumn_(cols); i++) row.push('');
  Object.keys(values).forEach(function (key) { row[cols[key] - 1] = values[key]; });
  return row;
}

/* ---------- 保存 ---------- */

function saveRecord_(payload) {
  const date = String(payload.date || '');
  if (!isValidDate_(date)) throw new Error('有効な処方日を指定してください');
  if (!Array.isArray(payload.photos) || payload.photos.length === 0) {
    throw new Error('写真を1枚以上追加してください');
  }

  const memo = String(payload.memo == null ? '' : payload.memo).trim();
  if (memo.length > MAX_MEMO_LENGTH) {
    throw new Error('メモは' + MAX_MEMO_LENGTH + '文字以内にしてください');
  }

  const db = ensureDatabase_();
  // ID：YKT-＋登録日時（yyyyMMddHHmmss）＋ランダム英数字（UUID）。例：YKT-20261211183205-xxxxxxxx-...
  const registeredAt = new Date();
  const id = 'YKT-' + Utilities.formatDate(registeredAt, Session.getScriptTimeZone(), 'yyyyMMddHHmmss') +
    '-' + Utilities.getUuid();
  const files = [];
  const photoWidth = maxColumn_(db.photoCols);
  const recordWidth = maxColumn_(db.recordCols);
  let photoStartRow = null;
  let recordRow = null;
  let photoRowsWritten = false;
  let recordWritten = false;

  try {
    const photoRows = payload.photos.map(function (photo, index) {
      if (!photo || typeof photo.base64 !== 'string' || !photo.base64 ||
          !/^[A-Za-z0-9+/]*={0,2}$/.test(photo.base64)) {
        throw new Error('写真データの形式が正しくありません（' + (index + 1) + '枚目）');
      }
      const name = id + '_' + (index + 1) + '.jpg';
      const blob = Utilities.newBlob(
        Utilities.base64Decode(photo.base64),
        'image/jpeg',
        name
      );
      const file = db.photoFolder.createFile(blob); // 写真フォルダに保存
      files.push(file);
      return buildRow_(db.photoCols, { id: id, fileId: file.getId(), name: name, url: file.getUrl() });
    });

    photoStartRow = db.photos.getLastRow() + 1;
    db.photos.getRange(photoStartRow, 1, photoRows.length, photoWidth).setValues(photoRows);
    photoRowsWritten = true;

    recordRow = db.records.getLastRow() + 1;
    // 処方日・登録日時・メモが日付型や数式に自動変換されないよう文字列として書き込む
    ['date', 'created', 'memo'].forEach(function (key) {
      db.records.getRange(recordRow, db.recordCols[key]).setNumberFormat('@');
    });
    db.records.getRange(recordRow, 1, 1, recordWidth).setValues([buildRow_(db.recordCols, {
      id: id, date: date, created: formatDateTime_(registeredAt), memo: memo
    })]);
    recordWritten = true;

    return { id: id, date: date, photoCount: photoRows.length };
  } catch (error) {
    const cleanupErrors = [];
    let mayRemovePhotos = true;

    if (recordWritten) {
      try {
        db.records.getRange(recordRow, 1, 1, recordWidth).clearContent();
      } catch (cleanupError) {
        mayRemovePhotos = false;
        cleanupErrors.push('記録行の後片付けに失敗しました：' + cleanupError.message);
      }
    }
    if (photoRowsWritten && mayRemovePhotos) {
      try {
        db.photos.getRange(photoStartRow, 1, files.length, photoWidth).clearContent();
      } catch (cleanupError) {
        mayRemovePhotos = false;
        cleanupErrors.push('写真情報の後片付けに失敗しました：' + cleanupError.message);
      }
    }
    if (!photoRowsWritten || mayRemovePhotos) {
      files.forEach(function (file) {
        try {
          file.setTrashed(true);
        } catch (cleanupError) {
          cleanupErrors.push('Drive上の写真を削除できませんでした（' +
            file.getId() + '）：' + cleanupError.message);
        }
      });
    } else if (files.length) {
      cleanupErrors.push('シートとの不整合を避けるため、Drive上の写真は残しています');
    }

    const suffix = cleanupErrors.length ? ' 後片付けの詳細：' + cleanupErrors.join(' / ') : '';
    throw new Error('保存に失敗しました：' + error.message + suffix);
  }
}

/* ---------- 検索（処方日の開始月〜終了月） ---------- */

function searchRecords_(startMonth, endMonth) {
  if (!isValidMonth_(startMonth) || !isValidMonth_(endMonth)) {
    throw new Error('開始月と終了月を指定してください');
  }
  if (startMonth > endMonth) throw new Error('開始月は終了月以前にしてください');

  // 日付は yyyy-MM-dd 形式の文字列比較で範囲判定できる
  const from = startMonth + '-01';
  const to = endMonth + '-31';

  const db = openDatabase_();
  const rc = db.recordCols;
  const pc = db.photoCols;
  const records = readRows_(db.records, rc).map(function (row) {
    return {
      id: String(row[rc.id - 1] || ''),
      date: dateValue_(row[rc.date - 1]),
      created: dateTimeValue_(row[rc.created - 1]),
      memo: String(row[rc.memo - 1] || '')
    };
  }).filter(function (record) {
    return record.id && record.date >= from && record.date <= to;
  });
  if (!records.length) return [];

  const photosById = {};
  readRows_(db.photos, pc).forEach(function (row) {
    const id = String(row[pc.id - 1] || '');
    if (!id) return;
    if (!photosById[id]) photosById[id] = [];
    photosById[id].push(String(row[pc.fileId - 1] || ''));
  });

  return records.map(function (record) {
    record.photoIds = photosById[record.id] || [];
    return record;
  }).sort(function (a, b) {
    return a.date === b.date
      ? (a.created < b.created ? 1 : -1)
      : (a.date < b.date ? 1 : -1);
  });
}

function getPhoto_(fileId) {
  if (!fileId) throw new Error('写真IDが指定されていません');
  const db = openDatabase_();
  if (!findRow_(db.photos, db.photoCols.fileId, fileId)) throw new Error('このアプリに登録されていない写真です');

  const blob = DriveApp.getFileById(fileId).getBlob();
  return {
    mimeType: blob.getContentType() || 'image/jpeg',
    base64: Utilities.base64Encode(blob.getBytes())
  };
}

/* ---------- 写真の削除 ---------- */

/**
 * 写真を1枚削除する（Driveではごみ箱へ移動）。
 * その処方日の最後の1枚だった場合は、記録（recordsの行）も削除する。
 */
function deletePhoto_(fileId) {
  if (!fileId) throw new Error('写真IDが指定されていません');
  const db = openDatabase_();
  const photoRow = findRow_(db.photos, db.photoCols.fileId, fileId);
  if (!photoRow) throw new Error('このアプリに登録されていない写真です');
  const recordId = String(db.photos.getRange(photoRow, db.photoCols.id).getValue());

  // 先にDriveの写真をごみ箱へ。失敗したらシートは変えず、再実行できる順序にしている
  let file = null;
  try {
    file = DriveApp.getFileById(fileId);
  } catch (error) {
    file = null; // すでに完全削除されている・アクセスできない場合は、シートの行だけ削除する
  }
  if (file && !file.isTrashed()) file.setTrashed(true);

  db.photos.deleteRow(photoRow);

  let recordDeleted = false;
  if (!findRow_(db.photos, db.photoCols.id, recordId)) {
    const recordRow = findRow_(db.records, db.recordCols.id, recordId);
    if (recordRow) db.records.deleteRow(recordRow);
    recordDeleted = true;
  }
  return { recordId: recordId, recordDeleted: recordDeleted };
}

/* ---------- 共通 ---------- */

/** 2行目以降を、列マップの最も右の列まで読み込む */
function readRows_(sheet, cols) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  return sheet.getRange(2, 1, lastRow - 1, maxColumn_(cols)).getValues();
}

/** 指定列（1始まり）で値が完全一致する行番号を返す。見つからなければ0（ヘッダー行は対象外） */
function findRow_(sheet, column, text) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const found = sheet.getRange(2, column, lastRow - 1, 1)
    .createTextFinder(text)
    .matchEntireCell(true)
    .matchCase(true)
    .findNext();
  return found ? found.getRow() : 0;
}

function dateValue_(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(value || '');
}

function dateTimeValue_(value) {
  return value instanceof Date ? formatDateTime_(value) : String(value || '');
}

function formatDateTime_(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
}

function isValidDate_(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isValidMonth_(value) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}
