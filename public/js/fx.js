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

  /* chakras: step through them on their own; a click pauses for a few seconds, then it carries on */
  const spine = document.getElementById('spine');
  if (spine && !reduced) {
    let i = 3, seen = true, hold = 0;
    const btns = () => [...spine.children];
    spine.addEventListener('click', e => {
      const n = btns().indexOf(e.target.closest('.ck'));
      if (n >= 0) i = n;
      if (e.isTrusted) hold = Date.now() + 5000;
    });
    spine.addEventListener('keydown', () => { hold = Date.now() + 7000; });
    if ('IntersectionObserver' in window) new IntersectionObserver(es => { seen = es[0].isIntersecting; }, { threshold: 0 }).observe(spine);
    setInterval(() => {
      const all = btns();
      if (!seen || !all.length || Date.now() < hold) return;
      i = (i + 1) % all.length;
      all[i].click();
    }, 3200);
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

/* leaves lean away from the pointer */
(function () {
  if (!document.documentElement.classList.contains('fx') || !matchMedia('(hover: hover)').matches) return;
  var leaves = [].slice.call(document.querySelectorAll('.leafy'));
  if (!leaves.length) return;
  var queued = false, px = 0, py = 0;
  addEventListener('pointermove', function (e) {
    px = e.clientX; py = e.clientY;
    if (queued) return; queued = true;
    requestAnimationFrame(function () {
      queued = false;
      leaves.forEach(function (el) {
        var r = el.getBoundingClientRect();
        if (r.bottom < -200 || r.top > innerHeight + 200) return;
        var dx = px - (r.left + r.width / 2), dy = py - (r.top + r.height / 2);
        var d = Math.sqrt(dx * dx + dy * dy) || 1, f = Math.max(0, 1 - d / 420);
        el.style.setProperty('--lx', (-dx / d * 22 * f).toFixed(1) + 'px');
        el.style.setProperty('--ly', (-dy / d * 14 * f).toFixed(1) + 'px');
        el.style.setProperty('--lr', ((dx > 0 ? -1 : 1) * 5 * f).toFixed(2) + 'deg');
      });
    });
  }, { passive: true });
})();

/* member dashboard: arrows for the upcoming-session banners */
(() => {
  const track = document.querySelector('.evb-track');
  if (!track) return;
  const arrows = [...document.querySelectorAll('.evb-arrow')];
  const sync = () => {
    const max = track.scrollWidth - track.clientWidth - 2;
    arrows.forEach(a => { a.disabled = a.dataset.dir < 0 ? track.scrollLeft <= 2 : track.scrollLeft >= max; });
    if (max <= 0) arrows.forEach(a => { a.hidden = true; });
  };
  arrows.forEach(a => a.addEventListener('click', () => {
    const card = track.querySelector('.evb-card');
    track.scrollBy({ left: Number(a.dataset.dir) * ((card?.offsetWidth || 320) + 16) });
  }));
  track.addEventListener('scroll', () => requestAnimationFrame(sync), { passive: true });
  addEventListener('resize', sync);
  sync();
})();
