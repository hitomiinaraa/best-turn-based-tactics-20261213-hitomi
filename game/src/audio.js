// Tiny WebAudio synth: no samples, no network. The context is only
// created after the first user gesture, so autoplay rules are respected.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensureContext() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

// One shaped oscillator note. freqEnd lets a note slide (hits, stings).
function tone(freq, dur, type, gain, freqEnd, delay) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + (delay || 0);
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
  amp.gain.setValueAtTime(gain || 0.12, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

// Filtered noise burst for impacts and fire.
function noise(dur, gain, cutoff, delay) {
  if (muted) return;
  const ac = ensureContext();
  if (!ac) return;
  const t0 = ac.currentTime + (delay || 0);
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buffer = ac.createBuffer(1, len, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff || 900;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(gain || 0.15, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

export const sfx = {
  select() { tone(660, 0.07, 'triangle', 0.08, 880); },
  move() { tone(300, 0.09, 'sine', 0.06, 420); noise(0.06, 0.03, 500); },
  cancel() { tone(420, 0.08, 'triangle', 0.07, 300); },
  hit() { noise(0.14, 0.22, 1400); tone(180, 0.14, 'square', 0.1, 90); },
  crit() { noise(0.2, 0.26, 2200); tone(1200, 0.22, 'sawtooth', 0.1, 2400); tone(240, 0.2, 'square', 0.12, 110, 0.02); },
  miss() { noise(0.12, 0.08, 3000); tone(900, 0.12, 'sine', 0.05, 500); },
  heal() { tone(523, 0.18, 'sine', 0.1); tone(659, 0.18, 'sine', 0.1, null, 0.09); tone(784, 0.26, 'sine', 0.1, null, 0.18); },
  fire() { noise(0.34, 0.2, 700); tone(140, 0.3, 'sawtooth', 0.07, 60); },
  shield() { tone(392, 0.16, 'triangle', 0.11); tone(587, 0.22, 'triangle', 0.11, null, 0.08); },
  hex() { tone(740, 0.3, 'sine', 0.09, 370); tone(755, 0.3, 'sine', 0.06, 380, 0.03); },
  death() { tone(320, 0.4, 'triangle', 0.12, 70); noise(0.3, 0.1, 600); },
  turn() { tone(440, 0.1, 'triangle', 0.08); tone(554, 0.14, 'triangle', 0.08, null, 0.08); },
  horn() { tone(196, 0.4, 'sawtooth', 0.1); tone(294, 0.45, 'sawtooth', 0.1, null, 0.12); },
  victory() {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.13, null, i * 0.14));
    tone(1318, 0.6, 'sine', 0.1, null, 0.6);
  },
  defeat() {
    [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, 'triangle', 0.12, null, i * 0.18));
  },
};
