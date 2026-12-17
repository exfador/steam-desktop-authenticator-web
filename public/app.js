const $ = (sel) => document.querySelector(sel);
let accounts = [];
let selectedId = null;
let lastCodes = {};
let remaining = null;
let acctFilter = '';

const ICON_CHECK = '<svg viewBox="0 0 24 24" fill="none"><path d="M5 12.5l4.5 4.5L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_X = '<svg viewBox="0 0 24 24" fill="none"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const ICON_DOWNLOAD = '<svg viewBox="0 0 24 24" fill="none"><path d="M12 3v12m0 0l-4-4m4 4l4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 17v2a1 1 0 001 1h14a1 1 0 001-1v-2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none"><path d="M4 7h16M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2m-9 0l1 13a1 1 0 001 1h8a1 1 0 001-1l1-13" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_COPY = '<svg viewBox="0 0 24 24" fill="none"><rect x="9" y="9" width="11" height="11" rx="2" stroke="currentColor" stroke-width="1.7"/><path d="M5 15V5a2 2 0 012-2h8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
const ICON_EYE = '<svg viewBox="0 0 24 24" fill="none"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.7"/></svg>';
const ICON_EYE_OFF = '<svg viewBox="0 0 24 24" fill="none"><path d="M3 3l18 18" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M10.6 6.2A9.8 9.8 0 0112 6c6.5 0 10 7 10 7a17 17 0 01-3 3.8M6.2 6.3A17 17 0 002 13s3.5 7 10 7a9.6 9.6 0 004-.9" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_DOTS = icon('more');
const credsCache = {};

async function api(url, opts) {
  let res;
  try {
    res = await fetch(url, opts);
  } catch (error) {
    throw new Error(error.name === 'TimeoutError' ? 'Сервер не ответил вовремя.' : 'Нет связи с сервером.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || typeof data !== 'object' || Array.isArray(data)) {
    const error = new Error(data?.error || 'Сервер вернул неожиданный ответ.');
    error.status = res.status;
    throw error;
  }
  return data;
}

function clearNotice() {
  $('#notice').hidden = true;
  $('#noticeText').textContent = '';
  $('#noticeRetry').onclick = null;
}

function showNotice(message, retry) {
  const button = $('#noticeRetry');
  $('#toast').classList.remove('show');
  $('#notice').hidden = false;
  $('#noticeText').textContent = message;
  button.hidden = !retry;
  button.onclick = retry || null;
}

$('#noticeClose').addEventListener('click', clearNotice);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2200);
}

const dropzone = $('#dropzone');
const fileInput = $('#fileInput');

for (const type of ['dragover', 'drop']) {
  document.addEventListener(type, event => {
    if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
  });
}

dropzone.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  readFiles([...fileInput.files]);
  fileInput.value = '';
});

['dragenter', 'dragover'].forEach((e) =>
  dropzone.addEventListener(e, (ev) => {
    ev.preventDefault();
    dropzone.classList.add('drag');
  })
);
['dragleave', 'drop'].forEach((e) =>
  dropzone.addEventListener(e, (ev) => {
    ev.preventDefault();
    dropzone.classList.remove('drag');
  })
);
dropzone.addEventListener('drop', (ev) => readFiles([...ev.dataTransfer.files]));

document.addEventListener('paste', (ev) => {
  if (modalRoot || ev.defaultPrevented || ev.target.isContentEditable || ev.target.closest?.('input, textarea, select')) return;
  const text = ev.clipboardData?.getData('text');
  if (text && text.trim().startsWith('{')) {
    ev.preventDefault();
    readFiles([new File([text], `pasted-${Date.now()}.maFile`)]);
  }
});

const acctSearch = $('#acctSearch');
if (acctSearch) {
  acctSearch.addEventListener('input', () => {
    acctFilter = acctSearch.value.trim().toLowerCase();
    renderAccounts();
  });
}

function setImporting(active) {
  document.body.classList.toggle('importing', active);
  const label = active ? 'Импортируем…' : 'Импортировать .maFile';
  for (const button of [dropzone, $('#emptyImport')]) {
    button.disabled = active;
    button.setAttribute('aria-busy', String(active));
  }
  dropzone.setAttribute('aria-label', label);
  dropzone.querySelector('strong').textContent = label;
  const action = active ? label : 'Выбрать файл';
  $('#fileAction').textContent = action;
  $('#emptyImport').setAttribute('aria-label', action);
}

async function readFiles(files) {
  if (!files.length || modalRoot || dropzone.disabled) return;
  clearNotice();
  if (files.reduce((size, file) => size + file.size, 0) > 5 * 1024 * 1024) {
    showNotice('Размер файлов больше 5 МБ. Выберите меньше файлов.');
    return;
  }
  setImporting(true);
  try {
    const payloads = await Promise.all(files.map(async file => ({ name: file.name, content: await file.text() })));
    await importFiles(payloads);
  } catch {
    showNotice('Не удалось прочитать файл. Выберите его заново.');
  } finally {
    setImporting(false);
  }
}

async function importFiles(files, password) {
  try {
    const { results, needPassword } = await api('/api/accounts/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ files, password }),
    });

    if (needPassword && !password) {
      const pw = await ask({
        title: 'Файл зашифрован',
        message: 'Для импорта этого файла SDA требуется пароль.',
        action: 'Импортировать', field: true,
      });
      if (pw) return importFiles(files, pw);
      toast('Импорт отменён (нужен пароль)');
      return;
    }
    if (!Array.isArray(results)) {
      showNotice('Сервер не вернул результат импорта. Проверьте список.', () => loadAccounts());
      return;
    }
    const accepted = results.filter(r => r?.ok);
    if (!accepted.length) {
      const error = results.find(r => r?.error)?.error;
      showNotice(error && /[а-яё]/i.test(error) ? error : 'Не удалось добавить аккаунт. Проверьте формат и содержимое файла.');
      return;
    }
    const ids = accepted.map(r => r.account?.id).filter(id => id != null);
    await verifyImport(ids, results.length);
  } catch (e) {
    showNotice('Ошибка импорта. ' + e.message, e.status ? null : () => loadAccounts());
  }
}

async function verifyImport(ids, count) {
  const retry = () => verifyImport(ids, count);
  const list = await loadAccounts(ids, retry);
  if (!list) return;
  const visible = new Set(list.map(a => a.id));
  const matched = ids.filter(id => visible.has(id));
  const confirmed = new Set(matched).size;
  if (!confirmed) {
    showNotice('Аккаунт не появился в списке. Импорт не подтверждён.', retry);
  } else if (matched.length !== count) {
    showNotice(`В списке подтверждено аккаунтов: ${confirmed}. Не удалось импортировать файлов: ${count - matched.length}.`, matched.length < ids.length ? retry : null);
  } else {
    toast(`Импортировано: ${confirmed}`);
  }
}

let listRequest = 0;
let listLoaded = false;

async function loadAccounts(importedIds = [], retryAction) {
  const request = ++listRequest;
  const retry = $('#retryLoad');
  retry.disabled = $('#noticeRetry').disabled = true;
  retry.textContent = 'Загружаем…';
  let list;
  try {
    ({accounts: list} = await api('/api/accounts', {signal: AbortSignal.timeout(12000)}));
    if (!Array.isArray(list) || list.some(row => row?.id == null)) throw new Error('Список аккаунтов недоступен');
  } catch {
    if (request !== listRequest) return;
    if (listLoaded) {
      showNotice(retryAction ? 'Не удалось проверить импорт. Обновите список.' : 'Не удалось обновить список. Показаны последние доступные данные.', retryAction || (() => loadAccounts()));
    } else {
      document.body.classList.remove('loading');
      document.body.classList.add('load-failed');
      $('#loadError').hidden = false;
    }
    return;
  } finally {
    if (request === listRequest) {
      retry.disabled = $('#noticeRetry').disabled = false;
      retry.textContent = 'Повторить';
    }
  }
  if (request !== listRequest) return;
  clearNotice();
  listLoaded = true;
  displayAccounts(list, importedIds);
  return list;
}

function displayAccounts(list, importedIds = []) {
  closeAcctMenu();
  $('#loadError').hidden = true;
  document.body.classList.remove('loading', 'load-failed');
  document.body.classList.toggle('no-accounts', !list.length);
  $('#emptyState').hidden = !!list.length;
  accounts = list;
  if (!list.length) {
    document.body.classList.remove('update-failed');
    acctSearch.value = acctFilter = '';
    lastCodes = {};
    remaining = null;
  }
  const listed = new Set(accounts.map(a => a.id));
  const importedId = importedIds.find(id => listed.has(id));
  if (importedId != null) {
    selectedId = importedId;
    acctSearch.value = acctFilter = '';
    if (history.state?.detail) history.replaceState({detail:true, accountId:selectedId}, '');
  }
  if (!listed.has(selectedId)) {
    const saved = history.state?.accountId;
    selectedId = listed.has(saved) ? saved : accounts[0]?.id ?? null;
  }
  if (history.state?.detail && !listed.has(history.state.accountId)) {
    history.replaceState(null, '');
    setMobileScreen(false);
  }
  renderAccounts();
  renderDetail();
  if (importedId != null) {
    $('.acct.active')?.scrollIntoView({block: 'nearest'});
    $('#detail').scrollTop = 0;
  }
}

function clearFilter() {
  acctSearch.value = acctFilter = '';
  renderAccounts();
  acctSearch.focus();
}

$('#clearSearch').addEventListener('click', clearFilter);
document.addEventListener('keydown', e => {
  if (modalRoot || !accounts.length || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape' && e.target === acctSearch && acctFilter) clearFilter();
  if (e.key === '/' && !e.target.matches('input,textarea') && acctSearch.getClientRects().length) {
    e.preventDefault();
    acctSearch.focus();
  }
});

function renderAccounts() {
  const el = $('#accounts');
  const top = el.scrollTop;
  const f = acctFilter;
  const list = f
    ? accounts.filter(a => (a.accountName || '').toLowerCase().includes(f) || String(a.steam64 || '').includes(f))
    : accounts;
  $('#acctCount').textContent = f ? `${list.length} из ${accounts.length}` : String(accounts.length);
  $('#clearSearch').hidden = !acctSearch.value;
  el.replaceChildren();
  if (!list.length && accounts.length) {
    el.innerHTML = `<div class="acct-empty">${icon('search')}<b>Нет совпадений</b><p>Проверьте имя или SteamID.</p><button class="btn" type="button">Сбросить поиск</button></div>`;
    el.querySelector('button').onclick = clearFilter;
    return;
  }

  list.forEach(a => {
    const div = document.createElement('div');
    div.className = 'acct' + (a.id === selectedId ? ' active' : '');
    const name = escapeHtml(a.accountName || 'Без имени');
    const status = a.hasSession ? 'Есть сессия' : 'Только коды';
    div.innerHTML = `
      <button class="acct-select" aria-current="${a.id === selectedId}" type="button">
        ${avatar(a)}
        <span class="acct-main">
          <span class="name">${name}</span>
          <span class="meta"><span class="state-dot ${a.hasSession ? 'online' : ''}" aria-label="${status}" role="img"></span>${escapeHtml(a.steam64 || 'Нет SteamID')}</span>
        </span>
        <span class="mini-code" data-code="${escapeAttr(a.id)}">${escapeHtml(lastCodes[a.id] || '·····')}</span>
      </button>
      <button class="acct-kebab icon-btn" aria-label="Меню аккаунта ${name}" aria-haspopup="menu" aria-expanded="false">${ICON_DOTS}</button>`;
    const select = div.querySelector('.acct-select');
    const menuBtn = div.querySelector('.acct-kebab');
    select.addEventListener('click', () => selectAccount(a.id));
    div.addEventListener('contextmenu', ev => {
      ev.preventDefault();
      selectAccount(a.id, false);
      showAcctMenu(ev.clientX, ev.clientY, a.id, {trigger:menuBtn});
    });
    menuBtn.addEventListener('click', ev => {
      ev.stopPropagation();
      if (acctMenuEl?.opener === menuBtn) return closeAcctMenu(true);
      const r = menuBtn.getBoundingClientRect();
      selectAccount(a.id, false);
      showAcctMenu(r.right, r.bottom + 4, a.id, {anchorRight:true, trigger:menuBtn});
    });
    el.appendChild(div);
  });
  el.scrollTop = top;
}

function selectAccount(id, navigate = true) {
  selectedId = id;
  if (history.state?.detail) history.replaceState({detail:true, accountId:id}, '');
  document.querySelectorAll('.acct').forEach(row => {
    const active = row.querySelector('[data-code]').dataset.code === String(id);
    row.classList.toggle('active', active);
    row.querySelector('.acct-select').setAttribute('aria-current', String(active));
  });
  renderDetail();
  $('#detail').scrollTop = 0;
  if (navigate) openDetails();
}

let acctMenuEl = null;
function closeAcctMenu(restore = false) {
  if (!acctMenuEl) return;
  const opener = acctMenuEl.opener;
  opener?.setAttribute('aria-expanded', 'false');
  acctMenuEl.remove();
  acctMenuEl = null;
  if (restore === true) opener?.focus({preventScroll:true});
}
function showAcctMenu(x, y, id, opts = {}) {
  closeAcctMenu();
  const menu = document.createElement('div');
  menu.className = 'ctx-menu';
  menu.innerHTML = `
    <button class="ctx-item" data-act="download">${ICON_DOWNLOAD}<span>Скачать .maFile</span></button>
    <button class="ctx-item danger" data-act="delete">${ICON_TRASH}<span>Удалить из списка</span></button>`;
  menu.setAttribute('role','menu');
  menu.setAttribute('aria-label','Действия с аккаунтом');
  menu.opener = opts.trigger;
  opts.trigger?.setAttribute('aria-expanded', 'true');
  const buttons = [...menu.querySelectorAll('button')];
  for (const button of buttons) button.setAttribute('role', 'menuitem');
  menu.addEventListener('keydown', e => {
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      closeAcctMenu(true);
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const next = e.key === 'Home' ? 0 : e.key === 'End' ? 1 : 1 - buttons.indexOf(document.activeElement);
      buttons[next]?.focus({preventScroll:true});
    }
  });
  document.body.appendChild(menu);
  const r = menu.getBoundingClientRect();
  const left = opts.anchorRight ? x - r.width : x;
  menu.style.left = Math.max(8, Math.min(left, window.innerWidth - r.width - 8)) + 'px';
  menu.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
  menu.querySelector('[data-act="download"]').addEventListener('click', () => { closeAcctMenu(true); downloadVault(id); });
  menu.querySelector('[data-act="delete"]').addEventListener('click', () => { closeAcctMenu(true); removeAccount(id); });
  acctMenuEl = menu;
  buttons[0].focus({preventScroll:true});
}
window.addEventListener('click', closeAcctMenu);
window.addEventListener('scroll', closeAcctMenu, true);
window.addEventListener('resize', closeAcctMenu);
window.addEventListener('contextmenu', (e) => { if (!e.target.closest('.acct')) closeAcctMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeAcctMenu(); });

function downloadVault(id) {
  const link = document.createElement('a');
  link.href = '/api/accounts/' + encodeURIComponent(id) + '/file';
  link.download = '';
  document.body.appendChild(link);
  link.click();
  link.remove();
  toast('Запрос на скачивание отправлен');
}

async function getCredentials(id) {
  if (credsCache[id]) return credsCache[id];
  const c = await api('/api/accounts/' + encodeURIComponent(id) + '/credentials');
  credsCache[id] = c;
  return c;
}

function renderDetail() {
  const el = $('#detail');
  const a = accounts.find((x) => x.id === selectedId);
  if (!a) {
    el.replaceChildren();
    setMobileScreen(false);
    return;
  }
  el.innerHTML = `
    <button class="back-list" id="backList">${icon('back')}Аккаунты</button>
    <div class="detail-title">
      ${avatar(a)}
      <div class="identity">
        <h2 class="acct-title">${escapeHtml(a.accountName || 'Без имени')}</h2>
        <div class="acct-id"><span>${escapeHtml(a.steam64 || 'Нет SteamID')}</span>
        <span class="presence"><span class="state-dot ${a.hasSession ? 'online' : ''}"></span>${a.hasSession ? 'Есть сессия' : 'Только коды'}</span></div>
      </div>
      <button class="icon-btn detail-menu" aria-label="Действия с аккаунтом" aria-haspopup="menu" aria-expanded="false">${ICON_DOTS}</button>
    </div>
    <div class="reactor-wrap">
      <div class="reactor">
        <div class="code-info">
          <div class="guard-title">${icon('shield')}Steam Guard</div>
          <button type="button" class="code-action" id="bigCode" aria-label="Скопировать код Steam Guard" ${lastCodes[a.id] ? '' : 'disabled'}>
            <span class="big-code" id="codeValue">${escapeHtml(lastCodes[a.id] || '·····')}</span>
            <span class="copy-mark">${ICON_COPY}</span>
          </button>
        </div>
        <div class="dial">
          <svg class="ring" viewBox="0 0 240 240" aria-hidden="true">
            <circle class="ring-track" cx="120" cy="120" r="110"/>
            <defs><mask id="ticks"><circle cx="120" cy="120" r="110" fill="none" stroke="white" stroke-width="24" stroke-dasharray="4.25 7.2692"/></mask></defs>
            <g mask="url(#ticks)">
              <circle class="ring-base" cx="120" cy="120" r="110"/>
              <circle class="ring-progress" id="ringProgress" cx="120" cy="120" r="110" stroke-dasharray="691.15" stroke-dashoffset="691.15"/>
            </g>
          </svg>
          <span class="reactor-secs" id="reactorSecs" aria-label="До обновления">—</span>
        </div>
      </div>
      <div class="creds">
        <div class="cred-row">
          <span class="cred-key">Логин</span>
          <span class="cred-val" id="credLogin">${escapeHtml(a.accountName || '—')}</span>
          <button class="cred-act" id="copyLogin" aria-label="Скопировать логин">${ICON_COPY}</button>
        </div>
        <div class="cred-row">
          <span class="cred-key">Пароль</span>
          <span class="cred-val masked" id="credPass">${a.hasPassword ? '••••••••' : '—'}</span>
          ${a.hasPassword ? `<button class="cred-act" id="togglePass" aria-label="Показать пароль">${ICON_EYE}</button>
          <button class="cred-act" id="copyPass" aria-label="Скопировать пароль">${ICON_COPY}</button>` : ''}
        </div>
      </div>
    </div>
    <div class="row confirm-head">
      <h3>Подтверждения</h3>
      <button class="btn" id="refreshConf">${icon('refresh')}Обновить</button>
    </div>
    <div id="confArea" aria-live="polite">
      ${a.hasSession
        ? '<p class="muted">Обновите список, чтобы увидеть запросы Steam.</p>'
        : '<p class="muted">В файле нет сессии. Для этого аккаунта доступны только коды Steam Guard.</p>'}
    </div>
    <details class="preferences">
      <summary>${icon('settings')}Параметры аккаунта${icon('down')}</summary>
      <label class="proxy-label" for="proxyInput">Прокси</label>
      <div class="proxy-row">
        <input id="proxyInput" placeholder="HTTP или SOCKS5" value="${escapeAttr(a.proxy || '')}" />
        <button class="btn" id="saveProxy">Сохранить</button>
      </div>
      <div class="account-actions">
        ${a.hasRevocationCode ? '<button class="btn-red" id="unlinkAcct">Снять аутентификатор</button>' : ''}
        <button class="btn-ghost" id="removeAcct">Удалить из списка</button>
      </div>
    </details>`;

  drawTimer();
  $('#backList').addEventListener('click', backToList);
  $('.detail-menu').addEventListener('click', e => {
    e.stopPropagation();
    if (acctMenuEl?.opener === e.currentTarget) return closeAcctMenu(true);
    const r = e.currentTarget.getBoundingClientRect();
    showAcctMenu(r.right, r.bottom + 4, a.id, {anchorRight:true, trigger:e.currentTarget});
  });
  $('#bigCode').addEventListener('click', () => copyCode(a.id));
  $('#removeAcct').addEventListener('click', () => removeAccount(a.id));
  $('#saveProxy').addEventListener('click', () => saveProxy(a.id));
  const unlink = $('#unlinkAcct');
  if (unlink) unlink.addEventListener('click', () => unlinkAuthenticator(a.id));
  const rc = $('#refreshConf');
  if (rc) rc.addEventListener('click', () => loadConfirmations(a.id));

  const copyLoginBtn = $('#copyLogin');
  if (copyLoginBtn) copyLoginBtn.addEventListener('click', async () => {
    const c = await getCredentials(a.id).catch(() => ({ login: a.accountName }));
    const login = (c && c.login) || a.accountName || '';
    if (!login) return;
    navigator.clipboard.writeText(login).then(() => toast('Логин скопирован'));
  });

  const passEl = $('#credPass');
  const toggleBtn = $('#togglePass');
  let passShown = false;
  if (toggleBtn) toggleBtn.addEventListener('click', async () => {
    try {
      const c = await getCredentials(a.id);
      passShown = !passShown;
      if (passShown) {
        passEl.textContent = c.password || '—';
        passEl.classList.remove('masked');
        toggleBtn.innerHTML = ICON_EYE_OFF;
        toggleBtn.setAttribute('aria-label', 'Скрыть пароль');
      } else {
        passEl.textContent = '••••••••';
        passEl.classList.add('masked');
        toggleBtn.innerHTML = ICON_EYE;
        toggleBtn.setAttribute('aria-label', 'Показать пароль');
      }
    } catch (e) {
      toast('Ошибка: ' + e.message);
    }
  });

  const copyPassBtn = $('#copyPass');
  if (copyPassBtn) copyPassBtn.addEventListener('click', async () => {
    try {
      const c = await getCredentials(a.id);
      if (!c.password) { toast('Пароль не сохранён в mafile'); return; }
      navigator.clipboard.writeText(c.password).then(() => toast('Пароль скопирован'));
    } catch (e) {
      toast('Ошибка: ' + e.message);
    }
  });
}

function copyCode(id) {
  const code = lastCodes[id];
  if (!code) return;
  navigator.clipboard.writeText(code).then(() => toast('Код скопирован'));
}

async function saveProxy(id) {
  const val = $('#proxyInput').value.trim();
  try {
    await api('/api/accounts/' + encodeURIComponent(id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ proxy: val }),
    });
    const a = accounts.find((x) => x.id === id);
    if (a) a.proxy = val || null;
    toast(val ? 'Прокси сохранён' : 'Прокси убран');
  } catch (e) {
    toast('Ошибка: ' + e.message);
  }
}

async function unlinkAuthenticator(id) {
  if (!await ask({
    title: 'Снять аутентификатор?',
    message: `Аккаунт «${accounts.find(a => a.id === id)?.accountName}» останется без мобильного Steam Guard. Для восстановления защиты потребуется повторная привязка. Убедитесь, что у вас есть доступ к аккаунту.`,
    action: 'Снять аутентификатор',
  })) return;
  toast('Снятие аутентификатора…');
  try {
    const res = await api('/api/accounts/' + encodeURIComponent(id) + '/revoke', { method: 'POST' });
    if (res.success) {
      toast('Аутентификатор снят');
      if (selectedId === id) selectedId = null;
      delete lastCodes[id];
      await loadAccounts();
    } else {
      toast('Не удалось снять' + (res.attemptsRemaining != null ? ` (осталось попыток: ${res.attemptsRemaining})` : ''));
    }
  } catch (e) {
    toast('Ошибка: ' + e.message);
  }
}

async function removeAccount(id) {
  if (!await ask({
    title: 'Удалить аккаунт из списка?',
    message: `Файл аккаунта «${accounts.find(a => a.id === id)?.accountName}» будет перемещён в .trash. Аутентификатор в Steam останется подключён.`,
    action: 'Удалить из списка',
  })) return;
  clearNotice();
  try {
    const result = await api('/api/accounts/' + encodeURIComponent(id), { method: 'DELETE' });
    if (result.ok !== true) {
      showNotice('Сервер не подтвердил удаление. Проверьте список.', () => loadAccounts());
      return;
    }
    delete lastCodes[id];
    delete credsCache[id];
    displayAccounts(accounts.filter(a => a.id !== id));
    const list = await loadAccounts();
    if (!list) return;
    if (list.some(a => a.id === id)) {
      showNotice('Аккаунт остался в списке. Проверьте результат удаления.', () => loadAccounts());
      return;
    }
    toast('Аккаунт удалён из списка');
  } catch (error) {
    showNotice(error.message, () => loadAccounts());
  }
}

async function loadConfirmations(id) {
  const area = $('#confArea');
  const refresh = $('#refreshConf');
  if (!area || selectedId !== id || refresh.disabled) return;
  refresh.disabled = true;
  area.setAttribute('aria-busy', 'true');
  area.innerHTML = '<p class="muted"><span class="spinner"></span> Загрузка…</p>';
  try {
    const { actions: confirmations } = await api(`/api/accounts/${encodeURIComponent(id)}/actions`);
    if (!area.isConnected || selectedId !== id) return;
    if (!Array.isArray(confirmations)) throw new Error('Не удалось получить список запросов.');
    if (!confirmations.length) {
      area.innerHTML = '<p class="muted">Сейчас нет запросов на подтверждение.</p>';
      return;
    }
    area.innerHTML = `
      <div class="row">
        <span class="muted">${confirmations.length} шт.</span>
        <div>
          <button class="btn-green" id="allowAll">Принять все</button>
          <button class="btn-red" id="cancelAll">Отклонить все</button>
        </div>
      </div>
      <div class="confs" id="confList"></div>`;
    const listEl = area.querySelector('#confList');
    confirmations.forEach((c) => listEl.appendChild(renderConf(id, c)));
    area.querySelector('#allowAll').addEventListener('click', () => actAll(id, confirmations, true));
    area.querySelector('#cancelAll').addEventListener('click', () => actAll(id, confirmations, false));
  } catch (e) {
    if (!area.isConnected || selectedId !== id) return;
    area.innerHTML = `<p class="warn">${escapeHtml(e.message)}</p>
      <button class="btn" id="retryConf" style="margin-top:10px">Повторить</button>`;
    const r = area.querySelector('#retryConf');
    if (r) r.addEventListener('click', () => loadConfirmations(id));
  } finally {
    refresh.disabled = false;
    area.removeAttribute('aria-busy');
  }
}

function renderConf(accId, c) {
  const div = document.createElement('div');
  div.className = 'conf';
  const sub = (Array.isArray(c.summary) ? c.summary.filter(Boolean).join(' · ') : c.summary) || c.typeName || '';
  div.innerHTML = `
    ${c.icon ? `<img src="${escapeAttr(c.icon)}" alt="" onerror="this.remove()">` : ''}
    <span class="request-mark">${icon('request')}</span>
    <div class="info">
      <div class="ctitle">${escapeHtml(c.headline || c.typeName || 'Подтверждение')}</div>
      <div class="csub">${escapeHtml(sub)}</div>
    </div>
    <div class="actions">
      <button class="btn-green" aria-label="Принять">${ICON_CHECK}</button>
      <button class="btn-red" aria-label="Отклонить">${ICON_X}</button>
    </div>`;
  const [allowBtn, cancelBtn] = div.querySelectorAll('button');
  allowBtn.addEventListener('click', () => actAll(accId, [c], true));
  cancelBtn.addEventListener('click', () => actAll(accId, [c], false));
  return div;
}

async function actAll(accId, confs, allow) {
  const area = $('#confArea');
  if (!area || selectedId !== accId || area.hasAttribute('aria-busy')) return;
  const controls = [$('#refreshConf'), ...area.querySelectorAll('button')];
  area.setAttribute('aria-busy', 'true');
  controls.forEach(button => button.disabled = true);
  let reload = false;
  try {
    const { ok } = await api(`/api/accounts/${encodeURIComponent(accId)}/actions/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: confs.map((c) => ({ id: c.id, nonce: c.nonce })),
        allow,
      }),
    });
    if (!area.isConnected || selectedId !== accId) return;
    if (ok) {
      toast(allow ? 'Подтверждено' : 'Отклонено');
      reload = true;
    } else {
      toast('Steam отклонил операцию');
    }
  } catch (e) {
    if (area.isConnected) toast('Ошибка: ' + e.message);
  } finally {
    area.removeAttribute('aria-busy');
    controls.forEach(button => button.disabled = false);
    if (reload) loadConfirmations(accId);
  }
}

const RING_CIRC = 2 * Math.PI * 110;

function drawTimer() {
  if (remaining === null) return;
  const ring = $('#ringProgress');
  if (ring) ring.setAttribute('stroke-dashoffset', String(RING_CIRC * (1 - remaining / 30)));
  const seconds = $('#reactorSecs');
  if (seconds) seconds.textContent = remaining + ' с';
}

let updating = false;
async function tickCodes() {
  if (!accounts.length || updating || document.hidden) return;
  updating = true;
  const snapshot = accounts;
  try {
    const data = await api('/api/codes', {signal: AbortSignal.timeout(6000)});
    if (accounts !== snapshot) return;
    if (!Array.isArray(data.codes) || !Number.isFinite(data.secondsRemaining)) throw new Error();
    document.body.classList.remove('update-failed');
    lastCodes = Object.fromEntries(data.codes.map(row => [row.id, row.code]));
    remaining = data.secondsRemaining;
    drawTimer();
  } catch {
    if (accounts !== snapshot) return;
    remaining = null;
    lastCodes = {};
    document.body.classList.add('update-failed');
    if ($('#reactorSecs')) $('#reactorSecs').textContent = '—';
    $('#ringProgress')?.setAttribute('stroke-dashoffset', String(RING_CIRC));
  } finally {
    updating = false;
    if (accounts === snapshot) {
      document.querySelectorAll('[data-code], #codeValue').forEach(el => {
        const value = lastCodes[el.dataset.code ?? selectedId] || '·····';
        if (el.textContent !== value) el.textContent = value;
      });
      if ($('#bigCode')) $('#bigCode').disabled = !lastCodes[selectedId];
    }
  }
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}
const escapeAttr = escapeHtml;

const linkOverlay = $('#linkOverlay');
const linkBody = $('#linkBody');
let linkId = null;
let linkPoll = null;
let dialogVersion = 0;
let pendingPoll = null;

$('#createBtn').addEventListener('click', openLink);
$('#linkClose').addEventListener('click', closeLink);

function openLink() {
  if (modalRoot) return;
  renderAuthStep();
  showPanel(linkOverlay);
}

function resetDialog() {
  dialogVersion++;
  pendingPoll = null;
  if (linkPoll) { clearInterval(linkPoll); linkPoll = null; }
  if (linkId) { fetch('/api/enroll/' + linkId + '/cancel', { method: 'POST' }).catch(() => {}); }
  linkId = null;
  linkBody.replaceChildren();
}

function closeLink() {
  resetDialog();
  hidePanel(linkOverlay);
}

function renderAuthStep() {
  resetDialog();
  linkBody.innerHTML = `
    <p class="muted step-intro">COXERHUB — независимое приложение. Для создания нужен аккаунт без активного мобильного Steam Guard.</p>
    <label for="linkUser">Логин Steam</label>
    <input id="linkUser" autocomplete="off" aria-describedby="userError" />
    <p id="userError" class="field-error" hidden>Укажите логин.</p>
    <label for="linkPass">Пароль</label>
    <input id="linkPass" type="password" autocomplete="off" aria-describedby="passwordError" />
    <p id="passwordError" class="field-error" hidden>Введите пароль.</p>
    <label for="linkProxy">Прокси (необязательно)</label>
    <input id="linkProxy" placeholder="HTTP или SOCKS5" />
    <div class="warn-box">После создания сохраните код восстановления (R-код). Он понадобится для отключения аутентификатора.</div>
    <button class="btn-accent full" id="linkSubmit">Войти и создать</button>`;
  $('#linkSubmit').addEventListener('click', startLink);
}

async function startLink() {
  const version = dialogVersion;
  const username = $('#linkUser').value.trim();
  const password = $('#linkPass').value;
  const proxy = $('#linkProxy').value.trim();
  if (!username || !password) {
    for (const [field, error, missing] of [['#linkUser', '#userError', !username], ['#linkPass', '#passwordError', !password]]) {
      $(error).hidden = !missing;
      $(field).setAttribute('aria-invalid', String(missing));
    }
    linkBody.querySelector('[aria-invalid="true"]').focus();
    return;
  }
  linkBody.innerHTML = spinnerBlock('Вход в Steam…');
  try {
    const { id } = await api('/api/enroll/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, proxy, skipPhone: settings.skipPhone }),
    });
    if (version !== dialogVersion) {
      if (id) fetch('/api/enroll/' + id + '/cancel', { method: 'POST' }).catch(() => {});
      return;
    }
    linkId = id;
    linkPoll = setInterval(pollLink, 1500);
  } catch (e) {
    if (version !== dialogVersion) return;
    linkBody.innerHTML = errorBlock(e.message);
    wireRetry();
  }
}

async function pollLink() {
  if (!linkId || pendingPoll !== null) return;
  const version = dialogVersion;
  pendingPoll = version;
  let state;
  try {
    ({ state } = await api('/api/enroll/' + linkId));
  } catch {
    if (version === dialogVersion) linkBody.innerHTML = spinnerBlock('Связь прервалась. Проверяем состояние…');
    return;
  } finally {
    if (version === dialogVersion) pendingPoll = null;
  }
  if (version !== dialogVersion || !state) return;
  if (state.status === 'running') {
    linkBody.innerHTML = spinnerBlock('Ожидание ответа Steam…');
    return;
  }
  if (state.status === 'awaiting') {
    clearInterval(linkPoll); linkPoll = null;
    renderPrompt(state.pending, state.notice);
    return;
  }
  if (state.status === 'done') {
    clearInterval(linkPoll); linkPoll = null;
    renderDone(state.result);
    loadAccounts();
    return;
  }
  if (state.status === 'error') {
    clearInterval(linkPoll); linkPoll = null;
    linkBody.innerHTML = errorBlock(state.error);
    wireRetry();
  }
}

function renderPrompt(pending, notice) {
  const noticeHtml = notice ? `<div class="warn">${escapeHtml(notice)}</div>` : '';
  const prompts = {
    emailCode: {
      label: 'Введите код Steam Guard из письма на вашей почте',
      input: '<input id="promptVal" autocomplete="off" placeholder="ABCDE" />',
    },
    phoneNumber: {
      label: 'На аккаунте нет телефона. Введите номер в международном формате — или оставьте пустым, чтобы привязать аутентификатор без телефона (подтверждение придёт на email).',
      input: '<input id="promptVal" autocomplete="off" placeholder="+1XXXXXXXXXX (или пусто)" />',
    },
    confirmEmailLink: {
      label: 'Steam отправил письмо для подтверждения привязки телефона. Откройте письмо, нажмите ссылку подтверждения, затем продолжите.',
      input: '',
    },
    smsCode: {
      label: 'Введите код из SMS' + (pending.hint ? ` (номер ${escapeHtml(pending.hint)})` : ''),
      input: '<input id="promptVal" autocomplete="off" placeholder="XXXXX" />',
    },
    emailAuthCode: {
      label: 'Введите код подтверждения из письма',
      input: '<input id="promptVal" autocomplete="off" placeholder="XXXXX" />',
    },
  };
  const p = prompts[pending.type] || { label: pending.type, input: '<input id="promptVal" />' };
  linkBody.innerHTML = `
    ${noticeHtml}
    <p id="stepQuestion" class="step-label">${escapeHtml(p.label)}</p>
    ${p.input}
    <button class="btn-accent full" id="promptSubmit">${
      pending.type === 'confirmEmailLink' ? 'Я подтвердил, продолжить'
      : pending.type === 'phoneNumber' ? 'Продолжить'
      : 'Отправить'}</button>`;
  const inp = $('#promptVal');
  if (inp) {
    inp.setAttribute('aria-labelledby', 'stepQuestion');
    inp.focus();
  }
  $('#promptSubmit').addEventListener('click', () => submitPrompt());
  if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submitPrompt(); });
}

async function submitPrompt() {
  const version = dialogVersion;
  const inp = $('#promptVal');
  const value = inp ? inp.value.trim() : '';
  linkBody.innerHTML = spinnerBlock('Отправка…');
  try {
    await api('/api/enroll/' + linkId + '/input', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    });
    if (version !== dialogVersion) return;
    linkPoll = setInterval(pollLink, 1500);
  } catch (e) {
    if (version !== dialogVersion) return;
    linkBody.innerHTML = errorBlock(e.message);
    wireRetry();
  }
}

function renderDone(result) {
  linkBody.innerHTML = `
    <div class="done-icon">${ICON_CHECK}</div>
    <p class="step-label">Аутентификатор создан для <b>${escapeHtml(result.accountName || result.steam64)}</b></p>
    ${result.account === null ? '<p class="warn-box err" role="alert">Файл не сохранён на этом устройстве. Не закрывайте окно, пока не запишете код восстановления.</p>' : ''}
    <div class="creds">
      <div class="cred-row">
        <span class="cred-key">Логин</span>
        <span class="cred-val" id="doneLogin">${escapeHtml(result.login || result.accountName || '—')}</span>
        <button class="cred-act" id="copyDoneLogin" aria-label="Скопировать логин">${ICON_COPY}</button>
      </div>
      <div class="cred-row">
        <span class="cred-key">Пароль</span>
        <span class="cred-val masked" id="donePass">••••••••</span>
        <button class="cred-act" id="toggleDonePass" aria-label="Показать пароль">${ICON_EYE}</button>
        <button class="cred-act" id="copyDonePass" aria-label="Скопировать пароль">${ICON_COPY}</button>
      </div>
    </div>
    <p class="muted" style="text-align:center;margin-top:8px">Логин и пароль сохранены в .maFile</p>
    <div class="rcode-box">
      <div class="rcode-label">Revocation код (сохраните!)</div>
      <div class="rcode" id="rcode">${escapeHtml(result.revocationCode || '—')}</div>
    </div>
    <p class="warn">Без этого кода снять аутентификатор будет невозможно. Запишите его в надёжном месте.</p>
    <button class="btn full" id="copyRcode">Скопировать R-код</button>
    <button class="btn-accent full" id="linkDone">Готово</button>`;
  $('#copyDoneLogin').addEventListener('click', () => {
    navigator.clipboard.writeText(result.login || result.accountName || '').then(() => toast('Логин скопирован'));
  });
  const donePass = $('#donePass');
  const toggleDone = $('#toggleDonePass');
  let doneShown = false;
  toggleDone.addEventListener('click', () => {
    doneShown = !doneShown;
    donePass.textContent = doneShown ? (result.password || '—') : '••••••••';
    donePass.classList.toggle('masked', !doneShown);
    toggleDone.innerHTML = doneShown ? ICON_EYE_OFF : ICON_EYE;
    toggleDone.setAttribute('aria-label', doneShown ? 'Скрыть пароль' : 'Показать пароль');
  });
  $('#copyDonePass').addEventListener('click', () => {
    if (!result.password) { toast('Пароль не сохранён'); return; }
    navigator.clipboard.writeText(result.password).then(() => toast('Пароль скопирован'));
  });
  $('#copyRcode').addEventListener('click', () => {
    navigator.clipboard.writeText(result.revocationCode || '').then(() => toast('R-код скопирован'));
  });
  $('#linkDone').addEventListener('click', closeLink);
}

function wireRetry() {
  const r = document.createElement('button');
  r.className = 'btn full';
  r.textContent = 'Начать заново';
  r.style.marginTop = '12px';
  r.addEventListener('click', renderAuthStep);
  linkBody.appendChild(r);
}

function spinnerBlock(text) {
  return `<div class="center-block"><span class="spinner"></span> ${escapeHtml(text)}</div>`;
}
function errorBlock(msg) {
  return `<div class="warn-box err">${escapeHtml(msg || 'Ошибка')}</div>`;
}

const settings = loadSettings();
function loadSettings() {
  const defaults = { skipPhone: false, welcome: true, winter: true, intro: true };
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem('coxerSettings') || '{}') };
  } catch {
    return defaults;
  }
}
function saveSettings() {
  try {
    localStorage.setItem('coxerSettings', JSON.stringify(settings));
    return true;
  } catch {
    toast('Настройки изменены только до перезагрузки. Хранилище браузера недоступно.');
    return false;
  }
}

const settingsOverlay = $('#settingsOverlay');
$('#settingsBtn').addEventListener('click', () => {
  $('#setWinter').checked = settings.winter;
  $('#setIntro').checked = settings.intro;
  $('#setSkipPhone').checked = settings.skipPhone;
  $('#setWelcome').checked = settings.welcome;
  showPanel(settingsOverlay);
});
$('#settingsClose').addEventListener('click', dismissPanel);
$('#setWinter').addEventListener('change', e => {
  settings.winter = e.target.checked;
  season.winter(settings.winter);
  saveSettings();
});
$('#setIntro').addEventListener('change', e => {
  settings.intro = e.target.checked;
  saveSettings();
});
$('#setSkipPhone').addEventListener('change', (e) => {
  settings.skipPhone = e.target.checked;
  if (saveSettings()) toast(settings.skipPhone ? 'Привязка телефона будет пропускаться' : 'Привязка телефона включена');
});
$('#setWelcome').addEventListener('change', (e) => {
  settings.welcome = e.target.checked;
  saveSettings();
  welcomeEl.classList.toggle('hidden', !settings.welcome);
});

const welcomeEl = $('#welcome');
function closeWelcome() {
  welcomeEl.classList.add('hidden');
}

$('#welcomeClose').addEventListener('click', closeWelcome);
$('#emptyCreate').addEventListener('click', openLink);
$('#emptyImport').addEventListener('click', () => fileInput.click());
$('#emptyState').addEventListener('dragover', e => {
  e.preventDefault();
  $('#emptyState').classList.add('drag');
});
$('#emptyState').addEventListener('dragleave', e => {
  if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.classList.remove('drag');
});
$('#emptyState').addEventListener('drop', e => {
  e.preventDefault();
  $('#emptyState').classList.remove('drag');
  readFiles([...e.dataTransfer.files]);
});
async function initialLoad() {
  const list = await loadAccounts().finally(season.settle);
  if (!list) return;
  if (history.state?.detail && selectedId) setMobileScreen(true);
  await tickCodes();
}
$('#retryLoad').addEventListener('click', initialLoad);
season.start(settings);
if (settings.welcome) welcomeEl.classList.remove('hidden');
initialLoad();
document.addEventListener('visibilitychange', tickCodes);
setInterval(tickCodes, 1000);
