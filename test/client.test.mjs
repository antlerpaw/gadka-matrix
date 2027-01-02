import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getHomeserverUrl, isMatrixUserId, isMatrixRoomId, isMatrixRoomAlias, isMatrixEventId, buildMatrixProfileUrl, buildMatrixToUrl } from '../web/client.js';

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

test('room link form submits and clears stale results and errors when edited', async () => {
  class Element {
    constructor() { this.value = ''; this.textContent = ''; this.hidden = false; this.attributes = {}; this.listeners = {}; }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; if (name === 'href') this.href = ''; }
    hasAttribute(name) { return Object.hasOwn(this.attributes, name); }
    focus() {}
    dispatch(type, event = {}) { this.listeners[type](event); }
  }
  for (const page of ['web', 'docs']) {
    const elements = Object.fromEntries(['hs', 'hs-error', 'open', 'room', 'event', 'matrix-link-error', 'matrix-link-result', 'matrix-link', 'matrix-link-form', 'user', 'user-link-error', 'user-link-result', 'user-link', 'user-link-form'].map(id => [id, new Element()]));
    globalThis.document = { getElementById: id => elements[id] };
    try {
      await import(`../${page}/client.js?form-test`);
      elements.room.value = '#gadka:matrix.example.org';
      let prevented = false;
      elements['matrix-link-form'].dispatch('submit', { preventDefault() { prevented = true; } });
      assert.equal(prevented, true);
      assert.equal(elements['matrix-link-result'].hidden, false);
      assert.match(elements['matrix-link'].href, /%23gadka/);
      elements.room.value = 'invalid';
      elements.room.dispatch('input');
      assert.equal(elements['matrix-link-result'].hidden, true);
      assert.equal(elements['matrix-link'].href, '');
      elements['matrix-link-form'].dispatch('submit', { preventDefault() {} });
      assert.ok(elements['matrix-link-error'].textContent);
      assert.equal(elements.room.attributes['aria-invalid'], 'true');
      elements.event.dispatch('input');
      assert.equal(elements['matrix-link-error'].textContent, '');
      assert.equal(elements.room.hasAttribute('aria-invalid'), false);
      elements.room.value = '!room:matrix.example.org';
      elements.event.value = '$event';
      elements['matrix-link-form'].dispatch('submit', { preventDefault() {} });
      assert.match(elements['matrix-link'].href, /%24event$/);
      elements.event.value = '$other';
      elements.event.dispatch('input');
      assert.equal(elements['matrix-link-result'].hidden, true);
      assert.equal(elements['matrix-link'].href, '');
    } finally {
      delete globalThis.document;
    }
  }
});


test('builds profile links only for valid Matrix user IDs', () => {
  assert.deepEqual(buildMatrixProfileUrl('@user:matrix.example.org'), {
    url: 'https://matrix.to/#/%40user%3Amatrix.example.org',
  });
  assert.deepEqual(buildMatrixProfileUrl('@name/part:example.org:8448'), {
    url: 'https://matrix.to/#/%40name%2Fpart%3Aexample.org%3A8448',
  });
  for (const invalid of ['', '@user', '#room:example.org', '@user:example.org?x=1', null]) {
    assert.match(buildMatrixProfileUrl(invalid).error, /valid Matrix user ID/);
  }
});

test('profile form validates, builds and clears links on both pages', async () => {
  class Element {
    constructor() { this.value = ''; this.textContent = ''; this.hidden = false; this.attributes = {}; this.listeners = {}; this.focused = false; }
    addEventListener(type, handler) { this.listeners[type] = handler; }
    setAttribute(name, value) { this.attributes[name] = value; }
    removeAttribute(name) { delete this.attributes[name]; if (name === 'href') this.href = ''; }
    focus() { this.focused = true; }
    dispatch(type, event = {}) { this.listeners[type](event); }
  }
  for (const page of ['web', 'docs']) {
    const ids = ['hs', 'hs-error', 'open', 'room', 'event', 'matrix-link-error', 'matrix-link-result', 'matrix-link', 'matrix-link-form', 'user', 'user-link-error', 'user-link-result', 'user-link', 'user-link-form'];
    const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
    const html = await readFile(new URL(`../${page}/index.html`, import.meta.url), 'utf8');
    assert.match(html, /id="user-link-result" hidden/);
    assert.match(html, /id="user-link" target="_blank" rel="noopener noreferrer"/);
    globalThis.document = { getElementById: id => elements[id] };
    try {
      await import(`../${page}/client.js?profile-test`);
      let prevented = false;
      const submit = () => elements['user-link-form'].dispatch('submit', { preventDefault() { prevented = true; } });
      submit();
      assert.equal(prevented, true);
      assert.equal(elements.user.attributes['aria-invalid'], 'true');
      assert.equal(elements.user.focused, true);
      assert.ok(elements['user-link-error'].textContent);
      elements.user.value = '  @user:matrix.example.org  ';
      elements.user.dispatch('input');
      assert.equal(elements['user-link-error'].textContent, '');
      submit();
      assert.equal(elements['user-link-result'].hidden, false);
      assert.equal(elements['user-link'].href, 'https://matrix.to/#/%40user%3Amatrix.example.org');
      elements.user.value = 'invalid';
      elements.user.dispatch('input');
      assert.equal(elements['user-link-result'].hidden, true);
      assert.equal(elements['user-link'].href, '');
      submit();
      assert.equal(elements['user-link-result'].hidden, true);
      assert.ok(elements['user-link-error'].textContent);
    } finally { delete globalThis.document; }
  }
});
