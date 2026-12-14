(() => {
  const $ = (s, r = document) => r.querySelector(s);


  /* nav: shadow on scroll + mobile menu */
  const nav = $('.nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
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
  }));

  /* breathing guide: 4 in, 4 hold, 6 out, 5 rounds (~70s) */
  if ($('#breathBtn')) {
  const orb = $('#orb'), label = $('#breathLabel'), btn = $('#breathBtn'), count = $('#breathCount');
  const phases = [['inhale', 'breathe in', 4], ['hold', 'hold', 4], ['exhale', 'let go', 6]];
  const ROUNDS = 5;
  let timer = null, running = false;
  const stop = msg => {
    clearTimeout(timer); running = false;
    orb.className = 'orb'; label.textContent = 'ready';
    btn.textContent = 'Start again'; count.textContent = msg || '';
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
    { sk: 'लं', name: 'Muladhara', n: 4, y: 'sq', en: 'Root · Earth', c: '#c0392b', d: 'Governs how safe and secure you feel. A balanced root lets you connect profoundly with nature, feel grounded and move with the ebb and flow of life.' },
    { sk: 'वं', name: 'Swadhisthana', n: 6, y: 'moon', en: 'Sacral · Water', c: '#e67e22', d: 'Closely tied to creativity, emotion and reproduction. Balancing this centre invites flow and abundance into life.' },
    { sk: 'रं', name: 'Manipura', n: 10, y: 'tri', en: 'Solar Plexus · Fire', c: '#d4a017', d: 'The seat of personal power, self-esteem and purpose. In balance, it helps you hold the spiritual and material worlds together.' },
    { sk: 'यं', name: 'Anahata', n: 12, y: 'hex', en: 'Heart · Air', c: '#4f8a4a', d: 'The centre of unconditional love, compassion and forgiveness, for yourself and for others.' },
    { sk: 'हं', name: 'Vishuddha', n: 16, y: 'circ', en: 'Throat · Ether', c: '#2e86c1', d: 'Associated with speaking up and expressing yourself, and with hearing and being heard.' },
    { sk: 'ॐ', name: 'Ajna', n: 2, y: 'tri', en: 'Third Eye · Light', c: '#4b3f9e', d: 'The centre of intuition, perception, awareness and spiritual communication.' },
    { sk: 'ॐ', name: 'Sahasrara', n: 24, y: 'ring', en: 'Crown · Consciousness', c: '#8e44ad', d: 'The pursuit of spiritual peace and connection to higher consciousness: the thousand-petalled lotus.' }
  ];
  /* the traditional chakra emblem: a lotus with the right number of petals, its yantra and seed syllable */
  const emblem = k => {
    const w = Math.min(11, 96 / k.n), petal = `M0,-33 C${w},-41 ${w},-52 0,-58 C${-w},-52 ${-w},-41 0,-33Z`;
    const ring = (n, off, sc) => Array.from({ length: n }, (_, i) => `<path d="${petal}" transform="rotate(${off + i * 360 / n}) scale(${sc})"/>`).join('');
    const y = {
      sq: '<rect x="-19" y="-19" width="38" height="38"/>',
      moon: '<path d="M-21,2 A21,21 0 0 0 21,2 A24,15 0 0 1 -21,2Z"/>',
      tri: '<path d="M-21,-12 L21,-12 L0,24Z"/>',
      hex: '<path d="M0,-25 L21.6,12.5 L-21.6,12.5Z"/><path d="M0,25 L21.6,-12.5 L-21.6,-12.5Z"/>',
      circ: '<path d="M-22,-13 L22,-13 L0,25Z"/><circle r="11" cy="-1"/>',
      ring: '<circle r="20"/>'
    }[k.y];
    return `<svg viewBox="-62 -62 124 124" role="img" aria-label="${k.name} chakra symbol" style="color:${k.c}">
      <g class="petals" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="1.2">${ring(k.n, k.n === 2 ? 90 : 0, 1)}${k.n > 20 ? ring(k.n, 7.5, .8) : ''}</g>
      <circle r="31" fill="#fff" fill-opacity=".7" stroke="currentColor" stroke-width="1.4"/>
      <g fill="none" stroke="currentColor" stroke-width="1.1" opacity=".55">${y}</g>
      <text y="7" text-anchor="middle" font-size="19" fill="currentColor" font-family="'Tiro Devanagari Hindi', serif">${k.sk}</text></svg>`;
  };
  const spine = $('#spine'), card = $('#chakraCard'), sym = $('#cSym');
  if (spine) {
  const show = i => {
    const k = chakras[i];
    spine.querySelectorAll('.ck').forEach((b, j) => { b.setAttribute('aria-selected', j === i); b.tabIndex = j === i ? 0 : -1; });
    card.style.setProperty('--cc', k.c);
    if (sym) { sym.innerHTML = emblem(k); sym.classList.remove('swap'); void sym.offsetWidth; sym.classList.add('swap'); }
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
