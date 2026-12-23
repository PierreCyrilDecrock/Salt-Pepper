import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, freshState } from '../src/game.js';
import { UPGRADES, purityGain, SCALES } from '../src/config.js';
import { Sim, BOWLS, GONE } from '../src/sim.js';
import { stroke, run, memory } from './bot.js';

const at = (scale, levels = {}, extra = {}) => {
  const game = new Game(memory({ 'sel-et-poivre:v1': JSON.stringify({ ...freshState(), scale, levels: { finger: 1, ...levels }, ...extra }) }), (...e) => game?.log?.push(e));
  game.log = [];
  return game;
};
const [PB, SB] = BOWLS.map((b) => [b.x, b.z]);
const sim = (g) => g.world.sim;
const combo = (g, id) => g.state.combos.includes(id);
// Aucun grain ne doit disparaître : tout est posé, en vol, porté, dissous ou dans un bloc.
const accounted = (g) => {
  const w = g.world, s = w.sim;
  const gone = s.s.reduce((n, v, i) => n + (v === GONE && (s.t[i] < 2)), 0);
  const stored = w.puddles.reduce((n, p) => n + p.salt.length, 0) + w.blocks.reduce((n, b) => n + b.salt.length, 0) + (w.channel ? w.channel.flow.length : 0);
  assert.equal(gone, stored);
};

test('le tas contient autant de sel que de poivre', () => {
  const s = new Sim(2500, 2);
  s.fill();
  assert.equal(s.t.reduce((a, b) => a + b, 0), 1250);
});

test('le doigt pousse des grains dans un bol et rapporte de quoi acheter le ballon', () => {
  const g = at(0);
  for (let k = 0; k < 5; k++) stroke(g, [[k - 2, -5], [-1, 3], PB], 22);
  run(g, 1);
  assert.ok(sim(g).done > 150, `rangés : ${sim(g).done}`);
  assert.ok(g.state.money[0] >= 60, `poivre : ${g.state.money[0]}`);
  assert.equal(g.buy('balloon1')?.key, 'balloon');
});

test('le ballon ne prend que du poivre', () => {
  const g = at(1, { balloon: 2 });
  g.world.setTool('balloon');
  for (let k = 0; k < 3; k++) stroke(g, [[2, -4], [-3, -2], [2, 1], [-2, 2], PB], 14, 0.4);
  run(g, 1);
  assert.ok(sim(g).good[0] > 500, `poivre rangé : ${sim(g).good[0]}`);
  assert.ok(sim(g).purity > 0.99);
});

test('le tamis secoué au-dessus du bol de sel laisse passer le sel et garde le poivre', () => {
  const g = at(1, { sieve: 1 });
  g.world.setTool('sieve');
  const shake = Array.from({ length: 14 }, (_, k) => [SB[0] + (k % 2 ? 1 : -1), SB[1]]);
  for (let k = 0; k < 3; k++) stroke(g, [[0, -2], [1, -1], [2, 1], SB, ...shake, PB], 16, 0.3);
  run(g, 1.5);
  assert.ok(sim(g).good[1] > 500, `sel rangé : ${sim(g).good[1]}`);
  assert.ok(sim(g).purity > 0.85, `pureté : ${sim(g).purity}`);
  accounted(g);
});

test('la cuillère renverse quand elle va trop vite', () => {
  const carry = (speed) => {
    const g = at(1, { spoon: 1 });
    g.world.setTool('spoon');
    g.world.down(0, -2); run(g, 1);
    const full = g.world.player.pan.held.length;
    for (let k = 0; k < 6; k++) stroke2(g, k % 2 ? [-3, -2] : [3, -2], speed);
    return [full, g.world.player.pan.held.length];
  };
  const stroke2 = (g, [x, z], speed) => {
    const h = g.world.player, n = Math.ceil(Math.hypot(x - h.x, z - h.z) / speed * 60), x0 = h.x, z0 = h.z;
    for (let q = 1; q <= n; q++) { g.world.move(x0 + ((x - x0) * q) / n, z0 + ((z - z0) * q) / n); g.step(1 / 60); }
  };
  const [full, slow] = carry(12), [, fast] = carry(60);
  assert.ok(full > 400);
  assert.ok(slow >= full);
  assert.ok(fast < full * 0.9, `${fast} sur ${full}`);
});

test('tapoter puis souffler enlève la couche de poivre (combinaison)', () => {
  const g = at(1, { tap: 1, blow: 2 });
  g.world.setTool('tap');
  for (let k = 0; k < 6; k++) { g.world.down(0, -1); run(g, 0.05); g.world.up(); run(g, 0.35); }
  assert.ok(g.world.player.tap.rhythm >= 4);
  g.world.setTool('blow');
  stroke(g, [[2, -5], [-3, 5]], 40);
  assert.ok(combo(g, 'layer'));
});

test('un ballon posé au-dessus du tas attrape le poivre soufflé (combinaison)', () => {
  const g = at(1, { balloon: 3, blow: 2 });
  g.world.setTool('balloon');
  g.world.down(-2, 2); run(g, 0.1); g.world.up();
  g.world.setTool('blow');
  for (let k = 0; k < 3; k++) stroke(g, [[2, -5], [-3, 4]], 40);
  assert.ok(combo(g, 'catch'));
});

test('eau et savon font fuir le poivre en étoile, et le sel revient en séchant', () => {
  const g = at(2, { water: 1, soap: 1 });
  g.world.setTool('water');
  g.world.down(1, 0); run(g, 1.2); g.world.up();
  assert.ok(g.world.puddles[0].salt.length > 200);
  accounted(g);
  g.world.setTool('soap');
  g.world.down(2, -2); g.world.up();
  assert.ok(combo(g, 'star'));
  run(g, 9);
  assert.equal(g.world.puddles.length, 0);
  accounted(g);
  assert.ok(sim(g).good[0] > 300, `poivre : ${sim(g).good[0]}`);
});

test('la rigole conduit l’eau salée jusqu’au bol de sel', () => {
  const g = at(2, { water: 1, channel: 1 });
  g.world.setTool('water');
  g.world.down(1, 0); run(g, 1.2); g.world.up();
  g.world.setTool('channel');
  stroke(g, [[1.5, 1], [3.5, 6], SB], 30);
  run(g, 8);
  assert.ok(sim(g).good[1] > 300, `sel : ${sim(g).good[1]}`);
  assert.ok(sim(g).purity > 0.95);
  run(g, 32);
  assert.equal(g.world.channel, null);
  accounted(g);
});

test('un bloc de sel se casse en tapant et rend son sel', () => {
  const g = at(2, {}, { batch: 3 });
  assert.equal(g.world.blocks.length, 2);
  const b = g.world.blocks[0];
  assert.ok(b.salt.length > 500);
  for (let k = 0; k < 12 && g.world.blocks.includes(b); k++) { g.world.down(b.crackX, b.crackZ); run(g, 0.05); g.world.up(); }
  assert.ok(!g.world.blocks.includes(b));
  accounted(g);
});

test('l’éternuement demande une jauge pleine et range surtout du poivre', () => {
  const g = at(2, { sneeze: 1 });
  g.world.setTool('sneeze');
  g.world.down(0, -1); run(g, 0.8); g.world.up();
  run(g, 2);
  assert.equal(sim(g).done, 0);
  g.world.gauge = 1;
  g.world.down(0, -1); run(g, 0.8); g.world.up();
  run(g, 3);
  assert.ok(sim(g).good[0] > 1500, `poivre : ${sim(g).good[0]}`);
  assert.ok(sim(g).purity > 0.97);
  assert.ok(g.world.gauge < 1);
});

test('l’écho rejoue le dernier geste sans le joueur', () => {
  const g = at(2, { balloon: 2, echo: 1 });
  assert.equal(g.world.toggleEcho(), null);
  g.world.setTool('balloon');
  stroke(g, [[2, -4], [-3, -2], [2, 1], PB], 14, 0.4);
  run(g, 1);
  const before = sim(g).done;
  assert.equal(g.world.toggleEcho(), true);
  run(g, 15);
  assert.ok(sim(g).done > before * 2, `${before} puis ${sim(g).done}`);
  assert.equal(g.world.toggleEcho(), false);
});

test('attraper le grain doré donne un choix', () => {
  const g = at(1);
  g.world.gold = { x: 1, z: 1, life: 5 };
  g.world.down(1.2, 1);
  assert.equal(g.state.golds, 1);
  g.goldChoice('double');
  assert.equal(g.boost, 30);
});

test('un tas trop mélangé renvoie les grains mal rangés', () => {
  const g = at(0, {}, { done: { good: [625, 625], bad: [610, 610] } });
  run(g, 6);
  assert.equal(g.state.batch, 0);
  assert.ok(g.log.some((e) => e[0] === 'returned'));
  assert.ok(sim(g).done < 1500, `restants : ${sim(g).done}`);
});

test('un grain tombé contre un bol est quand même rangé à la fin', () => {
  const g = at(0, {}, { done: { good: [1240, 1240], bad: [0, 0] } });
  const s = sim(g), spots = [[0, 8.4], [-8.6, 12.3], [8.6, 12.3], [-4.3, 16.7], [0, 12.3]];
  let k = 0;
  for (let i = 0; i < s.N; i++) {
    if (s.zone[s.c[i]] !== 1) continue;
    const [x, z] = spots[k++ % spots.length], c = s.cell(x, z);
    s.remove(i); s.push(i, c);
    s.x[i] = s.restX(i); s.y[i] = s.restY(i); s.z[i] = s.restZ(i);
  }
  run(g, 9);
  assert.equal(s.done, s.N);
  assert.ok(g.log.some((e) => e[0] === 'batchDone'));
});

const patch = (g, flag) => { // centre d'une plaque
  const s = sim(g);
  let x = 0, z = 0, n = 0, i = s.f.findIndex((f) => f & flag);
  const x0 = s.x[i], z0 = s.z[i];
  for (i = 0; i < s.N; i++) if (s.f[i] & flag && Math.hypot(s.x[i] - x0, s.z[i] - z0) < 3) { x += s.x[i]; z += s.z[i]; n++; }
  return [x / n, z / n];
};
const matter = (id, levels) => at(2, levels, { matters: [id], blocks: 0 });

test('sel humide : il décharge le ballon, le souffle le sèche', () => {
  const g = matter('wet', { balloon: 3, blow: 2 }), [x, z] = patch(g, 2), before = sim(g).census().wet;
  assert.ok(before > 2000, `humides : ${before}`);
  g.world.setTool('balloon');
  g.world.down(x, z); run(g, 1.5); g.world.up();
  assert.ok(g.log.some((e) => e[0] === 'zap'));
  assert.ok(g.world.player.balloon.held.length < 100);
  g.world.setTool('blow');
  for (let k = 0; k < 4; k++) stroke(g, [[x - 2, z - 2], [x + 2, z + 2]], 40);
  assert.ok(sim(g).census().wet < before * 0.8);
  assert.ok(g.state.known.includes('wet'));
});

test('poivre en grains : trop lourd pour le ballon, la cuillère le prend seul', () => {
  const g = matter('corn', { balloon: 3, spoon: 1 }), s = sim(g);
  g.world.setTool('balloon');
  g.world.down(0, -1); run(g, 1.5);
  assert.ok(g.world.player.balloon.held.length > 100);
  assert.ok(g.world.player.balloon.held.every(([i]) => !s.f[i]));
  g.world.up();
  g.world.setTool('spoon');
  g.world.down(0, -1); run(g, 0.4);
  const { held } = g.world.player.pan;
  assert.ok(held.length > 30 && held.every(([i]) => s.f[i] & 4), `${held.length} portés`);
  g.world.up();
  stroke(g, [[-3, -3], [3, -3], [3, 1], [-3, 1]], 12);
  assert.ok(g.state.known.includes('corn'));
});

test('riz : il boit les flaques, le tamis le retient et l’écarte', () => {
  const g = matter('rice', { water: 1, sieve: 2 }), before = sim(g).census().rice;
  g.world.setTool('water');
  g.world.down(0, -1); run(g, 1.3); g.world.up(); run(g, 1);
  assert.ok(g.log.some((e) => e[0] === 'drink'));
  run(g, 4);
  accounted(g);
  g.world.setTool('sieve');
  for (let k = 0; k < 3; k++) stroke(g, Array.from({ length: 30 }, (_, q) => [(q % 2 ? 1 : -1), -2 + k * 2]), 16);
  run(g, 3);
  assert.ok(sim(g).census().rice < before * 0.6, `riz : ${sim(g).census().rice} sur ${before}`);
  assert.equal(sim(g).bad[2], 0);
  assert.ok(g.state.known.includes('rice'));
  accounted(g);
});

test('huile : ballon et eau n’y peuvent rien, le savon la dissout sans eau', () => {
  const g = matter('oil', { balloon: 3, soap: 1 }), [x, z] = patch(g, 1), before = sim(g).census().oil;
  g.world.setTool('soap');
  g.world.down(x, z); g.world.up();
  assert.ok(sim(g).census().oil < before * 0.8, `gras : ${sim(g).census().oil} sur ${before}`);
  assert.ok(g.state.known.includes('oil'));
});

test('les matières restantes sont sauvegardées, et un ancien tas entamé n’en reçoit pas', () => {
  const g = matter('oil', { soap: 1 }), [x, z] = patch(g, 1);
  g.world.setTool('soap');
  g.world.down(x, z); g.world.up();
  const { oil } = sim(g).census();
  g.save();
  assert.ok(sim(new Game(g.storage)).census().oil <= oil);
  const old = at(2, {}, { batch: 4, done: { good: [900, 900], bad: [0, 0] } });
  assert.deepEqual(old.state.matters, []);
});

test('le riz tombé dans un bol compte comme un intrus et n’empêche pas de finir', () => {
  const g = at(2, {}, { matters: ['rice'], blocks: 0, done: { good: [9000, 9000], bad: [0, 0] } });
  const s = sim(g);
  let n = 0;
  for (let i = 0; i < s.N && n < 50; i++) if (s.t[i] === 2 && ++n) s.throwToBowl(i, 0, 1);
  run(g, 2);
  assert.equal(s.bad[2], 50);
  Object.assign(g.world, { ending: 1, endTime: 0 });
  g.world.sweep();
  run(g, 9);
  assert.equal(s.done, s.dots);
  assert.ok(g.log.some((e) => e[0] === 'batchDone'));
});

const kitchen = (matters, levels, extra) => at(3, levels, { matters, blocks: 0, ...extra });

test('limaille : le ballon s’y trompe, l’aimant la prend seule et la jette', () => {
  const g = kitchen(['iron'], { balloon: 3, magnet: 1 }), s = sim(g), before = s.census().iron;
  g.world.setTool('balloon');
  g.world.down(0, -1); run(g, 1);
  assert.ok(g.world.player.balloon.held.some(([i]) => s.t[i] === 4));
  g.world.up();
  g.world.setTool('magnet');
  g.world.down(-3, -3); run(g, 0.3);
  for (const [x, z] of [[3, -3], [3, 0], [-3, 0], [-3, 2], [3, 2]]) { g.world.move(x, z); run(g, 0.5); }
  const { held } = g.world.player.magnet;
  assert.ok(held.length > 300 && held.every(([i]) => s.t[i] === 4), `${held.length} portés`);
  g.world.up();
  run(g, 2);
  assert.ok(s.census().iron < before * 0.8);
  assert.equal(s.bad[4], 0);
  assert.ok(g.state.known.includes('iron'));
});

test('on ne finit pas un tas en laissant tous les intrus', () => {
  const g = kitchen(['iron'], {}, { done: { good: [11900, 11900], bad: [0, 0] } });
  run(g, 4);
  assert.equal(g.world.ending, 0);
  assert.ok(g.log.some((e) => e[0] === 'intruders'));
});

test('glaçon : il ramasse du sel en roulant et le dépose dans le bol', () => {
  const g = kitchen([], { ice: 1 });
  g.world.setTool('ice');
  stroke(g, [[-3, -3], [3, -3], [3, 0], [-3, 0], [2, 2], SB], 12, 0.3);
  run(g, 1.5);
  assert.ok(sim(g).good[1] > 500, `sel : ${sim(g).good[1]}`);
  assert.ok(sim(g).purity > 0.99);
  accounted(g);
});

test('sucre : il fond avec le sel, la loupe le caramélise, le tamis le jette', () => {
  const g = kitchen(['sugar'], { water: 1, lens: 2, sieve: 2 }), s = sim(g), before = s.census().sugar;
  g.world.setTool('water');
  g.world.down(-2, -2); run(g, 1.3); g.world.up();
  assert.ok(g.world.puddles[0].sugar > 20);
  run(g, 5);
  g.world.setTool('lens');
  for (let k = 0; k < 6; k++) stroke(g, [[-4, -4 + k * 1.4], [4, -4 + k * 1.4]], 8);
  run(g, 1);
  assert.ok(s.f.filter((f) => f & 8).length > 200);
  assert.ok(g.state.known.includes('sugar'));
  g.world.setTool('sieve');
  for (let k = 0; k < 3; k++) stroke(g, Array.from({ length: 24 }, (_, q) => [q % 2 ? 1 : -1, -3 + k * 2]), 16);
  run(g, 3);
  assert.ok(s.census().sugar < before - 150, `sucre : ${s.census().sugar} sur ${before}`);
});

test('loupe : le poivre saute dans le sens du geste, jusqu’au bol', () => {
  const g = kitchen([], { lens: 1 });
  g.world.setTool('lens');
  for (let k = 0; k < 8; k++) stroke(g, [[k - 2, -5], [k - 5, 4]], 10);
  run(g, 2);
  assert.ok(sim(g).good[0] > 300, `poivre : ${sim(g).good[0]}`);
  assert.ok(sim(g).purity > 0.99);
});

test('combinaisons de la cuisine : cristaux, débâcle et tamis électrique', () => {
  const g = kitchen([], { water: 1, lens: 1, ice: 1, sieve: 1, balloon: 2 });
  g.world.setTool('water');
  g.world.down(2, 1); run(g, 1.3); g.world.up();
  g.world.setTool('lens');
  g.world.down(2, 1); run(g, 0.3); g.world.up();
  assert.ok(combo(g, 'crystal'));
  assert.equal(g.world.puddles.length, 0);
  accounted(g);
  g.world.setTool('ice');
  stroke(g, [[-3, -3], [2, -3], [-2, 0], [0, -1]], 12);
  g.world.setTool('lens');
  g.world.down(0, -1); run(g, 0.3); g.world.up();
  assert.ok(combo(g, 'river'));
  run(g, 20);
  accounted(g);
  assert.ok(sim(g).good[1] > 200, `sel : ${sim(g).good[1]}`);
  g.world.setTool('balloon');
  g.world.down(0, 0); run(g, 0.4); g.world.up();
  g.world.setTool('sieve');
  stroke(g, [[-3, -2], [0, 0], [2, 1], SB], 14, 1);
  assert.ok(combo(g, 'grid'));
  assert.ok(g.world.player.pan.held.length > 0, 'le poivre reste collé');
});

test('l’escadrille suit son trajet seule et rapporte du poivre', () => {
  const g = kitchen([], { squad: 1 });
  g.world.setTool('squad');
  stroke(g, [[3, -4], [-3, -3], [3, -1], [-2, 1]], 18);
  assert.equal(g.world.squad.balls.length, 3);
  run(g, 50);
  assert.equal(g.world.squad, null);
  run(g, 2);
  assert.ok(sim(g).good[0] > 1000, `poivre : ${sim(g).good[0]}`);
  assert.equal(sim(g).purity, 1);
  accounted(g);
});

test('une partie terminée sur la table reprend dans la cuisine', () => {
  const g = at(2, { balloon: 4 }, { batch: 7, finished: true, matters: ['wet', 'oil'] });
  assert.equal(g.state.scale, 3);
  assert.equal(g.state.batch, 0);
  assert.equal(g.state.finished, false);
  assert.equal(g.world.matters.length, 0);
});

test('un tas propre passe au suivant, puis à l’échelle suivante, puis à la fin', () => {
  const g = at(0, {}, { batch: 1, done: { good: [1230, 1230], bad: [0, 0] } });
  run(g, 5);
  const [, info] = g.log.find((e) => e[0] === 'batchDone');
  assert.ok(info.scaleDone && !info.gameDone);
  assert.equal(sim(g).done, 2500);
  assert.equal(g.next(), true);
  assert.equal(g.state.scale, 1);
  const last = at(SCALES.length - 1, {}, { batch: SCALES.at(-1).batches - 1 });
  last.next();
  assert.ok(last.state.finished);
});

test('la sauvegarde reprend le tas, les achats et la monnaie', () => {
  const g = at(1, { balloon: 1 });
  g.world.setTool('balloon');
  stroke(g, [[2, -4], [-3, -2], PB], 14, 0.4);
  run(g, 1.5);
  g.save();
  const again = new Game(g.storage);
  assert.equal(sim(again).done, sim(g).done);
  assert.deepEqual(again.state.money, g.state.money);
  assert.equal(new Game(memory({ 'sel-et-poivre:v1': '{abîmé' })).state.scale, 0);
});

test('équilibrage : pureté récompensée, niveaux d’achat continus', () => {
  assert.ok(purityGain(1) === 2 && purityGain(0.5) === 0.25);
  const seen = { finger: 1 };
  for (const u of UPGRADES) { assert.equal(u.level, (seen[u.key] || 0) + 1, u.id); seen[u.key] = u.level; }
});
