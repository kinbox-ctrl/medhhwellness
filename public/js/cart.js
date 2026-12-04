// Cart drawer (localStorage) with WhatsApp checkout, plus product quick view.
// Links keep working without JS: they fall back to the WooCommerce add-to-cart URL / product page.
(() => {
  const KEY = 'medhhCart', WA = '919108606669';
  const $ = s => document.querySelector(s);
  const inr = n => '₹' + Number(n).toLocaleString('en-IN');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let cart = []; try { cart = JSON.parse(localStorage.getItem(KEY)) || []; } catch {}
  let catalog = null;
  const load = () => catalog ??= fetch('/api/catalog.json').then(r => r.json());

  /* ---------- drawer markup ---------- */
  document.body.insertAdjacentHTML('beforeend', `
    <div class="sheet" id="cart" hidden>
      <div class="sheet-scrim" data-close></div>
      <aside class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="cartTitle">
        <header class="sheet-head"><h2 id="cartTitle">Your <em>ritual</em> bag</h2><button class="sheet-x" data-close aria-label="Close cart">×</button></header>
        <div class="cart-free" id="cartFree"></div>
        <ul class="cart-list" id="cartList"></ul>
        <footer class="cart-foot" id="cartFoot">
          <p class="cart-total"><span>Subtotal</span><b id="cartTotal">₹0</b></p>
          <p class="cart-note">Shipping and payment are confirmed with you on WhatsApp.</p>
          <a class="btn btn-solid cart-go" id="cartGo" target="_blank" rel="noopener">Order on WhatsApp</a>
        </footer>
      </aside>
    </div>
    <div class="sheet qv" id="qv" hidden>
      <div class="sheet-scrim" data-close></div>
      <div class="qv-card" role="dialog" aria-modal="true" aria-labelledby="qvName"><button class="sheet-x" data-close aria-label="Close">×</button><div id="qvBody"></div></div>
    </div>
    <div class="toast" id="toast" role="status" aria-live="polite"></div>`);

  const save = () => { localStorage.setItem(KEY, JSON.stringify(cart)); badge(); };
  const badge = () => {
    const n = cart.reduce((a, x) => a + x.q, 0), el = $('#cartCount');
    if (!el) return;
    el.hidden = !n; el.textContent = n;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  };

  let lastFocus;
  const open = id => { lastFocus = document.activeElement; const s = $(id); s.hidden = false; requestAnimationFrame(() => s.classList.add('open')); document.body.style.overflow = 'hidden'; s.querySelector('.sheet-x').focus(); };
  const close = s => { s.classList.remove('open'); document.body.style.overflow = ''; setTimeout(() => (s.hidden = true), 400); lastFocus?.focus(); };
  document.addEventListener('click', e => { const c = e.target.closest('[data-close]'); if (c) close(c.closest('.sheet')); });
  addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.sheet.open').forEach(close); });

  const toast = msg => { const t = $('#toast'); t.innerHTML = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600); };

  /* ---------- render ---------- */
  async function render() {
    const cat = await load();
    cart = cart.filter(x => cat[x.id]?.q);
    const total = cart.reduce((a, x) => a + cat[x.id].p * x.q, 0);
    $('#cartList').innerHTML = cart.length ? cart.map(x => {
      const p = cat[x.id];
      return `<li class="ci">
        <a class="ci-img" href="/product/${p.s}/">${p.i ? `<img src="${p.i}" alt="">` : `<span class="gem" style="--a:${p.a};--b:${p.b}"></span>`}</a>
        <div class="ci-info"><a href="/product/${p.s}/">${esc(p.n)}</a><small>${inr(p.p)}</small>
          <div class="qty"><button data-q="-1" data-id="${x.id}" aria-label="Decrease">−</button><span>${x.q}</span><button data-q="1" data-id="${x.id}" aria-label="Increase">+</button></div></div>
        <button class="ci-x" data-rm="${x.id}" aria-label="Remove ${esc(p.n)}">×</button>
      </li>`;
    }).join('') : `<li class="cart-empty"><span class="gem" style="--a:#f0a24f;--b:#b5563a"></span><p>Your bag is waiting for its first stone.</p><a class="btn btn-ghost" href="/medhh-shop/">Explore the shop</a></li>`;
    $('#cartTotal').textContent = inr(total);
    $('#cartFoot').hidden = !cart.length;
    $('#cartFree').innerHTML = cart.length ? '<p>✦ Every piece is cleansed and packed by hand before it leaves us.</p>' : '';
    const msg = ['Namaste Medhh 🙏 I would like to order:', '', ...cart.map(x => `• ${cat[x.id].n} × ${x.q}  (${inr(cat[x.id].p * x.q)})`), '', `Subtotal: ${inr(total)}`, '', 'Name:', 'Delivery address & PIN:'].join('\n');
    $('#cartGo').href = `https://wa.me/${WA}?text=${encodeURIComponent(msg)}`;
  }

  async function add(id, from) {
    const cat = await load();
    if (!cat[id]?.q) return;
    const line = cart.find(x => x.id === id);
    line ? line.q++ : cart.push({ id, q: 1 });
    save();
    fly(from, cat[id]);
    toast(`<b>${esc(cat[id].n)}</b> added to your bag · <button data-open-cart>View</button>`);
  }

  // a small gem flies from the button to the bag icon
  function fly(from, p) {
    const to = $('#cartBtn'); if (!from || !to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
    const g = document.createElement('span'); g.className = 'gem fly'; g.style.cssText = `--a:${p.a};--b:${p.b};left:${a.left + a.width / 2}px;top:${a.top + a.height / 2}px`;
    document.body.append(g);
    g.animate([{ transform: 'translate(-50%,-50%) scale(1)' }, { transform: `translate(${b.left - a.left - a.width / 2 + b.width / 2}px,${b.top - a.top - a.height / 2 + b.height / 2}px) translate(-50%,-50%) scale(.3)`, opacity: .4 }], { duration: 750, easing: 'cubic-bezier(.5,-.3,.6,1)' }).onfinish = () => g.remove();
  }

  /* ---------- quick view ---------- */
  async function quick(slug) {
    const cat = await load();
    const [id, p] = Object.entries(cat).find(([, v]) => v.s === slug) || [];
    if (!p) return location.assign(`/product/${slug}/`);
    $('#qvBody').innerHTML = `
      <div class="qv-img ${p.i ? '' : 'stone'}">${p.i ? `<img src="${p.i}" alt="${esc(p.n)}">` : `<span class="gem" style="--a:${p.a};--b:${p.b}"></span>`}</div>
      <div class="qv-info"><p class="eyebrow">${esc(p.c)}</p><h2 id="qvName">${esc(p.n)}</h2>
        <p class="qv-price">${p.q ? inr(p.p) : 'Price on request'}</p><p class="qv-d">${esc(p.d)}</p>
        <div class="qv-actions">${p.q ? `<button class="btn btn-solid" data-add="${id}">Add to bag</button>` : `<a class="btn btn-solid" target="_blank" rel="noopener" href="https://wa.me/${WA}?text=${encodeURIComponent('Namaste Medhh 🙏 I would like to know the price of: ' + p.n)}">Enquire</a>`}
        <a class="link" href="/product/${p.s}/">Full details →</a></div></div>`;
    open('#qv');
  }

  /* ---------- events ---------- */
  document.addEventListener('click', e => {
    const a = e.target.closest('[data-add]');
    if (a) { e.preventDefault(); add(+a.dataset.add, a); if (a.closest('#qv')) close($('#qv')); return; }
    const q = e.target.closest('[data-quick]');
    if (q && !e.metaKey && !e.ctrlKey) { e.preventDefault(); quick(q.dataset.quick); return; }
    if (e.target.closest('#cartBtn, [data-open-cart]')) { render().then(() => open('#cart')); return; }
    const d = e.target.closest('[data-q]');
    if (d) { const l = cart.find(x => x.id === +d.dataset.id); l.q += +d.dataset.q; if (l.q < 1) cart = cart.filter(x => x !== l); save(); render(); return; }
    const r = e.target.closest('[data-rm]');
    if (r) { cart = cart.filter(x => x.id !== +r.dataset.rm); save(); render(); }
  });
  // make quick-view images keyboard reachable
  document.querySelectorAll('[data-quick]').forEach(el => { el.removeAttribute('aria-hidden'); el.removeAttribute('tabindex'); el.setAttribute('aria-label', 'Quick view'); });
  badge();
})();
