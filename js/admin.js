// ZU Projects — private admin dashboard.
//
// Authentication is real: Supabase Auth (email + password). Authorization is
// enforced by Postgres Row Level Security (see supabase/schema.sql): even with a
// valid login, a user who is not in public.admins cannot read or change any
// feedback. This page only talks to Supabase over HTTPS with the public anon
// key plus the signed-in user's own access token; no secrets live here.

import { CONFIG } from './config.js';
import { h, clear, icon } from './dom.js';
import { formatDateTime, timeAgo, titleCase } from './format.js';

const SESSION_KEY = 'zu-admin-session';
const root = document.getElementById('admin-root');
const sessionBar = document.getElementById('admin-session');
const emailLabel = document.getElementById('admin-email');
const signOutButton = document.getElementById('sign-out');

const CATEGORY_LABELS = { bug: 'Bug report', feature: 'Feature request', feedback: 'General feedback', compatibility: 'Compatibility', other: 'Other' };
const STATUS_LABELS = { pending: 'Pending', reviewing: 'Reviewing', resolved: 'Resolved' };
const STATUSES = Object.keys(STATUS_LABELS);

const supabaseUrl = CONFIG.SUPABASE_URL.replace(/\/+$/, '');
const anonKey = CONFIG.SUPABASE_ANON_KEY;

// --- Session handling -----------------------------------------------------------
function loadSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || 'null');
  } catch {
    return null;
  }
}
function saveSession(session) {
  if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else sessionStorage.removeItem(SESSION_KEY);
}
function toSession(payload, fallbackEmail = '') {
  return {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    expires_at: Date.now() + (Number(payload.expires_in) || 3600) * 1000,
    email: payload.user?.email || fallbackEmail,
  };
}

async function authRequest(path, body) {
  const response = await fetch(`${supabaseUrl}/auth/v1${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error_description || payload.msg || payload.message || 'Request failed.');
    error.status = response.status;
    throw error;
  }
  return payload;
}

async function refreshSession(session) {
  const payload = await authRequest('/token?grant_type=refresh_token', { refresh_token: session.refresh_token });
  const next = toSession(payload, session.email);
  saveSession(next);
  return next;
}

// Fetch against Supabase with the user's token; refresh once if it expired.
async function api(path, { method = 'GET', body, headers = {} } = {}) {
  let session = loadSession();
  if (!session) throw Object.assign(new Error('Signed out.'), { status: 401 });
  if (session.expires_at - Date.now() < 30_000) session = await refreshSession(session);

  const send = (token) =>
    fetch(`${supabaseUrl}${path}`, {
      method,
      headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  let response = await send(session.access_token);
  if (response.status === 401) {
    session = await refreshSession(session);
    response = await send(session.access_token);
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw Object.assign(new Error(payload.message || `Request failed (${response.status}).`), { status: response.status });
  }
  return response.status === 204 ? null : response.json();
}

async function signOut() {
  const session = loadSession();
  saveSession(null);
  if (session) {
    fetch(`${supabaseUrl}/auth/v1/logout`, { method: 'POST', headers: { apikey: anonKey, Authorization: `Bearer ${session.access_token}` } }).catch(() => {});
  }
  showLogin();
}
signOutButton.addEventListener('click', signOut);

// --- Views ------------------------------------------------------------------------
function setSignedIn(session) {
  sessionBar.hidden = !session;
  emailLabel.textContent = session?.email || '';
}

function showMessage(title, text, extra) {
  clear(root);
  root.append(h('div', { class: 'state state--page' }, icon('alert', 'icon icon--lg'), h('h1', { tabindex: '-1', text: title }), h('p', { text }), extra));
}

function showLogin(message = '') {
  setSignedIn(null);
  clear(root);
  const email = h('input', { id: 'email', class: 'input', type: 'email', required: true, autocomplete: 'username' });
  const password = h('input', { id: 'password', class: 'input', type: 'password', required: true, autocomplete: 'current-password' });
  const status = h('p', { class: 'form-status is-error', role: 'alert', text: message });
  const submit = h('button', { class: 'btn btn--primary', type: 'submit' }, 'Sign in');
  const form = h(
    'form',
    { class: 'form' },
    h('div', { class: 'field' }, h('label', { for: 'email', text: 'Email' }), email),
    h('div', { class: 'field' }, h('label', { for: 'password', text: 'Password' }), password),
    submit,
    status,
  );
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    status.textContent = '';
    try {
      const payload = await authRequest('/token?grant_type=password', { email: email.value.trim(), password: password.value });
      saveSession(toSession(payload, email.value.trim()));
      await showDashboard();
    } catch (error) {
      status.textContent = error.status === 400 ? 'Invalid email or password.' : error.message;
      submit.disabled = false;
    }
  });
  root.append(h('section', { class: 'login panel' }, h('h1', { text: 'Admin sign in' }), h('p', { class: 'muted', text: 'Private area for the site owner.' }), form));
  email.focus();
}

async function showDashboard() {
  const session = loadSession();
  if (!session) return showLogin();
  setSignedIn(session);
  clear(root);
  root.append(h('div', { class: 'page-loading', role: 'status' }, h('div', { class: 'sk sk--title' }), h('span', { class: 'sr-only', text: 'Loading…' })));

  try {
    const allowed = await api('/rest/v1/rpc/is_admin', { method: 'POST', body: {} });
    if (allowed !== true) {
      saveSession(null);
      setSignedIn(null);
      showMessage('Not authorized', 'This account is signed in but is not an administrator of this site.', h('button', { class: 'btn btn--ghost', type: 'button', onclick: () => showLogin() }, 'Back to sign in'));
      return;
    }
    const rows = await api('/rest/v1/feedback?select=*&order=created_at.desc&limit=1000');
    renderDashboard(rows);
  } catch (error) {
    if (error.status === 401 || error.status === 400) {
      saveSession(null);
      showLogin('Your session has expired. Please sign in again.');
      return;
    }
    showMessage('Could not load feedback', error.message, h('button', { class: 'btn btn--primary', type: 'button', onclick: showDashboard }, icon('refresh'), 'Try again'));
  }
}

function renderDashboard(initialRows) {
  let rows = initialRows;
  const filters = { query: '', project: 'all', category: 'all', status: 'all' };

  const search = h('input', { id: 'q', class: 'input', type: 'search', placeholder: 'Search title, details, name, email…' });
  const projectFilter = h('select', { id: 'f-project', class: 'input', 'aria-label': 'Filter by project' });
  const categoryFilter = h('select', { id: 'f-category', class: 'input', 'aria-label': 'Filter by category' }, [h('option', { value: 'all', text: 'All categories' }), ...Object.entries(CATEGORY_LABELS).map(([value, label]) => h('option', { value, text: label }))]);
  const statusFilter = h('select', { id: 'f-status', class: 'input', 'aria-label': 'Filter by status' }, [h('option', { value: 'all', text: 'All statuses' }), ...STATUSES.map((value) => h('option', { value, text: STATUS_LABELS[value] }))]);
  const reload = h('button', { class: 'btn btn--ghost', type: 'button' }, icon('refresh'), 'Refresh');
  const summary = h('div', { class: 'admin-summary' });
  const tableBody = h('tbody');
  const empty = h('div', { class: 'state', hidden: true }, icon('search', 'icon icon--lg'), h('h3', { text: 'No feedback matches these filters' }));
  const count = h('p', { class: 'result-count', role: 'status', 'aria-live': 'polite' });
  const dialog = h('dialog', { class: 'detail', 'aria-labelledby': 'detail-title' });

  const table = h(
    'div',
    { class: 'table-wrap' },
    h('table', { class: 'admin-table' }, h('thead', {}, h('tr', {}, ['Received', 'Report', 'Project', 'Category', 'Status'].map((label) => h('th', { scope: 'col', text: label })))), tableBody),
  );

  clear(root);
  root.append(
    h('div', { class: 'section__head' }, h('h1', { text: 'Feedback inbox' }), count),
    summary,
    h('div', { class: 'admin-toolbar' },
      h('div', { class: 'field field--grow' }, h('label', { for: 'q', class: 'sr-only', text: 'Search feedback' }), search),
      projectFilter, categoryFilter, statusFilter, reload),
    table,
    empty,
    dialog,
  );

  const matches = (row) => {
    if (filters.project !== 'all' && row.project_slug !== filters.project) return false;
    if (filters.category !== 'all' && row.category !== filters.category) return false;
    if (filters.status !== 'all' && row.status !== filters.status) return false;
    if (!filters.query) return true;
    const haystack = [row.title, row.description, row.name, row.contact_email, row.project_title, row.minecraft_version, row.project_version].filter(Boolean).join(' ').toLowerCase();
    return filters.query.toLowerCase().split(/\s+/).every((token) => haystack.includes(token));
  };

  function renderProjectOptions() {
    const previous = filters.project;
    const projects = new Map();
    rows.forEach((row) => projects.set(row.project_slug, row.project_title || row.project_slug));
    clear(projectFilter);
    projectFilter.append(h('option', { value: 'all', text: 'All projects' }), ...[...projects.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => h('option', { value, text: label })));
    projectFilter.value = projects.has(previous) ? previous : 'all';
    filters.project = projectFilter.value;
  }

  function renderSummary() {
    clear(summary);
    const tile = (label, value, status) =>
      h('button', { class: `stat${filters.status === status ? ' is-active' : ''}`, type: 'button', 'aria-pressed': String(filters.status === status), onclick: () => { filters.status = status; statusFilter.value = status; renderAll(); } },
        h('span', { class: 'stat__label', text: label }), h('span', { class: 'stat__value', text: String(value) }));
    summary.append(
      tile('All', rows.length, 'all'),
      ...STATUSES.map((status) => tile(STATUS_LABELS[status], rows.filter((row) => row.status === status).length, status)),
    );
  }

  function renderTable() {
    clear(tableBody);
    const visible = rows.filter(matches);
    count.textContent = `Showing ${visible.length} of ${rows.length}`;
    empty.hidden = visible.length > 0;
    table.hidden = visible.length === 0;
    for (const row of visible) {
      tableBody.append(
        h('tr', {},
          h('td', {}, h('time', { datetime: row.created_at, title: formatDateTime(row.created_at), text: timeAgo(row.created_at) }), h('span', { class: 'row-sub', text: formatDateTime(row.created_at) })),
          h('td', {}, h('button', { class: 'row-title', type: 'button', onclick: () => openDetail(row.id), text: row.title }), h('span', { class: 'row-sub', text: row.name || 'Anonymous' })),
          h('td', { text: row.project_title || row.project_slug }),
          h('td', {}, h('span', { class: `pill pill--${row.category}`, text: CATEGORY_LABELS[row.category] || row.category })),
          h('td', {}, h('span', { class: `pill pill--${row.status}`, text: STATUS_LABELS[row.status] || row.status })),
        ),
      );
    }
  }

  function renderAll() {
    renderSummary();
    renderTable();
  }

  // --- Detail dialog ----------------------------------------------------------
  function openDetail(id) {
    const row = rows.find((item) => item.id === id);
    if (!row) return;
    clear(dialog);
    const error = h('p', { class: 'form-status is-error', role: 'alert' });
    const meta = (label, value) => (value ? [h('dt', { text: label }), h('dd', {}, value)] : []);
    let confirmingDelete = false;

    const statusButtons = STATUSES.map((status) =>
      h('button', { type: 'button', 'aria-pressed': String(row.status === status), text: STATUS_LABELS[status], onclick: () => changeStatus(status) }),
    );
    const deleteButton = h('button', { class: 'btn btn--danger btn--small', type: 'button' }, 'Delete');

    async function changeStatus(status) {
      if (status === row.status) return;
      error.textContent = '';
      statusButtons.forEach((button) => (button.disabled = true));
      try {
        const updated = await api(`/rest/v1/feedback?id=eq.${encodeURIComponent(row.id)}`, { method: 'PATCH', body: { status }, headers: { Prefer: 'return=representation' } });
        if (!updated?.length) throw new Error('Update was not applied (not authorized?).');
        Object.assign(row, updated[0]);
        statusButtons.forEach((button, index) => button.setAttribute('aria-pressed', String(STATUSES[index] === row.status)));
        renderAll();
      } catch (failure) {
        error.textContent = failure.message;
      }
      statusButtons.forEach((button) => (button.disabled = false));
    }

    deleteButton.addEventListener('click', async () => {
      if (!confirmingDelete) {
        confirmingDelete = true;
        deleteButton.textContent = 'Click again to permanently delete';
        return;
      }
      deleteButton.disabled = true;
      error.textContent = '';
      try {
        const removed = await api(`/rest/v1/feedback?id=eq.${encodeURIComponent(row.id)}`, { method: 'DELETE', headers: { Prefer: 'return=representation' } });
        if (!removed?.length) throw new Error('Delete was not applied (not authorized?).');
        rows = rows.filter((item) => item.id !== row.id);
        dialog.close();
        renderProjectOptions();
        renderAll();
      } catch (failure) {
        error.textContent = failure.message;
        deleteButton.disabled = false;
      }
    });

    const emailLink = row.contact_email ? h('a', { href: `mailto:${row.contact_email}`, text: row.contact_email }) : null;
    dialog.append(
      h('div', { class: 'detail__inner' },
        h('div', { class: 'detail__head' },
          h('div', {}, h('h2', { id: 'detail-title', text: row.title }), h('p', { class: 'muted small', text: `Received ${formatDateTime(row.created_at)}` })),
          h('button', { class: 'btn btn--ghost btn--small', type: 'button', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('close'))),
        h('div', {}, h('span', { class: `pill pill--${row.category}`, text: CATEGORY_LABELS[row.category] || row.category }), ' ', h('span', { class: `pill pill--${row.status}`, text: STATUS_LABELS[row.status] || row.status })),
        h('p', { class: 'detail__body', text: row.description }),
        h('dl', { class: 'detail__meta' },
          ...meta('Project', row.project_title || row.project_slug),
          ...meta('Name', row.name),
          ...meta('Contact email', emailLink),
          ...meta('Minecraft version', row.minecraft_version),
          ...meta('Mod loader', row.loader ? titleCase(row.loader) : ''),
          ...meta('Project version', row.project_version),
          ...meta('Last updated', formatDateTime(row.updated_at)),
          ...meta('Submission ID', row.id)),
        h('div', { class: 'detail__actions' }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Set status' }, statusButtons), h('span', { class: 'spacer' }), deleteButton),
        error,
      ),
    );
    dialog.showModal();
  }
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });

  // --- Wiring -----------------------------------------------------------------
  search.addEventListener('input', () => {
    filters.query = search.value.trim();
    renderTable();
  });
  projectFilter.addEventListener('change', () => { filters.project = projectFilter.value; renderTable(); });
  categoryFilter.addEventListener('change', () => { filters.category = categoryFilter.value; renderTable(); });
  statusFilter.addEventListener('change', () => { filters.status = statusFilter.value; renderAll(); });
  reload.addEventListener('click', async () => {
    reload.disabled = true;
    try {
      rows = await api('/rest/v1/feedback?select=*&order=created_at.desc&limit=1000');
      renderProjectOptions();
      renderAll();
    } catch (error) {
      count.textContent = `Refresh failed: ${error.message}`;
    }
    reload.disabled = false;
  });

  renderProjectOptions();
  renderAll();
}

// --- Boot -------------------------------------------------------------------------
if (!supabaseUrl || !anonKey) {
  showMessage('Backend not configured', 'Set SUPABASE_URL and SUPABASE_ANON_KEY in js/config.js (see README → Backend setup) to enable the admin dashboard.');
} else if (loadSession()) {
  showDashboard();
} else {
  showLogin();
}
