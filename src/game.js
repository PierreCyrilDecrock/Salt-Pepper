// Partie en cours : échelles, tas, monnaies, achats, carnet et sauvegarde.
import { SCALES, UPGRADES, MATTERS, MATTER_GAIN, PEPPER, SALT, purityGain } from './config.js';
import { World } from './world.js';
import { CORN } from './sim.js';

const KEY = 'sel-et-poivre:v1';

export const freshState = () => ({
  version: 1, scale: 0, batch: 0, done: null, blocks: null,
  matters: null, rest: null, met: [], known: [], // matières du tas, quantités restantes, rencontrées, parades trouvées
  money: [0, 0], levels: { finger: 1 }, combos: [], golds: 0,
  time: 0, sorted: 0, purities: [], awarded: false, finished: false, seenIntro: false,
});

export function load(storage) {
  try {
    const s = JSON.parse(storage.getItem(KEY));
    if (s && s.version === 1 && SCALES[s.scale]) return { ...freshState(), ...s };
  } catch { /* sauvegarde absente ou illisible : nouvelle partie */ }
  return freshState();
}

export class Game {
  constructor(storage, emit = () => {}) {
    this.storage = storage;
    this.emit = emit;
    this.state = load(storage);
    // Une partie terminée avant l'ajout d'une échelle reprend sur la nouvelle.
    if (this.state.finished && this.state.scale + 1 < SCALES.length) {
      Object.assign(this.state, { finished: false, awarded: false, scale: this.state.scale + 1, batch: 0, done: null, blocks: null, matters: null, rest: null });
    }
    this.boost = 0; // secondes restantes de gains doublés
    this.start();
  }

  get scale() { return SCALES[this.state.scale]; }
  get perDot() { return this.scale.total / (this.scale.batches * this.scale.dots); }
  get remaining() {
    const batchesLeft = this.scale.batches - this.state.batch;
    return Math.max(0, Math.round((batchesLeft * this.scale.dots - this.world.sim.done) * this.perDot));
  }

  start() {
    const s = this.state, blocks = s.blocks ?? this.scale.blocks[s.batch % this.scale.blocks.length];
    s.matters ??= this.pickMatters();
    this.world = new World(this.scale, {
      levels: s.levels, blocks, matters: s.matters, rest: s.rest, done: s.done || undefined,
      emit: (name, ...args) => this.onWorld(name, ...args),
    });
    if (s.levels.balloon) this.world.setTool('balloon');
  }

  pickMatters() {
    const s = this.state;
    if (s.done?.good.some(Boolean)) return []; // tas commencé avant l'arrivée des matières
    if (!s.finished) return this.scale.matters?.[s.batch] ?? [];
    return MATTERS.map((m) => m.id).sort(() => Math.random() - 0.5).slice(0, 2); // table libre
  }

  onWorld(name, ...args) {
    const s = this.state;
    if (name === 'sort') {
      if (args[0] > SALT) return;
      s.sorted += this.perDot;
      const crystal = args[0] === SALT && args[2] & CORN ? 3 : 1;
      if (args[1]) this.earn(args[0], this.perDot * crystal * purityGain(this.world.sim.purity) * (1 + MATTER_GAIN * s.matters.length) * (this.boost > 0 ? 2 : 1));
    }
    if (name === 'combo') {
      if (s.combos.includes(args[0])) return;
      s.combos.push(args[0]);
    }
    if (name === 'matter') {
      if (s.known.includes(args[0])) return;
      s.known.push(args[0]);
    }
    if (name === 'goldTaken') s.golds++;
    if (name === 'batchDone') {
      const purity = args[0], bonus = this.batchBonus(purity);
      if (!s.awarded) { // une page rechargée ici ne doit pas redonner le bonus
        s.awarded = true;
        s.purities.push(purity);
        this.earn(PEPPER, bonus);
        this.earn(SALT, bonus);
      }
      const scaleDone = s.batch + 1 >= this.scale.batches;
      this.emit('batchDone', { purity, bonus, scaleDone, gameDone: scaleDone && s.scale + 1 >= SCALES.length });
      return;
    }
    this.emit(name, ...args);
  }

  batchBonus(purity) {
    const k = Math.max(0, (purity - 0.7) / 0.3);
    return Math.round(0.15 * k * this.scale.dots * this.perDot);
  }

  // Passe au tas suivant, ou à l'échelle suivante.
  next() {
    const s = this.state;
    s.done = null;
    s.blocks = null;
    s.matters = null;
    s.rest = null;
    s.awarded = false;
    s.batch++;
    let scaled = false;
    if (s.batch >= this.scale.batches) {
      if (s.scale + 1 < SCALES.length) { s.scale++; s.batch = 0; scaled = true; }
      else { s.finished = true; s.batch = this.scale.batches - 1; } // table libre
    }
    this.start();
    this.save();
    return scaled;
  }

  earn(cur, amount) { this.state.money[cur] += amount; }

  isOpen(u) { return u.scale <= this.state.scale && (this.state.levels[u.key] || 0) === u.level - 1; }
  available() { return UPGRADES.filter((u) => this.isOpen(u)); }
  // Prochain achat dans chaque monnaie : le moins cher.
  nextUpgrade(cur) { return this.available().filter((u) => u.cur === cur).sort((a, b) => a.cost - b.cost)[0]; }

  buy(id) {
    const u = UPGRADES.find((q) => q.id === id), s = this.state;
    if (!u || !this.isOpen(u) || Math.floor(s.money[u.cur]) < u.cost) return null;
    s.money[u.cur] -= u.cost;
    s.levels[u.key] = u.level;
    this.world.levels[u.key] = u.level;
    this.world.refresh();
    this.save();
    this.emit('bought', u);
    return u;
  }

  goldChoice(kind) {
    const { world, scale } = this, purse = Math.round(scale.dots * this.perDot * 0.08);
    if (kind === 'double') this.boost = 30;
    if (kind === 'salt') this.earn(SALT, purse);
    if (kind === 'pepper') this.earn(PEPPER, purse);
    if (kind === 'sneeze') world.gauge = 1;
    this.save();
  }
  get purse() { return Math.round(this.scale.dots * this.perDot * 0.08); }

  step(dt) {
    this.state.time += dt;
    this.boost = Math.max(0, this.boost - dt);
    this.world.step(dt);
  }

  save() {
    const { sim, blocks } = this.world, s = this.state;
    s.done = { good: [...sim.good], bad: [...sim.bad] };
    s.blocks = blocks.length;
    s.rest = sim.census();
    try { this.storage.setItem(KEY, JSON.stringify(s)); } catch { /* stockage refusé : la partie continue sans sauvegarde */ }
  }

  reset() {
    this.state = freshState();
    this.boost = 0;
    this.start();
    this.save();
  }
}
