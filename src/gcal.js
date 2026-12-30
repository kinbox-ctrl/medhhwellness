// Google Calendar: one Medhh Google account is connected from /admin; every bookable
// session can get its own calendar event with a Google Meet link, and paid members are
// added to that event as guests so Google sends them the invite too.
//
// Needs GOOGLE_CLIENT_ID (variable) and GOOGLE_CLIENT_SECRET (secret) from a Google Cloud
// OAuth client of type "Web application" with this redirect URI:
//   https://medhhwellness.com/admin/google/callback

const SCOPES = 'openid email https://www.googleapis.com/auth/calendar.events';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const tokenUrl = env => env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const calUrl = env => env.GOOGLE_CALENDAR_URL || 'https://www.googleapis.com/calendar/v3';
const TZ = 'Asia/Kolkata';

export const gcalReady = env => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
export const redirectUri = (env, url) => `${(env.SITE_URL || url.origin).replace(/\/+$/, '')}/admin/google/callback`;

let ready = false;
export async function ensureGcal(env) {
  if (ready) return;
  await env.DB.prepare(`create table if not exists google_auth (
    id integer primary key check (id = 1),
    email text not null default '',
    refresh_token text not null default '',
    calendar_id text not null default 'primary',
    error text not null default '',
    connected_at text not null default (datetime('now'))
  )`).run();
  const cols = (await env.DB.prepare('pragma table_info(slots)').all()).results.map(c => c.name);
  if (cols.length && !cols.includes('gcal_event_id')) await env.DB.prepare("alter table slots add column gcal_event_id text not null default ''").run();
  ready = true;
}

export async function gcalAccount(env) {
  await ensureGcal(env);
  const row = await env.DB.prepare('select email, calendar_id, error, connected_at, refresh_token != \'\' as linked from google_auth where id = 1').first();
  return row && row.linked ? row : null;
}

/* ---------- OAuth ---------- */

const enc = new TextEncoder();
async function sign(env, msg) {
  const key = await crypto.subtle.importKey('raw', enc.encode('medhh-gcal:' + (env.ADMIN_PASSWORD || 'dev')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg)))].map(b => b.toString(16).padStart(2, '0')).join('');
}

// Called by a signed-in admin: send them to Google's consent screen.
export async function connectUrl(env, url) {
  const exp = Date.now() + 10 * 60_000;
  const state = `${exp}.${await sign(env, 'state:' + exp)}`;
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(env, url), response_type: 'code', scope: SCOPES,
    access_type: 'offline', prompt: 'consent', include_granted_scopes: 'true', state,
  });
  return `${AUTH_URL}?${q}`;
}

// Google redirects back here (cross-site, so the admin cookie is not sent: the signed state
// proves an admin started this within the last 10 minutes).
export async function googleCallback(req, env, url) {
  const page = (msg) => new Response(
    `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=/admin?tab=classes&msg=${encodeURIComponent(msg)}"><title>Google Calendar</title><p style="font:16px system-ui;padding:24px">${msg.replace(/</g, '&lt;')} <a href="/admin?tab=classes">Back to admin</a></p>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
  if (!gcalReady(env)) return page('Google Calendar is not set up yet.');
  const q = url.searchParams;
  const [exp, mac] = String(q.get('state') || '').split('.');
  if (!exp || +exp < Date.now() || mac !== await sign(env, 'state:' + exp)) return page('That Google sign-in link expired. Press "Connect Google Calendar" again.');
  if (q.get('error')) return page(q.get('error') === 'access_denied' ? 'Google Calendar was not connected (access was not allowed).' : `Google said: ${q.get('error')}`);
  const r = await fetch(tokenUrl(env), {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: q.get('code') || '', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectUri(env, url), grant_type: 'authorization_code' }),
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.refresh_token) return page(`Could not connect Google Calendar${t.error_description ? `: ${t.error_description}` : t.error ? `: ${t.error}` : ''}. Please try again.`);
  if (!String(t.scope || '').includes('calendar.events')) return page('Calendar access was not ticked on the Google screen. Press "Connect Google Calendar" again and allow it.');
  let email = '';
  try { email = JSON.parse(atob(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email || ''; } catch {}
  await ensureGcal(env);
  await env.DB.prepare(`insert into google_auth (id, email, refresh_token, error, connected_at) values (1, ?, ?, '', datetime('now'))
    on conflict(id) do update set email = excluded.email, refresh_token = excluded.refresh_token, error = '', connected_at = excluded.connected_at`).bind(email, t.refresh_token).run();
  cache = { token: t.access_token, until: Date.now() + (t.expires_in || 3000) * 1000 - 60_000 };
  return page(`Google Calendar connected${email ? ` (${email})` : ''}. New sessions now get a Google Meet link automatically.`);
}

export async function disconnect(env) {
  await ensureGcal(env);
  const row = await env.DB.prepare('select refresh_token from google_auth where id = 1').first();
  if (row?.refresh_token && !env.GOOGLE_TOKEN_URL) {
    await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: row.refresh_token }) }).catch(() => {});
  }
  await env.DB.prepare('delete from google_auth').run();
  cache = null;
}

let cache = null;
async function accessToken(env) {
  if (cache && cache.until > Date.now()) return cache.token;
  const row = await gcalAccount(env);
  if (!row || !gcalReady(env)) throw new GcalError('Google Calendar is not connected.');
  const { refresh_token } = await env.DB.prepare('select refresh_token from google_auth where id = 1').first();
  const r = await fetch(tokenUrl(env), {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ refresh_token, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, grant_type: 'refresh_token' }),
  });
  const t = await r.json().catch(() => ({}));
  if (!r.ok || !t.access_token) {
    const msg = t.error === 'invalid_grant' ? 'Google access was removed or expired. Connect Google Calendar again.' : `Google sign-in failed (${t.error || r.status}).`;
    await env.DB.prepare('update google_auth set error = ? where id = 1').bind(msg).run();
    throw new GcalError(msg);
  }
  if (row.error) await env.DB.prepare("update google_auth set error = '' where id = 1").run();
  cache = { token: t.access_token, until: Date.now() + (t.expires_in || 3000) * 1000 - 60_000 };
  return cache.token;
}

export class GcalError extends Error {}

async function api(env, method, path, body) {
  const token = await accessToken(env);
  const r = await fetch(`${calUrl(env)}${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (method === 'DELETE' && (r.status === 404 || r.status === 410)) return null;
  const data = r.status === 204 ? null : await r.json().catch(() => ({}));
  if (!r.ok) throw new GcalError(`Google Calendar: ${data?.error?.message || r.status}`);
  return data;
}

const calPath = async env => `/calendars/${encodeURIComponent((await gcalAccount(env))?.calendar_id || 'primary')}/events`;
const endOf = (startIso, minutes) => new Date(Date.parse(startIso) + minutes * 60_000).toISOString();
const meetOf = ev => ev?.hangoutLink || ev?.conferenceData?.entryPoints?.find(e => e.entryPointType === 'video')?.uri || '';

function eventBody(slot) {
  return {
    summary: `${slot.title} · Medhh Wellness`,
    description: [slot.description, 'Live session booked through medhhwellness.com/account.'].filter(Boolean).join('\n\n'),
    start: { dateTime: new Date(slot.starts_at).toISOString(), timeZone: TZ },
    end: { dateTime: endOf(slot.starts_at, slot.minutes), timeZone: TZ },
    guestsCanSeeOtherGuests: false, guestsCanInviteOthers: false,
    reminders: { useDefault: true },
  };
}

// Create the calendar event with a new Meet room; stores the event id and link on the slot.
export async function createMeetEvent(env, slot) {
  const base = await calPath(env);
  let ev = await api(env, 'POST', `${base}?conferenceDataVersion=1&sendUpdates=none`, {
    ...eventBody(slot),
    conferenceData: { createRequest: { requestId: `medhh-${slot.id}-${crypto.randomUUID()}`, conferenceSolutionKey: { type: 'hangoutsMeet' } } },
  });
  for (let i = 0; i < 3 && !meetOf(ev) && ev?.conferenceData?.createRequest?.status?.statusCode === 'pending'; i++) {
    await new Promise(r => setTimeout(r, 800));
    ev = await api(env, 'GET', `${base}/${encodeURIComponent(ev.id)}`);
  }
  const link = meetOf(ev);
  await env.DB.prepare('update slots set gcal_event_id = ?, meet_link = case when ? != \'\' then ? else meet_link end where id = ?')
    .bind(ev.id, link, link, slot.id).run();
  if (!link) throw new GcalError('Google created the event but no Meet link yet. Press "Make a Meet link" again in a minute.');
  return link;
}

export async function updateEvent(env, slot) {
  if (!slot.gcal_event_id) return;
  await api(env, 'PATCH', `${await calPath(env)}/${encodeURIComponent(slot.gcal_event_id)}?sendUpdates=all`, eventBody(slot));
}

export async function deleteEvent(env, slot) {
  if (!slot.gcal_event_id) return;
  await api(env, 'DELETE', `${await calPath(env)}/${encodeURIComponent(slot.gcal_event_id)}?sendUpdates=all`);
}

// Add (or remove) a member as a guest; Google emails them the invite with the Meet link.
export async function setGuest(env, slot, { email, name }, add = true) {
  if (!slot.gcal_event_id || !email) return;
  const base = `${await calPath(env)}/${encodeURIComponent(slot.gcal_event_id)}`;
  const ev = await api(env, 'GET', base);
  const list = (ev.attendees || []).filter(a => a.email.toLowerCase() !== email.toLowerCase());
  if (add) list.push({ email, displayName: name || undefined });
  else if (list.length === (ev.attendees || []).length) return;
  await api(env, 'PATCH', `${base}?sendUpdates=all`, { attendees: list });
}
