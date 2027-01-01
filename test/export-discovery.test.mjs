import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { buildDiscovery, exportDiscovery, writeDiscovery } from '../scripts/export-discovery.mjs';

const example = {
  default_server_config: {
    'm.homeserver': {
      server_name: 'matrix.example.org',
      base_url: 'https://matrix.example.org',
    },
  },
};

test('exports client and server discovery JSON from the checked-in client config', async () => {
  const config = JSON.parse(await readFile(new URL('../web/config.json', import.meta.url), 'utf8'));
  assert.deepEqual(await exportDiscovery(), {
    client: { 'm.homeserver': { base_url: config.default_server_config['m.homeserver'].base_url } },
    server: { 'm.server': `${config.default_server_config['m.homeserver'].server_name}:443` },
  });
});

test('preserves a configured homeserver path and explicit federation port', () => {
  const result = buildDiscovery({
    default_server_config: { 'm.homeserver': { server_name: 'matrix.example.org:8448', base_url: 'https://matrix.example.org:8448/_matrix/' } },
  });
  assert.deepEqual(result, {
    client: { 'm.homeserver': { base_url: 'https://matrix.example.org:8448/_matrix' } },
    server: { 'm.server': 'matrix.example.org:8448' },
  });
});

for (const [label, mutate, message] of [
  ['missing homeserver', (config) => { config.default_server_config = {}; }, /missing default_server_config/],
  ['invalid server name', (config) => { config.default_server_config['m.homeserver'].server_name = 'bad host'; }, /invalid homeserver server_name/],
  ['out of range server port', (config) => { config.default_server_config['m.homeserver'].server_name = 'matrix.example.org:70000'; }, /invalid homeserver server_name/],
  ['HTTP base URL', (config) => { config.default_server_config['m.homeserver'].base_url = 'http://matrix.example.org'; }, /must use HTTPS/],
  ['mismatched base URL host', (config) => { config.default_server_config['m.homeserver'].base_url = 'https://other.example.org'; }, /does not match server_name/],
  ['mismatched base URL port', (config) => { config.default_server_config['m.homeserver'].base_url = 'https://matrix.example.org:8449'; }, /does not match server_name port/],
  ['URL credentials', (config) => { config.default_server_config['m.homeserver'].base_url = 'https://user:pass@matrix.example.org'; }, /without credentials/],
  ['URL query', (config) => { config.default_server_config['m.homeserver'].base_url = 'https://matrix.example.org?token=x'; }, /without credentials/],
]) {
  test(`rejects ${label}`, () => {
    const config = structuredClone(example);
    mutate(config);
    assert.throws(() => buildDiscovery(config), message);
  });
}

test('reports invalid input files clearly', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'gadka-discovery-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'config.json');
  await writeFile(file, '{bad');
  await assert.rejects(exportDiscovery(file), /cannot read valid JSON/);
});

test('writes both deployable well-known endpoints and replaces existing content', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'gadka-well-known-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const matrixDir = path.join(dir, '.well-known', 'matrix');
  await mkdir(matrixDir, { recursive: true });
  await writeFile(path.join(matrixDir, 'client'), 'stale');
  const paths = await writeDiscovery(buildDiscovery(example), dir);
  assert.deepEqual(paths, [path.join(matrixDir, 'client'), path.join(matrixDir, 'server')]);
  assert.deepEqual(JSON.parse(await readFile(paths[0], 'utf8')), { 'm.homeserver': { base_url: 'https://matrix.example.org' } });
  assert.deepEqual(JSON.parse(await readFile(paths[1], 'utf8')), { 'm.server': 'matrix.example.org:443' });
  assert.match(await readFile(paths[0], 'utf8'), /\n$/);
});

test('rejects incomplete discovery and missing output directory argument', async () => {
  await assert.rejects(writeDiscovery({ client: {} }, '/tmp/gadka-out'), /brak poprawnych danych discovery/);
  const cli = spawnSync(process.execPath, [new URL('../scripts/export-discovery.mjs', import.meta.url).pathname, '--write'], { encoding: 'utf8' });
  assert.notEqual(cli.status, 0);
  assert.match(cli.stderr, /użycie: node scripts\/export-discovery\.mjs --write KATALOG/);
});

test('reports output path write failures in Polish', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'gadka-well-known-file-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const blocked = path.join(dir, 'file');
  await writeFile(blocked, 'not a directory');
  await assert.rejects(writeDiscovery(buildDiscovery(example), blocked), /nie udało się zapisać plików discovery/);
});
