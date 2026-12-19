// Unit tests for the server-side feedback validation (no dependencies).
import assert from 'node:assert/strict';
import { validateFeedback } from '../supabase/functions/submit-feedback/validate.js';

const good = { name: ' Alex ', project_slug: 'zuoptifabric', project_title: 'ZUoptifabric', category: 'bug', title: 'Crash on start', description: 'The game crashes when I open the menu.', minecraft_version: '1.21.1', loader: 'fabric', project_version: '1.0.0', contact_email: 'Alex@Example.com' };
let r = validateFeedback(good);
assert.equal(r.ok, true);
assert.equal(r.value.name, 'Alex');
assert.equal(r.value.contact_email, 'alex@example.com');

r = validateFeedback({ ...good, name: '', minecraft_version: '', loader: '', project_version: '', contact_email: '' });
assert.equal(r.ok, true);
assert.equal(r.value.name, null);
assert.equal(r.value.loader, null);
assert.equal(r.value.contact_email, null);

for (const [patch, field] of [
  [{ title: 'ab' }, 'title'],
  [{ title: 'x'.repeat(121) }, 'title'],
  [{ description: 'short' }, 'description'],
  [{ description: 'x'.repeat(5001) }, 'description'],
  [{ category: 'hack' }, 'category'],
  [{ project_slug: '' }, 'project_slug'],
  [{ project_slug: '../etc' }, 'project_slug'],
  [{ loader: 'evil' }, 'loader'],
  [{ contact_email: 'not-an-email' }, 'contact_email'],
  [{ name: 'n'.repeat(81) }, 'name'],
]) {
  r = validateFeedback({ ...good, ...patch });
  assert.equal(r.ok, false, `expected failure for ${field}`);
  assert.ok(r.errors[field], `expected error on ${field}`);
}

r = validateFeedback(null);
assert.equal(r.ok, false);
r = validateFeedback({ ...good, title: 123, description: ['x'] });
assert.equal(r.ok, false);

// control characters are stripped
r = validateFeedback({ ...good, title: 'Hel\u0000lo\u0007 there' });
assert.equal(r.value.title, 'Hello there');
console.log('validate.js: all tests passed');
