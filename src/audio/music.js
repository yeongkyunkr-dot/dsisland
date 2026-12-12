// Background music played in code: a slow kalimba loop by day (~76 BPM),
// Brahms' lullaby on a music box from sunset (public domain melody).
// Quiet on purpose: tap sounds and voices sit on top.

const N = { C3: 130.81, G3: 196, A3: 220, F3: 174.61, E3: 164.81, D3: 146.83, C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392, A4: 440, B4: 493.88, C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99 };

// I - vi - IV - V, each bar 8 eighth notes (arpeggio, soft pentatonic)
const BARS = [
  { bass: 'C3', notes: ['C4', 'E4', 'G4', 'C5', 'G4', 'E4', 'G4', 'E4'] },
  { bass: 'A3', notes: ['A4', 'C5', 'E5', 'C5', 'A4', 'E4', 'A4', 'C5'] },
  { bass: 'F3', notes: ['F4', 'A4', 'C5', 'A4', 'F4', 'C5', 'A4', 'F4'] },
  { bass: 'G3', notes: ['G4', 'D5', 'G4', 'B4', 'D5', 'G4', 'B4', 'D5'] },
];

const LULL = [
  [['E4', 1], ['E4', 1], ['G4', 2.5]], [['E4', 1], ['E4', 1], ['G4', 2.5]], [['E4', 1], ['G4', 1], ['C5', 1.5], ['B4', 1.5]], [['A4', 1.5], ['A4', 1], ['G4', 2.5]],
  [['D4', 1], ['E4', 1], ['F4', 1.5], ['D4', 1.5]], [['D4', 1], ['E4', 1], ['F4', 2.5]], [['D4', 1], ['F4', 1], ['B4', 1.2], ['A4', 1.2]], [['G4', 1.2], ['B4', 1.2], ['C5', 3]],
  [['C4', 1], ['C4', 1], ['C5', 2.5]], [['A4', 1], ['F4', 1], ['G4', 2.5]], [['E4', 1], ['C4', 1], ['F4', 1], ['G4', 1]], [['A4', 1], ['G4', 3]],
  [['C4', 1], ['C4', 1], ['C5', 2.5]], [['A4', 1], ['F4', 1], ['G4', 2.5]], [['E4', 1], ['C4', 1], ['F4', 1], ['E4', 1]], [['D4', 1], ['C4', 3.5]],
].flat();

export function createMusic(audio) {
  let bus = null, enabled = true, mood = 'off';
  let next = 0, step = 0, lullI = 0, timer = 0, endAt = 0;

  function ensure() {
    const ctx = audio.ctx;
    if (!ctx || !audio.master) return null;
    if (!bus) { bus = ctx.createGain(); bus.gain.value = 0; bus.connect(audio.master); }
    return ctx;
  }

  function kalimba(ctx, f, t, vol) {
    for (const [k, a, d] of [[1, 1, 1.4], [2.76, 0.18, 0.25], [5.4, 0.05, 0.12]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f * k;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * a, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(bus); o.start(t); o.stop(t + d + 0.05);
    }
  }
  function musicBox(ctx, f, t, vol, dest = bus) {
    for (const [k, a, d] of [[1, 1, 2.2], [3, 0.2, 0.5], [0.5, 0.3, 1.6]]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f * k;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * a, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(dest); o.start(t); o.stop(t + d + 0.05);
    }
  }

  function tick() {
    const ctx = ensure();
    if (!ctx || ctx.state !== 'running') return;
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + 0.35) {
      if (mood === 'morning' || mood === 'day') {
        const eighth = 60 / (mood === 'morning' ? 70 : 76) / 2;
        const bar = BARS[Math.floor(step / 8) % 4], i = step % 8;
        // morning plays every other note: sparser, waking up
        if (mood === 'day' || i % 2 === 0) kalimba(ctx, N[bar.notes[i]], next, i === 0 ? 0.5 : 0.36);
        if (i === 0) kalimba(ctx, N[bar.bass], next, 0.45);
        step++;
        next += eighth;
      } else if (mood === 'sunset' || mood === 'night' || mood === 'end') {
        const beat = 60 / (mood === 'sunset' ? 72 : 60);
        const [n, len] = LULL[lullI % LULL.length];
        musicBox(ctx, N[n], next, mood === 'end' ? 0.28 : 0.4);
        lullI++;
        next += len * beat * 0.5;
        if (mood === 'end' && lullI % LULL.length === 0) { mood = 'off'; }
      } else {
        next = ctx.currentTime + 0.3;
        break;
      }
    }
  }

  function setMood(m) {
    const ctx = ensure();
    if (m === mood) return;
    if ((m === 'sunset' || m === 'night' || m === 'end') && !(mood === 'sunset' || mood === 'night')) lullI = 0;
    mood = m;
    if (ctx) {
      const target = !enabled || m === 'off' ? 0 : m === 'end' ? 0.1 : m === 'night' ? 0.13 : 0.16;
      bus.gain.cancelScheduledValues(ctx.currentTime);
      bus.gain.setTargetAtTime(target, ctx.currentTime, 1.2);
    }
    if (!timer) timer = setInterval(tick, 100);
  }

  return {
    setMood,
    setEnabled(v) {
      enabled = v;
      const ctx = ensure();
      if (ctx) bus.gain.setTargetAtTime(v && mood !== 'off' ? 0.16 : 0, ctx.currentTime, 0.4);
    },
    // one note of the lullaby, for taps after the island fell asleep
    lullabyNote() {
      const ctx = ensure();
      if (!ctx) return;
      const now = performance.now();
      if (now < endAt) return;
      const [n, len] = LULL[lullI % LULL.length];
      lullI++;
      musicBox(ctx, N[n], ctx.currentTime + 0.02, 0.5, audio.master);
      endAt = now + len * 350;
    },
  };
}
