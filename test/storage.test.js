import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'coxerhub-storage-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = join(root, 'maFiles');
  const lib = join(root, 'lib');
  await mkdir(lib);
  await writeFile(join(root, 'package.json'), '{"type":"module"}');
  await copyFile(new URL('../lib/registry.js', import.meta.url), join(lib, 'registry.js'));
  await writeFile(join(lib, 'vault.js'), `
    export const readVault = text => ({ ok: true, account: JSON.parse(text) });
  `);
  const previous = process.env.COXER_VAULT_DIR;
  process.env.COXER_VAULT_DIR = dir;
  const url = pathToFileURL(join(lib, 'registry.js'));
  try {
    const registry = await import(url.href);
    return { dir, registry };
  } finally {
    if (previous === undefined) delete process.env.COXER_VAULT_DIR;
    else process.env.COXER_VAULT_DIR = previous;
  }
}

const row = JSON.stringify({ fileName: 'row', accountName: 'example' });

test('a failed write does not create a temporary list entry', async t => {
  const { dir, registry } = await fixture(t);
  await writeFile(dir, 'unavailable');
  assert.equal(registry.saveVault(row, 'row').ok, false);
  assert.equal(registry.allAccounts().length, 0);
});

test('a failed replacement keeps the last list entry and removes the temporary file', async t => {
  const { dir, registry } = await fixture(t);
  const original = registry.saveVault(row, 'row').account;
  const target = join(dir, original.savedFile);
  await rm(target);
  await mkdir(target);
  assert.equal(registry.saveVault(row, 'row').ok, false);
  assert.equal(registry.findAccount('row'), original);
  assert.deepEqual(await readdir(dir), [original.savedFile]);
});

test('a failed move keeps the entry and a retry preserves an existing trash item', async t => {
  const { dir, registry } = await fixture(t);
  const original = registry.saveVault(row, 'row').account;
  const trash = join(dir, '.trash');
  await writeFile(trash, 'unavailable');
  assert.equal(registry.dropAccount('row'), false);
  assert.equal(registry.findAccount('row'), original);
  assert.equal(await readFile(join(dir, original.savedFile), 'utf8'), row);
  await rm(trash);
  await mkdir(trash);
  await writeFile(join(trash, original.savedFile), 'previous');
  assert.equal(registry.dropAccount('row'), true);
  assert.equal(registry.allAccounts().length, 0);
  assert.equal(await readFile(join(trash, original.savedFile), 'utf8'), 'previous');
  assert.equal(await readFile(join(trash, 'example-2.maFile'), 'utf8'), row);
  assert.equal(registry.dropAccount('row'), false);
});

test('startup counts unique entries and accepts mixed-case extensions', async t => {
  const { dir, registry } = await fixture(t);
  await mkdir(dir);
  await writeFile(join(dir, 'a.JSON'), row);
  await writeFile(join(dir, 'b.MAFILE'), row);
  assert.equal(registry.loadVaults(), 1);
  assert.equal(registry.allAccounts().length, 1);
});
