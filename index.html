<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>電子お薬手帳</title>
<link rel="icon" type="image/png" sizes="32x32" href="images/favicon-32.png">
<link rel="icon" type="image/png" sizes="192x192" href="images/icon-192.png">
<link rel="apple-touch-icon" href="images/apple-touch-icon.png">
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#0f62e0">
<link rel="stylesheet" href="style.css">
</head>
<body>
<header><span>💊 電子お薬手帳</span><button id="logoutBtn" type="button" onclick="logout()">ログアウト</button></header>
<nav id="nav">
  <button id="tab-reg" type="button" class="active" onclick="show('reg')">登録</button>
  <button id="tab-ref" type="button" onclick="show('ref')">参照</button>
</nav>

<main>
  <!-- 最初の画面（接続） -->
  <section id="login" class="active">
    <p>Googleアカウントでログインすると、<br>あなたのGoogleドライブとスプレッドシートに<br>お薬手帳のデータを保存します。</p>
    <button class="btn full" id="connectBtn" type="button" onclick="connectGoogle()">Googleアカウントで接続</button>
    <div class="msg" id="loginMsg"></div>
  </section>

  <!-- 登録画面 -->
  <section id="reg">
    <label for="rxDate">処方日</label>
    <input type="date" id="rxDate">

    <label>お薬手帳の写真</label>
    <div class="row">
      <button class="btn" type="button" onclick="$('cam').click()">📷 撮影する</button>
      <button class="btn sub" type="button" onclick="$('lib').click()">🖼 写真を選ぶ</button>
    </div>
    <input type="file" id="cam" accept="image/*" capture="environment" hidden>
    <input type="file" id="lib" accept="image/*" multiple hidden>
    <div class="thumbs" id="thumbs"></div>

    <label for="memo">メモ（任意）</label>
    <textarea id="memo" maxlength="500" rows="3" placeholder="例：病院名、症状、薬の注意点など"></textarea>
    <div class="memo-foot">
      <span class="counter" id="memoCount" aria-live="off">0 / 500</span>
      <button class="btn small sub memo-clear" type="button" id="memoClear" onclick="memoClearClick()" disabled>クリア</button>
    </div>

    <button class="btn full mt" id="saveBtn" type="button" onclick="save()">保存する</button>
    <div class="msg" id="regMsg"></div>
  </section>

  <!-- 参照画面 -->
  <section id="ref">
    <div class="row">
      <div class="field">
        <label for="startMonth">開始月</label>
        <input type="month" id="startMonth">
      </div>
      <div class="field">
        <label for="endMonth">終了月</label>
        <input type="month" id="endMonth">
      </div>
    </div>
    <label for="sortKey">並び順</label>
    <select id="sortKey" onchange="applySort()">
      <option value="date-desc">処方日が新しい順</option>
      <option value="date-asc">処方日が古い順</option>
      <option value="created-desc">登録が新しい順</option>
      <option value="created-asc">登録が古い順</option>
    </select>
    <div class="row mt">
      <button class="btn" type="button" onclick="search()">検索</button>
      <button class="btn sub" type="button" onclick="clearSearch()">クリア</button>
    </div>
    <div class="msg" id="searchMsg"></div>
    <div id="sp">読み込み中…</div>
    <p class="count" id="count" hidden></p>
    <div id="results"></div>
  </section>
</main>
<footer><a href="privacy.html" target="_blank" rel="noopener">プライバシーポリシー</a></footer>

<!-- 確認ダイアログ（標準のconfirmは使わない） -->
<div class="modal" id="modal" hidden>
  <div class="modal-box" role="alertdialog" aria-modal="true" aria-labelledby="modalTitle" aria-describedby="modalBody">
    <h2 id="modalTitle"></h2>
    <p id="modalBody"></p>
    <div class="row">
      <button class="btn sub" type="button" id="modalCancel">キャンセル</button>
      <button class="btn" type="button" id="modalOk">OK</button>
    </div>
  </div>
</div>

<!-- 検索結果の上下移動 -->
<div class="fab" id="fab" hidden>
  <button type="button" aria-label="先頭へ移動" onclick="scrollToEdge('top')">▲</button>
  <button type="button" aria-label="末尾へ移動" onclick="scrollToEdge('bottom')">▼</button>
</div>

<script src="google-api.js"></script>
<!-- Google Identity Services（ログイン）。読み込み完了を待たなくても、ボタン押下時に確認する -->
<script async defer src="https://accounts.google.com/gsi/client"></script>
<script>
/* OAuthクライアントID（公開しても問題ない値）。GitHub Actionsでデプロイ時に設定 */
const GOOGLE_CLIENT_ID = 'YOUR_GOOGLE_CLIENT_ID';
/* このアプリが作成したファイル・フォルダだけを扱う権限 */
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const MAX_SIDE = 1600, QUALITY = 0.85;   // 写真の最大辺(px)・JPEG品質
const SESSION_MS = 30 * 60 * 1000;       // 無操作がこの時間続いたら接続を終了

let accessToken = null, tokenExpiresAt = 0, tokenClient = null, backend = null;
let backendReady = false;
let pending = [];
let searchGeneration = 0;
let lastActivity = Date.now();
let idleTimer = null;

/* ---------- 共通 ---------- */
const $ = id => document.getElementById(id);
function msg(id, text, ok) { const el = $(id); el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : 'ng'); }
function hideMsg(id) { const el = $(id); el.textContent = ''; el.className = 'msg'; }
function pad2(n) { return ('0' + n).slice(-2); }
function todayStr() {
  const d = new Date();
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
function currentMonthStr() { return todayStr().slice(0, 7); }
function isMonth(value) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(value); }

function show(name) {
  ['reg', 'ref'].forEach(n => {
    $(n).classList.toggle('active', n === name);
    $('tab-' + n).classList.toggle('active', n === name);
  });
  updateFab();
}

/* ---------- 接続（Googleのログイン画面はポップアップで開き、このページのURLは変わらない） ---------- */
function getToken() {
  if (!accessToken || Date.now() >= tokenExpiresAt - 30000) throw new KusuriApi.SessionExpiredError();
  return accessToken;
}

function connectGoogle() {
  hideMsg('loginMsg');
  if (!/^[0-9A-Za-z._-]+\.apps\.googleusercontent\.com$/.test(GOOGLE_CLIENT_ID)) {
    return msg('loginMsg', 'GOOGLE_CLIENT_IDが設定されていません。公開設定を確認してください。', false);
  }
  if (!(window.google && google.accounts && google.accounts.oauth2)) {
    return msg('loginMsg', 'Google認証を読み込み中です。少し待ってから、もう一度押してください。', false);
  }
  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: SCOPE, callback: onToken, error_callback: onTokenError
    });
  }
  $('connectBtn').disabled = true;
  tokenClient.requestAccessToken({ prompt: '' });
}

function onTokenError(error) {
  $('connectBtn').disabled = false;
  const type = error && error.type;
  msg('loginMsg', type === 'popup_closed' ? '認証画面が閉じられました。もう一度接続してください。'
    : type === 'popup_failed_to_open' ? '認証画面を開けませんでした。ポップアップを許可して、もう一度接続してください。'
    : '接続に失敗しました。もう一度お試しください。', false);
}

async function onToken(response) {
  if (response.error) {
    $('connectBtn').disabled = false;
    return msg('loginMsg', '接続に失敗しました：' + (response.error_description || response.error), false);
  }
  if (!google.accounts.oauth2.hasGrantedAllScopes(response, SCOPE)) {
    $('connectBtn').disabled = false;
    return msg('loginMsg', 'Googleドライブへのアクセスを許可してください（このアプリが作成したファイルだけを扱います）', false);
  }
  accessToken = response.access_token;
  tokenExpiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
  const sessionBackend = KusuriApi.createBackend({
    fetch: window.fetch.bind(window),
    getToken: getToken,
    now: () => new Date(),
    uuid: () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2))
  });
  msg('loginMsg', '接続しています…', true);
  try {
    await sessionBackend.ensureDatabase(); // フォルダ・スプレッドシートの準備
  } catch (e) {
    accessToken = null;
    $('connectBtn').disabled = false;
    return msg('loginMsg', '接続に失敗しました：' + e.message, false);
  }
  backend = sessionBackend;
  startSession();
}

function startSession() {
  backendReady = true;
  hideMsg('loginMsg');
  $('login').classList.remove('active');
  $('nav').style.display = 'flex';
  $('logoutBtn').style.display = 'inline-block';
  $('rxDate').value = $('rxDate').value || todayStr();
  markActivity();
  scheduleIdleCheck();
  show('reg');
}

/* Google呼び出しの共通入口。トークン切れ（Google側の1時間の期限を含む）は接続画面に戻す */
async function call(fn) {
  if (!backendReady) throw new Error('Googleアカウントに接続してください');
  try {
    return await fn(backend);
  } catch (e) {
    if (e instanceof KusuriApi.SessionExpiredError) {
      lock('接続の有効期限が切れました。もう一度接続してください。', true);
      throw new Error('接続の有効期限が切れました');
    }
    throw e;
  }
}

/* ---------- セッションタイムアウト（無操作30分）とログアウト ---------- */
function markActivity() { lastActivity = Date.now(); }
function scheduleIdleCheck() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(checkIdle, Math.max(1000, SESSION_MS - (Date.now() - lastActivity)));
}
function checkIdle() {
  if (!backendReady) return;
  if (Date.now() - lastActivity >= SESSION_MS) {
    lock(Math.round(SESSION_MS / 60000) + '分間操作がなかったため、接続を終了しました。もう一度接続してください。', false);
  } else {
    scheduleIdleCheck();
  }
}
['pointerdown', 'keydown', 'touchstart', 'scroll'].forEach(type =>
  window.addEventListener(type, markActivity, { passive: true, capture: true }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkIdle(); });

/* 接続前の画面に戻す（アクセストークンも破棄）。keepPending=true なら選択済みの写真は残す */
function lock(message, keepPending, ok) {
  backendReady = false;
  accessToken = null;
  backend = null;
  clearTimeout(idleTimer);
  closeModal(false); // 確認ダイアログが開いていれば閉じる（操作は中止）
  resetResults();
  if (!keepPending) { clearPending(); clearMemo(); hideMsg('regMsg'); }
  $('nav').style.display = 'none';
  $('logoutBtn').style.display = 'none';
  ['reg', 'ref'].forEach(n => $(n).classList.remove('active'));
  $('login').classList.add('active');
  $('connectBtn').disabled = false;
  updateFab();
  if (message) msg('loginMsg', message, !!ok);
}
function logout() {
  lock('ログアウトしました。', false, true);
}

/* ---------- メモの文字数表示（入力するたびに更新） ---------- */
function updateMemoCount() {
  const memo = $('memo'), count = $('memoCount');
  const length = memo.value.length, max = memo.maxLength;
  count.textContent = length + ' / ' + max;
  count.classList.toggle('near', length >= max * 0.9 && length < max); // 9割を超えたら注意
  count.classList.toggle('full', length >= max);                        // 上限に達した
  $('memoClear').disabled = length === 0;                              // 空のときは押せない
}
function clearMemo() { $('memo').value = ''; updateMemoCount(); }
async function memoClearClick() {
  const length = $('memo').value.length;
  if (!length) return;
  const confirmed = await askConfirm({
    title: 'メモのクリア',
    message: '入力中のメモ（' + length + '文字）を消します。\nこの操作は元に戻せません。',
    okText: 'クリアする',
    danger: true
  });
  if (!confirmed) return;
  clearMemo();
  $('memo').focus();
}
$('memo').addEventListener('input', updateMemoCount);

/* ---------- 画像取り込み ---------- */
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('画像を読み込めませんでした')); };
    img.src = url;
  });
}
async function toJpeg(file) {
  const img = await loadImage(file);
  const s = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  const context = c.getContext('2d');
  if (!context) throw new Error('画像を処理できませんでした');
  context.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', QUALITY));
  if (!blob) throw new Error('画像をJPEGに変換できませんでした');
  return { blob: blob, url: URL.createObjectURL(blob) };
}
async function addFiles(files) {
  hideMsg('regMsg');
  for (const f of files) {
    try { pending.push(await toJpeg(f)); } catch (e) { msg('regMsg', e.message, false); }
  }
  renderThumbs();
}
// 入力をリセットすると FileList が空になるため、先に配列へコピーする
$('cam').addEventListener('change', e => { addFiles(Array.from(e.target.files)); e.target.value = ''; });
$('lib').addEventListener('change', e => { addFiles(Array.from(e.target.files)); e.target.value = ''; });
function renderThumbs() {
  const box = $('thumbs'); box.innerHTML = '';
  pending.forEach((p, i) => {
    const d = document.createElement('div'); d.className = 'thumb';
    const im = document.createElement('img'); im.src = p.url; im.alt = '';
    const b = document.createElement('button'); b.type = 'button'; b.textContent = '×';
    b.setAttribute('aria-label', '写真を削除');
    b.onclick = () => { URL.revokeObjectURL(p.url); pending.splice(i, 1); renderThumbs(); };
    d.append(im, b); box.append(d);
  });
}
function clearPending() {
  pending.forEach(photo => URL.revokeObjectURL(photo.url));
  pending = [];
  renderThumbs();
}

/* ---------- 登録：1件=1ID、写真をIDに紐付け ---------- */
async function save() {
  const date = $('rxDate').value;
  if (!date) return msg('regMsg', '処方日を入力してください', false);
  if (!pending.length) return msg('regMsg', '写真を追加してください', false);
  const memoText = $('memo').value.trim();
  const confirmed = await askConfirm({
    title: '保存の確認',
    message: '次の内容で保存します。\n処方日：' + date + '\n写真：' + pending.length + '枚\nメモ：' +
      (memoText ? (memoText.length > 30 ? memoText.slice(0, 30) + '…' : memoText) : 'なし'),
    okText: '保存する'
  });
  if (!confirmed) return;
  const btn = $('saveBtn'); btn.disabled = true; btn.textContent = '保存中…';
  try {
    const result = await call(b => b.save({
      date: date, memo: $('memo').value, photos: pending.map(photo => photo.blob)
    }));
    msg('regMsg', '保存しました（ID: ' + result.id + ' / ' + result.photoCount + '枚）', true);
    clearPending();
    clearMemo();
    resetResults(); // 古い検索結果は破棄
  } catch (e) {
    msg('regMsg', '保存に失敗しました：' + e.message, false);
  } finally {
    btn.disabled = false;
    btn.textContent = '保存する';
  }
}

/* ---------- 参照：処方日の開始月〜終了月で検索 ---------- */
function setDefaultMonths() {
  $('startMonth').value = currentMonthStr();
  $('endMonth').value = currentMonthStr();
}
setDefaultMonths();

function resetResults() {
  searchGeneration++;
  photoQueue.length = 0;
  if (photoObserver) photoObserver.disconnect();
  releasePhotoUrls(Array.from(photoUrls));
  $('results').replaceChildren();
  $('count').hidden = true;
  $('sp').style.display = 'none';
  hideMsg('searchMsg');
  updateFab();
}
function clearSearch() {
  setDefaultMonths();
  $('sortKey').value = 'date-desc';
  resetResults();
}
async function search() {
  const start = $('startMonth').value, end = $('endMonth').value;
  resetResults(); // 前回の結果は常に破棄（条件と表示内容がずれないように）
  if (!isMonth(start) || !isMonth(end)) return msg('searchMsg', '開始月と終了月を入力してください', false);
  if (start > end) return msg('searchMsg', '開始月は終了月以前にしてください', false);

  const generation = searchGeneration;
  $('sp').style.display = 'block';
  try {
    const list = await call(b => b.search(start, end));
    if (generation !== searchGeneration) return;
    $('sp').style.display = 'none';
    render(list);
  } catch (e) {
    if (generation !== searchGeneration) return;
    $('sp').style.display = 'none';
    msg('searchMsg', '検索に失敗しました：' + e.message, false);
  }
}

/* 写真は画面に近づいたものから、2枚ずつ読み込む */
const PHOTO_CONCURRENCY = 2;
const photoQueue = [];
const photoUrls = new Set(); // 表示中の写真のURL（不要になったら解放する）
function releasePhotoUrls(urls) {
  urls.forEach(url => { URL.revokeObjectURL(url); photoUrls.delete(url); });
}
let photoActive = 0;
const photoObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        photoObserver.unobserve(entry.target);
        photoQueue.push(entry.target);
      });
      pumpPhotos();
    }, { rootMargin: '600px 0px' })
  : null;

function pumpPhotos() {
  while (photoActive < PHOTO_CONCURRENCY && photoQueue.length) {
    const ph = photoQueue.shift();
    if (!ph.isConnected) continue;
    photoActive++;
    call(b => b.getPhoto(ph.dataset.fileId))
      .then(blob => {
        if (!ph.isConnected) return;
        const im = document.createElement('img');
        im.alt = 'お薬手帳の写真';
        im.src = URL.createObjectURL(blob);
        photoUrls.add(im.src);
        ph.replaceWith(im);
      })
      .catch(() => { if (ph.isConnected) ph.textContent = '写真を読み込めませんでした'; })
      .finally(() => { photoActive--; pumpPhotos(); });
  }
}

function render(list) {
  const res = $('results');
  if (!list.length) return showEmpty();
  $('count').textContent = list.length + '件';
  $('count').hidden = false;
  list.forEach(r => {
    const card = document.createElement('div'); card.className = 'card';
    card.dataset.id = r.id; card.dataset.date = r.date; card.dataset.created = r.created || '';
    // 見出し：左に処方日・ID・登録日時、右上に記録の削除ボタン
    const head = document.createElement('div'); head.className = 'card-head';
    const title = document.createElement('div'); title.className = 'card-title';
    const h = document.createElement('h3'); h.textContent = '処方日：' + r.date;
    const s = document.createElement('small'); s.textContent = 'ID: ' + r.id;
    title.append(h, s);
    if (r.created) {
      const c = document.createElement('small'); c.className = 'created'; c.textContent = '登録日時：' + r.created;
      title.append(c);
    }
    const delRecord = document.createElement('button');
    delRecord.type = 'button'; delRecord.className = 'btn small danger card-del'; delRecord.textContent = '削除';
    delRecord.setAttribute('aria-label', '処方日 ' + r.date + ' の記録を削除');
    delRecord.onclick = () => deleteRecord(card, delRecord);
    head.append(title, delRecord);
    const recordErr = document.createElement('div'); recordErr.className = 'msg card-msg';
    card.append(head, recordErr);
    if (r.memo) {
      const m = document.createElement('p'); m.className = 'memo'; m.textContent = r.memo;
      card.append(m);
    }
    if (!r.photoIds.length) {
      const none = document.createElement('p'); none.className = 'empty-photo';
      none.textContent = '写真はありません';
      card.append(none);
    }
    r.photoIds.forEach(fid => {
      const wrap = document.createElement('div'); wrap.className = 'photo';
      const ph = document.createElement('div'); ph.className = 'ph';
      ph.textContent = '写真を読み込み中…';
      ph.dataset.fileId = fid;
      // 読み込みに失敗した写真も削除できるよう、すべての写真に削除ボタンを付ける
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn small danger full'; del.textContent = 'この写真を削除';
      del.onclick = () => deletePhoto(card, wrap, fid);
      const err = document.createElement('div'); err.className = 'msg';
      wrap.append(ph, del, err);
      card.append(wrap);
    });
    res.append(card);
    card.querySelectorAll('.ph').forEach(ph => {
      if (photoObserver) photoObserver.observe(ph);
      else photoQueue.push(ph);
    });
  });
  applySort();
  pumpPhotos();
  updateFab();
}

/* 表示中のカードを選んだ並び順に並べ替える（読み込み済みの写真や削除結果はそのまま） */
function applySort() {
  const [key, dir] = $('sortKey').value.split('-');
  const sign = dir === 'asc' ? 1 : -1;
  const second = key === 'date' ? 'created' : 'date';
  const cmp = (a, b, k) => (a.dataset[k] < b.dataset[k] ? -1 : a.dataset[k] > b.dataset[k] ? 1 : 0);
  const res = $('results');
  Array.from(res.querySelectorAll(':scope > .card'))
    .sort((a, b) => sign * (cmp(a, b, key) || cmp(a, b, second)) || cmp(a, b, 'id'))
    .forEach(card => res.append(card));
}

/* ---------- 確認ダイアログ ---------- */
let modalResolve = null, modalReturnFocus = null;
function askConfirm(options) {
  closeModal(false); // 開いたままなら先に閉じる
  $('modalTitle').textContent = options.title;
  $('modalBody').textContent = options.message;
  const ok = $('modalOk');
  ok.textContent = options.okText || 'OK';
  ok.className = 'btn' + (options.danger ? ' danger-fill' : '');
  modalReturnFocus = document.activeElement;
  $('modal').hidden = false;
  $('modalCancel').focus(); // 誤操作を避けるため、初期フォーカスはキャンセル
  return new Promise(resolve => { modalResolve = resolve; });
}
function closeModal(result) {
  if (!modalResolve) return;
  const resolve = modalResolve;
  modalResolve = null;
  $('modal').hidden = true;
  if (modalReturnFocus && modalReturnFocus.isConnected) modalReturnFocus.focus({ preventScroll: true });
  modalReturnFocus = null;
  resolve(result);
}
$('modalOk').addEventListener('click', () => closeModal(true));
$('modalCancel').addEventListener('click', () => closeModal(false));
$('modal').addEventListener('click', e => { if (e.target === $('modal')) closeModal(false); });
document.addEventListener('keydown', e => {
  if (!modalResolve) return;
  if (e.key === 'Escape') { e.preventDefault(); closeModal(false); }
  if (e.key === 'Tab') { // フォーカスをダイアログ内の2つのボタンで循環させる
    const first = $('modalCancel'), last = $('modalOk');
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
});

/* ---------- 保存済み写真の削除 ---------- */
async function deletePhoto(card, wrap, fileId) {
  const isLast = card.querySelectorAll('.photo').length <= 1;
  const confirmed = await askConfirm({
    title: '写真の削除',
    message: (isLast
      ? '最後の1枚です。削除すると、この処方日の記録（ID）も削除されます。\n'
      : 'この写真を削除しますか？\n') + 'Googleドライブのごみ箱へ移動します。',
    okText: '削除する',
    danger: true
  });
  if (!confirmed || card.dataset.busy) return;

  const btn = wrap.querySelector('button'), err = wrap.querySelector('.msg');
  card.dataset.busy = '1';
  btn.disabled = true; btn.textContent = '削除中…'; err.className = 'msg';
  try {
    const result = await call(b => b.deletePhoto(fileId));
    releasePhotoUrls(Array.from(wrap.querySelectorAll('img'), im => im.src));
    wrap.remove();
    if (result.recordDeleted) card.remove();
    refreshResultSummary();
  } catch (e) {
    btn.disabled = false; btn.textContent = 'この写真を削除';
    err.textContent = '削除に失敗しました：' + e.message; err.className = 'msg ng';
  } finally {
    delete card.dataset.busy;
  }
}

/* 記録（処方日）を丸ごと削除。写真はDriveのごみ箱へ移動し、シートの行も削除する */
async function deleteRecord(card, btn) {
  const photoCount = card.querySelectorAll('.photo').length;
  const confirmed = await askConfirm({
    title: '記録の削除',
    message: '処方日 ' + card.dataset.date + ' の記録を削除します。\n' +
      '写真' + photoCount + '枚' + (card.querySelector('.memo') ? 'とメモ' : '') + 'も削除されます。\n' +
      '写真はGoogleドライブのごみ箱へ移動します。記録（スプレッドシートの行）は元に戻せません。',
    okText: '削除する',
    danger: true
  });
  if (!confirmed || card.dataset.busy) return;

  const err = card.querySelector('.card-msg');
  const buttons = Array.from(card.querySelectorAll('button')).filter(b => !b.disabled);
  card.dataset.busy = '1';
  buttons.forEach(b => { b.disabled = true; });
  btn.textContent = '削除中…'; err.className = 'msg card-msg';
  try {
    await call(b => b.deleteRecord(card.dataset.id));
    releasePhotoUrls(Array.from(card.querySelectorAll('img'), im => im.src));
    card.remove();
    refreshResultSummary();
  } catch (e) {
    buttons.forEach(b => { b.disabled = false; });
    btn.textContent = '削除';
    err.textContent = '削除に失敗しました：' + e.message; err.className = 'msg card-msg ng';
  } finally {
    delete card.dataset.busy;
  }
}
/* 件数表示と空表示を、現在の検索結果に合わせる */
function refreshResultSummary() {
  const cards = $('results').querySelectorAll('.card').length;
  if (!cards) return showEmpty();
  $('count').textContent = cards + '件';
  updateFab();
}
function showEmpty() {
  const empty = document.createElement('div');
  empty.className = 'empty';
  empty.textContent = '該当するデータはありません';
  $('count').hidden = true;
  $('results').replaceChildren(empty);
  updateFab();
}

/* ---------- 検索結果の上下移動ボタン ---------- */
function updateFab() {
  const visible = $('ref').classList.contains('active') && $('results').querySelector('.card') !== null;
  $('fab').hidden = !visible; // CSSが古くても隠れるよう、hidden属性も併用
  $('fab').classList.toggle('show', visible);
}
function scrollToEdge(edge) {
  if (edge === 'top') return window.scrollTo({ top: 0, behavior: 'smooth' });
  // 末尾：写真の遅延読み込みで高さが伸びるため、伸びなくなるまで追従する
  let lastHeight = -1, steps = 0;
  const follow = () => {
    const height = document.documentElement.scrollHeight;
    window.scrollTo({ top: height, behavior: 'auto' });
    if (height !== lastHeight && ++steps < 12) {
      lastHeight = height;
      setTimeout(follow, 300);
    }
  };
  follow();
}

/* ---------- 起動時 ---------- */
$('rxDate').value = todayStr();
</script>
</body>
</html>
