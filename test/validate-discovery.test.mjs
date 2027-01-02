import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { validateDiscovery, validateDiscoveryText } from '../scripts/validate-discovery.mjs';

const client = (url) => ({ 'm.homeserver': { base_url: url } });

test('poprawny client z opcjonalnymi usługami', () => {
  const result = validateDiscovery('client', { ...client('https://matrix.example.org'), 'm.identity_server': { base_url: 'https://identity.example.org' }, 'org.matrix.msc3575.proxy': { base_url: 'https://proxy.example.org/sync' } });
  assert.deepEqual(result, { valid: true, errors: [], warnings: [] });
});
test('poprawny server i adres IPv6', () => {
  for (const host of ['matrix.example.org:8448', '[2001:db8::1]:443']) assert.equal(validateDiscovery('server', { 'm.server': host }).valid, true);
});
test('brak base_url', () => assert.match(validateDiscovery('client', { 'm.homeserver': {} }).errors[0], /base_url/));
test('HTTP zamiast HTTPS', () => assert.equal(validateDiscovery('client', client('http://matrix.example.org')).valid, false));
test('niepoprawny port lub host delegacji', () => {
  for (const value of ['matrix.example.org:0', 'matrix.example.org:65536', 'matrix.example.org:x', 'matrix.example.org', '[:::]:443', 'bad..host:443']) assert.equal(validateDiscovery('server', { 'm.server': value }).valid, false, value);
});
test('niepoprawny JSON', () => assert.match(validateDiscoveryText('client', '{').errors[0], /JSON/));
test('dodatkowe pola generują ostrzeżenia', () => {
  const result = validateDiscovery('client', { ...client('https://matrix.example.org'), extra: true });
  assert.equal(result.valid, true);
  assert.match(result.warnings[0], /extra/);
});
test('końcowy ukośnik generuje ostrzeżenie', () => {
  const result = validateDiscovery('client', client('https://matrix.example.org/'));
  assert.equal(result.valid, true);
  assert.match(result.warnings[0], /ukośnik/);
});
test('ścieżki i składniki adresu homeservera są niedozwolone', () => {
  for (const url of ['https://matrix.example.org/path', 'https://matrix.example.org/a/..', 'https://u:p@matrix.example.org', 'https://matrix.example.org?q=1', 'https://matrix.example.org#x']) assert.equal(validateDiscovery('client', client(url)).valid, false, url);
});
test('niepoprawna opcjonalna usługa i nieobiektowy dokument', () => {
  assert.equal(validateDiscovery('client', { ...client('https://matrix.example.org'), 'm.identity_server': {} }).valid, false);
  assert.equal(validateDiscovery('client', []).valid, false);
});
test('CLI zwraca JSON i właściwe kody wyjścia', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'gadka-validate-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'client');
  const script = new URL('../scripts/validate-discovery.mjs', import.meta.url).pathname;
  await writeFile(file, JSON.stringify(client('https://matrix.example.org/')));
  let run = spawnSync(process.execPath, [script, '--json', 'client', file], { encoding: 'utf8' });
  assert.equal(run.status, 0);
  assert.equal(JSON.parse(run.stdout).warnings.length, 1);
  await writeFile(file, '{');
  run = spawnSync(process.execPath, [script, 'client', file, '--json'], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.equal(JSON.parse(run.stdout).valid, false);
  run = spawnSync(process.execPath, [script, '--json'], { encoding: 'utf8' });
  assert.equal(run.status, 1);
  assert.match(JSON.parse(run.stdout).errors[0], /Użycie/);
});
