// Server-side validation for feedback submissions.
// Plain JavaScript on purpose so it can be unit-tested with Node and imported
// by the Deno Edge Function. Keep limits in sync with js/views/feedback.js
// and supabase/schema.sql.

export const CATEGORIES = ['bug', 'feature', 'feedback', 'compatibility', 'other'];
export const LOADERS = ['fabric', 'forge', 'neoforge', 'quilt', 'other'];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG_PATTERN = /^[a-z0-9][a-z0-9._-]{0,99}$/i;
// Strip control characters (except tab/newline in long text).
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function text(value, { multiline = false } = {}) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(multiline ? CONTROL_CHARS : /[\u0000-\u001F\u007F]/g, '');
  return cleaned.trim();
}

/**
 * @param {unknown} input parsed JSON body
 * @returns {{ ok: true, value: object } | { ok: false, errors: Record<string, string> }}
 */
export function validateFeedback(input) {
  const errors = {};
  const body = input && typeof input === 'object' ? input : {};

  const value = {
    name: text(body.name),
    project_slug: text(body.project_slug),
    project_title: text(body.project_title),
    category: text(body.category),
    title: text(body.title),
    description: text(body.description, { multiline: true }),
    minecraft_version: text(body.minecraft_version),
    loader: text(body.loader),
    project_version: text(body.project_version),
    contact_email: text(body.contact_email).toLowerCase(),
  };

  if (value.name.length > 80) errors.name = 'Name must be 80 characters or fewer.';
  if (!value.project_slug || !SLUG_PATTERN.test(value.project_slug)) errors.project_slug = 'Please choose which project this is about.';
  if (value.project_title.length > 150) value.project_title = value.project_title.slice(0, 150);
  if (!CATEGORIES.includes(value.category)) errors.category = 'Please choose a category.';
  if (value.title.length < 3 || value.title.length > 120) errors.title = 'Title must be between 3 and 120 characters.';
  if (value.description.length < 10 || value.description.length > 5000) errors.description = 'Details must be between 10 and 5000 characters.';
  if (value.minecraft_version.length > 32) errors.minecraft_version = 'Minecraft version is too long.';
  if (value.loader && !LOADERS.includes(value.loader)) errors.loader = 'Unknown mod loader.';
  if (value.project_version.length > 64) errors.project_version = 'Project version is too long.';
  if (value.contact_email && (value.contact_email.length > 254 || !EMAIL_PATTERN.test(value.contact_email))) {
    errors.contact_email = 'Please enter a valid email address or leave it empty.';
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      ...value,
      name: value.name || null,
      minecraft_version: value.minecraft_version || null,
      loader: value.loader || null,
      project_version: value.project_version || null,
      contact_email: value.contact_email || null,
    },
  };
}
