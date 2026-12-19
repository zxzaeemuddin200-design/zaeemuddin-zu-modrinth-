// ZU Projects — site configuration.
// Everything in this file is PUBLIC (it ships to the browser). Never put
// secret keys here. The Supabase *anon* key is designed to be public; the
// service-role key must only ever live in Supabase Edge Function secrets.

export const CONFIG = {
  // Modrinth creator whose public projects are displayed.
  CREATOR_USERNAME: 'zaeemuddin_ZU',

  SITE_NAME: 'ZU Projects',

  // Public URL of the deployed site, no trailing slash (used for canonical
  // and Open Graph URLs). Leave empty to use the current origin.
  SITE_URL: '',

  MODRINTH_API: 'https://api.modrinth.com/v2',
  MODRINTH_SITE: 'https://modrinth.com',

  // How long fetched Modrinth data is reused before it is requested again.
  CACHE_TTL_MS: 10 * 60 * 1000,

  // --- Feedback backend (Supabase) -------------------------------------
  // Example: https://abcdefghijkl.supabase.co
  SUPABASE_URL: '',
  // Project Settings -> API -> "anon" / publishable key (safe to expose).
  SUPABASE_ANON_KEY: '',
  // Leave empty to use `${SUPABASE_URL}/functions/v1/submit-feedback`.
  FEEDBACK_ENDPOINT: '',

  // Optional Cloudflare Turnstile site key (extra spam protection).
  // If set, the Edge Function must also have TURNSTILE_SECRET configured.
  TURNSTILE_SITE_KEY: '',
};

export function feedbackEndpoint() {
  if (CONFIG.FEEDBACK_ENDPOINT) return CONFIG.FEEDBACK_ENDPOINT;
  if (CONFIG.SUPABASE_URL) return `${CONFIG.SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/submit-feedback`;
  return '';
}
