import { h, clear, icon } from '../dom.js';
import { CONFIG, feedbackEndpoint } from '../config.js';
import { state, subscribe, loadData } from '../store.js';
import { setPageMeta } from '../seo.js';
import { siteUrl } from '../router.js';

export const CATEGORIES = [
  ['bug', 'Bug report'],
  ['feature', 'Feature request'],
  ['feedback', 'General feedback'],
  ['compatibility', 'Compatibility problem'],
  ['other', 'Other suggestion'],
];
export const LOADERS = [
  ['', 'Not sure / not applicable'],
  ['fabric', 'Fabric'],
  ['forge', 'Forge'],
  ['neoforge', 'NeoForge'],
  ['quilt', 'Quilt'],
  ['other', 'Other'],
];

// Keep these limits in sync with supabase/functions/submit-feedback/validate.js
const LIMITS = { name: 80, title: [3, 120], description: [10, 5000], minecraft_version: 32, project_version: 64, contact_email: 254 };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateFeedback(values) {
  const errors = {};
  if (values.name.length > LIMITS.name) errors.name = `Name must be ${LIMITS.name} characters or fewer.`;
  if (!values.project_slug) errors.project_slug = 'Please choose which project this is about.';
  if (!CATEGORIES.some(([value]) => value === values.category)) errors.category = 'Please choose a category.';
  if (values.title.length < LIMITS.title[0]) errors.title = values.title ? `Title must be at least ${LIMITS.title[0]} characters.` : 'Please add a short title.';
  else if (values.title.length > LIMITS.title[1]) errors.title = `Title must be ${LIMITS.title[1]} characters or fewer.`;
  if (values.description.length < LIMITS.description[0]) errors.description = values.description ? `Please add more detail (at least ${LIMITS.description[0]} characters).` : 'Please describe the problem or idea.';
  else if (values.description.length > LIMITS.description[1]) errors.description = `Description must be ${LIMITS.description[1]} characters or fewer.`;
  if (values.minecraft_version.length > LIMITS.minecraft_version) errors.minecraft_version = 'Minecraft version is too long.';
  if (values.project_version.length > LIMITS.project_version) errors.project_version = 'Project version is too long.';
  if (values.contact_email && (values.contact_email.length > LIMITS.contact_email || !EMAIL_PATTERN.test(values.contact_email))) errors.contact_email = 'Please enter a valid email address or leave it empty.';
  return errors;
}

function field({ id, label, required = false, hint, control }) {
  return h(
    'div',
    { class: 'field', dataset: { field: id } },
    h('label', { for: id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true', text: ' *' }) : h('span', { class: 'optional', text: ' (optional)' })),
    control,
    hint ? h('p', { class: 'hint', id: `${id}-hint`, text: hint }) : null,
    h('p', { class: 'field-error', id: `${id}-error`, role: 'alert' }),
  );
}

export function renderFeedback(root) {
  let active = true;
  const endpoint = feedbackEndpoint();
  const startedAt = Date.now();
  let turnstileToken = '';
  const params = new URLSearchParams(location.search);
  const preselected = params.get('project') || '';

  setPageMeta({ title: 'Feedback & bug reports', description: 'Report a bug, request a feature or send feedback about a ZU project.', path: '/feedback' });

  const name = h('input', { id: 'name', name: 'name', class: 'input', type: 'text', autocomplete: 'name', maxlength: LIMITS.name });
  const project = h('select', { id: 'project_slug', name: 'project_slug', class: 'input', required: true });
  const category = h('select', { id: 'category', name: 'category', class: 'input', required: true }, [h('option', { value: '', text: 'Choose a category…' }), ...CATEGORIES.map(([value, label]) => h('option', { value, text: label }))]);
  const title = h('input', { id: 'title', name: 'title', class: 'input', type: 'text', required: true, maxlength: LIMITS.title[1], placeholder: 'e.g. Game crashes when opening the skin menu' });
  const description = h('textarea', { id: 'description', name: 'description', class: 'input', rows: 7, required: true, maxlength: LIMITS.description[1], placeholder: 'What happened? What did you expect? How can it be repeated?' });
  const counter = h('span', { class: 'counter', 'aria-hidden': 'true' });
  const minecraftVersion = h('input', { id: 'minecraft_version', name: 'minecraft_version', class: 'input', type: 'text', maxlength: LIMITS.minecraft_version, placeholder: 'e.g. 1.21.1' });
  const loader = h('select', { id: 'loader', name: 'loader', class: 'input' }, LOADERS.map(([value, label]) => h('option', { value, text: label })));
  const projectVersion = h('input', { id: 'project_version', name: 'project_version', class: 'input', type: 'text', maxlength: LIMITS.project_version, placeholder: 'e.g. 1.0.0' });
  const email = h('input', { id: 'contact_email', name: 'contact_email', class: 'input', type: 'email', autocomplete: 'email', maxlength: LIMITS.contact_email, placeholder: 'you@example.com' });
  // Honeypot: invisible to people, tempting to bots.
  const honeypot = h('input', { id: 'website', name: 'website', class: 'hp', type: 'text', tabindex: '-1', autocomplete: 'off' });
  const turnstileBox = h('div', { class: 'turnstile' });
  const submit = h('button', { class: 'btn btn--primary', type: 'submit' }, icon('check'), 'Send feedback');
  const status = h('div', { class: 'form-status', role: 'status', 'aria-live': 'polite' });

  const notice = endpoint
    ? null
    : h('p', { class: 'notice is-warning', role: 'status' }, icon('alert'), 'Feedback storage is not configured on this deployment yet, so the form is disabled. See the README (Backend setup) to connect Supabase.');

  const form = h(
    'form',
    { class: 'form', novalidate: true, autocomplete: 'on' },
    h('div', { class: 'form-grid' },
      field({ id: 'name', label: 'Your name', control: name }),
      field({ id: 'contact_email', label: 'Contact email', hint: 'Only used if I need to follow up. Never shown publicly.', control: email }),
    ),
    h('div', { class: 'form-grid' },
      field({ id: 'project_slug', label: 'Project', required: true, control: project }),
      field({ id: 'category', label: 'Category', required: true, control: category }),
    ),
    field({ id: 'title', label: 'Title', required: true, control: title }),
    field({ id: 'description', label: 'Details', required: true, control: description, hint: undefined }),
    h('div', { class: 'form-grid form-grid--3' },
      field({ id: 'minecraft_version', label: 'Minecraft version', control: minecraftVersion }),
      field({ id: 'loader', label: 'Mod loader', control: loader }),
      field({ id: 'project_version', label: 'Project version', control: projectVersion }),
    ),
    h('div', { class: 'hp-wrap', 'aria-hidden': 'true' }, h('label', { for: 'website', text: 'Leave this field empty' }), honeypot),
    turnstileBox,
    h('div', { class: 'form-actions' }, submit, status),
  );
  form.querySelector('[data-field="description"]').insertBefore(counter, form.querySelector('#description-error'));

  const panel = h('div', { class: 'panel panel--form' }, notice, form);
  root.append(
    h('nav', { class: 'breadcrumb', 'aria-label': 'Breadcrumb' }, h('a', { href: siteUrl('/'), 'data-link': true }, icon('back'), 'Home')),
    h('header', { class: 'page-head' },
      h('h1', { tabindex: '-1', text: 'Feedback & bug reports' }),
      h('p', { class: 'lead', text: 'Found a bug, missing a feature or have an idea? Tell me about it. Reports are stored privately and reviewed by the creator.' }),
    ),
    panel,
  );

  // --- helpers --------------------------------------------------------------
  function fillProjects() {
    const previous = project.value || preselected;
    clear(project);
    project.append(h('option', { value: '', text: 'Choose a project…' }));
    for (const item of state.projects) project.append(h('option', { value: item.slug, text: item.title }));
    project.append(h('option', { value: 'general', text: 'General / this website' }), h('option', { value: 'other', text: 'Other / not listed' }));
    const exists = [...project.options].some((option) => option.value === previous);
    project.value = exists ? previous : '';
  }

  function setFieldError(id, message) {
    const wrapper = form.querySelector(`[data-field="${id}"]`);
    if (!wrapper) return;
    const control = wrapper.querySelector('input, select, textarea');
    wrapper.querySelector('.field-error').textContent = message || '';
    wrapper.classList.toggle('has-error', Boolean(message));
    if (message) {
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', `${id}-error`);
    } else {
      control.removeAttribute('aria-invalid');
      control.removeAttribute('aria-describedby');
    }
  }

  function showErrors(errors) {
    const ids = ['name', 'contact_email', 'project_slug', 'category', 'title', 'description', 'minecraft_version', 'loader', 'project_version'];
    ids.forEach((id) => setFieldError(id, errors[id]));
    const first = ids.find((id) => errors[id]);
    if (first) form.querySelector(`#${first}`).focus();
  }

  function collect() {
    const selected = state.projects.find((item) => item.slug === project.value);
    return {
      name: name.value.trim(),
      project_slug: project.value,
      project_title: selected ? selected.title : project.options[project.selectedIndex]?.text || '',
      category: category.value,
      title: title.value.trim(),
      description: description.value.trim(),
      minecraft_version: minecraftVersion.value.trim(),
      loader: loader.value,
      project_version: projectVersion.value.trim(),
      contact_email: email.value.trim(),
    };
  }

  function setStatus(message, kind = '') {
    status.textContent = message;
    status.className = `form-status${kind ? ` is-${kind}` : ''}`;
  }

  function showSuccess() {
    clear(panel);
    panel.append(
      h('div', { class: 'state state--success' }, icon('check', 'icon icon--lg'), h('h2', { tabindex: '-1', text: 'Thank you! Your feedback was sent.' }), h('p', { text: 'It has been saved and will be reviewed soon.' }),
        h('div', { class: 'btn-row btn-row--center' },
          h('button', { class: 'btn btn--primary', type: 'button', onclick: () => location.reload() }, 'Send another'),
          h('a', { class: 'btn btn--ghost', href: siteUrl('/'), 'data-link': true }, 'Back to projects'))),
    );
    panel.querySelector('h2').focus();
  }

  // --- events ---------------------------------------------------------------
  description.addEventListener('input', () => {
    counter.textContent = `${description.value.length} / ${LIMITS.description[1]}`;
  });
  counter.textContent = `0 / ${LIMITS.description[1]}`;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!endpoint || submit.disabled) return;
    const values = collect();
    const errors = validateFeedback(values);
    showErrors(errors);
    if (Object.keys(errors).length) {
      setStatus('Please fix the highlighted fields.', 'error');
      return;
    }
    if (CONFIG.TURNSTILE_SITE_KEY && !turnstileToken) {
      setStatus('Please complete the spam check first.', 'error');
      return;
    }
    submit.disabled = true;
    setStatus('Sending…');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, website: honeypot.value, elapsed_ms: Date.now() - startedAt, turnstile_token: turnstileToken }),
      });
      let payload = {};
      try {
        payload = await response.json();
      } catch {
        // Non-JSON error bodies are handled by status below.
      }
      if (!active) return;
      if (response.ok) {
        showSuccess();
        return;
      }
      if (response.status === 400 && payload.errors) {
        showErrors(payload.errors);
        setStatus('Please fix the highlighted fields.', 'error');
      } else if (response.status === 429) {
        setStatus(payload.error || 'Too many submissions. Please wait a few minutes and try again.', 'error');
      } else {
        setStatus(payload.error || 'Something went wrong while saving your feedback. Please try again later.', 'error');
      }
    } catch {
      if (active) setStatus('Could not reach the feedback service. Check your connection and try again.', 'error');
    }
    if (active) submit.disabled = false;
  });

  if (!endpoint) {
    form.querySelectorAll('input, select, textarea, button').forEach((control) => {
      control.disabled = true;
    });
  }

  if (endpoint && CONFIG.TURNSTILE_SITE_KEY) {
    const script = h('script', { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit', async: true, defer: true });
    script.addEventListener('load', () => {
      if (!active || !window.turnstile) return;
      window.turnstile.render(turnstileBox, {
        sitekey: CONFIG.TURNSTILE_SITE_KEY,
        theme: 'dark',
        callback: (token) => {
          turnstileToken = token;
        },
        'expired-callback': () => {
          turnstileToken = '';
        },
      });
    });
    document.head.append(script);
  }

  fillProjects();
  const unsubscribe = subscribe(() => {
    if (active) fillProjects();
  });
  loadData();
  root.querySelector('h1')?.focus({ preventScroll: true });

  return () => {
    active = false;
    unsubscribe();
  };
}
