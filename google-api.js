/**
 * 電子お薬手帳：Google Drive / Google Sheets を直接呼ぶ処理（GASは使わない）
 *
 * - 権限は drive.file（このアプリが作ったファイル・フォルダだけ）
 * - 保存先：「お薬手帳」フォルダ > 「写真」フォルダ、スプレッドシート（records / photos シート）
 * - 列の位置は固定せず、1行目の見出し名で判断する
 * - DOMには触れない（ブラウザーでもNode.jsのテストでも同じコードが動く）
 */
(function (root) {
  'use strict';

  const DRIVE = 'https://www.googleapis.com/drive/v3/files';
  const ABOUT = 'https://www.googleapis.com/drive/v3/about';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
  const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
  const FOLDER_MIME = 'application/vnd.google-apps.folder';
  const SHEET_MIME = 'application/vnd.google-apps.spreadsheet';
  const APP_KEY = 'kusuritechou'; // appProperties（このアプリだけが見えるラベル）のキー

  const RECORDS = 'records';
  const PHOTOS = 'photos';
  const RECORD_COLUMNS = { id: 'ID', date: '処方日', created: '登録日時', memo: 'メモ', updated: '更新日時', deleted: '削除日時' };
  const PHOTO_COLUMNS = { id: 'ID', fileId: 'ファイルID', name: 'ファイル名', url: 'URL', thumbId: 'サムネイルID' };

  const DEFAULTS = {
    folderName: 'お薬手帳',
    photoFolderName: '写真',
    spreadsheetName: 'お薬手帳DB',
    maxMemoLength: 500
  };

  /** アクセストークンが無い・期限切れ・Google側で無効になった */
  class SessionExpiredError extends Error {
    constructor() {
      super('SESSION_EXPIRED');
      this.name = 'SessionExpiredError';
    }
  }

  class ApiError extends Error {
    constructor(status, message) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
    }
  }

  /* ---------- 共通の小さな関数 ---------- */

  const pad = function (n, width) { return String(n).padStart(width || 2, '0'); };

  function formatDate(date) {
    return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
  }
  function formatDateTime(date) {
    return formatDate(date) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds());
  }
  function formatStamp(date) {
    return date.getFullYear() + pad(date.getMonth() + 1) + pad(date.getDate()) +
      pad(date.getHours()) + pad(date.getMinutes()) + pad(date.getSeconds());
  }

  function isValidDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
  function isValidMonth(value) {
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
  }

  /** シートの値を文字列にする。手入力された 2026/12/1 などの日付も yyyy-MM-dd にそろえる */
  function cellText(value) { return value == null ? '' : String(value); }
  function normalizeDate(value) {
    const text = cellText(value).trim();
    const match = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/.exec(text);
    return match ? match[1] + '-' + pad(match[2]) + '-' + pad(match[3]) : text;
  }

  function columnLetter(n) {
    let letter = '';
    while (n > 0) {
      const rest = (n - 1) % 26;
      letter = String.fromCharCode(65 + rest) + letter;
      n = Math.floor((n - 1) / 26);
    }
    return letter;
  }

  function maxColumn(cols) {
    return Math.max.apply(null, Object.keys(cols).map(function (key) { return cols[key]; }));
  }

  /** {キー: 値} を、列マップの位置に並べた1行分の配列にする（未使用の列は空文字） */
  function buildRow(cols, values) {
    const row = [];
    for (let i = 0; i < maxColumn(cols); i++) row.push('');
    Object.keys(values).forEach(function (key) { row[cols[key] - 1] = values[key]; });
    return row;
  }

  function query(params) {
    return new URLSearchParams(params).toString();
  }

  /* ---------- 本体 ---------- */

  /**
   * @param {object} deps
   *   fetch    : fetch互換の関数
   *   getToken : アクセストークンを返す関数（無い・期限切れなら SessionExpiredError を投げる）
   *   now      : 現在時刻（Date）を返す関数
   *   uuid     : ランダム文字列を返す関数
   *   config   : DEFAULTS の上書き
   */
  function createBackend(deps) {
    const config = Object.assign({}, DEFAULTS, deps.config || {});
    let databasePromise = null;

    async function errorMessage(response) {
      try {
        const data = await response.json();
        if (data && data.error && data.error.message) return data.error.message;
      } catch (e) { /* 本文なし */ }
      return response.statusText || 'エラー';
    }

    async function request(method, url, options) {
      options = options || {};
      const headers = Object.assign({ Authorization: 'Bearer ' + deps.getToken() }, options.headers);
      let body = options.body;
      if (options.json !== undefined) {
        body = JSON.stringify(options.json);
        headers['Content-Type'] = 'application/json; charset=UTF-8';
      }
      const controller = new AbortController();
      const timer = setTimeout(function () { controller.abort(); }, options.timeoutMs || 60000);
      let response;
      try {
        response = await deps.fetch(url, { method: method, headers: headers, body: body, signal: controller.signal });
      } catch (error) {
        throw new Error(error && error.name === 'AbortError'
          ? 'Googleから応答がありません。時間をおいて再試行してください'
          : 'Googleに接続できませんでした。通信状況を確認してください');
      } finally {
        clearTimeout(timer);
      }
      if (response.status === 401) throw new SessionExpiredError();
      if (!response.ok) {
        throw new ApiError(response.status, 'Google APIのエラー（' + response.status + '）：' + await errorMessage(response));
      }
      if (options.as === 'blob') return response.blob();
      if (response.status === 204) return null;
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    }

    /** 接続中のGoogleアカウント（表示用）。drive.fileの範囲で取得できる */
    async function getAccount() {
      const data = await request('GET', ABOUT + '?' + query({ fields: 'user(displayName,emailAddress)' }));
      const user = (data && data.user) || {};
      return { name: user.displayName || '', email: user.emailAddress || '' };
    }

    /* ----- Drive：フォルダ・スプレッドシートの準備 ----- */

    async function findAppFile(kind, mimeType) {
      const q = "appProperties has { key='" + APP_KEY + "' and value='" + kind + "' }" +
        " and mimeType='" + mimeType + "' and trashed=false";
      const data = await request('GET', DRIVE + '?' + query({
        q: q, fields: 'files(id)', orderBy: 'createdTime', pageSize: '10', spaces: 'drive'
      }));
      return data && data.files && data.files.length ? data.files[0].id : null;
    }

    async function createAppFile(kind, name, mimeType, parentId) {
      const metadata = { name: name, mimeType: mimeType, appProperties: {} };
      metadata.appProperties[APP_KEY] = kind;
      if (parentId) metadata.parents = [parentId];
      const created = await request('POST', DRIVE + '?' + query({ fields: 'id' }), { json: metadata });
      return created.id;
    }

    async function findOrCreate(kind, name, mimeType, parentId) {
      const found = await findAppFile(kind, mimeType);
      if (found) return { id: found, created: false };
      return { id: await createAppFile(kind, name, mimeType, parentId), created: true };
    }

    async function listSheets(spreadsheetId) {
      const data = await request('GET', SHEETS + '/' + spreadsheetId + '?' + query({
        fields: 'sheets.properties(sheetId,title)'
      }));
      const ids = {};
      ((data && data.sheets) || []).forEach(function (sheet) { ids[sheet.properties.title] = sheet.properties.sheetId; });
      return ids;
    }

    /** records / photos シートを（なければ）用意する。新しいスプレッドシートの最初のシートは records にする */
    async function ensureSheets(spreadsheetId, isNew) {
      let ids = await listSheets(spreadsheetId);
      const requests = [];
      const titles = Object.keys(ids);
      if (isNew && titles.length === 1 && !(RECORDS in ids)) {
        requests.push({ updateSheetProperties: { properties: { sheetId: ids[titles[0]], title: RECORDS }, fields: 'title' } });
        ids = {};
        ids[RECORDS] = 0; // 以下で存在確認するための仮の値（直後に取得し直す）
      }
      [RECORDS, PHOTOS].forEach(function (title) {
        if (!(title in ids)) requests.push({ addSheet: { properties: { title: title } } });
      });
      if (!requests.length) return ids;
      await request('POST', SHEETS + '/' + spreadsheetId + ':batchUpdate', { json: { requests: requests } });
      return listSheets(spreadsheetId);
    }

    /** フォルダ・写真フォルダ・スプレッドシートを（なければ）作る。接続のたびに1回だけ実行する */
    function ensureDatabase() {
      if (!databasePromise) {
        databasePromise = loadDatabase().catch(function (error) {
          databasePromise = null; // 失敗したら次回やり直せるようにする
          throw error;
        });
      }
      return databasePromise;
    }

    async function loadDatabase() {
      const rootFolder = await findOrCreate('root', config.folderName, FOLDER_MIME, null);
      const photoFolder = await findOrCreate('photos', config.photoFolderName, FOLDER_MIME, rootFolder.id);
      const spreadsheet = await findOrCreate('db', config.spreadsheetName, SHEET_MIME, rootFolder.id);
      const sheetIds = await ensureSheets(spreadsheet.id, spreadsheet.created);
      // 見出しも先に整える（見出しが想定と異なるシートはここでエラーにする）
      await Promise.all([
        readTable(spreadsheet.id, RECORDS, RECORD_COLUMNS, true),
        readTable(spreadsheet.id, PHOTOS, PHOTO_COLUMNS, true)
      ]);
      return {
        rootFolderId: rootFolder.id,
        photoFolderId: photoFolder.id,
        spreadsheetId: spreadsheet.id,
        sheetIds: sheetIds
      };
    }

    /* ----- Sheets：見出し名で列を判断して読み書き ----- */

    /**
     * シートを読み、{cols: {キー: 列番号}, rows: 2行目以降} を返す。
     * - 空のシートは見出し行を作る
     * - 足りない見出しは右端に追加する（既存の列・データは動かさない）
     * - 必要な見出しが1つもない、または同名の見出しが複数ある場合はエラー
     * headerOnly=true なら1行目だけ読む
     */
    async function readTable(spreadsheetId, title, columns, headerOnly) {
      const range = headerOnly ? title + '!1:1' : title;
      const data = await request('GET', SHEETS + '/' + spreadsheetId + '/values/' + encodeURIComponent(range));
      const values = (data && data.values) || [];
      const keys = Object.keys(columns);
      const names = keys.map(function (key) { return columns[key]; });
      const header = (values[0] || []).map(function (value) { return cellText(value).trim(); });
      const writes = [];

      if (!header.length) {
        names.forEach(function (name, index) { header.push(name); writes.push({ col: index + 1, value: name }); });
      } else {
        const found = names.filter(function (name) { return header.indexOf(name) >= 0; });
        if (!found.length) {
          throw new Error('スプレッドシートの列見出しが想定と異なります：' + title);
        }
        found.forEach(function (name) {
          if (header.indexOf(name) !== header.lastIndexOf(name)) {
            throw new Error('列見出し「' + name + '」が重複しています：' + title);
          }
        });
        names.forEach(function (name) {
          if (header.indexOf(name) < 0) {
            header.push(name);
            writes.push({ col: header.length, value: name });
          }
        });
      }

      if (writes.length) {
        await request('POST', SHEETS + '/' + spreadsheetId + '/values:batchUpdate', {
          json: {
            valueInputOption: 'RAW',
            data: writes.map(function (write) {
              return { range: title + '!' + columnLetter(write.col) + '1', values: [[write.value]] };
            })
          }
        });
      }

      const cols = {};
      keys.forEach(function (key, index) { cols[key] = header.indexOf(names[index]) + 1; });
      return { cols: cols, rows: values.slice(1) };
    }

    /** 末尾に行を追加し、書き込まれた範囲（例：photos!A5:D6）を返す */
    async function appendRows(spreadsheetId, title, rows) {
      const result = await request('POST', SHEETS + '/' + spreadsheetId + '/values/' +
        encodeURIComponent(title + '!A1') + ':append?' + query({ valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' }),
      { json: { values: rows } });
      const range = result && result.updates && result.updates.updatedRange;
      if (!range) throw new Error('書き込み先の行を確認できませんでした');
      return range;
    }

    /** 複数のセルを1回のリクエストでまとめて書き換える（文字のまま保存）。cells: [{range, values}] */
    function writeCells(spreadsheetId, cells) {
      return request('POST', SHEETS + '/' + spreadsheetId + '/values:batchUpdate', {
        json: { valueInputOption: 'RAW', data: cells }
      });
    }

    function clearRange(spreadsheetId, range) {
      return request('POST', SHEETS + '/' + spreadsheetId + '/values/' + encodeURIComponent(range) + ':clear', { json: {} });
    }

    /**
     * 行をまとめて削除する（1回のリクエストなので、すべて削除されるか、何も削除されないかのどちらか）。
     * rows: [{title, row}]（rowは1始まりの行番号）。行番号がずれないよう、下の行から削除する
     */
    function deleteRows(db, rows) {
      const requests = rows.slice().sort(function (a, b) { return b.row - a.row; }).map(function (item) {
        return {
          deleteDimension: {
            range: { sheetId: db.sheetIds[item.title], dimension: 'ROWS', startIndex: item.row - 1, endIndex: item.row }
          }
        };
      });
      return request('POST', SHEETS + '/' + db.spreadsheetId + ':batchUpdate', { json: { requests: requests } });
    }

    /* ----- 保存 ----- */

    function uploadPhoto(blob, name, parentId) {
      const boundary = 'kusuri' + deps.uuid().replace(/[^A-Za-z0-9]/g, '');
      const metadata = JSON.stringify({ name: name, parents: [parentId], mimeType: 'image/jpeg' });
      const body = new Blob([
        '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',
        metadata,
        '\r\n--' + boundary + '\r\nContent-Type: image/jpeg\r\n\r\n',
        blob,
        '\r\n--' + boundary + '--'
      ]);
      return request('POST', UPLOAD + '?' + query({ uploadType: 'multipart', fields: 'id,name,webViewLink' }), {
        headers: { 'Content-Type': 'multipart/related; boundary=' + boundary },
        body: body,
        timeoutMs: 120000
      });
    }

    /**
     * 写真1枚をアップロードする。item は Blob、または { blob, thumb（一覧用の小さい画像・省略可） }。
     * uploaded には、アップロードしたDriveのファイルを順に入れる（失敗したときの後片付け用）。
     * サムネイルは表示を速くするためのもので、アップロードに失敗しても写真本体の保存は続ける
     */
    async function uploadPhotoItem(item, baseName, parentId, uploaded) {
      const blob = item && item.blob ? item.blob : item;
      const thumb = item && item.blob ? item.thumb : null;
      const file = await uploadPhoto(blob, baseName + '.jpg', parentId);
      uploaded.push({ id: file.id });
      let thumbId = '';
      if (thumb) {
        try {
          const thumbFile = await uploadPhoto(thumb, baseName + '_thumb.jpg', parentId);
          uploaded.push({ id: thumbFile.id });
          thumbId = thumbFile.id;
        } catch (error) {
          if (error instanceof SessionExpiredError) throw error;
        }
      }
      return { id: file.id, name: baseName + '.jpg', url: file.webViewLink || '', thumbId: thumbId };
    }

    /** メモの前後の空白を除き、文字数の上限を確認する（未指定は空） */
    function normalizeMemo(value) {
      const memo = String(value == null ? '' : value).trim();
      if (memo.length > config.maxMemoLength) throw new Error('メモは' + config.maxMemoLength + '文字以内にしてください');
      return memo;
    }

    async function save(payload) {
      const date = String(payload.date || '');
      if (!isValidDate(date)) throw new Error('有効な処方日を指定してください');
      if (!Array.isArray(payload.photos) || !payload.photos.length) throw new Error('写真を1枚以上追加してください');
      const memo = normalizeMemo(payload.memo);

      const db = await ensureDatabase();
      const tables = await Promise.all([
        readTable(db.spreadsheetId, RECORDS, RECORD_COLUMNS, true),
        readTable(db.spreadsheetId, PHOTOS, PHOTO_COLUMNS, true)
      ]);
      const recordCols = tables[0].cols, photoCols = tables[1].cols;

      // ID：YKT-＋登録日時（yyyyMMddHHmmss）＋ランダム英数字。登録日時の列も同じ時刻にする
      const registeredAt = deps.now();
      const registeredText = formatDateTime(registeredAt);
      const id = 'YKT-' + formatStamp(registeredAt) + '-' + deps.uuid();
      const uploaded = [], photos = [];
      let photoRange = null, recordRange = null;

      try {
        for (let index = 0; index < payload.photos.length; index++) {
          photos.push(await uploadPhotoItem(payload.photos[index], id + '_' + (index + 1), db.photoFolderId, uploaded));
        }
        photoRange = await appendRows(db.spreadsheetId, PHOTOS, photos.map(function (photo) {
          return buildRow(photoCols, { id: id, fileId: photo.id, name: photo.name, url: photo.url, thumbId: photo.thumbId });
        }));
        recordRange = await appendRows(db.spreadsheetId, RECORDS, [buildRow(recordCols, {
          id: id, date: date, created: registeredText, memo: memo,
          updated: registeredText // 登録時は登録日時と同じ
        })]);
        return { id: id, date: date, photoCount: photos.length };
      } catch (error) {
        if (error instanceof SessionExpiredError) {
          // 後片付けもできないため、そのまま通知する（途中まで保存された分は次回の保存に影響しない）
          throw error;
        }
        throw new Error('保存に失敗しました：' + error.message + await rollback(db, uploaded, photoRange, recordRange));
      }
    }

    /** 保存の途中で失敗したとき、書いた行を消し、アップロード済みの写真をごみ箱へ。失敗した後片付けの説明を返す */
    async function rollback(db, files, photoRange, recordRange) {
      const notes = [];
      let sheetClean = true;
      if (recordRange) {
        try { await clearRange(db.spreadsheetId, recordRange); }
        catch (e) { sheetClean = false; notes.push('記録行の後片付けに失敗しました：' + e.message); }
      }
      if (photoRange && sheetClean) {
        try { await clearRange(db.spreadsheetId, photoRange); }
        catch (e) { sheetClean = false; notes.push('写真情報の後片付けに失敗しました：' + e.message); }
      }
      if (!photoRange || sheetClean) {
        for (const file of files) {
          try { await trash(file.id); }
          catch (e) { notes.push('Drive上の写真を削除できませんでした（' + file.id + '）：' + e.message); }
        }
      } else if (files.length) {
        notes.push('シートとの不整合を避けるため、Drive上の写真は残しています');
      }
      return notes.length ? ' 後片付けの詳細：' + notes.join(' / ') : '';
    }

    function trash(fileId) {
      return request('PATCH', DRIVE + '/' + encodeURIComponent(fileId) + '?' + query({ fields: 'id' }), { json: { trashed: true } });
    }

    /* ----- 検索（処方日の開始月〜終了月・メモ） ----- */

    /** 全角・半角や大文字・小文字の違いを無視して比べられるようにする */
    function foldText(value) { return cellText(value).normalize('NFKC').toLowerCase(); }

    /**
     * 条件で記録を探す。条件はすべて省略できる（省略した条件は使わない。全部省略すると全件）。
     * - startMonth / endMonth：処方日の範囲（'yyyy-MM'。片方だけでもよい）
     * - keyword：メモに含まれる言葉。空白で区切って複数指定すると、すべてを含む記録だけ（全角・半角、大文字・小文字は区別しない）
     * - options.deleted：true なら「削除済み」の記録だけ、省略なら削除済みを除く
     * 返り値: 記録の配列（処方日が新しい順）。各記録は { id, date, created, memo, deleted（削除日時・無ければ空）,
     *         photoIds（写真のファイルID）, thumbIds（一覧用サムネイルのID。無い写真は空文字で、photoIdsと同じ順） }
     */
    async function search(startMonth, endMonth, keyword, options) {
      startMonth = startMonth || ''; endMonth = endMonth || '';
      const onlyDeleted = !!(options && options.deleted);
      if ((startMonth && !isValidMonth(startMonth)) || (endMonth && !isValidMonth(endMonth))) {
        throw new Error('開始月と終了月は、年月で指定してください');
      }
      if (startMonth && endMonth && startMonth > endMonth) throw new Error('開始月は終了月以前にしてください');
      const words = foldText(keyword).split(/\s+/).filter(Boolean);
      // 日付は yyyy-MM-dd 形式の文字列比較で範囲判定できる
      const from = startMonth ? startMonth + '-01' : '';
      const to = endMonth ? endMonth + '-31' : '\uffff';

      const db = await ensureDatabase();
      const tables = await Promise.all([
        readTable(db.spreadsheetId, RECORDS, RECORD_COLUMNS, false),
        readTable(db.spreadsheetId, PHOTOS, PHOTO_COLUMNS, false)
      ]);
      const rc = tables[0].cols, pc = tables[1].cols;

      const records = tables[0].rows.map(function (row) {
        return {
          id: cellText(row[rc.id - 1]),
          date: normalizeDate(row[rc.date - 1]),
          created: cellText(row[rc.created - 1]),
          memo: cellText(row[rc.memo - 1]),
          deleted: cellText(row[rc.deleted - 1]).trim()
        };
      }).filter(function (record) {
        if (!record.id || !record.deleted === onlyDeleted) return false;
        if (record.date < from || record.date > to) return false;
        if (!record.date && (startMonth || endMonth)) return false; // 年月で絞るときは、処方日が空の記録は除く
        const memo = foldText(record.memo);
        return words.every(function (word) { return memo.indexOf(word) >= 0; });
      }).sort(function (a, b) {
        return a.date === b.date ? (a.created < b.created ? 1 : -1) : (a.date < b.date ? 1 : -1);
      });
      if (!records.length) return [];

      const photosById = {};
      tables[1].rows.forEach(function (row) {
        const id = cellText(row[pc.id - 1]);
        if (!id) return;
        (photosById[id] = photosById[id] || []).push({ fileId: cellText(row[pc.fileId - 1]), thumbId: cellText(row[pc.thumbId - 1]) });
      });
      records.forEach(function (record) {
        const photos = photosById[record.id] || [];
        record.photoIds = photos.map(function (photo) { return photo.fileId; });
        record.thumbIds = photos.map(function (photo) { return photo.thumbId; });
      });
      return records;
    }

    /* ----- 写真の取得・削除 ----- */

    /** 写真（JPEG）を取得する。drive.file の権限なので、このアプリが保存した写真だけ取得できる */
    async function getPhoto(fileId) {
      if (!fileId) throw new Error('写真IDが指定されていません');
      return request('GET', DRIVE + '/' + encodeURIComponent(fileId) + '?' + query({ alt: 'media' }), { as: 'blob', timeoutMs: 90000 });
    }

    /**
     * 記録1件と、その写真の行を読む（削除・編集で共通）。
     * 返り値: { rc, pc（列番号）, row（記録の行の値）, rowNumber（記録の行番号・1始まり）, photos: [{fileId, thumbId, row}]（シートの並び順） }
     */
    async function loadRecord(db, recordId) {
      const tables = await Promise.all([
        readTable(db.spreadsheetId, RECORDS, RECORD_COLUMNS, false),
        readTable(db.spreadsheetId, PHOTOS, PHOTO_COLUMNS, false)
      ]);
      const rc = tables[0].cols, pc = tables[1].cols;
      const index = tables[0].rows.findIndex(function (row) { return cellText(row[rc.id - 1]) === recordId; });
      if (index < 0) throw new Error('このアプリに登録されていない記録です');
      const photos = [];
      tables[1].rows.forEach(function (row, i) {
        if (cellText(row[pc.id - 1]) === recordId) photos.push({ fileId: cellText(row[pc.fileId - 1]), thumbId: cellText(row[pc.thumbId - 1]), row: i + 2 });
      });
      return { rc: rc, pc: pc, row: tables[0].rows[index], rowNumber: index + 2, photos: photos };
    }

    /** ファイルをごみ箱へ移す。すでに無い（404）場合は成功とみなす */
    async function trashIfExists(fileId) {
      if (!fileId) return;
      try {
        await trash(fileId);
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      }
    }

    function recordCell(rowNumber, column) { return RECORDS + '!' + columnLetter(column) + rowNumber; }

    /** 記録の「削除日時」を付ける／消す（行も写真もそのまま。更新日時も書き換える） */
    async function setDeleted(recordId, deleted) {
      if (!recordId) throw new Error('記録IDが指定されていません');
      const db = await ensureDatabase();
      const record = await loadRecord(db, recordId);
      const rc = record.rc, now = formatDateTime(deps.now());
      await writeCells(db.spreadsheetId, [
        { range: recordCell(record.rowNumber, rc.deleted), values: [[deleted ? now : '']] },
        { range: recordCell(record.rowNumber, rc.updated), values: [[now]] }
      ]);
      return { recordId: recordId, deleted: deleted ? now : '' };
    }

    /** 記録を「削除済み」にする。シートの行と写真は消さないので、あとで元に戻せる */
    function deleteRecord(recordId) { return setDeleted(recordId, true); }

    /** 削除済みの記録を元に戻す */
    function restoreRecord(recordId) { return setDeleted(recordId, false); }

    /**
     * 記録を完全に削除する（元に戻せない）。写真とサムネイルはDriveのごみ箱へ移動し、photosの行とrecordsの行を削除する。
     * ごみ箱への移動が1枚でも失敗したら、シートは変えない（再実行できる）。
     */
    async function purgeRecord(recordId) {
      if (!recordId) throw new Error('記録IDが指定されていません');
      const db = await ensureDatabase();
      const record = await loadRecord(db, recordId);
      const photoRows = record.photos;

      for (const photo of photoRows) {
        await trashIfExists(photo.fileId);
        await trashIfExists(photo.thumbId);
      }
      await deleteRows(db, photoRows.map(function (photo) {
        return { title: PHOTOS, row: photo.row };
      }).concat([{ title: RECORDS, row: record.rowNumber }]));
      return { recordId: recordId, photoCount: photoRows.length };
    }

    /**
     * 登録済みの記録を編集する（処方日・メモの書き換え、写真の追加・削除をまとめて1回で行う）。
     * payload: { date（省略すると処方日は変更しない）, memo（省略するとメモは変更しない・空文字で消す）,
     *           addPhotos: [Blob または {blob, thumb}], removePhotoIds: [ファイルID] }
     * 登録日時・IDは変わらない。写真が0枚になる削除は拒否する（記録ごと消すときは deleteRecord）。削除済みの記録は編集できない。
     * 途中で失敗したときは、書いた行を戻し、アップロードした写真はごみ箱へ移す。
     * 削除した写真のごみ箱移動だけは、記録の更新後に行い、失敗しても記録は更新済みとして trashFailed で知らせる。
     */
    async function updateRecord(recordId, payload) {
      if (!recordId) throw new Error('記録IDが指定されていません');
      payload = payload || {};
      const addPhotos = payload.addPhotos || [];
      const removeIds = Array.from(new Set(payload.removePhotoIds || []));
      const memoChanged = payload.memo !== undefined;
      const memo = normalizeMemo(payload.memo);
      if (payload.date !== undefined && !isValidDate(String(payload.date))) throw new Error('有効な処方日を指定してください');

      const db = await ensureDatabase();
      const record = await loadRecord(db, recordId);
      const rc = record.rc, pc = record.pc, own = record.photos;
      const oldMemo = cellText(record.row[rc.memo - 1]);
      const oldDate = normalizeDate(record.row[rc.date - 1]);
      const oldUpdated = cellText(record.row[rc.updated - 1]);
      if (cellText(record.row[rc.deleted - 1]).trim()) throw new Error('削除済みの記録は編集できません。元に戻してから編集してください');

      const removed = removeIds.map(function (fileId) {
        const found = own.filter(function (photo) { return photo.fileId === fileId; })[0];
        if (!found) throw new Error('この記録に登録されていない写真です');
        return found;
      });
      const kept = own.filter(function (photo) { return removeIds.indexOf(photo.fileId) < 0; });
      if (removed.length && !kept.length && !addPhotos.length) {
        throw new Error('写真は1枚以上必要です。記録ごと消すときは「削除」を使ってください');
      }

      const uploaded = [], added = [];
      let photoRange = null, cellsWritten = false;
      const cell = function (column) { return recordCell(record.rowNumber, column); };
      const now = deps.now();
      const date = payload.date === undefined ? oldDate : String(payload.date);
      // 書き換えるセル（元の値も持っておき、失敗したら戻す）。処方日・メモは変わったときだけ
      const edits = [];
      if (date !== oldDate) edits.push({ column: rc.date, value: date, old: cellText(record.row[rc.date - 1]) });
      if (memoChanged && memo !== oldMemo) edits.push({ column: rc.memo, value: memo, old: oldMemo });
      const changed = edits.length > 0 || addPhotos.length > 0 || removed.length > 0;
      if (changed) edits.push({ column: rc.updated, value: formatDateTime(now), old: oldUpdated }); // 変更が無ければ更新日時も変えない
      try {
        const stamp = formatStamp(now);
        for (let index = 0; index < addPhotos.length; index++) {
          added.push(await uploadPhotoItem(addPhotos[index], recordId + '_add' + stamp + '_' + (index + 1), db.photoFolderId, uploaded));
        }
        if (added.length) {
          photoRange = await appendRows(db.spreadsheetId, PHOTOS, added.map(function (photo) {
            return buildRow(pc, { id: recordId, fileId: photo.id, name: photo.name, url: photo.url, thumbId: photo.thumbId });
          }));
        }
        if (changed) { // 処方日・メモ・更新日時は1回の書き込みでまとめて更新する
          await writeCells(db.spreadsheetId, edits.map(function (edit) { return { range: cell(edit.column), values: [[edit.value]] }; }));
          cellsWritten = true;
        }
        if (removed.length) {
          await deleteRows(db, removed.map(function (photo) { return { title: PHOTOS, row: photo.row }; }));
        }
      } catch (error) {
        if (error instanceof SessionExpiredError) throw error;
        let notes = '';
        if (cellsWritten) {
          try {
            await writeCells(db.spreadsheetId, edits.map(function (edit) { return { range: cell(edit.column), values: [[edit.old]] }; }));
          } catch (e) { notes += ' 処方日・メモ・更新日時を元に戻せませんでした：' + e.message; }
        }
        throw new Error('保存に失敗しました：' + error.message + (await rollback(db, uploaded, photoRange, null)) + notes);
      }

      let trashFailed = 0;
      for (const photo of removed) {
        try {
          await trashIfExists(photo.fileId);
          await trashIfExists(photo.thumbId);
        } catch (error) {
          trashFailed++; // 記録の更新は済んでいるので、失敗は数えて知らせる
        }
      }
      return {
        recordId: recordId,
        date: date,
        memo: memoChanged ? memo : oldMemo,
        photoIds: kept.concat(added.map(function (photo) { return { fileId: photo.id, thumbId: photo.thumbId }; })).map(function (photo) { return photo.fileId; }),
        thumbIds: kept.concat(added.map(function (photo) { return { fileId: photo.id, thumbId: photo.thumbId }; })).map(function (photo) { return photo.thumbId; }),
        trashFailed: trashFailed
      };
    }

    return {
      ensureDatabase: ensureDatabase, getAccount: getAccount, save: save, search: search,
      getPhoto: getPhoto, deleteRecord: deleteRecord, restoreRecord: restoreRecord, purgeRecord: purgeRecord,
      updateRecord: updateRecord
    };
  }

  const api = {
    createBackend: createBackend,
    SessionExpiredError: SessionExpiredError
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KusuriApi = api;
})(typeof self !== 'undefined' ? self : this);
