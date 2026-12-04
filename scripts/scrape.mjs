// Scrapes medhhwellness.com via its WordPress + WooCommerce APIs into compact JSON.
// Usage: npm run scrape   (writes import/site.json + import/raw/*, then optimize.mjs → public/uploads)
import { mkdir, writeFile, access } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = 'https://medhhwellness.com';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'import');
const IMG = join(OUT, 'raw');
const UA = { 'User-Agent': 'Mozilla/5.0 (site-backup)' };

const get = async (url, tries = 3) => {
  for (let i = 1; ; i++) {
    try { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error(r.status); return r; }
    catch (e) { if (i >= tries) throw new Error(`${url}: ${e.message}`); await new Promise(r => setTimeout(r, 500 * i)); }
  }
};

// fetch every page of a paginated WP endpoint
const all = async path => {
  const sep = path.includes('?') ? '&' : '?', first = await get(`${BASE}/wp-json/${path}${sep}per_page=100&page=1`);
  const n = +first.headers.get('x-wp-totalpages') || 1, rest = [];
  for (let p = 2; p <= n; p++) rest.push(get(`${BASE}/wp-json/${path}${sep}per_page=100&page=${p}`).then(r => r.json()));
  return [...await first.json(), ...(await Promise.all(rest)).flat()];
};

// run async tasks with limited concurrency
const pool = async (items, n, fn) => {
  let i = 0; const out = [];
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
};

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', raquo: '»', laquo: '«' };
const decode = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m);

// HTML -> lightweight Markdown (headings, lists, paragraphs, links); drops builder noise
const md = html => decode((html || '')
  .replace(/<(script|style|svg|noscript|iframe)[\s\S]*?<\/\1>/gi, '')
  .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, l, t) => `\n\n${'#'.repeat(+l)} ${t.replace(/<[^>]+>/g, '').trim()}\n\n`)
  .replace(/<li[^>]*>/gi, '\n- ')
  .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, h, t) => { t = t.replace(/<[^>]+>/g, '').trim(); return t ? `[${t}](${h})` : ''; })
  .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, '**$2**')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(p|div|section|ul|ol|blockquote|figure|tr)>/gi, '\n\n')
  .replace(/<[^>]+>/g, ''))
  .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();

const imgs = html => [...(html || '').matchAll(/(?:src|data-src)="(https:\/\/medhhwellness\.com\/wp-content\/uploads\/[^"]+)"/g)]
  .map(m => m[1].replace(/-\d+x\d+(?=\.\w+$)/, '')); // full-size, not thumbnails

const media = new Map(); // url -> local path
const track = url => { if (!url) return null; const f = url.split('/uploads/')[1]?.replace(/\//g, '-'); if (f) media.set(url, f); return f ? `img/${f}` : url; };

console.time('scrape');
await mkdir(IMG, { recursive: true });

const [pagesRaw, postsRaw, cats, tags, productsRaw, prodCats] = await Promise.all([
  all('wp/v2/pages'), all('wp/v2/posts?_embed=wp:featuredmedia'), all('wp/v2/categories'), all('wp/v2/tags'),
  all('wc/store/v1/products'), all('wc/store/v1/products/categories'),
]);

const page = p => ({
  id: p.id, slug: p.slug, url: p.link, title: decode(p.title.rendered), date: p.date, modified: p.modified,
  parent: p.parent || undefined,
  excerpt: md(p.excerpt?.rendered) || undefined,
  image: track(p._embedded?.['wp:featuredmedia']?.[0]?.source_url) || undefined,
  images: [...new Set(imgs(p.content.rendered))].map(track),
  content: md(p.content.rendered),
});

const money = (v, p) => v ? +v / 10 ** p.currency_minor_unit : null;
const product = p => ({
  id: p.id, slug: p.slug, url: p.permalink, name: decode(p.name), sku: p.sku || undefined,
  price: money(p.prices.price, p.prices), regular: money(p.prices.regular_price, p.prices),
  sale: p.on_sale ? money(p.prices.sale_price, p.prices) : undefined, currency: p.prices.currency_code,
  inStock: p.is_in_stock, type: p.type,
  categories: p.categories.map(c => c.slug), tags: p.tags.map(t => t.slug),
  images: p.images.map(i => track(i.src)),
  short: md(p.short_description) || undefined, description: md(p.description),
});

const site = {
  source: BASE, scrapedAt: new Date().toISOString(),
  contact: { email: 'support@medhhwellness.com', phone: '+91 9108606669',
    social: { facebook: 'https://www.facebook.com/people/Medhhyogshala/100089789442744/', instagram: 'https://www.instagram.com/medhhwellness/', youtube: 'https://www.youtube.com/@medhhyogshala' } },
  pages: pagesRaw.map(page),
  posts: postsRaw.map(p => ({ ...page(p), categories: p.categories.map(id => cats.find(c => c.id === id)?.slug), tags: p.tags.map(id => tags.find(t => t.id === id)?.slug) })),
  productCategories: prodCats.map(c => ({ id: c.id, slug: c.slug, name: decode(c.name), parent: c.parent || undefined, count: c.count })),
  products: productsRaw.map(product),
};

// download every referenced image once, skip files already on disk
let got = 0, failed = [];
await pool([...media], 8, async ([url, file]) => {
  const dest = join(IMG, file);
  try { await access(dest); return; } catch {}
  try { await writeFile(dest, Buffer.from(await (await get(url)).arrayBuffer())); got++; }
  catch (e) { failed.push(url); }
});

await writeFile(join(OUT, 'site.json'), JSON.stringify(site));

console.log(`pages ${site.pages.length} · posts ${site.posts.length} · products ${site.products.length} · categories ${site.productCategories.length} · images ${media.size} (${got} new${failed.length ? `, ${failed.length} failed` : ''})`);
if (failed.length) console.log('failed:', failed.join('\n'));
console.timeEnd('scrape');
