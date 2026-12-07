// Suara synth WebAudio kecil: tendangan, peluit, sorakan gol — tanpa aset, tanpa network.
// AudioContext hanya dibuat sesudah gestur pengguna; semua fungsi diam bila belum ada
// konteks (mode screenshot headless jalan tanpa suara dan tanpa gagal).
let context = null;

function ensureContext() {
  if (context) return context;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    context = new AudioContextClass();
  } catch {
    context = null;
  }
  return context;
}

function tone(freqFrom, freqTo, seconds, type, gain) {
  const ctx = ensureContext();
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqFrom, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqTo), ctx.currentTime + seconds);
    amp.gain.setValueAtTime(gain, ctx.currentTime);
    amp.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + seconds);
  } catch {
    // Suara tidak pernah boleh mematikan permainan.
  }
}

function noiseBurst(seconds, gain, filterFreq) {
  const ctx = ensureContext();
  if (!ctx) return;
  try {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const amp = ctx.createGain();
    amp.gain.value = gain;
    source.connect(filter);
    filter.connect(amp);
    amp.connect(ctx.destination);
    source.start();
  } catch {
    // Suara tidak pernah boleh mematikan permainan.
  }
}

export const sound = {
  /** Panggil dari gestur pertama (klik/tombol) supaya AudioContext boleh berbunyi. */
  unlock() {
    const ctx = ensureContext();
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  },
  kick() {
    tone(160, 55, 0.12, 'sine', 0.5);
    noiseBurst(0.06, 0.25, 900);
  },
  pass() {
    tone(320, 180, 0.07, 'triangle', 0.25);
  },
  whistle(long) {
    tone(2350, 2350, long ? 0.9 : 0.35, 'square', 0.12);
    if (long) setTimeout(() => tone(2350, 2350, 0.7, 'square', 0.12), 150);
  },
  cheer() {
    noiseBurst(1.4, 0.5, 1200);
    noiseBurst(1.1, 0.35, 2400);
  },
};
