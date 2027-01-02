// Medhh Wellness on Cloudflare Workers. URLs match the old WordPress site so links and search rankings carry over.
// Files in public/ are served by Workers static assets before this code runs; everything else lands here.
import { config, configure, applySettings, wa, inr } from './config.js';
import { ensureStore, store } from './store.js';
import { OLD_CATS, OLD_INTENTS } from './catalog.js';
import { buildTaxonomy } from './taxonomy.js';
import { groupWorkshops, pickBanner, fmtDate, fmtTime, mediaUrl, SERVICES, bookingFor, videoOf, clipsOf } from './dynamic.js';
import { handleAdmin, serveMedia } from './admin.js';
import { MUKHI, mukhiProduct } from './shiva.js';
import { markdown, excerpt } from './markdown.js';
import { chatEnabled, cleanHistory, streamChat } from './chat.js';
import { render } from './views.gen.js';
import { sendDueReminders } from './payments.js';
import { handleAccount, razorpayWebhook, sessionBanners, sendSessionReminders } from './members.js';

const HELPERS = { config, wa, inr, markdown, excerpt, fmtDate, fmtTime, mediaUrl, videoOf, clipsOf };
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

/* ---------- shop: categories, Shop by Crystal / Intention / Purpose / Zodiac, collections ---------- */
// /medhh-shop/                       everything, with ?cat= &crystal= &intent= &purpose= &zodiac= &coll= &colour= &material= &price= &size= filters
// /medhh-shop/<facet>/<slug>/        a landing page for one category, crystal, intention, purpose, zodiac sign or collection
const FACETS = { category: 'cat', crystal: 'crystal', intention: 'intent', purpose: 'purpose', zodiac: 'zodiac', collection: 'coll' };
function shopPage(s, seg, url, page) {
  const tax = s.tax, q = url.searchParams;
  const lists = {
    cat: tax.cats.map(c => c.slug), crystal: tax.crystals.map(x => x.slug), intent: tax.INTENTIONS.map(x => x.slug), purpose: tax.PURPOSES.map(x => x.slug),
    zodiac: tax.ZODIAC.map(x => x.slug), coll: tax.COLLECTIONS.map(x => x.slug), colour: tax.COLOURS.map(x => x.slug), price: tax.PRICE_BANDS.map(x => x.slug),
  };
  const fix = (k, v) => {
    v = String(v || '').toLowerCase();
    if (k === 'cat') v = OLD_CATS[v] || v;
    if (k === 'intent') v = OLD_INTENTS[v] || v;
    return lists[k] ? (lists[k].includes(v) ? v : '') : v;
  };
  const initial = {};
  for (const k of [...Object.values(FACETS), 'colour', 'price']) initial[k] = fix(k, q.get(k));
  for (const k of ['material', 'size', 'q']) initial[k] = String(q.get(k) || '').slice(0, 80);
  if (initial.cat === 'shiv-tattva' && seg.length === 1) return redirect('/shiva/');

  let landing = null;
  if (seg.length === 2 && FACETS[seg[1]]) return redirect(`/medhh-shop/?by=${FACETS[seg[1]]}#browse`);
  if (seg.length === 3 && FACETS[seg[1]]) {
    const key = FACETS[seg[1]], slug = fix(key, seg[2]);
    if (!slug) return redirect(`/medhh-shop/?by=${key}#browse`);
    if (slug !== seg[2]) return redirect(`/medhh-shop/${seg[1]}/${slug}/`);
    initial[key] = slug;
    landing = landingFor(tax, key, slug);
  } else if (seg.length > 1) return null;

  const n = s.products.length;
  const m = landing ? meta(`${landing.title} | Medhh Shop`, landing.metaDesc)
    : meta('Medhh Shop: Crystals, Selenite, Crystal Jewellery, Fine Gemstones & Shiv Tattva',
      `${n} natural crystals, selenite, crystal bracelets, fine gemstones, malas, Shiv Tattva pieces and herbal bath salts. Shop by crystal, intention, purpose or zodiac.`);
  return page('shop', { ...m, products: s.products, initial, landing, by: landing?.key || (Object.values(FACETS).includes(q.get('by')) ? q.get('by') : 'cat') });
}
function landingFor(tax, key, slug) {
  const find = (list, s = slug) => list.find(x => x.slug === s);
  if (key === 'cat') {
    const c = tax.bySlug.get(slug), parent = c.parent && tax.bySlug.get(c.parent);
    return { key, slug, kind: 'Category', title: c.name, lede: c.description, includes: c.includes, parent, link: c.link, linkText: c.linkText,
      metaDesc: `${c.name} at Medhh Wellness. ${c.description}`.slice(0, 160) };
  }
  if (key === 'crystal') {
    const x = tax.crystalBySlug.get(slug);
    const names = l => l.map(s => find(l === x.intents ? tax.INTENTIONS : l === x.zodiac ? tax.ZODIAC : tax.PURPOSES, s)?.name).filter(Boolean);
    return { key, slug, kind: 'Shop by crystal', title: x.name, lede: `${x.name} in every form we have it: tumbles, bracelets, towers, raw stones and more.`,
      tags: [['Intentions', names(x.intents)], ['Zodiac', names(x.zodiac)]], metaDesc: `Shop ${x.name} at Medhh Wellness: every form we have it in, chosen with intention.` };
  }
  if (key === 'intent') { const it = find(tax.INTENTIONS); return { key, slug, kind: 'Shop by intention', title: `Crystals for ${it.name.toLowerCase()}`, lede: `Crystals, bracelets and kits traditionally associated with ${it.name.toLowerCase()}.`, metaDesc: `Crystals for ${it.name.toLowerCase()}, chosen with intention at Medhh Wellness.` }; }
  if (key === 'purpose') { const it = find(tax.PURPOSES); return { key, slug, kind: 'Shop with purpose', title: it.name, lede: `Pieces chosen for ${it.name.toLowerCase()}.`, metaDesc: `${it.name}: crystals and gifts chosen with purpose at Medhh Wellness.` }; }
  if (key === 'zodiac') {
    const z = find(tax.ZODIAC);
    const stones = tax.crystals.filter(x => x.zodiac.includes(slug)).map(x => ({ slug: x.slug, name: x.name }));
    return { key, slug, kind: 'Shop by zodiac', title: `Crystals for ${z.name}`, lede: `${z.dates}. Crystals, bracelets, gemstones and kits traditionally associated with ${z.name}.`, stones,
      metaDesc: `Crystals for ${z.name} (${z.dates}): ${stones.slice(0, 6).map(x => x.name).join(', ')} and more at Medhh Wellness.` };
  }
  const c = find(tax.COLLECTIONS);
  return { key, slug, kind: 'Collection', title: c.name, lede: c.slug === 'best-sellers' ? 'The pieces our community comes back for.' : c.slug === 'new-arrivals' ? 'The latest pieces in the Medhh shop.' : '', link: c.link,
    linkText: c.link ? `Visit ${c.name}` : '', metaDesc: `${c.name} at the Medhh Wellness shop.` };
}

async function route(req, env, ctx, url) {
  const path = url.pathname;
  // the moving bar at the top of every page: upcoming sessions (and the announcement from /admin)
  const g = groupWorkshops(store()?.workshops || []);
  const ticker = [...g.upcoming, ...g.comingSoon].slice(0, 8);
  // Express-style matching: case-insensitive, trailing slash optional.
  const p = decodeURIComponent(path).replace(/\/+$/, '').toLowerCase() || '/';
  const seg = p.split('/').filter(Boolean);
  const method = req.method === 'HEAD' ? 'GET' : req.method;

  // Two sites, one Worker: shop.<domain> is the shop, the main domain is everything else.
  // Links that land on the wrong one are sent across (301), keeping the path.
  const onShop = url.hostname.startsWith('shop.');
  const shopPath = p === '/api/catalog.json' || ['medhh-shop', 'product', 'product-category'].includes(seg[0]) || ['/shop', '/shop-with-us', '/shiva', '/rudraksha'].includes(p);
  if (onShop && !(p === '/' || shopPath || seg[0] === 'media' || ['/api/chat', '/robots.txt', '/sitemap.xml', '/healthz'].includes(p))) return redirect(config.siteUrl + path + url.search);
  if (!onShop && shopPath && method === 'GET' && p !== '/api/catalog.json') return redirect(config.shopUrl + path + url.search);
  const base = onShop ? config.shopUrl : config.siteUrl;
  const page = (view, data, status) => html(render(view, {
    ...HELPERS, path, canonical: base + (onShop && p === '/medhh-shop' ? '/' : path.replace(/\/?$/, '/')), ticker, tax: store()?.tax || buildTaxonomy(),
    onShop, mainUrl: onShop ? config.siteUrl : '', shopUrl: onShop ? '' : config.shopUrl, ...data,
  }), status);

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
  if (onShop && p === '/') return shopPage(s, ['medhh-shop'], url, page);
  if (p === '/') {
    const { posts, products, testimonials } = s;
    return page('home', {
      banner: pickBanner(s.workshops), upcoming: groupWorkshops(s.workshops).upcoming,
      banners: await sessionBanners(env, { workshops: s.workshops }).catch(() => []),
      ...meta('Medhh Wellness: Meditation, Pranayama, Vedic Nutrition & Spiritual Mentoring',
        'A sanctuary for holistic wellness. Meditation, pranayama, yoga, Vedic nutrition and spiritual mentoring with Monica Sharma.'),
      posts: posts.slice(0, 3), testimonials, tarot: s.tarot, program: s.program,
      tarotWorkshops: [...g.upcoming, ...g.comingSoon].filter(w => w.topic === 'tarot'),
      featured: products.filter(p => p.image && p.priced && /bracelet/i.test(p.name)).slice(0, 2).concat(products.filter(p => p.image && p.cats.includes('wellness-self-care')).slice(0, 2)),
    });
  }
  // Old WordPress category pages: /product-category/crystals/tumbles-stones/ -> the shop filtered to it.
  if (seg[0] === 'product-category') {
    const slug = seg.slice(1).reverse().map(x => s.tax.bySlug.has(x) ? x : OLD_CATS[x]).find(Boolean);
    return redirect(slug === 'shiv-tattva' ? '/shiva/' : slug ? `/medhh-shop/category/${slug}/` : '/');
  }
  if (seg[0] === 'medhh-shop') return shopPage(s, seg, url, page);
  if (p === '/shop' || p === '/shop-with-us') return redirect('/');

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
      ...meta('Shiv Tattva, the Sacred Shiva Collection: Rudraksha 1–16 Mukhi, Shivlings & Malas | Medhh', 'Rudraksha from one to sixteen mukhi, japa malas, Shivlings and sacred pieces, chosen by hand and energised before dispatch.', '/img/logo.png'),
      products: s.products.filter(p => p.cats.includes('shiv-tattva')), MUKHI, mukhiProduct,
    });
  }
  if (p === '/dosha-quiz') {
    return page('dosha', { ...meta('Dosha Quiz: Discover your Ayurvedic constitution | Medhh', 'A 2-minute Ayurvedic quiz to discover whether Vata, Pitta or Kapha leads your constitution, with food, practice and crystal guidance.'), products: config.shopOn ? s.products : [] });
  }
  if (p === '/blogs') {
    return page('journal', { ...meta('The Sacred Scroll: Medhh Journal', 'Writings on meditation, pranayama, chakras, Kundalini, nutrition and spiritual awakening.'), posts: s.posts });
  }
  if (p === '/robots.txt') return text(`User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
  if (p === '/sitemap.xml' || p === '/wp-sitemap.xml') {
    const t = s.tax, has = (k, v) => s.products.some(p => p[k].includes(v));
    const shopUrls = [...t.cats.filter(c => !c.hidden && has('cats', c.slug)).map(c => `/medhh-shop/category/${c.slug}/`),
      ...t.crystals.filter(x => has('crystals', x.slug)).map(x => `/medhh-shop/crystal/${x.slug}/`),
      ...t.INTENTIONS.map(x => `/medhh-shop/intention/${x.slug}/`), ...t.PURPOSES.map(x => `/medhh-shop/purpose/${x.slug}/`),
      ...t.ZODIAC.map(x => `/medhh-shop/zodiac/${x.slug}/`)];
    const urls = onShop ? ['/', ...shopUrls, '/shiva/', ...s.products.map(p => `/product/${p.slug}/`)]
      : ['/', '/services/', '/workshops/', '/tarot/', '/blogs/', ...s.pages.map(p => `/${p.slug}/`), ...s.posts.map(p => `/${p.slug}/`)];
    return text(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${base}${u}</loc></url>`).join('')}</urlset>`, 'application/xml');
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
  // see "triggers" in wrangler.jsonc: daily, email payment reminders that are due;
  // every 5 minutes, the 1-hour reminder with the Meet link for sessions about to start
  async scheduled(event, env, ctx) {
    configure(env);
    await ensureStore(env, ctx);
    applySettings(store().settings);
    if (event.cron === '30 4 * * *') console.log('payment reminders', await sendDueReminders(env));
    else console.log('session reminders', await sendSessionReminders(env, store().settings));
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
