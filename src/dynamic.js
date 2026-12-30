// Content Monica edits in /admin: workshops & podcasts, extra shop products, booking links.
// Stored in Cloudflare D1 (binding DB), photos included. Without a DB binding
// everything here is simply empty and the site runs on the bundled catalogue.

const TTL_MS = 60_000; // other isolates pick up admin edits within a minute
let cache = null, cachedAt = 0, schemaReady = false;

const SCHEMA = [
  `create table if not exists workshops (
    id integer primary key autoincrement,
    kind text not null default 'workshop',       -- workshop | podcast
    title text not null,
    summary text not null default '',
    starts_at text,                              -- ISO 8601 with +05:30, null when not fixed yet
    when_note text not null default '',          -- e.g. "5 evenings · 7–8 pm IST"
    mode text not null default '',               -- e.g. "Live on Zoom", "In person · Bengaluru"
    link text not null default '',               -- register / listen URL
    image text,                                  -- media key
    status text not null default 'scheduled',    -- scheduled | coming_soon
    banner integer not null default 0,           -- show on the homepage banner
    published integer not null default 1,
    created_at text not null default (datetime('now'))
  )`,
  `create table if not exists products (
    id integer primary key autoincrement,
    slug text not null unique,
    name text not null,
    category text not null,
    price integer not null default 0,
    metal text not null default 'none',          -- rings: none | silver | gold (silver/gold = WhatsApp enquiry)
    short text not null default '',
    description text not null default '',
    image text,                                  -- media key
    in_stock integer not null default 1,
    published integer not null default 1,
    sort integer not null default 0,
    created_at text not null default (datetime('now'))
  )`,
  `create table if not exists settings (key text primary key, value text not null)`,
  `create table if not exists testimonials (
    id integer primary key autoincrement,
    quote text not null,
    name text not null default '',
    role text not null default '',
    photo text,                                  -- media key, or a /img/… path for the original ones
    sort integer not null default 0,
    published integer not null default 1
  )`,
  // edits to the original catalogue, pages and journal posts: kind = product | page | post, ref = slug, data = JSON
  `create table if not exists edits (kind text not null, ref text not null, data text not null, primary key (kind, ref))`,
  `create table if not exists payments (
    id integer primary key autoincrement,
    name text not null,
    phone text not null default '',
    email text not null default '',
    item text not null,                          -- what it is for: a workshop, session, order
    amount integer not null default 0,
    pay_link text not null default '',           -- UPI / Razorpay / payment page, sent in the reminder
    note text not null default '',
    status text not null default 'pending',      -- pending | paid
    reminders integer not null default 0,
    last_reminded text,
    created_at text not null default (datetime('now'))
  )`,
  `create table if not exists posts (
    id integer primary key autoincrement,
    slug text not null unique,
    title text not null,
    content text not null default '',
    image text,                                  -- media key
    date text not null default (datetime('now')),
    published integer not null default 1
  )`,
  `create table if not exists media (key text primary key, type text not null, data blob not null, created_at text not null default (datetime('now')))`,
];

export async function ensureSchema(env) {
  if (schemaReady || !env.DB) return;
  await env.DB.batch(SCHEMA.map(s => env.DB.prepare(s)));
  // columns added after launch: ignore "duplicate column" on databases that already have them
  for (const col of ["recording text not null default ''", "clips text not null default ''", "topic text not null default ''"])
    await env.DB.prepare(`alter table workshops add column ${col}`).run().catch(() => {});
  // product categories, crystals and tags set by hand (JSON; see taxonomy.js)
  await env.DB.prepare("alter table products add column meta text not null default ''").run().catch(() => {});
  schemaReady = true;
}

const EMPTY = { workshops: [], products: [], settings: {}, testimonials: [], edits: [], posts: [], version: 0 };

export async function loadDynamic(env, { fresh = false } = {}) {
  if (!env.DB) return EMPTY;
  if (!fresh && cache && Date.now() - cachedAt < TTL_MS) return cache;
  try {
    await ensureSchema(env);
    const [w, p, s, t, e, b] = await env.DB.batch([
      env.DB.prepare('select * from workshops order by coalesce(starts_at, created_at) asc'),
      env.DB.prepare('select * from products order by sort asc, id desc'),
      env.DB.prepare('select key, value from settings'),
      env.DB.prepare('select * from testimonials order by sort asc, id asc'),
      env.DB.prepare('select * from edits'),
      env.DB.prepare('select * from posts order by date desc'),
    ]);
    cache = {
      workshops: w.results, products: p.results, settings: Object.fromEntries(s.results.map(r => [r.key, r.value])),
      testimonials: t.results, edits: e.results.map(r => ({ ...r, data: JSON.parse(r.data) })), posts: b.results, version: Date.now(),
    };
  } catch (e) {
    console.error('D1 load failed:', e.message);
    cache ??= EMPTY;
  }
  cachedAt = Date.now();
  return cache;
}

export const invalidate = () => { cachedAt = 0; };

/* ---------- workshops ---------- */

const now = () => Date.now();
const DAY = 86_400_000;

// Scheduled items stay "upcoming" until a day after they start.
export function groupWorkshops(rows) {
  const live = rows.filter(r => r.published);
  const upcoming = live.filter(r => r.kind === 'workshop' && r.status === 'scheduled' && r.starts_at && Date.parse(r.starts_at) > now() - DAY);
  const comingSoon = live.filter(r => r.kind === 'workshop' && (r.status === 'coming_soon' || !r.starts_at));
  const past = live.filter(r => r.kind === 'workshop' && r.status === 'scheduled' && r.starts_at && Date.parse(r.starts_at) <= now() - DAY).reverse();
  const podcasts = live.filter(r => r.kind === 'podcast').sort((a, b) => (b.starts_at || b.created_at).localeCompare(a.starts_at || a.created_at));
  return { upcoming, comingSoon, past, podcasts };
}

// Homepage banner: the soonest flagged upcoming workshop, else a flagged "coming soon", else the newest flagged podcast.
export function pickBanner(rows) {
  const g = groupWorkshops(rows);
  return g.upcoming.find(r => r.banner) || g.comingSoon.find(r => r.banner) || g.podcasts.find(r => r.banner) || null;
}

export const fmtDate = (iso, opts = { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) =>
  iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', ...opts }) : '';
export const fmtTime = iso =>
  iso ? new Date(iso).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }) + ' IST' : '';

/* ---------- products ---------- */

const ID_OFFSET = 1_000_000; // keeps admin product ids clear of the WooCommerce ones

// Shape an admin product like a scraped WooCommerce one so catalog.enrich() handles both.
export const toProduct = r => ({
  id: ID_OFFSET + r.id, slug: r.slug, name: r.name, sku: `M-${r.id}`,
  price: r.price, regular: r.price, currency: 'INR', inStock: !!r.in_stock, type: 'simple',
  categories: [], tags: [], images: r.image ? [mediaUrl(r.image)] : [],
  short: r.short, description: r.description,
  category: r.category, metal: r.metal, admin: true, created: r.created_at,
  meta: (() => { try { return JSON.parse(r.meta || '{}'); } catch { return {}; } })(),
});

export const mediaUrl = key => !key ? '' : key.startsWith('/') ? key : `/media/${key}`;

/* ---------- booking links ---------- */

// The services that take bookings. A service with a Cal.com (or any) link opens it; otherwise WhatsApp.
export const SERVICES = [
  { key: 'meditation', name: 'Meditation classes', deva: 'ध्यान', blurb: 'Group and one-to-one meditation & pranayama. Tell us your level and timings and we will place you in the right batch.', whatsappOnly: true },
  { key: 'nutrition', name: 'Nutritionist consultation', deva: 'आहार', blurb: 'A one-to-one Vedic nutrition consult: your Prakriti, digestion and daily routine, turned into a meal plan you can keep.', page: '/nutrition-counselling/' },
  { key: 'spiritual', name: 'Spiritual counselling', deva: 'मार्गदर्शन', blurb: 'Private guidance with Monica for seekers who feel stuck, drifting or ready for deeper change.', page: '/spiritual-mentoring/' },
  { key: 'general', name: 'General counselling', deva: 'संवाद', blurb: 'Open to everyone. A calm, confidential conversation about stress, relationships, work or whatever is on your mind.' },
];

export function bookingFor(settings, key) {
  return { link: settings[`book_${key}`] || '', note: settings[`note_${key}`] || '' };
}

/* ---------- recordings of completed sessions ---------- */

// YouTube links play inline; anything else (Drive, Instagram, Zoom cloud) opens in a new tab.
export function videoOf(url) {
  const m = /(?:youtube\.com\/(?:watch\?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})/.exec(url || '');
  return m ? { url, yt: m[1], embed: `https://www.youtube-nocookie.com/embed/${m[1]}`, thumb: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` } : { url };
}
// clips are stored one per line: "https://…" or "Title | https://…"
export const clipsOf = text => String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const [a, b] = l.includes('|') ? l.split('|').map(x => x.trim()) : ['', l];
  return /^https?:\/\//.test(b) ? { title: a, ...videoOf(b) } : null;
}).filter(Boolean);
