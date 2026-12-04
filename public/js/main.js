(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;


  /* nav: shadow on scroll + mobile menu */
  const nav = $('.nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 30 || nav.classList.contains('solid'));
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  const burger = $('#burger'), links = $('#navLinks');
  const setMenu = open => {
    links.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', open);
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    document.body.style.overflow = open ? 'hidden' : '';
  };
  burger.addEventListener('click', () => setMenu(!links.classList.contains('open')));
  links.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

  /* practice corner tabs */
  const tabs = document.querySelectorAll('.pc-tabs [role="tab"]');
  tabs.forEach(t => t.addEventListener('click', () => {
    tabs.forEach(x => {
      const on = x === t;
      x.setAttribute('aria-selected', on);
      document.getElementById(x.getAttribute('aria-controls')).hidden = !on;
    });
    const spine = $('#spine');
    if (spine) spine.style.setProperty('--spine-h', spine.offsetHeight + 'px');
  }));

  /* back to top */
  const up = Object.assign(document.createElement('button'), { className: 'to-top', textContent: '↑', ariaLabel: 'Back to top' });
  up.addEventListener('click', () => scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }));
  document.body.append(up);
  addEventListener('scroll', () => up.classList.toggle('show', scrollY > innerHeight * 1.2), { passive: true });

  /* reveal on scroll */
  const io = new IntersectionObserver(entries => {
    entries.forEach(en => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { threshold: .12, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('.reveal').forEach((el, i) => {
    el.style.transitionDelay = (i % 4) * 80 + 'ms';
    io.observe(el);
  });

  /* breathing guide: 4 in, 4 hold, 6 out, 5 rounds (~70s) */
  if ($('#breathBtn')) {
  const orb = $('#orb'), label = $('#breathLabel'), btn = $('#breathBtn'), count = $('#breathCount');
  const phases = [['inhale', 'breathe in', 4], ['hold', 'hold', 4], ['exhale', 'let go', 6]];
  const ROUNDS = 5;
  let timer = null, running = false;
  const stop = msg => {
    clearTimeout(timer); running = false;
    orb.className = 'orb'; label.textContent = 'ready';
    btn.textContent = 'Begin again'; count.textContent = msg || '';
  };
  const run = (round, p) => {
    if (round > ROUNDS) return stop('Beautiful. Notice how you feel. ॐ');
    const [cls, txt, secs] = phases[p];
    orb.className = 'orb ' + cls; label.textContent = txt;
    count.textContent = `Breath ${round} of ${ROUNDS}`;
    timer = setTimeout(() => p === 2 ? run(round + 1, 0) : run(round, p + 1), secs * 1000);
  };
  btn.addEventListener('click', () => {
    if (running) return stop('Paused. Come back whenever you like.');
    running = true; btn.textContent = 'Pause'; run(1, 0);
  });
  }

  /* chakra explorer */
  const chakras = [
    { sk: 'लं', name: 'Muladhara', en: 'Root · Earth', c: '#c0392b', d: 'Governs how safe and secure you feel. A balanced root lets you connect profoundly with nature, feel grounded and move with the ebb and flow of life.' },
    { sk: 'वं', name: 'Swadhisthana', en: 'Sacral · Water', c: '#e67e22', d: 'Closely tied to creativity, emotion and reproduction. Balancing this centre invites flow and abundance into life.' },
    { sk: 'रं', name: 'Manipura', en: 'Solar Plexus · Fire', c: '#d4a017', d: 'The seat of personal power, self-esteem and purpose. In balance, it helps you hold the spiritual and material worlds together.' },
    { sk: 'यं', name: 'Anahata', en: 'Heart · Air', c: '#4f8a4a', d: 'The centre of unconditional love, compassion and forgiveness, for yourself and for others.' },
    { sk: 'हं', name: 'Vishuddha', en: 'Throat · Ether', c: '#2e86c1', d: 'Associated with speaking up and expressing yourself, and with hearing and being heard.' },
    { sk: 'ॐ', name: 'Ajna', en: 'Third Eye · Light', c: '#4b3f9e', d: 'The centre of intuition, perception, awareness and spiritual communication.' },
    { sk: '✺', name: 'Sahasrara', en: 'Crown · Consciousness', c: '#8e44ad', d: 'The pursuit of spiritual peace and connection to higher consciousness: the thousand-petalled lotus.' }
  ];
  const spine = $('#spine'), card = $('#chakraCard');
  if (spine) {
  const show = i => {
    const k = chakras[i];
    spine.querySelectorAll('.ck').forEach((b, j) => { b.setAttribute('aria-selected', j === i); b.tabIndex = j === i ? 0 : -1; });
    card.style.setProperty('--cc', k.c);
    $('#cSk').textContent = k.sk; $('#cName').textContent = k.name; $('#cEn').textContent = k.en; $('#cDesc').textContent = k.d;
    card.classList.remove('swap'); void card.offsetWidth; card.classList.add('swap');
  };
  chakras.forEach((k, i) => {
    const b = document.createElement('button');
    b.className = 'ck'; b.style.setProperty('--c', k.c); b.textContent = k.sk;
    b.setAttribute('role', 'tab'); b.setAttribute('aria-label', `${k.name}, ${k.en}`);
    b.addEventListener('click', () => show(i));
    b.addEventListener('keydown', e => {
      const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); const n = (i + d + 7) % 7; show(n); spine.children[n].focus(); }
    });
    spine.appendChild(b);
  });
  show(3);
  }

  /* rotating testimonials */
  const qs = [...document.querySelectorAll('.qs')];
  if (qs.length) {
    let qi = 0, qt;
    const go = d => { qs[qi].classList.remove('on'); qi = (qi + d + qs.length) % qs.length; qs[qi].classList.add('on'); $('#qCount').textContent = `${qi + 1} / ${qs.length}`; };
    const auto = () => { clearInterval(qt); if (!reduced) qt = setInterval(() => go(1), 7000); };
    $('#qPrev').addEventListener('click', () => { go(-1); auto(); });
    $('#qNext').addEventListener('click', () => { go(1); auto(); });
    $('#quotes').addEventListener('pointerenter', () => clearInterval(qt));
    $('#quotes').addEventListener('pointerleave', auto);
    auto();
  }

  /* testimonials carousel */
  const track = $('#voiceTrack');
  if (track) {
  const step = () => track.querySelector('.voice').offsetWidth + 22;
  $('#vPrev').addEventListener('click', () => track.scrollBy({ left: -step(), behavior: reduced ? 'auto' : 'smooth' }));
  $('#vNext').addEventListener('click', () => track.scrollBy({ left: step(), behavior: reduced ? 'auto' : 'smooth' }));
  }

  /* contact form → WhatsApp (no backend required) */
  const form = $('#form'), note = $('#formNote');
  if (form)
  form.addEventListener('submit', e => {
    e.preventDefault();
    let ok = true;
    ['name', 'contact'].forEach(n => {
      const f = form.elements[n]; const bad = !f.value.trim();
      f.classList.toggle('invalid', bad); if (bad) ok = false;
    });
    if (!ok) { note.textContent = 'Please share your name and a way to reach you.'; return; }
    const f = form.elements;
    const text = `Namaste Medhh 🙏\nName: ${f.name.value}\nContact: ${f.contact.value}\nInterested in: ${f.interest.value}` + (f.msg.value.trim() ? `\n\n${f.msg.value.trim()}` : '');
    note.textContent = 'Opening WhatsApp…';
    window.open('https://wa.me/919108606669?text=' + encodeURIComponent(text), '_blank', 'noopener');
  });
})();
