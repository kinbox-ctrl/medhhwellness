// /admin: one password, a signed session cookie, and plain HTML forms.
// The first password is the ADMIN_PASSWORD secret. It can be changed in /admin → Site settings: the new one is
// stored hashed (PBKDF2) in D1 and replaces the secret. Forgotten it? Set a new ADMIN_PASSWORD secret in
// Cloudflare: a stored password only counts while the secret it was changed under is unchanged.
// for workshops & podcasts, shop products and booking links. Everything, photos included, goes to D1.
import { CATEGORIES, METALS } from './catalog.js';
import { ensureSchema, invalidate, SERVICES, mediaUrl, groupWorkshops } from './dynamic.js';
import { ensureStore, store, originals } from './store.js';
import { SITE_FIELDS, inr } from './config.js';
import { DEFAULT_TAROT, tarotFrom, TAROT_PROGRAM, programFrom, lines, paras, pairs } from './tarot.js';
import { isDue, nextReminder, reminderText, waTo, REMIND_EVERY_DAYS } from './payments.js';

const COOKIE = 'medhh_admin';
const SESSION_DAYS = 7;
const MAX_IMAGE = 1_900_000; // D1 values max out at 2 MB; admin.js shrinks phone photos well below this
const TABS = ['overview', 'workshops', 'products', 'testimonials', 'tarot', 'content', 'payments', 'booking', 'settings'];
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
    const q = url.searchParams;
    const tab = TABS.includes(q.get('tab')) ? q.get('tab') : 'overview';
    const editId = +q.get('edit') || 0;
    const all = sql => env.DB.prepare(sql).all().then(r => r.results);
    const [products, edits, payments] = await Promise.all([
      all('select * from products order by sort asc, id desc'),
      all('select * from edits'),
      all('select * from payments order by status desc, created_at desc'),
    ]);
    const editMap = kind => Object.fromEntries(edits.filter(e => e.kind === kind).map(e => [e.ref, JSON.parse(e.data)]));
    const o = originals();
    const data = {
      tab, msg: q.get('msg') || '', settings: Object.fromEntries(Object.entries(s.settings).filter(([k]) => k !== 'admin_pw')), mediaUrl, inr,
      categoryList: CATEGORIES.filter(c => c.group !== 'other'), metals: METALS, services: SERVICES.filter(s => !s.whatsappOnly),
      items: s.workshops, adminProducts: products, edit: null,
      payments: payments.map(r => ({ ...r, due: isDue(r), next: nextReminder(r) })), remindEvery: REMIND_EVERY_DAYS,
    };
    if (tab === 'overview') {
      const g = groupWorkshops(s.workshops);
      data.stats = {
        upcoming: g.upcoming.length + g.comingSoon.length, past: g.past.length, recorded: g.past.filter(w => w.recording || w.clips).length,
        products: s.products.length, hiddenProducts: Object.values(editMap('product')).filter(e => e.hidden).length,
        testimonials: s.testimonials.length, posts: s.posts.length, pages: s.pages.length,
        pending: payments.filter(r => r.status === 'pending').length, due: data.payments.filter(r => r.due).length,
        owed: payments.filter(r => r.status === 'pending').reduce((n, r) => n + r.amount, 0),
      };
    }
    if (tab === 'workshops') data.edit = editId ? s.workshops.find(r => r.id === editId) || null : null;
    if (tab === 'products') {
      data.edit = editId ? products.find(r => r.id === editId) || null : null;
      data.originals = o.products; data.productEdits = editMap('product');
      const slug = q.get('orig');
      data.orig = slug ? o.products.find(p => p.slug === slug) || null : null;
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
    if (tab === 'settings') { data.siteFields = SITE_FIELDS; data.pwChanged = (await storedPassword(env))?.at || ''; }
    return view(data);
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
      const category = CATEGORIES.some(c => c.slug === str(f, 'category')) ? str(f, 'category') : '';
      const data = {
        name: str(f, 'name', 160) || orig.name, price, regular: price, short: str(f, 'short', 600), description: str(f, 'description', 8000),
        inStock: !!f.get('in_stock'), hidden: !f.get('published'), ...(category && { category }), ...(image && { image }),
      };
      await env.DB.prepare("insert into edits (kind, ref, data) values ('product', ?, ?) on conflict(kind, ref) do update set data = excluded.data").bind(slug, JSON.stringify(data)).run();
      return done('products', `Saved "${data.name}".`);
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
        .bind(k, k.endsWith('announce_link') ? (link(f, k) || (str(f, k, 300).startsWith('/') ? str(f, k, 300) : '')) : str(f, k, 300))));
      return done('settings', 'Site settings saved.');
    }
  } catch (e) {
    console.error('admin error:', e);
    return back(`/admin?tab=${path.split('/')[2] || 'workshops'}`, e.message.startsWith('Photo') ? e.message : 'Could not save. Please try again.');
  }
  return null;
}
