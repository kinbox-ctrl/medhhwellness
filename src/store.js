// Content store: Postgres when DATABASE_URL is set, otherwise the scraped import/site.json.
// Everything is held in memory (25 pages, 10 posts, 60 products) and refreshed on an interval.
import { readFile } from 'node:fs/promises';
import { db, loadFromPg } from '../pg/client.js';
import { enrich, sortFeatured } from './catalog.js';

const JSON_PATH = new URL('../import/site.json', import.meta.url);
// WordPress/WooCommerce system pages and leftovers we don't render.
const HIDDEN = new Set(['home', 'home-old', 'cart', 'checkout', 'my-account', 'shop-with-us', 'medhh-shop', 'blogs']);

let state = null;

// Strip WordPress page-builder leftovers: the programme sidebar menu, "Enroll Now" stubs,
// and a first heading that just repeats the page title.
const clean = ({ title, content = '', ...rest }) => ({
  ...rest, title,
  content: content
    .replace(/^\[?#+ Our Courses & Classes[\s\S]*?\[Enroll Now\]\([^)]*\)\s*/m, '')
    .replace(new RegExp(`^#+ ${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\n+`), '')
    .trim(),
});

async function load() {
  const raw = db() ? await loadFromPg() : JSON.parse(await readFile(JSON_PATH, 'utf8'));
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
  state = {
    testimonials,
    source: db() ? 'postgres' : 'json',
    pages, posts, products,
    bySlug: {
      page: new Map(pages.map(p => [p.slug, p])),
      post: new Map(posts.map(p => [p.slug, p])),
      product: new Map(products.map(p => [p.slug, p])),
    },
  };
  return state;
}

export async function init({ refreshMs = 5 * 60_000 } = {}) {
  await load();
  if (db()) setInterval(() => load().catch(e => console.error('store refresh failed:', e.message)), refreshMs).unref();
  return state;
}

export const store = () => state;
