import { CONFIG } from './config.js';
import { siteUrl } from './router.js';

const DEFAULT_DESCRIPTION =
  'Mods, modpacks and packs for Minecraft by zaeemuddin_ZU. Live project data, release history and downloads from Modrinth.';

function siteOrigin() {
  return (CONFIG.SITE_URL || location.origin).replace(/\/+$/, '');
}

function setMeta(selector, attribute, value) {
  const element = document.head.querySelector(selector);
  if (element) element.setAttribute(attribute, value);
}

export function setPageMeta({ title, description = DEFAULT_DESCRIPTION, path = location.pathname, image = '', noindex = false }) {
  const fullTitle = title ? `${title} · ${CONFIG.SITE_NAME}` : `${CONFIG.SITE_NAME} — Minecraft mods, modpacks and packs`;
  const url = `${siteOrigin()}${siteUrl(path)}`;
  const cleanDescription = description.replace(/\s+/g, ' ').trim().slice(0, 200);
  const imageUrl = image || `${siteOrigin()}${siteUrl('/og-image.png')}`;

  document.title = fullTitle;
  setMeta('meta[name="description"]', 'content', cleanDescription);
  setMeta('link[rel="canonical"]', 'href', url);
  setMeta('meta[property="og:title"]', 'content', fullTitle);
  setMeta('meta[property="og:description"]', 'content', cleanDescription);
  setMeta('meta[property="og:url"]', 'content', url);
  setMeta('meta[property="og:image"]', 'content', imageUrl);
  setMeta('meta[name="twitter:title"]', 'content', fullTitle);
  setMeta('meta[name="twitter:description"]', 'content', cleanDescription);
  setMeta('meta[name="twitter:image"]', 'content', imageUrl);
  setMeta('meta[name="robots"]', 'content', noindex ? 'noindex' : 'index, follow');
}
