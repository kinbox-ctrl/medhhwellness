// Shop taxonomy. The live WooCommerce categories are inconsistent (e.g. Smoky Quartz under
// "Towers & Points", 14 of 15 bracelets uncategorised), so we derive clean ones from product names.
const has = (p, ...words) => words.some(w => p.name.toLowerCase().includes(w));

export const CATEGORIES = [
  { slug: 'bracelets', name: 'Bracelets', match: p => has(p, 'bracelet') || (p.categories.includes('crystals') && p.id < 2000) },
  { slug: 'tumbled', name: 'Tumbled Stones', match: p => has(p, 'tumble') },
  { slug: 'altar', name: 'Selenite & Altar', match: p => has(p, 'selenite', 'ammonite') && !has(p, 'tumble') },
  { slug: 'bath', name: 'Bath Salts', match: p => has(p, 'bath salt') },
  { slug: 'sacred', name: 'Shiv Tattva', match: p => has(p, 'rudraksha', 'shivling', 'karungali', 'mala') },
  { slug: 'sessions', name: 'Sessions', match: p => has(p, 'demo', 'session') },
];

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

export function enrich(p) {
  const hue = HUES.find(h => has(p, h[0]));
  const cats = CATEGORIES.filter(c => c.match(p)).map(c => c.slug);
  return {
    ...p,
    name: cleanName(p.name),
    cats,
    catName: CATEGORIES.find(c => c.slug === cats[0])?.name || 'Crystals',
    intents: INTENTIONS.filter(i => has(p, ...i.words)).map(i => i.slug),
    hue: hue ? { a: hue[1], b: hue[2] } : { a: '#d8cdb9', b: '#9c8b72' },
    image: p.images?.[0] || null,
    priced: p.price > 0,
  };
}

// Photographed products first, then by category.
export const sortFeatured = (a, b) => (b.image ? 1 : 0) - (a.image ? 1 : 0) || (a.cats[0] || 'z').localeCompare(b.cats[0] || 'z');
