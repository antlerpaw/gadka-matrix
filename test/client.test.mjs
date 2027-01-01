import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getHomeserverUrl } from '../web/client.js';

test('accepts and normalizes a secure homeserver URL', () => {
  assert.deepEqual(getHomeserverUrl('  https://matrix.example.org/  '), { url: 'https://matrix.example.org' });
  assert.deepEqual(getHomeserverUrl('https://matrix.example.org/_matrix/'), { url: 'https://matrix.example.org/_matrix' });
});

for (const [value, message] of [
  ['', /Enter a homeserver URL/],
  ['   ', /Enter a homeserver URL/],
  ['matrix.example.org', /valid HTTPS URL/],
  ['https://', /valid HTTPS URL/],
  ['http://matrix.example.org', /must use HTTPS/],
  ['https://user:secret@matrix.example.org', /without credentials/],
  ['https://matrix.example.org?token=secret', /without credentials/],
  ['https://matrix.example.org/#room', /without credentials/],
  [null, /Enter a homeserver URL/],
]) {
  test(`rejects unsafe or malformed homeserver input: ${String(value)}`, () => {
    assert.match(getHomeserverUrl(value).error, message);
  });
}

test('both published pages load their matching client module', async () => {
  for (const page of ['web', 'docs']) {
    const html = await readFile(new URL(`../${page}/index.html`, import.meta.url), 'utf8');
    const client = await readFile(new URL(`../${page}/client.js`, import.meta.url), 'utf8');
    assert.match(html, /<script type="module" src="client\.js"><\/script>/);
    assert.match(client, /export function getHomeserverUrl/);
  }
});
