// Medhh Wellness on Cloudflare Workers. URLs match the old WordPress site so links and search rankings carry over.
// Files in public/ are served by Workers static assets before this code runs; everything else lands here.
import { config, configure, applySettings, wa, inr } from './config.js';
import { ensureStore, store } from './store.js';
import { CATEGORIES, SHOP_CATEGORIES, OLD_CATS, INTENTIONS } from './catalog.js';
import { groupWorkshops, pickBanner, fmtDate, fmtTime, mediaUrl, SERVICES, bookingFor, videoOf, clipsOf } from './dynamic.js';
import { handleAdmin, serveMedia } from './admin.js';
import { MUKHI, mukhiProduct } from './shiva.js';
import { markdown, excerpt } from './markdown.js';
import { chatEnabled, cleanHistory, streamChat } from './chat.js';
import { render } from './views.gen.js';
import { sendDueReminders } from './payments.js';
import { handleAccount, razorpayWebhook } from './members.js';

const HELPERS = { config, wa, inr, markdown, excerpt, CATEGORIES, SHOP_CATEGORIES, INTENTIONS, fmtDate, fmtTime, mediaUrl, videoOf, clipsOf };
const bookings = settings => Object.fromEntries(SERVICES.map(s => [s.key, bookingFor(settings, s.key)]));
const meta = (title, description, image) => ({ title, description, image });

const html = (body, status = 200) => new Response(body, { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
const json = (data, status = 200, headers = {}) => Response.json(data, { status, headers });
const text = (body, type = 'text/plain') => new Response(body, { headers: { 'Content-Type': `${type}; charset=utf-8` } });
const redirect = (to, status = 301) => new Response(null, { status, headers: { Location: to } });

// Ask Medhh chatbot. Simple per-IP limit (per Worker isolate): 20 messages per 10 minutes.
const hits = new Map();
let hitsReset = Date.now();

// Old links that no longer exist.
const REDIRECTS = { 'understanding-yoga': '/hatha-yoga/', 'home-old': '/', home: '/', 'about-us': '/about-medhhyogshala/' };

async function route(req, env, ctx, url) {
  const path = url.pathname;
  // the moving bar at the top of every page: upcoming sessions (and the announcement from /admin)
  const g = groupWorkshops(store()?.workshops || []);
  const ticker = [...g.upcoming, ...g.comingSoon].slice(0, 8);
  const page = (view, data, status) => html(render(view, {
    ...HELPERS, path, canonical: config.siteUrl + path.replace(/\/?$/, '/'), ticker, ...data,
  }), status);
  // Express-style matching: case-insensitive, trailing slash optional.
  const p = decodeURIComponent(path).replace(/\/+$/, '').toLowerCase() || '/';
  const seg = p.split('/').filter(Boolean);
  const method = req.method === 'HEAD' ? 'GET' : req.method;

  if (seg[0] === 'admin') return handleAdmin(req, env, ctx, url, page);
  if (seg[0] === 'account') return (await handleAccount(req, env, ctx, url, page, store()?.settings || {})) ?? notFound();
  if (method === 'POST' && p === '/api/razorpay/webhook') return razorpayWebhook(req, env, store()?.settings || {});
  if (seg[0] === 'media' && method === 'GET') return (await serveMedia(req, env, ctx, decodeURIComponent(path).replace(/^\/media\//, ''))) ?? notFound();

  if (method === 'POST' && p === '/api/chat') {
    if (!chatEnabled(env)) return json({ error: 'offline' }, 503);
    if (Date.now() - hitsReset > 10 * 60_000) { hits.clear(); hitsReset = Date.now(); }
    const ip = req.headers.get('cf-connecting-ip') || 'local';
    const n = (hits.get(ip) || 0) + 1; hits.set(ip, n);
    if (n > 20) return json({ error: 'busy' }, 429);
    if (+(req.headers.get('content-length') || 0) > 64 * 1024) return json({ error: 'bad request' }, 413);
    const body = await req.json().catch(() => null);
    const messages = cleanHistory(body?.messages);
    if (!messages) return json({ error: 'bad request' }, 400);
    return streamChat(messages, env, ctx, req.signal);
  }
  if (method !== 'GET') return null;

  const s = store();
  if (p === '/') {
    const { posts, products, testimonials } = s;
    return page('home', {
      banner: pickBanner(s.workshops), upcoming: groupWorkshops(s.workshops).upcoming,
      ...meta('Medhh Wellness: Meditation, Pranayama, Vedic Nutrition & Spiritual Mentoring',
        'A sanctuary for holistic wellness. Meditation, pranayama, yoga, Vedic nutrition and spiritual mentoring with Monica Sharma.'),
      posts: posts.slice(0, 3), testimonials, tarot: s.tarot, program: s.program,
      tarotWorkshops: [...g.upcoming, ...g.comingSoon].filter(w => w.topic === 'tarot'),
      featured: products.filter(p => p.image && p.priced && /bracelet/i.test(p.name)).slice(0, 2).concat(products.filter(p => p.image && p.cats.includes('bath-salts')).slice(0, 2)),
    });
  }
  // Old WordPress category pages: /product-category/crystals/tumbles-stones/ -> the shop filtered to it.
  if (seg[0] === 'product-category') {
    const slug = seg.slice(1).reverse().find(x => SHOP_CATEGORIES.some(c => c.slug === x));
    return redirect(slug ? `/medhh-shop/?cat=${slug}#catalog` : '/medhh-shop/');
  }
  if (p === '/medhh-shop') {
    const asked = String(url.searchParams.get('cat') || 'all').toLowerCase();
    if (asked === 'shiva' || asked === 'sacred') return redirect('/shiva/');
    const cat = SHOP_CATEGORIES.some(c => c.slug === asked) ? asked : OLD_CATS[asked] || 'all';
    return page('shop', {
      ...meta('Medhh Shop: Natural Crystals, Bracelets, Selenite & Bath Salts',
        `${s.products.length} natural crystals, gemstone bracelets, selenite, Rudraksha and herbal bath salts, chosen with intention.`),
      products: s.products,
      initial: { cat, intent: url.searchParams.get('intent') || '' },
    });
  }
  if (p === '/shop' || p === '/shop-with-us') return redirect('/medhh-shop/');

  if (seg[0] === 'product' && seg.length === 2) {
    const prod = s.bySlug.product.get(decodeURIComponent(path).replace(/\/+$/, '').split('/').pop());
    if (prod) {
      const related = s.products.filter(x => x.id !== prod.id && x.cats.some(c => prod.cats.includes(c))).slice(0, 4);
      return page('product', { ...meta(`${prod.name} | Medhh Shop`, excerpt(prod.short || prod.description, 155), prod.image), p: prod, related });
    }
  }

  // small catalogue for the cart drawer and quick view
  if (p === '/api/catalog.json') {
    return json(Object.fromEntries(s.products.map(p => [p.id, { n: p.name, p: p.price, i: p.image, s: p.slug, a: p.hue.a, b: p.hue.b, c: p.catName, d: excerpt(p.short || p.description, 260), q: p.priced }])),
      200, { 'Cache-Control': 'public, max-age=300' });
  }
  if (p === '/services') {
    const g = groupWorkshops(s.workshops);
    return page('services', {
      ...meta('Services & Booking: Meditation, Nutrition & Spiritual Counselling | Medhh', 'Book a nutritionist consultation, spiritual counselling or general counselling with Medhh in a minute, or join meditation classes on WhatsApp.'),
      services: SERVICES, booking: bookings(s.settings), next: g.upcoming[0] || g.comingSoon[0] || g.podcasts[0] || null,
    });
  }
  if (p === '/workshops' || p === '/podcast') {
    return page('workshops', {
      ...meta('Workshops & Podcast | Medhh Wellness', 'Upcoming live workshops, signature sadhana programmes and the Medhh podcast on meditation, pranayama and the inner life.'),
      ...groupWorkshops(s.workshops),
    });
  }
  if (p === '/tarot') {
    return page('tarot', {
      ...meta('Tarot Card Readings & Workshops with Monica | Medhh Wellness', 'One-to-one tarot card readings with Monica Sharma, and The Art of Tarot: an 8-week live Tarot Reading Certification Program with 16 sessions covering all 78 cards.'),
      tarot: s.tarot, program: s.program, tarotWorkshops: [...g.upcoming, ...g.comingSoon].filter(w => w.topic === 'tarot'),
      recorded: g.past.filter(w => w.topic === 'tarot' && (w.recording || w.clips)),
    });
  }
  if (p === '/shiva' || p === '/rudraksha') {
    if (p === '/rudraksha') return redirect('/shiva/#mukhi');
    return page('shiva', {
      ...meta('Shiva Collection: Rudraksha 1–16 Mukhi, Malas & Shivling | Medhh', 'Rudraksha from one to sixteen mukhi, japa malas, Shivlings and sacred pieces, chosen by hand and energised before dispatch.', '/img/logo.png'),
      products: s.products.filter(p => p.cats.includes('shiva')), MUKHI, mukhiProduct,
    });
  }
  if (p === '/dosha-quiz') {
    return page('dosha', { ...meta('Dosha Quiz: Discover your Ayurvedic constitution | Medhh', 'A 2-minute Ayurvedic quiz to discover whether Vata, Pitta or Kapha leads your constitution, with food, practice and crystal guidance.'), products: s.products });
  }
  if (p === '/blogs') {
    return page('journal', { ...meta('The Sacred Scroll: Medhh Journal', 'Writings on meditation, pranayama, chakras, Kundalini, nutrition and spiritual awakening.'), posts: s.posts });
  }
  if (p === '/robots.txt') return text(`User-agent: *\nAllow: /\nSitemap: ${config.siteUrl}/sitemap.xml\n`);
  if (p === '/sitemap.xml' || p === '/wp-sitemap.xml') {
    const urls = ['/', '/services/', '/workshops/', '/medhh-shop/', '/shiva/', '/tarot/', '/blogs/', ...s.pages.map(p => `/${p.slug}/`), ...s.posts.map(p => `/${p.slug}/`), ...s.products.map(p => `/product/${p.slug}/`)];
    return text(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${config.siteUrl}${u}</loc></url>`).join('')}</urlset>`, 'application/xml');
  }
  if (p === '/healthz') return json({ ok: true, source: s.source });

  // posts and pages share the root namespace, as on WordPress
  if (seg.length === 1) {
    const slug = decodeURIComponent(path).replace(/^\/+|\/+$/g, '');
    const post = s.bySlug.post.get(slug);
    if (post) return page('post', { ...meta(post.title + ' | Medhh Journal', excerpt(post.content, 155), post.image), post, more: s.posts.filter(p => p !== post).slice(0, 3) });
    if (slug === 'testimonials') return page('testimonials', { ...meta('Testimonials: What sādhakas say | Medhh Wellness', 'Real words from students of Monica at Medhh Wellness: meditation, breathwork, Vedic nutrition and spiritual mentoring.'), testimonials: s.testimonials });
    const pg = s.bySlug.page.get(slug);
    if (pg?.slug === 'monicas-spiritual-journey') return page('monica', { ...meta('Meet Monica: Holistic Wellness Mentor & Spiritual Guide | Medhh', excerpt(pg.content, 155), '/img/monica-portrait.webp'), page: pg, testimonials: s.testimonials });
    if (pg?.slug === 'about-medhhyogshala') return page('about', { ...meta('About Medhh: Our Philosophy & Vision | Medhh Wellness', excerpt(pg.content, 155), '/img/about-twist.webp'), page: pg });
    if (pg) return page('page', { ...meta(pg.title + ' | Medhh Wellness', excerpt(pg.content, 155), pg.image), page: pg, booking: bookings(s.settings) });
  }

  const to = REDIRECTS[p.replace(/^\//, '')];
  if (to) return redirect(to);
  return notFound();

  function notFound() { return page('404', meta('Page not found | Medhh Wellness', ''), 404); }
}

export default {
  // daily (see "triggers" in wrangler.jsonc): email payment reminders that are due
  async scheduled(event, env, ctx) {
    configure(env);
    await ensureStore(env, ctx);
    applySettings(store().settings);
    console.log('payment reminders', await sendDueReminders(env));
  },
  async fetch(req, env, ctx) {
    try {
      configure(env);
      applySettings((await ensureStore(env, ctx)).settings);
      const url = new URL(req.url);
      const res = await route(req, env, ctx, url) ?? new Response('Method not allowed', { status: 405 });
      return req.method === 'HEAD' ? new Response(null, res) : res;
    } catch (err) {
      console.error(err);
      return new Response('Something went wrong. Please try again.', { status: 500 });
    }
  },
};
