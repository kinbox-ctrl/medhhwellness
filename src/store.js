// Content store: Postgres (via Hyperdrive or DATABASE_URL) when configured, otherwise the scraped
// import/site.json bundled into the Worker. Everything is held in memory (25 pages, 10 posts,
// 60 products) per Worker isolate; with Postgres it is refreshed in the background every few minutes.
import { first, more } from './new-testimonials.js';
import site from '../import/site.json';
import { dbUrl, loadFromPg } from '../pg/client.js';
import { enrich, sortFeatured } from './catalog.js';
import { loadDynamic, toProduct } from './dynamic.js';

const REFRESH_MS = 5 * 60_000;
// WordPress/WooCommerce system pages and leftovers we don't render.
const HIDDEN = new Set(['home', 'home-old', 'cart', 'checkout', 'my-account', 'shop-with-us', 'medhh-shop', 'blogs']);

let state = null, loadedAt = 0, loading = null;
let dyn = { workshops: [], products: [], settings: {}, version: 0 }, merged = null, mergedFor = null;

// Strip WordPress page-builder leftovers: the programme sidebar menu, "Enroll Now" stubs,
// and a first heading that just repeats the page title.
const clean = ({ title, content = '', ...rest }) => ({
  ...rest, title,
  content: content
    .replace(/^\[?#+ Our Courses & Classes[\s\S]*?\[Enroll Now\]\([^)]*\)\s*/m, '')
    .replace(new RegExp(`^#+ ${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\n+`), '')
    .trim(),
});

function build(raw, source) {
  const products = raw.products.map(enrich).sort(sortFeatured);
  const posts = raw.posts.map(clean).sort((a, b) => b.date.localeCompare(a.date));
  const pages = raw.pages.filter(p => !HIDDEN.has(p.slug)).map(clean);
  // Testimonials page is "quote paragraph, then name paragraph" pairs: turn it into data.
  const tp = raw.pages.find(p => p.slug === 'testimonials');
  const paras = (tp?.content || '').split(/\n{2,}/).map(s => s.trim()).filter(s => s && !s.startsWith('#'));
  const testimonials = [];
  for (let i = 0; i + 1 < paras.length; i += 2) {
    const quote = paras[i].replace(/^[“"]+|[”"]+$/g, '').trim(), [name, ...role] = paras[i + 1].split(/\s+(?=CEO$)/);
    testimonials.push({ quote: /[.!?…😊]$/u.test(quote) ? quote : quote + '.', name, role: role.join(' ') || 'साधक', initials: name.replace(/^Dr\.?\s*/, '').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() });
  }
  return {
    testimonials: [...first, ...testimonials, ...more], source, pages, posts, products,
    bySlug: {
      page: new Map(pages.map(p => [p.slug, p])),
      post: new Map(posts.map(p => [p.slug, p])),
      product: new Map(products.map(p => [p.slug, p])),
    },
  };
}

async function load(env) {
  if (dbUrl(env)) {
    try {
      state = build(await loadFromPg(env), 'postgres');
    } catch (e) {
      console.error('postgres load failed, using bundled site.json:', e.message);
      state ??= build(site, 'json');
    }
  } else {
    state = build(site, 'json');
  }
  loadedAt = Date.now();
  return state;
}

// Call at the start of every request. First request in an isolate waits for the load;
// afterwards a stale Postgres copy is served while a refresh runs in the background.
// Admin content (D1) is cached separately for a minute (see dynamic.js).
export async function ensureStore(env, ctx, { fresh = false } = {}) {
  const reload = () => (loading = load(env).finally(() => { loading = null; }));
  let first = null;
  if (!state) first = loading ?? reload();
  else if (dbUrl(env) && Date.now() - loadedAt > REFRESH_MS && !loading) ctx?.waitUntil(reload());
  [, dyn] = await Promise.all([first, loadDynamic(env, { fresh })]);
  return store();
}

// The bundled/Postgres catalogue plus products, workshops and settings from /admin.
export function store() {
  if (!state) return null;
  if (merged && mergedFor?.state === state && mergedFor.dyn === dyn) return merged;
  const extra = dyn.products.filter(p => p.published).map(toProduct).map(enrich);
  const products = extra.length ? [...extra, ...state.products].sort(sortFeatured) : state.products;
  merged = {
    ...state,
    products,
    workshops: dyn.workshops,
    settings: dyn.settings,
    bySlug: { ...state.bySlug, product: extra.length ? new Map(products.map(p => [p.slug, p])) : state.bySlug.product },
  };
  mergedFor = { state, dyn };
  return merged;
}
