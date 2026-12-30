// "Continue with Google" for members (/account) and for the admin (/admin).
// Uses the same Google OAuth client as the calendar connection (GOOGLE_CLIENT_ID / _SECRET),
// with one extra authorised redirect URI:  https://medhhwellness.com/account/google/callback
//
// Members: a Google account signs in to the member with that Google ID or email; a new
// email creates the account and goes on to the registration form.
// Admin: only the Google account the class calendar is connected to may sign in.

import { gcalReady, gcalAccount } from './gcal.js';
import { ensureMembers, memberSessionCookie } from './members.js';
import { adminSessionCookie } from './admin.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenUrl = env => env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const NONCE = 'medhh_gs';
const base = (env, url) => (env.SITE_URL || url.origin).replace(/\/+$/, '');
export const signInRedirectUri = (env, url) => `${base(env, url)}/account/google/callback`;
export const googleSignInReady = env => gcalReady(env);

const enc = new TextEncoder();
async function sign(env, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode('medhh-gsignin:' + (env.ADMIN_PASSWORD || env.MEMBER_SECRET || 'dev')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg)))].map(b => b.toString(16).padStart(2, '0')).join('');
}
const cookieOf = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(name + '='))?.slice(name.length + 1);
const safeNext = (who, next) => who === 'admin' ? '/admin' : (/^\/account(\/[\w\-/]*)?(\?[\w=&%-]*)?$/.test(next || '') ? next : '/account');

// Start: send the browser to Google. `who` is 'member' or 'admin'.
export async function startGoogleSignIn(env, url, who) {
  const back = who === 'admin' ? '/admin' : '/account';
  if (!googleSignInReady(env)) return redirect(`${back}?msg=${encodeURIComponent('Google sign-in is not set up yet.')}`);
  if (who === 'admin' && !(await gcalAccount(env))) return redirect(`/admin?msg=${encodeURIComponent('Connect Google Calendar first (with your password); then that Google account can sign in here.')}`);
  const nonce = crypto.randomUUID(), exp = Date.now() + 10 * 60_000;
  const next = safeNext(who, url.searchParams.get('next'));
  const payload = `${who}|${exp}|${nonce}|${next}`;
  const state = `${btoa(payload).replace(/=+$/, '')}.${await sign(env, payload)}`;
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: signInRedirectUri(env, url), response_type: 'code',
    scope: 'openid email profile', state, prompt: 'select_account',
  });
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return new Response(null, { status: 303, headers: {
    Location: `${AUTH_URL}?${q}`, 'Cache-Control': 'no-store',
    // binds the sign-in to this browser (SameSite=Lax is sent when Google redirects back)
    'Set-Cookie': `${NONCE}=${nonce}; Path=/account/google; HttpOnly; SameSite=Lax; Max-Age=600${secure}`,
  } });
}

// Google sends the browser back here for both members and the admin.
export async function finishGoogleSignIn(req, env, url) {
  const q = url.searchParams;
  const [b64, mac] = String(q.get('state') || '').split('.');
  let who = 'member', exp = 0, nonce = '', next = '/account';
  try { [who, exp, nonce, next] = atob(b64).split('|'); } catch {}
  const back = who === 'admin' ? '/admin' : '/account';
  const fail = msg => redirect(`${back}?msg=${encodeURIComponent(msg)}`, clearNonce(url));
  if (!googleSignInReady(env)) return fail('Google sign-in is not set up yet.');
  if (!b64 || mac !== await sign(env, atob(b64)) || +exp < Date.now() || !nonce || cookieOf(req, NONCE) !== nonce) {
    return fail('That Google sign-in expired. Please try again.');
  }
  if (q.get('error')) return fail(q.get('error') === 'access_denied' ? 'Google sign-in was cancelled.' : `Google said: ${q.get('error')}`);

  const r = await fetch(tokenUrl(env), {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: q.get('code') || '', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: signInRedirectUri(env, url), grant_type: 'authorization_code' }),
  });
  const t = await r.json().catch(() => ({}));
  let id = {};
  try { id = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))); } catch {}
  // The ID token comes straight from Google's token endpoint over TLS, so its claims can be used as is.
  const email = String(id.email || '').toLowerCase();
  if (!r.ok || !id.sub || !email) return fail('Google sign-in did not work. Please try again.');
  if (id.email_verified === false || id.email_verified === 'false') return fail('That Google account’s email is not verified.');
  if (id.aud && id.aud !== env.GOOGLE_CLIENT_ID) return fail('Google sign-in did not work. Please try again.');
  const secure = url.protocol === 'https:';

  if (who === 'admin') {
    const allowed = String((await gcalAccount(env))?.email || '').toLowerCase();
    if (!allowed || email !== allowed) return fail(`${email} is not the Medhh admin account. Sign in with the Google account the class calendar uses, or with the password.`);
    // The admin cookie is SameSite=Strict, so it is set here and the page then moves to /admin
    // from this same site (a redirect chain that started at Google would not send it).
    return new Response(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=/admin"><title>Signing in…</title><p style="font:16px system-ui;padding:24px">Signing in… <a href="/admin">Continue to admin</a></p>`, {
      headers: [['Content-Type', 'text/html; charset=utf-8'], ['Cache-Control', 'no-store'], ['Referrer-Policy', 'no-referrer'],
        ['Set-Cookie', await adminSessionCookie(env, secure)], ['Set-Cookie', clearNonce(url)]],
    });
  }

  await ensureMembers(env);
  let m = await env.DB.prepare('select * from members where google_sub = ?').bind(id.sub).first()
    || await env.DB.prepare('select * from members where email = ?').bind(email).first();
  if (m && m.status !== 'active') return fail('This account is paused. Please message us on WhatsApp.');
  if (m && !m.google_sub) await env.DB.prepare('update members set google_sub = ? where id = ?').bind(id.sub, m.id).run();
  if (!m) {
    // New member: no password yet (they can set one later with "Forgot your password?").
    const salt = crypto.randomUUID(), unusable = 'google:' + crypto.randomUUID();
    const name = String(id.name || email.split('@')[0]).slice(0, 120);
    const ins = await env.DB.prepare('insert into members (email, name, phone, pw_salt, pw_hash, google_sub) values (?, ?, \'\', ?, ?, ?)')
      .bind(email, name, salt, unusable, id.sub).run();
    m = { id: ins.meta.last_row_id, pw_salt: salt, enrolled_at: null };
  }
  const to = m.enrolled_at ? safeNext('member', next) : '/account/register';
  return new Response(null, { status: 303, headers: [['Location', to], ['Cache-Control', 'no-store'],
    ['Set-Cookie', await memberSessionCookie(env, m, secure)], ['Set-Cookie', clearNonce(url)]] });
}

const clearNonce = url => `${NONCE}=; Path=/account/google; HttpOnly; SameSite=Lax; Max-Age=0${url.protocol === 'https:' ? '; Secure' : ''}`;
const redirect = (to, cookie) => new Response(null, { status: 303, headers: { Location: to, 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) } });
