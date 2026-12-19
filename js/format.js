import { CONFIG } from './config.js';

const numberFormat = new Intl.NumberFormat('en-US');
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' });
const dateTimeFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });

export const formatNumber = (value) => numberFormat.format(Number(value) || 0);

export function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
}

export function formatDateTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : dateTimeFormat.format(date);
}

export function timeAgo(value) {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return '—';
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000));
  if (seconds < 45) return 'just now';
  const units = [
    ['minute', 60],
    ['hour', 3600],
    ['day', 86400],
    ['month', 2592000],
    ['year', 31536000],
  ];
  let chosen = ['minute', 60];
  for (const unit of units) if (seconds >= unit[1]) chosen = unit;
  const amount = Math.floor(seconds / chosen[1]);
  return `${amount} ${chosen[0]}${amount === 1 ? '' : 's'} ago`;
}

export function formatBytes(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size <= 0) return '';
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function titleCase(text) {
  return String(text || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

const TYPE_LABELS = {
  mod: 'Mod',
  modpack: 'Modpack',
  resourcepack: 'Resource Pack',
  shader: 'Shader',
  plugin: 'Plugin',
  datapack: 'Data Pack',
};
export const typeLabel = (type) => TYPE_LABELS[type] || titleCase(type || 'Project');

const LOADER_LABELS = {
  fabric: 'Fabric',
  forge: 'Forge',
  neoforge: 'NeoForge',
  quilt: 'Quilt',
  minecraft: 'Minecraft',
  iris: 'Iris',
  optifine: 'OptiFine',
  vanilla: 'Vanilla',
};
export const loaderLabel = (loader) => LOADER_LABELS[loader] || titleCase(loader);

export const categoryLabel = (category) => titleCase(category);

export const modrinthProjectUrl = (project) =>
  `${CONFIG.MODRINTH_SITE}/${encodeURIComponent(project.project_type)}/${encodeURIComponent(project.slug)}`;

export const modrinthProfileUrl = () =>
  `${CONFIG.MODRINTH_SITE}/user/${encodeURIComponent(CONFIG.CREATOR_USERNAME)}`;

const SUPPORT_LABELS = { required: 'Required', optional: 'Optional', unsupported: 'Unsupported', unknown: 'Unknown' };
export const supportLabel = (value) => SUPPORT_LABELS[value] || 'Unknown';

export function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}
