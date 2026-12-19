// Modrinth API client with in-memory + localStorage caching and
// request de-duplication. Docs: https://docs.modrinth.com/api/
//
// Note: browsers do not allow scripts to set the User-Agent header, so the
// browser's own User-Agent is sent. Modrinth's API is CORS-enabled for this.

import { CONFIG } from './config.js';

const STORAGE_PREFIX = 'zu-projects:v1:';
const memoryCache = new Map();
const inflight = new Map();

export class ApiError extends Error {
  constructor(message, { status = 0, url = '' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.url = url;
  }
}

function readStored(key) {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStored(key, entry) {
  try {
    localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Storage may be full or disabled; caching is best-effort.
  }
}

async function request(path) {
  const url = `${CONFIG.MODRINTH_API}${path}`;
  let response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' } });
  } catch {
    throw new ApiError('Could not reach Modrinth. Check your connection and try again.', { url });
  }
  if (!response.ok) {
    if (response.status === 429) {
      throw new ApiError('Modrinth rate limit reached. Please wait a minute and try again.', { status: 429, url });
    }
    if (response.status === 404) throw new ApiError('Not found on Modrinth.', { status: 404, url });
    throw new ApiError(`Modrinth API responded with status ${response.status}.`, { status: response.status, url });
  }
  try {
    return await response.json();
  } catch {
    throw new ApiError('Modrinth returned an unreadable response.', { status: response.status, url });
  }
}

/**
 * GET a Modrinth API path through the cache.
 * Resolves to { data, fetchedAt, stale }. `stale` is true when the network
 * failed and previously cached data is being shown instead.
 */
export async function cachedGet(path, { force = false } = {}) {
  const now = Date.now();
  if (!force) {
    const inMemory = memoryCache.get(path) || readStored(path);
    if (inMemory && now - inMemory.t < CONFIG.CACHE_TTL_MS) {
      memoryCache.set(path, inMemory);
      return { data: inMemory.v, fetchedAt: inMemory.t, stale: false };
    }
    if (inflight.has(path)) return inflight.get(path);
  }

  const promise = (async () => {
    try {
      const data = await request(path);
      const entry = { t: Date.now(), v: data };
      memoryCache.set(path, entry);
      writeStored(path, entry);
      return { data, fetchedAt: entry.t, stale: false };
    } catch (error) {
      const fallback = memoryCache.get(path) || readStored(path);
      if (fallback && error.status !== 404) {
        return { data: fallback.v, fetchedAt: fallback.t, stale: true, error };
      }
      throw error;
    } finally {
      inflight.delete(path);
    }
  })();
  inflight.set(path, promise);
  return promise;
}

const creator = encodeURIComponent(CONFIG.CREATOR_USERNAME);
const enc = encodeURIComponent;

export const getCreator = (options) => cachedGet(`/user/${creator}`, options);
export const getCreatorProjects = (options) => cachedGet(`/user/${creator}/projects`, options);
export const getProject = (idOrSlug, options) => cachedGet(`/project/${enc(idOrSlug)}`, options);
export const getProjectVersions = (idOrSlug, options) => cachedGet(`/project/${enc(idOrSlug)}/version`, options);
export const getProjectMembers = (idOrSlug, options) => cachedGet(`/project/${enc(idOrSlug)}/members`, options);
