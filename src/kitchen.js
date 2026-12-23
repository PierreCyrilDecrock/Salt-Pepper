// Outils de la cuisine : aimant, glaçon, loupe et escadrille de ballons.
// Chaque fonction reçoit le monde, comme les méthodes de world.js.
import { PEPPER, SALT, SUGAR, IRON } from './config.js';
import { PLATE, BOWLS, HELD, GONE, Z_PLATE, OIL, CORN, CARAMEL, bowlAt, rnd } from './sim.js';
import { onPlate } from './world.js';

const CHARGE = 15; // secondes pendant lesquelles le tamis reste électrisé
const nearBowl = (o, bowl, r) => Math.hypot(o.x - BOWLS[bowl].x, o.z - BOWLS[bowl].z) < r;

export function grab(world, h) {
  const o = h.tool === 'ice' ? h.ice : h.magnet;
  if (!o.visible) { o.x = h.x; o.z = h.z; }
  o.visible = true;
}

export function stepHand(world, h, dt, speed) {
  h.magnet.visible = h.tool === 'magnet' && h.on;
  if (h.magnet.visible) stepMagnet(world, h, dt);
  stepIce(world, h, dt, speed);
  if (h.tool === 'lens' && h.on) stepLens(world, h, dt, speed);
}

// Rapproche les grains portés de leur place autour de l'objet.
function carry(sim, o, dt) {
  for (const q of o.held) {
    const [i, ox, oy, oz] = q;
    q[4] = Math.min(1, q[4] + dt * 3);
    const e = q[4] * q[4] * 0.9 + 0.06;
    sim.x[i] += (o.x + ox - sim.x[i]) * e;
    sim.y[i] += (o.y + oy - sim.y[i]) * e;
    sim.z[i] += (o.z + oz - sim.z[i]) * e;
  }
}

// --- aimant : la limaille saute dessus, même enfouie. Relâcher la jette.
function stepMagnet(world, h, dt) {
  const { sim } = world, m = h.magnet, L = world.stats.magnet, k = Math.min(1, dt * 18);
  m.x += (h.x - m.x) * k;
  m.z += (h.z - m.z) * k;
  m.y += (PLATE.y + 3.4 - m.y) * Math.min(1, dt * 9);
  let room = Math.min(L.cap - m.held.length, Math.ceil(L.cap * dt * 3));
  if (world.matters.includes('iron')) {
    sim.near(m.x, m.z, L.r, (c) => {
      if (sim.zone[c] !== Z_PLATE) return;
      for (let i = sim.head[c], q = 0; i >= 0 && q < 12 && room > 0; q++) {
        const next = sim.below[i];
        if (sim.t[i] === IRON && Math.random() < 0.35 && sim.take(i, HELD)) {
          const a = rnd(6.283), r = 1.1 * Math.sqrt(Math.random());
          m.held.push([i, Math.cos(a) * r, -0.45 - rnd(0.9) * (1.2 - r), Math.sin(a) * r, 0]);
          room--;
          world.kick++;
        }
        i = next;
      }
    });
  }
  carry(sim, m, dt);
}

export function dropMagnet(world, h) {
  const { held } = h.magnet;
  for (const [i] of held) world.discard(i);
  if (held.length) { world.solve('iron', held.length); world.emit('pop'); }
  h.magnet.held = [];
}

// --- glaçon : il grossit en roulant sur le sel. Le sucre s'y colle aussi.
export const iceSize = (world, ice) => 1 + (ice.held.length / world.stats.ice.cap) * 0.8;

function stepIce(world, h, dt, speed) {
  const { sim } = world, ice = h.ice, L = world.stats.ice, active = h.tool === 'ice';
  ice.visible = world.time >= ice.frozenAt && ((active && h.on) || ice.parked || ice.held.length > 0);
  if (!ice.visible) return;
  const size = iceSize(world, ice);
  if (active && h.on) {
    ice.parked = false;
    const k = Math.min(1, dt * 14), dx = (h.x - ice.x) * k, dz = (h.z - ice.z) * k, d = Math.hypot(dx, dz);
    ice.x += dx;
    ice.z += dz;
    if (d > 1e-4) roll(ice.held, dx / d, dz / d, d / size);
    if (speed > 1 && onPlate(ice.x, ice.z) && ice.held.length < L.cap) pickSalt(world, ice, L, Math.ceil(L.cap * dt * Math.min(1.6, speed * 0.11)));
    const bowl = bowlAt(ice.x, ice.z);
    if (bowl >= 0 && ice.held.length && nearBowl(ice, bowl, 2.4)) world.empty(ice);
  }
  const ground = bowlAt(ice.x, ice.z) >= 0 ? 3 : onPlate(ice.x, ice.z) ? Math.min(sim.topAt(ice.x, ice.z), PLATE.y + 1.2) : PLATE.y;
  ice.y += (ground + size - ice.y) * Math.min(1, dt * 12);
  carry(sim, ice, dt);
}

function pickSalt(world, ice, L, amount) {
  const { sim } = world, size = iceSize(world, ice);
  let room = Math.min(L.cap - ice.held.length, amount);
  sim.near(ice.x, ice.z, L.r, (c) => {
    if (sim.zone[c] !== Z_PLATE) return;
    for (let i = sim.head[c], q = 0; i >= 0 && q < 3 && room > 0; q++) {
      const next = sim.below[i];
      if ((sim.t[i] === SALT || sim.t[i] === SUGAR) && !(sim.f[i] & (OIL | CARAMEL)) && Math.random() < 0.4 && sim.take(i, HELD)) {
        const a = rnd(6.283), y = rnd(-1, 1), r = Math.sqrt(1 - y * y), s = size * rnd(0.96, 1.08);
        ice.held.push([i, Math.cos(a) * r * s, y * s, Math.sin(a) * r * s, 0]);
        room--;
        world.kick++;
      }
      i = next;
    }
  });
}

// Fait tourner les grains collés autour de l'axe de roulement.
function roll(held, ux, uz, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  for (const q of held) {
    const along = q[1] * ux + q[3] * uz, side = q[1] * -uz + q[3] * ux, y = q[2];
    const a = along * c + y * s, y2 = y * c - along * s;
    q[1] = a * ux - side * uz; q[2] = y2; q[3] = a * uz + side * ux;
  }
}

// --- loupe : elle fait sauter le poivre, caramélise le sucre, sèche l'eau et fond la glace.
function stepLens(world, h, dt, speed) {
  const { sim } = world, R = world.stats.lens, { x, z } = h, bowl = BOWLS[PEPPER];
  meltIce(world, h);
  const puddle = world.puddles.find((p) => !p.river && Math.hypot(p.x - x, p.z - z) < p.r + R * 0.4);
  if (puddle) { crystallize(world, puddle); return; }

  const pop = 1 - Math.exp(-dt * 7), cook = 1 - Math.exp(-dt * 16), moving = speed > 2;
  const dir = Math.atan2(h.vz, h.vx), toBowl = Math.atan2(bowl.z - z, bowl.x - x);
  const aimed = moving && Math.abs(Math.atan2(Math.sin(dir - toBowl), Math.cos(dir - toBowl))) < 0.75;
  let cooked = 0;
  sim.near(x, z, R, (c) => {
    if (sim.zone[c] !== Z_PLATE) return;
    world.dry(c);
    for (let i = sim.head[c], q = 0; i >= 0 && q < 8; q++) {
      const next = sim.below[i];
      if (sim.t[i] === SUGAR && !(sim.f[i] & CARAMEL)) {
        if (Math.random() < cook) { sim.f[i] = CARAMEL; sim.y[i] += rnd(0.5); cooked++; }
      } else if (q < 4 && sim.t[i] === PEPPER && !(sim.f[i] & OIL) && Math.random() < pop) {
        world.kick++;
        if (aimed) sim.throwToBowl(i, PEPPER, rnd(0.8, 1.2));
        else {
          const a = moving ? dir + rnd(-0.3, 0.3) : rnd(6.283), d = moving ? rnd(3, 6) : rnd(1, 2.5);
          let tx = x + Math.cos(a) * d, tz = z + Math.sin(a) * d;
          const out = Math.hypot(tx - PLATE.x, tz - PLATE.z) / 7.4;
          if (out > 1) { tx = PLATE.x + (tx - PLATE.x) / out; tz = PLATE.z + (tz - PLATE.z) / out; }
          sim.throwTo(i, tx, PLATE.y + 0.4, tz, rnd(0.5, 0.8));
        }
      }
      i = next;
    }
  });
  if (cooked) { world.solve('sugar', cooked); world.kick += cooked; }
  if (Math.random() < dt * 12) world.emit('puff', x + rnd(-0.6, 0.6), PLATE.y + 1, z + rnd(-0.6, 0.6), 0, 5, 0);
}

function crystallize(world, p) {
  const { sim } = world, big = p.salt.filter((i) => sim.t[i] === SALT).length;
  for (const i of p.salt) {
    world.emerge(i, p.x, p.z, Math.max(0.8, p.r * 0.8));
    sim.f[i] = sim.t[i] === SALT ? CORN : CARAMEL;
    sim.vy[i] = rnd(2, 7);
  }
  p.salt = [];
  for (const h of world.hands) if (h.puddle === p) h.puddle = null;
  world.puddles.splice(world.puddles.indexOf(p), 1);
  world.emit('steam', p.x, p.z, p.r);
  if (big > 60) world.emit('combo', 'crystal');
}

function meltIce(world, h) {
  const ice = h.ice;
  if (!ice.parked || !ice.visible || Math.hypot(ice.x - h.x, ice.z - h.z) > world.stats.lens + 0.8) return;
  const { sim } = world, bowl = BOWLS[SALT], puddle = { x: ice.x, z: ice.z, r: 2.4, salt: [], sugar: 0, age: 0, on: false, flowing: false, river: true }; // le rayon ne l'assèche pas
  for (const [i] of ice.held) { sim.s[i] = GONE; sim.f[i] = 0; puddle.salt.push(i); }
  ice.held = [];
  ice.parked = ice.visible = false;
  ice.frozenAt = world.time + 5;
  world.puddles.push(puddle);
  // La rivière part de la flaque et descend jusqu'au bol de sel.
  const pts = [], n = Math.ceil(Math.hypot(bowl.x - ice.x, bowl.z - ice.z) / 0.45);
  for (let k = 0; k <= n; k++) pts.push([ice.x + ((bowl.x - ice.x) * k) / n + Math.sin((k / n) * 6.283) * 0.7, ice.z + ((bowl.z - ice.z) * k) / n]);
  if (world.channel) for (const [i] of world.channel.flow) world.emerge(i, PLATE.x, PLATE.z, 1);
  world.channel = { pts, length: n * 0.45, life: 12, flow: [], drawing: false };
  world.emit('steam', ice.x, ice.z, 2.4);
  world.emit('combo', 'river');
}

// --- tamis frotté contre un ballon posé
export function chargeSieve(world, h, dt) {
  const p = h.pan, b = world.player.balloon, before = p.charged;
  p.charged = Math.max(0, p.charged - dt);
  if (h.on && b.visible && world.player.tool === 'sieve' && onPlate(b.x, b.z) && Math.hypot(b.x - p.x, b.z - p.z) < world.stats.sieve.r + 0.8) p.charged = CHARGE;
  if (p.charged <= 0) return;
  if (before <= 0) world.emit('charge', p.x, p.z);
  if (bowlAt(p.x, p.z) !== SALT) return;
  const { sim } = world, n = p.held.length;
  world.shed(p, n * dt * 2.5, (type, i) => (type === SALT || type === SUGAR) && !(sim.f[i] & (OIL | CARAMEL)));
  if (n > 60) world.emit('combo', 'grid');
}

// --- escadrille : des ballons qui suivent un trajet dessiné, puis passent par le bol de poivre
export function startSquad(world, x, z) {
  endSquad(world);
  world.squad = { pts: [[x, z]], length: 0, life: 45, drawing: true, balls: [], t: 0 };
}

export function drawSquad(world, x, z) {
  const s = world.squad;
  if (!s?.drawing) return;
  const last = s.pts[s.pts.length - 1], d = Math.hypot(x - last[0], z - last[1]);
  if (d < 0.4 || s.length > 45) return;
  s.pts.push([x, z]);
  s.length += d;
}

export function launchSquad(world) {
  const s = world.squad;
  if (!s) return;
  s.drawing = false;
  if (s.length < 2) { world.squad = null; return; }
  const line = (to) => {
    const [x, z] = s.pts[s.pts.length - 1], d = Math.hypot(to[0] - x, to[1] - z), n = Math.ceil(d / 0.4);
    for (let k = 1; k <= n; k++) s.pts.push([x + ((to[0] - x) * k) / n, z + ((to[1] - z) * k) / n]);
    s.length += d;
  };
  line([BOWLS[PEPPER].x, BOWLS[PEPPER].z]);
  line(s.pts[0]);
  s.balls = Array.from({ length: world.stats.squad.count }, (_, k) => ({ x: s.pts[0][0], y: 9, z: s.pts[0][1], held: [], offset: k / world.stats.squad.count }));
}

export function stepSquad(world, dt) {
  const s = world.squad;
  if (!s || s.drawing) return;
  if ((s.life -= dt) <= 0) { endSquad(world); return; }
  const { sim } = world, L = world.stats.squad;
  s.t += (dt * L.speed) / s.length;
  for (const b of s.balls) {
    const u = ((s.t + b.offset) % 1) * (s.pts.length - 1), k = Math.floor(u), a = s.pts[k], c = s.pts[Math.min(s.pts.length - 1, k + 1)];
    b.x = a[0] + (c[0] - a[0]) * (u - k);
    b.z = a[1] + (c[1] - a[1]) * (u - k);
    const bowl = bowlAt(b.x, b.z);
    b.y += ((bowl >= 0 ? 5 : PLATE.y + 2.1) - b.y) * Math.min(1, dt * 8);
    if (bowl === PEPPER && b.held.length && nearBowl(b, bowl, 2.6)) world.empty(b);
    if (bowl < 0 && onPlate(b.x, b.z)) {
      if (world.damp(b, L.r)) world.shed({ held: b.held, y: b.y - 0.6 }, b.held.length * dt * 3, () => true);
      else {
        sim.near(b.x, b.z, L.r, (cell) => {
          if (sim.zone[cell] !== Z_PLATE) return;
          for (let i = sim.head[cell], q = 0; i >= 0 && q < 3 && b.held.length < L.cap; q++) {
            const next = sim.below[i];
            if ((sim.t[i] === PEPPER || sim.t[i] === IRON) && !sim.f[i] && Math.random() < dt * 14) {
              world.stick(b, i, L);
              b.held[b.held.length - 1].small = true;
              break;
            }
            i = next;
          }
        });
      }
    }
    for (const q of b.held) if (q.small) { q.small = false; q[1] *= L.size; q[2] *= L.size; q[3] *= L.size; }
    carry(sim, b, dt);
  }
}

function endSquad(world) {
  const s = world.squad;
  if (s) for (const b of s.balls) if (b.held.length) world.empty(b);
  world.squad = null;
}

export function releaseKitchen(world) {
  const h = world.player;
  endSquad(world);
  dropMagnet(world, h);
  if (h.ice.held.length) world.empty(h.ice);
  h.ice.parked = h.ice.visible = false;
}
