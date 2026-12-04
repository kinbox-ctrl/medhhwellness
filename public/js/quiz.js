// Dosha quiz: seven questions → Vata / Pitta / Kapha profile with food, practice and crystal guidance.
(() => {
  const root = document.getElementById('quiz');
  if (!root) return;
  const stones = JSON.parse(document.getElementById('doshaStones').textContent);
  const WA = '919108606669';

  const Q = [
    ['Your natural body frame is…', ['Light and slender; I find it hard to gain weight', 'Medium and athletic; weight stays fairly steady', 'Broad and sturdy; I gain weight easily']],
    ['Your skin tends to be…', ['Dry, thin or cool to the touch', 'Warm, sensitive, prone to redness', 'Smooth, soft and slightly oily']],
    ['Your appetite and digestion…', ['Irregular: sometimes hungry, sometimes not', 'Strong and sharp; I get irritable if I skip meals', 'Slow and steady; I can skip meals easily']],
    ['Under stress, you tend to feel…', ['Anxious, scattered, overthinking', 'Irritated, impatient, intense', 'Withdrawn, heavy, wanting to retreat']],
    ['Your sleep is usually…', ['Light and easily broken', 'Moderate; I wake up alert', 'Deep and long; hard to get out of bed']],
    ['The weather you enjoy least…', ['Cold, dry and windy days', 'Hot, humid summer afternoons', 'Damp, grey and chilly days']],
    ['Your way of moving through life…', ['Quick, creative, full of ideas', 'Focused, driven, goal-oriented', 'Calm, patient, nurturing']],
  ];
  const D = {
    vata: { name: 'Vata', deva: 'वात', el: 'Air + Ether', c: '#8fb4d6', b: '#4d6f99',
      about: 'Creative, quick and full of movement. When balanced you are inspired and expressive; out of balance you may feel anxious, dry or ungrounded.',
      food: ['Warm, cooked, moist meals: kitchari, soups, stews', 'Sweet, sour and salty tastes; ghee and sesame oil', 'Regular mealtimes; reduce raw, cold and dry foods'],
      practice: ['Slow, grounding Hatha yoga', 'Nadi Shodhana (alternate-nostril breathing)', 'Yoga Nidra and early, regular sleep'] },
    pitta: { name: 'Pitta', deva: 'पित्त', el: 'Fire + Water', c: '#e9a07a', b: '#b5563a',
      about: 'Sharp, focused and warm-hearted. When balanced you lead with clarity; out of balance you may run hot, critical or inflamed.',
      food: ['Cooling foods: cucumber, coconut, leafy greens, sweet fruit', 'Sweet, bitter and astringent tastes', 'Ease off chilli, fried food, alcohol and excess caffeine'],
      practice: ['Moon-salutations and non-competitive flow', 'Sheetali & Sheetkari (cooling breaths)', 'Loving-kindness meditation'] },
    kapha: { name: 'Kapha', deva: 'कफ', el: 'Earth + Water', c: '#8fbf8a', b: '#3f7a4f',
      about: 'Steady, loyal and deeply calm. When balanced you are strong and nurturing; out of balance you may feel heavy, sluggish or stuck.',
      food: ['Light, warm, spiced meals: ginger, pepper, turmeric', 'Pungent, bitter and astringent tastes', 'Reduce heavy dairy, sweets and late dinners'],
      practice: ['Energising Ashtanga Vinyasa or sun-salutations', 'Kapalbhati & Bhastrika (heating breaths)', 'Morning movement before sunrise'] },
  };
  const KEYS = ['vata', 'pitta', 'kapha'];
  const ans = [];
  let step = 0;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function question() {
    const [title, opts] = Q[step];
    root.innerHTML = `<div class="q-card">
      <div class="q-progress">${Q.map((_, i) => `<i class="${i < step ? 'done' : ''}"></i>`).join('')}</div>
      <p class="q-step">Question ${step + 1} of ${Q.length}</p>
      <h2 class="q-title">${title}</h2>
      <div class="q-opts" role="group" aria-label="${esc(title)}">${opts.map((o, i) => `<button class="q-opt${ans[step] === i ? ' picked' : ''}" data-i="${i}"><b>${'abc'[i]}</b>${esc(o)}</button>`).join('')}</div>
      <div class="q-nav">${step ? '<button data-back>← Back</button>' : '<span></span>'}<span class="q-step">${Math.round(step / Q.length * 100)}%</span></div>
    </div>`;
    root.querySelector('.q-opt')?.focus({ preventScroll: true });
  }

  function result() {
    const score = KEYS.map((k, i) => ans.filter(a => a === i).length);
    const total = score.reduce((a, b) => a + b, 0);
    const order = KEYS.map((k, i) => [k, score[i]]).sort((a, b) => b[1] - a[1]);
    const [lead, second] = order;
    const dual = second[1] >= lead[1] - 1 && second[1] > 0;
    const d = D[lead[0]];
    const label = dual ? `${d.name}–${D[second[0]].name}` : d.name;
    const msg = `Namaste Medhh 🙏 I took the Dosha quiz and my result is ${label} (Vata ${score[0]}/${total}, Pitta ${score[1]}/${total}, Kapha ${score[2]}/${total}). I would like a Vedic nutrition consultation.`;
    root.innerHTML = `<div class="result q-card">
      <div class="r-top">
        <div class="r-orb" style="--a:${d.c};--b:${d.b}">${d.deva}</div>
        <div><p class="q-step">Your constitution leans</p><h2>${label}</h2><p class="muted">${d.el}${dual ? ` with a strong ${D[second[0]].name} influence` : ''}</p></div>
      </div>
      <p>${d.about}</p>
      <div class="r-bars">${KEYS.map((k, i) => `<div class="r-bar"><b>${D[k].name}</b><span><i style="--c:${D[k].b}" data-w="${Math.round(score[i] / total * 100)}"></i></span><small>${Math.round(score[i] / total * 100)}%</small></div>`).join('')}</div>
      <div class="r-grid">
        <div><h4>Nourish with</h4><ul>${d.food.map(f => `<li>${f}</li>`).join('')}</ul></div>
        <div><h4>Practise</h4><ul>${d.practice.map(f => `<li>${f}</li>`).join('')}</ul></div>
        <div><h4>Daily rhythm</h4><ul><li>Wake with the sun; a glass of warm water</li><li>Main meal at midday, when Agni is strongest</li><li>Screens off an hour before sleep</li></ul></div>
      </div>
      ${stones[lead[0]]?.length ? `<div><h4 class="q-step" style="margin-bottom:12px">Stones that balance ${d.name}</h4><div class="r-stones">${stones[lead[0]].map(s => `<a href="/product/${s.s}/"><span class="gem" style="--a:${s.a};--b:${s.b}"></span>${esc(s.n)}</a>`).join('')}</div></div>` : ''}
      <div class="r-cta">
        <a class="btn btn-solid" target="_blank" rel="noopener" href="https://wa.me/${WA}?text=${encodeURIComponent(msg)}">Book a Vedic nutrition consult</a>
        <button class="btn btn-ghost" data-share>Share my result</button>
        <button class="btn btn-ghost" data-restart>Retake</button>
      </div>
      <p class="disclaimer">This quiz is a gentle introduction, not a diagnosis. A full Prakriti–Vikriti assessment with Monica looks at your current imbalances, digestion (Agni) and lifestyle.</p>
    </div>`;
    requestAnimationFrame(() => setTimeout(() => root.querySelectorAll('.r-bar i').forEach(i => (i.style.width = i.dataset.w + '%')), 60));
    root.querySelector('[data-share]').addEventListener('click', async e => {
      const text = `My Ayurvedic constitution leans ${label} ✦ Find yours with the Medhh Dosha quiz`;
      try { if (navigator.share) await navigator.share({ title: 'My dosha', text, url: location.href }); else { await navigator.clipboard.writeText(`${text}: ${location.href}`); e.target.textContent = 'Link copied ✓'; } } catch {}
    });
    try { localStorage.setItem('medhhDosha', JSON.stringify({ label, score })); } catch {}
    root.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  root.addEventListener('click', e => {
    const o = e.target.closest('.q-opt');
    if (o) {
      ans[step] = +o.dataset.i; o.classList.add('picked');
      setTimeout(() => { step++; step < Q.length ? question() : result(); }, 260);
    }
    if (e.target.closest('[data-back]')) { step--; question(); }
    if (e.target.closest('[data-restart]')) { ans.length = 0; step = 0; question(); }
  });
  root.addEventListener('keydown', e => { if (/^[1-3abc]$/i.test(e.key) && root.querySelector('.q-opts')) root.querySelectorAll('.q-opt')['abc'.indexOf(e.key.toLowerCase()) >= 0 ? 'abc'.indexOf(e.key.toLowerCase()) : +e.key - 1]?.click(); });
  question();
})();
