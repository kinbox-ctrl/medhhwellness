// Ambient tanpura-style drone synthesised with Web Audio (no audio files). Off until the visitor asks.
(() => {
  const btn = document.getElementById('ambBtn');
  if (!btn || !window.AudioContext) return;
  let ctx, master, nodes = [];

  function start() {
    ctx ??= new AudioContext();
    master = ctx.createGain(); master.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
    master.connect(lp).connect(ctx.destination);
    // Sa (C#3) with Pa, upper Sa and lower Sa, as on a tanpura; slight detune for warmth
    const notes = [[138.6, .22], [207.7, .12], [277.2, .1], [69.3, .16], [139.1, .08]];
    nodes = notes.map(([f, v], i) => {
      const o = ctx.createOscillator(), g = ctx.createGain(), lfo = ctx.createOscillator(), lg = ctx.createGain();
      o.type = i === 3 ? 'sine' : 'triangle'; o.frequency.value = f;
      g.gain.value = v;
      lfo.frequency.value = .05 + i * .03; lg.gain.value = v * .6; // slow swell, like plucked strings blooming
      lfo.connect(lg).connect(g.gain);
      o.connect(g).connect(master); o.start(); lfo.start();
      return [o, lfo];
    });
    master.gain.linearRampToValueAtTime(.35, ctx.currentTime + 3);
  }
  function stop() {
    if (!ctx) return;
    const t = ctx.currentTime, old = nodes, m = master;
    m.gain.cancelScheduledValues(t); m.gain.setValueAtTime(m.gain.value, t); m.gain.linearRampToValueAtTime(0, t + 1.5);
    setTimeout(() => { old.flat().forEach(n => n.stop()); m.disconnect(); }, 1600);
  }
  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', on);
    btn.setAttribute('aria-label', on ? 'Stop ambient sound' : 'Play ambient tanpura sound');
    on ? (ctx?.resume(), start()) : stop();
  });
})();
