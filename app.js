// ZU Projects — application entry point: header behaviour and routing.

import { initRouter, parseRoute } from './js/router.js';
import { clear } from './js/dom.js';
import { renderHome } from './js/views/home.js';
import { renderProject } from './js/views/project.js';
import { renderFeedback } from './js/views/feedback.js';
import { renderNotFound } from './js/views/notfound.js';

const appRoot = document.getElementById('app');
let cleanup = null;
let currentKey = null;

function scrollToHash() {
  if (!location.hash) return false;
  const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (!target) return false;
  target.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  return true;
}

function updateNavigation(route) {
  document.querySelectorAll('[data-nav]').forEach((link) => {
    const current = link.dataset.nav === route.name;
    if (current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  closeMenu();
}

function handleRoute() {
  const route = parseRoute();
  const key = `${route.name}:${route.slug || ''}:${route.name === 'feedback' ? location.search : ''}`;
  if (key === currentKey) {
    scrollToHash();
    return;
  }
  currentKey = key;
  if (cleanup) cleanup();
  clear(appRoot);

  const views = { home: renderHome, project: renderProject, feedback: renderFeedback, notfound: renderNotFound };
  cleanup = views[route.name](appRoot, route);
  updateNavigation(route);
  if (!scrollToHash()) window.scrollTo(0, 0);
}

// --- Mobile menu --------------------------------------------------------------
const menuButton = document.getElementById('menu-toggle');
const menu = document.getElementById('site-nav');

function closeMenu() {
  menu.classList.remove('is-open');
  menuButton.setAttribute('aria-expanded', 'false');
}
menuButton.addEventListener('click', () => {
  const open = menu.classList.toggle('is-open');
  menuButton.setAttribute('aria-expanded', String(open));
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && menu.classList.contains('is-open')) {
    closeMenu();
    menuButton.focus();
  }
});

document.getElementById('year').textContent = String(new Date().getFullYear());

initRouter(handleRoute);
handleRoute();
