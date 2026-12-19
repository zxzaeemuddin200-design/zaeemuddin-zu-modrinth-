# ZU Projects

A creator hub for the Modrinth account **zaeemuddin_ZU**: it lists every public project live from the Modrinth API, shows release history and changelogs with download buttons, collects feedback and bug reports into a database, and has a private admin dashboard to review them.

- Frontend: plain HTML, CSS and JavaScript (ES modules). No framework, no build step, no npm dependencies.
- Data: the official [Modrinth API v2](https://docs.modrinth.com/api/), fetched in the visitor's browser.
- Backend: [Supabase](https://supabase.com) (Postgres, Auth, one Edge Function) for feedback storage and the admin login.

> **Read "Known limitations" at the bottom before launch.** The most important one: the site was built and tested in a sandbox that could not reach `api.modrinth.com` or Supabase, so the first real-world check is yours (see "First-launch checklist").

---

## Folder structure

```
zu-projects/
├── index.html              public site shell (header, footer, <main id="app">)
├── styles.css              all public styling (dark / emerald theme)
├── app.js                  entry point: router + mobile menu
├── admin.html              private admin page (noindex)
├── admin.css               admin-only styles
├── js/
│   ├── config.js           <-- the ONLY file you need to edit (public settings)
│   ├── api.js              Modrinth client: caching, request de-duplication, errors
│   ├── store.js            creator + project list state, refresh logic
│   ├── router.js           History-API router (clean /project/<slug> URLs)
│   ├── seo.js              per-page title, description, Open Graph, canonical
│   ├── dom.js              safe DOM helpers + icons (never injects HTML strings)
│   ├── format.js           number/date/label formatting
│   ├── markdown.js         safe Markdown renderer for changelogs/descriptions
│   ├── admin.js            admin login + feedback dashboard
│   └── views/              home.js, project.js, feedback.js, notfound.js
├── supabase/
│   ├── schema.sql          feedback + admins tables, RLS policies
│   └── functions/submit-feedback/
│       ├── index.ts        public submission API (Edge Function)
│       └── validate.js     server-side validation (unit tested)
├── scripts/
│   ├── dev-server.mjs      local static server with SPA fallback + production headers
│   └── test-validate.mjs   unit tests for validate.js
├── _headers                security headers + CSP (Netlify / Cloudflare Pages)
├── _redirects              /admin and SPA fallback rules (Netlify)
├── robots.txt, favicon.svg, og-image.png, package.json
```

---

## Run it locally

Requires Node 18+ (only for the tiny dev server; the site itself has no build).

```bash
cd zu-projects
node scripts/dev-server.mjs        # http://localhost:8080
```

Open <http://localhost:8080>. The project list will load from Modrinth straight away. The feedback form shows a "not configured" notice until you finish the backend setup below, which is intentional: it never pretends to save anything.

Do not open `index.html` by double-clicking it; ES modules and clean URLs need a web server.

---

## Backend setup (feedback storage + admin)

You need a free Supabase account.

### 1. Create the project and the table
1. Create a new project at <https://supabase.com/dashboard>.
2. Open the **SQL Editor**, paste the whole of `supabase/schema.sql`, and run it.
   This creates `feedback` and `admins`, turns on Row Level Security, and gives the public **no** direct access to either table.

### 2. Create your admin login
1. In the dashboard go to **Authentication → Users → Add user**, enter your email and a strong password, and tick auto-confirm.
2. In the SQL Editor run (use your own email):
   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'you@example.com';
   ```
3. In the Authentication settings, **turn off new-user sign-ups** so nobody else can create accounts. (Even if they did, they could not read feedback because they are not in `public.admins`, but there is no reason to allow it.)

### 3. Deploy the submission function
Install the [Supabase CLI](https://supabase.com/docs/guides/cli), then:

```bash
supabase login
supabase link --project-ref <your-project-ref>

# Secrets (stored on Supabase, never in the website)
supabase secrets set ALLOWED_ORIGINS=https://your-site-domain.example
supabase secrets set IP_HASH_SALT="$(openssl rand -hex 32)"
# optional extra spam protection (see Turnstile below):
# supabase secrets set TURNSTILE_SECRET=<secret>

supabase functions deploy submit-feedback --no-verify-jwt
```

`--no-verify-jwt` is required because visitors are anonymous; the function does its own validation, honeypot, timing check and IP rate limiting. `ALLOWED_ORIGINS` can list several origins separated by commas (add `http://localhost:8080` while testing).

### 4. Put the public settings in `js/config.js`
```js
SUPABASE_URL: 'https://<project-ref>.supabase.co',
SUPABASE_ANON_KEY: '<anon / publishable key from Project Settings → API>',
SITE_URL: 'https://your-site-domain.example',   // for canonical + Open Graph URLs
```
The anon key is meant to be public. **Never** put the service-role key anywhere in this folder; it is only used inside the Edge Function, where Supabase injects it automatically.

### Optional: Cloudflare Turnstile
Create a Turnstile widget, set `TURNSTILE_SITE_KEY` in `js/config.js` and `TURNSTILE_SECRET` as a function secret. The form then requires the challenge and the function verifies it.

### How the spam protection and security work
| Layer | Where | What it does |
|---|---|---|
| Honeypot field | form + function | Bots that fill the hidden field are silently dropped |
| Minimum fill time | form + function | Submissions faster than 2.5 s after page load are rejected |
| Validation | form + function | Same limits on both sides; the server never trusts the browser |
| IP rate limit | function | Max 3 per 10 minutes and 15 per day per IP (stored only as a salted SHA-256 hash) |
| Turnstile (optional) | form + function | Challenge verified server-side |
| RLS | database | Public has no access to tables; only users in `public.admins` can read, update or delete |
| CORS allow-list | function | Rejects browser submissions from other origins |

---

## Deploy

The site is static, so any static host works. Use the **repository root as the publish directory, with no build command.**

**Cloudflare Pages** (recommended: free, global CDN)
1. Push the folder to a Git repository (or use direct upload).
2. Create a Pages project, framework preset *None*, build command empty, output directory `/`.
3. Cloudflare Pages treats a site without a `404.html` as a single-page app, so unknown paths already fall back to `index.html` and `/admin` resolves to `admin.html`. If its build log complains about the rule in `_redirects`, delete that file.

**Netlify**: drag the folder into <https://app.netlify.com/drop>, or connect the repository (build command empty, publish directory `.`). `_redirects` and `_headers` are applied automatically.

After deploying:
1. Set `SITE_URL` in `js/config.js` and redeploy.
2. Add your final domain to the function's `ALLOWED_ORIGINS` secret.
3. If you use a custom Supabase domain, update `connect-src` in `_headers`.

The site must be served from the **domain root** (not a sub-folder), because internal links are absolute (`/project/...`).

---

## First-launch checklist

Please do these once on the real deployment; they cover exactly what could not be tested from the build sandbox:

1. **Modrinth data**: open the home page. You should see your real projects, the stat tiles, and "Live data from Modrinth, fetched …". Open each project and check versions, changelogs and download buttons. Open the browser console (F12) and confirm there are no errors.
2. **Feedback**: submit a test report. It should appear in Supabase → Table editor → `feedback` with status `pending`.
3. **Admin**: open `/admin`, sign in, check you see the test report, change its status, then delete it.
4. **RLS really blocks the public** (run in a terminal, with your values):
   ```bash
   curl -s "https://<ref>.supabase.co/rest/v1/feedback?select=*" -H "apikey: <anon key>"
   ```
   This must return an error / permission denied (or an empty list), never your submissions.
5. **Not-an-admin check**: if you create a second Auth user that is not in `public.admins`, signing in at `/admin` must show "Not authorized".

---

## How it works

- **Data & caching** (`js/api.js`): each Modrinth request is cached in memory and `localStorage` for 10 minutes (`CACHE_TTL_MS`), identical in-flight requests are shared, and the **Refresh** button bypasses the cache. If Modrinth cannot be reached, the last saved data is shown with a warning instead of an empty page. A `429` produces a clear rate-limit message.
- **Public projects only**: drafts, rejected, processing, withheld, scheduled, private and unlisted projects are hidden.
- **Project pages** (`/project/<slug>`): fetch the project, its versions and its team in parallel. A project is shown only if the creator is on its team, so the site cannot be used to display someone else's project by editing the URL.
- **Safe rendering**: all API text is inserted as text nodes. Changelogs and descriptions go through a Markdown renderer that strips raw HTML and refuses non-`http(s)` links. A strict Content-Security-Policy (`_headers`) adds a second layer.
- **Admin**: signs in with Supabase Auth (email + password) over HTTPS. The access token is kept in `sessionStorage` (cleared when the tab closes) and refreshed automatically. Authorization is decided by Postgres, not by the page.

### Everyday edits
| I want to… | Edit |
|---|---|
| Change creator, site name, cache time, keys | `js/config.js` |
| Change colors / fonts | variables at the top of `styles.css` |
| Change hero text | `js/views/home.js` (the "Built for the blocky world." block) |
| Change feedback categories | `CATEGORIES` in `js/views/feedback.js`, `validate.js` and the `check` in `schema.sql` (keep all three in sync) |

---

## Testing report

Tested with headless Chrome (puppeteer-core) against the real site files, using a **local mock** of the Modrinth v2 API and of Supabase, because the build sandbox's network policy blocked both services. The mocks follow the documented response schema and run the real `validate.js`.

**Unit tests** (`npm test`): server validation accepts good input, normalizes email/whitespace, strips control characters, and rejects bad titles, descriptions, categories, slugs, loaders, emails and non-object bodies.

**Browser tests (17, all passing at delivery):**

| Area | What was checked |
|---|---|
| Home | Only public projects shown (draft hidden); totals and follower sums computed from API data; refresh time shown; creator chip and About from API; no console errors or CSP violations |
| Search & filters | Live search, empty state and "Clear filters", type chips with counts, sort by downloads / updated / name, filters kept in the URL and restored on reload |
| Fallbacks | Project without an icon shows a placeholder; creator without an avatar renders cleanly |
| Project page | Overview, owner, license, dates, compatibility chips (collapse when long), environment, links; version list with load-more (8 at a time), release-type filter, filenames, sizes, extra files, download links to Modrinth's CDN; per-page title / canonical / Open Graph |
| Security | `<script>`, `onerror=` and `javascript:` links in changelogs or descriptions never execute or render as links; unsafe wiki URL ignored |
| Routing | Deep links, back/forward, a project owned by someone else → "not found", unknown slug and unknown path → not-found pages (`noindex`) |
| Errors | API down → error state with working retry; refresh failing → saved data shown with warning; HTTP 429 → rate-limit message |
| Caching | Reload within the cache window makes no new project-list request; manual refresh does |
| Feedback | Empty and invalid submissions show field errors and focus the first one; project preselected from the project page; too-fast submission rejected by the server and form stays usable; valid submission stored with the right fields; honeypot silently dropped; form disabled with a notice when no backend is configured |
| Admin | Wrong password; signed-in non-admin blocked; admin sees inbox; search, project / category / status filters; summary counts; detail view shows text as plain text (HTML not interpreted); status changes; two-step delete; sign-out clears the session |
| Responsive | No horizontal overflow at 375 px and 768 px on every page; mobile menu opens, navigates and closes |
| Static | Favicon, Open Graph image, robots.txt and security headers served |

Bugs found and fixed during testing: a literal "null" appearing on project pages (and potentially in the About card), and cramped admin status tiles. A regression test now fails if "null" / "undefined" ever appears as page text.

---

## Known limitations

1. **Not verified against the live services.** The Modrinth API and Supabase could not be reached from the build environment. The code follows the documented API and the mock tests pass, but the real Modrinth responses, the deployed Edge Function and the real RLS policies have not been exercised. Use the first-launch checklist. Treat `supabase/functions/submit-feedback/index.ts` and `schema.sql` as reviewed-but-unexecuted until you have run steps 2 to 5.
2. **No "creator followers" number exists.** Modrinth's user API has no follower count for people. The dashboard shows **project followers** (the sum across projects) and labels it as such.
3. **Per-project SEO is set by JavaScript.** Titles, descriptions and Open Graph tags update when a page loads, which search engines that run JavaScript will see; link previews on chat apps and social sites generally do not run JavaScript and will show the generic site preview. Fixing that needs server-side or pre-rendered pages.
4. **Browsers cannot set a custom `User-Agent`.** Modrinth asks API clients to identify themselves, but browsers do not allow scripts to change that header. Caching keeps request volume low (the project list is one request per visitor per 10 minutes). If you ever get heavy traffic, put a small caching proxy in front of the API.
5. **Admin inbox loads the newest 1,000 reports** and filters them in the browser. Fine for a personal project; add server-side paging if you outgrow it.
6. **Rate limiting is per IP.** Visitors behind one shared IP (school, campus) share the allowance. Turnstile is the stronger protection if spam becomes a problem.
7. **Admin hardening is basic.** Email + password via Supabase Auth, no built-in 2FA prompt in this UI. Use a long unique password and keep sign-ups disabled; Supabase also offers MFA you can enable later.
8. **No email notification** when new feedback arrives; you review it in `/admin`. A Supabase Database Webhook can send an email on insert if you want that later.
9. **Served from the domain root only**, and the CSP in `_headers` assumes `*.supabase.co` and `api.modrinth.com`.
