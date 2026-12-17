import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

test('local HTTP API', { timeout: 20000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'coxerhub-http-'));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server.js', import.meta.url))], {
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', COXER_VAULT_DIR: dir },
    windowsHide: true
  });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = once(child, 'exit');
      child.kill();
      await exit;
    }
    await rm(dir, { recursive: true, force: true });
  });
  let log = '';
  let base;
  for await (const chunk of child.stdout) {
    log += chunk;
    base = log.match(/http:\/\/127\.0\.0\.1:\d+\s/)?.[0].trim();
    if (base) break;
  }
  assert.ok(base, 'Server did not start');
  const send = async (path, method, status, body) => {
    const response = await fetch(base + path, { method, body, headers: { 'Content-Type': 'application/json' } });
    assert.equal(response.status, status);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.match(response.headers.get('content-type'), /application\/json/);
    const result = await response.json();
    if (status >= 400) assert.match(result.error, /[а-яё]/i);
    return result;
  };
  await t.test('bad requests have actionable JSON responses', async () => {
    for (const body of ['{', '{}', '{"files":[]}', '{"files":[null]}', '{"files":[{"name":"test"}]}']) {
      await send('/api/accounts/import', 'POST', 400, body);
    }
    await send('/api/accounts/import', 'POST', 413, JSON.stringify({ text: 'a'.repeat(5 * 1024 * 1024) }));
    await send('/api/unknown', 'GET', 404);
  });
  await t.test('a missing row cannot be reported as successfully removed', async () => {
    const result = await send('/api/accounts/missing', 'DELETE', 404);
    assert.equal(result.ok, false);
    assert.deepEqual(await send('/api/accounts', 'GET', 200), { accounts: [] });
  });
});
