// Sound: recorded voice lines (Typecast) + small synthesized effects.
// iOS only lets audio start inside a touch, so unlock() runs on the first pointerdown.
// A limiter on the master bus keeps every sound under a soft ceiling.

const BASE = import.meta.env.BASE_URL;

// Each seat has its own note; together they make a chord (C major).
const SEAT_NOTES = [523.25, 659.25, 783.99, 1046.5];

export function createAudio() {
  let ctx = null, master, sfx, voiceBus;
  const buffers = {};
  let lastVoiceAt = -1e9, voicePlaying = null;
  const lastLineAt = {};
  let noiseBuf = null;
  let volume = 0.85;
  // calm: 1 by day, smaller from sunset. allowOnly: when set, only these voice lines play
  let calm = 1, allowOnly = null;

  // download the voice files right away (no audio context needed yet);
  // decode them once the first touch has opened audio
  const raw = (async () => {
    try {
      const man = await (await fetch(`${BASE}voice/manifest.json`)).json();
      const got = await Promise.all(Object.entries(man.clips).map(async ([id, c]) => {
        try {
          const r = await fetch(`${BASE}${c.file}`);
          return r.ok ? [id, await r.arrayBuffer()] : null; // not recorded yet: just no voice line
        } catch { return null; }
      }));
      return got.filter(Boolean);
    } catch (e) { console.warn('voice download failed', e); return []; }
  })();
  async function loadVoices() {
    for (const [id, data] of await raw) {
      try { buffers[id] = await ctx.decodeAudioData(data.slice(0)); } catch (e) { console.warn('voice decode failed', id, e); }
    }
  }

  function unlock() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
    // iPhone: play even when the ring/silent switch is on
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12; limiter.knee.value = 6; limiter.ratio.value = 12;
    limiter.attack.value = 0.003; limiter.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = volume;
    master.connect(limiter).connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = 0.55 * calm; sfx.connect(master);
    voiceBus = ctx.createGain(); voiceBus.gain.value = 1.0; voiceBus.connect(master);
    // a silent blip so iOS fully opens the audio path inside this gesture
    const o = ctx.createOscillator(), g = ctx.createGain(); g.gain.value = 0; o.connect(g).connect(master); o.start(); o.stop(ctx.currentTime + 0.01);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    loadVoices();
  }

  const ready = () => ctx && ctx.state === 'running';

  // Voice: never two lines at once, at most one every 2.5 s, the same line at most every 9 s.
  // Big shared moments (priority) may cut in.
  function voice(id, { priority = false } = {}) {
    if (!ready() || !buffers[id]) return false;
    if (allowOnly && !allowOnly.includes(id)) return false;
    const now = ctx.currentTime;
    if (!priority) {
      if (voicePlaying) return false;
      if (now - lastVoiceAt < 2.5) return false;
      if (now - (lastLineAt[id] ?? -1e9) < 9) return false;
    } else if (voicePlaying) {
      try { voicePlaying.stop(); } catch {}
    }
    const src = ctx.createBufferSource();
    src.buffer = buffers[id];
    src.connect(voiceBus);
    src.onended = () => { if (voicePlaying === src) voicePlaying = null; };
    src.start();
    voicePlaying = src;
    lastVoiceAt = now; lastLineAt[id] = now;
    return true;
  }

  // try a line until it plays or the time runs out (voices may still be decoding)
  function voiceSoon(id, opts = {}, within = 6000) {
    const until = performance.now() + within;
    const tryIt = () => { if (!voice(id, opts) && performance.now() < until) setTimeout(tryIt, 400); };
    tryIt();
  }

  function env(g, t, a, peak, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
  }

  // soft kalimba-like note in the seat's pitch
  function chime(seatId, { strength = 1, delay = 0 } = {}) {
    if (!ready()) return;
    const t = ctx.currentTime + delay, f = SEAT_NOTES[seatId % 4];
    [[1, 0.22], [2.76, 0.05], [5.4, 0.015]].forEach(([k, amp]) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f * k;
      o.connect(g).connect(sfx);
      env(g, t, 0.005, amp * strength, k === 1 ? 1.1 : 0.35);
      o.start(t); o.stop(t + 1.3);
    });
  }
  function chord(seats) { seats.forEach((s, i) => chime(s, { delay: i * 0.07, strength: 0.9 })); }

  function pitchDrop(f0, f1, dur, peak, type = 'sine') {
    if (!ready()) return;
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    o.connect(g).connect(sfx); env(g, t, 0.004, peak, dur + 0.05);
    o.start(t); o.stop(t + dur + 0.1);
  }
  function noise(dur, freq, q, peak) {
    if (!ready()) return;
    const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    s.connect(f).connect(g).connect(sfx); env(g, t, 0.01, peak, dur);
    s.start(t); s.stop(t + dur + 0.05);
  }

  // a pitch path: pts = [[time, freq], ...]; soft filtered tone for animal calls
  function glide(pts, { type = 'triangle', peak = 0.22, delay = 0, filter = 0, q = 1 } = {}) {
    if (!ready()) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(pts[0][1], t);
    for (const [dt, f] of pts.slice(1)) o.frequency.exponentialRampToValueAtTime(f, t + dt);
    const end = pts[pts.length - 1][0];
    let node = o;
    if (filter) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = filter; bp.Q.value = q; o.connect(bp); node = bp; }
    node.connect(g).connect(sfx);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.02);
    g.gain.setValueAtTime(peak, t + Math.max(0.03, end - 0.06));
    g.gain.exponentialRampToValueAtTime(0.0001, t + end + 0.04);
    o.start(t); o.stop(t + end + 0.1);
  }

  const ANIMAL = {
    quack() { for (const d of [0, 0.16]) glide([[0, 560], [0.1, 430]], { type: 'sawtooth', peak: 0.2, delay: d, filter: 1300, q: 2.5 }); },
    // two short nasal grunts
    oink() { for (const d of [0, 0.24]) glide([[0, 230], [0.07, 300], [0.16, 200]], { type: 'sawtooth', peak: 0.2, delay: d, filter: 700, q: 3 }); },
    woof() { for (const d of [0, 0.22]) glide([[0, 480], [0.12, 260]], { peak: 0.3, delay: d, filter: 900, q: 1 }); },
    meow() { glide([[0, 560], [0.22, 860], [0.55, 520]], { type: 'sawtooth', peak: 0.14, filter: 1500, q: 3 }); },
    hop() { for (const d of [0, 0.2]) glide([[0, 300], [0.14, 720]], { peak: 0.2, delay: d }); },
    bear() { glide([[0, 170], [0.2, 200], [0.45, 150]], { type: 'sawtooth', peak: 0.2, filter: 500, q: 1.5 }); },
    whale() { glide([[0, 260], [0.35, 480], [0.9, 300]], { type: 'sine', peak: 0.22 }); },
    turtle() { for (const [d, f] of [[0, 330], [0.3, 262]]) glide([[0, f], [0.12, f * 0.98]], { type: 'sine', peak: 0.25, delay: d }); },
  };

  return {
    unlock, voice, voiceSoon, chime, chord, animal(kind) { (ANIMAL[kind] || ANIMAL.hop)(); },
    // sunset/night: softer effects, and only the calm voice lines in allow
    setCalm(level, allow = null) {
      calm = level; allowOnly = allow;
      if (sfx) sfx.gain.setTargetAtTime(0.55 * level, ctx.currentTime, 0.8);
    },
    // a soft sleepy 'haaam': a slow falling hum
    yawn(delay = 0) { glide([[0, 330], [0.5, 400], [1.3, 200]], { type: 'sine', peak: 0.16, delay }); },
    setVolume(v) { if (master) master.gain.value = v; volume = v; },
    get ctx() { return ctx; }, get master() { return master; },
    pop() { pitchDrop(420, 980, 0.09, 0.25, 'triangle'); },
    plop() { pitchDrop(700, 160, 0.14, 0.35); noise(0.18, 1800, 1.2, 0.08); },
    splash() { noise(0.45, 1200, 0.8, 0.18); pitchDrop(500, 120, 0.2, 0.2); },
    rustle() { noise(0.35, 2600, 0.7, 0.12); },
    bubble() { pitchDrop(900, 1500, 0.05, 0.08); },
    boing() { pitchDrop(220, 520, 0.18, 0.22, 'triangle'); },
    thud() { pitchDrop(160, 70, 0.12, 0.3); },
    drip() { pitchDrop(1100 + Math.random() * 500, 600, 0.08, 0.06); },
    get ready() { return ready(); },
  };
}
