function doGet() {
  const config = getScriptConfig_();
  const template = HtmlService.createTemplateFromFile('Bridge');
  template.parentOriginJson = JSON.stringify(config.PAGES_ORIGIN);
  return template.evaluate()
    .setTitle('お薬手帳 Google連携')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function initialize() {
  return withUserLock_(function () {
    const config = getScriptConfig_();
    ensureDatabase_();
    return {
      ok: true,
      config: { maxSide: config.MAX_IMAGE_SIDE, quality: config.JPEG_QUALITY }
    };
  });
}

function runAction(action, payload) {
  payload = payload || {};
  switch (action) {
    case 'save':
      return withUserLock_(function () { return saveRecord_(payload); });
    case 'search':
      return searchRecords_(String(payload.date || ''));
    case 'getPhoto':
      return getPhoto_(String(payload.fileId || ''));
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

  const maxImageSide = Number(requiredProperty_(properties, 'MAX_IMAGE_SIDE'));
  if (!Number.isInteger(maxImageSide) || maxImageSide < 1 || maxImageSide > 4096) {
    throw new Error('スクリプトプロパティMAX_IMAGE_SIDEは1〜4096の整数にしてください');
  }
  const jpegQuality = Number(requiredProperty_(properties, 'JPEG_QUALITY'));
  if (!Number.isFinite(jpegQuality) || jpegQuality <= 0 || jpegQuality > 1) {
    throw new Error('スクリプトプロパティJPEG_QUALITYは0より大きく1以下にしてください');
  }

  return {
    PAGES_ORIGIN: pagesOrigin,
    FOLDER_NAME: requiredProperty_(properties, 'FOLDER_NAME'),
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

function ensureDatabase_() {
  const config = getScriptConfig_();
  const folderIterator = DriveApp.getFoldersByName(config.FOLDER_NAME);
  const folder = folderIterator.hasNext()
    ? folderIterator.next()
    : DriveApp.createFolder(config.FOLDER_NAME);

  let spreadsheet = null;
  const files = folder.getFilesByName(config.SPREADSHEET_NAME);
  while (files.hasNext()) {
    const file = files.next();
    if (file.getMimeType() === MimeType.GOOGLE_SHEETS) {
      spreadsheet = SpreadsheetApp.openById(file.getId());
      break;
    }
  }

  if (!spreadsheet) {
    spreadsheet = SpreadsheetApp.create(config.SPREADSHEET_NAME);
    DriveApp.getFileById(spreadsheet.getId()).moveTo(folder);
  }

  const records = getOrCreateSheet_(spreadsheet, 'records');
  const photos = getOrCreateSheet_(spreadsheet, 'photos');
  ensureHeader_(records, ['ID', '日付', '登録日時']);
  ensureHeader_(photos, ['ID', 'ファイルID', 'ファイル名', 'URL']);
  return { folder: folder, spreadsheet: spreadsheet, records: records, photos: photos };
}

function getOrCreateSheet_(spreadsheet, name) {
  let sheet = spreadsheet.getSheetByName(name);
  if (sheet) return sheet;

  const sheets = spreadsheet.getSheets();
  if (name === 'records' && sheets.length === 1 &&
      sheets[0].getName() === 'Sheet1' && sheets[0].getLastRow() === 0) {
    sheets[0].setName(name);
    return sheets[0];
  }
  return spreadsheet.insertSheet(name);
}

function ensureHeader_(sheet, expected) {
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, expected.length).setValues([expected]);
    return;
  }
  const actual = sheet.getRange(1, 1, 1, expected.length).getValues()[0];
  if (expected.some(function (value, index) { return actual[index] !== value; })) {
    throw new Error('スプレッドシートの列見出しが想定と異なります：' + sheet.getName());
  }
}

function fileHasParent_(file, folderId) {
  const parents = file.getParents();
  while (parents.hasNext()) {
    if (parents.next().getId() === folderId) return true;
  }
  return false;
}

function saveRecord_(payload) {
  const date = String(payload.date || '');
  if (!isValidDate_(date)) throw new Error('有効な登録日を指定してください');
  if (!Array.isArray(payload.photos) || payload.photos.length === 0) {
    throw new Error('写真を1枚以上追加してください');
  }

  const db = ensureDatabase_();
  const id = 'YKT-' + date.replace(/-/g, '') + '-' + Utilities.getUuid();
  const files = [];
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
      const file = db.folder.createFile(blob);
      files.push(file);
      return [id, file.getId(), name, file.getUrl()];
    });

    photoStartRow = db.photos.getLastRow() + 1;
    db.photos.getRange(photoStartRow, 1, photoRows.length, 4).setValues(photoRows);
    photoRowsWritten = true;

    recordRow = db.records.getLastRow() + 1;
    db.records.getRange(recordRow, 1, 1, 3)
      .setValues([[id, date, new Date().toISOString()]]);
    recordWritten = true;

    return { id: id, date: date, photoCount: photoRows.length };
  } catch (error) {
    const cleanupErrors = [];
    let mayRemovePhotos = true;

    if (recordWritten) {
      try {
        db.records.getRange(recordRow, 1, 1, 3).clearContent();
      } catch (cleanupError) {
        mayRemovePhotos = false;
        cleanupErrors.push('記録行の後片付けに失敗しました：' + cleanupError.message);
      }
    }
    if (photoRowsWritten && mayRemovePhotos) {
      try {
        db.photos.getRange(photoStartRow, 1, files.length, 4).clearContent();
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

function searchRecords_(date) {
  if (date && !isValidDate_(date)) throw new Error('検索日が正しくありません');
  const db = ensureDatabase_();
  const records = readRows_(db.records, 3);
  const photoRows = readRows_(db.photos, 4);
  const photosById = {};

  photoRows.forEach(function (row) {
    const id = String(row[0] || '');
    if (!id) return;
    if (!photosById[id]) photosById[id] = [];
    photosById[id].push(String(row[1] || ''));
  });

  return records.map(function (row) {
    return {
      id: String(row[0] || ''),
      date: dateValue_(row[1]),
      created: dateValue_(row[2]),
      photoIds: photosById[String(row[0] || '')] || []
    };
  }).filter(function (record) {
    return record.id && (!date || record.date === date);
  }).sort(function (a, b) {
    return a.date === b.date
      ? (a.created < b.created ? 1 : -1)
      : (a.date < b.date ? 1 : -1);
  });
}

function getPhoto_(fileId) {
  if (!fileId) throw new Error('写真IDが指定されていません');
  const db = ensureDatabase_();
  const photoRows = readRows_(db.photos, 4);
  const isRegistered = photoRows.some(function (row) {
    return String(row[1] || '') === fileId;
  });
  if (!isRegistered) throw new Error('このアプリに登録されていない写真です');

  const file = DriveApp.getFileById(fileId);
  if (!fileHasParent_(file, db.folder.getId())) {
    throw new Error('写真が保存先フォルダにありません');
  }
  const blob = file.getBlob();
  return {
    mimeType: blob.getContentType() || 'image/jpeg',
    base64: Utilities.base64Encode(blob.getBytes())
  };
}

function readRows_(sheet, columnCount) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  return sheet.getRange(2, 1, lastRow - 1, columnCount).getValues();
}

function dateValue_(value) {
  if (value instanceof Date) {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), 'yyyy-MM-dd');
  }
  return String(value || '');
}

function isValidDate_(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
