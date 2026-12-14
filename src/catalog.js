import STOCK from './stock-images.js';
// Shop taxonomy. The live WooCommerce categories are inconsistent (e.g. Smoky Quartz under
// "Towers & Points", 14 of 15 bracelets uncategorised), so scraped products get categories derived
// from their names. Products added in /admin carry an explicit category instead.
const has = (p, ...words) => words.some(w => p.name.toLowerCase().includes(w));
const heirloom = p => p.categories.includes('the-heirloom-edit');
const word = (p, re) => re.test(p.name);
const shiva = p => word(p, /\b(rudraksha|shivling|shiva?|karungali|malas?|mukhi|trishul|damru|nandi)\b/i);

// group: premium | everyday | shiva | other. Order here is the order of the shop chips.
export const CATEGORIES = [
  { slug: 'gemstones', name: 'Premium Gemstones', group: 'premium', match: p => heirloom(p) },
  { slug: 'bracelets', name: 'Bracelets', group: 'everyday', match: p => !heirloom(p) && !shiva(p) && (has(p, 'bracelet') || (p.categories.includes('crystals') && p.id < 2000)) },
  { slug: 'rings', name: 'Rings', group: 'everyday', match: p => word(p, /\brings?\b/i) },
  { slug: 'tumbled', name: 'Tumbled Stones', group: 'everyday', match: p => has(p, 'tumble') },
  { slug: 'decor', name: 'Decor & Altar', group: 'everyday', match: p => has(p, 'selenite', 'ammonite', 'tower', 'sphere', 'cluster') && !has(p, 'tumble') },
  { slug: 'bath', name: 'Bath Salts', group: 'everyday', match: p => has(p, 'bath salt') },
  { slug: 'combos', name: 'Combos', group: 'everyday', match: p => word(p, /\b(combo|kit|set of|bundle)\b/i) },
  { slug: 'shiva', name: 'Shiva Collection', group: 'shiva', match: p => shiva(p) },
  { slug: 'sessions', name: 'Sessions', group: 'other', match: p => has(p, 'demo', 'session') },
];

export const GROUPS = [
  { slug: 'premium', name: 'Premium' },
  { slug: 'everyday', name: 'Everyday' },
  { slug: 'shiva', name: 'Shiva' },
];

// Rings in gold or silver are made to order: never priced online, always a WhatsApp enquiry.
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
  const cats = p.category ? [p.category] : CATEGORIES.filter(c => c.match(p)).map(c => c.slug);
  const madeToOrder = p.metal === 'silver' || p.metal === 'gold';
  return {
    ...p,
    name: cleanName(p.name),
    cats,
    catName: CATEGORIES.find(c => c.slug === cats[0])?.name || 'Crystals',
    intents: INTENTIONS.filter(i => has(p, ...i.words)).map(i => i.slug),
    hue: hue ? { a: hue[1], b: hue[2] } : { a: '#d8cdb9', b: '#9c8b72' },
    image: p.images?.[0] || stockImage(p),
    priced: p.price > 0 && !madeToOrder,
    metal: p.metal || 'none',
    madeToOrder,
  };
}

// Photographed products first, then by category.
export const sortFeatured = (a, b) => (b.image ? 1 : 0) - (a.image ? 1 : 0) || (a.cats[0] || 'z').localeCompare(b.cats[0] || 'z');
