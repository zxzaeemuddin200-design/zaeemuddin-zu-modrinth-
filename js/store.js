// Shared state for the creator profile and project list.

import { getCreator, getCreatorProjects } from './api.js';

export const state = {
  creator: null,
  projects: [],
  refreshedAt: null,
  stale: false,
  loading: false,
  error: null,
};

const listeners = new Set();
export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const emit = () => listeners.forEach((listener) => listener(state));

// Only show projects that are visible to the public.
const HIDDEN_STATUSES = new Set(['draft', 'rejected', 'processing', 'withheld', 'scheduled', 'private', 'unlisted']);
const isPublic = (project) => !HIDDEN_STATUSES.has(project.status);

let pending = null;

export function loadData({ force = false } = {}) {
  if (pending && !force) return pending;
  state.loading = true;
  state.error = null;
  emit();
  pending = (async () => {
    try {
      const [creator, projects] = await Promise.all([getCreator({ force }), getCreatorProjects({ force })]);
      state.creator = creator.data;
      state.projects = (Array.isArray(projects.data) ? projects.data : []).filter(isPublic);
      state.refreshedAt = Math.min(creator.fetchedAt, projects.fetchedAt);
      state.stale = Boolean(creator.stale || projects.stale);
    } catch (error) {
      state.error = error;
    } finally {
      state.loading = false;
      pending = null;
      emit();
    }
  })();
  return pending;
}

export function findProject(slugOrId) {
  const needle = String(slugOrId).toLowerCase();
  return state.projects.find((p) => p.slug.toLowerCase() === needle || p.id === slugOrId) || null;
}
