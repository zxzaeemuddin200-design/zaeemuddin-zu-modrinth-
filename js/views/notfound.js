import { h, icon } from '../dom.js';
import { setPageMeta } from '../seo.js';

export function renderNotFound(root) {
  setPageMeta({ title: 'Page not found', path: location.pathname, noindex: true });
  root.append(
    h(
      'div',
      { class: 'state state--page' },
      icon('alert', 'icon icon--lg'),
      h('h1', { tabindex: '-1', text: 'Page not found' }),
      h('p', { text: 'The page you are looking for does not exist.' }),
      h('div', { class: 'btn-row btn-row--center' }, h('a', { class: 'btn btn--primary', href: '/', 'data-link': true }, icon('back'), 'Back to projects')),
    ),
  );
  root.querySelector('h1').focus({ preventScroll: true });
  return () => {};
}
