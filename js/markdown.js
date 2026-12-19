// Minimal, safe Markdown renderer for Modrinth changelogs and descriptions.
// It builds DOM nodes (never HTML strings) and strips raw HTML, so content
// coming from the API cannot execute anything or inject markup.

import { h } from './dom.js';

const SAFE_URL = /^https?:\/\//i;

function stripHtml(source) {
  return source.replace(/<!--[\s\S]*?-->/g, '').replace(/<\/?[a-zA-Z][^>]*>/g, '');
}

const INLINE_PATTERN =
  /`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\s][^*]*)\*|\b_([^_\s][^_]*)_\b|(!?)\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|(https?:\/\/[^\s<>]+[^\s<>.,;:!?)])/g;

function renderInline(text) {
  const nodes = [];
  const pattern = new RegExp(INLINE_PATTERN.source, 'g');
  let lastIndex = 0;
  let match;
  while ((match = pattern.exec(text))) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    if (match[1] !== undefined) {
      nodes.push(h('code', { text: match[1] }));
    } else if (match[2] !== undefined || match[3] !== undefined) {
      nodes.push(h('strong', {}, ...renderInline(match[2] ?? match[3])));
    } else if (match[4] !== undefined || match[5] !== undefined) {
      nodes.push(h('em', {}, ...renderInline(match[4] ?? match[5])));
    } else if (match[7] !== undefined) {
      const isImage = match[6] === '!';
      const url = match[8];
      const label = match[7] || url;
      if (SAFE_URL.test(url)) {
        nodes.push(
          h('a', { href: url, target: '_blank', rel: 'noopener noreferrer nofollow', text: isImage ? `[image: ${label}]` : label }),
        );
      } else {
        nodes.push(label);
      }
    } else if (match[9] !== undefined) {
      nodes.push(h('a', { href: match[9], target: '_blank', rel: 'noopener noreferrer nofollow', text: match[9] }));
    }
    lastIndex = pattern.lastIndex;
  }
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

const BULLET = /^\s*[-*+]\s+/;
const ORDERED = /^\s*\d+[.)]\s+/;
const BLOCK_START = /^(#{1,6}\s|```|\s*>|\s*[-*+]\s+|\s*\d+[.)]\s+)/;

export function renderMarkdown(source) {
  const root = h('div', { class: 'md' });
  const lines = stripHtml(String(source || '')).replace(/\r\n?/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*$/.test(line)) {
      i++;
      continue;
    }
    if (/^```/.test(line)) {
      const buffer = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buffer.push(lines[i++]);
      i++;
      root.append(h('pre', {}, h('code', { text: buffer.join('\n') })));
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = Math.min(heading[1].length + 2, 6);
      root.append(h(`h${level}`, {}, ...renderInline(heading[2].trim())));
      i++;
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      root.append(h('hr'));
      i++;
      continue;
    }
    if (/^\s*>/.test(line)) {
      const buffer = [];
      while (i < lines.length && /^\s*>/.test(lines[i])) buffer.push(lines[i++].replace(/^\s*>\s?/, ''));
      root.append(h('blockquote', {}, ...renderInline(buffer.join(' '))));
      continue;
    }
    if (BULLET.test(line) || ORDERED.test(line)) {
      const ordered = ORDERED.test(line);
      const marker = ordered ? ORDERED : BULLET;
      const list = h(ordered ? 'ol' : 'ul');
      while (i < lines.length && marker.test(lines[i])) {
        list.append(h('li', {}, ...renderInline(lines[i].replace(marker, '').trim())));
        i++;
      }
      root.append(list);
      continue;
    }
    const buffer = [];
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !BLOCK_START.test(lines[i])) buffer.push(lines[i++].trim());
    if (buffer.length === 0) buffer.push(lines[i++].trim());
    root.append(h('p', {}, ...renderInline(buffer.join(' '))));
  }
  return root;
}
