import { h, clear, icon, appendChildren } from '../dom.js';
import { state, subscribe, loadData } from '../store.js';
import { CONFIG } from '../config.js';
import { formatNumber, formatDate, formatDateTime, timeAgo, typeLabel, modrinthProfileUrl } from '../format.js';
import { setPageMeta } from '../seo.js';
import { siteUrl } from '../router.js';

const SORTS = {
  downloads: { label: 'Most downloads', compare: (a, b) => b.downloads - a.downloads },
  updated: { label: 'Recently updated', compare: (a, b) => new Date(b.updated) - new Date(a.updated) },
  name: { label: 'Name (A–Z)', compare: (a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }) },
};

function readFilters() {
  const params = new URLSearchParams(location.search);
  const sort = params.get('sort');
  return {
    query: params.get('q') || '',
    type: params.get('type') || 'all',
    sort: SORTS[sort] ? sort : 'downloads',
  };
}

function writeFilters(filters) {
  const params = new URLSearchParams();
  if (filters.query) params.set('q', filters.query);
  if (filters.type !== 'all') params.set('type', filters.type);
  if (filters.sort !== 'downloads') params.set('sort', filters.sort);
  const query = params.toString();
  history.replaceState(null, '', `${location.pathname}${query ? `?${query}` : ''}${location.hash}`);
}

function matchesQuery(project, query) {
  if (!query) return true;
  const haystack = [project.title, project.description, typeLabel(project.project_type), ...(project.categories || []), ...(project.loaders || [])]
    .join(' ')
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => haystack.includes(token));
}

function projectIcon(project) {
  const placeholder = () => h('div', { class: 'project-icon project-icon--empty', 'aria-hidden': 'true' }, icon('box', 'icon icon--lg'));
  if (!project.icon_url) return placeholder();
  const image = h('img', {
    class: 'project-icon',
    src: project.icon_url,
    alt: '',
    width: 64,
    height: 64,
    loading: 'lazy',
    decoding: 'async',
  });
  image.addEventListener('error', () => image.replaceWith(placeholder()), { once: true });
  return image;
}

export { projectIcon };

function projectCard(project) {
  const href = siteUrl(`/project/${encodeURIComponent(project.slug)}`);
  return h(
    'li',
    { class: 'card-wrap' },
    h(
      'article',
      { class: 'card' },
      h(
        'div',
        { class: 'card__head' },
        projectIcon(project),
        h(
          'div',
          { class: 'card__title' },
          h('h3', {}, h('a', { class: 'card__link', href, 'data-link': true, text: project.title })),
          h('span', { class: `badge badge--${project.project_type}`, text: typeLabel(project.project_type) }),
        ),
      ),
      h('p', { class: 'card__desc', text: project.description }),
      h(
        'dl',
        { class: 'card__meta' },
        h('div', {}, h('dt', { class: 'sr-only', text: 'Downloads' }), h('dd', {}, icon('download'), `${formatNumber(project.downloads)} downloads`)),
        h('div', {}, h('dt', { class: 'sr-only', text: 'Last updated' }), h('dd', { title: formatDate(project.updated) }, icon('clock'), `Updated ${timeAgo(project.updated)}`)),
      ),
      h('span', { class: 'card__cta', 'aria-hidden': 'true' }, 'View details', icon('arrow')),
    ),
  );
}

function skeletonCards(count = 3) {
  return Array.from({ length: count }, () =>
    h('li', { class: 'card-wrap', 'aria-hidden': 'true' }, h('div', { class: 'card card--skeleton' }, h('div', { class: 'sk sk--icon' }), h('div', { class: 'sk sk--line' }), h('div', { class: 'sk sk--line sk--short' }))),
  );
}

function statTile(label, valueNode, note) {
  return h('div', { class: 'stat' }, h('dt', { class: 'stat__label', text: label }), h('dd', { class: 'stat__value' }, valueNode), note ? h('dd', { class: 'stat__note', text: note }) : null);
}

export function renderHome(root) {
  let active = true;
  const filters = readFilters();
  setPageMeta({ title: '', path: '/' });

  // --- Hero -----------------------------------------------------------------
  const creatorChip = h('p', { class: 'eyebrow' });
  const hero = h(
    'section',
    { class: 'hero', 'aria-labelledby': 'hero-title' },
    creatorChip,
    h('h1', { id: 'hero-title', tabindex: '-1', text: 'Built for the blocky world.' }),
    h('p', { class: 'lead', text: `Mods, modpacks and packs by ${CONFIG.CREATOR_USERNAME}. Everything below is pulled live from Modrinth: browse every release, read the changelogs and download straight from the source.` }),
    h(
      'div',
      { class: 'btn-row' },
      h('a', { class: 'btn btn--primary', href: siteUrl('/#projects'), 'data-link': true }, 'Explore Projects', icon('arrow')),
      h('a', { class: 'btn btn--ghost', href: modrinthProfileUrl(), target: '_blank', rel: 'noopener noreferrer' }, 'Modrinth Profile', icon('external')),
    ),
  );

  // --- Stats ----------------------------------------------------------------
  const statsList = h('dl', { class: 'stats' });
  const refreshButton = h('button', { class: 'btn btn--small btn--ghost', type: 'button' }, icon('refresh'), 'Refresh');
  const refreshNote = h('p', { class: 'refresh-note', role: 'status', 'aria-live': 'polite' });
  const statsSection = h('section', { class: 'section', 'aria-label': 'Creator statistics' }, statsList, h('div', { class: 'refresh-row' }, refreshNote, refreshButton));

  // --- Projects -------------------------------------------------------------
  const searchInput = h('input', { id: 'project-search', class: 'input', type: 'search', placeholder: 'Search projects…', autocomplete: 'off', value: filters.query });
  const sortSelect = h('select', { id: 'project-sort', class: 'input' }, Object.entries(SORTS).map(([value, sort]) => h('option', { value, text: sort.label, selected: value === filters.sort })));
  const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter by project type' });
  const resultCount = h('p', { class: 'result-count', role: 'status', 'aria-live': 'polite' });
  const grid = h('ul', { class: 'grid', role: 'list' });
  const projectsSection = h(
    'section',
    { id: 'projects', class: 'section', 'aria-labelledby': 'projects-title' },
    h('div', { class: 'section__head' }, h('h2', { id: 'projects-title', text: 'Projects' }), resultCount),
    h(
      'div',
      { class: 'controls' },
      h('div', { class: 'field field--grow' }, h('label', { for: 'project-search', class: 'sr-only', text: 'Search projects' }), h('span', { class: 'input-icon' }, icon('search'), searchInput)),
      h('div', { class: 'field' }, h('label', { for: 'project-sort', class: 'sr-only', text: 'Sort projects' }), sortSelect),
    ),
    chips,
    grid,
  );

  // --- About ----------------------------------------------------------------
  const about = h('section', { id: 'about', class: 'section', 'aria-labelledby': 'about-title' }, h('h2', { id: 'about-title', text: 'About' }), h('div', { class: 'about' }));
  const aboutBody = about.querySelector('.about');

  root.append(hero, statsSection, projectsSection, about);

  // --- Rendering ------------------------------------------------------------
  function visibleProjects() {
    return state.projects
      .filter((project) => (filters.type === 'all' || project.project_type === filters.type) && matchesQuery(project, filters.query))
      .sort(SORTS[filters.sort].compare);
  }

  function renderStats() {
    clear(statsList);
    const loaded = state.projects.length > 0 || state.refreshedAt;
    const dash = h('span', { class: 'sk sk--value', 'aria-label': 'Loading' });
    const totalDownloads = state.projects.reduce((sum, project) => sum + (project.downloads || 0), 0);
    const totalFollowers = state.projects.reduce((sum, project) => sum + (project.followers || 0), 0);
    statsList.append(
      statTile('Projects', loaded ? formatNumber(state.projects.length) : dash),
      statTile('Total downloads', loaded ? formatNumber(totalDownloads) : dash),
      statTile('Project followers', loaded ? formatNumber(totalFollowers) : dash, 'Combined across projects'),
      statTile('Last refreshed', loaded && state.refreshedAt ? h('span', { title: formatDateTime(state.refreshedAt) }, timeAgo(state.refreshedAt)) : dash, state.refreshedAt ? formatDateTime(state.refreshedAt) : ''),
    );
    refreshButton.disabled = state.loading;
    refreshButton.replaceChildren(icon('refresh', state.loading ? 'icon icon--spin' : 'icon'), state.loading ? 'Refreshing…' : 'Refresh');
    if (state.error && !state.projects.length) refreshNote.textContent = '';
    else if (state.stale) refreshNote.textContent = `Modrinth could not be reached. Showing saved data from ${formatDateTime(state.refreshedAt)}.`;
    else if (state.refreshedAt) refreshNote.textContent = `Live data from Modrinth, fetched ${formatDateTime(state.refreshedAt)}.`;
    else refreshNote.textContent = 'Loading from Modrinth…';
    refreshNote.classList.toggle('is-warning', Boolean(state.stale));
  }

  function renderCreator() {
    const creator = state.creator;
    clear(creatorChip);
    if (creator?.avatar_url) {
      creatorChip.append(h('img', { class: 'avatar avatar--small', src: creator.avatar_url, alt: '', width: 24, height: 24, decoding: 'async' }));
    }
    creatorChip.append(`@${creator?.username || CONFIG.CREATOR_USERNAME}`);

    clear(aboutBody);
    if (!creator) {
      aboutBody.append(h('p', { class: 'muted', text: state.error ? 'Creator details are unavailable right now.' : 'Loading creator details…' }));
      return;
    }
    appendChildren(aboutBody, [
      creator.avatar_url ? h('img', { class: 'avatar', src: creator.avatar_url, alt: `${creator.username} avatar`, width: 96, height: 96, loading: 'lazy', decoding: 'async' }) : null,
      h(
        'div',
        { class: 'about__text' },
        h('h3', { text: creator.username }),
        h('p', { text: creator.bio || 'No bio has been set on Modrinth yet.' }),
        creator.created ? h('p', { class: 'muted', text: `Member of Modrinth since ${formatDate(creator.created)}.` }) : null,
        h(
          'div',
          { class: 'btn-row' },
          h('a', { class: 'btn btn--ghost btn--small', href: modrinthProfileUrl(), target: '_blank', rel: 'noopener noreferrer' }, 'View profile on Modrinth', icon('external')),
          h('a', { class: 'btn btn--ghost btn--small', href: siteUrl('/feedback'), 'data-link': true }, icon('bug'), 'Send feedback'),
        ),
      ),
    ]);
  }

  function renderChips() {
    clear(chips);
    const counts = new Map();
    state.projects.forEach((project) => counts.set(project.project_type, (counts.get(project.project_type) || 0) + 1));
    const entries = [['all', 'All', state.projects.length], ...[...counts.entries()].sort().map(([type, count]) => [type, `${typeLabel(type)}s`, count])];
    for (const [value, label, count] of entries) {
      chips.append(
        h(
          'button',
          {
            class: `chip${filters.type === value ? ' is-active' : ''}`,
            type: 'button',
            'aria-pressed': String(filters.type === value),
            onclick: () => {
              filters.type = value;
              writeFilters(filters);
              renderChips();
              renderGrid();
            },
          },
          label,
          h('span', { class: 'chip__count', text: String(count) }),
        ),
      );
    }
    if (filters.type !== 'all' && !counts.has(filters.type) && state.projects.length) filters.type = 'all';
  }

  function renderGrid() {
    clear(grid);
    if (state.loading && !state.projects.length) {
      grid.append(...skeletonCards());
      resultCount.textContent = '';
      return;
    }
    if (state.error && !state.projects.length) {
      grid.append(
        h(
          'li',
          { class: 'state state--error' },
          icon('alert', 'icon icon--lg'),
          h('h3', { text: 'Could not load projects' }),
          h('p', { text: state.error.message || 'Something went wrong while contacting Modrinth.' }),
          h('button', { class: 'btn btn--primary', type: 'button', onclick: () => loadData({ force: true }) }, icon('refresh'), 'Try again'),
        ),
      );
      resultCount.textContent = '';
      return;
    }
    const projects = visibleProjects();
    resultCount.textContent = state.projects.length ? `Showing ${projects.length} of ${state.projects.length} project${state.projects.length === 1 ? '' : 's'}` : '';
    if (!state.projects.length) {
      grid.append(h('li', { class: 'state' }, icon('box', 'icon icon--lg'), h('h3', { text: 'No public projects yet' }), h('p', { text: 'Projects will appear here as soon as they are published on Modrinth.' })));
      return;
    }
    if (!projects.length) {
      grid.append(
        h(
          'li',
          { class: 'state' },
          icon('search', 'icon icon--lg'),
          h('h3', { text: 'No projects match your search' }),
          h('p', { text: 'Try a different keyword or clear the filters.' }),
          h(
            'button',
            {
              class: 'btn btn--ghost',
              type: 'button',
              onclick: () => {
                filters.query = '';
                filters.type = 'all';
                searchInput.value = '';
                writeFilters(filters);
                renderChips();
                renderGrid();
              },
            },
            'Clear filters',
          ),
        ),
      );
      return;
    }
    grid.append(...projects.map(projectCard));
  }

  function renderAll() {
    if (!active) return;
    renderStats();
    renderCreator();
    renderChips();
    renderGrid();
  }

  searchInput.addEventListener('input', () => {
    filters.query = searchInput.value.trim();
    writeFilters(filters);
    renderGrid();
  });
  sortSelect.addEventListener('change', () => {
    filters.sort = sortSelect.value;
    writeFilters(filters);
    renderGrid();
  });
  refreshButton.addEventListener('click', () => loadData({ force: true }));

  const unsubscribe = subscribe(renderAll);
  renderAll();
  loadData();

  return () => {
    active = false;
    unsubscribe();
  };
}
