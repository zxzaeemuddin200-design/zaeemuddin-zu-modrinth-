// Supabase Edge Function: submit-feedback
// Public endpoint that validates a feedback submission and stores it.
//
// Deploy with JWT verification off (visitors are anonymous; this function
// does its own validation, spam checks and rate limiting):
//   supabase functions deploy submit-feedback --no-verify-jwt
//
// Secrets (supabase secrets set NAME=value):
//   ALLOWED_ORIGINS   comma-separated site origins, e.g. https://zu-projects.pages.dev
//   IP_HASH_SALT      any long random string (IP addresses are stored only as salted hashes)
//   TURNSTILE_SECRET  optional, enables Cloudflare Turnstile verification
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.

import { createClient } from 'jsr:@supabase/supabase-js@2';
import { validateFeedback } from './validate.js';

const MIN_FILL_MS = 2500; // humans cannot fill the form faster than this
const MAX_BODY_BYTES = 20_000;
const BURST_LIMIT = 3; // submissions per IP per 10 minutes
const BURST_WINDOW_MS = 10 * 60 * 1000;
const DAILY_LIMIT = 15; // submissions per IP per 24 hours

const allowedOrigins = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

function corsHeaders(origin: string | null): Record<string, string> {
  const allowed = origin && (allowedOrigins.includes('*') || allowedOrigins.includes(origin));
  return {
    'Access-Control-Allow-Origin': allowed ? origin! : allowedOrigins[0] ?? 'null',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(status: number, body: unknown, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...corsHeaders(origin) },
  });
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function verifyTurnstile(token: unknown, ip: string) {
  const secret = Deno.env.get('TURNSTILE_SECRET');
  if (!secret) return true; // Turnstile not enabled
  if (typeof token !== 'string' || !token) return false;
  const form = new FormData();
  form.set('secret', secret);
  form.set('response', token);
  if (ip) form.set('remoteip', ip);
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const result = await response.json();
    return result.success === true;
  } catch {
    return false;
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin');

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(origin) });
  if (request.method !== 'POST') return json(405, { error: 'Method not allowed.' }, origin);

  // Reject submissions from other websites when an allow-list is configured.
  if (allowedOrigins.length && !allowedOrigins.includes('*') && (!origin || !allowedOrigins.includes(origin))) {
    return json(403, { error: 'Origin not allowed.' }, origin);
  }

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return json(413, { error: 'Submission is too large.' }, origin);

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw);
  } catch {
    return json(400, { error: 'Invalid request body.' }, origin);
  }

  // Honeypot: real visitors never fill this. Pretend success so bots learn nothing.
  if (typeof body.website === 'string' && body.website.trim() !== '') return json(201, { ok: true }, origin);

  const elapsed = Number(body.elapsed_ms);
  if (!Number.isFinite(elapsed) || elapsed < MIN_FILL_MS) {
    return json(429, { error: 'That was a bit fast. Please wait a moment and send again.' }, origin);
  }

  const validation = validateFeedback(body) as
    | { ok: true; value: Record<string, unknown> }
    | { ok: false; errors: Record<string, string> };
  if (!validation.ok) return json(400, { error: 'Please fix the highlighted fields.', errors: validation.errors }, origin);

  const ip = (request.headers.get('cf-connecting-ip') ?? request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  if (!(await verifyTurnstile(body.turnstile_token, ip))) {
    return json(400, { error: 'Spam check failed. Please reload the page and try again.' }, origin);
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Rate limiting by salted IP hash.
  const ipHash = await sha256(`${Deno.env.get('IP_HASH_SALT') ?? ''}:${ip || 'unknown'}`);
  const burstSince = new Date(Date.now() - BURST_WINDOW_MS).toISOString();
  const daySince = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const [burst, daily] = await Promise.all([
    supabase.from('feedback').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', burstSince),
    supabase.from('feedback').select('id', { count: 'exact', head: true }).eq('ip_hash', ipHash).gte('created_at', daySince),
  ]);
  if (burst.error || daily.error) {
    console.error('rate-limit lookup failed', burst.error ?? daily.error);
    return json(500, { error: 'Could not save your feedback right now. Please try again later.' }, origin);
  }
  if ((burst.count ?? 0) >= BURST_LIMIT || (daily.count ?? 0) >= DAILY_LIMIT) {
    return json(429, { error: 'Too many submissions from your network. Please try again later.' }, origin);
  }

  const { error } = await supabase.from('feedback').insert({
    ...validation.value,
    ip_hash: ipHash,
    user_agent: (request.headers.get('user-agent') ?? '').slice(0, 300) || null,
  });
  if (error) {
    console.error('insert failed', error);
    return json(500, { error: 'Could not save your feedback right now. Please try again later.' }, origin);
  }

  return json(201, { ok: true }, origin);
});
