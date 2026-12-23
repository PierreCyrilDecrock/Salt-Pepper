// Toutes les valeurs d'équilibrage du jeu sont ici.
export const PEPPER = 0;
export const SALT = 1;
// Intrus à écarter : ils n'ont leur place dans aucun bol.
export const RICE = 2, SUGAR = 3, IRON = 4;

// `grain` : taille d'un grain à l'écran. `perDot` se déduit de total / (batches * dots).
export const SCALES = [
  {
    id: 'pincee', name: 'La pincée', total: 5_000, batches: 2, dots: 2_500, grain: 2, minPurity: 0.7,
    blocks: [0, 0], theme: { cloth: '#7cc4a4', stripe: '#3f9c7c', plate: '#2f5fb0', plateFlat: '#6a8fd0' },
    intro: 'Le sel à droite, le poivre à gauche.',
  },
  {
    id: 'saliere', name: 'La salière', total: 1_000_000, batches: 5, dots: 12_000, grain: 1.3, minPurity: 0.78,
    blocks: [0, 0, 0, 0, 0], matters: [[], ['wet'], [], ['corn'], ['wet', 'corn']], theme: { cloth: '#f2a68f', stripe: '#d9694f', plate: '#23617f', plateFlat: '#5b93ad' },
    intro: 'Un million de grains. Le doigt ne suffira plus.',
  },
  {
    id: 'table', name: 'La table', total: 17_000_000, batches: 8, dots: 24_000, grain: 1, minPurity: 0.82,
    blocks: [0, 1, 0, 2, 2, 0, 3, 2],
    matters: [[], ['rice'], ['oil'], ['wet'], ['corn', 'rice'], ['oil', 'wet'], ['rice', 'corn'], ['oil', 'rice']], theme: { cloth: '#f0b43a', stripe: '#d68014', plate: '#0f8f8c', plateFlat: '#4faaa2' },
    intro: '17 millions de grains, et le sel prend l’humidité.',
  },
  {
    // `props` réduit le décor : la caméra a reculé, un point vaut des milliers de grains.
    id: 'cuisine', name: 'La cuisine', total: 1_700_000_000, batches: 8, dots: 24_000, grain: 1, props: 0.55, minPurity: 0.85,
    blocks: [1, 0, 0, 2, 0, 3, 2, 3],
    matters: [[], ['iron'], ['sugar'], ['iron', 'wet'], ['sugar', 'corn'], ['iron', 'oil'], ['sugar', 'rice'], ['iron', 'sugar']],
    theme: { cloth: '#8fc7dc', stripe: '#f4fafc', plate: '#6b2f5b', plateFlat: '#96608a', tiles: true },
    intro: '1,7 milliard de grains. Méfie-toi des sosies.',
  },
];

// Ordre d'affichage dans la barre d'outils.
export const TOOLS = [
  { id: 'finger', name: 'Doigt', hint: 'Glisse pour pousser les grains.' },
  { id: 'balloon', name: 'Ballon', hint: 'Passe sur le tas, puis va au-dessus du bol.' },
  { id: 'blow', name: 'Souffle', hint: 'Balaie vite : le poivre s’envole plus loin.' },
  { id: 'tap', name: 'Tapoter', hint: 'Tape en rythme : le poivre remonte.' },
  { id: 'sieve', name: 'Tamis', hint: 'Remplis-le, puis secoue de gauche à droite.' },
  { id: 'spoon', name: 'Cuillère', hint: 'Ramasse beaucoup, mais va doucement.' },
  { id: 'water', name: 'Eau', hint: 'Maintiens le doigt : le sel fond.' },
  { id: 'soap', name: 'Savon', hint: 'Dépose une goutte, au bon endroit.' },
  { id: 'channel', name: 'Rigole', hint: 'Dessine un canal, de la flaque au bol.' },
  { id: 'sneeze', name: 'Atchoum', hint: 'Maintiens pour inspirer, relâche pour éternuer.' },
  { id: 'magnet', name: 'Aimant', hint: 'Passe au-dessus du tas : seule la limaille saute dessus.' },
  { id: 'ice', name: 'Glaçon', hint: 'Fais-le rouler : le sel colle dessus.' },
  { id: 'lens', name: 'Loupe', hint: 'Déplace le rayon : le poivre chauffe et saute devant.' },
  { id: 'squad', name: 'Escadrille', hint: 'Dessine un trajet : les ballons le suivent en boucle.' },
];

const up = (key, level, cur, scale, cost, name, text) => ({ id: `${key}${level}`, key, level, cur, scale, cost, name, text });

// Le poivre paie l'air, l'électricité et les pouvoirs. Le sel paie l'eau, le transport et les machines.
export const UPGRADES = [
  up('balloon', 1, PEPPER, 0, 60, 'Ballon', 'Attire le poivre, et lui seul'),
  up('finger', 2, SALT, 0, 220, 'Doigt large', 'Pousse un plus gros tas'),
  up('blow', 1, PEPPER, 0, 450, 'Souffle', 'Fait voler le poivre plus loin que le sel'),
  up('balloon', 2, PEPPER, 0, 1_100, 'Gros ballon', 'Porte deux fois plus de poivre'),

  up('sieve', 1, SALT, 1, 9_000, 'Tamis', 'Laisse passer le sel quand tu secoues'),
  up('tap', 1, PEPPER, 1, 12_000, 'Tapotement', 'Le poivre remonte à la surface'),
  up('spoon', 1, SALT, 1, 45_000, 'Cuillère', 'Transporte un gros volume'),
  up('blow', 2, PEPPER, 1, 50_000, 'Grand souffle', 'Balaie un couloir plus large'),
  up('balloon', 3, PEPPER, 1, 130_000, 'Ballon XXL', 'Porte encore deux fois plus'),
  up('sieve', 2, SALT, 1, 120_000, 'Grand tamis', 'Presque deux fois plus grand'),
  up('finger', 3, SALT, 1, 220_000, 'Main ouverte', 'Pousse tout un pan du tas'),

  up('water', 1, SALT, 2, 120_000, 'Eau', 'Fait fondre le sel, repousse le poivre'),
  up('sneeze', 1, PEPPER, 2, 250_000, 'Atchoum', 'Le poivre en l’air remplit une jauge'),
  up('soap', 1, SALT, 2, 450_000, 'Savon', 'Le poivre déteste ça'),
  up('channel', 1, SALT, 2, 1_000_000, 'Rigole', 'Conduit l’eau salée où tu veux'),
  up('nose', 1, PEPPER, 2, 800_000, 'Flair', 'Les grains dorés viennent plus souvent'),
  up('echo', 1, SALT, 2, 2_000_000, 'Écho', 'Rejoue ton dernier geste en boucle'),
  up('tap', 2, PEPPER, 2, 1_600_000, 'Tambour', 'Le rythme élargit bien plus la zone'),
  up('spoon', 2, SALT, 2, 3_000_000, 'Louche', 'Deux fois plus de grains par voyage'),
  up('balloon', 4, PEPPER, 2, 3_200_000, 'Montgolfière', 'Le plus gros ballon de la table'),
  up('water', 2, SALT, 2, 4_200_000, 'Averse', 'Des flaques bien plus larges'),
  up('sneeze', 2, PEPPER, 2, 5_000_000, 'Rhume carabiné', 'La jauge monte deux fois plus vite'),
  up('echo', 2, SALT, 2, 5_500_000, 'Écho pressé', 'L’écho joue presque deux fois plus vite'),

  up('magnet', 1, PEPPER, 3, 15_000_000, 'Aimant', 'Attire la limaille, et elle seule'),
  up('ice', 1, SALT, 3, 20_000_000, 'Glaçon', 'Le sel s’y colle quand il roule'),
  up('lens', 1, PEPPER, 3, 50_000_000, 'Loupe', 'Un rayon de soleil qui chauffe le poivre'),
  up('sieve', 3, SALT, 3, 80_000_000, 'Tamis géant', 'Couvre un tiers de l’assiette'),
  up('magnet', 2, PEPPER, 3, 110_000_000, 'Électroaimant', 'Une portée bien plus large'),
  up('ice', 2, SALT, 3, 170_000_000, 'Iceberg', 'Porte deux fois plus de sel'),
  up('lens', 2, PEPPER, 3, 240_000_000, 'Grande loupe', 'Un rayon bien plus large'),
  up('squad', 1, SALT, 3, 420_000_000, 'Escadrille', 'Trois petits ballons suivent ton trajet'),
  up('blow', 3, PEPPER, 3, 500_000_000, 'Bourrasque', 'Balaie la moitié du tas'),
  up('squad', 2, SALT, 3, 900_000_000, 'Grande escadrille', 'Cinq ballons, plus rapides'),
];

export const COMBOS = [
  { id: 'star', name: 'Étoile de savon', hint: 'Deux outils qui servent à faire la vaisselle.', text: 'Eau + savon : le poivre fuit en étoile. Place la goutte à l’opposé du bol.' },
  { id: 'catch', name: 'Au vol', hint: 'Et si un ballon attendait déjà au-dessus du tas ?', text: 'Souffle + ballon : le poivre soulevé est happé en plein vol.' },
  { id: 'layer', name: 'La bonne couche', hint: 'Que faire d’un tas bien tassé ?', text: 'Tapotement + souffle : le poivre remonte, et un souffle enlève la couche.' },
  { id: 'crystal', scale: 3, name: 'Gros cristaux', hint: 'Comment sécher une flaque d’un coup ?', text: 'Eau + loupe : l’eau s’évapore et laisse de gros cristaux de sel, qui valent trois fois plus.' },
  { id: 'river', scale: 3, name: 'La débâcle', hint: 'Un glaçon laissé sur le tas, en plein soleil…', text: 'Glaçon + loupe : il fond d’un coup et trace une rivière jusqu’au bol de sel.' },
  { id: 'grid', scale: 3, name: 'Tamis électrique', hint: 'Frotte ton tamis contre un ballon.', text: 'Tamis + ballon : pendant 15 secondes, le sel tombe sans secouer et le poivre reste collé au grillage.' },
];

// Matières qui bloquent un outil et en appellent un autre. `clue` s'affiche à la première rencontre,
// `text` dans le carnet une fois la parade trouvée.
export const MATTERS = [
  { id: 'wet', name: 'Sel humide', short: 'du sel humide', clue: 'Des plaques humides déchargent ton ballon. Il faudrait les sécher.', text: 'Il décharge le ballon. Le souffle le sèche.' },
  { id: 'corn', name: 'Poivre en grains', short: 'du poivre en grains', clue: 'Ces gros grains sont trop lourds pour le ballon et pour le souffle. Il faudrait les ramasser.', text: 'Trop lourd pour le ballon. La cuillère le prend en premier, sans le reste.' },
  { id: 'rice', name: 'Riz', short: 'du riz', clue: 'Le riz boit l’eau de tes flaques et n’a sa place dans aucun bol. Il faudrait le retenir et l’écarter.', text: 'Il boit les flaques. Le tamis le retient quand tu secoues au-dessus du tas : relâche hors des bols pour le jeter.' },
  { id: 'oil', name: 'Huile', short: 'de l’huile', clue: 'Les grains gras collent : ni le ballon, ni le souffle, ni l’eau ne les prennent. Il faudrait les laver.', text: 'Elle colle les grains. Une goutte de savon la dissout, même sans eau.' },
  { id: 'iron', name: 'Limaille de fer', short: 'de la limaille de fer', clue: 'Grise et brillante, elle ressemble au poivre, et ton ballon s’y trompe. Dans un bol, elle compte comme trois erreurs. Quelque chose doit bien l’attirer.', text: 'Un sosie du poivre. L’aimant l’attire seule : relâche pour la jeter. Le souffle ne la soulève pas.' },
  { id: 'sugar', name: 'Sucre', short: 'du sucre', clue: 'Il ressemble au sel, fond comme lui et colle au glaçon. Dans un bol, il compte comme trois erreurs. Une bonne chaleur le trahirait.', text: 'Un sosie du sel. La loupe le change en caramel, que le tamis retient et jette comme le riz.' },
];
export const INTRUDER_WEIGHT = 3; // un intrus dans un bol pèse autant que trois grains mal rangés
export const MATTER_GAIN = 0.15; // gain en plus par matière présente dans le tas

const at = (list, level) => list[Math.min(list.length, Math.max(1, level)) - 1];

// Capacités des outils selon leur niveau. Les capacités de transport dépendent de la taille des grains.
export function stats(levels, grain) {
  const g2 = grain * grain;
  return {
    finger: at([1.05, 1.5, 2], levels.finger),
    balloon: { r: at([1.9, 2.4, 3, 3.7], levels.balloon), cap: Math.round(at([420, 900, 1800, 3000], levels.balloon) / g2), size: at([1, 1.2, 1.4, 1.65], levels.balloon) },
    blow: at([2, 3, 4], levels.blow),
    tap: { r: at([2.2, 2.6], levels.tap), step: at([0.35, 0.6], levels.tap) },
    sieve: { r: at([1.9, 2.5, 3.1], levels.sieve), cap: Math.round(at([1300, 2400, 4000], levels.sieve) / g2) },
    spoon: { r: at([2, 2.6], levels.spoon), cap: Math.round(at([1800, 3600], levels.spoon) / g2) },
    water: at([2.6, 3.7], levels.water),
    sneeze: at([1, 2], levels.sneeze),
    echo: at([1, 1.8], levels.echo),
    magnet: { r: at([2, 3.2], levels.magnet), cap: Math.round(at([900, 2000], levels.magnet) / g2) },
    ice: { r: at([1.5, 2.1], levels.ice), cap: Math.round(at([1100, 2200], levels.ice) / g2) },
    lens: at([1.3, 2.1], levels.lens),
    squad: { count: at([3, 5], levels.squad), speed: at([10, 14], levels.squad), r: 1.9, cap: Math.round(420 / g2), size: 0.55 },
  };
}

// Pureté 50 % : gains presque nuls. Pureté 100 % : gains doublés.
export function purityGain(purity) {
  const k = Math.max(0, (purity - 0.5) * 2);
  return 0.25 + 1.75 * Math.pow(k, 1.5);
}
