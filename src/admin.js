// /admin: one password (the ADMIN_PASSWORD secret), a signed session cookie, and plain HTML forms
// for workshops & podcasts, shop products and booking links. Everything, photos included, goes to D1.
import { CATEGORIES, METALS } from './catalog.js';
import { ensureSchema, invalidate, SERVICES, mediaUrl } from './dynamic.js';
import { ensureStore, store } from './store.js';

const COOKIE = 'medhh_admin';
const SESSION_DAYS = 7;
const MAX_IMAGE = 1_900_000; // D1 values max out at 2 MB; admin.js shrinks phone photos well below this
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/avif': 'avif' };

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

async function isAuthed(req, env) {
  const v = cookieOf(req, COOKIE);
  if (!v || !env.ADMIN_PASSWORD) return false;
  const [exp, sig] = v.split('.');
  if (!(+exp > Date.now())) return false;
  return same(sig, await hmac(env.ADMIN_PASSWORD, exp));
}

const sessionCookie = async (env, secure) => {
  const exp = String(Date.now() + SESSION_DAYS * 86_400_000);
  return `${COOKIE}=${exp}.${await hmac(env.ADMIN_PASSWORD, exp)}; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`;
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
    if (!(await same(str(f, 'password', 200), env.ADMIN_PASSWORD))) {
      fails.set(ip, (fails.get(ip) || 0) + 1);
      return back('/admin', 'Wrong password.');
    }
    fails.delete(ip);
    return back('/admin', null, await sessionCookie(env, url.protocol === 'https:'));
  }

  if (!(await isAuthed(req, env))) {
    if (req.method !== 'GET') return back('/admin', 'Please sign in again.');
    return view({ login: true, msg: url.searchParams.get('msg') || '' });
  }

  if (path === '/admin/logout' && req.method === 'POST') {
    return back('/admin', 'Signed out.', `${COOKIE}=; Path=/admin; HttpOnly; SameSite=Strict; Max-Age=0`);
  }

  await ensureSchema(env);

  if (req.method === 'GET' && path === '/admin') {
    const s = await ensureStore(env, ctx, { fresh: true });
    const tab = ['workshops', 'products', 'booking'].includes(url.searchParams.get('tab')) ? url.searchParams.get('tab') : 'workshops';
    const editId = +url.searchParams.get('edit') || 0;
    const { results: products } = await env.DB.prepare('select * from products order by sort asc, id desc').all();
    return view({
      tab, msg: url.searchParams.get('msg') || '',
      items: s.workshops, adminProducts: products, settings: s.settings,
      edit: editId ? (tab === 'products' ? products : s.workshops).find(r => r.id === editId) || null : null,
      categoryList: CATEGORIES.filter(c => c.group !== 'other'), metals: METALS, services: SERVICES.filter(s => !s.whatsappOnly),
      mediaUrl, staticCount: s.products.length - products.filter(p => p.published).length,
    });
  }

  if (req.method !== 'POST') return null;
  const f = await req.formData();
  const done = (tab, msg) => { invalidate(); return back(`/admin?tab=${tab}`, msg); };

  try {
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
      const category = CATEGORIES.some(c => c.slug === str(f, 'category')) ? str(f, 'category') : 'bracelets';
      const row = {
        name: str(f, 'name', 160),
        category,
        price: int(f, 'price'),
        metal: category === 'rings' && METALS[str(f, 'metal')] ? str(f, 'metal') : 'none',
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
  } catch (e) {
    console.error('admin error:', e);
    return back(`/admin?tab=${path.split('/')[2] || 'workshops'}`, e.message.startsWith('Photo') ? e.message : 'Could not save. Please try again.');
  }
  return null;
}
