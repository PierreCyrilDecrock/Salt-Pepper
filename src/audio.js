// Tous les sons sont synthétisés : aucun fichier à charger.
import { SALT } from './config.js';

const VOLUME = 0.55;
const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
let ctx = null, master, noiseBuffer, rubGain, rubFilter, muted = false, step = 0, last = 0;

// À appeler depuis un geste : les navigateurs bloquent le son avant.
export function audioOn() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  ctx = new Ctx();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : VOLUME;
  const limiter = ctx.createDynamicsCompressor();
  master.connect(limiter);
  limiter.connect(ctx.destination);
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.5 ? 1 : 0.4);
  const rub = ctx.createBufferSource();
  rub.buffer = noiseBuffer;
  rub.loop = true;
  rubFilter = ctx.createBiquadFilter();
  rubFilter.type = 'bandpass';
  rubFilter.Q.value = 0.7;
  rubGain = ctx.createGain();
  rubGain.gain.value = 0;
  rub.connect(rubFilter); rubFilter.connect(rubGain); rubGain.connect(master);
  rub.start();
}

export function setMute(m) {
  muted = m;
  if (ctx) master.gain.setTargetAtTime(m ? 0 : VOLUME, ctx.currentTime, 0.02);
}
export function pauseAudio() { if (ctx) ctx.suspend(); }

function noise(freq, q, volume, duration, delay = 0, freqEnd) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, src = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  src.buffer = noiseBuffer;
  filter.type = 'bandpass';
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, t);
  if (freqEnd) filter.frequency.exponentialRampToValueAtTime(freqEnd, t + duration);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
  src.connect(filter); filter.connect(gain); gain.connect(master);
  src.start(t, Math.random());
  src.stop(t + duration);
}

function tone(freq, volume, duration, delay = 0, type = 'sine', freqEnd) {
  if (!ctx) return;
  const t = ctx.currentTime + delay, osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (freqEnd) osc.frequency.exponentialRampToValueAtTime(freqEnd, t + duration);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0008, t + duration);
  osc.connect(gain); gain.connect(master);
  osc.start(t);
  osc.stop(t + duration);
}

const chord = (base, notes, gap, volume, duration) => notes.forEach((n, i) => tone(base * 2 ** (n / 12), volume, duration, i * gap, 'triangle'));
const RUB = { magnet: 6200, ice: 1700, lens: 7500, blow: 1100, water: 700, spoon: 2600, sieve: 5200 };

export const sound = {
  rub(amount, tool) {
    if (!ctx) return;
    rubFilter.frequency.setTargetAtTime(RUB[tool] || 4200, ctx.currentTime, 0.05);
    rubGain.gain.setTargetAtTime(Math.min(0.5, amount * 0.5), ctx.currentTime, 0.04);
  },
  // Les notes montent quand les grains s'enchaînent dans un bol.
  land(inBowl, type) {
    if (!ctx) return;
    const now = ctx.currentTime, salt = type === SALT;
    if (now - last < 0.012) return;
    if (inBowl) {
      if (now - last > 0.5) step = 0;
      const f = (salt ? 880 : 330) * 2 ** (PENTA[(step++ >> 2) % 10] / 12);
      tone(f * (1 + Math.random() * 0.01), salt ? 0.05 : 0.07, salt ? 0.22 : 0.12);
    }
    noise(salt ? 6500 : 2600, 2, 0.09, 0.035);
    last = now;
  },
  pop() { tone(520, 0.2, 0.12, 0, 'sine', 180); noise(1800, 1, 0.15, 0.12); },
  inhale() { noise(500, 1.5, 0.18, 1.2, 0, 2600); tone(300, 0.06, 1.1, 0, 'triangle', 620); },
  sneeze() { noise(3500, 0.6, 0.9, 0.16); noise(1800, 0.5, 0.9, 0.7, 0.04, 250); tone(190, 0.5, 0.4, 0, 'sawtooth', 55); },
  tap(rhythm) { tone(150 + rhythm * 14, 0.4, 0.13, 0, 'sine', 70); noise(3800, 1, 0.12, 0.08); },
  knock(crack) { tone(crack ? 420 : 260, 0.3, 0.09, 0, 'triangle', 120); noise(crack ? 4200 : 2200, 1.4, 0.3, 0.07); },
  crumble() { for (let i = 0; i < 6; i++) noise(rand(2500, 6500), 1.2, 0.35, 0.16, i * 0.035); tone(110, 0.4, 0.3, 0, 'sine', 50); },
  soap(big) { tone(900, 0.15, 0.1, 0, 'sine', 1500); if (big) { noise(900, 0.8, 0.4, 0.5, 0.05, 4500); chord(660, [0, 5, 9, 14], 0.05, 0.08, 0.4); } },
  steam() { noise(5200, 0.7, 0.5, 0.9, 0, 1800); chord(988, [0, 7, 12], 0.06, 0.06, 0.5); },
  zap() { for (let i = 0; i < 4; i++) noise(rand(3000, 7000), 3, 0.3, 0.04, i * 0.05); tone(1400, 0.08, 0.15, 0, 'square', 200); },
  buy() { chord(523, [0, 4, 7, 12], 0.07, 0.14, 0.35); },
  gold() { chord(1318, [0, 7, 12], 0.09, 0.07, 0.6); },
  combo() { chord(587, [0, 4, 7, 11, 14], 0.08, 0.12, 0.5); },
  done() { chord(392, [0, 4, 7, 12, 16, 19], 0.1, 0.13, 0.7); },
};
function rand(a, b) { return a + Math.random() * (b - a); }
