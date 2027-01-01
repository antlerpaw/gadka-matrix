import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getHomeserverUrl, isMatrixUserId, isMatrixRoomId, isMatrixRoomAlias, isMatrixEventId, buildMatrixToUrl } from '../web/client.js';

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
    assert.match(client, /export function buildMatrixToUrl/);
    assert.match(html, /id="open-matrix-link"/);
    assert.match(html, /id="matrix-link-error"/);
    assert.match(client, /function updateMatrixLink\(\)/);
    assert.match(client, /matrixLink\.removeAttribute\('href'\)/);
  }
});

test('matrix link form exposes the default room and safe external link attributes', async () => {
  for (const page of ['web', 'docs']) {
    const html = await readFile(new URL(`../${page}/index.html`, import.meta.url), 'utf8');
    assert.match(html, /id="room"[^>]*value="#gadka:matrix\.example\.org"/);
    assert.match(html, /id="event"/);
    assert.match(html, /target="_blank" rel="noopener noreferrer"/);
    assert.match(html, /id="matrix-link-result" hidden/);
  }
});

test('validates Matrix user, room, alias and event identifiers', () => {
  assert.equal(isMatrixUserId('@alice:matrix.example.org'), true);
  assert.equal(isMatrixRoomId('!room-1:matrix.example.org:8448'), true);
  assert.equal(isMatrixRoomAlias('#gadka:matrix.example.org'), true);
  assert.equal(isMatrixEventId('$event_1:matrix.example.org'), true);
  assert.equal(isMatrixEventId('$opaque-event'), true);
  for (const invalid of ['', '@:example.org', '@alice', '@alice:bad host', '@alice:example.org:0', '!room:example.org:70000']) {
    assert.equal(isMatrixUserId(invalid), false, invalid);
    assert.equal(isMatrixRoomId(invalid), false, invalid);
    assert.equal(isMatrixRoomAlias(invalid), false, invalid);
  }
  assert.equal(isMatrixEventId('$bad event'), false);
  assert.equal(isMatrixEventId(null), false);
});

test('builds encoded matrix.to room and event links', () => {
  assert.deepEqual(buildMatrixToUrl({ room: '#gadka:matrix.example.org' }), {
    url: 'https://matrix.to/#/%23gadka%3Amatrix.example.org',
  });
  assert.deepEqual(buildMatrixToUrl({ room: '!room:matrix.example.org', event: '$event:matrix.example.org' }), {
    url: 'https://matrix.to/#/!room%3Amatrix.example.org/%24event%3Amatrix.example.org',
  });
  assert.match(buildMatrixToUrl({ room: '#gadka:matrix.example.org?x=1' }).error, /valid Matrix room/);
  assert.match(buildMatrixToUrl({ room: '!room:matrix.example.org', event: '$bad event' }).error, /valid Matrix event/);
});
