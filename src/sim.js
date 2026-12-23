// Simulation des grains : colonnes empilées au repos, trajectoires balistiques en vol.
import { INTRUDER_WEIGHT } from './config.js';

export const GRAVITY = 42;
export const PLATE = { x: 0, z: -1, r: 9, y: 4.4 };
export const BOWLS = [{ x: -4.3, z: 12.3, r: 4.1 }, { x: 4.3, z: 12.3, r: 4.1 }]; // 0 poivre, 1 sel
export const REST = 0, FLY = 1, HELD = 2, GONE = 3;
// États d'un grain de sel ou de poivre, cumulables.
export const OIL = 1, WET = 2, CORN = 4, CARAMEL = 8; // CORN : gros grain de poivre, ou gros cristal de sel
export const Z_TABLE = 0, Z_PLATE = 1, Z_BOWL = 2, Z_BLOCK = 4; // bols : 2 et 3

const X0 = -12, Z0 = -12, W = 24.2, D = 30;
export const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const bowlY = (r) => 0.4 + 2.6 * Math.pow(r / 4.1, 3);
export const bowlAt = (x, z) => BOWLS.findIndex((b) => Math.hypot(x - b.x, z - b.z) < b.r);

export class Sim {
  // `dots` grains de sel et de poivre, puis des intrus : [riz, sucre, limaille].
  constructor(dots, grain = 1, extras = [0, 0, 0]) {
    const count = dots + extras[0] + extras[1] + extras[2];
    this.extras = extras;
    this.dots = dots;
    this.N = count;
    this.grain = grain;
    this.CS = 0.18 * grain;
    this.LH = 0.125 * grain;
    this.NX = Math.ceil(W / this.CS);
    this.NZ = Math.ceil(D / this.CS);
    const f = () => new Float32Array(count);
    this.x = f(); this.y = f(); this.z = f();
    this.vx = f(); this.vy = f(); this.vz = f();
    this.jx = f(); this.jz = f(); this.age = f();
    this.t = new Uint8Array(count);
    this.f = new Uint8Array(count);
    this.s = new Uint8Array(count).fill(GONE);
    this.c = new Int32Array(count);
    this.l = new Uint16Array(count);
    this.below = new Int32Array(count);
    const M = this.NX * this.NZ;
    this.base = new Float32Array(M);
    this.zone = new Int8Array(M);
    this.n = new Uint16Array(M);
    this.head = new Int32Array(M).fill(-1);
    this.sorted = new Float32Array(M).fill(-99); // date du dernier tapotement, par case
    this.queue = [];
    this.queued = new Uint8Array(M);
    this.around = [1, -1, this.NX, -this.NX, this.NX + 1, this.NX - 1, -this.NX + 1, -this.NX - 1];
    this.good = [0, 0];
    this.bad = [0, 0, 0, 0, 0];
    this.air = 0;
    this.airPepper = 0;
    this.onLand = () => {};
    this.onSort = () => {};
    for (let c = 0; c < M; c++) this.resetCell(c);
  }

  cx(c) { return X0 + ((c % this.NX) + 0.5) * this.CS; }
  cz(c) { return Z0 + (((c / this.NX) | 0) + 0.5) * this.CS; }

  resetCell(c) {
    const x = this.cx(c), z = this.cz(c), r = Math.hypot(x - PLATE.x, z - PLATE.z);
    let base = 0, zone = Z_TABLE;
    if (r < PLATE.r) { base = PLATE.y + (r > 7.6 ? 0.42 * ((r - 7.6) / 1.4) ** 2 : 0); zone = Z_PLATE; }
    BOWLS.forEach((b, j) => {
      const q = Math.hypot(x - b.x, z - b.z);
      if (q < b.r) { base = bowlY(q); zone = Z_BOWL + j; }
    });
    this.base[c] = base;
    this.zone[c] = zone;
  }

  cell(x, z) {
    const i = Math.floor((x - X0) / this.CS), k = Math.floor((z - Z0) / this.CS);
    return i < 1 || k < 1 || i >= this.NX - 1 || k >= this.NZ - 1 ? -1 : k * this.NX + i;
  }

  top(c) { return this.base[c] + this.n[c] * this.LH; }
  topAt(x, z) { const c = this.cell(x, z); return c < 0 ? 0 : this.top(c); }

  dirty(c) { if (!this.queued[c]) { this.queued[c] = 1; this.queue.push(c); } }

  push(i, c) {
    const j = 0.08 * this.grain;
    this.s[i] = REST; this.c[i] = c; this.l[i] = this.n[c]++;
    this.below[i] = this.head[c]; this.head[c] = i;
    this.jx[i] = rnd(-j, j); this.jz[i] = rnd(-j, j); this.age[i] = 0;
    this.dirty(c);
  }

  remove(i) {
    const c = this.c[i];
    let h = this.head[c];
    if (h === i) this.head[c] = this.below[i];
    else {
      while (h >= 0) {
        this.l[h]--;
        if (this.below[h] === i) { this.below[h] = this.below[i]; break; }
        h = this.below[h];
      }
    }
    this.n[c]--;
    this.dirty(c);
    this.dirty(c - 1); this.dirty(c + 1); this.dirty(c - this.NX); this.dirty(c + this.NX);
  }

  // Détache un grain, sauf s'il est déjà rangé dans un bol.
  take(i, state) {
    if (this.s[i] === REST) {
      if (this.zone[this.c[i]] >= Z_BOWL) return false;
      this.remove(i);
    }
    this.s[i] = state;
    return true;
  }

  fly(i, vx, vy, vz) {
    if (!this.take(i, FLY)) return;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
  }

  // Lance un grain en cloche pour qu'il retombe exactement sur la cible.
  throwTo(i, x, y, z, time) {
    this.y[i] = Math.max(this.y[i], this.topAt(this.x[i], this.z[i]) + 0.05); // un grain enfoui part de la surface
    this.fly(i, (x - this.x[i]) / time, (y - this.y[i]) / time + (GRAVITY * time) / 2, (z - this.z[i]) / time);
  }

  throwToBowl(i, bowl, time, spread = 2.7) {
    const b = BOWLS[bowl], a = rnd(6.283), r = spread * Math.sqrt(Math.random());
    this.throwTo(i, b.x + Math.cos(a) * r, 1.5, b.z + Math.sin(a) * r, time);
  }

  throwToPlate(i, time, radius = 5) {
    const a = rnd(6.283), r = radius * Math.sqrt(Math.random());
    this.throwTo(i, PLATE.x + Math.cos(a) * r, PLATE.y + 0.5, PLATE.z + Math.sin(a) * r, time);
  }

  // Pose le tas. `done` reprend une partie : { good:[poivre, sel], bad:[poivre, sel] }.
  fill(done = { good: [0, 0], bad: [0, 0] }) {
    this.good = [0, 0];
    this.bad = [0, 0, 0, 0, 0];
    const [rice, sugar] = this.extras;
    const inBowl = [];
    for (let type = 0; type < 2; type++) {
      for (let k = 0; k < done.good[type]; k++) inBowl.push([type, type]);
      for (let k = 0; k < done.bad[type]; k++) inBowl.push([type, 1 - type]);
    }
    const half = this.dots >> 1, used = [0, 0];
    for (let i = 0; i < this.N; i++) {
      const placed = inBowl[i];
      if (placed) {
        const [type, bowl] = placed, b = BOWLS[bowl], a = rnd(6.283), r = 2.6 * Math.sqrt(Math.random());
        this.t[i] = type;
        used[type]++;
        this.push(i, this.cell(b.x + Math.cos(a) * r, b.z + Math.sin(a) * r));
        (type === bowl ? this.good : this.bad)[type]++;
        continue;
      }
      const left = this.dots - i, pepperLeft = half - used[0];
      this.t[i] = i >= this.dots ? (i < this.dots + rice ? 2 : i < this.dots + rice + sugar ? 3 : 4) : Math.random() * left < pepperLeft ? 0 : 1;
      if (i < this.dots) used[this.t[i]]++;
      let c;
      do {
        const a = rnd(6.283), r = 5.6 * Math.pow(Math.random(), 0.72) * (1 + 0.1 * Math.sin(a * 3 + 1) + 0.06 * Math.sin(a * 5));
        c = this.cell(PLATE.x + Math.cos(a) * r, PLATE.z - 0.4 + Math.sin(a) * r);
      } while (this.zone[c] !== Z_PLATE);
      this.push(i, c);
    }
    for (let k = 0; k < 400 && this.queue.length; k++) this.relax(1e6);
    for (let i = 0; i < this.N; i++) {
      this.x[i] = this.restX(i); this.z[i] = this.restZ(i); this.y[i] = this.restY(i);
    }
  }

  restX(i) { return this.cx(this.c[i]) + this.jx[i]; }
  restZ(i) { return this.cz(this.c[i]) + this.jz[i]; }
  restY(i) { return this.base[this.c[i]] + (this.l[i] + 0.5) * this.LH; }

  // Avalanches : une colonne trop haute verse vers sa voisine la plus basse.
  relax(max) {
    const queue = this.queue, { around, zone, NX, NZ } = this, slope = 0.24 * this.grain;
    this.queue = [];
    let moved = 0;
    for (let a = 0; a < queue.length; a++) {
      const c = queue[a];
      this.queued[c] = 0;
      if (moved > max) { this.dirty(c); continue; }
      if (!this.n[c]) continue;
      const h = this.top(c), o = (Math.random() * 8) | 0;
      let best = slope, to = -1;
      for (let k = 0; k < 8; k++) {
        const j = (k + o) & 7, d = c + around[j];
        if (d < 0 || d >= NX * NZ || zone[d] !== zone[c]) continue;
        const s = (h - this.top(d)) / (j < 4 ? 1 : 1.414);
        if (s > best) { best = s; to = d; }
      }
      if (to < 0) continue;
      const i = this.head[c], age = this.age[i];
      this.head[c] = this.below[i];
      this.n[c]--;
      this.push(i, to);
      this.age[i] = age;
      moved++;
      this.dirty(c);
      for (const e of around) { const d = c + e; if (d > 0 && d < NX * NZ && this.n[d]) this.dirty(d); }
    }
  }

  // Appelle fn(case, dx, dz, distance) pour chaque case autour d'un point.
  near(x, z, R, fn) {
    const { CS, NX, NZ } = this;
    const i0 = Math.max(1, ((x - R - X0) / CS) | 0), i1 = Math.min(NX - 2, ((x + R - X0) / CS) | 0);
    const k0 = Math.max(1, ((z - R - Z0) / CS) | 0), k1 = Math.min(NZ - 2, ((z + R - Z0) / CS) | 0);
    for (let k = k0; k <= k1; k++) {
      for (let i = i0; i <= i1; i++) {
        const dx = X0 + (i + 0.5) * CS - x, dz = Z0 + (k + 0.5) * CS - z, d = Math.hypot(dx, dz);
        if (d < R) fn(k * NX + i, dx, dz, d);
      }
    }
  }

  // Mouille ou graisse le tas par plaques, jusqu'à `budget` grains.
  stain(flag, budget = Infinity, patches = 3) {
    const turn = rnd(6.283);
    for (let k = 0; k < patches; k++) {
      const a = turn + (k / patches) * 6.283, d = rnd(2, 3.6);
      this.near(PLATE.x + Math.cos(a) * d, PLATE.z + Math.sin(a) * d, 2.1, (c) => {
        if (this.zone[c] !== Z_PLATE) return;
        for (let i = this.head[c]; i >= 0 && budget > 0; i = this.below[i]) {
          if (this.t[i] > 1 || this.f[i]) continue;
          this.f[i] = flag;
          budget--;
        }
      });
    }
  }

  // Transforme du poivre moulu en gros grains.
  addCorns(count) {
    for (let i = 0; i < this.dots && count > 0; i++) {
      if (this.t[i] !== 0 || this.f[i] || this.s[i] !== REST || this.zone[this.c[i]] !== Z_PLATE) continue;
      this.f[i] = CORN;
      count--;
    }
  }

  // Ce qui reste à traiter hors des bols, pour la sauvegarde.
  census() {
    const left = { wet: 0, oil: 0, corn: 0, rice: 0, sugar: 0, iron: 0 };
    for (let i = 0; i < this.N; i++) {
      if (this.s[i] === REST && this.zone[this.c[i]] >= Z_BOWL) continue;
      if (this.t[i] > 1) { if (this.s[i] !== GONE) left[['rice', 'sugar', 'iron'][this.t[i] - 2]]++; continue; }
      if (this.f[i] & OIL) left.oil++;
      if (this.f[i] & WET) left.wet++;
      if (this.f[i] & CORN) left.corn++;
    }
    return left;
  }

  // Remonte le poivre au-dessus du sel dans une colonne, les plus gros grains en premier.
  layer(c) {
    const corns = [], pepper = [], salt = [];
    for (let i = this.head[c]; i >= 0; i = this.below[i]) (this.t[i] !== 0 ? salt : this.f[i] & CORN ? corns : pepper).push(i);
    const order = corns.concat(pepper, salt); // du haut vers le bas
    this.head[c] = order.length ? order[0] : -1;
    order.forEach((i, k) => {
      this.below[i] = k + 1 < order.length ? order[k + 1] : -1;
      this.l[i] = order.length - 1 - k;
    });
  }

  // Les grains mal rangés quittent leur bol et reviennent dans l'assiette.
  returnBad() {
    let n = 0;
    for (let i = 0; i < this.N; i++) {
      if (this.s[i] !== REST) continue;
      const zone = this.zone[this.c[i]];
      if (zone !== Z_BOWL && zone !== Z_BOWL + 1) continue;
      if (this.t[i] === zone - Z_BOWL) continue;
      this.remove(i);
      this.bad[this.t[i]]--;
      this.s[i] = FLY;
      this.throwToPlate(i, rnd(1, 1.7));
      n++;
    }
    return n;
  }

  get done() { return this.good[0] + this.good[1] + this.bad[0] + this.bad[1]; }
  get purity() {
    const wrong = this.bad.reduce((a, b, type) => a + b * (type > 1 ? INTRUDER_WEIGHT : 1), 0), all = wrong + this.good[0] + this.good[1];
    return all ? 1 - wrong / all : 1;
  }

  step(dt) {
    this.relax(9000);
    const { x, y, z, vx, vy, vz, s, c, base, n, LH } = this, ease = 1 - Math.exp(-dt * 22), drag = Math.pow(0.8, dt * 60);
    let air = 0, airPepper = 0;
    for (let i = 0; i < this.N; i++) {
      if (s[i] === REST) {
        x[i] += (this.restX(i) - x[i]) * ease;
        y[i] += (this.restY(i) - y[i]) * ease;
        z[i] += (this.restZ(i) - z[i]) * ease;
        if (this.t[i] > 1 && this.zone[c[i]] === Z_TABLE) { // un intrus écarté disparaît
          if ((this.age[i] += dt) > 0.5) { this.remove(i); s[i] = GONE; }
          continue;
        }
        // Un grain tombé sur la nappe revient dans l'assiette au bout de trois secondes.
        if (this.zone[c[i]] === Z_TABLE && (this.age[i] += dt) > 3 + (i % 50) * 0.05) {
          this.remove(i);
          s[i] = FLY;
          const a = rnd(6.283), r = 4.5 * Math.sqrt(Math.random());
          x[i] = PLATE.x + Math.cos(a) * r; z[i] = PLATE.z + Math.sin(a) * r; y[i] = 16 + rnd(4);
          vx[i] = vz[i] = 0; vy[i] = -4;
        }
        continue;
      }
      if (s[i] !== FLY) continue;
      air++;
      if (this.t[i] === 0) airPepper++;
      const px = x[i], pz = z[i];
      vy[i] -= GRAVITY * dt;
      x[i] += vx[i] * dt; y[i] += vy[i] * dt; z[i] += vz[i] * dt;
      let C = this.cell(x[i], z[i]);
      if (C < 0) {
        x[i] = px; z[i] = pz; vx[i] *= -0.4; vz[i] *= -0.4;
        C = this.cell(px, pz);
        if (C < 0) { x[i] = 0; z[i] = -1; y[i] = 12; vx[i] = vz[i] = 0; continue; }
      }
      let h = base[C] + n[C] * LH;
      if (y[i] >= h) continue;
      if (h - y[i] > 0.75 + Math.max(0, -vy[i] * dt)) { // paroi : le grain rebondit
        x[i] = px; z[i] = pz; vx[i] *= -0.25; vz[i] *= -0.25;
        const back = this.cell(px, pz);
        if (back >= 0) C = back;
        h = base[C] + n[C] * LH;
        if (y[i] > h) continue;
      }
      y[i] = h + 0.01;
      const zone = this.zone[C];
      if (zone === Z_BLOCK) { // rien ne repose sur un bloc : le grain glisse vers l'extérieur
        const a = Math.atan2(z[i] - PLATE.z, x[i] - PLATE.x) + rnd(-1.5, 1.5);
        vx[i] = Math.cos(a) * 4; vz[i] = Math.sin(a) * 4; vy[i] = 4;
        continue;
      }
      vx[i] *= drag; vz[i] *= drag;
      if (vy[i] < -7) {
        this.onLand(zone, this.t[i]);
        vy[i] *= -0.22; vx[i] += rnd(-1, 1); vz[i] += rnd(-1, 1);
      } else vy[i] = 0;
      if (zone >= Z_BOWL) {
        const type = this.t[i], ok = type === zone - Z_BOWL;
        (ok ? this.good : this.bad)[type]++;
        this.push(i, C);
        this.onSort(type, ok, this.f[i]);
      } else if (vx[i] * vx[i] + vz[i] * vz[i] < 1.6 && vy[i] <= 2) this.push(i, C);
    }
    this.air = air;
    this.airPepper = airPepper;
  }
}
