'use strict';
/* =====================================================================
   WorkLog : générateur de programme par questionnaire (contrat docs/contrats/programme.md, v1).
   WLProg.generate(answers, exercises) : fonction pure et déterministe (pas de hasard, pas de date,
   l'ordre de `exercises` ne change rien). Aucun DOM, aucun réseau, aucun stockage.
   Le module ne renvoie que des codes et des nombres : l'interface traduit.
   Règles : nombres reformulés d'après NSCA, Essentials of Strength Training and Conditioning (5e éd.),
   tables 18.8 (%1RM et répétitions), 18.10 (RPE), 18.11 (charge), 18.13 (volume), 18.15 (repos).
   Aucun texte du livre. Ce sont des repères moyens : le nombre de répétitions à un %1RM varie selon
   l'exercice et la personne.
   ===================================================================== */
(function () {
  /* ---------- 1. Table de règles ----------
     Une cellule par objectif et niveau, pour un exercice principal (main : polyarticulaire, en début de séance)
     et un exercice d'assistance (assist) : s séries, r répétitions, rest repos entre séries (secondes),
     pct charge en % du 1RM, rpe effort ressenti sur 10 (10 = aucune répétition en réserve).
     [min, max] : bornes, la valeur prise est le milieu arrondi vers le bas (séries et répétitions : entier ; repos : 15 s ;
     % : 5 ; RPE : 0,5). [min, max, valeur] : valeur imposée dans les bornes.
     Repères NSCA : force ≥ 85 % et ≤ 6 répétitions, repos 2-5 min ; hypertrophie 67-80 % et 8-12 répétitions
     (6-12 / 3-12 plus avancé), repos 2-3 min en polyarticulaire et 60-90 s en assistance ; endurance ≤ 67 % et ≥ 12 répétitions,
     repos ≤ 30 s ; 1-3 séries pour un débutant, ≥ 3 ensuite ; assistance jamais plus lourde que 8RM (au moins 8 répétitions).
     Débutant en force : 80-85 % (marge d'apprentissage). Forme générale : choix de l'équipe, entre hypertrophie et endurance. */
  const C = (s, r, rest, pct, rpe) => ({ s, r, rest, pct, rpe });
  const RULES = {
    force: {
      debutant: { main: C([2, 3], [5, 6], [120, 180], [80, 85], [7, 8]), assist: C([2, 2], [8, 10], [90, 120], [70, 80], [7, 8]) },
      intermediaire: { main: C([3, 5], [4, 6], [150, 240], [85, 90], [8, 9]), assist: C([3, 3], [8, 10], [90, 120], [70, 80], [7, 8]) },
      avance: { main: C([3, 6], [2, 5], [180, 300], [85, 95], [8.5, 9.5]), assist: C([3, 4], [8, 10], [90, 120], [70, 80], [7.5, 8.5]) },
    },
    masse: {
      debutant: { main: C([2, 3], [8, 12], [90, 150], [67, 75], [7, 8]), assist: C([2, 3], [10, 12], [60, 90], [67, 75], [7, 8]) },
      intermediaire: { main: C([3, 4], [6, 12], [120, 180], [70, 80], [7.5, 8.5]), assist: C([3, 3], [8, 12], [60, 90], [67, 80], [7.5, 8.5]) },
      avance: { main: C([3, 5], [5, 12], [120, 180], [70, 80], [8, 9]), assist: C([3, 4], [8, 12], [60, 90], [67, 80], [8, 9]) },
    },
    endurance: {
      debutant: { main: C([2, 3], [12, 15], [15, 30, 30], [50, 67, 60], [6, 7]), assist: C([2, 3], [12, 15], [15, 30, 30], [50, 67, 60], [6, 7]) },
      intermediaire: { main: C([3, 4], [12, 15], [15, 30, 30], [50, 67, 60], [6.5, 7.5]), assist: C([3, 3], [12, 15], [15, 30, 30], [50, 67, 60], [6.5, 7.5]) },
      avance: { main: C([3, 5], [12, 20], [15, 30, 30], [50, 67, 60], [7, 8]), assist: C([3, 4], [12, 20], [15, 30, 30], [50, 67, 60], [7, 8]) },
    },
    forme: {
      debutant: { main: C([2, 3], [10, 15], [60, 90], [60, 70], [6, 7]), assist: C([2, 2], [10, 15], [60, 90], [60, 70], [6, 7]) },
      intermediaire: { main: C([2, 4], [10, 15], [60, 90], [60, 70], [6, 7.5]), assist: C([2, 3], [10, 15], [60, 90], [60, 70], [6, 7.5]) },
      avance: { main: C([3, 4], [8, 15], [60, 90], [60, 75], [6.5, 8]), assist: C([3, 3], [10, 15], [60, 90], [60, 75], [6.5, 8]) },
    },
  };
  /* 0.10.0 : perte de poids = musculation d'hypertrophie gardée lourde (le muscle reste pendant le déficit), cardio ajouté par l'app. */
  RULES.perte = RULES.masse;
  /* Exercices tenus (durée) : secondes par série, bornes par objectif ; débutant = min, intermédiaire = milieu, avancé = max. */
  const HOLD = { force: [20, 40], masse: [30, 45], endurance: [30, 60], forme: [30, 45], perte: [30, 45] };
  /* Temps estimé : échauffement général, une série, installation (exercice principal : séries d'échauffement comprises). */
  const WARM = 300; const SET_S = 45; const SETUP = { main: 150, assist: 60 };
  const SHORT_RATIO = 0.75;               // durée estimée (WARM + temps des exercices) < 75 % de la durée demandée : note duree-courte
  const MIN_EX = 3;                       // une séance garde au moins 3 exercices, même si la durée demandée est courte
  const DEFAULT_MIN = 60;                 // durée non précisée
  const MINUTES = [30, 45, 60, 90];
  const GOALS = ['force', 'masse', 'endurance', 'forme', 'perte'];
  const LEVELS = ['debutant', 'intermediaire', 'avance'];
  const EQUIP_KEYS = ['pdc', 'halteres', 'barre', 'ez', 'kettlebell', 'machine', 'poulie', 'elastique', 'smith', 'ballon', 'trx'];
  const NO_PCT = new Set(['pdc', 'elastique', 'trx']);   // pas de 1RM chiffrable : effort ressenti seulement

  /* ---------- 2. Emplacements : un mouvement ou un groupe, avec sa liste de priorité d'identifiants ----------
     g : groupe visé (id de GROUPS), relu par l'agent muscles. ex : identifiants dans l'ordre de préférence (le premier dont le matériel
     est coché gagne ; c'est le repli par matériel). deb : liste essayée d'abord pour un débutant (machines, charges guidées).
     alt : groupe de remplacement si rien ne convient au matériel coché (note groupe-remplace) ; sinon l'emplacement est omis (groupe-omis).
     Les identifiants sont ceux de data/data-v3.json et des exercices maison ; `wl27` (chaise contre un mur, durée) n'est utilisé que s'il est fourni. */
  const SLOTS = {
    SQ: { g: 'quadriceps', mv: 'squat',
      ex: ['e0043', 'Smith_Machine_Squat', 'e1463', 'e0743', 'e0534', 'e0413', 'Split_Squat_with_Dumbbells', 'e1001', 'Bodyweight_Squat', 'e2368'],
      deb: ['e1463', 'e0534', 'e0413', 'Smith_Machine_Squat', 'Bodyweight_Squat'] },
    HIN: { g: 'fessiers-ischios', mv: 'charnière de hanche',
      ex: ['e0085', 'e1459', 'Barbell_Hip_Thrust', 'e0549', 'e1023', 'e1408', 'Single_Leg_Glute_Bridge', 'e3523', 'e0196', 'e0586', 'e0599'],
      deb: ['e1459', 'e1408', 'e0196', 'e0586', 'e3523'] },
    QA: { g: 'quadriceps', mv: 'fente, extension de jambe',
      ex: ['e0585', 'Split_Squat_with_Dumbbells', 'e0114', 'e0078', 'e1001', 'e1460', 'e2368', 'wl27'] },
    HA: { g: 'fessiers-ischios', mv: 'ischios, fessiers',
      ex: ['e0586', 'e0599', 'Barbell_Hip_Thrust', 'e0432', 'e0336', 'e0549', 'e1408', 'Single_Leg_Glute_Bridge', 'e3523', 'e3561'] },
    CA: { g: 'mollets', mv: 'extension de cheville',
      ex: ['e0605', 'e0594', 'e0417', 'e0409', 'Calf_Raises_-_With_Bands', 'e1490'] },
    PH: { g: 'pectoraux', mv: 'poussée horizontale',
      ex: ['e0025', 'e0289', 'e0748', 'e0576', 'Machine_Bench_Press', 'Cable_Chest_Press', 'e1254', 'e0662', 'e0493'],
      deb: ['e0576', 'e0289', 'Cable_Chest_Press', 'e0662', 'e1254'] },
    PA: { g: 'pectoraux', mv: 'poussée inclinée, écarté',
      ex: ['e0047', 'e0314', 'e0757', 'e1299', 'e0179', 'Butterfly', 'e0279'] },
    PV: { g: 'epaules', mv: 'poussée verticale',
      ex: ['e0091', 'e0405', 'Smith_Machine_Overhead_Shoulder_Press', 'e2318', 'e0520', 'e0997'],
      deb: ['e2318', 'e0405', 'e0997'],
      alt: { g: 'pectoraux', ex: ['e0279'] } },
    LR: { g: 'epaules', mv: 'élévation latérale', ex: ['e0334', 'e0178', 'Lateral_Raise_-_With_Bands'] },
    RD: { g: 'epaules', mv: 'deltoïde postérieur', ex: ['e0380', 'e0154', 'Face_Pull', 'e0602', 'e0993', 'Band_Pull_Apart'] },
    PLV: { g: 'dos', mv: 'tirage vertical',
      ex: ['e0652', 'e0150', 'e0017', 'Wide-Grip_Lat_Pulldown', 'e0983', 'e1013'],
      deb: ['e0150', 'e0017', 'e0983', 'e2298'] },
    PLH: { g: 'dos', mv: 'tirage horizontal',
      ex: ['e0027', 'e0292', 'e0861', 'e0571', 'e1359', 'e0522', 'e0988', 'e0499', 'e3166'],
      deb: ['e0571', 'e0861', 'e0292', 'e0988'] },
    LB: { g: 'dos', mv: 'extension lombaire', ex: ['e0489', 'e1314', 'e0573'] },
    BI: { g: 'biceps', mv: 'flexion du coude',
      ex: ['e0391', 'e0294', 'e0031', 'e0447', 'e0868', 'e0592', 'e0968', 'e0140'] },
    TR: { g: 'triceps', mv: 'extension du coude',
      ex: ['e0200', 'e1749', 'e0351', 'e0333', 'e0607', 'e0998', 'e1399', 'e0283'] },
    AB: { g: 'abdos', mv: 'flexion du tronc',
      ex: ['Cable_Crunch', 'e0271', 'e0972', 'e0274', 'e0872', 'e0276'] },
  };

  /* ---------- 3. Séances types : emplacements dans l'ordre (étoile = assistance) ---------- */
  const SESSIONS = {
    'full-a': ['SQ', 'PH', 'PLH', 'HA*', 'PV*', 'AB*', 'BI*', 'TR*', 'CA*', 'LR*'],
    'full-b': ['HIN', 'PV', 'PLV', 'QA*', 'PA*', 'AB*', 'TR*', 'BI*', 'RD*', 'CA*'],
    'full-c': ['SQ', 'PV', 'PLV', 'PA*', 'HA*', 'AB*', 'BI*', 'TR*', 'LR*', 'RD*'],
    'haut-a': ['PH', 'PLH', 'PV*', 'PLV*', 'TR*', 'BI*', 'RD*', 'LR*'],
    'haut-b': ['PV', 'PLV', 'PA*', 'PLH*', 'BI*', 'TR*', 'LR*', 'RD*'],
    'bas-a': ['SQ', 'HIN', 'QA*', 'HA*', 'CA*', 'AB*', 'LB*'],
    'bas-b': ['HIN', 'SQ', 'HA*', 'QA*', 'CA*', 'LB*', 'AB*'],
    poussee: ['PH', 'PV', 'PA*', 'LR*', 'TR*', 'AB*'],
    tirage: ['PLH', 'PLV', 'RD*', 'BI*', 'LB*', 'AB*'],
    jambes: ['SQ', 'HIN', 'QA*', 'HA*', 'CA*', 'AB*'],
  };
  /* Répartition selon les jours : code, séances (code, modèle), jours de la semaine suggérés (0 = lundi). */
  const SPLITS = {
    2: { split: 'full', list: [['full-a', 'full-a'], ['full-b', 'full-b']], days: [0, 3] },
    3: { split: 'full', list: [['full-a', 'full-a'], ['full-b', 'full-b'], ['full-c', 'full-c']], days: [0, 2, 4] },
    4: { split: 'hautbas', list: [['haut-a', 'haut-a'], ['bas-a', 'bas-a'], ['haut-b', 'haut-b'], ['bas-b', 'bas-b']], days: [0, 1, 3, 4] },
    5: { split: 'mixte', list: [['haut-a', 'haut-a'], ['bas-a', 'bas-a'], ['poussee-a', 'poussee'], ['tirage-a', 'tirage'], ['jambes-a', 'jambes']], days: [0, 1, 3, 4, 5] },
    6: { split: 'ppl', list: [['poussee-a', 'poussee'], ['tirage-a', 'tirage'], ['jambes-a', 'jambes'], ['poussee-b', 'poussee'], ['tirage-b', 'tirage'], ['jambes-b', 'jambes']], days: [0, 1, 2, 3, 4, 5] },
  };
  const TOP = { biceps: 'bras', triceps: 'bras', 'avant-bras': 'bras', 'fessiers-ischios': 'jambes', abducteurs: 'jambes', quadriceps: 'jambes', mollets: 'jambes' };
  const topOf = (g) => TOP[g] || g;

  /* ---------- 4. Générateur ---------- */
  const pick = (a, step) => (a.length > 2 ? a[2] : Math.floor((a[0] + a[1]) / 2 / step) * step);
  const rows = (cell, compact) => ({
    s: compact ? cell.s[0] : pick(cell.s, 1), r: pick(cell.r, 1), rest: compact ? cell.rest[0] : pick(cell.rest, 15),
    pct: pick(cell.pct, 5), rpe: pick(cell.rpe, 0.5),
  });

  /* Contexte commun (réponses validées, catalogue utilisable, règles) : generate, alternatives et session le partagent. */
  function setup(answers, exercises) {
    const a = answers || {};
    if (!GOALS.includes(a.goal) || !LEVELS.includes(a.level) || !SPLITS[a.days]) throw new TypeError('programme : réponses invalides');
    const minutes = MINUTES.includes(a.minutes) ? a.minutes : null;
    // Matériel : rien de coché ou rien de connu = poids du corps seul ; « machine » couvre aussi la Smith machine (maquette 08).
    const eq = new Set((Array.isArray(a.equip) ? a.equip : []).filter((k) => EQUIP_KEYS.includes(k)));
    if (eq.has('machine')) eq.add('smith');
    if (!eq.size) eq.add('pdc');
    const byId = new Map();
    for (const e of Array.isArray(exercises) ? exercises : []) if (e && typeof e.id === 'string' && !byId.has(e.id)) byId.set(e.id, e);
    const usable = (list) => list.filter((id) => byId.has(id) && eq.has(byId.get(id).eq));
    const budget = (minutes || DEFAULT_MIN) * 60 - WARM;
    const rule = RULES[a.goal][a.level];
    const holdRange = HOLD[a.goal];
    const holdDur = LEVELS.indexOf(a.level) === 0 ? holdRange[0] : LEVELS.indexOf(a.level) === 1 ? Math.floor((holdRange[0] + holdRange[1]) / 2 / 5) * 5 : holdRange[1];
    const seen = {};          // emplacement -> nombre de séances du programme qui l'ont déjà utilisé : l'exercice change à chaque retour

    function item(id, role, compact, slot) {
      const e = byId.get(id); const c = rows(rule[role], compact); const hold = !!e.hold;
      const sets = [];
      for (let i = 0; i < c.s; i++) sets.push(hold ? { w: '', r: '', dur: holdDur } : { w: '', r: c.r });
      const sec = c.s * (hold ? holdDur + 15 : SET_S) + (c.s - 1) * c.rest + SETUP[role];
      return { it: { ex: id, sets, rest: c.rest, rpe: c.rpe, pct: hold || NO_PCT.has(e.eq) ? null : c.pct, slot: slot + (role === 'assist' ? '*' : '') }, sec };
    }
    // 0.10.0 : exercices favoris (fav: true) essayés en premier, l'ordre de la liste est gardé sinon.
    const favFirst = (l) => l.filter((id) => byId.get(id).fav).concat(l.filter((id) => !byId.get(id).fav));
    const cands = (sl) => favFirst(usable(a.level === 'debutant' && sl.deb ? sl.deb.concat(sl.ex) : sl.ex));
    /* Remplit une séance : emplacements dans l'ordre, tant que la durée le permet (compact : séries et repos au minimum,
       exactement MIN_EX exercices, même si la durée est dépassée). ban : exercices à ne pas reprendre (séance B, séance remplacée). */
    function fill(slots, compact, ban) {
      const out = { items: [], keys: [], ev: [], cut: false, total: 0 };
      const used = new Set(); let total = 0;
      for (const raw of slots) {
        if (compact && out.items.length >= MIN_EX) break;
        const role = raw.endsWith('*') ? 'assist' : 'main'; const key = raw.replace('*', ''); const sl = SLOTS[key];
        let cs = cands(sl);
        if (!cs.length && sl.alt) { cs = usable(sl.alt.ex); if (cs.length) out.ev.push(['groupe-remplace', sl.g]); }
        if (!cs.length) { out.ev.push(['groupe-omis', sl.g]); continue; }
        const avail = cs.filter((id) => !used.has(id) && !(ban && ban.has(id)));
        if (!avail.length) continue;
        // Débutant : exercices principaux toujours les mêmes (apprentissage) ; sinon on prend le suivant de la liste à chaque retour.
        const id = avail[(a.level === 'debutant' && role === 'main' ? 0 : seen[key] || 0) % avail.length];
        const x = item(id, role, compact, key);
        if (!compact && total + x.sec > budget) { out.cut = true; break; }
        total += x.sec; used.add(id); out.items.push(x.it); out.keys.push(key);
      }
      out.total = total;
      return out;
    }
    function make(code, model, days, ban) {
      let r = fill(SESSIONS[model], false, ban);
      if (r.items.length < MIN_EX && r.cut) r = fill(SESSIONS[model], true, ban);
      r.keys.forEach((k) => { seen[k] = (seen[k] || 0) + 1; });
      const est = WARM + r.total;
      // Groupe principal = celui du premier exercice (le mouvement principal) ; secondaires = les autres, dans l'ordre d'apparition.
      const t = [...new Set(r.items.map((it) => topOf(byId.get(it.ex).leaf)))];
      return { r, est, s: { code, model, main: t[0], sec: t.slice(1), freq: { days, every: 1 }, minutes: Math.round(est / 60), items: r.items } };
    }
    return { a, minutes, byId, usable, cands, item, make };
  }

  function generate(answers, exercises) {
    const X = setup(answers, exercises);
    const sp = SPLITS[X.a.days];
    const shorts = [];        // notes duree-courte : séances plus courtes que la durée demandée
    const events = [];        // [groupe-remplace | groupe-omis, groupe] dans l'ordre des séances
    const sessions = sp.list.map(([code, model], i) => {
      const { r, est, s } = X.make(code, model, [sp.days[i]]);
      events.push(...r.ev);
      if (X.minutes && r.items.length && est < X.minutes * 60 * SHORT_RATIO) shorts.push({ code: 'duree-courte', session: code, minutes: Math.round(est / 60) });
      return s;
    }).filter((s) => s.items.length);
    // Un groupe n'est signalé que s'il n'a aucun exercice dans le programme ; remplacé prime sur omis.
    const covered = new Set(); sessions.forEach((s) => s.items.forEach((it) => covered.add(X.byId.get(it.ex).leaf)));
    const replaced = new Set(events.filter((e) => e[0] === 'groupe-remplace').map((e) => e[1]));
    const notes = []; const noted = new Set();
    for (const [code, group] of events) {
      const k = code + '/' + group;
      if (noted.has(k) || covered.has(group) || (code === 'groupe-omis' && replaced.has(group))) continue;
      noted.add(k); notes.push({ code, group });
    }
    return { split: sp.split, sessions, notes: notes.concat(shorts) };
  }

  /* 1.2 (0.9.0) : remplaçants d'un exercice du programme. Même emplacement (même mouvement, donc même muscle), matériel coché,
     le même matériel que l'exercice actuel d'abord. exclude : exercices déjà dans la séance. Rend des items prêts (séries, repos, effort). */
  function alternatives(answers, exercises, it, exclude) {
    const X = setup(answers, exercises);
    const slot = String((it && it.slot) || ''); const key = slot.replace('*', ''); const sl = SLOTS[key];
    if (!sl) return [];
    const role = slot.endsWith('*') ? 'assist' : 'main';
    const ban = new Set(exclude || []); ban.add(it.ex);
    const cur = X.byId.get(it.ex);
    const list = X.cands(sl).concat(sl.alt ? X.usable(sl.alt.ex) : []).filter((id, i, l) => !ban.has(id) && l.indexOf(id) === i);
    const rank = (id) => (cur && X.byId.get(id).eq === cur.eq ? 0 : 1);
    return list.map((id, i) => [rank(id), i, id]).sort((p, q) => p[0] - q[0] || p[1] - q[1]).map((x) => X.item(x[2], role, false, key).it);
  }
  /* 1.2 (0.9.0) : une séance du même modèle sans les exercices de ban (séance B, ou séance remplacée). null si le matériel ne le permet pas. */
  function session(answers, exercises, model, code, days, ban) {
    if (!SESSIONS[model]) return null;
    const X = setup(answers, exercises);
    const { s } = X.make(code, model, (days || []).slice(), new Set(ban || []));
    return s.items.length ? s : null;
  }

  const api = { generate, alternatives, session };
  if (typeof window !== 'undefined') window.WLProg = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = Object.assign({ RULES, SLOTS, SESSIONS, SPLITS, HOLD, MIN_EX }, api);   // RULES, SLOTS… : pour test-programme.js seulement
})();
