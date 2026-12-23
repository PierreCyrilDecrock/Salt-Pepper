// Interface : compteur, achats, outils et fenêtres. Aucune règle de jeu ici.
import { TOOLS, COMBOS, MATTERS, PEPPER, SALT, UPGRADES } from './config.js';
import { BOWLS } from './sim.js';
import { icon } from './icons.js';

const $ = (id) => document.getElementById(id);
const nf = new Intl.NumberFormat('fr-FR');
const num = (n) => nf.format(Math.floor(n));
const short = (n) => (n < 10_000 ? num(n) : new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumSignificantDigits: 3 }).format(n));
const percent = (p) => `${Math.floor(p * 100)} %`;
const NAMES = ['poivre', 'sel'];
export function duration(s) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h} h ${String(m).padStart(2, '0')}` : m ? `${m} min` : `${Math.floor(s)} s`;
}

// Les dix premiers outils gardent leur place ; les suivants s'ajoutent à droite, par colonne.
const place = (i, count) => (count <= 10 || i < 10 ? `${Math.floor(i / 5) + 1} / ${(i % 5) + 1}` : `${(i % 2) + 1} / ${6 + ((i - 10) >> 1)}`);

export class UI {
  // actions : tool(id), buy(id), flat(bool), echo(), menu()
  constructor(actions) {
    this.actions = actions;
    this.cache = {};
    this.shown = 0;
    this.known = null;
    $('menu').innerHTML = icon('menu');
    $('menu').addEventListener('click', () => actions.menu());
    $('echo').addEventListener('click', () => actions.echo());
    $('view').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) actions.flat(b.dataset.flat === '1'); });
    $('tools').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) actions.tool(b.dataset.tool); });
    $('shop').innerHTML = [PEPPER, SALT].map((c) => `<button type="button" class="${c === PEPPER ? 'pepper' : 'salt'}"><b></b><span class="price"></span><span class="track"><i></i></span></button>`).join('');
    this.cards = [...$('shop').children].map((el, cur) => {
      const card = { el, name: el.children[0], price: el.children[1], bar: el.querySelector('i'), id: null };
      el.addEventListener('click', () => actions.buy(card.id, cur));
      return card;
    });
    $('dialog').addEventListener('cancel', (e) => { if (this.locked) e.preventDefault(); });
    $('dialog').addEventListener('close', () => this.closed()); // touche Échap ou retour
  }

  text(el, value) { if (el.textContent !== value) el.textContent = value; }

  // Hauteurs occupées en haut et en bas, pour cadrer la table.
  margins() {
    const bottom = innerHeight - $('row').getBoundingClientRect().top;
    return [$('top').getBoundingClientRect().bottom + 4, bottom + 4];
  }

  placeLabels(view) {
    BOWLS.forEach((b, i) => {
      const [x, y] = view.project(b.x, view.flat ? 3 : 1.6, b.z + (view.flat ? 3.5 : 4)), el = $('labels').children[i];
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    });
  }

  say(text, seconds = 5) {
    clearTimeout(this.sayTimer);
    $('say').textContent = text;
    $('say').classList.remove('off');
    if (seconds) this.sayTimer = setTimeout(() => $('say').classList.add('off'), seconds * 1000);
  }

  shout(text) {
    const el = $('shout');
    el.textContent = text;
    el.className = '';
    void el.offsetWidth; // relance l'animation
    el.className = 'go';
  }

  tools(levels, current) {
    const scroll = $('tools').scrollLeft;
    const owned = TOOLS.filter((t) => levels[t.id]), before = this.known;
    $('tools').hidden = owned.length < 2;
    $('tools').innerHTML = owned.map((t, i) => `<button type="button" style="grid-area:${place(i, owned.length)}" data-tool="${t.id}" aria-pressed="${t.id === current}" class="${before && !before.has(t.id) ? 'new' : ''}">${icon(t.id)}<span>${t.name}</span>${t.id === 'sneeze' ? '<i id="gauge"></i>' : ''}</button>`).join('');
    $('tools').classList.toggle('many', owned.length > 10);
    $('tools').scrollLeft = scroll;
    if (before && owned.length > before.size) $('tools').querySelector('.new')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    this.known = new Set(owned.map((t) => t.id));
    $('echo').hidden = !levels.echo;
  }

  echo(on) {
    $('echo').setAttribute('aria-pressed', on);
    $('echo').innerHTML = `${icon('echo')}<span>${on ? 'Stop' : 'Écho'}</span>`;
  }

  flat(on) { for (const b of $('view').children) b.setAttribute('aria-pressed', (b.dataset.flat === '1') === on); }

  update(game, dt) {
    const target = game.remaining, jump = Math.abs(target - this.shown);
    this.shown += (target - this.shown) * Math.min(1, dt * 7);
    if (jump < 1) this.shown = target;
    this.wait = (this.wait || 0) + dt;
    if (this.wait < 0.06) return;
    this.wait = 0;
    const { sim } = game.world, s = game.state;
    this.text($('count'), num(Math.round(this.shown)).replaceAll('\u202f', '\u00a0'));
    $('count').classList.toggle('long', this.shown >= 1e8);
    const parts = [`Tas ${s.batch + 1} sur ${game.scale.batches}`];
    if (sim.done) parts.push(`pureté ${percent(sim.purity)}`);
    if (game.boost > 0) parts.push(`×2 encore ${Math.ceil(game.boost)} s`);
    this.text($('status'), parts.join(', '));
    $('progress').firstChild.style.transform = `scaleX(${sim.done / sim.dots})`;
    this.cards.forEach((card, cur) => {
      const u = game.nextUpgrade(cur), money = s.money[cur];
      card.id = u?.id;
      card.el.className = `${cur === PEPPER ? 'pepper' : 'salt'}${u ? (money >= u.cost ? ' ok' : '') : ' none'}`;
      this.text(card.name, u ? u.name : `Réserve de ${NAMES[cur]}`);
      this.text(card.price, u ? `${short(Math.min(money, u.cost))} / ${short(u.cost)} ${NAMES[cur]}` : short(money));
      card.bar.style.transform = `scaleX(${u ? Math.min(1, money / u.cost) : 1})`;
    });
    const gauge = $('gauge');
    if (gauge) {
      gauge.style.transform = `scaleX(${game.world.gauge})`;
      gauge.parentElement.classList.toggle('full', game.world.gauge >= 1);
    }
  }

  // --- fenêtres. buttons : [texte, action, classe]
  open(html, buttons, { locked = false, onClose } = {}) {
    const d = $('dialog');
    this.locked = locked;
    this.onClose = onClose;
    d.innerHTML = `${html}<div class="actions"></div>`;
    for (const [label, action, cls = ''] of buttons) {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label; b.className = cls;
      b.addEventListener('click', () => { if (action?.() !== false) { d.close(); this.closed(); } });
      d.lastElementChild.append(b);
    }
    if (!d.open) d.showModal(); // déjà ouverte : seul son contenu change
    d.scrollTop = 0;
  }
  closed() {
    if (this.busy) return;
    const done = this.onClose;
    this.onClose = null;
    done?.();
  }
  get busy() { return $('dialog').open; }

  batchDone(info, game, next) {
    const { scale, state } = game;
    const title = info.gameDone ? 'Cuisine triée !' : info.scaleDone ? `${scale.name} : c’est trié !` : `Tas ${state.batch + 1} trié !`;
    const lines = [['Pureté', percent(info.purity)], ['Bonus de pureté', info.bonus ? `+${short(info.bonus)} de chaque` : 'aucun']];
    if (info.gameDone) {
      lines.push(['Grains triés', num(state.sorted)], ['Temps de jeu', duration(state.time)], ['Combinaisons', `${state.combos.length} sur ${COMBOS.length}`], ['Grains dorés', num(state.golds)]);
    }
    const text = info.gameDone ? '<p>Les quatre premières échelles sont terminées. Le silo viendra ensuite.</p>'
      : info.purity > 0.95 ? '<p>Presque aucun intrus. Du travail de chef.</p>' : info.purity < 0.85 ? '<p>Un tas plus pur rapporte bien plus.</p>' : '';
    this.open(`<h2>${title}</h2>${text}<dl>${lines.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`,
      [[info.gameDone ? 'Continuer dans la cuisine' : info.scaleDone ? 'Prendre du recul' : 'Tas suivant', null, 'main']], { locked: true, onClose: next });
  }

  matter(m, onClose) {
    this.open(`<h2>${m.name}</h2><p>${m.clue}</p><p>Les tas difficiles rapportent davantage.</p>`, [['À moi de jouer', null, 'main']], { onClose });
  }

  gold(game, choose, onClose) {
    const purse = short(game.purse), options = [
      ['Gains doublés pendant 30 s', () => choose('double'), 'main'],
      [`+${purse} sel`, () => choose('salt')],
      [`+${purse} poivre`, () => choose('pepper')],
    ];
    if (game.state.levels.sneeze) options.push(['Jauge d’Atchoum pleine', () => choose('sneeze')]);
    this.open('<h2>Grain doré !</h2><p>Choisis ta récompense.</p>', options, { locked: true, onClose });
  }

  notebook(game, { muted, onMute, onReset, onClose }) {
    const s = game.state;
    const combos = COMBOS.filter((c) => (c.scale || 0) <= s.scale).map((c) => (s.combos.includes(c.id) ? `<li><b>${c.name}</b>${c.text}</li>` : `<li><b>À découvrir</b>${c.hint}</li>`)).join('');
    const matters = MATTERS.filter((m) => s.met.includes(m.id)).map((m) => `<li><b>${m.name}</b>${s.known.includes(m.id) ? m.text : m.clue}</li>`).join('');
    const soon = UPGRADES.filter((u) => u.scale <= s.scale && !((s.levels[u.key] || 0) >= u.level))
      .map((u) => `<li><b>${u.name}</b>${u.text}. ${short(u.cost)} ${NAMES[u.cur]}.</li>`).join('');
    this.open(`<h2>Carnet</h2><h3>Combinaisons</h3><ul>${combos}</ul>${matters ? `<h3>Matières</h3><ul>${matters}</ul>` : ''}${soon ? `<h3>Prochains achats</h3><ul>${soon}</ul>` : ''}
      <dl><dt>Grains triés</dt><dd>${num(s.sorted)}</dd><dt>Temps de jeu</dt><dd>${duration(s.time)}</dd></dl>`, [
      ['Reprendre', null, 'main'],
      [muted ? 'Remettre le son' : 'Couper le son', onMute, 'quiet'],
      ['Recommencer à zéro', () => { this.confirmReset(onReset, onClose); return false; }, 'quiet'],
    ], { onClose });
  }

  confirmReset(onReset, onClose) {
    this.open('<h2>Tout effacer ?</h2><p>Ta partie, tes achats et ton carnet seront perdus.</p>', [
      ['Garder ma partie', null, 'main'], ['Tout effacer', onReset, 'quiet'],
    ], { onClose });
  }
}
export { $ };
