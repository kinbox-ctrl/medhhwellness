import STOCK from './stock-images.js';
import site from '../import/site.json';
// Shop categories are exactly the WordPress (WooCommerce) ones: same names, slugs and nesting,
// and each imported product keeps the categories it had there. Products added in /admin carry
// one explicit category. "Shiva Collection" is not a shop category: it only feeds /shiva/.
const has = (p, ...words) => words.some(w => p.name.toLowerCase().includes(w));
const word = (p, re) => re.test(p.name);
export const isShiva = p => p.category === 'shiva' || word(p, /\b(rudraksha|shivling|shiva?|karungali|malas?|mukhi|trishul|damru|nandi)\b/i);

// Shop chip order: each parent followed by its sub-categories.
const ORDER = ['crystals', 'tumbles-stones', 'tower-points', 'selenite', 'crystal-jewellery', 'bracelets-crystal-jewellery', 'the-heirloom-edit', 'meditation-essential', 'bath-salts'];
const rank = c => (ORDER.indexOf(c.slug) + 1) || 99;
export const CATEGORIES = [
  ...[...site.productCategories].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .map(c => ({ slug: c.slug, name: c.name, parent: c.parent || null, description: c.description || '', image: c.image || null })),
  { slug: 'shiva', name: 'Shiva Collection', parent: null, hidden: true, description: 'Shown on the Shiva collection page only.' },
];
export const SHOP_CATEGORIES = CATEGORIES.filter(c => !c.hidden);
const catBySlug = new Map(CATEGORIES.map(c => [c.slug, c]));
// A category plus its parent, as WordPress lists a product under both.
const withParent = slug => { const c = catBySlug.get(slug); return c ? [slug, ...(c.parent ? [c.parent] : [])] : []; };

// Old shop filter names (before the WordPress categories) -> nearest WordPress category.
export const OLD_CATS = { gemstones: 'the-heirloom-edit', bracelets: 'bracelets-crystal-jewellery', rings: 'crystal-jewellery', tumbled: 'tumbles-stones', decor: 'selenite', altar: 'selenite', bath: 'bath-salts', sessions: 'meditation-essential', combos: 'all' };

// Rings and jewellery in gold or silver are made to order: never priced online, always a WhatsApp enquiry.
export const METALS = { none: 'Without metal', silver: 'Silver', gold: 'Gold' };

export const INTENTIONS = [
  { slug: 'calm', name: 'Calm & Sleep', words: ['amethyst', 'lavender', 'howlite', 'moonstone', 'selenite', 'chamomile', 'larimar', 'aquamarine', 'fluorite', 'epsom', 'angel aura'] },
  { slug: 'love', name: 'Love & Self-love', words: ['rose', 'rhodonite', 'kunzite', 'ruby', 'garnet', 'pink tiger'] },
  { slug: 'abundance', name: 'Abundance & Success', words: ['citrine', 'pyrite', 'tiger', 'aventurine', 'jade', 'sunstone', 'topaz', 'carnelian'] },
  { slug: 'protection', name: 'Protection & Grounding', words: ['tourmaline', 'obsidian', 'hematite', 'smoky', 'jasper', 'unakite', 'tree agate', 'ammonite', 'evil eye', 'rudraksha'] },
  { slug: 'spirit', name: 'Spiritual Growth', words: ['clear quartz', 'amethyst', 'labradorite', 'lapis', 'sodalite', 'kyanite', 'opal', 'calcite', 'rudraksha', 'chakra', 'selenite'] },
];

// Stone colours, used to draw a gem when a product has no photo (39 of 60 on the live store).
const HUES = [
  ['amethyst', '#8e6bb8', '#5b3f86'], ['citrine', '#f2c14e', '#c9851f'], ['rose', '#f2b8c6', '#d98aa0'], ['clear quartz', '#f4f6f8', '#cfd8de'],
  ['tourmaline', '#3a3a3f', '#0e0e12'], ['obsidian', '#2a2a30', '#050507'], ['tiger', '#c8913a', '#6e4417'], ['moonstone', '#eef0f4', '#c9cfe0'],
  ['selenite', '#fbfaf6', '#dcd8cc'], ['pyrite', '#d9c27a', '#8a7432'], ['jade', '#6fa77a', '#2f6b45'], ['aventurine', '#7bc08a', '#3b8150'],
  ['lapis', '#3654a8', '#1a2a66'], ['sodalite', '#4a64b0', '#22306b'], ['aquamarine', '#a9dbe4', '#69aebf'], ['carnelian', '#e98a4a', '#b14d1f'],
  ['red jasper', '#b8503b', '#7a2a1d'], ['garnet', '#8e1f2c', '#4e0d16'], ['ruby', '#c4324a', '#7a1426'], ['hematite', '#6d6f76', '#2c2d33'],
  ['howlite', '#f1efea', '#bdb8ad'], ['labradorite', '#5f7480', '#26343d'], ['kunzite', '#e9c3dc', '#b58fbf'], ['sunstone', '#f0a36b', '#c4632f'],
  ['smoky', '#9a8576', '#4d3f36'], ['kyanite', '#6f95c9', '#33598f'], ['angel aura', '#e8f1ff', '#c6b6ef'], ['calcite', '#f0cf8a', '#c99a45'],
  ['larimar', '#9fd3e6', '#4f9bbd'], ['rhodonite', '#e5909a', '#8f4450'], ['unakite', '#86a27a', '#c9776b'], ['opal', '#f7f7fb', '#d7dde8'],
  ['ammonite', '#b99a76', '#6b5038'], ['rudraksha', '#8a5a3b', '#4a2c1a'], ['chakra', '#e67e22', '#8e44ad'],
];

const cleanName = n => n
  .replace(/Tiger EyeBracelet/, 'Tiger Eye Bracelet')
  .replace(/\s*\((\d+g)\)/, ' ($1)');

/* illustrative stand-in pictures until real product photos are uploaded in /admin */
const stockImage = p => /rudraksha\s+mala/i.test(p.name) ? (/108/.test(p.name) ? '/img/mala-108.webp' : '/img/mala-strands.webp') : (STOCK[p.name] || null);

export function enrich(p) {
  const hue = HUES.find(h => has(p, h[0]));
  // Admin-set category; one saved under an old shop name maps to its WordPress category.
  const own = p.category && (catBySlug.has(p.category) ? p.category : OLD_CATS[p.category]);
  const wp = own ? withParent(own) : (p.categories || []).filter(c => catBySlug.has(c));
  const cats = [...new Set([...wp, ...(isShiva(p) ? ['shiva'] : [])])];
  // The most specific shop category names the product (Tumbled Stones rather than Crystals).
  const main = cats.map(c => catBySlug.get(c)).filter(c => c && !c.hidden).sort((a, b) => (b.parent ? 1 : 0) - (a.parent ? 1 : 0))[0]
    || (cats.includes('shiva') ? catBySlug.get('shiva') : null);
  const madeToOrder = p.metal === 'silver' || p.metal === 'gold';
  return {
    ...p,
    name: cleanName(p.name),
    cats,
    catSlug: main?.slug || 'all',
    catName: main?.name || 'Medhh shop',
    intents: INTENTIONS.filter(i => has(p, ...i.words)).map(i => i.slug),
    hue: hue ? { a: hue[1], b: hue[2] } : { a: '#d8cdb9', b: '#9c8b72' },
    image: p.images?.[0] || stockImage(p),
    priced: p.price > 0 && !madeToOrder,
    metal: p.metal || 'none',
    madeToOrder,
  };
}

// Photographed products first, then by category.
export const sortFeatured = (a, b) => (b.image ? 1 : 0) - (a.image ? 1 : 0) || rank({ slug: a.catSlug }) - rank({ slug: b.catSlug });
