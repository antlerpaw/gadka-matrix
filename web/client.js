export function getHomeserverUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return { error: 'Enter a homeserver URL.' };
  let url;
  try { url = new URL(value.trim()); }
  catch { return { error: 'Enter a valid HTTPS URL, such as https://matrix.example.org.' }; }
  if (url.protocol !== 'https:') return { error: 'The homeserver URL must use HTTPS.' };
  if (!url.hostname || url.username || url.password || url.search || url.hash) {
    return { error: 'Use a homeserver URL without credentials, a query, or a fragment.' };
  }
  return { url: url.origin + url.pathname.replace(/\/+$/, '') };
}

const serverNamePattern = /^(?:\[[0-9a-f:.]+\]|[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::[1-9][0-9]{0,4})?$/i;
const localpartPattern = /^[a-z0-9._=/-]+$/i;

function splitMatrixId(value, sigil) {
  if (typeof value !== 'string' || value.length < 4 || value[0] !== sigil) return null;
  const colon = value.indexOf(':', 1);
  if (colon < 2 || colon === value.length - 1) return null;
  const localpart = value.slice(1, colon);
  const serverName = value.slice(colon + 1);
  if (!localpartPattern.test(localpart) || !serverNamePattern.test(serverName)) return null;
  const portMatch = serverName.match(/:(\d+)$/);
  if (portMatch && Number(portMatch[1]) > 65535) return null;
  return { localpart, serverName };
}

export function isMatrixUserId(value) {
  return splitMatrixId(value, '@') !== null;
}

export function isMatrixRoomId(value) {
  return splitMatrixId(value, '!') !== null;
}

export function isMatrixRoomAlias(value) {
  return splitMatrixId(value, '#') !== null;
}

export function isMatrixEventId(value) {
  return typeof value === 'string' && /^\$[a-z0-9._~/-]+(?::[a-z0-9.-]+(?::[1-9][0-9]{0,4})?)?$/i.test(value);
}

export function buildMatrixProfileUrl(user) {
  if (!isMatrixUserId(user)) return { error: 'Enter a valid Matrix user ID.' };
  return { url: `https://matrix.to/#/${encodeURIComponent(user)}` };
}

export function buildMatrixToUrl({ room, event } = {}) {
  const roomId = isMatrixRoomId(room) ? room : isMatrixRoomAlias(room) ? room : null;
  if (!roomId) return { error: 'Enter a valid Matrix room ID or room alias.' };
  if (event !== undefined && !isMatrixEventId(event)) return { error: 'Enter a valid Matrix event ID.' };
  const encodeId = (id) => encodeURIComponent(id).replace(/%21/gi, '!');
  const path = `https://matrix.to/#/${encodeId(roomId)}${event === undefined ? '' : `/${encodeId(event)}`}`;
  return { url: path };
}

if (typeof document !== 'undefined') {
  const hsInput = document.getElementById('hs');
  const hsError = document.getElementById('hs-error');
  const elementWelcome = 'https://app.element.io/#/welcome?hs_url=';

  function openElement() {
    const result = getHomeserverUrl(hsInput.value);
    if (result.error) {
      hsError.textContent = result.error;
      hsInput.setAttribute('aria-invalid', 'true');
      hsInput.focus();
      return;
    }
    hsError.textContent = '';
    hsInput.removeAttribute('aria-invalid');
    location.href = elementWelcome + encodeURIComponent(result.url);
  }

  document.getElementById('open').addEventListener('click', openElement);
  hsInput.addEventListener('input', () => {
    if (hsInput.hasAttribute('aria-invalid')) {
      hsError.textContent = '';
      hsInput.removeAttribute('aria-invalid');
    }
  });
  hsInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') openElement();
  });

  const userInput = document.getElementById('user');
  const userError = document.getElementById('user-link-error');
  const userResult = document.getElementById('user-link-result');
  const userLink = document.getElementById('user-link');
  document.getElementById('user-link-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const result = buildMatrixProfileUrl(userInput.value.trim());
    if (result.error) {
      userError.textContent = result.error;
      userInput.setAttribute('aria-invalid', 'true');
      userResult.hidden = true;
      userLink.removeAttribute('href');
      userInput.focus();
      return;
    }
    userError.textContent = '';
    userInput.removeAttribute('aria-invalid');
    userLink.href = result.url;
    userResult.hidden = false;
  });
  userInput.addEventListener('input', () => {
    userResult.hidden = true;
    userLink.removeAttribute('href');
    userError.textContent = '';
    userInput.removeAttribute('aria-invalid');
  });

  const roomInput = document.getElementById('room');
  const eventInput = document.getElementById('event');
  const matrixError = document.getElementById('matrix-link-error');
  const matrixResult = document.getElementById('matrix-link-result');
  const matrixLink = document.getElementById('matrix-link');
  function updateMatrixLink() {
    const room = roomInput.value.trim();
    const event = eventInput.value.trim();
    const result = buildMatrixToUrl({ room, ...(event ? { event } : {}) });
    if (result.error) {
      matrixError.textContent = result.error;
      roomInput.setAttribute('aria-invalid', String(!isMatrixRoomId(room) && !isMatrixRoomAlias(room)));
      eventInput.setAttribute('aria-invalid', String(Boolean(event) && !isMatrixEventId(event)));
      matrixResult.hidden = true;
      matrixLink.removeAttribute('href');
      return;
    }
    matrixError.textContent = '';
    roomInput.removeAttribute('aria-invalid');
    eventInput.removeAttribute('aria-invalid');
    matrixLink.href = result.url;
    matrixResult.hidden = false;
  }
  document.getElementById('matrix-link-form').addEventListener('submit', (event) => {
    event.preventDefault();
    updateMatrixLink();
  });
  for (const input of [roomInput, eventInput]) {
    input.addEventListener('input', () => {
      matrixResult.hidden = true;
      matrixLink.removeAttribute('href');
      matrixError.textContent = '';
      roomInput.removeAttribute('aria-invalid');
      eventInput.removeAttribute('aria-invalid');
    });
  }
}
