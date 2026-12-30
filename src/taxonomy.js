// The Medhh shop structure (Master Shop Catalogue & Category Structure):
//  - a two-level category tree (13 main categories and their sub-categories),
//  - discovery facets built from the same products: Shop by Crystal, Intention, Purpose, Zodiac, Collections,
//  - filters: colour, material, price and size.
// A product is listed once and can sit in several categories and collections. Everything here is a default:
// /admin can rename, add, hide and reorder categories and crystals (settings key "taxonomy"), and set a
// product's categories, crystals and tags by hand (product "meta").

/* ---------- discovery lists ---------- */

export const INTENTIONS = [
  ['relaxation', 'Relaxation'], ['self-love', 'Self-Love'], ['abundance', 'Abundance'], ['sleep-rest', 'Sleep & Rest'],
  ['spiritual-growth', 'Spiritual Growth'], ['protection', 'Protection'], ['confidence', 'Confidence'], ['emotional-balance', 'Emotional Balance'],
  ['focus', 'Focus'], ['grounding', 'Grounding'], ['harmony', 'Harmony'], ['new-beginnings', 'New Beginnings'],
].map(([slug, name]) => ({ slug, name }));

export const PURPOSES = [
  ['success', 'Success & Achievement'], ['studies', 'Studies & Education'], ['career', 'Business & Career'], ['love', 'Love & Relationships'],
  ['health', 'Health & Wellbeing'], ['home', 'Home & Family'], ['new-beginnings', 'New Beginnings'], ['gifts', 'Gifts With Meaning'],
].map(([slug, name]) => ({ slug, name }));

export const ZODIAC = [
  ['aries', 'Aries', '21 Mar – 19 Apr'], ['taurus', 'Taurus', '20 Apr – 20 May'], ['gemini', 'Gemini', '21 May – 20 Jun'],
  ['cancer', 'Cancer', '21 Jun – 22 Jul'], ['leo', 'Leo', '23 Jul – 22 Aug'], ['virgo', 'Virgo', '23 Aug – 22 Sep'],
  ['libra', 'Libra', '23 Sep – 22 Oct'], ['scorpio', 'Scorpio', '23 Oct – 21 Nov'], ['sagittarius', 'Sagittarius', '22 Nov – 21 Dec'],
  ['capricorn', 'Capricorn', '22 Dec – 19 Jan'], ['aquarius', 'Aquarius', '20 Jan – 18 Feb'], ['pisces', 'Pisces', '19 Feb – 20 Mar'],
].map(([slug, name, dates]) => ({ slug, name, dates }));

// Collections: most follow a rule; any product can also be added by hand in /admin.
export const COLLECTIONS = [
  { slug: 'fine-gemstone-collection', name: 'The Fine Gemstone Collection', rule: { cat: 'fine-gemstones' } },
  { slug: 'shiv-tattva', name: 'Shiv Tattva', rule: { cat: 'shiv-tattva' }, link: '/shiva/' },
  { slug: 'crystal-decor', name: 'Crystal Décor', rule: { cat: 'crystal-decor' } },
  { slug: 'curated-tumble-kits', name: 'Curated Tumble Kits', rule: { cat: 'curated-tumble-kits' } },
  { slug: 'protection', name: 'Protection Collection', rule: { intent: ['protection'] } },
  { slug: 'love-harmony', name: 'Love & Harmony Collection', rule: { intent: ['self-love', 'harmony'] } },
  { slug: 'abundance', name: 'Abundance Collection', rule: { intent: ['abundance'] } },
  { slug: 'premium-crystals', name: 'Premium Crystal Collection', rule: { minPrice: 2500, notCat: 'fine-gemstones' } },
  { slug: 'gifts', name: 'Gift Collections', rule: { purpose: 'gifts' } },
  { slug: 'new-arrivals', name: 'New Arrivals', rule: { newDays: 60 } },
  { slug: 'best-sellers', name: 'Best Sellers', rule: {} },
];

export const COLOURS = [
  ['purple', 'Purple', '#8e6bb8'], ['pink', 'Pink', '#e9a7b9'], ['red', 'Red', '#b8323f'], ['orange', 'Orange', '#e98a4a'],
  ['yellow', 'Yellow & gold', '#e8b93f'], ['green', 'Green', '#5f9c6b'], ['blue', 'Blue', '#3f63b0'], ['white', 'White & clear', '#ecebe6'],
  ['black', 'Black & grey', '#3a3a40'], ['brown', 'Brown', '#8a5a3b'], ['multi', 'Multicolour', 'conic-gradient(#8e6bb8,#e98a4a,#5f9c6b,#3f63b0,#8e6bb8)'],
].map(([slug, name, swatch]) => ({ slug, name, swatch }));

export const PRICE_BANDS = [
  { slug: 'under-500', name: 'Under ₹500', min: 1, max: 499 },
  { slug: '500-1500', name: '₹500 – ₹1,500', min: 500, max: 1500 },
  { slug: '1500-3000', name: '₹1,500 – ₹3,000', min: 1501, max: 3000 },
  { slug: '3000-plus', name: 'Above ₹3,000', min: 3001, max: Infinity },
];

/* ---------- categories ---------- */

const C = (slug, name, description, extra = {}) => ({ slug, name, description, ...extra });
export const DEFAULT_TREE = [
  C('crystals', 'Crystals & Natural Minerals', 'Natural crystals and minerals in every form: tumbles, towers, raw stones, clusters and carvings.', { subs: [
    C('tumble-stones', 'Tumble Stones', 'Polished, pocket-sized crystals to carry, place on the altar or keep close in practice.',
      { includes: 'Amethyst, Rose Quartz, Citrine, Green Aventurine, Clear Quartz, Black Tourmaline, Labradorite, Sodalite, Moonstone and more, plus mixed tumble collections' }),
    C('towers-points', 'Crystal Towers & Points', 'Standing towers, points and generators that direct a crystal’s energy upward.',
      { includes: 'Amethyst, Citrine, Rose Quartz, Clear Quartz, Labradorite and Black Tourmaline towers, crystal points and generators' }),
    C('raw-crystals', 'Raw Crystals & Minerals', 'Crystals as the earth made them, uncut and unpolished, including rare and collector minerals.',
      { includes: 'Raw Amethyst, Citrine, Emerald, Rose Quartz, Clear Quartz, Labradorite, Black Tourmaline, fossils and collector minerals' }),
    C('clusters-geodes', 'Crystal Clusters & Geodes', 'Clusters, geodes and natural mineral specimens that hold and spread energy through a room.',
      { includes: 'Amethyst, Citrine and Quartz clusters, small and large geodes, mineral specimens' }),
    C('shapes-carvings', 'Crystal Shapes & Carvings', 'Crystals carved into forms for meditation, healing work and the altar.',
      { includes: 'Spheres, pyramids, hearts, palm stones, wands, slabs, bowls, frames, angels, grids, pendulums, chakra crystals and chips' }),
  ] }),
  C('selenite', 'Selenite Collection', 'Selenite for cleansing, charging and calm: towers, plates, bowls, wands and more.',
    { includes: 'Selenite towers, charging plates, charging bowls, bowls, sticks, wands, knives, slabs, hearts and plates' }),
  C('crystal-jewellery', 'Natural Crystal Jewellery', 'Everyday jewellery in natural crystal, made to be worn with intention.', { subs: [
    C('natural-crystal-bracelets', 'Natural Crystal Bracelets', 'Bead bracelets in single natural crystals.',
      { includes: 'Citrine, Kunzite, Amazonite, Rose Quartz, Amethyst, Green Aventurine, Clear Quartz, Labradorite, Black Tourmaline and Moonstone bracelets' }),
    C('tumble-crystal-bracelets', 'Tumble Crystal Bracelets', 'Bracelets strung from tumbled crystals, single or mixed.'),
    C('raw-crystal-bracelets', 'Raw Crystal Bracelets', 'Bracelets in raw, unpolished crystal.'),
    C('other-crystal-jewellery', 'Other Crystal Jewellery', 'Crystal necklaces, pendants, anklets and jewellery sets.'),
  ] }),
  C('fine-gemstones', 'The Fine Gemstone Collection', 'Precious and fine gemstones and high-value gemstone jewellery, chosen one piece at a time.', { subs: [
    C('fine-precious-gemstones', 'Fine & Precious Gemstones', 'Loose precious and fine gemstones.',
      { includes: 'Blue Sapphire, Ruby, Emerald, Tanzanite, Yellow Sapphire, Yellow Topaz, Blue Topaz, Lemon Topaz, Turquoise' }),
    C('fine-gemstone-jewellery', 'Fine Gemstone Jewellery', 'Precious and premium gemstone bracelets, rings, pendants and necklaces.'),
    C('customised-fine-jewellery', 'Customised Fine Jewellery', 'Made-to-order gemstone rings and bracelets. Tell us the gemstone, metal, ring size and budget and we will make it for you.',
      { enquire: true }),
  ] }),
  C('malas-sacred-beads', 'Malas & Sacred Beads', 'Malas for japa and sacred beads for daily practice.', { subs: [
    C('sphatik-mala', 'Sphatik Mala', 'Clear quartz (Sphatik) malas in different bead sizes and designs.'),
    C('other-sacred-beads', 'Other Sacred Beads', 'Other sacred malas and bead accessories.'),
  ] }),
  C('cleansing-energy-tools', 'Cleansing & Energy Tools', 'Tools to cleanse your space, your crystals and yourself.',
    { includes: 'Selenite cleansing and charging pieces, sage, smudging sticks, incense and dhoop, crystal cleansing accessories' }),
  C('crystal-decor', 'Crystal Décor & Decorative Pieces', 'Crystal birds, animals, trees and sculptures for the home.', { subs: [
    C('crystal-birds', 'Crystal Birds', 'Crystal parrots, eagles, owls and other birds.'),
    C('crystal-animals', 'Crystal Animals', 'Crystal elephants and other animal sculptures.'),
    C('crystal-trees-sculptures', 'Crystal Trees & Sculptures', 'Gemstone money trees, Kubera-inspired wealth trees, sculptures, murtis and figurines.'),
    C('decorative-crystal-products', 'Decorative Crystal Products', 'Clusters and geodes for décor and other decorative crystal objects.'),
  ] }),
  C('shiv-tattva', 'Shiv Tattva', 'The sacred Shiva collection: Shivlings, Nandi, Trishul, Damru, Rudraksha and altar pieces.',
    { link: '/shiva/', includes: 'Crystal, silver and natural stone Shivlings, Nandi, Trishul, Damru, Shiva idols, Rudraksha, puja accessories and altar collections' }),
  C('pooja-spiritual-essentials', 'Pooja & Spiritual Essentials', 'Everything for the altar, the puja and your meditation space.',
    { includes: 'Pooja accessories, incense and dhoop, sage, spiritual cleansing tools, selenite ritual tools, meditation accessories, sacred space décor' }),
  C('wellness-self-care', 'Wellness & Self-Care', 'Herbal bath salts and self-care rituals for rest and relaxation.',
    { includes: 'Epsom, herbal, chamomile and lavender bath salts, relaxation products and self-care collections' }),
  C('combos-kits', 'Crystal Combos, Kits & Pouches', 'Curated kits for every intention and life situation.', { subs: [
    C('curated-tumble-kits', 'Curated Tumble Kits', 'Tumble sets chosen together for one intention.',
      { includes: 'Seven Chakra, Abundance, Love & Harmony, Protection, Focus & Studies, Success, Calm & Anxiety Relief, Health & Vitality and Spiritual Growth kits' }),
    C('special-intention-kits', 'Special Intention Kits', 'Kits for relationships, studies, career, prosperity, protection, cleansing, meditation and new beginnings.'),
    C('complete-cleansing-kit', 'Complete Cleansing Kit', 'Sage, crystal tumbles, a crystal bracelet and a selenite cleansing piece in one kit.'),
    C('protection-kit', 'Protection Kit', 'Protection tumbles, a protection bracelet and a cleansing piece in one kit.'),
    C('other-combos', 'Other Combos & Gift Sets', 'Bracelet combos, crystal and tumble combos, gemstone combos, Rudraksha and crystal combos, gift sets.'),
    C('tumble-pouches-packs', 'Tumble Pouches & Packs', 'Single and multi-crystal pouches and gift-ready packs.'),
  ] }),
  C('courses-experiences', 'Courses & Experiences', 'Tarot certification, pranayama, meditation, mindfulness and yoga courses, online and offline workshops.',
    { link: '/workshops/', linkText: 'See upcoming workshops' }),
  C('vedic-nutrition', 'Vedic Nutrition & Wellness', 'Vedic nutrition consultations, dosha-based programmes, workshops, digital guides and e-books.',
    { link: '/services/', linkText: 'Book a nutrition consultation' }),
];

/* ---------- crystals and minerals ---------- */
// colour, intentions, purposes and zodiac signs, as traditionally associated. Editable in /admin.
const X = (slug, name, colour, words, intents, purposes, zodiac, extra = {}) => ({ slug, name, colour, words, intents, purposes, zodiac, ...extra });
export const DEFAULT_CRYSTALS = [
  X('amethyst', 'Amethyst', 'purple', ['amethyst'], ['relaxation', 'sleep-rest', 'spiritual-growth', 'emotional-balance', 'protection'], ['health', 'studies'], ['pisces', 'aquarius', 'virgo', 'capricorn', 'sagittarius']),
  X('rose-quartz', 'Rose Quartz', 'pink', ['rose quartz'], ['self-love', 'harmony', 'emotional-balance', 'relaxation'], ['love', 'home'], ['taurus', 'libra']),
  X('citrine', 'Citrine', 'yellow', ['citrine'], ['abundance', 'confidence', 'new-beginnings'], ['success', 'career'], ['gemini', 'leo', 'aries', 'libra']),
  X('clear-quartz', 'Clear Quartz', 'white', ['clear quartz', 'sphatik', 'crystal quartz'], ['spiritual-growth', 'focus', 'new-beginnings'], ['studies', 'health', 'success'], ['aries', 'leo', 'capricorn']),
  X('green-aventurine', 'Green Aventurine', 'green', ['aventurine'], ['abundance', 'new-beginnings', 'confidence'], ['career', 'success', 'new-beginnings'], ['taurus', 'virgo']),
  X('black-tourmaline', 'Black Tourmaline', 'black', ['tourmaline'], ['protection', 'grounding'], ['home', 'health'], ['capricorn', 'scorpio']),
  X('labradorite', 'Labradorite', 'black', ['labradorite'], ['spiritual-growth', 'protection', 'new-beginnings'], ['new-beginnings'], ['scorpio', 'aquarius', 'leo']),
  X('moonstone', 'Moonstone', 'white', ['moonstone'], ['emotional-balance', 'new-beginnings', 'sleep-rest', 'harmony'], ['love', 'new-beginnings'], ['cancer', 'libra', 'scorpio']),
  X('sodalite', 'Sodalite', 'blue', ['sodalite'], ['focus', 'emotional-balance', 'relaxation'], ['studies'], ['sagittarius', 'virgo']),
  X('kunzite', 'Kunzite', 'pink', ['kunzite'], ['self-love', 'relaxation', 'harmony'], ['love'], ['taurus', 'leo', 'scorpio']),
  X('amazonite', 'Amazonite', 'green', ['amazonite'], ['harmony', 'relaxation', 'confidence'], ['career', 'home'], ['virgo', 'aquarius']),
  X('emerald', 'Emerald', 'green', ['emerald', 'panna'], ['self-love', 'harmony', 'abundance'], ['love', 'success'], ['taurus', 'gemini', 'cancer'], { fine: true }),
  X('pyrite', 'Pyrite', 'yellow', ['pyrite'], ['abundance', 'confidence', 'protection'], ['career', 'success'], ['leo', 'aries']),
  X('selenite', 'Selenite', 'white', ['selenite'], ['relaxation', 'spiritual-growth', 'protection', 'harmony'], ['home', 'health'], ['cancer', 'taurus']),
  X('sunstone', 'Sunstone', 'orange', ['sunstone'], ['confidence', 'abundance', 'new-beginnings'], ['success', 'career'], ['leo', 'libra']),
  X('black-obsidian', 'Black Obsidian', 'black', ['obsidian'], ['protection', 'grounding'], ['health', 'home'], ['scorpio', 'sagittarius', 'capricorn']),
  X('blue-kyanite', 'Blue Kyanite', 'blue', ['kyanite'], ['focus', 'emotional-balance', 'spiritual-growth'], ['studies'], ['aries', 'taurus', 'libra']),
  X('angel-aura-quartz', 'Angel Aura Quartz', 'multi', ['angel aura'], ['spiritual-growth', 'relaxation', 'harmony'], ['health'], ['aquarius']),
  X('white-opal', 'White Opal', 'white', ['opal'], ['emotional-balance', 'confidence', 'self-love'], ['love'], ['libra', 'cancer']),
  X('unakite', 'Unakite', 'green', ['unakite'], ['emotional-balance', 'grounding', 'harmony'], ['love', 'health'], ['scorpio', 'virgo']),
  X('calcite', 'Calcite', 'orange', ['calcite'], ['focus', 'confidence', 'new-beginnings'], ['studies'], ['cancer', 'leo']),
  X('jade', 'Jade', 'green', ['jade'], ['abundance', 'harmony', 'protection'], ['career', 'home', 'health'], ['aries', 'virgo', 'libra']),
  X('aquamarine', 'Aquamarine', 'blue', ['aquamarine'], ['relaxation', 'emotional-balance', 'harmony'], ['health', 'new-beginnings'], ['pisces', 'aquarius', 'gemini']),
  X('ruby', 'Ruby', 'red', ['ruby', 'manik'], ['confidence', 'self-love', 'abundance'], ['success', 'love'], ['leo', 'cancer', 'aries'], { fine: true }),
  X('larimar', 'Larimar', 'blue', ['larimar'], ['relaxation', 'emotional-balance', 'harmony'], ['health', 'love'], ['pisces', 'leo']),
  X('garnet', 'Garnet', 'red', ['garnet'], ['confidence', 'grounding', 'self-love'], ['love', 'success'], ['capricorn', 'aquarius', 'scorpio']),
  X('rhodonite', 'Rhodonite', 'pink', ['rhodonite'], ['self-love', 'emotional-balance', 'harmony'], ['love'], ['taurus', 'scorpio']),
  X('hematite', 'Hematite', 'black', ['hematite'], ['grounding', 'protection', 'focus'], ['studies', 'health'], ['aries', 'aquarius', 'capricorn']),
  X('smoky-quartz', 'Smoky Quartz', 'brown', ['smoky'], ['grounding', 'protection', 'relaxation'], ['health', 'home'], ['capricorn', 'scorpio', 'sagittarius']),
  X('red-jasper', 'Red Jasper', 'red', ['red jasper'], ['grounding', 'confidence', 'protection'], ['health', 'success'], ['aries', 'scorpio', 'taurus']),
  X('kiwi-jasper', 'Kiwi Jasper', 'green', ['kiwi jasper'], ['grounding', 'harmony', 'emotional-balance'], ['health'], ['virgo']),
  X('lapis-lazuli', 'Lapis Lazuli', 'blue', ['lapis'], ['spiritual-growth', 'focus', 'confidence'], ['studies', 'success'], ['sagittarius', 'libra']),
  X('howlite', 'Howlite', 'white', ['howlite'], ['relaxation', 'sleep-rest', 'focus'], ['studies', 'health'], ['gemini', 'virgo']),
  X('carnelian', 'Carnelian', 'orange', ['carnelian'], ['confidence', 'new-beginnings', 'abundance'], ['success', 'career'], ['aries', 'leo', 'virgo']),
  X('tiger-eye', 'Tiger Eye', 'brown', ['tiger'], ['confidence', 'protection', 'abundance', 'focus'], ['success', 'career', 'studies'], ['leo', 'capricorn', 'gemini']),
  X('fluorite', 'Fluorite', 'multi', ['fluorite'], ['focus', 'relaxation', 'emotional-balance'], ['studies'], ['pisces', 'capricorn']),
  X('tree-agate', 'Tree Agate', 'green', ['tree agate'], ['grounding', 'harmony', 'new-beginnings'], ['home', 'health'], ['virgo', 'taurus']),
  X('ammonite', 'Ammonite', 'brown', ['ammonite'], ['grounding', 'protection', 'spiritual-growth'], ['home', 'new-beginnings'], ['capricorn', 'scorpio']),
  X('lemon-topaz', 'Lemon Topaz', 'yellow', ['lemon topaz'], ['confidence', 'abundance', 'focus'], ['success', 'new-beginnings'], ['sagittarius', 'gemini'], { fine: true }),
  X('yellow-topaz', 'Yellow Topaz', 'yellow', ['yellow topaz'], ['abundance', 'confidence'], ['success', 'career'], ['sagittarius', 'scorpio'], { fine: true }),
  X('blue-topaz', 'Blue Topaz', 'blue', ['blue topaz'], ['relaxation', 'focus'], ['studies'], ['sagittarius'], { fine: true }),
  X('blue-sapphire', 'Blue Sapphire', 'blue', ['blue sapphire', 'neelam'], ['focus', 'protection', 'spiritual-growth'], ['career', 'success'], ['capricorn', 'aquarius'], { fine: true }),
  X('yellow-sapphire', 'Yellow Sapphire', 'yellow', ['yellow sapphire', 'pukhraj'], ['abundance', 'spiritual-growth'], ['success', 'love'], ['sagittarius', 'pisces'], { fine: true }),
  X('tanzanite', 'Tanzanite', 'purple', ['tanzanite'], ['spiritual-growth', 'emotional-balance'], ['new-beginnings'], ['sagittarius'], { fine: true }),
  X('turquoise', 'Turquoise', 'blue', ['turquoise', 'firoza'], ['protection', 'confidence', 'harmony'], ['health'], ['sagittarius'], { fine: true }),
  X('rudraksha', 'Rudraksha', 'brown', ['rudraksha', 'mukhi'], ['spiritual-growth', 'protection', 'relaxation'], ['health'], [], { sacred: true }),
  X('karungali', 'Karungali', 'black', ['karungali', 'ebony'], ['protection', 'grounding'], ['health'], [], { sacred: true }),
];

// Words in a product name that add intentions and purposes on top of its crystal.
const THEMES = [
  [/protect|evil eye|nazar/, ['protection'], []],
  [/abundance|prosperity|wealth|money|kubera/, ['abundance'], ['success']],
  [/self.?love|\blove\b|heart/, ['self-love', 'harmony'], ['love']],
  [/relationship|marriage/, ['harmony'], ['love']],
  [/focus|stud|education|exam/, ['focus'], ['studies']],
  [/success|achievement/, ['confidence'], ['success']],
  [/career|business/, ['confidence'], ['career']],
  [/calm|anxiety|stress|relax/, ['relaxation', 'emotional-balance'], ['health']],
  [/sleep/, ['sleep-rest'], ['health']],
  [/health|vitality|muscle|skin|healing/, [], ['health']],
  [/spiritual|wisdom|meditation|chakra|kundalini/, ['spiritual-growth'], []],
  [/new beginning/, ['new-beginnings'], ['new-beginnings']],
  [/cleans|sage|smudg/, ['protection'], ['home']],
  [/grounding/, ['grounding'], []],
  [/harmony/, ['harmony'], ['home']],
  [/confiden/, ['confidence'], []],
  [/lavender|chamomile|epsom|bath salt/, ['relaxation'], ['health']],
];

/* ---------- build: defaults + /admin changes ---------- */

const slugify = s => String(s).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60);
export { slugify as taxSlug };

let cache = { key: null, tax: null };
// overrides JSON: { cats: { slug: { name, description, includes, parent, hidden, sort, custom } }, crystals: { slug: {...} } }
export function buildTaxonomy(json = '') {
  if (cache.key === json && cache.tax) return cache.tax;
  let o = {};
  try { o = JSON.parse(json || '{}') || {}; } catch {}
  const oc = o.cats || {}, ox = o.crystals || {};

  // categories: defaults (in their order), then the admin's own
  let i = 0;
  const flat = [];
  for (const m of DEFAULT_TREE) {
    flat.push({ ...m, subs: undefined, parent: null, sort: (i += 10), custom: false });
    let j = 0;
    for (const s of m.subs || []) flat.push({ ...s, parent: m.slug, sort: (j += 10), custom: false });
  }
  for (const [slug, v] of Object.entries(oc)) if (v.custom && !flat.some(c => c.slug === slug)) flat.push({ slug, name: v.name || slug, description: '', parent: null, sort: 999, custom: true });
  const cats = flat.map(c => {
    const v = oc[c.slug] || {};
    return { ...c, ...(v.name && { name: v.name }), ...('description' in v && { description: v.description }), ...('includes' in v && { includes: v.includes }),
      ...('parent' in v && { parent: v.parent || null }), ...('sort' in v && { sort: +v.sort || 0 }), hidden: !!v.hidden };
  });
  const bySlug = new Map(cats.map(c => [c.slug, c]));
  for (const c of cats) if (c.parent && (!bySlug.has(c.parent) || bySlug.get(c.parent).parent)) c.parent = null; // two levels only
  const mains = cats.filter(c => !c.parent).sort((a, b) => a.sort - b.sort);
  const subsOf = slug => cats.filter(c => c.parent === slug).sort((a, b) => a.sort - b.sort);
  const ordered = mains.flatMap(m => [m, ...subsOf(m.slug)]);
  const rank = new Map(ordered.map((c, n) => [c.slug, n]));

  // crystals: defaults, admin edits, admin additions
  let crystals = [...DEFAULT_CRYSTALS.map(x => ({ ...x })), ...Object.entries(ox).filter(([s, v]) => v.custom && !DEFAULT_CRYSTALS.some(x => x.slug === s))
    .map(([slug, v]) => ({ slug, name: v.name || slug, colour: 'multi', words: [], intents: [], purposes: [], zodiac: [], custom: true }))]
    .map(x => {
      const v = ox[x.slug] || {};
      const list = k => Array.isArray(v[k]) ? v[k] : x[k];
      return { ...x, ...(v.name && { name: v.name }), ...(v.colour && { colour: v.colour }), words: (v.words?.length ? v.words : x.words.length ? x.words : [x.name]).map(w => w.toLowerCase()),
        intents: list('intents'), purposes: list('purposes'), zodiac: list('zodiac'), ...('fine' in v && { fine: !!v.fine }), hidden: !!v.hidden };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const crystalsAll = crystals;
  crystals = crystals.filter(x => !x.hidden);
  // match longer names first ("rose quartz" before a hypothetical "quartz")
  const matchers = crystals.flatMap(x => x.words.map(w => [w, x])).sort((a, b) => b[0].length - a[0].length);

  const tax = {
    cats: ordered.concat(cats.filter(c => !rank.has(c.slug))), mains, subsOf, bySlug, rank: s => rank.get(s) ?? 999,
    crystals, crystalsAll, crystalBySlug: new Map(crystals.map(x => [x.slug, x])), matchers,
    INTENTIONS, PURPOSES, ZODIAC, COLLECTIONS, COLOURS, PRICE_BANDS, overrides: o,
  };
  cache = { key: json, tax };
  return tax;
}

/* ---------- classify a product ---------- */

const uniq = a => [...new Set(a.filter(Boolean))];
export function classify(p, tax) {
  const meta = p.meta || {};
  const n = ` ${String(p.name || '').toLowerCase().replace(/[’'`]/g, "'")} `;
  const tags = (p.tags || []).map(t => String(t).toLowerCase());
  const has = re => re.test(n);

  // crystals in the name (each matched span is used once)
  let rest = n; const found = [];
  for (const [w, x] of tax.matchers) if (rest.includes(w)) { found.push(x.slug); rest = rest.split(w).join(' '); }
  const crystals = uniq(Array.isArray(meta.crystals) ? meta.crystals.filter(s => tax.crystalBySlug.has(s)) : found);
  const xs = crystals.map(s => tax.crystalBySlug.get(s));
  const fine = xs.some(x => x.fine);

  // categories
  let cats = [];
  if (Array.isArray(meta.cats) && meta.cats.length) cats = meta.cats.filter(s => tax.bySlug.has(s));
  else if (p.category && tax.bySlug.has(OLD_CATS[p.category] || p.category)) cats = [OLD_CATS[p.category] || p.category];
  else {
    const add = (...s) => cats.push(...s);
    const jewel = has(/bracelet|necklace|pendant|anklet|\brings?\b|earring|jewel|charm|\b\d+\s?mm\b/) || ['red jasper', 'kiwi jasper', 'green aventurine'].includes(n.trim());
    if (tags.includes('course') || has(/\b(course|workshop|certification|programme|program|class|meditation demo|session)s?\b/)) add('courses-experiences');
    if (has(/consultation|nutrition|dosha|e-?book|guide\b/)) add('vedic-nutrition');
    if (has(/bath salt|epsom|\bbath\b/)) add('wellness-self-care');
    if (has(/\bkits?\b|combo|pouch|\bpacks?\b|gift set|\bset of\b/)) {
      add(has(/pouch|pack/) ? 'tumble-pouches-packs' : has(/cleansing kit/) ? 'complete-cleansing-kit' : has(/protection kit/) ? 'protection-kit'
        : has(/combo|gift set/) ? 'other-combos' : has(/tumble|chakra|abundance kit|love|focus|success|calm|health|spiritual/) ? 'curated-tumble-kits' : 'special-intention-kits');
    }
    if (has(/parrot|eagle|\bowls?\b|bird|sparrow|peacock/)) add('crystal-birds');
    if (has(/elephant|tortoise|turtle|horse|frog|dragon|animal/)) add('crystal-animals');
    if (has(/money tree|\btree\b(?! agate)|sculpture|murti|idol|figurine|ganesh|buddha|kubera/)) add('crystal-trees-sculptures');
    if (has(/shivling|lingam|shiva|\bshiv\b|nandi|trishul|damru|mahadev/)) add('shiv-tattva');
    if (has(/rudraksha|karungali|mukhi/)) add('other-sacred-beads', 'shiv-tattva');
    else if (has(/sphatik/) && has(/mala/)) add('sphatik-mala');
    else if (has(/\bmalas?\b/)) add('other-sacred-beads');
    if (has(/sage|smudg/)) add('cleansing-energy-tools', 'pooja-spiritual-essentials');
    if (has(/incense|dhoop|agarbatti/)) add('cleansing-energy-tools', 'pooja-spiritual-essentials');
    if (has(/pooja|puja|diya|altar/)) add('pooja-spiritual-essentials');
    if (jewel) {
      if (fine || p.metal === 'silver' || p.metal === 'gold' || p.price >= 5000) add((p.metal === 'silver' || p.metal === 'gold') ? 'customised-fine-jewellery' : 'fine-gemstone-jewellery');
      else if (has(/bracelet|\d+\s?mm|charm/) || !has(/necklace|pendant|anklet/)) add(has(/raw/) ? 'raw-crystal-bracelets' : has(/tumble|chip/) ? 'tumble-crystal-bracelets' : 'natural-crystal-bracelets');
      else add('other-crystal-jewellery');
    } else if (!cats.length || crystals.length) {
      if (has(/tumble/)) add('tumble-stones');
      if (crystals.includes('selenite')) add('selenite', 'cleansing-energy-tools');
      if (has(/tower|\bpoints?\b|generator|obelisk/) && !crystals.includes('selenite')) add('towers-points');
      if (has(/\braw\b|rough|fossil|ammonite|specimen/)) add('raw-crystals');
      if (has(/cluster|geode|druzy/)) add('clusters-geodes', 'decorative-crystal-products');
      if (has(/sphere|\bball\b|pyramid|heart|palm stone|wand|slab|bowl|frame|\bangel\b(?! aura)|grid|pendulum|chips|carving|merkaba/) && !crystals.includes('selenite')) add('shapes-carvings');
      if (fine && !cats.length) add('fine-precious-gemstones');
      if (!cats.length && crystals.some(s => !tax.crystalBySlug.get(s).sacred)) add('crystals');
    }
  }
  // Selenite lives under Crystals, the Selenite Collection and Cleansing & Energy Tools; tumbles under Crystals.
  const main = (meta.main && tax.bySlug.has(meta.main)) ? meta.main : cats.find(s => !tax.bySlug.get(s)?.hidden) || null;
  if (crystals.includes('selenite') && cats.some(s => ['selenite', 'tumble-stones'].includes(s))) cats.push('selenite', 'crystals', 'cleansing-energy-tools');
  cats = uniq(cats.flatMap(s => [s, tax.bySlug.get(s)?.parent]));

  // facets
  const pick = (key, from) => uniq(Array.isArray(meta[key]) ? meta[key] : from);
  const themes = THEMES.filter(([re]) => re.test(n));
  const intents = pick('intents', [...xs.flatMap(x => x.intents), ...themes.flatMap(t => t[1])]).filter(s => INTENTIONS.some(i => i.slug === s));
  const autoGift = cats.some(s => ['crystal-jewellery', 'combos-kits', 'wellness-self-care', 'fine-gemstones'].includes(s));
  const purposes = pick('purposes', [...xs.flatMap(x => x.purposes), ...themes.flatMap(t => t[2]), autoGift && 'gifts']).filter(s => PURPOSES.some(i => i.slug === s));
  const zodiac = pick('zodiac', xs.flatMap(x => x.zodiac)).filter(s => ZODIAC.some(z => z.slug === s));
  const colours = uniq(Array.isArray(meta.colours) ? meta.colours : xs.map(x => x.colour));

  const material = meta.material || (p.metal === 'gold' ? 'Gold' : p.metal === 'silver' ? 'Silver' : crystals.includes('selenite') ? 'Selenite'
    : has(/bath salt|epsom/) ? 'Herbal & mineral salts' : crystals.includes('rudraksha') ? 'Rudraksha' : crystals.includes('karungali') ? 'Karungali wood'
    : has(/fossil|ammonite/) ? 'Fossil' : has(/sage|smudg|incense|dhoop/) ? 'Herbs & resins' : cats.includes('courses-experiences') ? ''
    : crystals.length ? (fine || cats.includes('fine-gemstones') ? 'Fine gemstone' : 'Natural crystal') : '');
  const sz = n.match(/(\d+(?:\.\d+)?)\s?(mm|cm|kg|g|ml)\b/) || n.match(/\b(108)\s?\+\s?1\b/);
  const size = meta.size || (sz ? (sz[2] ? `${sz[1]} ${sz[2]}` : '108+1 beads') : '');
  const band = p.price > 0 ? PRICE_BANDS.find(b => p.price >= b.min && p.price <= b.max)?.slug : '';

  const created = p.created ? Date.parse(p.created.replace(' ', 'T') + 'Z') : 0;
  const colls = COLLECTIONS.filter(c => {
    if ((meta.colls || []).includes(c.slug)) return true;
    const r = c.rule;
    return (r.cat && cats.includes(r.cat)) || (r.intent && r.intent.some(s => intents.includes(s)))
      || (r.minPrice && p.price >= r.minPrice && !cats.includes(r.notCat)) || (r.purpose && purposes.includes(r.purpose))
      || (r.newDays && created && Date.now() - created < r.newDays * 86_400_000);
  }).map(c => c.slug);

  return { cats, main, crystals, intents, purposes, zodiac, colours, material, size, band, colls };
}

// Old WordPress and earlier shop filter names -> the new categories.
export const OLD_CATS = {
  'tumbles-stones': 'tumble-stones', tumbled: 'tumble-stones', 'tower-points': 'towers-points', 'bracelets-crystal-jewellery': 'natural-crystal-bracelets',
  bracelets: 'natural-crystal-bracelets', 'the-heirloom-edit': 'fine-gemstones', gemstones: 'fine-gemstones', rings: 'fine-gemstone-jewellery',
  'meditation-essential': 'pooja-spiritual-essentials', sessions: 'courses-experiences', 'bath-salts': 'wellness-self-care', bath: 'wellness-self-care',
  decor: 'crystal-decor', altar: 'pooja-spiritual-essentials', combos: 'combos-kits', shiva: 'shiv-tattva', sacred: 'shiv-tattva',
};
export const OLD_INTENTS = { calm: 'relaxation', love: 'self-love', spirit: 'spiritual-growth' };
