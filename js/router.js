// Minimal History-API router. Links with the `data-link` attribute are
// handled client-side; everything else behaves like a normal link.

let onChange = () => {};

export const BASE_PATH = (() => {
  const first = location.pathname.split('/').filter(Boolean)[0];
  return first === 'zaeemuddin-zu-modrinth-' ? '/zaeemuddin-zu-modrinth-' : '';
})();

export function siteUrl(path = '/') {
  if (!BASE_PATH) return path;
  if (path === '/') return `${BASE_PATH}/`;
  return `${BASE_PATH}${path.startsWith('/') ? path : `/${path}`}`;
}

function appPathname() {
  if (BASE_PATH && location.pathname === BASE_PATH) return '/';
  if (BASE_PATH && location.pathname.startsWith(`${BASE_PATH}/`)) {
    return location.pathname.slice(BASE_PATH.length) || '/';
  }
  return location.pathname;
}

export function parseRoute() {
  const parts = appPathname().split('/').filter(Boolean);
  if (parts.length === 0) return { name: 'home' };
  if (parts[0] === 'project' && parts[1]) return { name: 'project', slug: decodeURIComponent(parts[1]) };
  if (parts[0] === 'feedback' && parts.length === 1) return { name: 'feedback' };
  return { name: 'notfound' };
}

export function navigate(url, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  onChange();
}

export function initRouter(handler) {
  onChange = handler;
  window.addEventListener('popstate', () => onChange());
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[data-link]');
    if (!link) return;
    event.preventDefault();
    navigate(link.getAttribute('href'));
  });
}
