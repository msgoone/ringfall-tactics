// Procedural WebAudio cues for RINGFALL. No assets, created on first input.
let ctx = null;
let muted = false;
export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }
function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
  if (ctx && ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, dur, type = 'sine', gain = 0.08, slide = 0, delay = 0) {
  if (muted) return;
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay;
  const osc = a.createOscillator(); const g = a.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.destination); osc.start(t); osc.stop(t + dur + 0.02);
}
function noise(dur, gain = 0.12, delay = 0) {
  if (muted) return;
  const a = ac(); if (!a) return;
  const t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.max(1, a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = a.createBufferSource(); src.buffer = buf;
  const g = a.createGain(); g.gain.value = gain;
  const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
  src.connect(f).connect(g).connect(a.destination); src.start(t);
}
export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.05),
  move: () => { tone(220, 0.08, 'triangle', 0.04); tone(260, 0.08, 'triangle', 0.04, 0, 0.08); },
  lance: () => { noise(0.12, 0.08); tone(180, 0.16, 'sawtooth', 0.05, -90); },
  bow: () => tone(900, 0.14, 'sine', 0.06, -550),
  chain: () => { tone(1400, 0.1, 'square', 0.035, -800); tone(1900, 0.12, 'square', 0.03, -900, 0.06); },
  pull: () => tone(300, 0.2, 'triangle', 0.07, 240),
  hurt: () => tone(140, 0.18, 'sawtooth', 0.07, -60),
  miss: () => tone(500, 0.12, 'sine', 0.04, 260),
  crack: () => { noise(0.35, 0.14); tone(70, 0.4, 'sine', 0.12, -25); },
  fall: () => { noise(0.7, 0.16); tone(420, 0.65, 'sine', 0.07, -340); },
  kill: () => { tone(523, 0.12, 'triangle', 0.07); tone(784, 0.18, 'triangle', 0.07, 0, 0.1); },
  heal: () => { tone(440, 0.14, 'sine', 0.05); tone(660, 0.2, 'sine', 0.05, 0, 0.1); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.24, 'triangle', 0.08, 0, i * 0.13)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.28, 'triangle', 0.08, 0, i * 0.15)),
};
