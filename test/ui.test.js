import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { JSDOM } from 'jsdom';

const source = name => readFile(new URL('../public/' + name, import.meta.url), 'utf8');
const html = await source('index.html');
const scripts = await Promise.all(['ui.js', 'season.js', 'app.js'].map(async filename => new Script(await source(filename), { filename })));
const row = { id: 'one', accountName: 'Север' };
const other = { id: 'two', accountName: 'Запад' };
const sample = { name: 'example.json', size: 2, text: async () => '{}' };
const settle = () => new Promise(resolve => setImmediate(resolve));

async function setup(t, list = [], { settings, skipIntro = true, reduced = false } = {}) {
  const dom = new JSDOM(html, { url: 'http://localhost/', runScripts: 'outside-only', pretendToBeVisual: true });
  const { window } = dom;
  t.after(() => window.close());
  const $ = selector => window.document.querySelector(selector);
  const data = { list, reads: 0, uploads: 0, busy: false, results: [{ ok: true, account: row }] };
  if (settings) window.localStorage.setItem('coxerSettings', JSON.stringify(settings));
  window.matchMedia = query => ({ matches: reduced && query.includes('prefers-reduced-motion'), addEventListener() {} });
  window.HTMLElement.prototype.scrollIntoView = () => {};
  window.AbortSignal = AbortSignal;
  window.setInterval = () => 0;
  window.fetch = async (url, opts = {}) => {
    if (url === '/api/accounts') {
      data.reads++;
      if (data.failRead) throw new Error();
      return Response.json({ accounts: data.list });
    }
    if (url === '/api/codes') {
      if (data.offline) throw new Error();
      return Response.json({ codes: data.list.map(a => ({ id: a.id, code: 'DEMO' })), secondsRemaining: 15 });
    }
    if (url === '/api/accounts/import') {
      data.uploads++;
      data.busy = $('#dropzone').disabled && $('#emptyImport').disabled;
      return Response.json({ results: data.results });
    }
    if (opts.method === 'DELETE') return Response.json({ ok: false });
    throw new Error('Unexpected request');
  };
  for (const script of scripts) script.runInContext(dom.getInternalVMContext());
  await settle();
  if (skipIntro) $('#skipIntro').click();
  return { window, $, data };
}

test('import verifies the row on retry without sending the file again', async t => {
  const { window, $, data } = await setup(t);
  await Promise.all([window.readFiles([sample]), window.readFiles([sample])]);
  assert.equal(data.uploads, 1);
  assert.equal(data.busy, true);
  assert.equal($('#emptyImport').disabled, false);
  assert.match($('#noticeText').textContent, /не подтверждён/);
  assert.equal($('#toast').classList.contains('show'), false);
  $('#noticeRetry').click();
  await settle();
  assert.equal($('#notice').hidden, false);
  data.list = [row];
  $('#noticeRetry').click();
  await settle();
  assert.equal($('#notice').hidden, true);
  assert.equal($('.acct.active .name').textContent, row.accountName);
  assert.equal($('#toast').textContent, 'Импортировано: 1');
  assert.equal(data.uploads, 1);
});

test('a failed refresh keeps previous rows, retry clears the filter and selects the imported row', async t => {
  const { window, $, data } = await setup(t, [other]);
  $('#acctSearch').value = 'запад';
  $('#acctSearch').dispatchEvent(new window.Event('input'));
  data.failRead = true;
  await window.readFiles([sample]);
  assert.equal($('.acct.active .name').textContent, other.accountName);
  assert.equal($('#loadError').hidden, true);
  assert.match($('#noticeText').textContent, /проверить импорт/);
  data.failRead = false;
  data.list = [other, row];
  $('#noticeRetry').click();
  await settle();
  assert.equal($('#acctSearch').value, '');
  assert.equal($('.acct-title').textContent, row.accountName);
  assert.equal(data.uploads, 1);
});

test('partial success and unreadable files remain visible and release both buttons', async t => {
  const { window, $, data } = await setup(t);
  data.results.push({ ok: false, error: 'Ошибка чтения' });
  data.list = [row];
  await window.readFiles([sample, sample]);
  assert.match($('#noticeText').textContent, /файлов: 1/);
  await window.readFiles([{ ...sample, text: async () => { throw new Error(); } }]);
  assert.match($('#noticeText').textContent, /прочитать файл/);
  assert.equal($('#dropzone').disabled, false);
  assert.equal($('#emptyImport').disabled, false);
  assert.equal(data.uploads, 1);
});

test('pasting into a search box does not trigger import', async t => {
  const { window, $, data } = await setup(t, [row]);
  const paste = new window.Event('paste', { bubbles: true });
  paste.clipboardData = { getData: () => '{}' };
  $('#acctSearch').dispatchEvent(paste);
  await settle();
  assert.equal(data.uploads, 0);
});

test('the last response cannot overwrite a more recent list', async t => {
  const { window, $ } = await setup(t);
  let release;
  window.fetch = () => new Promise(resolve => { release = resolve; });
  const older = window.loadAccounts();
  window.fetch = async () => Response.json({ accounts: [other] });
  await window.loadAccounts();
  release(Response.json({ accounts: [row] }));
  await older;
  assert.equal($('.acct-title').textContent, other.accountName);
});

test('a rejected removal leaves the selected entry visible', async t => {
  const { window, $ } = await setup(t, [row]);
  const removal = window.removeAccount(row.id);
  assert.equal(window.document.activeElement, $('#questionCancel'));
  $('#questionOk').click();
  await removal;
  assert.match($('#noticeText').textContent, /не подтвердил удаление/);
  assert.equal($('.acct.active .name').textContent, row.accountName);
});

test('an offline update clears stale values until the connection returns', async t => {
  const { window, $, data } = await setup(t, [row]);
  assert.equal($('#codeValue').textContent, 'DEMO');
  data.offline = true;
  await window.tickCodes();
  assert.equal($('#bigCode').disabled, true);
  assert.equal($('#codeValue').textContent, '·····');
  assert.equal($('.mini-code').textContent, '·····');
  data.offline = false;
  await window.tickCodes();
  assert.equal($('#bigCode').disabled, false);
  assert.equal($('#codeValue').textContent, 'DEMO');
});

test('a late response cannot overwrite the next detail panel', async t => {
  const { window, $ } = await setup(t, [{ ...row, hasSession: true }, { ...other, hasSession: true }]);
  let release;
  window.fetch = () => new Promise(resolve => { release = resolve; });
  const pending = window.loadConfirmations(row.id);
  assert.equal($('#refreshConf').disabled, true);
  window.selectAccount(other.id);
  window.fetch = async () => Response.json({ actions: [] });
  await window.loadConfirmations(other.id);
  release(Response.json({ actions: [{ headline: 'Устаревший результат' }] }));
  await pending;
  assert.equal($('.acct-title').textContent, other.accountName);
  assert.match($('#confArea').textContent, /нет запросов/);
  assert.equal($('#refreshConf').disabled, false);
});

test('closing a dialog discards unfinished fields and restores focus', async t => {
  const { window, $ } = await setup(t);
  $('#emptyCreate').focus();
  $('#emptyCreate').click();
  $('#linkUser').value = 'example';
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal($('#linkBody').childElementCount, 0);
  assert.equal(window.document.activeElement, $('#emptyCreate'));
  $('#emptyCreate').click();
  assert.equal($('#linkUser').value, '');
});

test('blocked browser storage leaves settings usable for the current page', async t => {
  const { window, $ } = await setup(t);
  Object.defineProperty(window, 'localStorage', { get() { throw new Error('Unavailable'); } });
  $('#settingsBtn').click();
  $('#setWelcome').click();
  assert.equal($('#welcome').classList.contains('hidden'), true);
  assert.match($('#toast').textContent, /до перезагрузки/);
});

test('winter and the splash default to on while earlier preferences survive', async t => {
  const { window, $ } = await setup(t, [row], { settings: { welcome: false }, skipIntro: false });
  assert.ok($('body').classList.contains('booting'));
  assert.equal($('#snow').hidden, false);
  assert.ok($('.topbar .festoon svg'));
  assert.equal($('.acct-title').textContent, row.accountName);
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal($('#splash').hidden, true);
  assert.equal($('body').classList.contains('booting'), false);
  assert.ok($('#welcome').classList.contains('hidden'));
  $('#settingsBtn').click();
  assert.equal($('#setIntro').checked, true);
  $('#setWinter').click();
  assert.equal($('#snow').hidden, true);
  assert.equal($('body').classList.contains('winter'), false);
  const stored = JSON.parse(window.localStorage.getItem('coxerSettings'));
  assert.equal(stored.winter, false);
  assert.equal(stored.intro, true);
  assert.equal(stored.welcome, false);
});

test('the intro can be disabled independently of winter', async t => {
  const { $ } = await setup(t, [], { settings: { intro: false, winter: true }, skipIntro: false });
  assert.equal($('#splash').hidden, true);
  assert.equal($('#snow').hidden, false);
  assert.equal($('#emptyState').hidden, false);
});

test('reduced motion shows content as soon as the list is ready', async t => {
  const { $ } = await setup(t, [row], { reduced: true, skipIntro: false });
  assert.equal($('#splash').hidden, true);
  assert.equal($('.acct-title').textContent, row.accountName);
});
