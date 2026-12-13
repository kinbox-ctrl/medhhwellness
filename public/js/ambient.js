// Ambient Om chanting, synthesised with Web Audio (no audio files). Off until the visitor asks.
// A small choir of low voices sings A-U-M through vocal-tract formant filters, takes a breath,
// and repeats, over a soft Sa drone, in a long temple-hall reverb.
(() => {
  const btn = document.getElementById('ambBtn');
  if (!btn || !window.AudioContext) return;
  const LABEL_ON = 'Stop Om chanting', LABEL_OFF = 'Play Om chanting';

  const CYCLE = 9.5;   // seconds per Om including the breath
  const BASE = 110;    // A2: a deep, steady chanting pitch
  // Formants [freq, gain] for F1-F3, per sound
  const VOWEL = {
    A: [[700, 1], [1150, .55], [2600, .18]],
    O: [[480, 1], [880, .45], [2500, .12]],
    U: [[320, 1], [760, .3], [2300, .07]],
    M: [[240, 1], [900, .04], [2200, .01]],
  };

  let ctx, master, bank, voiceBus, srcs = [], timer, next = 0;

  function impulse(seconds = 4) {
    const len = ctx.sampleRate * seconds, buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    return buf;
  }

  function build() {
    master = ctx.createGain(); master.gain.value = 0;
    const dry = ctx.createGain(); dry.gain.value = .55;
    const wet = ctx.createGain(); wet.gain.value = .6;
    const verb = ctx.createConvolver(); verb.buffer = impulse();
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    master.connect(lp); lp.connect(dry).connect(ctx.destination); lp.connect(verb).connect(wet).connect(ctx.destination);

    // Voices: buzzy glottal sources, slightly detuned, plus a quieter octave below (the deep monk)
    voiceBus = ctx.createGain(); voiceBus.gain.value = 0;
    [[BASE, .5, 0], [BASE * 1.004, .4, 4], [BASE * .997, .4, -3], [BASE / 2, .35, 0]].forEach(([f, v, cents]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents;
      const vib = ctx.createOscillator(), vg = ctx.createGain();   // gentle, human vibrato
      vib.frequency.value = 4.6 + Math.random(); vg.gain.value = f * .004;
      vib.connect(vg).connect(o.frequency);
      g.gain.value = v; o.connect(g).connect(voiceBus); o.start(); vib.start();
      srcs.push(o, vib);
    });

    // Formant bank: three parallel band-pass filters shaped like a vocal tract
    bank = VOWEL.A.map(([f, gain], i) => {
      const bp = ctx.createBiquadFilter(), g = ctx.createGain();
      bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = [6, 9, 12][i];
      g.gain.value = gain * 2.2;
      voiceBus.connect(bp).connect(g).connect(master);
      return { bp, g };
    });

    // Soft Sa drone underneath so the silence between chants stays warm
    [[BASE / 2, .05], [BASE * 1.5 / 2, .025]].forEach(([f, v]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f; g.gain.value = v;
      o.connect(g).connect(master); o.start(); srcs.push(o);
    });
  }

  function shape(t, v, ramp) {
    VOWEL[v].forEach(([f, gain], i) => {
      const { bp, g } = bank[i];
      bp.frequency.linearRampToValueAtTime(f, t + ramp);
      g.gain.linearRampToValueAtTime(gain * 2.2, t + ramp);
    });
  }

  function chant(t) {
    const env = voiceBus.gain;
    VOWEL.A.forEach(([f, gain], i) => { bank[i].bp.frequency.setValueAtTime(f, t); bank[i].g.gain.setValueAtTime(gain * 2.2, t); });
    env.setValueAtTime(0, t);
    env.linearRampToValueAtTime(.9, t + .8);   // "A..."
    shape(t + .8, 'O', 1.6);                    // "...O..."
    shape(t + 2.6, 'U', 1.4);                   // "...U..."
    shape(t + 4.2, 'M', .9);                    // "...MMM" (lips close, a long hum)
    env.linearRampToValueAtTime(.75, t + 5.1);
    env.setValueAtTime(.75, t + 7.2);
    env.linearRampToValueAtTime(0, t + 8.4);    // let it ring out into the reverb, then breathe
  }

  function schedule() {
    while (next < ctx.currentTime + CYCLE) { chant(next); next += CYCLE; }
    timer = setTimeout(schedule, 1000);
  }

  function start() {
    ctx ??= new AudioContext();
    srcs = []; build();
    master.gain.linearRampToValueAtTime(.5, ctx.currentTime + 2);
    next = ctx.currentTime + .2; schedule();
  }

  function stop() {
    if (!ctx || !master) return;
    clearTimeout(timer);
    const t = ctx.currentTime, old = srcs, m = master;
    m.gain.cancelScheduledValues(t); m.gain.setValueAtTime(m.gain.value, t); m.gain.linearRampToValueAtTime(0, t + 1.5);
    setTimeout(() => { old.forEach(n => n.stop()); m.disconnect(); }, 1600);
    master = null;
  }

  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true';
    btn.setAttribute('aria-pressed', on);
    btn.setAttribute('aria-label', on ? LABEL_ON : LABEL_OFF);
    btn.title = on ? 'Stop Om chanting' : 'Om chanting';
    on ? (ctx?.resume(), start()) : stop();
  });
})();
