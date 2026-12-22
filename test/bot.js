// Un doigt simulé : enchaîne des gestes sur une partie sans affichage.
export const DT = 1 / 60;
export const run = (game, seconds) => { for (let t = 0; t < seconds; t += DT) game.step(DT); };

// points : [[x, z], …], parcourus à vitesse constante (unités par seconde).
export function stroke(game, points, speed = 20, hold = 0) {
  const w = game.world;
  w.down(...points[0]);
  run(game, DT);
  for (let k = 1; k < points.length; k++) {
    const [ax, az] = points[k - 1], [bx, bz] = points[k], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / speed / DT));
    for (let q = 1; q <= n; q++) { w.move(ax + ((bx - ax) * q) / n, az + ((bz - az) * q) / n); game.step(DT); }
  }
  if (hold) run(game, hold);
  w.up();
}

export function memory(data = {}) {
  return { data, getItem: (k) => data[k] ?? null, setItem(k, v) { data[k] = v; } };
}
