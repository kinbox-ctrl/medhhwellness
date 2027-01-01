// Member accounts at /account: sign up, fill the Medhhyogshala registration form (enrolment), then pick sessions
// on a calendar and pay in advance. Once paid, the Google Meet link is emailed to the member and to Medhh.
//
// Payments: Razorpay. Switches on when these Worker settings exist:
//   RAZORPAY_KEY_ID          (variable, e.g. rzp_live_… or rzp_test_…)
//   RAZORPAY_KEY_SECRET      (secret)
//   RAZORPAY_WEBHOOK_SECRET  (secret, optional but recommended: Razorpay → Webhooks → URL /api/razorpay/webhook,
//                             events payment.captured + order.paid; catches payments whose browser tab closed early)
// Until then members can choose sessions, but paid sessions wait for payment (Monica can mark them paid in /admin).
// PAYMENTS_TEST=1 (only in .dev.vars, never in production) shows a "simulate payment" button for local testing.
import { config, inr } from './config.js';
import { fmtDate, fmtTime, groupWorkshops, mediaUrl } from './dynamic.js';
import { sendMail, ensureMailLog, icsFor, mailReady } from './mail.js';
import { ensureGcal, gcalAccount, setGuest } from './gcal.js';
import { startGoogleSignIn, finishGoogleSignIn, googleSignInReady } from './googleauth.js';

const COOKIE = 'medhh_member';
const SESSION_DAYS = 30;
export const PRIVATE_FOCUS = ['Yoga', 'Meditation', 'Pranayama', 'Vedic nutrition', 'Spiritual mentoring', 'Tarot reading', 'Something else'];
export const PRIVATE_LENGTHS = [30, 45, 60, 90];
export const HOLD_MIN = 20;                 // a seat is held this long while the member pays
const RESET_HOURS = 24;
const IST = 5.5 * 3600e3;

/* ---------- schema ---------- */

let ready = false;
export async function ensureMembers(env) {
  if (ready) return;
  await env.DB.batch([
    `create table if not exists members (
      id integer primary key autoincrement,
      email text not null unique,
      name text not null,
      phone text not null default '',
      pw_salt text not null,
      pw_hash text not null,
      form text not null default '{}',       -- the registration form, JSON
      enrolled_at text,                      -- when the form and waiver were first completed
      status text not null default 'active', -- active | blocked
      note text not null default '',         -- admin-only note
      created_at text not null default (datetime('now'))
    )`,
    `create table if not exists member_tokens (token text primary key, member_id integer not null, expires integer not null)`,
    `create table if not exists slots (
      id integer primary key autoincrement,
      title text not null,
      description text not null default '',
      starts_at text not null,               -- ISO 8601 with +05:30
      minutes integer not null default 60,
      price integer not null default 0,      -- rupees; 0 = free
      capacity integer not null default 10,
      meet_link text not null default '',
      published integer not null default 1,
      created_at text not null default (datetime('now'))
    )`,
    `create table if not exists bookings (
      id integer primary key autoincrement,
      slot_id integer not null,
      member_id integer not null,
      status text not null default 'pending', -- pending | paid | cancelled
      amount integer not null default 0,
      hold_until integer not null default 0,  -- ms; a pending booking holds its seat until then
      order_id text not null default '',
      payment_id text not null default '',
      paid_at text,
      created_at text not null default (datetime('now'))
    )`,
    `create index if not exists bookings_slot on bookings (slot_id, status)`,
    `create index if not exists bookings_member on bookings (member_id, status)`,
    `create index if not exists slots_start on slots (starts_at)`,
    // a member asks for a one-to-one session; Medhh accepts (with a time and fee) or declines
    `create table if not exists private_requests (
      id integer primary key autoincrement,
      member_id integer not null,
      focus text not null default '',
      minutes integer not null default 60,
      pref1 text not null,                    -- preferred start, ISO 8601 with +05:30
      pref2 text not null default '',         -- another time that also works (optional)
      message text not null default '',
      status text not null default 'new',     -- new | accepted | declined | withdrawn
      reply text not null default '',         -- Medhh's note to the member when declining
      slot_id integer, booking_id integer,
      created_at text not null default (datetime('now')),
      decided_at text
    )`,
  ].map(s => env.DB.prepare(s)));
  await ensureMailLog(env);
  await ensureGcal(env);
  // "Continue with Google": the Google account ID a member signed in with
  const mcols = (await env.DB.prepare('pragma table_info(members)').all()).results.map(c => c.name);
  if (!mcols.includes('google_sub')) await env.DB.prepare('alter table members add column google_sub text').run();
  // private = personal: one-to-one sessions and classes scheduled for chosen members. Never on the public site;
  // only the members booked into them see them, on My sessions.
  const scols = (await env.DB.prepare('pragma table_info(slots)').all()).results.map(c => c.name);
  if (!scols.includes('private')) await env.DB.prepare('alter table slots add column private integer not null default 0').run();
  // a schedule made in one go (every Monday…, or chosen dates) shares a series id; reminded = Medhh's 1-hour reminder went out
  if (!scols.includes('series')) await env.DB.prepare("alter table slots add column series text not null default ''").run();
  if (!scols.includes('reminded')) await env.DB.prepare('alter table slots add column reminded integer not null default 0').run();
  // "attend now, pay later": a confirmed booking can still owe its fee (rupees); 0 = nothing owed
  const bcols = (await env.DB.prepare('pragma table_info(bookings)').all()).results.map(c => c.name);
  if (!bcols.includes('due')) await env.DB.prepare('alter table bookings add column due integer not null default 0').run();
  // UPI QR payments: the member enters the transaction ID (UTR); pay_check = '' | pending | ok | rejected
  if (!bcols.includes('utr')) await env.DB.prepare('alter table bookings add column utr text').run();
  if (!bcols.includes('pay_check')) await env.DB.prepare("alter table bookings add column pay_check text not null default ''").run();
  if (!bcols.includes('reminded')) await env.DB.prepare('alter table bookings add column reminded integer not null default 0').run();
  // "Pay monthly": one fee per calendar month (IST) for a member's classes in a schedule; their bookings carry payment_id 'monthly'
  await env.DB.batch([
    env.DB.prepare(`create table if not exists monthly_fees (
      id integer primary key autoincrement,
      member_id integer not null,
      series text not null,                 -- the schedule's series id, or 's<slot id>' for a single class
      title text not null,
      month text not null,                  -- YYYY-MM
      amount integer not null,
      status text not null default 'pending', -- pending | paid
      utr text,
      pay_check text not null default '',   -- '' | pending | ok | rejected
      payment_id text not null default '',
      paid_at text,
      created_at text not null default (datetime('now'))
    )`),
    env.DB.prepare('create unique index if not exists monthly_fees_one on monthly_fees (member_id, series, month)'),
    env.DB.prepare('create unique index if not exists monthly_fees_utr on monthly_fees (utr) where utr is not null'),
  ]);
  await env.DB.prepare('create unique index if not exists bookings_utr on bookings (utr) where utr is not null').run();
  ready = true;
}

/* ---------- crypto: passwords, signed session, tokens ---------- */

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function pbkdf2(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100_000 }, key, 256));
}
async function hmacHex(secret, msg, hash = 'SHA-256') {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
}
async function same(a, b) {
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest('SHA-256', enc.encode(String(v)))));
  return crypto.subtle.timingSafeEqual(x, y);
}
const sha = async s => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const secretOf = env => 'medhh-member:' + (env.MEMBER_SECRET || env.ADMIN_PASSWORD || 'dev');
const cookieOf = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(name + '='))?.slice(name.length + 1);

// cookie = id.expiry.signature; the signature includes the password salt, so a password change signs other devices out
export async function memberSessionCookie(env, m, secure) { return sessionCookie(env, m, secure); }
async function sessionCookie(env, m, secure) {
  const exp = Date.now() + SESSION_DAYS * 86_400_000;
  const sig = await hmacHex(secretOf(env), `${m.id}.${exp}.${m.pw_salt}`);
  return `${COOKIE}=${m.id}.${exp}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
}
const clearCookie = `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

export async function currentMember(req, env) {
  const v = cookieOf(req, COOKIE);
  if (!v || !env.DB) return null;
  const [id, exp, sig] = v.split('.');
  if (!(+exp > Date.now()) || !/^\d+$/.test(id || '')) return null;
  await ensureMembers(env);
  const m = await env.DB.prepare('select * from members where id = ?').bind(+id).first();
  if (!m || m.status !== 'active') return null;
  return (await same(sig, await hmacHex(secretOf(env), `${m.id}.${exp}.${m.pw_salt}`))) ? withForm(m) : null;
}
const withForm = m => ({ ...m, form: (() => { try { return JSON.parse(m.form || '{}'); } catch { return {}; } })() });

async function setPassword(env, id, password) {
  const salt = crypto.randomUUID();
  await env.DB.prepare('update members set pw_salt = ?, pw_hash = ? where id = ?').bind(salt, await pbkdf2(password, salt), id).run();
}

// One-time link to set a password (forgot password, or made by Monica in /admin). Stored hashed.
export async function resetLink(env, memberId) {
  await ensureMembers(env);
  const token = hex(crypto.getRandomValues(new Uint8Array(24)));
  await env.DB.batch([
    env.DB.prepare('delete from member_tokens where expires < ?').bind(Date.now()),
    env.DB.prepare('insert into member_tokens (token, member_id, expires) values (?, ?, ?)').bind(await sha(token), memberId, Date.now() + RESET_HOURS * 3600e3),
  ]);
  return `${config.siteUrl}/account/reset?token=${token}`;
}

/* ---------- registration form (Medhhyogshala) ---------- */

export const FORM_INTRO = 'The information collected in this form will be used only for the purpose of initial interview and class recommendations. Medhhyogshala instructors and program facilitators will not be responsible for knowing or using this information collected on this registration form. The student is expected to keep the yoga instructor informed of any physical or mental health issues.';
export const WAIVER = [
  'Risk of injury is always involved in performing any physical activity. Medhhyogshala instructor/team would pay utmost care while guiding the student through the class/workshop. However, in case of any mishap during the class/workshop or during post-class practice, Medhhyogshala instructor/team would not be held liable for any such misfortune event. The student assumes the risks of yoga/other activity and release the teacher(s) and Medhhyogshala from any liability claims, if arises.',
  'Yoga and other activities are not substitute for medical diagnosis and/or treatment.',
  'I have no medical condition that I am aware of, which would prevent me from taking part in physical asana / exercises classes, workshops and I assume responsibility for any risk or injury I may sustain as a result of participation.',
  'I am fully aware of the physical risks involved in yoga/exercises and understand it is my responsibility to consult with my doctor regarding my participation.',
  'I have read the above release and waiver of liability and understand its contents. I understand that it is my responsibility to find my pace that suits me.',
  'I agree to terms and conditions stated above.',
];
// [key, label, kind, required, max]
export const FORM_FIELDS = {
  personal: [
    ['name', 'Name', 'text', true, 120], ['dob', 'Date of birth', 'date', true, 10],
    ['address', 'Address', 'textarea', false, 400],
    ['phone', 'Contact number', 'tel', true, 20], ['profession', 'Profession', 'text', false, 120],
    ['nationality', 'Nationality', 'text', true, 60],
  ],
  health: [
    ['conditions', 'Details of any ongoing mental or physical health complications / treatment', 'textarea', false, 1500],
    ['release_form', 'Have you provided any “Health Care Release form”?', 'yesno', true, 3],
    ['injuries', 'Physical or psychological (pre-existing or ongoing) issues / injuries, if any', 'textarea', false, 1500],
    ['doctor', 'Have you consulted your doctor before enrolling for this class / workshop?', 'yesno', true, 3],
  ],
  emergency: [
    ['em_name', 'Name', 'text', true, 120], ['em_relation', 'Relationship', 'text', true, 60], ['em_phone', 'Contact number', 'tel', true, 20],
  ],
};
export const ageFrom = dob => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob || '')) return '';
  const now = new Date(Date.now() + IST), [y, m, d] = dob.split('-').map(Number);
  return now.getUTCFullYear() - y - ((now.getUTCMonth() + 1 < m || (now.getUTCMonth() + 1 === m && now.getUTCDate() < d)) ? 1 : 0);
};
export const ddmmyyyy = iso => { const d = new Date(Date.parse(iso) + IST); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`; };

/* ---------- sessions (slots) and bookings ---------- */

export const istDay = iso => new Date(Date.parse(iso) + IST).toISOString().slice(0, 10);
const todayIst = () => new Date(Date.now() + IST).toISOString().slice(0, 10);

// seats taken = paid + pending ones still inside their hold
// Banners for upcoming sessions and workshops (member dashboard and homepage):
// bookable sessions and dated workshops soonest first, then "coming soon" workshops.
export async function sessionBanners(env, { soon, bookedIds = new Set(), workshops } = {}) {
  if (!env.DB) return [];
  if (!soon) {
    await ensureMembers(env);
    soon = (await slotsWithSeats(env, 'where s.published = 1 and s.private = 0 and s.starts_at > ?', new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)))
      .filter(s => Date.parse(s.starts_at) > Date.now());
  }
  let ws = workshops;
  if (!ws) try { ws = (await env.DB.prepare('select * from workshops where published = 1').all()).results || []; } catch { ws = []; }
  const g = groupWorkshops(ws);
  return [
    ...soon.slice(0, 5).map(s => ({ type: 'session', at: s.starts_at, slot: s, booked: bookedIds.has(s.id) })),
    ...g.upcoming.filter(w => Date.parse(w.starts_at) > Date.now()).map(w => ({ type: 'workshop', at: w.starts_at, w })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).concat(g.comingSoon.map(w => ({ type: 'soon', w }))).slice(0, 8);
}

export async function slotsWithSeats(env, where = '', ...binds) {
  const { results } = await env.DB.prepare(`select s.*,
      (select count(*) from bookings b where b.slot_id = s.id and (b.status = 'paid' or (b.status = 'pending' and b.hold_until > ?))) as taken
    from slots s ${where} order by s.starts_at asc`).bind(Date.now(), ...binds).all();
  return results.map(s => ({ ...s, left: Math.max(0, s.capacity - s.taken) }));
}

export const meetLinkFor = (slot, settings) => slot.meet_link || settings?.meet_default || '';

// Confirm a booking (idempotent) and send the Meet link to the member and to Medhh.
// payLater: confirmed now, the fee stays owed (bookings.due) until it is paid online or marked received.
// A payment for a booking that is already confirmed but still owes its fee settles that fee.
export async function confirmBooking(env, bookingId, paymentId = '', settings = {}, { payLater = false } = {}) {
  await ensureMembers(env);
  const r = payLater
    ? await env.DB.prepare("update bookings set status = 'paid', due = amount, payment_id = '' where id = ? and status != 'paid'").bind(bookingId).run()
    : await env.DB.prepare("update bookings set status = 'paid', payment_id = ?, paid_at = datetime('now') where id = ? and status != 'paid'").bind(paymentId, bookingId).run();
  if (!r.meta.changes) {
    if (payLater) return false;
    const s2 = await env.DB.prepare("update bookings set due = 0, payment_id = ?, paid_at = datetime('now') where id = ? and status = 'paid' and due > 0").bind(paymentId, bookingId).run();
    return s2.meta.changes > 0;
  }
  await sendBookingMails(env, bookingId, settings);
  await syncGuest(env, bookingId, settings, true);
  return true;
}

// Add (or remove) the member as a guest on the session's Google Calendar event, so Google
// also sends them the invite with the Meet link. Never blocks a booking if Google fails.
/* UPI QR payments (while the card gateway is off): Medhh's QR / UPI ID from settings */
export function upiInfo(settings = {}) {
  const id = String(settings.upi_id || '').trim(), qr = settings.upi_qr ? mediaUrl(settings.upi_qr) : '';
  if (!id && !qr) return null;
  return { id, qr, name: String(settings.upi_name || 'Medhh Wellness').trim() };
}
export const upiLink = (upi, amount, note) => !upi?.id ? '' :
  `upi://pay?pa=${encodeURIComponent(upi.id).replace("%40", "@")}&pn=${encodeURIComponent(upi.name)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note.slice(0, 50))}`;
export const monthName = ym => new Date(ym + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
// a UPI transaction ID can be used once, across session bookings and monthly fees
export async function utrTaken(env, utr, { booking = 0, fee = 0 } = {}) {
  const a = await env.DB.prepare('select id from bookings where utr = ? and id != ?').bind(utr, booking).first();
  const b = await env.DB.prepare('select id from monthly_fees where utr = ? and id != ?').bind(utr, fee).first();
  return !!(a || b);
}
export const cleanUtr = v => String(v || '').replace(/[\s-]/g, '').toUpperCase();

export async function syncGuest(env, bookingId, settings = {}, add = true) {
  if (settings.gcal_invite === '0') return;
  try {
    const b = await env.DB.prepare(`select s.id, s.gcal_event_id, m.email, m.name from bookings b join slots s on s.id = b.slot_id
      join members m on m.id = b.member_id where b.id = ?`).bind(bookingId).first();
    if (!b?.gcal_event_id || !(await gcalAccount(env))) return;
    await setGuest(env, b, b, add);
  } catch (e) { console.error('gcal guest', e.message); }
}

export async function sendBookingMails(env, bookingId, settings = {}, { memberOnly = false, update = false } = {}) {
  const b = await env.DB.prepare(`select b.*, s.title, s.description, s.starts_at, s.minutes, s.meet_link, m.name, m.email, m.phone
    from bookings b join slots s on s.id = b.slot_id join members m on m.id = b.member_id where b.id = ?`).bind(bookingId).first();
  if (!b) return;
  const meet = meetLinkFor(b, settings);
  const when = `${fmtDate(b.starts_at, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${fmtTime(b.starts_at)} (${b.minutes} min)`;
  const ics = icsFor({ uid: `booking-${b.id}`, title: `${b.title} · Medhh Wellness`, startsAt: b.starts_at, minutes: b.minutes,
    description: `Join on Google Meet: ${meet || 'link to follow'}\n\nYour sessions: ${config.siteUrl}/account`, location: meet });
  const memberText = [
    `Namaste ${b.name} 🙏`, '',
    update ? `Here is the Google Meet link for your session "${b.title}".` : `Your place in "${b.title}" is booked${b.due ? `. You can pay the fee of ${inr(b.due)} after the session, from your account` : b.amount ? ` and your payment of ${inr(b.amount)} is received` : ''}.`, '',
    `When: ${when}`,
    meet ? `Google Meet: ${meet}` : 'Google Meet: the link will be emailed to you before the session.', '',
    'Please join a few minutes early, in a quiet space, with water nearby.',
    `You can see all your sessions here: ${config.siteUrl}/account`, '',
    'With warmth,', 'Medhh Wellness', config.phone,
  ].join('\n');
  await sendMail(env, {
    to: b.email, subject: `${update ? 'Meet link' : 'Booked'}: ${b.title}, ${fmtDate(b.starts_at, { day: 'numeric', month: 'short' })} ${fmtTime(b.starts_at)}`,
    text: memberText, attachments: [{ filename: 'medhh-session.ics', content: ics, type: 'text/calendar' }],
  });
  if (memberOnly) return;
  const adminTo = (settings.booking_email || '').trim() || config.email;
  await sendMail(env, {
    to: adminTo, replyTo: b.email,
    subject: `New booking: ${b.name} for ${b.title}, ${fmtDate(b.starts_at, { day: 'numeric', month: 'short' })} ${fmtTime(b.starts_at)}`,
    text: [
      `${b.name} booked "${b.title}".`, '',
      `When: ${when}`, `Amount: ${b.amount ? inr(b.amount) : 'free'}${b.due ? ' (to be paid later)' : b.payment_id ? ` (payment ${b.payment_id})` : ''}`,
      `Email: ${b.email}`, `Phone: ${b.phone || '-'}`, '',
      meet ? `Google Meet: ${meet}` : 'No Google Meet link is set for this session yet. Add one in /admin → Classes & bookings, then press "Email the link".',
      '', `Registration form and all bookings: ${config.siteUrl}/admin?tab=members`,
    ].join('\n'),
    attachments: [{ filename: 'medhh-session.ics', content: ics, type: 'text/calendar' }],
  });
}

/* ---------- Razorpay ---------- */

export const razorpayReady = env => !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

async function razorpayOrder(env, booking) {
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + btoa(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`), 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: booking.amount * 100, currency: 'INR', receipt: `booking-${booking.id}`, notes: { booking_id: String(booking.id) } }),
  });
  if (!res.ok) throw new Error(`Razorpay order failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).id;
}

// POST /api/razorpay/webhook
export async function razorpayWebhook(req, env, settings) {
  if (!env.RAZORPAY_WEBHOOK_SECRET || !env.DB) return new Response('not configured', { status: 404 });
  const body = await req.text();
  const ok = await same(req.headers.get('x-razorpay-signature') || '', await hmacHex(env.RAZORPAY_WEBHOOK_SECRET, body));
  if (!ok) return new Response('bad signature', { status: 400 });
  const ev = JSON.parse(body);
  const pay = ev.payload?.payment?.entity, orderId = pay?.order_id || ev.payload?.order?.entity?.id;
  if (['payment.captured', 'order.paid'].includes(ev.event) && orderId) {
    await ensureMembers(env);
    const b = await env.DB.prepare('select id from bookings where order_id = ?').bind(orderId).first();
    if (b) await confirmBooking(env, b.id, pay?.id || '', settings);
  }
  return new Response('ok');
}

/* ---------- /account router ---------- */

const fails = new Map();
let failsReset = Date.now();
const str = (f, k, max = 400) => String(f.get(k) ?? '').trim().slice(0, max);
const emailOk = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
const go = (to, msg, cookie) => new Response(null, { status: 303, headers: {
  Location: msg ? `${to}${to.includes('?') ? '&' : '?'}msg=${encodeURIComponent(msg)}` : to, 'Cache-Control': 'no-store', ...(cookie && { 'Set-Cookie': cookie }) } });

export async function handleAccount(req, env, ctx, url, page, settings) {
  const path = url.pathname.replace(/\/+$/, '') || '/account';
  const secure = url.protocol === 'https:';
  const q = url.searchParams;
  const view = (data, status = 200) => {
    const res = page('account', { title: 'My sessions | Medhh Wellness', description: '', bodyClass: 'inner acct no-ticker', msg: q.get('msg') || '',
      googleOn: googleSignInReady(env), razorpay: razorpayReady(env), upi: upiInfo(settings), upiLink, payTest: env.PAYMENTS_TEST === '1', mailOn: mailReady(env), FORM_FIELDS, FORM_INTRO, WAIVER, ageFrom, ddmmyyyy, inr, HOLD_MIN, ...data }, status);
    res.headers.set('Cache-Control', 'no-store'); res.headers.set('X-Robots-Tag', 'noindex');
    return res;
  };
  const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

  if (!env.DB) return view({ mode: 'off' }, 503);
  await ensureMembers(env);

  if (req.method === 'POST') {
    const origin = req.headers.get('origin');
    if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
  }
  const ip = req.headers.get('cf-connecting-ip') || 'local';
  const limited = () => {
    if (Date.now() - failsReset > 15 * 60_000) { fails.clear(); failsReset = Date.now(); }
    return (fails.get(ip) || 0) >= 10;
  };
  const failed = () => fails.set(ip, (fails.get(ip) || 0) + 1);

  /* --- signed-out pages --- */
  if (req.method === 'GET' && path === '/account/google') return startGoogleSignIn(env, url, q.get('as') === 'admin' ? 'admin' : 'member');
  if (req.method === 'GET' && path === '/account/google/callback') return finishGoogleSignIn(req, env, url);
  if (req.method === 'POST' && path === '/account/signup') {
    if (limited()) return go('/account?mode=signup', 'Too many attempts. Please try again in 15 minutes.');
    const f = await req.formData();
    const name = str(f, 'name', 120), email = str(f, 'email', 200).toLowerCase(), phone = str(f, 'phone', 20), pw = String(f.get('password') || '');
    if (!name || !emailOk(email)) return go('/account?mode=signup', 'Please enter your name and a valid email.');
    if (pw.length < 8) return go('/account?mode=signup', 'Please choose a password of at least 8 characters.');
    if (await env.DB.prepare('select 1 from members where email = ?').bind(email).first()) { failed(); return go('/account', 'An account with this email already exists. Please sign in.'); }
    const salt = crypto.randomUUID();
    const r = await env.DB.prepare('insert into members (email, name, phone, pw_salt, pw_hash) values (?, ?, ?, ?, ?)')
      .bind(email, name, phone.replace(/[^\d+ ]/g, ''), salt, await pbkdf2(pw, salt)).run();
    const m = { id: r.meta.last_row_id, pw_salt: salt };
    return go('/account/register', null, await sessionCookie(env, m, secure));
  }
  if (req.method === 'POST' && path === '/account/login') {
    if (limited()) return go('/account', 'Too many attempts. Please try again in 15 minutes.');
    const f = await req.formData();
    const m = await env.DB.prepare('select * from members where email = ?').bind(str(f, 'email', 200).toLowerCase()).first();
    const ok = m && await same(await pbkdf2(String(f.get('password') || ''), m.pw_salt), m.pw_hash);
    if (!ok) { failed(); return go('/account', 'That email and password do not match.'); }
    if (m.status !== 'active') return go('/account', 'This account is paused. Please message us on WhatsApp.');
    fails.delete(ip);
    const next = str(f, 'next', 200);
    return go(next.startsWith('/account') ? next : '/account', null, await sessionCookie(env, m, secure));
  }
  if (req.method === 'POST' && path === '/account/logout') return go('/account', 'Signed out.', clearCookie);
  if (path === '/account/forgot') {
    if (req.method === 'GET') return view({ mode: 'forgot' });
    if (limited()) return go('/account/forgot', 'Too many attempts. Please try again in 15 minutes.');
    failed(); // counts toward the limit so the form can't be used to spam
    const f = await req.formData();
    const m = await env.DB.prepare('select id, name, email from members where email = ?').bind(str(f, 'email', 200).toLowerCase()).first();
    if (m && mailReady(env)) {
      const link = await resetLink(env, m.id);
      await sendMail(env, { to: m.email, subject: 'Set a new password for your Medhh account',
        text: `Namaste ${m.name} 🙏\n\nUse this link to set a new password (it works for ${RESET_HOURS} hours):\n${link}\n\nIf you did not ask for this, you can ignore this email.\n\nMedhh Wellness` });
    }
    return go('/account/forgot', mailReady(env) ? 'If that email has an account, a link to set a new password is on its way.' : 'sent-wa');
  }
  if (path === '/account/reset') {
    const token = (req.method === 'GET' ? q.get('token') : (await req.clone().formData()).get('token')) || '';
    const row = token && await env.DB.prepare('select * from member_tokens where token = ? and expires > ?').bind(await sha(String(token)), Date.now()).first();
    if (!row) return view({ mode: 'reset', bad: true });
    if (req.method === 'GET') return view({ mode: 'reset', token });
    const f = await req.formData();
    const pw = String(f.get('password') || '');
    if (pw.length < 8) return go(`/account/reset?token=${encodeURIComponent(token)}`, 'Please choose a password of at least 8 characters.');
    await setPassword(env, row.member_id, pw);
    await env.DB.prepare('delete from member_tokens where member_id = ?').bind(row.member_id).run();
    const m = await env.DB.prepare('select * from members where id = ?').bind(row.member_id).first();
    return go('/account', 'Your new password is set. Welcome back.', await sessionCookie(env, m, secure));
  }

  const me = await currentMember(req, env);
  if (!me) {
    if (req.method !== 'GET') return path.includes('/order') || path.includes('/verify') ? json({ error: 'Please sign in again.' }, 401) : go('/account', 'Please sign in.');
    return view({ mode: q.get('mode') === 'signup' ? 'signup' : 'login', next: path === '/account' ? '' : path + url.search });
  }

  /* --- registration form (enrolment) --- */
  if (path === '/account/register') {
    if (req.method === 'GET') return view({ mode: 'register', me });
    const f = await req.formData();
    const form = {}, missing = [];
    for (const [key, label, kind, required, max] of Object.values(FORM_FIELDS).flat()) {
      let v = str(f, key, max);
      if (kind === 'yesno') v = ['Yes', 'No'].includes(v) ? v : '';
      if (kind === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) v = '';
      if (required && !v) missing.push(label);
      form[key] = v;
    }
    const firstTime = !me.enrolled_at;
    if (firstTime || f.get('agree')) {
      if (!f.get('agree')) missing.push('agreement to the release and waiver');
      const sig = str(f, 'signature', 120);
      if (!sig) missing.push('signature (type your full name)');
      form.signature = sig; form.signed_at = new Date().toISOString(); form.signed_ip = ip;
    } else Object.assign(form, { signature: me.form.signature, signed_at: me.form.signed_at, signed_ip: me.form.signed_ip });
    if (missing.length) return view({ mode: 'register', me: { ...me, form: { ...me.form, ...form } }, error: 'Please fill in: ' + missing.join(', ') + '.' }, 400);
    await env.DB.prepare(`update members set form = ?, name = ?, phone = ?${firstTime ? ", enrolled_at = datetime('now')" : ''} where id = ?`)
      .bind(JSON.stringify(form), form.name, form.phone, me.id).run();
    if (firstTime) {
      ctx.waitUntil(sendMail(env, { to: (settings.booking_email || '').trim() || config.email, replyTo: me.email,
        subject: `New enrolment: ${form.name}`,
        text: `${form.name} (${me.email}, ${form.phone}) completed the registration form and waiver.\n\nSee it in ${config.siteUrl}/admin?tab=members` }));
      return go('/account', `Welcome, ${form.name.split(' ')[0]}! You are enrolled. Choose your first session below.`);
    }
    return go('/account', 'Your details are saved.');
  }
  if (!me.enrolled_at) return req.method === 'GET' ? go('/account/register') : go('/account/register', 'Please complete the registration form first.');

  /* --- dashboard with calendar --- */
  if (path === '/account' && req.method === 'GET') {
    const today = todayIst();
    const month = /^\d{4}-\d{2}$/.test(q.get('m') || '') ? q.get('m') : today.slice(0, 7);
    const [y, mo] = month.split('-').map(Number);
    const first = `${month}-01`, next = new Date(Date.UTC(y, mo, 1)).toISOString().slice(0, 7);
    // a little either side of the month, in IST
    const from = new Date(Date.UTC(y, mo - 1, 1) - IST - 86_400_000).toISOString(), to = new Date(Date.UTC(y, mo, 1) - IST + 86_400_000).toISOString();
    const monthSlots = (await slotsWithSeats(env, 'where s.published = 1 and s.private = 0 and s.starts_at >= ? and s.starts_at < ?', from, to))
      .filter(s => istDay(s.starts_at).startsWith(month) && Date.parse(s.starts_at) > Date.now());
    const { results: mine } = await env.DB.prepare(`select b.*, s.title, s.starts_at, s.minutes, s.meet_link, s.description from bookings b join slots s on s.id = b.slot_id
      where b.member_id = ? and b.status != 'cancelled' order by s.starts_at asc`).bind(me.id).all();
    const live = mine.filter(b => b.status === 'paid' || b.hold_until > Date.now());
    const upcomingMine = live.filter(b => Date.parse(b.starts_at) + b.minutes * 60_000 > Date.now());
    const pastMine = mine.filter(b => b.status === 'paid' && Date.parse(b.starts_at) + b.minutes * 60_000 <= Date.now()).reverse();
    // starts_at carries +05:30, so compare as times, not as text (a session at 7 am IST today has started by 1:30 am UTC)
    const soon = (await slotsWithSeats(env, 'where s.published = 1 and s.private = 0 and s.starts_at > ?', new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)))
      .filter(s => Date.parse(s.starts_at) > Date.now()).slice(0, 6);
    const day = /^\d{4}-\d{2}-\d{2}$/.test(q.get('d') || '') ? q.get('d') : '';
    const bookedIds = new Set(live.map(b => b.slot_id));
    const banners = await sessionBanners(env, { soon, bookedIds });
    const { results: privReqs } = await env.DB.prepare(`select r.*, b.status as bstatus, b.amount, b.due, b.hold_until, s.starts_at as s_start, s.minutes as s_min
      from private_requests r left join bookings b on b.id = r.booking_id left join slots s on s.id = r.slot_id
      where r.member_id = ? and r.status != 'withdrawn' order by r.id desc limit 8`).bind(me.id).all();
    const { results: fees } = await env.DB.prepare(`select * from monthly_fees where member_id = ? and (status = 'pending' or month >= ?) order by month, title`)
      .bind(me.id, new Date(Date.now() + IST - 62 * 86_400_000).toISOString().slice(0, 7)).all();
    return view({ banners, mediaUrl, privReqs, PRIVATE_FOCUS, PRIVATE_LENGTHS, nowMs: Date.now(), fees, monthName, thisMonth: today.slice(0, 7),
      mode: 'dashboard', me, today, month, prev: new Date(Date.UTC(y, mo - 2, 1)).toISOString().slice(0, 7), next, first,
      monthSlots, day, daySlots: day ? monthSlots.filter(s => istDay(s.starts_at) === day) : [], soon, bookedIds: [...bookedIds],
      upcomingMine, pastMine, meetLinkFor: s => meetLinkFor(s, settings), istDay, fmtDate, fmtTime,
    });
  }

  /* --- private one-to-one requests --- */
  let m;
  if (req.method === 'POST' && path === '/account/private') {
    const f = await req.formData();
    const asIst = v => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? `${v}:00+05:30` : '';
    const pref1 = asIst(str(f, 'pref1', 20)), pref2 = asIst(str(f, 'pref2', 20));
    const focus = PRIVATE_FOCUS.includes(str(f, 'focus', 60)) ? str(f, 'focus', 60) : PRIVATE_FOCUS.at(-1);
    const minutes = PRIVATE_LENGTHS.includes(+str(f, 'minutes', 3)) ? +str(f, 'minutes', 3) : 60;
    const message = str(f, 'message', 1200);
    if (!pref1 || Date.parse(pref1) < Date.now() + 3600e3) return go('/account#private', 'Please choose a preferred date and time at least an hour from now.');
    const open = await env.DB.prepare("select count(*) as n from private_requests where member_id = ? and status = 'new'").bind(me.id).first();
    if (open.n >= 3) return go('/account#private', 'You already have 3 requests waiting for a reply. Medhh will answer them soon.');
    await env.DB.prepare('insert into private_requests (member_id, focus, minutes, pref1, pref2, message) values (?, ?, ?, ?, ?, ?)')
      .bind(me.id, focus, minutes, pref1, pref2 && Date.parse(pref2) > Date.now() ? pref2 : '', message).run();
    if (mailReady(env)) {
      const at = v => `${fmtDate(v, { weekday: 'long', day: 'numeric', month: 'long' })}, ${fmtTime(v)}`;
      ctx.waitUntil(sendMail(env, {
        to: (settings.booking_email || '').trim() || config.email, replyTo: me.email,
        subject: `Private session request: ${me.name}, ${focus}`,
        text: [`${me.name} asked for a private ${focus.toLowerCase()} session (${minutes} min).`, '',
          `Preferred: ${at(pref1)}`, pref2 ? `Also works: ${at(pref2)}` : '', message ? `\nTheir note: ${message}` : '', '',
          `Email: ${me.email}`, `Phone: ${me.phone || '-'}`, '', `Accept or decline: ${config.siteUrl}/admin?tab=private`].filter(x => x !== '').join('\n'),
      }).catch(e => console.error('private request mail', e.message)));
    }
    return go('/account#private', 'Your request is sent. Medhh will reply here with a time and fee.');
  }
  if (req.method === 'POST' && (m = path.match(/^\/account\/private\/(\d+)\/withdraw$/))) {
    await env.DB.prepare("update private_requests set status = 'withdrawn', decided_at = datetime('now') where id = ? and member_id = ? and status = 'new'").bind(+m[1], me.id).run();
    return go('/account#private', 'Request withdrawn.');
  }

  /* --- book a session --- */
  if ((m = path.match(/^\/account\/book\/(\d+)$/))) {
    const [slot] = await slotsWithSeats(env, 'where s.id = ? and s.published = 1 and s.private = 0', +m[1]);
    if (!slot || Date.parse(slot.starts_at) <= Date.now()) return go('/account', 'That session is no longer open for booking.');
    const existing = await env.DB.prepare("select id from bookings where slot_id = ? and member_id = ? and (status = 'paid' or (status = 'pending' and hold_until > ?))")
      .bind(slot.id, me.id, Date.now()).first();
    if (existing) return go(`/account/booking/${existing.id}`);
    if (req.method === 'GET') return view({ mode: 'book', me, slot, fmtDate, fmtTime });
    if (slot.left < 1) return go(`/account/book/${slot.id}`, 'Sorry, this session just filled up.');
    const r = await env.DB.prepare('insert into bookings (slot_id, member_id, amount, hold_until) values (?, ?, ?, ?)')
      .bind(slot.id, me.id, slot.price, Date.now() + HOLD_MIN * 60_000).run();
    const id = r.meta.last_row_id;
    if (!slot.price) {
      await confirmBooking(env, id, '', settings);
      return go(`/account/booking/${id}`, 'You are booked. The Google Meet link is below and on its way to your email.');
    }
    return go(`/account/booking/${id}`);
  }

  /* --- a monthly fee: pay by QR, confirm with the transaction ID --- */
  if ((m = path.match(/^\/account\/monthly\/(\d+)(?:\/(utr))?$/))) {
    const fee = await env.DB.prepare('select * from monthly_fees where id = ? and member_id = ?').bind(+m[1], me.id).first();
    if (!fee) return go('/account', 'Monthly fee not found.');
    if (!m[2] && req.method === 'GET') return view({ mode: 'monthly', me, fee, monthName, fmtDate, fmtTime });
    if (req.method !== 'POST' || m[2] !== 'utr') return null;
    const back = `/account/monthly/${fee.id}`;
    if (fee.status === 'paid') return go(back);
    if (!upiInfo(settings)) return go(back, 'QR payment is not set up yet. Please message us on WhatsApp.');
    const utr = cleanUtr((await req.formData()).get('utr'));
    if (!/^[A-Z0-9]{10,35}$/.test(utr)) return go(back, 'Please enter the transaction ID from your payment app: the 12-digit UPI reference number (UTR).');
    if (await utrTaken(env, utr, { fee: fee.id })) return go(back, 'That transaction ID has already been used for another payment. Please check it, or message us on WhatsApp.');
    await env.DB.prepare("update monthly_fees set status = 'paid', utr = ?, pay_check = 'pending', payment_id = ?, paid_at = datetime('now') where id = ? and status = 'pending'")
      .bind(utr, 'UPI ' + utr, fee.id).run();
    if (mailReady(env)) await sendMail(env, { to: (settings.booking_email || '').trim() || config.email, replyTo: me.email,
      subject: `Monthly fee paid: ${me.name}, ${monthName(fee.month)} (${inr(fee.amount)})`,
      text: `${me.name} paid ${inr(fee.amount)} for "${fee.title}", ${monthName(fee.month)}.\nUPI transaction ID: ${utr}\n\nCheck it under Payments → Monthly fees: ${config.siteUrl}/admin?tab=payments#monthly` }).catch(() => {});
    return go(back, 'Thank you, your monthly fee is noted. Medhh will check it against the transaction ID.');
  }

  if ((m = path.match(/^\/account\/booking\/(\d+)(?:\/(order|verify|cancel|test-pay|utr)|\.ics)?$/))) {
    const b = await env.DB.prepare(`select b.*, s.title, s.description, s.starts_at, s.minutes, s.meet_link, s.capacity, s.private from bookings b
      join slots s on s.id = b.slot_id where b.id = ? and b.member_id = ?`).bind(+m[1], me.id).first();
    if (!b) return go('/account', 'Booking not found.');
    const action = m[2];
    if (path.endsWith('.ics')) {
      if (b.status !== 'paid') return go(`/account/booking/${b.id}`);
      return new Response(icsFor({ uid: `booking-${b.id}`, title: `${b.title} · Medhh Wellness`, startsAt: b.starts_at, minutes: b.minutes,
        description: `Join on Google Meet: ${meetLinkFor(b, settings) || 'link to follow'}`, location: meetLinkFor(b, settings) }),
        { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="medhh-session.ics"' } });
    }
    if (!action && req.method === 'GET') {
      return view({ mode: 'booking', me, bk: { ...b, held: b.status === 'pending' && b.hold_until > Date.now() }, meet: meetLinkFor(b, settings), fmtDate, fmtTime,
        rzKey: env.RAZORPAY_KEY_ID || '' });
    }
    if (req.method !== 'POST') return null;
    if (action === 'cancel') {
      if (b.status !== 'pending') return go(`/account/booking/${b.id}`, 'Paid bookings can’t be cancelled here. Please message us on WhatsApp.');
      await env.DB.prepare("update bookings set status = 'cancelled' where id = ? and status = 'pending'").bind(b.id).run();
      return go('/account', 'Booking cancelled.');
    }
    const owes = b.status === 'paid' && b.due > 0, formy = action === 'test-pay' || action === 'utr';
    if (b.status === 'paid' && !owes) return formy ? go(`/account/booking/${b.id}`) : json({ paid: true });
    if (b.status !== 'pending' && !owes) return formy ? go('/account', 'This booking was cancelled.') : json({ error: 'This booking was cancelled.' }, 409);
    let utr = '';
    if (action === 'utr') {
      if (!upiInfo(settings)) return go(`/account/booking/${b.id}`, 'QR payment is not set up yet. Please message us on WhatsApp.');
      utr = cleanUtr((await req.formData()).get('utr'));
      if (!/^[A-Z0-9]{10,35}$/.test(utr)) return go(`/account/booking/${b.id}`, 'Please enter the transaction ID from your payment app: the 12-digit UPI reference number (UTR).');
      if (await utrTaken(env, utr, { booking: b.id })) return go(`/account/booking/${b.id}`, 'That transaction ID has already been used for another booking. Please check it, or message us on WhatsApp.');
    }
    if (owes) b.amount = b.due;
    if (!owes) {
    // the hold ran out: take the seat again if there still is one
    if (b.hold_until <= Date.now()) {
      const [slot] = await slotsWithSeats(env, 'where s.id = ?', b.slot_id);
      if (!slot || slot.left < 1 || Date.parse(slot.starts_at) <= Date.now()) {
        await env.DB.prepare("update bookings set status = 'cancelled' where id = ?").bind(b.id).run();
        return formy ? go('/account', 'Sorry, that session filled up.') : json({ error: 'Sorry, that session filled up while the payment was open.' }, 409);
      }
    }
    // a private session stays held until it starts; a group seat gets another 20 minutes
    await env.DB.prepare('update bookings set hold_until = max(hold_until, ?) where id = ?').bind(Date.now() + HOLD_MIN * 60_000, b.id).run();
    }
    if (action === 'utr') {
      await env.DB.prepare("update bookings set utr = ?, pay_check = 'pending' where id = ?").bind(utr, b.id).run();
      await confirmBooking(env, b.id, 'UPI ' + utr, settings);
      return go(`/account/booking/${b.id}`, owes ? 'Thank you, your payment is noted. Medhh will check it against the transaction ID.'
        : 'Thank you, you are booked. Your Google Meet link is below; Medhh will check the payment against your transaction ID.');
    }
    if (action === 'test-pay') {
      if (env.PAYMENTS_TEST !== '1') return go(`/account/booking/${b.id}`);
      await confirmBooking(env, b.id, 'test_' + Date.now(), settings);
      return go(`/account/booking/${b.id}`, owes ? 'Test payment done. Thank you, nothing is owed now.' : 'Test payment done. You are booked.');
    }
    if (!razorpayReady(env)) return json({ error: 'Online payment is not switched on yet.' }, 503);
    if (action === 'order') {
      try {
        const orderId = await razorpayOrder(env, b);
        await env.DB.prepare('update bookings set order_id = ? where id = ?').bind(orderId, b.id).run();
        return json({ key: env.RAZORPAY_KEY_ID, order_id: orderId, amount: b.amount * 100, currency: 'INR', name: 'Medhh Wellness',
          description: `${b.title}, ${fmtDate(b.starts_at, { day: 'numeric', month: 'short' })} ${fmtTime(b.starts_at)}`,
          prefill: { name: me.name, email: me.email, contact: me.phone } });
      } catch (e) { console.error(e); return json({ error: 'Could not start the payment. Please try again in a minute.' }, 502); }
    }
    if (action === 'verify') {
      const body = await req.json().catch(() => ({}));
      const { razorpay_order_id: oid, razorpay_payment_id: pid, razorpay_signature: sig } = body;
      if (!oid || !pid || !sig || oid !== b.order_id) return json({ error: 'Payment details did not match.' }, 400);
      if (!(await same(sig, await hmacHex(env.RAZORPAY_KEY_SECRET, `${oid}|${pid}`)))) return json({ error: 'Payment could not be verified.' }, 400);
      await confirmBooking(env, b.id, pid, settings);
      return json({ paid: true });
    }
  }
  return null;
}

/* ---------- the 1-hour reminder: the Meet link to each booked member, and the list of who is coming to Medhh ---------- */
// slots.starts_at is always "YYYY-MM-DDTHH:MM:SS+05:30", so IST strings compare in order
export const istStamp = ms => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 19) + '+05:30';
export const REMIND_BEFORE_MIN = 60;

export async function sendSessionReminders(env, settings = {}) {
  await ensureMembers(env);
  const now = Date.now();
  const { results: due } = await env.DB.prepare(`select * from slots where starts_at > ? and starts_at <= ? order by starts_at`)
    .bind(istStamp(now), istStamp(now + REMIND_BEFORE_MIN * 60_000)).all();
  let members = 0, admin = 0;
  for (const s of due) {
    const { results: people } = await env.DB.prepare(`select b.id, b.reminded, b.due, m.name, m.email, m.phone from bookings b join members m on m.id = b.member_id
      where b.slot_id = ? and b.status = 'paid' order by m.name`).bind(s.id).all();
    if (!people.length) continue;
    const meet = meetLinkFor(s, settings);
    const at = `${fmtTime(s.starts_at)} today (${s.minutes} min)`;
    for (const p of people.filter(p => !p.reminded)) {
      // claim it first, so two runs never send the same reminder twice
      const c = await env.DB.prepare('update bookings set reminded = 1 where id = ? and reminded = 0').bind(p.id).run();
      if (!c.meta.changes) continue;
      await sendMail(env, {
        to: p.email, subject: `Starting in 1 hour: ${s.title}, ${fmtTime(s.starts_at)}`,
        text: [`Namaste ${p.name} 🙏`, '', `A reminder that "${s.title}" starts at ${at}.`, '',
          meet ? `Join on Google Meet: ${meet}` : 'Your Google Meet link will be on your My sessions page.', '',
          'Please join a few minutes early, in a quiet space, with water nearby.', `Your sessions: ${config.siteUrl}/account`, '',
          'With warmth,', 'Medhh Wellness', config.phone].join('\n'),
      }).catch(() => {});
      members++;
    }
    const c = await env.DB.prepare('update slots set reminded = 1 where id = ? and reminded = 0').bind(s.id).run();
    if (!c.meta.changes) continue;
    await sendMail(env, {
      to: (settings.booking_email || '').trim() || config.email,
      subject: `In 1 hour: ${s.title}, ${fmtTime(s.starts_at)} (${people.length} booked)`,
      text: [`"${s.title}" starts at ${at}.`, '', meet ? `Google Meet: ${meet}` : 'There is no Google Meet link on this session yet. Add one in Admin → Classes & bookings.', '',
        `Booked (${people.length}):`, ...people.map(p => `• ${p.name}${p.phone ? ', ' + p.phone : ''}${p.due ? ` (${inr(p.due)} to pay later)` : ''}`), '',
        `${config.siteUrl}/admin?tab=classes`].join('\n'),
    }).catch(() => {});
    admin++;
  }
  return { members, admin };
}
