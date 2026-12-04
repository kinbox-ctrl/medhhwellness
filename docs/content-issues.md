# Content issues found on the live site (Dec 2026)

Fix these in the data (or the database) before launch:

- **Missing prices (₹0):** Lemon Topaz Bracelet, Ammonite Fossil, Unakite Tumble Stone, Rudraksha Mala. These show "Price on request" with a WhatsApp enquiry.
- **No product photo:** 39 of 60 products, mostly tumbled stones. The site draws a coloured stone instead, labelled "Photo coming soon".
- **Wrong category in WooCommerce:** Smoky Quartz Tumble Stone sits in "Towers & Points"; Black Tourmaline has no category; 14 of 15 bracelets are not in "Bracelets". The new site derives categories from names (`src/catalog.js`).
- **Copy error:** the Tree Agate (and other older bracelet) descriptions say "the effects of Green Aventurine", copied from another product.
- **Old domain:** programme pages linked to medhhyogshala.com; links are rewritten to this site.
- **Shop page:** "Intential Living" typo, "Moon Stone" listed twice, a Shiv Tattva collection with no Shivling products yet.
- **Broken link:** `/understanding-yoga/` (404) now redirects to `/hatha-yoga/`.
- **Leftover pages:** `home-old`, empty `shop-with-us`; hidden on the new site.
