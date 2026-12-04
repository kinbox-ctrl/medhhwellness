// Medhh Wellness: Express + EJS. URLs match the old WordPress site so links and search rankings carry over.
import express from 'express';
import compression from 'compression';
import { fileURLToPath } from 'node:url';
import { config, wa, inr } from './src/config.js';
import { init, store } from './src/store.js';
import { CATEGORIES, INTENTIONS } from './src/catalog.js';
import { markdown, excerpt } from './src/markdown.js';
import { chatEnabled, cleanHistory, streamChat } from './src/chat.js';

const app = express();
const dir = p => fileURLToPath(new URL(p, import.meta.url));

app.set('view engine', 'ejs');
app.set('views', dir('./views'));
app.disable('x-powered-by');
app.use(compression());
app.use(express.static(dir('./public'), { maxAge: process.env.NODE_ENV === 'production' ? '7d' : 0, index: false }));

// helpers available in every view
app.locals = Object.assign(app.locals, { config, wa, inr, markdown, excerpt, CATEGORIES, INTENTIONS });
app.use((req, res, next) => {
  res.locals.path = req.path;
  res.locals.canonical = config.siteUrl + req.path.replace(/\/?$/, '/');
  next();
});

const meta = (title, description, image) => ({ title, description, image });

app.get('/', (req, res) => {
  const { posts, products, testimonials } = store();
  res.render('home', {
    ...meta('Medhh Wellness: Meditation, Pranayama, Vedic Nutrition & Spiritual Mentoring',
      'A sanctuary for holistic wellness. Meditation, pranayama, yoga, Vedic nutrition and spiritual mentoring with Monica Sharma.'),
    posts: posts.slice(0, 3), testimonials,
    featured: products.filter(p => p.image && p.priced && p.cats.includes('bracelets')).slice(0, 2).concat(products.filter(p => p.image && p.cats.includes('bath')).slice(0, 2)),
  });
});

app.get('/medhh-shop', (req, res) => {
  const { products } = store();
  res.render('shop', {
    ...meta('Medhh Shop: Natural Crystals, Bracelets, Selenite & Bath Salts',
      `${products.length} natural crystals, gemstone bracelets, selenite, Rudraksha and herbal bath salts, chosen with intention.`),
    products,
    initial: { cat: req.query.cat || 'all', intent: req.query.intent || '' },
  });
});
app.get(['/shop', '/shop-with-us'], (req, res) => res.redirect(301, '/medhh-shop/'));

app.get('/product/:slug', (req, res, next) => {
  const { bySlug, products } = store();
  const p = bySlug.product.get(req.params.slug);
  if (!p) return next();
  const related = products.filter(x => x.id !== p.id && x.cats.some(c => p.cats.includes(c))).slice(0, 4);
  res.render('product', { ...meta(`${p.name} | Medhh Shop`, excerpt(p.short || p.description, 155), p.image), p, related });
});

// small catalogue for the cart drawer and quick view
app.get('/api/catalog.json', (req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.json(Object.fromEntries(store().products.map(p => [p.id, { n: p.name, p: p.price, i: p.image, s: p.slug, a: p.hue.a, b: p.hue.b, c: p.catName, d: excerpt(p.short || p.description, 260), q: p.priced }])));
});

// Ask Medhh chatbot. Simple per-IP limit: 20 messages per 10 minutes.
const hits = new Map();
setInterval(() => hits.clear(), 10 * 60_000).unref();
app.post('/api/chat', express.json({ limit: '64kb' }), async (req, res) => {
  if (!chatEnabled()) return res.status(503).json({ error: 'offline' });
  const n = (hits.get(req.ip) || 0) + 1; hits.set(req.ip, n);
  if (n > 20) return res.status(429).json({ error: 'busy' });
  const messages = cleanHistory(req.body?.messages);
  if (!messages) return res.status(400).json({ error: 'bad request' });
  await streamChat(messages, res);
});

app.get('/dosha-quiz', (req, res) => {
  const { products } = store();
  res.render('dosha', { ...meta('Dosha Quiz: Discover your Ayurvedic constitution | Medhh', 'A 2-minute Ayurvedic quiz to discover whether Vata, Pitta or Kapha leads your constitution, with food, practice and crystal guidance.'), products });
});

app.get('/blogs', (req, res) => {
  res.render('journal', { ...meta('The Sacred Scroll: Medhh Journal', 'Writings on meditation, pranayama, chakras, Kundalini, nutrition and spiritual awakening.'), posts: store().posts });
});

// posts and pages share the root namespace, as on WordPress
app.get('/:slug', (req, res, next) => {
  const { bySlug, posts } = store();
  const post = bySlug.post.get(req.params.slug);
  if (post) return res.render('post', { ...meta(post.title + ' | Medhh Journal', excerpt(post.content, 155), post.image), post, more: posts.filter(p => p !== post).slice(0, 3) });
  if (req.params.slug === 'testimonials') return res.render('testimonials', { ...meta('Testimonials: What sādhakas say | Medhh Wellness', 'Real words from students of Monica at Medhh Wellness: meditation, breathwork, Vedic nutrition and spiritual mentoring.'), testimonials: store().testimonials });
  const page = bySlug.page.get(req.params.slug);
  if (page?.slug === 'monicas-spiritual-journey') return res.render('monica', { ...meta('Meet Monica: Holistic Wellness Mentor & Spiritual Guide | Medhh', excerpt(page.content, 155), '/img/monica-portrait.webp'), page, testimonials: store().testimonials });
  if (page?.slug === 'about-medhhyogshala') return res.render('about', { ...meta('About Medhh: Our Philosophy & Vision | Medhh Wellness', excerpt(page.content, 155), '/img/about-twist.webp'), page });
  if (page) return res.render('page', { ...meta(page.title + ' | Medhh Wellness', excerpt(page.content, 155), page.image), page });
  next();
});

app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nAllow: /\nSitemap: ${config.siteUrl}/sitemap.xml\n`));
app.get(['/sitemap.xml', '/wp-sitemap.xml'], (req, res) => {
  const { pages, posts, products } = store();
  const urls = ['/', '/medhh-shop/', '/blogs/', ...pages.map(p => `/${p.slug}/`), ...posts.map(p => `/${p.slug}/`), ...products.map(p => `/product/${p.slug}/`)];
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${config.siteUrl}${u}</loc></url>`).join('')}</urlset>`);
});
app.get('/healthz', (req, res) => res.json({ ok: true, source: store().source }));

// old links that no longer exist
const REDIRECTS = { 'understanding-yoga': '/hatha-yoga/', 'home-old': '/', home: '/', 'about-us': '/about-medhhyogshala/' };
app.use((req, res) => {
  const to = REDIRECTS[req.path.replace(/^\/|\/$/g, '')];
  if (to) return res.redirect(301, to);
  res.status(404).render('404', meta('Page not found | Medhh Wellness', ''));
});
app.use((err, req, res, next) => { console.error(err); res.status(500).send('Something went wrong. Please try again.'); });

await init();
app.listen(config.port, () => console.log(`Medhh on http://localhost:${config.port} (data: ${store().source})`));
