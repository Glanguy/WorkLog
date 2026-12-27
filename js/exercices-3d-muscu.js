'use strict';
/* =====================================================================
   WorkLog 0.7.4 (revu en 0.7.6) : mannequin 3D des exercices de musculation mis en favoris.
   Ces exercices restent ceux de la bibliothèque (même identifiant, mêmes séries, mêmes graphiques,
   on y note toujours poids × répétitions) : seul le visuel change, le mannequin remplace le gif ou les photos.
   Même description des poses que exercices-3d.js (repère : debout, le personnage regarde vers +Z, sa gauche est +X,
   le haut est +Y, en mètres). En plus :
     float : true       corps porté (barre de traction, siège de machine) : il n'est pas recalé sur le sol
     props : [fn(...)]  matériel dessiné à chaque image d'après la pose (barre dans les mains, câble qui suit la main,
                        bras de machine qui suit la jambe…). Pièces : cyl (a, b, r), box (c, s, axes x y z), sph (c, r).
                        held : pièce tenue en main ; le contrôle qa.js vérifie que le corps n'entre pas dans le reste.
   ===================================================================== */
(function () {
  /* ---------- outils ---------- */
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const ortho = (n, d) => norm(sub(n, mul(d, dot(n, d))));   // n rendu perpendiculaire à d
  const D2R = Math.PI / 180;
  const rotX = (v, deg) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]; };
  const rotY = (v, deg) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c]; };

  const AH = 0.10;                                   // hauteur de la cheville, pied à plat
  const flatF = (x, z, o) => Object.assign({ at: [x, AH, z], foot: 'flat' }, o);
  const KN = (s, o) => Object.assign({ d: [s * 0.02, -1, 0], e: [0, -0.02, -1], foot: 76 }, o);   // genou au sol, tibia au sol
  const KS = (s, o) => KN(s, Object.assign({ e: [0, -0.12, -1], foot: 54, toes: -20 }, o));   // pareil, dessus du pied posé à plat par le sol invisible (exercice avec « sol »)
  const m2 = (k, v) => ({ [k + 'L']: v, [k + 'R']: v });
  const mus = (...parts) => Object.assign({}, ...parts);

  /* Main qui tient quelque chose au point G (monde) : doigts d, paume n (vers l'objet). Renvoie la cible du poignet et l'orientation. */
  const grip = (G, d, n, o) => { d = norm(d); n = ortho(n, d); return Object.assign({ at: sub(sub(G, mul(d, 0.075)), mul(n, 0.028)), hand: { d, n }, close: 1 }, o); };
  /* Idem dans le repère du thorax (l'objet suit le buste : barre sur le dos, poignée contre la poitrine…). */
  const gripB = (G, d, n, o) => { d = norm(d); n = ortho(n, d); return Object.assign({ atb: sub(sub(G, mul(d, 0.075)), mul(n, 0.028)), hand: { db: d, nb: n }, close: 1 }, o); };


  /* Main au bout du bras (écartés, élévations) : doigts dans l'axe épaule → main, paume vers « pv ». sh : épaule approximative. */
  const SH = (s, y, z) => [s * 0.205, y == null ? 1.43 : y, z == null ? -0.01 : z];
  const reach = (sh, G, pv, o) => grip(G, sub(G, sh), pv, o);

  /* Curl (0.7.6) : bras fixe le long du buste, seul l'avant-bras tourne autour du coude ; tout dans le repère du thorax.
     s : 1 gauche, -1 droite ; th : flexion du coude en degrés ; o.u : direction du bras (repère du thorax, côté gauche) ;
     o.palm : 'sup' (paume vers le biceps, curl classique), 'neutre' (marteau) ou 'dos' ; o.carry : angle de port. À utiliser avec interp: 'fk'.
     Sert aussi aux extensions des triceps (bras vers le haut). */
  const CSH = [0.205, 0.212, -0.005];                // épaule dans le repère du thorax
  const curlB = (s, th, o) => {
    o = o || {}; const u = norm(o.u ? [s * o.u[0], o.u[1], o.u[2]] : [s * 0.03, -1, 0.08]);
    const ud = norm([0, u[1], u[2]]);               // l'avant-bras plie dans le plan avant-arrière, même bras un peu écarté
    const w = norm(cross(ud, [1, 0, 0]));           // sens de la flexion (vers l'avant quand le bras pend)
    const t = th * D2R;   // angle de port (carry) : avant-bras un peu en dehors quand le bras est tendu
    const fAt = (tt) => norm(add(add(mul(ud, Math.cos(tt)), mul(w, Math.sin(tt))), [s * (o.carry == null ? 0.3 : o.carry) * Math.max(0, Math.cos(tt)), 0, 0]));
    const f = fAt(t);
        const fl = norm(sub(fAt(t + 0.05), f));   // sens où va l'avant-bras quand le coude plie
    const n = o.palm === 'neutre' ? [-s, 0, 0] : o.palm === 'dos' ? mul(fl, -1) : fl;   // supination : la paume regarde là où va l'avant-bras ; 'dos' : à l'opposé (extensions au-dessus de la tête)
    return Object.assign({ db: u, eb: f, hand: { db: f, nb: ortho(n, f) }, close: 1 }, o.x || {});   // directions imposées : pas de cinématique inverse, le bras ne bouge pas
  };

  /* Mains derrière la tête (doigts sur l'arrière du crâne, coudes ouverts) : repère du thorax. */
  const HBH = (s, o) => Object.assign({ atb: [s * 0.12, 0.40, -0.09], hand: { db: [-s * 0.55, 0.25, -0.8], nb: [-s * 0.75, 0, 0.6] }, pb: [s, 0.3, -0.2] }, o);
  const HBL = (s) => HBH(s, { hand: { db: [-s, 0.3, -0.1], nb: [0, 0, 1] } });   // allongé (abdos) : doigts vers l'autre main, paume contre l'arrière du crâne
  /* Chaise contre un mur (0.8.7) : pieds fixes, une cuisse en avant du mur (tibia vertical en bas), genou dans l'axe du pied ; bras le long du corps. */
  const WSF = (s) => flatF(s * 0.10, 0.43, { toe: [s * 0.15, 0, 1], p: [s * 0.04, 0, 1] });
  const WSA = (s) => ({ db: [s * 0.13, -1, 0.04], eb: [s * 0.08, -1, 0.14] });

  /* ---------- matériel ---------- */
  const PAD = [0.27, 0.26, 0.30], FRAME = [0.80, 0.80, 0.83], BAR = [0.902, 1.0, 0.169], PLATE = [0.357, 0.231, 1.0], CABLE = [0.14, 0.14, 0.16], BALL = [0.88, 0.88, 0.92], BAND = [0.25, 0.64, 0.56], KB = [0.24, 0.24, 0.27];
  const WALL = [0.40, 0.40, 0.44];
  /* Couleurs WorkLog (skill machines-forma) : châssis, sombre, violet, violet clair ; jaune = BAR. */
  const WL_CH = [0.125, 0.125, 0.161], WL_DK = [0.086, 0.086, 0.114], WL_VI = [0.357, 0.231, 1.0], WL_VC = [0.675, 0.627, 1.0];
  const fn = (f, o) => Object.assign({ type: 'fn', f }, o || {});
  /* Matériel en maillage (models/mat/<m>.bin, modèles 3D d'auteurs crédités dans CREDITS.txt) : c = origine, x/y/z = axes, s = échelle. */
  const MESH = (m, c, o) => Object.assign({ k: 'mesh', m, c }, o);
  const yawAx = (deg) => { const a = deg * Math.PI / 180; return { x: [Math.cos(a), 0, -Math.sin(a)], y: [0, 1, 0], z: [Math.sin(a), 0, Math.cos(a)] }; };
  const hid = (q) => Object.assign(q, { hide: true });   // volume invisible : sert aux contrôles (contact, collisions)
  /* Pièce mobile d'une machine (bras de levier, rouleau, plateau) qui tourne d'un angle `ang` (radians) autour d'un axe passant par `piv`
     (dans le repère du modèle) : axe 'x' (horizontal, la pièce monte vers +y quand ang > 0), 'y' (vertical) ou un vecteur (axe incliné). c : position du modèle. */
  const HACK0 = 0.715;   // position (le long des rails) du bassin quand le chariot du hack squat est à sa place d'origine
  const ROTM = (m, part, c, piv, ax, ang, o) => {
    const cs = Math.cos(ang), sn = Math.sin(ang); let X, Y, Z;
    if (Array.isArray(ax)) { const u = norm(ax); const Rv = (v) => add(add(mul(v, cs), mul(cross(u, v), sn)), mul(u, dot(u, v) * (1 - cs))); X = Rv([1, 0, 0]); Y = Rv([0, 1, 0]); Z = Rv([0, 0, 1]); }   // axe quelconque : rotation directe d'angle ang
    else { X = ax === 'x' ? [1, 0, 0] : [cs, 0, -sn]; Y = ax === 'x' ? [0, cs, -sn] : [0, 1, 0]; Z = ax === 'x' ? [0, sn, cs] : [sn, 0, cs]; }
    const Rp = add(add(mul(X, piv[0]), mul(Y, piv[1])), mul(Z, piv[2])); const k = (o && o.s) || 1;
    return MESH(m, add(c, mul(sub(piv, Rp), k)), Object.assign({ part, x: X, y: Y, z: Z }, o, { s: k }));
  };
  /* Angle d'un point autour d'un axe x passant par P (dans le plan y-z), mesuré depuis +z vers +y. */
  const angX = (p, P) => Math.atan2(p[1] - P[1], p[2] - P[2]);
  /* Angle (sens direct autour de u) qui amène le point h0 sur le point p, autour de l'axe u passant par P. */
  const angAx = (p, P, u, h0) => { u = norm(u); const pr = (v) => { const w = sub(v, P); return sub(w, mul(u, dot(w, u))); }; const a = pr(h0), b = pr(p); return Math.atan2(dot(cross(a, b), u), dot(a, b)); };
  const cyl = (a, b, r, col, o) => Object.assign({ k: 'cyl', a, b, r, col }, o);
  const box = (c, s, col, o) => Object.assign({ k: 'box', c, s, col }, o);
  const sph = (c, r, col, o) => Object.assign({ k: 'sph', c, r, col }, o);
  /* Boîte inclinée autour de l'axe X (dossier de banc incliné, plateau de machine) : ang en degrés, + = haut vers +Z. */
  const tbox = (c, s, ang, col, o) => box(c, s, col, Object.assign({ x: [1, 0, 0], y: rotX([0, 1, 0], ang), z: rotX([0, 0, 1], ang) }, o));
  /* Barre tenue à deux mains : passe par les deux paumes ; disques de chaque côté. */
  const barbell = (o) => fn((C) => {
    o = o || {}; const gl = C.hand('L').grip, gr = C.hand('R').grip; const m = mul(add(gl, gr), 0.5); const u = norm(sub(gl, gr));
    const half = o.half || 1.0, pr = o.plate == null ? 0.2 : o.plate; const out = [cyl(add(m, mul(u, -half)), add(m, mul(u, half)), o.r || 0.014, BAR, { held: true, name: 'barre' })];
    if (pr) for (const s of [-1, 1]) {
      const pin = o.pin || 0.80, pw = o.pw || 0.07; const p0 = add(m, mul(u, s * pin));
      out.push(hid(cyl(p0, add(m, mul(u, s * (pin + pw))), pr, PLATE, { name: 'disque' })));
      const ax = mul(u, s); const ay = norm(sub([0, 1, 0], mul(ax, dot([0, 1, 0], ax)))); 
      out.push(MESH('disques', add(m, mul(u, s * (pin + pw / 2))), { x: ax, y: ay, z: cross(ax, ay), s: [pw / 0.07, pr / 0.2, pr / 0.2] }));   // disque WorkLog (Forma) : 0,07 x r 0,20, logo sur les deux faces
    }
    return out;
  }, o && o.static ? { nofit: false } : null);
  /* Haltère dans une main : manche en travers de la paume. */
  const dbIn = (sd, o) => fn((C) => {
    o = o || {}; const h = C.hand(sd); const k = (o.r || 0.065) / 0.097;   // haltère WorkLog (Forma) : têtes rondes de 0,088 à 0,167, logo sur les faces
    const hw = 0.088 * k, r = 0.097 * k, end = 0.167 * k;
    return [hid(cyl(add(h.grip, mul(h.across, -end)), add(h.grip, mul(h.across, end)), 0.016, BAR, { held: true, name: 'haltère' })),
      hid(cyl(add(h.grip, mul(h.across, 0.059 * k / 0.67)), add(h.grip, mul(h.across, hw)), r, PLATE, { held: true, name: 'haltère' })),
      hid(cyl(add(h.grip, mul(h.across, -hw)), add(h.grip, mul(h.across, -0.059 * k / 0.67)), r, PLATE, { held: true, name: 'haltère' })),
      MESH('haltere', h.grip, { x: h.across, y: h.fing, z: cross(h.across, h.fing), s: k })];
  });
  const dbs = (o) => [dbIn('L', o), dbIn('R', o)];
  /* Kettlebell dans une main : la boule pend sous la poignée, ou repose sur le dos de l'avant-bras quand la main est en l'air. */
  const kbIn = (sd) => fn((C) => {
    const h = C.hand(sd); const k = Math.min(1, Math.max(0, (h.fing[1] + 0.2) / 0.6));
    const dir = C.norm(C.add(C.mul([0, -1, 0], 1 - k), C.mul(C.add(C.mul(h.palm, -1), C.mul(h.fing, -0.25)), k)));
    const y = mul(dir, -1); const x = norm(sub(h.across, mul(y, dot(h.across, y)))); const z = cross(x, y);   // kettlebell WorkLog (Forma) : poignée en haut, logo sur les faces avant
    return [hid(cyl(C.add(h.grip, C.mul(h.across, -0.065)), C.add(h.grip, C.mul(h.across, 0.065)), 0.013, KB, { held: true, name: 'kettlebell' })),
      hid(sph(C.add(h.grip, C.mul(dir, 0.137)), 0.10, KB, { held: true, name: 'kettlebell' })),
      MESH('kettlebell', sub(h.grip, add(mul(y, 0.212), mul(z, 0.0075))), { x, y, z, s: [1, 1, 1.5], held: true })];
  });

  /* Poignée de câble dans la main + câble jusqu'à la poulie (point fixe). */
  const cableTo = (sd, from, o) => fn((C) => {
    o = o || {}; const h = C.hand(sd); const end = add(h.grip, mul(norm(sub(from, h.grip)), 0.05));
    const out = [cyl(add(h.grip, mul(h.across, -0.065)), add(h.grip, mul(h.across, 0.065)), 0.015, SOMBRE, { held: true, name: 'poignée' }),
      cyl(end, from, 0.01, WLJ, { soft: true })];
    if (o.poulie !== false) out.push(sph(from, 0.035, POULIE, { name: 'poulie' }));   // poulie : false quand le modèle a déjà sa poulie (machines Forma)
    return out;
  });
  /* Élastique d'un point fixe à la main. */
  const bandTo = (sd, from) => fn((C) => { const h = C.hand(sd); return [cyl(h.grip, from, 0.009, BAR, { soft: true })]; });
  /* Charge mobile des machines à pile (DECISIONS « Poids des machines ») : q(C, pr) donne la course de chaque charge (câble tiré, came), f(C, [h…]) dessine
     la pile levée de h = course moins son minimum sur le cycle de l'exercice (pr.ex, posé après WL3D.define). */
  const charge = (q, f) => { const pr = fn((C) => { const v = q(C, pr); pr.repos = pr.repos || repos(pr, q); return f(C, v.map((x, i) => Math.max(0, x - pr.repos[i]))); }, { charge: true }); return pr; };
  const repos = (pr, q) => {
    const D = WL3D._dbg, ex = pr.ex; let T = 0; for (const p of ex.seq) T += p[1] + p[2]; let m = null;
    for (let k = 0; k < 72; k++) { const v = q(D.propCtx(D.blend(...D.timeline(ex, k / 72 * T / (ex.speed || 1)))), pr); m = m ? m.map((x, i) => Math.min(x, v[i])) : v; }
    return m;
  };
  const autres = (C, pr) => pr.ex.props.filter((p) => p.type === 'fn' && !p.charge).flatMap((p) => p.f(C));   // pièces des autres accessoires de l'exercice (câbles, leviers)
  /* Longueur du câble qui arrive à la poulie P (pièce `cyl` souple dont un bout est à moins de 15 cm de P), quelle que soit la prise : cableTo, corde, barre, sangle. Plusieurs câbles : la moyenne. */
  const tire = (C, pr, P) => { const l = autres(C, pr).filter((c) => c.k === 'cyl' && c.soft && Math.min(len(sub(c.a, P)), len(sub(c.b, P))) < 0.15).map((c) => len(sub(c.b, c.a))); return l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0; };
  /* Câble enroulé par les pièces tournantes (ROTM) d'une machine à levier : g = { pièce: rayon de la came, signe = sens qui tire }. */
  const came = (g) => (C, pr) => [autres(C, pr).reduce((h, q) => h + (q.k === 'mesh' && g[q.part] ? g[q.part] * Math.atan2(q.z[1] - q.x[2], q.z[2]) : 0), 0)];
  /* Pile (pièce « pile ») de la machine m posée en c, échelle k ; brins : [x, haut de la tête de pile, haut du brin, z] dans le repère du modèle. */
  const PILE = (m, c, q, brins, k = 1) => charge(q, (C, [h]) => [MESH(m, add(c, [0, h, 0]), { part: 'pile', s: k }),
    ...brins.map(([x, y0, y1, z]) => cyl(add(c, [x * k, y0 * k + h, z * k]), add(c, [x * k, y1 * k, z * k]), 0.01, WLJ, { soft: true }))]);
  /* Machines à câble écrites pour WorkLog (Forma, 0.11.0) : chariot de la poulie modélisé à 1 m, monté à la hauteur hp de la poulie
     de l'exercice (course du rail limitée) ; le brin qui monte le long du rail est tiré ici, le dernier brin par cableTo. */
  const WLJ = [0.902, 1.0, 0.169], POULIE = [0.675, 0.627, 1.0], SOMBRE = [0.086, 0.086, 0.114];   // jaune des câbles des machines ; poulie violet clair et poignée sombre des câbles tirés (0.11.1)
  /* Colonne de poulie (cadre + pile de poids), posée au sol ; poulie du chariot 8 cm devant le point (x, z). La pile monte de la longueur de câble tirée (câble direct, sans mouflage). */
  const tower = (x, z, h, o) => { const d = Math.abs(x) >= Math.abs(z) ? [-Math.sign(x), 0, 0] : [0, 0, -Math.sign(z) || -1];   // de la colonne vers le pratiquant
    return charge((C, pr) => [tire(C, pr, add([x, (o && o.hp) || 1, z], mul(d, 0.08)))], (C, [up]) => {
    const ax = cross([0, 1, 0], d); const c = add([x, 0, z], mul(d, -0.16)); const sy = (h || 2.2) / 2.2; const A = { x: ax, y: [0, 1, 0], z: d };
    const hp = Math.min(2.145 * sy - 0.125, Math.max(0.185 * sy + 0.125, (o && o.hp) || 1)); const rail = add(c, mul(d, 0.19));
    return [MESH('colonne', c, Object.assign({ part: 'frame', s: [1, sy, 1] }, A)), MESH('colonne', add(c, [0, hp - 1, 0]), Object.assign({ part: 'chariot' }, A)),
      MESH('colonne', add(c, [0, up, 0]), Object.assign({ part: 'pile', s: [1, sy, 1] }, A)), cyl(add(c, add(mul(d, -0.10), [0, 0.608 * sy + up, 0])), add(c, add(mul(d, -0.10), [0, 2.05 * sy, 0])), 0.01, WLJ, { soft: true }),
      cyl(add(rail, [0, 0.08 * sy, 0]), add(rail, [0, hp, 0]), 0.01, WLJ, { soft: true }),
      hid(box(add(c, add(mul(d, -0.18), [0, 1.1 * sy, 0])), [0.32, 2.2 * sy, 0.30], FRAME, Object.assign({ name: 'poulie' }, A)))];   // doublure : montants, guides et pile (le rail et le chariot : maillage seul)
  }); };
  /* Corde à deux bouts vers la poulie P : la boule côté pouce, le brin sort côté petit doigt et rejoint l'autre au nœud (brins de longueur constante l). */
  const CORDE = (P, l) => fn((C) => {
    const M = ['L', 'R'].map((sd) => { const h = C.hand(sd), g = h.grip, r = norm(add(mul(h.across, sd === 'L' ? 1 : -1), mul(norm(sub(P, g)), 0.6))); return { b: add(g, mul(r, -0.065)), e: add(g, mul(r, 0.06)) }; });
    const m = mul(add(M[0].e, M[1].e), 0.5), w = len(sub(M[0].e, m)), j = add(m, mul(norm(sub(P, m)), Math.sqrt(Math.max(0, l * l - w * w))));
    return [...M.flatMap(({ b, e }) => [cyl(b, e, 0.012, BAR, { held: true, name: 'corde' }), cyl(e, j, 0.012, BAR, { held: true, name: 'corde' }), sph(e, 0.012, BAR, { held: true }), sph(b, 0.02, BAR, { held: true })]),
      sph(j, 0.017, BAR, { held: true }), cyl(j, P, 0.01, WLJ, { soft: true }), sph(P, 0.035, POULIE, { name: 'poulie' })]; });
  /* Vis-à-vis (double poulie) : poulies des chariots en x = ±(xi - 0,05), à la profondeur z et à la hauteur hp ; rails tournés vers le pratiquant (z = 0). Chaque pile monte avec le câble de sa poulie. */
  const crossover = (xi, z, hp0) => charge((C, pr) => [1, -1].map((k) => tire(C, pr, [k * (xi - 0.05), hp0 || 1, z])), (C, up) => {
    const f = z > 0 ? -1 : 1, s = (xi - 0.05) / 0.9596, zm = z - f * 0.2194, hp = Math.min(2.02, Math.max(0.31, hp0 || 1));   // poulie du chariot à x = 0,9596, z = 0,2194 dans le modèle
    const A = { x: [f, 0, 0], y: [0, 1, 0], z: [0, 0, f], s: [s, 1, 1] }; const out = [MESH('vis_a_vis', [0, 0, zm], Object.assign({ part: 'frame' }, A))];
    for (const k of [1, -1]) { const h = up[k > 0 ? 0 : 1]; out.push(MESH('vis_a_vis', [0, h, zm], Object.assign({ part: k * f > 0 ? 'pile_g' : 'pile_d' }, A)), cyl([k * s, 0.608 + h, zm - f * 0.10], [k * s, 2.05, zm - f * 0.10], 0.01, WLJ, { soft: true })); }
    for (const k of [1, -1]) out.push(MESH('vis_a_vis', [0, hp - 1, zm], Object.assign({ part: k > 0 ? 'chariot_g' : 'chariot_d' }, A)),
      cyl([k * s, 0.08, zm + f * 0.19], [k * s, hp, zm + f * 0.19], 0.01, WLJ, { soft: true }), hid(box([k * s, 1.1, zm - f * 0.18], [0.32 * s, 2.2, 0.30], FRAME, { name: 'poulie' })));   // doublure : montants, guides et pile (le rail et le chariot : maillage seul)
    return out;
  });
  /* Banc plat : plateau (haut à la hauteur h), de z0 à z1, et ses pieds. */
  const bench = (z0, z1, h, o) => { o = o || {}; const x = o.x || 0, w = o.w || 0.27, t = 0.07; return [
    hid(box([x, h - t / 2, (z0 + z1) / 2], [w, t, z1 - z0], PAD, { name: 'banc' })),
    hid(box([x, (h - t) / 2, z0 + 0.08], [w * 0.8, h - t, 0.05], FRAME, { name: 'banc' })), hid(box([x, (h - t) / 2, z1 - 0.08], [w * 0.8, h - t, 0.05], FRAME, { name: 'banc' })),
    MESH('banc_plat', [x, 0, (z0 + z1) / 2], { s: [(w + 0.02) / 0.415, (h - 0.008) / 0.438, (z1 - z0) / 1.402] })]; };   // mousse un peu enfoncée sous le corps

  /* Banc réglable (dessiné pour WorkLog avec Forma, banc-reglable.forma) : dossier tourné autour de sa charnière
     jusqu'à `ang` degrés au-dessus de l'horizontale (39° dans le modèle). o.c : position du banc, o.yaw : orientation, o.sy : hauteur. */
  const ADJ = (ang, o) => {
    o = o || {}; const c = o.c || [0, 0, 0]; const A = yawAx(o.yaw || 0); const sy = o.sy || 1; const H = [0, 0.44, 0.06];
    const th = (ang - 39) * Math.PI / 180, ct = Math.cos(th), st = Math.sin(th);
    const M = (v) => add(add(mul(A.x, v[0]), mul(A.y, v[1] * sy)), mul(A.z, v[2]));   // repère du banc -> monde (échelle en hauteur)
    const RH = [0, H[1] * ct - H[2] * st, H[1] * st + H[2] * ct];
    const part = (n) => MESH('adjbench', c, { part: n, x: A.x, y: A.y, z: A.z, s: [1, sy, 1] });
    return [part('frame'), ...(ang < 50 ? [part('support')] : []), ...(o.noSeat ? [] : [part('siege')]), ...(o.noSeat || o.noRoll ? [] : [part('rouleaux')]),
      MESH('adjbench', add(c, M(sub(H, RH))), { part: 'dossier', x: M([1, 0, 0]), y: M([0, ct, st]), z: M([0, -st, ct]), s: 1 })];
  };
  /* Banc droit à dossier (assis) et banc incliné (dossier à 50°). */
  const UPB = () => [...ADJ(80, { c: [0, 0, -0.27], sy: 1.075, noRoll: true }),   // assis droit : sans les boudins de pieds (ils gênent les tibias)
    ...[box([0, 0.42, -0.03], [0.34, 0.07, 0.34], PAD, { name: 'banc' }), tbox([0, 0.88, -0.27], [0.32, 0.72, 0.07], -10, PAD, { name: 'dossier' }), box([0, 0.19, 0.0], [0.10, 0.38, 0.10], FRAME)].map(hid)];
  /* Banc réglable à 55° (curls inclinés, comme sur les images de référence) */
  const INB55 = () => [...ADJ(55, { c: [0, 0.015, -0.155], sy: 1.083, noRoll: true }), hid(box([0, 0.42, 0.08], [0.32, 0.07, 0.34], PAD, { name: 'siège' }))];
  const INB = () => [...ADJ(40, { c: [0, 0.015, -0.155], sy: 1.083, noRoll: true }), ...[box([0, 0.42, 0.08], [0.32, 0.07, 0.34], PAD, { name: 'siège' }), tbox([0, 0.748, -0.411], [0.30, 0.80, 0.07], -50, PAD, { name: 'dossier' }), box([0, 0.20, -0.1], [0.10, 0.40, 0.10], FRAME)].map(hid)];
  /* Station de dips : deux barres parallèles à 1,25 m. */
  /* Station traction / dips (pack « Gym Tools ») tournée : accoudoirs vers l'avant, dossier derrière le pratiquant. */
  const DIPS = () => fn(() => { const out = [MESH('station', [0, 0, -0.31], Object.assign({ held: true }, yawAx(180)))]; for (const s of [1, -1]) out.push(hid(cyl([s * 0.27, 1.25, -0.30], [s * 0.27, 1.25, 0.40], 0.02, BAR, { held: true, name: 'barre' }))); return out; });

  /* Trap bar (0.19.0) : bras tendu, main sur la poignée latérale (paume vers la cuisse) ; y : hauteur visée, la longueur du bras fixe la vraie hauteur. */
  const TBA = (s, x, y) => grip([s * x, y, 0], [s * 0.08, -1, 0], [-s, 0, 0], { tendu: 5, p: [s * 0.3, 0, -1] });
  /* Machine twist (0.19.0) : k = 1 à gauche, 0 de face, -1 à droite ; bassin et pieds fixes, buste droit, mains sur les poignées qui tournent avec le buste. */
  const TWH = (s) => gripB([s * 0.30, 0.258, 0.25], [0, 0.4, 0.9], [-s, 0, 0], { pb: [s, -0.8, -0.3] });
  const TWP = (k) => ({ float: true, pelvis: [0, 0.706, -0.05], rot: [2, 0, 0], lumbar: [0, 0, 5 * k], chest: [0, 0, 30 * k], neck: [-4, 0, 0],
    lL: { at: [0.19, 0.20, 0.42], foot: 'flat', toe: [0.15, 0, 1], p: [0.35, 0, 1] }, lR: { at: [-0.19, 0.20, 0.42], foot: 'flat', toe: [-0.15, 0, 1], p: [-0.35, 0, 1] }, aL: TWH(1), aR: TWH(-1) });
  /* Main gauche sur la hanche (abduction debout). */
  const WAI = { on: ['hipL', [0.12, 0.15, -0.06], 'Hips'], pb: [1, 0, -0.5], hand: { bone: 'Hips', dl: [0, -0.5, 1], nl: [-1, 0, 0.2] } };
  /* Sangle à la cheville sd reliée à la poulie P : l'anneau reste au même endroit du tibia, devant (a = 0) ou vers l'extérieur de la jambe (a = 90). */
  const sangle = (sd, P, a = 0) => fn((C) => {
    const J = C.J, A = J['ankle' + sd], u = norm(sub(J['knee' + sd], A)), c = add(A, mul(u, 0.06)), f = ortho(sub(J['toe' + sd], J['heel' + sd]), u), r = mul(cross(u, f), sd === 'L' ? 1 : -1);
    const e = add(c, add(mul(f, 0.055 * Math.cos(a * D2R)), mul(r, 0.055 * Math.sin(a * D2R))));
    return [cyl(add(c, mul(u, -0.028)), add(c, mul(u, 0.028)), 0.05, SOMBRE, { soft: true, worn: true, name: 'sangle' }), sph(e, 0.014, BAR, { soft: true, worn: true, name: 'sangle' }),
      cyl(e, P, 0.01, WLJ, { soft: true }), sph(P, 0.035, POULIE, { name: 'poulie' })]; });
  /* Même sangle, mais élastique accroché à un point fixe (pas de poulie). */
  const sangleE = (sd, P, a) => fn((C) => [...sangle(sd, P, a).f(C).slice(0, 3), sph(P, 0.03, WL_CH, { name: 'ancrage' })]);
  /* Assis au bord d'un bloc, une main à plat de chaque côté, pied gauche au sol (x = xL) ; la jambe droite est donnée par l'exercice (lot K5). */
  const SIEGE = () => fn(() => [box([0, 0.226, -0.08], [0.78, 0.452, 0.38], WL_CH, { name: 'siège' })]);
  const ASSIS = (xL, lR) => { const M = (s) => ({ at: [s * 0.30, 0.488, -0.10], hand: 'flat', hdir: [s * 0.25, 0, 1], p: [s * 0.4, 0, -1] });
    return { float: true, pelvis: [0, 0.60, 0], rot: [0, 0, 0], lL: flatF(xL, 0.53, { toe: [0.15, 0, 1], p: [xL, 0.3, 1] }), lR, aL: M(1), aR: M(-1) }; };
  /* Cuisse droite immobile qui tourne sur son axe, genou à 90° : pied écarté de t degrés vers l'extérieur (t < 0 : vers l'intérieur). */
  const ROTH = (t) => { const d = norm([-0.07, -0.05, 1]), v = ortho([0, -1, 0], d), e = add(mul(v, Math.cos(t * D2R)), mul(cross(d, v), -Math.sin(t * D2R))); return { d, e, p: mul(e, -1), foot: 5 }; };
  /* Face à la colonne (rail central de 6 cm en x = 0, face avant à z - 0,04) : une paume posée de chaque côté du rail, doigts à peine pliés (close 0.3 : plus fermés, ils entrent dedans). */
  const RAIL = (s, y, z) => grip([s * 0.034, y, z], [0, 0.12, 1], [-s, 0, 0], { close: 0.3, p: [s * 0.6, -1, -0.3] });

  /* Barre posée sur les trapèzes (mêmes mains que e0043). */
  const BDOS = (s) => gripB([s * 0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [s * 0.75, -1, -0.8] });
  /* Haltère pendu au bout du bras, le long du corps, paume vers la cuisse ; la longueur du bras fixe la vraie hauteur. */
  /* Rowing buste penché (e0027, e0293) : corps immobile, seules les mains passent de A (bras tendus) à B (au ventre). */
  const PENCHE = (A, B) => { const P = (M) => ({ pelvis: [0, 0.84, -0.20], rot: [55, 0, 0], neck: [-22, 0, 0], lL: flatF(0.13, 0.02, { p: [0.15, 0, 1] }), lR: flatF(-0.13, 0.02, { p: [-0.15, 0, 1] }), aL: M(1), aR: M(-1) }); return { a: P(A), b: P(B) }; };
  /* Debout, corps immobile : seules les mains passent de A (en bas) à B (en haut) ; h : épaules levées en B, en degrés de clavicule. */
  const DEBOUT = (A, B, h = 0) => { const P = (H, o) => Object.assign({ pelvis: [0, 0.92, 0], rot: [2, 0, 0], neck: [-2, 0, 0], lL: flatF(0.11, 0), lR: flatF(-0.11, 0), aL: H(1), aR: H(-1) }, o); return { a: P(A), b: P(B, { haus: h }) }; };
  /* Haussement d'épaules : bras tendus, la main monte d'autant que l'épaule (7,3 cm pour 22°). BCU : barre devant les cuisses, paumes vers soi. */
  const HAUSSE = (main, y) => DEBOUT((s) => main(s, y), (s) => main(s, y + 0.073), 22);
  const BCU = (x) => (s, y) => grip([s * x, y, 0.17], [0, -1, 0], [0, 0, -1], { tendu: 5, p: [s * 0.3, 0, -1] });
  const HPEND = (s, x, y, z) => grip([s * x, y, z], [s * 0.15, -1, 0], [-s, 0, 0], { tendu: 8, p: [s * 0.3, 0, -1] });
  /* Élévation frontale : le bras entier tourne de « deg » autour de l'axe des épaules, sans se déformer (avec interp 'fk', la main ne dévie pas).
     x : écart de la main ; n : paume bras pendant. */
  const FRONT = (deg, x, n, o) => (s) => { const R = (v) => rotX(v, -deg), G = [s * x, -0.68, 0];
    return grip(add([0, 1.369, -0.007], R(G)), R([s * (x - 0.205), -0.68, 0]), R([s * n[0], n[1], n[2]]), Object.assign({ p: R([s * 0.4, 0, -1]) }, o)); };
  /* Pied arrière de la fente : il tourne de f degrés sur l'avant-pied, qui reste au même endroit du sol (pied de départ en z = 0) ; 0,032 et non 0,016 : sinon les orteils passent sous le sol pendant la descente. */
  const APPUI = (s, x, f) => { const c = Math.cos(f * D2R), n = Math.sin(f * D2R), h = AH - 0.016;
    return { at: [s * x, 0.032 + 0.15 * n + h * c, 0.15 - 0.15 * c + h * n], foot: { toe: [0, -n, c], up: [0, c, n] }, toes: f, p: [0, 0, 1] }; };
  /* Fente avant de la jambe gauche : debout, pas en l'air, pied posé, descente ; main(s, y, z) : cible des mains sous les épaules. */
  const FENTE = (main) => {
    const P = (y, z, r, lL, lR, hy, hz) => ({ float: true, pelvis: [0, y, z], rot: [r, 0, 0], neck: [-4, 0, 0], lL, lR, aL: main(1, hy, hz), aR: main(-1, hy, hz) });
    const av = flatF(0.11, 0.92, { toe: [0, 0, 1], p: [0, 0, 1] }), pied = (s) => flatF(s * 0.11, 0, { toe: [0, 0, 1], p: [0, 0, 1] });
    return { a: P(0.925, 0, 4, pied(1), pied(-1), 0.69, 0.04), s: P(0.905, 0.12, 5, { at: [0.11, 0.22, 0.42], foot: 0, p: [0, 0, 1] }, pied(-1), 0.68, 0.16),
      c: P(0.76, 0.50, 6, av, APPUI(-1, 0.11, 30), 0.53, 0.57), b: P(0.57, 0.577, 8, av, APPUI(-1, 0.11, 72), 0.34, 0.66) };
  };
  const FENTE_SEQ = [['a', 0.4, 0.5], ['s', 0, 0.45], ['c', 0, 0.9], ['b', 0.2, 0.9], ['c', 0, 0.45], ['s', 0, 0.5]];
  /* Planche sur l'avant-pied (z -0,90, sous les pieds de e3021) : corps droit incliné de 90 - rot degrés, semelle à `pied` degrés du sol, cheville puis bassin calculés depuis l'appui. */
  const PLANCHE = (rot, pied, o) => { const f = pied * D2R, c = Math.cos(f), n = Math.sin(f), b = (90 - rot) * D2R, y = 0.035 + 0.15 * n + 0.0775 * c, z = -0.90 - 0.15 * c + 0.0775 * n;
    const L = (s) => ({ at: [s * 0.10, y, z], foot: { toe: [0, -n, c], up: [0, c, n] }, toes: pied - 3, interp: 'fk' });
    return Object.assign({ float: true, pelvis: [0, y + 0.8385 * Math.sin(b), z + 0.8385 * Math.cos(b)], rot: [rot, 0, 0], lL: L(1), lR: L(-1) }, o); };
  /* Roue abdominale (Forma, rayon 0,095) : poignées dans les deux mains, la roue tourne de la distance parcourue divisée par le rayon. */
  const ROUE = fn((C) => { const l = C.hand('L').grip, r = C.hand('R').grip, c = [0, (l[1] + r[1]) / 2, (l[2] + r[2]) / 2], q = (x) => [x, c[1], c[2]];
    return [hid(cyl(q(-0.155), q(0.155), 0.014, BAR, { held: true, name: 'poignée' })), hid(cyl(q(-0.019), q(0.019), 0.095, WL_DK, { name: 'roue' })),
      MESH('roue_abdos', c, { part: 'frame', held: true }), ROTM('roue_abdos', 'roue', c, [0, 0, 0], 'x', -c[2] / 0.095)]; });
  /* Goblet squat : un haltère dans l'axe du buste, tête du haut posée dans les deux paumes. */
  const GOBLET = () => fn((C) => {
    const k = 0.75, B = C.bone('Spine5'), u = B.dir([0, 1, 0]), f = B.dir([0, 0, 1]), c = add(mul(add(C.hand('L').grip, C.hand('R').grip), 0.5), mul(u, -0.073)), v = (y) => add(c, mul(u, y * k));
    return [hid(cyl(v(-0.088), v(0.088), 0.016, BAR, { held: true, name: 'haltère' })), hid(cyl(v(0.088), v(0.167), 0.097 * k, PLATE, { held: true, name: 'haltère' })), hid(cyl(v(-0.167), v(-0.088), 0.097 * k, PLATE, { held: true, name: 'haltère' })),
      MESH('haltere', c, { x: mul(u, -1), y: f, z: cross(mul(u, -1), f), s: k })];
  });
  /* Barre posée sur le pli des hanches, à e mètres de l'axe des hanches (tendues) : entre le ventre et les cuisses, sans les mains. */
  const BHANCHE = (e) => fn((C) => {
    const J = C.J, h = mul(add(J.hipL, J.hipR), 0.5), t = norm(sub(J.chest, h)), c = norm(sub(mul(add(J.kneeL, J.kneeR), 0.5), h));
    const n = norm(add(mul(cross([1, 0, 0], t), 1.25), cross(c, [1, 0, 0]))), m = add(h, mul(n, e + 0.03 * (1 + dot(t, c))));   // hanches pliées : le pli s'éloigne de l'axe ; entre les normales du ventre (un peu plus de poids : la barre n'y entre pas) et des cuisses
    return barbell().f({ hand: (s) => ({ grip: add(m, [s === 'L' ? 0.3 : -0.3, 0, 0]) }) });
  });
  /* Banc plat en travers : bord avant à zb, profondeur p, longueur l, dessus à la hauteur h. */
  const BANCX = (zb, p, l, h) => { const z = zb - p / 2; return [hid(box([0, h - 0.035, z], [l, 0.07, p], WL_DK, { name: 'banc' })),
    ...[1, -1].map((s) => hid(box([s * (l / 2 - 0.08), (h - 0.07) / 2, z], [0.05, h - 0.07, p * 0.8], WL_CH, { name: 'banc' }))),
    MESH('banc_plat', [0, 0, z], { x: [0, 0, -1], y: [0, 1, 0], z: [1, 0, 0], s: [(p + 0.02) / 0.415, (h - 0.008) / 0.438, l / 1.402] })]; };
  /* Un haltère vertical tenu à deux mains par la tête du haut. */
  const HVERT = () => fn((C) => {
    const k = 0.75, c = add(mul(add(C.hand('L').grip, C.hand('R').grip), 0.5), [0, 0.01 - 0.1275 * k, 0]), v = (y) => add(c, [0, y * k, 0]);   // k : échelle du modèle, têtes de 0,088 à 0,167
    return [hid(cyl(v(-0.088), v(0.088), 0.016, BAR, { held: true, name: 'haltère' })), hid(cyl(v(0.088), v(0.167), 0.097 * k, PLATE, { held: true, name: 'haltère' })), hid(cyl(v(-0.167), v(-0.088), 0.097 * k, PLATE, { held: true, name: 'haltère' })),
      MESH('haltere', c, { x: [0, -1, 0], y: [0, 0, 1], z: [-1, 0, 0], s: k })];
  });
  const HV = (s, y, z) => grip([s * 0.058, y, z], [-s * 0.15, -1, 0], [-s, 0, 0], { close: 0.55, tendu: 8, p: [s, 0, -0.6] });

  /* Couché sur le côté droit sur un banc plat (tête vers +z, ventre vers +x), bras droit posé sur le banc, avant-bras dans le vide.
     th : rotation de l'avant-bras, 0 = pouce vers le haut, 90 = paume vers le haut ; le coude E ne bouge pas. */
  const COTE = () => [dbIn('R'), fn(() => bench(-0.80, 0.58, 0.45, { x: 0.03, w: 0.34 }))];
  const COTEP = (th) => {
    const S = [-0.042, 0.637, 0.533], E = [0.134, 0.516, 0.321], d = norm([0.75, -0.10, 0.64]), t = ortho([0, 1, 0], d);
    const n = add(mul(cross(t, d), Math.cos(th * D2R)), mul(t, Math.sin(th * D2R)));
    return { float: true, pelvis: [-0.02, 0.655, 0], rot: [90, 0, 0, 90], lumbar: [0, 18, 0], chest: [0, 18, 0], neck: [0, 15, 0],
      lR: { d: [0.57, -0.045, -0.82], e: [-0.35, -0.02, -0.94], p: [1, 0, 0], foot: 20 }, lL: { d: [0.42, -0.12, -0.90], e: [-0.10, -0.06, -0.99], p: [1, 0, 0], foot: 20 },
      aR: grip(add(E, add(mul(d, 0.384), mul(n, 0.028))), d, n, { p: sub(E, S) }),
      aL: { at: [0.165, 0.48, 0.14], hand: 'flat', hdir: [0.05, 0, -1], p: [1, 0.5, -0.5] } };
  };

  /* Disque tenu contre la tête (lot K3). TDISC(N1, rot, av) : N1 = base du cou dans le monde, rot = bascule du buste, av = 1 disque sur le front, -1 derrière la tête.
     prop : disque attaché à l'os de la tête ; main(n, h, p) : main au bord du disque pour n degrés de cou et h degrés de tête (+ = menton vers la poitrine), p = pôle du coude.
     o : g = prise, d = doigts, n = paume, dans le repère du disque [côté, sommet du crâne, extérieur]. Pose milieu nécessaire : sans elle les mains quittent le disque de 17 mm en route. */
  const TDISC = (N1, rot, av, o) => {
    const t = (av > 0 ? 24 : 14) * D2R, c = av > 0 ? [0, 0.180, 0.100] : [0, 0.131, -0.105], N = [0, Math.sin(t), av * Math.cos(t)], U = [0, Math.cos(t), -av * Math.sin(t)], r = 0.11, ep = 0.031;   // repère de la tête : c = centre de la face posée, N = vers l'extérieur, U = vers le sommet du crâne
    return {
      prop: fn((C) => { const T = C.bone('Head'); return [MESH('disques', T.at(add(c, mul(N, ep / 2 - 0.001))), { x: T.dir(N), y: T.dir(U), z: T.dir(cross(N, U)), s: [0.4, r / 0.2, r / 0.2], held: true })]; }),
      main: (n, h, p) => { const H = add(add(add(N1, rotX([0, 0.03, 0.01], rot + n / 3)), rotX([0, 0.03, 0.01], rot + 2 * n / 3)), rotX([0, 0.03, 0.007], rot + n)), R = (v) => rotX(v, rot + n + h);
        return (s) => { const X = (v) => [s * v[0], v[1], v[2]], M = (x, u, k) => add([x, 0, 0], add(mul(U, u), mul(N, k)));   // côté, sommet du crâne, extérieur
          return grip(add(H, R(X(add(c, M(o.g[0], o.g[1], o.g[2]))))), R(X(M(...o.d))), R(X(M(...o.n))), { close: o.close, p: X(p) }); }; },
    };
  };

  /* Allongé sur le banc plat (corps de e0025) ; main(s) : pose du bras. S0 : milieu des épaules dans cette pose, SI : sur le banc incliné de e0047. */
  const COUCHE = (main) => ({ float: true, pelvis: [0, 0.605, 0.05], rot: [-90, 0, 0], neck: [8, 0, 0], lL: flatF(0.25, 0.50, { p: [0.5, 1, 0.2] }), lR: flatF(-0.25, 0.50, { p: [-0.5, 1, 0.2] }), aL: main(1), aR: main(-1) });
  const S0 = [0, 0.583, -0.398], SI = [0, 0.892, -0.307];
  /* Écarté : le bras entier tourne autour de l'épaule, sans se déformer (avec interp 'fk'). deg : 0 = bras à la verticale, 90 = à l'horizontale sur le côté. */
  const OUV = (S, deg) => (s) => { const c = Math.cos(deg * D2R), n = Math.sin(deg * D2R), R = (v) => [s * (v[0] * c + v[1] * n), v[1] * c - v[0] * n, v[2]];
    return grip(add([s * 0.205, S[1], S[2]], R([0, 0.68, 0.05])), R([0, 1, 0]), R([-1, 0, 0]), { p: R([1, 0, 0.2]) }); };
  /* Assis au bord du banc, avant-bras posés sur les cuisses (corps de e0247, cuisses ouvertes sous les avant-bras) : seule la main tourne autour du poignet.
     deg : + = paume ou dos de main vers le haut, par rapport à l'avant-bras ; n : sens de la paume (1 = vers le haut, -1 = vers le bas). */
  const POIGN = (deg, n) => { const F = [0, -0.388, 0.922], M = (s) => ({ at: [s * 0.20, 0.597, 0.505], hand: { d: rotX(F, -deg), n: rotX([0, n * 0.922, n * 0.388], -deg) }, close: 1, p: [s * -0.25, -0.75, -1] });
    return { float: true, pelvis: [0, 0.606, -0.04], rot: [29, 0, 0], neck: [-9, 0, 0], lL: flatF(0.24, 0.42, { p: [0.19, 0, 1] }), lR: flatF(-0.24, 0.42, { p: [-0.19, 0, 1] }), aL: M(1), aR: M(-1) }; };
  /* Pec deck (lot M2) : le bras entier tourne de « deg » autour de l'axe vertical de l'épaule S (0 = devant, 90 = sur le côté), coude fléchi de 14° et fixe (avec interp 'fk').
     y, r : hauteur du poignet et distance à l'axe ; bas : true = paume vers le sol (poignée horizontale), sinon paume vers l'intérieur (poignée verticale). */
  const PECD = (S, y, deg, r, bas) => (s) => { const u = (a) => [s * Math.sin(a * D2R), 0, Math.cos(a * D2R)];
    return { at: add([s * S[0], y, S[1]], mul(u(deg), r)), hand: { d: u(deg - 7), n: bas ? [0, -1, 0] : u(deg - 97) }, close: 1, p: add(u(deg + 90), [0, -0.3, 0]) }; };
  /* Machine pec_deck : chaque bras tourne autour de l'axe vertical de l'épaule (x ±0,2052, z 0) et suit la main du même côté. face : 1 = dos au dossier ;
     -1 = face à la machine (tout le matériel est tourné d'un demi-tour) ; dec : angle entre la poignée tenue et le bras ; sel, dos : réglages de la sellette (hauteur) et du dossier (recul). */
  const PECM = (face, dec, sel, dos) => {
    const X = 0.2052, T = (v) => v && [face * v[0], v[1], face * v[2]], tourne = (q) => face > 0 ? q : Object.assign({}, q, q.k === 'cyl' ? { a: T(q.a), b: T(q.b) } : { c: T(q.c), x: T(q.x || [1, 0, 0]), y: T(q.y || [0, 1, 0]), z: T(q.z || [0, 0, 1]) });
    const ang = (C, s) => { const g = T(C.hand(s * face > 0 ? 'L' : 'R').grip); return s * Math.atan2(s * g[0] - X, g[2]) - s * dec * D2R; };   // s : côté de la machine
    const pile = PILE('pec_deck', [0, 0, 0], (C) => [-0.19 * (ang(C, 1) - ang(C, -1)) / 2], [[0.12, 0.522, 1.685, -0.97], [-0.12, 0.522, 1.685, -0.97]]), f = pile.f;
    pile.f = (C) => f(C).map(tourne);
    return [pile, fn(() => [MESH('pec_deck', [0, 0, 0], { part: 'frame' }), MESH('pec_deck', [0, sel, 0], { part: 'sellette' }), MESH('pec_deck', [0, 0, dos], { part: 'dossier' })].map(tourne)),
      fn((C) => [1, -1].map((s) => tourne(ROTM('pec_deck', s > 0 ? 'bras_g' : 'bras_d', [0, 0, 0], [s * X, 0, 0], 'y', ang(C, s), { held: true }))))];
  };
  /* Pull-over : le bras entier tourne de « deg » autour de l'axe des épaules, de la verticale vers l'arrière de la tête (avec interp 'fk', l'écart des mains ne change pas).
     G : prise bras à la verticale, depuis le milieu des épaules ; d, n, p : doigts, paume et coude dans cette position. */
  const PULL = (deg, G, d, n, p, o) => (s) => { const R = (v) => rotX([s * v[0], v[1], v[2]], -deg); return grip(add(S0, R(G)), R(d), R(n), Object.assign({ p: R(p) }, o)); };

  /* Couché ventre sur le banc incliné, corps de e0326 (lot K1) : BUSTE(deg, k) = direction dans le plan du buste, à deg degrés de la tête vers la gauche (k : signe) ;
     COUCHEV(d, n, p) = bras gauche dirigé selon d, paume n, pôle du coude p, et bras droit en miroir. */
  const VENTRE = () => [...dbs(), fn(() => [hid(box([0, 0.18, 0.05], [0.12, 0.36, 0.60], FRAME)), ...ADJ(40, { yaw: 180, c: [0, 0, -0.16], sy: 1.04, noSeat: true })])];
  const BUSTE = (deg, k = 1) => [k * Math.sin(deg * D2R), k * 0.680 * Math.cos(deg * D2R), k * 0.733 * Math.cos(deg * D2R)];
  const COUCHEV = (d, n, p) => { d = norm(d); n = ortho(n, d);
    const M = (s, v) => [s * v[0], v[1], v[2]], G = add([0.205, 0.970, 0.109], add(mul(d, 0.68), mul(n, 0.028)));
    const L = (s) => ({ at: [s * 0.13, 0.15, -0.95], p: [0, -1, 0.3], foot: { toe: [0, -0.35, 0.94], up: [0, 0.94, 0.35] } });
    const A = (s) => grip(M(s, G), M(s, d), M(s, n), { p: M(s, p) });
    return { float: true, pelvis: [0, 0.665, -0.22], rot: [50, 0, 0], neck: [-24, 0, 0], lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) }; };
  WL3D.define([
    /* ======================= JAMBES ======================= */
    { id: 'e0043', lib: true, name: 'Squat complet à la barre', en: 'Barbell full squat', mus: mus(m2('vasteLat', 1), m2('vasteMed', 1), m2('droitFem', 2), m2('glute', 1), m2('grandAdd', 2), m2('longAdd', 2), m2('gracile', 2), m2('low', 2), m2('abs', 2), m2('ham', 2)), cam: { yaw: 35, pitch: 8 },
      props: [barbell()],
      poses: {
        a: { pelvis: [0, 0.915, 0], rot: [6, 0, 0], neck: [-4, 0, 0], lL: flatF(0.17, 0.02, { toe: [0.25, 0, 1] }), lR: flatF(-0.17, 0.02, { toe: [-0.25, 0, 1] }),
          aL: gripB([0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [0.75, -1, -0.8] }), aR: gripB([-0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [-0.75, -1, -0.8] }) },
        b: { pelvis: [0, 0.45, -0.21], rot: [38, 0, 0], neck: [-22, 0, 0], lL: flatF(0.17, 0.02, { toe: [0.25, 0, 1], p: [0.45, 0, 1] }), lR: flatF(-0.17, 0.02, { toe: [-0.25, 0, 1], p: [-0.45, 0, 1] }),
          aL: gripB([0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [0.75, -1, -0.8] }), aR: gripB([-0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [-0.75, -1, -0.8] }) },
      },
      seq: [['a', 0.5, 1.3], ['b', 0.3, 1.3]] },

    { id: 'e0032', lib: true, name: 'Soulevé de terre à la barre', en: 'Barbell deadlift', mus: mus(m2('low', 1), m2('glute', 1), m2('vasteLat', 1), m2('vasteMed', 1), m2('droitFem', 2), m2('bicFem', 2), m2('semi', 2), m2('grandAdd', 2), m2('trapSup', 2), m2('flex', 2)), cam: { yaw: 95, pitch: 8 },
      /* NSCA : dos neutre, hanches entre genoux et épaules au départ, épaules au-dessus de la barre, barre qui monte à la verticale du milieu du pied. */
      props: [barbell()],
      poses: {
        a: { pelvis: [0, 0.92, 0], rot: [4, 0, 0], lL: flatF(0.12, 0.02), lR: flatF(-0.12, 0.02),
          aL: grip([0.26, 0.70, 0.18], [0, -1, 0], [0, 0, -1], { p: [0.3, 0, -1] }), aR: grip([-0.26, 0.70, 0.18], [0, -1, 0], [0, 0, -1], { p: [-0.3, 0, -1] }) },
        m: { pelvis: [0, 0.80, -0.20], rot: [50, 0, 0], neck: [-25, 0, 0], lL: flatF(0.12, 0.02, { p: [0, 0, 1] }), lR: flatF(-0.12, 0.02, { p: [0, 0, 1] }),
          aL: grip([0.26, 0.48, 0.20], [0, -1, 0], [0, 0, -1], { p: [0.3, 0, -1] }), aR: grip([-0.26, 0.48, 0.20], [0, -1, 0], [0, 0, -1], { p: [-0.3, 0, -1] }) },
        b: { pelvis: [0, 0.66, -0.27], rot: [60, 0, 0], neck: [-28, 0, 0], lL: flatF(0.12, 0.02, { p: [0, 0, 1] }), lR: flatF(-0.12, 0.02, { p: [0, 0, 1] }),
          aL: grip([0.26, 0.20, 0.12], [0, -1, 0], [0, 0, -1], { p: [0.3, 0, -1] }), aR: grip([-0.26, 0.20, 0.12], [0, -1, 0], [0, 0, -1], { p: [-0.3, 0, -1] }) },
      },
      seq: [['a', 0.5, 0.8], ['m', 0, 0.7], ['b', 0.5, 0.7], ['m', 0, 0.8]] },

    /* Soulevés roumains : jambes en 'fk', sinon le genou plie de 10° de plus entre les deux poses (le bassin va en ligne droite) ; le pied reste à plat et bouge de 9 mm. */
    { id: 'e0085', lib: true, name: 'Soulevé de terre roumain à la barre', en: 'Barbell romanian deadlift', mus: mus(m2('ham', 1), m2('glute', 1), m2('low', 2)), cam: { yaw: 95, pitch: 8 },
      props: [barbell()],
      poses: {
        a: { pelvis: [0, 0.934, -0.005], rot: [4, 0, 0], lL: flatF(0.12, 0.02, { p: [0, 0, 1], interp: 'fk' }), lR: flatF(-0.12, 0.02, { p: [0, 0, 1], interp: 'fk' }),
          aL: grip([0.24, 0.71, 0.15], [0, -1, 0], [0, 0, -1], { p: [0.3, 0, -1] }), aR: grip([-0.24, 0.71, 0.15], [0, -1, 0], [0, 0, -1], { p: [-0.3, 0, -1] }) },
        b: { pelvis: [0, 0.914, -0.165], rot: [72, 0, 0], neck: [-28, 0, 0], lL: flatF(0.12, 0.02, { p: [0, 0, 1], interp: 'fk' }), lR: flatF(-0.12, 0.02, { p: [0, 0, 1], interp: 'fk' }),
          aL: grip([0.24, 0.38, 0.04], [0, -1, 0], [0, 0, -1], { p: [0.3, 0, -1] }), aR: grip([-0.24, 0.38, 0.04], [0, -1, 0], [0, 0, -1], { p: [-0.3, 0, -1] }) },
      },
      seq: [['a', 0.5, 1.5], ['b', 0.3, 1.4]] },

    { id: 'e1459', lib: true, name: 'Soulevé de terre roumain aux haltères', en: 'Dumbbell romanian deadlift', mus: mus(m2('ham', 1), m2('glute', 1), m2('low', 2)), cam: { yaw: 95, pitch: 8 },
      props: dbs(),
      poses: {
        a: { pelvis: [0, 0.934, -0.005], rot: [4, 0, 0], lL: flatF(0.12, 0.02, { p: [0, 0, 1], interp: 'fk' }), lR: flatF(-0.12, 0.02, { p: [0, 0, 1], interp: 'fk' }),
          aL: grip([0.17, 0.71, 0.21], [0, -1, 0], [0, 0, -1], { p: [0.3, 0, -1] }), aR: grip([-0.17, 0.71, 0.21], [0, -1, 0], [0, 0, -1], { p: [-0.3, 0, -1] }) },
        b: { pelvis: [0, 0.914, -0.165], rot: [70, 0, 0], neck: [-28, 0, 0], lL: flatF(0.12, 0.02, { p: [0, 0, 1], interp: 'fk' }), lR: flatF(-0.12, 0.02, { p: [0, 0, 1], interp: 'fk' }),
          aL: grip([0.17, 0.38, 0.11], [0, -1, 0], [0, 0, -1], { p: [0.3, 0, -1] }), aR: grip([-0.17, 0.38, 0.11], [0, -1, 0], [0, 0, -1], { p: [-0.3, 0, -1] }) },
      },
      seq: [['a', 0.5, 1.5], ['b', 0.3, 1.4]] },

    /* ======================= DOS ======================= */
    { id: 'e0652', lib: true, name: 'Traction', en: 'Pull-up', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('trapMoy', 2), m2('trapInf', 2), m2('rhomb', 2), m2('biceps', 2), m2('brach', 2), m2('pecStern', 2)), cam: { yaw: 200, pitch: 6 },
      props: [fn(() => [hid(cyl([-0.75, 2.25, 0], [0.75, 2.25, 0], 0.016, BAR, { held: true, name: 'barre' })), MESH('station', [0, 0, 0.45], { s: [0.89, 1.023, 1], held: true })])],
      poses: {
        a: { float: true, pelvis: [0, 1.155, -0.02], rot: [-4, 0, 0], neck: [-6, 0, 0],
          lL: { db: [0.06, -1, 0.18], eb: [0.02, -0.6, -0.8], foot: 30 }, lR: { db: [-0.06, -1, 0.18], eb: [-0.02, -0.6, -0.8], foot: 30 },
          aL: grip([0.40, 2.25, 0], [0, 1, 0], [0, 0, 1], { p: [1, 0, -0.3] }), aR: grip([-0.40, 2.25, 0], [0, 1, 0], [0, 0, 1], { p: [-1, 0, -0.3] }) },
        b: { float: true, pelvis: [0, 1.60, -0.06], rot: [-8, 0, 0], neck: [-14, 0, 0],
          lL: { db: [0.06, -1, 0.25], eb: [0.02, -0.55, -0.83], foot: 30 }, lR: { db: [-0.06, -1, 0.25], eb: [-0.02, -0.55, -0.83], foot: 30 },
          aL: grip([0.40, 2.25, 0], [0, 1, 0], [0, 0, 1], { p: [1, -0.6, -0.5] }), aR: grip([-0.40, 2.25, 0], [0, 1, 0], [0, 0, 1], { p: [-1, -0.6, -0.5] }) },
      },
      seq: [['a', 0.5, 1.2], ['b', 0.4, 1.3]] },
    { id: 'e1326', lib: true, name: 'Traction supination (chin-up)', en: 'Chin-up', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('biceps', 2), m2('brach', 2), m2('rhomb', 2), m2('trapMoy', 2), m2('trapInf', 2), m2('pecStern', 2)), cam: { yaw: 200, pitch: 6 },
      props: [fn(() => [hid(cyl([-0.75, 2.25, 0], [0.75, 2.25, 0], 0.016, BAR, { held: true, name: 'barre' })), MESH('station', [0, 0, 0.45], { s: [0.89, 1.023, 1], held: true })])],
      poses: {
        a: { float: true, pelvis: [0, 1.13, -0.02], rot: [-4, 0, 0], neck: [-6, 0, 0],
          lL: { db: [0.06, -1, 0.18], eb: [0.02, -0.6, -0.8], foot: 30 }, lR: { db: [-0.06, -1, 0.18], eb: [-0.02, -0.6, -0.8], foot: 30 },
          aL: grip([0.21, 2.25, 0], [0, 1, 0], [0, 0, -1], { p: [1, 0, 0.3] }), aR: grip([-0.21, 2.25, 0], [0, 1, 0], [0, 0, -1], { p: [-1, 0, 0.3] }) },
        b: { float: true, pelvis: [0, 1.60, -0.10], rot: [-10, 0, 0], neck: [-8, 0, 0],
          lL: { db: [0.06, -1, 0.18], eb: [0.02, -0.6, -0.8], foot: 30 }, lR: { db: [-0.06, -1, 0.18], eb: [-0.02, -0.6, -0.8], foot: 30 },
          aL: grip([0.21, 2.25, 0], [0, 1, 0], [0, 0, -1], { p: [0.6, -1, 0.5] }), aR: grip([-0.21, 2.25, 0], [0, 1, 0], [0, 0, -1], { p: [-0.6, -1, 0.5] }) },
      },
      seq: [['a', 0.5, 1.2], ['b', 0.4, 1.3]] },

    { id: 'e0068', lib: true, name: 'Squat sur une jambe à la barre', en: 'Barbell one leg squat', side: true, mus: { vasteLatR: 1, vasteMedR: 1, droitFemR: 2, gluteR: 1 }, cam: { yaw: -70, pitch: 8 },
      props: [barbell(), fn(() => bench(-1.05, -0.47, 0.44))],
      poses: {
        a: { pelvis: [0, 0.86, 0.10], rot: [4, 0, 0], neck: [-4, 0, 0], lR: flatF(-0.12, 0.30, { p: [0, 0, 1] }),
          lL: { at: [0.12, 0.515, -0.485], p: [0, -0.4, 1], foot: { toe: [0, -0.30, -0.95], up: [0, -0.95, 0.30] } },
          aL: gripB([0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [0.75, -1, -0.8] }), aR: gripB([-0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [-0.75, -1, -0.8] }) },
        b: { pelvis: [0, 0.50, 0.02], rot: [14, 0, 0], neck: [-10, 0, 0], lR: flatF(-0.12, 0.30, { p: [0, 0, 1] }),
          lL: { at: [0.12, 0.515, -0.485], p: [0, -1, 0.15], foot: { toe: [0, -0.30, -0.95], up: [0, -0.95, 0.30] } },
          aL: gripB([0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [0.75, -1, -0.8] }), aR: gripB([-0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [-0.75, -1, -0.8] }) },
      },
      seq: [['a', 0.5, 1.3], ['b', 0.3, 1.3]] },

    { id: 'e0743', lib: true, name: 'Hack squat à la machine', en: 'Sled hack squat', mus: mus(m2('vasteLat', 1), m2('vasteMed', 1), m2('droitFem', 2), m2('glute', 2)), cam: { yaw: 70, pitch: 10 },
      props: [fn(() => [MESH('hack', [0, 0, 0], { part: 'frame' })]),
        /* Modèle « Movement Hack Machine » : le chariot (dossier, épaulières, poignées) glisse sur les rails à 45° et suit le bassin. */
        fn((C) => { const t = (C.J.pelvis[1] - C.J.pelvis[2]) * Math.SQRT1_2 - HACK0; return [MESH('hack', [0, t * Math.SQRT1_2, -t * Math.SQRT1_2], { part: 'chariot', held: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.951, -0.011], rot: [-45, 0, 0], neck: [10, 0, 0], lL: { at: [0.16, 0.429, 0.675], p: [0.25, 0.7, 0.7], foot: { toe: [0.25, 0.69, 0.69], up: [0, 0.707, -0.707] } }, lR: { at: [-0.16, 0.429, 0.675], p: [-0.25, 0.7, 0.7], foot: { toe: [-0.25, 0.69, 0.69], up: [0, 0.707, -0.707] } }, aL: grip([0.28, 1.503, -0.343], [0, 0.707, -0.707], [-1, 0, 0], { p: [1, -0.5, 0.3] }), aR: grip([-0.28, 1.503, -0.343], [0, 0.707, -0.707], [1, 0, 0], { p: [-1, -0.5, 0.3] }) },
        b: { float: true, pelvis: [0, 0.633, 0.308], rot: [-45, 0, 0], neck: [10, 0, 0], lL: { at: [0.16, 0.429, 0.675], p: [0.4, 0.7, 0.7], foot: { toe: [0.25, 0.69, 0.69], up: [0, 0.707, -0.707] } }, lR: { at: [-0.16, 0.429, 0.675], p: [-0.4, 0.7, 0.7], foot: { toe: [-0.25, 0.69, 0.69], up: [0, 0.707, -0.707] } }, aL: grip([0.28, 1.184, -0.025], [0, 0.707, -0.707], [-1, 0, 0], { p: [1, -0.5, 0.3] }), aR: grip([-0.28, 1.184, -0.025], [0, 0.707, -0.707], [1, 0, 0], { p: [-1, -0.5, 0.3] }) },
      },
      seq: [['a', 0.5, 1.4], ['b', 0.3, 1.3]] },

    { id: 'e0585', lib: true, name: 'Leg extension à la machine', en: 'Lever leg extension', mus: mus(m2('quad', 1)), cam: { yaw: 50, pitch: 10 },
      props: [PILE('legext', [-0.225, 0, -0.03], came({ levier: 0.16 }), [[-0.4115, 0.547, 1.62, -0.22]]), fn(() => [MESH('legext', [-0.225, 0, -0.03], { part: 'frame', held: true }), MESH('legext', [-0.225, 0.10, -0.03], { part: 'cuisses' })]),
        /* Machine assise (« Seated Leg Curl Trainer », Gerhald, CC BY 4.0) utilisée en leg extension : le levier et son rouleau tournent
           autour de l'axe des genoux (y 0,598, z 0,45 dans le modèle) et restent devant les tibias. */
        fn((C) => { const A = C.mul(C.add(C.bone('LowerLeg_L').at([0, -0.33, 0.085]), C.bone('LowerLeg_R').at([0, -0.33, 0.085])), 0.5);
          const a = Math.atan2(A[1] - 0.598, A[2] - 0.42) - Math.atan2(-0.118, 0.17);
          return [ROTM('legext', 'levier', [-0.225, 0, -0.03], [0, 0.598, 0.45], 'x', a, { nocheck: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.69, -0.08], rot: [-10, 0, 0], neck: [6, 0, 0], lL: { d: [0.03, -0.04, 1], e: [0, -1, 0.12], foot: 0 }, lR: { d: [-0.03, -0.04, 1], e: [0, -1, 0.12], foot: 0 },
          aL: grip([0.30, 0.595, -0.17], [-0.2, -0.98, 0], [-0.98, 0.2, 0], { p: [1, 0.2, -0.6] }), aR: grip([-0.30, 0.595, -0.17], [0.2, -0.98, 0], [0.98, 0.2, 0], { p: [-1, 0.2, -0.6] }) },
        b: { float: true, pelvis: [0, 0.69, -0.08], rot: [-10, 0, 0], neck: [6, 0, 0], lL: { d: [0.03, -0.04, 1], e: [0, 0.10, 1], foot: -5 }, lR: { d: [-0.03, -0.04, 1], e: [0, 0.10, 1], foot: -5 },
          aL: grip([0.30, 0.595, -0.17], [-0.2, -0.98, 0], [-0.98, 0.2, 0], { p: [1, 0.2, -0.6] }), aR: grip([-0.30, 0.595, -0.17], [0.2, -0.98, 0], [0.98, 0.2, 0], { p: [-1, 0.2, -0.6] }) },
      },
      seq: [['a', 0.4, 1.1], ['b', 0.4, 1.2]] },

    { id: 'e0598', lib: true, name: 'Adduction de hanche assis à la machine', en: 'Lever seated hip adduction', mus: mus(m2('add', 1)), cam: { yaw: 55, pitch: 22 },
      props: [PILE('adduct', [0, 0, 0], came({ padL: -0.16, padR: 0.16 }), [[0, 0.547, 1.68, 0.657]]), fn(() => [MESH('adduct', [0, 0, 0], { part: 'frame', held: true })]),
        /* Modèle « Movement EDGE Abdutor/Adutor » : chaque bras (coussin + repose-pieds) tourne autour d'un axe vertical sous la hanche. */
        fn((C) => { const out = []; for (const [sd, s] of [['L', 1], ['R', -1]]) { const K = C.J['ankle' + sd]; const P = [s * 0.126, 0, -0.397];   // les pieds sont posés sur les barres du bras
          const a = Math.atan2(K[0] - P[0], K[2] - P[2]) - Math.atan2(s * 0.014, 0.517); out.push(ROTM('adduct', 'pad' + sd, [0, 0, 0], P, 'y', a)); } return out; })],
      poses: {
        a: { float: true, pelvis: [0, 0.66, -0.40], rot: [-22, 0, 0], neck: [14, 0, 0], lL: { at: [0.412, 0.310, 0.034], p: [0.795, 0.500, 0.329], foot: { toe: [0.519, -0.200, 0.831], up: [0, 1, 0.2] } }, lR: { at: [-0.412, 0.310, 0.034], p: [-0.795, 0.500, 0.329], foot: { toe: [-0.519, -0.200, 0.831], up: [0, 1, 0.2] } },
          aL: grip([0.255, 0.45, -0.46], [0.1, -0.91, 0.39], [-0.99, -0.09, 0.04], { p: [1, 0.2, -0.6] }), aR: grip([-0.255, 0.45, -0.46], [-0.1, -0.91, 0.39], [0.99, -0.09, 0.04], { p: [-1, 0.2, -0.6] }) },
        b: { float: true, pelvis: [0, 0.66, -0.40], rot: [-22, 0, 0], neck: [14, 0, 0], lL: { at: [0.158, 0.310, 0.119], p: [0.524, 0.500, 0.682], foot: { toe: [0.034, -0.200, 0.979], up: [0, 1, 0.2] } }, lR: { at: [-0.158, 0.310, 0.119], p: [-0.524, 0.500, 0.682], foot: { toe: [-0.034, -0.200, 0.979], up: [0, 1, 0.2] } },
          aL: grip([0.255, 0.45, -0.46], [0.1, -0.91, 0.39], [-0.99, -0.09, 0.04], { p: [1, 0.2, -0.6] }), aR: grip([-0.255, 0.45, -0.46], [-0.1, -0.91, 0.39], [0.99, -0.09, 0.04], { p: [-1, 0.2, -0.6] }) },
      },
      seq: [['a', 0.4, 1.2], ['b', 0.4, 1.2]] },
    { id: 'e0586', lib: true, name: 'Leg curl allongé à la machine', en: 'Lever lying leg curl', mus: mus(m2('semi', 1), m2('bicFem', 2), m2('gastroMed', 2), m2('gastroLat', 2)), cam: { yaw: 75, pitch: 14 },
      props: [PILE('legcurl', [-0.175, 0, -0.12], came({ levier: -0.16 }), [[-0.4205, 0.547, 1.61, 0.2415]]), fn(() => [MESH('legcurl', [-0.175, 0, -0.12], { part: 'frame', held: true })]),
        /* Modèle « Le Forzz LFI-013A Mesa Flexora » : le levier et son boudin tournent autour du moyeu (y 0,588, z -0,41 dans le modèle). */
        fn((C) => { const A = C.mul(C.add(C.bone('LowerLeg_L').at([0, -0.355, -0.095]), C.bone('LowerLeg_R').at([0, -0.355, -0.095])), 0.5); const a = Math.atan2(A[1] - 0.588, A[2] + 0.53) - Math.atan2(-0.168, -0.36);
          return [ROTM('legcurl', 'levier', [-0.175, 0, -0.12], [0, 0.588, -0.41], 'x', a, { nocheck: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.81, -0.06], rot: [86, 0, 0], neck: [-18, 0, 0], lL: { d: [0.05, -0.12, -1], e: [0, -0.05, -1], foot: 10 }, lR: { d: [-0.05, -0.12, -1], e: [0, -0.05, -1], foot: 10 },
          aL: grip([0.24, 0.38, 0.50], [0, -1, 0.25], [-1, 0, 0], { p: [1, 0.3, -0.2] }), aR: grip([-0.24, 0.38, 0.50], [0, -1, 0.25], [1, 0, 0], { p: [-1, 0.3, -0.2] }) },
        b: { float: true, pelvis: [0, 0.81, -0.06], rot: [86, 0, 0], neck: [-18, 0, 0], lL: { d: [0.05, -0.12, -1], e: [0, 0.95, 0.30], foot: 10 }, lR: { d: [-0.05, -0.12, -1], e: [0, 0.95, 0.30], foot: 10 },
          aL: grip([0.24, 0.38, 0.50], [0, -1, 0.25], [-1, 0, 0], { p: [1, 0.3, -0.2] }), aR: grip([-0.24, 0.38, 0.50], [0, -1, 0.25], [1, 0, 0], { p: [-1, 0.3, -0.2] }) },
      },
      seq: [['a', 0.4, 1.1], ['b', 0.4, 1.3]] },

    { id: 'e3195', lib: true, name: 'Leg curl allongé deux jambes, une jambe à la machine', en: 'Lever lying two-one leg curl', mus: mus(m2('semi', 1), m2('bicFem', 2), m2('gastroMed', 2), m2('gastroLat', 2)), cam: { yaw: 75, pitch: 14 },
      props: [PILE('legcurl', [-0.175, 0, -0.12], came({ levier: -0.16 }), [[-0.4205, 0.547, 1.61, 0.2415]]), fn(() => [MESH('legcurl', [-0.175, 0, -0.12], { part: 'frame', held: true })]),
        /* Modèle « Le Forzz LFI-013A Mesa Flexora » : le levier et son boudin tournent autour du moyeu (y 0,588, z -0,41 dans le modèle). */
        fn((C) => { const A = C.bone('LowerLeg_L').at([0, -0.355, -0.095]); const a = Math.atan2(A[1] - 0.588, A[2] + 0.53) - Math.atan2(-0.168, -0.36);
          return [ROTM('legcurl', 'levier', [-0.175, 0, -0.12], [0, 0.588, -0.41], 'x', a, { nocheck: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.81, -0.06], rot: [86, 0, 0], neck: [-18, 0, 0], lL: { d: [0.05, -0.12, -1], e: [0, -0.05, -1], foot: 10 }, lR: { d: [-0.05, -0.12, -1], e: [0, -0.05, -1], foot: 10 },
          aL: grip([0.24, 0.38, 0.50], [0, -1, 0.25], [-1, 0, 0], { p: [1, 0.3, -0.2] }), aR: grip([-0.24, 0.38, 0.50], [0, -1, 0.25], [1, 0, 0], { p: [-1, 0.3, -0.2] }) },
        b: { float: true, pelvis: [0, 0.81, -0.06], rot: [86, 0, 0], neck: [-18, 0, 0], lL: { d: [0.05, -0.12, -1], e: [0, 0.95, 0.30], foot: 10 }, lR: { d: [-0.05, -0.12, -1], e: [0, 0.95, 0.30], foot: 10 },
          aL: grip([0.24, 0.38, 0.50], [0, -1, 0.25], [-1, 0, 0], { p: [1, 0.3, -0.2] }), aR: grip([-0.24, 0.38, 0.50], [0, -1, 0.25], [1, 0, 0], { p: [-1, 0.3, -0.2] }) },
        c: { float: true, pelvis: [0, 0.81, -0.06], rot: [86, 0, 0], neck: [-18, 0, 0], lL: { d: [0.05, -0.12, -1], e: [0, 0.95, 0.30], foot: 10 }, lR: { d: [-0.05, -0.12, -1], e: [0, -0.05, -1], foot: 10 },
          aL: grip([0.24, 0.38, 0.50], [0, -1, 0.25], [-1, 0, 0], { p: [1, 0.3, -0.2] }), aR: grip([-0.24, 0.38, 0.50], [0, -1, 0.25], [1, 0, 0], { p: [-1, 0.3, -0.2] }) },
      },
      seq: [['a', 0.3, 1.0], ['b', 0.3, 0.6], ['c', 0.2, 1.8]] },

    { id: 'e1463', lib: true, name: 'Presse à cuisses 45°', en: 'Sled 45° leg press', mus: mus(m2('vasteLat', 1), m2('vasteMed', 1), m2('droitFem', 2), m2('glute', 2)), cam: { yaw: 95, pitch: 8 },
      props: [fn(() => [MESH('legpress', [0, 0, 0], { part: 'frame', fit: [[0, 0.05, -0.95], [0, 1.45, 0.80], [0, 0.05, 0.80]] })]),
        /* Modèle « Leg Press Machine » (silentsheri, CC BY 4.0) : le chariot (plateau + disques) glisse sur les rails à 45° et suit les pieds. */
        fn((C) => { const t = ((C.J.ankleL[1] + C.J.ankleR[1]) + (C.J.ankleL[2] + C.J.ankleR[2])) * 0.5 * Math.SQRT1_2 + 0.095 - 0.785; return [MESH('legpress', [0, t * Math.SQRT1_2, t * Math.SQRT1_2], { part: 'chariot', held: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.362, -0.212], rot: [-45, 0, 0], neck: [47, 0, 0], lL: { at: [0.15, 0.863, 0.354], p: [0.3, 0.7, -0.4], foot: { toe: [0.15, 0.7, -0.7], up: [0, -0.71, -0.71] } }, lR: { at: [-0.15, 0.863, 0.354], p: [-0.3, 0.7, -0.4], foot: { toe: [-0.15, 0.7, -0.7], up: [0, -0.71, -0.71] } }, aL: grip([0.484, 0.41, 0.01], [0.54, -0.45, 0.71], [-0.63, -0.77, -0.01], { p: [1, 0.35, -0.6] }), aR: grip([-0.484, 0.41, 0.01], [-0.54, -0.45, 0.71], [0.63, -0.77, -0.01], { p: [-1, 0.35, -0.6] }) },
        b: { float: true, pelvis: [0, 0.362, -0.212], rot: [-45, 0, 0], neck: [47, 0, 0], lL: { at: [0.16, 0.764, 0.17], p: [0.3, 0.7, -0.25], foot: { toe: [0.15, 0.7, -0.7], up: [0, -0.71, -0.71] } }, lR: { at: [-0.16, 0.764, 0.17], p: [-0.3, 0.7, -0.25], foot: { toe: [-0.15, 0.7, -0.7], up: [0, -0.71, -0.71] } }, aL: grip([0.484, 0.41, 0.01], [0.54, -0.45, 0.71], [-0.63, -0.77, -0.01], { p: [1, 0.35, -0.6] }), aR: grip([-0.484, 0.41, 0.01], [-0.54, -0.45, 0.71], [0.63, -0.77, -0.01], { p: [-1, 0.35, -0.6] }) },
      },
      seq: [['a', 0.4, 1.3], ['b', 0.3, 1.3]] },

    { id: 'e0058', lib: true, name: 'Relevé de bassin allongé à la barre', en: 'Barbell lying lifting (on hip)', mus: mus(m2('glute', 1), m2('ham', 1)), cam: { yaw: 60, pitch: 18 },
      props: [barbell(), fn(() => [box([0, 0.303, -0.52], [1.10, 0.07, 0.30], WL_DK, { name: 'banc' }), box([0.45, 0.134, -0.52], [0.05, 0.268, 0.24], WL_CH, { name: 'banc' }), box([-0.45, 0.134, -0.52], [0.05, 0.268, 0.24], WL_CH, { name: 'banc' })])],
      poses: {
        a: { pelvis: [0, 0.342, -0.02], rot: [-66, 0, 0], neck: [26, 0, 0], lL: flatF(0.16, 0.44, { p: [0.25, 1, 0.3] }), lR: flatF(-0.16, 0.44, { p: [-0.25, 1, 0.3] }),
          aL: grip([0.32, 0.51, 0.07], [0, 0.25, 1], [0, -1, 0.25], { p: [1, 0.4, -0.4] }), aR: grip([-0.32, 0.51, 0.07], [0, 0.25, 1], [0, -1, 0.25], { p: [-1, 0.4, -0.4] }) },
        b: { pelvis: [0, 0.512, 0.03], rot: [-88, 0, 0], neck: [32, 0, 0], lL: flatF(0.16, 0.44, { p: [0.25, 1, 0.3] }), lR: flatF(-0.16, 0.44, { p: [-0.25, 1, 0.3] }),
          aL: grip([0.32, 0.635, 0.07], [0, 0.1, 1], [0, -1, 0.1], { p: [1, 0.4, -0.4] }), aR: grip([-0.32, 0.635, 0.07], [0, 0.1, 1], [0, -1, 0.1], { p: [-1, 0.4, -0.4] }) },
      },
      seq: [['a', 0.4, 1.2], ['b', 0.5, 1.3]] },

    { id: 'e1408', lib: true, noFloor: true, name: 'Relevé de bassin à l’élastique', en: 'Band hip lift', mus: mus(m2('glute', 1), m2('ham', 1)), cam: { yaw: 70, pitch: 22 },
      props: [fn((C) => { const h = C.bone('Hips'); const pL = h.at([0.17, 0.0, 0.11]), pR = h.at([-0.17, 0.0, 0.11]), pc = h.at([0, 0.0, 0.14]);
        return [cyl([0.40, 0.02, 0.0], pL, 0.009, BAR, { soft: true, worn: true }), cyl(pL, pc, 0.009, BAR, { soft: true, worn: true }), cyl(pc, pR, 0.009, BAR, { soft: true, worn: true }), cyl(pR, [-0.40, 0.02, 0.0], 0.009, BAR, { soft: true, worn: true }),
          cyl([0.40, 0, 0.0], [0.40, 0.03, 0.0], 0.06, PLATE, { name: 'poids' }), cyl([-0.40, 0, 0.0], [-0.40, 0.03, 0.0], 0.06, PLATE, { name: 'poids' })]; })],
      poses: {
        a: { pelvis: [0, 0.1, 0], rot: [-95, 0, 0], neck: [10, 0, 0], lL: flatF(0.13, 0.40, { p: [0.2, 1, 0.2] }), lR: flatF(-0.13, 0.40, { p: [-0.2, 1, 0.2] }),
          aL: { at: [0.26, 0.03, -0.17], hand: 'flat', hdir: [0, 0, 1], p: [0.4, 0.4, -1] }, aR: { at: [-0.26, 0.03, -0.17], hand: 'flat', hdir: [0, 0, 1], p: [-0.4, 0.4, -1] } },
        b: { pelvis: [0, 0.37, 0.04], rot: [-118, 0, 0], neck: [40, 0, 0], lL: flatF(0.13, 0.40, { p: [0.2, 1, 0.2] }), lR: flatF(-0.13, 0.40, { p: [-0.2, 1, 0.2] }),
          aL: { at: [0.26, 0.03, -0.17], hand: 'flat', hdir: [0, 0, 1], p: [0.4, 0.4, -1] }, aR: { at: [-0.26, 0.03, -0.17], hand: 'flat', hdir: [0, 0, 1], p: [-0.4, 0.4, -1] } },
      },
      seq: [['a', 0.4, 1.2], ['b', 0.6, 1.2]] },

    { id: 'e1023', lib: true, name: 'Soulevé de terre jambes tendues à l’élastique', en: 'Band straight back stiff leg deadlift', mus: mus(m2('low', 1), m2('glute', 1), m2('ham', 1)), cam: { yaw: 95, pitch: 8 },
      props: [bandTo('L', [0.173, 0.005, 0.15]), bandTo('R', [-0.173, 0.005, 0.15])],
      poses: {
        a: { pelvis: [0, 0.934, -0.005], rot: [3, 0, 0], lL: flatF(0.11, 0.02, { p: [0, 0, 1], interp: 'fk' }), lR: flatF(-0.11, 0.02, { p: [0, 0, 1], interp: 'fk' }),
          aL: grip([0.20, 0.72, 0.15], [0, -1, 0], [0, 0, -1], { p: [0.3, 0, -1] }), aR: grip([-0.20, 0.72, 0.15], [0, -1, 0], [0, 0, -1], { p: [-0.3, 0, -1] }) },
        b: { pelvis: [0, 0.914, -0.165], rot: [74, 0, 0], neck: [-26, 0, 0], lL: flatF(0.11, 0.02, { p: [0, 0, 1], interp: 'fk' }), lR: flatF(-0.11, 0.02, { p: [0, 0, 1], interp: 'fk' }),
          aL: grip([0.20, 0.38, 0.11], [0, -1, 0], [0, 0, -1], { p: [0.3, 0, -1] }), aR: grip([-0.20, 0.38, 0.11], [0, -1, 0], [0, 0, -1], { p: [-0.3, 0, -1] }) },
      },
      seq: [['a', 0.5, 1.5], ['b', 0.3, 1.4]] },

    { id: 'wl27', st: false, name: 'Chaise contre un mur', en: 'Wall sit', leaf: 'quadriceps', p: 'quadriceps', s: ['glutes'], mus: mus(m2('vasteLat', 1), m2('vasteMed', 1), m2('droitFem', 2), m2('glute', 2)), cam: { yaw: 35, pitch: 8 },
      /* Mur : boîte dont la face avant touche le dos (sacrum et omoplates, z = -0,162 m au repos du bassin). */
      props: [fn(() => [box([0, 0.95, -0.206], [1.6, 1.9, 0.10], WL_DK, { name: 'mur' })], { nofit: true })],
      poses: {
        a: { pelvis: [0, 0.795, 0], lL: WSF(1), lR: WSF(-1), aL: WSA(1), aR: WSA(-1) },
        b: { pelvis: [0, 0.505, 0], lL: WSF(1), lR: WSF(-1), aL: WSA(1), aR: WSA(-1) },
      },
      seq: [['a', 0.6, 1.6], ['b', 2.4, 1.6]] },
    /* ======================= ABDOMINAUX ======================= */
    /* Allongé : doigts entrecroisés derrière la tête, paumes contre l'arrière du crâne. */
    { id: 'e0274', lib: true, name: 'Crunch au sol', en: 'Floor crunch', mus: mus(m2('abs', 1)), cam: { yaw: 70, pitch: 22 },
      poses: {
        a: { float: true, pelvis: [0, 0.17, 0], rot: [-88, 0, 0], neck: [24, 0, 0], lL: flatF(0.13, 0.40, { p: [0.2, 1, 0.2] }), lR: flatF(-0.13, 0.40, { p: [-0.2, 1, 0.2] }), aL: HBL(1), aR: HBL(-1) },
        b: { float: true, pelvis: [0, 0.17, 0], rot: [-88, 0, 0], lumbar: [6, 0, 0], chest: [30, 0, 0], neck: [18, 0, 0], lL: flatF(0.13, 0.40, { p: [0.2, 1, 0.2] }), lR: flatF(-0.13, 0.40, { p: [-0.2, 1, 0.2] }), aL: HBL(1), aR: HBL(-1) },
      },
      seq: [['a', 0.4, 1.0], ['b', 0.4, 1.0]] },

    { id: 'e0735', lib: true, name: 'Relevé de buste au sol', en: 'Sit-up', mus: mus(m2('abs', 1), m2('obl', 2), m2('psoas', 2), m2('droitFem', 2)), cam: { yaw: 70, pitch: 22 },
      /* Cale : boudin posé sur le cou-de-pied (pieds calés dessous), deux pieds bas. */
      props: [fn(() => [cyl([0.25, 0.14, 0.50], [-0.25, 0.14, 0.50], 0.045, WL_VI, { name: 'boudin' }), box([0.28, 0.08, 0.50], [0.03, 0.16, 0.05], WL_CH, { name: 'cale' }), box([-0.28, 0.08, 0.50], [0.03, 0.16, 0.05], WL_CH, { name: 'cale' })])],
      poses: {
        a: { float: true, pelvis: [0, 0.17, 0], rot: [-88, 0, 0], neck: [24, 0, 0], lL: flatF(0.13, 0.40, { p: [0.2, 1, 0.2] }), lR: flatF(-0.13, 0.40, { p: [-0.2, 1, 0.2] }), aL: HBL(1), aR: HBL(-1) },
        m: { float: true, pelvis: [0, 0.17, 0], rot: [-90, 0, 0], lumbar: [12, 0, 0], chest: [30, 0, 0], neck: [18, 0, 0], lL: flatF(0.13, 0.40, { p: [0.2, 1, 0.2] }), lR: flatF(-0.13, 0.40, { p: [-0.2, 1, 0.2] }), aL: HBL(1), aR: HBL(-1) },
        b: { float: true, pelvis: [0, 0.16, 0], rot: [-16, 0, 0], lumbar: [8, 0, 0], chest: [14, 0, 0], neck: [8, 0, 0], lL: flatF(0.13, 0.40, { p: [0.2, 1, 0.2] }), lR: flatF(-0.13, 0.40, { p: [-0.2, 1, 0.2] }), aL: HBL(1), aR: HBL(-1) },
      },
      seq: [['a', 0.3, 0.8], ['m', 0, 0.9], ['b', 0.3, 0.9], ['m', 0, 0.8]] },

    { id: 'wl30', st: false, name: 'Crunch, jambes sur un banc', en: 'Crunch with legs on a bench', leaf: 'abdos', p: 'abdominals', s: [], mus: mus(m2('abs', 1)), cam: { yaw: 70, pitch: 22 },
      /* Banc plat en travers, sous les mollets : hanches et genoux à 90°. */
      props: [fn(() => [hid(box([0, 0.405, 0.26], [1.2, 0.07, 0.27], PAD, { name: 'banc' })), MESH('banc_plat', [0, 0, 0.26], Object.assign({ s: [0.29 / 0.415, 0.432 / 0.438, 1.2 / 1.402] }, yawAx(90)))])],
      poses: {
        a: { float: true, pelvis: [0, 0.17, 0], rot: [-88, 0, 0], neck: [24, 0, 0], lL: { at: [0.11, 0.50, 0.42], p: [0.1, 1, 0.2] }, lR: { at: [-0.11, 0.50, 0.42], p: [-0.1, 1, 0.2] }, aL: HBL(1), aR: HBL(-1) },
        b: { float: true, pelvis: [0, 0.17, 0], rot: [-88, 0, 0], lumbar: [6, 0, 0], chest: [30, 0, 0], neck: [18, 0, 0], lL: { at: [0.11, 0.50, 0.42], p: [0.1, 1, 0.2] }, lR: { at: [-0.11, 0.50, 0.42], p: [-0.1, 1, 0.2] }, aL: HBL(1), aR: HBL(-1) },
      },
      seq: [['a', 0.4, 1.0], ['b', 0.4, 1.0]] },

    { id: 'e0282', lib: true, name: 'Relevé de buste décliné', en: 'Decline sit-up', mus: mus(m2('abs', 1), m2('obl', 2), m2('psoas', 2), m2('tfl', 2), m2('droitFem', 2)), cam: { yaw: 70, pitch: 22 },
      /* Banc décliné simple : planche inclinée de 20° (tête en bas, dessus y = 0,65 + 0,364 z), deux pieds, bras et boudin qui cale les chevilles. */
      props: [fn(() => [tbox([0, 0.502, -0.325], [0.30, 0.06, 1.437], -20, WL_DK, { name: 'banc' }), box([0, 0.135, -0.88], [0.26, 0.27, 0.05], WL_CH, { name: 'banc' }), box([0, 0.35, 0.26], [0.26, 0.70, 0.05], WL_CH, { name: 'banc' }),
        cyl([0, 0.75, 0.33], [0, 0.86, 0.60], 0.025, WL_CH, { name: 'banc' }), cyl([0.17, 0.86, 0.60], [-0.17, 0.86, 0.60], 0.045, WL_VI, { name: 'boudin' })])],
      poses: {
        a: { float: true, pelvis: [0, 0.825, -0.02], rot: [-111, 0, 0], neck: [24, 0, 0], lL: { at: [0.11, 0.78, 0.50], p: [0.1, 1, 0.3] }, lR: { at: [-0.11, 0.78, 0.50], p: [-0.1, 1, 0.3] }, aL: HBL(1), aR: HBL(-1) },
        m: { float: true, pelvis: [0, 0.825, -0.02], rot: [-111, 0, 0], lumbar: [12, 0, 0], chest: [30, 0, 0], neck: [18, 0, 0], lL: { at: [0.11, 0.78, 0.50], p: [0.1, 1, 0.3] }, lR: { at: [-0.11, 0.78, 0.50], p: [-0.1, 1, 0.3] }, aL: HBL(1), aR: HBL(-1) },
        b: { float: true, pelvis: [0, 0.82, -0.02], rot: [-22, 0, 0], lumbar: [8, 0, 0], chest: [14, 0, 0], neck: [8, 0, 0], lL: { at: [0.11, 0.78, 0.50], p: [0.1, 1, 0.3] }, lR: { at: [-0.11, 0.78, 0.50], p: [-0.1, 1, 0.3] }, aL: HBL(1), aR: HBL(-1) },
      },
      seq: [['a', 0.3, 0.8], ['m', 0, 0.9], ['b', 0.3, 0.9], ['m', 0, 0.8]] },

    { id: 'wl31', st: false, name: 'Relevé de buste à l\'espalier', en: 'Wall bar sit-up', leaf: 'abdos', p: 'abdominals', s: [], mus: mus(m2('abs', 1), m2('obl', 2)), cam: { yaw: 70, pitch: 22 },
      /* Espalier (montants châssis, barreaux jaunes) : cuisses à la verticale, pieds posés sur un barreau, orteils calés sous le suivant. */
      props: [fn(() => { const out = [box([0.45, 0.80, 0.81], [0.06, 1.60, 0.06], WL_CH, { name: 'espalier' }), box([-0.45, 0.80, 0.81], [0.06, 1.60, 0.06], WL_CH, { name: 'espalier' })];
        for (let y = 0.15; y < 1.6; y += 0.15) out.push(cyl([0.42, y, 0.81], [-0.42, y, 0.81], 0.018, Math.abs(y - 0.45) < 0.01 || Math.abs(y - 0.6) < 0.01 ? BAR : WL_CH, { name: 'barreau' })); return out; })],
      poses: {
        a: { float: true, pelvis: [0, 0.17, 0], rot: [-88, 0, 0], neck: [24, 0, 0], lL: { at: [0.11, 0.56, 0.62], p: [0.1, 1, 0.2], foot: 'flat' }, lR: { at: [-0.11, 0.56, 0.62], p: [-0.1, 1, 0.2], foot: 'flat' }, aL: HBL(1), aR: HBL(-1) },
        m: { float: true, pelvis: [0, 0.17, 0], rot: [-90, 0, 0], lumbar: [12, 0, 0], chest: [30, 0, 0], neck: [18, 0, 0], lL: { at: [0.11, 0.56, 0.62], p: [0.1, 1, 0.2], foot: 'flat' }, lR: { at: [-0.11, 0.56, 0.62], p: [-0.1, 1, 0.2], foot: 'flat' }, aL: HBL(1), aR: HBL(-1) },
        b: { float: true, pelvis: [0, 0.16, 0], rot: [-32, 0, 0], lumbar: [12, 0, 0], chest: [20, 0, 0], neck: [8, 0, 0], lL: { at: [0.11, 0.56, 0.62], p: [0.1, 1, 0.2], foot: 'flat' }, lR: { at: [-0.11, 0.56, 0.62], p: [-0.1, 1, 0.2], foot: 'flat' }, aL: HBL(1), aR: HBL(-1) },
      },
      seq: [['a', 0.3, 0.8], ['m', 0, 0.9], ['b', 0.3, 0.9], ['m', 0, 0.8]] },

    { id: 'wl32', st: false, name: 'Relevé de buste en suspension au banc', en: 'Hanging bench sit-up', leaf: 'abdos', p: 'abdominals', s: [], mus: mus(m2('abs', 1), m2('obl', 2)), cam: { yaw: 70, pitch: 22 },
      /* Banc haut à plat (dessus y = 0,65) : fesses au bout du banc, buste dans le vide, chevilles sous le boudin. */
      props: [fn(() => [box([0, 0.62, 0.15], [0.30, 0.06, 0.50], WL_DK, { name: 'banc' }), box([0, 0.30, 0.00], [0.26, 0.60, 0.05], WL_CH, { name: 'banc' }), box([0, 0.30, 0.34], [0.26, 0.60, 0.05], WL_CH, { name: 'banc' }),
        cyl([0, 0.62, 0.38], [0, 0.72, 0.58], 0.025, WL_CH, { name: 'banc' }), cyl([0.17, 0.72, 0.60], [-0.17, 0.72, 0.60], 0.045, WL_VI, { name: 'boudin' })])],
      poses: {
        a: { float: true, pelvis: [0, 0.82, 0.02], rot: [-104, 0, 0], neck: [24, 0, 0], lL: { at: [0.11, 0.62, 0.52], p: [0.1, 1, 0.3] }, lR: { at: [-0.11, 0.62, 0.52], p: [-0.1, 1, 0.3] }, aL: HBL(1), aR: HBL(-1) },
        m: { float: true, pelvis: [0, 0.82, 0.02], rot: [-104, 0, 0], lumbar: [12, 0, 0], chest: [30, 0, 0], neck: [18, 0, 0], lL: { at: [0.11, 0.62, 0.52], p: [0.1, 1, 0.3] }, lR: { at: [-0.11, 0.62, 0.52], p: [-0.1, 1, 0.3] }, aL: HBL(1), aR: HBL(-1) },
        b: { float: true, pelvis: [0, 0.81, 0.02], rot: [-22, 0, 0], lumbar: [10, 0, 0], chest: [18, 0, 0], neck: [10, 0, 0], lL: { at: [0.11, 0.62, 0.52], p: [0.1, 1, 0.3] }, lR: { at: [-0.11, 0.62, 0.52], p: [-0.1, 1, 0.3] }, aL: HBL(1), aR: HBL(-1) },
      },
      seq: [['a', 0.3, 0.8], ['m', 0, 0.9], ['b', 0.3, 0.9], ['m', 0, 0.8]] },

    { id: 'Decline_Reverse_Crunch', lib: true, name: 'Crunch inversé décliné', en: 'Decline reverse crunch', mus: mus(m2('abs', 1), m2('obl', 2), m2('psoas', 2), m2('droitFem', 2), m2('tfl', 2)), cam: { yaw: 70, pitch: 22 },
      /* Planche inclinée de 20° tête en haut (dessus y = 0,55 - 0,364 z), barre jaune derrière la tête tenue à deux mains. */
      props: [fn(() => [tbox([0, 0.627, -0.30], [0.30, 0.06, 1.50], 20, WL_DK, { name: 'banc' }), box([0, 0.20, 0.35], [0.26, 0.40, 0.05], WL_CH, { name: 'banc' }), box([0, 0.42, -0.85], [0.26, 0.84, 0.05], WL_CH, { name: 'banc' }),
        cyl([0.20, 0.88, -1.00], [0.20, 0.98, -1.00], 0.02, WL_CH, { name: 'banc' }), cyl([-0.20, 0.88, -1.00], [-0.20, 0.98, -1.00], 0.02, WL_CH, { name: 'banc' }), cyl([0.24, 0.98, -1.00], [-0.24, 0.98, -1.00], 0.018, BAR, { held: true, name: 'barre' })])],
      poses: {
        a: { float: true, pelvis: [0, 0.73, 0], rot: [-70, 0, 0], neck: [20, 0, 0], lL: { db: [0.05, -1, 0.25], eb: [0.02, -1, 0.15] }, lR: { db: [-0.05, -1, 0.25], eb: [-0.02, -1, 0.15] },
          aL: grip([0.12, 0.98, -1.00], [0, 0.34, -0.94], [0, -0.94, -0.34], { p: [1, 0.3, 0] }), aR: grip([-0.12, 0.98, -1.00], [0, 0.34, -0.94], [0, -0.94, -0.34], { p: [-1, 0.3, 0] }) },
        m: { float: true, pelvis: [0, 0.73, 0], rot: [-70, 0, 0], neck: [20, 0, 0], lL: { db: [0.05, 0, 1], eb: [0.02, -1, 0] }, lR: { db: [-0.05, 0, 1], eb: [-0.02, -1, 0] },
          aL: grip([0.12, 0.98, -1.00], [0, 0.34, -0.94], [0, -0.94, -0.34], { p: [1, 0.3, 0] }), aR: grip([-0.12, 0.98, -1.00], [0, 0.34, -0.94], [0, -0.94, -0.34], { p: [-1, 0.3, 0] }) },
        b: { float: true, pelvis: [0, 0.84, -0.04], rot: [-110, 0, 0], lumbar: [25, 0, 0], chest: [21, 0, 0], neck: [20, 0, 0], lL: { db: [0.05, 0.2, 1], eb: [0.02, -1, 0.3] }, lR: { db: [-0.05, 0.2, 1], eb: [-0.02, -1, 0.3] },
          aL: grip([0.12, 0.98, -1.00], [0, 0.34, -0.94], [0, -0.94, -0.34], { p: [1, 0.3, 0] }), aR: grip([-0.12, 0.98, -1.00], [0, 0.34, -0.94], [0, -0.94, -0.34], { p: [-1, 0.3, 0] }) },
      },
      seq: [['a', 0.3, 0.9], ['m', 0.2, 0.8], ['b', 0.3, 0.8], ['m', 0.2, 0.8]] },

    { id: 'wl33', st: false, name: 'Relevé de genoux à la chaise abdominale', en: 'Captain\'s chair knee raise', leaf: 'abdos', p: 'abdominals', s: [], mus: mus(m2('psoas', 1), m2('abs', 1), m2('obl', 2)), cam: { yaw: 125, pitch: 8 },
      /* Station (power tower) : dos contre le dossier violet, avant-bras posés sur les barres de dips, mains au bout des barres. */
      props: [DIPS()],
      poses: {
        a: { float: true, pelvis: [0, 1.06, -0.24], rot: [0, 0, 0], neck: [-4, 0, 0],
          lL: { db: [0.05, -1, 0.05], eb: [0.02, -1, -0.1], foot: 30 }, lR: { db: [-0.05, -1, 0.05], eb: [-0.02, -1, -0.1], foot: 30 },
          aL: grip([0.27, 1.272, 0.10], [0, -0.3, 1], [0, -1, 0], { p: [0.3, -0.3, -1] }), aR: grip([-0.27, 1.272, 0.10], [0, -0.3, 1], [0, -1, 0], { p: [-0.3, -0.3, -1] }) },
        b: { float: true, pelvis: [0, 1.08, -0.22], rot: [-12, 0, 0], lumbar: [15, 0, 0], neck: [-4, 0, 0],
          lL: { db: [0.06, 0.35, 1], eb: [0.02, -1, 0.1], foot: 30 }, lR: { db: [-0.06, 0.35, 1], eb: [-0.02, -1, 0.1], foot: 30 },
          aL: grip([0.27, 1.272, 0.10], [0, -0.3, 1], [0, -1, 0], { p: [0.3, -0.3, -1] }), aR: grip([-0.27, 1.272, 0.10], [0, -0.3, 1], [0, -1, 0], { p: [-0.3, -0.3, -1] }) },
      },
      seq: [['a', 0.3, 1.0], ['b', 0.4, 1.0]] },

    { id: 'e0472', lib: true, name: 'Relevé de jambes suspendu', en: 'Hanging leg raise', mus: mus(m2('psoas', 1), m2('abs', 1), m2('obl', 2), m2('droitFem', 2), m2('tfl', 2)), cam: { yaw: 48, pitch: 6 },
      props: [fn(() => [cyl([-0.75, 2.25, 0], [0.75, 2.25, 0], 0.016, BAR, { held: true, name: 'barre' })])],
      poses: {
        a: { float: true, pelvis: [0, 1.132, -0.02], rot: [-4, 0, 0], neck: [-6, 0, 0],
          lL: { db: [0.04, -1, 0.08], eb: [0.02, -1, -0.15], foot: 30 }, lR: { db: [-0.04, -1, 0.08], eb: [-0.02, -1, -0.15], foot: 30 },
          aL: grip([0.30, 2.25, 0], [0, 1, 0], [0, 0, 1], { p: [1, 0, -0.3] }), aR: grip([-0.30, 2.25, 0], [0, 1, 0], [0, 0, 1], { p: [-1, 0, -0.3] }) },
        b: { float: true, pelvis: [0, 1.16, 0.04], rot: [-16, 0, 0], lumbar: [18, 0, 0], neck: [-2, 0, 0],
          lL: { db: [0.06, 0.05, 1], eb: [0.02, -1, -0.35], foot: 30 }, lR: { db: [-0.06, 0.05, 1], eb: [-0.02, -1, -0.35], foot: 30 },
          aL: grip([0.30, 2.25, 0], [0, 1, 0], [0, 0, 1], { p: [1, 0, -0.3] }), aR: grip([-0.30, 2.25, 0], [0, 1, 0], [0, 0, 1], { p: [-1, 0, -0.3] }) },
      },
      seq: [['a', 0.4, 1.0], ['b', 0.4, 1.0]] },
    /* ---------- ABDOS EN ROTATION ET SUR LE CÔTÉ (0.19.0, lot A3) ---------- */
    /* À genoux face à la poulie haute, corde tenue de chaque côté de la tête : seule la colonne s'enroule, le bassin ne bouge pas. */
    { id: 'e0175', lib: true, sol: true, name: 'Crunch à genoux à la poulie', en: 'Cable kneeling crunch', mus: mus(m2('abs', 1), m2('obl', 2)), cam: { yaw: 75, pitch: 10 },
      props: [tower(0, 1.10, 2.3, { w: 0.6, hp: 2.15 }), fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip, P = [0, 2.15, 1.02]; const m = C.mul(C.add(a, b), 0.5); const j = C.add(m, C.mul(C.norm(C.sub(P, m)), 0.45));
        return [cyl(a, j, 0.012, BAR, { held: true, name: 'corde' }), cyl(b, j, 0.012, BAR, { held: true, name: 'corde' }), cyl(j, P, 0.01, WLJ, { soft: true }), sph(P, 0.04, POULIE, { name: 'poulie' })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.515, -0.05], rot: [20, 0, 0], neck: [0, 0, 0], lL: KS(1), lR: KS(-1),
          aL: gripB([0.14, 0.50, 0.12], [0, 1, -0.2], [-1, 0, 0], { pb: [0.6, -1, 0.4] }), aR: gripB([-0.14, 0.50, 0.12], [0, 1, -0.2], [1, 0, 0], { pb: [-0.6, -1, 0.4] }) },
        b: { float: true, pelvis: [0, 0.515, -0.05], rot: [35, 0, 0], lumbar: [45, 0, 0], chest: [45, 0, 0], neck: [15, 0, 0], lL: KS(1), lR: KS(-1),
          aL: gripB([0.14, 0.54, 0.10], [0, 1, -0.2], [-1, 0, 0], { pb: [0.6, -1, 0.4] }), aR: gripB([-0.14, 0.54, 0.10], [0, 1, -0.2], [1, 0, 0], { pb: [-0.6, -1, 0.4] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.1]] },

    /* Assis au bout d'un banc, bâton sur les trapèzes derrière la nuque : le buste tourne d'un côté puis de l'autre (~30°, surtout thoracique), bassin fixe. */
    { id: 'wl34', st: false, name: 'Rotation du buste avec bâton', en: 'Broomstick twist', leaf: 'abdos', p: 'obliques', s: [], mus: mus(m2('obl', 1), m2('abs', 2), m2('low', 2)), cam: { yaw: 30, pitch: 12 },
      props: [fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip; const m = mul(add(a, b), 0.5), u = norm(sub(a, b)); return [cyl(add(m, mul(u, -0.65)), add(m, mul(u, 0.65)), 0.014, BAR, { held: true, name: 'bâton' })]; }), fn(() => bench(-0.40, 0.24, 0.45))],
      poses: {
        a: { float: true, pelvis: [0, 0.606, -0.05], rot: [2, 0, 0], lumbar: [0, 0, 5], chest: [0, 0, 25], neck: [-4, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: gripB([0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [0.75, -1, -0.8] }), aR: gripB([-0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [-0.75, -1, -0.8] }) },
        m: { float: true, pelvis: [0, 0.606, -0.05], rot: [2, 0, 0], neck: [-4, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: gripB([0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [0.75, -1, -0.8] }), aR: gripB([-0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [-0.75, -1, -0.8] }) },
        b: { float: true, pelvis: [0, 0.606, -0.05], rot: [2, 0, 0], lumbar: [0, 0, -5], chest: [0, 0, -25], neck: [-4, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: gripB([0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [0.75, -1, -0.8] }), aR: gripB([-0.45, 0.275, -0.14], [0, 1, 0.15], [0, -0.15, 1], { pb: [-0.75, -1, -0.8] }) },
      },
      seq: [['a', 0.2, 0.7], ['m', 0, 0.7], ['b', 0.2, 0.7], ['m', 0, 0.7]] },

    /* Debout, haltère dans la main gauche, main droite derrière la tête : le buste s'incline à droite (obliques droits), puis revient un peu au-delà de la verticale côté haltère. */
    { id: 'e0407', lib: true, name: 'Inclinaison latérale à l’haltère', en: 'Dumbbell side bend', side: true, mus: { oblR: 1, absR: 2, lowR: 2 }, cam: { yaw: 0, pitch: 8 },
      props: [dbIn('L')],
      poses: {
        a: { float: true, pelvis: [0, 0.93, 0], spine: [0, 10, 0], neck: [-4, 0, 0], lL: flatF(0.15, 0.0), lR: flatF(-0.15, 0.0),
          aL: grip([0.27, 0.62, 0.03], [0, -1, 0], [-1, 0, 0], { p: [1, 0, -0.3] }), aR: HBH(-1) },
        m: { float: true, pelvis: [0, 0.93, 0], spine: [0, -10, 0], neck: [-4, 0, 0], lL: flatF(0.15, 0.0), lR: flatF(-0.15, 0.0),
          aL: grip([0.28, 0.70, 0.03], [-0.1, -1, 0], [-1, 0, 0], { p: [1, 0, -0.3] }), aR: HBH(-1) },
        b:{ float: true, pelvis: [0, 0.93, 0], spine: [0, -30, 0], neck: [-4, 0, 0], lL: flatF(0.15, 0.0), lR: flatF(-0.15, 0.0),
          aL: grip([0.28, 0.83, 0.03], [-0.25, -1, 0], [-1, 0, 0], { p: [1, 0, -0.3] }), aR: HBH(-1) },
      },
      seq: [['a', 0.3, 0.6], ['m', 0, 0.6], ['b', 0.4, 0.6], ['m', 0, 0.6]] },

    /* Banc à lombaires (45°) pris de côté : hanche gauche sur le coussin, pieds calés, mains derrière la tête ; le buste descend vers le sol puis remonte par flexion latérale (obliques droits). */
    { id: 'e0002', lib: true, name: 'Inclinaison latérale à 45°', en: '45° side bend', side: true, mus: { oblR: 1, absR: 1, lowR: 2 }, cam: { yaw: -90, pitch: 10 },
      props: [fn(() => [MESH('hyper', [0, 0, -0.25], { s: 0.9 })])],
      poses: {
        a: { float: true, pelvis: [0, 0.975, -0.11], rot: [100, 0, 0, -75], spine: [0, 15, 0], neck: [0, 6, 0],
          lL: { at: [-0.12, 0.319, -0.51], p: [-1, 0, 0], foot: { toe: [-1, 0, 0], up: [0, 0.832, 0.555] } }, lR: { at: [0.08, 0.272, -0.44], p: [-1, 0, 0], foot: { toe: [-1, -0.10, -0.067], up: [0, 0.832, 0.555] } },
          aL: HBH(1), aR: HBH(-1) },
        b: { float: true, pelvis: [0, 0.975, -0.11], rot: [75, 0, 0, -75], spine: [0, -20, 0], neck: [0, -6, 0],
          lL: { at: [-0.12, 0.319, -0.51], p: [-1, 0, 0], foot: { toe: [-1, 0, 0], up: [0, 0.832, 0.555] } }, lR: { at: [0.08, 0.272, -0.44], p: [-1, 0, 0], foot: { toe: [-1, -0.10, -0.067], up: [0, 0.832, 0.555] } },
          aL: HBH(1), aR: HBH(-1) },
      },
      seq: [['a', 0.3, 1.3], ['b', 0.5, 1.3]] },

    /* ======================= PECTORAUX ======================= */
    { id: 'e0025', lib: true, name: 'Développé couché à la barre', en: 'Barbell bench press', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2), m2('triceps', 2), m2('deltA', 2), m2('serr', 2)), cam: { yaw: 55, pitch: 22 },
      props: [barbell(), fn(() => [...bench(-0.75, 0.25, 0.44), hid(cyl([0.55, 0, -0.62], [0.55, 1.25, -0.62], 0.03, FRAME)), hid(cyl([-0.55, 0, -0.62], [-0.55, 1.25, -0.62], 0.03, FRAME)), MESH('banc_couche', [0, 0, -0.13], { part: 'montants', s: [1.72, 1.74, 1] })])],
      poses: {
        a: { float: true, pelvis: [0, 0.605, 0.05], rot: [-90, 0, 0], neck: [8, 0, 0], lL: flatF(0.25, 0.50, { p: [0.5, 1, 0.2] }), lR: flatF(-0.25, 0.50, { p: [-0.5, 1, 0.2] }),
          aL: grip([0.40, 1.235, -0.42], [0, 1, -0.12], [0, 0.12, 1], { p: [1, -0.3, 0.2] }), aR: grip([-0.40, 1.235, -0.42], [0, 1, -0.12], [0, 0.12, 1], { p: [-1, -0.3, 0.2] }) },
        b: { float: true, pelvis: [0, 0.605, 0.05], rot: [-90, 0, 0], neck: [8, 0, 0], lL: flatF(0.25, 0.50, { p: [0.5, 1, 0.2] }), lR: flatF(-0.25, 0.50, { p: [-0.5, 1, 0.2] }),
          aL: grip([0.40, 0.805, -0.33], [0, 1, -0.05], [0, 0.05, 1], { p: [1, -0.4, 0.3] }), aR: grip([-0.40, 0.805, -0.33], [0, 1, -0.05], [0, 0.05, 1], { p: [-1, -0.4, 0.3] }) },
      },
      seq: [['a', 0.4, 1.3], ['b', 0.2, 1.1]] },

    { id: 'e0289', lib: true, name: 'Développé couché aux haltères', en: 'Dumbbell bench press', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2), m2('triceps', 2), m2('deltA', 2)), cam: { yaw: 55, pitch: 22 },
      props: [...dbs(), fn(() => bench(-0.75, 0.25, 0.44))],
      poses: {
        a: { float: true, pelvis: [0, 0.605, 0.05], rot: [-90, 0, 0], neck: [8, 0, 0], lL: flatF(0.25, 0.50, { p: [0.5, 1, 0.2] }), lR: flatF(-0.25, 0.50, { p: [-0.5, 1, 0.2] }),
          aL: grip([0.15, 1.30, -0.42], [0, 1, -0.12], [0, 0.12, 1], { p: [1, -0.3, 0.2] }), aR: grip([-0.15, 1.30, -0.42], [0, 1, -0.12], [0, 0.12, 1], { p: [-1, -0.3, 0.2] }) },
        b: { float: true, pelvis: [0, 0.605, 0.05], rot: [-90, 0, 0], neck: [8, 0, 0], lL: flatF(0.25, 0.50, { p: [0.5, 1, 0.2] }), lR: flatF(-0.25, 0.50, { p: [-0.5, 1, 0.2] }),
          aL: grip([0.40, 0.845, -0.36], [0, 1, -0.05], [0, 0.05, 1], { p: [1, -0.4, 0.3] }), aR: grip([-0.40, 0.845, -0.36], [0, 1, -0.05], [0, 0.05, 1], { p: [-1, -0.4, 0.3] }) },
      },
      seq: [['a', 0.4, 1.3], ['b', 0.2, 1.1]] },

    { id: 'e0047', lib: true, name: 'Développé incliné à la barre', en: 'Barbell incline bench press', mus: mus(m2('pecClav', 1), m2('pecStern', 2), m2('deltA', 2), m2('triceps', 2), m2('serr', 2)), cam: { yaw: 60, pitch: 18 },
      props: [barbell(), fn(() => [...INB(), hid(cyl([0.55, 0, -0.30], [0.55, 1.65, -0.30], 0.03, FRAME)), hid(cyl([-0.55, 0, -0.30], [-0.55, 1.65, -0.30], 0.03, FRAME)),
        MESH('banc_couche', [0, 0, 0.19], { part: 'montants', s: [1.72, 2.3, 1] })])],
      poses: {
        a: { float: true, pelvis: [0, 0.621, 0.05], rot: [-50, 0, 0], neck: [10, 0, 0], lL: flatF(0.24, 0.56, { p: [0.4, 1, 0.3] }), lR: flatF(-0.24, 0.56, { p: [-0.4, 1, 0.3] }),
          aL: grip([0.42, 1.535, -0.22], [0.15, 1, -0.1], [0, 0.1, 1], { p: [1, -0.3, 0.3] }), aR: grip([-0.42, 1.535, -0.22], [-0.15, 1, -0.1], [0, 0.1, 1], { p: [-1, -0.3, 0.3] }) },
        b: { float: true, pelvis: [0, 0.621, 0.05], rot: [-50, 0, 0], neck: [10, 0, 0], lL: flatF(0.24, 0.56, { p: [0.4, 1, 0.3] }), lR: flatF(-0.24, 0.56, { p: [-0.4, 1, 0.3] }),
          aL: grip([0.42, 0.995, -0.17], [0.15, 1, -0.1], [0, 0.1, 1], { p: [0.5, -1, 0.2] }), aR: grip([-0.42, 0.995, -0.17], [-0.15, 1, -0.1], [0, 0.1, 1], { p: [-0.5, -1, 0.2] }) },
      },
      seq: [['a', 0.4, 1.3], ['b', 0.2, 1.1]] },

    { id: 'e0757', lib: true, name: 'Développé incliné à la Smith machine', en: 'Smith incline bench press', mus: mus(m2('pecClav', 1), m2('pecStern', 2), m2('deltA', 2), m2('triceps', 2), m2('serr', 2)), cam: { yaw: 60, pitch: 18 },
      props: [fn(() => [...INB(), hid(cyl([-0.75, 1.5, -0.17], [0.75, 1.5, -0.17], 0.016, BAR, { held: true }))]),
        /* Smith machine (« Smith training equipment », MrdT, CC BY 4.0) : la barre et ses crochets coulissent sur les montants. */
        fn((C) => { const g = mul(add(C.hand('L').grip, C.hand('R').grip), 0.5);
          return [MESH('smith', [0, 0, -0.2325], { part: 'frame' }), MESH('smith', [0, g[1] - 1.505, -0.2325], { part: 'barre', held: true }),
            hid(cyl(add(g, [-0.75, 0, 0]), add(g, [0.75, 0, 0]), 0.016, BAR, { held: true, name: 'barre' }))]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.605, 0.05], rot: [-50, 0, 0], neck: [10, 0, 0], lL: flatF(0.31, 0.27, { p: [0.4, 1, 0.3] }), lR: flatF(-0.31, 0.27, { p: [-0.4, 1, 0.3] }),
          aL: grip([0.42, 1.511, -0.17], [0.15, 1, -0.1], [0, 0.1, 1], { p: [1, -0.6, 0] }), aR: grip([-0.42, 1.511, -0.17], [-0.15, 1, -0.1], [0, 0.1, 1], { p: [-1, -0.6, 0] }) },
        b: { float: true, pelvis: [0, 0.605, 0.05], rot: [-50, 0, 0], neck: [10, 0, 0], lL: flatF(0.31, 0.27, { p: [0.4, 1, 0.3] }), lR: flatF(-0.31, 0.27, { p: [-0.4, 1, 0.3] }),
          aL: grip([0.42, 0.981, -0.17], [0.15, 1, -0.1], [0, 0.1, 1], { p: [0.5, -1, 0.2] }), aR: grip([-0.42, 0.981, -0.17], [-0.15, 1, -0.1], [0, 0.1, 1], { p: [-0.5, -1, 0.2] }) },
      },
      seq: [['a', 0.4, 1.3], ['b', 0.2, 1.1]] },
    { id: 'Cable_Crossover', lib: true, interp: 'arc', tendu: 14, name: 'Vis-à-vis à la poulie', en: 'Cable crossover', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2)), cam: { yaw: 25, pitch: 10 },
      props: [crossover(1.10, -0.15, 2.0), cableTo('L', [1.05, 2.0, -0.15]), cableTo('R', [-1.05, 2.0, -0.15])],
      poses: {
        a: { pelvis: [0, 0.915, -0.02], rot: [12, 0, 0], neck: [-8, 0, 0], lL: flatF(0.13, 0.20), lR: flatF(-0.13, -0.16, { foot: { toe: [0, -0.5, 0.87], up: [0, 0.87, 0.5] }, at: [-0.13, 0.13, -0.18] }),
          aL: reach(SH(1, 1.42, 0.07), [0.80, 1.52, 0.10], [0, -0.3, 1], { p: [0.2, -0.5, -1] }), aR: reach(SH(-1, 1.42, 0.07), [-0.80, 1.52, 0.10], [0, -0.3, 1], { p: [-0.2, -0.5, -1] }) },
        b: { pelvis: [0, 0.915, -0.02], rot: [12, 0, 0], neck: [-8, 0, 0], lL: flatF(0.13, 0.20), lR: flatF(-0.13, -0.16, { foot: { toe: [0, -0.5, 0.87], up: [0, 0.87, 0.5] }, at: [-0.13, 0.13, -0.18] }),
          aL: reach(SH(1, 1.42, 0.07), [0.07, 1.02, 0.44], [-1, 0.3, 0], { p: [1, -0.2, -0.3] }), aR: reach(SH(-1, 1.42, 0.07), [-0.07, 1.06, 0.46], [1, 0.3, 0], { p: [-1, -0.2, -0.3] }) },
        m: { pelvis: [0, 0.915, -0.02], rot: [12, 0, 0], neck: [-8, 0, 0], lL: flatF(0.13, 0.20), lR: flatF(-0.13, -0.16, { foot: { toe: [0, -0.5, 0.87], up: [0, 0.87, 0.5] }, at: [-0.13, 0.13, -0.18] }),
          aL: reach(SH(1, 1.42, 0.07), [0.50, 1.25, 0.52], [0, -0.3, 1], { p: [1, -0.2, -0.3] }), aR: reach(SH(-1, 1.42, 0.07), [-0.50, 1.25, 0.52], [0, -0.3, 1], { p: [-1, -0.2, -0.3] }) },
      },
      seq: [['a', 0.4, 0.65], ['m', 0, 0.65], ['b', 0.4, 0.65], ['m', 0, 0.65]] },

    { id: 'e1269', lib: true, interp: 'arc', tendu: 14, name: 'Écarté croisé debout, buste droit, à la poulie', en: 'Cable standing up straight crossovers', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2)), cam: { yaw: 20, pitch: 8 },
      props: [crossover(1.10, -0.10, 1.95), cableTo('L', [1.05, 1.95, -0.10]), cableTo('R', [-1.05, 1.95, -0.10])],
      poses: {
        a: { pelvis: [0, 0.92, 0], rot: [2, 0, 0], lL: flatF(0.12, 0.02), lR: flatF(-0.12, 0.02),
          aL: reach(SH(1), [0.86, 1.42, 0.02], [0, -0.2, 1], { p: [0.2, -0.5, -1] }), aR: reach(SH(-1), [-0.86, 1.42, 0.02], [0, -0.2, 1], { p: [-0.2, -0.5, -1] }) },
        b: { pelvis: [0, 0.92, 0], rot: [2, 0, 0], lL: flatF(0.12, 0.02), lR: flatF(-0.12, 0.02),
          aL: reach(SH(1), [-0.08, 0.92, 0.42], [-1, 0.3, 0], { p: [1, -0.2, -0.3] }), aR: reach(SH(-1), [0.04, 1.06, 0.46], [1, 0.3, 0], { p: [-1, -0.2, -0.3] }) },
        m: { pelvis: [0, 0.92, 0], rot: [2, 0, 0], lL: flatF(0.12, 0.02), lR: flatF(-0.12, 0.02),
          aL: reach(SH(1), [0.50, 1.22, 0.50], [0, -0.3, 1], { p: [1, -0.2, -0.3] }), aR: reach(SH(-1), [-0.50, 1.22, 0.50], [0, -0.3, 1], { p: [-1, -0.2, -0.3] }) },
      },
      seq: [['a', 0.4, 0.65], ['m', 0, 0.65], ['b', 0.4, 0.65], ['m', 0, 0.65]] },

    { id: 'e0179', lib: true, interp: 'arc', tendu: 14, name: 'Écarté bas à la poulie', en: 'Cable low fly', mus: mus(m2('pecClav', 1), m2('pecStern', 2)), cam: { yaw: 25, pitch: 6 },
      props: [crossover(1.05, -0.10, 0.31), cableTo('L', [1.00, 0.31, -0.10]), cableTo('R', [-1.00, 0.31, -0.10])],
      poses: {
        a: { pelvis: [0, 0.915, 0], rot: [6, 0, 0], lL: flatF(0.14, 0.18), lR: flatF(-0.14, -0.18, { foot: { toe: [0, -0.5, 0.87], up: [0, 0.87, 0.5] }, at: [-0.14, 0.13, -0.20] }),
          aL: reach(SH(1, 1.43, 0.03), [0.56, 0.86, 0.14], [0, 0.3, 1], { p: [0.4, -0.2, -1] }), aR: reach(SH(-1, 1.43, 0.03), [-0.56, 0.86, 0.14], [0, 0.3, 1], { p: [-0.4, -0.2, -1] }) },
        b: { pelvis: [0, 0.915, 0], rot: [6, 0, 0], lL: flatF(0.14, 0.18), lR: flatF(-0.14, -0.18, { foot: { toe: [0, -0.5, 0.87], up: [0, 0.87, 0.5] }, at: [-0.14, 0.13, -0.20] }),
          aL: reach(SH(1, 1.43, 0.03), [0.08, 1.30, 0.50], [-1, 0.4, 0], { p: [1, -0.6, -0.2] }), aR: reach(SH(-1, 1.43, 0.03), [-0.08, 1.30, 0.50], [1, 0.4, 0], { p: [-1, -0.6, -0.2] }) },
      },
      seq: [['a', 0.4, 1.2], ['b', 0.4, 1.3]] },

    { id: 'e0188', lib: true, interp: 'arc', tendu: 14, name: 'Écarté à mi-hauteur à la poulie', en: 'Cable middle fly', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2)), cam: { yaw: 25, pitch: 10 },
      props: [crossover(1.10, -0.15, 1.36), cableTo('L', [1.05, 1.36, -0.15]), cableTo('R', [-1.05, 1.36, -0.15])],
      poses: {
        a: { pelvis: [0, 0.915, 0], rot: [6, 0, 0], lL: flatF(0.14, 0.18), lR: flatF(-0.14, -0.18, { foot: { toe: [0, -0.5, 0.87], up: [0, 0.87, 0.5] }, at: [-0.14, 0.13, -0.20] }),
          aL: reach(SH(1, 1.43, 0.03), [0.82, 1.36, 0.04], [0, 0, 1], { p: [0.2, -1, -0.4] }), aR: reach(SH(-1, 1.43, 0.03), [-0.82, 1.36, 0.04], [0, 0, 1], { p: [-0.2, -1, -0.4] }) },
        b: { pelvis: [0, 0.915, 0], rot: [6, 0, 0], lL: flatF(0.14, 0.18), lR: flatF(-0.14, -0.18, { foot: { toe: [0, -0.5, 0.87], up: [0, 0.87, 0.5] }, at: [-0.14, 0.13, -0.20] }),
          aL: reach(SH(1, 1.43, 0.03), [0.08, 1.34, 0.56], [-1, 0, 0], { p: [1, -0.8, 0] }), aR: reach(SH(-1, 1.43, 0.03), [-0.08, 1.34, 0.56], [1, 0, 0], { p: [-1, -0.8, 0] }) },
      },
      seq: [['a', 0.4, 1.2], ['b', 0.4, 1.3]] },

    { id: 'Cable_Chest_Press', lib: true, interp: 'fk', name: 'Développé pectoraux à la poulie', en: 'Cable chest press', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2), m2('triceps', 2), m2('deltA', 2)), cam: { yaw: 60, pitch: 12 },
      props: [tower(0.82, -0.62, 2.2, { hp: 0.88 }), tower(-0.82, -0.62, 2.2, { hp: 0.88 }), cableTo('L', [0.80, 0.88, -0.56]), cableTo('R', [-0.80, 0.88, -0.56]), fn(() => UPB())],   // banc réglable redressé entre deux colonnes
      poses: {
        a: { float: true, pelvis: [0, 0.625, 0], rot: [-6, 0, 0], neck: [6, 0, 0], lL: flatF(0.20, 0.45), lR: flatF(-0.20, 0.45),
          aL: grip([0.36, 1.04, 0.02], [0, 0.1, 1], [0, -1, 0.1], { p: [1, 0.1, -1] }), aR: grip([-0.36, 1.04, 0.02], [0, 0.1, 1], [0, -1, 0.1], { p: [-1, 0.1, -1] }) },
        b: { float: true, pelvis: [0, 0.625, 0], rot: [-6, 0, 0], neck: [6, 0, 0], lL: flatF(0.20, 0.45), lR: flatF(-0.20, 0.45),
          aL: grip([0.13, 1.08, 0.62], [0, 0, 1], [-0.3, -1, 0], { p: [1, -0.5, -0.4] }), aR: grip([-0.13, 1.08, 0.62], [0, 0, 1], [0.3, -1, 0], { p: [-1, -0.5, -0.4] }) },
      },
      seq: [['a', 0.4, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e2144', lib: true, interp: 'fk', name: 'Développé poitrine assis à la poulie', en: 'Cable seated chest press', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2), m2('triceps', 2), m2('deltA', 2)), cam: { yaw: 35, pitch: 10 },
      props: [cableTo('L', [0.74, 0.88, -0.545], { poulie: false }), cableTo('R', [-0.74, 0.88, -0.545], { poulie: false }),   // sortie des poulies du portique (machine Forma, 0.11.2)
        PILE('chest', [0, 0, -0.275], (C, pr) => [(tire(C, pr, [0.74, 0.88, -0.275 - 0.27]) + tire(C, pr, [-0.74, 0.88, -0.275 - 0.27])) / 2], [[0.06, 0.529, 1.66, -0.325], [-0.06, 0.529, 1.66, -0.325]]),
        fn(() => [MESH('chest', [0, 0, -0.275], { part: 'frame' }), MESH('chest', [0, -0.07, -0.275], { part: 'sellette' }), hid(tbox([0, 0.894, -0.27], [0.34, 0.62, 0.07], -8, PAD, { name: 'dossier' }))])],   // sellette descendue de 7 cm (réglage de la machine) : cuisses à plat, pieds au sol
      poses: {
        a: { float: true, pelvis: [0, 0.629, 0.0], rot: [-6, 0, 0], neck: [6, 0, 0], lL: flatF(0.22, 0.45), lR: flatF(-0.22, 0.45),
          aL: grip([0.38, 1.03, 0.02], [0, 0.1, 1], [0, -1, 0.1], { p: [1, 0.1, -1] }), aR: grip([-0.38, 1.03, 0.02], [0, 0.1, 1], [0, -1, 0.1], { p: [-1, 0.1, -1] }) },
        b: { float: true, pelvis: [0, 0.629, 0.0], rot: [-6, 0, 0], neck: [6, 0, 0], lL: flatF(0.22, 0.45), lR: flatF(-0.22, 0.45),
          aL: grip([0.14, 1.06, 0.63], [0, 0, 1], [0, -1, 0], { p: [1, -0.9, -0.4] }), aR: grip([-0.14, 1.06, 0.63], [0, 0, 1], [0, -1, 0], { p: [-1, -0.9, -0.4] }) },
      },
      seq: [['a', 0.4, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e0576', lib: true, interp: 'fk', name: 'Développé poitrine à la machine', en: 'Lever chest press', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2), m2('triceps', 2), m2('deltA', 2)), cam: { yaw: 30, pitch: 10 },
      props: [cableTo('L', [0.74, 0.88, -0.54], { poulie: false }), cableTo('R', [-0.74, 0.88, -0.54], { poulie: false }),
        PILE('chest', [0, 0, -0.27], (C, pr) => [(tire(C, pr, [0.74, 0.88, -0.27 - 0.27]) + tire(C, pr, [-0.74, 0.88, -0.27 - 0.27])) / 2], [[0.06, 0.529, 1.66, -0.325], [-0.06, 0.529, 1.66, -0.325]]),
        fn(() => [MESH('chest', [0, 0, -0.27], { part: 'frame' }), MESH('chest', [0, -0.07, -0.27], { part: 'sellette' }), hid(tbox([0, 0.894, -0.27], [0.34, 0.62, 0.07], -8, PAD, { name: 'dossier' }))])],
      poses: {
        a: { float: true, pelvis: [0, 0.635, 0], rot: [-4, 0, 0], neck: [4, 0, 0], lL: flatF(0.20, 0.43), lR: flatF(-0.20, 0.43),
          aL: grip([0.36, 1.04, 0.02], [0, 0.1, 1], [0, -1, 0.1], { p: [1, 0.1, -1] }), aR: grip([-0.36, 1.04, 0.02], [0, 0.1, 1], [0, -1, 0.1], { p: [-1, 0.1, -1] }) },
        b: { float: true, pelvis: [0, 0.635, 0], rot: [-4, 0, 0], neck: [4, 0, 0], lL: flatF(0.20, 0.43), lR: flatF(-0.20, 0.43),
          aL: grip([0.15, 1.06, 0.64], [0, 0, 1], [-0.3, -1, 0], { p: [1, -0.5, -0.4] }), aR: grip([-0.15, 1.06, 0.64], [0, 0, 1], [0.3, -1, 0], { p: [-1, -0.5, -0.4] }) },
      },
      seq: [['a', 0.4, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e1300', lib: true, name: 'Développé décliné à la machine', en: 'Lever decline chest press', mus: mus(m2('pecAbd', 1), m2('pecStern', 2), m2('triceps', 2), m2('deltA', 2)), cam: { yaw: 55, pitch: 14 },
      /* Machine à leviers convergents : chaque levier tourne autour d'un axe incliné en haut de la machine (pivot P) ; la poignée suit la main. */
      props: [fn((C) => { const out = [MESH('decl', [0, 0, 0], { part: 'frame' })];
        for (const [sd, part, s] of [['L', 'levR', 1], ['R', 'levL', -1]]) {
          const P = [s * 0.55, 1.64, 0.127], u = [s * 0.92, 0, 0.39], h0 = [s * 0.40, 0.873, -0.102];
          const ang = angAx(C.hand(sd).grip, P, u, h0); out.push(ROTM('decl', part, [0, 0, 0], P, u, ang, { held: true })); }
        return out; })],
      poses: {
        a: { float: true, pelvis: [0, 0.6, 0.03], rot: [-31, 0, 0], neck: [14, 0, 0], lL: flatF(0.20, 0.45), lR: flatF(-0.20, 0.45),
          aL: grip([0.400, 0.873, -0.102], [-0.38, -0.18, 0.9], [-0.18, -0.94, -0.27], { p: [1, -0.5, -0.3] }), aR: grip([-0.400, 0.873, -0.102], [0.38, -0.18, 0.9], [0.18, -0.94, -0.27], { p: [-1, -0.5, -0.3] }) },
        m: { float: true, pelvis: [0, 0.6, 0.03], rot: [-31, 0, 0], neck: [14, 0, 0], lL: flatF(0.20, 0.45), lR: flatF(-0.20, 0.45),
          aL: grip([0.278, 0.874, 0.185], [-0.38, 0.21, 0.9], [-0.33, -0.94, 0.08], { p: [1, -0.5, -0.3] }), aR: grip([-0.278, 0.874, 0.185], [0.38, 0.21, 0.9], [0.33, -0.94, 0.08], { p: [-1, -0.5, -0.3] }) },
        b: { float: true, pelvis: [0, 0.6, 0.03], rot: [-31, 0, 0], neck: [14, 0, 0], lL: flatF(0.20, 0.45), lR: flatF(-0.20, 0.45),
          aL: grip([0.162, 1.006, 0.459], [-0.31, 0.59, 0.74], [-0.48, -0.77, 0.42], { p: [1, -0.5, -0.3] }), aR: grip([-0.162, 1.006, 0.459], [0.31, 0.59, 0.74], [0.48, -0.77, 0.42], { p: [-1, -0.5, -0.3] }) },
      },
      seq: [['a', 0.5, 0.7], ['m', 0, 0.7], ['b', 0.4, 0.8], ['m', 0, 0.8]] },

    { id: 'e3216', lib: true, name: 'Pompe avec touche de poitrine', en: 'Chest tap push-up (male)', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2), m2('triceps', 2), m2('deltA', 2)), cam: { yaw: 70, pitch: 18 },
      poses: {
        a: { pelvis: [0, 0.48, -0.05], rot: [74, 0, 0], neck: [-14, 0, 0], lL: { at: [0.10, 0.17, -0.92], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 }, lR: { at: [-0.10, 0.17, -0.92], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 },
          aL: { at: [0.24, 0.03, 0.50], hand: 'flat', hdir: [0.1, 0, 1], p: [1, 0.3, -0.5] }, aR: { at: [-0.24, 0.03, 0.50], hand: 'flat', hdir: [-0.1, 0, 1], p: [-1, 0.3, -0.5] } },
        b: { pelvis: [0, 0.22, -0.05], rot: [86, 0, 0], neck: [-14, 0, 0], lL: { at: [0.10, 0.17, -0.92], foot: { toe: [0, -0.55, 0.83], up: [0, 0.83, 0.55] }, toes: 30 }, lR: { at: [-0.10, 0.17, -0.92], foot: { toe: [0, -0.55, 0.83], up: [0, 0.83, 0.55] }, toes: 30 },
          aL: { at: [0.24, 0.03, 0.50], hand: 'flat', hdir: [0.1, 0, 1], p: [1, 0.6, -0.4] }, aR: { at: [-0.24, 0.03, 0.50], hand: 'flat', hdir: [-0.1, 0, 1], p: [-1, 0.6, -0.4] } },
        c: { pelvis: [0, 0.48, -0.05], rot: [74, 0, 6], neck: [-14, 0, 0], lL: { at: [0.10, 0.17, -0.92], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 }, lR: { at: [-0.10, 0.17, -0.92], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 },
          aL: { at: [0.26, 0.03, 0.50], hand: 'flat', hdir: [0.1, 0, 1], p: [1, 0.3, -0.5] }, aR: { atb: [-0.02, 0.10, 0.18], pb: [-1, -0.3, 0.3], hand: { db: [1, 0.2, 0], nb: [0, 0, -1] } } },
        d: { pelvis: [0, 0.48, -0.05], rot: [74, 0, -6], neck: [-14, 0, 0], lL: { at: [0.10, 0.17, -0.92], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 }, lR: { at: [-0.10, 0.17, -0.92], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 },
          aR: { at: [-0.26, 0.03, 0.50], hand: 'flat', hdir: [-0.1, 0, 1], p: [-1, 0.3, -0.5] }, aL: { atb: [0.02, 0.10, 0.18], pb: [1, -0.3, 0.3], hand: { db: [-1, 0.2, 0], nb: [0, 0, -1] } } },
      },
      seq: [['a', 0.2, 0.8], ['b', 0.1, 0.8], ['a', 0.1, 0.5], ['c', 0.3, 0.5], ['a', 0.2, 0.8], ['b', 0.1, 0.8], ['a', 0.1, 0.5], ['d', 0.3, 0.5]] },
    /* Bras tendus, mains et avant-pieds fixes : seules les épaules avancent (`prot`), le corps droit pivote sur les orteils. */
    { id: 'e3021', lib: true, name: 'Pompe scapulaire', en: 'Scapula push-up', mus: mus(m2('serr', 1)), cam: { yaw: 95, pitch: 15 },
      poses: (() => { const P = (prot, rot, y, z, f) => { const c = Math.cos(f * D2R), s = Math.sin(f * D2R);   // f : pied sous l'horizontale ; cheville calculée depuis l'avant-pied (z -0,90)
        const L = (x) => ({ at: [x, 0.035 + 0.15 * s + 0.0775 * c, -0.90 - 0.15 * c + 0.0775 * s], foot: { toe: [0, -s, c], up: [0, c, s] }, toes: f - 3 });
        const A = (k) => ({ at: [k * 0.22, 0.03, 0.299], hand: 'flat', hdir: [k * 0.1, 0, 1], p: [k, 0.3, -0.5] });
        return { float: true, pelvis: [0, y, z], rot: [rot, 0, 0], neck: [-14, 0, 0], prot, lL: L(0.10), lR: L(-0.10), aL: A(1), aR: A(-1) }; };
        return { a: P(-15, 73.32, 0.4438, -0.1115, 57.68), b: P(18, 68.68, 0.5087, -0.1199, 62.32) }; })(),
      seq: [['a', 0.4, 1.0], ['b', 0.6, 1.2]] },
    /* ======================= ÉPAULES ======================= */
    { id: 'Alternating_Deltoid_Raise', lib: true, interp: 'arc', tendu: 10, name: 'Élévation deltoïdes alternée aux haltères', en: 'Alternating deltoid raise', mus: mus(m2('deltA', 1), m2('deltM', 1), m2('pecClav', 2), m2('supra', 2)), cam: { yaw: 40, pitch: 8 },
      /* Consigne : les deux haltères ensemble, une répétition devant soi, la suivante sur les côtés, coudes légèrement fléchis. */
      props: dbs(),
      poses: {
        a: { pelvis: [0, 0.92, 0], lL: flatF(0.12, 0.02), lR: flatF(-0.12, 0.02),
          aL: reach(SH(1), [0.28, 0.75, 0.10], [-1, 0, 0.2], { p: [0.2, 0, -1] }), aR: reach(SH(-1), [-0.28, 0.75, 0.10], [1, 0, 0.2], { p: [-0.2, 0, -1] }) },
        f: { pelvis: [0, 0.92, 0], rot: [-3, 0, 0], lL: flatF(0.12, 0.02), lR: flatF(-0.12, 0.02),
          aL: reach(SH(1), [0.22, 1.40, 0.66], [-0.3, -1, 0], { p: [1, -0.2, 0] }), aR: reach(SH(-1), [-0.22, 1.40, 0.66], [0.3, -1, 0], { p: [-1, -0.2, 0] }) },
        l: { pelvis: [0, 0.92, 0], lL: flatF(0.12, 0.02), lR: flatF(-0.12, 0.02),
          aL: reach(SH(1), [0.80, 1.38, 0.10], [0, -1, 0], { p: [0.2, 0.2, -1] }), aR: reach(SH(-1), [-0.80, 1.38, 0.10], [0, -1, 0], { p: [-0.2, 0.2, -1] }) },
      },
      seq: [['a', 0.3, 1.0], ['f', 0.3, 1.0], ['a', 0.3, 1.0], ['l', 0.3, 1.0]] },

    { id: 'e0091', lib: true, interp: 'fk', name: 'Développé au-dessus de la tête assis à la barre', en: 'Barbell seated overhead press', mus: mus(m2('deltA', 1), m2('deltM', 2), m2('pecClav', 2), m2('triceps', 2), m2('trapSup', 2), m2('trapInf', 2), m2('serr', 2)), cam: { yaw: 40, pitch: 8 },
      props: [barbell(), fn(() => bench(-0.40, 0.24, 0.45))],
      poses: {
        a: { float: true, pelvis: [0, 0.606, -0.05], rot: [2, 0, 0], neck: [-4, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: grip([0.29, 1.186, 0.16], [0, 1, 0.3], [0, -0.3, 1], { p: [1, -0.4, 0.15] }), aR: grip([-0.29, 1.186, 0.16], [0, 1, 0.3], [0, -0.3, 1], { p: [-1, -0.4, 0.15] }) },
        b: { float: true, pelvis: [0, 0.606, -0.05], rot: [2, 0, 0], neck: [-4, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: grip([0.29, 1.766, 0.03], [0, 1, 0.05], [0, -0.05, 1], { p: [0.7, -0.7, 0.4] }), aR: grip([-0.29, 1.766, 0.03], [0, 1, 0.05], [0, -0.05, 1], { p: [-0.7, -0.7, 0.4] }) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    { id: 'e0405', lib: true, name: 'Développé épaules assis aux haltères', en: 'Dumbbell seated shoulder press', mus: mus(m2('deltM', 1), m2('deltA', 2), m2('triceps', 2), m2('trapSup', 2), m2('trapInf', 2), m2('serr', 2)), cam: { yaw: 35, pitch: 8 },
      props: [...dbs(), fn(() => UPB())],
      poses: {
        a: { float: true, pelvis: [0, 0.607, -0.02], rot: [-8, 0, 0], neck: [4, 0, 0], lL: flatF(0.24, 0.40), lR: flatF(-0.24, 0.40),
          aL: grip([0.36, 1.157, 0.02], [0, 1, 0.05], [0, -0.05, 1], { p: [1, -0.6, 0] }), aR: grip([-0.36, 1.157, 0.02], [0, 1, 0.05], [0, -0.05, 1], { p: [-1, -0.6, 0] }) },
        b: { float: true, pelvis: [0, 0.607, -0.02], rot: [-8, 0, 0], neck: [4, 0, 0], lL: flatF(0.24, 0.40), lR: flatF(-0.24, 0.40),
          aL: grip([0.17, 1.757, -0.06], [0, 1, 0.05], [0, -0.05, 1], { p: [1, -0.2, 0] }), aR: grip([-0.17, 1.757, -0.06], [0, 1, 0.05], [0, -0.05, 1], { p: [-1, -0.2, 0] }) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    { id: 'e2318', lib: true, name: 'Développé épaules à la machine', en: 'Lever shoulder press v. 3', mus: mus(m2('deltA', 1), m2('deltM', 2), m2('pecClav', 2), m2('triceps', 2), m2('trapSup', 2), m2('trapInf', 2), m2('serr', 2)), cam: { yaw: 35, pitch: 8 },
      /* Modèle « Intenza EL04 Shoulder Press » : les deux bras tournent autour de l'axe arrière (y 1,31, z -0,61 dans le modèle). */
      props: [PILE('shoulder', [-0.137, 0, -0.60], came({ bras: 0.40 }), [[-0.64, 0.547, 1.51, -0.33]]), fn(() => [MESH('shoulder', [-0.137, 0, -0.60], { part: 'frame' }), hid(tbox([0, 1.005, -0.27], [0.36, 0.76, 0.07], -10, PAD, { name: 'dossier' }))]),
        fn((C) => { const g = mul(add(C.hand('L').grip, C.hand('R').grip), 0.5); const P = [0, 1.31, -1.21];
          return [ROTM('shoulder', 'bras', [-0.137, 0, -0.60], [0.137, 1.31, -0.61], 'x', angX(g, P) - Math.atan2(-0.395, 1.12), { held: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.691, -0.02], rot: [-8, 0, 0], neck: [4, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: grip([0.41, 1.25, -0.034], [0, 1, 0.05], [0, -0.05, 1], { p: [1, -0.6, 0] }), aR: grip([-0.41, 1.25, -0.034], [0, 1, 0.05], [0, -0.05, 1], { p: [-1, -0.6, 0] }) },
        b: { float: true, pelvis: [0, 0.691, -0.02], rot: [-8, 0, 0], neck: [4, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: grip([0.41, 1.83, -0.153], [0, 1, -0.2], [0, 0.2, 1], { p: [1, -0.2, 0] }), aR: grip([-0.41, 1.83, -0.153], [0, 1, -0.2], [0, 0.2, 1], { p: [-1, -0.2, 0] }) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    { id: 'e0520', lib: true, name: 'Développé alterné au kettlebell', en: 'Kettlebell alternating press', mus: mus(m2('deltM', 1), m2('deltA', 2), m2('triceps', 2), m2('trapSup', 2), m2('trapInf', 2), m2('serr', 2)), cam: { yaw: 30, pitch: 8 },
      props: [kbIn('L'), kbIn('R')],
      poses: {
        a: { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02),
          aL: grip([0.22, 1.40, 0.21], [-0.25, 1, 0.1], [-1, -0.2, 0.3], { p: [0.4, -1, 0.3] }), aR: grip([-0.22, 1.40, 0.21], [0.25, 1, 0.1], [1, -0.2, 0.3], { p: [-0.4, -1, 0.3] }) },
        b: { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02),
          aL: grip([0.22, 2.05, 0.02], [0, 1, 0], [0, 0, 1], { p: [1, -0.2, 0] }), aR: grip([-0.22, 1.40, 0.21], [0.25, 1, 0.1], [1, -0.2, 0.3], { p: [-0.4, -1, 0.3] }) },
        c: { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02),
          aL: grip([0.22, 1.40, 0.21], [-0.25, 1, 0.1], [-1, -0.2, 0.3], { p: [0.4, -1, 0.3] }), aR: grip([-0.22, 2.05, 0.02], [0, 1, 0], [0, 0, 1], { p: [-1, -0.2, 0] }) },
      },
      seq: [['a', 0.3, 1.0], ['b', 0.3, 1.0], ['a', 0.3, 1.0], ['c', 0.3, 1.0]] },

    { id: 'e0552', lib: true, name: 'Épaulé à deux bras au kettlebell', en: 'Kettlebell two arm clean', mus: mus(m2('glute', 1), m2('trapSup', 1), m2('quad', 2), m2('ham', 2), m2('low', 2), m2('deltA', 2), m2('deltM', 2), m2('biceps', 2), m2('brach', 2), m2('brachio', 2)), cam: { yaw: 40, pitch: 8 },
      props: [kbIn('L'), kbIn('R')],
      poses: {
        a: { pelvis: [0, 0.76, -0.22], rot: [50, 0, 0], neck: [-26, 0, 0], lL: flatF(0.30, 0.04, { toe: [0.3, 0, 1], p: [0.7, 0, 1] }), lR: flatF(-0.30, 0.04, { toe: [-0.3, 0, 1], p: [-0.7, 0, 1] }),
          aL: { at: [0.11, 0.56, 0.22], hand: { d: [0, -1, 0], n: [-1, 0, 0] }, p: [0.3, 0, -1] }, aR: { at: [-0.11, 0.56, 0.22], hand: { d: [0, -1, 0], n: [1, 0, 0] }, p: [-0.3, 0, -1] } },
        m: { pelvis: [0, 0.86, -0.06], rot: [14, 0, 0], neck: [-8, 0, 0], lL: flatF(0.30, 0.04, { toe: [0.3, 0, 1], p: [0.7, 0, 1] }), lR: flatF(-0.30, 0.04, { toe: [-0.3, 0, 1], p: [-0.7, 0, 1] }),
          aL: grip([0.14, 0.98, 0.34], [0, -0.2, 1], [-1, 0, 0], { p: [0.5, -1, -0.2] }), aR: grip([-0.14, 0.98, 0.34], [0, -0.2, 1], [1, 0, 0], { p: [-0.5, -1, -0.2] }) },
        b: { pelvis: [0, 0.90, 0], rot: [0, 0, 0], lL: flatF(0.30, 0.04, { toe: [0.3, 0, 1] }), lR: flatF(-0.30, 0.04, { toe: [-0.3, 0, 1] }),
          aL: grip([0.22, 1.40, 0.21], [-0.25, 1, 0.1], [-1, -0.2, 0.3], { p: [0.4, -1, 0.3] }), aR: grip([-0.22, 1.40, 0.21], [0.25, 1, 0.1], [1, -0.2, 0.3], { p: [-0.4, -1, 0.3] }) },
      },
      seq: [['a', 0.3, 0.5], ['m', 0, 0.5], ['b', 0.5, 0.5], ['m', 0, 0.5]] },

    { id: 'e0162', lib: true, interp: 'arc', tendu: 12, name: 'Élévation frontale à la poulie', en: 'Cable front raise', mus: mus(m2('deltA', 1), m2('pecClav', 2), m2('deltM', 2), m2('bicCourt', 2)), cam: { yaw: 50, pitch: 8 },
      /* Référence : barre droite tenue à deux mains, câble de la poulie basse derrière soi qui passe entre les jambes. */
      props: [tower(0, -0.50, 2.2, { hp: 0.31 }), fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip; const m = C.mul(C.add(a, b), 0.5); const u = C.norm(C.sub(a, b));
        return [cyl(C.add(m, C.mul(u, -0.30)), C.add(m, C.mul(u, 0.30)), 0.014, BAR, { held: true, name: 'barre' }), cyl(m, [0, 0.31, -0.42], 0.01, WLJ, { soft: true }), sph([0, 0.31, -0.42], 0.035, POULIE, { name: 'poulie' })]; })],
      poses: {
        a: { pelvis: [0, 0.92, 0], rot: [2, 0, 0], lL: flatF(0.22, 0.02, { toe: [0.25, 0, 1] }), lR: flatF(-0.22, 0.02, { toe: [-0.25, 0, 1] }),
          aL: reach(SH(1), [0.17, 0.76, 0.17], [0, 0, -1], { p: [0.3, 0, -1] }), aR: reach(SH(-1), [-0.17, 0.76, 0.17], [0, 0, -1], { p: [-0.3, 0, -1] }) },
        b: { pelvis: [0, 0.92, 0], rot: [-2, 0, 0], lL: flatF(0.22, 0.02, { toe: [0.25, 0, 1] }), lR: flatF(-0.22, 0.02, { toe: [-0.25, 0, 1] }),
          aL: reach(SH(1), [0.17, 1.44, 0.70], [0, -1, 0], { p: [0.7, -0.3, -0.6] }), aR: reach(SH(-1), [-0.17, 1.44, 0.70], [0, -1, 0], { p: [-0.7, -0.3, -0.6] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e0164', lib: true, interp: 'arc', tendu: 12, name: 'Élévation frontale des épaules à la poulie', en: 'Cable front shoulder raise', mus: mus(m2('deltA', 1), m2('pecClav', 2), m2('deltM', 2), m2('bicCourt', 2)), cam: { yaw: 20, pitch: 8 },
      /* Référence : une poignée dans chaque main, chaque câble vient de la poulie basse du même côté. */
      props: [crossover(1.05, -0.10, 0.31), cableTo('L', [1.00, 0.31, -0.10]), cableTo('R', [-1.00, 0.31, -0.10])],
      poses: {
        a: { pelvis: [0, 0.92, 0], lL: flatF(0.19, 0.02), lR: flatF(-0.19, 0.02),
          aL: reach(SH(1), [0.30, 0.78, 0.10], [-0.5, 0, -1], { p: [0.4, 0, -1] }), aR: reach(SH(-1), [-0.30, 0.78, 0.10], [0.5, 0, -1], { p: [-0.4, 0, -1] }) },
        b: { pelvis: [0, 0.92, 0], lL: flatF(0.19, 0.02), lR: flatF(-0.19, 0.02),
          aL: reach(SH(1), [0.13, 1.44, 0.68], [0, -1, 0], { p: [1, -0.2, 0] }), aR: reach(SH(-1), [-0.13, 1.44, 0.68], [0, -1, 0], { p: [-1, -0.2, 0] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e0178', lib: true, interp: 'arc', tendu: 12, name: 'Élévation latérale à la poulie', en: 'Cable lateral raise', mus: mus(m2('deltM', 1), m2('supra', 2)), cam: { yaw: 10, pitch: 8 },
      /* Référence : vis-à-vis, chaque main tient le câble de la poulie basse du côté opposé ; les câbles se croisent devant le bassin. */
      props: [crossover(1.05, 0.30, 0.31), cableTo('L', [-1.00, 0.31, 0.30]), cableTo('R', [1.00, 0.31, 0.30])],
      poses: {
        a: { pelvis: [0, 0.92, 0], lL: flatF(0.15, 0.02), lR: flatF(-0.15, 0.02),
          aL: reach(SH(1), [0.08, 0.84, 0.36], [0, 0, -1], { p: [1, 0, -0.5] }), aR: reach(SH(-1), [-0.08, 0.84, 0.36], [0, 0, -1], { p: [-1, 0, -0.5] }) },
        b: { pelvis: [0, 0.92, 0], lL: flatF(0.15, 0.02), lR: flatF(-0.15, 0.02),
          aL: reach(SH(1), [0.80, 1.40, 0.06], [0, -1, 0], { p: [0.2, 0.2, -1] }), aR: reach(SH(-1), [-0.80, 1.40, 0.06], [0, -1, 0], { p: [-0.2, 0.2, -1] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'Car_Drivers', lib: true, name: 'Car drivers', en: 'Car drivers', mus: mus(m2('deltA', 1), m2('pecClav', 2), m2('bicCourt', 2)), cam: { yaw: 12, pitch: 8 },
      props: [fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip; const c = C.mul(C.add(a, b), 0.5); const u = C.norm(C.sub(a, b)); const n = C.norm(C.cross(u, [0, 1, 0])); const nn = C.dot(n, [0, 0, 1]) < 0 ? C.mul(n, -1) : n;
        return [cyl(C.add(c, C.mul(nn, -0.018)), C.add(c, C.mul(nn, 0.018)), 0.214, PLATE, { held: true, name: 'disque' }), cyl(C.add(c, C.mul(nn, -0.02)), C.add(c, C.mul(nn, 0.02)), 0.03, BAR, { held: true })]; })],
      poses: (() => { const P = {}; for (const [k, th] of [['a', -40], ['m', 0], ['b', 40]]) { const c = [0, 1.36, 0.56]; const u = [Math.cos(th * D2R), Math.sin(th * D2R), 0]; const up = [-Math.sin(th * D2R), Math.cos(th * D2R), 0];
        P[k] = { pelvis: [0, 0.92, 0], lL: flatF(0.14, 0.02), lR: flatF(-0.14, 0.02),
          aL: grip(add(c, mul(u, 0.228)), norm(add(mul(up, 0.25), [0, 0, 0.8])), mul(u, -1), { p: [1, -0.4, -0.2], close: 0.6 }), aR: grip(sub(c, mul(u, 0.228)), norm(add(mul(up, 0.25), [0, 0, 0.8])), u, { p: [-1, -0.4, -0.2], close: 0.6 }) }; } return P; })(),
      seq: [['a', 0.3, 0.55], ['m', 0, 0.55], ['b', 0.3, 0.55], ['m', 0, 0.55]] },   // passage par le milieu : les mains restent sur le bord du disque

    { id: 'e0356', lib: true, interp: 'arc', tendu: 14, name: 'Élévation latérale unilatérale avec appui à l’haltère', en: 'Dumbbell one arm lateral raise with support', side: true, mus: { deltMR: 1, supraR: 2 }, cam: { yaw: 20, pitch: 8 },
      props: [dbIn('R'), fn(() => [hid(tbox([0.62, 0.62, 0.02], [0.30, 0.95, 0.07], -38, PAD, { name: 'banc' })), hid(box([0.62, 0.15, 0.10], [0.12, 0.30, 0.50], FRAME)), ...ADJ(52, { c: [0.62, 0, 0.037], sy: 1.184 })])],
      poses: {
        a: { pelvis: [0, 0.92, 0], rot: [0, 0, -4], lL: flatF(0.14, 0.02), lR: flatF(-0.14, 0.02),
          aL: grip([0.56, 1.06, -0.20], [0.55, -0.55, -0.3], [0.3, -1, 0.1], { p: [0.3, -0.5, -1], tendu: false }), aR: reach(SH(-1), [-0.26, 0.74, 0.08], [1, 0, 0], { p: [-0.3, 0, -1] }) },
        b: { pelvis: [0, 0.92, 0], rot: [0, 0, -4], lL: flatF(0.14, 0.02), lR: flatF(-0.14, 0.02),
          aL: grip([0.56, 1.06, -0.20], [0.55, -0.55, -0.3], [0.3, -1, 0.1], { p: [0.3, -0.5, -1], tendu: false }), aR: reach(SH(-1), [-0.82, 1.42, 0.06], [0, -1, 0], { p: [-0.2, 0.2, -1] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'External_Rotation_with_Cable', lib: true, interp: 'arc', name: 'Rotation externe à la poulie', en: 'Cable external rotation', side: true, mus: { infraR: 1, deltPR: 2 }, cam: { yaw: -150, pitch: 10 },
      /* Debout de profil, poulie à hauteur du coude du côté gauche ; la main droite tire la poignée vers l'extérieur, coude collé au flanc. */
      props: [tower(0.82, 0.22, 2.2, { hp: 1.08 }), cableTo('R', [0.80, 1.08, 0.28])],
      poses: {
        a: { pelvis: [0, 0.92, 0], lL: flatF(0.15, 0.02), lR: flatF(-0.15, 0.02),
          aL: reach(SH(1), [0.27, 0.74, 0.03], [-1, 0, 0], { p: [0.2, 0, -1] }), aR: grip([-0.05, 1.08, 0.27], [0.57, 0, 0.82], [0.82, 0, -0.57], { p: [-0.3, -1, -0.2] }) },
        b: { pelvis: [0, 0.92, 0], lL: flatF(0.15, 0.02), lR: flatF(-0.15, 0.02),
          aL: reach(SH(1), [0.27, 0.74, 0.03], [-1, 0, 0], { p: [0.2, 0, -1] }), aR: grip([-0.44, 1.08, 0.30], [-0.42, 0, 0.91], [0.91, 0, 0.42], { p: [-0.3, -1, -0.2] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e3237', lib: true, interp: 'arc', tendu: 14, name: 'Élévation latérale à la landmine', en: 'Landmine lateral raise', side: true, mus: { deltMR: 1, supraR: 2 }, cam: { yaw: -10, pitch: 10 },
      props: [fn((C) => { const h = C.hand('R'); const piv = [0.95, 0.04, 0.55]; const d = C.norm(C.sub(h.grip, piv)); const end = C.add(h.grip, C.mul(d, 0.06));
        return [cyl(piv, end, 0.016, BAR, { held: true, name: 'barre' }), cyl(C.add(h.grip, C.mul(d, -0.17)), C.add(h.grip, C.mul(d, -0.13)), 0.12, PLATE, { name: 'disque', held: true }), box([0.95, 0.03, 0.55], [0.22, 0.06, 0.22], SOMBRE, { name: 'socle' })]; })],
      poses: {
        a: { pelvis: [0, 0.92, 0], lL: flatF(0.15, 0.02), lR: flatF(-0.15, 0.02),
          aL: reach(SH(1), [0.27, 0.74, 0.03], [-1, 0, 0], { p: [0.2, 0, -1] }), aR: reach(SH(-1), [-0.04, 0.92, 0.36], [0.6, 0, -0.8], { p: [-0.6, 0, -1] }) },
        b: { pelvis: [0, 0.92, 0], lL: flatF(0.15, 0.02), lR: flatF(-0.15, 0.02),
          aL: reach(SH(1), [0.27, 0.74, 0.03], [-1, 0, 0], { p: [0.2, 0, -1] }), aR: reach(SH(-1), [-0.72, 1.55, 0.14], [0, -1, 0.2], { p: [-0.2, 0.2, -1] }) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.3]] },

    { id: 'e0154', lib: true, interp: 'arc', tendu: 14, name: 'Oiseau croisé à la poulie (vis-à-vis)', en: 'Cable cross-over revers fly', mus: mus(m2('deltP', 1), m2('infra', 2), m2('trapMoy', 2), m2('rhomb', 2)), cam: { yaw: 150, pitch: 22 },
      props: [crossover(1.05, 0.50, 0.31), cableTo('L', [-1.00, 0.31, 0.50]), cableTo('R', [1.00, 0.31, 0.50])],
      poses: {
        a: { pelvis: [0, 0.88, -0.14], rot: [76, 0, 0], neck: [-30, 0, 0], lL: flatF(0.15, 0.02, { p: [0.2, 0, 1] }), lR: flatF(-0.15, 0.02, { p: [-0.2, 0, 1] }),
          aL: grip([-0.05, 0.47, 0.34], [0, -1, 0], [-1, 0, 0], { p: [1, 0.3, 0] }), aR: grip([0.05, 0.58, 0.44], [0, -1, 0], [1, 0, 0], { p: [-1, 0.3, 0] }) },
        b: { pelvis: [0, 0.88, -0.14], rot: [76, 0, 0], neck: [-30, 0, 0], lL: flatF(0.15, 0.02, { p: [0.2, 0, 1] }), lR: flatF(-0.15, 0.02, { p: [-0.2, 0, 1] }),
          aL: grip([0.80, 0.96, 0.36], [1, 0, 0], [0, -1, 0], { p: [0, 1, -0.4] }), aR: grip([-0.80, 0.96, 0.36], [-1, 0, 0], [0, -1, 0], { p: [0, 1, -0.4] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e0191', lib: true, interp: 'arc', name: 'Élévation latérale unilatérale buste penché à la poulie', en: 'Cable one arm lateral bent-over', side: true, mus: { deltPL: 1, trapMoyL: 2, trapInfL: 2, rhombL: 2 }, cam: { yaw: 150, pitch: 22 },
      /* Buste penché, poulie basse du côté droit : le câble passe sous la poitrine jusqu'à la main gauche, la main droite s'appuie sur la cuisse. */
      props: [tower(-0.95, 0.34, 2.2, { hp: 0.31 }), cableTo('L', [-0.87, 0.31, 0.34])],
      poses: (() => { const base = { pelvis: [0, 0.86, -0.16], rot: [74, 0, 0], neck: [-26, 0, 0], lL: flatF(0.16, 0.02, { p: [0.2, 0, 1] }), lR: flatF(-0.16, 0.02, { p: [-0.2, 0, 1] }), aR: { grab: { bone: 'UpperLeg_R', h: 0.82, ang: -20, f: 1, tilt: 1 }, p: [-1, 0, -1] } };
        return { a: Object.assign({}, base, { aL: grip([0.02, 0.50, 0.36], [0, -1, 0], [-1, 0, 0], { tendu: 14, p: [1, 0.3, 0] }) }), b: Object.assign({}, base, { aL: grip([0.80, 0.94, 0.36], [1, 0, 0], [0, -1, 0], { tendu: 14, p: [0, 1, -0.4] }) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e0380', lib: true, interp: 'arc', tendu: 14, name: 'Élévation latérale arrière aux haltères', en: 'Dumbbell rear lateral raise', mus: mus(m2('deltP', 1), m2('deltM', 2), m2('infra', 2), m2('trapMoy', 2), m2('trapInf', 2), m2('rhomb', 2)), cam: { yaw: 150, pitch: 22 },
      props: dbs(),
      poses: {
        a: { pelvis: [0, 0.80, -0.24], rot: [80, 0, 0], neck: [-12, 0, 0], lL: flatF(0.14, 0.04, { p: [0.2, 0, 1] }), lR: flatF(-0.14, 0.04, { p: [-0.2, 0, 1] }),
          aL: grip([0.15, 0.30, 0.24], [0, -1, 0], [-1, 0, 0], { p: [1, 0.3, 0] }), aR: grip([-0.15, 0.30, 0.24], [0, -1, 0], [1, 0, 0], { p: [-1, 0.3, 0] }) },
        b: { pelvis: [0, 0.80, -0.24], rot: [80, 0, 0], neck: [-12, 0, 0], lL: flatF(0.14, 0.04, { p: [0.2, 0, 1] }), lR: flatF(-0.14, 0.04, { p: [-0.2, 0, 1] }),
          aL: grip([0.78, 0.86, 0.20], [1, 0, 0], [0, -1, 0], { p: [0, 1, -0.4] }), aR: grip([-0.78, 0.86, 0.20], [-1, 0, 0], [0, -1, 0], { p: [0, 1, -0.4] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e0379', lib: true, interp: 'arc', tendu: 14, name: 'Élévation latérale arrière aux haltères (tête en appui)', en: 'Dumbbell rear lateral raise (support head)', mus: mus(m2('deltP', 1), m2('deltM', 2), m2('infra', 2), m2('trapMoy', 2), m2('trapInf', 2), m2('rhomb', 2)), cam: { yaw: 140, pitch: 22 },
      props: [...dbs(), fn(() => [hid(tbox([0, 0.655, 0.835], [0.30, 0.80, 0.07], -40, PAD, { name: 'banc' })), hid(box([0, 0.17, 0.98], [0.12, 0.34, 0.46], FRAME)), ...ADJ(50, { c: [0, 0, 0.93], sy: 1.10 })])],
      poses: {
        a: { pelvis: [0, 0.88, -0.20], rot: [78, 0, 0], neck: [-15, 0, 0], lL: flatF(0.13, 0.02, { p: [0.15, 0, 1] }), lR: flatF(-0.13, 0.02, { p: [-0.15, 0, 1] }),
          aL: grip([0.14, 0.42, 0.32], [0, -1, 0], [-1, 0, 0], { p: [1, 0.3, 0] }), aR: grip([-0.14, 0.42, 0.32], [0, -1, 0], [1, 0, 0], { p: [-1, 0.3, 0] }) },
        b: { pelvis: [0, 0.88, -0.20], rot: [78, 0, 0], neck: [-15, 0, 0], lL: flatF(0.13, 0.02, { p: [0.15, 0, 1] }), lR: flatF(-0.13, 0.02, { p: [-0.15, 0, 1] }),
          aL: grip([0.78, 0.92, 0.30], [1, 0, 0], [0, -1, 0], { p: [0, 1, -0.4] }), aR: grip([-0.78, 0.92, 0.30], [-1, 0, 0], [0, -1, 0], { p: [0, 1, -0.4] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'Bent_Over_Dumbbell_Rear_Delt_Raise_With_Head_On_Bench', lib: true, interp: 'arc', tendu: 14, name: 'Oiseau penché aux haltères tête sur banc', en: 'Bent over dumbbell rear delt raise with head on bench', mus: mus(m2('deltP', 1), m2('deltM', 2), m2('infra', 2), m2('trapMoy', 2), m2('trapInf', 2), m2('rhomb', 2)), cam: { yaw: 140, pitch: 22 },
      props: [...dbs(), fn(() => [hid(tbox([0, 0.655, 0.835], [0.30, 0.80, 0.07], -40, PAD, { name: 'banc' })), hid(box([0, 0.17, 0.98], [0.12, 0.34, 0.46], FRAME)), ...ADJ(50, { c: [0, 0, 0.93], sy: 1.10 })])],
      poses: {
        a: { pelvis: [0, 0.88, -0.20], rot: [78, 0, 0], neck: [-15, 0, 0], lL: flatF(0.13, 0.02, { p: [0.15, 0, 1] }), lR: flatF(-0.13, 0.02, { p: [-0.15, 0, 1] }),
          aL: grip([0.14, 0.42, 0.32], [0, -1, 0], [-1, 0, 0], { p: [1, 0.3, 0] }), aR: grip([-0.14, 0.42, 0.32], [0, -1, 0], [1, 0, 0], { p: [-1, 0.3, 0] }) },
        b: { pelvis: [0, 0.88, -0.20], rot: [78, 0, 0], neck: [-15, 0, 0], lL: flatF(0.13, 0.02, { p: [0.15, 0, 1] }), lR: flatF(-0.13, 0.02, { p: [-0.15, 0, 1] }),
          aL: grip([0.78, 0.92, 0.30], [1, 0, 0], [0, -1, 0], { p: [0, 1, -0.4] }), aR: grip([-0.78, 0.92, 0.30], [-1, 0, 0], [0, -1, 0], { p: [0, 1, -0.4] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e0326', lib: true, interp: 'arc', tendu: 14, name: 'Élévation latérale arrière sur banc incliné aux haltères', en: 'Dumbbell incline rear lateral raise', mus: mus(m2('deltP', 1), m2('deltM', 2), m2('infra', 2), m2('trapMoy', 2), m2('trapInf', 2), m2('rhomb', 2)), cam: { yaw: 140, pitch: 25 },
      props: [...dbs(), fn(() => [hid(box([0, 0.18, 0.05], [0.12, 0.36, 0.60], FRAME)), ...ADJ(40, { yaw: 180, c: [0, 0, -0.16], sy: 1.04, noSeat: true })])],
      poses: {
        a: { float: true, pelvis: [0, 0.665, -0.22], rot: [50, 0, 0], neck: [-24, 0, 0], lL: { at: [0.13, 0.15, -0.95], p: [0, -1, 0.3], foot: { toe: [0, -0.35, 0.94], up: [0, 0.94, 0.35] } }, lR: { at: [-0.13, 0.15, -0.95], p: [0, -1, 0.3], foot: { toe: [0, -0.35, 0.94], up: [0, 0.94, 0.35] } },
          aL: grip([0.20, 0.36, 0.17], [0, -1, 0], [-1, 0, 0], { p: [1, 0.3, 0] }), aR: grip([-0.20, 0.36, 0.17], [0, -1, 0], [1, 0, 0], { p: [-1, 0.3, 0] }) },
        b: { float: true, pelvis: [0, 0.665, -0.22], rot: [50, 0, 0], neck: [-24, 0, 0], lL: { at: [0.13, 0.15, -0.95], p: [0, -1, 0.3], foot: { toe: [0, -0.35, 0.94], up: [0, 0.94, 0.35] } }, lR: { at: [-0.13, 0.15, -0.95], p: [0, -1, 0.3], foot: { toe: [0, -0.35, 0.94], up: [0, 0.94, 0.35] } },
          aL: grip([0.80, 0.930, 0.34], [1, 0, 0], [0, -1, 0], { p: [0, 1, -0.4] }), aR: grip([-0.80, 0.930, 0.34], [-1, 0, 0], [0, -1, 0], { p: [0, 1, -0.4] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e0240', lib: true, interp: 'arc', tendu: 14, name: 'Oiseau allongé sur le dos à la poulie', en: 'Cable supine reverse fly', mus: mus(m2('deltP', 1), m2('infra', 2), m2('trapMoy', 2), m2('rhomb', 2)), cam: { yaw: 50, pitch: 25 },
      props: [fn(() => bench(-0.80, 0.13, 0.44)), crossover(0.95, -0.30, 2.05), cableTo('L', [-0.90, 2.05, -0.30]), cableTo('R', [0.90, 2.05, -0.30])],
      poses: {
        a: { float: true, pelvis: [0, 0.605, 0.05], rot: [-90, 0, 0], neck: [8, 0, 0], lL: flatF(0.22, 0.60, { p: [0.2, 1, 0.4] }), lR: flatF(-0.22, 0.60, { p: [-0.2, 1, 0.4] }),
          aL: grip([0.12, 1.22, -0.44], [0, 1, 0], [-1, 0, 0], { p: [1, -0.2, 0] }), aR: grip([-0.12, 1.22, -0.44], [0, 1, 0], [1, 0, 0], { p: [-1, -0.2, 0] }) },
        b: { float: true, pelvis: [0, 0.605, 0.05], rot: [-90, 0, 0], neck: [8, 0, 0], lL: flatF(0.22, 0.60, { p: [0.2, 1, 0.4] }), lR: flatF(-0.22, 0.60, { p: [-0.2, 1, 0.4] }),
          aL: grip([0.80, 0.66, -0.42], [1, 0, 0], [0, 1, 0], { p: [0, -1, 0.3] }), aR: grip([-0.80, 0.66, -0.42], [-1, 0, 0], [0, 1, 0], { p: [0, -1, 0.3] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },
    /* ======================= DOS ======================= */
    { id: 'e1314', lib: true, name: 'Extension du dos sur swiss ball', en: 'Back extension on exercise ball', mus: mus(m2('low', 1), m2('glute', 2), m2('ham', 2)), cam: { yaw: 120, pitch: 30 },
      props: [fn(() => [hid(sph([0, 0.30, 0.04], 0.30, BALL, { name: 'ballon' })), MESH('ballon', [0, 0, 0.04], { s: 0.857 })])],
      poses: {
        a: { float: true, pelvis: [0, 0.74, -0.06], rot: [96, 0, 0], spine: [12, 0, 0], neck: [10, 0, 0],
          lL: { at: [0.13, 0.17, -0.95], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 }, lR: { at: [-0.13, 0.17, -0.95], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 },
          aL: HBH(1), aR: HBH(-1) },
        b: { float: true, pelvis: [0, 0.685, -0.06], rot: [80, 0, 0], spine: [-8, 0, 0], neck: [-14, 0, 0],
          lL: { at: [0.13, 0.17, -0.95], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 }, lR: { at: [-0.13, 0.17, -0.95], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 },
          aL: HBH(1), aR: HBH(-1) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.2]] },

    { id: 'e1335', lib: true, name: 'Extension du dos sur swiss ball, genoux décollés du sol', en: 'Exercise ball back extension with knees off ground', mus: mus(m2('low', 1), m2('glute', 2), m2('ham', 2)), cam: { yaw: 120, pitch: 30 },
      props: [fn(() => [hid(sph([0, 0.30, 0.04], 0.30, BALL, { name: 'ballon' })), MESH('ballon', [0, 0, 0.04], { s: 0.857 })])],
      poses: {
        a: { float: true, pelvis: [0, 0.74, -0.10], rot: [96, 0, 0], spine: [12, 0, 0], neck: [10, 0, 0],
          lL: { at: [0.14, 0.17, -1.00], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 }, lR: { at: [-0.14, 0.17, -1.00], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 },
          aL: HBH(1), aR: HBH(-1) },
        b: { float: true, pelvis: [0, 0.67, -0.10], rot: [78, 0, 0], spine: [-6, 0, 0], neck: [-12, 0, 0],
          lL: { at: [0.14, 0.17, -1.00], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 }, lR: { at: [-0.14, 0.17, -1.00], foot: { toe: [0, -0.72, 0.69], up: [0, 0.69, 0.72] }, toes: 30 },
          aL: HBH(1), aR: HBH(-1) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.2]] },

    { id: 'e0489', lib: true, name: 'Hyperextension (extension lombaire)', en: 'Hyperextension', mus: mus(m2('low', 1), m2('glute', 2), m2('ham', 2)), cam: { yaw: 80, pitch: 10 },
      props: [fn(() => [MESH('hyper', [0, 0, -0.25], { s: 0.9 })])],
      poses: {
        a: { float: true, pelvis: [0, 1.026, -0.056], rot: [128, 0, 0], spine: [10, 0, 0], neck: [8, 0, 0],
          lL: { at: [0.12, 0.296, -0.523], foot: { toe: [0, -0.555, 0.832], up: [0, 0.832, 0.555] } }, lR: { at: [-0.12, 0.296, -0.523], foot: { toe: [0, -0.555, 0.832], up: [0, 0.832, 0.555] } },
          aL: HBH(1), aR: HBH(-1) },
        b: { float: true, pelvis: [0, 1.026, -0.056], rot: [56, 0, 0], spine: [-4, 0, 0], neck: [-6, 0, 0],
          lL: { at: [0.12, 0.296, -0.523], foot: { toe: [0, -0.555, 0.832], up: [0, 0.832, 0.555] } }, lR: { at: [-0.12, 0.296, -0.523], foot: { toe: [0, -0.555, 0.832], up: [0, 0.832, 0.555] } },
          aL: HBH(1), aR: HBH(-1) },
      },
      seq: [['a', 0.3, 1.3], ['b', 0.5, 1.3]] },
    { id: 'e0292', lib: true, sol: 'pieds', name: 'Rowing unilatéral buste penché à l’haltère', en: 'Dumbbell one arm bent-over row', side: true, mus: { latR: 1, grandRondR: 1, deltPR: 1, trapMoyR: 2, rhombR: 2, bicepsR: 2, brachR: 2, brachioR: 2 }, cam: { yaw: -100, pitch: 15 },
      props: [dbIn('R'), fn(() => bench(-0.62, 0.62, 0.38, { x: 0.17 }))],
      poses: {
        a: { float: true, pelvis: [0, 0.91, -0.18], rot: [78, -6, 0], neck: [-20, 0, 0],
          lL: KN(1, { d: [0.02, -1, 0.05], foot: 60, toes: -10 }), lR: flatF(-0.24, -0.12, { p: [-0.3, 0, 1] }),
          aL: { at: [0.20, 0.42, 0.36], hand: 'flat', hdir: [0, 0, 1], p: [0.5, 0, -1] }, aR: grip([-0.20, 0.43, 0.30], [0, -1, 0], [1, 0, 0], { p: [-0.3, 0, -1] }) },
        b: { float: true, pelvis: [0, 0.91, -0.18], rot: [78, -6, 0], neck: [-20, 0, 0],
          lL: KN(1, { d: [0.02, -1, 0.05], foot: 60, toes: -10 }), lR: flatF(-0.24, -0.12, { p: [-0.3, 0, 1] }),
          aL: { at: [0.20, 0.42, 0.36], hand: 'flat', hdir: [0, 0, 1], p: [0.5, 0, -1] }, aR: grip([-0.27, 0.85, 0.02], [0, -1, 0], [1, 0, 0], { p: [-0.2, 1, -0.6] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.1]] },

    { id: 'e0064', lib: true, name: 'Rowing buste penché unilatéral à la barre', en: 'Barbell one arm bent over row', side: true, mus: { latR: 1, grandRondR: 1, deltPR: 1, trapMoyR: 2, rhombR: 2, bicepsR: 2, brachR: 2, brachioR: 2 }, cam: { yaw: -55, pitch: 12 },
      props: [fn((C) => { const h = C.hand('R'); const piv = [-0.50, 0.02, -0.95]; const d = C.norm(C.sub(h.grip, piv)); const e = C.add(h.grip, C.mul(d, 0.10));
        return [cyl(piv, C.add(e, C.mul(d, 0.10)), 0.016, BAR, { held: true, name: 'barre' }), cyl(C.add(e, C.mul(d, 0.0)), C.add(e, C.mul(d, 0.04)), 0.20, PLATE, { name: 'disque' }), cyl(C.add(e, C.mul(d, -0.02)), e, 0.03, BAR, { name: 'barre' })]; })],
      poses: {
        a: { pelvis: [0, 0.86, -0.12], rot: [58, 0, 0], neck: [-22, 0, 0], lL: flatF(0.15, 0.02, { p: [0.2, 0, 1] }), lR: flatF(-0.15, 0.02, { p: [-0.2, 0, 1] }),
          aL: { grab: { bone: 'UpperLeg_L', h: 0.80, ang: 5, f: 1, tilt: 25 }, p: [0.6, 0, -1] }, aR: grip([-0.21, 0.40, 0.36], [0, -1, 0], [1, 0, 0], { p: [-0.3, 0, -1] }) },
        b: { pelvis: [0, 0.86, -0.12], rot: [58, 0, 0], neck: [-22, 0, 0], lL: flatF(0.15, 0.02, { p: [0.2, 0, 1] }), lR: flatF(-0.15, 0.02, { p: [-0.2, 0, 1] }),
          aL: { grab: { bone: 'UpperLeg_L', h: 0.80, ang: 5, f: 1, tilt: 25 }, p: [0.6, 0, -1] }, aR: grip([-0.28, 0.75, 0.10], [0, -1, 0], [1, 0, 0], { p: [-0.2, 1, -0.6] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.1]] },

    { id: 'e0983', lib: true, sol: 'pieds', name: 'Tirage vertical unilatéral à genoux à l’élastique', en: 'Band kneeling one arm pulldown', side: true, mus: { latR: 1, grandRondR: 1, bicepsR: 2, brachR: 2 }, cam: { yaw: 210, pitch: 12 },
      props: [bandTo('R', [-0.325, 2.067, 1.635]), fn(() => [sph([-0.325, 2.067, 1.635], 0.03, WL_CH, { name: 'ancrage' })])],
      // épaule, coude et main droite dans un même plan parallèle au dos ; ancrage dans ce plan
      poses: {
        a: { pelvis: [0, 0.504, -0.05], rot: [50, 0, 0], neck: [-14, 0, 0], lL: KS(1), lR: flatF(-0.17, 0.48, { p: [-0.2, 0, 1] }),
          aL: { grab: { bone: 'UpperLeg_L', h: 0.30, ang: 30, f: 1, tilt: 25 }, p: [0.8, 0, -0.5] }, aR: grip([-0.229, 1.257, 0.79], [-0.065, 0.679, 0.732], [0.705, -0.488, 0.515], { p: [-0.958, -0.195, -0.211] }) },
        b: { pelvis: [0, 0.504, -0.05], rot: [50, 0, 0], neck: [-14, 0, 0], lL: KS(1), lR: flatF(-0.17, 0.48, { p: [-0.2, 0, 1] }),
          aL: { grab: { bone: 'UpperLeg_L', h: 0.30, ang: 30, f: 1, tilt: 25 }, p: [0.8, 0, -0.5] }, aR: grip([-0.358, 0.895, 0.401], [0.031, 0.68, 0.733], [0.707, -0.534, 0.465], { p: [-0.958, -0.195, -0.211] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.1]] },

    { id: 'e0238', lib: true, interp: 'arc', tendu: 14, name: 'Tirage bras tendus à la poulie', en: 'Cable straight arm pulldown', mus: mus(m2('lat', 1), m2('grandRond', 2), m2('triLong', 2)), cam: { yaw: 120, pitch: 10 },
      props: [tower(0, 0.85, 2.3, { w: 0.6, hp: 2.15 }), fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip; const m = C.mul(C.add(a, b), 0.5); const u = C.norm(C.sub(a, b));
        return [cyl(C.add(m, C.mul(u, -0.33)), C.add(m, C.mul(u, 0.33)), 0.014, BAR, { held: true, name: 'barre' }), cyl(m, [0, 2.15, 0.75], 0.01, WLJ, { soft: true }), sph([0, 2.15, 0.75], 0.04, POULIE, { name: 'poulie' })]; })],
      poses: {
        a: { pelvis: [0, 0.91, -0.05], rot: [16, 0, 0], neck: [-6, 0, 0], lL: flatF(0.14, -0.02), lR: flatF(-0.14, -0.02),
          aL: grip([0.24, 1.55, 0.60], [0, 0.75, 0.66], [0, -1, 0.8], { p: [1, 0, 0] }), aR: grip([-0.24, 1.55, 0.60], [0, 0.75, 0.66], [0, -1, 0.8], { p: [-1, 0, 0] }) },
        b: { pelvis: [0, 0.91, -0.05], rot: [16, 0, 0], neck: [-6, 0, 0], lL: flatF(0.14, -0.02), lR: flatF(-0.14, -0.02),
          aL: grip([0.24, 0.86, 0.26], [0, -0.9, 0.4], [0, -0.4, -1], { p: [1, 0, -0.3] }), aR: grip([-0.24, 0.86, 0.26], [0, -0.9, 0.4], [0, -0.4, -1], { p: [-1, 0, -0.3] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.1]] },

    { id: 'e0150', lib: true, name: 'Tirage vertical à la barre, poulie haute', en: 'Cable bar lateral pulldown', mus: mus(m2('lat', 1), m2('grandRond', 2), m2('biceps', 2), m2('brach', 2)), cam: { yaw: 200, pitch: 10 },
      props: [PILE('lat', [0, 0, 0.40], (C, pr) => [tire(C, pr, [0, 2.07, 0.103])], [[0, 0.528, 2.07, 0.50]]), fn(() => [MESH('lat', [0, 0, 0.40], { part: 'frame' }), MESH('lat', [0, 0.11, 0.40], { part: 'genoux' }), hid(box([0, 0.44, -0.01], [0.26, 0.07, 0.47], PAD, { name: 'siège' }))]), fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip; const m = C.mul(C.add(a, b), 0.5); const u = C.norm(C.sub(a, b));
        return [cyl(C.add(m, C.mul(u, -0.60)), C.add(m, C.mul(u, 0.60)), 0.014, BAR, { held: true, name: 'barre' }), cyl(m, [0, 2.07, 0.103], 0.01, WLJ, { soft: true })]; })],
      poses: {   // 0.11.2 : bassin 9 mm plus haut, les cuisses passent au-dessus du bord avant de la sellette (machine Forma)
        a: { float: true, pelvis: [0, 0.641, 0.000], rot: [-6, 0, 0], neck: [6, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: grip([0.45, 1.906, 0.16], [0, 1, 0.1], [0, -0.1, 1], { p: [1, 0, -0.3] }), aR: grip([-0.45, 1.906, 0.16], [0, 1, 0.1], [0, -0.1, 1], { p: [-1, 0, -0.3] }) },
        b: { float: true, pelvis: [0, 0.641, 0.000], rot: [-10, 0, 0], neck: [10, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: grip([0.42, 1.326, 0.20], [0, 1, 0.1], [0, -0.1, 1], { p: [1, -0.8, -0.3] }), aR: grip([-0.42, 1.326, 0.20], [0, 1, 0.1], [0, -0.1, 1], { p: [-1, -0.8, -0.3] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.1]] },

    { id: 'e1325', lib: true, name: 'Tirage nuque prise large à la poulie', en: 'Cable wide grip rear pulldown behind neck', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('biceps', 2), m2('brach', 2), m2('brachio', 2), m2('rhomb', 2), m2('trapInf', 2)), cam: { yaw: 200, pitch: 10 },
      props: [PILE('lat', [0, 0, 0.40], (C, pr) => [tire(C, pr, [0, 2.07, 0.103])], [[0, 0.528, 2.07, 0.50]]), fn(() => [MESH('lat', [0, 0, 0.40], { part: 'frame' }), MESH('lat', [0, 0.11, 0.40], { part: 'genoux' }), hid(box([0, 0.44, -0.01], [0.26, 0.07, 0.47], WL_VI, { name: 'siège' }))]), fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip; const m = C.mul(C.add(a, b), 0.5); const u = C.norm(C.sub(a, b));
        return [cyl(C.add(m, C.mul(u, -0.62)), C.add(m, C.mul(u, 0.62)), 0.014, BAR, { held: true, name: 'barre' }), cyl(m, [0, 2.07, 0.103], 0.01, WLJ, { soft: true })]; })],
      /* Buste et tête penchés en avant : la barre et son câble descendent derrière la tête sans la toucher. */
      poses: {
        a: { float: true, pelvis: [0, 0.65, 0.000], rot: [16, 0, 0], neck: [10, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: grip([0.5, 1.72, 0.05], [0.3, 1, -0.05], [0, 0.05, 1], { p: [1, 0, -0.3] }), aR: grip([-0.5, 1.72, 0.05], [-0.3, 1, -0.05], [0, 0.05, 1], { p: [-1, 0, -0.3] }) },
        b: { float: true, pelvis: [0, 0.65, 0.000], rot: [16, 0, 0], neck: [14, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42),
          aL: grip([0.46, 1.25, -0.02], [0, 1, 0], [0, 0, 1], { p: [1, -0.8, -0.2] }), aR: grip([-0.46, 1.25, -0.02], [0, 1, 0], [0, 0, 1], { p: [-1, -0.8, -0.2] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.1]] },

    { id: 'e2616', lib: true, name: 'Tirage vertical à la poignée en V', en: 'Cable lateral pulldown with v-bar', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('biceps', 2), m2('brach', 2), m2('brachio', 2), m2('rhomb', 2), m2('trapMoy', 2), m2('deltP', 2)), cam: { yaw: 200, pitch: 10 },
      props: [PILE('lat', [0, 0, 0.40], (C, pr) => [tire(C, pr, [0, 2.07, 0.103])], [[0, 0.528, 2.07, 0.50]]), fn(() => [MESH('lat', [0, 0, 0.40], { part: 'frame' }), MESH('lat', [0, 0.11, 0.40], { part: 'genoux' }), hid(box([0, 0.44, -0.01], [0.26, 0.07, 0.47], WL_VI, { name: 'siège' }))]), fn((C) => { const a = C.hand('L'), b = C.hand('R'); const m = C.mul(C.add(a.grip, b.grip), 0.5); const tip = C.add(m, C.mul(C.norm(C.sub([0, 2.07, 0.103], m)), 0.12));
        return [...[a, b].flatMap((h) => [cyl(C.add(h.grip, C.mul(h.across, 0.06)), C.add(h.grip, C.mul(h.across, -0.06)), 0.015, SOMBRE, { held: true, name: 'poignée' }), cyl(h.grip, tip, 0.012, BAR, { held: true })]), cyl(tip, [0, 2.07, 0.103], 0.01, WLJ, { soft: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.641, 0.000], rot: [-2, 0, 0], neck: [2, 0, 0], lL: flatF(0.22, 0.40), lR: flatF(-0.22, 0.40),
          aL: grip([0.07, 1.73, 0.14], [0, 1, 0.1], [-1, 0, 0], { p: [0.6, -0.3, 0.8] }), aR: grip([-0.07, 1.73, 0.14], [0, 1, 0.1], [1, 0, 0], { p: [-0.6, -0.3, 0.8] }) },
        b: { float: true, pelvis: [0, 0.641, 0.000], rot: [-14, 0, 0], neck: [10, 0, 0], lL: flatF(0.22, 0.40), lR: flatF(-0.22, 0.40),
          aL: grip([0.07, 1.2, 0.17], [0, 1, 0.15], [-1, 0, 0], { p: [0.8, -1, -0.4] }), aR: grip([-0.07, 1.2, 0.17], [0, 1, 0.15], [1, 0, 0], { p: [-0.8, -1, -0.4] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.1]] },

    { id: 'e0214', lib: true, name: 'Rowing assis unilatéral alterné à la poulie', en: 'Cable seated one arm alternate row', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('deltP', 2), m2('biceps', 2), m2('brachio', 2), m2('trapMoy', 2), m2('rhomb', 2)), cam: { yaw: 230, pitch: 10 },
      props: [fn(() => bench(-1.10, 0.20, 0.45)), tower(0, 1.75, 2.1, { w: 0.6, hp: 1.05 }), cableTo('L', [0.10, 1.05, 1.62]), cableTo('R', [-0.10, 1.05, 1.62])],
      poses: {
        r: { float: true, pelvis: [0, 0.606, 0.0], rot: [0, 0, 0], lL: flatF(0.20, 0.45), lR: flatF(-0.20, 0.45),
          aL: grip([0.18, 1.08, 0.62], [-0.03, 0.01, 1], [-1, 0, -0.03], { p: [1, -0.4, 0] }), aR: grip([-0.18, 1.08, 0.62], [0.03, 0.01, 1], [1, 0, -0.03], { p: [-1, -0.4, 0] }) },
        a: { float: true, pelvis: [0, 0.606, 0.0], rot: [0, 0, 0], lL: flatF(0.20, 0.45), lR: flatF(-0.20, 0.45),
          aL: grip([0.18, 1.08, 0.62], [-0.03, 0.01, 1], [-1, 0, -0.03], { p: [1, -0.4, 0] }), aR: grip([-0.20, 1.02, 0.18], [0.72, -0.13, 0.69], [0.7, 0.14, -0.7], { p: [-0.4, 0.3, -1] }) },
        b: { float: true, pelvis: [0, 0.606, 0.0], rot: [0, 0, 0], lL: flatF(0.20, 0.45), lR: flatF(-0.20, 0.45),
          aL: grip([0.20, 1.02, 0.18], [-0.72, -0.13, 0.69], [-0.7, 0.14, -0.7], { p: [0.4, 0.3, -1] }), aR: grip([-0.18, 1.08, 0.62], [0.03, 0.01, 1], [1, 0, -0.03], { p: [-1, -0.4, 0] }) },
      },
      seq: [['r', 0.4, 1.2], ['b', 0.4, 1.2], ['r', 0.4, 1.2], ['a', 0.4, 1.2]] },   // un bras après l'autre : chaque bras revient au repos avant que l'autre parte

    { id: 'e0861', lib: true, interp: 'fk', name: 'Tirage horizontal assis à la poulie', en: 'Cable seated row', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('deltP', 2), m2('biceps', 2), m2('brachio', 2), m2('trapMoy', 2), m2('rhomb', 2)), cam: { yaw: 230, pitch: 10 },
      props: [PILE('rowc', [0, 0, 0.66], (C, pr) => [tire(C, pr, [0, 0.585, 1.205])], [[0, 0.528, 2.07, 0.98]]), fn(() => [MESH('rowc', [0, 0, 0.66], { part: 'frame' }), hid(box([0, 0.475, -0.14], [0.26, 0.07, 0.77], PAD, { name: 'banc' }))]),
        fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip; const m = C.mul(C.add(a, b), 0.5); const fw = C.norm(C.sub([0, 0.585, 1.205], m)); const tip = C.add(m, C.mul(fw, 0.12));
          return [cyl(C.add(a, C.mul(C.hand('L').across, 0.06)), C.add(a, C.mul(C.hand('L').across, -0.06)), 0.015, SOMBRE, { held: true, name: 'poignée' }), cyl(C.add(b, C.mul(C.hand('R').across, 0.06)), C.add(b, C.mul(C.hand('R').across, -0.06)), 0.015, SOMBRE, { held: true, name: 'poignée' }),
            cyl(a, tip, 0.012, BAR, { held: true }), cyl(b, tip, 0.012, BAR, { held: true }), cyl(tip, [0, 0.585, 1.205], 0.01, WLJ, { soft: true })]; })],
      /* 0.19.0 (retour du propriétaire) : bras tendus vers la poulie au départ, poignée contre le ventre à l'arrivée, coudes derrière le tronc, semelles contre les cales. */
      poses: {
        a: { float: true, pelvis: [0, 0.666, -0.040], rot: [38, 0, 0], neck: [-20, 0, 0],
          lL: { at: [0.13, 0.261, 0.632], foot: { toe: [0, 0.887, 0.462], up: [0, 0.462, -0.887] }, p: [0.2, 1, 0] }, lR: { at: [-0.13, 0.261, 0.632], foot: { toe: [0, 0.887, 0.462], up: [0, 0.462, -0.887] }, p: [-0.2, 1, 0] },
          aL: grip([0.08, 0.79, 0.87], [0, -0.35, 1], [-1, 0, 0], { p: [0.3, -1, -0.2] }), aR: grip([-0.08, 0.79, 0.87], [0, -0.35, 1], [1, 0, 0], { p: [-0.3, -1, -0.2] }) },
        b: { float: true, pelvis: [0, 0.666, -0.040], rot: [-8, 0, 0], neck: [6, 0, 0],
          lL: { at: [0.13, 0.261, 0.632], foot: { toe: [0, 0.887, 0.462], up: [0, 0.462, -0.887] }, p: [0.2, 1, 0] }, lR: { at: [-0.13, 0.261, 0.632], foot: { toe: [0, 0.887, 0.462], up: [0, 0.462, -0.887] }, p: [-0.2, 1, 0] },
          aL: grip([0.08, 0.86, 0.15], [0, -0.27, 1], [-1, 0, 0], { p: [0.6, -0.4, -1] }), aR: grip([-0.08, 0.86, 0.15], [0, -0.27, 1], [1, 0, 0], { p: [-0.6, -0.4, -1] }) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.2]] },

    { id: 'e0218', lib: true, interp: 'fk', name: 'Tirage horizontal prise large assis à la poulie', en: 'Cable seated wide-grip row', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('deltP', 1), m2('infra', 1), m2('biceps', 2), m2('brach', 2), m2('brachio', 2), m2('trapMoy', 2), m2('rhomb', 2)), cam: { yaw: 230, pitch: 10 },
      props: [PILE('rowc', [0, 0, 0.66], (C, pr) => [tire(C, pr, [0, 0.585, 1.205])], [[0, 0.528, 2.07, 0.98]]), fn(() => [MESH('rowc', [0, 0, 0.66], { part: 'frame' }), hid(box([0, 0.475, -0.14], [0.26, 0.07, 0.77], WL_VI, { name: 'banc' }))]),
        fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip; const m = C.mul(C.add(a, b), 0.5); const u = C.norm(C.sub(a, b));
          return [cyl(C.add(m, C.mul(u, -0.50)), C.add(m, C.mul(u, 0.50)), 0.014, BAR, { held: true, name: 'barre' }), cyl(m, [0, 0.585, 1.205], 0.01, WLJ, { soft: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.666, -0.040], rot: [22, 0, 0], neck: [-12, 0, 0],
          lL: { at: [0.13, 0.261, 0.632], foot: { toe: [0, 0.887, 0.462], up: [0, 0.462, -0.887] }, p: [0.2, 1, 0] }, lR: { at: [-0.13, 0.261, 0.632], foot: { toe: [0, 0.887, 0.462], up: [0, 0.462, -0.887] }, p: [-0.2, 1, 0] },
          aL: grip([0.4, 0.84, 0.76], [0.1, -0.2, 1], [0, -1, -0.2], { p: [1, 0, -0.2] }), aR: grip([-0.4, 0.84, 0.76], [-0.1, -0.2, 1], [0, -1, -0.2], { p: [-1, 0, -0.2] }) },
        b: { float: true, pelvis: [0, 0.666, -0.040], rot: [-6, 0, 0], neck: [4, 0, 0],
          lL: { at: [0.13, 0.261, 0.632], foot: { toe: [0, 0.887, 0.462], up: [0, 0.462, -0.887] }, p: [0.2, 1, 0] }, lR: { at: [-0.13, 0.261, 0.632], foot: { toe: [0, 0.887, 0.462], up: [0, 0.462, -0.887] }, p: [-0.2, 1, 0] },
          aL: grip([0.4, 0.97, 0.12], [-0.2, -0.1, 1], [0, -1, -0.1], { p: [1, 0.1, -0.7] }), aR: grip([-0.4, 0.97, 0.12], [0.2, -0.1, 1], [0, -1, -0.1], { p: [-1, 0.1, -0.7] }) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.2]] },

    { id: 'e0571', lib: true, name: 'Tirage horizontal assis prise serrée alterné à la machine', en: 'Lever alternating narrow grip seated row', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('deltP', 2), m2('biceps', 2), m2('brachio', 2), m2('trapMoy', 2), m2('rhomb', 2)), cam: { yaw: 230, pitch: 12 },
      props: [fn(() => [MESH('row', [0, 0, 0], { part: 'frame' })]),
        /* Modèle « Seated Row Machine » (louis_l2y, CC BY 4.0) : chaque bras tourne autour de son axe bas (y 0,354, z 0,331) et suit la main qui tire. */
        fn((C) => ['L', 'R'].map((sd) => ROTM('row', 'levier' + sd, [0, 0, 0], [0, 0.354, 0.331], 'x', angX(C.hand(sd).grip, [0, 0.354, 0.331]) - 1.4029, { held: true })))],
      poses: {
        r: { float: true, pelvis: [0, 1.054, -0.588], rot: [17, 0, 0], neck: [-12, 0, 0], lL: { at: [0.075, 0.405, -0.24], p: [0.6, 0.3, 1], foot: { toe: [0.1, -0.25, 1], up: [0, 1, 0.25] } }, lR: { at: [-0.075, 0.405, -0.24], p: [-0.6, 0.3, 1], foot: { toe: [-0.1, -0.25, 1], up: [0, 1, 0.25] } }, aL: grip([0.091, 1.474, 0.174], [-0.21, -0.04, 0.98], [-0.97, -0.09, -0.21], { p: [1, -0.6, -0.3] }), aR: grip([-0.091, 1.474, 0.174], [0.21, -0.04, 0.98], [0.97, -0.09, -0.21], { p: [-1, -0.6, -0.3] }) },
        a: { float: true, pelvis: [0, 1.054, -0.588], rot: [17, 0, 0], neck: [-12, 0, 0], lL: { at: [0.075, 0.405, -0.24], p: [0.6, 0.3, 1], foot: { toe: [0.1, -0.25, 1], up: [0, 1, 0.25] } }, lR: { at: [-0.075, 0.405, -0.24], p: [-0.6, 0.3, 1], foot: { toe: [-0.1, -0.25, 1], up: [0, 1, 0.25] } }, aL: grip([0.091, 1.474, 0.174], [-0.21, -0.04, 0.98], [-0.97, -0.09, -0.21], { p: [1, -0.6, -0.3] }), aR: grip([-0.091, 1.403, -0.093], [0.71, 0.31, 0.63], [0.7, -0.41, -0.59], { p: [-1, -0.6, -0.3] }) },
        b: { float: true, pelvis: [0, 1.054, -0.588], rot: [17, 0, 0], neck: [-12, 0, 0], lL: { at: [0.075, 0.405, -0.24], p: [0.6, 0.3, 1], foot: { toe: [0.1, -0.25, 1], up: [0, 1, 0.25] } }, lR: { at: [-0.075, 0.405, -0.24], p: [-0.6, 0.3, 1], foot: { toe: [-0.1, -0.25, 1], up: [0, 1, 0.25] } }, aL: grip([0.091, 1.403, -0.093], [-0.71, 0.31, 0.63], [-0.7, -0.41, -0.59], { p: [1, -0.6, -0.3] }), aR: grip([-0.091, 1.474, 0.174], [0.21, -0.04, 0.98], [0.97, -0.09, -0.21], { p: [-1, -0.6, -0.3] }) },
      },
      seq: [['r', 0.4, 1.2], ['b', 0.4, 1.2], ['r', 0.4, 1.2], ['a', 0.4, 1.2]] },   // un bras après l'autre : chaque bras revient au repos avant que l'autre parte

    { id: 'e0499', lib: true, name: 'Rowing inversé (traction australienne)', en: 'Inverted row', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('deltP', 2), m2('biceps', 2), m2('brach', 2), m2('brachio', 2), m2('trapMoy', 2), m2('rhomb', 2)), cam: { yaw: 70, pitch: 10 },
      props: [fn(() => [cyl([-0.75, 1.08, -0.33], [0.75, 1.08, -0.33], 0.016, BAR, { held: true, name: 'barre' }), MESH('cage', [0, 0, -0.122], { s: [1.94, 1.74, 0.5] })])],
      poses: {
        a: { float: true, pelvis: [0, 0.33, 0.12], rot: [-75, 0, 0], neck: [10, 0, 0],
          lL: { at: [0.11, 0.10, 0.95], foot: { toe: [0, 0.7, 0.7], up: [0, 0.7, -0.7] } }, lR: { at: [-0.11, 0.10, 0.95], foot: { toe: [0, 0.7, 0.7], up: [0, 0.7, -0.7] } },
          aL: grip([0.40, 1.08, -0.33], [0, 1, 0], [0, 0, 1], { p: [1, 0, 0.2] }), aR: grip([-0.40, 1.08, -0.33], [0, 1, 0], [0, 0, 1], { p: [-1, 0, 0.2] }) },
        b: { float: true, pelvis: [0, 0.56, 0.24], rot: [-57, 0, 0], neck: [-6, 0, 0],
          lL: { at: [0.11, 0.10, 0.95], foot: { toe: [0, 0.7, 0.7], up: [0, 0.7, -0.7] } }, lR: { at: [-0.11, 0.10, 0.95], foot: { toe: [0, 0.7, 0.7], up: [0, 0.7, -0.7] } },
          aL: grip([0.40, 1.08, -0.33], [0, 1, 0], [0, 0, 1], { p: [1, -0.6, 0.6] }), aR: grip([-0.40, 1.08, -0.33], [0, 1, 0], [0, 0, 1], { p: [-1, -0.6, 0.6] }) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.2]] },

    { id: 'e0017', lib: true, name: 'Traction assistée', en: 'Assisted pull-up', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('trapMoy', 2), m2('trapInf', 2), m2('rhomb', 2), m2('biceps', 2), m2('brach', 2)), cam: { yaw: 200, pitch: 8 },
      /* Assistance : la pile descend quand le corps (et le plateau) monte. */
      props: [PILE('chin', [0, 0, 0.30], came({ plateau: 0.40 }), [[0, 0.547, 1.50, 0.75]], 0.94), fn(() => [MESH('chin', [0, 0, 0.30], { part: 'frame', s: 0.94, held: true })]),
        /* Modèle « Intenza DL12 Assisted Chin/Dip » : le plateau des genoux tourne autour de son axe (y 0,975, z -0,124 dans le modèle). */
        fn((C) => { const K = C.mul(C.add(C.bone('LowerLeg_L').at([0, -0.08, 0.06]), C.bone('LowerLeg_R').at([0, -0.08, 0.06])), 0.5); const P = [0, 0.975 * 0.94, 0.30 - 0.124 * 0.94];
          const r = 0.391 * 0.94; const a = Math.PI - Math.asin(Math.max(-1, Math.min(1, (K[1] - P[1]) / r))) - Math.atan2(0.085, -0.382);   // le plateau suit la hauteur des genoux
          return [ROTM('chin', 'plateau', [0, 0, 0.30], [0, 0.975, -0.124], 'x', a, { s: 0.94, nocheck: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 1.14, -0.02], rot: [-4, 0, 0], neck: [-6, 0, 0],
          lL: { db: [0.08, -1, 0.05], eb: [0.02, 0, -1], foot: 30 }, lR: { db: [-0.08, -1, 0.05], eb: [-0.02, 0, -1], foot: 30 },
          aL: grip([0.42, 2.16, 0.02], [0, 1, 0], [-1, 0, 0], { p: [1, 0, -0.3] }), aR: grip([-0.42, 2.16, 0.02], [0, 1, 0], [1, 0, 0], { p: [-1, 0, -0.3] }) },
        b: { float: true, pelvis: [0, 1.55, -0.06], rot: [-8, 0, 0], neck: [-14, 0, 0],
          lL: { db: [0.08, -1, 0.05], eb: [0.02, 0, -1], foot: 30 }, lR: { db: [-0.08, -1, 0.05], eb: [-0.02, 0, -1], foot: 30 },
          aL: grip([0.42, 2.16, 0.02], [0, 1, 0], [-1, 0, 0], { p: [1, -0.6, -0.5] }), aR: grip([-0.42, 2.16, 0.02], [0, 1, 0], [1, 0, 0], { p: [-1, -0.6, -0.5] }) },
      },
      seq: [['a', 0.4, 1.3], ['b', 0.4, 1.3]] },
    /* ======================= BRAS ======================= */
    { id: 'e0447', lib: true, interp: 'fk', name: 'Curl à la barre EZ', en: 'Ez barbell curl', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 1), m2('brachio', 2), m2('flex', 2)), cam: { yaw: 35, pitch: 8 },
      props: [barbell({ half: 0.62, plate: 0.17, pin: 0.48, pw: 0.05 })],
      poses: (() => { const base = { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02) }; const U = { u: [0.18, -1, 0.18] };
        return { a: Object.assign({}, base, { aL: curlB(1, 22, U), aR: curlB(-1, 22, U) }), b: Object.assign({}, base, { aL: curlB(1, 135, U), aR: curlB(-1, 135, U) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    { id: 'e0391', lib: true, interp: 'fk', name: 'Curl assis aux haltères', en: 'Dumbbell seated curl', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 1), m2('brachio', 2), m2('flex', 2)), cam: { yaw: 35, pitch: 8 },
      props: [...dbs(), fn(() => bench(-0.90, 0.15, 0.45))],
      poses: (() => { const base = { float: true, pelvis: [0, 0.606, -0.02], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42) }; const U = { u: [0.30, -1, -0.02], carry: 0.15 };
        return { a: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 8, U) }), b: Object.assign({}, base, { aL: curlB(1, 135, U), aR: curlB(-1, 135, U) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    { id: 'e1677', lib: true, interp: 'fk', name: 'Curl biceps assis aux haltères', en: 'Dumbbell seated bicep curl', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 1), m2('brachio', 2), m2('flex', 2)), cam: { yaw: 30, pitch: 8 },
      props: [...dbs(), fn(() => UPB())],
      poses: (() => { const base = { float: true, pelvis: [0, 0.610, -0.02], rot: [-8, 0, 0], neck: [4, 0, 0], lL: flatF(0.24, 0.40), lR: flatF(-0.24, 0.40) }; const U = { u: [0.30, -1, -0.02], carry: 0.15 };
        return { a: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 8, U) }), b: Object.assign({}, base, { aL: curlB(1, 135, U), aR: curlB(-1, 135, U) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    { id: 'e1648', lib: true, interp: 'fk', name: 'Curl marteau alterné assis aux haltères', en: 'Dumbbell alternate seated hammer curl', mus: mus(m2('brachio', 1), m2('biceps', 2), m2('brach', 2), m2('ext', 2)), cam: { yaw: 30, pitch: 8 },
      props: [...dbs(), fn(() => UPB())],
      poses: (() => { const U = { u: [0.36, -1, -0.02], carry: 0.30, palm: 'neutre' };
        const base = { float: true, pelvis: [0, 0.610, -0.02], rot: [-8, 0, 0], neck: [4, 0, 0], lL: flatF(0.24, 0.40), lR: flatF(-0.24, 0.40) };
        return { a: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 8, U) }), b: Object.assign({}, base, { aL: curlB(1, 135, U), aR: curlB(-1, 8, U) }), c: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 135, U) }) }; })(),
      seq: [['a', 0.4, 1.3], ['b', 0.4, 1.3], ['a', 0.4, 1.3], ['c', 0.4, 1.3]] },   // un bras après l'autre : chaque bras revient en bas avant que l'autre monte

    { id: 'e0313', lib: true, interp: 'fk', name: 'Curl marteau aux haltères', en: 'Dumbbell hammer curl', mus: mus(m2('brachio', 1), m2('biceps', 2), m2('brach', 2), m2('ext', 2)), cam: { yaw: 30, pitch: 8 },
      props: dbs(),
      poses: (() => { const base = { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02) }; const U = { u: [0.30, -1, 0.02], carry: 0.30, palm: 'neutre' };
        return { a: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 8, U) }), b: Object.assign({}, base, { aL: curlB(1, 135, U), aR: curlB(-1, 135, U) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    { id: 'e0298', lib: true, interp: 'fk', name: 'Curl marteau croisé aux haltères', en: 'Dumbbell cross body hammer curl', mus: mus(m2('brachio', 1), m2('biceps', 2), m2('brach', 2), m2('ext', 2)), cam: { yaw: 30, pitch: 8 },
      props: dbs(),
      poses: (() => { const base = { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02) }; const U = { u: [0.30, -1, 0.02], carry: 0.30, palm: 'neutre' };
        /* croisé : bras un peu en avant, l'avant-bras plie dans un plan tourné de A vers l'épaule opposée (main au milieu du buste en haut), pouce en haut, paume vers le buste */
        const A = 50 * D2R;
        const xb = (s, th) => { const t = th * D2R, ud = norm([0, -1, 0.02]), w = norm([-s * Math.sin(A), 0, Math.cos(A)]);
          const f = norm(add(add(mul(ud, Math.cos(t)), mul(w, Math.sin(t))), [s * 0.30 * Math.max(0, Math.cos(t)), 0, 0]));
          return curlB(s, th, Object.assign({}, U, { u: [0.10, -1, 0.20], x: { eb: f, hand: { db: f, nb: ortho([-s * Math.cos(A), 0, -Math.sin(A)], f) } } })); };
        return { a: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 8, U) }), b: Object.assign({}, base, { aL: xb(1, 135), aR: curlB(-1, 8, U) }), c: Object.assign({}, base, { aL: curlB(1, 8, U), aR: xb(-1, 135) }) }; })(),
      seq: [['a', 0.4, 1.3], ['b', 0.4, 1.3], ['a', 0.4, 1.3], ['c', 0.4, 1.3]] },   // un bras après l'autre

    { id: 'e3547', lib: true, interp: 'fk', name: 'Curl biceps puis développé épaules assis aux haltères', en: 'Dumbbell seated biceps curl to shoulder press', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 2), m2('brachio', 2), m2('deltM', 2), m2('deltA', 2), m2('triceps', 2)), cam: { yaw: 30, pitch: 8 },
      props: [...dbs(), fn(() => UPB())],
      poses: (() => { const base = { float: true, pelvis: [0, 0.618, -0.02], rot: [-8, 0, 0], neck: [4, 0, 0], lL: flatF(0.24, 0.42), lR: flatF(-0.24, 0.42) }; const U = { u: [0.30, -1, -0.02], carry: 0.15 };
        /* développé : bras écartés, avant-bras verticaux, paumes vers l'avant (directions dans le repère du thorax) */
        const pr = (s, up) => ({ db: norm([s * (up ? 0.45 : 0.98), up ? 0.89 : -0.12, 0.05]), eb: norm([s * (up ? -0.12 : 0), 1, 0.04]), hand: { db: norm([s * (up ? -0.12 : 0), 1, 0.04]), nb: [0, 0, 1] }, close: 1 });
        return { a: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 8, U) }), m: Object.assign({}, base, { aL: curlB(1, 135, U), aR: curlB(-1, 135, U) }),
          r: Object.assign({}, base, { aL: pr(1, false), aR: pr(-1, false) }), b: Object.assign({}, base, { aL: pr(1, true), aR: pr(-1, true) }) }; })(),
      seq: [['a', 0.2, 0.9], ['m', 0.1, 0.6], ['r', 0, 0.6], ['b', 0.3, 0.9], ['r', 0, 0.6], ['m', 0.1, 0.9]] },

    { id: 'e0315', lib: true, interp: 'fk', name: 'Curl biceps sur banc incliné aux haltères', en: 'Dumbbell incline biceps curl', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 2), m2('brachio', 2)), cam: { yaw: 60, pitch: 12 },
      props: [...dbs(), fn(() => INB55())],
      poses: (() => { const base = { float: true, pelvis: [0, 0.645, 0.04], rot: [-35, 0, 0], neck: [6, 0, 0], lL: flatF(0.22, 0.46), lR: flatF(-0.22, 0.46) }; const U = { u: [0.30, -0.82, -0.57], carry: 0.25 };   // bras à la verticale : vers l'arrière dans le repère du buste incliné
        return { a: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 8, U) }), b: Object.assign({}, base, { aL: curlB(1, 140, U), aR: curlB(-1, 140, U) }) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    { id: 'e0318', lib: true, interp: 'fk', name: 'Curl incliné aux haltères', en: 'Dumbbell incline curl', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 2), m2('brachio', 2)), cam: { yaw: 60, pitch: 12 },
      props: [...dbs(), fn(() => INB55())],
      poses: (() => { const base = { float: true, pelvis: [0, 0.645, 0.04], rot: [-35, 0, 0], neck: [6, 0, 0], lL: flatF(0.22, 0.46), lR: flatF(-0.22, 0.46) }; const U = { u: [0.30, -0.82, -0.57], carry: 0.25 };   // bras à la verticale : vers l'arrière dans le repère du buste incliné
        return { a: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 8, U) }), b: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 140, U) }), c: Object.assign({}, base, { aL: curlB(1, 140, U), aR: curlB(-1, 8, U) }) }; })(),
      seq: [['a', 0.4, 1.3], ['b', 0.4, 1.3], ['a', 0.4, 1.3], ['c', 0.4, 1.3]] },   // un bras après l'autre

    { id: 'e0320', lib: true, interp: 'fk', name: 'Curl marteau incliné aux haltères', en: 'Dumbbell incline hammer curl', mus: mus(m2('brachio', 1), m2('bicLong', 2), m2('brach', 2), m2('ext', 2)), cam: { yaw: 60, pitch: 12 },
      props: [...dbs(), fn(() => INB55())],
      poses: (() => { const base = { float: true, pelvis: [0, 0.645, 0.04], rot: [-35, 0, 0], neck: [6, 0, 0], lL: flatF(0.22, 0.46), lR: flatF(-0.22, 0.46) }; const U = { u: [0.30, -0.82, -0.57], carry: 0.25, palm: 'neutre' };   // bras à la verticale : vers l'arrière dans le repère du buste incliné
        return { a: Object.assign({}, base, { aL: curlB(1, 8, U), aR: curlB(-1, 8, U) }), b: Object.assign({}, base, { aL: curlB(1, 140, U), aR: curlB(-1, 140, U) }) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    { id: 'e0297', lib: true, interp: 'fk', name: 'Curl concentré à l’haltère', en: 'Dumbbell concentration curl', side: true, mus: { bicCourtR: 1, brachR: 1, bicLongR: 2 }, cam: { yaw: 20, pitch: 15 },
      props: [dbIn('R'), fn(() => bench(-0.90, 0.12, 0.45))],
      poses: (() => { /* bras droit vertical, coude contre l'intérieur de la cuisse ; buste penché de 38° (bras vers l'avant dans le repère du buste) */
        const base = { float: true, pelvis: [0, 0.606, -0.04], rot: [42, 15, 0], neck: [-14, 0, 0], lL: flatF(0.28, 0.42, { p: [0.6, 0.3, 0.6] }), lR: flatF(-0.32, 0.42, { p: [-0.6, 0.3, 0.6] }),
          aL: grip([0.25, 0.64, 0.30], [0, -0.35, 1], [0, -1, -0.3], { p: [1, 0, -0.3], close: 0.3 }) };
        const U = { u: [-0.20, -0.79, 0.62], carry: 0 };
        return { a: Object.assign({}, base, { aR: curlB(-1, 10, U) }), b: Object.assign({}, base, { aR: curlB(-1, 140, U) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    { id: 'e1749', lib: true, interp: 'fk', name: 'Développé français debout à la barre EZ', en: 'Ez bar standing french press', mus: mus(m2('triLong', 1), m2('triLat', 2), m2('triMed', 2)), cam: { yaw: 50, pitch: 8 },
      props: [barbell({ half: 0.62, plate: 0.17, pin: 0.48, pw: 0.05 })],
      poses: (() => { const base = { pelvis: [0, 0.92, 0], lL: flatF(0.14, 0.02), lR: flatF(-0.14, 0.02) }; const U = { u: [-0.22, 1, 0.25], palm: 'dos', carry: 0 };   // bras verticaux, coudes près de la tête
        return { a: Object.assign({}, base, { aL: curlB(1, 22, U), aR: curlB(-1, 22, U) }), b: Object.assign({}, base, { aL: curlB(1, 140, U), aR: curlB(-1, 140, U) }) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    { id: 'e1731', lib: true, name: 'Développé prise serrée aux haltères', en: 'Dumbbell close grip press', mus: mus(m2('triMed', 1), m2('triLat', 1), m2('triLong', 2), m2('pecStern', 2), m2('deltA', 2)), cam: { yaw: 55, pitch: 22 },
      props: [...dbs(), fn(() => bench(-0.75, 0.25, 0.44))],
      poses: {
        a: { float: true, pelvis: [0, 0.605, 0.05], rot: [-90, 0, 0], neck: [8, 0, 0], lL: flatF(0.25, 0.50, { p: [0.5, 1, 0.2] }), lR: flatF(-0.25, 0.50, { p: [-0.5, 1, 0.2] }),
          aL: grip([0.065, 1.29, -0.40], [-0.11, 0.99, -0.04], [-0.99, -0.11, 0], { p: [1, -0.3, 0.6] }), aR: grip([-0.065, 1.29, -0.40], [0.11, 0.99, -0.04], [0.99, -0.11, 0], { p: [-1, -0.3, 0.6] }) },
        b: { float: true, pelvis: [0, 0.605, 0.05], rot: [-90, 0, 0], neck: [8, 0, 0], lL: flatF(0.25, 0.50, { p: [0.5, 1, 0.2] }), lR: flatF(-0.25, 0.50, { p: [-0.5, 1, 0.2] }),
          aL: grip([0.07, 0.86, -0.30], [-0.33, 0.83, -0.46], [-0.94, -0.29, 0.16], { p: [0.5, -0.6, 1] }), aR: grip([-0.07, 0.86, -0.30], [0.33, 0.83, -0.46], [0.94, -0.29, 0.16], { p: [-0.5, -0.6, 1] }) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    { id: 'e1399', lib: true, name: 'Dips au sol (sur banc)', en: 'Bench dip on floor', mus: mus(m2('triMed', 1), m2('triLat', 1), m2('triLong', 2), m2('pec', 2), m2('deltA', 2)), cam: { yaw: 105, pitch: 10 },
      props: [fn(() => [box([0, 0.415, -0.38], [1.20, 0.07, 0.30], WL_DK, { name: 'banc' }), box([0.48, 0.19, -0.38], [0.05, 0.38, 0.24], WL_CH), box([-0.48, 0.19, -0.38], [0.05, 0.38, 0.24], WL_CH)])],
      poses: {
        a: { float: true, pelvis: [0, 0.56, -0.05], rot: [2, 0, 0], neck: [-4, 0, 0],
          lL: { at: [0.11, 0.08, 0.85], foot: { toe: [0, 0.75, 0.66], up: [0, 0.66, -0.75] } }, lR: { at: [-0.11, 0.08, 0.85], foot: { toe: [0, 0.75, 0.66], up: [0, 0.66, -0.75] } },
          aL: { at: [0.21, 0.487, -0.27], hand: 'flat', hdir: [0, 0, 1], p: [0.2, 0, -1] }, aR: { at: [-0.21, 0.487, -0.27], hand: 'flat', hdir: [0, 0, 1], p: [-0.2, 0, -1] } },
        b: { float: true, pelvis: [0, 0.30, -0.01], rot: [6, 0, 0], neck: [-4, 0, 0],
          lL: { at: [0.11, 0.08, 0.85], foot: { toe: [0, 0.75, 0.66], up: [0, 0.66, -0.75] } }, lR: { at: [-0.11, 0.08, 0.85], foot: { toe: [0, 0.75, 0.66], up: [0, 0.66, -0.75] } },
          aL: { at: [0.21, 0.487, -0.27], hand: 'flat', hdir: [0, 0, 1], p: [0.2, 0.3, -1] }, aR: { at: [-0.21, 0.487, -0.27], hand: 'flat', hdir: [0, 0, 1], p: [-0.2, 0.3, -1] } },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    { id: 'e0814', lib: true, name: 'Dips triceps', en: 'Triceps dip', mus: mus(m2('triMed', 1), m2('triLat', 1), m2('triLong', 2), m2('pecStern', 2), m2('deltA', 2)), cam: { yaw: 125, pitch: 8 },
      props: [DIPS()],
      poses: {
        a: { float: true, pelvis: [0, 1.36, -0.02], rot: [4, 0, 0], neck: [-4, 0, 0],
          lL: { db: [0.05, -1, 0.15], eb: [0.02, -0.5, -0.85], foot: 30 }, lR: { db: [-0.05, -1, 0.15], eb: [-0.02, -0.5, -0.85], foot: 30 },
          aL: grip([0.27, 1.272, 0.02], [0, -1, 0], [-1, 0, 0], { p: [0.2, 0, -1] }), aR: grip([-0.27, 1.272, 0.02], [0, -1, 0], [1, 0, 0], { p: [-0.2, 0, -1] }) },
        b: { float: true, pelvis: [0, 1.06, -0.06], rot: [12, 0, 0], neck: [-6, 0, 0],
          lL: { db: [0.05, -1, 0.15], eb: [0.02, -0.5, -0.85], foot: 30 }, lR: { db: [-0.05, -1, 0.15], eb: [-0.02, -0.5, -0.85], foot: 30 },
          aL: grip([0.27, 1.272, 0.02], [0, -1, 0.4], [-1, 0, 0], { p: [0.25, 0.4, -1] }), aR: grip([-0.27, 1.272, 0.02], [0, -1, 0.4], [1, 0, 0], { p: [-0.25, 0.4, -1] }) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    { id: 'e1755', lib: true, name: 'Dips triceps lestés', en: 'Weighted tricep dips', mus: mus(m2('triMed', 1), m2('triLat', 1), m2('triLong', 2), m2('pecStern', 2), m2('deltA', 2)), cam: { yaw: 125, pitch: 8 },
      props: [DIPS(), fn((C) => { const h = C.bone('Hips'); const pL = h.at([0.16, 0.02, 0.115]), pR = h.at([-0.16, 0.02, 0.115]); const kz = Math.max(C.J ? 0 : 0, 0);
        const c = [0, h.o[1] - 0.50, h.o[2] + 0.24]; const top = [0, c[1] + 0.17, c[2]];
        return [cyl(pL, top, 0.006, WLJ, { soft: true }), cyl(pR, top, 0.006, WLJ, { soft: true }), cyl(C.sub(c, [0, 0, 0.02]), C.add(c, [0, 0, 0.02]), 0.17, PLATE, { name: 'disque' }), cyl(pL, h.at([0, 0.02, 0.165]), 0.02, PLATE, { soft: true, worn: true }), cyl(h.at([0, 0.02, 0.165]), pR, 0.02, PLATE, { soft: true, worn: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 1.36, -0.02], rot: [4, 0, 0], neck: [-4, 0, 0],
          lL: { db: [0.05, -1, 0.0], eb: [0.02, -0.5, -0.85], foot: 30 }, lR: { db: [-0.05, -1, 0.0], eb: [-0.02, -0.5, -0.85], foot: 30 },
          aL: grip([0.27, 1.272, 0.02], [0, -1, 0], [-1, 0, 0], { p: [0.2, 0, -1] }), aR: grip([-0.27, 1.272, 0.02], [0, -1, 0], [1, 0, 0], { p: [-0.2, 0, -1] }) },
        b: { float: true, pelvis: [0, 1.06, -0.06], rot: [12, 0, 0], neck: [-6, 0, 0],
          lL: { db: [0.05, -1, 0.0], eb: [0.02, -0.5, -0.85], foot: 30 }, lR: { db: [-0.05, -1, 0.0], eb: [-0.02, -0.5, -0.85], foot: 30 },
          aL: grip([0.27, 1.272, 0.02], [0, -1, 0.4], [-1, 0, 0], { p: [0.25, 0.4, -1] }), aR: grip([-0.27, 1.272, 0.02], [0, -1, 0.4], [1, 0, 0], { p: [-0.25, 0.4, -1] }) },
      },
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    { id: 'e0200', lib: true, name: 'Extension triceps à la corde, poulie haute', en: 'Cable pushdown (with rope attachment)', mus: mus(m2('triLat', 1), m2('triMed', 2), m2('triLong', 2)), cam: { yaw: 70, pitch: 8 },
      props: [tower(0, 0.70, 2.3, { w: 0.6, hp: 2.15 }), fn((C) => { const a = C.hand('L'), b = C.hand('R'); const m = C.mul(C.add(a.grip, b.grip), 0.5); const j = C.add(m, [0, 0.16, 0.03]); const RO = BAR;
        return [cyl(C.add(a.grip, [0, -0.06, 0]), j, 0.012, RO, { held: true, name: 'corde' }), cyl(C.add(b.grip, [0, -0.06, 0]), j, 0.012, RO, { held: true, name: 'corde' }),
          sph(C.add(a.grip, [0, -0.07, 0]), 0.02, RO, { held: true }), sph(C.add(b.grip, [0, -0.07, 0]), 0.02, RO, { held: true }), cyl(j, [0, 2.15, 0.62], 0.01, WLJ, { soft: true }), sph([0, 2.15, 0.62], 0.04, POULIE, { name: 'poulie' })]; })],
      poses: {
        a: { pelvis: [0, 0.91, -0.02], rot: [8, 0, 0], neck: [-6, 0, 0], lL: flatF(0.14, 0.0), lR: flatF(-0.14, 0.0),
          aL: grip([0.07, 1.20, 0.28], [-0.35, 0.3, 0.88], [-1, 0, 0.4], { p: [0.3, -0.3, -1] }), aR: grip([-0.07, 1.20, 0.28], [0.35, 0.3, 0.88], [1, 0, 0.4], { p: [-0.3, -0.3, -1] }) },
        b: { pelvis: [0, 0.91, -0.02], rot: [8, 0, 0], neck: [-6, 0, 0], lL: flatF(0.14, 0.0), lR: flatF(-0.14, 0.0),
          aL: grip([0.17, 0.78, 0.22], [0.1, -1, 0.15], [-1, 0, 0], { p: [0.2, 0, -1] }), aR: grip([-0.17, 0.78, 0.22], [-0.1, -1, 0.15], [1, 0, 0], { p: [-0.2, 0, -1] }) },
      },
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    { id: 'e0207', lib: true, interp: 'arc', name: 'Extension triceps prise inversée à la poulie haute', en: 'Cable reverse-grip pushdown', mus: mus(m2('triLat', 1), m2('triMed', 2), m2('triLong', 2)), cam: { yaw: 70, pitch: 8 },
      /* Barre courte tenue à deux mains, paumes vers le haut (supination) ; coudes au corps, seuls les avant-bras descendent. */
      props: [tower(0, 0.75, 2.3, { hp: 2.15 }), fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip; const m = C.mul(C.add(a, b), 0.5); const u = C.norm(C.sub(a, b));
        return [cyl(C.add(m, C.mul(u, -0.28)), C.add(m, C.mul(u, 0.28)), 0.014, BAR, { held: true, name: 'barre' }), cyl(m, [0, 2.15, 0.67], 0.01, WLJ, { soft: true }), sph([0, 2.15, 0.67], 0.04, POULIE, { name: 'poulie' })]; })],
      poses: (() => { const base = { pelvis: [0, 0.91, -0.02], rot: [8, 0, 0], neck: [-6, 0, 0], lL: flatF(0.14, 0.0), lR: flatF(-0.14, 0.0) };
        /* Cibles des mains calculées coude fixe (th : flexion) ; interp 'arc' et paume à peine tournée (0.07) : les mains gardent leur écart sur la barre (2,4 mm au plus). */
        const A = (s, th, k) => { const c = Math.cos(th * D2R), n = Math.sin(th * D2R); const d = [0, 0.17 * n - 0.985 * c, 0.17 * c + 0.985 * n];
          return { at: [s * (0.23 + 0.002 * k), 1.08 + 0.31 * d[1], 0.16 + 0.31 * d[2]], hand: { d, n: [s * -0.07 * k, 0.985 * n + 0.17 * c, 0.985 * c - 0.17 * n] }, close: 1, p: [0, 0, -1] }; };
        return { a: Object.assign({}, base, { aL: A(1, 105, 1), aR: A(-1, 105, 1) }), b: Object.assign({}, base, { aL: A(1, 5, -1), aR: A(-1, 5, -1) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    { id: 'e0194', lib: true, interp: 'fk', name: 'Extension triceps au-dessus de la tête à la corde, poulie', en: 'Cable overhead triceps extension (rope attachment)', mus: mus(m2('triLong', 1), m2('triLat', 2), m2('triMed', 2)), cam: { yaw: 60, pitch: 8 },
      /* Dos à la poulie basse : bras fixes près de la tête, les avant-bras montent ; le câble passe derrière le dos. */
      props: [tower(0, -1.10, 2.2, { hp: 0.31 }), fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip, P = [0, 0.31, -1.02]; const m = C.mul(C.add(a, b), 0.5); const j = C.add(m, C.mul(C.norm(C.sub(P, m)), Math.sqrt(0.0676 - C.dot(C.sub(a, m), C.sub(a, m)))));
        return [...[a, b].flatMap((g) => { const e = C.add(g, C.mul(C.norm(C.sub(g, j)), 0.06)); return [cyl(e, j, 0.012, BAR, { held: true, name: 'corde' }), sph(e, 0.02, BAR, { held: true })]; }),
          cyl(j, P, 0.01, WLJ, { soft: true }), sph(P, 0.035, POULIE, { name: 'poulie' })]; })],
      poses: (() => { const base = { pelvis: [0, 0.91, 0], rot: [6, 0, 0], neck: [0, 0, 0], lL: flatF(0.13, 0.12), lR: flatF(-0.13, -0.12) };
        /* Bras fixe (u), avant-bras plié vers l'arrière et un peu vers la nuque (14°) : sans ce décalage, la rotation du bras passe 180° pendant la montée et la peau de l'épaule saute sur le pectoral. */
        const A = (s, th) => { const u = norm([s * -0.05, 1, 0.1]), w = ortho(rotY([0, 0, -1], s * 14), u), c = Math.cos(th * D2R), n = Math.sin(th * D2R);
          const f = add(mul(u, c), mul(w, n)); return { db: u, eb: f, hand: { db: f, nb: mul(cross(w, u), -s) }, close: 1, p: mul(w, -1) }; };
        return { a: Object.assign({}, base, { aL: A(1, 125), aR: A(-1, 125) }), b: Object.assign({}, base, { aL: A(1, 4), aR: A(-1, 4) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e0190', lib: true, interp: 'fk', name: 'Curl unilatéral à la poulie', en: 'Cable one arm curl', side: true, mus: { bicLongR: 1, bicCourtR: 1, brachR: 2, brachioR: 2 }, cam: { yaw: -50, pitch: 8 },
      /* Face à la poulie basse, une poignée dans la main droite, paume vers le haut ; bras fixe contre le flanc. */
      props: [tower(-0.38, 0.85, 2.2, { hp: 0.31 }), cableTo('R', [-0.38, 0.31, 0.77])],
      poses: (() => { const base = { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02), aL: { db: [0.20, -1, 0.02], eb: [0.10, -1, 0.15] } }; const U = { u: [0.26, -1, 0.06], carry: 0.1, x: { p: [0, 0, -1] } };
        return { a: Object.assign({}, base, { aR: curlB(-1, 4, U) }), b: Object.assign({}, base, { aR: curlB(-1, 130, U) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e1636', lib: true, interp: 'fk', name: 'Curl au-dessus de la tête à la poulie', en: 'Cable overhead curl', mus: mus(m2('bicCourt', 1), m2('bicLong', 2), m2('brach', 2)), cam: { yaw: 15, pitch: 4 },
      /* Debout au centre du vis-à-vis, bras en croix à hauteur d'épaule, paumes vers le haut ; seuls les avant-bras plient, les mains viennent vers la tête. */
      props: [crossover(1.20, -0.05, 2.0), cableTo('L', [1.15, 2.0, -0.05]), cableTo('R', [-1.15, 2.0, -0.05])],
      poses: (() => { const base = { pelvis: [0, 0.92, 0], lL: flatF(0.15, 0.02), lR: flatF(-0.15, 0.02) };
        const X = (s, th) => { const c = Math.cos(th * D2R), n = Math.sin(th * D2R); return { db: [s, 0.05, 0.12], eb: [s * c, n + 0.05 * c, 0.12], hand: { db: [s * c, n + 0.05 * c, 0.12], nb: [-s * n, c, 0] }, close: 1, p: [0, -1, 0] }; };
        return { a: Object.assign({}, base, { aL: X(1, 4), aR: X(-1, 4) }), b: Object.assign({}, base, { aL: X(1, 125), aR: X(-1, 125) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.2]] },

    { id: 'e0247', lib: true, name: 'Curl poignets à la poulie', en: 'Cable wrist curl', mus: mus(m2('flex', 1)), cam: { yaw: 50, pitch: 15 },
      props: [fn(() => bench(-0.90, 0.12, 0.45)), tower(0, 1.30, 2.0, { w: 0.6, hp: 0.30 }), fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip; const m = C.mul(C.add(a, b), 0.5); const u = C.norm(C.sub(a, b));
        return [cyl(C.add(m, C.mul(u, -0.28)), C.add(m, C.mul(u, 0.28)), 0.014, BAR, { held: true, name: 'barre' }), cyl(m, [0, 0.30, 1.22], 0.01, WLJ, { soft: true }), sph([0, 0.30, 1.22], 0.04, POULIE, { name: 'poulie' })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.606, -0.04], rot: [34, 0, 0], neck: [-14, 0, 0], lL: flatF(0.16, 0.45), lR: flatF(-0.16, 0.45),
          aL: { at: [0.15, 0.68, 0.52], hand: { d: [0, -0.6, 0.8], n: [0, 0.8, 0.6] }, p: [0.3, -1, 0] }, aR: { at: [-0.15, 0.68, 0.52], hand: { d: [0, -0.6, 0.8], n: [0, 0.8, 0.6] }, p: [-0.3, -1, 0] } },
        b: { float: true, pelvis: [0, 0.606, -0.04], rot: [34, 0, 0], neck: [-14, 0, 0], lL: flatF(0.16, 0.45), lR: flatF(-0.16, 0.45),
          aL: { at: [0.15, 0.68, 0.52], hand: { d: [0, 0.6, 0.8], n: [0, 0.8, -0.6] }, p: [0.3, -1, 0] }, aR: { at: [-0.15, 0.68, 0.52], hand: { d: [0, 0.6, 0.8], n: [0, 0.8, -0.6] }, p: [-0.3, -1, 0] } },
      },
      seq: [['a', 0.3, 1.0], ['b', 0.3, 1.0]] },

    /* ---------- MOLLETS (0.19.0) : avant des pieds sur une marche, talons dans le vide ; cheville de ~15° de flexion dorsale (bas) à ~40° de flexion plantaire (haut), Neumann. ---------- */
    { id: 'e1373', lib: true, name: 'Mollets debout sur une marche', en: 'Standing calf raise', mus: mus(m2('gastroMed', 1), m2('gastroLat', 1), m2('soleus', 1)), cam: { yaw: 140, pitch: 8 },
      props: [fn(() => [box([0, 0.089, 0.29], [0.60, 0.178, 0.32], WL_DK, { name: 'marche' }), box([0, 0.183, 0.29], [0.60, 0.01, 0.32], WL_VI, { name: 'marche' })])],
      poses: {
        a: { float: true, pelvis: [0, 1.103, 0], lL: { d: [0.02, -1, 0.04], e: [0.02, -1, -0.04], foot: -15 }, lR: { d: [-0.02, -1, 0.04], e: [-0.02, -1, -0.04], foot: -15 }, aL: WSA(1), aR: WSA(-1) },
        m: { float: true, pelvis: [0, 1.173, 0.040], lL: { d: [0.02, -1, 0.04], e: [0.02, -1, -0.04], foot: 12, toes: 35 }, lR: { d: [-0.02, -1, 0.04], e: [-0.02, -1, -0.04], foot: 12, toes: 35 }, aL: WSA(1), aR: WSA(-1) },
        b: { float: true, pelvis: [0, 1.217, 0.111], lL: { d: [0.02, -1, 0.04], e: [0.02, -1, -0.04], foot: 40, toes: 58 }, lR: { d: [-0.02, -1, 0.04], e: [-0.02, -1, -0.04], foot: 40, toes: 58 }, aL: WSA(1), aR: WSA(-1) },
      },
      seq: [['a', 0.3, 0.5], ['m', 0, 0.5], ['b', 0.4, 0.5], ['m', 0, 0.5]] },

    /* Pied droit au sol, haltère dans la main droite, main gauche posée sur un appui, jambe gauche fléchie derrière. */
    { id: 'e0409', lib: true, name: 'Mollet sur une jambe à l’haltère', en: 'Dumbbell single leg calf raise', side: true, mus: { gastroMedR: 1, gastroLatR: 1, soleusR: 1 }, cam: { yaw: -140, pitch: 8 },
      props: [dbIn('R'), fn(() => [box([0.36, 0.461, 0.30], [0.08, 0.922, 0.08], WL_CH, { name: 'appui' }), box([0.36, 0.942, 0.30], [0.082, 0.04, 0.082], BAR, { name: 'appui' })])],
      poses: {
        a: { float: true, pelvis: [-0.05, 0.947, 0], lL: { d: [0.03, -1, 0.05], e: [0.03, -0.45, -0.89], foot: 30 }, lR: { d: [-0.02, -1, 0.04], e: [-0.02, -1, -0.04], foot: 0 },
          aL: grip([0.35, 0.990, 0.30], [0.35, -0.45, 0.8], [0.1, -1, 0.2], { p: [1, -0.3, -0.5], tendu: false }), aR: curlB(-1, 0, { palm: 'neutre', u: [0.12, -1, 0.05] }) },
        m: { float: true, pelvis: [-0.05, 0.985, 0.040], lL: { d: [0.03, -1, 0.05], e: [0.03, -0.45, -0.89], foot: 30 }, lR: { d: [-0.02, -1, 0.04], e: [-0.02, -1, -0.04], foot: 12, toes: 35 },
          aL: grip([0.35, 0.990, 0.30], [0.35, -0.45, 0.8], [0.1, -1, 0.2], { p: [1, -0.3, -0.5], tendu: false }), aR: curlB(-1, 0, { palm: 'neutre', u: [0.12, -1, 0.05] }) },
        b: { float: true, pelvis: [-0.05, 1.029, 0.111], lL: { d: [0.03, -1, 0.05], e: [0.03, -0.45, -0.89], foot: 30 }, lR: { d: [-0.02, -1, 0.04], e: [-0.02, -1, -0.04], foot: 40, toes: 58 },
          aL: grip([0.35, 0.990, 0.30], [0.35, -0.45, 0.8], [0.1, -1, 0.2], { p: [1, -0.3, -0.5], tendu: false }), aR: curlB(-1, 0, { palm: 'neutre', u: [0.12, -1, 0.05] }) },
      },
      seq: [['a', 0.3, 0.5], ['m', 0, 0.5], ['b', 0.4, 0.5], ['m', 0, 0.5]] },

    /* Assis au bout du banc, genoux à 90°, pieds au sol, barre sur le bas des cuisses : genou fléchi, c'est le soléaire (Kendall). */
    { id: 'e0088', lib: true, name: 'Mollets assis à la barre', en: 'Barbell seated calf raise', mus: { soleusL: 1, soleusR: 1 }, cam: { yaw: 130, pitch: 8 },
      props: [barbell(), fn(() => [...bench(-0.90, 0.12, 0.45)])],
      poses: {
        a: { float: true, pelvis: [0, 0.606, -0.04], rot: [-4, 0, 0], lL: { at: [0.12, 0.109, 0.39], p: [0, 0, 1], foot: 0 }, lR: { at: [-0.12, 0.109, 0.39], p: [0, 0, 1], foot: 0 },
          aL: grip([0.22, 0.679, 0.32], [0, -0.3, 1], [0, -1, -0.3], { p: [1, -0.5, 0] }), aR: grip([-0.22, 0.679, 0.32], [0, -0.3, 1], [0, -1, -0.3], { p: [-1, -0.5, 0] }) },
        m: { float: true, pelvis: [0, 0.606, -0.04], rot: [-4, 0, 0], lL: { at: [0.12, 0.132, 0.419], p: [0, 0, 1], foot: 12, toes: 35 }, lR: { at: [-0.12, 0.132, 0.419], p: [0, 0, 1], foot: 12, toes: 35 },
          aL: grip([0.22, 0.688, 0.32], [0, -0.3, 1], [0, -1, -0.3], { p: [1, -0.5, 0] }), aR: grip([-0.22, 0.688, 0.32], [0, -0.3, 1], [0, -1, -0.3], { p: [-1, -0.5, 0] }) },
        b: { float: true, pelvis: [0, 0.606, -0.04], rot: [-4, 0, 0], lL: { at: [0.12, 0.171, 0.465], p: [0, 0, 1], foot: 40, toes: 58 }, lR: { at: [-0.12, 0.171, 0.465], p: [0, 0, 1], foot: 40, toes: 58 },
          aL: grip([0.22, 0.730, 0.32], [0, -0.3, 1], [0, -1, -0.3], { p: [1, -0.5, 0] }), aR: grip([-0.22, 0.730, 0.32], [0, -0.3, 1], [0, -1, -0.3], { p: [-1, -0.5, 0] }) },
      },
      seq: [['a', 0.3, 0.5], ['m', 0, 0.5], ['b', 0.4, 0.5], ['m', 0, 0.5]] },

    /* ---------- MOLLETS AUX MACHINES (0.19.0) : machines Forma ; avant des pieds sur la cale, levier et charge calculés depuis le corps à chaque image. ---------- */
    { id: 'e0605', lib: true, name: 'Mollets debout à la machine', en: 'Lever standing calf raise', mus: mus(m2('gastroMed', 1), m2('gastroLat', 1), m2('soleus', 2)), cam: { yaw: 140, pitch: 8 },
      props: [fn(() => [MESH('mollets_debout', [0, 0, 0], { part: 'frame' })]),
        /* Le levier suit les épaules ; la poulie du levier porte un câble mouflé (un brin ancré sur le chapeau) : la pile monte deux fois plus que la poulie. */
        fn((C) => { const S = mul(add(C.J.shL, C.J.shR), 0.5), P = [0, 1.70, 1.00]; const a = Math.atan2(P[1] - S[1], P[2] - S[2]) - Math.atan2(0.108, 0.97);
          const K = add(P, rotX([0, -0.085, -0.44], -a / D2R)), h = 2 * (K[1] - 1.615) + 0.065;
          return [ROTM('mollets_debout', 'levier', [0, 0, 0], P, 'x', a, { held: true }), MESH('mollets_debout', [0, h, 0], { part: 'pile' }),
            cyl([0, 0.53 + h, 0.51], add(K, [0, 0, -0.05]), 0.01, BAR, { soft: true }), cyl([0, 1.45, 0.61], add(K, [0, 0, 0.05]), 0.01, BAR, { soft: true })]; })],
      poses: {
        a: { float: true, pelvis: [0, 1.082, 0.024], rot: [2.647, 0, 0], lL: { d: [0.02, -1, -0.016], e: [0.02, -1, -0.076], foot: -20, toes: -5 }, lR: { d: [-0.02, -1, -0.016], e: [-0.02, -1, -0.076], foot: -20, toes: -5 },
          aL: { at: [0.345, 1.68, 0.42], hand: { d: [0, 0.451, 0.892], n: [0, -0.892, 0.451] }, close: 1, p: [0.3, -1, 0] }, aR: { at: [-0.345, 1.68, 0.42], hand: { d: [0, 0.451, 0.892], n: [0, -0.892, 0.451] }, close: 1, p: [-0.3, -1, 0] } },
        m: { float: true, pelvis: [0, 1.162, 0.044], rot: [1.113, 0, 0], lL: { d: [0.02, -1, 0.011], e: [0.02, -1, -0.049], foot: 12, toes: 30 }, lR: { d: [-0.02, -1, 0.011], e: [-0.02, -1, -0.049], foot: 12, toes: 30 },
          aL: { at: [0.345, 1.72, 0.421], hand: { d: [0, 0.451, 0.892], n: [0, -0.892, 0.451] }, close: 1, p: [0.3, -1, 0] }, aR: { at: [-0.345, 1.72, 0.421], hand: { d: [0, 0.451, 0.892], n: [0, -0.892, 0.451] }, close: 1, p: [-0.3, -1, 0] } },
        b: { float: true, pelvis: [0, 1.215, 0.083], rot: [-1.234, 0, 0], lL: { d: [0.02, -1, 0.052], e: [0.02, -1, -0.008], foot: 42, toes: 58 }, lR: { d: [-0.02, -1, 0.052], e: [-0.02, -1, -0.008], foot: 42, toes: 58 },
          aL: { at: [0.345, 1.746, 0.423], hand: { d: [0, 0.451, 0.892], n: [0, -0.892, 0.451] }, close: 1, p: [0.3, -1, 0] }, aR: { at: [-0.345, 1.746, 0.423], hand: { d: [0, 0.451, 0.892], n: [0, -0.892, 0.451] }, close: 1, p: [-0.3, -1, 0] } },
      },
      seq: [['a', 0.3, 0.6], ['m', 0, 0.6], ['b', 0.5, 0.6], ['m', 0, 0.7]] },

    { id: 'e0594', lib: true, name: 'Mollets assis à la machine', en: 'Lever seated calf raise', mus: { soleusL: 1, soleusR: 1 }, cam: { yaw: 130, pitch: 8 },
      props: [fn(() => [MESH('mollets_assis', [0, 0, 0], { part: 'frame' })]),
        /* Le coussin (plan incliné de 12° vers l'avant) reste posé sur le dessus des cuisses ; le disque est au bout du levier. */
        fn((C) => { const P = [0, 0.43, -0.05], H = mul(add(C.J.hipL, C.J.hipR), 0.5), K = mul(add(C.J.kneeL, C.J.kneeR), 0.5); const u = norm(sub(K, H));
          const T = sub(add(H, add(mul(u, 0.33), mul([0, u[2], -u[1]], 0.08))), P); const a = Math.atan2(T[1], T[2]) + Math.acos(0.4134 / Math.hypot(T[1], T[2])) - 78 * D2R;
          const R = (v) => rotX(v, -a / D2R);
          return [ROTM('mollets_assis', 'levier', [0, 0, 0], P, 'x', a, { held: true }), MESH('disques', add(P, R([0, 0.188, 0.88])), { x: R([0, 0.338, 0.941]), y: R([0, 0.941, -0.338]), z: [-1, 0, 0] })]; })],
      poses: {
        a: { float: true, pelvis: [0, 0.7, -0.04], rot: [6, 0, 0], neck: [4, 0, 0], lL: { at: [0.13, 0.228, 0.338], p: [0.15, 0, 1], foot: -18, toes: -5 }, lR: { at: [-0.13, 0.228, 0.338], p: [-0.15, 0, 1], foot: -18, toes: -5 },
          aL: { at: [0.12, 0.826, 0.398], hand: { d: [0, -0.1, 0.995], n: [0, -0.995, -0.1] }, close: 1, p: [0.4, -1, -0.4] }, aR: { at: [-0.12, 0.826, 0.398], hand: { d: [0, -0.1, 0.995], n: [0, -0.995, -0.1] }, close: 1, p: [-0.4, -1, -0.4] } },
        m: { float: true, pelvis: [0, 0.7, -0.04], rot: [6, 0, 0], neck: [4, 0, 0], lL: { at: [0.13, 0.296, 0.376], p: [0.15, 0, 1], foot: 12, toes: 30 }, lR: { at: [-0.13, 0.296, 0.376], p: [-0.15, 0, 1], foot: 12, toes: 30 },
          aL: { at: [0.12, 0.93, 0.309], hand: { d: [0, -0.1, 0.995], n: [0, -0.995, -0.1] }, close: 1, p: [0.4, -1, -0.4] }, aR: { at: [-0.12, 0.93, 0.309], hand: { d: [0, -0.1, 0.995], n: [0, -0.995, -0.1] }, close: 1, p: [-0.4, -1, -0.4] } },
        b: { float: true, pelvis: [0, 0.7, -0.04], rot: [6, 0, 0], neck: [4, 0, 0], lL: { at: [0.13, 0.339, 0.425], p: [0.15, 0, 1], foot: 40, toes: 58 }, lR: { at: [-0.13, 0.339, 0.425], p: [-0.15, 0, 1], foot: 40, toes: 58 },
          aL: { at: [0.12, 0.973, 0.257], hand: { d: [0, -0.1, 0.995], n: [0, -0.995, -0.1] }, close: 1, p: [0.4, -1, -0.4] }, aR: { at: [-0.12, 0.973, 0.257], hand: { d: [0, -0.1, 0.995], n: [0, -0.995, -0.1] }, close: 1, p: [-0.4, -1, -0.4] } },
      },
      seq: [['a', 0.3, 0.6], ['m', 0, 0.6], ['b', 0.5, 0.6], ['m', 0, 0.7]] },

    { id: 'e1253', lib: true, name: 'Mollets à l’âne à la machine', en: 'Lever donkey calf raise', mus: mus(m2('gastroMed', 1), m2('gastroLat', 1), m2('soleus', 2)), cam: { yaw: 115, pitch: 8 },
      props: [fn(() => [MESH('mollets_donkey', [0, 0, 0], { part: 'frame', held: true })]),
        /* Le levier pivote derrière et son coussin reste posé sur le bassin ; les disques sont sur le levier. */
        fn((C) => { const H = mul(add(C.J.hipL, C.J.hipR), 0.5), P = [0, 1.36, -1.10]; const a = angX([0, H[1] + 0.162, 0.08], P) - angX([0, 1.328, 0.08], P);
          const Q = add(P, rotX([0, 0.04, 0.68], -a / D2R)), Y = rotX([0, 1, 0], -a / D2R);
          return [ROTM('mollets_donkey', 'levier', [0, 0, 0], P, 'x', a), ...[1, -1].map((s) => MESH('disques', add(Q, [s * 0.13, 0, 0]), { x: [s, 0, 0], y: Y, z: cross([s, 0, 0], Y) }))]; })],
      poses: {
        a: { float: true, pelvis: [0, 1.088, 0.08], rot: [60.688, 0, 0], lumbar: [10, 0, 0], chest: [8, 0, 0], neck: [-22, 0, 0], lL: { d: [0.03, -1, -0.075], e: [0.03, -1, -0.135], foot: -20, toes: -5 }, lR: { d: [-0.03, -1, -0.075], e: [-0.03, -1, -0.135], foot: -20, toes: -5 },
          aL: { at: [0.138, 1.004, 0.76], hand: { d: [0, 0.349, 0.937], n: [-1, 0, 0] }, close: 1, p: [0.35, -1, -0.5] }, aR: { at: [-0.138, 1.004, 0.76], hand: { d: [0, 0.349, 0.937], n: [1, 0, 0] }, close: 1, p: [-0.35, -1, -0.5] } },
        m: { float: true, pelvis: [0, 1.166, 0.08], rot: [70.812, 0, 0], lumbar: [10, 0, 0], chest: [8, 0, 0], neck: [-22, 0, 0], lL: { d: [0.03, -1, -0.021], e: [0.03, -1, -0.081], foot: 12, toes: 30 }, lR: { d: [-0.03, -1, -0.021], e: [-0.03, -1, -0.081], foot: 12, toes: 30 },
          aL: { at: [0.138, 1.004, 0.76], hand: { d: [0, 0.349, 0.937], n: [-1, 0, 0] }, close: 1, p: [0.35, -1, -0.5] }, aR: { at: [-0.138, 1.004, 0.76], hand: { d: [0, 0.349, 0.937], n: [1, 0, 0] }, close: 1, p: [-0.35, -1, -0.5] } },
        b: { float: true, pelvis: [0, 1.214, 0.08], rot: [77.25, 0, 0], lumbar: [10, 0, 0], chest: [8, 0, 0], neck: [-22, 0, 0], lL: { d: [0.03, -1, 0.057], e: [0.03, -1, -0.003], foot: 42, toes: 58 }, lR: { d: [-0.03, -1, 0.057], e: [-0.03, -1, -0.003], foot: 42, toes: 58 },
          aL: { at: [0.138, 1.004, 0.76], hand: { d: [0, 0.349, 0.937], n: [-1, 0, 0] }, close: 1, p: [0.35, -1, -0.5] }, aR: { at: [-0.138, 1.004, 0.76], hand: { d: [0, 0.349, 0.937], n: [1, 0, 0] }, close: 1, p: [-0.35, -1, -0.5] } },
      },
      seq: [['a', 0.3, 0.6], ['m', 0, 0.6], ['b', 0.5, 0.6], ['m', 0, 0.7]] },

    /* ---------- NOUVEAUX AU CATALOGUE (0.19.0, lot N1) ---------- */
    /* Debout au centre du cadre, bras tendus le long du corps : seules les épaules montent (`haus`, clavicules), la barre monte avec elles. */
    { id: 'wl28', st: false, name: 'Haussement d\'épaules à la trap bar', en: 'Trap bar shrug', leaf: 'dos', p: 'traps', s: ['rhomboids'], mus: mus(m2('trapSup', 1), m2('rhomb', 2)), cam: { yaw: 140, pitch: 10 },
      props: [fn((C) => { const g = mul(add(C.hand('L').grip, C.hand('R').grip), 0.5); const out = [MESH('trap_bar', g, { held: true })];
        for (const s of [1, -1]) { const p = add(g, [s * 0.535, -0.125, 0]); out.push(hid(cyl(add(g, [s * 0.311, 0, -0.14]), add(g, [s * 0.311, 0, 0.14]), 0.015, BAR, { held: true, name: 'barre' })), hid(cyl(add(p, [-0.035, 0, 0]), add(p, [0.035, 0, 0]), 0.2, PLATE, { name: 'disque' })), MESH('disques', p, { x: [s, 0, 0], y: [0, 1, 0], z: [0, 0, s] })); }
        return out; })],
      poses: {
        a: { pelvis: [0, 0.93, 0], rot: [2, 0, 0], neck: [-2, 0, 0], lL: flatF(0.11, 0), lR: flatF(-0.11, 0),
          aL: TBA(1, 0.31, 0.72), aR: TBA(-1, 0.31, 0.72) },
        b: { pelvis: [0, 0.93, 0], rot: [2, 0, 0], neck: [-2, 0, 0], haus: 22, lL: flatF(0.11, 0), lR: flatF(-0.11, 0),
          aL: TBA(1, 0.31, 0.79), aR: TBA(-1, 0.31, 0.79) },
      },
      seq: [['a', 0.3, 0.9], ['b', 0.5, 1.1]] },

    /* Assis, genoux de part et d'autre du coussin fixe, bassin calé : le buste droit tourne avec le dossier et les poignées (~35° de chaque côté). */
    { id: 'wl35', st: false, name: 'Rotation du buste assis à la machine', en: 'Seated rotary torso machine', leaf: 'abdos', p: 'obliques', s: ['abdominals'], mus: mus(m2('obl', 1), m2('abs', 2)), cam: { yaw: 35, pitch: 12 },
      /* Axe vertical du levier = axe de rotation du buste (z -0,079) ; la pile monte avec l'enroulement du câble (rayon 0,16 m). */
      props: [fn(() => [MESH('twist', [0, 0, 0], { part: 'frame' })]),
        fn((C) => { const u = sub(C.hand('L').grip, C.hand('R').grip), a = Math.atan2(-u[2], u[0]), h = Math.abs(a) * 0.16;
          return [ROTM('twist', 'levier', [0, 0, 0], [0, 0, -0.079], 'y', a, { held: true }), MESH('twist', [0, h, 0], { part: 'pile' }), cyl([-0.74, 0.555 + h, 0.081], [-0.74, 1.38, 0.081], 0.01, WLJ, { soft: true })]; })],
      poses: {
        a: TWP(1), b: TWP(-1),
      },
      seq: [['a', 0.3, 1.8], ['b', 0.3, 1.8]] },

    /* Debout de profil à la poulie basse, sangle à la cheville de la jambe extérieure (gauche) : le câble passe devant la jambe d'appui, la main droite s'appuie sur la colonne. */
    { id: 'wl29', st: false, name: 'Abduction de hanche debout à la poulie basse', en: 'Standing cable hip abduction', side: true, leaf: 'abducteurs', p: 'abductors', s: [], mus: { moyFessL: 1, tflL: 2 }, cam: { yaw: 25, pitch: 8 },
      props: [tower(-0.62, 0.16, 2.2, { hp: 0.31 }), fn((C) => { const A = C.J.ankleL, u = norm(sub(C.J.kneeL, A)), c = add(A, mul(u, 0.06)), e = add(c, [-0.01, 0, 0.055]), P = [-0.54, 0.31, 0.16];
        return [cyl(add(c, mul(u, -0.028)), add(c, mul(u, 0.028)), 0.05, SOMBRE, { soft: true, worn: true, name: 'sangle' }), sph(e, 0.014, BAR, { soft: true, worn: true, name: 'sangle' }), cyl(e, P, 0.01, WLJ, { soft: true }), sph(P, 0.035, POULIE, { name: 'poulie' })]; })],
      poses: {
        a: { float: true, pelvis: [-0.02, 0.935, 0], lR: flatF(-0.10, 0), lL: { db: [0.14, -1, 0.06], eb: [0.14, -1, 0.04], foot: 0 }, aR: grip([-0.695, 1.15, 0.126], [-1, 0.1, 0], [0, 0, 1], { close: 0.3, p: [-0.2, -1, -0.6] }), aL: WAI },
        b: { float: true, pelvis: [-0.02, 0.935, 0], lR: flatF(-0.10, 0), lL: { db: [0.70, -1, 0.06], eb: [0.70, -1, 0.04], foot: 0 }, aR: grip([-0.695, 1.15, 0.126], [-1, 0.1, 0], [0, 0, 1], { close: 0.3, p: [-0.2, -1, -0.6] }), aL: WAI },
      },
      seq: [['a', 0.3, 1.0], ['b', 0.4, 1.2]] },

    /* Face à la poulie basse, mains de part et d'autre du rail, buste un peu penché : la jambe gauche, sangle à la cheville, part vers l'arrière ; bassin et jambe d'appui fixes. */
    { id: 'e0228', lib: true, name: 'Extension de hanche debout à la poulie', en: 'Cable standing hip extension', side: true, mus: { gluteL: 1, bicFemL: 2, semiL: 2 }, cam: { yaw: 120, pitch: 8 },
      props: [tower(0, 0.63, 2.2, { hp: 0.31 }), sangle('L', [0, 0.31, 0.55])],
      poses: (() => { const base = { float: true, pelvis: [-0.02, 0.935, -0.02], rot: [20, 0, 0], neck: [-12, 0, 0], lR: flatF(-0.10, 0), aL: RAIL(1, 1.22, 0.705), aR: RAIL(-1, 1.12, 0.705) };
        const J = (th, sh, foot) => ({ d: [0.03, -Math.cos(th * D2R), Math.sin(th * D2R)], e: [0.03, -Math.cos(sh * D2R), Math.sin(sh * D2R)], foot });
        return { a: Object.assign({}, base, { lL: J(24, -14, -15) }), b: Object.assign({}, base, { lL: J(-36, -46, -15) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.3]] },

    /* Debout de profil à la poulie basse, sangle à la cheville de la jambe côté poulie (gauche) : elle revient vers l'axe et croise devant la jambe d'appui ; la main gauche tient le rail de la colonne. */
    { id: 'e0168', lib: true, name: 'Adduction de hanche à la poulie', en: 'Cable hip adduction', side: true, mus: { pectineL: 1, longAddL: 1, grandAddL: 1, gracileL: 1 }, cam: { yaw: -20, pitch: 8 },
      props: [tower(0.74, 0.16, 2.2, { hp: 0.31 }), sangle('L', [0.66, 0.31, 0.16], 90)],
      poses: (() => { const base = { float: true, pelvis: [-0.02, 0.935, 0], lR: flatF(-0.10, 0), aL: grip([0.815, 1.22, 0.126], [1, 0.1, 0], [0, 0, 1], { close: 0.3, p: [0.2, -1, -0.6] }),
          aR: { on: ['hipR', [-0.12, 0.15, -0.06], 'Hips'], pb: [-1, 0, -0.5], hand: { bone: 'Hips', dl: [0, -0.5, 1], nl: [1, 0, 0.2] } } };
        return { a: Object.assign({}, base, { lL: { db: [0.46, -1, 0.14], eb: [0.46, -1, 0.10], foot: 0 } }), b: Object.assign({}, base, { lL: { db: [-0.24, -1, 0.42], eb: [-0.24, -1, 0.34], foot: 0 } }) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.2]] },

    /* Face à la poulie basse, mains de part et d'autre du rail : cuisse gauche immobile, seul le genou plie (sangle à la cheville). */
    { id: 'wl36', st: false, name: 'Leg curl debout à la poulie basse', en: 'Cable standing leg curl', side: true, leaf: 'fessiers-ischios', p: 'hamstrings', s: ['calves'], mus: { bicFemL: 1, semiL: 1, gastroMedL: 2, gastroLatL: 2 }, cam: { yaw: 125, pitch: 8 },
      props: [tower(0, 0.54, 2.2, { hp: 0.31 }), sangle('L', [0, 0.31, 0.46])],
      poses: (() => { const base = { float: true, pelvis: [-0.02, 0.935, 0], rot: [8, 0, 0], neck: [-6, 0, 0], lR: flatF(-0.10, 0), aL: RAIL(1, 1.22, 0.615), aR: RAIL(-1, 1.12, 0.615) };
        const J = (k, foot) => ({ d: [0.03, -1, 0.07], e: [0.03, -Math.cos((4 - k) * D2R), Math.sin((4 - k) * D2R)], foot });
        return { a: Object.assign({}, base, { lL: J(16, -15) }), b: Object.assign({}, base, { lL: J(95, -15) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.3]] },

    /* Un pas vers l'avant, descente jusqu'au genou arrière près du sol, retour debout ; la jambe gauche avance, le pied droit reste en appui. */
    { id: 'e0054', lib: true, name: 'Fente à la barre', en: 'Barbell lunge', side: true, mus: { gluteL: 1, vasteLatL: 1, vasteMedL: 1, droitFemL: 2 }, cam: { yaw: 70, pitch: 8 },
      props: [barbell()], poses: FENTE(BDOS), seq: FENTE_SEQ },

    { id: 'e0336', lib: true, name: 'Fente aux haltères', en: 'Dumbbell lunge', side: true, mus: { gluteL: 1, vasteLatL: 1, vasteMedL: 1, droitFemL: 2 }, cam: { yaw: 70, pitch: 8 },
      props: dbs(), poses: FENTE((s, y, z) => HPEND(s, 0.31, y, z)), seq: FENTE_SEQ },

    { id: 'e0413', lib: true, name: 'Squat aux haltères', en: 'Dumbbell squat', mus: mus(m2('vasteLat', 1), m2('vasteMed', 1), m2('droitFem', 2), m2('glute', 1)), cam: { yaw: 40, pitch: 8 },
      props: dbs(),
      poses: (() => { const J = (s) => flatF(s * 0.13, 0.02, { toe: [s * 0.15, 0, 1], p: [s * 0.25, 0, 1] });
        return { a: { pelvis: [0, 0.915, 0], rot: [5, 0, 0], neck: [-4, 0, 0], lL: J(1), lR: J(-1), aL: HPEND(1, 0.31, 0.68, 0.04), aR: HPEND(-1, 0.31, 0.68, 0.04) },
          b: { pelvis: [0, 0.50, -0.24], rot: [35, 0, 0], neck: [-20, 0, 0], lL: J(1), lR: J(-1), aL: HPEND(1, 0.36, 0.19, 0.06), aR: HPEND(-1, 0.36, 0.19, 0.06) } }; })(),
      seq: [['a', 0.5, 1.3], ['b', 0.3, 1.3]] },

    { id: 'Plie_Dumbbell_Squat', lib: true, name: 'Squat plié avec haltère', en: 'Plie dumbbell squat', mus: mus(m2('vasteLat', 1), m2('vasteMed', 1), m2('droitFem', 2), m2('glute', 1), m2('grandAdd', 2)), cam: { yaw: 25, pitch: 8 },
      props: [HVERT()],
      poses: (() => { const J = (s) => flatF(s * 0.36, 0.02, { toe: [s * 0.75, 0, 1], p: [s * 1.05, 0, 1] });
        return { a: { pelvis: [0, 0.87, 0], rot: [4, 0, 0], neck: [-4, 0, 0], lL: J(1), lR: J(-1), aL: HV(1, 0.665, 0.23), aR: HV(-1, 0.665, 0.23) },
          b: { pelvis: [0, 0.55, -0.20], rot: [22, 0, 0], neck: [-14, 0, 0], lL: J(1), lR: J(-1), aL: HV(1, 0.32, 0.12), aR: HV(-1, 0.32, 0.12) } }; })(),
      seq: [['a', 0.5, 1.3], ['b', 0.3, 1.3]] },

    { id: 'e0124', lib: true, name: 'Squat pieds écartés à la barre', en: 'Barbell wide squat', mus: mus(m2('vasteLat', 1), m2('vasteMed', 1), m2('droitFem', 2), m2('grandAdd', 1), m2('longAdd', 1), m2('gracile', 1), m2('pectine', 1), m2('glute', 2), m2('bicFem', 2), m2('semi', 2)), cam: { yaw: 30, pitch: 8 },
      props: [barbell()],
      poses: (() => { const J = (s) => flatF(s * 0.34, 0.02, { toe: [s * 0.65, 0, 1], p: [s * 1.0, 0, 1] });
        return { a: { pelvis: [0, 0.88, 0], rot: [6, 0, 0], neck: [-4, 0, 0], lL: J(1), lR: J(-1), aL: BDOS(1), aR: BDOS(-1) },
          b: { pelvis: [0, 0.48, -0.17], rot: [32, 0, 0], neck: [-20, 0, 0], lL: J(1), lR: J(-1), aL: BDOS(1), aR: BDOS(-1) } }; })(),
      seq: [['a', 0.5, 1.3], ['b', 0.3, 1.3]] },

    /* Charnière de hanche de e0085, barre sur les trapèzes : dos droit, genoux un peu fléchis. */
    { id: 'e0044', lib: true, name: 'Good morning à la barre', en: 'Barbell good morning', mus: mus(m2('bicFem', 1), m2('semi', 1), m2('glute', 1), m2('low', 2)), cam: { yaw: 125, pitch: 8 },
      props: [barbell()],
      poses: {
        a: { pelvis: [0, 0.92, 0], rot: [5, 0, 0], neck: [-4, 0, 0], lL: flatF(0.12, 0.02), lR: flatF(-0.12, 0.02), aL: BDOS(1), aR: BDOS(-1) },
        b: { pelvis: [0, 0.86, -0.25], rot: [74, 0, 0], neck: [-28, 0, 0], lL: flatF(0.12, 0.02, { p: [0, 0, 1] }), lR: flatF(-0.12, 0.02, { p: [0, 0, 1] }), aL: BDOS(1), aR: BDOS(-1) },
      },
      seq: [['a', 0.5, 1.5], ['b', 0.3, 1.4]] },

    /* À quatre pattes, bras tendus : la cuisse gauche part vers l'arrière jusqu'à l'horizontale, genou à 90° du début à la fin ; mains, genou droit et bassin fixes. */
    { id: 'Glute_Kickback', lib: true, name: 'Kickback fessier', en: 'Glute kickback', side: true, sol: true, mus: { gluteL: 1 }, cam: { yaw: 115, pitch: 15 },
      poses: (() => { const M = (s) => ({ at: [s * 0.21, 0.03, 0.44], hand: 'flat', hdir: [0, 0, 1], p: [s * 0.3, 0, -1] }); const PA = (s) => KN(s, { e: [0, -0.08, -1], foot: 54, toes: -20 });   // tibia et pied poussés sous le sol : le sol invisible les pose, dessus du pied à plat
        const base = { pelvis: [0, 0.49, 0], rot: [75, 0, 0], neck: [-12, 0, 0], lR: PA(-1), aL: M(1), aR: M(-1) };
        const J = (th, foot) => ({ d: [0.02, -Math.cos(th * D2R), -Math.sin(th * D2R)], e: [0, Math.sin(th * D2R), -Math.cos(th * D2R)], foot });
        return { a: Object.assign({}, base, { lL: PA(1) }), b: Object.assign({}, base, { lL: J(88, 15) }) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.3]] },

    /* Couché sur le côté droit (tête vers +z, ventre vers +x), coude droit au sol et tête dans la main, main gauche au sol devant le buste : la jambe gauche tendue monte, orteils vers l'avant. */
    { id: 'e0710', lib: true, name: 'Abduction de hanche au sol', en: 'Side hip abduction', side: true, mus: { moyFessL: 1, tflL: 2 }, cam: { yaw: 75, pitch: 28 },
      poses: (() => { const base = { float: true, pelvis: [0, 0.212, 0], rot: [90, 0, 0, 90], lumbar: [0, 12, 0], chest: [0, 13, 0], neck: [0, 15, 0],
          lR: { d: [0, -0.045, -1], p: [1, 0, 0], foot: 5 },
          aR: grip([-0.02, 0.41, 0.72], [-0.17, 0.74, 0.65], [0, 0.66, -0.75], { close: 0.1, p: [0.067, -0.08, 0.281] }),
          aL: { at: [0.32, 0.03, 0.32], hand: 'flat', hdir: [1, 0, 0.5], p: [0.3, 0.5, -1] } };
        const J = (th) => ({ d: [0, Math.sin(th * D2R), -Math.cos(th * D2R)], p: [1, 0, 0], foot: 5 });
        return { a: Object.assign({}, base, { lL: J(-4) }), b: Object.assign({}, base, { lL: J(38) }) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.3]] },

    /* Pieds très écartés, pointes et genoux ouverts, mains entre les cuisses : la barre monte à la verticale devant les tibias, buste plus droit qu'en e0032, disques au sol en bas. */
    { id: 'e0117', lib: true, name: 'Soulevé de terre sumo à la barre', en: 'Barbell sumo deadlift', mus: mus(m2('vasteLat', 1), m2('vasteMed', 1), m2('grandAdd', 1), m2('longAdd', 1), m2('glute', 1), m2('low', 1), m2('droitFem', 2), m2('gracile', 2), m2('pectine', 2), m2('bicFem', 2), m2('semi', 2), m2('trapSup', 2), m2('flex', 2)), cam: { yaw: 35, pitch: 8 },
      props: [barbell()],
      poses: (() => { const J = (s) => flatF(s * 0.42, 0.02, { toe: [s * 0.75, 0, 1], p: [s * 1.05, 0, 1] });
        const P = (y, z, rot, neck, by, bz) => { const A = (s) => grip([s * 0.16, by, bz], [0, -1, 0], [0, 0, -1], { p: [s * 0.3, 0, -1] });
          return { pelvis: [0, y, z], rot: [rot, 0, 0], neck: [neck, 0, 0], lL: J(1), lR: J(-1), aL: A(1), aR: A(-1) }; };
        return { a: P(0.86, 0, 4, -4, 0.672, 0.17), m: P(0.73, -0.11, 30, -16, 0.475, 0.195), b: P(0.565, -0.21, 50, -25, 0.20, 0.12) }; })(),
      seq: [['a', 0.5, 0.8], ['m', 0, 0.7], ['b', 0.5, 0.7], ['m', 0, 0.8]] },

    /* Buste penché à 55°, jambes un peu fléchies et immobiles : la barre part sous les épaules, devant les genoux, et arrive contre le ventre, coudes le long du buste. */
    { id: 'e0027', lib: true, name: 'Rowing buste penché à la barre', en: 'Barbell bent over row', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('deltP', 1), m2('trapMoy', 2), m2('rhomb', 2), m2('biceps', 2), m2('brach', 2), m2('brachio', 2)), cam: { yaw: 140, pitch: 25 },
      props: [barbell()],
      poses: PENCHE((s) => grip([s * 0.26, 0.45, 0.20], [0, -1, 0], [0, 0, -1], { p: [s * 0.3, 0, -1] }),
        (s) => grip([s * 0.26, 0.83, 0.045], [0, -0.82, 0.57], [0, -0.57, -0.82], { p: [s * 0.2, 1, -0.6] })),
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.1]] },

    /* Même geste que e0027, un haltère dans chaque main, paumes face à face : les haltères passent à côté des cuisses et finissent de chaque côté du ventre. */
    { id: 'e0293', lib: true, name: 'Rowing buste penché aux haltères', en: 'Dumbbell bent over row', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('deltP', 1), m2('trapMoy', 2), m2('rhomb', 2), m2('biceps', 2), m2('brach', 2), m2('brachio', 2)), cam: { yaw: 140, pitch: 25 },
      props: dbs(),
      poses: PENCHE((s) => grip([s * 0.29, 0.45, 0.17], [s * 0.15, -1, 0], [-s, 0, 0], { p: [s * 0.3, 0, -1] }),
        (s) => grip([s * 0.30, 0.83, 0.03], [0, -0.92, 0.38], [-s, 0, 0], { p: [s * 0.2, 1, -0.6] })),
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.1]] },

    /* ---------- Trapèzes et rowings verticaux (lot D2) ---------- */
    /* Mains serrées : la barre monte à la verticale devant le buste jusque sous le menton, coudes plus hauts que les mains. */
    { id: 'e0120', lib: true, name: 'Tirage menton (rowing debout) à la barre', en: 'Barbell upright row', mus: mus(m2('trapSup', 1), m2('trapInf', 2), m2('deltM', 2), m2('deltA', 2), m2('biceps', 2), m2('brach', 2), m2('brachio', 2)), cam: { yaw: 145, pitch: 10 },
      props: [barbell()],
      poses: DEBOUT((s) => grip([s * 0.10, 0.745, 0.18], [-s * 0.1, -1, 0], [0, 0, -1], { p: [s * 0.8, 0, -0.6] }),
        (s) => grip([s * 0.10, 1.42, 0.245], [-s * 0.47, -0.82, 0.33], [0, 0, -1], { p: [s, 0.5, 0] })),
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.2]] },

    /* Mains écartées : même geste, la barre s'arrête en bas de la poitrine, coudes un peu au-dessus des épaules. */
    { id: 'e0123', lib: true, name: 'Tirage menton prise large à la barre', en: 'Barbell wide-grip upright row', mus: mus(m2('deltM', 1), m2('deltA', 1), m2('deltP', 2), m2('trapSup', 2), m2('trapInf', 2), m2('biceps', 2), m2('brach', 2), m2('brachio', 2)), cam: { yaw: 40, pitch: 10 },
      props: [barbell()],
      poses: DEBOUT((s) => grip([s * 0.36, 0.757, 0.18], [0, -1, 0], [0, 0, -1], { p: [s * 0.8, 0, -0.6] }),
        (s) => grip([s * 0.36, 1.22, 0.225], [-s * 0.2, -0.9, 0.38], [0, 0, -1], { p: [s, 0.6, -0.4] })),
      seq: [['a', 0.3, 1.1], ['b', 0.4, 1.2]] },

    /* Haussements : même geste que wl28, seules les épaules montent. */
    { id: 'e0095', lib: true, name: 'Haussement d\'épaules (shrug) à la barre', en: 'Barbell shrug', mus: mus(m2('trapSup', 1)), cam: { yaw: 140, pitch: 10 },
      props: [barbell()],
      poses: HAUSSE(BCU(0.26), 0.722),
      seq: [['a', 0.3, 0.9], ['b', 0.5, 1.1]] },

    { id: 'e0406', lib: true, name: 'Haussement d\'épaules (shrug) aux haltères', en: 'Dumbbell shrug', mus: mus(m2('trapSup', 1)), cam: { yaw: 140, pitch: 10 },
      props: dbs(),
      poses: HAUSSE((s, y) => TBA(s, 0.31, y), 0.70),
      seq: [['a', 0.3, 0.9], ['b', 0.5, 1.1]] },

    /* Debout dans le cadre guidé (même machine que e0757, avancée pour que la barre passe devant les cuisses) : barre et disques coulissent sur les tiges. */
    { id: 'e0767', lib: true, name: 'Haussement d\'épaules (shrug) à la Smith machine', en: 'Smith shrug', mus: mus(m2('trapSup', 1)), cam: { yaw: 140, pitch: 10 },
      props: [fn((C) => { const g = mul(add(C.hand('L').grip, C.hand('R').grip), 0.5), z = 0.1075;   // axe de la barre du modèle : y 1,505, z 0,0625
        return [MESH('smith', [0, 0, z], { part: 'frame' }), MESH('smith', [0, g[1] - 1.505, z], { part: 'barre', held: true }),
          hid(cyl(add(g, [-0.75, 0, 0]), add(g, [0.75, 0, 0]), 0.016, BAR, { held: true, name: 'barre' }))]; })],
      poses: HAUSSE(BCU(0.30), 0.717),
      seq: [['a', 0.3, 0.9], ['b', 0.5, 1.1]] },

    /* ---------- Épaules (lot E1) ---------- */
    /* Barre derrière la nuque, au bas des oreilles : tête un peu avancée, la barre monte derrière elle jusqu'au-dessus du crâne. */
    { id: 'e0086', lib: true, name: 'Développé militaire nuque assis à la barre', en: 'Barbell seated behind head military press', mus: mus(m2('deltM', 1), m2('deltP', 2), m2('triceps', 2), m2('trapSup', 2), m2('trapInf', 2), m2('serr', 2), m2('infra', 2), m2('supra', 2)), cam: { yaw: 130, pitch: 10 },
      props: [barbell(), fn(() => bench(-0.40, 0.24, 0.45))],
      poses: (() => { const P = (A) => ({ float: true, pelvis: [0, 0.606, -0.05], rot: [2, 0, 0], chest: [3, 0, 0], neck: [14, 0, 0], lL: flatF(0.22, 0.42), lR: flatF(-0.22, 0.42), aL: A(1), aR: A(-1) });
        return { a: P((s) => grip([s * 0.46, 1.27, -0.128], [0, 1, 0], [0, 0, 1], { p: [s, -0.6, -0.5] })), b: P((s) => grip([s * 0.46, 1.68, -0.10], [s * 0.2, 1, 0], [0, 0, 1], { p: [s, -0.2, -0.2] })) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    /* Paumes vers le visage et coudes devant en bas ; les coudes s'ouvrent et les mains tournent pendant la montée, paumes vers l'avant en haut. */
    { id: 'e2137', lib: true, name: 'Développé Arnold aux haltères', en: 'Dumbbell arnold press', mus: mus(m2('deltA', 1), m2('deltM', 2), m2('pecClav', 2), m2('triceps', 2), m2('trapSup', 2), m2('trapInf', 2), m2('serr', 2)), cam: { yaw: 35, pitch: 8 },
      props: [...dbs(), fn(() => UPB())],
      poses: (() => { const P = (A) => ({ float: true, pelvis: [0, 0.607, -0.02], rot: [-8, 0, 0], neck: [4, 0, 0], lL: flatF(0.24, 0.40), lR: flatF(-0.24, 0.40), aL: A(1), aR: A(-1) });
        return { a: P((s) => grip([s * 0.19, 1.17, 0.115], [0, 1, 0], [-s * 0.15, 0, -1], { p: [s * 0.1, -1, 1] })),
          m: P((s) => grip([s * 0.29, 1.35, 0.05], [0, 1, 0], [-s, 0, 0.3], { p: [s, -0.6, 0.5] })),
          b: P((s) => grip([s * 0.17, 1.732, -0.06], [0, 1, 0.05], [0, -0.05, 1], { p: [s, -0.2, 0] })) }; })(),
      seq: [['a', 0.3, 0.7], ['m', 0, 0.8], ['b', 0.3, 0.8], ['m', 0, 0.7]] },

    /* Couché sur le côté gauche (tête vers +z, ventre vers -x : e0710 en miroir) : le bras droit, presque tendu, monte de la cuisse à la verticale. */
    { id: 'Lying_One-Arm_Lateral_Raise', lib: true, interp: 'arc', tendu: 13, name: 'Élévation latérale allongé à un bras', en: 'Lying one-arm lateral raise', side: true, mus: { deltMR: 1, supraR: 2 }, cam: { yaw: -75, pitch: 28 },
      props: [dbIn('R')],
      poses: (() => { const base = { float: true, pelvis: [0, 0.212, 0], rot: [90, 0, 0, -90], lumbar: [0, -12, 0], chest: [0, -13, 0], neck: [0, -15, 0],
          lL: { d: [0, -0.045, -1], p: [-1, 0, 0], foot: 5 }, lR: { d: [0, -0.07, -1], p: [-1, 0, 0], foot: 5 },
          aL: grip([0.02, 0.41, 0.72], [0.17, 0.74, 0.65], [0, 0.66, -0.75], { close: 0.1, p: [-0.067, -0.08, 0.281], tendu: false }) };
        const S = [0.022, 0.501, 0.344], J = (G, n) => Object.assign({}, base, { aR: reach(S, G, n, { p: [1, 0, 0] }) });
        return { a: J([-0.02, 0.465, -0.33], [0, -1, 0]), b: J([-0.02, 1.18, 0.344], [0, 0, -1]) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    /* ---------- Épaules (lot E2) ---------- */
    /* Debout, buste immobile : un bras monte devant jusqu'aux yeux, redescend, puis l'autre. */
    { id: 'e0310', lib: true, interp: 'fk', tendu: 12, name: 'Élévation frontale aux haltères', en: 'Dumbbell front raise', mus: mus(m2('deltA', 1), m2('pecClav', 2), m2('deltM', 2), m2('bicCourt', 2)), cam: { yaw: 35, pitch: 8 },
      props: dbs(),
      poses: (() => { const { a, b } = DEBOUT(FRONT(21, 0.18, [0, 0, -1]), FRONT(106, 0.18, [0, 0, -1])); return { a, b: Object.assign({}, b, { aR: a.aR }), c: Object.assign({}, b, { aL: a.aL }) }; })(),
      seq: [['a', 0.2, 1.1], ['b', 0.3, 1.2], ['a', 0.2, 1.1], ['c', 0.3, 1.2]] },

    { id: 'e0041', lib: true, interp: 'fk', tendu: 12, name: 'Élévation frontale à la barre', en: 'Barbell front raise', mus: mus(m2('deltA', 1), m2('pecClav', 2), m2('deltM', 2), m2('bicCourt', 2), m2('trapSup', 2), m2('trapInf', 2), m2('serr', 2)), cam: { yaw: 40, pitch: 8 },
      props: [barbell({ plate: 0.14, pin: 0.70 })],
      poses: DEBOUT(FRONT(16.5, 0.20, [0, 0, -1]), FRONT(106, 0.20, [0, 0, -1])),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.3]] },

    /* La main droite tient la poignée, la gauche recouvre ses doigts ; la poignée reste perpendiculaire aux avant-bras. */
    { id: 'wl37', st: false, interp: 'fk', tendu: 12, name: 'Élévation frontale à deux mains avec un haltère', en: 'Two-hand dumbbell front raise', leaf: 'epaules', p: 'shoulders', s: ['chest', 'biceps'], mus: mus(m2('deltA', 1), m2('pecClav', 2), m2('deltM', 2), m2('bicCourt', 2)), cam: { yaw: 40, pitch: 8 },
      props: [dbIn('R')],
      poses: (() => { const M = (deg) => (s) => FRONT(deg, 0.007, [-1, 0, 0], { tendu: s > 0 ? 10 : 15, close: s > 0 ? 0.48 : 1, p: rotX([s, 0, -0.5], -deg) })(s);   // p : coudes un peu ouverts, bras hors du buste
        return DEBOUT(M(28), M(106)); })(),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.3]] },

    /* ---------- Pectoraux (lot C1) ---------- */
    { id: 'e0308', lib: true, interp: 'fk', tendu: 13, name: 'Écarté couché aux haltères', en: 'Dumbbell fly', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2)), cam: { yaw: 55, pitch: 22 },
      props: [...dbs(), fn(() => bench(-0.75, 0.25, 0.44))],
      poses: { a: COUCHE(OUV(S0, -10)), b: COUCHE(OUV(S0, 88)) },
      seq: [['a', 0.3, 1.4], ['b', 0.2, 1.3]] },

    { id: 'e0319', lib: true, interp: 'fk', tendu: 13, name: 'Écarté incliné aux haltères', en: 'Dumbbell incline fly', mus: mus(m2('pecClav', 1), m2('pecStern', 2)), cam: { yaw: 60, pitch: 18 },
      props: [...dbs(), fn(() => INB())],
      poses: (() => { const P = (deg) => ({ float: true, pelvis: [0, 0.621, 0.05], rot: [-50, 0, 0], neck: [10, 0, 0], lL: flatF(0.24, 0.56, { p: [0.4, 1, 0.3] }), lR: flatF(-0.24, 0.56, { p: [-0.4, 1, 0.3] }), aL: OUV(SI, deg)(1), aR: OUV(SI, deg)(-1) });
        return { a: P(-10), b: P(88) }; })(),
      seq: [['a', 0.3, 1.4], ['b', 0.2, 1.3]] },

    /* Prise de wl37 : la main droite tient la poignée, la gauche recouvre ses doigts ; poignée perpendiculaire aux avant-bras, tout tourne d'un bloc. */
    { id: 'e0375', lib: true, interp: 'fk', tendu: 12, name: 'Pull-over à l\'haltère', en: 'Dumbbell pullover', mus: mus(m2('pecStern', 1), m2('lat', 2), m2('grandRond', 2), m2('triLong', 2)), cam: { yaw: 78, pitch: 16 },
      props: [dbIn('R'), fn(() => bench(-0.75, 0.25, 0.44))],
      poses: (() => { const M = (deg) => COUCHE((s) => PULL(deg, [0.007, 0.68, 0], [-0.198, 0.68, 0], [-1, 0, 0], [1, 0, 0.5], { tendu: s > 0 ? 10 : 14, close: s > 0 ? 0.48 : 1 })(s)); return { a: M(0), b: M(80) }; })(),
      seq: [['a', 0.3, 1.5], ['b', 0.2, 1.4]] },

    { id: 'e0073', lib: true, interp: 'fk', tendu: 13, name: 'Pull-over à la barre', en: 'Barbell pullover', mus: mus(m2('pecStern', 1), m2('lat', 2), m2('grandRond', 2), m2('triLong', 2)), cam: { yaw: 78, pitch: 16 },
      props: [barbell({ plate: 0.12, pin: 0.45, half: 0.60 }), fn(() => bench(-0.75, 0.25, 0.44))],
      poses: (() => { const M = (deg) => COUCHE(PULL(deg, [0.20, 0.68, 0], [0, 1, -0.12], [0, 0.12, 1], [0.15, 0, 1])); return { a: M(0), b: M(82) }; })(),
      seq: [['a', 0.3, 1.5], ['b', 0.2, 1.4]] },

    { id: 'e0030', lib: true, name: 'Développé couché prise serrée à la barre', en: 'Barbell close-grip bench press', mus: mus(m2('triMed', 1), m2('triLat', 1), m2('triLong', 2), m2('pecStern', 2), m2('pecClav', 2), m2('deltA', 2)), cam: { yaw: 55, pitch: 22 },
      props: [barbell(), fn(() => [...bench(-0.75, 0.25, 0.44), hid(cyl([0.55, 0, -0.62], [0.55, 1.25, -0.62], 0.03, FRAME)), hid(cyl([-0.55, 0, -0.62], [-0.55, 1.25, -0.62], 0.03, FRAME)), MESH('banc_couche', [0, 0, -0.13], { part: 'montants', s: [1.72, 1.74, 1] })])],
      poses: { a: COUCHE((s) => grip([s * 0.19, 1.26, -0.40], [0, 1, -0.12], [0, 0.12, 1], { tendu: 12, p: [s * 0.1, -1, 1] })),
        b: COUCHE((s) => grip([s * 0.19, 0.749, -0.225], [0, 1, -0.25], [0, 0.25, 1], { p: [s * 0.8, -0.7, 0.3] })) },   // pôles choisis pour l'écart des mains : 13 mm de variation au plus
      seq: [['a', 0.4, 1.3], ['b', 0.2, 1.1]] },

    /* Corps et banc décliné de e0282 (dessus y = 0,65 + 0,364 z). */
    { id: 'e0033', lib: true, name: 'Développé décliné à la barre', en: 'Barbell decline bench press', mus: mus(m2('pecAbd', 1), m2('pecStern', 2), m2('triceps', 2), m2('deltA', 2)), cam: { yaw: 55, pitch: 22 },
      props: [barbell(), fn(() => [tbox([0, 0.502, -0.325], [0.30, 0.06, 1.437], -20, WL_DK, { name: 'banc' }), box([0, 0.135, -0.88], [0.26, 0.27, 0.05], WL_CH, { name: 'banc' }), box([0, 0.35, 0.26], [0.26, 0.70, 0.05], WL_CH, { name: 'banc' }),
        cyl([0, 0.75, 0.33], [0, 0.86, 0.60], 0.025, WL_CH, { name: 'banc' }), cyl([0.17, 0.86, 0.60], [-0.17, 0.86, 0.60], 0.045, WL_VI, { name: 'boudin' })])],
      poses: (() => { const P = (M) => ({ float: true, pelvis: [0, 0.825, -0.02], rot: [-111, 0, 0], neck: [8, 0, 0], lL: { at: [0.11, 0.78, 0.50], p: [0.1, 1, 0.3] }, lR: { at: [-0.11, 0.78, 0.50], p: [-0.1, 1, 0.3] }, aL: M(1), aR: M(-1) });
        return { a: P((s) => grip([s * 0.40, 1.289, -0.42], [0, 1, -0.05], [0, 0.05, 1], { tendu: 12, p: [s, -0.3, 0.2] })), b: P((s) => grip([s * 0.40, 0.869, -0.30], [0, 1, -0.05], [0, 0.05, 1], { p: [s, -0.6, 0.3] })) }; })(),
      seq: [['a', 0.4, 1.3], ['b', 0.2, 1.1]] },

    /* ---------- Biceps et avant-bras à la barre (lot B1) ---------- */
    /* Bras et angle de port réglés pose par pose : bras presque tendu, l'épaule tourne un peu avec la main ; sans ce réglage l'écart des mains varie de 19 mm (94 en pronation). */
    { id: 'e0031', lib: true, interp: 'fk', name: 'Curl à la barre', en: 'Barbell curl', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 1), m2('brachio', 2), m2('flex', 2)), cam: { yaw: 35, pitch: 8 },
      props: [barbell({ half: 0.75, plate: 0.15, pin: 0.58, pw: 0.05 })],
      poses: (() => { const base = { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02) }, A = { u: [0.141, -1, 0.143], carry: -0.041 }, B = { u: [0.08, -1, 0.121], carry: 0 };
        return { a: Object.assign({}, base, { aL: curlB(1, 18, A), aR: curlB(-1, 18, A) }), b: Object.assign({}, base, { aL: curlB(1, 132, B), aR: curlB(-1, 132, B) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    { id: 'e0080', lib: true, interp: 'fk', name: 'Curl inversé à la barre', en: 'Barbell reverse curl', mus: mus(m2('brachio', 1), m2('brach', 1), m2('biceps', 2), m2('ext', 2)), cam: { yaw: 35, pitch: 8 },
      props: [barbell({ half: 0.70, plate: 0.15, pin: 0.53, pw: 0.05 })],
      poses: (() => { const base = { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02) }, A = { u: [0.021, -1, 0.137], carry: 0.062, palm: 'dos' }, B = { u: [0.062, -1, 0.137], carry: 0, palm: 'dos' };
        const M = (s, th, o, r) => { const L = curlB(s, th, o), { db, nb } = L.hand; L.hand = { db, nb: add(mul(nb, Math.cos(r * D2R)), mul(cross(db, nb), s * Math.sin(r * D2R))) }; return L; };   // r : paume tournée de r degrés autour de l'avant-bras (pronation un peu incomplète)
        return { a: Object.assign({}, base, { aL: M(1, 24, A, -7.5), aR: M(-1, 24, A, -7.5) }), b: Object.assign({}, base, { aL: M(1, 130, B, 1.7), aR: M(-1, 130, B, 1.7) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    { id: 'e0126', lib: true, name: 'Curl poignets à la barre', en: 'Barbell wrist curl', mus: mus(m2('flex', 1)), cam: { yaw: 50, pitch: 15 },
      props: [barbell({ half: 0.55, plate: 0.12, pin: 0.40, pw: 0.05 }), fn(() => bench(-0.90, 0.12, 0.45))],
      poses: { a: POIGN(-40, 1), b: POIGN(45, 1) },
      seq: [['a', 0.3, 1.0], ['b', 0.3, 1.0]] },

    { id: 'e0082', lib: true, name: 'Curl poignets en pronation à la barre', en: 'Barbell reverse wrist curl', mus: mus(m2('ext', 1)), cam: { yaw: 50, pitch: 22 },
      props: [barbell({ half: 0.55, plate: 0.12, pin: 0.40, pw: 0.05 }), fn(() => bench(-0.90, 0.12, 0.45))],
      poses: { a: POIGN(-45, -1), b: POIGN(45, -1) },
      seq: [['a', 0.3, 1.0], ['b', 0.3, 1.0]] },

    /* ---------- Triceps (lot B2) ---------- */
    /* Bras verticaux et immobiles, paumes face à face : seuls les avant-bras tournent autour du coude, haltères de chaque côté de la tête. */
    { id: 'e0351', lib: true, interp: 'fk', name: 'Extension triceps allongé aux haltères', en: 'Dumbbell lying triceps extension', mus: mus(m2('triLong', 1), m2('triLat', 1), m2('triMed', 1)), cam: { yaw: 78, pitch: 16 },
      props: [...dbs(), fn(() => bench(-0.75, 0.25, 0.44))],
      poses: (() => { const M = (th) => COUCHE((s) => curlB(s, th, { u: [0, 0, 1], carry: 0, palm: 'neutre', x: { p: [0, 0, 1] } })); return { a: M(10), b: M(115) }; })(),
      seq: [['a', 0.3, 1.3], ['b', 0.2, 1.2]] },

    /* Mains au bord du banc derrière soi, talons posés sur un second banc identique : seuls les coudes plient, le bassin descend près du banc. */
    { id: 'e0812', lib: true, name: 'Dips triceps (jambes sur un banc)', en: 'Triceps dip (bench leg)', mus: mus(m2('triMed', 1), m2('triLat', 1), m2('triLong', 2), m2('pec', 2), m2('deltA', 2)), cam: { yaw: 105, pitch: 10 },
      props: [fn(() => [-0.38, 0.87].flatMap((z) => [hid(box([0, 0.415, z], [1.2, 0.07, 0.30], PAD, { name: 'banc' })), MESH('banc_plat', [0, 0, z], Object.assign({ s: [0.30 / 0.415, 0.45 / 0.438, 1.2 / 1.402] }, yawAx(90)))]))],
      poses: (() => { const P = (y, z, rot) => { const L = (s) => ({ at: [s * 0.10, 0.550, 0.775], foot: { toe: [0, 0.87, 0.5], up: [0, 0.5, -0.87] }, p: [s * 0.1, 1, 0.1] }), A = (s) => ({ at: [s * 0.21, 0.487, -0.26], hand: 'flat', hdir: [0, 0, 1], p: [s * 0.4, 0.2, -1] });
          return { float: true, pelvis: [0, y, z], rot: [rot, 0, 0], neck: [-4, 0, 0], lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) }; };
        return { a: P(0.616, -0.055, 0), b: P(0.42, -0.049, 1) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    /* ---------- Machines jambes et lombaires (lot M1) : Forma, axe du levier sur l'articulation qui travaille ---------- */
    /* Assis, cuisses calées sous le coussin fixe : seuls les genoux plient, le boudin reste derrière les chevilles et passe sous le siège. */
    { id: 'e0599', lib: true, name: 'Leg curl assis à la machine', en: 'Lever seated leg curl', mus: mus(m2('semi', 1), m2('bicFem', 1), m2('gastroMed', 2), m2('gastroLat', 2)), cam: { yaw: 60, pitch: 6 },
      props: [PILE('legcurl_assis', [0, 0, 0], came({ levier: -0.16 }), [[-0.66, 0.552, 1.62, -0.16]]), fn(() => [MESH('legcurl_assis', [0, 0, 0], { part: 'frame', held: true })]),
        /* Le levier suit les tibias autour de l'axe des genoux (dessiné à -23,6°, tibia à -6,6° au départ). */
        fn((C) => { const P = [0, C.J.kneeL[1], C.J.kneeL[2]]; return [ROTM('legcurl_assis', 'levier', [0, 0, 0], P, 'x', angX(C.J.ankleL, P) + 6.6 * D2R, { held: true })]; })],
      poses: (() => { const P = (k) => { const L = (s) => ({ d: [s * 0.03, 0.06, 1], e: [0, Math.sin((3.4 - k) * D2R), Math.cos((3.4 - k) * D2R)], foot: -5 }), A = (s) => grip([s * 0.30, 0.595, -0.17], [-s * 0.2, -0.98, 0], [-s * 0.98, 0.2, 0], { p: [s, 0.2, -0.6] });
          return { float: true, pelvis: [0, 0.69, -0.08], rot: [-15, 0, 0], neck: [10, 0, 0], lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) }; };
        return { a: P(10), b: P(107) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.4]] },

    /* Debout sur la marche, mains sur les poignées : la jambe gauche, genou à angle fixe, part vers l'arrière avec le boudin ; bassin, dos et jambe d'appui fixes. */
    { id: 'wl38', st: false, name: 'Extension de hanche debout à la machine', en: 'Lever standing hip extension', side: true, leaf: 'fessiers-ischios', p: 'glutes', s: ['hamstrings'], mus: { gluteL: 1, bicFemL: 2, semiL: 2 }, cam: { yaw: 120, pitch: 8 },
      props: [PILE('multi_hanche', [0, 0, 0], came({ levier: -0.25 }), [[0, 0.552, 1.62, 1.02]]), fn(() => [MESH('multi_hanche', [0, 0, 0], { part: 'frame', held: true })]),
        /* Le levier suit la cuisse autour de l'axe de la hanche (cuisse à -67° au départ). */
        fn((C) => { const P = [0, C.J.hipL[1], C.J.hipL[2]]; return [ROTM('multi_hanche', 'levier', [0, 0, 0], P, 'x', angX(C.J.kneeL, P) + 67 * D2R, { held: true })]; })],
      poses: (() => { const base = { float: true, pelvis: [-0.02, 1.035, 0], rot: [15, 0, 0], neck: [-9, 0, 0], lR: { at: [-0.10, 0.20, 0], foot: 'flat' } }, A = (s) => grip([s * 0.20, 1.22, 0.62], [0, 0.1, 1], [-s, 0, 0], { p: [s * 0.4, -1, -0.3] });
        const J = (th) => ({ d: [0.03, -Math.cos(th * D2R), Math.sin(th * D2R)], e: [0.03, -Math.cos((th - 14) * D2R), Math.sin((th - 14) * D2R)], foot: -5 });
        return { a: Object.assign({ lL: J(23), aL: A(1), aR: A(-1) }, base), b: Object.assign({ lL: J(-28), aL: A(1), aR: A(-1) }, base) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.4]] },

    /* Buste couché sur le coussin, avant-bras posés, genou droit sur le coussin du milieu, pied droit devant sa plaque : la cuisse gauche, genou à angle fixe, monte jusqu'à l'alignement du buste, plante du pied contre la plaque du levier. */
    { id: 'e2286', lib: true, name: 'Extension de hanche à la machine v. 2', en: 'Lever hip extension v. 2', side: true, mus: { gluteL: 1, bicFemL: 2, semiL: 2 }, cam: { yaw: 115, pitch: 10 },
      props: [PILE('hanche_genoux', [0, 0, 0], came({ levier: -0.2 }), [[-0.56, 0.552, 1.62, 0.60]]), fn(() => [MESH('hanche_genoux', [0, 0, 0], { part: 'frame', held: true })]),
        /* Le levier suit la cuisse autour de l'axe des hanches (cuisse à -85° au départ). */
        fn((C) => { const P = [0, C.J.hipL[1], C.J.hipL[2]]; return [ROTM('hanche_genoux', 'levier', [0, 0, 0], P, 'x', angX(C.J.kneeL, P) + 85 * D2R, { held: true })]; })],
      poses: (() => { const A = (s) => grip([s * 0.20, 0.80, 0.86], [0, 0, 1], [-s, 0, 0], { p: [s * 0.3, -1, -0.2] });
        const J = (th) => ({ d: [0.02, -Math.cos(th * D2R), -Math.sin(th * D2R)], e: [0.02, -Math.cos((th + 90) * D2R), -Math.sin((th + 90) * D2R)], foot: 0 });
        const P = (th) => ({ float: true, pelvis: [0, 1.05, 0], rot: [85, 0, 0], neck: [-4, 0, 0], lL: J(th), lR: { d: [-0.02, -1, 0], e: [0, -1, -1], foot: 40 }, aL: A(1), aR: A(-1) });
        return { a: P(-5), b: P(85) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.4]] },

    /* Assis, bassin calé, pieds sur la plate-forme, bras croisés : le buste pousse le boudin vers l'arrière ; bas du dos, hanche et thorax partagent le mouvement. */
    { id: 'e0573', lib: true, name: 'Extension du dos à la machine', en: 'Lever back extension', mus: mus(m2('low', 1)), cam: { yaw: 120, pitch: 10 },
      props: [PILE('lombaires_assis', [0, 0, 0], came({ levier: 0.25 }), [[-0.66, 0.552, 1.62, -0.075]]), fn(() => [MESH('lombaires_assis', [0, 0, 0], { part: 'frame' })]),
        /* Le boudin suit les omoplates : son trajet est un cercle autour du bas du dos (rayon 0,4675, 85,9° au départ). */
        fn((C) => { const P = [0, 0.690, -0.075]; return [ROTM('lombaires_assis', 'levier', [0, 0, 0], P, 'x', angX(C.bone('Spine5').at([0, 0.06, -0.1]), P) - 79.1 * D2R, { held: true })]; })],
      poses: (() => { const L = (s) => ({ at: [s * 0.13, 0.20, 0.36], foot: 'flat', toe: [s * 0.15, 0, 1], p: [s * 0.2, 0, 1] });
        const A = (s, x, y, z, k) => ({ atb: [-s * x, y, z], hand: { db: [-s * 0.8, 0.5, k], nb: [-s * 0.2, 0, -1] }, close: 0.1, pb: [s, -0.1, 0.2] });   // bras croisés : avant-bras gauche devant le droit
        const P = (r, l, c, n) => ({ float: true, pelvis: [0, 0.64, -0.08], rot: [r, 0, 0], lumbar: [l, 0, 0], chest: [c, 0, 0], neck: [n, 0, 0], lL: L(1), lR: L(-1), aL: A(1, 0.06, 0.21, 0.238, -0.7), aR: A(-1, 0, 0.13, 0.198, -0.3) });
        return { a: P(12, 17, 8, -4), b: P(-4, -6, -3, 2) }; })(),
      seq: [['a', 0.3, 1.4], ['b', 0.4, 1.6]] },

    /* ---------- Machines épaules et pectoraux (lot M2) : pec deck, un bras de machine sur l'axe vertical de chaque épaule ---------- */
    { id: 'e0596', lib: true, interp: 'fk', name: 'Écarté assis à la machine (butterfly)', en: 'Lever seated fly', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2), m2('bicCourt', 2)), cam: { yaw: 30, pitch: 10 },
      props: PECM(1, 0, 0, 0),
      poses: (() => { const L = (s) => flatF(s * 0.17, 0.40, { p: [s * 0.2, 0, 1] });
        const P = (deg) => { const A = PECD([0.205, 0], 0.98, deg, 0.6015); return { float: true, pelvis: [0, 0.60, 0.022], rot: [0, 0, 0], neck: [0, 0, 0], lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) }; };
        return { a: P(97), b: P(-10) }; })(),
      seq: [['a', 0.3, 1.4], ['b', 0.3, 1.4]] },

    { id: 'e0602', lib: true, interp: 'fk', name: 'Oiseau assis à la machine (reverse fly)', en: 'Lever seated reverse fly', mus: mus(m2('deltP', 1), m2('infra', 2), m2('trapMoy', 2), m2('rhomb', 2)), cam: { yaw: 150, pitch: 12 },
      props: PECM(-1, 8.6, 0.035, -0.021),
      poses: (() => { const L = (s) => flatF(s * 0.24, 0.36, { p: [s * 0.5, 0, 1] });
        const P = (deg) => { const A = PECD([0.205, 0], 1.12, deg, 0.604, true); return { float: true, pelvis: [0, 0.635, -0.009], rot: [4, 0, 0], neck: [0, 0, 0], lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) }; };
        return { a: P(2), b: P(97) }; })(),
      seq: [['a', 0.3, 1.3], ['b', 0.3, 1.4]] },

    /* ---------- Barre en T et pupitres (lot M3) ---------- */
    /* Buste à 45° et jambes immobiles, pieds sur les plateformes : la poignée suit l'arc du levier (pivot au sol, derrière les pieds), du bas des bras tendus au bas de la poitrine. */
    { id: 'e0606', lib: true, name: 'Rowing T-bar à la machine', en: 'Lever t bar row', mus: mus(m2('lat', 1), m2('grandRond', 1), m2('deltP', 1), m2('trapMoy', 2), m2('rhomb', 2), m2('biceps', 2), m2('brach', 2), m2('brachio', 2)), cam: { yaw: 140, pitch: 20 },
      props: [fn(() => [MESH('barre_t', [0, 0, 0], { part: 'frame' })]),
        /* Le levier suit les mains autour du pivot (poignée à 1,53 m, dessinée à 21°) ; k : les mains vont tout droit d'une pose à l'autre, l'arc s'en écarte de 1 % au plus. */
        fn((C) => { const P = [0, 0.12, -1.15], g = sub(mul(add(C.hand('L').grip, C.hand('R').grip), 0.5), P), k = Math.hypot(g[1], g[2]) / 1.53, a = Math.atan2(g[1], g[2]) - 21 * D2R;
          const R = (v) => rotX(v, -a / D2R);
          return [ROTM('barre_t', 'levier', mul(P, 1 - k), P, 'x', a, { held: true, s: k }), MESH('disques', add(P, mul(R([0, 0.1515, 1.525]), k)), { x: R([0, 0.0988, 0.9951]), y: R([0, 0.9951, -0.0988]), z: [-1, 0, 0] })]; })],
      poses: (() => { const L = (s) => ({ at: [s * 0.19, 0.21, 0], foot: 'flat', toe: [s * 0.12, 0, 1], p: [s * 0.22, 0, 1] });
        const G = (a) => [0.12 + 1.53 * Math.sin(a * D2R), -1.15 + 1.53 * Math.cos(a * D2R)];
        const P = (a, p) => { const [y, z] = G(a), w = (a - 92) * D2R, d = [0, Math.sin(w), Math.cos(w)], n = [0, -d[2], d[1]], A = (s) => grip([s * 0.30, y, z], d, n, { p: [s * p[0], p[1], p[2]] }); return { float: true, pelvis: [0, 0.95, -0.22], rot: [45, 0, 0], neck: [-18, 0, 0], lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) }; };
        return { a: P(21, [0.05, -0.3, -1.7]), b: P(36, [0.2, 0.7, -1]) }; })(),   // la main tourne avec la poignée (w) : elle ne glisse pas et ne roule pas dessus
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.3]] },

    /* Assis, buste un peu penché sur le coussin (pente 39°) : bras posés et immobiles, seuls les avant-bras tournent ; bras et angle de port réglés pose par pose pour un écart des mains constant. */
    { id: 'e0070', lib: true, interp: 'fk', name: 'Curl pupitre à la barre', en: 'Barbell preacher curl', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 1), m2('brachio', 2), m2('flex', 2)), cam: { yaw: 35, pitch: 20 },
      props: [barbell({ half: 0.75, plate: 0.15, pin: 0.58, pw: 0.05 }), fn(() => [MESH('pupitre', [0, 0, 0])])],
      poses: (() => { const L = (s) => flatF(s * 0.24, 0.30, { p: [s * 0.45, 0, 1] });
        const P = (th, x, c) => { const A = (s) => curlB(s, th, { u: [x, -Math.sin(23 * D2R), Math.cos(23 * D2R)], carry: c }); return { float: true, pelvis: [0, 0.62, -0.08], rot: [22, 0, 0], neck: [-20, 0, 0], lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) }; };
        return { a: P(18, 0.10, -0.05), b: P(120, 0.04, 0) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.3]] },

    /* Même geste sur un pupitre presque horizontal (26°) ; l'axe des bras du levier passe par les coudes. */
    { id: 'e0592', lib: true, interp: 'fk', name: 'Curl pupitre à la machine', en: 'Lever preacher curl', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 1), m2('brachio', 2), m2('flex', 2)), cam: { yaw: 35, pitch: 10 },
      props: [PILE('pupitre_machine', [0, 0, 0], came({ levier: 0.18 }), [[0.12, 0.522, 1.30, 1.02], [-0.12, 0.522, 1.30, 1.02]]), fn(() => [MESH('pupitre_machine', [0, 0, 0], { part: 'frame' })]),
        /* Le levier tourne autour de l'axe des coudes et suit les mains (poignées dessinées à -10,65° de l'horizontale). */
        fn((C) => { const P = [0, 0.874, 0.333]; return [ROTM('pupitre_machine', 'levier', [0, 0, 0], P, 'x', angX(mul(add(C.hand('L').grip, C.hand('R').grip), 0.5), P) + 10.65 * D2R, { held: true })]; })],
      poses: (() => { const L = (s) => flatF(s * 0.24, 0.30, { p: [s * 0.45, 0, 1] });
        const P = (th, x, c) => { const A = (s) => curlB(s, th, { u: [x, -Math.sin(9 * D2R), Math.cos(9 * D2R)], carry: c }); return { float: true, pelvis: [0, 0.62, -0.08], rot: [24, 0, 0], neck: [-20, 0, 0], lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) }; };
        return { a: P(18, 0.10, -0.05), b: P(120, 0.04, 0) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.3]] },

    /* ---------- Épaule et omoplates (lot K1) ---------- */
    /* Banc, buste et jambes de e0326, immobiles ; les bras presque tendus montent d'un bloc autour des épaules jusqu'à l'alignement du buste. En Y, paumes vers le sol ; en T, paumes vers l'avant. */
    { id: 'e3541', lib: true, interp: 'fk', tendu: 12, name: 'Élévation en Y sur banc incliné aux haltères', en: 'Dumbbell incline y-raise', mus: mus(m2('trapInf', 1), m2('trapMoy', 2), m2('deltM', 2), m2('deltP', 2)), cam: { yaw: 140, pitch: 25 },
      props: VENTRE(),
      poses: { a: COUCHEV([0.04, -1, 0.10], [-0.7, 0, -0.7], [1, 0, 0.3]), b: COUCHEV(BUSTE(45), [0, -0.733, 0.680], [0.7, 0.7, -0.2]) },   // coude vers le dehors et le haut : l'épaule ne se tord pas
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.4]] },

    { id: 'e3542', lib: true, interp: 'fk', tendu: 12, name: 'Élévation en T sur banc incliné aux haltères', en: 'Dumbbell incline t-raise', mus: mus(m2('trapMoy', 1), m2('deltP', 1), m2('rhomb', 2), m2('trapInf', 2), m2('infra', 2)), cam: { yaw: 140, pitch: 25 },
      props: VENTRE(),
      poses: { a: COUCHEV([0.04, -1, 0.10], [-0.7, 0, 0.7], [1, 0, -0.3]), b: COUCHEV(BUSTE(90), [0, 0, 1], [0, 1, -0.4]) },   // coude vers le haut, comme e0380 : l'épaule ne se tord pas
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.4]] },

    /* Debout de profil, poulie à hauteur du coude du côté droit ; coude fixe contre le flanc, seul l'avant-bras tourne (th : degrés vers l'extérieur). */
    { id: 'Cable_Internal_Rotation', lib: true, interp: 'fk', name: 'Rotation interne à la poulie', en: 'Cable internal rotation', side: true, mus: { grandRondR: 1, latR: 2, pecSternR: 2, pecClavR: 2 }, cam: { yaw: 30, pitch: 10 },
      props: [tower(-0.82, 0.22, 2.2, { hp: 1.08 }), cableTo('R', [-0.80, 1.08, 0.28])],
      poses: (() => { const S = [-0.205, 1.368, -0.022], E = [-0.280, 1.079, -0.002];
        const P = (th) => { const s = Math.sin(th * D2R), c = Math.cos(th * D2R), d = [-s, 0, c], n = [c, 0, s];
          return { pelvis: [0, 0.92, 0], lL: flatF(0.15, 0.02), lR: flatF(-0.15, 0.02),
            aL: reach(SH(1), [0.27, 0.74, 0.03], [-1, 0, 0], { p: [0.2, 0, -1] }), aR: grip(add(E, add(mul(d, 0.384), mul(n, 0.028))), d, n, { p: sub(E, S) }) }; };
        return { a: P(38), b: P(-52) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.3]] },

    /* ---------- Épaule et avant-bras (lot K2) ---------- */
    /* Debout, buste immobile : les deux bras montent à l'horizontale dans le plan de l'omoplate, 32° en avant du plan de côté ; t : angle du bras depuis la verticale, v : rotation du pouce vers l'avant (0 = pouce dans le plan, donc vers le haut bras levé). */
    { id: 'Dumbbell_Scaption', lib: true, interp: 'fk', tendu: 10, name: 'Scaption aux haltères', en: 'Dumbbell scaption', mus: mus(m2('supra', 1), m2('deltM', 1), m2('deltA', 2)), cam: { yaw: 35, pitch: 22 },
      props: dbs(),
      poses: (() => { const M = (t, v, p) => (s) => {
          const c = Math.cos(t * D2R), n = Math.sin(t * D2R), h = [s * Math.cos(32 * D2R), 0, Math.sin(32 * D2R)], N = [-s * h[2], 0, s * h[0]];   // h : direction horizontale du plan, N : sa normale vers l'avant
          const d = add(mul(h, n), [0, -c, 0]), pouce = add(mul(add(mul(h, c), [0, n, 0]), Math.cos(v * D2R)), mul(N, Math.sin(v * D2R))), S = [s * 0.205, 1.369, -0.007];
          return reach(S, add(S, mul(d, 0.68)), mul(cross(d, pouce), s), { p: [s * p[0], p[1], p[2]] }); };
        return DEBOUT(M(11, 33, [0, 0, -1]), M(90, 0, [0.1, -0.8, -0.5])); })(),
      seq: [['a', 0.3, 1.3], ['b', 0.4, 1.5]] },

    /* Couché sur le côté droit : seul l'avant-bras tourne, de la paume vers le haut au pouce vers le haut. */
    { id: 'e0347', lib: true, interp: 'fk', name: "Pronation de l'avant-bras allongé à l'haltère", en: 'Dumbbell lying pronation', side: true, mus: { flexR: 1 }, cam: { yaw: 70, pitch: 25 },
      props: COTE(), poses: { a: COTEP(75), b: COTEP(0) },
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.4]] },

    { id: 'e0349', lib: true, interp: 'fk', name: "Inclinaison du poignet allongé à l'haltère", en: 'Dumbbell lying radial deviation', side: true, mus: { extR: 1, flexR: 2 }, cam: { yaw: 70, pitch: 25 },
      props: COTE(),
      /* L'haltère bascule d'avant en arrière : seul le poignet bouge, dans le plan vertical de l'avant-bras (u : degrés côté petit doigt, négatif côté pouce) ; l'avant-bras descend de 20°, donc haltère vertical à -20. */
      poses: (() => { const S = [-0.042, 0.637, 0.533], E = [0.175, 0.518, 0.364], d = norm([0.715, -0.342, 0.61]), t = ortho([0, 1, 0], d), n = cross(t, d);
        const P = (u) => { const f = add(mul(d, Math.cos(u * D2R)), mul(t, -Math.sin(u * D2R)));
          return Object.assign(COTEP(0), { aR: grip(add(add(E, mul(d, 0.309)), add(mul(f, 0.075), mul(n, 0.028))), f, n, { p: sub(E, S) }) }); };
        return { a: P(-20), b: P(30) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.4]] },

    /* ---------- Cou (lot K3) ---------- */
    /* Épaules au bord du banc, tête dans le vide : seuls le cou et la tête tournent, le disque est attaché à la tête. */
    { id: 'Lying_Face_Up_Plate_Neck_Resistance', lib: true, interp: 'fk', name: 'Renforcement du cou avec disque, allongé sur le dos', en: 'Lying face up plate neck resistance', mus: { neck: 1 }, cam: { yaw: 115, pitch: 20 },
      ...(() => { const T = TDISC([0, 0.5752, -0.520], -90, 1, { g: [0.122, 0, 0.042], d: [-0.6, 1, 0], n: [-0.7, 0, -0.7], close: 0.2 });
        const P = (n, h, p) => Object.assign(COUCHE(T.main(n, h, p)), { neck: [n, 0, 0], head: [h, 0, 0] });
        return { props: [T.prop, fn(() => bench(-0.45, 0.42, 0.44))], poses: { a: P(-28, -14, [0.64, 0.77, -0.04]), m: P(0, 0, [0.60, 0.72, 0.35]), b: P(28, 14, [0.49, 0.56, 0.67]) } }; })(),
      seq: [['a', 0.3, 0.8], ['m', 0, 0.8], ['b', 0.4, 0.9], ['m', 0, 0.9]] },

    { id: 'Lying_Face_Down_Plate_Neck_Resistance', lib: true, interp: 'fk', name: 'Renforcement de la nuque avec disque, allongé face au sol', en: 'Lying face down plate neck resistance', mus: mus(m2('trapSup', 1)), cam: { yaw: 65, pitch: 25 },
      ...(() => { const T = TDISC([0, 0.6349, 0.6186], 88, -1, { g: [0.105, 0, 0.027], d: [-0.6, 1, 1.3], n: [-0.9, 0, -0.45], close: 0.3 });
        const L = (s) => ({ d: [s * 0.12, -0.06, -1], e: [0, 0.35, -0.94], p: [0, -1, 0], foot: 20 });
        const P = (n, h, p) => ({ float: true, pelvis: [0, 0.585, 0.05], rot: [88, 0, 0], neck: [n, 0, 0], head: [h, 0, 0], lL: L(1), lR: L(-1), aL: T.main(n, h, p)(1), aR: T.main(n, h, p)(-1) });
        return { props: [T.prop, fn(() => bench(-0.75, 0.46, 0.457))], poses: { a: P(26, 12, [0.86, -0.50, 0.10]), m: P(-4, -2, [0.80, -0.55, 0.30]), b: P(-34, -16, [0.65, -0.55, 0.50]) } }; })(),
      seq: [['a', 0.3, 0.8], ['m', 0, 0.8], ['b', 0.4, 0.9], ['m', 0, 0.9]] },

    /* ---------- Tronc au poids du corps (lot K4) ---------- */
    /* Bassin basculé en arrière et immobile, bas du dos plaqué (Kendall p211) : seules les hanches bougent, jambes de 88° à 10° du sol. */
    { id: 'wl39', st: false, name: 'Descente des jambes tendues, dos plaqué', en: 'Double leg lowering, back flat', leaf: 'abdos', p: 'abdominals', s: ['obliques', 'hip flexors'], mus: mus(m2('abs', 1), m2('obl', 1), m2('psoas', 2), m2('droitFem', 2)), cam: { yaw: 70, pitch: 22 },
      poses: (() => { const L = (s, deg) => { const c = Math.cos(deg * D2R), n = Math.sin(deg * D2R); return { d: [s * 0.01, n, c], e: [s * 0.01, n, c], p: [0, c, -n], foot: 25 }; };
        const A = (s, at, u, k, pb) => ({ atb: at, hand: { db: [-s * 0.8, u, k], nb: [-s * 0.2, 0, -1] }, close: 0.1, pb });   // bras croisés : avant-bras gauche en haut de la poitrine, droit en bas, sans contact
        const P = (deg) => ({ float: true, pelvis: [0, 0.172, 0], rot: [-108, 0, 0], lumbar: [26, 0, 0], chest: [-6, 0, 0], neck: [-24, 0, 0], head: [20, 0, 0], lL: L(1, deg), lR: L(-1, deg), aL: A(1, [0.02, 0.18, 0.238], 0.5, -0.55, [1, -1, -0.35]), aR: A(-1, [-0.014, 0.022, 0.2], -0.2, -0.37, [-1, -0.76, 0.08]) });
        return { a: P(88), b: P(10) }; })(),
      seq: [['a', 0.3, 2.4], ['b', 0.3, 1.8]] },

    /* Debout sur la jambe droite : le bassin tourne autour de la hanche droite, le côté gauche monte (Kendall p183) ; la colonne lombaire compense, épaules horizontales. */
    { id: 'wl40', st: false, name: 'Élévation du bassin debout', en: 'Standing hip hike', side: true, leaf: 'abdos', p: 'obliques', s: ['abductors', 'lower back'], mus: { oblL: 1, moyFessR: 1, lowL: 2 }, cam: { yaw: 170, pitch: 8 },
      poses: (() => { const H = 0.098, A = (s) => ({ db: [s * 0.30, -1, 0.02], eb: [s * 0.22, -1, 0.10], close: 0.3 });
        const P = (t) => { const c = Math.cos(t * D2R), n = Math.sin(t * D2R);
          return { float: true, pelvis: [H * (c - 1), 0.9365 + H * n, 0], rot: [0, 0, -t], lumbar: [0, t, 0], lR: flatF(-0.045, 0, { toe: [-0.1, 0, 1] }), lL: { at: [0.12 + 2 * H * (c - 1), AH + 2 * H * n, 0], foot: 'flat', toe: [0.1, 0, 1] }, aL: A(1), aR: A(-1) }; };
        return { a: P(0), b: P(14) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.4]] },

    /* ---------- Hanche (lot K5) ---------- */
    /* Couché sur le côté droit (tête vers +z, ventre vers +x), buste relevé sur la main droite, jambe gauche passée devant, pied à plat : la jambe droite tendue monte de 24° derrière elle (Kendall p426). */
    { id: 'e3667', lib: true, name: 'Adduction de hanche allongé sur le côté (homme)', en: 'Side lying hip adduction (male)', side: true, mus: { pectineR: 1, longAddR: 1, grandAddR: 1, gracileR: 1 }, cam: { yaw: 75, pitch: 24 },
      poses: (() => { const J = (th) => ({ d: [0, Math.sin(th * D2R), -Math.cos(th * D2R)], p: [1, 0, 0], foot: 5 });
        const P = (th) => ({ float: true, pelvis: [0, 0.212, 0], rot: [84, 0, 0, 90], lumbar: [0, 20, 0], chest: [0, 28, -15], neck: [0, -10, 0], lR: J(th),
          lL: flatF(0.26, -0.42, { toe: [1, 0, -0.5], p: [0.3, 1, 0] }),
          aR: { at: [0.12, 0.036, 1.04], hand: 'flat', hdir: [0.4, 0, 1], p: [0, 0.3, 1] }, aL: { at: [0.34, 0.036, 0.30], hand: 'flat', hdir: [1, 0, 0.5], p: [0.3, 0.5, -1] } });
        return { a: P(-2.6), b: P(21.4) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.3]] },

    /* Élastique ancré à gauche, qui passe derrière le mollet gauche : le pied droit part vers l'extérieur, la cuisse tourne sur place (Kendall p429). */
    { id: 'e0996', lib: true, name: 'Rotation interne de hanche assis à l’élastique', en: 'Band seated hip internal rotation', side: true, mus: { tflR: 1, moyFessR: 1 }, cam: { yaw: -55, pitch: 12 },
      props: [SIEGE(), sangleE('R', [0.85, 0.24, 0.12], -130)],
      poses: { a: ASSIS(0.17, ROTH(-12)), b: ASSIS(0.17, ROTH(32)) },
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.4]] },

    /* Élastique ancré à droite : le pied droit revient vers l'intérieur, jambe gauche écartée pour lui laisser la place (Kendall p431). Caméra derrière à droite : le piriforme ne se voit pas de face. */
    { id: 'wl41', st: false, name: 'Rotation externe de hanche assis à l’élastique', en: 'Band seated hip external rotation', side: true, leaf: 'fessiers-ischios', p: 'glutes', s: [], mus: { pirR: 1 }, cam: { yaw: -120, pitch: 12 },
      props: [SIEGE(), sangleE('R', [-0.95, 0.24, 0.38], 90)],
      poses: { a: ASSIS(0.31, ROTH(30)), b: ASSIS(0.31, ROTH(-28)) },
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.4]] },

    /* Buste droit et immobile : seul le genou droit monte, hanche de 87° à 118° de flexion, tibia vertical (Kendall p422). */
    { id: 'wl42', st: false, name: 'Lever de genou assis', en: 'Seated knee raise', side: true, leaf: 'quadriceps', p: 'hip flexors', s: ['quadriceps'], mus: { psoasR: 1, droitFemR: 2, tflR: 2 }, cam: { yaw: -45, pitch: 20 },
      props: [SIEGE()],
      poses: (() => { const G = (t) => ({ d: [-0.07, Math.sin(t * D2R), Math.cos(t * D2R)], e: [0, -1, 0], p: [0, 1, 0.3], foot: 5 });
        return { a: ASSIS(0.17, G(-3)), b: ASSIS(0.17, G(28)) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.5, 1.4]] },

    /* ---------- Pied (lot K6) ---------- */
    /* Talon droit au bord d'une marche basse, avant du pied dans le vide : le pied pivote sur le talon (24° vers le bas à 5° vers le haut, semelle), le bassin suit de 2,7 cm. Élastique de la main droite à la marche, comme sur le gif. */
    { id: 'e1000', lib: true, name: 'Relevé de pointe sur une jambe à l’élastique', en: 'Band single leg reverse calf raise', side: true, mus: { tibR: 1 }, cam: { yaw: -40, pitch: 10 },
      props: [fn(() => [box([0, 0.065, -0.16], [0.60, 0.13, 0.32], WL_DK, { name: 'marche' }), box([0, 0.135, -0.16], [0.60, 0.01, 0.32], WL_VI, { name: 'marche' })]), bandTo('R', [0.27, 0.142, -0.012])],
      poses: (() => { const P = (t, y) => { const e = [0, Math.sin(t * D2R), Math.cos(t * D2R)], u = [0, e[2], -e[1]];   // t : pointe au-dessus de l'horizontale
        return { float: true, pelvis: [0, y, 0.02], lL: { d: [0.03, -1, 0.05], e: [0.03, -0.45, -0.89], foot: 30 },
          lR: { at: add([-0.07, 0.142, -0.01], add(mul(e, 0.04), mul(u, 0.0935))), p: [-0.05, 0, 1], foot: { toe: e, up: u } },
          aR: grip([-0.24, y - 0.175, 0.26], [0, -1, 0.35], [1, 0, 0.1], { p: [-0.3, 0, -1] }),
          aL: { db: [0.40, -0.65, 0.65], eb: [0.10, 0.85, 0.52], hand: { d: [0.05, 1, 0.1], n: [-0.1, -0.1, 1] } } }; };
        return { a: P(-22, 1.0505), b: P(7, 1.0773) }; })(),
      seq: [['a', 0.3, 1.0], ['b', 0.5, 1.2]] },

    /* Assis, jambes tendues, pied droit à 15° de flexion plantaire : la plante tourne de 18° vers l'intérieur à 12° vers l'extérieur autour de l'axe long du pied. Élastique ancré à gauche, devant le pied gauche (Kendall p412). */
    { id: 'wl43', st: false, name: 'Éversion du pied à l’élastique', en: 'Band foot eversion', side: true, leaf: 'mollets', p: 'calves', s: [], mus: { fibulR: 1 }, cam: { yaw: -60, pitch: 16 },
      props: [fn((C) => { const J = C.J, e = norm(sub(J.ballR, J.heelR)), u = ortho(sub(J.ankleR, J.heelR), e), m = cross(u, e), A = [0.95, 0.05, 1.12];
        const q = (x, y) => add(J.ankleR, add(mul(e, 0.12), add(mul(m, x), mul(u, y)))), L = [q(0.078, -0.062), q(0.06, -0.103), q(-0.05, -0.103), q(-0.067, -0.07), q(-0.05, -0.022), q(-0.025, 0.005), q(0.025, 0.012), q(0.06, -0.014)];
        return [...L.map((p, i) => cyl(p, L[(i + 1) % L.length], 0.009, BAR, { soft: true, worn: true })), cyl(L[0], A, 0.009, BAR, { soft: true }), sph(A, 0.03, WL_CH, { name: 'ancrage' })]; })],
      poses: (() => { const e = [0, Math.cos(15 * D2R), Math.sin(15 * D2R)], P = (t) => ({ pelvis: [0, 0.12, 0], rot: [-20, 0, 0], neck: [12, 0, 0],   // t : plante vers l'extérieur
        lL: { d: [0.40, -0.055, 1], foot: 15 }, lR: { d: [-0.04, -0.055, 1], foot: { toe: e, up: add(mul([0, e[2], -e[1]], Math.cos(t * D2R)), [Math.sin(t * D2R), 0, 0]) } },
        aL: { at: [0.27, 0.03, -0.40], hand: 'flat', hdir: [0.5, 0, -1], p: [0.2, 0.3, -1] }, aR: { at: [-0.27, 0.03, -0.40], hand: 'flat', hdir: [-0.5, 0, -1], p: [-0.2, 0.3, -1] } });
        return { a: P(-18), b: P(12) }; })(),
      seq: [['a', 0.3, 1.0], ['b', 0.5, 1.2]] },

    /* ---------- Haltères (lot H1) ---------- */
    { id: 'e0334', lib: true, interp: 'arc', tendu: 10, name: 'Élévation latérale aux haltères', en: 'Dumbbell lateral raise', mus: mus(m2('deltM', 1), m2('supra', 2)), cam: { yaw: 20, pitch: 8 },
      props: dbs(),
      poses: DEBOUT((s) => reach(SH(s, 1.369), [s * 0.28, 0.70, 0.04], [-s, 0, 0], { p: [s * 0.3, 0, -1] }), (s) => reach(SH(s, 1.369), [s * 0.86, 1.36, 0.06], [0, -1, 0], { p: [s * 0.2, 0.2, -1] })),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    { id: 'e0294', lib: true, interp: 'fk', name: 'Curl biceps aux haltères', en: 'Dumbbell biceps curl', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 1), m2('brachio', 2), m2('flex', 2)), cam: { yaw: 35, pitch: 8 },
      props: dbs(),
      poses: (() => { const C = (th) => (s) => curlB(s, th, { u: [0.28, -1, 0.02], carry: 0.17 }); return DEBOUT(C(10), C(135)); })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    { id: 'e0426', lib: true, name: 'Développé au-dessus de la tête debout aux haltères', en: 'Dumbbell standing overhead press', mus: mus(m2('deltM', 1), m2('deltA', 2), m2('triceps', 2), m2('trapSup', 2), m2('trapInf', 2), m2('serr', 2)), cam: { yaw: 35, pitch: 8 },
      props: dbs(),
      poses: DEBOUT((s) => grip([s * 0.40, 1.60, 0.03], [0, 1, 0.05], [0, -0.05, 1], { p: [s, -0.6, 0] }), (s) => grip([s * 0.16, 2.048, 0], [0, 1, 0.05], [0, -0.05, 1], { p: [s, -0.2, 0] })),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.2]] },

    /* Corps et banc de e0047, sans les montants. */
    { id: 'e0314', lib: true, name: 'Développé incliné aux haltères', en: 'Dumbbell incline bench press', mus: mus(m2('pecClav', 1), m2('pecStern', 2), m2('deltA', 2), m2('triceps', 2), m2('serr', 2)), cam: { yaw: 60, pitch: 18 },
      props: [...dbs(), fn(() => INB())],
      poses: (() => { const P = (A) => ({ float: true, pelvis: [0, 0.621, 0.05], rot: [-50, 0, 0], neck: [10, 0, 0], lL: flatF(0.24, 0.56, { p: [0.4, 1, 0.3] }), lR: flatF(-0.24, 0.56, { p: [-0.4, 1, 0.3] }), aL: A(1), aR: A(-1) });
        return { a: P((s) => grip([s * 0.15, 1.573, -0.27], [0, 1, -0.1], [0, 0.1, 1], { p: [s, -0.3, 0.3] })), b: P((s) => grip([s * 0.45, 1.06, -0.22], [0, 1, -0.05], [0, 0.05, 1], { p: [s, -0.6, 0] })) }; })(),
      seq: [['a', 0.4, 1.3], ['b', 0.2, 1.1]] },

    /* Corps, pupitre et bras droit de e0070 ; main gauche posée sur le côté du coussin (x 0,30). */
    { id: 'e0372', lib: true, interp: 'fk', name: 'Curl pupitre aux haltères', en: 'Dumbbell preacher curl', side: true, mus: { bicLongR: 1, bicCourtR: 2, brachR: 1, brachioR: 2, flexR: 2 }, cam: { yaw: 35, pitch: 20 },
      props: [dbIn('R'), fn(() => [MESH('pupitre', [0, 0, 0])])],
      poses: (() => { const L = (s) => flatF(s * 0.24, 0.30, { p: [s * 0.45, 0, 1] });
        const P = (th, x, c) => ({ float: true, pelvis: [0, 0.62, -0.08], rot: [22, 0, 0], neck: [-20, 0, 0], lL: L(1), lR: L(-1),
          aL: grip([0.308, 0.68, 0.29], [0, -0.63, 0.777], [-1, 0, 0], { close: 0.08, p: [1, -0.2, -0.6] }), aR: curlB(-1, th, { u: [x, -Math.sin(23 * D2R), Math.cos(23 * D2R)], carry: c }) });
        return { a: P(18, 0.10, -0.05), b: P(120, 0.04, 0) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.3, 1.3]] },

    /* ---------- Cuisses et fessiers (0.23.0) ---------- */
    /* Bras croisés : la main droite tient la barre devant l'épaule gauche, l'avant-bras gauche passe au-dessus du droit. */
    { id: 'e0042', lib: true, name: 'Squat avant à la barre', en: 'Barbell front squat', mus: mus(m2('vasteLat', 1), m2('vasteMed', 1), m2('droitFem', 2), m2('glute', 1), m2('low', 2), m2('abs', 2)), cam: { yaw: 35, pitch: 8 },
      props: [barbell()],
      poses: (() => { const L = (s) => flatF(s * 0.17, 0.02, { toe: [s * 0.25, 0, 1], p: [s * 0.45, 0, 1] });
        const A = (s) => gripB([-s * 0.09, 0.31, 0.13], [-s, s > 0 ? -0.15 : 0.1, -0.3], s > 0 ? [0, -1, 0] : [0, -0.5, -1], { close: 0.6, pb: [s, s > 0 ? -0.4 : -0.35, 0.6] });
        const P = (y, z, r, n) => ({ pelvis: [0, y, z], rot: [r, 0, 0], neck: [n, 0, 0], lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) });
        return { a: P(0.915, -0.04, 4, -4), b: P(0.45, -0.20, 22, -14) }; })(),
      seq: [['a', 0.5, 1.3], ['b', 0.3, 1.3]] },

    /* Haltère dans l'axe du buste, tête du haut posée dans les deux paumes. */
    { id: 'e1760', lib: true, name: 'Goblet squat à l\'haltère', en: 'Dumbbell goblet squat', mus: mus(m2('vasteLat', 1), m2('vasteMed', 1), m2('droitFem', 2), m2('glute', 1)), cam: { yaw: 35, pitch: 8 },
      props: [GOBLET()],
      poses: (() => { const L = (s) => flatF(s * 0.23, 0.02, { toe: [s * 0.5, 0, 1], p: [s * 0.7, 0, 1] });
        const A = (s) => gripB([s * 0.072, 0.225, 0.215], [0, 0.8, 0.6], [-s * 0.9, 0.4, 0], { close: 0.35, pb: [s * 0.5, -1, -0.1] });
        const P = (y, z, r, n) => ({ pelvis: [0, y, z], rot: [r, 0, 0], neck: [n, 0, 0], lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) });
        return { a: P(0.90, -0.02, 3, -3), b: P(0.45, -0.21, 16, -10) }; })(),
      seq: [['a', 0.5, 1.3], ['b', 0.3, 1.3]] },

    /* Fente de e0336 à l'envers : le pied gauche reste en place, le droit recule de 1 m et se pose sur l'avant-pied. */
    { id: 'e0381', lib: true, name: 'Fente arrière aux haltères', en: 'Dumbbell rear lunge', side: true, mus: { gluteL: 1, vasteLatL: 1, vasteMedL: 1, droitFemL: 2 }, cam: { yaw: 70, pitch: 8 },
      props: dbs(),
      poses: (() => { const V = { toe: [0, 0, 1], p: [0, 0, 1] }, AR = (f) => { const q = APPUI(-1, 0.11, f); q.at[2] -= 1; return q; };
        const P = (y, z, r, lR, hy, hz) => ({ float: true, pelvis: [0, y, z], rot: [r, 0, 0], neck: [-r, 0, 0], lL: flatF(0.11, 0, V), lR, aL: HPEND(1, 0.31, hy, hz), aR: HPEND(-1, 0.31, hy, hz) });
        return { a: P(0.925, 0, 3, flatF(-0.11, 0, V), 0.69, 0.03), s: P(0.90, -0.06, 5, { at: [-0.11, 0.24, -0.45], foot: { toe: [0, -0.55, 0.83], up: [0, 0.83, 0.55] }, p: [0, 0, 1] }, 0.67, -0.01),
          c: P(0.74, -0.30, 6, AR(50), 0.51, -0.24), b: P(0.53, -0.38, 4, AR(72), 0.30, -0.34) }; })(),
      seq: FENTE_SEQ },

    /* Banc et pied arrière de e0068, côté gauche devant. */
    { id: 'e0410', lib: true, name: 'Squat fendu sur une jambe aux haltères', en: 'Dumbbell single leg split squat', side: true, mus: { gluteL: 1, vasteLatL: 1, vasteMedL: 1, droitFemL: 2 }, cam: { yaw: 60, pitch: 8 },
      props: [...dbs(), fn(() => bench(-1.05, -0.47, 0.44))],
      poses: (() => { const P = (y, z, r, n, p, hy, hz) => ({ float: true, pelvis: [0, y, z], rot: [r, 0, 0], neck: [n, 0, 0], lL: flatF(0.12, 0.30, { p: [0, 0, 1] }),
          lR: { at: [-0.12, 0.515, -0.485], p, foot: { toe: [0, -0.30, -0.95], up: [0, -0.95, 0.30] } }, aL: HPEND(1, 0.31, hy, hz), aR: HPEND(-1, 0.31, hy, hz) });
        return { a: P(0.91, 0.165, 4, -4, [0, -0.4, 1], 0.675, 0.195), b: P(0.50, 0.00, 14, -10, [0, -1, 0.15], 0.27, 0.11) }; })(),
      seq: [['a', 0.5, 1.3], ['b', 0.3, 1.3]] },

    /* Bas des omoplates sur le bord du banc (z -0,40), bras ouverts posés dessus ; la barre suit le pli des hanches, personne ne la tient. */
    { id: 'Barbell_Hip_Thrust', lib: true, name: 'Hip thrust à la barre', en: 'Barbell hip thrust', mus: mus(m2('glute', 1), m2('ham', 2)), cam: { yaw: 60, pitch: 12 },
      props: [BHANCHE(0.142), fn(() => BANCX(-0.40, 0.36, 1.45, 0.42))],
      poses: (() => { const A = (s) => ({ at: [s * 0.67, 0.475, -0.70], hand: { d: [s, 0, -0.6], n: [0, -1, 0] }, close: 0.7, p: [s * 0.3, -0.1, 1] });
        const PI = (s, f) => { const q = APPUI(s, 0.16, f); q.at[1] += 0.007; q.at[2] += 0.35; return Object.assign(q, { p: [s * 0.2, 1, 0.3] }); };
        const P = (y, z, r, n, l) => ({ float: true, pelvis: [0, y, z], rot: [r, 0, 0], neck: [n, 0, 0], lL: l(1), lR: l(-1), aL: A(1), aR: A(-1) });
        return { a: P(0.256, -0.051, -40, 18, (s) => flatF(s * 0.16, 0.35, { toe: [0, 0, 1], p: [s * 0.2, 1, 0.3] })), b: P(0.582, -0.05, -90, 28, (s) => PI(s, 20)) }; })(),
      seq: [['a', 0.4, 1.2], ['b', 0.5, 1.3]] },

    /* ---------- Poids du corps (lot P1) ---------- */
    /* Pompe : le corps droit pivote sur l'avant-pied (`PLANCHE`), mains à hauteur de poitrine, coudes à 50° du buste en bas. */
    { id: 'e0662', lib: true, name: 'Pompe', en: 'Push-up', mus: mus(m2('pecStern', 1), m2('pecClav', 2), m2('pecAbd', 2), m2('triceps', 2), m2('deltA', 2)), cam: { yaw: 40, pitch: 4 },
      poses: (() => { const A = (s, p) => ({ at: [s * 0.35, 0.03, 0.17], hand: 'flat', hdir: [s * 0.1, 0, 1], p: [s, p, -0.8] });
        return { a: PLANCHE(72.4, 50, { neck: [-14, 0, 0], aL: A(1, 0.3), aR: A(-1, 0.3) }), b: PLANCHE(88.7, 50, { neck: [-14, 0, 0], aL: A(1, 0.6), aR: A(-1, 0.6) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.15, 0.9]] },

    /* Exercice tenu : coudes sous les épaules, poings joints ; seule la respiration bouge le haut du dos. */
    { id: 'Plank', lib: true, name: 'Gainage (planche)', en: 'Plank', mus: mus(m2('abs', 1), m2('obl', 2)), cam: { yaw: 75, pitch: -8 },
      poses: (() => { const A = (s) => ({ at: [s * 0.085, 0.072, 0.60], hand: { d: [-s * 0.35, 0.25, 1], n: [-s, 0, -0.35] }, close: 1, p: [s * 0.3, -1, -0.6] });
        const P = (c) => PLANCHE(83.5, 47, { chest: [c, 0, 0], neck: [-18, 0, 0], aL: A(1), aR: A(-1) });
        return { a: P(0), b: P(1.5) }; })(),
      seq: [['a', 0.2, 1.8], ['b', 0.2, 2.0]] },

    /* Mains sous les épaules ; le genou avance sous la poitrine, pied décollé, un côté puis l'autre. */
    { id: 'e0630', lib: true, name: 'Mountain climber', en: 'Mountain climber', mus: mus(m2('abs', 1), m2('psoas', 1), m2('obl', 2), m2('droitFem', 2)), cam: { yaw: 75, pitch: -8 },
      poses: (() => { const A = (s) => ({ at: [s * 0.22, 0.03, 0.299], hand: 'flat', hdir: [s * 0.1, 0, 1], p: [s, 0.3, -0.5] });
        const P = (rot, o) => { const q = PLANCHE(rot, 59, { neck: [-14, 0, 0], aL: A(1), aR: A(-1) }); q.lL.toes = q.lR.toes = 66; return Object.assign(q, o); }, J = (s) => ({ at: [s * 0.10, 0.29, -0.30], p: [s * 0.1, -0.3, 1], foot: 30, toes: 20 });
        return { a: P(66, { rot: [80.8, 0, 0] }), g: P(65.4, { rot: [75.6, 0, 0], lumbar: [8, 0, 0], lL: J(1) }), d: P(65.4, { rot: [75.6, 0, 0], lumbar: [8, 0, 0], lR: J(-1) }) }; })(),
      seq: [['a', 0.05, 0.6], ['g', 0.05, 0.6], ['a', 0.05, 0.6], ['d', 0.05, 0.6]] },

    /* Corps de wl39 (dos plaqué), bras verticaux immobiles : une jambe s'allonge, talon à 5 cm du sol, l'autre reste pliée. */
    { id: 'e0276', lib: true, name: 'Dead bug', en: 'Dead bug', mus: mus(m2('abs', 1), m2('obl', 1), m2('psoas', 2), m2('droitFem', 2)), cam: { yaw: 70, pitch: 18 },
      poses: (() => { const A = (s) => ({ d: [0, 1, 0], e: [0, 1, 0.03], hand: { d: [0, 1, 0], n: [-s, 0, 0] }, close: 0.1, p: [s * 0.4, 0, 1] });
        const PL = (s) => ({ d: [s * 0.02, 1, 0.05], e: [0, 0.1, 1], p: [0, 1, 0.3], foot: 10 }), T = (s) => ({ d: [s * 0.02, -0.01, 1], e: [s * 0.02, -0.045, 1], p: [0, 1, 0.05], foot: 15 });
        const P = (lL, lR) => ({ float: true, pelvis: [0, 0.172, 0], rot: [-108, 0, 0], lumbar: [26, 0, 0], chest: [-6, 0, 0], neck: [-24, 0, 0], head: [20, 0, 0], lL, lR, aL: A(1), aR: A(-1) });
        return { a: P(PL(1), PL(-1)), g: P(T(1), PL(-1)), d: P(PL(1), T(-1)) }; })(),
      seq: [['a', 0.2, 1.3], ['g', 0.3, 1.2], ['a', 0.2, 1.3], ['d', 0.3, 1.2]] },

    /* Genoux fixes ; hanches, épaules et roue calculées depuis les angles : f cuisse / verticale, r buste, t bras / verticale. */
    { id: 'Ab_Roller', lib: true, sol: 'pieds', interp: 'arc', name: 'Roue abdominale (Ab roller)', en: 'Ab roller', mus: mus(m2('abs', 1), m2('obl', 2), m2('lat', 2), m2('triLong', 2)), cam: { yaw: 72, pitch: -8 },
      props: [ROUE],
      poses: (() => { const P = (f, r, n) => { const F = f * D2R, B = (r + 8) * D2R, y = 0.074 + 0.434 * Math.cos(F), z = 0.434 * Math.sin(F), ey = y + 0.434 * Math.cos(B), ez = z + 0.434 * Math.sin(B);
          const t = Math.acos((ey - 0.101) / 0.6726) + Math.atan(0.028 / 0.672), d = [0, -Math.cos(t), Math.sin(t)], p = [0, -Math.sin(t), -Math.cos(t)];   // angle du bras qui met l'axe de la roue à 0,101 du sol dans les poses : il descend de 1,2 cm entre deux poses, la moyenne reste à 0,095
          const A = (s) => grip([s * 0.106, 0.101, ez + 0.672 * d[2] + 0.028 * p[2]], d, p, { p: [s, 0.2, -0.2] }), J = (s) => KS(s, { d: [s * 0.02, -Math.cos(F), -Math.sin(F)] });
          return { float: true, pelvis: [0, y, z], rot: [r, 0, 0], lumbar: [10, 0, 0], chest: [10, 0, 0], neck: [n, 0, 0], lL: J(1), lR: J(-1), aL: A(1), aR: A(-1) }; };
        return { a: P(5, 48, -10), m: P(26, 62, -14), b: P(50, 85, -18) }; })(),
      seq: [['a', 0.3, 1.0], ['m', 0, 1.0], ['b', 0.3, 1.0], ['m', 0, 1.0]] },

    /* ---------- Poulie (lot C1) ---------- */
    /* Barre courte coudée, paumes vers le bas : le travers des mains ne tourne pas (barre coudée de 15°), réglages calculés pour que les mains gardent leur écart (1 cm au plus) et que les coudes ne bougent pas ; coudes au corps, seuls les avant-bras descendent. */
    { id: 'e0201', lib: true, interp: 'arc', name: 'Extension triceps à la poulie haute (pushdown)', en: 'Cable pushdown', mus: mus(m2('triLat', 1), m2('triMed', 2), m2('triLong', 2)), cam: { yaw: -80, pitch: 8 },
      props: [tower(0, 0.75, 2.3, { hp: 2.15 }), fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip, m = mul(add(a, b), 0.5), w = len(sub(a, b)) / 2, P = [0, 2.15, 0.67], T = Math.tan(15 * D2R);
        const u = norm(sub(a, b)), v = ortho(sub(P, m), u), k = add(m, mul(v, w * T));   // sommet de la barre, du côté du câble
        return [...[a, b].map((g) => cyl(k, add(g, mul(norm(sub(g, k)), 0.10)), 0.014, BAR, { held: true, name: 'barre' })), sph(k, 0.02, BAR, { held: true }), cyl(k, P, 0.01, WLJ, { soft: true }), sph(P, 0.04, POULIE, { name: 'poulie' })]; })],
      poses: (() => { const base = { pelvis: [0, 0.91, -0.02], rot: [8, 0, 0], neck: [-6, 0, 0], lL: flatF(0.11, 0.0), lR: flatF(-0.11, 0.0) };
        const A = (s, y, z, d, n, p) => grip([s * 0.14, y, z], [s * d[0], d[1], d[2]], [s * n[0], n[1], n[2]], { p: [s * p, 0, -1] });
        const H = (s) => A(s, 1.161, 0.421, [-0.25, 0.25, 1], [-0.2, -1, 0.25], 0.133), B = (s) => A(s, 0.722, 0.22, [-0.218, -1, 0.05], [0, -0.15, -1], 0);
        return { a: Object.assign({}, base, { aL: H(1), aR: H(-1) }), b: Object.assign({}, base, { aL: B(1), aR: B(-1) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.1]] },

    /* Bras de e0031 ; barre longue dont les bouts remontent à l'opposé du câble (gif). */
    { id: 'e0868', lib: true, interp: 'fk', name: 'Curl à la poulie', en: 'Cable curl', mus: mus(m2('bicLong', 1), m2('bicCourt', 2), m2('brach', 1), m2('brachio', 2), m2('flex', 2)), cam: { yaw: -45, pitch: 8 },
      props: [tower(0, 0.78, 2.2, { hp: 0.31 }), fn((C) => { const a = C.hand('L').grip, b = C.hand('R').grip, m = mul(add(a, b), 0.5), P = [0, 0.31, 0.70], u = norm(sub(a, b)), v = ortho(sub(m, P), u);
        const X = (s) => add(m, mul(u, s * 0.33)), Y = (s) => add(X(s), add(mul(u, s * 0.19), mul(v, 0.08)));
        return [cyl(X(-1), X(1), 0.014, BAR, { held: true, name: 'barre' }), ...[1, -1].flatMap((s) => [cyl(X(s), Y(s), 0.014, BAR, { held: true, name: 'barre' }), sph(X(s), 0.014, BAR, { held: true }), sph(Y(s), 0.024, WL_VI, { held: true })]),
          cyl(m, P, 0.01, WLJ, { soft: true }), sph(P, 0.035, POULIE, { name: 'poulie' })]; })],
      poses: (() => { const base = { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02) }, A = { u: [0.141, -1, 0.143], carry: -0.041 }, B = { u: [0.08, -1, 0.121], carry: 0 };
        return { a: Object.assign({}, base, { aL: curlB(1, 18, A), aR: curlB(-1, 18, A) }), b: Object.assign({}, base, { aL: curlB(1, 127, B), aR: curlB(-1, 127, B) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    /* Corde tirée vers le visage : coudes hauts et ouverts, omoplates serrées, une main de chaque côté de la tête. */
    { id: 'Face_Pull', lib: true, name: 'Face pull', en: 'Face pull', mus: mus(m2('deltP', 1), m2('infra', 2), m2('trapMoy', 2), m2('rhomb', 2)), cam: { yaw: -115, pitch: 8 },
      props: [tower(0, 1.28, 2.2, { hp: 1.55 }), CORDE([0, 1.55, 1.20], 0.26)],
      poses: (() => { const base = { pelvis: [0, 0.92, 0], rot: [0, 0, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02) };
        const A = (s) => grip([s * 0.10, 1.31, 0.665], [-s * 0.1, 0.2, 1], [-s, -0.35, 0], { p: [s, -0.5, -0.3] }), B = (s) => grip([s * 0.20, 1.62, 0.13], [-s * 0.72, 0.58, 0.3], [-s * 0.6, -0.8, 0], { p: [s, -0.1, -0.5] });
        return { a: Object.assign({}, base, { prot: 6, aL: A(1), aR: A(-1) }), b: Object.assign({}, base, { prot: -14, aL: B(1), aR: B(-1) }) }; })(),
      seq: [['a', 0.3, 1.2], ['b', 0.4, 1.3]] },

    /* Bras fixe, avant-bras qui plie dans un plan tourné de q degrés vers l'intérieur : mains rapprochées par la corde ; r : poignet incliné côté pouce. */
    { id: 'e0165', lib: true, interp: 'fk', name: 'Curl marteau à la corde, poulie basse', en: 'Cable hammer curl (with rope)', mus: mus(m2('brachio', 1), m2('biceps', 2), m2('brach', 2), m2('ext', 2)), cam: { yaw: -45, pitch: 8 },
      props: [tower(0, 0.83, 2.2, { hp: 0.31 }), CORDE([0, 0.31, 0.75], 0.19)],
      poses: (() => { const base = { pelvis: [0, 0.92, 0], lL: flatF(0.13, 0.02), lR: flatF(-0.13, 0.02) };
        const A = (s, th, q, r) => { const u = norm([s * 0.04, -1, 0.122]), w = ortho([-s * Math.sin(q * D2R), 0, Math.cos(q * D2R)], u), f = (t) => add(mul(u, Math.cos(t * D2R)), mul(w, Math.sin(t * D2R))), h = f(th + r), d = norm([h[0] * 0.44, h[1], h[2]]);
          return { db: u, eb: f(th), hand: { db: d, nb: ortho([-s, 0, 0], d) }, close: 1, p: mul(w, -1) }; };
        return { a: Object.assign({}, base, { aL: A(1, 37, 25, 15), aR: A(-1, 37, 25, 15) }), b: Object.assign({}, base, { aL: A(1, 126, 16, 0), aR: A(-1, 126, 16, 0) }) }; })(),
      seq: [['a', 0.3, 1.1], ['b', 0.3, 1.2]] },

    /* Dos à la poulie basse : la hanche s'ouvre, les bras tendus suivent ; corde et câble passent entre les cuisses. */
    { id: 'e0196', lib: true, interp: 'arc', name: 'Pull through à la corde, poulie', en: 'Cable pull through (with rope)', mus: mus(m2('glute', 1), m2('ham', 2), m2('low', 2)), cam: { yaw: -110, pitch: 8 },
      props: [tower(0, -1.38, 2.2, { hp: 0.31 }), CORDE([0, 0.31, -1.30], 0.20)],
      poses: (() => { const L = (s) => flatF(s * 0.36, 0.02, { toe: [s * 0.5, 0, 1], p: [s * 0.7, 0, 1] });
        const P = (y, z, r, n, A) => ({ pelvis: [0, y, z], rot: [r, 0, 0], neck: [n, 0, 0], prot: 12, lL: L(1), lR: L(-1), aL: A(1), aR: A(-1) });
        const A = (y, z, d) => (s) => grip([s * 0.06, y, z], [-s * d[0], d[1], d[2]], [-s, 0, 0], { tendu: 6, p: [s * 0.3, 0, -1] });
        return { a: P(0.75, -0.24, 45, -20, A(0.44, -0.02, [0.2, -1, -0.17])), b: P(0.89, 0.01, -4, 4, A(0.775, 0.33, [0.2, -1, 0.6])) }; })(),
      seq: [['a', 0.3, 1.3], ['b', 0.4, 1.4]] },
  ]);
  if (WL3D._dbg) {   // absent des outils qui ne lisent que les fiches
    for (const ex of WL3D._dbg.EX.values()) for (const pr of ex.props || []) if (pr.charge) pr.ex = ex;   // charges mobiles : repos calculé sur le cycle de l'exercice
    WL3D._dbg.__ADJ = ADJ;   // réglages (outils de contrôle)
  }
})();
