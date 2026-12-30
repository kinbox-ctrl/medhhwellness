import STOCK from './stock-images.js';
import { buildTaxonomy, classify } from './taxonomy.js';
export { OLD_CATS, OLD_INTENTS } from './taxonomy.js';
// Shop structure (categories, crystals, intentions, purposes, zodiac, collections) lives in taxonomy.js;
// /admin can change it, so products are enriched against the current taxonomy.
const has = (p, ...words) => words.some(w => p.name.toLowerCase().includes(w));

// Rings and jewellery in gold or silver are made to order: never priced online, always a WhatsApp enquiry.
export const METALS = { none: 'Without metal', silver: 'Silver', gold: 'Gold' };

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

export function enrich(p, tax = buildTaxonomy()) {
  const name = cleanName(p.name);
  const t = classify({ ...p, name }, tax);
  const hue = HUES.find(h => has(p, h[0]));
  const main = t.main && tax.bySlug.get(t.main);
  const madeToOrder = p.metal === 'silver' || p.metal === 'gold';
  return {
    ...p,
    name,
    cats: t.cats,
    catSlug: main?.slug || 'all',
    catName: main?.name || 'Medhh shop',
    catParent: main?.parent ? tax.bySlug.get(main.parent) : null,
    crystals: t.crystals, intents: t.intents, purposes: t.purposes, zodiac: t.zodiac, colls: t.colls,
    colours: t.colours, material: t.material, size: t.size, band: t.band,
    hue: hue ? { a: hue[1], b: hue[2] } : { a: '#d8cdb9', b: '#9c8b72' },
    image: p.images?.[0] || stockImage(p),
    priced: p.price > 0 && !madeToOrder,
    metal: p.metal || 'none',
    madeToOrder,
  };
}

// Photographed products first, then in category order.
export const sortFeatured = tax => (a, b) => (b.image ? 1 : 0) - (a.image ? 1 : 0) || tax.rank(a.catSlug) - tax.rank(b.catSlug);
