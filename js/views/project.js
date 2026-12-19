import { h, clear, icon, appendChildren } from '../dom.js';
import { getProject, getProjectVersions, getProjectMembers } from '../api.js';
import { CONFIG } from '../config.js';
import {
  formatNumber, formatDate, formatBytes, typeLabel, loaderLabel, categoryLabel, modrinthProjectUrl,
  supportLabel, isHttpUrl, timeAgo,
} from '../format.js';
import { renderMarkdown } from '../markdown.js';
import { setPageMeta } from '../seo.js';
import { projectIcon } from './home.js';
import { siteUrl } from '../router.js';

const VERSIONS_PER_PAGE = 8;
const CHIP_LIMIT = 10;

const RELEASE_LABELS = { release: 'Release', beta: 'Beta', alpha: 'Alpha' };

function chipList(values, formatter = (value) => value, className = 'tag') {
  if (!values || values.length === 0) return h('span', { class: 'muted', text: 'None listed' });
  const wrapper = h('div', { class: 'tags' });
  const items = values.map((value) => h('span', { class: className, text: formatter(value) }));
  const visible = items.slice(0, CHIP_LIMIT);
  const hidden = items.slice(CHIP_LIMIT);
  wrapper.append(...visible);
  if (hidden.length) {
    const toggle = h('button', { class: 'tag tag--button', type: 'button', 'aria-expanded': 'false', text: `+${hidden.length} more` });
    toggle.addEventListener('click', () => {
      const expanded = toggle.getAttribute('aria-expanded') === 'true';
      if (expanded) {
        hidden.forEach((node) => node.remove());
        toggle.setAttribute('aria-expanded', 'false');
        toggle.textContent = `+${hidden.length} more`;
      } else {
        toggle.before(...hidden);
        toggle.setAttribute('aria-expanded', 'true');
        toggle.textContent = 'Show less';
      }
    });
    wrapper.append(toggle);
  }
  return wrapper;
}

function infoRow(label, value) {
  return h('div', { class: 'info-row' }, h('dt', { text: label }), h('dd', {}, value));
}

function externalLink(label, href, iconName) {
  if (!href || !isHttpUrl(href)) return null;
  return h('li', {}, h('a', { class: 'link-row', href, target: '_blank', rel: 'noopener noreferrer' }, icon(iconName), label, icon('external', 'icon icon--tiny')));
}

function versionCard(version) {
  const files = Array.isArray(version.files) ? version.files : [];
  const primary = files.find((file) => file.primary) || files[0];
  const gameVersions = [...(version.game_versions || [])].reverse();

  const changelog = version.changelog && version.changelog.trim()
    ? h('details', { class: 'changelog' }, h('summary', {}, 'Changelog', icon('chevron', 'icon icon--tiny')), renderMarkdown(version.changelog))
    : h('p', { class: 'muted small', text: 'No changelog provided for this version.' });

  return h(
    'li',
    { class: 'version' },
    h(
      'div',
      { class: 'version__top' },
      h(
        'div',
        {},
        h('h3', { class: 'version__name', text: version.name || version.version_number }),
        h(
          'p',
          { class: 'version__sub' },
          h('code', { class: 'version__number', text: version.version_number }),
          h('span', { class: `release release--${version.version_type}`, text: RELEASE_LABELS[version.version_type] || 'Release' }),
          h('time', { datetime: version.date_published, title: formatDate(version.date_published), text: formatDate(version.date_published) }),
          h('span', { class: 'muted', text: `${formatNumber(version.downloads)} downloads` }),
        ),
      ),
      primary
        ? h('a', { class: 'btn btn--primary btn--small', href: primary.url, rel: 'noopener', download: primary.filename }, icon('download'), 'Download')
        : h('span', { class: 'muted small', text: 'No file attached' }),
    ),
    h(
      'dl',
      { class: 'version__meta' },
      infoRow('Minecraft', chipList(gameVersions)),
      infoRow('Loaders', chipList(version.loaders, loaderLabel)),
      primary ? infoRow('File', h('span', { class: 'filename' }, h('code', { text: primary.filename }), primary.size ? ` · ${formatBytes(primary.size)}` : '')) : null,
    ),
    files.length > 1
      ? h(
          'ul',
          { class: 'extra-files', 'aria-label': 'Additional files' },
          files.filter((file) => file !== primary).map((file) =>
            h('li', {}, h('a', { href: file.url, rel: 'noopener', download: file.filename, text: file.filename }), file.size ? ` · ${formatBytes(file.size)}` : ''),
          ),
        )
      : null,
    changelog,
  );
}

function stateBlock({ iconName = 'alert', title, message, action }) {
  return h('div', { class: 'state state--page' }, icon(iconName, 'icon icon--lg'), h('h1', { tabindex: '-1', text: title }), h('p', { text: message }), action);
}

export function renderProject(root, { slug }) {
  let active = true;
  const loading = h('div', { class: 'page-loading', role: 'status' }, h('div', { class: 'sk sk--title' }), h('div', { class: 'sk sk--line' }), h('div', { class: 'sk sk--line sk--short' }), h('span', { class: 'sr-only', text: 'Loading project…' }));
  root.append(loading);
  setPageMeta({ title: 'Loading project…', path: `/project/${encodeURIComponent(slug)}` });

  const showError = (error) => {
    if (!active) return;
    clear(root);
    const notFound = error.status === 404 || error.code === 'NOT_OWNED';
    setPageMeta({ title: notFound ? 'Project not found' : 'Error', path: location.pathname, noindex: true });
    root.append(
      stateBlock({
        title: notFound ? 'Project not found' : 'Could not load this project',
        message: notFound ? 'This project does not exist, is not public, or does not belong to this creator.' : error.message || 'Something went wrong while contacting Modrinth.',
        action: h(
          'div',
          { class: 'btn-row btn-row--center' },
          notFound ? null : h('button', { class: 'btn btn--primary', type: 'button', onclick: load }, icon('refresh'), 'Try again'),
          h('a', { class: 'btn btn--ghost', href: siteUrl('/#projects'), 'data-link': true }, icon('back'), 'All projects'),
        ),
      }),
    );
    root.querySelector('h1')?.focus();
  };

  async function load() {
    clear(root);
    root.append(loading);
    try {
      const [projectResult, versionsResult, membersResult] = await Promise.all([
        getProject(slug),
        getProjectVersions(slug),
        getProjectMembers(slug),
      ]);
      if (!active) return;
      const project = projectResult.data;
      const members = Array.isArray(membersResult.data) ? membersResult.data : [];
      const belongsToCreator = members.some((member) => member.user?.username?.toLowerCase() === CONFIG.CREATOR_USERNAME.toLowerCase());
      if (!belongsToCreator) {
        const error = new Error('Not owned');
        error.code = 'NOT_OWNED';
        throw error;
      }
      const versions = (Array.isArray(versionsResult.data) ? versionsResult.data : []).sort((a, b) => new Date(b.date_published) - new Date(a.date_published));
      draw(project, versions, members, projectResult.stale || versionsResult.stale || membersResult.stale);
    } catch (error) {
      showError(error);
    }
  }

  function draw(project, versions, members, stale) {
    clear(root);
    const path = `/project/${encodeURIComponent(project.slug)}`;
    setPageMeta({
      title: project.title,
      description: project.description,
      path,
      image: project.icon_url || '',
    });

    const owner = members.find((member) => member.role === 'Owner') || members[0];
    const releaseFilter = h('select', { id: 'release-filter', class: 'input input--small' }, [
      h('option', { value: 'all', text: 'All release types' }),
      h('option', { value: 'release', text: 'Releases' }),
      h('option', { value: 'beta', text: 'Betas' }),
      h('option', { value: 'alpha', text: 'Alphas' }),
    ]);
    const versionList = h('ol', { class: 'versions', reversed: false });
    const versionCount = h('p', { class: 'result-count', role: 'status', 'aria-live': 'polite' });
    const loadMore = h('button', { class: 'btn btn--ghost', type: 'button' }, 'Load more versions');
    let shown = VERSIONS_PER_PAGE;

    function drawVersions() {
      clear(versionList);
      const filtered = versions.filter((version) => releaseFilter.value === 'all' || version.version_type === releaseFilter.value);
      const slice = filtered.slice(0, shown);
      if (!versions.length) {
        versionList.append(h('li', { class: 'state' }, icon('box', 'icon icon--lg'), h('h3', { text: 'No versions published yet' }), h('p', { text: 'Files will appear here once a version is uploaded to Modrinth.' })));
      } else if (!filtered.length) {
        versionList.append(h('li', { class: 'state' }, h('h3', { text: 'No versions of this type' }), h('p', { text: 'Try another release type.' })));
      } else {
        versionList.append(...slice.map(versionCard));
      }
      versionCount.textContent = versions.length ? `Showing ${slice.length} of ${filtered.length} version${filtered.length === 1 ? '' : 's'}` : '';
      loadMore.hidden = slice.length >= filtered.length;
    }
    releaseFilter.addEventListener('change', () => {
      shown = VERSIONS_PER_PAGE;
      drawVersions();
    });
    loadMore.addEventListener('click', () => {
      shown += VERSIONS_PER_PAGE;
      drawVersions();
    });

    const license = project.license || {};
    const links = [
      externalLink('Modrinth project page', modrinthProjectUrl(project), 'box'),
      externalLink('Source code', project.source_url, 'code'),
      externalLink('Issue tracker', project.issues_url, 'bug'),
      externalLink('Wiki / documentation', project.wiki_url, 'book'),
      externalLink('Discord', project.discord_url, 'users'),
    ].filter(Boolean);

    const header = h(
      'header',
      { class: 'project-head' },
      projectIcon({ ...project, icon_url: project.icon_url }),
      h(
        'div',
        { class: 'project-head__text' },
        h('div', { class: 'project-head__badges' }, h('span', { class: `badge badge--${project.project_type}`, text: typeLabel(project.project_type) }), project.status === 'archived' ? h('span', { class: 'badge', text: 'Archived' }) : null),
        h('h1', { tabindex: '-1', text: project.title }),
        h('p', { class: 'lead', text: project.description }),
        h(
          'div',
          { class: 'btn-row' },
          h('a', { class: 'btn btn--primary', href: modrinthProjectUrl(project), target: '_blank', rel: 'noopener noreferrer' }, 'View on Modrinth', icon('external')),
          h('a', { class: 'btn btn--ghost', href: siteUrl(`/feedback?project=${encodeURIComponent(project.slug)}`), 'data-link': true }, icon('bug'), 'Report a bug / give feedback'),
        ),
      ),
    );

    const sidebar = h(
      'aside',
      { class: 'sidebar', 'aria-label': 'Project details' },
      h(
        'section',
        { class: 'panel' },
        h('h2', { text: 'Overview' }),
        h(
          'dl',
          { class: 'info-list' },
          infoRow('Type', typeLabel(project.project_type)),
          infoRow('Owner', owner?.user?.username || '—'),
          infoRow('Downloads', formatNumber(project.downloads)),
          infoRow('Followers', formatNumber(project.followers)),
          infoRow('License', license.url && isHttpUrl(license.url) ? h('a', { href: license.url, target: '_blank', rel: 'noopener noreferrer', text: license.name || license.id }) : license.name || license.id || '—'),
          infoRow('Published', formatDate(project.published)),
          infoRow('Last updated', h('span', { title: formatDate(project.updated) }, `${formatDate(project.updated)} (${timeAgo(project.updated)})`)),
        ),
      ),
      h(
        'section',
        { class: 'panel' },
        h('h2', { text: 'Compatibility' }),
        h(
          'dl',
          { class: 'info-list info-list--stack' },
          infoRow('Minecraft versions', chipList([...(project.game_versions || [])].reverse())),
          infoRow('Loaders', chipList(project.loaders, loaderLabel)),
          infoRow('Categories', chipList([...(project.categories || []), ...(project.additional_categories || [])], categoryLabel)),
          project.client_side || project.server_side
            ? infoRow('Environment', `Client: ${supportLabel(project.client_side)} · Server: ${supportLabel(project.server_side)}`)
            : null,
        ),
      ),
      links.length ? h('section', { class: 'panel' }, h('h2', { text: 'Links' }), h('ul', { class: 'link-list' }, links)) : null,
    );

    const about = project.body && project.body.trim()
      ? h('section', { class: 'panel panel--wide', 'aria-labelledby': 'about-project' }, h('h2', { id: 'about-project', text: 'About this project' }), h('div', { class: 'collapsible' }, renderMarkdown(project.body)))
      : null;
    if (about) {
      const box = about.querySelector('.collapsible');
      box.classList.add('is-collapsed');
      const toggle = h('button', { class: 'btn btn--ghost btn--small', type: 'button', 'aria-expanded': 'false' }, 'Show full description');
      toggle.addEventListener('click', () => {
        const expanded = box.classList.toggle('is-collapsed') === false;
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.textContent = expanded ? 'Show less' : 'Show full description';
      });
      about.append(toggle);
    }

    const versionsSection = h(
      'section',
      { class: 'panel panel--wide', 'aria-labelledby': 'versions-title' },
      h('div', { class: 'section__head' }, h('h2', { id: 'versions-title', text: 'Version history' }), h('div', { class: 'section__tools' }, versionCount, h('label', { for: 'release-filter', class: 'sr-only', text: 'Filter by release type' }), releaseFilter)),
      versionList,
      h('div', { class: 'btn-row btn-row--center' }, loadMore),
    );

    appendChildren(root, [
      h('nav', { class: 'breadcrumb', 'aria-label': 'Breadcrumb' }, h('a', { href: siteUrl('/#projects'), 'data-link': true }, icon('back'), 'All projects')),
      stale ? h('p', { class: 'notice is-warning', role: 'status', text: 'Modrinth could not be reached, so saved data is being shown.' }) : null,
      header,
      h('div', { class: 'project-layout' }, h('div', { class: 'project-main' }, about, versionsSection), sidebar),
    ]);
    drawVersions();
    root.querySelector('h1')?.focus({ preventScroll: true });
  }

  load();
  return () => {
    active = false;
  };
}
