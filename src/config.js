// Site settings. Defaults below; on Cloudflare they're overridden by Worker vars (wrangler.jsonc "vars",
// or .dev.vars locally) via configure(env), called once per request.
export const config = {
  siteUrl: 'https://medhhwellness.com',
  // the shop has its own subdomain (same Worker; the host decides which site is served)
  shopUrl: 'https://shop.medhhwellness.com',
  // Checkout stays on the existing WooCommerce store until native payments are added.
  checkoutUrl: 'https://medhhwellness.com',
  whatsapp: '919108606669',
  email: 'support@medhhwellness.com',
  phone: '+91 91086 06669',
  social: {
    facebook: 'https://www.facebook.com/people/Medhhyogshala/100089789442744/',
    instagram: 'https://www.instagram.com/medhhwellness/',
    youtube: 'https://www.youtube.com/@medhhyogshala',
  },
};

const DEFAULTS = structuredClone(config);

export function configure(env = {}) {
  Object.assign(config, structuredClone(DEFAULTS));
  if (env.SITE_URL) config.siteUrl = env.SITE_URL.replace(/\/$/, '');
  if (env.SHOP_URL) config.shopUrl = env.SHOP_URL.replace(/\/$/, '');
  if (env.CHECKOUT_URL) config.checkoutUrl = env.CHECKOUT_URL;
  if (env.WHATSAPP_NUMBER) config.whatsapp = env.WHATSAPP_NUMBER;
}

export const wa = text => `https://wa.me/${config.whatsapp}${text ? '?text=' + encodeURIComponent(text) : ''}`;
export const inr = n => '₹' + Number(n).toLocaleString('en-IN');

// Contact details and the announcement bar from /admin → Site settings (blank = keep the default).
export const SITE_FIELDS = [
  ['whatsapp', 'WhatsApp number', 'Country code and number, digits only: 919108606669'],
  ['phone', 'Phone (as shown)', '+91 91086 06669'],
  ['email', 'Email', 'support@medhhwellness.com'],
  ['instagram', 'Instagram link', 'https://www.instagram.com/…'],
  ['youtube', 'YouTube link', 'https://www.youtube.com/@…'],
  ['facebook', 'Facebook link', 'https://www.facebook.com/…'],
];
export function applySettings(s = {}) {
  const v = k => (s['site_' + k] || '').trim();
  if (/^\d{8,15}$/.test(v('whatsapp'))) config.whatsapp = v('whatsapp');
  if (v('phone')) config.phone = v('phone');
  if (/^[^@\s]+@[^@\s]+$/.test(v('email'))) config.email = v('email');
  for (const k of ['instagram', 'youtube', 'facebook']) if (/^https?:\/\//.test(v(k))) config.social[k] = v(k);
  // the shop lives on its own subdomain; this switch (/admin → Site settings) only adds links to it on the main site
  config.shopOn = s.shop_on === '1';
  config.announce = v('announce') ? { text: v('announce'), link: v('announce_link') } : null;
}
