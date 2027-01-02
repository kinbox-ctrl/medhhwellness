// /admin: one password, a signed session cookie, and plain HTML forms.
// The first password is the ADMIN_PASSWORD secret. It can be changed in /admin → Site settings: the new one is
// stored hashed (PBKDF2) in D1 and replaces the secret. Forgotten it? Set a new ADMIN_PASSWORD secret in
// Cloudflare: a stored password only counts while the secret it was changed under is unchanged.
// for workshops & podcasts, shop products and booking links. Everything, photos included, goes to D1.
import { METALS, enrich } from './catalog.js';
import { buildTaxonomy, taxSlug } from './taxonomy.js';
import { ensureSchema, invalidate, SERVICES, mediaUrl, groupWorkshops, toProduct, fmtDate, fmtTime } from './dynamic.js';
import { ensureStore, store, originals } from './store.js';
import { SITE_FIELDS, inr, config, wa } from './config.js';
import { DEFAULT_TAROT, tarotFrom, TAROT_PROGRAM, programFrom, lines, paras, pairs } from './tarot.js';
import { isDue, nextReminder, reminderText, waTo, REMIND_EVERY_DAYS } from './payments.js';
import { ensureMembers, slotsWithSeats, confirmBooking, sendBookingMails, syncGuest, resetLink, FORM_FIELDS, WAIVER, ageFrom, ddmmyyyy, istDay, meetLinkFor, PRIVATE_LENGTHS, upiInfo } from './members.js';
import { mailReady, sendMail } from './mail.js';
import { gcalReady, gcalAccount, redirectUri, connectUrl, googleCallback, disconnect, createMeetEvent, updateEvent, deleteEvent, setGuest } from './gcal.js';

const COOKIE = 'medhh_admin';
const SESSION_DAYS = 7;
const MAX_IMAGE = 1_900_000; // D1 values max out at 2 MB; admin.js shrinks phone photos well below this
const TABS = ['overview', 'classes', 'private', 'members', 'workshops', 'products', 'shop', 'testimonials', 'tarot', 'content', 'payments', 'booking', 'settings'];
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };

/* ---------- product categories & tags from the admin form (see views/partials/admin-tax.ejs) ---------- */
function taxFields(f, tax) {
  const m = {};
  const pick = (k, ok) => [...new Set(f.getAll(k).map(String).filter(ok))];
  if (!f.get('auto_cats')) m.cats = pick('cats', v => tax.bySlug.has(v));
  for (const [k, list] of [['crystals', tax.crystalsAll], ['intents', tax.INTENTIONS], ['purposes', tax.PURPOSES], ['zodiac', tax.ZODIAC]])
    if (!f.get('auto_' + k)) m[k] = pick(k, v => list.some(x => x.slug === v));
  const colls = pick('colls', v => tax.COLLECTIONS.some(c => c.slug === v));
  if (colls.length) m.colls = colls;
  const main = String(f.get('main') || '');
  if (tax.bySlug.has(main)) m.main = main;
  const material = String(f.get('material') || '').trim().slice(0, 60), size = String(f.get('size') || '').trim().slice(0, 40);
  if (material) m.material = material;
  if (size) m.size = size;
  return m;
}

/* ---------- session ---------- */

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const hmac = async (secret, msg) => {
  const key = await crypto.subtle.importKey('raw', enc.encode('medhh-admin:' + secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(msg)));
};
// Constant-time comparison (hash both sides first so lengths match).
const same = async (a, b) => {
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest('SHA-256', enc.encode(String(v)))));
  return crypto.subtle.timingSafeEqual(x, y);
};

const cookieOf = (req, name) => (req.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(name + '='))?.slice(name.length + 1);

/* ---------- password (secret, or the one changed in admin) ---------- */

const PBKDF2_ITER = 100_000; // the most Workers allow
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
async function pbkdf2(password, salt) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: PBKDF2_ITER }, key, 256));
}
// The stored password record, if it was made under the current ADMIN_PASSWORD secret.
async function storedPassword(env) {
  if (!env.DB) return null;
  await ensureSchema(env);
  const row = await env.DB.prepare("select value from settings where key = 'admin_pw'").first().catch(() => null);
  if (!row) return null;
  try {
    const rec = JSON.parse(row.value);
    return rec.under === await hmac(env.ADMIN_PASSWORD, 'secret-fingerprint') ? rec : null;
  } catch { return null; }
}
async function checkPassword(env, given) {
  const rec = await storedPassword(env);
  return rec ? same(await pbkdf2(given, rec.salt), rec.hash) : same(given, env.ADMIN_PASSWORD);
}
// Sessions are signed with the secret plus the stored password's salt, so changing the password signs everyone out.
const signingKey = async env => env.ADMIN_PASSWORD + ':' + ((await storedPassword(env))?.salt || '');

async function isAuthed(req, env) {
  const v = cookieOf(req, COOKIE);
  if (!v || !env.ADMIN_PASSWORD) return false;
  const [exp, sig] = v.split('.');
  if (!(+exp > Date.now())) return false;
  return same(sig, await hmac(await signingKey(env), exp));
}

export const adminSessionCookie = (env, secure) => sessionCookie(env, secure);
const sessionCookie = async (env, secure) => {
  const exp = String(Date.now() + SESSION_DAYS * 86_400_000);
  return `${COOKIE}=${exp}.${await hmac(await signingKey(env), exp)}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
};

// Brute-force brake, per isolate: 10 wrong passwords per IP per 15 minutes.
const fails = new Map();
let failsReset = Date.now();

/* ---------- helpers ---------- */

const back = (to, msg, cookie) => new Response(null, {
  status: 303,
  headers: { Location: msg ? `${to}${to.includes('?') ? '&' : '?'}msg=${encodeURIComponent(msg)}` : to, ...(cookie && { 'Set-Cookie': cookie }) },
});
const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'item';
const str = (f, k, max = 4000) => String(f.get(k) ?? '').trim().slice(0, max);
const int = (f, k) => Math.max(0, Math.round(+str(f, k) || 0));
const link = (f, k) => { const v = str(f, k, 1000); return /^https?:\/\//i.test(v) ? v : ''; };
// <input type="datetime-local"> gives "2026-12-20T19:00"; times are entered in IST.
const istIso = v => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v) ? `${v}:00+05:30` : null;

/* ---------- class schedules: every Monday/Tuesday… until a date, or chosen dates; members booked into all of them ---------- */
const DAY_MS = 86_400_000;
const MAX_SCHEDULE = 400;
const UNTIL_MONTHS = { '1m': 1, '3m': 3, '6m': 6, '1y': 12 };
export const WEEKDAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
// the start times (IST ISO) a schedule form asks for, or { error }
function scheduleFrom(f) {
  const v = str(f, 'starts_at');
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return { error: 'A title, date and time are needed.' };
  const [date, time] = v.split('T');
  const day = d => Date.parse(d + 'T00:00:00Z');
  const at = ms => `${new Date(ms).toISOString().slice(0, 10)}T${time}:00+05:30`;
  const mode = str(f, 'repeat_mode');
  if (mode !== 'weekly' && mode !== 'dates') return { list: [`${v}:00+05:30`], label: '' };
  let list = [], label;
  if (mode === 'weekly') {
    const start = day(date);
    let days = [...new Set(f.getAll('days').map(Number))].filter(d => d >= 0 && d < 7);
    if (!days.length) days = [new Date(start).getUTCDay()];
    const u = str(f, 'until'); let end;
    if (UNTIL_MONTHS[u]) { const e = new Date(start); e.setUTCMonth(e.getUTCMonth() + UNTIL_MONTHS[u]); end = e.getTime() - DAY_MS; }
    else {
      const ud = str(f, 'until_date');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(ud)) return { error: 'Choose the date the classes run until.' };
      end = day(ud);
    }
    if (end < start) return { error: 'The end date is before the first class.' };
    if (end - start > 366 * DAY_MS) return { error: 'A schedule can run for up to one year at a time. Add the next year later.' };
    for (let t = start; t <= end; t += DAY_MS) if (days.includes(new Date(t).getUTCDay())) list.push(at(t));
    label = `every ${WEEKDAYS.filter(([d]) => days.includes(d)).map(([, n]) => n).join(', ')} until ${fmtDate(at(end), { day: 'numeric', month: 'short', year: 'numeric' })}`;
  } else {
    const ds = [date, ...str(f, 'dates', 20000).split(/[\s,]+/)].filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d));
    list = [...new Set(ds)].sort().map(d => at(day(d)));
    label = `on ${list.length} chosen date${list.length > 1 ? 's' : ''}`;
  }
  const now = Date.now();
  list = list.filter(x => Date.parse(x) > now);
  if (!list.length) return { error: 'None of those dates are in the future.' };
  if (list.length > MAX_SCHEDULE) return { error: `That makes ${list.length} classes; up to ${MAX_SCHEDULE} can be added at once. Choose a shorter period or fewer days.` };
  return { list, label };
}
const chunks = (xs, n) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));
export const PAY_MODES = [
  ['paid', 'Already paid', 'e.g. paid to you directly; nothing shows as owed'],
  ['monthly', 'Pay monthly', 'one fee for each month their classes run in; they pay it by your QR from My sessions, and it shows under Payments → Monthly fees'],
  ['later', 'Attend now, pay later', 'each class’s fee shows as pending under Payments until it is paid'],
  ['pay', 'They pay for each class', 'each class waits on their My sessions page until they pay; the Meet link shows once paid'],
];
const payModeOf = f => PAY_MODES.some(([k]) => k === str(f, 'pay_mode')) ? str(f, 'pay_mode') : 'paid';
const monthOf = iso => istDay(iso).slice(0, 7);
const monthLabel = ym => new Date(ym + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
// Book members into sessions (skipping ones they already hold, and full ones), then send each member ONE email:
// their dates, what it costs, and (if anything is unpaid) how to pay: Medhh's QR / UPI ID, or the card gateway once it is on.
async function addMembers(env, slotIds, memberIds, mode, settings, monthlyFee = 0) {
  const out = { added: 0, full: 0, already: 0, people: [] };
  memberIds = [...new Set(memberIds)].filter(Boolean).slice(0, 90);
  if (!memberIds.length || !slotIds.length) return out;
  const people = (await env.DB.prepare(`select id, name, email, phone from members where status = 'active' and id in (${memberIds.map(() => '?')})`).bind(...memberIds).all()).results;
  if (!people.length) return out;
  let slots = [];
  for (const c of chunks(slotIds, 90)) slots.push(...await slotsWithSeats(env, `where s.id in (${c.map(() => '?')})`, ...c));
  slots.sort((x, y) => Date.parse(x.starts_at) - Date.parse(y.starts_at));
  const have = new Set();
  for (const c of chunks(slotIds, 90)) {
    const { results } = await env.DB.prepare(`select slot_id, member_id from bookings where status != 'cancelled' and slot_id in (${c.map(() => '?')})`).bind(...c).all();
    results.forEach(b => have.add(`${b.slot_id}:${b.member_id}`));
  }
  const ins = [], who = [], per = {};
  for (const s of slots) {
    let left = s.left;
    for (const m of people) {
      if (have.has(`${s.id}:${m.id}`)) { out.already++; continue; }
      if (left <= 0) { out.full++; continue; }
      left--;
      // monthly: attending, the money is the month's fee; otherwise a free class is simply booked
      const kind = mode === 'monthly' ? 'monthly' : !s.price ? 'free' : mode;
      const st = kind === 'pay' ? 'pending' : 'paid';
      ins.push(env.DB.prepare(`insert into bookings (slot_id, member_id, status, amount, due, hold_until, payment_id, paid_at) values (?, ?, ?, ?, ?, ?, ?, ${kind === 'paid' || kind === 'free' ? "datetime('now')" : 'null'})`)
        .bind(s.id, m.id, st, kind === 'monthly' ? 0 : s.price, kind === 'later' ? s.price : 0, st === 'pending' ? Date.parse(s.starts_at) : 0, kind === 'paid' ? 'manual' : kind === 'monthly' ? 'monthly' : ''));
      who.push({ m, s, kind });
    }
  }
  const ids = [];
  for (const c of chunks(ins, 200)) (await env.DB.batch(c)).forEach(r => ids.push(r.meta.last_row_id));
  who.forEach((w, i) => { w.id = ids[i]; (per[w.m.id] ||= []).push(w); });
  out.added = ins.length;
  out.people = people.filter(m => per[m.id]);
  // monthly plan: one fee per member per calendar month of the schedule (a month already there is kept)
  const feeIds = {};
  if (mode === 'monthly' && monthlyFee > 0) {
    const rows = [];
    for (const m of out.people) for (const ym of [...new Set(per[m.id].map(w => monthOf(w.s.starts_at)))])
      rows.push([m.id, per[m.id][0].s.series || 's' + per[m.id][0].s.id, per[m.id][0].s.title, ym]);
    for (const c of chunks(rows, 100)) await env.DB.batch(c.map(r => env.DB.prepare('insert or ignore into monthly_fees (member_id, series, title, month, amount) values (?, ?, ?, ?, ?)').bind(...r, monthlyFee)));
    for (const m of out.people) {
      const ser = per[m.id][0].s.series || 's' + per[m.id][0].s.id;
      feeIds[m.id] = (await env.DB.prepare("select * from monthly_fees where member_id = ? and series = ? order by month").bind(m.id, ser).all()).results;
    }
  }
  // Google Calendar guest (the series' Meet event)
  const google = settings.gcal_invite !== '0' && await gcalAccount(env).catch(() => null);
  let guestCalls = 0;
  for (const m of out.people) {
    if (google && mode !== 'pay') for (const w of per[m.id].filter(w => w.s.gcal_event_id)) {
      if (guestCalls++ >= 20) break;
      await setGuest(env, w.s, m, true).catch(e => console.error('gcal guest', e.message));
    }
  }
  // the email
  const upi = upiInfo(settings), card = !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET), site = config.siteUrl;
  for (const m of out.people) {
    const mine = per[m.id], first = mine[0].s, n = mine.length, meet = meetLinkFor(first, settings);
    const sameTime = mine.every(w => fmtTime(w.s.starts_at) === fmtTime(first.starts_at));
    const dates = mine.slice(0, 20).map(w => `• ${fmtDate(w.s.starts_at, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}${sameTime ? '' : ', ' + fmtTime(w.s.starts_at)}`);
    const priced = mine.filter(w => w.kind !== 'free'), total = priced.reduce((t, w) => t + w.s.price, 0);
    const fees = feeIds[m.id] || [], unpaidFees = fees.filter(f => f.status !== 'paid');
    let money = [], payLink = '';
    if (mode === 'monthly') {
      money = [`Fee: ${inr(monthlyFee)} per month, for ${fees.map(f => monthLabel(f.month)).join(', ')}${fees.length > 1 ? ` (${inr(fees.reduce((t, f) => t + f.amount, 0))} in all)` : ''}.`,
        'Pay each month’s fee from your My sessions page, under Monthly fees. You can join your classes meanwhile.'];
      if (unpaidFees[0]) payLink = `${site}/account/monthly/${unpaidFees[0].id}`;
    } else if (!priced.length) money = [n > 1 ? 'These classes are free.' : 'This class is free.'];
    else if (mode === 'paid') money = [`Fee: ${inr(total)}${n > 1 ? ` for all ${n} classes` : ''}, already settled with Medhh. Thank you.`];
    else if (mode === 'later') { money = [`Fee: ${inr(first.price)} per class${n > 1 ? ` (${inr(total)} for all ${n})` : ''}. You can join first and pay after each class, from your My sessions page.`]; payLink = `${site}/account/booking/${mine[0].id}`; }
    else { money = [`Fee: ${inr(first.price)} per class${n > 1 ? ` (${inr(total)} for all ${n})` : ''}. Please pay before each class to confirm your place; the Google Meet link appears as soon as it is paid.`]; payLink = `${site}/account/booking/${mine[0].id}`; }
    const how = !payLink ? [] : upi ? ['', 'How to pay:',
        upi.qr ? `1. Scan Medhh’s UPI QR code with any UPI app (Google Pay, PhonePe, Paytm): ${site}${upi.qr}` : '', upi.id ? `${upi.qr ? '   or pay' : '1. Pay'} to the UPI ID ${upi.id}${upi.name ? ` (${upi.name})` : ''}` : '',
        `2. Enter the 12-digit transaction ID (UTR) on your pay page: ${payLink}`]
      : card ? ['', `Pay online (cards, UPI, net banking): ${payLink}`]
      : ['', `To pay, message Medhh on WhatsApp and we will share the payment details: ${wa(`Namaste Medhh 🙏 I would like to pay for "${first.title}" (${m.email}).`)}`];
    await sendMail(env, { to: m.email, subject: `You're booked: ${first.title} (${n} class${n > 1 ? 'es' : ''})`,
      text: [`Namaste ${m.name} 🙏`, '', `Medhh has booked you into ${n} class${n > 1 ? 'es' : ''} of "${first.title}" (${first.minutes} min${sameTime ? `, at ${fmtTime(first.starts_at)}` : ''}):`, '',
        ...dates, n > 20 ? `…and ${n - 20} more, all listed on your My sessions page` : '', '',
        ...money, ...(how.length ? ['', ...how.filter(Boolean)] : []), '',
        mode === 'pay' && priced.length ? '' : meet ? `Join on Google Meet: ${meet}` : 'Your Google Meet link will be on your My sessions page.',
        'You will also get a reminder with the link 1 hour before each class.', `Your sessions: ${site}/account`, '', 'With warmth,', 'Medhh Wellness', config.phone]
        .filter((l, i, a) => l || a[i - 1]).join('\n') }).catch(() => {});
  }
  return out;
}
const addedNote = r => !r.people.length ? (r.already ? ' Those members were already booked.' : r.full ? ' Nobody could be added: the classes are full.' : '')
  : ` Booked ${r.people.map(m => m.name).join(', ')} into ${r.added} place${r.added > 1 ? 's' : ''}.${r.full ? ` ${r.full} place${r.full > 1 ? 's' : ''} could not be booked because the class was full.` : ''}`;

async function putImage(env, file, prefix) {
  if (!file || typeof file === 'string' || !file.size) return null;
  const ext = IMAGE_TYPES[file.type];
  if (!ext) throw new Error('Photos must be JPG, PNG, WebP or AVIF.');
  if (file.size > MAX_IMAGE) throw new Error('Photo is too large (over 1.9 MB). Please try a smaller one.');
  const key = `${prefix}/${crypto.randomUUID()}.${ext}`;
  await env.DB.prepare('insert into media (key, type, data) values (?, ?, ?)').bind(key, file.type, await file.arrayBuffer()).run();
  return key;
}
const dropImage = (env, key) => key && env.DB.prepare('delete from media where key = ?').bind(key).run().catch(() => {});

/* ---------- public: /media/* (photos uploaded in admin) ---------- */

// Keys are random and never reused, so responses are cached at the edge forever.
export async function serveMedia(req, env, ctx, key) {
  if (!env.DB || !/^[a-z]+\/[0-9a-f-]{36}\.[a-z]+$/.test(key)) return null;
  const cache = caches.default;
  const hit = await cache.match(req.url);
  if (hit) return hit;
  await ensureSchema(env);
  const row = await env.DB.prepare('select type, data from media where key = ?').bind(key).first();
  if (!row) return null;
  const res = new Response(new Uint8Array(row.data), { headers: { 'Content-Type': row.type, 'Cache-Control': 'public, max-age=31536000, immutable' } });
  ctx.waitUntil(cache.put(req.url, res.clone()));
  return res;
}

/* ---------- /admin router ---------- */

export async function handleAdmin(req, env, ctx, url, page) {
  const path = url.pathname.replace(/\/+$/, '') || '/admin';
  const noindex = { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' };
  const view = async (data, status = 200) => {
    const res = page('admin', { title: 'Medhh admin', description: '', ...data }, status);
    for (const [k, v] of Object.entries(noindex)) res.headers.set(k, v);
    return res;
  };

  if (!env.ADMIN_PASSWORD) return view({ setup: 'password' }, 503);
  if (!env.DB) return view({ setup: 'db' }, 503);

  if (req.method === 'POST') {
    // Forms are same-origin only.
    const origin = req.headers.get('origin');
    if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
  }

  if (path === '/admin/login' && req.method === 'POST') {
    if (Date.now() - failsReset > 15 * 60_000) { fails.clear(); failsReset = Date.now(); }
    const ip = req.headers.get('cf-connecting-ip') || 'local';
    if ((fails.get(ip) || 0) >= 10) return back('/admin', 'Too many attempts. Try again in 15 minutes.');
    const f = await req.formData();
    if (!(await checkPassword(env, str(f, 'password', 200)))) {
      fails.set(ip, (fails.get(ip) || 0) + 1);
      return back('/admin', 'Wrong password.');
    }
    fails.delete(ip);
    return back('/admin', null, await sessionCookie(env, url.protocol === 'https:'));
  }

  // Google sends the admin back here from its consent screen (signed state, not the cookie).
  if (path === '/admin/google/callback' && req.method === 'GET') { await ensureSchema(env); await ensureMembers(env); return googleCallback(req, env, url); }

  if (!(await isAuthed(req, env))) {
    if (req.method !== 'GET') return back('/admin', 'Please sign in again.');
    return view({ login: true, msg: url.searchParams.get('msg') || '', googleOn: gcalReady(env) && !!(await gcalAccount(env).catch(() => null)) });
  }

  if (path === '/admin/logout' && req.method === 'POST') {
    return back('/admin', 'Signed out.', `${COOKIE}=; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=0`);
  }

  await ensureSchema(env);
  await ensureMembers(env);

  if (req.method === 'GET' && path === '/admin') {
    const s = await ensureStore(env, ctx, { fresh: true });
    const q = url.searchParams;
    const tab = TABS.includes(q.get('tab')) ? q.get('tab') : 'overview';
    const editId = +q.get('edit') || 0;
    const all = sql => env.DB.prepare(sql).all().then(r => r.results);
    const [products, edits, payments, privNew] = await Promise.all([
      all('select * from products order by sort asc, id desc'),
      all('select * from edits'),
      all('select * from payments order by status desc, created_at desc'),
      env.DB.prepare("select count(*) as n from private_requests where status = 'new'").first().then(r => r.n),
    ]);
    const payVerify = (await env.DB.prepare("select (select count(*) from bookings where pay_check = 'pending' and status = 'paid') + (select count(*) from monthly_fees where pay_check = 'pending' and status = 'paid') as n").first()).n;
    const editMap = kind => Object.fromEntries(edits.filter(e => e.kind === kind).map(e => [e.ref, JSON.parse(e.data)]));
    const o = originals();
    const data = {
      tab, msg: q.get('msg') || '', settings: Object.fromEntries(Object.entries(s.settings).filter(([k]) => k !== 'admin_pw')), mediaUrl, inr,
      tax: s.tax, metals: METALS, services: SERVICES.filter(s => !s.whatsappOnly),
      items: s.workshops, adminProducts: products, edit: null,
      payments: payments.map(r => ({ ...r, due: isDue(r), next: nextReminder(r) })), remindEvery: REMIND_EVERY_DAYS, privNew, payVerify,
    };
    if (tab === 'payments') {
      const rows = await env.DB.prepare(`select b.*, s.title, s.starts_at, s.private, m.name, m.email, m.phone from bookings b join slots s on s.id = b.slot_id
        join members m on m.id = b.member_id where b.amount > 0 and (b.status = 'paid' or (b.status = 'pending' and b.hold_until > ?))
        order by s.starts_at desc limit 300`).bind(Date.now()).all().then(r => r.results);
      data.sessionPays = { verify: rows.filter(b => b.status === 'paid' && !b.due && b.pay_check === 'pending'),
        pending: rows.filter(b => b.status === 'pending' || b.due > 0), received: rows.filter(b => b.status === 'paid' && !b.due && b.pay_check !== 'pending') };
      const st0 = store().settings;
      data.upiForm = { id: st0.upi_id || '', name: st0.upi_name || '', qr: st0.upi_qr ? mediaUrl(st0.upi_qr) : '', on: !!upiInfo(st0) };
      data.waTo = waTo; data.siteUrl = config.siteUrl;
      const mf = await all(`select f.*, m.name, m.email, m.phone from monthly_fees f join members m on m.id = f.member_id order by f.month, m.name collate nocase`);
      data.monthlyFees = { verify: mf.filter(r => r.status === 'paid' && r.pay_check === 'pending'), pending: mf.filter(r => r.status === 'pending'),
        received: mf.filter(r => r.status === 'paid' && r.pay_check !== 'pending').reverse(), thisMonth: istDay(new Date().toISOString()).slice(0, 7), monthName: monthLabel };
    }
    if (tab === 'private') {
      data.privates = await all(`select r.*, m.name, m.email, m.phone, b.status as bstatus, b.amount, b.due, b.hold_until, s.starts_at as s_start, s.minutes as s_min, s.meet_link
        from private_requests r join members m on m.id = r.member_id left join bookings b on b.id = r.booking_id left join slots s on s.id = r.slot_id
        where r.status != 'withdrawn' order by r.id desc limit 150`);
      data.gcalOn = !!(await gcalAccount(env)); data.waTo = waTo; data.siteUrl = config.siteUrl; data.nowMs = Date.now();
      data.PRIVATE_LENGTHS = PRIVATE_LENGTHS;
    }
    if (tab === 'overview') {
      const g = groupWorkshops(s.workshops);
      data.stats = {
        upcoming: g.upcoming.length + g.comingSoon.length, past: g.past.length, recorded: g.past.filter(w => w.recording || w.clips).length,
        products: s.products.length, hiddenProducts: Object.values(editMap('product')).filter(e => e.hidden).length,
        testimonials: s.testimonials.length, posts: s.posts.length, pages: s.pages.length,
        pending: payments.filter(r => r.status === 'pending').length, due: data.payments.filter(r => r.due).length,
        owed: payments.filter(r => r.status === 'pending').reduce((n, r) => n + r.amount, 0),
        ...(await env.DB.prepare(`select (select count(*) from members) as members, (select count(*) from members where enrolled_at is not null) as enrolled,
          (select count(*) from slots where starts_at > ? and published = 1 and private = 0) as classes,
          (select count(*) from bookings b join slots s on s.id = b.slot_id where b.status = 'paid' and s.starts_at > ?) as booked`).bind(new Date().toISOString(), new Date().toISOString()).first()),
      };
    }
    if (tab === 'workshops') data.edit = editId ? s.workshops.find(r => r.id === editId) || null : null;
    if (tab === 'products') {
      data.edit = editId ? products.find(r => r.id === editId) || null : null;
      data.originals = o.products; data.productEdits = editMap('product');
      const slug = q.get('orig');
      data.orig = slug ? o.products.find(p => p.slug === slug) || null : null;
      // the product as the shop files it now (for the categories & tags fields)
      const metaOf = r => { try { return JSON.parse(r.meta || '{}'); } catch { return {}; } };
      if (data.edit) data.edit = { ...data.edit, metaObj: metaOf(data.edit) };
      const raw = data.orig && o.rawProducts.find(p => p.slug === data.orig.slug);
      data.curProduct = raw ? enrich({ ...raw, ...(data.productEdits[raw.slug] || {}) }, s.tax)
        : enrich(data.edit ? toProduct(data.edit) : { name: '', price: 0, tags: [], images: [], admin: true }, s.tax);
    }
    if (tab === 'shop') {
      data.shopTax = s.tax;
      const tally = key => { const t = {}; for (const p of s.products) for (const v of p[key]) t[v] = (t[v] || 0) + 1; return t; };
      data.taxCounts = { cat: tally('cats'), crystal: tally('crystals') };
    }
    if (tab === 'testimonials') {
      if (!s.settings.testimonials_seeded) {
        // first visit: copy the site's testimonials into D1 so every one can be edited, hidden or reordered
        await env.DB.batch([
          ...o.testimonials.map((t, i) => env.DB.prepare('insert into testimonials (quote, name, role, photo, sort) values (?, ?, ?, ?, ?)').bind(t.quote, t.name, t.role || '', t.photo || null, (i + 1) * 10)),
          env.DB.prepare("insert into settings (key, value) values ('testimonials_seeded', '1') on conflict(key) do nothing"),
        ]);
        invalidate();
      }
      data.testimonials = await all('select * from testimonials order by sort asc, id asc');
      data.edit = editId ? data.testimonials.find(r => r.id === editId) || null : null;
    }
    if (tab === 'tarot') { data.tarot = tarotFrom(s.settings); data.program = programFrom(s.settings); data.programEdited = !!s.settings.tarot_program; }
    if (tab === 'content') {
      data.pageEdits = editMap('page'); data.postEdits = editMap('post');
      data.pages = o.pages; data.posts = o.posts;
      data.newPosts = await all('select * from posts order by date desc');
      const kind = q.get('kind'), slug = q.get('slug');
      if (kind === 'page' || kind === 'post') {
        const x = (kind === 'page' ? o.pages : o.posts).find(p => p.slug === slug);
        if (x) data.editContent = { kind, slug, original: x, ...x, ...(data[kind + 'Edits'][slug] || {}) };
      }
      if (editId) data.edit = data.newPosts.find(r => r.id === editId) || null;
      if (q.get('new') === 'post') data.newPost = true;
    }
    if (tab === 'payments') data.edit = editId ? payments.find(r => r.id === editId) || null : null;
    if (tab === 'classes') {
      const all2 = await slotsWithSeats(env);
      const cutoff = Date.now() - 6 * 3600e3;
      const { results: bks } = await env.DB.prepare(`select b.*, m.name, m.email, m.phone from bookings b join members m on m.id = b.member_id
        where b.status = 'paid' or (b.status = 'pending' and b.hold_until > ?) order by b.created_at asc`).bind(Date.now()).all();
      const bySlot = {}; bks.forEach(b => (bySlot[b.slot_id] ||= []).push(b));
      data.slots = all2.map(x => ({ ...x, bookings: bySlot[x.id] || [], meet: meetLinkFor(x, s.settings), upcoming: Date.parse(x.starts_at) > cutoff }));
      data.edit = editId ? all2.find(x => x.id === editId) || null : null;
      data.classSettings = { booking_email: s.settings.booking_email || '', meet_default: s.settings.meet_default || '' };
      data.mailOn = mailReady(env); data.razorpay = !!(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
      data.mailLog = await all('select * from mail_log order by id desc limit 12');
      data.gcal = { ready: gcalReady(env), account: await gcalAccount(env), redirect: redirectUri(env, url), invite: s.settings.gcal_invite !== '0' };
      data.istDay = istDay;
      data.memberPick = await all("select id, name, email from members where status = 'active' order by name collate nocase");
      Object.assign(data, { WEEKDAYS, PAY_MODES, openSeries: q.get('series') || '' });
      // a schedule shows as its next class plus a count; ?series= opens all of it
      const ser = {};
      data.slots.filter(x => x.series && x.upcoming).forEach(x => { const r = (ser[x.series] ||= { n: 0, first: x.id, last: x.starts_at }); r.n++; r.last = x.starts_at; });
      data.seriesMeta = ser;
    }
    if (tab === 'members') {
      data.members = await all(`select m.id, m.name, m.email, m.phone, m.enrolled_at, m.status, m.created_at,
        (select count(*) from bookings b where b.member_id = m.id and b.status = 'paid') as paid_count from members m order by m.created_at desc`);
      const mid = +q.get('member') || 0;
      if (mid) {
        const m = await env.DB.prepare('select * from members where id = ?').bind(mid).first();
        if (m) {
          data.member = { ...m, form: JSON.parse(m.form || '{}') };
          data.memberBookings = (await env.DB.prepare(`select b.*, s.title, s.starts_at from bookings b join slots s on s.id = b.slot_id
            where b.member_id = ? order by s.starts_at desc`).bind(mid).all()).results;
        }
      }
      Object.assign(data, { FORM_FIELDS, WAIVER, ageFrom, ddmmyyyy, mailOn: mailReady(env), link: q.get('link') || '' });
    }
    if (tab === 'settings') { data.siteFields = SITE_FIELDS; data.pwChanged = (await storedPassword(env))?.at || ''; }
    return view(data);
  }

  if (req.method !== 'POST') return null;
  const f = await req.formData();
  const done = (tab, msg) => { invalidate(); return back(`/admin?tab=${tab}`, msg); };

  try {
    /* classes (bookable sessions) and bookings */
    if (path === '/admin/slots') {
      const id = int(f, 'id');
      const row = {
        title: str(f, 'title', 160), description: str(f, 'description', 1200), starts_at: istIso(str(f, 'starts_at')),
        minutes: Math.min(600, Math.max(5, int(f, 'minutes') || 60)), price: int(f, 'price'), capacity: Math.max(1, int(f, 'capacity') || 1),
        meet_link: link(f, 'meet_link'), published: f.get('published') ? 1 : 0, private: str(f, 'audience') === 'personal' ? 1 : 0,
      };
      const back2 = `/admin?tab=classes${id ? '&edit=' + id : ''}`;
      if (!row.title || !row.starts_at) return back(back2, 'A title, date and time are needed.');
      if (row.meet_link && !/^https:\/\/(meet\.google\.com|[\w.-]*zoom\.us)\//.test(row.meet_link)) return back(back2, 'The meeting link should start with https://meet.google.com/');
      const google = await gcalAccount(env);
      const autoMeet = google && f.get('auto_meet') && !row.meet_link;
      const meetNote = async (slotsToLink) => {
        let made = 0, err = '';
        for (const x of slotsToLink) { try { await createMeetEvent(env, x); made++; } catch (e) { err = e.message; } }
        return err ? ` ${made ? `Meet links made for ${made}; ` : ''}Google Meet link could not be made: ${err}` : made ? ` Google Meet link${made > 1 ? 's' : ''} created.` : '';
      };
      if (id) {
        const old = await env.DB.prepare('select * from slots where id = ?').bind(id).first();
        if (old?.gcal_event_id && !row.meet_link) row.meet_link = old.meet_link;
        const cols = Object.keys(row);
        await env.DB.prepare(`update slots set ${cols.map(c => c + ' = ?').join(', ')} where id = ?`).bind(...Object.values(row), id).run();
        let note = '';
        if (old?.series && f.get('audience_all') && old.private !== row.private) {
          const r = await env.DB.prepare('update slots set private = ? where series = ? and starts_at >= ?').bind(row.private, old.series, old.starts_at).run();
          note = ` ${r.meta.changes} classes in this schedule are now ${row.private ? 'personal (not on the site)' : 'general (on the site)'}.`;
        }
        if (old?.gcal_event_id && google) {
          try { await updateEvent(env, { ...old, ...row }); } catch (e) { note = ` The Google Calendar event could not be updated: ${e.message}`; }
        } else if (autoMeet) note = await meetNote([{ ...old, ...row, id }]);
        return done('classes', 'Saved.' + note);
      }
      const sch = scheduleFrom(f);
      if (sch.error) return back(back2, sch.error);
      const memberIds = f.getAll('members').map(Number);
      const payMode = payModeOf(f), monthlyFee = int(f, 'monthly_fee');
      const picked = [...new Set(memberIds)].filter(Boolean).length;
      if (picked && payMode === 'monthly' && !monthlyFee) return back(back2, 'Enter the monthly fee for members on the monthly plan.');
      if (picked > row.capacity) return back(back2, `You chose ${picked} members but there ${row.capacity === 1 ? "is only 1 place" : `are only ${row.capacity} places`}. Raise the places first.`);
      const series = sch.list.length > 1 ? crypto.randomUUID().slice(0, 8) : '';
      const rows = sch.list.map(at => ({ ...row, starts_at: at, series }));
      const cols = Object.keys(rows[0]);
      const ids = [];
      for (const c of chunks(rows, 200)) (await env.DB.batch(c.map(r => env.DB.prepare(`insert into slots (${cols}) values (${cols.map(() => '?')})`).bind(...Object.values(r))))).forEach(r => ids.push(r.meta.last_row_id));
      let note = '';
      if (autoMeet && rows.length === 1) note = await meetNote([{ ...rows[0], id: ids[0] }]);
      else if (autoMeet) {
        // one Meet link for the whole schedule: made on the first class's calendar event, shared by the rest
        try {
          const l = await createMeetEvent(env, { ...rows[0], id: ids[0] });
          await env.DB.prepare("update slots set meet_link = ? where series = ? and meet_link = ''").bind(l, series).run();
          note = ' One Google Meet link was made for the whole schedule.';
        } catch (e) { note = ` The Google Meet link could not be made: ${e.message}`; }
      }
      const added = await addMembers(env, ids, memberIds, payMode, (await ensureStore(env, ctx, { fresh: true })).settings, monthlyFee);
      return done('classes', (rows.length > 1 ? `Added ${rows.length} classes of "${row.title}", ${sch.label}.` : `Added "${row.title}".`) + note + addedNote(added));
    }
    /* private one-to-one requests: accept with a time and fee (the member then pays, and gets the Meet link), or decline */
    if (path === '/admin/private/accept' || path === '/admin/private/decline') {
      const id = int(f, 'id');
      const r = await env.DB.prepare('select r.*, m.name, m.email, m.phone from private_requests r join members m on m.id = r.member_id where r.id = ?').bind(id).first();
      if (!r || r.status !== 'new') return done('private', 'That request was already answered or withdrawn.');
      const settings = store().settings;
      if (path === '/admin/private/decline') {
        const reply = str(f, 'reply', 600);
        await env.DB.prepare("update private_requests set status = 'declined', reply = ?, decided_at = datetime('now') where id = ?").bind(reply, id).run();
        if (mailReady(env)) await sendMail(env, { to: r.email, subject: 'About your private session request',
          text: [`Namaste ${r.name} 🙏`, '', `Thank you for asking for a private ${r.focus.toLowerCase()} session. Unfortunately it isn't possible this time.`, reply ? `\n${reply}` : '',
            '', `You're welcome to request another time: ${config.siteUrl}/account#private`, '', 'With warmth,', 'Medhh Wellness'].join('\n') }).catch(() => {});
        return done('private', `Declined ${r.name}'s request. They can see it on their My sessions page.`);
      }
      const starts = istIso(str(f, 'starts_at'));
      const reopen = `/admin?tab=private#req-${id}`;
      if (!starts || Date.parse(starts) <= Date.now()) return back(reopen, 'Choose a date and time in the future.');
      const minutes = Math.min(600, Math.max(15, int(f, 'minutes') || r.minutes)), fee = int(f, 'fee');
      if (str(f, 'fee') === '') return back(reopen, 'Enter the fee for this session (0 if it is free).');
      const meet = link(f, 'meet_link');
      if (meet && !/^https:\/\/(meet\.google\.com|[\w.-]*zoom\.us)\//.test(meet)) return back(reopen, 'The meeting link should start with https://meet.google.com/');
      const slot = { title: str(f, 'title', 160) || `Private ${r.focus.toLowerCase()} session`, description: `Private one-to-one session with ${r.name}`,
        starts_at: starts, minutes, price: fee, capacity: 1, meet_link: meet, published: 0, private: 1 };
      const cols = Object.keys(slot);
      const slotId = (await env.DB.prepare(`insert into slots (${cols}) values (${cols.map(() => '?')})`).bind(...Object.values(slot)).run()).meta.last_row_id;
      let note = '';
      if (!meet && await gcalAccount(env)) {
        try { await createMeetEvent(env, { ...slot, id: slotId }); note = ' A Google Meet link was created.'; }
        catch (e) { note = ` The Meet link could not be made (${e.message}); add one under Classes & bookings before the session.`; }
      } else if (!meet && !settings.meet_default) note = ' There is no Meet link yet: add one under Classes & bookings before they pay.';
      // held for them until the session starts; it counts as their seat only once paid
      const bookingId = (await env.DB.prepare('insert into bookings (slot_id, member_id, amount, hold_until) values (?, ?, ?, ?)')
        .bind(slotId, r.member_id, fee, Date.parse(starts)).run()).meta.last_row_id;
      await env.DB.prepare("update private_requests set status = 'accepted', slot_id = ?, booking_id = ?, decided_at = datetime('now') where id = ?").bind(slotId, bookingId, id).run();
      if (!fee) {
        await confirmBooking(env, bookingId, '', settings);
        return done('private', `Accepted. It is free, so ${r.name} is booked and has the Meet link.` + note);
      }
      if (f.get('pay_later')) {
        await confirmBooking(env, bookingId, '', settings, { payLater: true });
        return done('private', `Accepted. ${r.name} is booked and has the Meet link; the ${inr(fee)} fee shows as pending under Payments until they pay.` + note);
      }
      if (mailReady(env)) {
        const when = `${fmtDate(starts, { weekday: 'long', day: 'numeric', month: 'long' })}, ${fmtTime(starts)} (${minutes} min)`;
        await sendMail(env, { to: r.email, subject: `Your private session: please pay ${inr(fee)} to confirm`,
          text: [`Namaste ${r.name} 🙏`, '', `Your private ${r.focus.toLowerCase()} session is accepted.`, '', `When: ${when}`, `Fee: ${inr(fee)}`, '',
            `Pay here to confirm: ${config.siteUrl}/account/booking/${bookingId}`, 'As soon as you pay, your Google Meet link is sent to you and appears on your My sessions page.',
            '', 'With warmth,', 'Medhh Wellness'].join('\n') }).catch(() => {});
      }
      return done('private', `Accepted. ${r.name} can now pay ${inr(fee)} from their account; the Meet link goes to them as soon as they pay.` + note);
    }

    /* book registered members into one class, or into it and the rest of its schedule */
    if (path === '/admin/slots/members') {
      const x = await env.DB.prepare('select * from slots where id = ?').bind(int(f, 'id')).first();
      if (!x) return done('classes', 'Session not found.');
      const ids = x.series && f.get('scope') === 'series'
        ? (await env.DB.prepare('select id from slots where series = ? and starts_at >= ?').bind(x.series, x.starts_at).all()).results.map(r => r.id) : [x.id];
      const payMode = payModeOf(f), monthlyFee = int(f, 'monthly_fee');
      const memberIds = f.getAll('members').map(Number).filter(Boolean);
      if (!memberIds.length) return done('classes', 'Choose at least one member to add.');
      if (payMode === 'monthly' && !monthlyFee) return done('classes', 'Enter the monthly fee for the monthly plan.');
      const r = await addMembers(env, ids, memberIds, payMode, (await ensureStore(env, ctx, { fresh: true })).settings, monthlyFee);
      return done('classes', (r.people.length ? `Done.` : 'Nothing changed.') + addedNote(r));
    }
    /* delete this class and the rest of its schedule (classes someone has actually paid for are hidden instead) */
    /* show a class (or the rest of its schedule) on the site, or hide it: personal classes are seen only by their members */
    if (path === '/admin/slots/audience') {
      const x = await env.DB.prepare('select * from slots where id = ?').bind(int(f, 'id')).first();
      if (!x) return done('classes', 'That class was not found.');
      const priv = int(f, 'private') ? 1 : 0, all = str(f, 'scope') === 'series' && x.series;
      const r = all ? await env.DB.prepare('update slots set private = ? where series = ? and starts_at >= ?').bind(priv, x.series, x.starts_at).run()
        : await env.DB.prepare('update slots set private = ? where id = ?').bind(priv, x.id).run();
      const n = r.meta.changes;
      return done('classes', priv ? `“${x.title}” is now personal: hidden from the site${all ? ` (${n} classes)` : ''}. Its members still see it on My sessions.`
        : `“${x.title}” is now on the site for anyone to book${all ? ` (${n} classes)` : ''}.`);
    }
    if (path === '/admin/series/delete') {
      const x = await env.DB.prepare('select * from slots where id = ?').bind(int(f, 'id')).first();
      if (!x?.series) return done('classes', 'Session not found.');
      const { results: rest } = await env.DB.prepare(`select s.*, (select count(*) from bookings b where b.slot_id = s.id and b.status = 'paid' and b.amount > 0 and b.due = 0) as paid
        from slots s where s.series = ? and s.starts_at >= ?`).bind(x.series, x.starts_at).all();
      const keep = rest.filter(s => s.paid), drop = rest.filter(s => !s.paid);
      const google = await gcalAccount(env);
      const stillUsed = (await env.DB.prepare('select count(*) as n from slots where series = ? and starts_at < ?').bind(x.series, x.starts_at).first()).n;
      if (google && !stillUsed) for (const s of drop.filter(s => s.gcal_event_id)) await deleteEvent(env, s).catch(() => {});
      for (const c of chunks(drop.map(s => s.id), 90)) await env.DB.batch([
        env.DB.prepare(`delete from bookings where slot_id in (${c.map(() => '?')})`).bind(...c),
        env.DB.prepare(`delete from slots where id in (${c.map(() => '?')})`).bind(...c)]);
      for (const c of chunks(keep.map(s => s.id), 90)) await env.DB.prepare(`update slots set published = 0 where id in (${c.map(() => '?')})`).bind(...c).run();
      await env.DB.prepare(`delete from monthly_fees where series = ? and status = 'pending' and month not in
        (select distinct substr(starts_at, 1, 7) from slots where series = ? and published = 1)`).bind(x.series, x.series).run();
      return done('classes', `Deleted ${drop.length} class${drop.length === 1 ? '' : 'es'} from the schedule.${keep.length ? ` ${keep.length} with paid bookings ${keep.length > 1 ? 'were' : 'was'} hidden instead; contact those people about refunds.` : ''}`);
    }
    if (path === '/admin/slots/delete') {
      const id = int(f, 'id');
      const paid = await env.DB.prepare("select count(*) as n from bookings where slot_id = ? and status = 'paid'").bind(id).first();
      if (paid.n) {
        await env.DB.prepare('update slots set published = 0 where id = ?').bind(id).run();
        return done('classes', `It has ${paid.n} paid booking${paid.n > 1 ? 's' : ''}, so it was hidden instead of deleted. Contact those people about refunds.`);
      }
      const old = await env.DB.prepare('select * from slots where id = ?').bind(id).first();
      let note = '';
      const shared = old?.series && old.meet_link ? (await env.DB.prepare('select count(*) as n from slots where series = ? and meet_link = ? and id != ?').bind(old.series, old.meet_link, id).first()).n : 0;
      if (shared) note = ' Its Google Meet link is kept, because the rest of the schedule uses it.';
      else if (old?.gcal_event_id && await gcalAccount(env)) { try { await deleteEvent(env, old); note = ' Its Google Calendar event was removed too.'; } catch (e) { note = ` Remove it from Google Calendar yourself (${e.message}).`; } }
      await env.DB.batch([env.DB.prepare('delete from bookings where slot_id = ?').bind(id), env.DB.prepare('delete from slots where id = ?').bind(id)]);
      return done('classes', 'Session deleted.' + note);
    }
    if (path === '/admin/slots/meet') {
      const x = await env.DB.prepare('select * from slots where id = ?').bind(int(f, 'id')).first();
      if (!x) return done('classes', 'Session not found.');
      if (!(await gcalAccount(env))) return done('classes', 'Connect Google Calendar first.');
      try {
        const linkMade = await createMeetEvent(env, x);
        const st = await ensureStore(env, ctx, { fresh: true });
        const { results } = await env.DB.prepare("select id from bookings where slot_id = ? and status = 'paid'").bind(x.id).all();
        for (const b of results) await syncGuest(env, b.id, st.settings, true);
        return done('classes', `Google Meet link created: ${linkMade}${results.length ? `. ${results.length} booked ${results.length > 1 ? 'people were' : 'person was'} added to the event; press “Email the Meet link” to email them too.` : ''}`);
      } catch (e) { return done('classes', e.message); }
    }
    if (path === '/admin/google/connect') {
      if (!gcalReady(env)) return done('classes', 'Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Cloudflare first.');
      return new Response(null, { status: 303, headers: { Location: await connectUrl(env, url), 'Cache-Control': 'no-store' } });
    }
    if (path === '/admin/google/disconnect') {
      await disconnect(env);
      return done('classes', 'Google Calendar disconnected. Existing Meet links keep working.');
    }
    if (path === '/admin/google/settings') {
      await env.DB.prepare("insert into settings (key, value) values ('gcal_invite', ?) on conflict(key) do update set value = excluded.value").bind(f.get('invite') ? '1' : '0').run();
      return done('classes', 'Saved.');
    }
    if (path === '/admin/slots/mail') {
      const id = int(f, 'id');
      const st = await ensureStore(env, ctx, { fresh: true });
      const { results } = await env.DB.prepare("select id from bookings where slot_id = ? and status = 'paid'").bind(id).all();
      for (const b of results) await sendBookingMails(env, b.id, st.settings, { memberOnly: true, update: true });
      return done('classes', results.length ? `Meet link emailed to ${results.length} ${results.length > 1 ? 'people' : 'person'}${mailReady(env) ? '' : ' (email is not set up yet, so nothing was actually sent)'}.` : 'Nobody has a paid booking yet.');
    }
    if (path === '/admin/bookings/status') {
      const id = int(f, 'id'), to = str(f, 'status');
      const st = await ensureStore(env, ctx, { fresh: true });
      const from = ['members', 'payments', 'private'].includes(str(f, 'from')) ? str(f, 'from') : 'classes';
      if (to === 'paid') {
        const was = await env.DB.prepare('select status, due from bookings where id = ?').bind(id).first();
        await confirmBooking(env, id, 'manual', st.settings);
        return done(from, was?.status === 'paid' && was.due ? `Payment of ${inr(was.due)} marked received.` : 'Marked paid. Confirmation and Meet link sent to them and to you.');
      }
      if (to === 'later') {
        await confirmBooking(env, id, '', st.settings, { payLater: true });
        return done(from, 'Confirmed without payment: they have the Meet link, and the fee shows as pending under Payments until it is paid.');
      }
      if (to === 'cancelled') {
        await env.DB.prepare("update bookings set status = 'cancelled' where id = ?").bind(id).run();
        await syncGuest(env, id, st.settings, false);
        return done(from, 'Booking cancelled. Refund it in Razorpay if it was paid online.');
      }
    }
    /* UPI QR payments: Medhh's QR image and UPI ID, shown to members on the pay screen */
    if (path === '/admin/upi') {
      const st = await ensureStore(env, ctx, { fresh: true });
      const id = str(f, 'upi_id', 100).replace(/\s/g, ''), name = str(f, 'upi_name', 100);
      if (id && !/^[\w.\-]{2,}@[a-zA-Z][\w.\-]*$/.test(id)) return back('/admin?tab=payments#upi', 'The UPI ID should look like name@okaxis or 98xxxxxxxx@ybl.');
      let qr = st.settings.upi_qr || '';
      const up = await putImage(env, f.get('upi_qr'), 'q');
      if (up || f.get('remove_qr')) { await dropImage(env, qr); qr = up || ''; }
      await env.DB.batch(Object.entries({ upi_id: id, upi_name: name, upi_qr: qr }).map(([k, v]) =>
        env.DB.prepare('insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value').bind(k, v)));
      return done('payments', id || qr ? 'QR payment details saved. Members now see your QR when they pay.' : 'QR payment details cleared.');
    }
    /* monthly fees: check a transaction ID, mark received, change the amount, or waive a month */
    if (path === '/admin/monthly') {
      const id = int(f, 'id'), act = str(f, 'act');
      const r = await env.DB.prepare('select f.*, m.name, m.email from monthly_fees f join members m on m.id = f.member_id where f.id = ?').bind(id).first();
      if (!r) return done('payments', 'That monthly fee was not found.');
      const label = `${r.name}, ${monthLabel(r.month)}`;
      if (act === 'ok') { await env.DB.prepare("update monthly_fees set pay_check = 'ok' where id = ?").bind(id).run(); return done('payments', `Monthly fee verified: ${label}.`); }
      if (act === 'no') {
        await env.DB.prepare("update monthly_fees set status = 'pending', pay_check = 'rejected', payment_id = ?, utr = null, paid_at = null where id = ?").bind('rejected ' + (r.utr || ''), id).run();
        if (mailReady(env)) await sendMail(env, { to: r.email, subject: `Your monthly fee for ${monthLabel(r.month)}: please check the transaction ID`,
          text: [`Namaste ${r.name} 🙏`, '', `We couldn't find a payment with the transaction ID ${r.utr} for your ${monthLabel(r.month)} fee (${inr(r.amount)}, "${r.title}").`,
            `Please check the number in your payment app and enter it again here: ${config.siteUrl}/account/monthly/${id}`, '', 'With warmth,', 'Medhh Wellness'].join('\n') }).catch(() => {});
        return done('payments', `Sent back to ${r.name}: they are asked to check the transaction ID and enter it again.`);
      }
      if (act === 'paid') { await env.DB.prepare("update monthly_fees set status = 'paid', pay_check = 'ok', payment_id = 'manual', paid_at = datetime('now') where id = ?").bind(id).run(); return done('payments', `Monthly fee marked received: ${label}.`); }
      if (act === 'amount') { const a = int(f, 'amount'); if (!a) return done('payments', 'Enter an amount above 0, or use Waive.'); await env.DB.prepare("update monthly_fees set amount = ? where id = ? and status = 'pending'").bind(a, id).run(); return done('payments', `${label} is now ${inr(a)}.`); }
      if (act === 'waive') { await env.DB.prepare("delete from monthly_fees where id = ? and status = 'pending'").bind(id).run(); return done('payments', `Waived: ${label}.`); }
    }
    /* a member's UPI transaction ID: confirm it arrived, or send it back */
    if (path === '/admin/bookings/utr') {
      const id = int(f, 'id'), ok = str(f, 'verdict') === 'ok';
      const b = await env.DB.prepare('select b.*, s.starts_at, s.private, s.title, m.name, m.email from bookings b join slots s on s.id = b.slot_id join members m on m.id = b.member_id where b.id = ?').bind(id).first();
      if (!b || b.pay_check !== 'pending') return done('payments', 'That payment was already checked.');
      if (ok) {
        await env.DB.prepare("update bookings set pay_check = 'ok' where id = ?").bind(id).run();
        return done('payments', `Payment from ${b.name} (${b.utr}) verified.`);
      }
      const st = await ensureStore(env, ctx, { fresh: true });
      if (Date.parse(b.starts_at) <= Date.now()) {
        // the session has happened: keep their place, the fee is owed again
        await env.DB.prepare("update bookings set pay_check = 'rejected', due = amount, payment_id = '', paid_at = null where id = ?").bind(id).run();
      } else {
        // not yet: back to "pay to confirm" (the Meet link is hidden again), held for up to 12 hours
        const hold = Math.min(Date.parse(b.starts_at), Date.now() + 12 * 3600e3);
        await env.DB.prepare("update bookings set status = 'pending', pay_check = 'rejected', payment_id = '', paid_at = null, hold_until = ? where id = ?").bind(hold, id).run();
        await syncGuest(env, id, st.settings, false).catch(() => {});
      }
      if (mailReady(env)) await sendMail(env, { to: b.email, subject: 'We couldn’t find your payment',
        text: [`Namaste ${b.name} 🙏`, '', `We couldn't find a payment with the transaction ID ${b.utr} for "${b.title}".`,
          `Please check the number in your payment app and enter it again here: ${config.siteUrl}/account/booking/${id}`, '', 'With warmth,', 'Medhh Wellness'].join('\n') }).catch(() => {});
      return done('payments', `Marked not received. ${b.name} is asked to check the transaction ID and enter it again.`);
    }
    if (path === '/admin/class-settings') {
      const email = str(f, 'booking_email', 200), meet = link(f, 'meet_default');
      await env.DB.batch([
        env.DB.prepare("insert into settings (key, value) values ('booking_email', ?) on conflict(key) do update set value = excluded.value").bind(email),
        env.DB.prepare("insert into settings (key, value) values ('meet_default', ?) on conflict(key) do update set value = excluded.value").bind(meet),
      ]);
      return done('classes', 'Booking settings saved.');
    }
    if (path === '/admin/members/reset') {
      const id = int(f, 'id');
      const m = await env.DB.prepare('select id, name, email from members where id = ?').bind(id).first();
      if (!m) return done('members', 'Member not found.');
      const url2 = await resetLink(env, m.id);
      if (f.get('email') && mailReady(env)) {
        await sendMail(env, { to: m.email, subject: 'Set a new password for your Medhh account',
          text: `Namaste ${m.name} 🙏\n\nUse this link to set a new password (it works for 24 hours):\n${url2}\n\nMedhh Wellness` });
        return back(`/admin?tab=members&member=${id}`, `Password link emailed to ${m.email}.`);
      }
      return back(`/admin?tab=members&member=${id}&link=${encodeURIComponent(url2)}`, 'Password link made. Send it to them on WhatsApp; it works for 24 hours, once.');
    }
    if (path === '/admin/members/status') {
      const id = int(f, 'id'), to = str(f, 'status') === 'blocked' ? 'blocked' : 'active';
      await env.DB.prepare('update members set status = ? where id = ?').bind(to, id).run();
      return back(`/admin?tab=members&member=${id}`, to === 'blocked' ? 'Account paused: they can no longer sign in.' : 'Account active again.');
    }
    if (path === '/admin/members/note') {
      const id = int(f, 'id');
      await env.DB.prepare('update members set note = ? where id = ?').bind(str(f, 'note', 2000), id).run();
      return back(`/admin?tab=members&member=${id}`, 'Note saved.');
    }

    /* workshops & podcasts */
    if (path === '/admin/workshops') {
      const id = int(f, 'id');
      const row = {
        kind: str(f, 'kind') === 'podcast' ? 'podcast' : 'workshop',
        title: str(f, 'title', 160),
        summary: str(f, 'summary', 1200),
        starts_at: istIso(str(f, 'starts_at')),
        when_note: str(f, 'when_note', 120),
        mode: str(f, 'mode', 120),
        link: link(f, 'link'),
        status: str(f, 'status') === 'coming_soon' ? 'coming_soon' : 'scheduled',
        banner: f.get('banner') ? 1 : 0,
        published: f.get('published') ? 1 : 0,
        topic: str(f, 'topic') === 'tarot' ? 'tarot' : '',
        recording: link(f, 'recording'),
        clips: str(f, 'clips', 4000).split('\n').map(l => l.trim()).filter(l => /https?:\/\//.test(l)).slice(0, 20).join('\n'),
      };
      if (!row.title) return back('/admin?tab=workshops', 'A title is needed.');
      if (row.kind === 'workshop' && row.status === 'scheduled' && !row.starts_at) return back(`/admin?tab=workshops${id ? '&edit=' + id : ''}`, 'Add a date, or mark it "Coming soon".');
      const old = id ? await env.DB.prepare('select image from workshops where id = ?').bind(id).first() : null;
      const image = await putImage(env, f.get('image'), 'w') ?? (f.get('remove_image') ? null : old?.image ?? null);
      if (old?.image && old.image !== image) ctx.waitUntil(dropImage(env, old.image));
      const cols = Object.keys(row).concat('image'), vals = Object.values(row).concat(image);
      if (id) await env.DB.prepare(`update workshops set ${cols.map(c => c + ' = ?').join(', ')} where id = ?`).bind(...vals, id).run();
      else await env.DB.prepare(`insert into workshops (${cols}) values (${cols.map(() => '?')})`).bind(...vals).run();
      return done('workshops', id ? 'Saved.' : `Added "${row.title}".`);
    }
    if (path === '/admin/workshops/delete') {
      const row = await env.DB.prepare('delete from workshops where id = ? returning image, title').bind(int(f, 'id')).first();
      if (row) ctx.waitUntil(dropImage(env, row.image));
      return done('workshops', row ? `Deleted "${row.title}".` : 'Already deleted.');
    }

    /* products */
    if (path === '/admin/products') {
      const id = int(f, 'id');
      const meta = taxFields(f, store().tax);
      const row = {
        name: str(f, 'name', 160),
        category: meta.main || meta.cats?.[0] || '', // blank = filed automatically from the name
        meta: Object.keys(meta).length ? JSON.stringify(meta) : '',
        price: int(f, 'price'),
        metal: METALS[str(f, 'metal')] ? str(f, 'metal') : 'none',
        short: str(f, 'short', 600),
        description: str(f, 'description', 8000),
        in_stock: f.get('in_stock') ? 1 : 0,
        published: f.get('published') ? 1 : 0,
        sort: int(f, 'sort'),
      };
      if (!row.name) return back('/admin?tab=products', 'A product name is needed.');
      // Slug: kept on edit; new ones avoid every existing product URL.
      let slug;
      if (id) slug = (await env.DB.prepare('select slug from products where id = ?').bind(id).first())?.slug;
      if (!slug) {
        const taken = new Set([...store().products.map(p => p.slug), ...(await env.DB.prepare('select slug from products').all()).results.map(r => r.slug)]);
        const base = slugify(row.name); slug = base;
        for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
      }
      const old = id ? await env.DB.prepare('select image from products where id = ?').bind(id).first() : null;
      const image = await putImage(env, f.get('image'), 'p') ?? (f.get('remove_image') ? null : old?.image ?? null);
      if (old?.image && old.image !== image) ctx.waitUntil(dropImage(env, old.image));
      const cols = Object.keys(row).concat('image', 'slug'), vals = Object.values(row).concat(image, slug);
      if (id) await env.DB.prepare(`update products set ${cols.map(c => c + ' = ?').join(', ')} where id = ?`).bind(...vals, id).run();
      else await env.DB.prepare(`insert into products (${cols}) values (${cols.map(() => '?')})`).bind(...vals).run();
      return done('products', id ? 'Saved.' : `Added "${row.name}".`);
    }
    if (path === '/admin/products/delete') {
      const row = await env.DB.prepare('delete from products where id = ? returning image, name').bind(int(f, 'id')).first();
      if (row) ctx.waitUntil(dropImage(env, row.image));
      return done('products', row ? `Deleted "${row.name}".` : 'Already deleted.');
    }

    /* booking links */
    if (path === '/admin/booking') {
      const stmts = [];
      for (const s of SERVICES.filter(s => !s.whatsappOnly)) {
        const href = link(f, `book_${s.key}`), note = str(f, `note_${s.key}`, 120);
        stmts.push(env.DB.prepare('insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value').bind(`book_${s.key}`, href));
        stmts.push(env.DB.prepare('insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value').bind(`note_${s.key}`, note));
      }
      await env.DB.batch(stmts);
      return done('booking', 'Booking links saved.');
    }

    /* original catalogue products: edits stored as JSON over the original */
    if (path === '/admin/products/original') {
      const slug = str(f, 'slug', 200);
      const orig = originals().products.find(p => p.slug === slug);
      if (!orig) return back('/admin?tab=products', 'That product no longer exists.');
      const old = await env.DB.prepare("select data from edits where kind = 'product' and ref = ?").bind(slug).first();
      const prev = old ? JSON.parse(old.data) : {};
      if (f.get('reset')) {
        await env.DB.prepare("delete from edits where kind = 'product' and ref = ?").bind(slug).run();
        if (prev.image) ctx.waitUntil(dropImage(env, prev.image));
        return done('products', `"${orig.name}" is back to its original details.`);
      }
      const image = await putImage(env, f.get('image'), 'p') ?? (f.get('remove_image') ? null : prev.image ?? null);
      if (prev.image && prev.image !== image) ctx.waitUntil(dropImage(env, prev.image));
      const price = int(f, 'price');
      const meta = taxFields(f, store().tax);
      const data = {
        name: str(f, 'name', 160) || orig.name, price, regular: price, short: str(f, 'short', 600), description: str(f, 'description', 8000),
        inStock: !!f.get('in_stock'), hidden: !f.get('published'), ...(Object.keys(meta).length && { meta }), ...(image && { image }),
      };
      await env.DB.prepare("insert into edits (kind, ref, data) values ('product', ?, ?) on conflict(kind, ref) do update set data = excluded.data").bind(slug, JSON.stringify(data)).run();
      return done('products', `Saved "${data.name}".`);
    }

    /* shop setup: categories and crystals (stored as changes over the defaults in taxonomy.js) */
    if (path === '/admin/shop/category' || path === '/admin/shop/crystal') {
      const row = await env.DB.prepare("select value from settings where key = 'taxonomy'").first();
      let o = {}; try { o = JSON.parse(row?.value || '{}') || {}; } catch {}
      o.cats ||= {}; o.crystals ||= {};
      const tax = buildTaxonomy(JSON.stringify(o));
      const save = async msg => {
        await env.DB.prepare("insert into settings (key, value) values ('taxonomy', ?) on conflict(key) do update set value = excluded.value").bind(JSON.stringify(o)).run();
        return done('shop', msg);
      };
      const name = str(f, 'name', 80);
      if (path === '/admin/shop/category') {
        const parentOk = (v, self) => tax.mains.some(m => m.slug === v && m.slug !== self) ? v : '';
        if (f.get('add')) {
          if (!name) return back('/admin?tab=shop', 'A category name is needed.');
          const base = taxSlug(name) || 'category'; let slug = base;
          for (let n = 2; tax.bySlug.has(slug); n++) slug = `${base}-${n}`;
          o.cats[slug] = { custom: true, name, description: str(f, 'description', 400), parent: parentOk(str(f, 'parent', 80)), sort: 900 };
          return save(`Added the category "${name}".`);
        }
        const slug = str(f, 'slug', 80), c = tax.bySlug.get(slug);
        if (!c) return back('/admin?tab=shop', 'That category no longer exists.');
        if (f.get('delete') && c.custom) { delete o.cats[slug]; return save(`Deleted "${c.name}".`); }
        if (f.get('reset')) { delete o.cats[slug]; return save(`"${c.name}" is back to the original.`); }
        if (!name) return back('/admin?tab=shop', 'A category name is needed.');
        // a main category that has sub-categories stays a main category (two levels only)
        const parent = tax.subsOf(slug).length ? '' : parentOk(str(f, 'parent', 80), slug);
        o.cats[slug] = { ...(c.custom && { custom: true }), name, description: str(f, 'description', 400), includes: str(f, 'includes', 600), parent, sort: int(f, 'sort'), hidden: !!f.get('hidden') };
        return save(`Saved "${name}".`);
      }
      const pick = (k, list) => f.getAll(k).map(String).filter(v => list.some(x => x.slug === v));
      const fields = () => ({
        name, words: str(f, 'words', 200).split(',').map(w => w.trim().toLowerCase()).filter(Boolean),
        colour: tax.COLOURS.some(c => c.slug === str(f, 'colour', 20)) ? str(f, 'colour', 20) : 'multi',
        intents: pick('intents', tax.INTENTIONS), purposes: pick('purposes', tax.PURPOSES), zodiac: pick('zodiac', tax.ZODIAC), fine: !!f.get('fine'),
      });
      if (f.get('add')) {
        if (!name) return back('/admin?tab=shop', 'A crystal name is needed.');
        const base = taxSlug(name) || 'crystal'; let slug = base;
        for (let n = 2; tax.crystalsAll.some(x => x.slug === slug); n++) slug = `${base}-${n}`;
        o.crystals[slug] = { custom: true, ...fields() };
        return save(`Added "${name}". Products with “${fields().words[0] || name.toLowerCase()}” in their name are now linked to it.`);
      }
      const slug = str(f, 'slug', 80), x = tax.crystalsAll.find(c => c.slug === slug);
      if (!x) return back('/admin?tab=shop', 'That crystal no longer exists.');
      if (f.get('delete') && x.custom) { delete o.crystals[slug]; return save(`Deleted "${x.name}".`); }
      if (f.get('reset')) { delete o.crystals[slug]; return save(`"${x.name}" is back to the original.`); }
      if (!name) return back('/admin?tab=shop', 'A crystal name is needed.');
      o.crystals[slug] = { ...(x.custom && { custom: true }), ...fields(), hidden: !!f.get('hidden') };
      return save(`Saved "${name}".`);
    }

    /* testimonials */
    if (path === '/admin/testimonials') {
      const id = int(f, 'id');
      const row = { quote: str(f, 'quote', 3000), name: str(f, 'name', 120), role: str(f, 'role', 120), sort: int(f, 'sort'), published: f.get('published') ? 1 : 0 };
      if (!row.quote) return back(`/admin?tab=testimonials${id ? '&edit=' + id : ''}`, 'The testimonial text is needed.');
      const old = id ? await env.DB.prepare('select photo from testimonials where id = ?').bind(id).first() : null;
      const photo = await putImage(env, f.get('photo'), 't') ?? (f.get('remove_photo') ? null : old?.photo ?? null);
      if (old?.photo && old.photo !== photo && !old.photo.startsWith('/')) ctx.waitUntil(dropImage(env, old.photo));
      const cols = Object.keys(row).concat('photo'), vals = Object.values(row).concat(photo);
      if (id) await env.DB.prepare(`update testimonials set ${cols.map(c => c + ' = ?').join(', ')} where id = ?`).bind(...vals, id).run();
      else await env.DB.prepare(`insert into testimonials (${cols}) values (${cols.map(() => '?')})`).bind(...vals).run();
      return done('testimonials', id ? 'Saved.' : 'Testimonial added.');
    }
    if (path === '/admin/testimonials/delete') {
      const row = await env.DB.prepare('delete from testimonials where id = ? returning photo, name').bind(int(f, 'id')).first();
      if (row?.photo && !row.photo.startsWith('/')) ctx.waitUntil(dropImage(env, row.photo));
      return done('testimonials', row ? `Deleted the testimonial${row.name ? ' from ' + row.name : ''}.` : 'Already deleted.');
    }

    /* tarot section */
    if (path === '/admin/tarot') {
      const prev = tarotFrom(store().settings);
      const sessions = [];
      for (let i = 0; i < 8; i++) {
        const name = str(f, `name_${i}`, 120);
        if (name) sessions.push({ name, what: str(f, `what_${i}`, 400), spread: str(f, `spread_${i}`, 40), price: str(f, `price_${i}`, 60) });
      }
      const image = await putImage(env, f.get('cert_image'), 'c') ?? (f.get('remove_cert_image') ? '' : prev.cert?.image || '');
      if (prev.cert?.image && prev.cert.image !== image) ctx.waitUntil(dropImage(env, prev.cert.image));
      const tarot = {
        show: !!f.get('show'), lede: str(f, 'lede', 800) || DEFAULT_TAROT.lede, sessions,
        cert: { title: str(f, 'cert_title', 160), by: str(f, 'cert_by', 160), image },
      };
      await env.DB.prepare("insert into settings (key, value) values ('tarot', ?) on conflict(key) do update set value = excluded.value").bind(JSON.stringify(tarot)).run();
      return done('tarot', 'Tarot section saved.');
    }

    /* The Art of Tarot program */
    if (path === '/admin/tarot-program') {
      if (f.get('reset')) {
        await env.DB.prepare("delete from settings where key = 'tarot_program'").run();
        return done('tarot', 'Program text is back to the original.');
      }
      const modules = [];
      for (let i = 0; i < 12; i++) {
        const t = str(f, `mod_title_${i}`, 160);
        if (t) modules.push([t, lines(str(f, `mod_points_${i}`, 3000)).slice(0, 20)]);
      }
      const program = {
        show: !!f.get('show'),
        name: str(f, 'name', 120) || TAROT_PROGRAM.name,
        tagline: str(f, 'tagline', 200),
        facts: pairs(str(f, 'facts', 400), ' ').slice(0, 4),
        intro: paras(str(f, 'intro', 6000)),
        modules,
        highlights: lines(str(f, 'highlights', 3000)).slice(0, 20),
        details: pairs(str(f, 'details', 4000), ':').slice(0, 20),
        who: lines(str(f, 'who', 3000)).slice(0, 20),
        note: str(f, 'note', 200),
        enquire: str(f, 'enquire', 500) || TAROT_PROGRAM.enquire,
        closing: paras(str(f, 'closing', 4000)),
        motto: str(f, 'motto', 160),
      };
      await env.DB.prepare("insert into settings (key, value) values ('tarot_program', ?) on conflict(key) do update set value = excluded.value").bind(JSON.stringify(program)).run();
      return done('tarot', 'Program saved.');
    }

    /* pages and original journal posts */
    if (path === '/admin/content') {
      const kind = str(f, 'kind') === 'post' ? 'post' : 'page', slug = str(f, 'slug', 200);
      const orig = (kind === 'page' ? originals().pages : originals().posts).find(p => p.slug === slug);
      if (!orig) return back('/admin?tab=content', 'That page no longer exists.');
      if (f.get('reset')) {
        await env.DB.prepare('delete from edits where kind = ? and ref = ?').bind(kind, slug).run();
        return done('content', `"${orig.title}" is back to its original text.`);
      }
      const data = { title: str(f, 'title', 200) || orig.title, content: str(f, 'content', 100_000), hidden: !f.get('published') };
      await env.DB.prepare('insert into edits (kind, ref, data) values (?, ?, ?) on conflict(kind, ref) do update set data = excluded.data').bind(kind, slug, JSON.stringify(data)).run();
      return done('content', `Saved "${data.title}".`);
    }

    /* new journal posts */
    if (path === '/admin/posts') {
      const id = int(f, 'id');
      const row = { title: str(f, 'title', 200), content: str(f, 'content', 100_000), published: f.get('published') ? 1 : 0 };
      const date = /^\d{4}-\d{2}-\d{2}$/.test(str(f, 'date')) ? str(f, 'date') + ' 09:00:00' : null;
      if (!row.title) return back('/admin?tab=content&new=post', 'A title is needed.');
      let slug;
      if (id) slug = (await env.DB.prepare('select slug from posts where id = ?').bind(id).first())?.slug;
      if (!slug) {
        const st = store();
        const taken = new Set([...st.pages.map(p => p.slug), ...st.posts.map(p => p.slug), ...originals().pages.map(p => p.slug),
          'admin', 'media', 'api', 'blogs', 'services', 'workshops', 'podcast', 'shiva', 'tarot', 'rudraksha', 'medhh-shop', 'shop', 'product', 'dosha-quiz', 'testimonials']);
        const base = slugify(row.title); slug = base;
        for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
      }
      const old = id ? await env.DB.prepare('select image from posts where id = ?').bind(id).first() : null;
      const image = await putImage(env, f.get('image'), 'b') ?? (f.get('remove_image') ? null : old?.image ?? null);
      if (old?.image && old.image !== image) ctx.waitUntil(dropImage(env, old.image));
      if (id) await env.DB.prepare(`update posts set title = ?, content = ?, published = ?, image = ?${date ? ', date = ?' : ''} where id = ?`).bind(row.title, row.content, row.published, image, ...(date ? [date] : []), id).run();
      else await env.DB.prepare(`insert into posts (slug, title, content, published, image${date ? ', date' : ''}) values (?, ?, ?, ?, ?${date ? ', ?' : ''})`).bind(slug, row.title, row.content, row.published, image, ...(date ? [date] : [])).run();
      return done('content', id ? 'Post saved.' : `Published "${row.title}".`);
    }
    if (path === '/admin/posts/delete') {
      const row = await env.DB.prepare('delete from posts where id = ? returning image, title').bind(int(f, 'id')).first();
      if (row) ctx.waitUntil(dropImage(env, row.image));
      return done('content', row ? `Deleted "${row.title}".` : 'Already deleted.');
    }

    /* payments and reminders */
    if (path === '/admin/payments') {
      const id = int(f, 'id');
      const row = {
        name: str(f, 'name', 120), phone: str(f, 'phone', 30), email: str(f, 'email', 200).toLowerCase(), item: str(f, 'item', 200),
        amount: int(f, 'amount'), pay_link: link(f, 'pay_link'), note: str(f, 'note', 600), status: str(f, 'status') === 'paid' ? 'paid' : 'pending',
      };
      if (!row.name || !row.item) return back(`/admin?tab=payments${id ? '&edit=' + id : ''}`, 'A name and what it is for are needed.');
      if (!row.phone && !row.email) return back(`/admin?tab=payments${id ? '&edit=' + id : ''}`, 'Add a WhatsApp number or an email so reminders can reach them.');
      if (row.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(row.email)) return back(`/admin?tab=payments${id ? '&edit=' + id : ''}`, 'That email address does not look right.');
      const cols = Object.keys(row), vals = Object.values(row);
      if (id) await env.DB.prepare(`update payments set ${cols.map(c => c + ' = ?').join(', ')} where id = ?`).bind(...vals, id).run();
      else await env.DB.prepare(`insert into payments (${cols}) values (${cols.map(() => '?')})`).bind(...vals).run();
      return done('payments', id ? 'Saved.' : `Added ${row.name}. First reminder in ${REMIND_EVERY_DAYS} days.`);
    }
    if (path === '/admin/payments/status') {
      const paid = str(f, 'status') === 'paid';
      // back to pending restarts the 7-day clock
      const row = await env.DB.prepare(`update payments set status = ?${paid ? '' : ", last_reminded = datetime('now')"} where id = ? returning name`).bind(paid ? 'paid' : 'pending', int(f, 'id')).first();
      return done('payments', row ? (paid ? `Marked ${row.name} as paid. Reminders stopped.` : `${row.name} is pending again.`) : 'Not found.');
    }
    if (path === '/admin/payments/remind') {
      // logs the reminder and opens WhatsApp with the message ready to send
      const row = await env.DB.prepare("update payments set last_reminded = datetime('now'), reminders = reminders + 1 where id = ? returning *").bind(int(f, 'id')).first();
      invalidate();
      if (!row?.phone) return back('/admin?tab=payments', 'No WhatsApp number for this person.');
      return new Response(null, { status: 303, headers: { Location: waTo(row.phone, reminderText(row)) } });
    }
    if (path === '/admin/payments/delete') {
      const row = await env.DB.prepare('delete from payments where id = ? returning name').bind(int(f, 'id')).first();
      return done('payments', row ? `Removed ${row.name}.` : 'Already removed.');
    }

    /* admin password */
    if (path === '/admin/password') {
      if (Date.now() - failsReset > 15 * 60_000) { fails.clear(); failsReset = Date.now(); }
      const ip = req.headers.get('cf-connecting-ip') || 'local';
      if ((fails.get(ip) || 0) >= 10) return back('/admin?tab=settings', 'Too many attempts. Try again in 15 minutes.');
      const cur = str(f, 'current', 200), next = String(f.get('new') ?? ''), again = String(f.get('again') ?? '');
      if (!(await checkPassword(env, cur))) { fails.set(ip, (fails.get(ip) || 0) + 1); return back('/admin?tab=settings', 'The current password is not right.'); }
      if (next.length < 10 || next.length > 200) return back('/admin?tab=settings', 'The new password needs at least 10 characters.');
      if (next !== again) return back('/admin?tab=settings', 'The two new passwords do not match.');
      const salt = crypto.randomUUID();
      const rec = { salt, hash: await pbkdf2(next, salt), under: await hmac(env.ADMIN_PASSWORD, 'secret-fingerprint'), at: new Date().toISOString() };
      await env.DB.prepare("insert into settings (key, value) values ('admin_pw', ?) on conflict(key) do update set value = excluded.value").bind(JSON.stringify(rec)).run();
      invalidate();
      // signed in again with the new key; any other signed-in phone or laptop is signed out
      return back('/admin?tab=settings', 'Password changed. Other devices have been signed out.', await sessionCookie(env, url.protocol === 'https:'));
    }

    /* site settings */
    if (path === '/admin/settings') {
      const keys = [...SITE_FIELDS.map(([k]) => 'site_' + k), 'site_announce', 'site_announce_link'];
      await env.DB.batch(keys.map(k => env.DB.prepare('insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value')
        .bind(k, k.endsWith('announce_link') ? (link(f, k) || (str(f, k, 300).startsWith('/') ? str(f, k, 300) : '')) : str(f, k, 300)))
        .concat(env.DB.prepare("insert into settings (key, value) values ('shop_on', ?) on conflict(key) do update set value = excluded.value").bind(f.get('shop_on') ? '1' : '0')));
      return done('settings', f.get('shop_on') ? 'Site settings saved. The main site now links to the shop.' : 'Site settings saved. The main site shows no shop links; the shop still opens at its own address.');
    }
  } catch (e) {
    console.error('admin error:', e);
    return back(`/admin?tab=${path.split('/')[2] || 'workshops'}`, e.message.startsWith('Photo') ? e.message : 'Could not save. Please try again.');
  }
  return null;
}
