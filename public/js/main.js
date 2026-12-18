(() => {
  const $ = (s, r = document) => r.querySelector(s);


  /* nav: shadow on scroll + mobile menu */
  const nav = $('.nav');
  const onScroll = () => nav.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  const burger = $('#burger'), links = $('#navLinks');
  const setMenu = open => {
    // the moving bar above the header pushes it down, so start the menu at the header's real bottom edge
    if (open) links.style.top = burger.closest('.nav').getBoundingClientRect().bottom + 'px';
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
  /* soft breath sound (shaped noise) and a calm spoken cue */
  let ac = null, breathGain = null, breathFilter = null;
  const audioOn = () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ac) {
      ac = new AC();
      const len = ac.sampleRate * 2, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; d[i] = last * 3.2 + w * 0.05; }
      const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
      breathFilter = ac.createBiquadFilter(); breathFilter.type = 'bandpass'; breathFilter.Q.value = 0.7; breathFilter.frequency.value = 400;
      breathGain = ac.createGain(); breathGain.gain.value = 0;
      src.connect(breathFilter); breathFilter.connect(breathGain); breathGain.connect(ac.destination); src.start();
    }
    if (ac.state === 'suspended') ac.resume();
  };
  const breathSound = (cls, secs) => {
    if (!ac) return;
    const t = ac.currentTime, g = breathGain.gain, f = breathFilter.frequency;
    g.cancelScheduledValues(t); f.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t); f.setValueAtTime(f.value, t);
    if (cls === 'inhale') { g.linearRampToValueAtTime(0.16, t + secs * 0.8); g.linearRampToValueAtTime(0.03, t + secs); f.linearRampToValueAtTime(1300, t + secs); }
    else if (cls === 'exhale') { g.linearRampToValueAtTime(0.2, t + 0.7); g.linearRampToValueAtTime(0, t + secs); f.setValueAtTime(900, t); f.exponentialRampToValueAtTime(260, t + secs); }
    else { g.linearRampToValueAtTime(0, t + 0.5); }
  };
  let voice = null;
  const pickVoice = () => {
    if (!('speechSynthesis' in window)) return;
    const vs = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang));
    voice = vs.find(v => /natural|aria|jenny|sonia|neerja|samantha|female|zira|google uk english female/i.test(v.name)) || vs[0] || null;
  };
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.addEventListener('voiceschanged', pickVoice); }
  const say = txt => {
    if (!('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(txt);
    if (voice) u.voice = voice;
    u.rate = 0.72; u.pitch = 0.9; u.volume = 0.75;
    speechSynthesis.speak(u);
  };
  const cues = { inhale: 'Breathe in', hold: 'Hold', exhale: 'And slowly, breathe out' };
  const stop = msg => {
    clearTimeout(timer); running = false;
    breathSound('hold', 0); if ('speechSynthesis' in window) speechSynthesis.cancel();
    orb.className = 'orb'; label.textContent = 'ready';
    btn.textContent = 'Start again'; count.textContent = msg || '';
  };
  const run = (round, p) => {
    if (round > ROUNDS) { stop('Beautiful. Notice how you feel. ॐ'); say('Beautiful. Notice how you feel.'); return; }
    const [cls, txt, secs] = phases[p];
    orb.className = 'orb ' + cls; label.textContent = txt;
    count.textContent = `Breath ${round} of ${ROUNDS}`;
    breathSound(cls, secs); say(cues[cls]);
    timer = setTimeout(() => p === 2 ? run(round + 1, 0) : run(round, p + 1), secs * 1000);
  };
  btn.addEventListener('click', () => {
    if (running) return stop('Paused. Come back whenever you like.');
    running = true; btn.textContent = 'Pause'; audioOn(); run(1, 0);
  });
  }

  /* chakra explorer */
  const chakras = [
    { sk: 'लं', name: 'Muladhara', f: 'Grounding', n: 4, y: 'sq', en: 'Root · Earth', c: '#e02626', d: 'Governs how safe and secure you feel. A balanced root lets you connect profoundly with nature, feel grounded and move with the ebb and flow of life.' },
    { sk: 'वं', name: 'Swadhisthana', f: 'Creativity', n: 6, y: 'moon', en: 'Sacral · Water', c: '#ef7d00', d: 'Closely tied to creativity, emotion and reproduction. Balancing this centre invites flow and abundance into life.' },
    { sk: 'रं', name: 'Manipura', f: 'Personal power', n: 10, y: 'tri', en: 'Solar Plexus · Fire', c: '#e9b400', d: 'The seat of personal power, self-esteem and purpose. In balance, it helps you hold the spiritual and material worlds together.' },
    { sk: 'यं', name: 'Anahata', f: 'Compassion', n: 12, y: 'hex', en: 'Heart · Air', c: '#6aa832', d: 'The centre of unconditional love, compassion and forgiveness, for yourself and for others.' },
    { sk: 'हं', name: 'Vishuddha', f: 'Expression', n: 16, y: 'circ', en: 'Throat · Ether', c: '#1e9bf0', d: 'Associated with speaking up and expressing yourself, and with hearing and being heard.' },
    { sk: 'ॐ', name: 'Ajna', f: 'Intuition', n: 2, y: 'tri', en: 'Third Eye · Light', c: '#6a4fc9', d: 'The centre of intuition, perception, awareness and spiritual communication.' },
    { sk: 'ॐ', name: 'Sahasrara', f: 'Inner peace', n: 24, y: 'ring', en: 'Crown · Consciousness', c: '#9b27b0', d: 'The pursuit of spiritual peace and connection to higher consciousness: the thousand-petalled lotus.' }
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
    return `<svg viewBox="-64 -64 128 128" role="img" aria-label="${k.name} chakra symbol" style="color:${k.c}">
      <g class="orbit" fill="none" stroke="currentColor"><circle r="59.5" stroke-width="1" stroke-dasharray="0.4 2.6" stroke-linecap="round"/><path d="M0,-62 l2,2.5 -2,2.5 -2,-2.5Z M0,62 l2,-2.5 -2,-2.5 -2,2.5Z" fill="currentColor" stroke="none"/></g>
      <g class="petals" fill="currentColor" fill-opacity=".5" stroke="currentColor" stroke-width="1.4">${ring(k.n, k.n === 2 ? 90 : 0, 1)}${k.n > 20 ? ring(k.n, 7.5, .8) : ''}</g>
      <circle r="31" fill="#fffaf0" fill-opacity=".94" stroke="currentColor" stroke-width="1.8"/><circle r="27" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="0.4 2.4" stroke-linecap="round"/>
      <g fill="none" stroke="currentColor" stroke-width="1.1" opacity=".55">${y}</g>
      <text y="7" text-anchor="middle" font-size="19" fill="currentColor" font-family="'Tiro Devanagari Hindi', serif">${k.sk}</text></svg>`;
  };
  const spine = $('#spine'), card = $('#chakraCard'), sym = $('#cSym');
  if (spine) {
  const show = i => {
    const k = chakras[i];
    spine.querySelectorAll('.ck').forEach((b, j) => { b.setAttribute('aria-selected', j === i); b.tabIndex = j === i ? 0 : -1; });
    card.style.setProperty('--cc', k.c);
    if (sym) { sym.innerHTML = `<img src="/img/chakra/${i + 1}.svg" alt="${k.name} chakra symbol" width="700" height="700">`; sym.classList.remove('swap'); void sym.offsetWidth; sym.classList.add('swap'); }
    $('#cSk').textContent = k.sk; $('#cName').textContent = k.name; const parts = k.en.split(' · '); $('#cEn').textContent = parts[0] + ' chakra'; if ($('#cEl')) { $('#cEl').textContent = parts[1]; $('#cFo').textContent = k.f; } $('#cDesc').textContent = k.d;
    card.classList.remove('swap'); void card.offsetWidth; card.classList.add('swap');
  };
  chakras.forEach((k, i) => {
    const b = document.createElement('button');
    b.className = 'ck'; b.style.setProperty('--c', k.c);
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

// A product photo that fails to load shows the soft placeholder instead of a broken image.
(() => {
  const swap = img => {
    if (img.dataset.fb) return; img.dataset.fb = 1;
    const s = document.createElement('span'); s.className = 'gem'; s.setAttribute('aria-hidden', 'true');
    img.replaceWith(s);
  };
  const scan = () => document.querySelectorAll('.pc-img img, .product-media img').forEach(img => {
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) swap(img);
    else img.addEventListener('error', () => swap(img), { once: true });
  });
  scan(); document.addEventListener('DOMContentLoaded', scan);
})();
