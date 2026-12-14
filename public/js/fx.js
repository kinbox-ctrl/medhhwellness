/* Motion and small interactions for the public site. Content stays visible without this file. */
(() => {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* reading progress */
  const bar = document.createElement('div');
  bar.className = 'scroll-bar'; bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);

  /* back to top */
  const top = document.createElement('button');
  top.className = 'to-top'; top.setAttribute('aria-label', 'Back to top'); top.textContent = '↑';
  top.addEventListener('click', () => scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }));
  document.body.appendChild(top);

  const heroImg = document.querySelector('.home .hero-photo img');
  let ticking = false;
  const onScroll = () => {
    if (ticking) return; ticking = true;
    requestAnimationFrame(() => {
      const max = root.scrollHeight - innerHeight;
      bar.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
      top.classList.toggle('on', scrollY > innerHeight * 0.9);
      if (heroImg && !reduced && scrollY < innerHeight) heroImg.style.translate = `0 ${scrollY * 0.12}px`;
      ticking = false;
    });
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  /* bag count bump */
  const count = document.getElementById('cartCount');
  if (count) new MutationObserver(() => {
    count.classList.remove('bump'); void count.offsetWidth; count.classList.add('bump');
  }).observe(count, { childList: true, characterData: true, subtree: true });

  /* workshop countdown */
  $$('.countdown[data-start]').forEach(el => {
    const t = Date.parse(el.dataset.start), base = el.textContent.trim();
    if (!t) return;
    const tick = () => {
      const d = t - Date.now();
      if (d <= 0) { el.textContent = base; return; }
      const days = Math.floor(d / 864e5), h = Math.floor(d / 36e5) % 24, m = Math.floor(d / 6e4) % 60, s = Math.floor(d / 1e3) % 60;
      el.textContent = days > 1 ? `${base}, in ${days} days` : `Starts in ${days * 24 + h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
      setTimeout(tick, days > 1 ? 6e4 : 1e3);
    };
    tick();
  });

  /* chakras: step through them until the visitor takes over */
  const spine = document.getElementById('spine');
  if (spine && !reduced) {
    let auto = true, i = 3, seen = false;
    const stop = () => { auto = false; };
    spine.addEventListener('click', e => { if (e.isTrusted) stop(); });
    spine.addEventListener('keydown', stop);
    const card = document.getElementById('chakraCard');
    card.addEventListener('pointerenter', () => { seen = false; });
    card.addEventListener('pointerleave', () => { seen = true; });
    new IntersectionObserver(es => { seen = es[0].isIntersecting; }, { threshold: .4 }).observe(spine);
    setInterval(() => {
      if (!auto || !seen || document.hidden || !spine.children.length) return;
      i = (i + 1) % spine.children.length;
      spine.children[i].click();
    }, 3800);
  }

  if (reduced || !('IntersectionObserver' in window)) return;
  root.classList.add('fx');

  /* reveal on scroll: tag elements, stagger siblings */
  const groups = [
    ['.head, .page-hero > *, .aside-line, .pr-col, .contact-in > *, .foot-grid > *, .cta-band > *, .sv-shloka > *, .promise > *, .steps > *, .split > div, .sv-split > div, .cols > *, .monica-in > div, .mon-hero > div, .prose > *, .q-card, .pd-info > *, .soon', ''],
    ['.path, .row, .quote, .pc, .post, .coll, .svc, .mk-list li, .it, .gallery > *, .also li', ''],
    ['.monica-in > img, .split > img, .sv-split > img, .mon-hero > img, .cover, .pd-media', 'rv-s']
  ];
  const seenEls = new Set();
  groups.forEach(([sel, extra]) => $$(sel).forEach(el => {
    if (seenEls.has(el) || el.closest('.hero, .sv-hero, .notice, .sheet, .chat, #qv')) return;
    seenEls.add(el);
    el.classList.add('rv'); if (extra) el.classList.add(extra);
    const sibs = [...el.parentElement.children].filter(x => x.matches(sel));
    el.style.setProperty('--i', Math.min(sibs.indexOf(el), 7) % 8);
  }));
  $$('.notice-in > *').forEach((el, i) => el.style.setProperty('--i', i));

  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    const el = e.target;
    el.classList.add('in'); io.unobserve(el);
    /* hand the element back to its own hover styles once it has arrived */
    setTimeout(() => el.classList.remove('rv', 'rv-s', 'in'), 1800);
  }), { rootMargin: '0px 0px -8% 0px', threshold: .08 });
  $$('.rv').forEach(el => io.observe(el));

  /* products added later by the shop filter appear without waiting */
  const grid = document.getElementById('grid');
  if (grid) new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
    if (n.nodeType === 1 && n.classList.contains('pc')) { n.classList.add('rv'); requestAnimationFrame(() => n.classList.add('in')); }
  }))).observe(grid, { childList: true });
})();
