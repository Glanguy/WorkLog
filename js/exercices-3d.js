'use strict';
/* =====================================================================
   WorkLog : exercices « maison » en 3D (étirements et mobilité).
   Chaque exercice : son nom, sa catégorie dans la bibliothèque, les muscles
   (p : principal, s : secondaires), les muscles colorés sur le mannequin
   (mus : 1 = principal, 2 = secondaire), ses positions et leur enchaînement.
   Repère : le personnage debout regarde vers +Z, sa gauche est +X, le haut est +Y (mètres).
   Membres : lL / lR (jambes gauche, droite), aL / aR (bras).
     at  : cheville ou poignet posé à cet endroit      atb : idem, par rapport au bassin (jambe) ou au thorax (bras)
     on  : ['articulation', [décalage], 'os']          le décalage suit l'os nommé (main sur un genou, cheville sur une cuisse)
     d, e : directions du 1er et du 2e segment (db, eb : par rapport au corps)
     p, pb : côté vers lequel pointe le genou ou le coude
   Les mains et les pieds posés l'un contre l'autre sont décalés de quelques centimètres pour ne jamais se traverser.
   ===================================================================== */
(function () {
  const AH = 0.10;                    // hauteur de la cheville, pied à plat
  const HL = 0.065;                   // hauteur de la cheville, talon posé et orteils en l'air
  const sup = [-95, 0, 0];            // allongé sur le dos, tête vers -Z
  const KN = (s, o) => Object.assign({ d: [s * 0.02, -1, 0], e: [0, -0.02, -1], foot: 76 }, o);          // jambe à genou, tibia au sol
  const HEEL = { toe: [0, 1, 0.16], up: [0, 0.16, -1] };                                                // jambe tendue au sol, orteils en l'air
  const sitHeels = (s) => ({ d: [s * 0.07, -0.5, 0.87], e: [-s * 0.02, -0.02, -1], foot: 80 });        // assis sur les talons
  const m2 = (k, v) => ({ [k + 'L']: v, [k + 'R']: v });
  const mus = (...parts) => Object.assign({}, ...parts);
  const hang = (s) => ({ db: [s * 0.13, -1, 0.04], eb: [s * 0.08, -1, 0.14] });
  const hip = (s) => ({ on: ['hip' + (s > 0 ? 'L' : 'R'), [s * 0.10, 0.24, -0.07], 'Hips'], pb: [s, 0, -0.5], hand: { bone: 'Hips', dl: [0, -0.5, 1], nl: [-s, 0, 0.2] } });   // main sur la hanche
  const BEHIND = (s, bone) => ({ bone, dl: [-s, 0, 0], nl: [0, 0, 1] });      // main qui passe derrière une cuisse, doigts vers l'autre côté
  const ONTOP = (bone) => ({ bone, dl: [0, -1, 0.04], nl: [0, 0, -1] });       // main posée sur le dessus d'une cuisse, doigts vers le genou
  const TIP = { toe: [0, -0.97, 0.24], up: [0, -0.24, -0.97] };                // pied dressé sur les orteils
  const flatF = (x, z, o) => Object.assign({ at: [x, AH, z], foot: 'flat' }, o);
  /* Cardio (0.10.0) : membres donnés par leurs angles dans le plan sagittal (degrés, + vers l'avant).
     leg : cuisse à th de la verticale, genou plié de kn ; arm (repère du thorax) : bras à sh, coude plié de el. */
  const SN = (a) => Math.sin(a * Math.PI / 180), CS = (a) => Math.cos(a * Math.PI / 180);
  const leg = (th, kn, x, foot) => ({ d: [x, -CS(th), SN(th)], e: [x, -CS(th - kn), SN(th - kn)], foot });
  const arm = (sh, el, x, xe, o) => Object.assign({ db: [x, -CS(sh), SN(sh)], eb: [xe, -CS(sh + el), SN(sh + el)], pb: [0, 0, -1], close: 0.45 }, o);
  /* Miroir gauche-droite d'une pose : la 2e moitié d'un cycle de course ou de marche est la 1re, côtés échangés. */
  const MX = (v) => (Array.isArray(v) ? [-v[0], ...v.slice(1)] : v);
  const mirL = (L) => { const o = {}; for (const [k, v] of Object.entries(L || {})) o[k] = v && typeof v === 'object' && !Array.isArray(v) ? mirL(v) : MX(v); return o; };   // tous les vecteurs du membre (pied, main compris) : x opposé ; shortcut: pas de « on » ni « grab » (textes, angles), à traiter si un autre exercice s'en sert
  const mirP = (P) => {
    const o = Object.assign({}, P, { lL: mirL(P.lR), lR: mirL(P.lL), aL: mirL(P.aR), aR: mirL(P.aL) });
    if (P.pelvis) o.pelvis = MX(P.pelvis); if (P.rot) o.rot = P.rot.map((v, i) => (i ? -v : v));
    for (const k of ['lumbar', 'chest', 'spine', 'neck', 'head']) if (P[k]) o[k] = [P[k][0], -(P[k][1] || 0), -(P[k][2] || 0)];
    return o;
  };
  // Course : appui droit (milieu d'appui, genou fléchi) puis phase de vol (droite poussée derrière, gauche devant) ; bras opposés aux jambes, coudes à 90°.
  const RUN_A = { pelvis: [0, 0.87, 0], rot: [7, 0, 0], neck: [-6, 0, 0],
    lR: { at: [-0.09, AH, 0.03], foot: 'flat', toe: [0, 0, 1] }, lL: leg(28, 104, 0.02, 15),
    aL: arm(-8, 88, 0.10, 0), aR: arm(-8, 88, -0.10, 0) };
  const RUN_B = { float: true, pelvis: [0, 0.955, 0], rot: [7, -6, 0], chest: [0, 0, 10], neck: [-6, 0, -4],
    lR: leg(-12, 58, -0.01, 0), lL: leg(34, 50, 0.02, 0),
    aL: arm(-36, 72, 0.12, 0.10), aR: arm(25, 100, -0.10, 0.12) };
  // Marche : attaque du talon droit (double appui, pied gauche sur les orteils) puis milieu d'appui droit (jambe gauche qui passe) ; bras en balancier opposés aux jambes.
  const WALK_A = { pelvis: [0, 0.888, 0], rot: [4, 5, 0], chest: [0, 0, -8], neck: [-4, 0, 3],
    lR: { at: [-0.09, 0.112, 0.31], p: [0, 0, 1], foot: { toe: [0, 0.26, 0.97], up: [0, 0.97, -0.26] } },
    lL: { at: [0.09, 0.172, -0.33], p: [0, 0, 1], foot: { toe: [0, -0.5, 0.87], up: [0, 0.87, 0.5] }, toes: 35 },
    aR: arm(-24, 18, -0.16, 0, { close: 0.25 }), aL: arm(14, 38, 0.16, -0.02, { close: 0.25 }) };
  const WALK_B = { pelvis: [0, 0.935, 0], rot: [4, 0, 0], neck: [-4, 0, 0],
    lR: { at: [-0.09, AH, 0.0], p: [0, 0, 1], foot: 'flat', toe: [0, 0, 1] }, lL: leg(16, 62, 0.01, -8),
    aR: arm(-6, 26, -0.16, 0, { close: 0.25 }), aL: arm(-6, 26, 0.16, 0, { close: 0.25 }) };
  /* Crawl, allongé à plat ventre dans le vide (repère du corps : x gauche, y vers la tête, z vers le ventre).
     Bras gauche aux 4 temps du cycle : entrée bras tendu, traction coude haut sous la poitrine, fin de poussée le long de la cuisse,
     retour aérien coude haut. Battement à 2 temps, roulis du corps, inspiration à gauche quand l'épaule gauche sort. */
  const SW = (atb, pb, hd, nb) => ({ atb, pb, hand: { db: hd, nb }, close: 0.08 });   // main dans le repère du thorax : trajet en ligne droite d'un temps à l'autre
  const SW_IN = SW([0.23, 0.80, 0.10], [1, 0, -0.3], [0, 1, 0.1], [0.3, 0, 1]), SW_PULL = SW([0.10, 0.25, 0.42], [1, 0.2, -1], [-0.2, -0.3, 0.9], [0, -1, 0]);
  const SW_OUT = SW([0.27, -0.38, 0.10], [1, 0, -0.6], [0.1, -1, 0.2], [0, -0.6, -0.8]), SW_BACK = SW([0.50, 0.10, -0.12], [0.4, 0, -1], [0.3, -0.3, 0.9], [0.6, -0.6, -0.4]);
  const KICK = { down: { db: [0.03, -1, 0.14], eb: [0.03, -1, 0.10], foot: 45 }, up: { db: [0.03, -1, -0.12], eb: [0.03, -0.85, -0.52], foot: 45 }, mid: { db: [0.03, -1, 0], eb: [0.03, -1, -0.2], foot: 45 } };
  const SWIM_A = { float: true, pelvis: [0, 0.8, 0], rot: [90, 0, 0, 35], neck: [0, 0, 55],
    aL: SW_OUT, aR: mirL(SW_IN), lL: KICK.down, lR: mirL(KICK.up) };
  const SWIM_B = { float: true, pelvis: [0, 0.8, 0], rot: [90, 0, 0, 0], neck: [0, 0, 20],
    aL: SW_BACK, aR: mirL(SW_PULL), lL: KICK.mid, lR: mirL(KICK.mid) };
  /* Machines de cardio (0.10.0, lot 2) : pas de modèle 3D libre de droits dans models/, elles sont dessinées en formes simples
     (cadre anthracite) ; pédales, manivelles, chariot et poignées suivent le corps à chaque image (pied toujours sur sa pédale). */
  const fn = (f) => ({ type: 'fn', f });
  const cyl = (a, b, r, col, o) => Object.assign({ k: 'cyl', a, b, r, col }, o);
  const box = (c, s, col, o) => Object.assign({ k: 'box', c, s, col }, o);
  const DARK = [0.17, 0.17, 0.19], GREY = [0.36, 0.36, 0.40], SEAT = [0.25, 0.24, 0.28], RUB = [0.10, 0.10, 0.11];
  /* Main fermée sur une poignée au point G : doigts d, paume n (vers la poignée), comme grip() dans exercices-3d-muscu.js. */
  const grip = (G, d, n, o) => { const l = Math.hypot(...d); d = d.map((v) => v / l); const k = n[0] * d[0] + n[1] * d[1] + n[2] * d[2]; n = n.map((v, i) => v - k * d[i]); const m = Math.hypot(...n); n = n.map((v) => v / m);
    return Object.assign({ at: G.map((v, i) => v - 0.075 * d[i] - 0.028 * n[i]), hand: { d, n }, close: 1 }, o); };
  /* Dessous du pied (repère : avant du pied f, dessus u) : sert à poser la pédale sous l'avant-pied ou sous tout le pied. */
  const footOf = (C, sd) => { const J = C.J; const f = C.norm([0, J['toe' + sd][1] - J['heel' + sd][1], J['toe' + sd][2] - J['heel' + sd][2]]); return { f, u: [0, f[2], -f[1]], ball: J['ball' + sd], heel: J['heel' + sd] }; };
  /* Pied sur une pédale dont le dessus passe au point P : avant-pied sur P, pointe baissée de b degrés. */
  const PED = 0.032;   // du dessus de la pédale au centre de l'avant-pied (1,6 cm) + demi-épaisseur de la pédale
  const onPedal = (P, b, o) => { const f = [0, -SN(b), CS(b)], u = [0, CS(b), SN(b)]; const ball = P.map((v, i) => v + PED * u[i]);
    return Object.assign({ at: ball.map((v, i) => v + 0.084 * u[i] - 0.150 * f[i]), foot: { toe: f, up: u }, p: [0, 0.2, 1] }, o); };
  // Vélo : manivelle de 17 cm, pédalier à 30 cm du sol ; genou plié de 25 à 30° en bas (NSCA p714), pied de 5 à 25° pointe en bas.
  const BB = [0, 0.30, 0.30], CR = 0.17;
  const bikeFoot = (x, a, b) => onPedal([x, BB[1] + CR * CS(a), BB[2] + CR * SN(a)], b);
  const BIKE_HB = [0.22, 1.075, 0.685];
  const BIKE = (aR, bR, aL, bL) => ({ float: true, pelvis: [0, 1.066, 0], rot: [22, 0, 0], neck: [-14, 0, 0],
    lR: bikeFoot(-0.125, aR, bR), lL: bikeFoot(0.125, aL, bL),
    aL: grip(BIKE_HB, [0, -0.45, 0.89], [0, -1, 0], { p: [0.4, -1, -0.2] }), aR: grip([-BIKE_HB[0], BIKE_HB[1], BIKE_HB[2]], [0, -0.45, 0.89], [0, -1, 0], { p: [-0.4, -1, -0.2] }) });
  const bikeProps = [fn((C) => {
    const out = [cyl([0, 0.06, -0.42], [0, 0.06, 0.78], 0.035, DARK), cyl([-0.24, 0.03, -0.42], [0.24, 0.03, -0.42], 0.03, DARK), cyl([-0.24, 0.03, 0.78], [0.24, 0.03, 0.78], 0.03, DARK),
      cyl([0, 0.06, -0.10], [0, 0.89, -0.10], 0.03, DARK), cyl([0, 0.20, -0.10], BB, 0.03, DARK), cyl([0, 0.06, 0.74], [0, 1.08, 0.60], 0.035, DARK), box([0, 1.12, 0.60], [0.22, 0.07, 0.13], RUB),
      cyl([-0.045, 0.36, 0.58], [0.045, 0.36, 0.58], 0.22, GREY, { name: 'carter' }), cyl([-0.06, BB[1], BB[2]], [0.06, BB[1], BB[2]], 0.04, DARK), cyl([-0.052, BB[1], BB[2]], [-0.046, BB[1], BB[2]], 0.10, GREY),
      box([0, 0.91, -0.135], [0.17, 0.05, 0.15], SEAT, { name: 'selle' }), box([0, 0.902, -0.01], [0.07, 0.034, 0.12], SEAT, { name: 'bec de selle' }),
      cyl([0, 1.08, 0.60], [0, BIKE_HB[1], BIKE_HB[2] - 0.02], 0.025, DARK), cyl([-BIKE_HB[0] + 0.06, BIKE_HB[1], BIKE_HB[2]], [BIKE_HB[0] - 0.06, BIKE_HB[1], BIKE_HB[2]], 0.016, DARK),
      cyl([BIKE_HB[0] - 0.06, BIKE_HB[1], BIKE_HB[2]], [BIKE_HB[0] + 0.06, BIKE_HB[1], BIKE_HB[2]], 0.019, RUB, { held: true }), cyl([-BIKE_HB[0] + 0.06, BIKE_HB[1], BIKE_HB[2]], [-BIKE_HB[0] - 0.06, BIKE_HB[1], BIKE_HB[2]], 0.019, RUB, { held: true })];
    for (const [sd, s] of [['L', 1], ['R', -1]]) {   // manivelle, axe et pédale sous l'avant-pied
      const F = footOf(C, sd); const P = F.ball.map((v, i) => v - PED * F.u[i]); const x = s * 0.065;
      out.push(cyl([x, BB[1], BB[2]], [x, P[1], P[2]], 0.012, GREY), cyl([x, P[1], P[2]], [s * 0.17, P[1], P[2]], 0.007, GREY), box(P, [0.085, 0.022, 0.10], RUB, { x: [1, 0, 0], y: F.u, z: F.f, name: 'pédale' }));
    }
    return out;
  })];
  // Rameur : avant-pied posé sur la cale inclinée à 35° (le talon se décolle à l'attaque), chariot à 36 cm du sol ; chaîne vers le volant d'inertie.
  const ROW_B = 0.20, ROW_Z = 0.58, ROW_E = [0, 0.56, 1.05];   // avant-pied (hauteur, distance), sortie de la chaîne
  const rowFoot = (x, b) => onPedal([x, ROW_B - PED * CS(b), ROW_Z + PED * SN(b)], -b);
  const ROW = (pz, lean, hz, hy, foot = 35) => ({ float: true, pelvis: [0, 0.52, pz], rot: [lean, 0, 0], neck: [-lean * 0.5, 0, 0],
    lL: rowFoot(0.11, foot), lR: rowFoot(-0.11, foot),
    aL: grip([0.20, hy, hz], [0, -0.15, 1], [0, -1, 0], { p: [0.3, -1, -0.3] }), aR: grip([-0.20, hy, hz], [0, -0.15, 1], [0, -1, 0], { p: [-0.3, -1, -0.3] }) });
  const rowProps = [fn((C) => {
    const gl = C.hand('L').grip, gr = C.hand('R').grip, m = C.mul(C.add(gl, gr), 0.5), z = C.J.hipL[2] - 0.06;
    const out = [box([0, 0.27, -0.325], [0.07, 0.06, 1.25], DARK, { name: 'rail' }), box([0, 0.10, 0.75], [0.10, 0.08, 0.90], DARK), box([0, 0.24, 0.46], [0.03, 0.22, 0.34], DARK), cyl([-0.22, 0.03, -0.92], [0.22, 0.03, -0.92], 0.03, DARK), cyl([0, 0.03, -0.92], [0, 0.24, -0.92], 0.03, DARK),
      cyl([-0.12, 0.44, 1.18], [0.12, 0.44, 1.18], 0.27, GREY, { name: 'volant' }), box([0, 0.15, 1.18], [0.20, 0.06, 0.20], DARK), cyl([-0.24, 0.03, 1.20], [0.24, 0.03, 1.20], 0.03, DARK),
      cyl([0, 0.70, 1.10], [0, 1.02, 0.92], 0.015, DARK), box([0, 1.06, 0.90], [0.20, 0.15, 0.03], RUB, { x: [1, 0, 0], y: [0, 0.94, 0.34], z: [0, -0.34, 0.94] }),
      box([0, 0.335, z], [0.26, 0.05, 0.32], SEAT, { name: 'chariot' }),
      cyl(C.add(gl, [0.06, 0, 0]), C.add(gr, [-0.06, 0, 0]), 0.016, RUB, { held: true, name: 'poignée' }), cyl(m, ROW_E, 0.005, RUB, { soft: true })];
    const f = [0, SN(35), CS(35)], u = [0, CS(35), -SN(35)];
    for (const s of [1, -1]) out.push(box([s * 0.11, ROW_B - 0.026 * u[1] + 0.01 * f[1], ROW_Z - 0.026 * u[2] + 0.01 * f[2]], [0.13, 0.02, 0.30], GREY, { x: [1, 0, 0], y: u, z: f, name: 'cale-pied' }));
    return out;
  })];
  /* Elliptique : pied à plat sur la pédale (dessus de la pédale sur une ellipse de 44 × 15 cm), bras sur les poignées mobiles,
     opposés aux jambes ; buste droit au-dessus des hanches, genou jamais en avant de la pointe du pied (NSCA p717). */
  const EC = [0.33, 0.08], EA = 0.22, EB = 0.075, EPIV = [0.24, 0.85, 0.52], ELEV = 0.50, ETILT = 12;   // centre et demi-axes de l'ellipse, pivot et longueur des poignées
  const ellFoot = (x, a, b) => { const P = [x, EC[0] + EA * CS(a) * SN(ETILT) + EB * SN(a) * CS(ETILT), EC[1] + EA * CS(a) * CS(ETILT) - EB * SN(a) * SN(ETILT)]; const f = [0, -SN(b), CS(b)], u = [0, CS(b), SN(b)];
    return { at: P.map((v, i) => v + 0.115 * u[i] - 0.0475 * f[i]), foot: { toe: f, up: u }, p: [0, 0.2, 1] }; };
  const ellHand = (s, w) => { const l = [0, SN(76 + w), -CS(76 + w)]; const G = [s * EPIV[0], EPIV[1] + ELEV * l[1], EPIV[2] + ELEV * l[2]];
    return grip(G, [0, -l[2], l[1]], [-s, 0, 0], { p: [s * 0.3, -1, -0.4], close: 0.9 }); };
  const ELL = (aR, bR, aL, bL, wR, wL) => ({ float: true, pelvis: [0, 1.20, 0], rot: [3, 0, 0], neck: [-3, 0, 0],
    lR: ellFoot(-0.10, aR, bR), lL: ellFoot(0.10, aL, bL), aR: ellHand(-1, wR), aL: ellHand(1, wL) });
  const ERMP = [0.10, 0.45, 0.4];   // rampe des galets à l'avant : y = 0,10 + 0,4 (z - 0,45)
  const ellProps = [fn((C) => {
    const out = [cyl([0, 0.04, -0.85], [0, 0.04, 0.98], 0.035, DARK), cyl([-0.24, 0.03, -0.85], [0.24, 0.03, -0.85], 0.03, DARK), cyl([-0.24, 0.03, 0.98], [0.24, 0.03, 0.98], 0.03, DARK),
      cyl([-0.07, 0.32, -0.60], [0.07, 0.32, -0.60], 0.245, GREY, { name: 'carter' }), cyl([0, 0.04, 0.95], [0, 1.30, 0.74], 0.04, DARK), box([0, 1.34, 0.72], [0.30, 0.16, 0.05], RUB, { x: [1, 0, 0], y: [0, 0.94, -0.34], z: [0, 0.34, 0.94] }),
      cyl([-EPIV[0] - 0.02, EPIV[1], EPIV[2]], [EPIV[0] + 0.02, EPIV[1], EPIV[2]], 0.025, DARK), cyl([0, EPIV[1], EPIV[2]], [0, EPIV[1], 0.83], 0.03, DARK)];
    for (const [sd, s] of [['L', 1], ['R', -1]]) {
      const F = footOf(C, sd); const P = C.sub(C.mul(C.add(F.ball, F.heel), 0.5), C.mul(F.u, 0.046));   // pédale sous tout le pied (dessous du pied à 3,4 cm du milieu talon-avant-pied)
      const ph = Math.atan2((P[1] - EC[0]) / EB, (P[2] - EC[1]) / EA); const pin = [s * 0.10, 0.32 + 0.12 * Math.sin(ph), -0.60 + 0.12 * Math.cos(ph)];   // maneton : même phase que le pied
      const B = C.sub(P, C.mul(F.u, 0.035)); const dz = B[2] - pin[2], dy = B[1] - pin[1];
      const t = (ERMP[0] + ERMP[2] * (pin[2] - ERMP[1]) - pin[1]) / (dy - ERMP[2] * dz);   // galet sur la rampe
      const R = [s * 0.10, pin[1] + dy * t, pin[2] + dz * t];
      const h = C.hand(sd); const piv = [s * EPIV[0], EPIV[1], EPIV[2]]; const l = C.norm(C.sub(h.grip, piv));
      out.push(box(P, [0.12, 0.025, 0.34], RUB, { x: [1, 0, 0], y: F.u, z: F.f, name: 'pédale' }), cyl(pin, R, 0.02, DARK, { name: 'bras de pédale' }), cyl([s * 0.07, 0.32, -0.60], pin, 0.018, GREY),
        cyl([s * 0.13, 0.04, 0.40], [s * 0.13, 0.30, 1.05], 0.015, DARK), cyl([s * 0.07, R[1], R[2]], [s * 0.13, R[1], R[2]], 0.03, GREY),
        cyl(C.sub(piv, C.mul(l, 0.35)), C.sub(h.grip, C.mul(l, 0.07)), 0.018, DARK, { name: 'poignée' }), cyl(C.sub(h.grip, C.mul(l, 0.07)), C.add(h.grip, C.mul(l, 0.10)), 0.021, RUB, { held: true }));
    }
    return out;
  })];

  WL3D.define([
    /* ------------------------- Étirements : bas du corps ------------------------- */
    { id: 'wl01', name: 'Quadriceps assis', en: "Seated quad stretch", leaf: 'quadriceps', p: 'quadriceps', s: ['psoas'], side: true,
      mus: { quadR: 1, psoasR: 2 }, cam: { yaw: 40, pitch: 20 },
      poses: {
        a: { pelvis: [0, 0.12, 0], rot: [-4, 0, 0], spine: [8, 0, 0],
          lL: { d: [0.22, -0.03, 1], foot: HEEL }, lR: { d: [-0.42, -0.14, 1], e: [-0.2, -0.02, -1], foot: 60 },
          aL: { at: [0.29, 0.03, -0.30], hdir: [0.5, 0, -1], p: [0.3, 0.3, -1] }, aR: { at: [-0.21, 0.03, -0.40], hdir: [-0.3, 0, -1], p: [-0.3, 0.3, -1] } },
        b: { pelvis: [0, 0.12, 0], rot: [-36, 0, 0], spine: [-4, 0, 0], neck: [18, 0, 0],
          lL: { d: [0.22, -0.03, 1], foot: HEEL }, lR: { d: [-0.42, -0.14, 1], e: [-0.2, -0.02, -1], foot: 60 },
          aL: { at: [0.27, 0.03, -0.54], hdir: [0.5, 0, -1], p: [0.2, 0.3, -1] }, aR: { at: [-0.25, 0.03, -0.56], hdir: [-0.3, 0, -1], p: [-0.2, 0.3, -1] } },
      },
      seq: [['a', 0.7, 1.4], ['b', 2.2, 1.4]] },

    { id: 'wl02', name: 'Ischio unilat assis', en: "Seated single-leg hamstring stretch", leaf: 'fessiers-ischios', p: 'hamstrings', s: ['calves', 'glutes'], side: true,
      mus: { hamL: 1, calfL: 2, gluteL: 2 }, cam: { yaw: 100, pitch: 5 },
      poses: {
        a: { pelvis: [0, 0.46, 0], lR: KN(-1), lL: flatF(0.11, 0.45), aL: hang(1), aR: hang(-1) },
        b: { pelvis: [0, 0.27, -0.33], rot: [38, 0, 0], spine: [26, 0, 0], neck: [-12, 0, 0],
          lR: { d: [-0.02, -0.245, 0.34], e: [0, -0.02, -1], foot: 80 }, lL: { at: [0.11, HL, 0.47], foot: HEEL },
          aL: { at: [0.34, 0.03, 0.22], p: [1, 0.3, -0.5] }, aR: { at: [-0.13, 0.03, 0.22], p: [-1, 0.3, -0.5] } },
      },
      seq: [['a', 0.7, 1.5], ['b', 2.2, 1.5]] },

    { id: 'wl03', name: 'Piriforme', en: "Piriformis stretch", leaf: 'fessiers-ischios', p: 'piriformis', s: ['glutes'], side: true,
      mus: { pirR: 1, gluteR: 2 }, cam: { yaw: 45, pitch: -12 },
      poses: {
        a: { pelvis: [0, 0.1, 0], rot: sup, chest: [14, 0, 0], neck: [10, 0, 0],
          lL: { d: [0, 0.94, 0.34], e: [0, 0.05, 1], foot: 10 }, lR: { on: ['kneeL', [0.01, 0.09, 0.14], 'UpperLeg_L'], p: [-1, 0.6, 0.2], foot: 5 },
          aL: { grab: { bone: 'UpperLeg_L', h: 0.45, ang: 150, f: -1, tilt: 0 }, p: [1, 0.6, 0.3] }, aR: { grab: { bone: 'UpperLeg_R', h: 0.4, ang: 170, f: 1, tilt: 0 }, p: [-1, 0.4, 0.2] } },
        b: { pelvis: [0, 0.1, 0], rot: [-100, 0, 0], chest: [14, 0, 0], neck: [10, 0, 0],
          lL: { d: [0, 0.82, -0.57], e: [0, 0.12, 1], foot: 10 }, lR: { on: ['kneeL', [0.01, 0.09, 0.14], 'UpperLeg_L'], p: [-1, 0.6, 0.2], foot: 5 },
          aL: { grab: { bone: 'UpperLeg_L', h: 0.45, ang: 150, f: -1, tilt: 0 }, p: [1, 0.6, 0.3] }, aR: { grab: { bone: 'UpperLeg_R', h: 0.4, ang: 170, f: 1, tilt: 0 }, p: [-1, 0.4, 0.2] } },
      },
      seq: [['a', 0.7, 1.4], ['b', 2.2, 1.4]] },

    { id: 'wl04', name: 'Piriforme avec torsion', en: "Piriformis stretch with twist", leaf: 'fessiers-ischios', p: 'piriformis', s: ['glutes', 'lower back', 'obliques'], side: true,
      mus: { pirR: 1, gluteR: 2, lowR: 2, oblR: 2 }, cam: { yaw: -40, pitch: 5 },
      poses: {
        a: { pelvis: [0, 0.1, 0], rot: sup,
          lL: { at: [0.10, AH, 0.44], p: [0, 1, 0.3], foot: 'flat', toe: [0, 0, 1] }, lR: { on: ['kneeL', [0.01, 0.09, 0.14], 'UpperLeg_L'], p: [-0.5, 1, 0.3], foot: 5 },
          aL: { at: [0.785, 0.035, -0.45], hdir: [1, 0, 0.05], p: [0, 0, -1] }, aR: { at: [-0.785, 0.035, -0.45], hdir: [-1, 0, 0.05], p: [0, 0, -1] } },
        b: { pelvis: [0.04, 0.1, 0], rot: [-95, 0, 0, 58], lumbar: [0, 0, -26], chest: [0, 0, -30],
          lL: { d: [0.80, -0.16, 0.56], e: [-0.45, 0.02, 0.9], foot: 20 }, lR: { on: ['kneeL', [0.01, 0.09, 0.14], 'UpperLeg_L'], p: [-0.5, 1, 0.3], foot: 5 },
          aL: { at: [0.785, 0.035, -0.45], hdir: [1, 0, 0.05], p: [0, 0, -1] }, aR: { at: [-0.785, 0.035, -0.45], hdir: [-1, 0, 0.05], p: [0, 0, -1] } },
      },
      seq: [['a', 0.9, 1.6], ['b', 2.2, 1.6]] },

    { id: 'wl05', name: 'Psoas fente + inclinaison', en: "Lunge psoas stretch with side bend", leaf: 'quadriceps', p: 'psoas', s: ['quadriceps', 'obliques', 'lats'], side: true,
      mus: { psoasL: 1, quadL: 2, oblL: 2, latL: 2 }, cam: { yaw: 20, pitch: 5 },
      poses: {
        a: { pelvis: [0, 0.46, 0], lL: KN(1), lR: flatF(-0.11, 0.58),
          aL: { atb: [0.05, 0.78, 0.03], pb: [1, 0.1, -0.2], hand: { db: [0, 1, 0], nb: [-1, 0, 0] } }, aR: { atb: [-0.05, 0.78, 0.03], pb: [-1, 0.1, -0.2], hand: { db: [0, 1, 0], nb: [1, 0, 0] } } },
        b: { pelvis: [0, 0.40, 0.22], rot: [-6, 0, 0], lumbar: [-6, -17, 0], chest: [0, -20, 0], neck: [0, -8, 0],
          lL: KN(1, { d: [0.02, -0.365, -0.22] }), lR: flatF(-0.11, 0.58),
          aL: { atb: [0.05, 0.78, 0.03], pb: [1, 0.1, -0.2], hand: { db: [0, 1, 0], nb: [-1, 0, 0] } }, aR: { atb: [-0.05, 0.78, 0.03], pb: [-1, 0.1, -0.2], hand: { db: [0, 1, 0], nb: [1, 0, 0] } } },
      },
      seq: [['a', 0.7, 1.5], ['b', 2.2, 1.5]] },

    { id: 'wl06', name: 'Adducteurs ventral', en: "Prone adductor stretch", leaf: 'abducteurs', p: 'adductors', s: [],
      mus: m2('add', 1), cam: { yaw: -180, pitch: 5 },
      poses: {
        a: { pelvis: [0, 0.36, 0], rot: [78, 0, 0],
          lL: { d: [0.62, -0.76, 0.1], e: [0, -0.02, -1], foot: 30 }, lR: { d: [-0.62, -0.76, 0.1], e: [0, -0.02, -1], foot: 30 },
          aL: { at: [0.21, 0.03, 0.45], p: [0.3, 0, -1] }, aR: { at: [-0.21, 0.03, 0.45], p: [-0.3, 0, -1] } },
        b: { pelvis: [0, 0.12, -0.06], rot: [72, 0, 0], lumbar: [-6, 0, 0], neck: [-8, 0, 0],
          lL: { d: [0.92, -0.2, 0.22], e: [0, -0.02, -1], foot: 30 }, lR: { d: [-0.92, -0.2, 0.22], e: [0, -0.02, -1], foot: 30 },
          aL: { at: [0.19, 0.035, 0.64], p: [0.5, -1, -0.4] }, aR: { at: [-0.19, 0.035, 0.64], p: [-0.5, -1, -0.4] } },
      },
      seq: [['a', 0.7, 1.5], ['b', 2.2, 1.5]] },

    { id: 'wl07', name: 'TFL assis', en: "Seated TFL stretch", leaf: 'abducteurs', p: 'tfl', s: ['glutes', 'abductors'], side: true,
      mus: { tflR: 1, gluteR: 2, abdR: 2 }, cam: { yaw: -100, pitch: 35 },
      poses: {
        a: { pelvis: [0, 0.12, 0], rot: [-26, 0, 0], neck: [14, 0, 0],
          lL: { d: [0.34, -0.03, 1], foot: HEEL }, lR: { at: [-0.34, AH, 0.42], p: [-0.2, 1, 0.3], foot: 'flat', toe: [-0.25, 0, 1] },
          aL: { at: [0.26, 0.03, -0.44], hdir: [0.5, 0, -1], p: [0.2, 0.3, -1] }, aR: { at: [-0.26, 0.03, -0.44], hdir: [-0.5, 0, -1], p: [-0.2, 0.3, -1] } },
        b: { pelvis: [0, 0.12, 0], rot: [-26, 0, 0], lumbar: [0, 0, -10], neck: [14, 0, 0],
          lL: { d: [0.34, -0.03, 1], foot: HEEL }, lR: { at: [-0.34, 0.085, 0.42], p: [1, 0.2, 0.35], foot: { toe: [-0.3, 0, 1], up: [0.75, 0.66, 0] } },
          aL: { at: [0.26, 0.03, -0.44], hdir: [0.5, 0, -1], p: [0.2, 0.3, -1] }, aR: { at: [-0.26, 0.03, -0.44], hdir: [-0.5, 0, -1], p: [-0.2, 0.3, -1] } },
      },
      seq: [['a', 0.7, 1.4], ['b', 2.2, 1.4]] },

    { id: 'wl08', name: 'Mollet unilatéral', en: "Single-leg calf stretch", leaf: 'mollets', p: 'calves', s: [], side: true,
      mus: { calfR: 1 }, cam: { yaw: -140, pitch: 8 },
      props: [{ type: 'dumbbell', pos: [0.04, 0, 0.34], r: 0.047 }],
      poses: {
        a: { pelvis: [0, 0.915, -0.03], lL: flatF(0.11, -0.10),
          lR: { at: [-0.11, 0.105, 0.17], foot: { toe: [0, 0.5, 0.87], up: [0, 0.87, -0.5] } }, aL: hang(1), aR: hang(-1) },
        b: { pelvis: [0, 0.905, 0.13], rot: [7, 0, 0], lL: flatF(0.11, -0.10),
          lR: { at: [-0.11, 0.105, 0.17], foot: { toe: [0, 0.5, 0.87], up: [0, 0.87, -0.5] } }, aL: hang(1), aR: hang(-1) },
      },
      seq: [['a', 0.7, 1.3], ['b', 2.2, 1.3]] },

    /* ------------------------- Étirements : haut du corps ------------------------- */
    { id: 'wl09', name: 'Rotateurs épaule', en: "Shoulder rotator stretch", leaf: 'epaules', p: 'rotator cuff', s: ['shoulders'], side: true,
      mus: { cuffR: 1, deltR: 2 }, cam: { yaw: -40, pitch: 20 },
      props: [{ type: 'stick', a: 'handR', b: 'handL', ext: [0.42, 0.30] }],
      poses: {
        a: { pelvis: [0, 0.46, 0], lR: KN(-1), lL: flatF(0.11, 0.45),
          aR: { atb: [-0.20, 0.36, 0.25], pb: [-0.5, -1, 0.2] }, aL: { atb: [-0.12, -0.05, 0.34], pb: [1, -0.4, -0.3] } },
        b: { pelvis: [0, 0.46, 0], lR: KN(-1), lL: flatF(0.11, 0.45), neck: [6, 0, -14],
          aR: { db: [-0.88, 0.02, 0.48], eb: [0.72, 0.52, -0.42] }, aL: { atb: [0.13, -0.06, 0.34], pb: [1, -0.4, -0.3] } },
      },
      seq: [['a', 0.7, 1.4], ['b', 2.2, 1.4]] },

    { id: 'wl10', name: 'Deltoïde post 4 pattes', en: "Quadruped rear delt stretch", leaf: 'epaules', p: 'rear delts', s: ['rhomboids', 'traps'], side: true,
      mus: { deltPR: 1, rhombR: 2, trapR: 2 }, cam: { yaw: -100, pitch: 5 },
      poses: {
        a: { pelvis: [0, 0.46, 0], rot: [79, 0, 0], neck: [-12, 0, 0], lL: KN(1), lR: KN(-1),
          aL: { at: [0.21, 0.03, 0.47], p: [0.3, 0, -1] }, aR: { at: [-0.21, 0.03, 0.47], p: [-0.3, 0, -1] } },
        b: { pelvis: [0, 0.46, -0.03], rot: [112, 0, 0], lumbar: [6, 0, 14], chest: [8, 0, 34], neck: [0, 0, 30],
          lL: KN(1, { d: [0.02, -1, 0.07] }), lR: KN(-1, { d: [-0.02, -1, 0.07] }),
          aL: { at: [0.30, 0.03, 0.70], p: [1, 0.6, -0.2] }, aR: { at: [0.46, 0.04, 0.38], p: [1, 0, 0], hand: { d: [1, 0, 0], n: [0, 1, 0] } } },
      },
      seq: [['a', 0.7, 1.5], ['b', 2.2, 1.5]] },

    { id: 'wl11', name: 'Pec élastique', en: "Band chest stretch", leaf: 'pectoraux', p: 'chest', s: ['shoulders', 'biceps'], side: true,
      mus: { pecR: 1, deltR: 2, bicepsR: 2 }, cam: { yaw: 20, pitch: 5 },
      props: [{ type: 'post', a: [-1.08, 0, -0.95], b: [-1.08, 1.95, -0.95] }, { type: 'band', a: [-1.08, 1.88, -0.95], b: 'handR' }],
      poses: {
        a: { pelvis: [0, 0.46, 0], lR: KN(-1), lL: flatF(0.11, 0.45),
          aR: { db: [-1, 0.06, -0.05], pb: [0, -0.3, -1], pron: 0 }, aL: { grab: { bone: 'UpperLeg_L', h: 0.6, ang: 15, f: 1, tilt: 3 }, p: [1, 0, -0.5] } },
        b: { pelvis: [0, 0.44, 0.10], rot: [4, 14, 0], chest: [-4, 0, 16], neck: [0, 0, 14],
          lR: KN(-1, { d: [-0.02, -1, -0.24] }), lL: flatF(0.11, 0.45),
          aR: { db: [-0.80, 0.10, -0.60], pb: [0, -0.3, -1], pron: 0 }, aL: { grab: { bone: 'UpperLeg_L', h: 0.6, ang: 15, f: 1, tilt: 3 }, p: [1, 0, -0.5] } },
      },
      seq: [['a', 0.7, 1.4], ['b', 2.2, 1.4]] },

    { id: 'wl12', name: 'Grand dorsal caisse', en: "Lat stretch on a box", leaf: 'dos', p: 'lats', s: ['triceps', 'shoulders'],
      mus: mus(m2('lat', 1), m2('triceps', 2), m2('delt', 2)), cam: { yaw: 75, pitch: 12 },
      props: [{ type: 'box', pos: [0, 0, 1.05], size: [0.55, 0.5, 0.4] }],
      poses: {
        a: { pelvis: [0, 0.46, 0], rot: [50, 0, 0], neck: [-10, 0, 0], lL: KN(1), lR: KN(-1),
          aL: { at: [0.14, 0.535, 0.90], hand: 'flat', hdir: [0, 0, 1], p: [0.4, -1, -0.3] }, aR: { at: [-0.14, 0.535, 0.90], hand: 'flat', hdir: [0, 0, 1], p: [-0.4, -1, -0.3] } },
        b: { pelvis: [0, 0.44, -0.12], rot: [96, 0, 0], lumbar: [-10, 0, 0], chest: [-16, 0, 0], neck: [14, 0, 0],
          lL: KN(1, { d: [0.02, -1, 0.28] }), lR: KN(-1, { d: [-0.02, -1, 0.28] }),
          aL: { at: [0.14, 0.535, 0.90], hand: 'flat', hdir: [0, 0, 1], p: [0.4, -1, -0.3] }, aR: { at: [-0.14, 0.535, 0.90], hand: 'flat', hdir: [0, 0, 1], p: [-0.4, -1, -0.3] } },
      },
      seq: [['a', 0.7, 1.5], ['b', 2.2, 1.5]] },

    { id: 'wl13', name: 'Trapèzes', en: "Trap stretch", leaf: 'dos', p: 'traps', s: ['neck'], side: true,
      mus: { trapR: 1, neckR: 2 }, cam: { yaw: -180, pitch: 20 },
      poses: {
        a: { pelvis: [0, 0.24, 0], lL: sitHeels(1), lR: sitHeels(-1),
          aL: { atb: [0.10, -0.20, -0.215], pb: [1, 0, -0.5], hand: { db: [-0.9, -0.4, 0], nb: [0, 0, -1] } }, aR: { atb: [-0.10, -0.24, -0.16], pb: [-1, 0, -0.5], hand: { db: [0.9, -0.4, 0], nb: [0, 0, -1] } } },
        b: { pelvis: [0, 0.24, 0], lL: sitHeels(1), lR: sitHeels(-1), neck: [8, 22, 0], head: [4, 16, 0],
          aL: { atb: [0.13, -0.21, -0.215], pb: [1, 0, -0.5], hand: { db: [-0.9, -0.4, 0], nb: [0, 0, -1] } }, aR: { atb: [-0.06, -0.27, -0.16], pb: [-1, 0, -0.5], hand: { db: [0.9, -0.4, 0], nb: [0, 0, -1] } } },
      },
      seq: [['a', 0.7, 1.3], ['b', 2.2, 1.3]] },

    { id: 'wl14', name: 'Phoque', en: "Seal stretch", leaf: 'abdos', p: 'abdominals', s: ['psoas', 'obliques'],
      mus: mus({ abs: 1 }, m2('psoas', 2), m2('obl', 2)), cam: { yaw: 35, pitch: 10 },
      poses: {
        a: { pelvis: [0, 0.1, 0], rot: [92, 0, 0], neck: [-18, 0, 0],
          lL: { d: [0.04, -0.02, -1], foot: 80 }, lR: { d: [-0.04, -0.02, -1], foot: 80 },
          aL: { at: [0.25, 0.03, 0.45], p: [0.5, 1, -0.6] }, aR: { at: [-0.25, 0.03, 0.45], p: [-0.5, 1, -0.6] } },
        b: { pelvis: [0, 0.1, 0], rot: [74, 0, 0], lumbar: [-36, 0, 0], chest: [-30, 0, 0], neck: [-6, 0, 0],
          lL: { d: [0.04, -0.02, -1], foot: 80 }, lR: { d: [-0.04, -0.02, -1], foot: 80 },
          aL: { at: [0.25, 0.03, 0.45], p: [0.3, 0.2, -1] }, aR: { at: [-0.25, 0.03, 0.45], p: [-0.3, 0.2, -1] } },
      },
      seq: [['a', 0.7, 1.5], ['b', 2.2, 1.5]] },

    { id: 'wl15', name: 'Prière', en: "Child's pose", leaf: 'dos', p: 'lats', s: ['lower back', 'shoulders'], dup: ['Childs_Pose'],
      mus: mus(m2('lat', 1), m2('low', 2), m2('delt', 2)), cam: { yaw: 140, pitch: 35 },
      poses: {
        a: { pelvis: [0, 0.46, 0], rot: [76, 0, 0], neck: [-12, 0, 0], lL: KN(1, { d: [0.10, -1, 0] }), lR: KN(-1, { d: [-0.10, -1, 0] }),
          aL: { at: [0.19, 0.03, 0.60], p: [0.3, 0.3, -1] }, aR: { at: [-0.19, 0.03, 0.60], p: [-0.3, 0.3, -1] } },
        b: { pelvis: [0, 0.22, -0.37], rot: [68, 0, 0], lumbar: [15, 0, 0], chest: [12, 0, 0], neck: [6, 0, 0],
          lL: { d: [0.13, -0.19, 0.38], e: [-0.05, -0.02, -1], foot: 80 }, lR: { d: [-0.13, -0.19, 0.38], e: [0.05, -0.02, -1], foot: 80 },
          aL: { at: [0.19, 0.03, 0.60], p: [0.3, 1, 0] }, aR: { at: [-0.19, 0.03, 0.60], p: [-0.3, 1, 0] } },
      },
      seq: [['a', 0.7, 1.5], ['b', 2.2, 1.5]] },

    { id: 'wl16', name: 'Prière latérale', en: "Side child's pose", leaf: 'dos', p: 'lats', s: ['obliques', 'lower back'], side: true,
      mus: { latR: 1, oblR: 2, lowR: 2 }, cam: { yaw: -120, pitch: 35 },
      poses: {
        a: { pelvis: [0, 0.22, -0.37], rot: [68, 0, 0], lumbar: [15, 0, 0], chest: [12, 0, 0], neck: [6, 0, 0],
          lL: { d: [0.22, -0.19, 0.36], e: [-0.07, -0.02, -1], foot: 80 }, lR: { d: [-0.22, -0.19, 0.36], e: [0.07, -0.02, -1], foot: 80 },
          aL: { at: [0.19, 0.03, 0.60], p: [0.3, 1, 0] }, aR: { at: [-0.19, 0.03, 0.60], p: [-0.3, 1, 0] } },
        b: { pelvis: [0, 0.22, -0.37], rot: [68, 0, 0], lumbar: [15, 14, 0], chest: [12, 18, 0], neck: [6, 0, 0],
          lL: { d: [0.22, -0.19, 0.36], e: [-0.07, -0.02, -1], foot: 80 }, lR: { d: [-0.22, -0.19, 0.36], e: [0.07, -0.02, -1], foot: 80 },
          aL: { at: [0.55, 0.03, 0.36], hdir: [0.5, 0, 1], p: [0.3, 1, 0] }, aR: { at: [0.36, 0.03, 0.54], hdir: [0.5, 0, 1], p: [-0.3, 1, 0] } },
      },
      seq: [['a', 0.7, 1.5], ['b', 2.2, 1.5]] },

    /* ------------------------- Mobilité : bas du corps ------------------------- */
    { id: 'wl17', name: 'Cheville dynamique en fente', en: "Dynamic ankle mobility in a lunge", leaf: 'mollets', p: 'calves', s: [], side: true,
      mus: { calfR: 1 }, cam: { yaw: -140, pitch: 5 },
      poses: {
        a: { pelvis: [0, 0.46, 0], rot: [6, 0, 0], lL: KN(1), lR: flatF(-0.11, 0.40),
          aL: { grab: { bone: 'UpperLeg_R', h: 0.62, ang: -25, f: 1, tilt: 3 }, p: [1, 0.5, 0] }, aR: { grab: { bone: 'UpperLeg_R', h: 0.82, ang: 60, f: 1, tilt: 3 }, p: [-1, 0, -0.5] } },
        b: { pelvis: [0, 0.43, 0.17], rot: [20, 0, 0], neck: [-12, 0, 0],
          lL: KN(1, { d: [0.02, -0.395, -0.16] }), lR: flatF(-0.11, 0.40),
          aL: { grab: { bone: 'UpperLeg_R', h: 0.62, ang: -25, f: 1, tilt: 3 }, p: [1, 0.5, 0] }, aR: { grab: { bone: 'UpperLeg_R', h: 0.82, ang: 60, f: 1, tilt: 3 }, p: [-1, 0, -0.5] } },
      },
      seq: [['a', 0.35, 1.0], ['b', 0.5, 1.0]] },

    { id: 'wl18', name: 'Ischios allongé', en: "Lying hamstring stretch", leaf: 'fessiers-ischios', p: 'hamstrings', s: ['calves'], side: true,
      mus: { hamR: 1, calfR: 2 }, cam: { yaw: -20, pitch: 20 },
      poses: {
        a: { pelvis: [0, 0.1, 0], rot: sup, lL: { at: [0.10, HL, 0.83], foot: HEEL },
          lR: { d: [0, 0.97, -0.24], e: [0, -0.2, 1], foot: 10 },
          aL: { grab: { bone: 'UpperLeg_R', h: 0.78, ang: -100, f: -1 }, p: [1, 0.7, 0] }, aR: { grab: { bone: 'UpperLeg_R', h: 0.78, ang: 100, f: -1 }, p: [-1, 0.3, 0] } },
        b: { pelvis: [0, 0.1, 0], rot: sup, lL: { at: [0.10, HL, 0.83], foot: HEEL },
          lR: { d: [0, 0.97, -0.24], e: [0, 1, 0.10], foot: -8 },
          aL: { grab: { bone: 'UpperLeg_R', h: 0.78, ang: -100, f: -1 }, p: [1, 0.7, 0] }, aR: { grab: { bone: 'UpperLeg_R', h: 0.78, ang: 100, f: -1 }, p: [-1, 0.3, 0] } },
      },
      seq: [['a', 0.35, 1.1], ['b', 0.6, 1.1]] },

    { id: 'wl19', name: 'Foulée au sol', en: "Floor runner's lunge", leaf: 'fessiers-ischios', p: 'hamstrings', s: ['psoas', 'glutes'], side: true,
      mus: { hamR: 1, psoasR: 2, gluteR: 2 }, cam: { yaw: -20, pitch: 5 },
      poses: {
        a: { pelvis: [0, 0.1, 0], rot: sup, lL: { at: [0.10, HL, 0.83], foot: HEEL }, lR: { d: [-0.04, 0.22, 1], p: [0, 1, 0], foot: 0 },
          aL: { at: [0.48, 0.035, -0.16], hdir: [0.4, 0, 1], p: [1, 0.3, 0] }, aR: { at: [-0.48, 0.035, -0.16], hdir: [-0.4, 0, 1], p: [-1, 0.3, 0] } },
        b: { pelvis: [0, 0.1, 0], rot: sup, lL: { at: [0.10, HL, 0.83], foot: HEEL }, lR: { d: [-0.04, 0.95, 0.30], p: [0, 0.3, -1], foot: 0 },
          aL: { at: [0.48, 0.035, -0.16], hdir: [0.4, 0, 1], p: [1, 0.3, 0] }, aR: { at: [-0.48, 0.035, -0.16], hdir: [-0.4, 0, 1], p: [-1, 0.3, 0] } },
        c: { pelvis: [0, 0.1, 0], rot: sup, lL: { at: [0.10, HL, 0.83], foot: HEEL }, lR: { d: [-0.04, 0.80, 0.60], e: [0, -0.93, 0.36], foot: 20 },
          aL: { at: [0.48, 0.035, -0.16], hdir: [0.4, 0, 1], p: [1, 0.3, 0] }, aR: { at: [-0.48, 0.035, -0.16], hdir: [-0.4, 0, 1], p: [-1, 0.3, 0] } },
      },
      seq: [['a', 0.15, 0.9], ['b', 0.25, 0.8], ['c', 0.15, 0.8]] },

    { id: 'wl20', name: 'Hanche et adducteur unilat', en: "Single-side hip and adductor stretch", leaf: 'abducteurs', p: 'adductors', s: ['hamstrings', 'glutes'], side: true,
      mus: { addL: 1, hamL: 2 }, cam: { yaw: -20, pitch: 5 },
      poses: {
        a: { pelvis: [0, 0.46, 0], lR: KN(-1), lL: { at: [0.82, AH, 0.04], p: [0.2, 0.6, 1], foot: 'flat', toe: [0.2, 0, 1] }, aL: hip(1), aR: hip(-1) },
        b: { pelvis: [0, 0.34, -0.29], rot: [42, 0, 0], neck: [-18, 0, 0],
          lR: KN(-1, { d: [-0.02, -0.31, 0.29] }), lL: { at: [0.82, AH, 0.04], p: [0.2, 0.6, 1], foot: 'flat', toe: [0.2, 0, 1] }, aL: hip(1), aR: hip(-1) },
      },
      seq: [['a', 0.35, 1.1], ['b', 0.6, 1.1]] },

    { id: 'wl21', name: 'Chaîne post position chien', en: "Posterior chain stretch in down dog", leaf: 'fessiers-ischios', p: 'hamstrings', s: ['calves', 'lats', 'shoulders'],
      mus: mus(m2('ham', 1), m2('calf', 1), m2('lat', 2), m2('delt', 2)), cam: { yaw: -140, pitch: 15 },
      poses: {
        a: { pelvis: [0, 0.46, 0], rot: [118, 0, 0], chest: [-14, 0, 0], neck: [6, 0, 0],
          lL: KN(1, { d: [0.05, -1, 0.05] }), lR: KN(-1, { d: [-0.05, -1, 0.05] }),
          aL: { at: [0.20, 0.03, 0.95], p: [0.3, 1, 0] }, aR: { at: [-0.20, 0.03, 0.95], p: [-0.3, 1, 0] } },
        b: { pelvis: [0, 0.64, 0.10], rot: [128, 0, 0], chest: [-8, 0, 0], neck: [6, 0, 0],
          lL: { at: [0.13, 0.17, -0.36], p: [0, -0.2, 1], foot: { toe: [0, -0.55, 0.83], up: [0, 0.83, 0.55] }, toes: -33 }, lR: { at: [-0.13, 0.17, -0.36], p: [0, -0.2, 1], foot: { toe: [0, -0.55, 0.83], up: [0, 0.83, 0.55] }, toes: -33 },
          aL: { at: [0.20, 0.03, 0.95], p: [0.3, 1, 0] }, aR: { at: [-0.20, 0.03, 0.95], p: [-0.3, 1, 0] } },
        c: { pelvis: [0, 0.74, 0.17], rot: [133, 0, 0], chest: [-6, 0, 0], neck: [6, 0, 0],
          lL: { at: [0.13, AH, -0.36], p: [0, 0, 1], foot: 'flat', toe: [0, 0, 1] }, lR: { at: [-0.13, AH, -0.36], p: [0, 0, 1], foot: 'flat', toe: [0, 0, 1] },
          aL: { at: [0.20, 0.03, 0.95], p: [0.3, 1, 0] }, aR: { at: [-0.20, 0.03, 0.95], p: [-0.3, 1, 0] } },
      },
      seq: [['a', 0.6, 1.3], ['b', 0.5, 1.1], ['c', 1.2, 1.1], ['b', 0.3, 1.3]] },

    /* ------------------------- Mobilité : haut du corps ------------------------- */
    { id: 'wl22', name: 'T spine 4 pattes', en: "Quadruped T-spine rotation", leaf: 'dos', p: 'rhomboids', s: ['obliques', 'chest'], side: true,
      mus: mus(m2('rhomb', 1), m2('obl', 2), { pecR: 2 }), cam: { yaw: 80, pitch: 35 },
      poses: {
        a: { pelvis: [0, 0.46, 0], rot: [82, 0, 0], lumbar: [4, 0, 8], chest: [6, 0, 24], neck: [0, 0, 10], lL: KN(1), lR: KN(-1),
          aL: { at: [0.21, 0.03, 0.47], p: [0.3, 0, -1] }, aR: { atb: [-0.12, 0.50, -0.12], pb: [-1, 0.25, 0.25], hand: { db: [1, 0.15, -0.1], nb: [0, 0, 1] } } },
        b: { pelvis: [0, 0.46, 0], rot: [80, 0, 0], lumbar: [-2, 0, -14], chest: [-4, 0, -40], neck: [0, 0, -22], lL: KN(1), lR: KN(-1),
          aL: { at: [0.21, 0.03, 0.47], p: [0.3, 0, -1] }, aR: { atb: [-0.12, 0.50, -0.12], pb: [-1, 0.25, 0.0], hand: { db: [1, 0.15, -0.1], nb: [0, 0, 1] } } },
      },
      seq: [['a', 0.35, 1.2], ['b', 0.6, 1.2]] },

    { id: 'wl23', name: 'Grand dorsal/triceps avec barre', en: "Lat and triceps stretch with a bar", leaf: 'dos', p: 'lats', s: ['triceps', 'rhomboids'],
      mus: mus(m2('lat', 1), m2('triceps', 2), m2('rhomb', 2)), cam: { yaw: 66, pitch: 12 },
      props: [{ type: 'box', pos: [0, 0, 0.75], size: [0.5, 0.62, 0.4] }, { type: 'stick', a: 'handR', b: 'handL', ext: [0.28, 0.28] }],
      poses: {
        a: { pelvis: [0, 0.6, 0.305], rot: [12, 0, 0], neck: [6, 0, 0], lL: KN(1), lR: KN(-1),
          aL: { atb: [0.18, 0.36, 0.0], pb: [0.2, 0.2, 1], pron: 0 }, aR: { atb: [-0.18, 0.36, 0.0], pb: [-0.2, 0.2, 1], pron: 0 } },
        b: { pelvis: [0, 0.3, -0.07], rot: [50, 0, 0], neck: [-14, 0, 0], lL: sitHeels(1), lR: sitHeels(-1),
          aL: { d: [-0.083, 0.284, 0.955], e: [-0.036, 0.207, -0.978], pron: 0 }, aR: { d: [0.083, 0.284, 0.955], e: [0.036, 0.207, -0.978], pron: 0 } },
      },
      seq: [['a', 0.5, 1.5], ['b', 1.0, 1.5]] },

    { id: 'wl24', name: 'Papillon', en: "Butterfly stretch", leaf: 'epaules', p: 'rear delts', s: ['shoulders', 'rhomboids', 'traps'],
      mus: mus(m2('deltP', 1), m2('delt', 2), m2('rhomb', 2), m2('trap', 2)), cam: { yaw: 0, pitch: 55 },
      poses: {
        a: { pelvis: [0, 0.1, 0], rot: [92, 0, 0], neck: [-6, 0, 0], lL: { d: [0.05, -0.02, -1], foot: 80 }, lR: { d: [-0.05, -0.02, -1], foot: 80 },
          aL: { atb: [0.20, -0.22, -0.20], pb: [1, 0, -0.5], hand: { db: [-0.8, -0.6, 0], nb: [0, 0, -1] } }, aR: { atb: [-0.20, -0.22, -0.20], pb: [-1, 0, -0.5], hand: { db: [0.8, -0.6, 0], nb: [0, 0, -1] } } },
        b: { pelvis: [0, 0.1, 0], rot: [92, 0, 0], neck: [-6, 0, 0], lL: { d: [0.05, -0.02, -1], foot: 80 }, lR: { d: [-0.05, -0.02, -1], foot: 80 },
          aL: { d: [1, 0.10, 0.05], p: [0, 1, 0], pron: 0 }, aR: { d: [-1, 0.10, 0.05], p: [0, 1, 0], pron: 0 } },
        c: { pelvis: [0, 0.1, 0], rot: [92, 0, 0], neck: [-6, 0, 0], lL: { d: [0.05, -0.02, -1], foot: 80 }, lR: { d: [-0.05, -0.02, -1], foot: 80 },
          aL: { d: [0.30, 0.12, 1], p: [0, 1, 0], pron: 0 }, aR: { d: [-0.30, 0.12, 1], p: [0, 1, 0], pron: 0 } },
      },
      seq: [['a', 0.3, 1.0], ['b', 0.15, 0.9], ['c', 0.4, 0.9], ['b', 0.15, 1.0]] },

    { id: 'wl25', name: 'Skierg', en: "SkiErg", leaf: 'dos', p: 'lats', s: ['shoulders', 'hamstrings'],
      mus: mus(m2('lat', 1), m2('delt', 2), m2('ham', 2)), cam: { yaw: -130, pitch: 10 },
      poses: {
        a: { pelvis: [0, 0.925, 0], rot: [4, 0, 0], lumbar: [-4, 0, 0], lL: flatF(0.12, 0), lR: flatF(-0.12, 0),
          aL: { db: [0.14, 1, 0.16], pb: [0.3, 0, -1] }, aR: { db: [-0.14, 1, 0.16], pb: [-0.3, 0, -1] } },
        b: { pelvis: [0, 0.885, -0.07], rot: [26, 0, 0], neck: [-10, 0, 0], lL: flatF(0.12, 0), lR: flatF(-0.12, 0),
          aL: { db: [0.12, -0.1, 1], eb: [0.1, -0.45, 1], pb: [0.3, -1, 0] }, aR: { db: [-0.12, -0.1, 1], eb: [-0.1, -0.45, 1], pb: [-0.3, -1, 0] } },
        c: { pelvis: [0, 0.79, -0.17], rot: [52, 0, 0], spine: [8, 0, 0], neck: [-26, 0, 0], lL: flatF(0.12, 0), lR: flatF(-0.12, 0),
          aL: { db: [0.18, -0.5, -0.86], pb: [0.3, 0.3, -1] }, aR: { db: [-0.18, -0.5, -0.86], pb: [-0.3, 0.3, -1] } },
      },
      seq: [['a', 0.3, 0.55], ['b', 0, 0.5], ['c', 0.35, 0.65], ['b', 0, 0.6]] },

    { id: 'wl26', name: 'Dos rond/dos creux', en: "Cat-cow", leaf: 'dos', p: 'lower back', s: ['rhomboids', 'abdominals'], dup: ['Cat_Stretch'],
      mus: mus(m2('low', 1), m2('rhomb', 2), { abs: 2 }), cam: { yaw: 150, pitch: 35 },
      poses: {
        a: { pelvis: [0, 0.46, 0], rot: [53, 0, 0], lumbar: [28, 0, 0], chest: [28, 0, 0], neck: [32, 0, 0], lL: KN(1), lR: KN(-1),
          aL: { at: [0.21, 0.03, 0.44], p: [0.3, 0, -1] }, aR: { at: [-0.21, 0.03, 0.44], p: [-0.3, 0, -1] } },
        b: { pelvis: [0, 0.46, 0], rot: [104, 0, 0], lumbar: [-22, 0, 0], chest: [-18, 0, 0], neck: [-36, 0, 0], lL: KN(1), lR: KN(-1),
          aL: { at: [0.21, 0.03, 0.44], p: [0.3, 0, -1] }, aR: { at: [-0.21, 0.03, 0.44], p: [-0.3, 0, -1] } },
      },
      seq: [['a', 0.5, 1.4], ['b', 0.5, 1.4]] },

    /* ------------------------- Cardio (0.10.0) : en boucle, sans décor ------------------------- */
    { id: 'wl-run', st: false, ck: 'run', name: 'Course', en: 'Running', leaf: 'cardio', p: 'cardio', s: [], dup: ['e0685'],
      mus: {}, cam: { yaw: 70, pitch: 8 },
      poses: { a: RUN_A, b: RUN_B, c: mirP(RUN_A), d: mirP(RUN_B) },
      seq: [['a', 0, 0.46], ['b', 0, 0.46], ['c', 0, 0.46], ['d', 0, 0.46]] },

    { id: 'wl-walk', st: false, ck: 'walk', name: 'Marche', en: 'Walking', leaf: 'cardio', p: 'cardio', s: [], dup: [],
      mus: {}, cam: { yaw: 70, pitch: 8 },
      poses: { a: WALK_A, b: WALK_B, c: mirP(WALK_A), d: mirP(WALK_B) },
      seq: [['a', 0, 0.40], ['b', 0, 0.40], ['c', 0, 0.40], ['d', 0, 0.40]] },

    { id: 'wl-swim', st: false, ck: 'swim', name: 'Natation (crawl)', en: 'Swimming (front crawl)', leaf: 'cardio', p: 'cardio', s: [], dup: [],
      mus: {}, cam: { yaw: 65, pitch: 22 },
      poses: { a: SWIM_A, b: SWIM_B, c: Object.assign(mirP(SWIM_A), { neck: [0, 0, 0] }), d: Object.assign(mirP(SWIM_B), { neck: [0, 0, 0] }) },
      seq: [['a', 0, 0.66], ['b', 0, 0.66], ['c', 0, 0.66], ['d', 0, 0.66]] },

    /* Cardio sur machine (0.10.0, lot 2) : vélo, rameur, elliptique, avec leur machine. */
    { id: 'wl-bike', st: false, ck: 'bike', name: 'Vélo', en: 'Cycling', leaf: 'cardio', p: 'cardio', s: [], dup: ['Bicycling_Stationary'],
      mus: {}, cam: { yaw: 70, pitch: 8 }, props: bikeProps,
      poses: { a: BIKE(0, 15, 180, 10), b: BIKE(90, 5, 270, 25), c: BIKE(180, 10, 0, 15), d: BIKE(270, 25, 90, 5) },
      seq: [['a', 0, 0.25], ['b', 0, 0.25], ['c', 0, 0.25], ['d', 0, 0.25]] },

    // Rameur : attaque (a), jambes tendues (b), buste en arrière (c), bras tirés (d) ; retour dans l'ordre inverse (NSCA p715).
    { id: 'wl-row', st: false, ck: 'row', name: 'Rameur', en: 'Rowing machine', leaf: 'cardio', p: 'cardio', s: [], dup: ['Rowing_Stationary'],
      mus: {}, cam: { yaw: 70, pitch: 8 }, props: rowProps,
      poses: { a: ROW(-0.02, 20, 0.672, 0.563, 20), b: ROW(-0.40, 20, 0.292, 0.563), c: ROW(-0.40, -20, 0.008, 0.581), d: ROW(-0.40, -20, -0.30, 0.75) },
      seq: [['a', 0, 0.4], ['b', 0, 0.45], ['c', 0, 0.42], ['d', 0.1, 0.45], ['c', 0, 0.45], ['b', 0, 1.1]] },

    { id: 'wl-ellip', st: false, ck: 'ellip', name: 'Elliptique', en: 'Elliptical trainer', leaf: 'cardio', p: 'cardio', s: [], dup: ['Elliptical_Trainer'],
      mus: {}, cam: { yaw: 70, pitch: 8 }, props: ellProps,
      poses: { a: ELL(0, -8, 180, 12, -13, 13), b: ELL(-90, 0, 90, 0, 0, 0), c: ELL(180, 12, 0, -8, 13, -13), d: ELL(90, 0, -90, 0, 0, 0) },
      seq: [['a', 0, 0.3], ['b', 0, 0.3], ['c', 0, 0.3], ['d', 0, 0.3]] },
  ]);
})();
