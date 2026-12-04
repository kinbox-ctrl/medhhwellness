export const config = {
  port: +process.env.PORT || 3000,
  siteUrl: process.env.SITE_URL || 'https://medhhwellness.com',
  // Checkout stays on the existing WooCommerce store until native payments are added.
  checkoutUrl: process.env.CHECKOUT_URL || 'https://medhhwellness.com',
  whatsapp: process.env.WHATSAPP_NUMBER || '919108606669',
  email: 'support@medhhwellness.com',
  phone: '+91 91086 06669',
  social: {
    facebook: 'https://www.facebook.com/people/Medhhyogshala/100089789442744/',
    instagram: 'https://www.instagram.com/medhhwellness/',
    youtube: 'https://www.youtube.com/@medhhyogshala',
  },
};

export const wa = text => `https://wa.me/${config.whatsapp}${text ? '?text=' + encodeURIComponent(text) : ''}`;
export const inr = n => '₹' + Number(n).toLocaleString('en-IN');
