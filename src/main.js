import '@fontsource/rubik/latin-500.css';
import '@fontsource/rubik/latin-700.css';
import '@fontsource/rubik/latin-800.css';
import './style.css';
import { Game } from './game.js';
import { View, calm } from './view.js';
import { UI, $ } from './ui.js';
import { TOOLS, COMBOS, MATTERS, SCALES, UPGRADES } from './config.js';
import { audioOn, pauseAudio, setMute, sound } from './audio.js';
import { BOWLS } from './sim.js';

// Le stockage peut être interdit (navigation privée, page intégrée) : on garde alors tout en mémoire.
const storage = (() => {
  try { localStorage.setItem('sel-et-poivre:test', '1'); localStorage.removeItem('sel-et-poivre:test'); return localStorage; } catch {
    const m = {};
    return { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } };
  }
})();
const prefs = (() => { try { return JSON.parse(storage.getItem('sel-et-poivre:prefs')) || {}; } catch { return {}; } })();
const savePrefs = () => { try { storage.setItem('sel-et-poivre:prefs', JSON.stringify(prefs)); } catch { /* sans stockage, les réglages durent le temps de la visite */ } };

let view, ui, game, lands = 0;
const vibrate = (p) => { if (!calm) navigator.vibrate?.(p); };

const events = {
  land(zone, type) { if (lands++ < 3) sound.land(zone > 1, type); },
  puff: (...p) => view.puff(...p),
  pop: () => sound.pop(),
  tap(x, z, r, rhythm) { view.ring(x, z, r); sound.tap(rhythm); vibrate(8); },
  knock(b, crack) { sound.knock(crack); vibrate(crack ? 18 : 8); if (crack) view.ring(b.x, b.z, 1.4, '#49b8e8'); },
  break(b) { sound.crumble(); view.burst(b.x, b.z, 50, 12); if (!calm) view.shake = 0.35; vibrate([20, 20, 30]); },
  soap(x, z, r) {
    sound.soap(r > 0);
    view.ring(x, z, r || 0.9, '#ffd7f1');
    if (!r) ui.say('La goutte glisse sur les grains secs.');
  },
  inhale(ready) { if (ready) sound.inhale(); else ui.say('La jauge monte quand du poivre vole.'); },
  sneeze(x, z, power) {
    sound.sneeze();
    ui.shout(power > 1.6 ? 'AAATCHOUM !' : 'TCHOUM !');
    view.burst(x, z, 120, 14 + power * 6);
    if (!calm) view.shake = Math.min(1, 0.5 + power * 0.3);
    vibrate([20, 30, 60]);
  },
  gaugeFull: () => ui.say('Ton nez chatouille… Atchoum est prêt.'),
  combo(id) { const c = COMBOS.find((q) => q.id === id); sound.combo(); ui.say(`Combinaison trouvée : ${c.name} !`, 6); },
  matter(id) { const m = MATTERS.find((q) => q.id === id); sound.combo(); ui.say(`Parade trouvée : ${m.name.toLowerCase()} !`, 6); },
  zap(x, z) { sound.zap(); view.ring(x, z, 2.4, '#8fd4ff'); vibrate(15); ui.say('Le sel humide décharge le ballon.'); },
  steam(x, z, r) { sound.steam(); view.burst(x, z, 50, 4 + r * 2); view.ring(x, z, r + 0.6, '#ffffff'); vibrate(12); },
  charge(x, z) { sound.zap(); view.ring(x, z, 2.8, '#8fd4ff'); ui.say('Ton tamis est électrisé.'); },
  intruders: () => ui.say('Il reste des intrus. Écarte-les, ou pousse-les hors de l’assiette.', 8),
  sweet: () => ui.say('L’eau devient sucrée…'),
  drink: () => ui.say('Le riz boit ta flaque.'),
  gold() { sound.gold(); ui.say('Un grain doré ! Touche-le vite.'); },
  goldTaken() { sound.combo(); halt(); ui.gold(game, (k) => game.goldChoice(k), resume); },
  sweep: () => ui.say('Presque fini : le reste se range tout seul.'),
  returned: () => ui.say('Trop mélangé : les intrus retournent dans l’assiette.', 7),
  bought(u) {
    sound.buy();
    ui.say(`${u.name} : ${u.text.charAt(0).toLowerCase()}${u.text.slice(1)}.`, 6);
    if (TOOLS.some((t) => t.id === u.key) && u.level === 1) game.world.setTool(u.key);
    refreshTools();
  },
  batchDone(info) {
    sound.done();
    game.save();
    halt();
    ui.batchDone(info, game, () => {
      const scaled = game.next();
      enterBatch(scaled);
      resume();
      presentMatters();
    });
  },
};

// --- pause : le temps s'arrête quand une fenêtre est ouverte
let paused = false, lastTime = 0;
function halt() { paused = true; game.world.up(); sound.rub(0); }
function resume() { paused = ui.busy; }

function refreshTools() {
  ui.tools(game.state.levels, game.world.player.tool);
  ui.echo(!!game.world.echo);
  view.setMargins(...ui.margins());
}

function enterBatch(scaled) {
  const { theme, intro } = game.scale;
  view.setScale(game.scale);
  document.querySelector('meta[name=theme-color]').content = theme.cloth;
  document.body.style.background = theme.cloth;
  if (scaled) view.startZoom();
  refreshTools();
  const here = MATTERS.filter((m) => game.state.matters.includes(m.id)).map((m) => m.short);
  if (here.length) ui.say(`Dans ce tas : ${new Intl.ListFormat('fr').format(here)}.`, 8);
  else if (scaled) ui.say(intro, 7);
}

// Présente une par une les matières que le joueur n'a jamais vues.
function presentMatters() {
  const m = MATTERS.find((q) => game.state.matters.includes(q.id) && !game.state.met.includes(q.id));
  if (!m) return;
  game.state.met.push(m.id);
  halt();
  ui.matter(m, () => { resume(); presentMatters(); });
}

// --- première aide : un doigt montre le geste jusqu'au premier essai
let demo = 0;
function stepDemo(dt) {
  if (game.state.seenIntro) { view.demoTip = null; return; }
  demo = (demo + dt / 2.6) % 1.25;
  const u = Math.min(1, demo), e = u * u * (3 - 2 * u), [p] = BOWLS;
  view.demoTip = view.zoom >= 1 && demo <= 1 ? { x: 1 + (p.x - 1) * e, z: -3 + (p.z + 3) * e } : null;
}

function tick(dt) {
  lands = 0;
  if (!paused && view.zoom >= 1) {
    game.step(dt);
    stepDemo(dt);
    const p = game.world.player;
    sound.rub(p.on || game.world.echo || game.world.kick > 2 ? game.world.kick / (p.tool === 'blow' ? 250 : 500) : 0, p.tool);
  }
  view.update(game.world, dt);
  document.body.classList.toggle('zooming', view.zoom < 1);
  ui.placeLabels(view);
  ui.update(game, dt);
}

let slow = 0, frames = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const raw = now - lastTime;
  lastTime = now;
  if (self.__hold) return; // tests automatiques
  if (raw < 250) {
    slow += raw;
    if (++frames === 50) { if (slow / 50 > 22) view.lowerQuality(); slow = frames = 0; }
  }
  tick(Math.min(0.033, raw / 1000 || 0.016));
  view.draw();
}

function boot() {
  try { view = new View($('table')); } catch {
    document.body.innerHTML = '<p style="padding:32px;font-weight:700">Ce navigateur ne peut pas afficher le jeu : WebGL est désactivé ou absent.</p>';
    return;
  }
  ui = new UI({
    tool(id) {
      audioOn();
      game.world.setTool(id);
      ui.say(TOOLS.find((t) => t.id === id).hint);
      refreshTools();
    },
    buy(id, cur) {
      audioOn();
      if (!id) return;
      if (game.buy(id)) return;
      const u = UPGRADES.find((q) => q.id === id);
      ui.say(`${u.text}. Trie du ${cur ? 'sel' : 'poivre'} pour l’acheter.`);
    },
    flat(on) { prefs.flat = on; savePrefs(); view.setFlat(on); ui.flat(on); },
    echo() {
      audioOn();
      const on = game.world.toggleEcho();
      ui.echo(!!on);
      ui.say(on === null ? 'Fais d’abord un geste, puis lance l’écho.' : on ? 'L’écho rejoue ton dernier geste.' : 'Écho arrêté.');
    },
    menu() {
      halt();
      ui.notebook(game, {
        muted: prefs.mute,
        onMute() { audioOn(); prefs.mute = !prefs.mute; setMute(prefs.mute); savePrefs(); },
        onReset() { game.reset(); enterBatch(true); },
        onClose: resume,
      });
    },
  });
  game = new Game(storage, (name, ...args) => events[name]?.(...args));
  setMute(!!prefs.mute);
  view.setFlat(!!prefs.flat);
  ui.flat(!!prefs.flat);
  enterBatch(true);
  presentMatters();
  if (!game.state.seenIntro) ui.say('Pousse les grains dans les bols.', 0);

  const canvas = $('table');
  canvas.addEventListener('pointerdown', (e) => {
    if (paused || view.zoom < 1 || !e.isPrimary) return;
    audioOn();
    canvas.setPointerCapture(e.pointerId);
    game.world.down(...view.locate(e.clientX, e.clientY));
    if (!game.state.seenIntro) { game.state.seenIntro = true; ui.say('Le poivre à gauche, le sel à droite.', 8); }
  });
  canvas.addEventListener('pointermove', (e) => { if (e.isPrimary && !paused) game.world.move(...view.locate(e.clientX, e.clientY)); });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, (e) => { if (e.isPrimary && !paused) game.world.up(); });
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  addEventListener('resize', () => { view.resize(); view.setMargins(...ui.margins()); });
  document.fonts?.ready.then(() => view.setMargins(...ui.margins()));
  // Pendant la fenêtre de fin de tas, l'état est déjà enregistré par batchDone.
  const save = () => { if (!ui.busy) game.save(); };
  setInterval(save, 5000);
  addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); game.world.up(); pauseAudio(); } });
  requestAnimationFrame(loop);

  if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) {
    self.__game = { game, view, ui, SCALES, advance(n, dt = 1 / 60) { for (let i = 0; i < n; i++) tick(dt); view.draw(); } };
  }
}
boot();
