// Motion layer: split headings, cursor, magnetic buttons, tilt, parallax, prana particles, counters.
// Pure progressive enhancement; does nothing when the visitor prefers reduced motion.
(() => {
  const html = document.documentElement;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { html.classList.remove('intro'); return; }
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const fine = matchMedia('(pointer: fine)').matches;

  // end the intro veil and remember it for this session
  if (html.classList.contains('intro')) {
    sessionStorage.setItem('medhhIntro', '1');
    setTimeout(() => html.classList.remove('intro'), 2300);
  }

  /* ---------- in-view observer shared by several effects ---------- */
  const seen = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in'); seen.unobserve(e.target);
    e.target.dispatchEvent(new Event('inview'));
  }), { threshold: .18, rootMargin: '0px 0px -40px 0px' });

  /* ---------- split headings into words ---------- */
  const split = el => {
    let i = 0;
    const walk = node => [...node.childNodes].forEach(n => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) return frag.append(part);
          const w = document.createElement('span'); w.className = 'w';
          const inner = document.createElement('span'); inner.textContent = part; inner.style.setProperty('--i', i++);
          w.append(inner); frag.append(w);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
    });
    walk(el);
    el.classList.add('words');
    el.setAttribute('aria-label', el.textContent.replace(/\s+/g, ' ').trim());
    seen.observe(el);
  };
  $$('.hero h1, .shop-hero h1, .page-hero h1, .section-head h2, .breathe h2, .journey h2, .contact h2, .shiv h2, .cta-band h2, .about-body h2').forEach(split);

  /* ---------- scroll: progress bar, hero parallax, marquee velocity ---------- */
  const bar = Object.assign(document.createElement('div'), { className: 'progress' });
  document.body.append(bar);
  const heroArt = $('.hero-art'), wm = $('.hero-watermark'), track = $('.marquee-track');
  let lastY = scrollY, vel = 0, ticking = false;
  const onScroll = () => {
    const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
    bar.style.setProperty('--p', max > 0 ? (y / max).toFixed(4) : 0);
    if (heroArt && y < innerHeight * 1.2) { heroArt.style.setProperty('--sy', y * .08 + 'px'); wm?.style.setProperty('--wy', y * .25 + 'px'); }
    vel = Math.min(6, Math.abs(y - lastY) / 12); lastY = y;
    ticking = false;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();
  if (track) {
    const anim = track.getAnimations()[0];
    const loop = () => { vel *= .92; if (anim) anim.playbackRate = 1 + vel; requestAnimationFrame(loop); };
    loop();
  }

  /* ---------- hero follows the mouse ---------- */
  if (heroArt && fine) {
    $('.hero').addEventListener('pointermove', e => {
      const x = (e.clientX / innerWidth - .5) * 24, y = (e.clientY / innerHeight - .5) * 18;
      heroArt.style.setProperty('--mx', x + 'px'); heroArt.style.setProperty('--my', y + 'px');
    });
  }

  /* ---------- cursor ---------- */
  if (fine) {
    const c = Object.assign(document.createElement('div'), { className: 'cursor' });
    document.body.append(c);
    let tx = 0, ty = 0, cx = 0, cy = 0;
    addEventListener('pointermove', e => { tx = e.clientX; ty = e.clientY; c.classList.add('on'); }, { passive: true });
    document.addEventListener('pointerleave', () => c.classList.remove('on'));
    const follow = () => { cx += (tx - cx) * .2; cy += (ty - cy) * .2; c.style.transform = `translate3d(${cx}px,${cy}px,0)`; requestAnimationFrame(follow); };
    follow();
    document.addEventListener('pointerover', e => {
      c.classList.toggle('big', !!e.target.closest('a, button, summary, .pc, .ck, select, input'));
      c.classList.toggle('dark', !!e.target.closest('.breathe, .journey, .stones, .shiv, .footer, .marquee, .path-feature, .voice:nth-child(3n+2)'));
    });
  }

  /* ---------- magnetic buttons ---------- */
  if (fine) $$('.btn, .nav-cta, .circle-btn').forEach(b => {
    b.addEventListener('pointermove', e => {
      const r = b.getBoundingClientRect();
      b.style.setProperty('--bx', (e.clientX - r.left - r.width / 2) * .25 + 'px');
      b.style.setProperty('--by', (e.clientY - r.top - r.height / 2) * .35 + 'px');
    });
    b.addEventListener('pointerleave', () => { b.style.setProperty('--bx', '0px'); b.style.setProperty('--by', '0px'); });
  });

  /* ---------- tilt + light on cards ---------- */
  if (fine) $$('.pc, .product, .path, .mv > div, .sr').forEach(card => {
    card.classList.add('tilt');
    card.addEventListener('pointermove', e => {
      const r = card.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
      card.classList.add('tilting');
      card.style.setProperty('--ry', (px - .5) * 8 + 'deg'); card.style.setProperty('--rx', (.5 - py) * 8 + 'deg');
      card.style.setProperty('--gx', px * 100 + '%'); card.style.setProperty('--gy', py * 100 + '%');
    });
    card.addEventListener('pointerleave', () => { card.classList.remove('tilting'); card.style.setProperty('--rx', '0deg'); card.style.setProperty('--ry', '0deg'); });
  });

  /* ---------- staggered grids and masked images ---------- */
  $$('.grid, .paths, .products, .posts, .intent-grid, .stone-row').forEach(g => {
    g.classList.add('stagger');
    [...g.children].forEach(ch => { ch.classList.remove('reveal'); seen.observe(ch); });
    const io = new MutationObserver(() => [...g.children].forEach(ch => ch.hidden || ch.classList.add('in')));
    io.observe(g, { childList: true }); // filtered/sorted shop cards appear immediately
  });
  $$('.grid').forEach(g => {
    let n = 0; g.addEventListener('inview', () => {}, true);
    [...g.children].forEach(ch => ch.style.transitionDelay = (n++ % 4) * 70 + 'ms');
  });
  $$('.post-img, .journey-img, .specialty-img, .pd-main, .post-cover, .path-img, .ws-photo, .about-photo').forEach(el => { el.classList.add('mask-in'); seen.observe(el); });

  /* ---------- count-up numbers ---------- */
  $$('.ws-days').forEach(el => {
    const num = el.firstChild, target = parseInt(num.textContent, 10);
    if (!target) return;
    num.textContent = '0';
    seen.observe(el);
    el.addEventListener('inview', () => {
      const t0 = performance.now(), dur = 1100 + target * 25;
      const step = t => { const k = Math.min(1, (t - t0) / dur); num.textContent = Math.round(target * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }, { once: true });
  });

  /* ---------- chakra spine height for the rising light ---------- */
  const spine = $('#spine');
  if (spine) spine.style.setProperty('--spine-h', spine.offsetHeight + 'px');

  /* ---------- prana particles that follow the breath ---------- */
  const stage = $('.breath-stage'), orb = $('#orb');
  if (stage && orb) {
    const cv = document.createElement('canvas'), ctx = cv.getContext('2d');
    stage.prepend(cv);
    const dpr = Math.min(2, devicePixelRatio || 1);
    let W, H, running = false;
    const size = () => { W = cv.width = cv.offsetWidth * dpr; H = cv.height = cv.offsetHeight * dpr; };
    size(); addEventListener('resize', size);
    const P = Array.from({ length: 140 }, () => ({ a: Math.random() * Math.PI * 2, r: .2 + Math.random() * .8, s: .4 + Math.random() * 1.6, v: (Math.random() - .5) * .004, h: Math.random() < .7 }));
    let R = .55; // radius factor the particles ease toward
    const draw = () => {
      if (!running) return;
      const phase = orb.classList.contains('inhale') ? 'in' : orb.classList.contains('hold') ? 'hold' : orb.classList.contains('exhale') ? 'out' : 'idle';
      const goal = { in: .16, hold: .16, out: .95, idle: .55 }[phase];
      R += (goal - R) * (phase === 'out' ? .012 : .02);
      ctx.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2, base = Math.min(W, H) / 2;
      for (const p of P) {
        p.a += p.v * (phase === 'hold' ? 3 : 1) + .0008;
        const rr = base * (R * .55 + p.r * R * .65);
        const x = cx + Math.cos(p.a) * rr, y = cy + Math.sin(p.a) * rr;
        ctx.beginPath(); ctx.arc(x, y, p.s * dpr, 0, Math.PI * 2);
        ctx.fillStyle = p.h ? `rgba(240,162,79,${.25 + p.r * .5})` : `rgba(244,238,227,${.15 + p.r * .35})`;
        ctx.fill();
      }
      requestAnimationFrame(draw);
    };
    new IntersectionObserver(([e]) => { running = e.isIntersecting; if (running) requestAnimationFrame(draw); }).observe(stage);
  }

  /* ---------- lotus petals drifting through the contact band ---------- */
  const band = $('.contact');
  if (band) {
    for (let i = 0; i < 12; i++) {
      const p = Object.assign(document.createElement('span'), { className: 'petal' });
      p.style.cssText = `left:${Math.random() * 100}%;animation-duration:${9 + Math.random() * 9}s;animation-delay:${-Math.random() * 15}s;--dx:${(Math.random() - .5) * 200}px;transform:scale(${.6 + Math.random() * .8})`;
      band.prepend(p);
    }
  }
})();
