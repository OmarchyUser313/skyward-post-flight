// Engine note, prop wash, the post horn on a ring, the stall reed and the thud of a touchdown.
// Everything is synthesised with WebAudio — no audio files, no network. The context is created
// on the first user gesture and every call fails soft when audio is unavailable (headless runs).

export function createSound() {
  let ctx = null;
  let master = null;
  let engine = null;
  let wash = null;
  let stallOsc = null;
  let muted = false;
  let started = false;

  function build() {
    if (started) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.55;
      master.connect(ctx.destination);

      // ---- engine: two detuned saw/triangle pairs through a low-pass ----
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 520;
      filt.Q.value = 0.8;
      const eg = ctx.createGain();
      eg.gain.value = 0.0;
      filt.connect(eg);
      eg.connect(master);
      const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 42;
      const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = 84.6;
      const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = 21;
      o1.connect(filt); o2.connect(filt); o3.connect(filt);
      o1.start(); o2.start(); o3.start();
      engine = { o1, o2, o3, filt, gain: eg };

      // ---- prop wash: filtered noise ----
      const len = Math.floor(ctx.sampleRate * 1.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        last = last * 0.72 + white * 0.28;      // brownish
        data[i] = last;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = 240;
      nf.Q.value = 0.6;
      const ng = ctx.createGain();
      ng.gain.value = 0;
      src.connect(nf); nf.connect(ng); ng.connect(master);
      src.start();
      wash = { src, nf, gain: ng };

      // ---- stall reed ----
      const so = ctx.createOscillator();
      so.type = 'square';
      so.frequency.value = 760;
      const sg = ctx.createGain();
      sg.gain.value = 0;
      so.connect(sg); sg.connect(master);
      so.start();
      stallOsc = { osc: so, gain: sg };

      started = true;
    } catch {
      ctx = null;
    }
  }

  function resume() {
    build();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  }

  function setMuted(value) {
    muted = !!value;
    if (master) master.gain.value = muted ? 0 : 0.55;
  }

  /** Call every frame while flying; fades the engine to the current RPM and throttle. */
  function update(plane, active) {
    if (!ctx || !engine) return;
    const t = ctx.currentTime;
    const on = active && plane && plane.engineOn && !plane.crashed;
    const rpmFrac = plane ? Math.max(0, Math.min(1.2, plane.rpm / 3200)) : 0;
    const thr = plane ? plane.throttle : 0;
    const base = 30 + rpmFrac * 92;
    engine.o1.frequency.setTargetAtTime(base, t, 0.08);
    engine.o2.frequency.setTargetAtTime(base * 2.01, t, 0.08);
    engine.o3.frequency.setTargetAtTime(base * 0.5, t, 0.08);
    engine.filt.frequency.setTargetAtTime(360 + 900 * rpmFrac, t, 0.1);
    engine.gain.gain.setTargetAtTime(on ? 0.018 + 0.075 * thr + 0.02 * rpmFrac : 0, t, 0.12);
    wash.gain.gain.setTargetAtTime(on ? 0.012 + 0.06 * thr : 0, t, 0.15);
    if (stallOsc) {
      const warn = active && plane && plane.stallWarning && !plane.onGround && !plane.crashed;
      stallOsc.gain.gain.setTargetAtTime(warn ? 0.035 : 0, t, 0.03);
    }
  }

  function blip(freq, when, dur, type = 'sine', vol = 0.16) {
    if (!ctx || !started) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  return {
    resume,
    setMuted,
    isMuted() { return muted; },
    update,
    /** Ring threaded: a short two-note post-horn call; centred rings get the high grace note. */
    ring(result) {
      if (result === 'centered') { blip(784, 0, 0.16, 'triangle', 0.2); blip(1175, 0.09, 0.24, 'triangle', 0.2); blip(1568, 0.19, 0.3, 'sine', 0.12); }
      else if (result === 'hit') { blip(659, 0, 0.16, 'triangle', 0.18); blip(880, 0.09, 0.26, 'triangle', 0.18); }
      else { blip(220, 0, 0.22, 'sawtooth', 0.06); }
    },
    touchdown(sink) {
      if (!ctx) return;
      const vol = Math.min(0.3, 0.08 + sink * 0.06);
      blip(70, 0, 0.22, 'sine', vol);
      blip(48, 0.02, 0.3, 'triangle', vol * 0.8);
    },
    crashed() {
      blip(140, 0, 0.4, 'sawtooth', 0.18);
      blip(62, 0.05, 0.6, 'square', 0.1);
    },
    landed() {
      blip(523, 0, 0.18, 'triangle', 0.16); blip(659, 0.12, 0.18, 'triangle', 0.16); blip(784, 0.24, 0.34, 'triangle', 0.18);
    },
    ui() { blip(880, 0, 0.07, 'triangle', 0.08); },
    stalled() { blip(760, 0, 0.25, 'square', 0.08); },
  };
}
