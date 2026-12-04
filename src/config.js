// Site settings. Defaults below; on Cloudflare they're overridden by Worker vars (wrangler.jsonc "vars",
// or .dev.vars locally) via configure(env), called once per request.
export const config = {
  siteUrl: 'https://medhhwellness.com',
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

export function configure(env = {}) {
  if (env.SITE_URL) config.siteUrl = env.SITE_URL.replace(/\/$/, '');
  if (env.CHECKOUT_URL) config.checkoutUrl = env.CHECKOUT_URL;
  if (env.WHATSAPP_NUMBER) config.whatsapp = env.WHATSAPP_NUMBER;
}

export const wa = text => `https://wa.me/${config.whatsapp}${text ? '?text=' + encodeURIComponent(text) : ''}`;
export const inr = n => '₹' + Number(n).toLocaleString('en-IN');
