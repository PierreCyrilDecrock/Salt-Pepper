// Règles du jeu sur la table : outils, combinaisons, blocs, écho et grain doré.
// Ce fichier n'utilise ni le DOM ni three.js, pour pouvoir être testé seul.
import { PEPPER, SALT, RICE, SUGAR, IRON, stats } from './config.js';
import * as kitchen from './kitchen.js';
import { Sim, PLATE, BOWLS, REST, FLY, HELD, GONE, Z_PLATE, Z_BOWL, Z_BLOCK, OIL, WET, CORN, CARAMEL, bowlAt, rnd } from './sim.js';

const CARRIERS = { balloon: 'balloon', sieve: 'pan', spoon: 'pan' };
const ECHOABLE = new Set(['finger', 'balloon', 'blow', 'tap', 'sieve', 'spoon', 'water', 'soap', 'magnet', 'ice', 'lens']);
const SWEEP_AT = 0.08; // les derniers grains, trop éparpillés pour être amusants, se rangent seuls
const INTRUDERS_AT = 0.03; // au-delà, le joueur doit encore écarter des intrus
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const onPlate = (x, z, margin = 0) => Math.hypot(x - PLATE.x, z - PLATE.z) < PLATE.r - margin;

// Une main : celle du joueur, ou celle de l'écho.
class Hand {
  constructor(ghost) {
    this.ghost = ghost;
    this.tool = 'finger';
    this.x = this.z = this.px = this.pz = 0;
    this.vx = this.vz = 0;
    this.on = false;
    this.time = 0; // durée de l'appui en cours
    this.balloon = { x: 3, y: 9, z: -3, held: [], visible: false };
    this.pan = { x: 0, y: 7, z: 4, held: [], visible: false, kind: 'sieve', shake: 0, dir: 0, cornAt: -9, charged: 0 };
    this.magnet = { x: 0, y: 9, z: 0, held: [], visible: false };
    this.ice = { x: 0, y: 6, z: 0, held: [], visible: false, parked: false, frozenAt: 0 };
    this.puddle = null;
    this.tap = { last: -9, gap: 0, rhythm: 0 };
  }
}

export class World {
  constructor(scale, { levels = {}, blocks = 0, matters = [], rest = null, done, emit = () => {} } = {}) {
    this.scale = scale;
    this.levels = { finger: 1, ...levels };
    this.emit = emit;
    this.matters = matters;
    const amount = (id, fraction) => (matters.includes(id) ? Math.round(rest ? rest[id] : scale.dots * fraction) : 0);
    this.sim = new Sim(scale.dots, scale.grain, [amount('rice', 0.08), amount('sugar', 0.09), amount('iron', 0.1)]);
    this.solved = { wet: 0, corn: 0, rice: 0, oil: 0, sugar: 0, iron: 0 }; // grains traités avec le bon outil
    this.time = 0;
    this.player = new Hand(false);
    Object.assign(this.player, { x: 6.5, z: -6.5, px: 6.5, pz: -6.5 }); // le ballon attend à côté du tas
    this.ghost = new Hand(true);
    this.hands = [this.player];
    this.puddles = [];
    this.channel = null;
    this.blocks = [];
    this.squad = null;
    this.gold = null;
    this.goldTimer = rnd(25, 45);
    this.gauge = 0;
    this.kick = 0; // agitation, pour le son de frottement
    this.blowUntil = 0;
    this.caught = 0;
    this.layered = 0;
    this.ending = 0; // 0 : en jeu, 1 : balayage final, 2 : retour des grains mal rangés
    this.last = null; // dernier geste, pour l'écho
    this.record = null;
    this.echo = null;
    this.placeBlocks(blocks);
    this.sim.fill(done);
    this.fillBlocks();
    this.sim.addCorns(amount('corn', 0.12));
    if (matters.includes('wet')) this.sim.stain(WET, amount('wet', 1));
    if (matters.includes('oil')) this.sim.stain(OIL, amount('oil', 1));
    this.sim.onSort = (type, ok, flags) => this.emit('sort', type, ok, flags);
    this.sim.onLand = (zone, type) => this.emit('land', zone, type);
    this.refresh();
  }

  refresh() { this.stats = stats(this.levels, this.scale.grain); }

  // Compte les grains traités avec le bon outil : au-delà d'un seuil, la parade est trouvée.
  solve(id, n) {
    const before = this.solved[id], enough = this.sim.dots * 0.01;
    this.solved[id] += n;
    if (before < enough && this.solved[id] >= enough) this.emit('matter', id);
  }

  // --- blocs de sel humide
  placeBlocks(count) {
    const { sim } = this;
    for (let k = 0; k < count; k++) {
      const a = 0.6 + (k / count) * 6.283 + rnd(-0.3, 0.3), d = count > 1 ? 3.6 : 1.5, r = 1.15;
      const x = PLATE.x + Math.cos(a) * d, z = PLATE.z + Math.sin(a) * d, crack = rnd(6.283);
      const block = { x, z, r, hp: 10, max: 10, salt: [], hit: 0, crackX: x + Math.cos(crack) * 0.6, crackZ: z + Math.sin(crack) * 0.6, cells: [] };
      sim.near(x, z, r, (c) => {
        if (sim.zone[c] !== Z_PLATE) return;
        block.cells.push(c);
        sim.zone[c] = Z_BLOCK;
        sim.base[c] = PLATE.y + 1.7;
      });
      this.blocks.push(block);
    }
  }

  fillBlocks() {
    const { sim } = this;
    if (!this.blocks.length) return;
    const each = Math.round((sim.dots * 0.1) / this.blocks.length);
    let i = 0;
    for (const b of this.blocks) {
      for (; i < sim.N && b.salt.length < each; i++) {
        if (sim.t[i] === SALT && sim.take(i, GONE)) b.salt.push(i);
      }
    }
  }

  hitBlock(x, z, damage) {
    const b = this.blocks.find((q) => Math.hypot(x - q.x, z - q.z) < q.r + 0.4);
    if (!b) return false;
    const onCrack = Math.hypot(x - b.crackX, z - b.crackZ) < 0.65;
    b.hit = 1;
    this.damageBlock(b, damage * (onCrack ? 2.5 : 1));
    this.emit('knock', b, onCrack);
    if (onCrack) {
      const a = rnd(6.283);
      b.crackX = b.x + Math.cos(a) * 0.6; b.crackZ = b.z + Math.sin(a) * 0.6;
    }
    return true;
  }

  damageBlock(b, amount) {
    b.hp -= amount;
    if (b.hp > 0) return;
    const { sim } = this;
    this.blocks.splice(this.blocks.indexOf(b), 1);
    for (const c of b.cells) { sim.resetCell(c); sim.dirty(c); }
    for (const i of b.salt) {
      const a = rnd(6.283), r = b.r * Math.sqrt(Math.random());
      sim.s[i] = FLY;
      sim.x[i] = b.x + Math.cos(a) * r; sim.z[i] = b.z + Math.sin(a) * r; sim.y[i] = PLATE.y + rnd(0.2, 1.8);
      sim.vx[i] = Math.cos(a) * rnd(5); sim.vz[i] = Math.sin(a) * rnd(5); sim.vy[i] = rnd(3, 13);
    }
    this.emit('break', b);
  }

  // --- gestes du joueur
  setTool(id) {
    const h = this.player;
    if (h.on) this.up();
    if (CARRIERS[id] !== 'pan' || h.pan.kind !== id) this.dropPan(h);
    if (id !== 'magnet' && h.magnet.held.length) kitchen.dropMagnet(this, h);
    h.tool = id;
  }

  down(x, z) {
    if (this.ending) return;
    if (this.grabGold(x, z)) return;
    this.record = ECHOABLE.has(this.player.tool) ? { tool: this.player.tool, pts: [[0, x, z]] } : null;
    this.press(this.player, x, z);
  }

  move(x, z) {
    const h = this.player;
    if (!h.on) return;
    h.x = x; h.z = z;
    this.grabGold(x, z);
    if (this.record && this.record.pts.length < 1500) this.record.pts.push([h.time, x, z]);
  }

  up() {
    const h = this.player;
    if (!h.on) return;
    if (this.record) {
      this.record.pts.push([h.time, h.x, h.z]);
      this.record.duration = Math.max(0.12, h.time);
      this.last = this.record;
      this.record = null;
    }
    this.release(h);
  }

  press(h, x, z) {
    Object.assign(h, { x, z, px: x, pz: z, vx: 0, vz: 0, on: true, time: 0 });
    if (h.tool === 'finger') this.hitBlock(x, z, 1);
    if (h.tool === 'tap') this.tapAt(h, x, z);
    if (h.tool === 'soap') this.soapAt(x, z);
    if (h.tool === 'water' && onPlate(x, z, 0.6)) {
      h.puddle = { x, z, r: 0.3, salt: [], sugar: 0, age: 0, on: true, flowing: false };
      this.puddles.push(h.puddle);
    }
    if (h.tool === 'channel') this.channel = { pts: [[x, z]], length: 0, life: 25, flow: [], drawing: true };
    if (h.tool === 'sneeze') this.emit('inhale', this.gauge >= 1);
    if (h.tool === 'magnet' || h.tool === 'ice') kitchen.grab(this, h);
    if (h.tool === 'squad') kitchen.startSquad(this, x, z);
    if (CARRIERS[h.tool] === 'pan') {
      h.pan.kind = h.tool;
      if (!h.pan.held.length) Object.assign(h.pan, { x, z });
    }
  }

  release(h) {
    h.on = false;
    if (h.puddle) { h.puddle.on = false; h.puddle = null; }
    if (h.tool === 'channel' && this.channel) {
      this.channel.drawing = false;
      if (this.channel.pts.length < 3) this.channel = null;
    }
    if (h.tool === 'magnet') kitchen.dropMagnet(this, h);
    if (h.tool === 'ice') h.ice.parked = onPlate(h.ice.x, h.ice.z);
    if (h.tool === 'squad') kitchen.launchSquad(this);
    if (h.tool === 'sneeze' && this.gauge >= 1) this.sneeze(h.x, h.z, h.time);
    if (CARRIERS[h.tool] === 'pan') this.dropPan(h);
  }

  // --- outils
  finger(h, x, z, speed, ux, uz) {
    const { sim } = this, s = Math.min(speed, 34);
    sim.near(x, z, this.stats.finger, (c, dx, dz) => {
      if (sim.zone[c] > Z_PLATE) return;
      const side = dx * -uz + dz * ux;
      while (sim.head[c] >= 0) {
        this.kick++;
        const i = sim.head[c], k = sim.f[i] & OIL ? 0.45 : 1; // un grain gras traîne
        sim.fly(i, (ux * s * 1.12 + uz * side * 2.6) * k + rnd(-0.8, 0.8), rnd(0.6, 3.2) * k, (uz * s * 1.12 - ux * side * 2.6) * k + rnd(-0.8, 0.8));
      }
    });
  }

  blow(h, x, z, ux, uz) {
    const { sim } = this;
    this.blowUntil = this.time + 1.4;
    sim.near(x, z, this.stats.blow, (c) => {
      if (sim.zone[c] !== Z_PLATE) return;
      const layered = this.time - sim.sorted[c] < 5;
      this.dry(c);
      let i = sim.head[c];
      for (let k = 0; i >= 0 && k < (layered ? 6 : 3); k++) {
        const next = sim.below[i], pepper = sim.t[i] === PEPPER;
        if (sim.f[i] || sim.t[i] === RICE || sim.t[i] === IRON) { i = next; continue; } // trop gras ou trop lourd
        if (Math.random() < (pepper ? (layered ? 0.95 : 0.62) : layered ? 0.01 : 0.12)) {
          const f = pepper ? rnd(13, 24) : rnd(1.5, 4);
          sim.fly(i, ux * f + rnd(-2, 2), pepper ? rnd(6, 13) : rnd(1, 3), uz * f + rnd(-2, 2));
          this.kick++;
          if (layered && pepper && ++this.layered === 60) this.emit('combo', 'layer');
        }
        i = next;
      }
    });
    if (Math.random() < 0.8) this.emit('puff', x + rnd(-1.5, 1.5), 6, z + rnd(-1.5, 1.5), ux * 22, 2, uz * 22);
  }

  dry(c) {
    const { sim } = this;
    if (sim.head[c] < 0 || Math.random() > 0.5) return;
    let n = 0;
    for (let i = sim.head[c]; i >= 0; i = sim.below[i]) if (sim.f[i] & WET) { sim.f[i] &= ~WET; sim.y[i] += rnd(0.5); n++; }
    if (n) { this.solve('wet', n); this.kick += n; }
  }

  // Retire l'huile autour d'un point. Renvoie le nombre de grains lavés.
  wash(x, z, R) {
    const { sim } = this;
    let n = 0;
    sim.near(x, z, R, (c) => {
      for (let i = sim.head[c]; i >= 0; i = sim.below[i]) if (sim.f[i] & OIL) { sim.f[i] &= ~OIL; sim.y[i] += rnd(0.8); n++; }
    });
    if (n) this.solve('oil', n);
    return n;
  }

  tapAt(h, x, z) {
    const { sim } = this, t = h.tap, gap = this.time - t.last;
    const steady = gap > 0.18 && gap < 1 && (t.rhythm === 0 || Math.abs(gap - t.gap) < 0.14);
    t.rhythm = steady ? Math.min(8, t.rhythm + 1) : 0;
    t.gap = gap;
    t.last = this.time;
    this.hitBlock(x, z, 2);
    const R = this.stats.tap.r + t.rhythm * this.stats.tap.step;
    sim.near(x, z, R, (c) => {
      if (sim.zone[c] !== Z_PLATE || !sim.n[c]) return;
      sim.layer(c);
      sim.sorted[c] = this.time;
      const hop = rnd(0.2, 0.7);
      for (let i = sim.head[c]; i >= 0; i = sim.below[i]) sim.y[i] += hop;
    });
    this.emit('tap', x, z, R, t.rhythm);
  }

  soapAt(x, z) {
    const { sim } = this;
    const p = this.puddles.find((q) => Math.hypot(x - q.x, z - q.z) < q.r + 0.3);
    const R = p ? p.r + 3.5 : 2.6, washed = this.wash(x, z, R);
    if (!p) { this.emit('soap', x, z, washed ? R : 0); return; }
    const bowl = BOWLS[PEPPER], toBowl = Math.atan2(bowl.z - z, bowl.x - x), ids = [];
    sim.near(x, z, R, (c) => {
      if (sim.zone[c] !== Z_PLATE) return;
      for (let i = sim.head[c]; i >= 0; i = sim.below[i]) if (sim.t[i] === PEPPER && !(sim.f[i] & CORN)) ids.push(i);
    });
    for (const i of ids) {
      const dx = sim.x[i] - x, dz = sim.z[i] - z, a = Math.atan2(dz, dx) + rnd(-0.12, 0.12);
      const off = Math.abs(Math.atan2(Math.sin(a - toBowl), Math.cos(a - toBowl)));
      if (off < 0.95) sim.throwToBowl(i, PEPPER, rnd(0.7, 1.15));
      else {
        // Les autres directions s'arrêtent au bord de l'assiette.
        let d = Math.hypot(dx, dz);
        while (d < 14 && onPlate(x + Math.cos(a) * d, z + Math.sin(a) * d, 1.3)) d += 0.4;
        d -= rnd(1.2);
        sim.throwTo(i, x + Math.cos(a) * d, PLATE.y + 0.4, z + Math.sin(a) * d, rnd(0.4, 0.8));
      }
    }
    this.emit('soap', x, z, R);
    if (ids.length > 40) this.emit('combo', 'star');
  }

  // Se retenir plus longtemps agrandit l'éternuement, mais finit par emporter du sel.
  sneezePower(time) { return clamp(0.45 + time / 1.6, 0.45, 2); }

  sneeze(x, z, time) {
    const { sim } = this, power = this.sneezePower(time), ids = [];
    this.gauge = 0;
    sim.near(x, z, 3 + power * 3.2, (c) => {
      if (sim.zone[c] !== Z_PLATE) return;
      for (let i = sim.head[c]; i >= 0; i = sim.below[i]) ids.push(i);
    });
    const messy = Math.max(0, power - 1.25) * 0.5;
    for (const i of ids) {
      if (sim.f[i] & OIL) continue;
      if (sim.t[i] === PEPPER) { if (Math.random() < 0.55 + power * 0.25) sim.throwToBowl(i, PEPPER, rnd(1, 1.75)); }
      else if (Math.random() < messy) sim.throwToBowl(i, PEPPER, rnd(1, 1.75));
      else if (Math.random() < 0.3) sim.fly(i, rnd(-2, 2), rnd(3, 9), rnd(-2, 2));
    }
    this.emit('sneeze', x, z, power);
  }

  useBalloon(h, dt) {
    const { sim } = this, b = h.balloon, L = this.stats.balloon, active = h.tool === 'balloon';
    if (active) {
      const over = bowlAt(h.x, h.z), k = Math.min(1, dt * 18);
      b.x += (h.x - b.x) * k;
      b.z += (h.z - b.z) * k;
      b.y += ((over >= 0 ? 6.4 : 7.1 + (h.on ? 0 : 1.2)) + (L.size - 1) - b.y) * Math.min(1, dt * 9);
      if (h.on && over < 0 && this.damp(b, L.r)) {
        // Le sel humide prend la charge du ballon, qui lâche ses grains.
        this.shed({ held: b.held, y: b.y - 1 }, b.held.length * dt * 4 + 0.5, () => true);
        if (!(this.time - this.zapped < 1.5)) { this.zapped = this.time; this.emit('zap', b.x, b.z); }
      } else if (h.on && over < 0 && b.held.length < L.cap) {
        let room = Math.min(L.cap - b.held.length, Math.ceil(L.cap * dt * 4));
        sim.near(b.x, b.z, L.r, (c, dx, dz, d) => {
          if (sim.zone[c] !== Z_PLATE || room <= 0) return;
          let i = sim.head[c];
          for (let q = 0; i >= 0 && q < 3; q++) {
            const next = sim.below[i];
            if ((sim.t[i] === PEPPER || sim.t[i] === IRON) && !sim.f[i] && Math.random() < 0.3 * (1 - (d / L.r) * 0.7)) {
              this.stick(b, i, L); room--; this.kick++;
              break;
            }
            i = next;
          }
        });
      }
      const bowl = bowlAt(b.x, b.z);
      if (bowl >= 0 && b.held.length && Math.hypot(b.x - BOWLS[bowl].x, b.z - BOWLS[bowl].z) < 2.6) this.empty(b);
    }
    // Un ballon laissé au-dessus du tas happe le poivre soulevé par le souffle.
    if (this.time < this.blowUntil && b.held.length < L.cap) {
      const R2 = (L.r + 2.2) ** 2;
      for (let i = 0; i < sim.N && b.held.length < L.cap; i++) {
        if (sim.s[i] !== FLY || sim.t[i] !== PEPPER || sim.f[i]) continue;
        if ((sim.x[i] - b.x) ** 2 + (sim.z[i] - b.z) ** 2 < R2 && sim.y[i] > PLATE.y + 0.6) {
          this.stick(b, i, L);
          if (++this.caught === 40) this.emit('combo', 'catch');
        }
      }
    }
    for (const q of b.held) {
      const [i, ox, oy, oz] = q;
      q[4] = Math.min(1, q[4] + dt * 2.4);
      const e = q[4] * q[4] * 0.9 + 0.04;
      sim.x[i] += (b.x + ox * L.size - sim.x[i]) * e;
      sim.y[i] += (b.y + oy * L.size - sim.y[i]) * e;
      sim.z[i] += (b.z + oz * L.size - sim.z[i]) * e;
    }
  }

  // Vrai si une bonne part de la surface sous le ballon est humide.
  damp(b, R) {
    if (!this.matters.includes('wet')) return false;
    const { sim } = this;
    let wet = 0, all = 0;
    sim.near(b.x, b.z, R * 0.7, (c) => {
      if (sim.zone[c] !== Z_PLATE || sim.head[c] < 0) return;
      all++;
      if (sim.f[sim.head[c]] & WET) wet++;
    });
    return wet > 6 && wet > all * 0.2;
  }

  stick(b, i, L) {
    if (!this.sim.take(i, HELD)) return;
    const a = rnd(6.283), w = Math.acos(rnd(-1, 0.35)), r = 1.27 + (b.held.length / L.cap) * 0.3 + rnd(0.12);
    b.held.push([i, Math.sin(w) * Math.cos(a) * r, Math.cos(w) * r * 1.14, Math.sin(w) * Math.sin(a) * r, 0]);
  }

  usePan(h, dt) {
    const { sim } = this, p = h.pan, sieve = p.kind === 'sieve', L = sieve ? this.stats.sieve : this.stats.spoon;
    p.visible = CARRIERS[h.tool] === 'pan' && (h.on || p.held.length > 0);
    if (!p.visible) return;
    const over = bowlAt(h.x, h.z), k = Math.min(1, dt * 20), oldX = p.x, oldZ = p.z;
    p.x += (h.x - p.x) * k;
    p.z += (h.z - p.z) * k;
    p.y += (PLATE.y + (over >= 0 ? 0.6 : 2.4) - p.y) * Math.min(1, dt * 10);
    const vx = (p.x - oldX) / dt, speed = Math.hypot(vx, (p.z - oldZ) / dt);

    p.shake = Math.max(0, p.shake - dt * 1.6);
    if (Math.abs(vx) > 4) {
      const dir = Math.sign(vx);
      if (p.dir && dir !== p.dir) p.shake = Math.min(1, p.shake + 0.4);
      p.dir = dir;
    }

    const rice = sieve ? p.held.reduce((n, q) => n + this.lump(q[0]), 0) : 0, coarse = rice > 8 && rice > p.held.length * 0.02;
    if (h.on && onPlate(p.x, p.z)) this.scoopFirst(p, L, sieve);
    const cornsFirst = !sieve && this.time - p.cornAt < 0.6;
    if (h.on && onPlate(p.x, p.z) && p.held.length < L.cap && (p.shake < 0.2 || coarse) && !cornsFirst) {
      let room = Math.min(L.cap - p.held.length, Math.ceil(L.cap * dt * 3));
      sim.near(p.x, p.z, L.r, (c) => {
        if (sim.zone[c] !== Z_PLATE) return;
        for (let q = 0; sim.head[c] >= 0 && q < 2 && room > 0; q++, room--) this.scoop(p, sim.head[c], L);
      });
    }
    if (sieve && p.shake > 0.15) this.shed(p, p.held.length * dt * 3 * p.shake, (type, i) => {
      if (this.lump(i) || sim.f[i] & OIL || (type === PEPPER && sim.f[i] & CORN)) return false;
      return type === SALT || type === SUGAR || coarse || Math.random() < 0.015;
    });
    if (sieve) kitchen.chargeSieve(this, h, dt);
    if (!sieve && speed > 24) {
      this.shed(p, p.held.length * dt * (speed - 24) * 0.06, () => true);
      this.kick += 5;
    }
    if (!sieve && h.on) {
      const bowl = bowlAt(p.x, p.z);
      if (bowl >= 0 && p.held.length && Math.hypot(p.x - BOWLS[bowl].x, p.z - BOWLS[bowl].z) < 2.2) this.empty(p);
    }
    for (const q of p.held) {
      const [i, ox, oy, oz] = q;
      q[4] = Math.min(1, q[4] + dt * 3);
      const e = q[4] * q[4] * 0.9 + 0.08;
      sim.x[i] += (p.x + ox - sim.x[i]) * e;
      sim.y[i] += (p.y + oy + p.shake * rnd(0.3) - sim.y[i]) * e;
      sim.z[i] += (p.z + oz - sim.z[i]) * e;
    }
  }

  // Trop gros pour les mailles du tamis, et sans place dans un bol.
  lump(i) { return this.sim.t[i] === RICE || (this.sim.t[i] === SUGAR && (this.sim.f[i] & CARAMEL) > 0); }

  // La cuillère prend d'abord les gros grains de poivre, et rien d'autre tant qu'il y en a.
  // Le tamis prend d'abord le riz et le caramel.
  scoopFirst(p, L, sieve) {
    if (!(sieve ? this.matters.includes('rice') || this.matters.includes('sugar') : this.matters.includes('corn'))) return;
    const { sim } = this;
    let n = 0;
    sim.near(p.x, p.z, L.r, (c) => {
      if (sim.zone[c] !== Z_PLATE) return;
      for (let i = sim.head[c], q = 0; i >= 0 && q < 16 && p.held.length < L.cap; q++) {
        const next = sim.below[i];
        if (sieve ? this.lump(i) : sim.t[i] === PEPPER && sim.f[i] & CORN) { this.scoop(p, i, L); n++; }
        i = next;
      }
    });
    this.kick += n;
    if (sieve) return;
    if (n) this.solve('corn', n);
    if (n > 1) p.cornAt = this.time;
  }

  scoop(p, i, L) {
    if (!this.sim.take(i, HELD)) return;
    const a = rnd(6.283), q = Math.sqrt(Math.random()), g = this.scale.grain;
    const depth = (L.cap * 0.0026 * g ** 3) / (L.r * L.r); // épaisseur du tas porté
    p.held.push([i, Math.cos(a) * q * (L.r - 0.25), 0.1 + rnd(depth) * (1.3 - q * q), Math.sin(a) * q * (L.r - 0.25), 0]);
  }

  // Laisse tomber une partie du contenu, grain par grain.
  shed(p, amount, keep) {
    const { sim } = this;
    let n = Math.floor(amount + Math.random());
    while (n-- > 0 && p.held.length) {
      const k = (Math.random() * p.held.length) | 0, i = p.held[k][0];
      if (!keep(sim.t[i], i)) continue;
      p.held[k] = p.held[p.held.length - 1];
      p.held.pop();
      sim.s[i] = FLY;
      sim.y[i] = p.y - 0.2;
      sim.vx[i] = rnd(-1, 1); sim.vz[i] = rnd(-1, 1); sim.vy[i] = -5;
      this.kick++;
    }
  }

  dropPan(h) {
    const p = h.pan;
    if (!p.held.length) return;
    // Un tamis électrisé garde son poivre tant qu'il n'est pas au-dessus du bol de poivre.
    if (p.kind === 'sieve' && p.charged > 0 && !this.ending && bowlAt(p.x, p.z) === SALT) return;
    this.empty(p);
  }

  empty(carrier) {
    const { sim } = this, bowl = bowlAt(carrier.x, carrier.z), n = carrier.held.length;
    let rice = 0;
    for (const [i] of carrier.held) {
      if (this.lump(i) && bowl < 0) { this.discard(i); rice += sim.t[i] === RICE; continue; }
      sim.s[i] = FLY;
      sim.vx[i] = rnd(-2.2, 2.2); sim.vz[i] = rnd(-2.2, 2.2); sim.vy[i] = rnd(-9, 1);
      if (bowl < 0) continue;
      const b = BOWLS[bowl], dx = b.x - sim.x[i], dz = b.z - sim.z[i];
      if (Math.hypot(dx, dz) > 2.8) { sim.vx[i] = dx * 2.4; sim.vz[i] = dz * 2.4; }
    }
    if (carrier.kind === 'sieve' && rice) this.solve('rice', rice);
    carrier.held = [];
    if (n > 30) this.emit('pop');
  }

  // Jette un intrus sur la nappe, d'où il disparaît.
  discard(i) {
    const { sim } = this, side = sim.x[i] < 0 ? -1 : 1;
    sim.y[i] = Math.max(sim.y[i], PLATE.y + 1);
    sim.throwTo(i, side * rnd(10, 11.4), 0, rnd(-6, 5), rnd(0.7, 1.1));
  }

  // --- eau et rigole
  stepWater(dt) {
    const { sim } = this, ch = this.channel;
    if (ch && !ch.drawing && (ch.life -= dt) <= 0 && !ch.flow.length) this.channel = null;
    for (const p of this.puddles.slice()) {
      let link = -1;
      if (ch && !ch.drawing && ch.life > 0) {
        link = ch.pts.findIndex((q) => Math.hypot(q[0] - p.x, q[1] - p.z) < p.r + 0.3);
        if (link === ch.pts.length - 1) link = -1;
      }
      p.flowing = link >= 0;
      if (p.on) p.r = Math.min(this.stats.water, p.r + dt * 2.6);
      else if (p.flowing) p.age = Math.min(p.age, 0.5);
      else if ((p.age += dt) > 1.3) p.r -= dt * 1.25;

      if (p.r > 0.25) this.dissolve(p, dt);
      for (const b of this.blocks.slice()) if (Math.hypot(b.x - p.x, b.z - p.z) < p.r + b.r * 0.5) this.damageBlock(b, dt * 1.2);

      if (p.flowing && p.salt.length) {
        const n = Math.min(p.salt.length, Math.ceil(p.salt.length * dt * 1.5 + 3)), delay = ((ch.pts.length - link) * 0.4) / 11;
        for (let k = 0; k < n; k++) ch.flow.push([p.salt.pop(), delay]);
      }
      if (!p.on && p.age > 1.3 && p.salt.length) { // la flaque sèche et rend un tas de sel pur
        const n = Math.min(p.salt.length, Math.ceil(p.salt.length * dt * 1.6 + 6));
        for (let k = 0; k < n; k++) this.emerge(p.salt.pop(), p.x, p.z, Math.max(0.6, Math.min(1.9, p.r)));
        this.kick += n * 0.3;
      }
      if (p.r < 0.25 && p.age > 1 && !p.salt.length) this.puddles.splice(this.puddles.indexOf(p), 1);
    }
    if (ch && ch.flow.length) {
      const [x, z] = ch.pts[ch.pts.length - 1];
      ch.flow = ch.flow.filter((f) => {
        if ((f[1] -= dt) > 0) return true;
        this.emerge(f[0], x, z, 0.5);
        this.kick += 0.4;
        return false;
      });
    }
  }

  dissolve(p, dt) {
    const { sim } = this, melt = 1 - Math.exp(-dt * 9), push = 1 - Math.exp(-dt * 25);
    let rice = 0;
    sim.near(p.x, p.z, p.r, (c, dx, dz, d) => {
      if (sim.zone[c] !== Z_PLATE) return;
      let i = sim.head[c];
      for (let q = 0; i >= 0 && q < 3; q++) {
        const next = sim.below[i];
        if (sim.t[i] === RICE) rice++;
        else if (sim.f[i] & OIL) { /* l'eau glisse sur les grains gras */ }
        else if (sim.t[i] === IRON) { /* trop lourde pour flotter */ }
        else if (sim.t[i] === SALT || (sim.t[i] === SUGAR && !sim.f[i])) {
          if (p.age < 1.3 && Math.random() < melt && sim.take(i, GONE)) { sim.f[i] = 0; p.salt.push(i); if (sim.t[i] === SUGAR && ++p.sugar === 40) this.emit('sweet'); this.kick += 0.3; }
        } else if (Math.random() < push) {
          const e = d || 1, f = 9 + (p.r - d) * 3;
          sim.fly(i, (dx / e) * f + rnd(-1, 1), rnd(2, 5), (dz / e) * f + rnd(-1, 1));
        }
        i = next;
      }
    });
    if (rice > 25) { // le riz boit la flaque
      p.r -= dt * Math.min(5, (rice - 20) * 0.06);
      p.age = Math.max(p.age, p.on ? 0 : 1.31);
      if (!p.drunk) { p.drunk = true; this.emit('drink'); }
    }
  }

  emerge(i, x, z, r) {
    const { sim } = this, a = rnd(6.283), q = r * Math.sqrt(Math.random());
    sim.s[i] = FLY;
    sim.x[i] = x + Math.cos(a) * q; sim.z[i] = z + Math.sin(a) * q;
    sim.y[i] = sim.topAt(sim.x[i], sim.z[i]) + rnd(0.1, 0.7);
    sim.vx[i] = sim.vy[i] = sim.vz[i] = 0;
  }

  // --- écho
  toggleEcho() {
    if (this.echo && this.echo.gesture === this.last) { this.stopEcho(); return false; }
    if (!this.last) return null;
    this.stopEcho();
    this.echo = { gesture: this.last, t: -0.3 };
    this.ghost.tool = this.last.tool;
    this.hands = [this.player, this.ghost];
    return true;
  }

  stopEcho() {
    const h = this.ghost;
    if (h.on) this.release(h);
    if (h.balloon.held.length) this.empty(h.balloon);
    if (h.ice.held.length) this.empty(h.ice);
    h.ice.parked = false;
    this.dropPan(h);
    this.echo = null;
    this.hands = [this.player];
  }

  stepEcho(dt) {
    const e = this.echo, h = this.ghost;
    if (!e) return;
    const { pts, duration, tool } = e.gesture, before = e.t;
    e.t += dt * this.stats.echo;
    if (before <= 0 && e.t > 0) this.press(h, pts[0][1], pts[0][2]);
    if (h.on) {
      let k = pts.findIndex((p) => p[0] >= e.t);
      if (k < 0) k = pts.length - 1;
      const b = pts[k], a = pts[Math.max(0, k - 1)], u = b[0] > a[0] ? clamp((e.t - a[0]) / (b[0] - a[0]), 0, 1) : 1;
      h.x = a[1] + (b[1] - a[1]) * u;
      h.z = a[2] + (b[2] - a[2]) * u;
    }
    if (e.t >= duration) {
      if (h.on) this.release(h);
      e.t = tool === 'water' ? -3 : tool === 'tap' ? -0.3 : -0.45;
    }
  }

  // --- grain doré
  stepGold(dt) {
    if (this.gold) {
      this.gold.life -= dt;
      if (this.gold.life <= 0) this.gold = null;
      return;
    }
    if (this.ending || this.sim.done < this.sim.dots * 0.05 || (this.goldTimer -= dt) > 0) return;
    const a = rnd(6.283), r = rnd(1, 5);
    this.gold = { x: PLATE.x + Math.cos(a) * r, z: PLATE.z + Math.sin(a) * r, life: 6 };
    this.goldTimer = this.levels.nose ? rnd(35, 60) : rnd(70, 110);
    this.emit('gold');
  }

  grabGold(x, z) {
    const g = this.gold;
    if (!g || Math.hypot(x - g.x, z - g.z) > 1.5) return false;
    this.gold = null;
    this.emit('goldTaken');
    return true;
  }

  // --- fin d'un tas
  // Rend au tas tout ce qui est porté, dissous ou enfermé.
  releaseAll() {
    if (this.player.on) this.up();
    this.stopEcho();
    if (this.player.balloon.held.length) this.empty(this.player.balloon);
    this.dropPan(this.player);
    kitchen.releaseKitchen(this);
    for (const p of this.puddles) for (const i of p.salt) this.emerge(i, p.x, p.z, 1);
    if (this.channel) for (const [i] of this.channel.flow) this.emerge(i, PLATE.x, PLATE.z, 1);
    this.puddles = [];
    this.channel = null;
    while (this.blocks.length) this.damageBlock(this.blocks[0], 99);
    this.gold = null;
  }

  sweep(retry = false) {
    const { sim } = this;
    this.releaseAll();
    for (let i = 0; i < sim.N; i++) {
      if (sim.s[i] === REST && sim.zone[sim.c[i]] >= Z_BOWL) continue;
      if (sim.t[i] > SALT) { if (sim.s[i] !== GONE) this.discard(i); continue; }
      if (sim.s[i] === FLY && bowlAt(sim.x[i], sim.z[i]) >= 0) continue;
      if (retry) sim.y[i] = Math.max(sim.y[i], 6); // coincé contre un bol : il repart d'au-dessus
      sim.throwToBowl(i, sim.t[i], rnd(1, 1.8));
    }
  }

  // Compte les intrus au plus deux fois par seconde, et prévient quand il ne reste qu'eux.
  intrudersLeft() {
    if (this.sim.N === this.sim.dots) return false;
    if (this.time < (this.nextCount || 0)) return true;
    this.nextCount = this.time + 0.5;
    const { rice, sugar, iron } = this.sim.census(), many = rice + sugar + iron > this.sim.dots * INTRUDERS_AT;
    if (many && !this.warned) { this.warned = true; this.emit('intruders'); }
    return many;
  }

  checkEnd(dt) {
    const { sim } = this, left = sim.dots - sim.done;
    if (this.ending === 0) {
      if (left > sim.dots * SWEEP_AT || this.intrudersLeft()) return;
      this.ending = 1;
      this.endTime = 0;
      this.sweep();
      this.emit('sweep');
      return;
    }
    this.endTime += dt;
    if (this.ending === 1) {
      if (left > 0) {
        if (this.endTime > 3.5) { this.endTime = 0; this.sweep(true); }
        return;
      }
      if (sim.purity >= this.scale.minPurity) {
        this.ending = 3;
        this.emit('batchDone', sim.purity);
      } else {
        this.ending = 2;
        this.endTime = 0;
        this.emit('returned', sim.returnBad());
      }
    } else if (this.ending === 2 && this.endTime > 2) this.ending = 0;
  }

  step(dt) {
    const { sim } = this;
    this.time += dt;
    this.kick = 0;
    this.stepEcho(dt);
    for (const h of this.hands) {
      if (h.on) h.time += dt;
      h.vx += ((h.x - h.px) / dt - h.vx) * 0.6;
      h.vz += ((h.z - h.pz) / dt - h.vz) * 0.6;
      const dist = Math.hypot(h.x - h.px, h.z - h.pz), speed = Math.hypot(h.vx, h.vz);
      if (h.on && speed > 0.6) {
        const steps = Math.max(1, Math.ceil(dist / 0.5)), ux = h.vx / speed, uz = h.vz / speed;
        for (let q = 1; q <= steps; q++) {
          const x = h.px + ((h.x - h.px) * q) / steps, z = h.pz + ((h.z - h.pz) * q) / steps;
          if (h.tool === 'finger') this.finger(h, x, z, speed, ux, uz);
          if (h.tool === 'blow' && speed > 5) this.blow(h, x, z, ux, uz);
          if (h.tool === 'squad') kitchen.drawSquad(this, x, z);
          if (h.tool === 'channel' && this.channel) this.drawChannel(x, z);
        }
      }
      h.balloon.visible = this.levels.balloon > 0 && (!h.ghost || h.tool === 'balloon');
      if (h.balloon.visible) this.useBalloon(h, dt);
      this.usePan(h, dt);
      kitchen.stepHand(this, h, dt, speed);
      h.px = h.x; h.pz = h.z;
    }
    kitchen.stepSquad(this, dt);
    this.stepWater(dt);
    for (const b of this.blocks) b.hit = Math.max(0, b.hit - dt * 5);
    this.stepGold(dt);
    sim.step(dt);
    if (this.levels.sneeze && !this.ending) {
      const before = this.gauge;
      this.gauge = Math.min(1, this.gauge + (sim.airPepper / sim.N) * dt * 1.1 * this.stats.sneeze);
      if (before < 1 && this.gauge >= 1) this.emit('gaugeFull');
    }
    this.checkEnd(dt);
  }

  drawChannel(x, z) {
    const ch = this.channel, last = ch.pts[ch.pts.length - 1], d = Math.hypot(x - last[0], z - last[1]);
    if (d < 0.4 || ch.length > 34) return;
    ch.pts.push([x, z]);
    ch.length += d;
  }
}

