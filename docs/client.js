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
}
