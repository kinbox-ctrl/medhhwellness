// Content store: Postgres (via Hyperdrive or DATABASE_URL) when configured, otherwise the scraped
// import/site.json bundled into the Worker. Everything is held in memory (25 pages, 10 posts,
// 60 products) per Worker isolate; with Postgres it is refreshed in the background every few minutes.
import { first, more } from './new-testimonials.js';
import site from '../import/site.json';
import { dbUrl, loadFromPg } from '../pg/client.js';
import { enrich, sortFeatured } from './catalog.js';
import { buildTaxonomy } from './taxonomy.js';
import { loadDynamic, toProduct, mediaUrl } from './dynamic.js';
import { tarotFrom, programFrom } from './tarot.js';

const REFRESH_MS = 5 * 60_000;
// WordPress/WooCommerce system pages and leftovers we don't render.
const HIDDEN = new Set(['home', 'home-old', 'cart', 'checkout', 'my-account', 'shop-with-us', 'medhh-shop', 'blogs']);

let state = null, loadedAt = 0, loading = null;
let dyn = { workshops: [], products: [], settings: {}, testimonials: [], edits: [], posts: [], version: 0 }, merged = null, mergedFor = null;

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
  const tax0 = buildTaxonomy();
  const rawProducts = raw.products;
  const products = rawProducts.map(p => enrich(p, tax0)).sort(sortFeatured(tax0));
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
    testimonials: [...first, ...testimonials, ...more], source, pages, posts, products, rawProducts,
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

const initials = name => (name || '').replace(/^Dr\.?\s*/, '').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();

// The bundled/Postgres catalogue plus everything changed in /admin: added and edited products,
// workshops, settings, testimonials, page and journal edits, new journal posts.
export function store() {
  if (!state) return null;
  if (merged && mergedFor?.state === state && mergedFor.dyn === dyn) return merged;
  const edit = kind => new Map(dyn.edits.filter(e => e.kind === kind).map(e => [e.ref, e.data]));
  const pe = edit('product'), ge = edit('page'), oe = edit('post');

  // products: original ones with their admin edits (hidden ones dropped), plus added ones
  // categories and tags follow the current shop structure (taxonomy edits in /admin)
  const tax = buildTaxonomy(dyn.settings.taxonomy || '');
  const base = state.rawProducts.flatMap(p => {
    const e = pe.get(p.slug);
    if (!e) return [enrich(p, tax)];
    if (e.hidden) return [];
    return [enrich({ ...p, ...e, images: e.image ? [mediaUrl(e.image)] : p.images, ...(e.category ? { category: e.category } : {}) }, tax)];
  });
  const extra = dyn.products.filter(p => p.published).map(toProduct).map(p => enrich(p, tax));
  const products = [...extra, ...base].sort(sortFeatured(tax));

  // pages and posts: edits applied, hidden ones dropped; new posts from /admin added
  const apply = (list, edits) => list.flatMap(x => { const e = edits.get(x.slug); return !e ? [x] : e.hidden ? [] : [{ ...x, ...e }]; });
  const pages = apply(state.pages, ge);
  const newPosts = dyn.posts.filter(p => p.published).map(p => ({
    id: 2_000_000 + p.id, slug: p.slug, title: p.title, content: p.content, date: p.date.replace(' ', 'T'), modified: p.date.replace(' ', 'T'),
    image: p.image ? mediaUrl(p.image) : undefined, admin: true,
  }));
  const posts = [...newPosts, ...apply(state.posts, oe)].sort((a, b) => b.date.localeCompare(a.date));

  // testimonials: once /admin has taken them over, D1 is the list
  const testimonials = dyn.settings.testimonials_seeded
    ? dyn.testimonials.filter(t => t.published).map(t => ({ quote: t.quote, name: t.name, role: t.role, photo: t.photo ? mediaUrl(t.photo) : '', initials: initials(t.name) }))
    : state.testimonials;

  merged = {
    ...state,
    products, pages, posts, testimonials, tax,
    workshops: dyn.workshops,
    settings: dyn.settings,
    tarot: tarotFrom(dyn.settings),
    program: programFrom(dyn.settings),
    bySlug: {
      page: new Map(pages.map(p => [p.slug, p])),
      post: new Map(posts.map(p => [p.slug, p])),
      product: new Map(products.map(p => [p.slug, p])),
    },
  };
  mergedFor = { state, dyn };
  return merged;
}

// The original catalogue, pages and posts before any admin edits (for the admin lists).
export const originals = () => state;
