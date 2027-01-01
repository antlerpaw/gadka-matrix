import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { validate } from '../scripts/check-config.mjs';

const source = path.resolve(import.meta.dirname, '..');

async function fixture(t) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'gadka-config-'));
  await cp(source, dir, { recursive: true, filter: (name) => !name.includes(`${path.sep}.git`) });
  t.after(() => rm(dir, { recursive: true, force: true }));
  return {
    dir,
    read: (file) => readFile(path.join(dir, file), 'utf8'),
    write: (file, value) => writeFile(path.join(dir, file), value),
  };
}

test('valid checked-in example configuration passes and identifies itself as an example', async (t) => {
  const f = await fixture(t);
  assert.match(await validate(f.dir), /valid.*matrix\.example\.org.*example configuration/i);
});

test('malformed client JSON fails with the file name', async (t) => {
  const f = await fixture(t);
  await f.write('web/config.json', '{bad');
  await assert.rejects(validate(f.dir), /web\/config\.json is malformed JSON/);
});

test('placeholder example.org in a production client config fails', async (t) => {
  const f = await fixture(t);
  await f.write('web/config.json', (await f.read('web/config.json')).replaceAll('matrix.example.org', 'matrix.real.org'));
  await assert.rejects(validate(f.dir), /example\.org placeholder.*remains.*configured server is matrix\.real\.org/);
});

test('different client and docs homeserver names fail', async (t) => {
  const f = await fixture(t);
  await f.write('docs/config.json', (await f.read('docs/config.json')).replaceAll('matrix.example.org', 'other.net'));
  await assert.rejects(validate(f.dir), /server_name .* does not match/);
});

test('HTTP client homeserver URLs fail', async (t) => {
  const f = await fixture(t);
  await f.write('web/config.json', (await f.read('web/config.json')).replace('https://', 'http://'));
  await assert.rejects(validate(f.dir), /base_url must use https/);
});

for (const [part, expected] of [
  ['https://user:secret@matrix.example.org', /base_url must not contain credentials/],
  ['https://matrix.example.org?token=private', /base_url must not contain a query string/],
  ['https://matrix.example.org#private', /base_url must not contain a fragment/],
]) {
  test(`client homeserver URL rejects ${expected.source}`, async (t) => {
    const f = await fixture(t);
    await f.write('web/config.json', (await f.read('web/config.json')).replace('https://matrix.example.org', part));
    await assert.rejects(validate(f.dir), expected);
  });
}

test('URL host and declared server name must match', async (t) => {
  const f = await fixture(t);
  await f.write('web/config.json', (await f.read('web/config.json')).replace('"server_name":"matrix.example.org"', '"server_name":"wrong.example.org"'));
  await assert.rejects(validate(f.dir), /base_url host matrix\.example\.org does not match server_name wrong\.example\.org/);
});

test('inline client discovery must match the client server name', async (t) => {
  const f = await fixture(t);
  await f.write('nixos/module.nix', (await f.read('nixos/module.nix')).replace('https://${cfg.serverName}', 'http://${cfg.serverName}'));
  await assert.rejects(validate(f.dir), /client discovery base_url must use https/);
});

test('inline client discovery rejects credentials, query, and fragment components', async (t) => {
  const f = await fixture(t);
  const module = await f.read('nixos/module.nix');
  await f.write('nixos/module.nix', module.replace('https://${cfg.serverName}', 'https://user:secret@${cfg.serverName}?token=private#fragment'));
  await assert.rejects(validate(f.dir), /client discovery base_url must not contain credentials/);
});

test('missing client discovery endpoint fails instead of being skipped', async (t) => {
  const f = await fixture(t);
  const module = await f.read('nixos/module.nix');
  await f.write('nixos/module.nix', module.replace(/locations\."\/.well-known\/matrix\/client"\.extraConfig = ''[\s\S]*?'';/, ''));
  await assert.rejects(validate(f.dir), /nixos\/module\.nix client discovery endpoint is missing/);
});

test('missing server discovery endpoint fails instead of being skipped', async (t) => {
  const f = await fixture(t);
  const module = await f.read('nixos/module.nix');
  await f.write('nixos/module.nix', module.replace(/locations\."\/.well-known\/matrix\/server"\.extraConfig = ''[\s\S]*?'';/, ''));
  await assert.rejects(validate(f.dir), /nixos\/module\.nix server discovery endpoint is missing/);
});

test('web and docs page domains must agree with configured homeserver', async (t) => {
  const f = await fixture(t);
  await f.write('docs/index.html', (await f.read('docs/index.html')).replaceAll('matrix.example.org', 'other.example.org'));
  await assert.rejects(validate(f.dir), /example\.org placeholder.*configured server/);
});
