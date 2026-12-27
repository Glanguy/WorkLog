'use strict';
(() => {
  /* =====================================================================
     WorkLog V5 : suivi d'exercices et de charges, 100 % local sur le téléphone.
     V5 : détail du jour sous le calendrier, séances validées (brouillon), dossiers,
     vignettes animées, glisser au doigt, bandeau qui réapparaît, transitions de page.
     V4 : séances en dossiers, séance du jour (ordre, duplication), notes,
     calcul du poids, modification/suppression des séries, cardio, fichier d'activité.
     Exercices : liste fusionnée intégrée à l'app (data-v3.json), noms en anglais.
       - ExerciseDB (données MIT, images et animations © Gym visual, 180 px) en priorité ;
       - free-exercise-db (domaine public, photos) pour les exercices absents d'ExerciseDB.
     Schéma des muscles : bodymap.json (react-native-body-highlighter, licence MIT).
     ===================================================================== */
  const BACKUP_KEY = 'worklog.backup.v1';
  const ARCHIVE_KEY = 'worklog.archive.v1';
  const DAMAGED_KEY = 'worklog.abime.v1';   // sauvegarde illisible mise de côté, si IndexedDB ne marche pas
  const REPRISE_KEY = 'worklog.reprise.v1';   // séries à reprendre : le prochain import complète les données au lieu de les remplacer
  const DATA_V = 2;
  const APP_VERSION = '0.22.0';
  const SYNC_KEY = 'worklog.sync.v1';   // connexion au NAS : jeton et suivi, gardés sur ce téléphone uniquement
  const LANG_KEY = 'worklog.lang';
  const NS = 'http://www.w3.org/2000/svg';
  let SHA_E = 'main';   // version figée du dépôt des médias ExerciseDB
  let SHA_F = 'main';   // version figée du dépôt free-exercise-db
  let BODY = null;      // schéma du corps (face et dos)
  const W3 = window.WL3D || null;   // exercices maison en 3D (mannequin.js, exercices-3d.js)

  /* ---------- utilitaires ---------- */
  const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
  const fold = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const skey = (s) => fold(s).replace(/[^a-z0-9]+/g, ' ').trim();
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  /* Langue : français (par défaut) ou anglais. T() traduit un texte de l'interface (js/i18n.js). */
  let LANG = 'fr';
  try { if (localStorage.getItem(LANG_KEY) === 'en') LANG = 'en'; } catch (e) { /* ignoré */ }
  const EN = window.WL_EN || {};
  const T = (fr, ...args) => {
    let out = LANG === 'en' && Object.prototype.hasOwnProperty.call(EN, fr) ? EN[fr] : fr;
    if (args.length) out = out.replace(/\{(\d)\}/g, (m, i) => (args[i] == null ? '' : String(args[i])));
    return out;
  };
  const LOC = () => (LANG === 'en' ? 'en-GB' : 'fr-FR');
  let nf; let fDateTime; let fDayLong; let fDayShort; let fTime; let fMonth; let fDate;
  function setLocale() {
    nf = new Intl.NumberFormat(LOC(), { maximumFractionDigits: 2 });
    fDateTime = new Intl.DateTimeFormat(LOC(), { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    fDayLong = new Intl.DateTimeFormat(LOC(), { weekday: 'long', day: 'numeric', month: 'long' });
    fDayShort = new Intl.DateTimeFormat(LOC(), { day: 'numeric', month: 'short' });
    fTime = new Intl.DateTimeFormat(LOC(), { hour: '2-digit', minute: '2-digit' });
    fMonth = new Intl.DateTimeFormat(LOC(), { month: 'long', year: 'numeric' });
    fDate = new Intl.DateTimeFormat(LOC(), { day: 'numeric', month: 'long', year: 'numeric' });
    document.documentElement.lang = LANG;
  }
  setLocale();
  const fmtNum = (n) => nf.format(n);
  const pad2 = (n) => String(n).padStart(2, '0');
  const dayKey = (ts) => { const d = new Date(ts); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); };
  const keyDate = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
  const toLocalInput = (ts) => { const d = new Date(ts); return dayKey(ts) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  // Pluriel : en français à partir de 2, en anglais dès que ce n'est pas 1.
  const plural = (n, one, many) => n + ' ' + ((LANG === 'en' ? n !== 1 : n > 1) ? T(many) : T(one));
  function dayLabel(date) {
    const s = cap(fDayLong.format(date));
    return date.getFullYear() !== new Date().getFullYear() ? s + ' ' + date.getFullYear() : s;
  }
  function ago(key) {
    const now = new Date();
    const n = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - keyDate(key)) / 86400000);
    if (n <= 0) return T('aujourd’hui');
    if (n === 1) return T('hier');
    if (n < 14) return T('il y a {0} jours', n);
    if (n < 63) return T('il y a {0} semaines', Math.round(n / 7));
    return T('il y a {0} mois', Math.round(n / 30.44));
  }

  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'style') { for (const [p, val] of Object.entries(v)) { if (p.startsWith('--')) el.style.setProperty(p, val); else el.style[p] = val; } }
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) {
      if (kid == null || kid === false) continue;
      el.append(kid.nodeType ? kid : document.createTextNode(kid));
    }
    return el;
  }
  /* 0.8.3 : un bouton qui enregistre ne réagit qu'une fois : il reste désactivé jusqu'à la fin de l'enregistrement
     (un double appui enregistrait deux séries).
     0.8.4 : et rien n'est enregistré dans les 600 ms qui suivent un enregistrement : le 2e appui d'un double appui
     arrive après la fin de l'écriture, parfois sur un bouton redessiné (accueil, page de la séance). */
  let lastSave = 0;
  const onceClick = (fn) => async (ev) => {
    const b = ev.currentTarget;
    if (!b || b.disabled || Date.now() - lastSave < 600) return;
    b.disabled = true;
    try { await fn(ev); } finally { lastSave = Math.max(lastSave, Date.now()); b.disabled = false; }
  };
  /* 0.8.7 (P12) : rien n'est enregistré pendant le passage d'un exercice lié au suivant (+ les 600 ms habituels). */
  const holdSaves = (ms) => { lastSave = Math.max(lastSave, Date.now() + ms); };
  function sv(tag, attrs, ...kids) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    for (const kid of kids.flat()) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }

  const ICONS = {
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h10"/>',
    star: '<path d="M12 3.6l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.8 1-5.9L3.5 9.8l5.9-.8z"/>',
    trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10 11v5M14 11v5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    down: '<path d="M6 10l6 6 6-6"/>',
    left: '<path d="M15 6l-6 6 6 6"/>',
    right: '<path d="M9 6l6 6-6 6"/>',
    export: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>',
    import: '<path d="M12 4v11M8 11l4 4 4-4M5 13v6h14v-6"/>',
    tag: '<path d="M4 5v6.2l8.4 8.4 6.2-6.2L10.2 5zM8 9h.01"/>',
    zoom: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 5.5H7A1.5 1.5 0 0 0 5.5 7v8.5"/>',
    grip: '<path d="M6 9h12M6 15h12"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z"/>',
    skip: '<path d="M5 5l9 7-9 7z"/><path d="M18 5v14"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    dots: '<circle cx="5.5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18.5" cy="12" r="1.7"/>',
    folderplus: '<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5V17A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17zM12 11v5M9.5 13.5h5"/>',
    folder: '<path d="M3.5 7.5A1.5 1.5 0 0 1 5 6h4l2 2h8a1.5 1.5 0 0 1 1.5 1.5V17A1.5 1.5 0 0 1 19 18.5H5A1.5 1.5 0 0 1 3.5 17z"/>',
    // 0.8.0 : barre du bas, accueil, fiche exercice
    home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
    book: '<path d="M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h10"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2"/><circle cx="4.5" cy="12" r="1.2"/><circle cx="4.5" cy="18" r="1.2"/>',
    cal: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6"/>',
    flame: '<path d="M12 3c1 3.5 5 5.5 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4 2.5-5 .3 1.8 1.2 2.6 2 3C12.8 9 12 6 12 3z"/>',
    minus: '<path d="M5 12h14"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.1"/>',
    redo: '<path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4"/>',
    body: '<circle cx="12" cy="5" r="2.2"/><path d="M6 9h12M12 9v6M12 15l-3.5 6M12 15l3.5 6"/>',
    stack: '<path d="M4 8l8-4 8 4-8 4z"/><path d="M4 12l8 4 8-4M4 16l8 4 8-4"/>',
    steps: '<path d="M4 17h4v-4h4V9h4V5h4"/>',
    history: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4l3 2"/>',
    swap: '<path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
    // 0.8.8 : crayon « Modifier », onglets Exercices et Progrès
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
    dumbbell: '<path d="M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12"/>',
    trend: '<path d="M4 17l5-5 4 4 7-8"/><path d="M15 8h5v5"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    // 0.10.0 : avis sur un exercice (dessin de 48, planche validée)
    'avis-bof': '<path d="M13 12C13 5 35 5 35 12V31C35 39 30 44 24 44C18 44 13 39 13 31Z"/><path d="M16 17.5 22 16.5M26.5 19.5 32 16"/><path d="M16.5 23H22.5"/><circle cx="19.5" cy="24.6" r="1.1" fill="currentColor"/><circle cx="30.5" cy="23.4" r="1.2" fill="currentColor"/><path d="M27.5 21.5C29 20.6 31.5 20.6 33 21.6"/><path d="M27 29.5C27.5 30.5 27 31.5 26 32"/><path d="M20 36C22.5 34.5 26 34.5 29 35.5"/>',
    'avis-mal': '<path d="M13 12C13 5 35 5 35 12V31C35 39 30 44 24 44C18 44 13 39 13 31Z"/><path d="M21 9.5H27"/><path d="M15.5 16.5 21 13.5M27 13.5 32.5 16.5"/><circle cx="19" cy="21.5" r="3.2"/><circle cx="29" cy="21.5" r="3.2"/><circle cx="19" cy="21.5" r=".9" fill="currentColor"/><circle cx="29" cy="21.5" r=".9" fill="currentColor"/><path d="M19.5 37C19.5 31.5 28.5 31.5 28.5 37C26.5 39.3 21.5 39.3 19.5 37Z"/>',
  };
  // Trusted Types (CSP de index.html) : une seule politique, qui n'accepte que les icônes ci-dessus, celles des séances (SESS_IC) et 'sw.js'.
  // Sans window.trustedTypes (Safari iOS selon version), les valeurs restent de simples textes.
  const TT = window.trustedTypes ? window.trustedTypes.createPolicy('worklog', {
    createHTML: (s) => { if (Object.values(ICONS).includes(s) || Object.values(SESS_IC).some((v) => v[1] === s)) return s; throw new TypeError('worklog : HTML refusé'); },
    createScriptURL: (u) => { if (u === 'sw.js') return u; throw new TypeError('worklog : adresse de script refusée'); },
  }) : null;
  /* 0.9.0 : icône de séance, dessin au trait dans la couleur du groupe (maquette icones-seances.html v5, validée).
     [taille du dessin, tracés]. Étirements et mixte (sans groupe) ont leur couleur à eux. */
  const SESS_IC = {
    bras: [48, '<path d="M44 38C36 40 22 40 15 37C10 35 8 31 9 27L11 15C11.5 12 13 10 15.5 9.5L20 9C22.5 9 23.5 11 22.5 13C21.5 14.5 19.5 14.5 18.5 15.5C18 19 18 22 18.5 25"/><path d="M18.5 25C23 21.5 31 21 37 24C40 25.5 42.5 27.5 44 30"/><path d="M27 28.5C29 30 32 30 34 28.5"/><path d="M15.5 12.5L20.5 12"/>'],
    cou: [48, '<path d="M11 3C13 12 18 17 24 17C30 17 35 12 37 3"/><path d="M20 11C22 13 26 13 28 11"/><path d="M16 15C16 22 16 27 14 31C12 34 8 36 3 37"/><path d="M32 15C32 22 32 27 34 31C36 34 40 36 45 37"/><path d="M22 27C23 28.5 25 28.5 26 27"/><path d="M11 42C15 40 19 40 22 42M26 42C29 40 33 40 37 42"/>'],
    epaules: [48, '<path d="M33 2V18M46 2V46"/><path d="M33 18C28 20 22 22 17 24C8 26 3 34 3 46"/><path d="M14 46L16.5 41L19 46"/><path d="M37.5 6L41 17"/><path d="M30 23C33 24 35.5 26 37.5 28.5"/>'],
    pectoraux: [48, '<path d="M20 2V7C17 9 12 10 8 11C4 12 2.5 16 3 21C3.3 24 4.5 26 6 27"/><path d="M28 2V7C31 9 36 10 40 11C44 12 45.5 16 45 21C44.7 24 43.5 26 42 27"/><path d="M9 13C9 18 9.5 22 11 25M39 13C39 18 38.5 22 37 25"/><path d="M10 26C11 33 12 40 13 46M38 26C37 33 36 40 35 46"/><path d="M13 11.5C17 12.5 21 12.5 23 11.5M35 11.5C31 12.5 27 12.5 25 11.5"/><path d="M11 25C15 27.5 20 27.5 23.5 26M37 25C33 27.5 28 27.5 24.5 26"/><path d="M24 13V42"/><path d="M19.5 33H28.5M19.5 38.5H28.5"/>'],
    abdos: [48, '<path d="M6 6C11 9.5 18 10 23.5 8M42 6C37 9.5 30 10 24.5 8"/><path d="M7 4C8 14 9 24 11 32C12.5 38 14 42 15 46M41 4C40 14 39 24 37 32C35.5 38 34 42 33 46"/><path d="M9.5 14L13 16M10 19L13.5 21M38.5 14L35 16M38 19L34.5 21"/><path d="M15 11C14.5 20 15 28 17 36M33 11C33.5 20 33 28 31 36"/><path d="M24 9V40"/><path d="M15 17.5H33M15.3 24.5H32.7M16 31H32"/><path d="M17 36C19.5 39 21.5 42 23 46M31 36C28.5 39 26.5 42 25 46"/>'],
    dos: [48, '<path d="M20.5 2V6.5C17 8.5 12 9.5 8 10.5C4 11.5 2.5 15.5 3 20C3.3 23 4.5 25 6 26C9 31 12 34 15 38C16 41 16.5 44 16 46"/><path d="M27.5 2V6.5C31 8.5 36 9.5 40 10.5C44 11.5 45.5 15.5 45 20C44.7 23 43.5 25 42 26C39 31 36 34 33 38C32 41 31.5 44 32 46"/><path d="M24 5V45"/><path d="M18 9C20 14 22 19 24 22M30 9C28 14 26 19 24 22"/><path d="M8.5 12C9.5 16 10 19 9.5 22M39.5 12C38.5 16 38 19 38.5 22"/><path d="M11 20C14 21.5 17 22 19.5 21M37 20C34 21.5 31 22 28.5 21"/><path d="M12 27C16 30 19 33 21 36M36 27C32 30 29 33 27 36"/>'],
    jambes: [48, '<path d="M13 2C17 4.5 21 6.5 24 9C27 6.5 31 4.5 35 2"/><path d="M13 2C11 8 11 14 12.5 20C13.5 23 13.2 25.5 13.5 27C12.5 31 13 35 14.5 39L15 43C14.5 44.5 13.5 45.5 12 46.5H17.5L18 43"/><path d="M24 9C22 13 21 17 20.5 21C20.3 24 20 25.5 19.5 27C20 31 19.8 35 18.5 39L18 43"/><path d="M35 2C37 8 37 14 35.5 20C34.5 23 34.8 25.5 34.5 27C35.5 31 35 35 33.5 39L33 43C33.5 44.5 34.5 45.5 36 46.5H30.5L30 43"/><path d="M24 9C26 13 27 17 27.5 21C27.7 24 28 25.5 28.5 27C28 31 28.2 35 29.5 39L30 43"/><path d="M14 27.5C15.5 28.5 17.5 28.5 19 27.5M34 27.5C32.5 28.5 30.5 28.5 29 27.5"/><path d="M14 21C15 24.5 17.5 25 19 22.5M34 21C33 24.5 30.5 25 29 22.5"/>'],
    cardio: [24, '<path d="M12 20.5S3.5 16 3.5 10A4.5 4.5 0 0 1 12 7.8 4.5 4.5 0 0 1 20.5 10c0 6-8.5 10.5-8.5 10.5z"/><path d="M7 12h2.2l1.5-2.8 2.3 5.6 1.5-2.8H17"/>'],
    etirements: [48, '<path d="M12 44 24 28 37 44"/><path d="M24 28 32 21"/><circle cx="36.5" cy="18.5" r="3"/><path d="M29 8 35.5 39"/>'],   // 0.10.0 : posture du triangle
    mixte: [24, '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>'],
  };
  const SESS_IC_COLOR = { etirements: '#7FD6FF', mixte: '#ACA0FF' };
  function icon48(name, cls) {
    const el = sv('svg', { viewBox: '0 0 48 48', class: cls, 'stroke-width': '1.6', 'aria-hidden': 'true' });
    el.innerHTML = TT ? TT.createHTML(ICONS[name]) : ICONS[name];
    return el;
  }
  function icon(name, cls) {
    const el = sv('svg', { viewBox: '0 0 24 24', class: 'ic ' + (cls || ''), 'aria-hidden': 'true' });
    const s = ICONS[name];
    if (s) el.innerHTML = TT ? TT.createHTML(s) : s;
    return el;
  }

  /* ---------- muscles et catégories (de la tête aux pieds) ---------- */
  const MUSCLES = {
    'neck': T('Cou'), 'shoulders': T('Épaules'), 'chest': T('Pectoraux'), 'traps': T('Trapèzes'), 'lats': T('Grands dorsaux'),
    'middle back': T('Milieu du dos'), 'lower back': T('Bas du dos'), 'biceps': T('Biceps'), 'triceps': T('Triceps'), 'forearms': T('Avant-bras'),
    'abdominals': T('Abdominaux'), 'glutes': T('Fessiers'), 'hamstrings': T('Ischio-jambiers'), 'abductors': T('Abducteurs'), 'adductors': T('Adducteurs'),
    'quadriceps': T('Quadriceps'), 'calves': T('Mollets'),
    'obliques': T('Obliques'), 'hip flexors': T('Fléchisseurs de hanche'), 'tibialis': T('Tibial antérieur'), 'serratus': T('Dentelé antérieur'), 'cardio': T('Système cardiovasculaire'),
    'psoas': T('Psoas'), 'piriformis': T('Piriforme'), 'tfl': T('Tenseur du fascia lata (TFL)'), 'rhomboids': T('Rhomboïdes'), 'rear delts': T('Deltoïde postérieur'), 'rotator cuff': T('Coiffe des rotateurs'),
  };
  /* Zones du schéma colorées pour chaque muscle. */
  const SLUGS = {
    'neck': ['neck'], 'shoulders': ['deltoids'], 'chest': ['chest'], 'traps': ['trapezius'], 'lats': ['upper-back'], 'middle back': ['upper-back'],
    'lower back': ['lower-back'], 'biceps': ['biceps'], 'triceps': ['triceps'], 'forearms': ['forearm'], 'abdominals': ['abs', 'obliques'], 'obliques': ['obliques'],
    'serratus': ['obliques'], 'glutes': ['gluteal'], 'hamstrings': ['hamstring'], 'abductors': ['gluteal'], 'adductors': ['adductors'], 'quadriceps': ['quadriceps'],
    'hip flexors': [], 'calves': ['calves'], 'tibialis': ['tibialis'], 'cardio': [],
    'psoas': [], 'piriformis': ['gluteal'], 'tfl': ['gluteal'], 'rhomboids': ['upper-back'], 'rear delts': ['deltoids'], 'rotator cuff': ['deltoids'],
  };
  /* 0.12.0 : muscles précis des exercices 3D. Clé du mannequin (mus) -> [nom anglais, nom affiché, muscle du catalogue qui donne la catégorie et la couleur].
     Une clé de portion colore seulement cette partie du muscle sur le mannequin (js/mannequin.js, MZ). */
  const PREC = {
    delt: ['deltoid', T('Deltoïde'), 'shoulders'], deltA: ['front delts', T('Deltoïde antérieur'), 'shoulders'], deltM: ['side delts', T('Deltoïde moyen'), 'shoulders'], deltP: ['rear delts', T('Deltoïde postérieur'), 'shoulders'],
    cuff: ['rotator cuff', T('Coiffe des rotateurs'), 'shoulders'], supra: ['supraspinatus', T('Supra-épineux'), 'shoulders'], infra: ['infraspinatus', T('Infra-épineux et petit rond'), 'shoulders'],
    pec: ['pectoralis major', T('Grand pectoral'), 'chest'], pecClav: ['upper chest', T('Grand pectoral, faisceau claviculaire'), 'chest'], pecStern: ['mid chest', T('Grand pectoral, faisceau sterno-costal'), 'chest'], pecAbd: ['lower chest', T('Grand pectoral, faisceau abdominal'), 'chest'],
    serr: ['serratus', T('Dentelé antérieur'), 'serratus'],
    trap: ['traps', T('Trapèzes'), 'traps'], trapSup: ['upper traps', T('Trapèze supérieur'), 'traps'], trapMoy: ['middle traps', T('Trapèze moyen'), 'traps'], trapInf: ['lower traps', T('Trapèze inférieur'), 'traps'],
    rhomb: ['rhomboids', T('Rhomboïdes'), 'middle back'], lat: ['lats', T('Grand dorsal'), 'lats'], grandRond: ['teres major', T('Grand rond'), 'lats'], low: ['lower back', T('Érecteurs du rachis (bas du dos)'), 'lower back'],
    neck: ['neck', T('Cou'), 'neck'],
    biceps: ['biceps', T('Biceps'), 'biceps'], bicLong: ['biceps long head', T('Biceps, chef long'), 'biceps'], bicCourt: ['biceps short head', T('Biceps, chef court'), 'biceps'], brach: ['brachialis', T('Brachial'), 'biceps'],
    triceps: ['triceps', T('Triceps'), 'triceps'], triLong: ['triceps long head', T('Triceps, chef long'), 'triceps'], triLat: ['triceps lateral head', T('Triceps, chef latéral'), 'triceps'], triMed: ['triceps medial head', T('Triceps, chef médial'), 'triceps'],
    forearm: ['forearms', T('Avant-bras'), 'forearms'], brachio: ['brachioradialis', T('Brachio-radial'), 'forearms'], flex: ['forearm flexors', T('Fléchisseurs du poignet et des doigts'), 'forearms'], ext: ['forearm extensors', T('Extenseurs du poignet et des doigts'), 'forearms'],
    abs: ['abdominals', T('Grand droit de l’abdomen'), 'abdominals'], obl: ['obliques', T('Obliques'), 'obliques'], psoas: ['psoas', T('Psoas'), 'hip flexors'],
    glute: ['gluteus maximus', T('Grand fessier'), 'glutes'], moyFess: ['gluteus medius', T('Moyen fessier'), 'abductors'], abd: ['abductors', T('Abducteurs'), 'abductors'], pir: ['piriformis', T('Piriforme'), 'glutes'], tfl: ['tfl', T('Tenseur du fascia lata (TFL)'), 'abductors'],
    add: ['adductors', T('Adducteurs'), 'adductors'], grandAdd: ['adductor magnus', T('Grand adducteur'), 'adductors'], longAdd: ['adductor longus', T('Long adducteur'), 'adductors'], gracile: ['gracilis', T('Gracile'), 'adductors'], pectine: ['pectineus', T('Pectiné'), 'adductors'],
    quad: ['quadriceps', T('Quadriceps'), 'quadriceps'], droitFem: ['rectus femoris', T('Droit fémoral'), 'quadriceps'], vasteLat: ['vastus lateralis', T('Vaste latéral'), 'quadriceps'], vasteMed: ['vastus medialis', T('Vaste médial'), 'quadriceps'],
    ham: ['hamstrings', T('Ischio-jambiers'), 'hamstrings'], bicFem: ['biceps femoris', T('Biceps fémoral'), 'hamstrings'], semi: ['semitendinosus', T('Semi-tendineux et semi-membraneux'), 'hamstrings'],
    calf: ['calves', T('Mollets'), 'calves'], gastroMed: ['medial gastrocnemius', T('Gastrocnémien médial'), 'calves'], gastroLat: ['lateral gastrocnemius', T('Gastrocnémien latéral'), 'calves'], soleus: ['soleus', T('Soléaire'), 'calves'], fibul: ['fibularis', T('Fibulaires'), 'calves'],
    tib: ['tibialis', T('Tibial antérieur'), 'tibialis'],
  };
  // Muscle entier -> ses portions. 0.15.0 : la fiche ne montre que des portions ; un muscle entier cité par la source (« le quadriceps ») = toutes ses portions au même niveau.
  const PORT = { delt: ['deltA', 'deltM', 'deltP'], cuff: ['supra', 'infra'], pec: ['pecClav', 'pecStern', 'pecAbd'], trap: ['trapSup', 'trapMoy', 'trapInf'],
    biceps: ['bicLong', 'bicCourt'], triceps: ['triLong', 'triLat', 'triMed'], forearm: ['brachio', 'flex', 'ext'], abd: ['moyFess', 'tfl'],
    add: ['grandAdd', 'longAdd', 'gracile', 'pectine'], quad: ['droitFem', 'vasteLat', 'vasteMed'], ham: ['bicFem', 'semi'], calf: ['gastroMed', 'gastroLat', 'soleus'] };
  const PREC_PARENT = {};   // nom anglais précis -> muscle du catalogue
  for (const [en, fr, par] of Object.values(PREC)) { if (!MUSCLES[en]) MUSCLES[en] = fr; PREC_PARENT[en] = par; }
  /* Muscles précis d'un exercice 3D, depuis ses couleurs sur le mannequin : { p: principaux, s: secondaires } (noms anglais), ou null. */
  // 0.16.0 : exercices 3D dont les portions de ce muscle ne sont départagées par aucune étude (mention sur la fiche).
  const ND3 = {};
  function precOf(id) { const pr = precFrom(W3 && W3.mus ? W3.mus(id) : null); if (pr && ND3[id]) pr.nd = ND3[id]; return pr; }
  function precFrom(mus) {
    if (!mus) return null;
    const p = [], s = [];
    for (const [k, lvl] of Object.entries(mus)) { const b = /^(.*?)(L|R)?$/.exec(k)[1]; for (const x of PORT[b] || [b]) { const d = PREC[x]; if (!d) continue; const l = lvl === 1 ? p : s; if (!l.includes(d[0])) l.push(d[0]); } }
    return p.length || s.length ? { p, s: s.filter((m) => !p.includes(m)) } : null;
  }
  /* 0.12.1 : muscles précis du catalogue par familles de mouvements, en attendant la 3D de chaque exercice.
     [motif du nom anglais, modèle (exercice 3D déjà sourcé) ou clés mus sourcées (Delavier, page du PDF), muscles principaux du catalogue acceptés].
     Première famille qui correspond ; étirements exclus ; aucune famille : muscle entier (pas d'attribution en cas de doute). */
  const FAM = [
  [/rear (delt|lateral|fly)|reverse fly|rear raise|face pull/, 'e0380', ['shoulders', 'middle back']],
  [/external rotation/, 'infra:1 deltP:2', ['shoulders']],                                   // Dp49
  [/upright row/, 'deltM:1 deltA:2 deltP:2 trapSup:1', ['shoulders', 'traps']],                 // Dp55
  [/front raise/, 'e0162', ['shoulders']],
  [/^(?!.*front).*(lateral raise|side raise)/, 'e0178', ['shoulders']],
  [/(dumbbell|kettlebell).*(shoulder|overhead|military|arnold) press|(shoulder|overhead|military|arnold) press.*(dumbbell|kettlebell)/, 'e0405', ['shoulders']],
  [/(shoulder|overhead|military|arnold|push) press/, 'e0091', ['shoulders']],
  [/shrug/, 'trapSup:1', ['traps']],                                                       // Dp115
  [/incline.*(fly|flye)/, 'e0179', ['chest']],
  [/incline.*press|incline.*bench/, 'e0047', ['chest']],
  [/decline.*(press|bench)/, 'e1300', ['chest']],
  [/(lever|machine|cable).*chest press|chest press/, 'e0576', ['chest']],
  [/bench press|floor press/, 'e0025', ['chest']],
  [/push-?up/, 'e3216', ['chest']],
  [/(fly|flye|crossover|cross over|pec deck)/, 'e0188', ['chest']],
  [/pull-?up|chin-?up/, 'e0652', ['lats']],
  [/straight arm pulldown|pullover|pull-over/, 'e0238', ['lats']],
  [/pulldown|pull-down/, 'e0150', ['lats']],
  [/inverted row/, 'e0499', ['lats', 'middle back']],
  [/(dumbbell|kettlebell).*row/, 'e0292', ['lats', 'middle back']],
  [/(barbell|t-bar|landmine).*row/, 'e0064', ['lats', 'middle back']],
  [/(cable|lever|machine|band).*row|seated row/, 'e0861', ['lats', 'middle back']],
  [/hyperextension|back extension/, 'e0489', ['lower back']],
  [/^(?!.*good morning).*(romanian|stiff.?leg)/, 'e0085', ['hamstrings', 'glutes']],
  [/hip thrust|glute bridge|hip lift|lying lifting/, 'e0058', ['glutes', 'hamstrings']],
  [/seated.*leg curl|leg curl.*seated/, 'bicFem:1 semi:1 gastroMed:2 gastroLat:2', ['hamstrings']],   // Maeo 2021 PMC7969179 (IRM, assis : les deux)
  [/leg curl/, 'e0586', ['hamstrings']],
  [/leg extension/, 'e0585', ['quadriceps']],
  [/hack squat|leg press/, 'e0743', ['quadriceps', 'glutes']],
  [/lunge|split squat|one leg squat|single leg squat|pistol/, 'e0068', ['quadriceps', 'glutes']],
  [/^(?!.*\brow).*squat/, 'e0043', ['quadriceps', 'glutes']],
  [/seated calf|calf.*seated/, 'soleus:1', ['calves']],                                    // Dp151
  [/donkey calf/, 'gastroMed:1 gastroLat:1 soleus:2', ['calves']],                         // Dp150
  [/calf raise|calves raise|calf press|heel raise/, 'gastroMed:1 gastroLat:1 soleus:2', ['calves']],   // Dp148
  [/hip adduction|adductor|adduction/, 'e0598', ['adductors']],
  [/seated hip abduction/, 'moyFess:1 pir:2 tfl:2', ['abductors']],                                                      // Kendall p430 (piriforme : abduction hanche fléchie), p425 (TFL abducteur)
  [/hip abduction|abductor|abduction/, 'moyFess:1', ['abductors', 'glutes']],               // Dp163, Dp165
  [/(reverse?|palms? down).*wrist curl|wrist extension/, 'ext:1', ['forearms']],                            // Dp15
  [/wrist curl/, 'e0247', ['forearms']],
  [/incline.*hammer/, 'e0320', ['biceps']],
  [/hammer curl/, 'e0313', ['biceps', 'forearms']],
  [/incline.*curl/, 'e0315', ['biceps']],
  [/preacher|scott curl/, 'bicCourt:1 brach:1 bicLong:2', ['biceps']],   // Schoenfeld 2e p187, PubMed 39809454 (IRM distal)
  [/concentration curl/, 'e0297', ['biceps']],
  [/^(?!.*(reverse|leg|wrist|zottman)).*curl/, 'e0447', ['biceps']],
  [/pushdown|push-down|pressdown/, 'e0200', ['triceps']],
  [/lying.*(triceps|tricep) extension|skull ?crusher|lying.*extension/, 'triLong:1 triLat:2 triMed:2', ['triceps']],   // Dp24 ; S2 p187 (Wakahara : chef long surtout)
  [/(overhead|french|seated).*(triceps|tricep)? ?(extension|press)/, 'e1749', ['triceps']],
  [/close.?grip.*(press|bench)/, 'e1731', ['triceps']],
  [/dip/, 'e0814', ['triceps']],
  // 0.15.0 : familles du reste du catalogue. D = Delavier (page PDF), N = NSCA 5e éd. ch. 15 « Major muscles involved » (page PDF), Ne = Neumann (action articulaire).
  // « proche » = exercice le plus proche dans les livres (même mouvement, même plan). Muscle entier = toutes ses portions (PORT).
  [/pull-?over/, 'pecStern:1 triLong:1 grandRond:1 lat:1 serr:2 rhomb:2', ['chest', 'lats']],                               // D82, D83
  [/straight arm|incline pushdown|standing pulldown/, 'e0238', ['lats', 'biceps']],
  [/muscle.?up/, 'lat:1 grandRond:1 triMed:1 triLat:1 triLong:2 pecAbd:2 deltA:2 biceps:2 brach:2', ['lats']],                            // proche D85 + D73
  [/pull.?up|chin|rope climb/, 'e0652', ['lats', 'middle back', 'biceps']],
  [/high pulley row|shotgun row/, 'e0861', ['lats']],
  [/slam|overhead throw|scoop throw/, 'lat:1 abs:1 grandRond:2 triLong:2 obl:2', ['lats', 'abdominals', 'shoulders']],  // proche D95 + D171
  [/(chest|wide).*dip|korean dip|straight bar dip|dip.*(chest|cage)/, 'pecAbd:1 pecStern:1 triMed:1 triLat:1 triLong:2 deltA:2', ['chest', 'triceps']],   // D73 + D71
  [/push.?up plus|scapula push|shoulder raise/, 'serr:1', ['triceps', 'serratus']],                                    // Ne protraction (dentelé), D22
  [/(close|diamond|narrow|triceps position).*push.?up|push.?up.*(close|narrow|lower arms)/, 'triMed:1 triLat:1 triLong:2 pecStern:2 pecClav:2 deltA:2', ['triceps', 'chest', 'forearms']],   // D75, D68 ; S2 p185 (prise serrée : faisceau claviculaire) ; B177
  [/push.? ?up|pike.?to.?cobra/, 'e3216', ['chest', 'triceps', 'glutes', 'shoulders', 'obliques']],
  [/svend|chest squeeze|isometric wipers/, 'pecClav:1 pecStern:2 deltA:2', ['chest']],                                    // proche D72 ; S2 p185 (prise serrée : claviculaire)
  [/cross.?over|iron cross|breeding|around the world|hyght/, 'e0188', ['chest', 'shoulders']],
  [/neck press/, 'pecClav:1 deltA:2 triceps:2', ['chest']],                                                              // proche D61
  [/close.?grip|jm (bench )?press|^jm press|tate press|board press|pin press|lying elbow press/, 'e1731', ['triceps']],
  [/kickback|kickbacks/, 'triLat:1 triMed:1 triLong:2', ['triceps']],                                                   // Schoenfeld 2e p187 (bras le long du corps, comme la poulie haute)
  [/extension|triceps press|tricep press|skull/, 'triMed:1 triLat:1 triLong:2', ['triceps']],                                           // D24, N1060 ; B177-178 (médial toujours, long le moins puissant)
  [/incline.*(reverse.?grip|hammer)|reverse.?grip.*incline/, 'e0047', ['triceps', 'chest']],
  [/(bench|floor|hammer|neutral|palms in|chest|one arm|twisting|reverse.?grip|kettlebell).*press|press.*(ball|floor)|chest (pass|push|throw)|heavy bag|bench press|reverse band bench/, 'e0289', ['triceps', 'chest']],
  [/handstand|bradford|rocky|behind neck/, 'deltM:1 deltP:1 deltA:2 trap:2 triceps:2 serr:2 rhomb:2 cuff:2', ['triceps', 'shoulders']],   // D32
  [/ski ?erg/, 'wl25', ['triceps']],
  // Haltérophilie et kettlebell balistique : N1063-1084 (fessiers, ischios, quadriceps, mollets, deltoïdes, trapèzes).
  [/jerk|thruster|log lift|circus bell/, 'glute:1 ham:1 vasteLat:1 vasteMed:1 droitFem:2 calf:1 deltA:1 deltM:2 triMed:2 triLat:2 trapSup:1', ['quadriceps', 'hamstrings', 'shoulders', 'glutes', 'biceps']],   // N1063-1084 ; S2 p186 (au-dessus de la tête : antérieur)
  [/clean|snatch|high pull|clean pull|rack delivery|power partials/, 'glute:1 ham:1 vasteLat:1 vasteMed:1 droitFem:2 calf:1 deltM:1 deltA:2 deltP:2 trapSup:1', ['quadriceps', 'hamstrings', 'shoulders', 'glutes', 'biceps']],
  // Soulevés de terre : N1039 (fessiers, ischios, quadriceps) + D103 (sacro-lombaires, trapèzes fortement).
  [/sumo/, 'glute:1 vasteLat:1 vasteMed:1 droitFem:2 grandAdd:1 gracile:1 longAdd:2 ham:1 low:2 trapSup:2', ['quadriceps', 'hamstrings', 'glutes']],                       // D102, D128
  [/good morning/, 'ham:1 glute:1 low:1', ['hamstrings', 'glutes']],                                                    // D143
  [/straight.?leg deadlift|stiff.?leg|single.?leg deadlift|one.?legged deadlift|single leg deadlift/, 'glute:1 ham:1 low:1', ['hamstrings', 'glutes', 'lower back']],   // N1041, D101
  [/deadlift|rack pull|atlas stone|keg load|sandbag load|conan|tire flip/, 'glute:1 ham:1 vasteLat:1 vasteMed:1 droitFem:2 low:1 grandAdd:2 gracile:2 trapSup:2 trapMoy:2 flex:2', ['quadriceps', 'lower back', 'glutes', 'hamstrings']],
  [/step.?up/, 'vasteLat:1 vasteMed:1 droitFem:2 glute:1 ham:1 grandAdd:2', ['quadriceps', 'glutes']],                                                       // N1034
  [/glute.?ham|nordic|hamstring slide|platform slide|hamstring curl|femoral|leg slide|prone (manual )?hamstring|assisted prone hamstring/, 'semi:1 bicFem:2 glute:2 gastroMed:2 gastroLat:2', ['hamstrings', 'glutes']],   // D139, D161
  [/swing/, 'glute:1 ham:1 low:2 vasteLat:2 vasteMed:2', ['hamstrings', 'glutes']],                                                    // proche D158 + D143
  [/pull.?through|hip extension|kickback|reverse hyper|hyperextension|swimmer|leg lift|back extension|lower back curl|prone leg raise|arm ups/, 'glute:1 ham:2 low:2', ['glutes', 'lower back']],   // D158, D160, D111
  [/bridge|butt lift|hip raise|pelvic tilt into/, 'e0058', ['glutes']],
  [/hip internal rotation/, 'tfl:1 moyFess:1', ['glutes']],                                                              // Ne hanche (Table 12.3), D163
  [/monster walk/, 'moyFess:1 tfl:2 glute:2', ['abductors']],                                                           // D163, D165
  [/leg.*press/, 'vasteLat:1 vasteMed:1 droitFem:2 glute:2 grandAdd:2'],                                                 // presse hors catégorie quadriceps (« Sled 45° leg wide press ») : S2 p188-189
  // Sauts, bonds, sprints, traîneau : triple extension, proche N1063 (membre inférieur).
  [/jump|hop|bound|skip|sprint|leap|butt kick|push.?off|quick feet|shuffle|carioca|drill|stance|start technique|claw|kick out|power stairs|skating|sled|prowler|drag|stride/, 'glute:1 vasteLat:1 vasteMed:1 droitFem:2 ham:1 calf:1', ['quadriceps', 'hamstrings', 'adductors', 'calves']],
  [/bicycl|recumbent bike|stairmaster|step mill|trail running|running/, 'vasteLat:1 vasteMed:1 droitFem:2 glute:1 ham:2 calf:2', ['quadriceps']],   // proche N1008 (presse)
  [/hip flexion|hanging (straight )?leg raise/, 'psoas:1 droitFem:1 tfl:2 abs:2', ['quadriceps', 'hip flexors']],       // D179
  [/march sit/, 'wl27', ['quadriceps']],
  [/45.*leg.*press/, 'vasteLat:1 vasteMed:1 droitFem:2 glute:2 grandAdd:2', ['quadriceps']],                                                            // D135 (pieds écartés)
  [/farmer|yoke|carry/, 'flex:1 trapSup:1 abs:2 obl:2 glute:2', ['quadriceps', 'forearms', 'shoulders']],              // proche D115 + N1138
  // Abdominaux et obliques.
  [/side bend|side bent|side crunch|side jackknife|side bridge|side plank|side hip|side.?to.?side/, 'obl:1 abs:2 low:2', ['abdominals', 'obliques', 'triceps']],   // D184, D185
  [/twist|russian|wood ?chop|windmill|judo flip|landmine 180|pallof|standing lift|spell caster|figure 8|oblique|cross body|bicycle|elbow.?to.?knee|heel touch|alternating v-up|kayak|sledge|rotation|leg kick|bent press/, 'obl:1 abs:2', ['abdominals', 'obliques']],   // D183, D186
  [/leg raise|knee raise|hip raise|leg.?hip raise|pull.?in|tuck|reverse crunch|jack ?knife|v-up|v-sit|l-sit|pike|bottoms.?up|leg pull|flutter|scissor|arm slingers|knee\/hip|groin crunch|captains chair|hip flexors?/, 'psoas:1 abs:1 obl:2 tfl:2 droitFem:2', ['abdominals', 'obliques']],   // D179, D181
  [/plank|roll.?out|roller|fallout|wheel|body saw|dead bug|spider crawl|inchworm|mountain climber|shoulder tap|butt.?ups|bear crawl/, 'abs:1 obl:1 low:1', ['abdominals', 'obliques', 'lats', 'chest']],   // N1138
  [/sit.?up|sit up|otis|janda|cocoon/, 'abs:1 psoas:2 obl:2', ['abdominals']],                                           // D172
  [/crunch|curl.?up|toe touch|gorilla|pelvic tilt/, 'abs:1 obl:2', ['abdominals', 'obliques']],                          // D171, D173
  // Épaules.
  [/y.?raise|scaption|t.?raise/, 'trapInf:1 deltM:1 deltA:2 trapMoy:2 serr:2 supra:2', ['shoulders', 'middle back']],    // D50 (trapèze inférieur en fin de mouvement), Ne épaule (rotateurs vers le haut) ; à confirmer (Kendall)
  [/external.*rotation/, 'infra:1 deltP:2', ['shoulders', 'middle back']],                                                // D49
  [/cuban|w-press/, 'infra:1 deltP:1 trapMoy:2 deltM:2 triceps:2', ['shoulders']],                                       // proche D49 + D55
  [/pull apart|back fly|reverse.*fly|deltoid rear|bent over.*lateral|lateral bent.?over|crucifix/, 'e0380', ['shoulders', 'chest']],
  [/row to neck/, 'deltM:1 deltA:2 deltP:2 trapSup:1 biceps:2', ['shoulders']],                                              // D55
  [/lateral|side lying one hand raise|deltoid raise/, 'e0178', ['shoulders']],
  [/raise/, 'e0162', ['shoulders']],
  [/(dumbbell|kettlebell).*press|press.*(dumbbell|kettlebell)/, 'e0405', ['shoulders']],
  [/press|jammer/, 'e0091', ['shoulders']],
  // Dos.
  [/middle back shrug/, 'trapMoy:1 rhomb:1 trapInf:2', ['middle back']],                                                // D116
  [/scapula dip|scapular pull/, 'trapInf:1 pecAbd:2 lat:2', ['traps']],                                                  // Ne épaule (abaissement de la scapula) ; à confirmer (Kendall)
  [/incline bench pull|lying row/, 'e0292', ['middle back']],
  [/bodyweight.*row|suspended row|towel row|mid row/, 'e0499', ['middle back']],
  [/squat row/, 'glute:1 vasteLat:1 vasteMed:1 lat:2 trapMoy:2 rhomb:2 biceps:2', ['glutes']],                                         // N1012 + D97
  [/row/, 'e0064', ['middle back', 'traps', 'glutes']],
  // Bras.
  [/zottman/, 'bicLong:1 bicCourt:2 brach:1 brachio:1 ext:2', ['biceps']],                                                           // D11 + D17
  [/reverse|plate curl/, 'brachio:1 brach:1 ext:1 biceps:2', ['biceps']],                                                // D17
  [/wrist curl/, 'e0247', ['biceps']],
  [/curl/, 'e0447', ['biceps']],
  [/finger curl|gripper|squeeze|plate pinch/, 'flex:1', ['forearms']],                                                     // D16
  [/pronation/, 'flex:1 brachio:2', ['forearms']],                                                                         // Ne coude (rond pronateur, groupe fléchisseur)
  [/supination|rotate/, 'bicLong:1 bicCourt:2 brachio:2', ['forearms']],                                                               // Ne coude ; B173 (supination résistée : chef long)
  [/wrist roll|wrist rotation/, 'flex:1 ext:1', ['forearms']],                                                             // D15, D16
  // Jambes et cou.
  [/calf|calves|toe raise/, 'gastroMed:1 gastroLat:1 soleus:2', ['calves']],                                              // D148
  [/reverse calf/, 'tib:1', ['tibialis']],                                                                                 // D147, Ne cheville
  [/neck/, 'neck:1 trapSup:2', ['neck']],                                                                                  // D119, D120
  // 0.16.0 : exercices restés sans famille, quand le mouvement est clair.
  [/^chain press/, 'e0025', ['chest']],                                                                                     // développé couché avec chaînes (S2 p185)
  [/alternate shoulder/, 'e0405', ['shoulders']],                                                                           // développé épaules aux haltères
  [/overhead triceps/, 'e1749', ['triceps']],                                                                               // S2 p187 (bras au-dessus de la tête : chef long)
  [/^body-up/, 'triMed:1 triLat:1 triLong:2 abs:2', ['triceps']],                                                         // B177-178 (extension du coude contre résistance)
  // Gymnastique (Low, Overcoming Gravity) et cas restants.
  [/maltese/, 'deltA:1 pecStern:1 lat:2 serr:2 biceps:2 abs:2'],                                                           // Low p520 et tableau poussée, pectoraux et grands dorsaux (croix)
  [/planche/, 'deltA:1 serr:1 pecClav:2 pecStern:2 triceps:2 biceps:2 abs:2'],                                             // Low p457 et tableau poussée, dentelé (protraction), biceps mains en arrière
  [/front lever/, 'lat:1 abs:1 deltP:2 trapInf:2 biceps:2'],                                                               // Low p402 et tableau tirage, gainage ; scapula abaissée
  [/back lever|skin the cat/, 'lat:1 bicLong:1 bicCourt:1 pecStern:2 deltA:2 low:2'],                                                  // Low p390, p392 et tableau tirage, tendon du biceps sollicité
  [/^flag/, 'lat:1 obl:1 deltA:2 deltM:2 triceps:2 abs:2'],                                                                // Low p543 (bras haut tire, bras bas pousse, tronc)
  [/stalder press/, 'deltA:1 triMed:1 triLat:1 triLong:2 trap:2 abs:2'],                                                                      // Low tableau ATR (deltoïdes antérieurs, trapèzes, triceps, gainage)
  [/internal rotation/, 'grandRond:1 lat:2 pec:2'],                                                                         // Kendall p322-323 (rotateurs médiaux : subscapulaire, grand rond, grand dorsal, grand pectoral)
  [/pelvic tilt/, 'abs:1 glute:2'],                                                                                          // Kendall p215, p228 (bascule postérieure)
  [/flutter kick/, 'psoas:1 droitFem:1 abs:2'],                                                                             // Kendall p422 (fléchisseurs de hanche), p210 (abdominaux pendant la descente des jambes)
  [/sphinx|upward facing dog/, 'low:1 glute:2'],                                                                            // Kendall p180-181 (extenseurs du dos), Ne rachis
  [/air bike/, 'obl:1 abs:2'],                                                                                              // D183 (crunch bicyclette)
  [/rowing, stationary/, 'vasteLat:1 vasteMed:1 droitFem:2 glute:1 lat:1 ham:2 biceps:2 low:2 deltP:2'],                                             // proche squat N et rowing D, Ne
  [/battling rope/, 'deltA:1 deltM:2 forearm:2 abs:2'],                                                                     // proche élévation frontale (e0162)
  [/hook\. boxing|left hook/, 'deltA:1 obl:1 pecClav:2 triceps:2'],                                                        // proche développé incliné D61 et rotation du tronc D183
  ];
  /* 0.15.0 : étirements. Le muscle visé est celui qui s'allonge (niveau 1 = le plus allongé). SMR (rouleau) : le muscle nommé. */
  const FAM_ST = [
  [/quadriceps-smr|quads stretch|quad stretch|squad stretch|quadriceps|rectus femoris|half locust|leg extended/, 'quad:1 tfl:2 psoas:2'],   // D138
  [/hip flexor|kneeling hip|stretch lunge|rear leg raises|looking at ceiling/, 'psoas:1 droitFem:1 tfl:2'],                // D138, Ne hanche (extension)
  [/hamstring|90\/90|toe touch|straddle|runners|leg grab|world greatest|front leg raises|leg up/, 'ham:1 grandAdd:2 calf:2 glute:2'],   // D144
  [/soleus|achilles/, 'soleus:1 gastroMed:2 gastroLat:2'],                                                               // D153, Ne cheville (genou fléchi)
  [/tibialis|ankle circles/, 'tib:1'],                                                                                     // Ne cheville (flexion plantaire)
  [/calf|calves/, 'gastroMed:1 gastroLat:1 soleus:1'],                                                                    // D153
  [/adductor|groin|side leg raises|butterfly/, 'add:1'],                                                                 // D127
  [/piriformis|ankle on the knee|knee across/, 'pir:1 glute:2'],                                                         // D168
  [/iliotibial|it band|lying crossover/, 'tfl:1 glute:2'],                                                                     // D138 (TFL), Ne hanche
  [/glute|knee to chest|hug knees|hip stretch|rocking frog|iron cross|single leg bridge/, 'glute:1 pir:2'],                       // D168
  [/neck|chin to chest/, 'neck:1 trapSup:2'],                                                                             // D120
  [/pec|chest|elbows back|shoulder flexor/, 'pec:1 deltA:2 biceps:2'],                                                   // D62
  [/front deltoid/, 'deltA:1 pecClav:2'],                                                                                 // D62
  [/rear deltoid/, 'deltP:1 infra:1 supra:2'],                                                                           // D58
  [/biceps/, 'biceps:1 deltA:2 pecClav:2'],                                                                               // D62
  [/brachialis/, 'brach:1'],
  [/tricep/, 'triceps:1 grandRond:1 lat:1'],                                                                              // D30
  [/side lat|lateral stretch|side lying floor/, 'lat:1 obl:1 grandRond:2'],                                               // D180
  [/lat|one handed hang|back pec/, 'lat:1 grandRond:1 triLong:2'],                                                        // D88
  [/forearm|wrist/, 'flex:1 ext:1'],                                                                                      // D18
  [/rhomboid|middle back|upper back|spinal/, 'rhomb:1 trapMoy:1 deltP:2'],                                                // Ne épaule (protraction allonge les rétracteurs)
  [/lower back|cat stretch|child|pyramid|spine|hug a ball|dancer|chair lower back|roller back|superman|crossover reverse lunge/, 'low:1 glute:2'],   // D113, D111
  [/overhead stretch|stomach vacuum/, 'abs:1 obl:2'],                                                                     // D180
  [/torso rotation/, 'obl:1 low:2'],                                                                                      // D183
  [/scissor/, 'psoas:1 abs:1'],                                                                                           // D179
  ];
  function famOf(ex) {
    if (!ex) return null;
    const n = String(ex.name).toLowerCase(); const f = (ex.st ? FAM_ST : FAM).find((x) => x[0].test(n) && (!x[2] || x[2].includes(ex.p))); if (!f) return catOf(ex);
    if (!f[1].includes(':')) return precOf(f[1]);
    // 0.16.0 : « k:1? » = muscle entier, portions non départagées par les études.
    const nd = []; const pr = precFrom(Object.fromEntries(f[1].split(' ').map((x) => { const [k, l] = x.split(':'); if (l.endsWith('?')) nd.push(k); return [k, parseInt(l, 10)]; })));
    if (pr && nd.length) pr.nd = nd; return pr;
  }
  // 0.15.0 : exercice sans famille (exercice perso, cas en attente de source) : muscle du catalogue en principal, secondaires du catalogue, en portions.
  const CAT_KEY = { shoulders: 'delt', chest: 'pec', 'middle back': 'rhomb', glutes: 'glute', 'hip flexors': 'psoas', abductors: 'abd', traps: 'trap', forearms: 'forearm' };
  function catOf(ex) {
    const key = (m) => CAT_KEY[m] || Object.keys(PREC).find((k) => PREC[k][0] === m);
    const mus = {}; for (const m of ex.s || []) { const k = key(m); if (k) mus[k] = 2; }
    const k = key(ex.p); if (k) mus[k] = 1;
    const pr = precFrom(mus); if (pr && PORT[k]) pr.wait = true;   // 0.16.0 : portions en attente de source (mention sur la fiche)
    return pr;
  }
  const SKIN = new Set(['head', 'hair', 'hands', 'feet', 'ankles', 'knees']);
  const frMuscle = (s) => MUSCLES[s] || cap(String(s));

  const TREE = [
    { id: 'cou', label: T('Cou'), color: '#9FB2D4', m: ['neck'] },
    { id: 'epaules', label: T('Épaules'), color: '#5FA8FF', m: ['shoulders'] },
    { id: 'pectoraux', label: T('Pectoraux'), color: '#FF6FAE', m: ['chest'] },
    { id: 'dos', label: T('Dos'), color: '#3EE0B5', m: ['traps', 'lats', 'middle back', 'lower back'] },
    { id: 'bras', label: T('Bras'), color: '#FFA54A', subs: [
      { id: 'biceps', label: T('Biceps'), m: ['biceps'] },
      { id: 'triceps', label: T('Triceps'), m: ['triceps'] },
      { id: 'avant-bras', label: T('Avant-bras'), m: ['forearms'] },
    ] },
    { id: 'abdos', label: T('Abdominaux et taille'), color: '#E8C547', m: ['abdominals'] },
    { id: 'jambes', label: T('Jambes'), color: '#B784FF', subs: [
      { id: 'fessiers-ischios', label: T('Fessiers et ischio-jambiers'), m: ['glutes', 'hamstrings'] },
      { id: 'abducteurs', label: T('Abducteurs et adducteurs'), m: ['abductors', 'adductors'] },
      { id: 'quadriceps', label: T('Quadriceps'), m: ['quadriceps'] },
      { id: 'mollets', label: T('Mollets'), m: ['calves'] },
    ] },
    { id: 'cardio', label: T('Cardio'), color: '#FF6B6B' },
  ];
  const GROUPS = new Map();      // id -> { id, label, full, top, color }
  const LEAF_OF = new Map();     // muscle anglais -> id de la (sous-)catégorie
  for (const t of TREE) {
    GROUPS.set(t.id, { id: t.id, label: t.label, full: t.label, top: t.id, color: t.color });
    (t.m || []).forEach((m) => LEAF_OF.set(m, t.id));
    for (const s of t.subs || []) {
      GROUPS.set(s.id, { id: s.id, label: s.label, full: t.label + ' – ' + s.label, top: t.id, color: t.color, sub: true });
      s.m.forEach((m) => LEAF_OF.set(m, s.id));
    }
  }
  // 0.12.0 : couleur de catégorie pour les muscles du catalogue sans tuile, puis pour les muscles précis (celle de leur parent).
  for (const [m, par] of [['serratus', 'abdominals'], ['obliques', 'abdominals'], ['tibialis', 'calves'], ['hip flexors', 'quadriceps']]) if (!LEAF_OF.has(m)) LEAF_OF.set(m, LEAF_OF.get(par));
  for (const en of Object.keys(PREC_PARENT)) if (!LEAF_OF.has(en) && LEAF_OF.has(PREC_PARENT[en])) LEAF_OF.set(en, LEAF_OF.get(PREC_PARENT[en]));
  const GROUP_LIST = [...GROUPS.values()];
  const topOf = (id) => (GROUPS.get(id) || {}).top;

  /* ---------- état ---------- */
  const S = {
    exercises: [],
    byId: new Map(),
    byLeaf: new Map(),
    loadError: false,
    entries: [],
    favs: new Set(),
    sessions: {},        // 'AAAA-MM-JJ' -> { name, main, sec: [] }
    days: {},            // 'AAAA-MM-JJ' -> { order: [id], plan: { id: [{ w, r }] }, note }
    notes: {},           // id d'exercice -> note libre
    avis: {},            // 0.10.0 : id d'exercice -> 'bof' (pas apprécié) ou 'mal' (douloureux)
    prog: null,          // 0.10.0 : programme gardé : { goal, level, days, equip, minutes, start, weeks, cycle, plans: [id] }
    plans: [],           // séances : { id, name, folder, main, sec, items: [{ ex, sets: [{ w, r }] }], created, last }
    folders: [],         // noms des dossiers de séances
    schedules: [],       // programmations répétées : { id, plan, start, every (semaines), days [0 = lundi … 6], until, made: [dates déjà ajoutées] }
    settings: { bw: '', pct: 70, steps: {}, diag: false, nas: { url: '', email: '' } },   // réglages : poids du corps (kg), crans des roues, adresse du NAS
    savedAt: 0,          // date de la dernière modification des données
    guard: null,         // saisie non validée sur la page en cours : { dirty(), save() }
    draft: null,         // saisie à remettre après « Annuler » : { id, rows }
    planDraft: null,     // séance en cours de création/modification : { p, isNew, base }
    navAnim: null,       // animation de la prochaine page : 'back' (flèche) ou 'close' (croix)
    tabTo: null,         // 0.9.0 : onglet à ouvrir une fois revenu à la page de base (tabGo)
    cal: null,
    alias: {},
    stack: [],
    cleanups: [],
    getUI: null,
  };

  const dn = (ex) => (LANG === 'fr' ? ex.fr || ex.name : ex.en || ex.name);
  function getEx(id, fallbackName) {
    return S.byId.get(id) || { id, name: fallbackName || id, missing: true, p: null, s: [], leaf: null };
  }

  /* ---------- images ----------
     ExerciseDB (src 0) : une vignette fixe et une animation gif, en 180 px.
     free-exercise-db (src 1) : deux photos nettes (départ et arrivée du mouvement).
     Adresse principale : le dépôt GitHub de chaque base. Secours : la même image via jsDelivr. */
  const RAW = 'https://raw.githubusercontent.com/';
  const CDN = 'https://cdn.jsdelivr.net/gh/';
  function mediaUrl(ex, kind, alt) {
    if (ex.src === 0) {
      const path = kind === 'a' ? '/videos/' + ex.media + '.gif' : '/images/' + ex.media + '.jpg';
      return alt ? CDN + 'hasaneyldrm/exercises-dataset@' + SHA_E + path : RAW + 'hasaneyldrm/exercises-dataset/' + SHA_E + path;
    }
    const path = '/exercises/' + encodeURIComponent(ex.id) + '/' + (kind === 1 ? 1 : 0) + '.jpg';
    return alt ? CDN + 'yuhonas/free-exercise-db@' + SHA_F + path : RAW + 'yuhonas/free-exercise-db/' + SHA_F + path;
  }
  function photo(ex, kind, props) {
    if (ex.missing) return h('span', { class: 'ph ' + ((props && props.class) || '') });
    const img = h('img', Object.assign({ alt: '', decoding: 'async', crossorigin: 'anonymous' }, props));
    let retried = false;
    img.addEventListener('error', () => {
      if (!retried) { retried = true; img.src = mediaUrl(ex, kind, true); } else img.classList.add('broken');
    });
    img.src = mediaUrl(ex, kind);
    return img;
  }
  /* Vignette : l'image n'est chargée que lorsque la vignette arrive à l'écran (gif animé
     d'ExerciseDB, ou les deux photos de free-exercise-db) et elle est retirée de la mémoire dès
     qu'elle en sort : faire défiler beaucoup d'exercices ne remplit plus la mémoire du téléphone.
     opts.zoom : un appui l'agrandit. */
  let thumbIO = null;
  function watchThumb(el) {
    if (!('IntersectionObserver' in window)) { el._play(true); return; }
    // Une vignette ne se charge que si elle reste à l'écran un court instant : un défilement rapide
    // ne lance pas des centaines de chargements d'images pour rien.
    if (!thumbIO) {
      thumbIO = new IntersectionObserver((ents) => ents.forEach((en) => {
        const t = en.target;
        if (!t._play) return;
        clearTimeout(t._wait);
        if (en.isIntersecting) t._wait = setTimeout(() => { if (t.isConnected) t._play(true); }, 140);
        else t._play(false);
      }), { rootMargin: '60px 0px' });
    }
    thumbIO.observe(el);
  }
  /* Exercice maison (src 2) : le mannequin 3D animé. big : grande vue qu'on fait tourner au doigt. */
  /* Exercice de la bibliothèque qui a aussi son mannequin 3D (exercices-3d-muscu.js) : le mannequin remplace le gif ou les photos. */
  const has3d = (ex) => !!ex && !ex.missing && (ex.src === 2 || !!(W3 && W3.lib(ex.id)));
  function view3d(ex, big, cls) {
    const c = W3 && W3.view(ex.id, { thumb: !big, cls });
    return c || h('span', { class: 'ph ' + (cls || '') });
  }
  /* ---------- vignettes dessinées dans un canvas ----------
     Safari garde dans sa mémoire graphique chaque gif animé et chaque grande photo affichés par une
     balise <img>, même une fois retirés de la page. En parcourant des centaines d'exercices, cette
     mémoire déborde et Safari arrête de dessiner la page (écran blanc, rien de cliquable), alors que
     l'app, elle, tourne toujours (c'est ce qu'a montré le diagnostic de la 0.7.1).
     Les vignettes des listes sont donc dessinées par l'app dans un petit canvas : le gif est décodé
     image par image (js/gifreader.js), les photos sont réduites à la taille de la vignette, et tout est
     libéré (canvas vidé, données oubliées) dès que la vignette sort de l'écran. */
  const ANIM = new Set();   // vignettes animées actuellement à l'écran
  let animRaf = 0;
  function animLoop(now) {
    animRaf = 0;
    for (const a of ANIM) if (now >= a.next) a.step(now);
    if (ANIM.size && document.visibilityState !== 'hidden') animRaf = requestAnimationFrame(animLoop);
  }
  const animKick = () => { if (!animRaf && ANIM.size) animRaf = requestAnimationFrame(animLoop); };
  document.addEventListener('visibilitychange', animKick);
  async function fetchBytes(ex, kind) {
    try {
      let r = await fetch(mediaUrl(ex, kind));
      if (!r.ok) r = await fetch(mediaUrl(ex, kind, true));
      if (!r.ok) return null;
      return r;
    } catch (e) { return null; }
  }
  /* Gif ExerciseDB : décodé et dessiné image par image dans un canvas 180 × 180. */
  function gifThumb(ex) {
    const c = h('canvas', { class: 'thumb sq cv', 'aria-hidden': 'true', width: '0', height: '0' });
    let on = false; let gen = 0; let anim = null;
    const stop = () => { if (anim) { ANIM.delete(anim); anim = null; } c.width = 0; c.height = 0; };
    c._play = async (v) => {
      if (v === on) return;
      on = v; const my = ++gen;
      if (!on) { stop(); return; }
      let anim0 = false;   // 0.15.1 : la photo fixe (plus légère) en attendant le gif
      fetchBytes(ex, 'i').then(async (p) => {
        if (!p || my !== gen || anim0) return;
        try { const bmp = await createImageBitmap(await p.blob()); if (my === gen && !anim0) { c.width = 180; c.height = 180; c.getContext('2d').drawImage(bmp, 0, 0, 180, 180); } bmp.close(); } catch (e) { /* sans photo : on attend le gif */ }
      });
      const r = await fetchBytes(ex, 'a');
      const buf = r ? new Uint8Array(await r.arrayBuffer().catch(() => new ArrayBuffer(0))) : null;
      if (my !== gen) return;
      let rd = null;
      try { rd = buf && buf.length && window.GifReader ? new window.GifReader(buf) : null; } catch (e) { rd = null; }
      anim0 = true;
      if (!rd) { if (!c.width) c.classList.add('broken'); return; }
      c.classList.remove('broken');
      c.width = rd.width; c.height = rd.height;
      const ctx = c.getContext('2d');
      const img = ctx.createImageData(rd.width, rd.height);
      const n = rd.numFrames();
      let i = 0;
      const delay = (k) => { try { return Math.max(60, (rd.frameInfo(k).delay || 10) * 10); } catch (e) { return 100; } };
      const draw = () => {
        if (i === 0) img.data.fill(0);
        try { rd.decodeAndBlitFrameRGBA(i, img.data); } catch (e) { /* image abîmée : on garde la précédente */ }
        ctx.putImageData(img, 0, 0);
      };
      draw();
      if (n > 1) {
        anim = { next: performance.now() + delay(0), step(now) { i = (i + 1) % n; draw(); this.next = now + delay(i); } };
        ANIM.add(anim); animKick();
      }
    };
    return c;
  }
  /* Deux photos free-exercise-db (750 × 500) réduites à la taille de la vignette, qui alternent. */
  function photoThumb(ex) {
    const el = h('span', { class: 'thumb tflip' });
    const a = h('canvas', { width: '0', height: '0' });
    const b = h('canvas', { class: 'b', width: '0', height: '0' });
    el.append(a, b);
    let on = false; let gen = 0;
    const paint = async (cv, k, my) => {
      const r = await fetchBytes(ex, k);
      if (!r || my !== gen) return false;
      let bmp = null;
      try { bmp = await createImageBitmap(await r.blob()); } catch (e) { return false; }
      if (my !== gen) { bmp.close(); return false; }
      const W = 216; const H = 144;   // 3 × la taille affichée
      cv.width = W; cv.height = H;
      const sc = Math.max(W / bmp.width, H / bmp.height);
      const w = bmp.width * sc; const hh = bmp.height * sc;
      cv.getContext('2d').drawImage(bmp, (W - w) / 2, (H - hh) / 2, w, hh);
      bmp.close();   // la grande photo décodée est libérée tout de suite
      return true;
    };
    el._play = async (v) => {
      if (v === on) return;
      on = v; const my = ++gen;
      el.classList.toggle('play', false);
      if (!on) { a.width = a.height = b.width = b.height = 0; return; }
      const ok = await paint(a, 0, my);
      if (!ok) { if (my === gen) el.classList.add('broken'); return; }
      if (await paint(b, 1, my)) el.classList.toggle('play', on && my === gen);
    };
    return el;
  }

  function thumb(ex, opts) {
    if (ex.missing) return h('span', { class: 'ph thumb' });
    let el;
    if (has3d(ex)) {
      el = view3d(ex, false, 'thumb sq');
      if (opts && opts.zoom) { el.classList.add('zoomable'); el.setAttribute('title', T('Agrandir')); el.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); lightbox(ex); }); }
      return el;
    }
    if (ex.src === 0) el = gifThumb(ex);
    else el = photoThumb(ex);
    watchThumb(el);
    if (opts && opts.zoom) {
      el.classList.add('zoomable');
      el.setAttribute('title', T('Agrandir'));
      el.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); lightbox(ex); });
    }
    return el;
  }
  /* Deux photos qui alternent (free-exercise-db). */
  function flip(ex, props) {
    const lazy = props && props.lazy ? 'lazy' : null;
    return h('div', { class: 'flip ' + ((props && props.class) || '') },
      photo(ex, 0, { loading: lazy, alt: (props && props.alt) || '' }),
      photo(ex, 1, { loading: lazy, class: 'b' }));
  }
  /* Schéma du corps : muscle principal en violet foncé, secondaires en violet clair. */
  function bodyFig(side, prim, sec) {
    const v = BODY[side];
    const svg = sv('svg', { viewBox: v.vb, class: 'body', 'aria-hidden': 'true' });
    for (const [slug, d] of Object.entries(v.parts)) {
      svg.append(sv('path', { class: prim.has(slug) ? 'p' : sec.has(slug) ? 's' : SKIN.has(slug) ? 'k' : 'm', d }));
    }
    return svg;
  }
  function muscleMaps(ex) {
    if (!BODY || ex.missing) return null;
    const prim = new Set(SLUGS[ex.p] || []);
    const sec = new Set(ex.s.flatMap((m) => SLUGS[m] || []).filter((x) => !prim.has(x)));
    return h('div', { class: 'maps' },
      h('figure', {}, bodyFig('front', prim, sec), h('figcaption', { text: T('Face') })),
      h('figure', {}, bodyFig('back', prim, sec), h('figcaption', { text: T('Dos') })));
  }
  /* Bloc visuel d'un exercice : le schéma en grand, l'animation ExerciseDB en vignette
     (un appui l'agrandit). Pour free-exercise-db : le schéma puis les photos en grand. */
  function visual(ex, opts) {
    const zoom = !(opts && opts.static);
    if (has3d(ex)) {
      return h('div', { class: 'vis vis3d' }, view3d(ex, zoom, 'big'),
        zoom ? h('p', { class: 'turn', text: T('Fais glisser le doigt sur le mannequin pour le tourner dans tous les sens.') }) : null);
    }
    const maps = muscleMaps(ex);
    if (ex.src === 0) {
      const media = photo(ex, 'a', { alt: T('Animation : ') + dn(ex) });
      const box = zoom
        ? h('button', { type: 'button', class: 'anim', 'aria-label': T('Agrandir l’animation'), onclick: () => lightbox(ex) }, media, h('span', { class: 'zoom' }, icon('zoom')))
        : h('div', { class: 'anim' }, media);
      return h('div', { class: 'vis' + (maps ? '' : ' nomap') }, maps, box);
    }
    const ph = zoom
      ? h('button', { type: 'button', class: 'visual', 'aria-label': T('Agrandir les photos'), onclick: () => lightbox(ex) }, flip(ex, { alt: T('Démonstration : ') + dn(ex) }))
      : h('div', { class: 'visual' }, flip(ex, { alt: dn(ex) }));
    return h('div', { class: 'visf' }, maps ? h('div', { class: 'vis solo' }, maps) : null, ph);
  }
  function lightbox(ex) {
    let close = null;
    const media = has3d(ex) ? h('div', { class: 'lb-media sq' }, view3d(ex, true, 'big'))
      : ex.src === 0
      ? h('div', { class: 'lb-media sq' }, photo(ex, 'a', { alt: T('Animation : ') + dn(ex) }))
      : h('div', { class: 'lb-media' }, flip(ex, { alt: T('Démonstration : ') + dn(ex) }));
    const box = h('div', { class: 'dialog lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': dn(ex) },
      media, h('p', { class: 'lb-name', text: dn(ex) }),
      h('button', { type: 'button', class: 'btn ghost wide', text: T('Fermer'), onclick: () => close() }));
    close = openModal(box);
  }

  /* ---------- stockage : IndexedDB + copie de secours localStorage ---------- */
  let dbp;
  function db() {
    if (!dbp) {
      dbp = new Promise((res, rej) => {
        const r = indexedDB.open('worklog', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('exercises', { keyPath: 'id' }); r.result.createObjectStore('kv'); };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return dbp;
  }
  function tx(store, mode, fn) {
    return db().then((d) => new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      let out;
      try { out = fn(t.objectStore(store)); } catch (e) { rej(e); return; }
      t.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    }));
  }
  const kvGet = (k) => tx('kv', 'readonly', (st) => st.get(k));
  const kvSet = (k, v) => tx('kv', 'readwrite', (st) => { st.put(v, k); });

  /* Une série de musculation : { w, r }. Une série de cardio : { c: 1, dur (s), dist (km), incl, lvl, rounds, kcal }. */
  const fin = (v) => typeof v === 'number' && Number.isFinite(v);
  const validEntry = (e) => e && typeof e.id === 'string' && typeof e.exerciseId === 'string' && fin(e.ts)
    && (e.c === 1 ? fin(e.dur) && e.dur > 0 : fin(e.w) && e.w > 0 && fin(e.r) && e.r > 0);
  // 0.10.0 : fc moyenne et max, cadence, dénivelé (m), puissance (W), pas, longueurs, bassin (m), ressenti (1-10)
  const CARDIO_KEYS = ['dist', 'incl', 'lvl', 'rounds', 'kcal', 'hr', 'hrmax', 'cad', 'elev', 'pow', 'steps', 'laps', 'pool', 'rpe'];
  const SET_TYPES = ['e', 'd', 'x'];   // 0.10.0 : échauffement, dégressive, échec (absent = normale)
  function normEntry(raw) {
    const e = { id: raw.id, exerciseId: raw.exerciseId, name: String(raw.name || raw.exerciseId), ts: raw.ts, created: fin(raw.created) ? raw.created : raw.ts };
    if (raw.c === 1) {
      e.c = 1; e.dur = raw.dur;
      for (const k of CARDIO_KEYS) if (fin(raw[k]) && raw[k] >= 0) e[k] = raw[k];
    } else {
      e.w = raw.w; e.r = raw.r;
      // Série au poids du corps : w = poids total soulevé (poids du corps + lest), x = lest (négatif : assistance).
      if (raw.bw === 1) { e.bw = 1; e.x = fin(raw.x) ? raw.x : 0; }
      // 0.10.0 : type de série, calcul tapé pour le poids (ex. 20+2×15), repos réel avant la série (s). Champs facultatifs : pas de changement de DATA_V.
      if (SET_TYPES.includes(raw.ty)) e.ty = raw.ty;
      if (typeof raw.calc === 'string' && raw.calc.trim()) e.calc = raw.calc.trim().slice(0, 80);
    }
    if (fin(raw.rest) && raw.rest >= 0 && raw.rest < 36000) e.rest = Math.round(raw.rest);
    return e;
  }
  function cleanSession(s) {
    if (!s || typeof s !== 'object' || !GROUPS.has(s.main)) return null;
    const sec = [...new Set((Array.isArray(s.sec) ? s.sec : []).filter((x) => GROUPS.has(x) && x !== s.main))];
    return { name: typeof s.name === 'string' ? s.name.trim().slice(0, 60) : '', main: s.main, sec };
  }
  function cleanSessions(obj) {
    const out = {};
    if (obj && typeof obj === 'object') {
      for (const [k, v] of Object.entries(obj)) {
        const c = /^\d{4}-\d{2}-\d{2}$/.test(k) ? cleanSession(v) : null;
        if (c) out[k] = c;
      }
    }
    return out;
  }
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
  function numOrBlank(v) {
    if (fin(v)) return v > 0 ? v : '';
    if (typeof v === 'string' && v.trim()) { const n = calcEval(v); return Number.isFinite(n) && n > 0 ? n : ''; }
    return '';
  }
  /* Série prévue : { w, r } ; pour un exercice à la durée (étirement, mobilité) : { w: '', r: '', dur } en secondes, dur vide = durée libre. */
  const durOrBlank = (v) => { const n = numOrBlank(v); return n === '' ? '' : Math.round(n); };
  /* Lest d'une série au poids du corps : positif (ajouté), négatif (assistance) ou vide. */
  function signedOrBlank(v) {
    if (fin(v)) return Math.round(v * 100) / 100;
    if (typeof v === 'string' && v.trim()) { const n = calcEval(v); return Number.isFinite(n) ? n : ''; }
    return '';
  }
  const cleanSet0 = (x) => (x && x.dur !== undefined ? { w: '', r: '', dur: durOrBlank(x.dur) }
    : x && x.bw ? { w: signedOrBlank(x.w), r: numOrBlank(x.r), bw: 1 } : { w: numOrBlank(x && x.w), r: numOrBlank(x && x.r) });
  // 0.10.0 : une série prévue peut avoir un type (ex. échauffement proposé).
  const cleanSet = (x) => { const o = cleanSet0(x); if (o.dur === undefined && x && SET_TYPES.includes(x.ty)) o.ty = x.ty; return o; };
  const keepSet = (x) => x.w !== '' || x.r !== '' || x.dur !== undefined || !!x.bw;
  const cleanSets = (a) => (Array.isArray(a) ? a.slice(0, 30).map(cleanSet) : []);
  /* Contrat 5 : liaisons de 2 ou 3 exercices de ids (items d'une séance, order d'une journée), rangés dans l'ordre de ids.
     Un exercice n'appartient qu'à une liaison : déjà pris par une liaison gardée, il est retiré des suivantes. */
  function cleanLinks(a, ids) {
    const out = []; const taken = new Set();
    for (const l of Array.isArray(a) ? a : []) {
      if (!Array.isArray(l)) continue;
      const m = ids.filter((id) => l.includes(id) && !taken.has(id));
      if (m.length < 2 || m.length > 3) continue;
      m.forEach((id) => taken.add(id)); out.push(m);
    }
    return out;
  }
  function cleanPlans(arr) {
    const out = []; const seen = new Set();
    for (const p of Array.isArray(arr) ? arr : []) {
      if (!p || typeof p.id !== 'string' || seen.has(p.id)) continue;
      seen.add(p.id);
      const ids = new Set();
      const items = (Array.isArray(p.items) ? p.items : []).filter((it) => it && typeof it.ex === 'string' && !ids.has(it.ex) && ids.add(it.ex))
        .map((it) => { const o = { ex: it.ex, sets: cleanSets(it.sets) }; if (fin(it.rest) && it.rest >= 10 && it.rest <= 600) o.rest = Math.round(it.rest); return o; });   // 0.10.0 : repos de l'exercice (s)
      out.push({ id: p.id, name: str(p.name, 60), folder: str(p.folder, 40).trim(), main: GROUPS.has(p.main) ? p.main : '',
        sec: (Array.isArray(p.sec) ? p.sec : []).filter((x) => GROUPS.has(x) && x !== p.main), items,
        created: fin(p.created) ? p.created : Date.now(), last: /^\d{4}-\d{2}-\d{2}$/.test(p.last || '') ? p.last : null });
      const links = cleanLinks(p.links, items.map((it) => it.ex));
      if (links.length) out[out.length - 1].links = links;
      if (Object.hasOwn(SESS_IC, p.ic)) out[out.length - 1].ic = p.ic;   // 0.9.0 : icône choisie à la main
      if (p.timer === true) out[out.length - 1].timer = true;   // 0.10.0 : minuteur de repos
    }
    return out;
  }
  function cleanDays(obj) {
    const out = {};
    for (const [k, d] of Object.entries(obj && typeof obj === 'object' ? obj : {})) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !d || typeof d !== 'object') continue;
      const order = [...new Set((Array.isArray(d.order) ? d.order : []).filter((x) => typeof x === 'string'))];
      const plan = {};
      for (const [id, sets] of Object.entries(d.plan && typeof d.plan === 'object' ? d.plan : {})) { const c = cleanSets(sets); if (c.length) plan[id] = c; }
      const note = str(d.note, 4000);
      if (order.length || note) {
        out[k] = { order, plan, note };
        if (d.hidden === true) out[k].hidden = true;
        const src = (Array.isArray(d.src) ? d.src : []).filter((x) => typeof x === 'string');
        if (src.length) out[k].src = [...new Set(src)];
        // 0.8.2 : la séance qui a donné son nom à la journée (id de séance, ou « copy » pour une séance recopiée).
        if (typeof d.own === 'string' && d.own.length < 80) out[k].own = d.own;
        // Contrat 5 : exercices liés et exercices passés, seulement parmi ceux de order ; vides, non écrits.
        const links = cleanLinks(d.links, order);
        if (links.length) out[k].links = links;
        const skip = Array.isArray(d.skip) ? order.filter((id) => d.skip.includes(id)) : [];
        if (skip.length) out[k].skip = skip;
      }
    }
    return out;
  }
  /* 0.10.0 : programme gardé (un seul à la fois, le plus récent). Champs facultatifs : pas de changement de DATA_V. */
  const PROG_GOALS = ['force', 'masse', 'endurance', 'forme', 'perte']; const PROG_LEVELS = ['debutant', 'intermediaire', 'avance'];
  function cleanProg(o) {
    if (!o || typeof o !== 'object' || !PROG_GOALS.includes(o.goal) || !PROG_LEVELS.includes(o.level) || !/^\d{4}-\d{2}-\d{2}$/.test(o.start || '')) return null;
    const int = (v, a, b, d) => (Number.isInteger(v) && v >= a && v <= b ? v : d);
    return { goal: o.goal, level: o.level, days: int(o.days, 2, 6, 3), equip: (Array.isArray(o.equip) ? o.equip : []).filter((x) => typeof x === 'string').slice(0, 12),
      minutes: [30, 45, 60, 90].includes(o.minutes) ? o.minutes : null, start: o.start, weeks: int(o.weeks, 4, 6, 5), cycle: int(o.cycle, 1, 999, 1),
      plans: (Array.isArray(o.plans) ? o.plans : []).filter((x) => typeof x === 'string').slice(0, 20) };
  }
  const cleanAvis = (obj) => { const out = {}; for (const [k, v] of Object.entries(obj && typeof obj === 'object' ? obj : {})) if (v === 'bof' || v === 'mal') out[k] = v; return out; };
  function cleanNotes(obj) {
    const out = {};
    for (const [k, v] of Object.entries(obj && typeof obj === 'object' ? obj : {})) if (typeof v === 'string' && v.trim()) out[k] = v.slice(0, 4000);
    return out;
  }
  const isKey = (k) => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
  function cleanSchedules(arr) {
    const out = []; const seen = new Set();
    for (const x of Array.isArray(arr) ? arr : []) {
      if (!x || typeof x.id !== 'string' || seen.has(x.id) || typeof x.plan !== 'string' || !isKey(x.start)) continue;
      seen.add(x.id);
      // Contrat 5 : tous les N jours (d), semaines (w) ou mois (m) ; N hors bornes : programmation écartée, jamais « tous les jours ».
      const max = ['d', 'w', 'm'].includes(x.unit) ? { d: 60, w: 26, m: 12 }[x.unit] : 0;
      if (max) {
        if (Number.isInteger(x.every) && x.every >= 1 && x.every <= max) out.push({ id: x.id, plan: x.plan, start: x.start, every: x.every, days: [],
          until: isKey(x.until) ? x.until : '', made: (Array.isArray(x.made) ? x.made : []).filter(isKey), unit: x.unit });
        continue;
      }
      const every = [1, 2, 3, 4].includes(x.every) ? x.every : 1;
      const days = [...new Set((Array.isArray(x.days) ? x.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d < 7))].sort();
      if (!days.length) continue;
      out.push({ id: x.id, plan: x.plan, start: x.start, every, days, until: isKey(x.until) ? x.until : '', made: (Array.isArray(x.made) ? x.made : []).filter(isKey) });
    }
    return out;
  }
  const STEPS = [0.5, 1, 1.25, 2, 2.5, 5, 10];
  function cleanSettings(o) {
    const s = o && typeof o === 'object' ? o : {};
    const bw = fin(s.bw) && s.bw > 0 && s.bw < 400 ? Math.round(s.bw * 10) / 10 : '';
    const nas = s.nas && typeof s.nas === 'object' ? s.nas : {};
    const pct = [60, 70, 80].includes(s.pct) ? s.pct : 70;   // graphique « Répétitions à X % »
    // Cran de la roue du poids, choisi pour chaque exercice (0.8.0).
    const steps = {};
    if (s.steps && typeof s.steps === 'object') for (const [k, v] of Object.entries(s.steps)) if (typeof k === 'string' && STEPS.includes(v)) steps[k] = v;
    return { bw, pct, steps, diag: s.diag === true, nas: { url: str(nas.url, 300).trim(), email: str(nas.email, 200).trim() } };
  }
  const cleanFolders = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 40)))];
  /* 0.8.6 : suppressions mémorisées pour la synchro NAS (la suppression gagne, docs/contrats/sauvegarde.md).
     ids : identifiant de série -> date de la suppression ; wipe : date du dernier « Tout supprimer ».
     Les suppressions de plus de 400 jours sont oubliées (taille bornée). */
  const GONE_MS = 400 * 86400000;
  const GONE_MAX = 20000;   // contrat 4 : au plus 20 000 suppressions, les plus récentes gardées
  function cleanGone(g) {
    const o = g && typeof g === 'object' ? g : {};
    const ids = Object.create(null); const now = Date.now(); const old = now - GONE_MS; const soon = now + 86400000;   // sans prototype : un identifiant « constructor » n'y figure pas
    // Date de plus d'un jour dans le futur ignorée : elle gagnerait toutes les fusions.
    const ok = (v) => fin(v) && v > old && v <= soon;
    const keep = o.ids && typeof o.ids === 'object' && !Array.isArray(o.ids) ? Object.entries(o.ids).filter(([k, v]) => k.length <= 64 && ok(v)) : [];
    if (keep.length > GONE_MAX) keep.sort((a, b) => b[1] - a[1]).length = GONE_MAX;
    for (const [k, v] of keep) ids[k] = v;
    return { ids, wipe: fin(o.wipe) && o.wipe > 0 && o.wipe <= soon ? o.wipe : 0 };
  }
  S.gone = cleanGone(null);
  // Identifiants des séries au dernier enregistrement : saveUser en déduit les séries retirées (tous les chemins).
  let savedIds = new Set();
  function noteGone() {
    // Datée comme l'enregistrement : une suppression envoyée au NAS n'est jamais plus récente que NAS.base.
    const cur = new Set(S.entries.map((e) => e.id)); const now = S.savedAt;
    for (const id of savedIds) if (!cur.has(id) && !S.gone.ids[id]) S.gone.ids[id] = now;
    const back = [];
    for (const id of cur) if (S.gone.ids[id]) { delete S.gone.ids[id]; back.push(id); }   // une série revenue (Annuler, import) n'est plus supprimée
    savedIds = cur;
    // Retours pas encore envoyés au NAS : la fusion sait que ce téléphone a annulé ces suppressions.
    // Même déconnecté (contrat 4) ; sans compte connu, rien à retenir : une connexion à un compte repart de zéro.
    if (back.length && NAS.uid) { NAS.back = Object.assign({}, NAS.back); back.forEach((id) => { NAS.back[id] = 1; }); saveNas(); }
  }
  /* « Tout supprimer » : séries, noms et notes de séances ; favoris, notes d'exercices et séances restent. */
  function wipeHistory() {
    S.entries = []; S.sessions = {}; S.days = {}; S.gone.wipe = Date.now();
    if (NAS.fusion) { NAS.fusion.vide = Date.now(); saveNas(); }   // 0.21.0 : des séries illisibles ici sont encore sur le NAS, voir nasConflits
    return saveUser();
  }
  /* 0.21.0 : effacement ou remplacement voulu, donc plus rien à reprendre sur le NAS ni dans un fichier. */
  function finReprise() {
    if (NAS.fusion) { delete NAS.fusion; saveNas(); }
    if (DRV.pause) { delete DRV.pause; delete DRV.err; saveDrv(); }
    lsSet(REPRISE_KEY, '');
  }
  /* 0.8.9 : « Effacer toutes les données » et import d'une sauvegarde complète (qui remplace) : tout ce qui a été rempli,
     sauf les réglages (langue, poids du corps, NAS). Les fichiers de sauvegarde ne sont pas touchés. */
  function clearUserData() {
    S.entries = []; S.favs = new Set(); S.sessions = {}; S.days = {}; S.notes = {}; S.avis = {}; S.prog = null;
    S.plans = []; S.folders = []; S.schedules = []; S.gone.wipe = Date.now();
    finReprise();
  }
  const hasUserData = () => !!(S.entries.length || S.favs.size || S.plans.length || Object.keys(S.sessions).length || Object.keys(S.days).length || Object.keys(S.notes).length);

  /* Tout ce que l'utilisateur a rempli : séries, favoris, noms de journées, notes, séances, dossiers,
     programmations et réglages. C'est aussi le contenu de l'export complet et de la synchronisation. */
  const userData = () => ({ entries: S.entries, favs: [...S.favs], sessions: S.sessions, days: S.days, notes: S.notes, avis: S.avis, prog: S.prog,
    plans: S.plans, folders: S.folders, schedules: S.schedules, settings: S.settings, gone: S.gone });
  async function saveUser(opts) {
    S.savedAt = (opts && opts.at) || Date.now();
    noteGone();
    const payload = Object.assign({ v: DATA_V, savedAt: S.savedAt }, userData());
    try { localStorage.setItem(BACKUP_KEY, JSON.stringify(payload)); } catch (e) { /* ignoré */ }
    try { await kvSet('user', payload); } catch (e) { console.warn('IndexedDB indisponible', e); }
    if (!(opts && opts.quiet)) nasSoon();
  }
  async function loadUser() {
    let a = null; let b = null; let txt = null;
    try { a = await kvGet('user'); } catch (e) { /* ignoré */ }
    try { txt = localStorage.getItem(BACKUP_KEY); b = JSON.parse(txt || 'null'); } catch (e) { b = txt; /* texte illisible : mis de côté plus bas */ }
    const isV2 = (p) => p && p.v === DATA_V && Array.isArray(p.entries);
    // Données de la V1 (identifiants de l'ancienne base) : mises de côté une fois, on repart de zéro.
    const old = [a, b].find((p) => p && !isV2(p) && Array.isArray(p.entries) && p.entries.length);
    if (old) { try { if (!localStorage.getItem(ARCHIVE_KEY)) localStorage.setItem(ARCHIVE_KEY, JSON.stringify(old)); } catch (e) { /* ignoré */ } }
    const copies = [a, b].filter(Boolean); if (!copies.length) return;
    const valides = (x) => (isV2(x) ? x.entries.filter(validEntry) : []);
    const dateDe = (x) => (typeof x === 'string' ? +(/"savedAt":(\d+)/.exec(x) || [0, 0])[1] : fin(x.savedAt) ? x.savedAt : 0);
    const v1 = (x) => fin(x.v) && x.v < DATA_V && Array.isArray(x.entries);
    if (copies.every(v1)) { await saveUser({ quiet: true }); return; }
    const LISTES = ['favs', 'plans', 'folders', 'schedules']; const CHAMPS = LISTES.concat('sessions', 'days', 'notes', 'avis', 'settings', 'gone', 'prog');
    const bon = (x, k) => (k === 'prog' && x[k] === null ? true :LISTES.includes(k) ? Array.isArray(x[k]) : !!x[k] && typeof x[k] === 'object' && !Array.isArray(x[k]));
    const abimes = (x) => CHAMPS.filter((k) => x[k] !== undefined && !bon(x, k)).length;
    const sains = copies.filter(isV2).sort((x, y) => dateDe(y) - dateDe(x) || valides(y).length - valides(x).length || abimes(x) - abimes(y));
    let p = sains[0]; let repris = null;
    // Copie illisible : sans importance si une copie saine est aussi récente (ou si ce sont des données de la V1).
    const pires = copies.filter((x) => !isV2(x) && !(p && ((dateDe(x) && dateDe(x) <= dateDe(p)) || v1(x))));
    if (pires.length || valides(p).length < p.entries.length || abimes(p)) {
      // 0.21.0 : des données manquent. Les originaux sont mis de côté et tout ce qui est lisible se charge, sans rien réécrire ici.
      // Le NAS et Drive les ont peut-être encore : le prochain échange fusionne, et Drive attend un envoi voulu.
      const brut = { at: Date.now(), a, b };
      try {
        const l = [].concat((await kvGet('abime')) || []); const der = l[l.length - 1];
        if (!der || JSON.stringify([der.a, der.b]) !== JSON.stringify([a, b])) await kvSet('abime', l.concat(brut).slice(-3));
      } catch (e) { try { localStorage.setItem(DAMAGED_KEY, JSON.stringify(brut)); } catch (e2) { /* ignoré */ } }
      S.damaged = true; lsSet(REPRISE_KEY, '1');
      if (DRV.url) { DRV.pause = 1; DRV.err = 'abime'; saveDrv(); }
      // La copie lisible la plus récente, complétée par ce que seule l'autre copie a encore (sauf les séries supprimées depuis).
      const reste = copies.filter((x) => x.v === DATA_V).sort((x, y) => dateDe(y) - dateDe(x) || (y === p) - (x === p))[0];
      if (!NAS.fusion || typeof NAS.fusion !== 'object') NAS.fusion = {};
      saveNas();
      if (!reste) return;
      repris = { tout: dateDe(reste) < (NAS.base || 0), ids: new Set(), champs: new Set() };   // ce qui vient d'une vieille copie
      const entries = valides(reste); const vus = new Set(entries.map((e) => e.id)); const partis = cleanGone(reste.gone).ids;
      for (const e of sains.flatMap(valides)) if (!vus.has(e.id) && !partis[e.id]) { vus.add(e.id); entries.push(e); repris.ids.add(e.id); }
      p = Object.assign({}, reste, { entries });
      for (const k of CHAMPS) if (!bon(p, k)) { const x = sains.find((y) => y !== reste && bon(y, k)); if (x) { p[k] = x[k]; repris.champs.add(k); } }
    }
    S.entries = p.entries.filter(validEntry).map(normEntry);
    S.favs = new Set((Array.isArray(p.favs) ? p.favs : []).filter((x) => typeof x === 'string'));
    S.sessions = cleanSessions(p.sessions);
    S.days = cleanDays(p.days);
    S.notes = cleanNotes(p.notes);
    S.avis = cleanAvis(p.avis);
    S.prog = cleanProg(p.prog);
    S.plans = cleanPlans(p.plans);
    S.folders = cleanFolders(p.folders);
    S.schedules = cleanSchedules(p.schedules);
    S.settings = cleanSettings(p.settings);
    S.gone = cleanGone(p.gone);
    savedIds = new Set(S.entries.map((e) => e.id));
    S.savedAt = fin(p.savedAt) ? p.savedAt : 0;
    if (repris) { noteVieux(repris); saveNas(); }
  }
  async function dropOldCache() {
    try {
      if ((await kvGet('dataV')) === DATA_V) return;
      await tx('exercises', 'readwrite', (st) => { st.clear(); });
      await kvSet('cursor', null); await kvSet('syncDone', null); await kvSet('dataV', DATA_V);
    } catch (e) { /* ignoré */ }
  }

  /* ---------- exercices : liste intégrée à l'app ---------- */
  const getJson = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
  async function loadExercises() {
    try {
      const [base, frNames] = await Promise.all([getJson('data/data-v3.json'), getJson('data/names-fr.json').catch(() => ({}))]);
      const frOf = (id) => (frNames && typeof frNames[id] === 'string' ? frNames[id] : '');
      const sha = (v) => (typeof v === 'string' && /^[0-9a-f]{7,40}$/.test(v) ? v : 'main');
      SHA_E = sha(base.shaE); SHA_F = sha(base.shaF);
      S.alias = base.alias && typeof base.alias === 'object' ? base.alias : {};
      // [id, nom, source (0 ExerciseDB, 1 free-exercise-db), étirement (0/1), catégorie, muscle principal, muscles secondaires, média]
      S.exercises = base.items.filter((it) => Array.isArray(it) && typeof it[0] === 'string' && it[1] && GROUPS.has(it[4])).map((it) => ({
        id: it[0], name: String(it[1]), src: it[2] === 0 ? 0 : 1, st: it[3] === 1, leaf: it[4], top: topOf(it[4]),
        p: it[5], s: Array.isArray(it[6]) ? it[6] : [], media: it[7] || null, key: skey(it[1]), fr: frOf(it[0]), fkey: skey(frOf(it[0])),
      }));
      // Exercices maison en 3D : ils remplacent leurs doublons de la liste (l'historique suit, voir migrateAliases).
      const own = W3 ? W3.list().filter((o) => GROUPS.has(o.leaf)) : [];
      const dups = new Map();
      own.forEach((o) => o.dup.forEach((d) => dups.set(d, o.id)));
      if (dups.size) { S.exercises = S.exercises.filter((e) => !dups.has(e.id)); S.alias = Object.assign({}, S.alias); dups.forEach((to, from) => { S.alias[from] = to; }); }
      // Exercices maison : nom anglais (en) et nom français (name dans exercices-3d.js).
      own.forEach((o) => S.exercises.push({ id: o.id, name: o.en || o.name, fr: o.name, src: 2, st: o.st !== false, leaf: o.leaf, top: topOf(o.leaf), p: o.p, s: o.s, media: null,
        key: skey(o.en || o.name), fkey: skey(o.name), side: o.side, ck: o.ck }));   // 0.10.0 : ck = type de cardio d’un exercice 3D maison
      S.loadError = false;
    } catch (e) {
      S.exercises = []; S.loadError = true;
    }
    if (!BODY) { try { BODY = await getJson('data/bodymap.json'); } catch (e) { BODY = null; } }
    for (const ex of S.exercises) { const pr = (has3d(ex) && precOf(ex.id)) || famOf(ex); if (pr) { ex.pm = pr.p; ex.sm = pr.s; ex.nd = pr.nd; ex.wait = pr.wait; } }   // 0.12.0 ; 0.12.1 : familles ; 0.15.0 : tous
    S.byId = new Map(S.exercises.map((e) => [e.id, e]));
    S.byLeaf = new Map();
    for (const ex of S.exercises) { if (!S.byLeaf.has(ex.leaf)) S.byLeaf.set(ex.leaf, []); S.byLeaf.get(ex.leaf).push(ex); }
    S.byLeaf.forEach((list) => list.sort((x, y) => dn(x).localeCompare(dn(y), LANG)));
  }
  /* Exercices retirés car en double avec ExerciseDB : l'historique et les favoris suivent le nouvel exercice. */
  async function migrateAliases() {
    const al = S.alias || {};
    const fin = (id) => { let to = al[id]; for (let n = 0; to && al[to] && n < 5; n++) to = al[to]; return to; };   // 0.11.0 : alias en chaîne (doublon fusionné puis remplacé par la 3D)
    let changed = false;
    for (const e of S.entries) { const to = fin(e.exerciseId); if (to && S.byId.has(to)) { e.exerciseId = to; e.name = S.byId.get(to).name; changed = true; } }
    for (const id of [...S.favs]) { const to = fin(id); if (to && S.byId.has(to)) { S.favs.delete(id); S.favs.add(to); changed = true; } }
    const mv = (id) => { const to = fin(id); if (to && S.byId.has(to)) { changed = true; return to; } return id; };
    for (const p of S.plans) for (const it of p.items) it.ex = mv(it.ex);
    for (const d of Object.values(S.days)) {
      d.order = [...new Set(d.order.map(mv))];
      for (const id of Object.keys(d.plan)) { const to = mv(id); if (to !== id) { d.plan[to] = d.plan[id]; delete d.plan[id]; } }
    }
    for (const id of Object.keys(S.notes)) { const to = mv(id); if (to !== id && !S.notes[to]) { S.notes[to] = S.notes[id]; delete S.notes[id]; } }
    for (const id of Object.keys(S.avis)) { const to = mv(id); if (to !== id && !S.avis[to]) { S.avis[to] = S.avis[id]; delete S.avis[id]; } }
    if (changed) await saveUser();
  }

  /* ---------- petits composants ---------- */
  let toastTimer; let toastSticky = false;
  /* opts.sticky : le message reste affiché même si on change de page (bouton « Annuler » après « Valider »). */
  function toast(msg, opts) {
    const root = document.getElementById('toast');
    root.textContent = '';
    const t = h('div', { class: 't' + (opts && opts.flash ? ' flash' : '') }, h('span', { text: msg }));   // flash : liseré jaune qui clignote une fois (0.11.0)
    if (opts && opts.action) {
      t.append(h('button', { type: 'button', text: opts.label || T('Annuler'), onclick: () => { root.textContent = ''; toastSticky = false; opts.action(); } }));
    }
    root.append(t);
    toastSticky = !!(opts && opts.sticky);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { root.textContent = ''; toastSticky = false; }, (opts && opts.ms) || 3200);
  }

  /* ----- calcul dans le champ du poids : 20+2,5+2,5 → 25 ----- */
  const fmtIn = (n) => (LANG === 'en' ? String(Math.round(n * 100) / 100) : String(Math.round(n * 100) / 100).replace('.', ','));
  const OPS = /[+\-−×÷*/()]/;
  function calcEval(src) {
    const t = String(src).replace(/\s+/g, '').replace(/,/g, '.').replace(/[−–]/g, '-').replace(/×/g, '*').replace(/÷/g, '/');
    if (!t) return NaN;
    let i = 0;
    const num = () => { const m = /^(\d+\.?\d*|\.\d+)/.exec(t.slice(i)); if (!m) throw new Error('n'); i += m[0].length; return parseFloat(m[0]); };
    const factor = () => {
      if (t[i] === '-') { i++; return -factor(); }
      if (t[i] === '+') { i++; return factor(); }
      if (t[i] === '(') { i++; const v = expr(); if (t[i] === ')') i++; return v; }
      return num();
    };
    const term = () => { let v = factor(); while (t[i] === '*' || t[i] === '/') { const op = t[i++]; const r = factor(); v = op === '*' ? v * r : v / r; } return v; };
    const expr = () => { let v = term(); while (t[i] === '+' || t[i] === '-') { const op = t[i++]; const r = term(); v = op === '+' ? v + r : v - r; } return v; };
    try { const v = expr(); return i === t.length && Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN; } catch (e) { return NaN; }
  }
  /* Remplace le calcul par son résultat (touche « = » ou en quittant le champ). */
  function finishCalc(inp) {
    const v = inp.value.trim();
    if (!OPS.test(v.replace(/^[-−]/, ''))) return;
    const n = calcEval(v);
    if (Number.isFinite(n)) { inp.value = fmtIn(n); inp.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  let calcBar = null; let calcTarget = null;
  /* 0.12.1 (comme Tricount) : pendant un calcul, une bulle au-dessus de la barre montre tout le calcul et le curseur ;
     la case montre le résultat en direct. « = » le rend définitif. Le texte de la case reste le calcul (enregistrement inchangé). */
  let calcBub = null; let calcLive = null;
  function paintLive() {
    const inp = calcTarget;
    const v = inp ? inp.value.trim() : '';
    const on = !!inp && !calcBar.hidden && OPS.test(v.replace(/^[-−+]/, ''));
    calcBub.hidden = !on; calcLive.hidden = !on;
    document.querySelectorAll('.field.calc.calc-hide').forEach((x) => x.classList.remove('calc-hide'));   // 0.14.1 : sinon la couleur lue plus bas est « transparent »
    if (!on) return;
    const a = inp.selectionStart == null ? inp.value.length : inp.selectionStart;
    calcBub.textContent = ''; calcBub.append(inp.value.slice(0, a), h('span', { class: 'car' }), inp.value.slice(a)); calcBub.scrollLeft = calcBub.scrollWidth;
    let n = calcEval(v); if (!Number.isFinite(n)) n = calcEval(v.replace(/[-−+×÷*/(\s]+$/, ''));   // calcul pas fini : résultat de ce qui est complet
    calcLive.textContent = Number.isFinite(n) ? fmtIn(n) : '';
    // 0.13.0 : posé à côté de la case, dans la même carte (en position fixe, il sortait de la case sur iPhone, clavier ouvert).
    if (calcLive.previousSibling !== inp) inp.after(calcLive);
    const cs = getComputedStyle(inp);
    const fs0 = inp.style.fontSize; inp.style.fontSize = ''; const fsz = getComputedStyle(inp).fontSize; inp.style.fontSize = fs0;   // taille sans le rétrécissement du calcul
    Object.assign(calcLive.style, { left: inp.offsetLeft + 'px', top: inp.offsetTop + 'px', width: inp.offsetWidth + 'px', height: inp.offsetHeight + 'px', font: cs.font, fontSize: fsz,
      justifyContent: /left|start/.test(cs.textAlign) ? 'flex-start' : /right|end/.test(cs.textAlign) ? 'flex-end' : 'center', paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight, color: cs.color });
    inp.classList.add('calc-hide');
  }
  function hideCalc() { if (calcBar) { calcBar.hidden = true; paintLive(); } calcTarget = null; }
  function ensureCalcBar() {
    if (calcBar) return calcBar;
    calcBar = h('div', { class: 'calcbar', hidden: true, role: 'toolbar', 'aria-label': T('Calcul du poids') },
      ['+', '−', T('×'), T('÷')].map((k) => h('button', { type: 'button', class: 'ck', 'data-k': k, text: k })),
      h('button', { type: 'button', class: 'ck eq', 'data-k': '=', text: '=' }));
    calcBub = h('div', { class: 'calcbub', hidden: true, 'aria-hidden': 'true' }); calcBar.append(calcBub);
    calcLive = h('div', { class: 'calclive', hidden: true, 'aria-hidden': 'true' });
    document.addEventListener('selectionchange', () => { if (calcTarget && document.activeElement === calcTarget) paintLive(); });
    const press = (b) => {
      const inp = calcTarget;
      if (!b || !inp) return;
      const k = b.dataset.k;
      if (k === '=') finishCalc(inp);
      else {
        const a = inp.selectionStart == null ? inp.value.length : inp.selectionStart;
        const z = inp.selectionEnd == null ? a : inp.selectionEnd;
        inp.setRangeText(k, a, z, 'end');
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      }
      inp.focus();
    };
    // Appui traité au contact du doigt : le champ garde le focus et le clavier reste ouvert.
    calcBar.addEventListener('pointerdown', (e) => { e.preventDefault(); press(e.target.closest('button')); });
    calcBar.addEventListener('touchstart', (e) => { e.preventDefault(); }, { passive: false });
    calcBar.addEventListener('click', (e) => { if (e.detail === 0) press(e.target.closest('button')); });
    document.body.append(calcBar);
    const place = () => {
      if (calcBar.hidden) return;
      const vv = window.visualViewport;
      const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      calcBar.style.top = Math.round(bottom - calcBar.offsetHeight) + 'px';
      paintLive();
    };
    if (window.visualViewport) { visualViewport.addEventListener('resize', place); visualViewport.addEventListener('scroll', place); }
    window.addEventListener('scroll', place, { passive: true });
    calcBar.place = place;
    return calcBar;
  }
  /* keep (0.10.0) : le calcul reste écrit dans la case en la quittant (le résultat s'affiche dessous). */
  function calcInput(props, keep) {
    const inp = h('input', Object.assign({ class: 'field calc', type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done' }, props));
    inp.addEventListener('focus', () => { const b = ensureCalcBar(); calcTarget = inp; b.hidden = false; b.place(); setTimeout(b.place, 250); setTimeout(b.place, 600); });
    inp.addEventListener('input', () => { if (calcTarget === inp) setTimeout(paintLive, 0); });   // après le rétrécissement de la case
    inp.addEventListener('blur', () => {
      if (!keep) finishCalc(inp);
      setTimeout(() => { if (calcTarget === inp && document.activeElement !== inp) hideCalc(); }, 0);
    });
    inp.addEventListener('keydown', (e) => { if (e.key === '=' || (e.key === 'Enter' && !keep)) { e.preventDefault(); finishCalc(inp); } });
    return inp;
  }

  /* ----- cardio : les données suivies dépendent de l'activité ----- */
  function cardioKind(ex) {
    if (ex && ex.src === 2) return ex.ck || 'hold';   // exercice maison : durée seule, sauf exercice cardio 3D (0.10.0 : ck = run, walk, bike, row, ellip, swim)
    if (!ex || ex.leaf !== 'cardio') return null;
    const n = ex.key || skey(ex.name);
    if (/jump rope|rope jump/.test(n)) return 'rope';
    if (/elliptical|cross trainer|stairmaster|step ?mill|stepper|ski step/.test(n)) return 'ellip';
    if (/rowing/.test(n)) return 'row';
    if (/bicycl|bike|cycl/.test(n)) return 'bike';
    if (/run|jog|treadmill|walk|sprint/.test(n)) return 'run';
    return 'other';
  }
  const CARDIO = {
    // 0.10.0 : le plus de données possible par activité (toutes facultatives sauf la durée).
    run: { fields: ['dist', 'elev', 'incl', 'hr', 'hrmax', 'cad', 'kcal', 'rpe'], metrics: ['dur', 'speed'] },
    walk: { fields: ['dist', 'steps', 'elev', 'hr', 'hrmax', 'kcal', 'rpe'], metrics: ['dur', 'speed'] },
    bike: { fields: ['dist', 'pow', 'cad', 'lvl', 'hr', 'hrmax', 'kcal', 'rpe'], metrics: ['dur', 'speed'] },
    row: { fields: ['dist', 'pow', 'cad', 'hr', 'hrmax', 'kcal', 'rpe'], metrics: ['dur', 'speed'] },
    ellip: { fields: ['dist', 'lvl', 'cad', 'hr', 'hrmax', 'kcal', 'rpe'], metrics: ['dur', 'lvl'] },
    swim: { fields: ['laps', 'pool', 'hr', 'hrmax', 'kcal', 'rpe'], metrics: ['dur', 'speed'] },
    rope: { fields: ['rounds', 'kcal'], metrics: ['dur', 'rounds'] },
    other: { fields: ['rounds', 'kcal'], metrics: ['dur', 'rounds'] },
    hold: { fields: [], metrics: ['hold'] },
  };
  const CFIELD = {
    dist: { label: T('Distance'), ph: 'km' }, incl: { label: T('Pente'), ph: '%' }, lvl: { label: T('Niveau'), ph: T('niv.') },
    rounds: { label: T('Tours'), ph: T('tours') }, kcal: { label: T('Calories'), ph: 'kcal' },
    hr: { label: T('FC moyenne'), ph: 'bpm' }, hrmax: { label: T('FC max'), ph: 'bpm' }, cad: { label: T('Cadence'), ph: T('/min') },
    elev: { label: T('Dénivelé'), ph: 'm' }, pow: { label: T('Puissance'), ph: 'W' }, steps: { label: T('Pas'), ph: T('pas') },
    laps: { label: T('Longueurs'), ph: T('long.') }, pool: { label: T('Bassin'), ph: 'm' }, rpe: { label: T('Ressenti'), ph: '/10' },
  };
  /* 0.10.0 : natation : la distance se calcule avec les longueurs et la taille du bassin. */
  const swimKm = (e) => (fin(e.laps) && fin(e.pool) && e.laps > 0 && e.pool > 0 ? e.laps * e.pool / 1000 : null);
  function fmtDur(sec) {
    const m = Math.floor(sec / 60); const s2 = Math.round(sec % 60);
    if (m === 0) return s2 + ' s';
    if (m >= 60) return Math.floor(m / 60) + ' h ' + pad2(m % 60);
    return s2 ? m + ' min ' + pad2(s2) : m + ' min';
  }
  const distOf = (e) => (e.dist > 0 ? e.dist : swimKm(e));
  const speedOf = (e) => { const d = e.c === 1 ? distOf(e) : null; return d > 0 && e.dur > 0 ? d / (e.dur / 3600) : null; };
  const mmss = (sec) => Math.floor(sec / 60) + ':' + pad2(Math.round(sec % 60));
  /* Lest d'une série au poids du corps : « PDC », « PDC + 10 kg », « PDC − 20 kg ». */
  const bwText = (x) => T('PDC') + (fin(x) && x ? (x > 0 ? ' + ' : ' − ') + fmtNum(Math.abs(x)) + ' kg' : '');
  function entryText(e) {
    if (e.c !== 1 && e.bw) return bwText(e.x) + T(' × ') + fmtNum(e.r);
    if (e.c !== 1) return fmtNum(e.w) + T(' kg × ') + fmtNum(e.r);
    const kind = cardioKind(S.byId.get(e.exerciseId)) || 'other';
    const out = [fmtDur(e.dur)];
    const d = distOf(e);
    if (kind === 'swim' && d) out.push(fmtNum(Math.round(d * 1000)) + ' m'); else if (d) out.push(fmtNum(d) + ' km');
    const sp = speedOf(e);
    // 0.10.0 : allure par km (course, marche), temps aux 500 m (rameur) et aux 100 m (natation), sinon km/h.
    if (sp && kind === 'row') out.push(mmss(e.dur / (d * 2)) + ' /500 m');
    else if (sp && kind === 'swim') out.push(mmss(e.dur / (d * 10)) + ' /100 m');
    else if (sp && (kind === 'run' || kind === 'walk')) out.push(mmss(e.dur / d) + ' /km');
    else if (sp) out.push(fmtNum(Math.round(sp * 10) / 10) + ' km/h');
    if (fin(e.elev)) out.push(T('D+ ') + fmtNum(e.elev) + ' m');
    if (fin(e.hr)) out.push(T('FC ') + fmtNum(e.hr) + (fin(e.hrmax) ? '/' + fmtNum(e.hrmax) : '') + ' bpm');
    if (fin(e.pow)) out.push(fmtNum(e.pow) + ' W');
    if (fin(e.steps)) out.push(plural(e.steps, 'pas', 'pas'));
    if (fin(e.incl)) out.push(T('pente ') + fmtNum(e.incl) + ' %');
    if (fin(e.lvl)) out.push(T('niveau ') + fmtNum(e.lvl));
    if (fin(e.rounds)) out.push(plural(e.rounds, 'tour', 'tours'));
    if (fin(e.kcal)) out.push(fmtNum(e.kcal) + ' kcal');
    return out.join(' · ');
  }
  const parseNum = (v) => { const t = String(v == null ? '' : v).trim().replace(',', '.'); return t ? Number(t) : NaN; };
  /* Champs d'une série de cardio, liés à un objet de saisie (chaînes). */
  function cardioFields(kind, row, onInput) {
    const mk = (key, ph, label, mode) => {
      const inp = h('input', { class: 'field', type: 'text', inputmode: mode || 'decimal', placeholder: ph, 'aria-label': label, autocomplete: 'off' });
      inp.value = row[key] || '';
      inp.addEventListener('input', () => { row[key] = inp.value; inp.classList.remove('invalid'); onInput(); });
      (row.nodes = row.nodes || {})[key] = inp;
      return inp;
    };
    return h('div', { class: 'cgrid' },
      h('label', { class: 'cf dur' }, h('span', { text: T('Durée') }),
        h('div', { class: 'durin' }, mk('min', 'min', T('Durée : minutes'), 'numeric'), h('span', { text: ':' }), mk('sec', 's', T('Durée : secondes'), 'numeric'))),
      CARDIO[kind].fields.map((k) => h('label', { class: 'cf' }, h('span', { text: CFIELD[k].label }), mk(k, CFIELD[k].ph, CFIELD[k].label))));
  }
  function readCardio(kind, row) {
    const min = row.min && String(row.min).trim() ? parseNum(row.min) : 0;
    const sec = row.sec && String(row.sec).trim() ? parseNum(row.sec) : 0;
    const bad = [];
    if (!(min >= 0) || !(sec >= 0) || !(min * 60 + sec > 0)) bad.push('min', 'sec');
    const out = { c: 1, dur: Math.round(min * 60 + sec) };
    for (const k of CARDIO[kind].fields) {
      if (!row[k] || !String(row[k]).trim()) continue;
      const n = parseNum(row[k]);
      if (n >= 0) out[k] = n; else bad.push(k);
    }
    return { ok: !bad.length, vals: out, bad };
  }
  const cardioRowOf = (e) => {
    const r = { min: String(Math.floor(e.dur / 60)), sec: e.dur % 60 ? String(Math.round(e.dur % 60)) : '' };
    for (const k of CARDIO_KEYS) if (fin(e[k])) r[k] = fmtIn(e[k]);
    return r;
  };

  /* ----- poids du corps (PDC) -----
     Le poids du corps se règle dans Réglages. Une série au poids du corps enregistre le poids total
     soulevé (poids du corps + lest) : les graphiques et les totaux restent justes même si ton poids change. */
  const bwKg = () => (fin(S.settings.bw) && S.settings.bw > 0 ? S.settings.bw : 0);
  async function askBodyWeight() {
    const v = await promptDialog(T('Ton poids du corps'), T('Poids du corps en kg (modifiable dans Réglages)'), bwKg() ? fmtIn(bwKg()) : '', 6, 'decimal');
    if (v == null) return false;
    const n = calcEval(v);
    if (!(n > 0 && n < 400)) { toast(T('Poids du corps : un nombre en kilos.')); return false; }
    S.settings.bw = Math.round(n * 10) / 10;
    await saveUser();
    return true;
  }
  /* Champ du poids d'une série. Au poids du corps : un bouton « + » ou « − » (lest ajouté, ou poids
     retiré par une machine d'assistance) suivi du lest en kg ; vide = poids du corps seul. */
  function weightField(row, label, onInput) {
    const inp = calcInput({ 'aria-label': label });
    inp.value = row.w || '';
    const sign = h('button', { type: 'button', class: 'sgn' });
    const box = h('div', { class: 'wbox' }, sign, inp);
    const paint = () => {
      if (inp.value !== String(row.w || '')) inp.value = row.w || '';
      box.classList.toggle('bw', !!row.bw);
      sign.hidden = !row.bw;
      sign.textContent = row.neg ? '−' : '+';
      sign.setAttribute('aria-label', row.neg ? T('Poids retiré (assistance). Toucher pour ajouter du lest.') : T('Lest ajouté. Toucher pour retirer du poids (assistance).'));
      inp.placeholder = row.bw ? T('lest') : 'kg';
    };
    sign.addEventListener('pointerdown', (e) => e.preventDefault());
    sign.addEventListener('click', () => { row.neg = !row.neg; paint(); onInput(); });
    inp.addEventListener('input', () => {
      // Au poids du corps, un signe tapé au début du champ règle le bouton + / −.
      if (row.bw && /^\s*[-−–+]/.test(inp.value)) {
        row.neg = !/^\s*\+/.test(inp.value);
        inp.value = inp.value.replace(/^\s*[-−–+]\s*/, '');
        row.w = inp.value;
        paint();
      }
      row.w = inp.value; inp.classList.remove('invalid'); onInput();
    });
    paint();
    box.inp = inp; box.paint = paint;
    return box;
  }
  /* Case « PDC » (poids du corps) d'une série ; cochée, elle affiche le total soulevé. */
  function bwCheck(row, onChange, long) {
    const cb = h('input', { type: 'checkbox', 'aria-label': T('Poids du corps') });
    cb.checked = !!row.bw;
    const txt = h('span');
    const paint = () => {
      const r = row.bw ? readWeight(row, row.base) : null;
      txt.textContent = (long ? T('Poids du corps') : T('PDC')) + (r && r.ok ? ' · ' + fmtNum(r.vals.w) + ' kg' : !long || !bwKg() ? '' : ' · ' + fmtNum(bwKg()) + ' kg');
    };
    cb.addEventListener('change', async () => {
      if (cb.checked && !bwKg() && !row.base) { const ok = await askBodyWeight(); if (!ok) { cb.checked = false; return; } }
      // Changer de mode vide le champ : une charge en kg n'est pas un lest, et inversement.
      row.bw = cb.checked; row.neg = false; row.w = '';
      paint(); onChange();
    });
    paint();
    const lab = h('label', { class: 'bwcheck', title: T('Poids du corps') }, cb, txt);
    lab.paint = paint;
    return lab;
  }
  /* Lit le poids d'une série. base : poids du corps à utiliser (celui de l'époque pour une série modifiée). */
  function readWeight(row, base) {
    const raw = String(row.w == null ? '' : row.w).trim();
    if (!row.bw) { const w = calcEval(raw); return Number.isFinite(w) && w > 0 ? { ok: true, vals: { w } } : { ok: false }; }
    const b = base || bwKg();
    if (!b) return { ok: false, noBw: true };
    const amt = raw ? calcEval(raw) : 0;
    if (!Number.isFinite(amt)) return { ok: false };
    const x = Math.round((row.neg ? -1 : 1) * amt * 100) / 100;
    const w = Math.round((b + x) * 100) / 100;
    return w > 0 ? { ok: true, vals: { w, bw: 1, x } } : { ok: false };
  }
  /* Valeurs de saisie (texte) à partir d'une série enregistrée ou prévue. */
  function rowVals(src) {
    if (!src) return null;
    if (src.bw) {
      const x = fin(src.x) ? src.x : fin(src.w) && src.c === undefined && src.x === undefined ? src.w : 0;
      return { w: x ? fmtIn(Math.abs(x)) : '', r: fin(src.r) ? String(src.r) : '', bw: true, neg: x < 0 };
    }
    return { w: fin(src.w) ? fmtIn(src.w) : '', r: fin(src.r) ? String(src.r) : '' };
  }

  /* ----- glisser de droite à gauche pour supprimer ----- */
  function swipeable(content, onDelete, label) {
    const del = h('button', { type: 'button', class: 'swipe-del', 'aria-label': label || T('Supprimer') }, icon('trash'));
    const wrap = h('div', { class: 'swipe' }, del, content);
    content.classList.add('swipe-c');
    let sx = 0; let sy = 0; let dx = 0; let mode = null; let open = false; let pid = null; let swiped = false;
    // 0.8.5 : la poubelle rouge n'est visible que pendant le glissement (au repos, ses bords dépassaient
    // des coins arrondis : fin trait rouge sous les lignes).
    let hideT = 0;
    const setX = (x, anim) => {
      content.style.transition = anim ? 'transform .18s ease' : 'none'; content.style.transform = x ? 'translateX(' + x + 'px)' : '';
      clearTimeout(hideT);
      if (x) wrap.classList.add('moving');
      else if (anim) hideT = setTimeout(() => wrap.classList.remove('moving'), 200);
      else wrap.classList.remove('moving');
    };
    const shut = () => { open = false; wrap.classList.remove('open', 'full'); del.style.width = ''; setX(0, true); };
    // 0.11.2 : glisser loin (plus de 60 % de la largeur) supprime sans toucher la poubelle, comme sur iPhone ; le rouge suit le doigt.
    const farX = () => -Math.max(160, wrap.clientWidth * 0.6);
    content.addEventListener('pointerdown', (e) => {
      if (e.button > 0 || e.target.closest('.handle, input, textarea, select')) return;
      sx = e.clientX; sy = e.clientY; dx = 0; mode = null; pid = e.pointerId;
    });
    content.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      const mx = e.clientX - sx; const my = e.clientY - sy;
      if (!mode) {
        if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my) * 1.2) { mode = 'h'; try { content.setPointerCapture(pid); } catch (er) { /* ignoré */ } } else if (Math.abs(my) > 8) mode = 'v';
      }
      if (mode === 'h') {
        dx = Math.min(0, Math.max(-wrap.clientWidth, mx + (open ? -88 : 0))); setX(dx);
        del.style.width = Math.max(120, 32 - dx) + 'px'; wrap.classList.toggle('full', dx < farX());
      }
    });
    const end = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      if (mode === 'h') {
        swiped = true; setTimeout(() => { swiped = false; }, 350);
        if (dx < farX()) {
          open = false; setX(-wrap.clientWidth, true); del.style.width = wrap.clientWidth + 32 + 'px';
          setTimeout(() => { wrap.classList.remove('open', 'full'); del.style.width = ''; setX(0); onDelete(); }, 180);
          mode = null; return;
        }
        del.style.width = '';
        open = dx < -44; wrap.classList.toggle('open', open); setX(open ? -88 : 0, true);
      }
      mode = null;
    };
    content.addEventListener('pointerup', end);
    content.addEventListener('pointercancel', end);
    content.addEventListener('click', (e) => {
      if (swiped) { e.stopPropagation(); e.preventDefault(); return; }
      if (open) { e.stopPropagation(); e.preventDefault(); shut(); }
    }, true);
    del.addEventListener('click', () => { shut(); onDelete(); });
    return wrap;
  }
  /* ----- glisser au doigt ou à la souris depuis une poignée ----- */
  /* Gestes tactiles natifs (le défilement et la sélection de texte sont bloqués dès que le doigt
     touche la poignée) ; la page défile toute seule près des bords de l'écran. */
  function dragTrack(handle, cb) {
    let x = 0; let y = 0; let raf = 0; let on = false;
    const loop = () => {
      if (!on) return;
      const H = window.innerHeight; const edge = 80;
      let v = 0;
      if (y < edge) v = -Math.ceil((edge - y) / 6); else if (y > H - edge) v = Math.ceil((y - (H - edge)) / 6);
      if (v) window.scrollBy(0, v);
      cb.move(x, y);
      raf = requestAnimationFrame(loop);
    };
    const begin = (cx, cy) => { x = cx; y = cy; on = true; document.body.classList.add('dragging-now'); cb.start(x, y); raf = requestAnimationFrame(loop); };
    const end = () => { if (!on) return; on = false; cancelAnimationFrame(raf); document.body.classList.remove('dragging-now'); cb.end(); };
    handle.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      e.preventDefault();
      const t = e.touches[0];
      begin(t.clientX, t.clientY);
      const mv = (ev) => { ev.preventDefault(); const t2 = ev.touches[0]; if (t2) { x = t2.clientX; y = t2.clientY; } };
      const up = () => { document.removeEventListener('touchmove', mv); document.removeEventListener('touchend', up); document.removeEventListener('touchcancel', up); end(); };
      document.addEventListener('touchmove', mv, { passive: false });
      document.addEventListener('touchend', up);
      document.addEventListener('touchcancel', up);
    }, { passive: false });
    handle.addEventListener('mousedown', (e) => {
      if (e.button) return;
      e.preventDefault();
      begin(e.clientX, e.clientY);
      const mv = (ev) => { x = ev.clientX; y = ev.clientY; };
      const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); end(); };
      document.addEventListener('mousemove', mv);
      document.addEventListener('mouseup', up);
    });
  }
  /* ----- changer l'ordre d'une liste avec la poignée ----- */
  function sortable(list, onDrop) {
    [...list.children].forEach((item) => {
      const hd = item.querySelector('.handle');
      if (!hd) return;
      let startY = 0; let base = 0; let scroll0 = 0;
      const pos = (cy) => cy - startY + (window.scrollY - scroll0) - (item.offsetTop - base);
      dragTrack(hd, {
        start: (cx, cy) => { startY = cy; base = item.offsetTop; scroll0 = window.scrollY; item.classList.add('dragging'); list.classList.add('sorting'); },
        move: (cx, cy) => {
          const dy = pos(cy);
          const prev = item.previousElementSibling; const next = item.nextElementSibling;
          if (prev && dy < -prev.offsetHeight / 2) list.insertBefore(item, prev);
          else if (next && dy > next.offsetHeight / 2) list.insertBefore(next, item);
          item.style.transform = 'translateY(' + pos(cy) + 'px)';
        },
        end: () => {
          item.style.transform = ''; item.classList.remove('dragging'); list.classList.remove('sorting');
          onDrop([...list.children].map((c) => c.dataset.id));
        },
      });
    });
  }
  /* ----- feuille qui monte du bas de l'écran (au-dessus des fenêtres) ----- */
  function bottomSheet(build) {
    const scrim = h('div', { class: 'sheet-scrim' });
    const box = h('div', { class: 'bsheet', role: 'dialog', 'aria-modal': 'true' }, h('span', { class: 'grab', 'aria-hidden': 'true' }));
    let closed = false;
    const close = (after) => {
      if (closed) return; closed = true;
      document.removeEventListener('keydown', onKey);
      scrim.classList.add('out');
      setTimeout(() => {
        scrim.remove();
        if (!document.querySelector('.sheet-scrim')) document.documentElement.classList.remove('sheet-open');
        if (typeof after === 'function') after();
      }, 180);
    };
    const onKey = (e) => { if (e.key === 'Escape' && !anatEl) close(onCancel); };   // 0.18.0 : Échap sur la fiche Anatomie ne ferme qu'elle
    let onCancel = null;
    build(box, close, (fn) => { onCancel = fn; });
    scrim.addEventListener('click', (e) => { if (e.target === scrim) close(onCancel); });
    scrim.append(box);
    document.body.append(scrim);
    document.addEventListener('keydown', onKey);
    // La page derrière ne défile pas tant que la fenêtre est ouverte.
    document.documentElement.classList.add('sheet-open');
    scrim.addEventListener('touchmove', (e) => { if (e.target === scrim) e.preventDefault(); }, { passive: false });
    // Glisser la fenêtre vers le bas (depuis le haut de sa liste) la ferme.
    // 0.11.0 : fenêtre qui défile (guide du script Drive…) : on ne la ferme qu'en partant du haut de la fenêtre
    // (64 px) ; avant, remonter la liste jusqu'en haut puis continuer le geste la fermait.
    let y0 = null; let dy = 0; let t0 = 0; let drag = false; let canDrag = false;
    box.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) { y0 = null; return; }
      y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0; drag = false;
      canDrag = box.scrollHeight <= box.clientHeight + 1 || (box.scrollTop <= 0 && y0 - box.getBoundingClientRect().top < 64);
    }, { passive: true });
    box.addEventListener('touchmove', (e) => {
      if (y0 == null) return;
      const d = e.touches[0].clientY - y0;
      if (!drag && canDrag && d > 6 && box.scrollTop <= 0) { drag = true; box.style.transition = 'none'; }
      if (drag) {
        e.preventDefault();
        dy = Math.max(0, d);
        box.style.transform = 'translateY(' + dy + 'px)';
        scrim.style.backgroundColor = 'rgba(58, 51, 71, ' + (0.38 * Math.max(0, 1 - dy / 400)).toFixed(3) + ')';
      } else if (box.scrollHeight <= box.clientHeight + 1) e.preventDefault();   // rien à faire défiler dans la fenêtre
    }, { passive: false });
    const endDrag = () => {
      if (y0 == null) return;
      y0 = null;
      if (!drag) return;
      drag = false;
      const v = dy / Math.max(1, Date.now() - t0);
      box.style.transition = 'transform .2s ease';
      if (dy > 90 || (dy > 30 && v > 0.5)) { box.style.transform = 'translateY(105%)'; close(onCancel); } else { box.style.transform = ''; scrim.style.backgroundColor = ''; }
    };
    box.addEventListener('touchend', endDrag);
    box.addEventListener('touchcancel', endDrag);
    const first = box.querySelector('button, input');
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 30);
    return close;
  }
  /* Liste d'actions (menu « … »). */
  function actionSheet(title, items) {
    bottomSheet((box, close) => {
      box.append(h('h2', { class: 'bs-title', text: title }));
      for (const it of items) {
        box.append(h('button', { type: 'button', class: 'bs-item' + (it.danger ? ' danger' : ''), onclick: () => close(it.run) },
          it.icon ? icon(it.icon) : null, h('span', { text: it.label })));
      }
      box.append(h('button', { type: 'button', class: 'btn ghost wide bs-cancel', text: T('Annuler'), onclick: () => close() }));
    });
  }
  /* Choix des groupes secondaires : une ligne compacte qui ouvre une liste à cocher. */
  function groupsField(get, set, getMain, id) {
    const btn = h('button', { type: 'button', class: 'field left gfield', id, 'aria-haspopup': 'dialog' });
    const paint = () => {
      const v = get().filter((x) => GROUPS.has(x));
      btn.textContent = '';
      btn.append(h('span', { class: v.length ? 'v' : 'ph', text: v.length ? v.map((x) => GROUPS.get(x).label).join(', ') : T('Aucun') }), icon('down'));
    };
    btn.addEventListener('click', () => {
      const sel = new Set(get());
      const main = getMain();
      bottomSheet((box, close, onCancel) => {
        const done = () => close(() => { set(GROUP_LIST.map((g) => g.id).filter((x) => sel.has(x) && x !== main)); paint(); });
        onCancel(() => { set(GROUP_LIST.map((g) => g.id).filter((x) => sel.has(x) && x !== main)); paint(); });
        box.append(h('h2', { class: 'bs-title', text: T('Groupes secondaires') }));
        const list = h('div', { class: 'gs-list' });
        for (const g of GROUP_LIST) {
          const isMain = g.id === main;
          const cb = h('input', { type: 'checkbox', disabled: isMain });
          cb.checked = sel.has(g.id) && !isMain;
          cb.addEventListener('change', () => { if (cb.checked) sel.add(g.id); else sel.delete(g.id); });
          list.append(h('label', { class: 'gs-row' + (g.sub ? ' sub' : '') + (isMain ? ' main' : '') },
            cb, h('span', { class: 'dot', style: { '--c': g.color } }), h('span', { class: 'gl', text: g.label }), isMain ? h('span', { class: 'gm', text: T('principal') }) : null));
        }
        box.append(list, h('button', { type: 'button', class: 'btn primary wide', text: 'OK', onclick: done }));
      });
    });
    paint();
    btn.repaint = paint;
    return btn;
  }
  /* ----- note libre, enregistrée au fil de la frappe ----- */
  function noteBox(get, set, placeholder, label) {
    const ta = h('textarea', { class: 'note', rows: '1', placeholder, 'aria-label': label });
    ta.value = get() || '';
    const fit = () => { ta.style.height = 'auto'; const b = ta.offsetHeight - ta.clientHeight; ta.style.height = (ta.scrollHeight + b) + 'px'; };
    let t = null; let dirty = false;
    const save = () => { clearTimeout(t); if (!dirty) return; dirty = false; set(ta.value.replace(/\s+$/, '')); saveUser(); };
    ta.addEventListener('input', () => { fit(); dirty = true; clearTimeout(t); t = setTimeout(save, 500); });
    ta.addEventListener('blur', save);
    S.cleanups.push(save);
    requestAnimationFrame(fit);
    return h('div', { class: 'notebox' }, ta);
  }
  function promptDialog(title, label, value, max, mode) {
    return new Promise((resolve) => {
      let close = null;
      const inp = h('input', { class: 'field left', type: 'text', maxlength: String(max || 40), id: 'pr-in', autocomplete: 'off', enterkeyhint: 'done', inputmode: mode || null });
      inp.value = value || '';
      const ok = () => { const v = inp.value.trim(); close(); resolve(v || null); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
      const box = h('div', { class: 'dialog sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
        h('h2', { id: 'dlg-t', text: title }), h('label', { class: 'lbl', for: 'pr-in', text: label }), inp,
        h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn ghost', text: T('Annuler'), onclick: () => { close(); resolve(null); } }),
          h('button', { type: 'button', class: 'btn primary', text: T('Valider'), onclick: ok })));
      close = openModal(box, () => resolve(null));
      setTimeout(() => inp.focus(), 50);
    });
  }
  let modalClose = null;
  function openModal(box, onDismiss) {
    const root = document.getElementById('modal-root');
    const close = () => { root.textContent = ''; document.removeEventListener('keydown', onKey); modalClose = null; };
    const dismiss = () => { close(); if (onDismiss) onDismiss(); };
    const onKey = (e) => { if (e.key === 'Escape') dismiss(); };
    const scrim = h('div', { class: 'scrim', onclick: (e) => { if (e.target === scrim) dismiss(); } }, box);
    root.textContent = '';
    root.append(scrim);
    document.addEventListener('keydown', onKey);
    modalClose = dismiss;
    return close;
  }
  function confirmDialog({ title, text, yes, no, safe }) {
    return new Promise((resolve) => {
      let close = null;
      const done = (v) => { close(); resolve(v); };
      const noBtn = h('button', { type: 'button', class: 'btn ghost', text: no || T('Non'), onclick: () => done(false) });
      const box = h('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
        h('h2', { id: 'dlg-t', text: title }), text ? h('p', { text }) : null,
        h('div', { class: 'acts' }, noBtn, h('button', { type: 'button', class: 'btn ' + (safe ? 'primary' : 'danger'), text: yes || T('Oui'), onclick: () => done(true) })));
      close = openModal(box, () => resolve(false));
      noBtn.focus();
    });
  }
  function starBtn(id, onChange) {
    const b = h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Favori'), 'aria-pressed': String(S.favs.has(id)) }, icon('star'));
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (S.favs.has(id)) S.favs.delete(id); else S.favs.add(id);
      b.setAttribute('aria-pressed', String(S.favs.has(id)));
      saveUser();
      if (onChange) onChange();
    });
    return b;
  }
  const closeBtn = () => h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Fermer'), onclick: goHome }, icon('close'));
  const backBtn = () => h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Retour'), onclick: goBack }, icon('left'));
  const setText = (w, r) => fmtNum(w) + T(' kg × ') + fmtNum(r);
  const tag = (id, main) => { const g = GROUPS.get(id); return g ? h('span', { class: 'tag' + (main ? ' main' : ''), style: { '--c': g.color }, text: g.label }) : null; };

  /* ---------- navigation : une pile de pages, chaque page garde son état ----------
     La flèche retour et le balayage depuis le bord gauche utilisent l'historique du
     navigateur : on revient sur la page précédente telle qu'on l'avait laissée. */
  const app = () => document.getElementById('app');
  const VIEWS = () => ({ progress: viewProgress, home: viewHome, library: viewLibrary, exercise: viewExercise, history: viewHistory, calendar: viewCalendar, session: viewSession, seances: viewSeances, prog: viewProg, plan: viewPlan, settings: viewSettings, exhistory: viewExHistory });
  /* Transitions : nouvelle page qui arrive de la droite, flèche = page qui part vers la droite,
     croix = page qui descend. Le balayage depuis le bord garde l'animation du navigateur. */
  const reduceMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  /* Retire toute copie d'ancienne page restée à l'écran (animation interrompue). */
  function clearGhosts() {
    document.querySelectorAll('.pg-ghost').forEach((g) => g.remove());
    app().classList.remove('enter');
  }
  window.addEventListener('pageshow', clearGhosts);
  function render(entry, anim) {
    if (!document.querySelector('.sheet-scrim')) document.documentElement.classList.remove('sheet-open');   // sécurité : jamais de page bloquée
    const rootEl = app();
    clearGhosts();
    let ghost = null;
    if (anim && !reduceMotion() && rootEl.firstElementChild) {
      const old = rootEl.firstElementChild;
      const inner = h('div', { class: 'ghost-in' });
      inner.style.transform = 'translateY(' + (-window.scrollY) + 'px)';
      old.remove();
      inner.append(old);
      ghost = h('div', { class: 'pg-ghost ' + (anim === 'fwd' || anim === 'fade' ? 'under' : 'over'), 'aria-hidden': 'true' }, inner);
      document.body.append(ghost);
    }
    if (thumbIO) { thumbIO.disconnect(); }
    S.cleanups.forEach((fn) => fn()); S.cleanups = [];
    S.getUI = null;
    S.guard = null;
    document.body.classList.remove('kb-open');
    hideCalc();
    if (modalClose) modalClose();
    if (!toastSticky) document.getElementById('toast').textContent = '';
    const root = app();
    root.textContent = '';
    const fn = VIEWS()[entry.view] || viewHome;
    root.append(fn(entry.arg, entry.ui || {}));
    // Barre du bas : posée une seule fois hors de la page, elle ne bouge pas pendant les transitions.
    syncNav(entry);
    if (S.planDraft && !S.stack.some((e) => e.view === 'plan')) S.planDraft = null;
    const y = (entry.ui && entry.ui.scroll) || 0;
    window.scrollTo(0, y);
    if (y) requestAnimationFrame(() => window.scrollTo(0, y));
    lastScrollY = window.scrollY;
    if (ghost) {
      // Comme sur iPhone : la nouvelle page glisse depuis la droite pendant que l'ancienne recule un peu
      // et s'assombrit ; au retour, c'est l'inverse. Changer d'onglet : simple fondu.
      const done = () => { if (ghost) { ghost.remove(); ghost = null; } root.classList.remove('enter', 'emerge', 'fadein', 'rise'); };
      if (anim === 'fwd') { root.classList.add('enter'); ghost.classList.add('recede'); root.addEventListener('animationend', done, { once: true }); }
      else if (anim === 'fade') { root.classList.add('fadein'); ghost.classList.add('fadeout'); root.addEventListener('animationend', done, { once: true }); }
      else { ghost.classList.add(anim === 'close' ? 'leave-down' : 'leave-right'); root.classList.add(anim === 'close' ? 'rise' : 'emerge'); ghost.addEventListener('animationend', done, { once: true }); }
      setTimeout(done, 800);
    }
  }
  /* Bandeau du haut : caché quand on descend, de retour dès qu'on remonte un peu. */
  let lastScrollY = 0;
  window.addEventListener('scroll', () => {
    const bar = document.querySelector('#app > main > header.bar');
    const yy = window.scrollY;
    if (!bar) { lastScrollY = yy; return; }
    bar.classList.toggle('stuck', yy > 6);
    const dy = yy - lastScrollY;
    if (Math.abs(dy) < 6) return;
    if (dy > 0 && yy > 90 && !document.body.classList.contains('dragging-now')) bar.classList.add('hidebar');
    else if (dy < 0 || yy <= 90) bar.classList.remove('hidebar');
    lastScrollY = yy;
  }, { passive: true });
  function snapshot() {
    const top = S.stack[S.stack.length - 1];
    if (top) top.ui = Object.assign({}, S.getUI ? S.getUI() : {}, { scroll: window.scrollY });
  }
  /* Saisie non validée : « Enregistrer », « Ne pas enregistrer » ou « Rester ». */
  const guarded = () => !!(S.guard && S.guard.dirty());
  function askLeave(proceed) {
    const g = S.guard;
    let close = null;
    const stay = h('button', { type: 'button', class: 'btn ghost', text: T('Rester'), onclick: () => close() });
    const discard = () => { if (g.discard) g.discard(); S.guard = null; proceed(); };
    const box = h('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
      h('h2', { id: 'dlg-t', text: g.title || T('Enregistrer ta saisie ?') }),
      h('p', { text: g.text || T('Tu as rempli une série sans la valider.') }),
      h('div', { class: 'acts col' },
        h('button', { type: 'button', class: 'btn primary', text: g.yes || T('Enregistrer'), onclick: async () => {
          close();
          const miss = g.missing ? g.missing() : [];
          if (miss.length) { if ((await missingDialog(miss, true)) === 'quit') discard(); return; }
          if (await g.save()) { S.guard = null; proceed(); }
        } }),
        h('button', { type: 'button', class: 'btn ghost warn', text: g.no || T('Ne pas enregistrer'), onclick: () => { close(); discard(); } }),
        stay));
    close = openModal(box);
    stay.focus();
  }
  /* Informations manquantes : revenir compléter, ou quitter sans enregistrer. */
  function missingDialog(miss, withQuit) {
    return new Promise((resolve) => {
      let close = null;
      const back = h('button', { type: 'button', class: 'btn primary', text: T('Compléter la séance'), onclick: () => { close(); resolve('stay'); } });
      const box = h('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
        h('h2', { id: 'dlg-t', text: T('Impossible de valider') }),
        h('p', { text: T('Il manque {0} pour enregistrer cette séance.', miss.map((x) => T(x)).join(' ' + T('et') + ' ')) }),
        h('div', { class: 'acts col' }, back,
          withQuit ? h('button', { type: 'button', class: 'btn ghost warn', text: T('Quitter sans enregistrer'), onclick: () => { close(); resolve('quit'); } }) : null));
      close = openModal(box, () => resolve('stay'));
      back.focus();
    });
  }
  const leave = (fn) => { if (guarded()) askLeave(fn); else fn(); };
  function goNow(view, arg, anim) {
    snapshot();
    const entry = { view, arg: arg == null ? null : arg, ui: null };
    S.stack.push(entry);
    history.pushState({ i: S.stack.length - 1, view, arg: entry.arg }, '');
    render(entry, anim || 'fwd');
  }
  /* Remplace la page en cours (après validation d'une séance). */
  function replaceNow(view, arg, anim) {
    const entry = { view, arg: arg == null ? null : arg, ui: null };
    S.stack[S.stack.length - 1] = entry;
    history.replaceState({ i: S.stack.length - 1, view, arg: entry.arg }, '');
    render(entry, anim);
  }
  const go = (view, arg) => leave(() => goNow(view, arg));
  const prevView = () => (S.stack.length > 1 ? S.stack[S.stack.length - 2].view : null);
  function homeNow() {
    const n = S.stack.length - 1;
    S.navAnim = 'close';
    if (n > 0) history.go(-n); else { S.navAnim = null; render(S.stack[0], 'close'); }
  }
  const backNow = () => { if (S.stack.length > 1) { S.navAnim = 'back'; history.back(); } else homeNow(); };
  const goBack = () => leave(backNow);
  const goHome = () => leave(homeNow);

  /* ---------- barre du bas (0.8.8) ----------
     Aujourd'hui, Séances, Exercices, Progrès. 0.9.0 : changer d'onglet remplace toute la pile (l'onglet devient la page
     de base), pour que le glisser « retour » ne marche que sur les pages avec une flèche. */
  const TAB_VIEWS = new Set(['home', 'library', 'seances', 'progress']);
  const isTabEntry = (e) => !!e && TAB_VIEWS.has(e.view) && !(e.view === 'library' && e.arg && e.arg.pick);
  function tabGo(view, arg) {   // 0.10.1 : arg facultatif (jour du calendrier ouvert depuis l'accueil)
    const top = S.stack[S.stack.length - 1];
    if (top && top.view === view && !(top.arg && top.arg.pick)) {
      // Toucher l'onglet où l'on est : retour à sa page de base (recherche, filtres et groupe effacés).
      if (view === 'home') { window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' }); return; }
      if (view === 'progress') { S.cal = null; S.progTab = null; }
      if (view === 'library') S.libFilters = null;
      leave(() => replaceNow(view, null, 'fade'));
      return;
    }
    if (view === 'progress') S.cal = null;
    // 0.9.0 : un onglet est toujours la page de base de l'historique : glisser depuis le bord gauche ne ramène plus à
    // l'onglet d'avant (le geste « retour » ne sert que sur les pages qui ont la flèche).
    leave(() => {
      S.navAnim = 'fade'; const n = S.stack.length - 1;
      if (n > 0) { S.tabTo = { view, arg: arg || null }; history.go(-n); return; }
      snapshot(); S.navAnim = null;
      const entry = { view, arg: arg || null, ui: null }; S.stack = [entry];
      history.replaceState({ i: 0, view, arg: entry.arg }, ''); render(entry, 'fade');
    });
  }
  /* Exercice à faire maintenant dans la séance du jour : le premier de la liste qui n'a pas encore
     de série, ou dont il reste des séries prévues. 0.8.7 : sauf les exercices passés (0.8.9 : même s'il ne reste
     qu'eux : rien). */
  function currentTodo(key) {
    const k = key || todayKey();
    const d = S.days[k];
    if (!d || d.hidden) return null;
    const ents = dayEntries(k);
    for (const id of dayFlow(k)) {
      if (!stillToDo(d, ents, id)) continue;
      if (d.skip && d.skip.includes(id)) continue;   // 0.8.9 : un exercice passé ne revient plus à l'accueil (il reste dans la séance du jour)
      // 0.8.7 (ticket 18) : exercices liés : l'exercice en cours alterne dans la liaison.
      const l = linkOf(d.links, id);
      return (l && linkPick(d, ents, l)) || id;
    }
    return null;
  }
  /* Dans une liaison : parmi les membres non passés, présents au catalogue et pas terminés, celui qui a le moins
     de séries faites (séries en plus comprises) ; à égalité, le premier. Un membre sans séries prévues reste dans
     l'alternance jusqu'à « Passer ». plus : compter une série de plus pour cet exercice (« ensuite… »). */
  function linkPick(d, ents, l, plus) {
    const stOf = (x) => planState(d.plan[x], ents.filter((e) => e.exerciseId === x).concat(x === plus ? [{}] : []));
    const nOf = (x) => stOf(x).done;
    const act = l.filter((x) => !(d.skip && d.skip.includes(x)) && !getEx(x).missing && !(d.plan[x] && d.plan[x].length && !stOf(x).left.length));
    return act.length ? act.reduce((a, b) => (nOf(b) < nOf(a) ? b : a)) : null;
  }
  /* Encore à faire pour la file : à faire, ou membre d'une liaison sans séries prévues, sauf s'il est passé après au moins une série. */
  const linkNoPlan = (d, id) => !!linkOf(d.links, id) && !(d.plan[id] && d.plan[id].length) && !getEx(id).missing;
  const startedSkip = (d, ents, id) => !!(d.skip && d.skip.includes(id)) && ents.some((e) => e.exerciseId === id);
  const stillToDo = (d, ents, id) => leftToDo(d, ents, id) || (linkNoPlan(d, id) && !startedSkip(d, ents, id));
  /* Pastilles A · 2 / 4, B · 1 / 4 de la carte en cours, et « ensuite : … ». */
  function linkPills(key, id) {
    const d = S.days[key]; const l = d && linkOf(d.links, id);
    if (!l) return null;
    const ents = dayEntries(key);
    const box = h('div', { class: 'lk-pills', role: 'group', 'aria-label': T('Enchaînement') }, icon('link'));
    l.forEach((x, i) => {
      const q = planState(d.plan[x], ents.filter((e) => e.exerciseId === x));
      box.append(h('span', { class: 'lk-pill' + (x === id ? ' on' : ''), 'aria-label': dn(getEx(x)), text: 'ABC'[i] + ' · ' + (q.of ? q.done + ' / ' + q.of : String(q.done)) }));
    });
    const nx = linkPick(d, ents, l, id);
    if (nx && nx !== id) box.append(h('span', { class: 'lk-next', text: T('ensuite : {0}', dn(getEx(nx))) }));
    return box;
  }
  /* 0.20.2 : séries prévues d'un exercice face aux séries faites. Un échauffement ne prend la place que d'un échauffement prévu.
     done / of : vraies séries faites / prévues ; left : séries prévues restantes, dans l'ordre (un échauffement sauté avant
     une vraie série n'est plus demandé). Que des échauffements prévus : toutes les séries comptent. */
  function planState(plan, sets) {
    const p = plan || [];
    const warm = p.length && p.every((x) => x.ty === 'e') ? () => false : (x) => x.ty === 'e';
    let e = sets.filter(warm).length;
    const done = sets.length - e; const of = p.filter((x) => !warm(x)).length;
    let r = done; let last = -1; const left = [];
    p.forEach((x, i) => {
      if (warm(x)) { if (e > 0) e--; else left.push(i); } else if (r > 0) { r--; last = i; } else left.push(i);
    });
    return { done, of, left: done >= of ? [] : left.filter((i) => i > last).map((i) => p[i]) };
  }
  /* Encore « à faire » : aucune vraie série, ou des séries prévues pas encore faites. */
  function leftToDo(d, ents, id) {
    const q = planState(d && d.plan[id], ents.filter((e) => e.exerciseId === id));
    return !q.done || q.left.length > 0;
  }
  /* 0.8.7 : exercices passés d'une journée (days[k].skip, contrat 5) ; jamais de tableau vide écrit. */
  function setSkip(key, id, on) {
    const d = S.days[key];
    if (!d) return;
    const sk = new Set(d.skip || []);
    if (on) sk.add(id); else sk.delete(id);
    if (sk.size) d.skip = d.order.filter((x) => sk.has(x)); else delete d.skip;
  }
  /* « Passer » a un sens : l'exercice est à faire et un autre, non passé, l'est aussi ; ou c'est un membre lié sans
     séries prévues déjà commencé (le passer le termine, même s'il est le dernier). */
  function canPass(key, id) {
    const d = S.days[key];
    if (!d || d.hidden || !d.order.includes(id)) return false;
    const ents = dayEntries(key);
    return stillToDo(d, ents, id) && !(d.skip && d.skip.includes(id));   // 0.8.9 : même le dernier exercice peut être passé
  }
  /* « Passer à l'exercice suivant » : l'exercice reste à faire ; « Annuler » le remet dans la file. */
  function passEx(key, id, after, undone) {
    setSkip(key, id, true); saveUser(); after();
    toast(T('{0} passé', dn(getEx(id))), { ms: 6000, action: () => { setSkip(key, id, false); saveUser(); undone(); } });
  }
  /* ---------- 0.8.7 : exercices liés (contrat 5 : liaisons de 2 ou 3 exercices voisins) ---------- */
  const linkOf = (links, id) => (links || []).find((l) => l.includes(id)) || null;
  /* Liaisons gardées pour ces exercices, membres rangés dans leur ordre ; jamais de liaison d'un seul. */
  const pruneLinks = (links, ids) => (links || []).map((l) => ids.filter((x) => l.includes(x))).filter((l) => l.length >= 2);
  /* Lier a et b (voisins) : leurs liaisons se réunissent, 3 exercices au plus. null si impossible. */
  function linkPair(links, ids, a, b) {
    const la = linkOf(links, a) || [a]; const lb = linkOf(links, b) || [b];
    if (la === lb || la.length + lb.length > 3) return null;
    return (links || []).filter((l) => l !== la && l !== lb).concat([ids.filter((x) => la.includes(x) || lb.includes(x))]);
  }
  /* Délier entre a et b (b suit a dans la même liaison) : deux morceaux ; un morceau seul n'est plus lié. */
  function unlinkAt(links, a, b) {
    const l = linkOf(links, a);
    if (!l || !l.includes(b)) return links;
    const i = l.indexOf(b);
    return links.filter((x) => x !== l).concat([l.slice(0, i), l.slice(i)].filter((x) => x.length >= 2));
  }
  /* Après un glisser : un exercice lié emmène toute sa liaison ; rien ne se pose au milieu d'une liaison. */
  function keepBlocks(before, after, links) {
    if (!links || !links.length) return after;
    const moved = after.find((id) => after.filter((x) => x !== id).join() === before.filter((x) => x !== id).join());
    if (!moved) return after;
    const l = linkOf(links, moved);
    if (l) {
      const rest = after.filter((x) => !l.includes(x) || x === moved);
      rest.splice(rest.indexOf(moved), 1, ...before.filter((x) => l.includes(x)));
      return rest;
    }
    const i = after.indexOf(moved); const lp = linkOf(links, after[i - 1]);
    if (!lp || !lp.includes(after[i + 1])) return after;
    const rest = after.filter((x) => x !== moved);
    rest.splice(Math.max(...lp.map((x) => rest.indexOf(x))) + 1, 0, moved);
    return rest;
  }
  /* 0.8.8 (demande du propriétaire) : liste où les exercices liés sont côte à côte, sur la même ligne.
     Glisser une carte par sa poignée : lâchée sur le bord gauche ou droit d'une autre carte, elle s'y lie
     (3 au plus) ; lâchée sur le haut ou le bas, elle change de place et quitte sa liaison. Pendant le glisser,
     la carte suit le doigt et la carte visée montre où elle va se poser.
     0.8.9 (demande du propriétaire) : aperçu en direct, un cadre en pointillés prend la place où la carte va se poser
     et les autres cartes se décalent : violet = déplacer (nouvelle ligne), jaune = lier (dans la ligne de l'autre).
     card(id, inRow) : élément avec une .handle ; below(id) : élément pleine largeur sous la ligne (ou null) ;
     between(a, b) : élément entre deux lignes (ou null) ; unlink(l) : délier toute une liaison. */
  function linkGrid(ids, links, opts) {
    const box = h('div', { class: 'lkgrid' });
    const blocks = []; const seen = new Set();
    for (const id of ids) {
      if (seen.has(id)) continue;
      const l = linkOf(links, id);
      const b = l ? ids.filter((x) => l.includes(x)) : [id];
      b.forEach((x) => seen.add(x));
      blocks.push(b);
    }
    blocks.forEach((b, bi) => {
      if (bi && opts.between) { const el = opts.between(blocks[bi - 1][blocks[bi - 1].length - 1], b[0]); if (el) box.append(el); }
      const row = h('div', { class: 'lkrow' + (b.length > 1 ? ' on' : '') });
      if (b.length > 1) {
        row.append(h('button', { type: 'button', class: 'lkrow-t', 'aria-label': T('Enchaînement de {0}. Toucher pour délier.', b.map((x) => dn(getEx(x))).join(', ')),
          onclick: () => actionSheet(T('Enchaînement'), [{ icon: 'link', label: T('Délier ces exercices'), run: () => opts.unlink(linkOf(links, b[0])) }]) },
        icon('link'), h('span', { text: T('Enchaînement · {0}', plural(b.length, 'exercice', 'exercices')) })));
      }
      const cells = h('div', { class: 'lkcells n' + b.length });
      for (const id of b) { const c = opts.card(id, b.length > 1); c.classList.add('lkcell'); c.dataset.id = id; c.dataset.lk = T('Lier'); cells.append(c); }
      row.append(cells);
      for (const id of b) { const el = opts.below && opts.below(id); if (el) row.append(el); }
      box.append(row);
    });
    /* 0.11.0 (à la manière d'iOS : Rappels, écran d'accueil) : une seule cible à la fois.
       - Glisser : la carte suit le doigt verticalement seulement, un espace s'ouvre là où elle va se poser (déplacer).
       - Garder la carte un instant (0,35 s) au milieu d'un autre exercice : il s'entoure de jaune et l'espace se referme (lier).
       Sortir du milieu de la carte annule « lier » et rouvre l'espace. */
    box.querySelectorAll('.lkcell').forEach((cell) => {
      const hd = cell.querySelector('.handle');
      if (!hd) return;
      let sy = 0; let gap = null; let home = null; let before = undefined; let alone = false; let origin = null;
      let hover = null; let hoverT = 0; let tgt = null; let side = '';
      const unlinkMode = () => { if (tgt) tgt.classList.remove('dz-left', 'dz-right'); tgt = null; side = ''; };
      const rows = () => [...box.children].filter((r) => r.classList.contains('lkrow') && r !== gap && [...r.querySelectorAll('.lkcell')].some((c) => c !== cell));
      // home : la place d'origine de la carte (même taille, rien ne bouge au départ) ; gap : la nouvelle place.
      const placeGap = (row) => {
        if (row === before) return;
        before = row;
        if (home && row === origin) { gap.remove(); cell.parentNode.insertBefore(home, cell); recount(); return; }
        if (home) { home.remove(); recount(); }
        if (row) { const prev = row.previousElementSibling; box.insertBefore(gap, prev && prev.classList.contains('lkbar') ? prev : row); } else box.append(gap);
      };
      const recount = (all) => box.querySelectorAll('.lkcells').forEach((c) => { const n = [...c.children].filter((x) => all || x !== cell).length; c.className = 'lkcells n' + Math.max(1, n); });
      dragTrack(hd, {
        start: (cx, cy) => {
          sy = cy;
          const r = cell.getBoundingClientRect();
          const row = cell.closest('.lkrow');
          alone = row.querySelectorAll('.lkcell').length === 1;
          gap = h('div', { class: 'lkrow lk-phrow' }, h('div', { class: 'lkcells n1' }, h('div', { class: 'lk-ph move', style: { minHeight: Math.round(r.height) + 'px' } })));
          home = alone ? h('div', { class: 'lk-ph move', style: { minHeight: Math.round(r.height) + 'px' } }) : null;
          if (home) cell.parentNode.insertBefore(home, cell);
          const nx = rows().find((x) => x.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_PRECEDING);
          origin = nx || null;
          if (home) before = origin;
          Object.assign(cell.style, { position: 'fixed', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px', margin: '0' });
          cell.classList.add('dragging'); box.classList.add('sorting');
          recount(); if (!home) placeGap(origin);
        },
        move: (cx, cy) => {
          cell.style.transform = 'translateY(' + (cy - sy) + 'px)';
          cell.style.pointerEvents = 'none';
          const el = document.elementFromPoint(cx, cy);
          const t = el && el.closest('.lkcell');
          const ok = t && t !== cell && box.contains(t);
          const r = ok ? t.getBoundingClientRect() : null;
          const mid = ok && (cy - r.top) / r.height > 0.3 && (cy - r.top) / r.height < 0.7;
          if (mid) {
            if (hover !== t) { hover = t; hoverT = Date.now(); }
            if (tgt === t || Date.now() - hoverT >= 350) {
              const z = (cx - r.left) / r.width < 0.5 ? 'left' : 'right';
              if (tgt !== t || side !== z) { unlinkMode(); tgt = t; side = z; t.classList.add('dz-' + z); }
              box.classList.add('linking');
              return;
            }
          } else hover = null;
          if (tgt) unlinkMode();
          box.classList.remove('linking');
          // Déplacer : l'espace s'ouvre avant la première ligne dont le milieu est sous le doigt.
          const nx = rows().find((x) => { const q = x.getBoundingClientRect(); return cy < q.top + q.height / 2; });
          placeGap(nx || null);
        },
        end: () => {
          cell.style.transform = ''; cell.style.pointerEvents = ''; ['position', 'left', 'top', 'width', 'height', 'margin'].forEach((k) => { cell.style[k] = ''; });
          cell.classList.remove('dragging'); box.classList.remove('sorting');
          const id = cell.dataset.id; const to = tgt && tgt.dataset.id; const z = side;
          const dest = before;
          gap.remove(); gap = null; if (home) home.remove(); home = null; unlinkMode(); hover = null; box.classList.remove('linking'); recount(true);
          let ls = pruneLinks((links || []).map((l) => l.filter((x) => x !== id)), ids);
          const order = ids.filter((x) => x !== id);
          if (to) {
            const tl = linkOf(ls, to) || [to];
            if (tl.length >= 3) { toast(T('3 exercices maximum')); return; }
            order.splice(order.indexOf(to) + (z === 'right' ? 1 : 0), 0, id);
            ls = ls.filter((l) => !l.includes(to)).concat([order.filter((x) => tl.includes(x) || x === id)]);
          } else {
            if (dest === undefined || (alone && dest === origin)) return;   // reposée à sa place : rien ne change
            const first = dest ? [...dest.querySelectorAll('.lkcell')].find((c) => c !== cell) : null;
            const fid = first && first.dataset.id;
            if (fid && fid !== id) { const bl = linkOf(ls, fid); order.splice(order.indexOf(bl ? order.find((x) => bl.includes(x)) : fid), 0, id); } else order.push(id);
          }
          opts.onChange(order, pruneLinks(ls, order));
        },
      });
    });
    return box;
  }
  /* Barre entre deux exercices voisins a et b : « Lier », la chaîne (toucher : « Délier ici »), ou la limite de 3. */
  function linkBar(links, ids, a, b, set) {
    const la = linkOf(links, a);
    if (la && la.includes(b)) {
      return h('div', { class: 'lkbar on' }, h('button', { type: 'button', class: 'lk-chain', 'aria-label': T('Délier {0} et {1}', dn(getEx(a)), dn(getEx(b))),
        onclick: () => actionSheet(T('{0} et {1}', dn(getEx(a)), dn(getEx(b))), [{ icon: 'link', label: T('Délier ici'), run: () => {
          const old = links;
          set(unlinkAt(links, a, b));
          toast(T('{0} et {1} ne sont plus liés', dn(getEx(a)), dn(getEx(b))), { ms: 6000, action: () => set(old) });
        } }]) }, icon('link')));
    }
    const nl = linkPair(links, ids, a, b);
    return h('div', { class: 'lkbar' }, nl ? h('button', { type: 'button', class: 'lk-add', 'aria-label': T('Lier {0} et {1}', dn(getEx(a)), dn(getEx(b))), onclick: () => set(nl) }, icon('link'), h('span', { text: T('Lier') }))
      : h('button', { type: 'button', class: 'lk-add', disabled: true }, h('span', { text: T('3 exercices maximum') })));
  }
  /* En-tête d'une liaison, posé sur son premier exercice. */
  const linkHead = (l) => h('div', { class: 'lk-head' }, icon('link'), h('span', { text: T('Enchaînement · {0}', plural(l.length, 'exercice', 'exercices')) }));
  /* Un exercice retiré d'une journée sort aussi de ses liaisons et des exercices passés (contrat 5). */
  function dropFromLinks(d) {
    if (d.skip) { d.skip = d.skip.filter((x) => d.order.includes(x)); if (!d.skip.length) delete d.skip; }
    if (d.links) { d.links = d.links.map((l) => l.filter((x) => d.order.includes(x))).filter((l) => l.length >= 2); if (!d.links.length) delete d.links; }
  }
  /* 0.10.0 : minuteur de repos. Démarre après « Valider » si la séance du jour l'a allumé ; bandeau fin en bas,
     la saisie reste utilisable. Ni son, ni vibration, ni notification. */
  const REST_DEF = 90;
  function restFor(dayK, exId) {
    const d = S.days[dayK];
    for (const pid of (d && d.src) || []) {
      const p = S.plans.find((x) => x.id === pid);
      const it = p && p.timer && p.items.find((x) => x.ex === exId);
      if (it) return it.rest || REST_DEF;
    }
    return null;
  }
  let restEl = null; let restT = null;
  function stopRest() { if (restT) clearInterval(restT.iv); restT = null; if (restEl) restEl.hidden = true; document.body.classList.remove('resting'); }
  function startRest(sec) {
    if (!restEl) {
      const left = h('b', { class: 'rt-left' }); const bar = h('i', { class: 'rt-bar' });
      restEl = h('div', { class: 'rtimer', role: 'timer', hidden: true },
        h('span', { class: 'kicker', text: T('Repos') }), left,
        h('button', { type: 'button', class: 'rt-b', text: T('+15 s'), onclick: () => { if (restT) { restT.end += 15000; restT.total += 15000; paintRest(); } } }),
        h('button', { type: 'button', class: 'rt-b', text: T('Terminer'), onclick: stopRest }), bar);
      restEl.left = left; restEl.bar = bar;
      document.body.append(restEl);
    }
    if (restT) clearInterval(restT.iv);
    restT = { end: Date.now() + sec * 1000, total: sec * 1000 };
    restT.iv = setInterval(paintRest, 250);
    restEl.hidden = false; document.body.classList.add('resting');
    paintRest();
  }
  function paintRest() {
    if (!restT) return;
    const ms = restT.end - Date.now();
    if (ms <= 0) { stopRest(); return; }
    const t = mmss(Math.ceil(ms / 1000));
    restEl.left.textContent = t;
    restEl.setAttribute('aria-label', T('Repos : {0} restant', t));
    restEl.bar.style.width = (100 * ms / restT.total).toFixed(1) + '%';
  }
  const restAfter = (dayK, exId) => { const r = restFor(dayK, exId); if (r) startRest(r); };
  let navEl = null;
  /* 0.8.8 : barre pleine largeur, 4 onglets, le texte sous chaque icône. Plus de « + » : « Créer une séance » est en haut de Séances. */
  function navPill() {
    const it = (view, ic, label) => h('button', { type: 'button', class: 'nv', 'data-view': view, onclick: () => tabGo(view) }, icon(ic), h('span', { text: label }));
    return h('nav', { class: 'tabbar', 'aria-label': T('Navigation principale') },
      it('home', 'home', T('Aujourd’hui')), it('seances', 'list', T('Séances')),
      it('library', 'dumbbell', T('Exercices')), it('progress', 'trend', T('Progrès')));
  }
  function syncNav(entry) {
    const tabbed = isTabEntry(entry);
    app().classList.toggle('has-nav', tabbed);
    if (!navEl) { navEl = navPill(); document.body.append(navEl); }
    navEl.classList.toggle('off', !tabbed);
    navEl.inert = !tabbed;
    navEl.querySelectorAll('.nv[data-view]').forEach((b) => {
      const on = tabbed && b.dataset.view === entry.view;
      b.classList.toggle('on', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
  }
  window.addEventListener('popstate', (ev) => {
    if (anatEl) { closeAnatEl(); const then = anatThen; anatThen = null; if (then) then(); return; }   // 0.14.0 : écran Anatomie
    const st = ev.state && typeof ev.state.i === 'number' ? ev.state : { i: 0, view: 'home', arg: null };
    const i = Math.max(0, st.i | 0);
    if (S.tabTo && i === 0) {   // arrivée sur la page de base après un changement d'onglet (tabGo)
      const entry = { view: S.tabTo.view, arg: S.tabTo.arg, ui: null }; S.tabTo = null;
      const anim = S.navAnim; S.navAnim = null;
      S.stack = [entry]; history.replaceState({ i: 0, view: entry.view, arg: entry.arg }, ''); render(entry, anim);
      return;
    }
    const cur = S.stack.length - 1;
    if (i < cur && guarded()) {
      // Balayage depuis le bord gauche avec une saisie en cours : on reste et on demande.
      const top = S.stack[cur];
      S.stack = S.stack.slice(0, i + 1).concat([top]);
      history.pushState({ i: i + 1, view: top.view, arg: top.arg }, '');
      S.navAnim = null;
      askLeave(() => history.back());
      return;
    }
    const anim = S.navAnim; S.navAnim = null;
    if (i < S.stack.length) {
      S.stack.length = i + 1;
    } else {
      snapshot();
      while (S.stack.length < i) S.stack.push({ view: 'home', arg: null, ui: null });
      S.stack.push({ view: st.view || 'home', arg: st.arg == null ? null : st.arg, ui: null });
    }
    render(S.stack[S.stack.length - 1], anim);
  });

  /* ---------- matériel (0.8.1) ----------
     La base ne dit pas avec quoi se fait un exercice : on le déduit de son nom anglais. */
  const EQUIP = [
    ['pdc', 'Poids du corps'], ['halteres', 'Haltères'], ['barre', 'Barre'], ['ez', 'Barre EZ'], ['kettlebell', 'Kettlebell'],
    ['machine', 'Machine'], ['poulie', 'Poulie'], ['elastique', 'Élastique'], ['smith', 'Smith machine'], ['ballon', 'Médecine-ball, swiss ball'],
    ['trx', 'TRX, anneaux, sangles'], ['autre', 'Autre matériel'],
  ];
  const EQ_RULES = [
    ['smith', /\bsmith\b/],
    ['kettlebell', /kettlebell|\bkb\b/],
    ['halteres', /dumbbell|\bdb\b/],
    ['ez', /\bez\b|ez[- ]?bar|ez[- ]?curl|cambered/],
    ['trx', /suspend|suspension|\btrx\b|\bstraps?\b|\brings?\b|gymnastic ring/],
    ['elastique', /\bbands?\b|\bbanded\b|resistance band|elastic|mini band/],
    ['poulie', /cable|pulley|rope attachment|pull[- ]?down|push[- ]?down|crossover|face pull|\bv[- ]bar\b/],
    ['barre', /barbell|trap bar|hex bar|landmine|\bclean\b|\bsnatch\b|\bjerk\b|olympic bar|\bthruster\b|good morning|deadlift|\brack\b/],
    ['machine', /lever|leverage|machine|\bsled\b|leg press|hack squat|leg extension|leg curl|calf press|pec deck|butterfly|assisted.*(?:pull|chin|dip)|seated row|chest press|hip adduction|hip abduction|t[- ]bar|glute ham|hyperextension|roman chair|preacher/],
    ['ballon', /medicine ball|med ball|weighted ball|stability ball|swiss ball|exercise ball|bosu|slam ball|\bball\b/],
    ['autre', /\btire\b|battling rope|rope climb|\broller\b|ab wheel|sandbag|\bplate\b|\bclub\b|\bmace\b|balance board|\bstep\b|\bbox\b|towel|\bbench\b(?!.*press)|\bchair\b|\bwall\b/],
  ];
  function eqOf(ex) {
    if (ex._eq) return ex._eq;
    const n = ex.key || skey(ex.name || '');
    let r = 'pdc';
    for (const [k, re] of EQ_RULES) if (re.test(n)) { r = k; break; }
    // banc, mur, chaise : l'exercice reste au poids du corps
    if (r === 'autre' && /\bbench\b|\bchair\b|\bwall\b|\bstep\b|\bbox\b|towel/.test(n) && !/\btire\b|rope|roller|wheel|sandbag|plate|club|mace|board/.test(n)) r = 'pdc';
    ex._eq = r;
    return r;
  }
  /* Unilatéral : un bras ou une jambe à la fois (exercices alternés compris), d'après le nom. */
  const UNI_RE = /one[- ]arm|one[- ]leg|one[- ]hand|single[- ]?(arm|leg|hand)|unilateral|alternat|\blunges?\b|split squat|bulgarian|step[- ]?ups?\b|pistol|\bone[- ]side/;
  const isUni = (ex) => UNI_RE.test(ex.key || '');
  /* À la maison : sans matériel de salle (poids du corps, élastiques, kettlebell). */
  const isHome = (ex) => ['pdc', 'elastique', 'kettlebell'].includes(eqOf(ex));
  const eqLabel = (k) => T((EQUIP.find((x) => x[0] === k) || EQUIP[EQUIP.length - 1])[1]);
  /* « Poids du corps » proposé seulement là où il a un sens (pompes, tractions, dips, gainage…). */
  // 0.18.0 : aussi là où le corps se déplace avec la charge (fentes, step-up, squats aux haltères, mollets debout, abdos lestés…),
  // pour finir une série dégressive sans charge. Pas sur machine, Smith ou poulie, ni assis, ni squat à la barre.
  const BW_MOVE = /lunge|step[- ]?ups?|split squat|bulgarian|pistol|\bsquats?\b|calf raises?|hyperextension|back extension|inverted row|burpee|jumps?\b|sit[- ]?ups?|crunch|leg raises?|knee raises?|\bv[- ]?ups?\b|russian twist|get[- ]?up/;
  const BW_NOT = /seated|sitting|\blever\b|curl|triceps|press|\bfly|(?<!inverted )\brow\b|lateral raise|front raise/;
  const bwMove = (ex) => {
    const n = ex.key || ''; const eq = eqOf(ex);
    if (!BW_MOVE.test(n) || BW_NOT.test(n) || eq === 'smith' || eq === 'poulie') return false;
    if (eq === 'machine') return /hyperextension|back extension/.test(n);
    return eq !== 'barre' || /lunge|step[- ]?up|split squat|bulgarian/.test(n);
  };
  const canBW = (ex) => !cardioKind(ex) && (eqOf(ex) === 'pdc' || /weighted (pull|chin|dip)|\bdips?\b|pull[- ]?ups?|chin[- ]?ups?|push[- ]?ups?|muscle[- ]?ups?/.test(ex.key || '') || bwMove(ex));

  function stepOf() { return 2.5; }   // − / + de l'accueil : 2,5 kg par appui
  const r2 = (v) => Math.round(v * 100) / 100;
  /* Dernière série enregistrée d'un exercice. */
  /* noWarm (0.10.0) : sans les séries d'échauffement (la charge de travail suit la dernière vraie série). */
  function lastOf(id, noWarm) {
    let best = null;
    for (const e of S.entries) if (e.exerciseId === id && !(noWarm && e.ty === 'e') && (!best || e.ts > best.ts || (e.ts === best.ts && (e.created || 0) > (best.created || 0)))) best = e;
    return best;
  }
  /* Enregistre une série de musculation et l'ajoute à la journée. vals : { w, r } ou { w, r, bw: 1, x }. */
  async function saveSet(ex, vals, ts) {
    const now = Date.now();
    const e = Object.assign({ id: uid(), exerciseId: ex.id, name: ex.name, ts: ts || now, created: now }, vals);
    const k = dayKey(e.ts);
    // 0.10.0 : repos réel = écart avec la série précédente du jour (moins de 30 min), modifiable ensuite.
    // 0.16.1 : seulement si la série d'avant est du même exercice (sinon c'est un changement d'exercice, pas un repos).
    if (!fin(e.rest)) { const prev = S.entries.filter((x) => x.ts < e.ts && dayKey(x.ts) === k).reduce((m, x) => (!m || x.ts > m.ts ? x : m), null); if (prev && prev.exerciseId === e.exerciseId && e.ts - prev.ts < 1800000) e.rest = Math.round((e.ts - prev.ts) / 1000); }
    if (!e.ty) delete e.ty;
    if (!e.calc) delete e.calc;
    S.entries.push(e);
    if (S.days[k] && !S.days[k].order.includes(ex.id)) S.days[k].order.push(ex.id);
    setSkip(k, ex.id, false);   // 0.8.7 : une série sur un exercice passé le remet dans la file
    // 0.8.7 (ticket 18, P12) : l'exercice en cours passe à un autre membre de la liaison : Valider attend la fin du passage.
    const l = S.days[k] && linkOf(S.days[k].links, ex.id);
    const nx = l && currentTodo(k);
    if (nx && nx !== ex.id && l.includes(nx)) { holdSaves(LK_MS); S.lkHop = { from: ex.id, to: nx, at: Date.now() }; }
    await saveUser();
    return e;
  }
  const LK_MS = 220;   // passage d'un exercice lié au suivant (design 0.8.7)
  /* Passage A -> B tout juste fait (pour cet exercice), lu une seule fois. */
  const takeHop = (from) => { const hp = S.lkHop; S.lkHop = null; return hp && hp.from === from && Date.now() - hp.at < 3000 ? hp : null; };
  /* Valeurs de départ d'une série : la série prévue, sinon la dernière faite, sinon 20 kg × 10. */
  function startVals(ex, planned) {
    if (planned && (planned.w !== '' || planned.r !== '')) {
      if (planned.bw) return { w: fin(planned.w) ? planned.w : 0, r: fin(planned.r) ? planned.r : 10, bw: true };
      if (fin(planned.w) && planned.w > 0) return { w: planned.w, r: fin(planned.r) && planned.r > 0 ? planned.r : 10, bw: false };
    }
    const l = lastOf(ex.id, true);
    // 0.10.0 : échauffement prévu sans charge : environ 50 % (8 reps) puis 70 % (5 reps) de la dernière charge, arrondi à 2,5 kg.
    if (planned && planned.ty === 'e' && !planned.bw && l && l.c !== 1 && !l.bw) return { w: Math.max(2.5, Math.round(l.w * (planned.r >= 8 ? 0.5 : 0.7) / 2.5) * 2.5), r: fin(planned.r) && planned.r > 0 ? planned.r : 8, bw: false };
    // 0.10.0 : série prévue sans charge : la charge monte si la règle « 2 pour 2 » est remplie (une fois par jour).
    const up = planned && !planned.bw && planned.ty !== 'e' && l && l.c !== 1 && !l.bw && dayKey(l.ts) < todayKey() ? progUp(ex.id, todayKey()) : 0;
    if (l && l.c !== 1) return l.bw ? { w: fin(l.x) ? l.x : 0, r: fin(planned && planned.r) ? planned.r : l.r, bw: true } : { w: r2(l.w + up), r: fin(planned && planned.r) && planned.r > 0 ? planned.r : l.r, bw: false };
    return { w: 20, r: fin(planned && planned.r) && planned.r > 0 ? planned.r : 10, bw: false };
  }
  const setLabel = (v) => (v.bw ? bwText(v.w) : fmtNum(v.w) + ' kg') + T(' × ') + fmtNum(v.r);
  function valsToEntry(v) {
    if (!v.bw) return v.w > 0 && v.r > 0 ? { ok: true, vals: { w: r2(v.w), r: v.r } } : { ok: false };
    const b = bwKg();
    if (!b) return { ok: false, noBw: true };
    const w = r2(b + v.w);
    return w > 0 && v.r > 0 ? { ok: true, vals: { w, r: v.r, bw: 1, x: r2(v.w) } } : { ok: false };
  }

  /* 0.10.0 : type de série. Case « Série » à gauche du poids : le numéro de la série du jour, ou la lettre du type. */
  const TY_INFO = { '': [T('Normale'), T('Compte dans le volume et la force estimée')], e: [T('Échauffement'), T('Pas comptée dans le volume ni la force estimée')],
    d: [T('Dégressive'), T('Moins lourd, enchaînée sans repos juste après la série d’avant')], x: [T('Échec'), T('Menée jusqu’à ne plus pouvoir faire une répétition')] };
  const TY_LET = { e: T('É'), d: T('D'), x: T('X') };
  function pickSetType(cur, n, onPick) {
    bottomSheet((box, close) => {
      box.append(h('h2', { class: 'bs-title', text: T('Type de série') }));
      const list = h('div', { class: 'tyopts', role: 'menu', 'aria-label': T('Type de série') });
      for (const k of ['', 'e', 'd', 'x']) {
        list.append(h('button', { type: 'button', class: 'tyopt' + (k === cur ? ' on' : ''), role: 'menuitemradio', 'aria-checked': String(k === cur), onclick: () => close(() => onPick(k)) },
          h('span', { class: 'tylt', text: k ? TY_LET[k] : String(n) }), h('span', { class: 'mt' }, h('b', { text: TY_INFO[k][0] }), h('span', { text: TY_INFO[k][1] })),
          h('span', { class: 'rad' }, k === cur ? icon('check') : null)));
      }
      box.append(list, h('button', { type: 'button', class: 'btn ghost wide bs-cancel', text: T('Fermer'), onclick: () => close() }));
    });
  }
  /* st = { ty } ; n() = numéro de la série ; cls : classe de la case (bigbox ou qs) ; onChange : après un changement de type. */
  function typeBox(st, n, cls, onChange) {
    const val = h('b', { class: 'ty-v' });
    const btn = h('button', { type: 'button', class: cls + ' tybox', 'aria-haspopup': 'menu' }, h('span', { class: 'kicker', text: T('Série') }), h('span', { class: 'ty-row' }, val, h('span', { class: 'ty-chv', 'aria-hidden': 'true' }, icon('down'))));
    const paint = () => {
      val.textContent = st.ty ? TY_LET[st.ty] : String(n());
      val.classList.toggle('l', !!st.ty);
      btn.setAttribute('aria-label', T('Série {0}, type : {1}. Toucher pour changer.', n(), TY_INFO[st.ty || ''][0]));
    };
    btn.addEventListener('click', () => pickSetType(st.ty || '', n(), (k) => { st.ty = k; paint(); onChange(); }));
    paint(); btn.paint = paint;
    return btn;
  }
  /* Record de charge : plus lourd que toutes les séries précédentes de l'exercice (comme recordDays). */
  function isRecord(e) {
    if (!isLift(e)) return false;
    let prev = -1;
    for (const x of S.entries) if (x !== e && x.exerciseId === e.exerciseId && isLift(x) && (x.ts < e.ts || (x.ts === e.ts && (x.created || 0) < (e.created || 0)))) prev = Math.max(prev, x.w);
    return prev >= 0 && e.w > prev;
  }
  const recBadge = () => h('span', { class: 'rec', text: T('Record') });
  /* Calcul tapé dans la case du poids : la police rétrécit (16 px au plus petit), puis le texte défile dans la case. */
  const calcCls = (t) => (t.length > 12 ? 's16' : t.length > 9 ? 's20' : t.length > 6 ? 's26' : '');

  /* ---------- accueil ---------- */
  function lastEntry() {
    let best = null;
    for (const e of S.entries) if (!best || (e.created || e.ts) > (best.created || best.ts)) best = e;
    return best;
  }
  function viewHome() {
    materialize(todayKey());   // séance programmée pour aujourd'hui
    const wrap = h('main', { class: 'home' });
    const tk = todayKey();
    // 0.8.8 : seulement ce qu'il faut faire maintenant (DECISIONS 0.8.8) : carte « En cours », puis « Prévu aujourd'hui ».
    // Logo en haut à gauche (gardé à la demande du propriétaire, 0.8.8).
    wrap.append(h('header', { class: 'bar' }, h('div', { class: 'wordmark' }, h('img', { src: 'icons/logo.svg', alt: '', width: '36', height: '36' }),
      h('h1', { class: 'wm' }, 'Work', h('span', { text: 'Log' }))),
    h('button', { type: 'button', class: 'iconbtn gearbtn' + (driveBad() ? ' bad' : ''), 'aria-label': driveBad() ? T('Réglages, une sauvegarde a échoué') : T('Réglages'), onclick: () => go('settings') }, icon('gear'))),
    h('p', { class: 'kicker today-date', text: cap(fDayLong.format(keyDate(tk))) }));
    // 0.9.0 (maquette B) : la semaine en une ligne. 0.10.0 : toucher un jour ouvre le calendrier sur ce jour.
    wrap.append(weekStrip(tk));
    const again = () => { snapshot(); render(S.stack[S.stack.length - 1]); };
    if (cycleOver()) wrap.append(cycleCard(again));   // 0.10.0
    const d = S.days[tk];
    const planned = d && !d.hidden && dayOrder(tk).length > 0;

    // 1. En cours : noter la série sans quitter l'accueil
    const curId = currentTodo(tk);
    const last = lastEntry();
    const qid = curId || (last ? last.exerciseId : null);
    if (qid) wrap.append(quickCard(getEx(qid, last && last.exerciseId === qid ? last.name : null), !!curId, again));

    // 2. Prévu aujourd'hui : une ligne par séance. « Commencer » ouvre directement le premier mouvement.
    if (planned) {
      const done = new Set(dayEntries(tk).map((e) => e.exerciseId));
      const skip = d.skip || [];
      const rows = dayGroups(tk).map((g) => {
        const k = g.ids.filter((id) => done.has(id) && !skip.includes(id)).length;
        const gg = GROUPS.get(g.main);
        const first = g.ids.find((id) => !done.has(id)) || g.ids[0];
        const sub = g.plan && isStretchPlan(g.plan) ? T('{0} · ≈ {1} min', plural(g.ids.length, 'mouvement', 'mouvements'), planMinutes(g.plan))
          : T('{0} sur {1} faits', k, g.ids.length);
        return h('div', { class: 'grow-row' },
          h('button', { type: 'button', class: 'row tall', onclick: () => go('session', tk) },
            sessIcon(g.plan ? planIcId(g.plan) : gg && Object.hasOwn(SESS_IC, gg.top) ? gg.top : 'mixte', 'in-row'),
            h('span', { class: 'row-t' }, h('b', { text: g.title }), h('span', { text: sub })),
            k ? icon('right') : null),
          k ? null : h('button', { type: 'button', class: 'pill vio', onclick: () => go('exercise', { id: first, day: tk }) }, T('Commencer')));
      });
      wrap.append(h('section', { class: 'sec-list' }, h('h2', { class: 'sec-h', text: T('Prévu aujourd’hui') }), h('div', { class: 'group' }, rows)));
    } else {
      wrap.append(h('section', { class: 'card empty-today' },
        h('strong', { text: T('Rien de prévu') }),
        h('p', { class: 'hint', text: T('Choisis une séance ou un exercice pour commencer.') }),
        h('button', { type: 'button', class: 'btn acc wide', onclick: () => tabGo('seances') }, T('Choisir une séance')),
        h('button', { type: 'button', class: 'btn ghost wide', onclick: () => tabGo('library') }, T('Choisir un exercice'))));
    }
    return wrap;
  }
  /* 0.9.0 (accueil B) : 7 pastilles du lundi au dimanche. Jour fait = point de la couleur du groupe du premier exercice noté ;
     aujourd'hui en jaune ; jour à venir avec une séance prévue = point gris. Lecture seule. */
  function weekStrip(tk) {
    const m = keyDate(tk); m.setDate(m.getDate() - wdOf(tk));
    const short = WD('narrow'); const long = WD('long');
    return h('div', { class: 'wk7', role: 'group', 'aria-label': T('Semaine') }, [0, 1, 2, 3, 4, 5, 6].map((i) => {
      const dt = new Date(m.getFullYear(), m.getMonth(), m.getDate() + i, 12); const k = dayKey(dt.getTime());
      const es = k <= tk ? dayEntries(k) : [];
      const dd = S.days[k];
      const plan = k > tk && ((dd && !dd.hidden && dayOrder(k).length > 0) || pendingFor(k).length > 0);
      let col = null;
      if (es.length) { const g = GROUPS.get(getEx(es[0].exerciseId).leaf); col = icColor(g && Object.hasOwn(SESS_IC, g.top) ? g.top : 'mixte'); }
      const state = es.length ? T('séance faite') : plan ? T('séance prévue') : '';
      return h('button', { type: 'button', class: 'wd' + (k === tk ? ' today' : '') + (es.length ? ' done' : plan ? ' plan' : ''), onclick: () => { S.progTab = 'cal'; tabGo('progress', { day: k }); },
        'aria-label': [long[i] + ' ' + dt.getDate(), k === tk ? T('aujourd’hui') : '', state].filter(Boolean).join(', ') },
      h('span', { text: short[i] }), h('b', { text: String(dt.getDate()) }), h('i', { style: col && k !== tk ? { background: col } : null }));
    }));
  }
  /* 0.8.7 : contenu d'une ligne « Série enregistrée ». Avec copy : la partie gauche est un bouton qui recopie
     la série dans les cases (copy() rend false s'il n'y a rien à recopier) ; « Annuler » reste à part. */
  /* 0.8.8 : « Annuler » passe dans le message de 5 s ; la ligne garde la recopie (toucher) et le crayon « Modifier »
     (corriger ou supprimer cette série, sans en créer une nouvelle). */
  function savedRow(text, undo, copy, e, afterEdit) {
    toast(T('Série enregistrée'), { action: undo, ms: 5000, sticky: true });
    const edit = e ? h('button', { type: 'button', class: 'editbtn', 'aria-label': T('Modifier la série ') + entryText(e),
      onclick: () => { if (S.entries.includes(e)) editEntry(e, afterEdit); } }, icon('edit'), h('span', { text: T('Modifier') })) : null;
    const cut = text.indexOf(' · ');   // « Série 2 enregistrée » en petit, « 80 kg × 10 » ou « 25 s » en grand, sur une ligne
    const rb = e && isRecord(e) ? recBadge() : null;   // 0.10.0 : record de charge battu, sans rien bloquer
    // 0.11.0 : le badge suit le poids sur sa ligne (avant : à part, il recouvrait le texte)
    const lines = h('span', { class: 'cl-t' }, h('small', {}, icon('check'), h('span', { class: 'cl-s', text: cut < 0 ? text : text.slice(0, cut) })),
      cut < 0 ? rb : h('span', { class: 'cl-b' }, h('b', { text: text.slice(cut + 3) }), rb));
    if (!copy) return [h('span', { class: 'copyline' }, lines), edit];
    const go = h('span', { class: 'go' }, icon('copy'));
    return [h('button', { type: 'button', class: 'copyline', 'aria-label': T('Recopier la série ') + text + (rb ? ', ' + T('Record') : ''), onclick: (ev) => { if (copy()) { ev.currentTarget.classList.add('copied'); go.replaceChildren(h('span', { text: T('Recopié · à valider') })); } } },
      lines, go), edit];
  }
  /* Carte « À faire maintenant » / « Reprendre » : − / + sur le poids et les répétitions, puis « Valider ». */
  function quickCard(ex, isTodo, after) {
    const tk = todayKey();
    const plan = isTodo && S.days[tk] ? S.days[tk].plan[ex.id] : null;
    const ps = planState(plan, dayEntries(tk).filter((e) => e.exerciseId === ex.id));
    const np = ps.left[0] || null;
    const st = { ty: np && SET_TYPES.includes(np.ty) ? np.ty : '' };
    const subTxt = () => (kind && !ps.of ? '' : st.ty === 'e' ? T('Échauffement') : T('Série {0}', ps.done + 1) + (ps.of ? ' / ' + ps.of : ''));
    const qhSub = h('span', { class: 'qh-sub' });
    const kind = cardioKind(ex);
    const card = h('section', { class: 'quick' });
    const open = () => go('exercise', isTodo ? { id: ex.id, day: tk } : ex.id);
    card.append(h('button', { type: 'button', class: 'quick-head', onclick: open }, thumb(ex),
      h('span', { class: 'qh-txt' }, h('span', { class: 'kicker acc', text: isTodo ? T('En cours') : T('Reprendre') }),
        h('strong', { text: dn(ex) }), qhSub),
      icon('right')));
    qhSub.textContent = subTxt();
    const hsLine = (copy) => {
      const hs = S.homeSaved; S.homeSaved = null;
      const e = hs && S.entries.find((x) => x.id === hs.id);
      return e ? h('div', { class: 'saved-line', role: 'status' }, ...savedRow(hs.text,
        () => { S.entries = S.entries.filter((x) => x.id !== hs.id); saveUser(); after(); }, copy && e.exerciseId === ex.id ? () => S.entries.includes(e) && copy(e) : null, e, after)) : null;
    };
    // 0.8.7 : « Passer » sous Valider (maquette 04).
    const passBtn = () => h('button', { type: 'button', class: 'linkbtn pass', onclick: () => passEx(tk, ex.id, after, after) }, h('span', { text: T('Passer à l’exercice suivant') }), icon('skip'));
    if (kind || ex.missing) {
      const q = isTodo && !ex.missing ? plannedNext(tk, ex.id) : null;
      if (q) {
        card.append(h('p', { class: 'qh-plan', text: T('Prévu : {0}', q.text) }),
          h('button', { type: 'button', class: 'btn acc wide', onclick: onceClick(async () => {
            const e = await saveSet(ex, q.vals, Date.now());
            S.homeSaved = { id: e.id, text: T('Série enregistrée · {0}', entryText(e)) };
            after();
          }) }, icon('check'), T('Valider la série')),
          h('button', { type: 'button', class: 'btn ghost wide', onclick: open }, T('Ouvrir l’exercice')));
      } else card.append(h('button', { type: 'button', class: 'btn acc wide', onclick: open }, T('Ouvrir l’exercice')));
      if (isTodo && canPass(tk, ex.id)) card.append(passBtn());
      // Pas de cases ici : la recopie ouvre la fiche, cases remplies.
      const l = hsLine(ex.missing ? null : (e) => { S.copyFrom = e; open(); }); if (l) card.append(l);
      return card;
    }
    const v = startVals(ex, np);
    v.calc = '';   // 0.10.0 : calcul tapé pour le poids, gardé avec la série
    const step = stepOf(ex);
    const out = {};
    const stepper = (key, label, inc, fmt) => {
      // Le chiffre se touche pour le taper au clavier (le poids accepte un calcul : 20+2,5+2,5).
      const val = h('button', { type: 'button', class: 'qs-v', 'aria-label': T('{0} : toucher pour taper une valeur', label) });
      const res = h('span', { class: 'qs-res' });
      // 0.10.0 : un calcul reste écrit dans la case (police réduite, puis défilement) ; le résultat jaune dessous.
      const paint = () => {
        const c = key === 'w' && v.calc && !v.bw ? v.calc : '';
        val.className = 'qs-v' + (c ? ' calc ' + calcCls(c) : '');
        val.replaceChildren(c ? h('span', { class: 'wscroll' }, h('span', { text: c })) : fmt(v[key]));
        res.textContent = c ? '= ' + fmtNum(v.w) + ' kg' : '';
      };
      val.addEventListener('click', () => {
        const inp = key === 'w' ? calcInput({ 'aria-label': label }, true) : h('input', { class: 'field', type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': label });
        inp.classList.add('qs-in');
        inp.value = key === 'w' && v.bw ? (v.w ? (v.w < 0 ? '-' : '+') + fmtIn(Math.abs(v.w)) : '') : key === 'w' && v.calc ? v.calc : fmtIn(v[key]);
        if (key === 'w') { const f = () => { const c = calcCls(inp.value); inp.style.fontSize = c ? c.slice(1) + 'px' : ''; }; inp.addEventListener('input', f); f(); }
        val.replaceWith(inp);
        inp.focus();
        try { inp.select(); } catch (e) { /* ignoré */ }
        // 0.8.8 : le clavier (et la barre de calcul) ne cachent pas les chiffres : la carte remonte au-dessus.
        document.body.classList.add('kb-open');   // place sous la page pour pouvoir la remonter même si elle est courte
        const reveal = () => { if (inp.isConnected) inp.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' }); };
        setTimeout(reveal, 350);
        if (window.visualViewport) window.visualViewport.addEventListener('resize', reveal, { once: true });
        let done = false;
        const finish = () => {
          if (done) return; done = true;
          document.body.classList.remove('kb-open');
          const t = inp.value.trim();
          const n = key === 'w' ? (t === '' && v.bw ? 0 : calcEval(t)) : parseNum(t);
          const ok = Number.isFinite(n) && (key === 'r' ? Number.isInteger(n) && n > 0 : v.bw || n > 0);
          if (ok) v[key] = r2(n);
          if (ok && key === 'w') v.calc = OPS.test(t.replace(/^[-−+]/, '')) ? t : '';
          inp.replaceWith(val); paint();
        };
        inp.addEventListener('blur', () => setTimeout(finish, 0));
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
      });
      paint(); out[key] = paint;
      return h('div', { class: 'qs' }, h('span', { class: 'kicker', text: label }), h('div', { class: 'qs-row' }, val), res);
    };
    card.append(h('div', { class: 'qs-wrap three' }, typeBox(st, () => dayEntries(tk).filter((e) => e.exerciseId === ex.id && e.c !== 1 && !e.ty).length + 1, 'qs', () => { qhSub.textContent = subTxt(); }),
      stepper('w', v.bw ? T('Lest (kg)') : T('Poids (kg)'), step, (x) => (v.bw ? (x > 0 ? '+' : x < 0 ? '−' : '') + fmtNum(Math.abs(x)) : fmtNum(x))),
      stepper('r', T('Répétitions'), 1, (x) => fmtNum(x))));
    card.append(h('button', { type: 'button', class: 'btn acc wide', onclick: onceClick(async () => {
      let r = valsToEntry(v);
      if (r.noBw) { if (!(await askBodyWeight())) return; r = valsToEntry(v); }
      if (!r.ok) { toast(T('Poids ou répétitions invalides.')); return; }
      if (st.ty) r.vals.ty = st.ty;
      if (v.calc && !v.bw) r.vals.calc = v.calc;
      const e = await saveSet(ex, r.vals);
      if (isTodo) restAfter(tk, ex.id);
      S.homeSaved = { id: e.id, text: T('Série enregistrée · {0}', entryText(e)) };   // confirmation dans la carte, après l'affichage
      after();
    }) }, icon('check'), T('Valider')));
    if (isTodo && canPass(tk, ex.id)) card.append(passBtn());
    // Confirmation de la série tout juste validée, avec « Annuler » (dans la carte, rien ne flotte).
    // 0.8.7 : un toucher sur la ligne remet ses valeurs dans les cases (rien n'est enregistré).
    const l = hsLine((e) => {
      if (!!e.bw !== !!v.bw) return false;
      v.w = e.bw ? (fin(e.x) ? e.x : 0) : e.w; v.r = e.r; v.calc = e.calc || ''; out.w(); out.r();
      card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash');
      return true;
    });
    if (l) card.append(l);
    return card;
  }
  async function shareFile(name, text, mime) {
    const file = new File([text], name, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      // Le fichier seul : un titre ou un texte serait partagé en plus, comme un second fichier texte « WorkLog ».
      try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    const url = URL.createObjectURL(file);
    const a = h('a', { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  }

  /* ---------- fiche exercice ---------- */
  const RANGES = [
    { k: '2s', label: T('2 semaines'), short: T('2 sem.'), days: 14 },
    { k: '1m', label: T('1 mois'), short: T('1 m'), days: 30.44 },
    { k: '3m', label: T('3 mois'), short: T('3 m'), days: 91.3 },
    { k: '6m', label: T('6 mois'), short: T('6 m'), days: 182.6 },
  ];
  const fmtLest = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + fmtNum(Math.abs(x));
  /* Date et heure lisibles : « Aujourd'hui · 18:42 », sinon « mar. 24 nov. · 18:42 ». */
  const whenText = (t) => (dayKey(t) === todayKey() ? T('Aujourd’hui') : cap(fDayShort.format(t))) + ' · ' + fTime.format(t);

  /* Carte « Série n » de la fiche exercice (0.8.1) : poids et répétitions au clavier (le poids accepte
     un calcul), poids du corps si l'exercice s'y prête, date et heure, « Valider ».
     Dans une séance avec des séries prévues : une fois toutes faites, la saisie se ferme et
     WorkLog propose l'exercice suivant (« Une série en plus » reste possible). */
  function serieCard(ex, ctx, onSaved) {
    const dayK = ctx.day || todayKey();
    const fixedDay = ctx.day && ctx.day !== todayKey() ? ctx.day : null;
    const plannedAll = () => (ctx.day && S.days[dayK] && S.days[dayK].plan[ex.id] && S.days[dayK].plan[ex.id].length ? S.days[dayK].plan[ex.id] : null);
    const daySets = () => dayEntries(dayK).filter((e) => e.exerciseId === ex.id);
    const doneN = () => daySets().length;
    const pst = () => planState(plannedAll(), daySets());   // 0.20.2 : seules les vraies séries font avancer l'exercice
    const over = () => { const q = pst(); return Math.max(0, q.done - q.of); };   // séries en plus déjà faites
    const nextPlanned = () => pst().left[0] || null;
    const bwOk = canBW(ex);
    // 0.8.2 : la même carte pour le cardio et les exercices tenus (étirements, gainage) : la durée en grand.
    const kind = cardioKind(ex);
    const KF = kind && kind !== 'hold' ? CARDIO[kind].fields : [];
    const startK = (pl) => {
      const l0 = lastOf(ex.id);
      const l = l0 && l0.c === 1 ? l0 : null;
      const o = { dur: pl && fin(pl.dur) && pl.dur > 0 ? pl.dur : l && l.dur > 0 ? l.dur : kind === 'hold' ? 30 : 1200 };
      for (const k of KF) o[k] = l && fin(l[k]) ? l[k] : '';
      return o;
    };
    let v = kind ? startK(nextPlanned()) : startVals(ex, nextPlanned());
    if (!kind && v.bw && !bwOk) v = { w: 20, r: v.r, bw: false };
    let extra = 0;          // séries non prévues autorisées (« Une série en plus »)
    let dt = null;          // heure choisie ; null = maintenant
    const baseDt = () => (fixedDay ? keyDate(fixedDay).getTime() + 18 * 3600000 + doneN() * 120000 : null);
    dt = baseDt();
    let lastSaved = null;
    const card = h('section', { class: 'serie' });
    const title = h('h2', {});
    const sub = h('span', { class: 'serie-sub' });
    const plannedLine = h('p', { class: 'serie-plan' });
    const msg = h('p', { class: 'form-msg', role: 'alert' });
    // Les deux champs
    const wIn = calcInput({ 'aria-label': T('Poids (kg)') });   // 0.12.2 : en quittant la case, le calcul devient son résultat (il reste gardé avec la série)
    wIn.classList.add('big-in');
    // 0.10.0 : type de la série (case « Série ») et calcul tapé, gardés avec la série.
    const plTy = () => { const np = nextPlanned(); return np && SET_TYPES.includes(np.ty) ? np.ty : ''; };
    const st = { ty: plTy() };
    let calcTxt = '';
    const tyBox = kind ? null : typeBox(st, () => dayEntries(dayK).filter((e) => e.exerciseId === ex.id && e.c !== 1 && !e.ty).length + 1, 'bigbox', () => paint());   // séries normales numérotées, comme la liste du bas
    const rIn = h('input', { class: 'field big-in', type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': T('Répétitions') });
    const wLab = h('span', { class: 'kicker' });
    const wUnit = h('span', { class: 'unit', text: 'kg' });
    const wPrev = h('span', { class: 'big-prev', 'aria-live': 'polite' });
    const box = (lab, inp, unit, prev) => h('label', { class: 'bigbox' }, lab, h('span', { class: 'bigrow' }, inp, unit), prev || null);
    // Champs du cardio et des exercices tenus
    const nIn = (label) => h('input', { class: 'field big-in', type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': label });
    const mIn = kind ? nIn(kind === 'hold' ? T('Durée en secondes') : T('Durée : minutes')) : null;
    // 0.8.9 : durée tenue centrée : le champ prend la largeur de son nombre, l'ensemble « 45 s » est centré.
    if (kind === 'hold') { const fit = () => { mIn.style.width = (Math.max(1, (mIn.value || mIn.placeholder || '').length) + 0.4) + 'ch'; }; mIn.fit = fit; mIn.addEventListener('input', fit); setTimeout(fit, 0); S.cleanups.push(() => mIn.removeEventListener('input', fit)); }
    const sIn = kind && kind !== 'hold' ? nIn(T('Durée : secondes')) : null;
    const kIns = {};
    let poolSeg = null;
    for (const k of KF) kIns[k] = h('input', { class: 'field', type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done', placeholder: CFIELD[k].ph, 'aria-label': CFIELD[k].label });
    const kAll = () => [mIn, sIn].concat(KF.map((k) => kIns[k])).filter(Boolean);
    // 0.10.0 (panneau 4) : valeurs calculées pendant la saisie (allure, vitesse, /500 m, /100 m, distance en natation).
    const calcd = h('div', { class: 'calcd', 'aria-live': 'polite' });
    const paintCalcd = () => {
      calcd.textContent = '';
      if (!kind || kind === 'hold') return;
      const r = readK(); const e = r.vals; const d = distOf(e); const sp = r.ok ? speedOf(e) : null;
      const cell = (l, v) => h('div', { class: 'cv' }, h('span', { class: 'kicker', text: l }), h('b', { text: v }));
      const out = [];
      if (kind === 'swim' && d) out.push(cell(T('Distance'), fmtNum(Math.round(d * 1000)) + ' m'));
      if (sp && kind === 'swim') out.push(cell(T('Allure'), mmss(e.dur / (d * 10)) + ' /100 m'));
      if (sp && kind === 'row') out.push(cell(T('Allure'), mmss(e.dur / (d * 2)) + ' /500 m'));
      if (sp && (kind === 'run' || kind === 'walk')) out.push(cell(T('Allure'), mmss(e.dur / d) + ' /km'));
      if (sp && kind !== 'swim') out.push(cell(T('Vitesse'), fmtNum(Math.round(sp * 10) / 10) + ' km/h'));
      if (out.length) calcd.append(h('p', { class: 'hint', text: T('Calculé') }), h('div', { class: 'cvs' }, ...out));
    };
    kAll().forEach((inp, i, a) => {
      inp.addEventListener('input', () => { msg.textContent = ''; paintCalcd(); });
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (a[i + 1]) a[i + 1].focus(); else inp.blur(); } });
    });
    if (KF.includes('pool')) {
      const btns = [25, 50].map((m) => h('button', { type: 'button', class: 'segb', text: m + ' m', onclick: () => { kIns.pool.value = kIns.pool.value === String(m) ? '' : String(m); poolSeg.paint(); paintCalcd(); } }));
      poolSeg = h('div', { class: 'kf' }, kick(CFIELD.pool.label), h('div', { class: 'seg seg-full pool', role: 'group', 'aria-label': CFIELD.pool.label }, ...btns));
      poolSeg.paint = () => btns.forEach((b, i) => b.setAttribute('aria-pressed', String(kIns.pool.value === String([25, 50][i]))));
    }
    const fillK = () => {
      if (kind === 'hold') { mIn.value = fmtIn(v.dur); if (mIn.fit) mIn.fit(); }
      else { mIn.value = String(Math.floor(v.dur / 60)); sIn.value = v.dur % 60 ? String(Math.round(v.dur % 60)) : ''; }
      for (const k of KF) kIns[k].value = fin(v[k]) ? fmtIn(v[k]) : '';
      if (poolSeg) poolSeg.paint();
      paintCalcd();
    };
    const readK = () => {
      let dur;
      if (kind === 'hold') { const t = mIn.value.trim(); const mm = /^(\d+):(\d{1,2})$/.exec(t); dur = mm ? Number(mm[1]) * 60 + Number(mm[2]) : parseNum(t); }
      else { const m = mIn.value.trim() ? parseNum(mIn.value) : 0; const s2 = sIn.value.trim() ? parseNum(sIn.value) : 0; dur = m >= 0 && s2 >= 0 ? m * 60 + s2 : NaN; }
      let ok = Number.isFinite(dur) && dur > 0;
      const out = { c: 1, dur: Math.round(dur) };
      for (const k of KF) { const t = kIns[k].value.trim(); if (!t) continue; const n = parseNum(t); if (n >= 0) out[k] = n; else ok = false; }
      return { ok, vals: out };
    };
    const fill = () => { if (kind) fillK(); else fillW(); };
    const fillW = () => {
      wIn.value = v.bw ? (v.w ? (v.w < 0 ? '-' : '+') + fmtIn(Math.abs(v.w)) : '') : fmtIn(v.w);
      rIn.value = fmtIn(v.r);
      wLab.textContent = v.bw ? T('Lest') : T('Poids');
      wIn.setAttribute('aria-label', wLab.textContent);
      wIn.placeholder = v.bw ? '0' : '';
      wPrev.textContent = '';
      calcTxt = ''; fit();
      if (tyBox) tyBox.paint();
    };
    const read = () => {
      const tw = wIn.value.trim();
      const w = tw === '' && v.bw ? 0 : calcEval(tw);
      const r = parseNum(rIn.value);
      return { w, r };
    };
    // Un calcul long (20+2,5+2,5) : le texte rétrécit pour rester entier dans la case.
    // 0.10.0 : au plus petit (16 px), le calcul défile dans la case ; elle ne s'élargit jamais. Le résultat jaune reste dessous.
    const fit = () => { const c = calcCls(wIn.value); wIn.style.fontSize = c ? c.slice(1) + 'px' : ''; wIn.closest('.bigbox')?.classList.toggle('has-calc', !!wPrev.textContent); };
    wIn.addEventListener('input', () => {
      const t = wIn.value.trim(); const isC = OPS.test(t.replace(/^[-−+]/, ''));
      const n = isC ? calcEval(t) : NaN;
      if (isC) calcTxt = t; else if (calcTxt && calcEval(calcTxt) !== parseNum(t)) calcTxt = '';   // « = » garde le calcul
      wPrev.textContent = '';   // 0.12.2 : plus de résultat jaune dessous : il est dans la case (en direct, puis définitif)
      fit(); msg.textContent = '';
    });
    wIn.addEventListener('blur', () => setTimeout(() => { fit(); wIn.scrollLeft = wIn.scrollWidth; }, 0));
    rIn.addEventListener('input', () => { msg.textContent = ''; });
    wIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); rIn.focus(); } });
    rIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); rIn.blur(); } });
    // Poids du corps (seulement si l'exercice s'y prête), date et heure
    const bwBtn = bwOk ? h('button', { type: 'button', class: 'mini-chip' }) : null;
    const dtText = h('span');
    const dtIn = h('input', { type: 'datetime-local', class: 'dt-over', 'aria-label': T('Date et heure de la série') });
    const dtChip = h('label', { class: 'mini-chip dtchip' }, icon('clock'), dtText, dtIn);
    function paintChips() {
      if (bwBtn) {
        bwBtn.textContent = '';
        bwBtn.append(icon('body'), h('span', { text: T('Poids du corps') + (v.bw && bwKg() ? ' · ' + fmtNum(bwKg()) + ' kg' : '') }));
        bwBtn.setAttribute('aria-pressed', String(!!v.bw));
      }
      const t = dt || Date.now();
      dtText.textContent = whenText(t);
      dtIn.value = toLocalInput(t);
    }
    if (bwBtn) bwBtn.addEventListener('click', async () => {
      if (!v.bw && !bwKg() && !(await askBodyWeight())) return;
      const cur = read();
      if (Number.isInteger(cur.r) && cur.r > 0) v.r = cur.r;
      v.bw = !v.bw;
      const l = lastOf(ex.id);
      v.w = v.bw ? (l && l.bw && fin(l.x) ? l.x : 0) : (l && !l.bw && l.c !== 1 ? l.w : 20);
      fill(); paintChips();
    });
    dtIn.addEventListener('change', () => { const t = new Date(dtIn.value).getTime(); dt = Number.isFinite(t) ? t : baseDt(); paintChips(); });
    // L'heure affichée suit l'horloge tant qu'on ne l'a pas changée.
    const tick = setInterval(() => { if (!dt) paintChips(); }, 20000);
    S.cleanups.push(() => clearInterval(tick));

    /* Confirmation dans la carte, sous le bouton : rien ne flotte par-dessus la page. */
    const savedLine = h('div', { class: 'saved-line', role: 'status', 'aria-live': 'polite' });
    function showSaved(e) {
      savedLine.textContent = '';
      if (!e) return;
      savedLine.append(...savedRow(e.ty === 'e' ? T('Échauffement enregistré · {0}', entryText(e)) : T('Série {0} enregistrée · {1}', pst().done, entryText(e)), () => {
        S.entries = S.entries.filter((x) => x.id !== e.id); saveUser();
        lastSaved = null; showSaved(null); st.ty = plTy(); paint(); onSaved();
      }, () => card.copy(e), e, () => { showSaved(null); paint(); onSaved(); }));
    }
    const lockedNow = () => { const p = plannedAll(); return !!p && !pst().left.length && over() >= extra; };
    const nextEx = () => { const id = currentTodo(dayK); return id && id !== ex.id ? id : null; };
    const goNext = (id) => replaceNow('exercise', { id, day: dayK }, 'fwd');
    const endBtns = () => {
      const id = nextEx();
      return id ? h('button', { type: 'button', class: 'btn acc wide big next', onclick: () => goNext(id) }, h('span', { class: 'nx' }, h('small', { text: T('Exercice suivant') }), h('b', { text: dn(getEx(id)) })), icon('right'))
        : h('button', { type: 'button', class: 'btn acc wide big', onclick: () => replaceNow('session', dayK, 'fwd') }, icon('check'), h('span', { text: T('Voir la séance terminée') }));
    };
    // Zone de saisie / zone « tout est fait »
    const entry = h('div', { class: 'serie-entry' });
    const doneBox = h('div', { class: 'serie-done' });
    const lkBox = h('div');   // 0.8.7 : pastilles de l'enchaînement (journée)
    function paint() {
      const { done: n, of, left } = pst();
      const p = plannedAll();
      const locked = lockedNow();
      const more = !locked && !!p && !left.length;   // 0.8.7 : série en plus, après les séries prévues
      title.textContent = locked ? T('Séries prévues faites') : st.ty === 'e' ? T('Échauffement') : left.length ? T('Série {0} sur {1}', n + 1, of) : more ? T('Série en plus · {0}', n + 1) : T('Série {0}', n + 1);
      sub.textContent = locked ? '' : n ? plural(n, 'déjà faite', 'déjà faites') : fixedDay ? cap(fDayLong.format(keyDate(fixedDay))) : T('Première série du jour');
      const np = left[0];
      plannedLine.hidden = !np || locked || (np.ty === 'e') !== (st.ty === 'e');   // échauffement ajouté : la série prévue attend
      if (np) plannedLine.textContent = T('Prévu : {0}', plannedText(np));
      entry.hidden = locked;
      doneBox.hidden = !locked;
      multiLink.hidden = locked;
      backLink.hidden = !more;
      passLink.hidden = locked || more || !ctx.day || !canPass(dayK, ex.id);
      lkBox.textContent = '';
      const pills = ctx.day ? linkPills(dayK, ex.id) : null;
      if (pills) lkBox.append(pills);
      if (tyBox) tyBox.paint();
      if (locked) {
        doneBox.textContent = '';
        doneBox.append(h('p', { class: 'done-t' }, icon('check'), h('span', { text: plural(of, 'série prévue faite', 'séries prévues faites') + T(' pour cet exercice.') })),
          endBtns(),
          h('button', { type: 'button', class: 'linkbtn', onclick: () => { extra++; paint(); (kind ? mIn : wIn).focus(); } }, icon('plus'), h('span', { text: T('Ajouter une série') })));
      }
      paintChips();
    }
    async function saveK() {
      msg.textContent = '';
      if (lockedNow()) return true;
      const r = readK();
      if (!r.ok) { msg.textContent = kind === 'hold' ? T('Durée : un nombre de secondes.') : T('Durée obligatoire ; les autres valeurs doivent être des nombres.'); return false; }
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      const e = await saveSet(ex, r.vals, dt || Date.now());
      lastSaved = e;
      v = { dur: r.vals.dur };
      for (const k of KF) v[k] = fin(r.vals[k]) ? r.vals[k] : '';
      if (fixedDay) dt = baseDt(); else dt = null;
      const np = nextPlanned();
      if (np && fin(np.dur) && np.dur > 0) v.dur = np.dur;
      fill();
      showSaved(e);
      paint();
      onSaved();
      if (!hopNext()) afterAll();
      return true;
    }
    async function save() {
      if (kind) return saveK();
      msg.textContent = '';
      if (lockedNow()) return true;
      const cur = read();
      const vals = { w: cur.w, r: cur.r, bw: v.bw };
      if (!(Number.isInteger(cur.r) && cur.r > 0) || !Number.isFinite(cur.w) || (!v.bw && cur.w <= 0)) {
        msg.textContent = T('Poids : un nombre positif (au poids du corps, le total doit rester positif). Répétitions : un nombre entier.');
        return false;
      }
      const r = valsToEntry(vals);
      if (r.noBw) { if (!(await askBodyWeight())) return false; return save(); }
      if (!r.ok) { msg.textContent = T('Poids : un nombre positif (au poids du corps, le total doit rester positif). Répétitions : un nombre entier.'); return false; }
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      if (st.ty) r.vals.ty = st.ty;
      if (calcTxt && calcEval(calcTxt) === cur.w) r.vals.calc = calcTxt;
      const e = await saveSet(ex, r.vals, dt || Date.now());
      if (!fixedDay) restAfter(dayK, ex.id);
      lastSaved = e;
      v.w = cur.w; v.r = cur.r;
      st.ty = plTy();
      if (fixedDay) dt = baseDt(); else dt = null;
      const np = nextPlanned();
      if (np) { const nv = startVals(ex, np); if (!!nv.bw === !!v.bw) { v.w = nv.w; v.r = nv.r; } }
      fill();
      showSaved(e);
      paint();
      onSaved();
      if (!hopNext()) afterAll();
      return true;
    }
    // 0.8.7 (ticket 18) : exercice lié : la fiche passe seule au suivant de la liaison.
    function hopNext() {
      const hp = takeHop(ex.id);
      if (!hp || !ctx.day) return false;
      replaceNow('exercise', { id: hp.to, day: dayK }, reduceMotion() ? 'fade' : 'fwd');
      toast(T('À toi : {0}', dn(getEx(hp.to))));
      return true;
    }
    function afterAll() {
      // Toutes les séries prévues faites : on propose de passer à l'exercice suivant.
      const p = plannedAll();
      if (p && !extra && lockedNow()) {   // une série en plus ne repose pas la question
        const id = nextEx();
        bottomSheet((bx, close) => {
          bx.append(h('div', { class: 'bs-done' }, h('span', { class: 'bs-done-ic' }, icon('check')),
            h('h2', { class: 'bs-title', text: T('Toutes les séries prévues sont faites') }),
            h('p', { class: 'bs-note', text: id ? T('Passer à l’exercice suivant ?') : T('C’était le dernier exercice de la séance.') })),
          id ? h('button', { type: 'button', class: 'btn acc wide big', onclick: () => close(() => goNext(id)) }, h('span', { text: dn(getEx(id)) }), icon('right'))
            : h('button', { type: 'button', class: 'btn acc wide big', onclick: () => close(() => replaceNow('session', dayK, 'fwd')) }, h('span', { text: T('Voir la séance') })),
          h('button', { type: 'button', class: 'btn ghost wide', text: T('Rester ici'), onclick: () => close() }));
        });
      }
    }
    const multiLink = h('button', { type: 'button', class: 'linkbtn' }, icon('stack'), h('span', { text: T('Noter plusieurs séries') }));
    const backLink = h('button', { type: 'button', class: 'linkbtn', onclick: () => { extra = over(); paint(); } }, h('span', { text: T('Retour sans série en plus') }));
    const passLink = h('button', { type: 'button', class: 'linkbtn' }, h('span', { text: T('Passer à l’exercice suivant') }), icon('skip'));
    passLink.addEventListener('click', () => passEx(dayK, ex.id, () => { S.guard = null; const id = nextEx(); if (id) goNext(id); else replaceNow('session', dayK, 'fwd'); },
      () => { snapshot(); render(S.stack[S.stack.length - 1]); }));
    // Quitter avec des valeurs changées et pas validées : WorkLog demande.
    let base = '';
    const sig = () => (kind ? kAll().map((x) => x.value).join('|') : wIn.value + '|' + rIn.value);
    const guard = { dirty: () => !lockedNow() && sig() !== base, save, title: T('Valider cette série ?'), text: T('Tu as changé une série sans la valider.'), yes: T('Valider la série'), no: T('Ne pas valider') };
    const markBase = () => { base = sig(); };
    function openMulti(draft) {
      bottomSheet((bx, close, setCancel) => {
        const restore = () => { S.guard = guard; };
        const rest = pst().left;
        const form = buildForm(ex, { day: ctx.day, draft, planned: rest.length ? rest : null, arg: ctx.arg }, () => close(() => { restore(); paint(); onSaved(); }));
        form.classList.add('in-sheet');
        bx.classList.add('multi');
        bx.append(form);
        setCancel(restore);
      });
    }
    multiLink.addEventListener('click', () => openMulti(null));
    fill(); paint();
    const kick = (t) => h('span', { class: 'kicker', text: t });
    entry.append(
      kind === 'hold' ? h('div', { class: 'bigboxes one' }, box(kick(T('Durée')), mIn, h('span', { class: 'unit', text: 's' })))
        : kind ? h('div', { class: 'bigboxes' }, box(kick(T('Minutes')), mIn, h('span', { class: 'unit', text: 'min' })), box(kick(T('Secondes')), sIn, h('span', { class: 'unit', text: 's' })))
        : h('div', { class: 'bigboxes three' }, tyBox, box(wLab, wIn, wUnit, wPrev), box(kick(T('Reps')), rIn, null)),   // 0.12.2 : encadré étroit, le poids prend la place
      ...(KF.length ? [h('div', { class: 'kgrid' }, ...KF.map((k) => (k === 'pool' ? poolSeg : h('label', { class: 'kf' }, kick(CFIELD[k].label), kIns[k]))))] : []),
      calcd,
      h('div', { class: 'mini-chips' }, bwBtn, dtChip),
      msg,
      h('button', { type: 'button', class: 'btn acc wide big', onclick: onceClick(async () => { if (await save()) markBase(); }) }, icon('check'), h('span', { text: T('Valider la série') })),
      h('div', { class: 'serie-pass' }, passLink, backLink));
    card.append(h('div', { class: 'serie-head' }, title, sub), lkBox, plannedLine, entry, doneBox, savedLine, h('div', { class: 'serie-links' }, multiLink));
    markBase();
    S.guard = guard;
    card.setFrom = (src) => {
      if (kind) {
        if (!src || src.c !== 1 || !(src.dur > 0)) return;
        v = { dur: src.dur };
        for (const k of KF) v[k] = fin(src[k]) ? src[k] : '';
        fill(); paint();
        card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash');
        return;
      }
      const rv = rowVals(src); if (!rv) return;
      const bw = !!rv.bw && bwOk;
      v.bw = bw;
      v.w = bw ? (rv.neg ? -1 : 1) * (parseNum(rv.w) || 0) : parseNum(rv.w);
      v.r = parseNum(rv.r);
      st.ty = SET_TYPES.includes(src.ty) ? src.ty : '';   // 0.12.1 : le type de série est recopié aussi
      fill(); paint();
      if (!bw && src.calc && calcEval(src.calc) === v.w) { wIn.value = src.calc; wIn.dispatchEvent(new Event('input')); finishCalc(wIn); }
      card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash');
    };
    // 0.8.7 : recopier une série enregistrée dans les cases (rien n'est enregistré) ; série annulée ou supprimée : rien.
    // Toutes les séries prévues faites : la recopie ouvre une série en plus déjà remplie.
    card.copy = (e) => {
      if (!S.entries.some((x) => x.id === e.id)) return false;
      if (lockedNow()) extra = over() + 1;
      card.setFrom(e); return true;
    };
    card.openMulti = openMulti;
    // 0.8.8 : après une série corrigée (« Modifier »), les cases préremplies reprennent la série prévue ou la dernière série.
    card.refresh = () => {
      if (!kind && !(document.activeElement && card.contains(document.activeElement))) {
        const nv = startVals(ex, nextPlanned());
        if (!(nv.bw && !bwOk)) { v = nv; fill(); }
      }
      paint();
    };
    return card;
  }

  /* Muscle principal + un secondaire ; « … » déplie les autres. */
  /* 0.10.0 : avis sur l'exercice (planche validée) : « pas apprécié » ou « douloureux », un seul à la fois, décochable.
     Un nouveau programme évite ces exercices ; un programme existant propose de les remplacer. */
  const AVIS = { bof: T('Exercice pas apprécié'), mal: T('Exercice douloureux') };
  function avisBox(id) {
    const row = h('div', { class: 'pics', role: 'radiogroup', 'aria-label': T('Ton avis sur l’exercice') });
    const paint = () => {
      row.replaceChildren(...Object.entries(AVIS).map(([k, name]) => h('button', { type: 'button', class: 'pk' + (S.avis[id] === k ? '' : ' off'), role: 'radio', 'aria-checked': String(S.avis[id] === k),
        onclick: async () => {
          const on = S.avis[id] !== k;
          if (on) S.avis[id] = k; else delete S.avis[id];
          saveUser(); paint();
          // 0.10.0 : exercice présent dans des séances : WorkLog propose un remplaçant, à valider.
          const n = on ? S.plans.filter((p) => p.items.some((it) => it.ex === id)).length : 0;
          if (n && await confirmDialog({ title: T('Le remplacer dans tes séances ?'), text: T('Cet exercice est dans {0}. Tu choisis le remplaçant.', plural(n, 'séance', 'séances')), yes: T('Choisir'), no: T('Garder') })) {
            replaceSheet(id, [], (to) => { const m = replaceInPlans(id, to); saveUser(); toast(T('Remplacé dans {0}', plural(m, 'séance', 'séances'))); });
          }
        } },
      icon48('avis-' + k, 'pkic'), h('span', { text: name }))));
    };
    paint();
    return h('section', { class: 'card avis sec' }, h('span', { class: 'kicker', text: T('Ton avis') }), row,   // 0.11.0 : .sec = même écart que les autres blocs (il touchait « Dernière séance »)
      h('p', { class: 'hint', text: T('Un seul à la fois. Touche encore pour retirer. WorkLog évite cet exercice dans tes programmes.') }));
  }
  /* 0.10.0 : en haut de la fiche, chaque muscle dans la couleur de sa catégorie (principal plein, secondaires cerclés). */
  const mColor = (m) => { const g = GROUPS.get(LEAF_OF.get(m)); return g ? g.color : 'var(--lav)'; };
  function muscleChips(ex, secM) {
    const g = GROUPS.get(ex.top);
    // 0.14.0 : une étiquette touchée ouvre l'écran Anatomie sur ce muscle.
    const chip = (m, cls, c) => { const k = anatOf(m); return h(k ? 'button' : 'span', Object.assign({ class: 'mchip' + (cls || ''), style: { '--c': c || mColor(m) }, text: frMuscle(m) },
      k ? { type: 'button', 'aria-label': T('{0} : voir le muscle', frMuscle(m)), onclick: () => openAnat(anatTop(k), k) } : {})); };
    // 0.12.0 : exercice 3D : ses muscles précis, chacun dans la couleur de sa catégorie.
    const box = ex.pm && ex.pm.length ? h('div', { class: 'mchips' }, ex.pm.map((m) => chip(m, ' main')))
      : h('div', { class: 'mchips' }, chip(ex.p, ' main', g ? g.color : null));
    if (secM.length) box.append(chip(secM[0]));
    if (secM.length > 1) {
      const more = h('button', { type: 'button', class: 'mchip more', 'aria-expanded': 'false', 'aria-label': T('Voir les autres muscles secondaires ({0})', secM.length - 1), text: T('Voir plus') });
      const extra = secM.slice(1).map((m) => chip(m));
      more.addEventListener('click', () => {
        const open = more.getAttribute('aria-expanded') !== 'true';
        if (open) more.before(...extra); else extra.forEach((c) => c.remove());
        more.setAttribute('aria-expanded', String(open));
        more.textContent = open ? T('Voir moins') : T('Voir plus');
        more.setAttribute('aria-label', open ? T('Masquer les autres muscles secondaires') : T('Voir les autres muscles secondaires ({0})', secM.length - 1));
      });
      box.append(more);
    }
    // 0.16.0 : portions que les études ne départagent pas pour cet exercice.
    if (ex.wait) box.append(h('p', { class: 'mnote', text: T('Portions de ce muscle pas encore vérifiées pour cet exercice.') }));
    else if (ex.nd) box.append(h('p', { class: 'mnote', text: T('{0} : les études ne départagent pas ses portions dans cet exercice.', ex.nd.map((k) => frMuscle(PREC[k][0])).join(', ')) }));
    return box;
  }
  /* ---------- 0.14.0 : écran Anatomie ----------
     Couche posée par-dessus la page (la page d'en dessous, une séance en cours par exemple, ne bouge pas).
     Textes : Delavier + Neumann, sources dans worklog-tools/tools/muscles-zones/anatomie-0.14.0.json. [rôle, il sert à] */
  const ANAT = {
    delt: [T('Le muscle rond qui coiffe l’épaule. Il a trois parties : avant, côté et arrière.'), T('Lever le bras dans toutes les directions.')],
    deltA: [T('L’avant de l’épaule, attaché à la clavicule.'), T('Lever le bras devant soi et le tourner vers l’intérieur.')],
    deltM: [T('Le côté de l’épaule, au-dessus de l’os du bras.'), T('Lever le bras sur le côté.')],
    deltP: [T('L’arrière de l’épaule, attaché à l’omoplate.'), T('Ramener le bras en arrière et le tourner vers l’extérieur.')],
    cuff: [T('Quatre petits muscles autour de l’épaule, sous le deltoïde.'), T('Garder l’os du bras bien calé dans l’épaule et le faire tourner.')],
    supra: [T('Petit muscle sur le dessus de l’omoplate, sous le trapèze.'), T('Lancer le mouvement quand on lève le bras sur le côté.')],
    infra: [T('Muscles à l’arrière de l’omoplate.'), T('Tourner le bras vers l’extérieur.')],
    pec: [T('Le grand muscle en éventail de la poitrine.'), T('Pousser devant soi et serrer les bras l’un vers l’autre.')],
    pecClav: [T('Le haut de la poitrine, attaché à la clavicule.'), T('Pousser et lever le bras vers l’avant et vers le haut, comme au développé incliné.')],
    pecStern: [T('Le milieu de la poitrine, attaché au sternum et aux côtes.'), T('Serrer les bras devant soi et les ramener le long du corps.')],
    pecAbd: [T('Le bas de la poitrine, sous le faisceau sterno-costal.'), T('Ramener vers le bas un bras levé, comme aux dips ou au développé décliné.')],
    serr: [T('Muscle en dents de scie sur le côté des côtes, sous l’aisselle.'), T('Tenir l’omoplate contre les côtes quand on pousse, et la tourner vers le haut quand on lève le bras.')],
    trap: [T('Grand muscle en losange du haut du dos, du cou jusqu’au milieu du dos.'), T('Hausser, serrer et tourner les omoplates.')],
    trapSup: [T('Le haut du trapèze, entre le cou et l’épaule.'), T('Hausser les épaules et aider à lever le bras.')],
    trapMoy: [T('Le milieu du trapèze, entre les omoplates.'), T('Serrer les omoplates l’une vers l’autre.')],
    trapInf: [T('Le bas du trapèze, en pointe vers le milieu du dos.'), T('Tourner l’omoplate vers le haut quand on lève le bras au-dessus de la tête.')],
    rhomb: [T('Muscles sous le trapèze, entre la colonne et l’omoplate.'), T('Serrer les omoplates l’une vers l’autre.')],
    lat: [T('Le plus large muscle du dos, de la taille jusqu’au bras.'), T('Tirer le bras vers le bas et vers l’arrière, comme aux tractions et au rowing.')],
    grandRond: [T('Petit muscle sous l’aisselle, au bord de l’omoplate.'), T('Aider le grand dorsal à tirer le bras vers le bas et vers l’arrière.')],
    low: [T('Les muscles le long de la colonne, au bas du dos.'), T('Redresser le dos et le garder droit sous la charge.')],
    neck: [T('Les muscles du cou, devant, sur les côtés et derrière.'), T('Tenir la tête et la faire bouger.')],
    biceps: [T('Muscle à deux chefs à l’avant du bras.'), T('Plier le coude et tourner la paume vers le haut.')],
    bicLong: [T('Le chef extérieur du biceps, qui passe au-dessus de l’épaule.'), T('Plier le coude et tourner la paume vers le haut, avec le chef court.')],
    bicCourt: [T('Le chef intérieur du biceps, attaché à l’avant de l’épaule.'), T('Plier le coude et aider à lever le bras devant soi.')],
    brach: [T('Muscle sous le biceps, au bas du bras.'), T('Plier le coude. C’est le fléchisseur le plus profond.')],
    triceps: [T('Muscle à trois chefs à l’arrière du bras.'), T('Tendre le coude, pour pousser.')],
    triLong: [T('Le chef intérieur du triceps, attaché à l’omoplate.'), T('Tendre le coude et ramener le bras en arrière.')],
    triLat: [T('Le chef extérieur du triceps, bien visible sur le côté du bras.'), T('Tendre le coude.')],
    triMed: [T('Le chef profond du triceps, près du coude.'), T('Tendre le coude.')],
    forearm: [T('Les muscles de l’avant-bras, entre le coude et la main.'), T('Plier et tendre le poignet, et serrer la prise.')],
    brachio: [T('Muscle sur le dessus de l’avant-bras, côté pouce.'), T('Plier le coude, surtout main de profil, comme au curl marteau.')],
    flex: [T('Les muscles du côté paume de l’avant-bras.'), T('Plier le poignet et serrer les doigts.')],
    ext: [T('Les muscles du dos de l’avant-bras.'), T('Relever le poignet et ouvrir les doigts.')],
    abs: [T('Le muscle plat devant le ventre, du sternum au pubis.'), T('Enrouler le buste vers le bassin.')],
    obl: [T('Les muscles des flancs, sur les côtés du ventre.'), T('Tourner le buste et le pencher sur le côté.')],
    psoas: [T('Muscle profond qui relie le bas du dos au haut de la cuisse.'), T('Lever la cuisse vers le ventre.')],
    glute: [T('Le grand muscle des fesses.'), T('Tendre la hanche, pour se relever ou pousser le bassin en avant, et tourner la cuisse vers l’extérieur.')],
    moyFess: [T('Muscle sur le côté de la hanche, au-dessus du grand fessier.'), T('Écarter la jambe sur le côté.')],
    abd: [T('Les muscles du côté de la hanche : moyen et petit fessiers, tenseur du fascia lata.'), T('Écarter la jambe sur le côté.')],
    pir: [T('Petit muscle profond sous le grand fessier.'), T('Tourner la cuisse vers l’extérieur.')],
    tfl: [T('Petit muscle à l’avant et sur le côté de la hanche.'), T('Lever la cuisse vers l’avant et l’écarter sur le côté.')],
    add: [T('Les muscles de l’intérieur de la cuisse.'), T('Serrer les jambes l’une contre l’autre.')],
    grandAdd: [T('Le plus gros adducteur, à l’intérieur et à l’arrière de la cuisse.'), T('Serrer les jambes et aider à tendre la hanche.')],
    longAdd: [T('Adducteur à l’avant de l’intérieur de la cuisse.'), T('Serrer les jambes et aider à lever la cuisse.')],
    gracile: [T('Muscle long et fin à l’intérieur de la cuisse, de la hanche au genou.'), T('Serrer les jambes et aider à plier le genou.')],
    pectine: [T('Petit muscle en haut de l’intérieur de la cuisse, près de l’aine.'), T('Serrer les jambes et lever la cuisse.')],
    quad: [T('Le grand muscle à quatre chefs à l’avant de la cuisse.'), T('Tendre le genou, par exemple pour se relever d’un squat.')],
    droitFem: [T('Le chef du milieu du quadriceps, qui part du bassin.'), T('Tendre le genou et lever la cuisse.')],
    vasteLat: [T('Le chef extérieur du quadriceps.'), T('Tendre le genou.')],
    vasteMed: [T('Le chef intérieur du quadriceps, en goutte au-dessus du genou.'), T('Tendre le genou.')],
    ham: [T('Les muscles à l’arrière de la cuisse.'), T('Plier le genou et tendre la hanche.')],
    bicFem: [T('L’ischio-jambier extérieur, à l’arrière de la cuisse.'), T('Plier le genou, tendre la hanche et tourner la jambe vers l’extérieur.')],
    semi: [T('Les deux ischio-jambiers intérieurs, à l’arrière de la cuisse.'), T('Plier le genou, tendre la hanche et tourner la jambe vers l’intérieur.')],
    calf: [T('Les muscles à l’arrière de la jambe : gastrocnémiens et soléaire.'), T('Monter sur la pointe des pieds.')],
    gastroMed: [T('Le chef intérieur du gastrocnémien, le galbe du mollet.'), T('Monter sur la pointe des pieds jambe tendue, et aider à plier le genou.')],
    gastroLat: [T('Le chef extérieur du gastrocnémien.'), T('Monter sur la pointe des pieds jambe tendue, et aider à plier le genou.')],
    soleus: [T('Muscle plat sous les gastrocnémiens, au bas du mollet.'), T('Monter sur la pointe des pieds, surtout genou plié, comme aux mollets assis.')],
    fibul: [T('Les muscles du côté extérieur de la jambe, du genou à la cheville.'), T('Tourner la plante du pied vers l’extérieur et aider à monter sur la pointe des pieds.')],
    tib: [T('Muscle à l’avant du tibia.'), T('Relever la pointe du pied.')],
  };
  // Muscle entier -> ses portions (allumées ensemble quand on touche le muscle entier).
  const ANAT_CONT = PORT;
  // Vus de dos d'abord.
  const ANAT_BACK = new Set(['deltP', 'cuff', 'supra', 'infra', 'trap', 'trapSup', 'trapMoy', 'trapInf', 'rhomb', 'lat', 'grandRond', 'low', 'triceps', 'triLong', 'triLat', 'triMed',
    'glute', 'moyFess', 'pir', 'ham', 'bicFem', 'semi', 'calf', 'gastroMed', 'gastroLat', 'soleus']);
  // Nom anglais d'un muscle (catalogue ou précis) -> clé.
  const ANAT_KEY = { shoulders: 'delt', chest: 'pec', 'middle back': 'rhomb', glutes: 'glute', 'hip flexors': 'psoas' };
  for (const [k, d] of Object.entries(PREC)) if (!ANAT_KEY[d[0]]) ANAT_KEY[d[0]] = k;
  const ANAT_PAL = ['#5FA8FF', '#FF6FAE', '#3EE0B5', '#FFA54A', '#E8C547', '#B784FF', '#9FB2D4', '#FF6B6B'];
  const anatTop = (k) => { const g = GROUPS.get(LEAF_OF.get(PREC[k][2])); return g ? g.top : null; };
  // 0.14.1 : Jambes, trop de portions : la liste montre les muscles entiers, chaque fiche liste ses portions.
  const ANAT_GROUPED = new Set(['jambes']);
  const ANAT_PAR = {}; for (const [p, ks] of Object.entries(ANAT_CONT)) for (const k of ks) ANAT_PAR[k] = p;
  const anatList = (top) => Object.keys(ANAT).filter((k) => anatTop(k) === top && (ANAT_GROUPED.has(top) ? !ANAT_PAR[k] : !ANAT_CONT[k]));
  const anatHas = (top) => anatList(top).length > 0;
  // Exercices qui travaillent ce muscle en principal (muscles précis, sinon muscle du catalogue) ; st : étirements qui l'étirent (0.15.0).
  // sec : exercices où il est secondaire seulement (0.15.0).
  function anatExercises(k, st, sec) {
    const keys = new Set([k].concat(ANAT_CONT[k] || []));
    const names = new Set(Object.keys(ANAT_KEY).filter((n) => keys.has(ANAT_KEY[n])));
    const has = (l) => (l || []).some((m) => names.has(m));
    return S.exercises.filter((ex) => !ex.st === !st && !ex.missing && (sec ? !has(ex.pm) && has(ex.sm) : ex.pm ? has(ex.pm) : names.has(ex.p)))
      .sort((a, b) => (b.pm ? 1 : 0) - (a.pm ? 1 : 0) || dn(a).localeCompare(dn(b), 'fr'));
  }
  const hexRgba = (hx, a) => [parseInt(hx.slice(1, 3), 16) / 255, parseInt(hx.slice(3, 5), 16) / 255, parseInt(hx.slice(5, 7), 16) / 255, a];
  let anatEl = null; let anatThen = null; let anatPrev = null;
  function closeAnatEl() {
    if (!anatEl) return;
    anatEl.remove(); anatEl = null;
    document.removeEventListener('keydown', anatKey);
    app().inert = false; if (navEl) navEl.inert = anatPrev;
  }
  const anatKey = (e) => { if (e.key === 'Escape' && !modalClose) history.back(); };
  /* Ouvre l'écran Anatomie d'un groupe (id de TREE), sur un muscle si key est donné. */
  function openAnat(top, key, opt) {   // opt.leave : ferme ce qui est dessous (bilan) avant d'aller à un exercice
    if (!top || !anatHas(top)) return;
    closeAnatEl();
    const list = anatList(top);
    const col = {}; list.forEach((k, i) => { col[k] = ANAT_PAL[i % ANAT_PAL.length]; (ANAT_CONT[k] || []).forEach((p) => { col[p] = col[k]; }); });
    const gLabel = TREE.find((t) => t.id === top).label;
    let sel = key && ANAT[key] ? key : null;
    let face = sel && ANAT_BACK.has(sel) ? 'back' : 'front';
    const cv = W3 && W3.anat ? W3.anat({ keys: list, onPick: (k) => pick(k) }) : null;
    const stage = h('div', { class: 'anat-stage' }, cv || h('p', { class: 'empty-note', text: T('La 3D n’est pas disponible sur cet appareil. La liste des muscles reste utilisable.') }));
    const segB = (v, label) => h('button', { type: 'button', class: 'segb', 'aria-pressed': String(face === v), onclick: () => { face = v; paintFace(); } }, label);
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': T('Vue') }, segB('front', T('Face')), segB('back', T('Dos')));
    const sheet = h('section', { class: 'anat-sheet', 'aria-live': 'polite' });
    function paintFace() {
      seg.querySelectorAll('.segb').forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0) === (face === 'front'))));
      if (cv && cv._face) cv._face(face);
    }
    function paintModel() {
      if (!cv || !cv._colors) return;
      const c = {};
      if (!sel) { for (const k of list) if (col[k]) c[k] = hexRgba(col[k], 0.92); }
      else {   // 0.15.1 : une petite portion (sus-épineux, pectiné…) reste repérable
        if (ANAT_PAR[sel]) c[ANAT_PAR[sel]] = hexRgba('#ACA0FF', 0.4);
        for (const k of [sel].concat(ANAT_CONT[sel] || [])) c[k] = hexRgba('#5B3BFF', 1);
      }
      cv._colors(c);
    }
    const dot = (k) => h('span', { class: 'anat-dot', style: { background: col[k] || 'var(--lav)' }, 'aria-hidden': 'true' });
    function paintSheet() {
      sheet.textContent = '';
      if (!sel) {
        sheet.append(h('h2', { class: 'anat-h', text: T('Muscles') }),
          ...list.map((k) => h('button', { type: 'button', class: 'mrow anat-row', onclick: () => pick(k) }, dot(k), h('span', { class: 'mt' }, h('b', { text: frMuscle(PREC[k][0]) })), icon('right'))));
        return;
      }
      const exs = anatExercises(sel); const sts = anatExercises(sel, true); const secs = anatExercises(sel, false, true);
      const rows = (l) => h('div', { class: 'results' }, l.slice(0, 60).map((ex) => h('div', { class: 'exrow' },
        h('button', { type: 'button', class: 'open', onclick: () => { anatThen = () => { if (opt && opt.leave) opt.leave(); go('exercise', ex.id); }; history.back(); } }, thumb(ex), h('span', { class: 'nm', text: dn(ex) })))));
      const up = list.includes(sel) ? null : ANAT_PAR[sel];
      const parts = list.includes(sel) && ANAT_GROUPED.has(top) ? ANAT_CONT[sel] || [] : [];
      sheet.append(...[   // append natif écrit « null » en texte : on retire les blocs vides
        h('button', { type: 'button', class: 'linkbtn anat-all', onclick: () => pick(up) }, icon('left'), up ? frMuscle(PREC[up][0]) : T('Tous les muscles')),
        h('h2', { class: 'anat-name' }, dot(sel), frMuscle(PREC[sel][0])),
        h('p', { class: 'kicker', text: T('Rôle') }), h('p', { class: 'anat-tx', text: ANAT[sel][0] }),
        h('p', { class: 'kicker', text: T('Il sert à') }), h('p', { class: 'anat-tx', text: ANAT[sel][1] }),
        parts.length ? h('h2', { class: 'anat-h', text: T('Ses parties') }) : null,
        ...parts.map((k) => h('button', { type: 'button', class: 'mrow anat-row', onclick: () => pick(k) }, dot(k), h('span', { class: 'mt' }, h('b', { text: frMuscle(PREC[k][0]) })), icon('right'))),
        h('p', { class: 'res-n', text: plural(exs.length, 'exercice', 'exercices') }),
        exs.length ? rows(exs) : h('p', { class: 'empty-note', text: T('Aucun exercice de la bibliothèque ne le travaille en principal.') }),
        secs.length ? h('h2', { class: 'anat-h', text: T('Le travaillent aussi') }) : null, secs.length ? rows(secs) : null,
        sts.length ? h('h2', { class: 'anat-h', text: T('Étirements') }) : null, sts.length ? rows(sts) : null].filter(Boolean));
    }
    function pick(k) {
      sel = k && ANAT[k] ? k : null;
      if (sel) { const f = ANAT_BACK.has(sel) ? 'back' : 'front'; if (f !== face) { face = f; paintFace(); } }
      paintModel(); paintSheet();
      anatEl.scrollTop = 0;
    }
    anatEl = h('div', { class: 'anat-layer', role: 'dialog', 'aria-modal': 'true', 'aria-label': T('Anatomie') + ' : ' + gLabel },
      h('main', { class: 'page anat' },
        h('header', { class: 'bar' }, h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Retour'), onclick: () => history.back() }, icon('left')),
          h('h1', { class: 'grow', text: gLabel }), seg),
        stage, sheet));
    document.body.append(anatEl);
    anatPrev = navEl ? navEl.inert : false;
    app().inert = true; if (navEl) navEl.inert = true;
    document.addEventListener('keydown', anatKey);
    history.pushState(Object.assign({}, history.state, { anat: 1 }), '');
    paintFace(); paintModel(); paintSheet();
    anatEl.querySelector('.iconbtn').focus({ preventScroll: true });
  }

  /* 0.17.0 : bilan de la séance (feuille du bas, ouverte par un bouton). Portions travaillées d'après les muscles précis des exercices faits ;
     portions oubliées = parties des groupes travaillés en principal que rien n'a touchées ; 3 exercices par portion oubliée.
     Aujourd'hui ou plus tard : « Ajouter » met l'exercice dans la journée. Jour passé : on coche, puis « Créer une séance avec ces exercices ». */
  const rvParts = (k) => ANAT_CONT[k] || [k];
  const rvLeaves = (top) => Object.keys(ANAT).filter((k) => anatTop(k) === top && !ANAT_CONT[k]);
  const rvTops = () => TREE.filter((t) => t.id !== 'cardio' && anatHas(t.id)).map((t) => t.id);
  const rvKeysOf = (l) => { const o = new Set(); for (const m of l || []) for (const k of rvParts(ANAT_KEY[m] || '')) if (ANAT[k]) o.add(k); return o; };
  /* ents : séries à analyser ; want : groupes choisis (bilan de la période), sinon les groupes travaillés en principal.
     0.18.0 : muscle sans exercice en principal = exercices qui le travaillent en secondaire (sec) ; séries par groupe (principal 1, secondaire ½). */
  function reviewOf(ents, want) {
    const lift = ents.filter((e) => e.c !== 1).filter((e) => { const ex = getEx(e.exerciseId); return !ex.missing && !ex.st && !cardioKind(ex); });
    const ids = [...new Set(lift.map((e) => e.exerciseId))];
    const p = new Set(); const sc = new Set(); const sets = {};
    for (const e of lift) {
      const ex = getEx(e.exerciseId);
      const pk = rvKeysOf(ex.pm || [ex.p]); const sk = rvKeysOf(ex.sm || ex.s);
      pk.forEach((k) => p.add(k)); sk.forEach((k) => sc.add(k));
      const pt = new Set([...pk].map(anatTop).filter(Boolean));
      const st = new Set([...sk].map(anatTop).filter((t) => t && !pt.has(t)));
      pt.forEach((t) => { sets[t] = (sets[t] || 0) + 1; }); st.forEach((t) => { sets[t] = (sets[t] || 0) + 0.5; });
    }
    for (const k of p) sc.delete(k);
    const tops = want || [...new Set([...p].map(anatTop).filter(Boolean))];
    const inTops = (k) => tops.includes(anatTop(k));
    const miss = tops.flatMap((t) => rvLeaves(t).filter((k) => !p.has(k) && !sc.has(k)));
    const used = new Set(ids);
    const pickOf = (l) => l.filter((ex) => !used.has(ex.id) && !cardioKind(ex) && !S.avis[ex.id])
      .sort((a, b) => (S.favs.has(b.id) ? 1 : 0) - (S.favs.has(a.id) ? 1 : 0) || (has3d(b) ? 1 : 0) - (has3d(a) ? 1 : 0)).slice(0, 3);
    const sug = miss.map((k) => {
      let l = pickOf(anatExercises(k)); let sec = false;
      if (!l.length) { l = pickOf(anatExercises(k, false, true)); sec = l.length > 0; }
      l.forEach((ex) => used.add(ex.id));
      return [k, l, sec];
    });
    return { any: ents.length > 0, ids, p: [...p].filter((k) => !want || inTops(k)), s: [...sc].filter((k) => !want || inTops(k)), miss, sug, tops, sets };
  }
  // 0.18.0 : bilan de la période (Progrès › Calendrier) ; choix gardés le temps de la visite.
  const RV_PER = [['w', 'Cette semaine'], ['7', '7 derniers jours'], ['14', '2 semaines'], ['30', '1 mois'], ['c', 'Dates']];
  let rvPer = 'w'; let rvWant = []; let rvFrom = ''; let rvTo = '';   // 0.19.0 : 'c' = dates au choix
  function rvRange(per) {
    const tk = todayKey();
    if (per === 'c') {
      let a = rvFrom || dayKey(mondayOf(tk)), b = rvTo || tk;
      if (a > b) [a, b] = [b, a];
      return { from: a, to: b, days: Math.round((keyDate(b) - keyDate(a)) / 864e5) + 1 };
    }
    const from = per === 'w' ? dayKey(mondayOf(tk)) : dayKey(keyDate(tk).getTime() - (Number(per) - 1) * 864e5 + 3600e3);
    return { from, to: tk, days: per === 'w' ? 7 : Number(per) };
  }
  /* key : jour du bilan de séance ; period : bilan de la période (« Ajouter » va dans la journée d'aujourd'hui). */
  function openReview(key, after, period) {
    if (period) key = todayKey();
    const past = key < todayKey();
    const chosen = new Set();   // jour passé : exercices cochés pour la nouvelle séance
    const name = (k) => frMuscle(PREC[k][0]);
    let changed = false;
    bottomSheet((box, close, onCancel) => {
      box.classList.add('rv');
      const done = () => close(() => { if (changed && after) after(); });
      onCancel(() => { if (changed && after) after(); });
      const LV = [T('Pas travaillé'), T('Secondaire'), T('Principal')];
      // Nom de muscle : ouvre sa fiche Anatomie par-dessus le bilan (la flèche retour ramène au bilan).
      const mBtn = (k, cls, ...kids) => h('button', { type: 'button', class: cls + ' rv-mb', onclick: () => openAnat(anatTop(k), k, { leave: () => close() }) }, ...kids, icon('right'));
      const cv = W3 && W3.anat ? W3.anat({ keys: [] }) : null;
      let face = 'front';
      const segB = (v, label) => h('button', { type: 'button', class: 'segb', 'aria-pressed': String(face === v), onclick: () => { face = v; paintFace(); } }, label);
      const seg = h('div', { class: 'seg', role: 'group', 'aria-label': T('Vue') }, segB('front', T('Face')), segB('back', T('Dos')));
      function paintFace() {
        seg.querySelectorAll('.segb').forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0) === (face === 'front'))));
        if (cv && cv._face) cv._face(face);
      }
      const sub = h('p', { class: 'rv-sub' });
      box.append(h('h2', { class: 'bs-title', text: period ? T('Bilan de la période') : T('Bilan de la séance') }), sub);
      if (period) {
        const perSeg = h('div', { class: 'rv-chips', role: 'group', 'aria-label': T('Période') });
        const grpRow = h('div', { class: 'rv-chips', role: 'group', 'aria-label': T('Groupes') });
        const fromIn = h('input', { class: 'field left', type: 'date', id: 'rv-from' });
        const toIn = h('input', { class: 'field left', type: 'date', id: 'rv-to' });
        const onDate = () => { rvFrom = fromIn.value; rvTo = toIn.value; paint(); };
        fromIn.addEventListener('change', onDate); toIn.addEventListener('change', onDate);
        const dateRow = h('div', { class: 'rv-dates' },
          h('div', {}, h('label', { class: 'lbl', for: 'rv-from', text: T('Du') }), fromIn),
          h('div', {}, h('label', { class: 'lbl', for: 'rv-to', text: T('Au') }), toIn));
        const paintCtl = () => {
          perSeg.replaceChildren(...RV_PER.map(([v, l]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(rvPer === v), onclick: () => { rvPer = v; paintCtl(); paint(); } }, T(l))));
          dateRow.hidden = rvPer !== 'c';
          if (rvPer === 'c') { const rg = rvRange('c'); fromIn.value = rg.from; toIn.value = rg.to; fromIn.max = toIn.max = todayKey(); }
          const all = !rvWant.length;
          grpRow.replaceChildren(h('button', { type: 'button', class: 'chip', 'aria-pressed': String(all), onclick: () => { rvWant = []; paintCtl(); paint(); } }, T('Tout le corps')),
            ...rvTops().map((t) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(rvWant.includes(t)), onclick: () => {
              rvWant = rvWant.includes(t) ? rvWant.filter((x) => x !== t) : rvWant.concat([t]);
              if (rvWant.length === rvTops().length) rvWant = [];
              paintCtl(); paint();
            } }, TREE.find((x) => x.id === t).label)));
        };
        paintCtl();
        box.append(perSeg, dateRow, grpRow);
      }
      const stage = cv ? h('div', { hidden: true }, h('div', { class: 'rv-stage' }, cv), seg) : null;   // hors de body : le canevas 3D n'est pas recréé
      const body = h('div', { class: 'rv-body' });
      box.append(...[stage, body].filter(Boolean));
      const cta = past ? h('button', { type: 'button', class: 'btn acc wide', hidden: true }) : null;
      if (cta) box.append(h('div', { class: 'rv-foot' }, cta));
      box.append(h('button', { type: 'button', class: 'btn ghost wide', text: T('Fermer'), onclick: done }));
      const paintCta = () => { if (!cta) return; cta.hidden = !chosen.size; cta.textContent = T('Créer une séance avec ces exercices ({0})', chosen.size); };
      const inDay = (id) => dayOrder(key).includes(id);
      function toggle(ex, btn) {
        let on;
        if (past) { on = !chosen.has(ex.id); if (on) chosen.add(ex.id); else chosen.delete(ex.id); paintCta(); }
        else {
          const d = dayMeta(key, true);
          if (inDay(ex.id)) {
            if (dayEntries(key).some((e) => e.exerciseId === ex.id)) { toast(T('Cet exercice a déjà des séries ce jour-là.')); return; }
            d.order = d.order.filter((x) => x !== ex.id); delete d.plan[ex.id]; on = false;
          } else { d.order = dayOrder(key).concat([ex.id]); on = true; }
          saveUser(); changed = true;
          toast(on ? T('Ajouté à la séance') : T('Retiré de la séance'), { flash: true });
        }
        paintBtn(btn, on, ex);
      }
      function paintBtn(btn, on, ex) {
        btn.setAttribute('aria-pressed', String(on));
        btn.setAttribute('aria-label', (on ? (past ? T('Ne plus choisir ') : T('Retirer ')) : (past ? T('Choisir ') : T('Ajouter '))) + dn(ex));
        btn.replaceChildren(icon(on ? 'check' : 'plus'), h('span', { text: on ? (past ? T('Choisi') : T('Ajouté')) : (past ? T('Choisir') : T('Ajouter')) }));
      }
      let rv = null;
      if (cta) cta.onclick = () => close(() => {
        const p = emptyPlan();
        p.name = T('Compléments · {0}', rv.tops.map((t) => TREE.find((x) => x.id === t).label).join(', '));
        p.items = [...chosen].map((id) => ({ ex: id, sets: [] }));
        S.planDraft = { p, isNew: true, base: planSig(emptyPlan()) };
        go('plan', p.id);
        toast(T('Vérifie la séance, choisis « Quand ? » puis touche « Valider »'));
      });
      // Muscles oubliés, chacun suivi de ses exercices à ajouter.
      function sugRows(sug) {
        const out = [];
        for (const [k, exs, sec] of sug) {
          out.push(mBtn(k, 'rv-por', h('i', { class: 'rv-sw l0', 'aria-hidden': 'true' }), h('span', { text: name(k) }), sec ? h('em', { text: T('en secondaire') }) : null));
          if (!exs.length) out.push(h('p', { class: 'rv-note', text: T('Aucun exercice de la bibliothèque ne le travaille.') }));
          for (const ex of exs) {
            const btn = h('button', { type: 'button', class: 'rv-add', onclick: () => toggle(ex, btn) });
            paintBtn(btn, past ? chosen.has(ex.id) : inDay(ex.id), ex);
            out.push(h('div', { class: 'rv-ex' }, thumb(ex), h('span', { class: 'rv-t' }, h('b', { text: dn(ex) }), h('small', { text: eqLabel(eqOf(ex)) })), btn));
          }
        }
        return out;
      }
      let first = true;
      function paint() {
        const all = period && !rvWant.length;   // 0.20.0 : « Tout le corps » reste court, les exercices proposés se déplient par groupe
        const rg = period ? rvRange(rvPer) : null;
        const ents = period ? S.entries.filter((e) => { const k = dayKey(e.ts); return k >= rg.from && k <= rg.to; }) : dayEntries(key);
        rv = reviewOf(ents, period ? (rvWant.length ? rvWant : rvTops()) : null);
        const st = dayStats(ents);
        sub.textContent = (!period && S.sessions[key] ? sessionTitle(S.sessions[key]) + ' · ' : '') + plural(st.nEx, 'exercice', 'exercices') + ' · ' + plural(st.nSets, 'série', 'séries');
        body.textContent = '';
        if (stage) stage.hidden = !rv.ids.length;
        if (!rv.ids.length) {
          body.append(h('div', { class: 'rv-empty' }, icon(rv.any ? 'clock' : 'plus'),
            h('b', { text: rv.any ? T('Pas de muscle à afficher') : T('Rien à analyser') }),
            h('p', { text: rv.any ? T('Le bilan ne suit que la musculation. Cette séance contient du cardio ou des étirements.')
              : period ? T('Aucune série de musculation sur cette période.') : T('Aucune série notée ce jour-là. Fais au moins une série de musculation pour voir les muscles travaillés.') })),
            !rv.any && !past && !period ? h('button', { type: 'button', class: 'btn ghost wide', onclick: () => close(() => go('library', { pick: 'day', id: key })) }, icon('plus'), T('Ajouter un exercice')) : '');
          return;
        }
        // Mannequin de l'écran Anatomie : principal citron, secondaire lavande, oublié en blanc pâle (et toujours écrit en toutes lettres).
        const lvl = {}; rv.p.forEach((k) => { lvl[k] = 2; }); rv.s.forEach((k) => { lvl[k] = 1; }); rv.miss.forEach((k) => { lvl[k] = 0; });
        const keys = Object.keys(lvl);
        if (cv) {
          if (first) { face = keys.filter((k) => ANAT_BACK.has(k)).length * 2 > keys.length ? 'back' : 'front'; first = false; }
          const c = {}; for (const k of keys) c[k] = lvl[k] === 2 ? hexRgba('#E6FF2B', 0.95) : lvl[k] === 1 ? hexRgba('#ACA0FF', 0.9) : hexRgba('#FFFFFF', 0.32);
          cv._colors(c);
          paintFace();
        }
        body.append(h('div', { class: 'rv-leg' }, ...[2, 1, 0].map((l) => h('span', {}, h('i', { class: 'rv-sw l' + l, 'aria-hidden': 'true' }), LV[l]))));
        if (period) {   // séries par groupe, repère 10 séries par semaine et par muscle (Schoenfeld)
          const goal = Math.round(rg.days / 7 * 10);
          body.append(h('h3', { class: 'rv-h', text: T('Séries par groupe') }),
            h('p', { class: 'rv-note', text: T('Repère : 10 séries par semaine et par muscle, soit {0} sur la période. Secondaire = ½ série.', goal) }),
            all ? h('p', { class: 'rv-note', text: T('Touche un groupe pour voir les exercices proposés.') }) : '',
            ...rv.tops.map((t) => {
              const n = rv.sets[t] || 0;
              const bar = [h('span', { class: 'rv-bl' }, h('b', { text: TREE.find((x) => x.id === t).label }), h('em', { text: fmtNum(n) + ' / ' + goal })),
                h('span', { class: 'rv-bt', 'aria-hidden': 'true' }, h('i', { style: { width: Math.min(100, n / goal * 100) + '%' } }))];
              const ok = n >= goal ? ' ok' : '';
              if (!all) return h('div', { class: 'rv-bar' + ok }, ...bar);
              const d = h('details', { class: 'rv-fold' }, h('summary', {}, h('span', { class: 'rv-bar' + ok }, ...bar), icon('down')));
              d.addEventListener('toggle', () => {   // même liste que le groupe choisi en haut, remplie à la première ouverture
                if (!d.open || d.children.length > 1) return;
                const sug = reviewOf(ents, [t]).sug;
                d.append(h('div', { class: 'rv-in' }, ...(sug.length ? sugRows(sug) : [h('p', { class: 'rv-note', text: T('Tous les muscles de ce groupe ont été travaillés.') })])));
              });
              return d;
            }));
        }
        if (!all) body.append(rv.miss.length
          ? h('p', { class: 'rv-hl' }, h('b', { text: plural(rv.miss.length, 'muscle pas travaillé', 'muscles pas travaillés') }),
            ' · ' + (rv.sug.some((x) => x[1].length) ? T('exercices proposés plus bas') : T('aucun exercice à proposer')))
          : h('div', { class: 'rv-hl ok' }, icon('check'), h('span', {}, h('b', { text: period ? T('Tous les muscles choisis ont été travaillés') : T('Tous les muscles de la séance ont été travaillés') }),
            h('p', { text: T('{0} en principal, {1} en secondaire.', plural(rv.p.length, 'portion', 'portions'), rv.s.length) }))));
        if (!all && rv.sug.length) body.append(h('h3', { class: 'rv-h', text: T('Pour compléter') }), ...sugRows(rv.sug));
        const worked = rv.p.concat(rv.s).map((k) => mBtn(k, 'rv-row', h('i', { class: 'rv-sw l' + lvl[k], 'aria-hidden': 'true' }), h('span', { text: name(k) }), h('em', { text: LV[lvl[k]] })));
        const wh = h('h3', { class: 'rv-h', text: T('Travaillé') });
        body.append(...(all ? [h('details', { class: 'rv-fold rv-done' }, h('summary', {}, wh, icon('down')), ...worked)] : [wh, ...worked]));
      }
      paint();
    });
  }
  const anatOf = (m) => { const k = ANAT_KEY[m]; return k && ANAT[k] && anatTop(k) ? k : null; };
  function viewExercise(arg, ui) {
    const id = typeof arg === 'string' ? arg : (arg && arg.id) || '';
    const dayCtx = arg && typeof arg === 'object' && arg.day ? arg.day : null;
    const known = S.entries.find((e) => e.exerciseId === id);
    const ex = getEx(id, known && known.name);
    const kind = cardioKind(ex);
    // Graphiques de musculation, du plus utile au plus spécialisé.
    const metrics = kind ? CARDIO[kind].metrics : ['e1rm', 'max', 'vol', 'rel', 'pct', 'fat'];
    let range = RANGES.some((r) => r.k === ui.range) ? ui.range : '1m';
    let metric = metrics.includes(ui.metric) ? ui.metric : metrics[0];
    let explainOpen = !!ui.explain;   // « En savoir plus » déplié
    // Sections repliables : « Progression » ouverte, « Muscles » et « Dernière séance » fermées.
    const openSec = Object.assign({ last: false, prog: true, form: true, mus: false }, ui.openSec || {});
    S.getUI = () => ({ range, metric, explain: explainOpen, openSec });
    const wrap = h('main', { class: 'page exercise' });
    const fromHome = prevView() === 'home' || prevView() === null;
    wrap.append(h('header', { class: 'bar' }, fromHome ? closeBtn() : backBtn(), h('div', { class: 'grow' }), ex.missing ? null : starBtn(ex.id), fromHome ? null : closeBtn()));
    // Vignette (un appui l'agrandit), nom, muscles
    const secM = ex.missing ? [] : ex.pm ? ex.sm.slice() : [...new Set(ex.s)].filter((m) => frMuscle(m) !== frMuscle(ex.p));
    wrap.append(h('div', { class: 'ex-top big' },
      // 0.9.0 : image en taille réelle (avant : la vignette de liste de 216 px étirée sur toute la largeur, floue). La 3D garde sa vue.
      ex.missing ? null : h('span', { class: 'ex-thumb' }, has3d(ex) ? view3d(ex, true, 'big ex3d')   // 0.9.0 : la 3D tourne au doigt posé dessus, sans toucher d'abord ; ailleurs la page défile
        : h('button', { type: 'button', class: 'ex-media', 'aria-label': T('Agrandir'), onclick: () => lightbox(ex) }, ex.src === 0 ? photo(ex, 'a', { alt: T('Animation : ') + dn(ex) }) : flip(ex, { alt: T('Démonstration : ') + dn(ex) }))),
      h('div', { class: 'ex-id' }, h('h1', { class: 'ex-title', text: dn(ex) }), ex.missing || kind ? null : muscleChips(ex, secM))));
    wrap.append(noteBox(() => S.notes[id], (v) => { if (v.trim()) S.notes[id] = v; else delete S.notes[id]; },
      T('Note : réglages, position de la machine…'), T('Note sur l’exercice')));

    const recent = h('div', { class: 'recent' });
    const chartBox = h('div');
    let serie = null;
    const refresh = () => { renderRecent(); renderChart(); if (serie) serie.refresh(); };

    function mine() { return S.entries.filter((e) => e.exerciseId === ex.id).sort((a, b) => a.ts - b.ts || (a.created || 0) - (b.created || 0)); }

    /* « Dernière séance » : les 2 derniers jours où l'exercice a été fait, et l'historique complet à part. */
    const lastSub = h('span', { class: 'fsub' });
    function renderRecent() {
      recent.textContent = '';
      const byDay = new Map();
      for (const e of mine()) { const k = dayKey(e.ts); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(e); }
      const all = [...byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
      const days = all.slice(0, 2);
      const dayName = (k) => (k === todayKey() ? T('Aujourd’hui') : cap(fDayLong.format(keyDate(k))));
      lastSub.textContent = days.length ? (days[0][0] === todayKey() ? T('Aujourd’hui') : cap(fDayShort.format(keyDate(days[0][0])))) + ' · ' + plural(days[0][1].length, 'série', 'séries') : T('Aucune série');
      if (!days.length) { recent.append(h('p', { class: 'empty-note', text: T('Aucune série pour l’instant.') })); return; }
      // 0.10.0 (maquette v2, panneau 2) : chaque série en encadré à 2 zones : à gauche le type (numéro ou lettre), à droite modifier.
      // 0.11.0 : un seul badge Record, sur la série qui détient le record actuel (la première à l'avoir atteint).
      const recE = mine().filter(isLift).reduce((b, x) => (!b || x.w > b.w ? x : b), null);
      for (const [k, list] of days) {
        let nN = 0;
        recent.append(h('div', { class: 'day' },
          h('div', { class: 'dlabel', text: dayName(k) }),
          h('div', { class: 'sers' }, list.map((e) => {
            const lift = e.c !== 1;
            const n = lift && !e.ty ? ++nN : nN + 1;
            // 0.16.1 : 1re série de l'exercice du jour après un autre exercice : le temps écoulé n'est pas un repos.
            const newEx = e === list[0] && dayEntries(k).some((x) => x.ts < e.ts && x.exerciseId !== e.exerciseId);
            const sub = [e.calc, e.ty ? TY_INFO[e.ty][0] + (e.ty === 'e' ? T(' · hors volume') : '') : '', newEx ? T('nouvel exercice, repos non compté') : fin(e.rest) ? T('repos {0}', mmss(e.rest)) : ''].filter(Boolean).join(' · ');
            const rc = e === recE && isRecord(e);
            return swipeable(h('div', { class: 'ser' + (e.ty === 'e' ? ' e' : '') + (lift ? '' : ' one') + (serie ? ' cpy' : '') },
              lift ? h('button', { type: 'button', class: 'ty' + (e.ty ? ' l' : ''), 'aria-label': T('Type de la série : {0}. Changer', TY_INFO[e.ty || ''][0]), text: e.ty ? TY_LET[e.ty] : String(n),
                onclick: () => pickSetType(e.ty || '', n, (t) => { if (t) e.ty = t; else delete e.ty; saveUser(); refresh(); }) }) : null,
              h('button', { type: 'button', class: 'mod', 'aria-label': T('Modifier la série ') + entryText(e) + (rc ? ', ' + T('Record') : ''), onclick: () => editEntry(e, refresh) },
                h('span', { class: 't' }, h('b', { text: entryText(e) }), sub ? h('small', { text: sub }) : null), rc ? recBadge() : null, icon('edit')),
              // 0.12.1 : copier la série dans la carte « Nouvelle série » (rien n'est enregistré).
              serie ? h('button', { type: 'button', class: 'cp', 'aria-label': T('Copier dans la série en cours'), onclick: () => { if (serie.copy(e)) requestAnimationFrame(() => window.scrollTo({ top: Math.max(0, serie.getBoundingClientRect().top + window.scrollY - 90), behavior: reduceMotion() ? 'auto' : 'smooth' })); } }, icon('copy')) : null),
            () => deleteEntry(e, refresh), T('Supprimer la série'));
          }))));
      }
      recent.append(h('p', { class: 'hint', text: T('Gauche : type. Droite : modifier. Glisser vers la gauche : supprimer.') }));
      recent.append(h('button', { type: 'button', class: 'btn ghost wide', onclick: () => go('exhistory', ex.id) }, T('Voir toutes les séries') + (all.length > 2 ? ' (' + plural(all.length, 'jour', 'jours') + ')' : '')));
    }

    /* Une ligne fine : le graphique affiché (touche pour en choisir un autre) et la période. */
    function renderChart() {
      chartBox.textContent = '';
      const M = METRICS[metric];
      const head = h('div', { class: 'chart-head' });
      if (metrics.length > 1) {
        head.append(h('button', { type: 'button', class: 'metric-btn', 'aria-haspopup': 'dialog', 'aria-label': T('Graphique affiché : {0}. Toucher pour en choisir un autre.', M.label), onclick: pickMetric },
          h('span', { text: metric === 'pct' ? T('Répétitions à {0} %', S.settings.pct || 70) : M.label }), icon('down')));
      } else head.append(h('span', { class: 'metric-one', text: M.label }));
      head.append(h('div', { class: 'seg', role: 'group', 'aria-label': T('Période') },
        RANGES.map((r) => h('button', { type: 'button', class: 'segb', 'aria-pressed': String(range === r.k), 'aria-label': r.label, text: r.short, onclick: () => { range = r.k; renderChart(); } }))));
      chartBox.append(head);
      const all = mine();
      const end = Math.max(Date.now(), all.length ? all[all.length - 1].ts : 0);
      const start = end - RANGES.find((r) => r.k === range).days * 86400000;
      chartBox.append(buildChart(all.filter((e) => e.ts >= start && e.ts <= end), start, end, M,
        { hist: all, pct: S.settings.pct || 70, explain: explainOpen, onExplain: (v) => { explainOpen = v; } }));
      if (metric === 'pct') {
        chartBox.append(h('div', { class: 'pctrow' }, h('span', { text: T('Pourcentage de ta force estimée') }),
          h('div', { class: 'seg', role: 'group', 'aria-label': T('Pourcentage') }, [60, 70, 80].map((v) => h('button', { type: 'button', class: 'segb', 'aria-pressed': String((S.settings.pct || 70) === v), text: v + ' %',
            onclick: () => { S.settings.pct = v; saveUser(); renderChart(); } })))));
      }
    }
    /* Liste des graphiques, chacun avec une phrase qui dit ce qu'il mesure. */
    function pickMetric() {
      bottomSheet((box, close) => {
        box.append(h('h2', { class: 'bs-title', text: T('Graphique affiché') }));
        for (const m of metrics) {
          const M = METRICS[m];
          box.append(h('button', { type: 'button', class: 'mrow' + (m === metric ? ' on' : ''), 'aria-pressed': String(m === metric),
            onclick: () => close(() => { metric = m; renderChart(); }) },
          h('span', { class: 'mt' }, h('b', { text: M.label }), h('span', { text: M.desc })), m === metric ? icon('check') : null));
        }
        box.append(h('button', { type: 'button', class: 'btn ghost wide bs-cancel', text: T('Fermer'), onclick: () => close() }));
      });
    }

    /* Section repliable ; son état est gardé quand on revient sur la page. */
    function fold(key, title, body, sub) {
      const d = h('details', { class: 'sec fold' }, h('summary', {}, h('span', { class: 'ft' }, h('h2', { text: title }), sub || null), icon('down')), body);
      d.open = !!openSec[key];
      d.addEventListener('toggle', () => { openSec[key] = d.open; });
      return d;
    }
    let draft = null;
    const copyFrom = S.copyFrom; S.copyFrom = null;
    if (S.draft && S.draft.id === id) { draft = S.draft.rows; S.draft = null; }
    if (!ex.missing) {
      // 0.8.2 : la carte « Série n » pour tous les exercices (musculation, cardio, étirements).
      serie = serieCard(ex, { day: dayCtx, arg }, refresh);
      if (copyFrom && copyFrom.exerciseId === id) serie.copy(copyFrom);   // ligne « Série enregistrée » touchée hors de la fiche
      wrap.append(serie);
      if (draft) setTimeout(() => serie.openMulti(draft), 50);   // « Annuler » après plusieurs séries : la saisie revient
    } else {
      // Cardio et exercices tenus : la saisie habituelle (durée, distance…).
      const planned = dayCtx && S.days[dayCtx] && S.days[dayCtx].plan[id] && !dayEntries(dayCtx).some((e) => e.exerciseId === id) ? S.days[dayCtx].plan[id] : null;
      const form = buildForm(ex, { day: dayCtx, draft, planned, arg }, refresh);
      const formTitle = form.querySelector('h2');
      const formFold = fold('form', formTitle.textContent, form.querySelector('.card'));
      wrap.append(formFold);
    }
    const progFold = fold('prog', T('Ta progression'), h('div', { class: 'card' }, chartBox));
    wrap.append(progFold);
    wrap.append(fold('last', T('Dernière séance'), h('div', { class: 'card' }, recent), lastSub));
    if (!ex.missing) wrap.append(avisBox(ex.id));   // 0.10.0 : avis tout en bas de la fiche
    refresh();
    // Venue d'une flèche de tendance (Progrès) : la progression ouverte et à l'écran.
    if (arg && arg.prog && !ui.scroll) { progFold.open = true; requestAnimationFrame(() => progFold.scrollIntoView({ block: 'start' })); }
    return wrap;
  }

  /* Données affichables sur le graphique : un point par jour, calculé à partir des séries du jour.
     agg(séries du jour) → { v : valeur, best : série retenue, n : nombre de séries, mark : petit texte sur le point }. */
  const e1rm = (e) => (e.r <= 1 ? e.w : e.w * (1 + e.r / 30));   // formule d'Epley
  const round1 = (v) => Math.round(v * 10) / 10;
  const maxBy = (list, f) => list.reduce((a, b) => (f(b) > f(a) ? b : a));
  const sumOf = (list, f) => list.reduce((n, e) => n + (fin(f(e)) ? f(e) : 0), 0);
  // 0.10.0 : une série d'échauffement (ty 'e') ne compte ni dans le volume, ni dans la force estimée, ni dans les records.
  const isLift = (e) => e.c !== 1 && e.ty !== 'e' && fin(e.w) && fin(e.r) && e.w > 0 && e.r > 0;
  /* Force de référence d'un jour : la meilleure force estimée des 3 mois qui précèdent (ce jour compris),
     calculée seulement sur les séries de 1 à 10 répétitions (là où la formule est fiable). */
  function refMax(hist, key) {
    const end = keyDate(key).getTime() + 86400000; const start = end - 92 * 86400000;
    let best = null;
    for (const e of hist) {
      if (!isLift(e) || e.r > 10 || e.ts < start || e.ts >= end) continue;
      const v = e1rm(e);
      if (!best || v > best.v) best = { v, e };
    }
    return best;
  }
  const predReps = (R, w) => 30 * (R / w - 1);   // répétitions que la formule d'Epley prévoit à la charge w
  const para = (t) => h('p', { text: t });
  const exLine = (label, formula) => h('p', { class: 'ex' }, label, h('b', { text: formula }));
  /* Historique complet d'un exercice, ouvert par-dessus sa page : toutes les séries, jour par jour. */
  function viewExHistory(arg) {
    const id = String(arg || '');
    const known = S.entries.find((e) => e.exerciseId === id);
    const ex = getEx(id, known && known.name);
    const wrap = h('main', { class: 'page exhistory' });
    wrap.append(h('header', { class: 'bar' }, backBtn(), h('h1', { class: 'grow', text: T('Historique') }), closeBtn()));
    wrap.append(h('p', { class: 'ex-sub', text: dn(ex) }));
    const body = h('div');
    function renderList() {
      body.textContent = '';
      const byDay = new Map();
      for (const e of S.entries.filter((x) => x.exerciseId === id).sort((a, b) => b.ts - a.ts || (b.created || 0) - (a.created || 0))) {
        const k = dayKey(e.ts); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(e);
      }
      if (!byDay.size) { body.append(h('p', { class: 'empty-note', text: T('Aucune série pour cet exercice.') })); return; }
      body.append(h('p', { class: 'hint', text: T('{0} · touche une série pour la modifier ou la supprimer.', plural(byDay.size, 'jour', 'jours')) }));
      const card = h('div', { class: 'card recent' });
      for (const [k, list] of byDay) {
        list.sort((a, b) => a.ts - b.ts || (a.created || 0) - (b.created || 0));
        card.append(h('div', { class: 'day' }, h('div', { class: 'dlabel', text: k === todayKey() ? T('Aujourd’hui') : cap(fDayLong.format(keyDate(k))) + ' ' + keyDate(k).getFullYear() }),
          h('div', { class: 'sets' }, list.map((e) => h('button', { type: 'button', class: 'set', 'aria-label': T('Modifier la série ') + entryText(e), text: entryText(e), onclick: () => editEntry(e, renderList) })))));
      }
      body.append(card);
    }
    renderList();
    wrap.append(h('section', { class: 'sec' }, body));
    return wrap;
  }

  /* Données affichables : un point par jour. agg(séries du jour, contexte) → { v, best, mark… } ;
     explain(point, contexte) → explication affichée avec « En savoir plus ». */
  const METRICS = {
    e1rm: { label: T('Force estimée'), desc: T('Ta force, même si tu changes de charge ou de répétitions'), note: T('Force estimée (kg) : ta meilleure série du jour'),
      agg: (l) => { const ok = l.filter(isLift); if (!ok.length) return null; const b = maxBy(ok, e1rm); return { v: round1(e1rm(b)), best: b }; }, tick: fmtNum,
      detail: (pt) => [fmtNum(pt.v) + ' kg ' + T('estimés'), T('Meilleure série : ') + entryText(pt.best)],
      explain: (pt) => {
        const b = pt.best;
        return [para(T('Pour chaque série : poids × (1 + répétitions ÷ 30). C’est la formule d’Epley, qui estime la charge que tu pourrais soulever une seule fois (ton « 1RM »). Une série d’une seule répétition compte pour son poids.')),
          para(T('Le point du jour est ta meilleure série. Si tu as pris plus lourd en faisant moins de répétitions, le graphique montre quand même ce progrès, ce que le total soulevé (Volume) ne fait pas.')),
          exLine(T('Exemple, ta meilleure série du {0} : ', fDayShort.format(b.ts)), b.r <= 1 ? fmtNum(b.w) + T(' kg × 1 → ') + fmtNum(round1(e1rm(b))) + ' kg'
            : fmtNum(b.w) + T(' kg × ') + fmtNum(b.r) + ' → ' + fmtNum(b.w) + T(' × (1 + ') + fmtNum(b.r) + T(' ÷ 30) = ') + fmtNum(round1(e1rm(b))) + ' kg'),
          h('p', { class: 'small', text: T('L’estimation est plus fiable entre 1 et 12 répétitions. Au poids du corps, le calcul utilise le poids total (poids du corps + lest, ou moins l’assistance).') })];
      } },
    max: { label: T('Charge max'), desc: T('La charge la plus lourde du jour'), note: T('Charge la plus lourde du jour (kg) ; × = répétitions faites à cette charge'),
      agg: (l) => { const ok = l.filter(isLift); if (!ok.length) return null; const w = Math.max(...ok.map((e) => e.w)); const b = maxBy(ok.filter((e) => e.w === w), (e) => e.r); return { v: w, best: b, mark: T('×') + fmtNum(b.r) }; }, tick: fmtNum,
      detail: (pt) => [fmtNum(pt.v) + T(' kg × ') + fmtNum(pt.best.r) + ' ' + T('rép.'), pt.best.bw ? entryText(pt.best) : ''],
      explain: () => [para(T('La charge la plus lourde soulevée ce jour-là. Le petit nombre au-dessus du point (×8, par exemple) indique les répétitions faites à cette charge.')),
        para(T('C’est la mesure la plus parlante, mais elle ne montre pas un progrès en répétitions à charge égale : pour ça, regarde la force estimée.'))] },
    vol: { label: T('Volume'), desc: T('La quantité de travail du jour'), note: T('Volume du jour (kg) : poids × répétitions de toutes les séries'),
      agg: (l) => { const ok = l.filter(isLift); if (!ok.length) return null; return { v: Math.round(sumOf(ok, (e) => e.w * e.r)), n: ok.length }; }, tick: fmtNum,
      detail: (pt) => [fmtNum(pt.v) + ' kg', plural(pt.n, 'série', 'séries')],
      explain: (pt) => [para(T('La somme de poids × répétitions de toutes tes séries du jour. C’est la quantité de travail, un des principaux moteurs de la prise de muscle : il monte si tu fais plus de séries, plus de répétitions ou plus lourd.')),
        exLine(T('Ce jour-là : '), T('{0} pour {1} kg au total', plural(pt.n, 'série', 'séries'), fmtNum(pt.v)))] },
    rel: { label: T('Endurance relative'), desc: T('Tes répétitions comparées à celles que ta force prévoit'), note: T('Endurance relative (%) : 100 % = autant de répétitions que prévu par ta force'),
      empty: () => T('Il faut une série à 85 % de ta force estimée ou moins (une charge plus légère que tes séries lourdes) pour calculer l’endurance relative.'),
      agg: (l, k, c) => {
        const R = refMax(c.hist, k); if (!R) return null;
        // La série qui sert de référence ne se mesure pas contre elle-même.
        const ok = l.filter((e) => isLift(e) && e !== R.e && e.w <= 0.85 * R.v);
        if (!ok.length) return null;
        const ratio = (e) => (e.r / predReps(R.v, e.w)) * 100;
        const b = maxBy(ok, ratio);
        return { v: Math.round(ratio(b)), best: b, R: R.v, pred: predReps(R.v, b.w) };
      }, tick: fmtNum,
      detail: (pt) => [pt.v + ' %', entryText(pt.best) + ' · ' + T('{0} rép. prévues', fmtNum(round1(pt.pred)))],
      explain: (pt) => [para(T('Compare les répétitions faites à une charge légère ou moyenne avec celles que ta force prévoit à cette charge.')),
        para(T('Référence : ta meilleure force estimée des 3 derniers mois (séries de 1 à 10 répétitions). À une charge donnée, la formule d’Epley prévoit 30 × (référence ÷ charge − 1) répétitions. Endurance relative = répétitions faites ÷ répétitions prévues.')),
        para(T('100 % = autant que prévu. Au-dessus, ton muscle tient mieux que ta force ne le laisse prévoir ; en dessous, c’est l’endurance qui te limite. Seules les séries à 85 % de ta référence ou moins comptent ; le point du jour est la meilleure.')),
        exLine(T('Ce jour-là : '), T('référence {0} kg ; à {1} kg, 30 × ({0} ÷ {1} − 1) = {2} rép. prévues ; tu en as fait {3} → {4} %', fmtNum(round1(pt.R)), fmtNum(pt.best.w), fmtNum(round1(pt.pred)), fmtNum(pt.best.r), pt.v))] },
    pct: { label: T('Répétitions à X %'), desc: T('Tes répétitions à un même pourcentage de ta force'), note: T('Répétitions faites à {0} % de ta force estimée', '{pct}'),
      empty: (c) => T('Aucune série autour de {0} % de ta force estimée (entre {1} et {2} %) sur cette période. Choisis un autre pourcentage ci-dessous.', c.pct, c.pct - 5, c.pct + 5),
      agg: (l, k, c) => {
        const R = refMax(c.hist, k); if (!R) return null;
        const X = c.pct / 100;
        const ok = l.filter((e) => isLift(e) && Math.abs(e.w / R.v - X) <= 0.05);
        if (!ok.length) return null;
        const b = maxBy(ok, (e) => e.r);
        return { v: b.r, best: b, R: R.v, mark: fmtNum(b.w) + ' kg' };
      }, tick: fmtNum,
      detail: (pt) => [fmtNum(pt.v) + ' ' + T('rép.'), T('à {0} kg, soit {1} % de {2} kg', fmtNum(pt.best.w), Math.round((pt.best.w / pt.R) * 100), fmtNum(round1(pt.R)))],
      explain: (pt, c) => [para(T('Le nombre de répétitions faites à {0} % de ta force estimée (référence : ta meilleure force estimée des 3 derniers mois, séries de 1 à 10 répétitions). C’est le test d’endurance classique : à charge relative égale, plus de répétitions = plus d’endurance.', c.pct)),
        para(T('Une série compte si sa charge est à 5 points près du pourcentage choisi (entre {0} et {1} % pour {2} %). Choisis le pourcentage avec les boutons sous le graphique.', c.pct - 5, c.pct + 5, c.pct)),
        exLine(T('Ce jour-là : '), T('{0} kg × {1}, soit {2} % de ta référence de {3} kg', fmtNum(pt.best.w), fmtNum(pt.best.r), Math.round((pt.best.w / pt.R) * 100), fmtNum(round1(pt.R))))] },
    fat: { label: T('Indice de fatigue'), desc: T('La baisse de répétitions d’une série à l’autre'), note: T('Indice de fatigue (%) : plus c’est bas, mieux tu tiens'), zero: true,
      empty: () => T('Il faut au moins 2 séries à la même charge le même jour pour calculer l’indice de fatigue.'),
      agg: (l) => {
        const groups = new Map();
        for (const e of l.filter(isLift)) { if (!groups.has(e.w)) groups.set(e.w, []); groups.get(e.w).push(e); }
        let pick = null;
        for (const [w, g] of groups) if (g.length >= 2 && (!pick || g.length > pick.g.length || (g.length === pick.g.length && w > pick.w))) pick = { w, g };
        if (!pick) return null;
        const g = pick.g.slice().sort((a, b) => a.ts - b.ts || (a.created || 0) - (b.created || 0));
        const f = g[0]; const z = g[g.length - 1];
        return { v: Math.max(0, Math.round(((f.r - z.r) / f.r) * 100)), best: f, n: g.length, w: pick.w, r0: f.r, r1: z.r };
      }, tick: fmtNum,
      detail: (pt) => [pt.v + ' %', T('{0} à {1} kg : {2} → {3} rép.', plural(pt.n, 'série', 'séries'), fmtNum(pt.w), fmtNum(pt.r0), fmtNum(pt.r1))],
      explain: (pt) => [para(T('Combien tes répétitions baissent d’une série à l’autre à la même charge : (répétitions de la 1re série − répétitions de la dernière) ÷ répétitions de la 1re série.')),
        para(T('0 % = tu tiens le même nombre de répétitions jusqu’au bout. Plus c’est bas, mieux ton muscle récupère entre les séries. Il faut au moins 2 séries à la même charge le même jour ; s’il y a plusieurs charges, c’est celle où tu as fait le plus de séries qui compte.')),
        exLine(T('Ce jour-là : '), T('{0} à {1} kg, {2} → {3} rép. : ({2} − {3}) ÷ {2} = {4} %', plural(pt.n, 'série', 'séries'), fmtNum(pt.w), fmtNum(pt.r0), fmtNum(pt.r1), pt.v))] },
    dur: { label: T('Durée'), note: T('Durée totale du jour (minutes)'), agg: (l) => ({ v: sumOf(l, (e) => e.dur) / 60, s: sumOf(l, (e) => e.dur), n: l.length }), tick: (v) => fmtNum(Math.round(v)),
      detail: (pt) => [fmtDur(pt.s), plural(pt.n, 'série', 'séries')] },
    speed: { label: T('Vitesse'), note: T('Meilleure vitesse moyenne du jour (km/h)'), agg: (l) => { const ok = l.filter((e) => speedOf(e)); if (!ok.length) return null; const b = maxBy(ok, speedOf); return { v: speedOf(b), best: b }; },
      tick: (v) => fmtNum(Math.round(v)), detail: (pt) => [fmtNum(Math.round(pt.v * 10) / 10) + ' km/h', entryText(pt.best)] },
    hold: { label: T('Durée'), note: T('Plus longue tenue du jour (secondes)'), agg: (l) => { const b = maxBy(l, (e) => e.dur); return { v: b.dur, best: b, n: l.length, s: sumOf(l, (e) => e.dur) }; },
      tick: (v) => fmtNum(Math.round(v)), detail: (pt) => [fmtDur(pt.v), plural(pt.n, 'série', 'séries') + ' · ' + T('total') + ' ' + fmtDur(pt.s)] },
    lvl: { label: T('Niveau'), note: T('Niveau le plus haut du jour'), agg: (l) => { const ok = l.filter((e) => fin(e.lvl)); if (!ok.length) return null; const b = maxBy(ok, (e) => e.lvl); return { v: b.lvl, best: b }; },
      tick: fmtNum, detail: (pt) => [T('niveau') + ' ' + fmtNum(pt.v), entryText(pt.best)] },
    rounds: { label: T('Tours'), note: T('Nombre de tours du jour'), agg: (l) => { const ok = l.filter((e) => fin(e.rounds)); if (!ok.length) return null; return { v: sumOf(ok, (e) => e.rounds), n: ok.length }; },
      tick: fmtNum, detail: (pt) => [plural(pt.v, 'tour', 'tours'), plural(pt.n, 'série', 'séries')] },
  };
  for (const M of Object.values(METRICS)) { if (!M.desc) M.desc = M.note; if (!M.explain) M.explain = () => [para(M.note)]; }

  /* Graphique : un point par jour. Bornes : minimum −10 % arrondi à l'entier inférieur, maximum +10 % arrondi au supérieur.
     c : contexte (toutes les séries de l'exercice, pourcentage choisi, état de « En savoir plus »). */
  function buildChart(all, start, end, M, c) {
    c = c || { hist: all, pct: 70 };
    const box = h('div');
    const byDay = new Map();
    for (const e of all) { const k = dayKey(e.ts); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(e); }
    const pts = [];
    for (const [k, list] of byDay) {
      const a = M.agg(list, k, c);
      if (a && fin(a.v) && (a.v > 0 || M.zero)) pts.push(Object.assign(a, { key: k, t: Math.min(end, keyDate(k).getTime() + 12 * 3600000) }));
    }
    const note = M.note.replace('{pct}', c.pct);
    if (!pts.length) {
      box.append(h('p', { class: 'empty-note', text: !all.length ? T('Aucune série sur cette période.') : M.empty ? M.empty(c) : T('Pas de donnée « {0} » sur cette période.', M.label.toLowerCase()) }));
      if (all.length) box.append(h('p', { class: 'hint', text: M.desc }));
      return box;
    }
    const vals = pts.map((pt) => pt.v);
    const lo = M.zero ? 0 : Math.max(0, Math.floor(Math.min(...vals) * 0.9));
    let hi = Math.ceil(Math.max(...vals) * 1.1);
    if (M.zero) hi = Math.max(hi, 10);
    if (hi <= lo) hi = lo + 1;
    const W = 340; const H = 220; const m = { l: 44, r: 16, t: 22, b: 28 };
    const x = (t) => m.l + ((t - start) / (end - start || 1)) * (W - m.l - m.r);
    const y = (v) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': T('Courbe de progression : {0} jours', pts.length) });

    const steps = Math.min(4, hi - lo);
    const seen = new Set();
    for (let i = 0; i <= steps; i++) {
      const v = Math.round(lo + ((hi - lo) * i) / steps);
      if (seen.has(v)) continue; seen.add(v);
      svg.append(sv('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }));
      svg.append(sv('text', { class: 'tick', x: m.l - 8, y: y(v) + 3.5, 'text-anchor': 'end' }, M.tick(v)));
    }
    [0, 1 / 3, 2 / 3, 1].forEach((f, i) => {
      const t = start + (end - start) * f;
      svg.append(sv('text', { class: 'tick', x: m.l + f * (W - m.l - m.r), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === 3 ? 'end' : 'middle' }, fDayShort.format(t)));
    });

    const sorted = pts.sort((a, b) => a.t - b.t);
    if (sorted.length > 1) {
      svg.append(sv('path', { class: 'area', d: 'M' + x(sorted[0].t).toFixed(1) + ' ' + (H - m.b) + sorted.map((pt) => ' L' + x(pt.t).toFixed(1) + ' ' + y(pt.v).toFixed(1)).join('') + ' L' + x(sorted[sorted.length - 1].t).toFixed(1) + ' ' + (H - m.b) + ' Z' }));
      svg.append(sv('path', { class: 'line', d: sorted.map((pt, i) => (i ? 'L' : 'M') + x(pt.t).toFixed(1) + ' ' + y(pt.v).toFixed(1)).join(' ') }));
    }
    // Petit texte au-dessus des points, seulement s'il y a la place.
    if (sorted.some((pt) => pt.mark) && sorted.length <= 14) {
      sorted.forEach((pt) => { if (pt.mark) svg.append(sv('text', { class: 'mark', x: x(pt.t), y: y(pt.v) - 10, 'text-anchor': 'middle' }, pt.mark)); });
    }
    const detail = h('div', { class: 'detail', 'aria-live': 'polite' });
    // « En savoir plus » : l'explication du calcul, repliée par défaut.
    const more = h('button', { type: 'button', class: 'morebtn', 'aria-expanded': String(!!c.explain) });
    const explain = h('div', { class: 'explain', hidden: !c.explain });
    let cur = sorted.length - 1;
    const paintExplain = () => {
      more.textContent = '';
      more.append(h('span', { text: c.explain ? T('Masquer l’explication') : T('En savoir plus') }), icon('down'));
      more.setAttribute('aria-expanded', String(!!c.explain));
      explain.hidden = !c.explain;
      explain.textContent = '';
      if (c.explain) explain.append(h('strong', { text: T('Comment c’est calculé') }), ...M.explain(sorted[cur], c));
    };
    more.addEventListener('click', () => { c.explain = !c.explain; if (c.onExplain) c.onExplain(c.explain); paintExplain(); });
    const dots = [];
    const select = (i) => {
      cur = i;
      dots.forEach((d, j) => d.setAttribute('class', j === i ? 'dot on' : 'dot'));
      const [a, b] = M.detail(sorted[i]);
      detail.textContent = '';
      detail.append(h('strong', { text: a }), h('span', { class: 'sub', text: (b ? b + ' · ' : '') + cap(fDayLong.format(keyDate(sorted[i].key))) }));
      paintExplain();
    };
    sorted.forEach((pt) => {
      const dot = sv('circle', { class: 'dot', cx: x(pt.t), cy: y(pt.v), r: 5.5 });
      dots.push(dot); svg.append(dot);
    });
    sorted.forEach((pt, i) => {
      const hit = sv('circle', { class: 'hit', cx: x(pt.t), cy: y(pt.v), r: 18, tabindex: '0', role: 'button', 'aria-label': M.detail(pt).filter(Boolean).join(', ') + ', ' + fDayShort.format(keyDate(pt.key)) });
      hit.addEventListener('click', () => select(i));
      hit.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(i); } });
      svg.append(hit);
    });
    box.append(h('p', { class: 'chart-note', text: note }), svg, detail, more, explain);
    select(sorted.length - 1);
    return box;
  }

  /* Saisie des séries.
     ctx.day : séance d'un jour précis (séries datées de ce jour) ; ctx.planned : séries prévues ;
     ctx.draft : saisie remise après « Annuler ». */
  function buildForm(ex, ctx, onSaved) {
    const kind = cardioKind(ex);
    const rows = [];
    const list = h('div', { class: 'rows' });
    const msg = h('p', { class: 'form-msg', role: 'alert' });
    const fixedDay = ctx.day && ctx.day !== todayKey() ? ctx.day : null;
    const baseDt = (i) => (fixedDay ? keyDate(fixedDay).getTime() + 18 * 3600000 + i * 120000 : Date.now());
    const keys = kind ? ['min', 'sec'].concat(CARDIO[kind].fields) : ['w', 'r'];
    // Une nouvelle série reprend le mode « poids du corps » de la dernière série de l'exercice.
    const lastBw = () => !kind && S.entries.filter((e) => e.exerciseId === ex.id).reduce((a, b) => (!a || b.ts > a.ts ? b : a), null);
    const newRow = (vals) => {
      const r = { dt: baseDt(rows.length), manual: !!fixedDay };
      for (const k of keys) r[k] = vals && vals[k] != null ? String(vals[k]) : '';
      if (!kind) { const lb = vals && vals.bw !== undefined ? null : lastBw(); r.bw = vals && vals.bw !== undefined ? !!vals.bw : !!(lb && lb.bw); r.neg = !!(vals && vals.neg); r.ty = (vals && vals.ty) || ''; }
      return r;
    };
    const isFilled = (r) => keys.some((k) => String(r[k] || '').trim());
    const toStr = (v) => (fin(v) ? fmtIn(v) : typeof v === 'string' ? v : '');

    function renderRows() {
      list.textContent = '';
      rows.forEach((row, i) => {
        row.nodes = {};
        const dIn = h('input', { class: 'field', type: 'datetime-local', 'aria-label': T('Date et heure de la série ') + (i + 1) });
        dIn.value = toLocalInput(row.dt);
        const touch = () => {
          msg.textContent = '';
          if (!row.manual) { row.dt = Date.now(); dIn.value = toLocalInput(row.dt); }
        };
        dIn.addEventListener('change', () => {
          const t = new Date(dIn.value).getTime();
          if (Number.isFinite(t)) { row.dt = t; row.manual = true; } else { row.manual = false; row.dt = Date.now(); dIn.value = toLocalInput(row.dt); }
        });
        const dup = h('button', { type: 'button', class: 'iconbtn plain mini', 'aria-label': T('Dupliquer la série ') + (i + 1),
          onclick: () => { const c = newRow(row); rows.splice(i + 1, 0, c); renderRows(); } }, icon('copy'));
        const rm = rows.length > 1 ? h('button', { type: 'button', class: 'iconbtn plain mini', 'aria-label': T('Retirer la série ') + (i + 1), onclick: () => { rows.splice(i, 1); renderRows(); } }, icon('close')) : null;
        // Boutons de la ligne, alignés à droite sur la même ligne que les champs.
        const acts = h('span', { class: 'racts' }, dup, rm);
        if (kind) {
          const live = h('span', { class: 'live' });
          const upd = () => { const r = readCardio(kind, row); live.textContent = r.ok && speedOf(r.vals) ? fmtNum(Math.round(speedOf(r.vals) * 10) / 10) + ' km/h' : ''; };
          list.append(h('div', { class: 'crow' },
            h('div', { class: 'chead' }, h('span', { class: 'n', text: String(i + 1) }), live, h('span', { class: 'grow' }), acts),
            cardioFields(kind, row, () => { touch(); upd(); }),
            h('div', { class: 'dt-line' }, h('span', { text: T('Le') }), dIn)));
          upd();
        } else {
          let chk = null;
          const wBox = weightField(row, T('Poids de la série ') + (i + 1) + ' en kilos', () => { touch(); if (chk) chk.paint(); });
          const wIn = wBox.inp;
          const rIn = h('input', { class: 'field', type: 'text', inputmode: 'numeric', placeholder: T('rép.'), 'aria-label': T('Répétitions de la série ') + (i + 1), autocomplete: 'off' });
          rIn.value = row.r;
          rIn.addEventListener('input', () => { row.r = rIn.value; rIn.classList.remove('invalid'); touch(); });
          row.nodes = { w: wIn, r: rIn };
          chk = bwCheck(row, () => { wBox.paint(); touch(); });
          list.append(h('div', { class: 'srow' },
            h('span', { class: 'n', text: row.ty ? TY_LET[row.ty] : String(i + 1) }), wBox, h('span', { class: 'times', 'aria-hidden': 'true', text: T('×') }), rIn, acts,
            h('div', { class: 'dt-line' }, chk, h('span', { class: 'dtw' }, h('span', { text: T('Le') }), dIn))));
        }
      });
    }
    if (ctx.draft && ctx.draft.length) ctx.draft.forEach((d) => rows.push(Object.assign(newRow(d), { dt: d.dt, manual: d.manual })));
    else if (ctx.planned && ctx.planned.length && !kind) ctx.planned.forEach((p) => rows.push(Object.assign(newRow(p.bw ? rowVals(p) : { w: toStr(p.w), r: toStr(p.r) }), { ty: p.ty || '' })));
    else if (ctx.planned && ctx.planned.length && kind === 'hold') ctx.planned.forEach((p) => rows.push(newRow(fin(p.dur) ? { min: p.dur >= 60 ? Math.floor(p.dur / 60) : '', sec: p.dur % 60 || '' } : null)));
    else rows.push(newRow());
    renderRows();

    /* Enregistre les séries remplies ; renvoie false si une valeur est invalide. */
    async function save() {
      msg.textContent = '';
      rows.forEach((r) => { if (r.nodes && r.nodes.w) finishCalc(r.nodes.w); });
      const filled = rows.filter(isFilled);
      if (!filled.length) { msg.textContent = kind ? T('Renseigne au moins la durée.') : T('Renseigne le poids et les répétitions d’au moins une série.'); return false; }
      let bad = false; let noBw = false;
      const vals = filled.map((row) => {
        if (kind) {
          const r = readCardio(kind, row);
          r.bad.forEach((k) => row.nodes[k] && row.nodes[k].classList.add('invalid'));
          if (!r.ok) bad = true;
          return r.vals;
        }
        const wr = readWeight(row); const r = parseNum(row.r);
        const okR = Number.isInteger(r) && r > 0;
        row.nodes.w.classList.toggle('invalid', !wr.ok); row.nodes.r.classList.toggle('invalid', !okR);
        if (wr.noBw) noBw = true;
        if (!wr.ok || !okR) bad = true;
        return Object.assign({}, wr.vals, { r }, row.ty ? { ty: row.ty } : {});
      });
      if (noBw) { msg.textContent = T('Renseigne ton poids du corps dans Réglages (roue crantée de l’accueil) pour les séries au poids du corps.'); return false; }
      if (bad) { msg.textContent = kind ? T('Durée obligatoire ; les autres valeurs doivent être des nombres.') : T('Poids : un nombre positif (au poids du corps, le total doit rester positif). Répétitions : un nombre entier.'); return false; }
      const base = Date.now();
      const created = [];
      filled.forEach((row, i) => {
        const e = Object.assign({ id: uid(), exerciseId: ex.id, name: ex.name, ts: row.dt, created: base + i }, vals[i]);
        S.entries.push(e); created.push(e.id);
        const k = dayKey(e.ts);
        if (S.days[k] && !S.days[k].order.includes(ex.id)) S.days[k].order.push(ex.id);
      });
      await saveUser();
      const draft = filled.map((r) => { const o = { dt: r.dt, manual: r.manual, bw: r.bw, neg: r.neg, ty: r.ty }; keys.forEach((k) => { o[k] = r[k]; }); return o; });
      const n = filled.length;
      rows.length = 0; rows.push(newRow()); renderRows();
      toast(n + (n > 1 ? T(' séries enregistrées') : T(' série enregistrée')), { ms: 6000, sticky: true, action: () => undoSave(ex.id, created, draft, ctx.arg) });
      onSaved();
      return true;
    }
    S.guard = { dirty: () => rows.some(isFilled), save };
    /* Recopie une série déjà faite (bouton « dupliquer » de « Dernières séances ») dans la première ligne vide. */
    function fill(src) {
      const v = (kind ? cardioRowOf(src) : rowVals(src)) || {};
      let row = rows.find((r) => !isFilled(r));
      if (!row) { row = newRow(); rows.push(row); }
      for (const k of keys) row[k] = v[k] != null ? String(v[k]) : '';
      if (!kind) { row.bw = !!v.bw; row.neg = !!v.neg; row.ty = SET_TYPES.includes(src.ty) ? src.ty : ''; }
      if (!row.manual) row.dt = Date.now();
      msg.textContent = '';
      renderRows();
      return row;
    }

    const formSec = h('section', { class: 'sec' },
      h('h2', { text: T('Nouvelle série') + (ex.side ? T(' · durée par côté') : '') + (fixedDay ? ' · ' + cap(fDayLong.format(keyDate(fixedDay))) : '') }),
      h('div', { class: 'card' }, list,
        h('div', { class: 'form-actions' },
          msg,
          h('button', { type: 'button', class: 'btn ghost', onclick: () => { rows.push(newRow()); renderRows(); const last = rows[rows.length - 1]; const f = last.nodes.w || last.nodes.min; if (f) f.focus(); } }, icon('plus'), T('Ajouter une série')),
          h('button', { type: 'button', class: 'btn primary', onclick: onceClick(save), text: T('Valider') }))));
    formSec.fill = fill;
    return formSec;
  }
  /* « Annuler » après « Valider » : les séries sont retirées et la saisie revient sur la page de l'exercice. */
  function undoSave(exId, ids, draft, arg) {
    const set = new Set(ids);
    S.entries = S.entries.filter((e) => !set.has(e.id));
    saveUser();
    S.draft = { id: exId, rows: draft };
    const top = S.stack[S.stack.length - 1];
    const topId = top && top.view === 'exercise' ? (typeof top.arg === 'string' ? top.arg : top.arg && top.arg.id) : null;
    if (topId === exId) { snapshot(); S.guard = null; render(top); } else go('exercise', arg || exId);
  }
  /* Modifier ou supprimer une série déjà enregistrée. */
  function editEntry(e, onDone) {
    const ex = getEx(e.exerciseId, e.name);
    const kind = e.c === 1 ? (cardioKind(ex) || 'other') : null;
    const msg = h('p', { class: 'form-msg', role: 'alert' });
    let row; let fields;
    let chk = null;
    if (kind) { row = cardioRowOf(e); fields = cardioFields(kind, row, () => { msg.textContent = ''; }); } else {
      row = rowVals(e);
      // Série au poids du corps : on garde le poids du corps de l'époque (total − lest).
      if (e.bw) row.base = Math.round((e.w - (e.x || 0)) * 100) / 100;
      const wBox = weightField(row, T('Poids en kilos'), () => { msg.textContent = ''; if (chk) chk.paint(); });
      const wIn = wBox.inp;
      const rIn = h('input', { class: 'field', type: 'text', inputmode: 'numeric', placeholder: T('rép.'), 'aria-label': T('Répétitions'), autocomplete: 'off' }); rIn.value = row.r;
      rIn.addEventListener('input', () => { row.r = rIn.value; rIn.classList.remove('invalid'); });
      row.nodes = { w: wIn, r: rIn };
      chk = bwCheck(row, () => { if (!row.bw) row.base = 0; wBox.paint(); msg.textContent = ''; }, true);
      fields = h('div', { class: 'edw' }, h('div', { class: 'srow edit' }, wBox, h('span', { class: 'times', text: T('×') }), rIn), chk);
    }
    const dIn = h('input', { class: 'field left', type: 'datetime-local', id: 'ed-dt' });
    dIn.value = toLocalInput(e.ts);
    // 0.10.0 : repos réel avant la série (minutes:secondes), modifiable ; vide = pas de repos noté.
    const restIn = h('input', { class: 'field left', type: 'text', inputmode: 'numeric', id: 'ed-rest', placeholder: '1:30', autocomplete: 'off' });
    restIn.value = fin(e.rest) ? mmss(e.rest) : '';
    const readRest = () => { const t = restIn.value.trim(); if (!t) return null; const m = /^(\d+):(\d{1,2})$/.exec(t); const n = m ? Number(m[1]) * 60 + Number(m[2]) : parseNum(t); return Number.isFinite(n) && n >= 0 && n < 36000 ? Math.round(n) : NaN; };
    let close = null;
    const save = async () => {
      let vals;
      if (kind) { const r = readCardio(kind, row); r.bad.forEach((k) => row.nodes[k] && row.nodes[k].classList.add('invalid')); if (!r.ok) { msg.textContent = T('Durée obligatoire ; les autres valeurs doivent être des nombres.'); return; } vals = r.vals; } else {
        finishCalc(row.nodes.w);
        const wr = readWeight(row, row.base); const r = parseNum(row.r);
        const okR = Number.isInteger(r) && r > 0;
        row.nodes.w.classList.toggle('invalid', !wr.ok); row.nodes.r.classList.toggle('invalid', !okR);
        if (wr.noBw) { msg.textContent = T('Renseigne ton poids du corps dans Réglages.'); return; }
        if (!wr.ok || !okR) { msg.textContent = T('Poids : un nombre positif. Répétitions : un nombre entier.'); return; }
        vals = Object.assign({}, wr.vals, { r });
      }
      const rs = readRest();
      if (Number.isNaN(rs)) { restIn.classList.add('invalid'); msg.textContent = T('Repos : minutes:secondes (1:30) ou secondes.'); return; }
      if (rs === null) delete e.rest; else e.rest = rs;
      const t = new Date(dIn.value).getTime();
      if (kind) CARDIO_KEYS.forEach((k) => { delete e[k]; });
      const old = { w: e.w, r: e.r };
      if (!kind) { delete e.bw; delete e.x; }
      Object.assign(e, vals, Number.isFinite(t) ? { ts: t } : {});
      if (e.calc && calcEval(e.calc) !== e.w) delete e.calc;   // le poids a changé : l'ancien calcul ne vaut plus
      if (!kind) followPlan(e, old);
      await saveUser();
      close(); onDone(); toast(T('Série modifiée'));
    };
    const box = h('div', { class: 'dialog sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
      h('h2', { id: 'dlg-t', text: T('Modifier la série') }), h('p', { class: 'ed-name', text: dn(ex) }),
      fields, h('label', { class: 'lbl', for: 'ed-dt', text: T('Date et heure') }), dIn, h('label', { class: 'lbl', for: 'ed-rest', text: T('Repos avant la série') }), restIn, msg,
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn ghost', text: T('Annuler'), onclick: () => close() }),
        h('button', { type: 'button', class: 'btn primary', text: T('Enregistrer'), onclick: save })),
      h('button', { type: 'button', class: 'textbtn danger center', text: T('Supprimer cette série'), onclick: () => { close(); deleteEntry(e, onDone); } }));
    close = openModal(box, hideCalc);
    const c0 = close; close = () => { hideCalc(); c0(); };
  }
  /* 0.8.8 (demande du propriétaire) : une série d'aujourd'hui corrigée (60 → 70 kg) change aussi les séries
     prévues qui restent à faire aujourd'hui pour cet exercice ; les cases préremplies suivent donc. Seule la valeur changée suit. */
  function followPlan(e, old) {
    const tk = todayKey();
    if (dayKey(e.ts) !== tk) return;
    // 0.10.0 : la prochaine journée prévue avec cet exercice suit aussi (toutes ses séries).
    const nk = Object.keys(S.days).filter((k) => k > tk && S.days[k].plan[e.exerciseId] && !dayEntries(k).length).sort()[0];
    if (nk) followSets(S.days[nk].plan[e.exerciseId], e, old);
    const pl = S.days[tk] && S.days[tk].plan[e.exerciseId];
    if (!pl || !pl.length) return;
    followSets(planState(pl, dayEntries(tk).filter((x) => x.exerciseId === e.exerciseId)).left, e, old);
  }
  function followSets(pl, e, old) {
    for (const st of pl) {
      if (!st || st.dur !== undefined || !!st.bw !== !!e.bw || (st.ty === 'e') !== (e.ty === 'e')) continue;   // un échauffement ne suit que les échauffements
      if (e.w !== old.w) st.w = e.bw ? (fin(e.x) ? e.x : 0) : e.w;
      if (e.r !== old.r) st.r = e.r;
    }
  }
  function deleteEntry(e, onDone) {
    const i = S.entries.findIndex((x) => x.id === e.id);
    if (i < 0) return;
    S.entries.splice(i, 1);
    saveUser(); onDone();
    toast(T('Série supprimée'), { ms: 6000, action: () => { S.entries.push(e); saveUser(); onDone(); } });
  }

  /* ---------- recherche d'exercices ----------
     Chaque mot de la recherche est cherché séparément, en anglais et en français, avec une
     tolérance aux fautes de frappe (« hip trust » trouve « Barbell hip thrust »). Ordre : nom exact,
     puis noms qui commencent par la recherche ou la contiennent telle quelle, puis le plus de mots
     trouvés (mots entiers avant débuts de mots, puis fautes) ; à égalité, le nom le plus court. */
  function editDist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i]; let best = i;
      for (let j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (cur[j] < best) best = cur[j];
      }
      if (best > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  }
  /* Note d'un mot de la recherche dans un nom : 3 mot entier, 2 début de mot, 1,5 contenu, 1 avec une faute. */
  function tokenScore(t, words, joined) {
    let best = 0;
    for (const w of words) {
      if (w === t) return 3;
      if (w.startsWith(t)) best = Math.max(best, 2);
      else if (t.length >= 3 && w.includes(t)) best = Math.max(best, 1.5);
      else if (best < 1 && t.length >= 4) {
        const max = t.length >= 6 ? 2 : 1;
        if (editDist(t, w, max) <= max || (w.length > t.length && editDist(t, w.slice(0, t.length), 1) <= 1 && t.length >= 5)) best = 1;
      }
    }
    if (!best && t.length >= 3 && joined.includes(t)) best = 1.5;
    return best;
  }
  function searchExercises(raw) {
    const q = skey(raw);
    if (!q) return [];
    const qc = q.replace(/ /g, '');
    const tokens = [...new Set(q.split(' '))];
    const need = tokens.length <= 2 ? tokens.length : Math.ceil(tokens.length * 0.6);
    const out = [];
    for (const ex of S.exercises) {
      let bestRow = null;
      for (const k of [ex.key, ex.fkey]) {
        if (!k) continue;
        const words = k.split(' '); const joined = k.replace(/ /g, '');
        let rank = 4;
        if (k === q || joined === qc) rank = 0;
        else if (k.startsWith(q + ' ')) rank = 1;
        else if ((' ' + k + ' ').includes(' ' + q + ' ')) rank = 2;
        else if (k.startsWith(q) || (qc.length > 3 && joined.includes(qc))) rank = 3;
        let n = 0; let sc = 0;
        for (const t of tokens) { const v = tokenScore(t, words, joined); if (v) { n++; sc += v; } }
        if (rank === 4 && n < need) continue;
        const row = [rank, -n, -sc, k.length];
        if (!bestRow || cmpRow(row, bestRow) < 0) bestRow = row;
      }
      if (bestRow) out.push([bestRow, ex]);
    }
    out.sort((a, b) => cmpRow(a[0], b[0]) || dn(a[1]).localeCompare(dn(b[1]), LANG));
    return out.map((x) => x[1]);
  }
  function cmpRow(a, b) { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; }

  /* ---------- bibliothèque : onglets Favoris / Musculation / Étirements ---------- */
  const TABS = [['fav', T('Favoris')], ['musc', T('Musculation')], ['str', T('Étirements')]];
  function viewLibrary(arg, ui) {
    const wrap = h('main', { class: 'page library' });
    // Mode « ajouter des exercices » à une séance du jour (pick: 'day') ou à une séance (pick: 'plan').
    const pick = arg && arg.pick ? arg : null;
    const pickPlan = pick && pick.pick === 'plan' ? (S.planDraft && S.planDraft.p.id === pick.id ? S.planDraft.p : S.plans.find((p) => p.id === pick.id)) : null;
    const picked = (id) => (pickPlan ? pickPlan.items.some((it) => it.ex === id) : pick ? dayOrder(pick.id).includes(id) : false);
    function togglePick(ex, row) {
      if (pickPlan) {
        if (picked(ex.id)) pickPlan.items = pickPlan.items.filter((it) => it.ex !== ex.id); else pickPlan.items.push({ ex: ex.id, sets: [] });
      } else {
        const d = dayMeta(pick.id, true);
        if (picked(ex.id)) {
          if (dayEntries(pick.id).some((e) => e.exerciseId === ex.id)) { toast(T('Cet exercice a déjà des séries ce jour-là.')); return; }
          d.order = d.order.filter((x) => x !== ex.id); delete d.plan[ex.id];
        } else if (!d.order.includes(ex.id)) d.order = dayOrder(pick.id).concat([ex.id]);
      }
      if (!pickPlan) saveUser();
      row.classList.toggle('picked', picked(ex.id));
      row.setAttribute('aria-checked', String(picked(ex.id)));
      countEl.textContent = pickPlan ? String(pickPlan.items.length) : String(dayOrder(pick.id).length);
    }
    const countEl = h('span', { class: 'pcount' });
    if (pick) {
      countEl.textContent = pickPlan ? String(pickPlan.items.length) : String(dayOrder(pick.id).length);
      wrap.append(h('header', { class: 'bar' }, backBtn(), h('h1', { class: 'grow', text: T('Ajouter des exercices') }),
        h('button', { type: 'button', class: 'btn primary okbtn', onclick: goBack }, T('OK '), countEl)));
    } else wrap.append(h('header', { class: 'bar' }, h('h1', { class: 'grow big', text: T('Exercices') })));
    const search = h('input', { class: 'search', type: 'search', placeholder: T('Rechercher un exercice'), 'aria-label': T('Rechercher un exercice'), autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false', enterkeyhint: 'search' });
    search.value = ui.q || '';
    const tabBar = h('div', { class: 'tabs', role: 'tablist' });
    const body = h('div');
    const clearBtn = h('button', { type: 'button', class: 'clear', 'aria-label': T('Effacer la recherche'), hidden: !search.value,
      onclick: () => { search.value = ''; clearBtn.hidden = true; render(); search.focus(); } }, icon('close'));
    // Filtres (0.8.1) : type, matériel, groupe musculaire, favoris, déjà faits. Un bouton à côté de la
    // recherche ouvre la fenêtre des filtres ; seuls les filtres choisis restent affichés, en pastilles.
    const F0 = ui.f || {};
    const F = { type: ['all', 'musc', 'str'].includes(F0.type) ? F0.type : 'all', eq: new Set(Array.isArray(F0.eq) ? F0.eq.filter((k) => EQUIP.some((x) => x[0] === k)) : []),
      group: GROUPS.has(F0.group) ? F0.group : 'all', fav: !!F0.fav, done: !!F0.done, uni: !!F0.uni, home: !!F0.home };
    const nF = () => (F.type !== 'all' ? 1 : 0) + F.eq.size + (F.group !== 'all' ? 1 : 0) + (F.fav ? 1 : 0) + (F.done ? 1 : 0) + (F.uni ? 1 : 0) + (F.home ? 1 : 0);
    const doneIds = () => new Set(S.entries.map((e) => e.exerciseId));
    const passF = (ex, dset) => (F.type === 'all' || (F.type === 'str' ? ex.st : !ex.st)) && (!F.eq.size || F.eq.has(eqOf(ex)))
      && (F.group === 'all' || ex.top === F.group) && (!F.fav || S.favs.has(ex.id)) && (!F.done || dset.has(ex.id))
      && (!F.uni || isUni(ex)) && (!F.home || isHome(ex));
    const fBtn = h('button', { type: 'button', class: 'filterbtn', 'aria-haspopup': 'dialog', onclick: () => openFilters() });
    const fRow = h('div', { class: 'fchips-row' });
    function paintF() {
      const n = nF();
      fBtn.textContent = '';
      fBtn.append(icon('sliders'));
      if (n) fBtn.append(h('span', { class: 'fbadge', text: String(n) }));
      fBtn.setAttribute('aria-label', n ? T('Filtres ({0} actifs)', n) : T('Filtres'));
      fBtn.classList.toggle('on', n > 0);
      fRow.textContent = '';
      fRow.hidden = !n;
      const pillX = (label, off) => h('button', { type: 'button', class: 'fchip on', 'aria-label': T('Retirer le filtre {0}', label), onclick: () => { off(); paintF(); render(); } }, label, icon('close'));
      if (F.type !== 'all') fRow.append(pillX(F.type === 'str' ? T('Étirements') : T('Musculation'), () => { F.type = 'all'; }));
      for (const k of F.eq) fRow.append(pillX(eqLabel(k), () => { F.eq.delete(k); }));
      if (F.group !== 'all') fRow.append(pillX(T((TREE.find((t) => t.id === F.group) || {}).label || ''), () => { F.group = 'all'; }));
      if (F.fav) fRow.append(pillX(T('Favoris'), () => { F.fav = false; }));
      if (F.done) fRow.append(pillX(T('Déjà faits'), () => { F.done = false; }));
      if (F.uni) fRow.append(pillX(T('Unilatéral'), () => { F.uni = false; }));
      if (F.home) fRow.append(pillX(T('À la maison'), () => { F.home = false; }));
      if (n > 1) fRow.append(h('button', { type: 'button', class: 'linkbtn', text: T('Tout effacer'), onclick: () => { resetF(); paintF(); render(); } }));
    }
    const resetF = () => { F.type = 'all'; F.eq.clear(); F.group = 'all'; F.fav = false; F.done = false; F.uni = false; F.home = false; };
    function openFilters() {
      bottomSheet((box, close) => {
        const dset = doneIds();
        const countBtn = h('button', { type: 'button', class: 'btn acc wide big', onclick: () => close(() => { paintF(); render(); }) });
        const paintCount = () => {
          const raw = search.value.trim();
          const n = (raw ? searchExercises(raw) : S.exercises).filter((ex) => passF(ex, dset)).length;
          countBtn.textContent = nF() ? T('Voir {0}', plural(n, 'exercice', 'exercices')) : T('Voir tous les exercices');
        };
        const sec = (title, ...kids) => h('section', { class: 'fsec' }, h('h3', { class: 'kicker', text: title }), h('div', { class: 'fchips' }, kids.flat()));
        const toggle = (label, on, fn) => { const b = h('button', { type: 'button', class: 'fchip', 'aria-pressed': String(on), text: label }); b.addEventListener('click', () => { fn(b); paintCount(); }); return b; };
        const single = (opts, get, set) => opts.map(([k, label]) => toggle(label, get() === k, (b) => { set(k); b.parentElement.querySelectorAll('.fchip').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }));
        box.append(h('div', { class: 'fhead' }, h('h2', { class: 'bs-title', text: T('Filtres') }),
          h('button', { type: 'button', class: 'linkbtn', text: T('Réinitialiser'), onclick: () => { resetF(); close(() => { paintF(); render(); openFilters(); }); } })));
        box.append(
          sec(T('Type'), single([['all', T('Tout')], ['musc', T('Musculation')], ['str', T('Étirements')]], () => F.type, (k) => { F.type = k; })),
          sec(T('Matériel'), EQUIP.map(([k]) => toggle(eqLabel(k), F.eq.has(k), (b) => { if (F.eq.has(k)) F.eq.delete(k); else F.eq.add(k); b.setAttribute('aria-pressed', String(F.eq.has(k))); }))),
          sec(T('Groupe musculaire'), single([['all', T('Tous')]].concat(TREE.map((t) => [t.id, T(t.label)])), () => F.group, (k) => { F.group = k; })),
          sec(T('Autres'), toggle(T('Favoris'), F.fav, (b) => { F.fav = !F.fav; b.setAttribute('aria-pressed', String(F.fav)); }),
            toggle(T('Déjà faits'), F.done, (b) => { F.done = !F.done; b.setAttribute('aria-pressed', String(F.done)); }),
            toggle(T('Unilatéral'), F.uni, (b) => { F.uni = !F.uni; b.setAttribute('aria-pressed', String(F.uni)); }),
            toggle(T('À la maison'), F.home, (b) => { F.home = !F.home; b.setAttribute('aria-pressed', String(F.home)); })),
          countBtn);
        box.classList.add('filters');
        paintCount();
      });
    }
    paintF();
    wrap.append(h('div', { class: 'searchrow' }, h('div', { class: 'searchbox' }, search, clearBtn), fBtn), fRow, tabBar, body);
    let tab = TABS.some((t) => t[0] === ui.tab) ? ui.tab : (S.favs.size ? 'fav' : 'musc');
    // Groupes dépliés (Musculation, Étirements) ou repliés (Favoris, dépliés par défaut).
    const toggled = new Set(Array.isArray(ui.open) ? ui.open : []);
    // Filtres de la recherche : type (favoris, musculation, étirements) et groupe musculaire.
    let sType = ['all', 'fav', 'musc', 'str'].includes(ui.sType) ? ui.sType : 'all';
    let sGroup = GROUPS.has(ui.sGroup) ? ui.sGroup : 'all';
    // 0.8.0 : on choisit d'abord une tuile (Favoris, un muscle, Étirements), puis la liste s'affiche.
    let grp = ui.grp === 'fav' || ui.grp === 'str' || TREE.some((t) => t.id === ui.grp) ? ui.grp : null;
    let sub = typeof ui.sub === 'string' ? ui.sub : 'all';
    let fine = typeof ui.fine === 'string' ? ui.fine : 'all';   // 0.12.0 : muscle précis choisi dans la catégorie
    S.getUI = () => ({ q: search.value, tab, open: [...toggled], sType, sGroup, grp, sub, fine, f: { type: F.type, eq: [...F.eq], group: F.group, fav: F.fav, done: F.done, uni: F.uni, home: F.home } });
    search.placeholder = T('Ou cherche un exercice');
    const inTab = (ex) => (tab === 'fav' ? S.favs.has(ex.id) : tab === 'str' ? ex.st : !ex.st);
    const favIn = filePicker(async (f) => { if (await importPart(f, 'favs')) render(); });

    function onStar(ex) {
      if (search.value.trim() || tab !== 'fav' || S.favs.has(ex.id)) return;
      render();
      toast(T('Retiré des favoris'), { ms: 5000, action: () => { S.favs.add(ex.id); saveUser(); render(); } });
    }
    const exRow = (ex, showKind) => {
      const label = h('span', { class: 'nm' }, dn(ex), showKind && ex.st ? h('span', { class: 'kind', text: T('Étirement') }) : null);
      if (pick) {
        // Toute la ligne sélectionne ; la loupe agrandit l'animation.
        const row = h('div', { class: 'exrow pickrow' + (picked(ex.id) ? ' picked' : ''), role: 'checkbox', tabindex: '0', 'aria-checked': String(picked(ex.id)) });
        row.addEventListener('click', () => togglePick(ex, row));
        row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePick(ex, row); } });
        row.append(h('span', { class: 'tw' }, thumb(ex),
          ex.missing ? null : h('button', { type: 'button', class: 'loupe', 'aria-label': T('Agrandir l’animation de ') + dn(ex), onclick: (e) => { e.stopPropagation(); lightbox(ex); } }, icon('zoom'))),
          label, starBtn(ex.id), h('span', { class: 'pick', 'aria-hidden': 'true' }, icon('check')));
        return row;
      }
      return h('div', { class: 'exrow' },
        h('button', { type: 'button', class: 'open', onclick: () => go('exercise', ex.id) }, thumb(ex, { zoom: true }), label),
        starBtn(ex.id, () => onStar(ex)));
    };

    /* Un groupe repliable, fermé par défaut (Favoris compris) ; son contenu n'est construit qu'à
       l'ouverture et il est retiré quand on le referme (moins de mémoire utilisée). */
    function group(gid, label, count, fill, cls) {
      const key = tab + ':' + gid;
      const d = h('details', { class: 'group ' + (cls || '') },
        h('summary', {}, h('span', {}, label, h('span', { class: 'count', text: String(count) })), icon('down')));
      let content = null;
      const ensure = () => { if (!content) { content = fill(); d.append(content); } };
      if (toggled.has(key)) { d.open = true; ensure(); }
      // Une seule catégorie ouverte à la fois (à chaque niveau). La catégorie touchée reste à la même
      // place à l'écran, même si celle qu'on referme au-dessus contenait des centaines d'exercices.
      const sum = d.firstChild;
      sum.addEventListener('click', (e) => {
        e.preventDefault();
        const top = sum.getBoundingClientRect().top;
        const opening = !d.open;
        if (opening && d.parentElement) d.parentElement.querySelectorAll(':scope > details.group[open]').forEach((o) => { if (o !== d) o.open = false; });
        d.open = opening;
        if (opening) ensure();   // contenu ajouté tout de suite, pour que la page ait sa hauteur finale
        const shift = sum.getBoundingClientRect().top - top;
        if (shift) window.scrollBy(0, shift);
      });
      d.addEventListener('toggle', () => {
        if (d.open) { ensure(); toggled.add(key); } else {
          toggled.delete(key);
          if (content) { content.querySelectorAll('.thumb').forEach((t) => { if (thumbIO) thumbIO.unobserve(t); if (t._play) t._play(false); }); content.remove(); content = null; }
        }
      });
      return d;
    }
    const leafList = (id) => (S.byLeaf.get(id) || []).filter(inTab);

    function renderTabs(hidden) {
      tabBar.textContent = '';
      tabBar.hidden = hidden;
      for (const [id, label] of TABS) {
        tabBar.append(h('button', { type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(tab === id), text: label,
          onclick: () => { if (tab !== id) { tab = id; render(); } } }));
      }
    }

    function render() {
      body.textContent = '';
      if (S.loadError || !S.exercises.length) {
        renderTabs(true);
        body.append(h('div', { class: 'loader' },
          h('strong', { text: T('Liste des exercices indisponible') }),
          h('p', { class: 'err', text: T('Le fichier des exercices n’a pas pu être lu. Vérifie ta connexion puis réessaie.') }),
          h('button', { type: 'button', class: 'btn primary', text: T('Réessayer'), onclick: async () => { await loadExercises(); render(); } })));
        return;
      }
      const raw = search.value.trim();
      renderTabs(!!raw);
      if (raw || nF()) {
        // Recherche dans tous les exercices, puis les filtres choisis.
        const dset = doneIds();
        const found = raw ? searchExercises(raw) : S.exercises.slice().sort((a, b) => dn(a).localeCompare(dn(b), 'fr'));
        const hits = found.filter((ex) => passF(ex, dset));
        body.append(h('p', { class: 'res-n', text: plural(hits.length, 'exercice', 'exercices') }));
        if (!hits.length) { body.append(h('p', { class: 'empty-note', text: raw && !found.length ? T('Aucun exercice ne correspond à « {0} ».', raw) : T('Aucun exercice avec ces filtres.') })); return; }
        body.append(h('div', { class: 'results' }, hits.slice(0, 80).map((ex) => exRow(ex, true))));
        if (hits.length > 80) body.append(h('p', { class: 'empty-note more', text: T('{0} résultats, les 80 premiers sont affichés. Précise ta recherche ou ajoute un filtre.', hits.length) }));
        return;
      }
      tabBar.hidden = true;
      const pickGrp = (g) => { grp = g; sub = 'all'; fine = 'all'; toggled.clear(); render(); window.scrollTo(0, 0); };
      if (!grp) {
        // Les tuiles : Favoris, chaque groupe musculaire, Étirements.
        const nMusc = (id) => S.exercises.filter((ex) => ex.top === id && !ex.st).length;
        const nFav = S.exercises.filter((ex) => S.favs.has(ex.id)).length;
        const nStr = S.exercises.filter((ex) => ex.st).length;
        const tile = (g, label, n, cls, ic) => h('button', { type: 'button', class: 'mtile ' + (cls || ''), style: GROUPS.get(g) ? { '--c': GROUPS.get(g).color } : null, onclick: () => pickGrp(g) },
          h('span', { class: 'mt-top' }, ic ? icon(ic, ic === 'star' ? 'fill' : '') : h('span', { class: 'mt-dot', 'aria-hidden': 'true' }), h('span', { class: 'mt-n', text: fmtNum(n) })),
          h('strong', { text: label }));
        body.append(h('h2', { class: 'lib-q', text: T('Choisis un muscle') }),
          h('div', { class: 'mtiles' },
            tile('fav', T('Favoris'), nFav, 'acc', 'star'),
            TREE.filter((t) => nMusc(t.id)).map((t) => tile(t.id, t.label, nMusc(t.id), '', null)),
            nStr ? tile('str', T('Étirements'), nStr, 'vio', 'body') : null));
        return;
      }
      const gLabel = grp === 'fav' ? T('Favoris') : grp === 'str' ? T('Étirements') : TREE.find((t) => t.id === grp).label;
      body.append(h('div', { class: 'grp-head' },
        h('button', { type: 'button', class: 'pill', onclick: () => pickGrp(null) }, icon('left'), T('Muscles')),
        h('h2', { text: gLabel }),
        grp !== 'fav' && grp !== 'str' && !pick && anatHas(grp) ? h('button', { type: 'button', class: 'pill', onclick: () => openAnat(grp) }, icon('body'), T('Anatomie')) : null,
        grp === 'fav' && !pick ? h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Exporter ou importer les favoris'), onclick: () => actionSheet(T('Favoris'), [
          { icon: 'export', label: T('Exporter les favoris'), run: exportFavs },
          { icon: 'import', label: T('Importer des favoris'), run: () => favIn.click() }]) }, icon('dots', 'fill')) : null,
        grp === 'fav' ? favIn : null));
      if (grp !== 'fav' && grp !== 'str') {
        // Un groupe musculaire : ses sous-groupes en pastilles, puis la liste.
        tab = 'musc';
        const t = TREE.find((x) => x.id === grp);
        const subs = (t.subs || []).filter((x) => leafList(x.id).length);
        if (subs.length) {
          if (sub !== 'all' && !subs.some((x) => x.id === sub)) sub = 'all';
          body.append(h('div', { class: 'chips scroll', role: 'group', 'aria-label': T('Groupe musculaire') },
            [['all', T('Tout')]].concat(subs.map((x) => [x.id, x.label])).map(([id, label]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(sub === id),
              onclick: () => { sub = id; fine = 'all'; keepChips(1); } }, label))));
        }
        // 0.12.1 : la rangée de pastilles reste où elle était après un toucher (n premières rangées).
        const keepChips = (n) => { const s = [...body.querySelectorAll('.chips.scroll')].map((x) => x.scrollLeft); render(); body.querySelectorAll('.chips.scroll').forEach((x, i) => { if (i < n) x.scrollLeft = s[i] || 0; }); };
        let list = subs.length ? (sub === 'all' ? subs.flatMap((x) => leafList(x.id)) : leafList(sub)) : leafList(t.id);
        // 0.12.0 : muscles précis (exercices 3D) de cette catégorie : on peut en choisir un.
        const leaves = new Set(subs.length ? (sub === 'all' ? subs.map((x) => x.id) : [sub]) : [t.id]);
        const whole = new Set(TREE.flatMap((x) => (x.m || []).concat(...(x.subs || []).map((s) => s.m))));
        const fines = [...new Set(list.flatMap((ex) => (ex.pm || []).concat(ex.sm || [])))].filter((m) => !whole.has(m) && leaves.has(LEAF_OF.get(m)))
          .sort((a, b) => frMuscle(a).localeCompare(frMuscle(b), 'fr'));
        if (!fines.includes(fine)) fine = 'all';
        if (fines.length && !(subs.length && sub === 'all')) {   // 0.15.1 : pas deux rangées « Tout » et « Tous les muscles » allumées ensemble
          body.append(h('div', { class: 'chips scroll', role: 'group', 'aria-label': T('Muscle précis') },
            [['all', T('Tous les muscles')]].concat(fines.map((m) => [m, frMuscle(m)])).map(([id, label]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(fine === id),
              onclick: () => { fine = id; keepChips(2); } }, label))));
        }
        if (fine !== 'all') {   // principal d'abord, puis secondaire
          const has = (ex, k) => (ex[k] || []).includes(fine);
          list = list.filter((ex) => has(ex, 'pm') || has(ex, 'sm')).sort((a, b) => has(b, 'pm') - has(a, 'pm'));
        }
        if (!list.length) { body.append(h('p', { class: 'empty-note', text: T('Aucun exercice dans cette catégorie.') })); return; }
        body.append(h('div', { class: 'results' }, list.map((ex) => exRow(ex))));
        return;
      }
      tab = grp;
      const wrapG = h('div', { class: 'groups' });
      for (const t of TREE) {
        if (t.subs) {
          const subs = t.subs.filter((s) => leafList(s.id).length);
          const total = subs.reduce((n, s) => n + leafList(s.id).length, 0);
          if (!total) continue;
          wrapG.append(group(t.id, t.label, total, () => h('div', { class: 'subgroups' },
            subs.map((s) => group(t.id + '/' + s.id, s.label, leafList(s.id).length, () => h('div', { class: 'exlist' }, leafList(s.id).map((ex) => exRow(ex))), 'sub')))));
        } else {
          const list = leafList(t.id);
          if (!list.length) continue; // une catégorie sans exercice n'est pas affichée
          wrapG.append(group(t.id, t.label, list.length, () => h('div', { class: 'exlist' }, list.map((ex) => exRow(ex)))));
        }
      }
      // Favoris : exporter seulement les favoris, ou importer ceux d'un fichier.
      if (!wrapG.childElementCount) {
        body.append(h('p', { class: 'empty-note', text: tab === 'fav' ? T('Aucun favori pour l’instant. Touche l’étoile à côté d’un exercice pour le retrouver ici, rangé par catégorie.') : T('Aucun exercice dans cet onglet.') }));
        return;
      }
      body.append(wrapG);
    }

    let t;
    search.addEventListener('input', () => { clearBtn.hidden = !search.value; clearTimeout(t); t = setTimeout(render, 60); });
    render();
    return wrap;
  }

  /* ---------- historique ---------- */
  function viewHistory() {
    const wrap = h('main', { class: 'page history' });
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    wrap.append(h('header', { class: 'bar' }, backBtn(), h('h1', { class: 'grow', text: T('Historique') }),
      h('button', { type: 'button', class: 'textbtn danger', text: T('Tout supprimer'), onclick: wipeAll })));
    wrap.append(h('div', { class: 'tools' },
      h('button', { type: 'button', class: 'pill', onclick: exportData }, icon('export'), T('Exporter')),
      h('button', { type: 'button', class: 'pill', onclick: () => fileIn.click() }, icon('import'), T('Importer')), fileIn));
    const list = h('div');
    wrap.append(list);

    function render() {
      list.textContent = '';
      if (!S.entries.length) { list.append(h('p', { class: 'empty-note', text: T('Aucune série enregistrée. Elles apparaîtront ici dès ta première validation.') })); return; }
      const sorted = [...S.entries].sort((a, b) => b.ts - a.ts || (b.created || 0) - (a.created || 0));
      let cur = '';
      for (const e of sorted) {
        const k = dayKey(e.ts);
        if (k !== cur) { cur = k; list.append(h('div', { class: 'dayhead', text: dayLabel(new Date(e.ts)) })); }
        const ex = getEx(e.exerciseId, e.name);
        list.append(h('div', { class: 'hrow' },
          h('button', { type: 'button', class: 'hedit', 'aria-label': T('Modifier : ') + dn(ex) + ', ' + entryText(e), onclick: () => editEntry(e, render) }, h('div', { class: 'nm', text: dn(ex) }),
            h('div', { class: 'meta' }, h('b', { text: entryText(e) }), (e.c === 1 ? '' : T(' · total ') + fmtNum(e.w * e.r)) + ' · ' + fTime.format(e.ts))),
          h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Supprimer cette série'), onclick: () => removeOne(e) }, icon('trash'))));
      }
    }
    function removeOne(e) {
      const idx = S.entries.findIndex((x) => x.id === e.id);
      if (idx < 0) return;
      S.entries.splice(idx, 1);
      saveUser(); render();
      toast(T('Série supprimée'), { ms: 5000, action: () => { S.entries.push(e); saveUser(); render(); } });
    }
    async function wipeAll() {
      const nSess = Object.keys(S.sessions).length + Object.keys(S.days).length;
      if (!S.entries.length && !nSess) { toast(T('Il n’y a rien à supprimer.')); return; }
      const ok = await confirmDialog({ title: T('Êtes-vous sûr de vouloir faire ça ?'), text: T('Toutes les séries (') + S.entries.length + T('), les noms et notes des journées seront supprimés. Tes favoris, tes notes d’exercices et tes séances sont conservés.'), yes: T('Oui'), no: T('Non') });
      if (!ok) return;
      await wipeHistory(); render(); toast(T('Historique supprimé'));
    }
    fileIn.addEventListener('change', async () => {
      const f = fileIn.files && fileIn.files[0]; fileIn.value = '';
      if (!f) return;
      const res = await importFile(f);
      if (res) render();
    });
    render();
    return wrap;
  }
  /* ---------- export et import ----------
     Export complet (Historique) : tout ce que tu as rempli. Exports partiels : favoris (onglet Favoris
     de la bibliothèque) ou séances (Mes séances). Un import ajoute ce qui manque, sans rien
     effacer ni créer de doublon. */
  const stamp = () => dayKey(Date.now());
  async function exportData() {
    const data = Object.assign({ app: 'WorkLog', version: DATA_V, kind: 'all', exportedAt: new Date().toISOString() }, userData());
    data.favorites = data.favs; delete data.favs;
    const ok = await shareFile('worklog-' + stamp() + '.json', JSON.stringify(data, null, 2), 'application/json');
    if (ok) {
      toast(T('Sauvegarde prête : enregistre-la dans ton dossier.'));
      try { localStorage.setItem(LAST_EXPORT_KEY, String(Date.now())); } catch (e) { /* ignoré */ }
    }
    return ok;
  }
  const LAST_EXPORT_KEY = 'worklog-last-export';   // date du dernier export, sur ce téléphone seulement (pas synchronisée)
  async function exportFavs() {
    if (!S.favs.size) { toast(T('Aucun favori à exporter.')); return; }
    const names = {};
    for (const id of S.favs) names[id] = getEx(id).name;
    const data = { app: 'WorkLog', version: DATA_V, kind: 'favorites', exportedAt: new Date().toISOString(), favorites: [...S.favs], names };
    const ok = await shareFile('worklog-favoris-' + stamp() + '.json', JSON.stringify(data, null, 2), 'application/json');
    if (ok) toast(T('{0} prêts : enregistre le fichier.', plural(S.favs.size, 'favori', 'favoris')));
  }
  async function exportPlans(ids) {
    const plans = S.plans.filter((p) => ids.includes(p.id));
    if (!plans.length) return;
    const data = { app: 'WorkLog', version: DATA_V, kind: 'plans', exportedAt: new Date().toISOString(), plans,
      folders: [...new Set(plans.map((p) => p.folder).filter(Boolean))] };
    const ok = await shareFile('worklog-seances-' + stamp() + '.json', JSON.stringify(data, null, 2), 'application/json');
    if (ok) toast(T('{0} prêtes : enregistre le fichier.', plural(plans.length, 'séance', 'séances')));
  }
  /* Choix des séances à exporter : toutes, ou seulement celles cochées. */
  function exportPlansSheet() {
    if (!S.plans.length) { toast(T('Aucune séance à exporter.')); return; }
    const sel = new Set(S.plans.map((p) => p.id));
    bottomSheet((box, close) => {
      box.append(h('h2', { class: 'bs-title', text: T('Exporter des séances') }));
      const all = h('input', { type: 'checkbox' });
      const go = h('button', { type: 'button', class: 'btn primary wide' });
      const boxes = [];
      const paint = () => { all.checked = sel.size === S.plans.length; all.indeterminate = sel.size > 0 && sel.size < S.plans.length; go.textContent = T('Exporter ({0})', sel.size); go.disabled = !sel.size; boxes.forEach(([cb, id]) => { cb.checked = sel.has(id); }); };
      all.addEventListener('change', () => { if (all.checked) S.plans.forEach((p) => sel.add(p.id)); else sel.clear(); paint(); });
      box.append(h('label', { class: 'gs-row allrow' }, all, h('span', { class: 'gl', text: T('Tout sélectionner') })));
      const list = h('div', { class: 'gs-list' });
      const folders = allFolders().concat(['']);
      for (const f of folders) {
        const ps = S.plans.filter((p) => p.folder === f).sort((a, b) => planTitle(a).localeCompare(planTitle(b), LANG));
        if (!ps.length) continue;
        list.append(h('p', { class: 'gs-head', text: f || T('Sans dossier') }));
        for (const p of ps) {
          const cb = h('input', { type: 'checkbox' });
          cb.addEventListener('change', () => { if (cb.checked) sel.add(p.id); else sel.delete(p.id); paint(); });
          boxes.push([cb, p.id]);
          list.append(h('label', { class: 'gs-row' }, cb, h('span', { class: 'gl', text: planTitle(p) }), h('span', { class: 'gm', text: plural(p.items.length, 'exercice', 'exercices') })));
        }
      }
      go.addEventListener('click', () => close(() => exportPlans([...sel])));
      box.append(list, go, h('button', { type: 'button', class: 'btn ghost wide bs-cancel', text: T('Annuler'), onclick: () => close() }));
      paint();
    });
  }
  /* Ajoute le contenu d'un fichier WorkLog. parts : ce qu'on prend du fichier ('favs', 'plans') ; absent = tout.
     sync : fusion avec le NAS, la suppression gagne (champ gone) ; l'import d'un fichier ne le passe pas et reprend tout. */
  function mergeData(d, parts, sync) {
    const want = (k) => !parts || parts.includes(k);
    const res = { added: 0, dupes: 0, invalid: 0, favs: 0, plans: 0, plansDup: 0 };
    // Avant tout ajout : sinon saveUser croirait les séries supprimées revenues.
    const rg = sync ? cleanGone(d.gone) : null;
    if (sync) {
      // Contrat 3 : une suppression d'avant le dernier échange présente d'un seul côté a été annulée de l'autre côté.
      // Côté NAS seul : seulement si ce téléphone l'a annulée (NAS.back), sinon c'est une suppression faite hors ligne ailleurs.
      const lg = S.gone.ids; const ids = Object.create(null); const base = NAS.base || 0; const back = NAS.back || {};
      for (const id of new Set([...Object.keys(lg), ...Object.keys(rg.ids)])) {
        const l = lg[id] || 0; const r = rg.ids[id] || 0;
        if ((l && r) || Math.max(l, r) > base || (!l && !Object.hasOwn(back, id))) ids[id] = Math.max(l, r);
      }
      S.gone.ids = ids;
      S.entries = S.entries.filter((e) => !S.gone.ids[e.id]);
    }
    if (want('entries') && Array.isArray(d.entries)) {
      // Chaque série a son identifiant : une série déjà présente n'est pas ajoutée deux fois
      // (deux séries identiques faites à la même minute restent bien deux séries).
      const ids = new Set(S.entries.map((e) => e.id));
      for (const raw of d.entries) {
        if (!validEntry(raw)) { res.invalid++; continue; }
        if (ids.has(raw.id)) { res.dupes++; continue; }
        if (sync && S.gone.ids[raw.id]) continue;
        const e = normEntry(raw);
        S.entries.push(e); ids.add(e.id); res.added++;
      }
    }
    if (want('favs')) {
      const favs = Array.isArray(d.favorites) ? d.favorites : Array.isArray(d.favs) ? d.favs : [];
      favs.forEach((id) => { if (typeof id === 'string' && !S.favs.has(id)) { S.favs.add(id); res.favs++; } });
    }
    if (want('all')) {
      // Noms de séances, notes, journées : on ajoute ceux qui manquent, sans écraser ceux déjà présents.
      // Synchro : le côté au « Tout supprimer » le plus récent garde seul ses noms de séances et journées.
      const lw = S.gone.wipe; const rw = sync ? rg.wipe : lw;
      if (rw > lw) { S.sessions = {}; S.days = {}; S.gone.wipe = rw; }
      const take = rw >= lw;
      if (take) for (const [k, v] of Object.entries(cleanSessions(d.sessions))) if (!S.sessions[k]) S.sessions[k] = v;
      for (const [k, v] of Object.entries(cleanNotes(d.notes))) if (!S.notes[k]) S.notes[k] = v;
      for (const [k, v] of Object.entries(cleanAvis(d.avis))) if (!S.avis[k]) S.avis[k] = v;
      const pg = cleanProg(d.prog); if (pg && (!S.prog || pg.start > S.prog.start)) S.prog = pg;
      if (take) for (const [k, v] of Object.entries(cleanDays(d.days))) if (!S.days[k]) S.days[k] = v;
    }
    if (want('plans')) {
      const sigOf = (p) => planSig(Object.assign({}, p, { folder: '' }));
      const have = new Set(S.plans.map((p) => p.id)); const sigs = new Set(S.plans.map(sigOf));
      for (const p of cleanPlans(d.plans)) {
        if (have.has(p.id) || sigs.has(sigOf(p))) { res.plansDup++; continue; }
        S.plans.push(p); have.add(p.id); sigs.add(sigOf(p)); res.plans++;
        if (p.folder && !S.folders.includes(p.folder)) S.folders.push(p.folder);
      }
      S.folders = cleanFolders(S.folders.concat(want('all') && Array.isArray(d.folders) ? d.folders : []));
    }
    if (want('all')) {
      const have = new Set(S.schedules.map((x) => x.id));
      for (const sc of cleanSchedules(d.schedules)) if (!have.has(sc.id) && S.plans.some((p) => p.id === sc.plan)) S.schedules.push(sc);
      const st = cleanSettings(d.settings);
      if (st.bw && !bwKg()) S.settings.bw = st.bw;
      for (const [k, v] of Object.entries(st.steps)) if (!S.settings.steps[k]) S.settings.steps[k] = v;
      if (st.diag) S.settings.diag = true;
      if (st.nas.url && !S.settings.nas.url) S.settings.nas = st.nas;
    }
    return res;
  }
  async function readWorkLog(file) {
    if (file.size > 20 * 1024 * 1024) throw new Error('trop gros');
    const d = JSON.parse(await file.text());
    if (!d || d.app !== 'WorkLog') throw new Error('format');
    return d;
  }
  /* Import depuis Historique : tout le contenu du fichier. */
  async function importFile(file) {
    try {
      const d = await readWorkLog(file);
      if (!Array.isArray(d.entries) && !Array.isArray(d.plans) && !Array.isArray(d.favorites)) throw new Error('format');
      // 0.8.9 : une sauvegarde complète remplace les données de l'app (avant : elle s'ajoutait aux données présentes).
      const full = d.kind !== 'favorites' && d.kind !== 'plans';
      const reprise = full && lsGet(REPRISE_KEY) === '1';   // 0.21.0 : après des séries illisibles, rien de ce qui a été sauvé n'est remplacé
      if (full && !reprise && hasUserData()) {
        if (!(await confirmDialog({ title: T('Remplacer tes données ?'), text: T('Les séries, séances et favoris de l’app seront remplacés par ceux du fichier. Les réglages restent.'), yes: T('Remplacer'), no: T('Annuler') }))) return false;
      }
      if (full && !reprise) clearUserData();
      const r = mergeData(d, d.kind === 'favorites' ? ['favs'] : d.kind === 'plans' ? ['plans'] : null);
      await saveUser();
      if (reprise && r.added) lsSet(REPRISE_KEY, '');
      await migrateAliases();
      const bits = [];
      if (Array.isArray(d.entries)) bits.push(plural(r.added, 'série ajoutée', 'séries ajoutées') + (r.dupes ? ', ' + plural(r.dupes, 'déjà présente', 'déjà présentes') : '') + (r.invalid ? ', ' + plural(r.invalid, 'ligne invalide ignorée', 'lignes invalides ignorées') : ''));
      if (r.favs) bits.push(plural(r.favs, 'favori ajouté', 'favoris ajoutés'));
      if (r.plans) bits.push(plural(r.plans, 'séance ajoutée', 'séances ajoutées'));
      toast(bits.join(' · ') || T('Rien de nouveau dans ce fichier.'), { ms: 4500 });
      return true;
    } catch (e) {
      toast(T('Fichier non reconnu : choisis une sauvegarde WorkLog (.json).'));
      return false;
    }
  }
  /* Import partiel : seulement les favoris, ou seulement les séances, d'un fichier WorkLog (partiel ou complet). */
  async function importPart(file, part) {
    try {
      const d = await readWorkLog(file);
      const r = mergeData(d, [part]);
      await saveUser();
      await migrateAliases();
      if (part === 'favs') toast(r.favs ? plural(r.favs, 'favori ajouté', 'favoris ajoutés') : T('Aucun nouveau favori dans ce fichier.'));
      else toast(r.plans ? plural(r.plans, 'séance ajoutée', 'séances ajoutées') + (r.plansDup ? ', ' + plural(r.plansDup, 'déjà présente', 'déjà présentes') : '') : T('Aucune nouvelle séance dans ce fichier.'), { ms: 4500 });
      return true;
    } catch (e) {
      toast(T('Fichier non reconnu : choisis un fichier WorkLog (.json).'));
      return false;
    }
  }
  const filePicker = (onFile) => {
    const inp = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    inp.addEventListener('change', () => { const f = inp.files && inp.files[0]; inp.value = ''; if (f) onFile(f); });
    return inp;
  };

  /* ---------- séances : données d'une journée ---------- */
  function daysIndex() {
    const m = new Map();
    for (const e of S.entries) { const k = dayKey(e.ts); if (!m.has(k)) m.set(k, []); m.get(k).push(e); }
    return m;
  }
  function dayStats(list) {
    return { nEx: new Set(list.map((e) => e.exerciseId)).size, nSets: list.length, load: list.reduce((n, e) => n + (e.c === 1 || e.ty === 'e' ? 0 : e.w * e.r), 0) };
  }
  const todayKey = () => dayKey(Date.now());
  function dayMeta(key, create) {
    if (!S.days[key] && create) S.days[key] = { order: [], plan: {}, note: '' };
    return S.days[key] || null;
  }
  const dayEntries = (key) => S.entries.filter((e) => dayKey(e.ts) === key).sort((a, b) => a.ts - b.ts || (a.created || 0) - (b.created || 0));
  /* Ordre des exercices d'une journée : l'ordre choisi, puis les exercices faits sans y figurer. */
  function dayOrder(key) {
    const d = S.days[key];
    const ids = d ? d.order.slice() : [];
    for (const e of dayEntries(key)) if (!ids.includes(e.exerciseId)) ids.push(e.exerciseId);
    return ids;
  }
  /* 0.8.2 : les séances d'une journée, dans l'ordre où elles ont été prévues (la première en haut,
     celles ajoutées ensuite en dessous), puis les exercices ajoutés à la main.
     La première séance porte le nom donné à la journée (bouton « Modifier »). */
  function dayGroups(key) {
    const d = S.days[key];
    const order = dayOrder(key);
    const groups = [];
    const seen = new Set();
    for (const pid of (d && d.src) || []) {
      const p = S.plans.find((x) => x.id === pid);
      if (!p) continue;
      const inPlan = new Set(p.items.map((it) => it.ex));
      const ids = order.filter((id) => inPlan.has(id) && !seen.has(id));
      if (!ids.length) continue;
      ids.forEach((id) => seen.add(id));
      groups.push({ plan: p, ids });
    }
    const rest = order.filter((id) => !seen.has(id));
    const s = S.sessions[key];
    const own = s && d ? d.own : null;
    if (rest.length) {
      // Une séance recopiée (« Refaire cette séance ») qui a donné son nom à la journée est une séance à part
      // entière : elle a sa carte, et elle passe en haut car elle a été choisie en premier.
      const copy = own === 'copy' && groups.length > 0;
      if (copy) groups.unshift({ plan: null, ids: rest, loose: false });
      else groups.push({ plan: null, ids: rest, loose: groups.length > 0 });
    }
    // Le nom de la journée va à la séance qui l'a donné ; sinon (anciennes données, nom choisi à la main) à la première.
    let named = s ? groups.findIndex((g) => (own === 'copy' ? !g.plan : g.plan && g.plan.id === own)) : -1;
    if (s && named < 0) named = 0;
    groups.forEach((g, i) => {
      if (i === named) { g.title = sessionTitle(s); g.main = s.main; g.sec = s.sec; g.named = true; }
      else if (g.plan) { g.title = planTitle(g.plan); g.main = GROUPS.has(g.plan.main) ? g.plan.main : guessMain(g.ids); g.sec = g.plan.sec || []; }
      else { g.title = T('Exercices ajoutés'); g.main = guessMain(g.ids); g.sec = []; }
    });
    return groups;
  }
  const dayFlow = (key) => dayGroups(key).flatMap((g) => g.ids);
  /* La prochaine série prévue d'un exercice, si elle est complète : elle se valide d'un appui. */
  function plannedNext(key, id) {
    const d = S.days[key];
    const p = d && d.plan[id];
    if (!p || !p.length) return null;
    const q = planState(p, dayEntries(key).filter((e) => e.exerciseId === id));
    const st = q.left[0];
    const ex = getEx(id);
    if (!st || ex.missing) return null;
    const out = (vals) => ({ n: q.done + 1, of: q.of, vals, text: plannedText(st) });
    if (cardioKind(ex)) return fin(st.dur) && st.dur > 0 ? out({ c: 1, dur: st.dur }) : null;
    if (st.dur !== undefined || !(fin(st.r) && st.r > 0)) return null;
    if (st.bw) { if (!canBW(ex) || !bwKg()) return null; const r = valsToEntry({ w: fin(st.w) ? st.w : 0, r: st.r, bw: true }); return r.ok ? out(r.vals) : null; }
    return fin(st.w) && st.w > 0 ? out({ w: r2(st.w), r: st.r }) : null;
  }
  function guessMain(ids) {
    const c = new Map();
    for (const id of ids) { const ex = S.byId.get(id); if (ex) c.set(ex.leaf, (c.get(ex.leaf) || 0) + 1); }
    const g = [...c.entries()].sort((a, b) => b[1] - a[1])[0];
    return g ? g[0] : '';
  }
  /* Prépare une journée à partir d'une séance ou d'une ancienne journée. */
  function startDay(key, src) {
    const d = dayMeta(key, true);
    delete d.hidden;
    d.order = dayOrder(key);
    for (const it of src.items) {
      if (!d.order.includes(it.ex)) d.order.push(it.ex);
      let sets = (it.sets || []).filter(keepSet);
      // 0.10.0 : dernière semaine du cycle : environ 40 % de séries en moins (échauffements gardés).
      if (src.id && progPlan(src.id) && progWeek(key) === S.prog.weeks) { const nrm = sets.filter((x) => x.ty !== 'e'); sets = sets.filter((x) => x.ty === 'e').concat(nrm.slice(0, Math.max(1, Math.ceil(nrm.length * 0.6)))); }
      if (sets.length) d.plan[it.ex] = sets.map(cleanSet);
    }
    // 0.8.7 : liaisons de la séance copiées sur la journée (un exercice déjà lié ce jour-là garde sa liaison).
    for (const l of src.links || []) if (l.every((x) => d.order.includes(x) && !linkOf(d.links, x))) d.links = (d.links || []).concat([l.slice()]);
    // La journée garde le lien vers la séance d'origine (pour la retirer si la séance est supprimée).
    if (src.id && S.plans.some((p) => p.id === src.id)) d.src = [...new Set((d.src || []).concat(src.id))];
    const main = GROUPS.has(src.main) ? src.main : guessMain(src.items.map((it) => it.ex));
    if (main && !S.sessions[key]) {
      S.sessions[key] = { name: (src.name || '').trim(), main, sec: (src.sec || []).filter((x) => GROUPS.has(x) && x !== main) };
      d.own = src.id && S.plans.some((p) => p.id === src.id) ? src.id : 'copy';
    }
  }
  const sessionTitle = (s) => s.name || GROUPS.get(s.main).label;

  /* ---------- programmation des séances ----------
     Une date précise : la séance est ajoutée tout de suite à ce jour du calendrier.
     Une répétition (chaque semaine, toutes les 2 à 4 semaines, certains jours) : chaque date est
     affichée dans le calendrier et ajoutée au jour même (ou quand on ouvre ce jour à l'avance). */
  const wdOf = (key) => (keyDate(key).getDay() + 6) % 7;   // 0 = lundi … 6 = dimanche
  const mondayOf = (key) => { const d = keyDate(key); d.setDate(d.getDate() - wdOf(key)); return d.getTime(); };
  const WD = (style) => [0, 1, 2, 3, 4, 5, 6].map((i) => new Intl.DateTimeFormat(LOC(), { weekday: style }).format(new Date(2024, 0, 1 + i)));
  /* Contrat 5, modes (b), (c), (d) : écarts comptés sur les dates en UTC (Date.UTC), un changement d'heure n'a aucun effet.
     Mois : quantième de start, ou dernier jour d'un mois plus court (Date.UTC(y, m, 0) = dernier jour du mois m). */
  const ymd = (key) => key.split('-').map(Number);
  const utcDay = (key) => { const [y, m, d] = ymd(key); return Date.UTC(y, m - 1, d) / 86400000; };
  function occursEvery(sc, key) {
    if (key < sc.start || (sc.until && key > sc.until)) return false;
    if (sc.unit !== 'm') return (utcDay(key) - utcDay(sc.start)) % (sc.unit === 'w' ? 7 * sc.every : sc.every) === 0;
    const [y0, m0, d0] = ymd(sc.start); const [y, m, d] = ymd(key);
    return ((y - y0) * 12 + m - m0) % sc.every === 0 && d === Math.min(d0, new Date(Date.UTC(y, m, 0)).getUTCDate());
  }
  function occurs(sc, key) {
    if (sc.unit) return occursEvery(sc, key);
    if (key < sc.start || (sc.until && key > sc.until) || !sc.days.includes(wdOf(key))) return false;
    return Math.round((mondayOf(key) - mondayOf(sc.start)) / (7 * 86400000)) % sc.every === 0;
  }
  const pendingFor = (key) => S.schedules.filter((sc) => !sc.made.includes(key) && occurs(sc, key) && S.plans.some((p) => p.id === sc.plan));
  /* Ajoute au jour les séances programmées (aujourd'hui ou un jour à venir). */
  function materialize(key) {
    const tk = todayKey();
    if (key < tk) return false;
    const list = pendingFor(key);
    if (!list.length) return false;
    for (const sc of list) { startDay(key, S.plans.find((x) => x.id === sc.plan)); sc.made.push(key); }
    S.schedules.forEach((sc) => { sc.made = sc.made.filter((k) => k >= tk); });
    saveUser();
    return true;
  }
  const joinList = (arr) => (arr.length < 2 ? arr.join('') : arr.slice(0, -1).join(', ') + ' ' + T('et') + ' ' + arr[arr.length - 1]);
  /* 0.8.7 : modes du contrat 5 (« tous les 3 jours », « toutes les 2 semaines, le jeudi », « tous les mois, le 31 »).
     short : sans la date de départ (pastille de « Mes séances »). */
  function schedText(sc, short) {
    let rep;
    // 0.11.0 : pastille de la liste en forme courte (« 3 j », « 2 sem. · dim. ») : le nom de la séance garde la place.
    if (short === 'pill') {
      const wd = (i) => WD('short')[i];
      if (sc.unit === 'd') return sc.every === 1 ? T('tous les jours') : T('{0} j', sc.every);
      if (sc.unit === 'm') { const q = ymd(sc.start)[2]; return (sc.every === 1 ? T('tous les mois') : T('{0} mois', sc.every)) + ' · ' + (q === 1 ? T('1er') : String(q)); }
      const days = sc.unit === 'w' ? wd(wdOf(sc.start)) : sc.days.map(wd).join(', ');
      return sc.every === 1 ? days : T('{0} sem. · {1}', sc.every, days);
    }
    if (sc.unit === 'd') rep = sc.every === 1 ? T('tous les jours') : T('tous les {0} jours', sc.every);
    else if (sc.unit === 'w') { const wd = WD('long')[wdOf(sc.start)]; rep = sc.every === 1 ? T('chaque {0}', wd) : T('toutes les {0} semaines, le {1}', sc.every, wd); }
    else if (sc.unit === 'm') { const q = ymd(sc.start)[2]; rep = (sc.every === 1 ? T('tous les mois') : T('tous les {0} mois', sc.every)) + ', ' + T('le {0}', q === 1 ? T('1er') : String(q)); }
    else {
      const names = WD('long'); const days = joinList(sc.days.map((i) => names[i]));
      rep = sc.every === 1 ? T('chaque {0}', days) : T('toutes les {0} semaines : {1}', sc.every, days);
    }
    return rep + (short ? '' : ' · ' + T('à partir du {0}', fDayShort.format(keyDate(sc.start)))) + (sc.until ? ' · ' + T('jusqu’au {0}', fDayShort.format(keyDate(sc.until))) : '');
  }
  /* Les n prochaines dates d'une programmation, à partir d'aujourd'hui. */
  function nextDates(sc, n) {
    const out = []; const d = keyDate(sc.start > todayKey() ? sc.start : todayKey());
    for (let i = 0; i < 2000 && out.length < n; i++) {
      const k = dayKey(d.getTime());
      if (sc.until && k > sc.until) break;
      if (occurs(sc, k)) out.push(k);
      d.setDate(d.getDate() + 1);
    }
    return out;
  }
  /* Retire d'un ou plusieurs jours les exercices prévus (pas encore faits) d'une séance.
     keys absent : tous les jours liés à cette séance. Les séries déjà faites restent. */
  function unplan(p, keys) {
    const ids = new Set(p.items.map((it) => it.ex));
    const nm = p.name.trim();
    for (const [k, d] of Object.entries(S.days)) {
      if (keys && !keys.includes(k)) continue;
      const linked = (d.src || []).includes(p.id) || (!d.src && nm && S.sessions[k] && S.sessions[k].name === nm);
      if (!linked) continue;
      const done = new Set(dayEntries(k).map((e) => e.exerciseId));
      d.order = d.order.filter((id) => done.has(id) || !ids.has(id));
      for (const id of Object.keys(d.plan)) if (!done.has(id) && ids.has(id)) delete d.plan[id];
      if (d.src) { d.src = d.src.filter((x) => x !== p.id); if (!d.src.length) delete d.src; }
      if (!done.size && S.sessions[k] && (!S.sessions[k].name || S.sessions[k].name === nm)) delete S.sessions[k];
      if (!d.order.length && !d.note) delete S.days[k];
    }
  }
  /* Supprime une séance : sa programmation et ses exercices prévus non faits disparaissent du calendrier. */
  async function removePlan(p) {
    S.plans = S.plans.filter((x) => x.id !== p.id);
    S.schedules = S.schedules.filter((sc) => sc.plan !== p.id);
    unplan(p);
    await saveUser();
  }
  async function removeSchedule(sc) {
    const p = S.plans.find((x) => x.id === sc.plan);
    S.schedules = S.schedules.filter((x) => x !== sc);
    const tk = todayKey();
    if (p) unplan(p, sc.made.filter((k) => k >= tk && !dayEntries(k).length));
    await saveUser();
  }
  /* 0.8.7 (ticket 15) : « Placer » une séance : sur un jour, ou avec une fréquence (une par ligne, modifiable). */
  function placeSheet(p, after) {
    if (!p.items.length) { toast(T('Cette séance n’a pas encore d’exercice.')); return; }
    const done = after || (() => {});
    const scs = S.schedules.filter((sc) => sc.plan === p.id);
    if (scs.length < 2) { freqDialog(p, scs[0] || null, done); return; }
    bottomSheet((box, close) => {
      const opt = (ic, title, sub, run) => h('button', { type: 'button', class: 'bs-item two', onclick: () => close(run) }, icon(ic),
        h('span', { class: 'bs-tt' }, h('b', { text: title }), sub ? h('small', { text: sub }) : null));
      box.append(h('h2', { class: 'bs-title', text: T('Placer « {0} »', planTitle(p)) }),
        opt('cal', T('Sur un jour'), T('aujourd’hui, demain ou une date'), () => dayPicker(p, done)),
        // Déjà programmée : sa fréquence s'ouvre, modifiable, avec « Retirer la fréquence ».
        ...scs.map((sc) => opt('history', T('Fréquence : {0}', schedText(sc, true)), T('modifier ou retirer'), () => freqDialog(p, sc, done))),
        opt('plus', scs.length ? T('Ajouter une fréquence') : T('Avec une fréquence'), T('jours de la semaine, ou tous les N jours, semaines, mois'), () => freqDialog(p, null, done)),
        h('button', { type: 'button', class: 'btn ghost wide bs-cancel', text: T('Annuler'), onclick: () => close() }));
    });
  }
  /* « Sur quel jour ? » : Aujourd'hui, Demain ou une date ; un jour déjà prévu propose remplacer ou ajouter (0.8.5). */
  function dayPicker(p, after) {
    const tk = todayKey();
    const tm = new Date(); tm.setDate(tm.getDate() + 1);
    const dateIn = h('input', { class: 'field left', type: 'date', id: 'pl-date', min: tk });
    dateIn.value = tk;
    const msg = h('p', { class: 'form-msg', role: 'alert' });
    let close = null;
    const place = (k) => { if (!isKey(k) || k < tk) { msg.textContent = T('Choisis une date à partir d’aujourd’hui.'); return; } close(); startPlanOn(p, k, after); };
    const box = h('div', { class: 'dialog sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
      h('h2', { id: 'dlg-t', text: T('Sur quel jour ?') }),
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn ghost', text: T('Aujourd’hui'), onclick: () => place(tk) }),
        h('button', { type: 'button', class: 'btn ghost', text: T('Demain'), onclick: () => place(dayKey(tm.getTime())) })),
      h('label', { class: 'lbl', for: 'pl-date', text: T('Choisir une date') }), dateIn,
      h('p', { class: 'hint', text: T('Plusieurs séances peuvent être placées le même jour.') }), msg,
      h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn ghost', text: T('Annuler'), onclick: () => close() }),
        h('button', { type: 'button', class: 'btn primary', text: T('Placer'), onclick: () => place(dateIn.value) })));
    close = openModal(box);
  }
  /* Choisir la séance à placer sur un jour (page d'une journée). */
  function pickPlanFor(key, after) {
    const plans = S.plans.filter((p) => p.items.length).sort((a, b) => planTitle(a).localeCompare(planTitle(b), LANG));
    if (!plans.length) { toast(T('Crée d’abord une séance (Mes séances › Créer une séance).')); return; }
    actionSheet(T('Placer une séance'), plans.map((p) => ({ icon: 'folder', label: planTitle(p), run: () => startPlanOn(p, key, after) })));
  }
  /* Fréquence d'une séance (maquette 06) : « Jours de la semaine » (toutes les 1 à 4 semaines) ou
     « Tous les… » N jours, semaines, mois (contrat 5). sc0 : fréquence existante, modifiée sur place. */
  function freqDialog(p, sc0, after, startMode) {
    const tk = todayKey();
    const MAX = { d: 60, w: 26, m: 12 };
    let mode = sc0 ? 'freq' : startMode || 'day';   // 0.8.8 : « Un jour » ou « Une fréquence »
    const tm = new Date(); tm.setDate(tm.getDate() + 1);
    let dayK = dayKey(tm.getTime());
    const dateIn = h('input', { class: 'field left', type: 'date', min: tk, 'aria-label': T('Choisir une date') });
    dateIn.value = dayK;
    dateIn.addEventListener('change', () => { if (isKey(dateIn.value)) { dayK = dateIn.value; paintPanel(); paint(); } });
    let tab = sc0 && sc0.unit ? 'n' : 'w';
    let wEvery = sc0 && !sc0.unit ? sc0.every : 1;
    const wDays = new Set(sc0 && !sc0.unit ? sc0.days : [wdOf(tk)]);
    let nUnit = sc0 && sc0.unit ? sc0.unit : 'd';
    const startIn = h('input', { class: 'field left', type: 'date', id: 'fq-start' });
    const untilIn = h('input', { class: 'field left', type: 'date', id: 'fq-until' });
    startIn.value = sc0 ? sc0.start : tk;
    if (!sc0) startIn.min = tk;
    untilIn.value = sc0 ? sc0.until || '' : '';
    const nIn = h('input', { class: 'field fq-n', type: 'text', inputmode: 'numeric', autocomplete: 'off', enterkeyhint: 'done', 'aria-label': T('Nombre') });
    nIn.value = String(sc0 && sc0.unit ? sc0.every : 1);
    const panel = h('div', { class: 'fq-panel' });
    const sum = h('p', { class: 'fq-sum', 'aria-live': 'polite' });
    const dates = h('ul', { class: 'fq-dates' });
    const msg = h('p', { class: 'form-msg', role: 'alert' });
    const saveBtn = h('button', { type: 'button', class: 'btn acc wide', text: T('OK') });
    const freqOnly = h('div', { class: 'stack fq-rows' });
    const draft = () => {
      const base = { id: sc0 ? sc0.id : uid(), plan: p.id, start: startIn.value, until: untilIn.value || '', made: sc0 ? sc0.made.slice() : [] };
      if (tab === 'w') return Object.assign(base, { every: wEvery, days: [...wDays].sort() });
      return Object.assign(base, { every: /^\d+$/.test(nIn.value.trim()) ? Number(nIn.value.trim()) : NaN, days: [], unit: nUnit });
    };
    const problem = (sc) => (!isKey(sc.start) || (!sc0 && sc.start < tk) ? T('Choisis une date à partir d’aujourd’hui.')
      : sc.until && sc.until < sc.start ? T('La date de fin doit être après la date de début.')
        : sc.unit && !(sc.every >= 1 && sc.every <= MAX[sc.unit]) ? T('Entre un nombre de 1 à {0}.', MAX[sc.unit]) : '');
    function paintPanel() {
      const modeSeg = h('div', { class: 'seg seg-full', role: 'group', 'aria-label': T('Quand ?') },
        [['day', T('Un jour')], ['freq', T('Une fréquence')]].map(([v, t]) => h('button', { type: 'button', class: 'segb', 'aria-pressed': String(mode === v), text: t,
          onclick: () => { mode = v; paintPanel(); paint(); } })));
      panel.textContent = '';
      panel.append(modeSeg);
      freqOnly.hidden = mode === 'day';
      if (mode === 'day') {
        const chip = (k, t) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(dayK === k), text: t, onclick: () => { dayK = k; dateIn.value = k; paintPanel(); paint(); } });
        const other = dayK !== tk && dayK !== dayKey(tm.getTime());
        panel.append(h('div', { class: 'chips wrap' }, chip(tk, T('Aujourd’hui')), chip(dayKey(tm.getTime()), T('Demain')),
          h('label', { class: 'chip datechip', 'aria-pressed': String(other) }, icon('cal'), h('span', { text: other ? cap(fDayShort.format(keyDate(dayK))) : T('Choisir une date') }), dateIn)));
        return;
      }
      if (tab === 'w') {
        const dayBox = h('div', { class: 'chips wdays', role: 'group', 'aria-label': T('Jours de la semaine') });
        const short = WD('narrow'); const long = WD('long');
        short.forEach((t, i) => dayBox.append(h('button', { type: 'button', class: 'chip wd', 'aria-pressed': String(wDays.has(i)), 'aria-label': long[i], text: t,
          onclick: () => { if (wDays.has(i)) { if (wDays.size > 1) wDays.delete(i); } else wDays.add(i); paintPanel(); paint(); } })));
        panel.append(dayBox);
      }
      // « Répéter » : chaque semaine, toutes les 2 à 4 semaines (jours choisis), ou tous les N jours, semaines, mois.
      const rep = h('select', { class: 'field rsel', 'aria-label': T('Répéter') },
        [['w1', T('Chaque semaine')], ['w2', T('Toutes les 2 semaines')], ['w3', T('Toutes les 3 semaines')], ['w4', T('Toutes les 4 semaines')],
          ['nd', T('Tous les N jours')], ['nw', T('Toutes les N semaines')], ['nm', T('Tous les N mois')]].map(([v, t]) => h('option', { value: v, text: t })));
      rep.value = tab === 'w' ? 'w' + wEvery : 'n' + nUnit;
      rep.addEventListener('change', () => { const v = rep.value; if (v[0] === 'w') { tab = 'w'; wEvery = Number(v[1]); } else { tab = 'n'; nUnit = v[1]; } paintPanel(); paint(); });
      panel.append(h('label', { class: 'row sm' }, h('span', { class: 'row-t' }, h('b', { text: T('Répéter') })), rep));
      if (tab === 'n') {
        const step = (dd) => { const n = Number(nIn.value) || 0; nIn.value = String(Math.min(MAX[nUnit], Math.max(1, n + dd))); paint(); };
        panel.append(h('div', { class: 'fq-step' }, h('button', { type: 'button', class: 'qs-b', 'aria-label': T('Moins'), onclick: () => step(-1) }, icon('minus')), nIn,
          h('span', { class: 'fq-u', text: { d: T('jours'), w: T('semaines'), m: T('mois') }[nUnit] }),
          h('button', { type: 'button', class: 'qs-b', 'aria-label': T('Plus'), onclick: () => step(1) }, icon('plus'))),
          h('p', { class: 'hint fq-hint' }));
      }
    }
    function paint() {
      if (mode === 'day') {
        msg.textContent = ''; saveBtn.disabled = false; dates.textContent = '';
        sum.textContent = T('{0}. Plusieurs séances le même jour restent possibles.', cap(fDayLong.format(keyDate(dayK))));
        return;
      }
      const sc = draft(); const bad = problem(sc);
      msg.textContent = bad;
      nIn.classList.toggle('bad', tab === 'n' && !(sc.every >= 1 && sc.every <= MAX[nUnit]));
      const hint = panel.querySelector('.fq-hint');
      if (hint) hint.textContent = T('De 1 à {0}.', MAX[nUnit]) + (nUnit === 'w' && isKey(sc.start) ? ' ' + T('Même jour que le départ : {0}.', WD('long')[wdOf(sc.start)])
        : nUnit === 'm' ? ' ' + T('Si le mois est plus court, ce sera son dernier jour.') : '');
      saveBtn.disabled = !!bad;
      sum.textContent = bad ? '' : cap(schedText(sc));
      dates.textContent = '';
      if (bad) return;
      const q = sc.unit === 'm' ? ymd(sc.start)[2] : 0;
      for (const k of nextDates(sc, 3)) dates.append(h('li', { class: ymd(k)[2] < q ? 'flag' : '' }, h('span', { text: cap(fDayShort.format(keyDate(k))) }),
        ymd(k)[2] < q ? h('small', { text: T('dernier jour du mois') }) : null));
      if (!dates.childNodes.length) dates.append(h('li', {}, h('span', { text: T('Aucune date à venir.') })));
    }
    nIn.addEventListener('input', paint);
    nIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nIn.blur(); } });
    startIn.addEventListener('change', paint);
    untilIn.addEventListener('change', paint);
    let close = null;
    saveBtn.addEventListener('click', async () => {
      if (mode === 'day') { if (!isKey(dayK) || dayK < tk) return; close(); startPlanOn(p, dayK, after); return; }
      const sc = draft();
      if (problem(sc)) { paint(); return; }
      if (sc0) {
        // Dates déjà ajoutées au calendrier qui ne tombent plus : retirées si rien n'y est fait.
        const drop = sc0.made.filter((k) => k >= tk && !occurs(sc, k) && !dayEntries(k).length);
        if (drop.length) unplan(p, drop);
        sc.made = sc.made.filter((k) => !drop.includes(k));
        const i = S.schedules.indexOf(sc0);
        if (i >= 0) S.schedules[i] = sc; else S.schedules.push(sc);
      } else S.schedules.push(sc);
      materialize(tk);
      await saveUser();
      close();
      toast(T('« {0} » : {1}', planTitle(p), schedText(sc)), { ms: 5000 });
      if (after) after();
    });
    paintPanel(); paint();
    freqOnly.append(h('label', { class: 'row sm' }, h('span', { class: 'row-t' }, h('b', { text: T('Départ') })), startIn),
      h('label', { class: 'row sm' }, h('span', { class: 'row-t' }, h('b', { text: T('Jusqu’au') })), untilIn));
    untilIn.setAttribute('aria-label', T('Jusqu’au (vide : sans fin)'));
    const box = h('div', { class: 'dialog sheet when', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
      h('span', { class: 'grab', 'aria-hidden': 'true' }),
      h('div', { class: 'shh' }, h('h2', { id: 'dlg-t', text: T('Quand ?') }), h('span', { class: 'opt', text: T('Facultatif') })),
      panel, freqOnly, sum, dates, msg, saveBtn,
      h('button', { type: 'button', class: 'linkbtn center nodate', text: T('Pas de date'), onclick: async () => {
        if (!sc0) { close(); return; }
        const ok = await confirmDialog({ title: T('Retirer cette fréquence ?'), text: T('Les dates à venir disparaissent du calendrier. Tes séries déjà faites restent.'), yes: T('Retirer'), no: T('Annuler') });
        if (!ok) return;
        await removeSchedule(sc0); close(); toast(T('Fréquence retirée'));
        if (after) after();
      } }));
    close = openModal(box);
  }

  /* ---------- Progrès (0.8.8) ----------
     Trois vues sous un contrôle segmenté : la tendance de chaque exercice, le calendrier et l'historique.
     Calendrier et historique sont les pages d'avant, avec l'en-tête de Progrès à la place du leur. */
  /* Tendance d'un exercice : meilleure force estimée du dernier jour moins celle d'il y a 4 semaines
     (ou du premier jour si l'exercice est plus récent). null s'il n'a été fait qu'un seul jour. */
  function trendOf(list) {
    const best = new Map();
    for (const e of list) { const k = dayKey(e.ts); best.set(k, Math.max(best.get(k) || 0, e1rm(e))); }
    const keys = [...best.keys()].sort();
    if (keys.length < 2) return null;
    const lastK = keys[keys.length - 1];
    const lim = keyDate(lastK).getTime() - 28 * 86400000;
    const refK = keys.filter((k) => keyDate(k).getTime() <= lim).pop() || keys[0];
    return round1(best.get(lastK) - best.get(refK));
  }
  function trendBtn(diff, onclick) {
    const t = Math.abs(diff) < 0.5 ? { c: 'eq', s: T('= Stable') } : diff > 0 ? { c: 'up', s: T('↑ {0} kg', fmtNum(Math.round(diff))) } : { c: 'down', s: T('↓ {0} kg', fmtNum(Math.round(-diff))) };
    return h('button', { type: 'button', class: 'trend ' + t.c, 'aria-label': T('Tendance : {0}. Voir le graphique.', t.s), onclick }, t.s);
  }
  /* Flèche de tendance (sans bouton) d'un exercice jusqu'au jour donné, pour le calendrier. */
  function trendTag(id, key) {
    const end = keyDate(key).getTime() + 86400000;
    const diff = trendOf(S.entries.filter((e) => e.exerciseId === id && isLift(e) && e.ts < end));
    if (diff === null) return null;
    const c = Math.abs(diff) < 0.5 ? 'eq' : diff > 0 ? 'up' : 'down';
    return h('span', { class: 'trend small ' + c, text: c === 'eq' ? T('= Stable') : c === 'up' ? T('↑ {0} kg', fmtNum(Math.round(diff))) : T('↓ {0} kg', fmtNum(Math.round(-diff))) });
  }
  const progGraph = (id, day) => go('exercise', day ? { id, day, prog: true } : { id, prog: true });
  function viewProgress(arg, ui) {
    const tab = ['ex', 'cal', 'hist'].includes(ui.tab) ? ui.tab : S.progTab || 'cal';   // 0.8.9 : le calendrier d'abord
    S.progTab = tab;
    const head = h('header', { class: 'bar' }, h('h1', { class: 'grow big', text: T('Progrès') }),
      h('button', { type: 'button', class: 'iconbtn gearbtn' + (driveBad() ? ' bad' : ''), 'aria-label': driveBad() ? T('Réglages, une sauvegarde a échoué') : T('Réglages'), onclick: () => go('settings') }, icon('gear')));
    const seg = h('div', { class: 'seg seg-full', role: 'group', 'aria-label': T('Vue') },
      [['cal', T('Calendrier')], ['ex', T('Exercices')], ['hist', T('Historique')]].map(([id, label]) => h('button', { type: 'button', class: 'segb', 'aria-pressed': String(tab === id), text: label,
        onclick: () => { if (id !== tab) { S.progTab = id; replaceNow('progress', null); } } })));
    let el;
    if (tab === 'cal') {
      el = viewCalendar(arg, ui);
      el.append(h('div', { class: 'group done-row' }, h('button', { type: 'button', class: 'row', onclick: () => go('seances', { solo: true }) },
        h('span', { class: 'row-t' }, h('b', { text: T('Séances faites') })), icon('right'))));
    } else if (tab === 'hist') {
      el = viewHistory();
      const wipe = el.querySelector('header.bar .danger');
      const tools = el.querySelector('.tools');
      if (tools) tools.replaceWith(h('div', { class: 'group' }, h('button', { type: 'button', class: 'row', onclick: () => go('settings') },
        icon('export'), h('span', { class: 'row-t' }, h('b', { text: T('Sauvegarder mes données') })), icon('right'))));
      if (wipe) { wipe.classList.add('wide', 'wipe'); el.append(wipe); }
    } else {
      el = h('main', { class: 'page' });
      const byDay = daysIndex();
      const streak = weekStreak(byDay);
      const tk = todayKey();
      let nRec = 0;
      for (const [k, n] of recordDays()) if (k.slice(0, 7) === tk.slice(0, 7)) nRec += n;
      if (streak || nRec) el.append(h('div', { class: 'prog-pills' },
        streak ? h('span', { class: 'pill' }, icon('flame'), streak > 1 ? T('{0} semaines d’affilée', streak) : T('1 semaine d’affilée')) : null,
        nRec ? h('span', { class: 'pill' }, icon('trophy'), plural(nRec, 'record ce mois', 'records ce mois')) : null));
      const byEx = new Map();
      for (const e of S.entries) if (isLift(e)) { if (!byEx.has(e.exerciseId)) byEx.set(e.exerciseId, []); byEx.get(e.exerciseId).push(e); }
      const rows = [];
      for (const [id, list] of byEx) {
        const diff = trendOf(list);
        if (diff === null) continue;
        const last = list.reduce((a, b) => (b.ts > a.ts ? b : a));
        rows.push({ id, diff, last });
      }
      rows.sort((a, b) => b.last.ts - a.last.ts);
      if (!rows.length) el.append(h('p', { class: 'empty-note', text: T('Fais un exercice au moins deux jours différents : sa tendance apparaîtra ici.') }));
      else el.append(h('section', { class: 'sec-list' }, h('h2', { class: 'sec-h', text: T('Tendance sur 4 semaines') }),
        h('div', { class: 'stack prog-ex' }, rows.map((r) => {
          const ex = getEx(r.id, r.last.name);
          return h('div', { class: 'grow-row' },
            // 0.8.9 : aperçu de l'exercice, comme un jour du calendrier ; la progression reste à droite.
            h('button', { type: 'button', class: 'card calday-ex', onclick: () => go('exercise', r.id) }, ex.missing ? null : thumb(ex),
              h('span', { class: 'calday-r' }, h('span', { class: 'calday-n' }, h('b', { text: dn(ex) })), h('span', { class: 'calday-l', text: T('Dernière série : {0}', entryText(r.last)) }))),
            trendBtn(r.diff, () => progGraph(r.id)));
        }))));
    }
    el.classList.add('progress');
    const old = el.querySelector('header.bar');
    if (old) old.replaceWith(head, seg); else el.prepend(head, seg);
    const g = S.getUI;
    S.getUI = () => Object.assign({}, g ? g() : {}, { tab });
    return el;
  }

  /* ---------- calendrier ---------- */
  /* Jours où un record de charge a été battu (charge plus lourde que toutes les précédentes de l'exercice). */
  function recordDays() {
    const best = new Map(); const out = new Map();
    const list = S.entries.filter(isLift).slice().sort((a, b) => a.ts - b.ts || (a.created || 0) - (b.created || 0));
    for (const e of list) {
      const prev = best.get(e.exerciseId);
      if (prev !== undefined && e.w > prev) { const k = dayKey(e.ts); out.set(k, (out.get(k) || 0) + 1); }
      if (prev === undefined || e.w > prev) best.set(e.exerciseId, e.w);
    }
    return out;
  }
  /* Semaines d'affilée avec au moins une séance (la semaine en cours compte dès sa première série). */
  function weekStreak(byDay) {
    const weeks = new Set([...byDay.keys()].map(mondayOf));
    let w = mondayOf(todayKey());
    if (!weeks.has(w)) w -= 7 * 86400000;
    let n = 0;
    while (weeks.has(w)) { n++; const d = new Date(w); d.setDate(d.getDate() - 7); w = d.getTime(); }
    return n;
  }
  function viewCalendar(arg, ui) {
    const wrap = h('main', { class: 'page sessions calendar' });
    wrap.append(h('header', { class: 'bar' }, h('h1', { class: 'grow big', text: T('Calendrier') }),
      h('button', { type: 'button', class: 'pill', onclick: () => go('history') }, icon('history'), T('Historique'))));
    let sel = /^\d{4}-\d{2}-\d{2}$/.test(ui.sel || '') ? ui.sel : (arg && arg.day) || todayKey();
    if (!S.cal || (arg && arg.day && !ui.sel)) { const d = keyDate(sel); S.cal = { y: d.getFullYear(), m: d.getMonth() }; }
    let week = !!ui.week;   // 0.8.7 (maquette 23) : après le toucher d'un jour, une seule semaine ; « Mois » redéploie
    S.getUI = () => ({ sel, week });
    const box = h('div');
    wrap.append(box);
    // 0.8.8 (demande du propriétaire) : toucher un jour ne déplace pas la page ; le détail du jour s'affiche dessous.
    const select = (k) => { const y = window.scrollY; sel = k; const d = keyDate(k); S.cal = { y: d.getFullYear(), m: d.getMonth() }; render(); window.scrollTo(0, y); };

    function render() {
      box.textContent = '';
      materialize(sel);   // séance programmée ce jour-là (aujourd'hui ou à venir) : ajoutée au jour
      const { y, m } = S.cal;
      const tk = todayKey();
      const byDay = daysIndex();
      const recs = recordDays();
      // 0.8.8 : la série de semaines d'affilée est dans Progrès › Exercices (maquette v2).
      box.append(week ? h('div', { class: 'monthbar' }, h('h2', { text: fMonth.format(keyDate(sel)) }),
        h('button', { type: 'button', class: 'chip', onclick: () => { week = false; render(); } }, icon('down'), T('Mois')))
        : h('div', { class: 'monthbar' },
          h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Mois précédent'), onclick: () => { S.cal = m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }; render(); } }, icon('left')),
          h('h2', { text: fMonth.format(new Date(y, m, 1)) }),
          h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Mois suivant'), onclick: () => { S.cal = m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }; render(); } }, icon('right'))));
      const grid = h('div', { class: 'cal heat' });
      WD('narrow').forEach((d) => grid.append(h('div', { class: 'wd', 'aria-hidden': 'true', text: d.toUpperCase() })));
      // Mois : cases vides avant le 1er, puis les jours du mois ; semaine : du lundi au dimanche du jour choisi.
      const keys = [];
      if (week) { const d0 = new Date(mondayOf(sel)); for (let i = 0; i < 7; i++) keys.push(dayKey(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + i).getTime())); }
      else {
        const lead = (new Date(y, m, 1).getDay() + 6) % 7;
        for (let i = 0; i < lead; i++) grid.append(h('div'));
        const nDays = new Date(y, m + 1, 0).getDate();
        for (let d = 1; d <= nDays; d++) keys.push(y + '-' + pad2(m + 1) + '-' + pad2(d));
      }
      let sessions = 0; let nRec = 0; let nSets = 0;
      for (const k of keys) {
        const d = keyDate(k).getDate();
        const has = byDay.has(k);
        const planned = !has && ((S.days[k] && S.days[k].order.length > 0) || (k >= tk && pendingFor(k).length > 0));
        const rec = recs.get(k) || 0;
        if (has) { sessions++; nSets += byDay.get(k).length; }
        nRec += rec;
        const named = has && S.sessions[k];
        const isToday = k === tk;
        const ng = named && GROUPS.get(named.main);
        grid.append(h('button', {
          type: 'button', class: 'day' + (has ? ' has' : '') + (rec ? ' rec' : '') + (planned ? ' planned' : '') + (isToday ? ' today' : '') + (k === sel ? ' sel' : '') + (ng ? ' named' : ''), text: String(d),
          style: ng ? { '--c': ng.color } : null,
          'aria-pressed': String(k === sel),
          'aria-label': d + ' ' + fMonth.format(keyDate(k)) + (has ? T(', séance') : planned ? T(', séance prévue') : '') + (rec ? T(', record') : '') + (named ? ' : ' + sessionTitle(named) : ''),
          onclick: () => select(k),
        }));
      }
      box.append(grid);
      if (!week) box.append(h('div', { class: 'cal-legend', 'aria-hidden': 'true' },
        h('span', {}, h('i', { class: 'lg has' }), T('Séance')), h('span', {}, h('i', { class: 'lg rec' }), T('Record')),
        h('span', {}, h('i', { class: 'lg planned' }), T('Prévue')), h('span', {}, h('i', { class: 'lg today' }), T('Aujourd’hui'))));
      if (!week) box.append(h('div', { class: 'mstats' },
        h('div', {}, h('strong', { text: String(sessions) }), h('span', { text: sessions > 1 ? T('séances') : T('séance') })),
        h('div', {}, h('strong', { class: 'acc', text: String(nRec) }), h('span', { text: nRec > 1 ? T('records') : T('record') })),
        h('div', {}, h('strong', { text: String(nSets) }), h('span', { text: nSets > 1 ? T('séries') : T('série') }))));
      if (!week) box.append(h('button', { type: 'button', class: 'btn ghost wide rv-open', onclick: () => openReview(null, render, true) }, icon('body'), T('Bilan de la semaine')));   // 0.18.0
      const sd = keyDate(sel);
      if (week || (sd.getFullYear() === y && sd.getMonth() === m)) box.append(dayView(sel, recs.get(sel) || 0));
    }
    /* 0.8.7 (ticket 22, maquette 23) : la journée choisie tout de suite : exercices et séries (faites ou prévues)
       de toutes ses séances, sans autre toucher. Toucher un exercice ouvre sa fiche. */
    function dayView(key, rec) {
      const tk = todayKey();
      const ents = dayEntries(key);
      const order = dayOrder(key);
      const meta = S.days[key];
      const groups = dayGroups(key);
      const seances = groups.filter((g) => g.plan || g.named);
      const sub = !order.length ? T('Journée vide')
        : (ents.length ? (seances.length ? T('Journée') : T('Journée libre')) : T('Journée prévue')) + ' · ' + (seances.length === 1 ? seances[0].title
          : (seances.length > 1 ? plural(seances.length, 'séance', 'séances') + ' · ' : '') + plural(order.length, 'exercice', 'exercices'));
      const redo = ents.length > 0 && key < tk;   // journée passée avec des séries ; caché pour aujourd'hui (DECISIONS 0.8.7)
      const out = h('section', { class: 'calday' + (redo ? ' redo' : ''), 'aria-label': T('Détail du {0}', dayLabel(keyDate(key))) },
        h('h2', { class: 'calday-t', text: dayLabel(keyDate(key)) + (key === tk ? T(' · aujourd’hui') : '') }),
        h('p', { class: 'calday-s' }, sub, rec ? h('b', { text: ' · ' + plural(rec, 'record', 'records') }) : null));
      if (!order.length) {
        out.append(h('div', { class: 'card calday-empty' }, h('p', { text: T('Rien de fait ni de prévu ce jour-là.') }),
          key >= tk && S.plans.length ? h('button', { type: 'button', class: 'btn ghost', onclick: () => pickPlanFor(key, select) }, icon('folder'), T('Placer une séance'))
            : h('button', { type: 'button', class: 'btn ghost', onclick: () => go('session', key) }, icon('plus'), key >= tk ? T('Préparer ce jour') : T('Ajouter des séries ce jour-là'))));
        return out;
      }
      if (!seances.length && ents.length) out.append(h('button', { type: 'button', class: 'btn ghost calday-name', onclick: () => sessionDialog(key, ents, render) }, icon('tag'), T('Nommer la séance')));
      groups.forEach((g, gi) => {
        if (seances.length) out.append(h('div', { class: 'calday-g', text: gi ? T('puis {0}', g.title) : g.title }));
        for (const id of g.ids) {
          const sets = ents.filter((e) => e.exerciseId === id);
          const ex = getEx(id, sets[0] && sets[0].name);
          const plan = meta && meta.plan[id];
          const q = planState(plan, sets);
          const txt = sets.length ? sets.map((e) => entryText(e).replace(/ /g, '\u00a0')).join(' · ')
            : plan && plan.length ? T('À faire · ') + (plannedSame(plan) || plan.map(plannedText).join(' · ')) : T('À faire');
          out.append(h('button', { type: 'button', class: 'card calday-ex', onclick: () => go('exercise', { id, day: key }) },
            ex.missing ? null : thumb(ex),   // 0.8.8 : aperçu de l'exercice
            h('span', { class: 'calday-r' }, h('span', { class: 'calday-n' }, h('b', { text: dn(ex) }),
              sets.length && q.left.length ? h('span', { class: 'tag', text: T('{0} / {1}', q.done, q.of) }) : null),
              h('span', { class: 'calday-l' + (sets.length ? '' : ' todo'), text: txt })),
            sets.some(isLift) ? trendTag(id, key) : null));
        }
      });
      // La page de la journée garde les modifications (séries, note, menu « … »).
      out.append(h('button', { type: 'button', class: 'btn ghost wide', onclick: () => go('session', key) }, T('Ouvrir la journée')));
      if (ents.length) out.append(h('button', { type: 'button', class: 'btn ghost wide rv-open', onclick: () => openReview(key, render) }, icon('body'), T('Bilan de la séance')));   // 0.17.0
      // 0.9.0 : « Séances faites » juste sous « Ouvrir la journée » (avant : tout en bas de Progrès), « Refaire aujourd’hui » en dernier.
      if (S.progTab === 'cal') out.append(h('button', { type: 'button', class: 'btn ghost wide', onclick: () => go('seances', { solo: true }) }, T('Séances faites')));
      if (redo) out.append(h('div', { class: 'cal-redo' }, h('button', { type: 'button', class: 'btn acc wide big', onclick: () => redoDay(key) }, icon('copy'), T('Refaire aujourd’hui'))));
      return out;
    }
    render();
    return wrap;
  }

  /* ---------- une journée d'entraînement (0.8.0 : page à part, en parcours) ---------- */
  function viewSession(arg, ui) {
    const key = isKey(arg) ? arg : todayKey();
    materialize(key);
    const wrap = h('main', { class: 'page session' });
    wrap.append(h('header', { class: 'bar' }, backBtn(), h('span', { class: 'kicker', text: key === todayKey() ? T('Aujourd’hui') : cap(fDayShort.format(keyDate(key))) }), closeBtn()));
    const body = h('div');
    wrap.append(body);
    const refresh = () => { const y = window.scrollY; body.textContent = ''; body.append(dayDetail(key, refresh, (k) => { if (k === key) refresh(); else replaceNow('session', k); })); window.scrollTo(0, y); };
    refresh();
    // 0.8.5 : à l'ouverture (et au retour d'une fiche), la carte de l'exercice en cours est entière à l'écran,
    // « Valider la série » compris : on défile juste ce qu'il faut. Après une validation sur place, on ne bouge pas.
    const showNow = () => {
      const c = body.querySelector('.dcard.now');
      if (!c || !c.isConnected) return;
      let top = 0; for (let el = c; el; el = el.offsetParent) top += el.offsetTop;
      const vTop = window.scrollY + 76; const vBot = window.scrollY + window.innerHeight - 16;
      if (top >= vTop && top + c.offsetHeight <= vBot) return;
      const dy = top < vTop ? top - vTop : Math.min(top + c.offsetHeight - vBot, top - vTop);
      window.scrollTo(0, Math.max(0, window.scrollY + dy));
    };
    requestAnimationFrame(() => requestAnimationFrame(showNow));
    // Et encore une fois à la fin de l'animation d'arrivée (certains navigateurs mesurent mal pendant le glissement).
    const root = document.getElementById('app');
    if (root) root.addEventListener('animationend', (e) => { if (e.target === root) showNow(); }, { once: true });
    return wrap;
  }
  function dayDetail(key, refresh, select) {
    const body = h('section', { class: 'daydetail tlmode', 'aria-label': T('Détail du {0}', dayLabel(keyDate(key))) });
    const isToday = key === todayKey();
    const render = refresh;
    let linkMode = false;   // 0.8.7 (ticket 17) : « Lier des exercices » après coup

    function build() {
      body.textContent = '';
      const entries = dayEntries(key);
      const order = dayOrder(key);
      const meta = S.days[key];
      const groups = dayGroups(key);
      const s0 = S.sessions[key];
      const top = groups.filter((g) => !g.loose);   // 0.8.3 : plusieurs séances : le titre est celle du haut
      const doneIds = new Set(entries.map((e) => e.exerciseId));
      const skip = new Set((meta && meta.skip) || []);
      const k = order.filter((id) => doneIds.has(id) && !skip.has(id)).length;   // un exercice passé n'est pas fait
      body.append(h('div', { class: 'sess-head' },
        h('div', { class: 'sess-top' }, h('span', { class: 'kicker acc', text: isToday ? T('Séance du jour') : dayLabel(keyDate(key)) }), dayMenu()),
        h('h1', { class: 'sess-title', text: top.length > 1 ? top[0].title : s0 ? sessionTitle(s0) : isToday ? T('Aujourd’hui') : dayLabel(keyDate(key)) }),
        order.length ? h('div', { class: 'sess-prog' }, h('strong', { text: T('{0} / {1} exercices', k, order.length) }),
          h('div', { class: 'pbar', 'aria-hidden': 'true' }, h('div', { style: { width: Math.round(100 * k / order.length) + '%' } }))) : null,
        progDay(key) ? h('p', { class: 'sess-cyc', text: T('Semaine {0} sur {1}', progWeek(key), S.prog.weeks) }) : null,
        progDay(key) ? weekBlock(key) : null,
        progDay(key) && S.prog.goal === 'perte' ? nutBox(key) : null));
      const seances = groups.filter((g) => !g.loose);
      if (seances.length > 1) {
        // Plusieurs séances prévues. 0.8.5 : une seule ligne (au lieu d'une carte par séance) ; chaque nom
        // ramène à sa partie de la liste, qui a déjà son titre et son avancement.
        const line = h('div', { class: 'sess-line', role: 'group', 'aria-label': T('Séances du jour') });
        seances.forEach((g, i) => {
          const gc = GROUPS.get(g.main);
          line.append(h('button', { type: 'button', class: 'sl-item', style: gc ? { '--c': gc.color } : null,
            onclick: () => { const t = body.querySelector('#grp-' + i); if (t) t.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' }); } }, g.title));
        });
        const ni = seances.findIndex((g) => g.named);
        if (ni >= 0 || !S.sessions[key]) line.append(h('button', { type: 'button', class: 'textbtn', text: T('Modifier'), onclick: () => sessionDialog(key, entries.length ? entries : order.map((id) => ({ exerciseId: id })), render) }));
        body.append(h('div', { class: 'sess-name' }, line));
      } else if (entries.length || order.length) {
        const nameBox = h('div', { class: 'sess-name' });
        const s = S.sessions[key];
        if (!s) nameBox.append(h('button', { type: 'button', class: 'btn ghost wide', onclick: () => sessionDialog(key, entries.length ? entries : order.map((id) => ({ exerciseId: id })), render) }, icon('tag'), T('Nommer la séance')));
        else {
          nameBox.append(h('div', { class: 'card named', style: { '--c': GROUPS.get(s.main).color } },
            h('div', { class: 'row' }, h('strong', { class: 'nm', text: sessionTitle(s) }),
              h('button', { type: 'button', class: 'textbtn', text: T('Modifier'), onclick: () => sessionDialog(key, entries, render) })),
            h('div', { class: 'tags' }, tag(s.main, true), s.sec.map((id) => tag(id)))));
        }
        body.append(nameBox);
      }
      if (linkMode && order.length) {
        // Mode « Lier » : liaisons entre voisins d'une même séance ; les séries faites ne changent pas.
        const setL = (l) => { const d = dayMeta(key, true); const v = pruneLinks(l, dayOrder(key)); if (v.length) d.links = v; else delete d.links;
          // lier après coup ne rouvre pas la journée : un membre déjà fait sans séries prévues compte comme passé (une nouvelle série le remet dans la file)
          const ents = dayEntries(key); v.flat().forEach((x) => { if (linkNoPlan(d, x) && ents.some((e) => e.exerciseId === x)) setSkip(key, x, true); });
          saveUser(); build(); };
        body.append(h('div', { class: 'lk-mode' }, h('strong', { text: T('Lier des exercices') }),
          h('button', { type: 'button', class: 'btn primary', text: T('Terminé'), onclick: () => { linkMode = false; render(); } })));
        for (const g of groups) {
          if (groups.length > 1) body.append(h('h3', { class: 'grp-h' }, h('span', { class: 'grp-t', text: g.title })));
          const list = h('div', { class: 'dlist' });
          g.ids.forEach((id, i) => {
            const n = entries.filter((e) => e.exerciseId === id).length;
            const ex = getEx(id);
            const l = linkOf(meta && meta.links, id);
            list.append(h('div', { class: 'sitem' + (l ? ' lk' + (l[0] === id ? ' lk-first' : '') + (l[l.length - 1] === id ? ' lk-last' : '') : '') },
              l && l[0] === id ? linkHead(l) : null,
              h('article', { class: 'dcard' }, h('div', { class: 'dhead' }, thumb(ex),
                h('div', { class: 'txt' }, h('div', { class: 'nm', text: dn(ex) }), h('div', { class: 'st', text: n ? plural(n, 'série', 'séries') : T('À faire') })))),
              i < g.ids.length - 1 ? linkBar(meta && meta.links, g.ids, id, g.ids[i + 1], setL) : null));
          });
          body.append(list);
        }
        body.append(h('p', { class: 'hint', text: T('Les séries déjà faites ne changent pas : seul l’enchaînement est enregistré. Des exercices non voisins se lient après les avoir rapprochés.') }));
        return;
      }
      if (!order.length) {
        body.append(h('p', { class: 'empty-note pad', text: isToday ? T('Rien de prévu aujourd’hui. Ajoute des exercices ou place une de tes séances.') : T('Aucun exercice ce jour-là.') }));
      } else {
        const cur = currentTodo(key);
        const many = groups.length > 1;
        const hop = S.lkHop && S.lkHop.to === cur ? takeHop(S.lkHop.from) : null;   // la carte en cours glisse (220 ms)
        if (hop) toast(T('À toi : {0}', dn(getEx(hop.to))));
        // 0.8.8 (maquette v2, écran A3) : une carte compacte par exercice (aperçu, nom, où on en est) ; les exercices liés
        // côte à côte. Toucher une carte ouvre l'exercice ; « Reprendre » (en bas) mène à l'exercice en cours.
        const setL = (order2, l) => {
          const d = dayMeta(key, true);
          d.order = order2;
          const v = pruneLinks(l, d.order); if (v.length) d.links = v; else delete d.links;
          // lier après coup ne rouvre pas la journée : un membre déjà fait sans séries prévues compte comme passé
          const ents = dayEntries(key); v.flat().forEach((x) => { if (linkNoPlan(d, x) && ents.some((e) => e.exerciseId === x)) setSkip(key, x, true); });
          saveUser(); render();
        };
        const dcard = (id) => {
          const sets = entries.filter((e) => e.exerciseId === id);
          const ex = getEx(id, sets[0] && sets[0].name);
          const planAll = meta && meta.plan[id] && meta.plan[id].length ? meta.plan[id] : null;
          const q = planState(planAll, sets);
          const state = id === cur ? 'now' : q.done && !q.left.length ? 'done' : 'todo';
          const passed = state === 'todo' && skip.has(id);   // 0.8.7 : passé, encore à faire
          const sub = state === 'now' ? (q.left.length && q.left[0].ty === 'e' && q.of !== planAll.length ? T('En cours · échauffement') : planAll ? T('En cours · série {0} sur {1}', Math.min(q.done + 1, q.of), q.of) : T('En cours'))
            : passed ? T('Passé · {0}', q.left.length ? plural(q.of - q.done, 'série à faire', 'séries à faire') : T('À faire'))
              : sets.length ? plural(sets.length, 'série', 'séries') + ' · ' + entryText(sets[sets.length - 1])
                : planAll ? T('À faire · ') + (plannedSame(planAll) || plural(q.of, 'série prévue', 'séries prévues')) : T('À faire');
          const el = h('article', { class: 'xcard st-' + state + (passed ? ' skip' : '') + (state === 'now' && hop ? ' lk-in' : '') },
            h('span', { class: 'handle', role: 'button', 'aria-label': T('Déplacer ') + dn(ex), title: T('Maintenir et glisser pour déplacer ou lier') }, icon('grip')),
            h('button', { type: 'button', class: 'xopen', onclick: () => go('exercise', { id, day: key }) },
              h('span', { class: 'xvis' }, thumb(ex), h('span', { class: 'xst ' + state, 'aria-hidden': 'true' }, state === 'done' ? icon('check') : null)),
              h('span', { class: 'row-t' }, h('b', { text: dn(ex) }), h('span', { class: 'xsub' }, h('span', { text: sub }),
                // 0.10.0 : séries faites comparées aux prévues : autant → vert, moins → orange, plus → rouge (jamais la cible de la semaine ici). 0.16.1 : seulement dans une séance de programme.
                planAll && sets.length && !cardioKind(ex) && progDay(key) ? pill(q.done === q.of ? 'g' : q.done < q.of ? 'o' : 'r',
                  q.done === q.of ? T('Séries faites comme prévu') : q.done < q.of ? T('Moins de séries que prévu') : T('Plus de séries que prévu')) : null))));
          const up = planAll && !sets.length && isToday && !cardioKind(ex) ? progUp(id, key) : 0;
          if (up) {
            const l = lastOf(id);
            const why = h('div', { class: 'why', hidden: true, text: T('Tu as réussi 2 reps de plus que prévu, 2 séances de suite : on monte.') });
            el.append(h('button', { type: 'button', class: 'pw', 'aria-label': T('Pourquoi la charge monte'), onclick: () => { why.hidden = !why.hidden; } },
              h('b', { text: fmtNum(r2(l.w + up)) + ' kg' }), h('u', { text: '↑ +' + fmtNum(up) + ' kg' })), why);
          }
          if (planAll && sets.length && !cardioKind(ex) && progDay(key)) el.append(pillExtra(el, () => [h('span', { text: T('Vert : séries faites comme prévu. Orange : moins que prévu. Rouge : plus que prévu.') })]));
          return swipeable(el, () => removeFromDay(id), T('Retirer ') + dn(ex) + T(' de la séance'));
        };
        groups.forEach((g, gi) => {
          if (many) {
            const gc = GROUPS.get(g.main);
            const k3 = g.ids.filter((id) => entries.some((e) => e.exerciseId === id)).length;
            body.append(h('h3', { class: 'grp-h', id: 'grp-' + gi, style: gc ? { '--c': gc.color } : null }, h('span', { class: 'grp-dot', 'aria-hidden': 'true' }),
              h('span', { class: 'grp-t', text: g.title }), h('span', { class: 'grp-n', text: T('{0} / {1}', k3, g.ids.length) })));
          }
          const mine = (l) => l.some((x) => g.ids.includes(x));
          body.append(linkGrid(g.ids, (meta && meta.links || []).filter(mine), {
            card: dcard,
            unlink: (l) => setL(dayOrder(key), (S.days[key].links || []).filter((x) => x !== l)),
            onChange: (o, l) => setL(groups.flatMap((x) => (x === g ? o : x.ids)), (S.days[key].links || []).filter((x) => !mine(x)).concat(l)),
          }));
        });
        if (cur && canPass(key, cur)) body.append(h('button', { type: 'button', class: 'linkbtn pass center', onclick: () => passEx(key, cur, render, render) }, h('span', { text: T('Passer à l’exercice suivant') }), icon('skip')));
        if (cur) body.append(h('button', { type: 'button', class: 'btn acc wide fixed', onclick: () => go('exercise', { id: cur, day: key }) }, T('Reprendre : {0}', dn(getEx(cur)))));
        body.append(h('p', { class: 'hint', text: T('Maintiens la poignée et glisse pour déplacer un exercice. Garde-le un instant sur un autre exercice pour les lier. Glisse une carte vers la gauche pour la retirer.') }));
      }
      body.append(h('button', { type: 'button', class: 'btn ghost wide addex', onclick: () => go('library', { pick: 'day', id: key }) }, icon('plus'), T('Ajouter un exercice')));
      // Rien de prévu : placer une séance reste en vue (sinon, c'est dans le « … »).
      if (!order.length && key >= todayKey() && S.plans.length) {
        body.append(h('button', { type: 'button', class: 'btn ghost wide', onclick: () => pickPlanFor(key, (k) => (select ? select(k) : render())) }, icon('folder'), T('Placer une séance')));
      }
      const scs = S.schedules.filter((sc) => occurs(sc, key) && S.plans.some((p) => p.id === sc.plan));
      if (scs.length) {
        body.append(h('div', { class: 'sched-note' }, scs.map((sc) => h('p', {}, h('b', { text: planTitle(S.plans.find((p) => p.id === sc.plan)) }), ' · ' + schedText(sc)))));
      }
      // 0.8.5 : le résumé et la note passent en bas (la liste d'abord) ; les autres actions sont dans le « … ».
      if (entries.length) {
        const st = dayStats(entries);
        body.append(h('p', { class: 'sum pad', text: plural(st.nEx, 'exercice', 'exercices') + ' · ' + plural(st.nSets, 'série', 'séries') + (st.load ? ' · ' + fmtNum(Math.round(st.load)) + ' ' + T('kg au total') : '') }));
        body.append(h('button', { type: 'button', class: 'btn ghost wide rv-open', onclick: () => openReview(key, render) }, icon('body'), T('Bilan de la séance')));   // 0.17.0
      }
      body.append(noteBox(() => (S.days[key] || {}).note, (v) => { const d = dayMeta(key, true); d.note = v; },
        T('Note de séance : sensations, fatigue…'), T('Note de la séance')));
    }
    /* 0.8.5 : page de la séance : les actions rares sont dans le « … » en haut à droite (« Retirer » en dernier). */
    function dayMenu() {
      const entries = dayEntries(key);
      const order = dayOrder(key);
      const meta0 = S.days[key];
      const items = [
        order.length && key >= todayKey() && S.plans.length ? { icon: 'folder', label: T('Placer une séance'), run: () => pickPlanFor(key, (k) => (select ? select(k) : render())) } : null,
        dayGroups(key).some((g) => g.ids.length > 1) ? { icon: 'link', label: T('Lier des exercices'), run: () => { linkMode = true; build(); window.scrollTo(0, 0); } } : null,
        entries.length && !isToday ? { icon: 'copy', label: T('Refaire cette séance aujourd’hui'), run: () => redoDay(key, select) } : null,
        entries.length ? { icon: 'folder', label: T('Enregistrer comme séance'), run: () => dayToPlan(key) } : null,
        entries.length ? { icon: 'copy', label: T('Copier pour Strava'), run: () => copySummary(key) } : null,
        entries.length ? { icon: 'export', label: T('Exporter l’activité (fichier)'), run: () => exportActivity(key) } : null,
        entries.length ? { icon: 'export', label: T('Fichier pour la montre (.fit)'), run: () => exportFit(key) } : null,
        order.some((id) => meta0 && leftToDo(meta0, entries, id)) ? { icon: 'trash', danger: true, label: entries.length ? T('Retirer les exercices prévus non faits') : T('Retirer la séance prévue'), run: () => clearPlanned(key, render) } : null,
      ].filter(Boolean);
      if (!items.length) return null;
      return h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Autres actions de la séance'), onclick: () => actionSheet(isToday ? T('Séance du jour') : dayLabel(keyDate(key)), items) }, icon('dots', 'fill'));
    }
    function removeFromDay(id) {
      const removed = S.entries.filter((e) => e.exerciseId === id && dayKey(e.ts) === key);
      const old = S.days[key] ? JSON.parse(JSON.stringify(S.days[key])) : null;
      S.entries = S.entries.filter((e) => !(e.exerciseId === id && dayKey(e.ts) === key));
      const d = S.days[key];
      if (d) { d.order = d.order.filter((x) => x !== id); delete d.plan[id]; dropFromLinks(d); }
      saveUser(); render();
      toast(removed.length ? T('Exercice et {0} supprimés', plural(removed.length, 'série', 'séries')) : T('Exercice retiré'), { ms: 6000,
        action: () => { S.entries.push(...removed); if (old) S.days[key] = old; saveUser(); render(); } });
    }
    build();
    return body;
  }
  /* Retire ce qui était prévu pour un jour (séance lancée avec « Aujourd'hui ») ;
     les séries déjà enregistrées restent. Annulable quelques secondes. */
  function clearPlanned(key, after, fromHome) {
    const oldD = S.days[key] ? JSON.parse(JSON.stringify(S.days[key])) : null;
    const oldS = S.sessions[key] ? JSON.parse(JSON.stringify(S.sessions[key])) : null;
    const done = new Set(dayEntries(key).map((e) => e.exerciseId));
    const d = S.days[key];
    if (d) {
      d.order = d.order.filter((id) => done.has(id));
      for (const id of Object.keys(d.plan)) if (!done.has(id)) delete d.plan[id];
      // 0.8.7 : séries prévues restantes (exercice commencé ou passé) retirées aussi ; plus d'exercice passé.
      const ents = dayEntries(key);
      for (const id of Object.keys(d.plan)) { const { left } = planState(d.plan[id], ents.filter((e) => e.exerciseId === id)); d.plan[id] = d.plan[id].filter((p) => !left.includes(p)); }
      delete d.skip;
      dropFromLinks(d);
      // Depuis l'accueil, la carte « Séance du jour » disparaît même si des séries sont déjà faites
      // (elles restent dans le calendrier et l'historique).
      if (fromHome) d.hidden = true;
      if (!d.order.length && !d.note) delete S.days[key];
    }
    if (!done.size) delete S.sessions[key];
    saveUser(); after();
    toast(fromHome && done.size ? T('Séance du jour retirée de l’accueil, tes séries sont gardées') : done.size ? T('Exercices prévus retirés') : T('Séance prévue retirée'), { ms: 6000, action: () => {
      if (oldD) S.days[key] = oldD; else delete S.days[key];
      if (oldS) S.sessions[key] = oldS; else delete S.sessions[key];
      saveUser(); after();
    } });
  }
  /* Séries faites d'un exercice, sous forme de séries prévues (charges, ou durée pour un exercice tenu). */
  const plannedText = (p) => (p.dur !== undefined ? (p.dur !== '' ? fmtDur(p.dur) : T('… s'))
    : (p.bw ? bwText(fin(p.w) ? p.w : 0) : p.w !== '' ? fmtNum(p.w) + ' kg' : T('… kg')) + T(' × ') + (p.r !== '' ? fmtNum(p.r) : '…'));
  /* 0.8.5 : séries prévues toutes identiques, en une ligne : « 3 × 10 · 80 kg », « 2 × 30 s ». Sinon null. */
  function plannedSame(arr) {
    if (!arr || arr.length < 2) return null;
    const k = (p) => JSON.stringify([p.w, p.r, p.dur, !!p.bw, p.ty === 'e']);
    if (arr.some((p) => k(p) !== k(arr[0]))) return null;
    const p = arr[0]; const n = fmtNum(arr.length) + T(' × ');
    if (p.dur !== undefined) return n + (p.dur !== '' ? fmtDur(p.dur) : T('… s'));
    return n + (p.r !== '' ? fmtNum(p.r) : '…') + ' · ' + (p.bw ? bwText(fin(p.w) ? p.w : 0) : p.w !== '' ? fmtNum(p.w) + ' kg' : T('… kg'));
  }
  /* 0.10.0 : conseils nutrition (objectif perte de poids), reformulés d'après le skill nutrition (références/conseils.md).
     n01-n13 début du cycle, n14-n30 milieu, n31-n40 fin, n41-n45 semaine allégée, n46-n60 toutes semaines. */
  const NUT = [
    [T('Vise 0,5 à 1 % de ton poids par semaine'), T('Plus vite, tu perds aussi du muscle et tu tiens moins longtemps. Pour 80 kg : 0,4 à 0,8 kg par semaine.')],
    [T('Un déficit d’environ 500 kcal par jour suffit'), T('Pas besoin de couper davantage : un petit déficit tenu 8 semaines bat un gros déficit abandonné après 10 jours.')],
    [T('Fixe un objectif précis et daté'), T('« −4 kg en 8 semaines » motive plus que « perdre du ventre ». Note-le et relis-le chaque semaine.')],
    [T('Prévois tes repas de demain dès ce soir'), T('Savoir ce que tu vas manger évite d’improviser quand tu as faim.')],
    [T('Choisis une période calme pour ta phase de perte'), T('Évite de la lancer juste avant des vacances, un voyage ou une période de fêtes.')],
    [T('Une phase de perte dure 6 à 12 semaines'), T('Ensuite, on stabilise le poids avant de recommencer. Le programme suit ce rythme.')],
    [T('Aucun régime n’est magique'), T('Faible en glucides ou faible en graisses : à calories égales, la perte est la même. Choisis celui que tu tiens.')],
    [T('Commence par les protéines'), T('Environ 2 g par kg de poids et par jour (160 g pour 80 kg). Elles protègent ton muscle pendant la perte.')],
    [T('Pèse-toi 2 à 3 fois par semaine, le matin à jeun'), T('Compare la moyenne d’une semaine à l’autre. Un chiffre isolé varie avec l’eau, pas avec le gras.')],
    [T('Garde ta musculation lourde'), T('C’est elle qui dit au corps de garder le muscle pendant que tu perds du gras.')],
    [T('Mange au moins 4 repas par jour'), T('Avec moins de repas, il reste de longues heures sans protéines et la faim s’accumule.')],
    [T('Ne saute ni le petit-déjeuner ni le déjeuner'), T('Sauter un repas donne une faim plus forte le soir et un gros repas tardif.')],
    [T('Mange dans l’heure qui suit ton réveil'), T('Au réveil, le corps est à jeun depuis la nuit : un repas avec protéines protège le muscle.')],
    [T('Mets des protéines à chaque repas'), T('Environ un quart des protéines du jour par repas sur 4 repas. C’est aussi le nutriment qui cale le plus.')],
    [T('Remplis la moitié de l’assiette de légumes'), T('Beaucoup de volume pour peu de calories : l’estomac se remplit, la faim baisse.')],
    [T('Bois un grand verre d’eau avant de manger'), T('L’estomac est déjà en partie rempli : tu te sens rassasié plus vite.')],
    [T('Mange lentement'), T('Le signal de satiété met du temps à arriver : pose ta fourchette entre deux bouchées.')],
    [T('Évite les calories liquides'), T('Sodas, jus, cafés sucrés : beaucoup de calories qui ne calment pas la faim. Préfère l’eau, le thé, le café nature.')],
    [T('Garde plus de nourriture pour le moment où tu as le plus faim'), T('Si c’est le soir, allège un peu le midi et décale ces calories au dîner.')],
    [T('Choisis les céréales complètes'), T('Pain complet, flocons d’avoine, riz complet : plus de fibres, faim plus lente à revenir.')],
    [T('Vise 20 à 35 g de fibres par jour'), T('Légumes, fruits, légumineuses et céréales complètes. Augmente progressivement pour le confort digestif.')],
    [T('Les aliments très appétissants calent peu'), T('Biscuits, chips, fast-food : beaucoup de calories en peu de volume. Garde-les pour un moment choisi, pas en grignotage.')],
    [T('Limite les sauces et les ajouts gras'), T('Mayonnaise, crème, huile versée sans compter : vérifie les étiquettes et utilise une cuillère pour doser.')],
    [T('Lis les étiquettes par portion'), T('Regarde les calories pour la portion que tu manges vraiment, pas seulement « allégé ».')],
    [T('Le café peut aider à couper la faim'), T('Un café ou un thé nature en milieu de matinée calme l’appétit. Pas après 15 h pour garder ton sommeil.')],
    [T('Ne coupe pas tous les glucides'), T('Ils protègent aussi le muscle. Garde-en surtout autour de tes séances.')],
    [T('Mange des glucides et des protéines après la séance'), T('C’est le moment où le corps les utilise le mieux pour récupérer.')],
    [T('Ne garde pas les tentations en vue'), T('Ce qui est sur le plan de travail se mange. Range ou n’achète pas ce que tu grignotes sans faim.')],
    [T('Fais tes courses après avoir mangé'), T('Le ventre plein, tu achètes moins d’impulsions.')],
    [T('Prépare des portions d’avance'), T('Cuisiner pour 2 ou 3 jours évite le repas improvisé quand le frigo est vide.')],
    [T('La faim et la fatigue montent avec les semaines, c’est normal'), T('Le corps résiste à la perte. Ce n’est pas un échec, c’est le signe que le régime fonctionne.')],
    [T('Un écart n’annule pas ta semaine'), T('Reprends au repas suivant, sans compenser en sautant des repas.')],
    [T('Poids bloqué ? Regarde 2 semaines, pas 2 jours'), T('Ajuste seulement si la moyenne ne bouge pas pendant 2 semaines : enlève alors 100 à 200 kcal par jour.')],
    [T('Ne baisse pas ton volume d’entraînement'), T('Moins de séries = plus de muscle perdu. Garde tes séries, quitte à alléger un peu les charges.')],
    [T('Dors 7 à 9 heures'), T('Le manque de sommeil augmente la faim et freine la récupération.')],
    [T('Le stress pousse à grignoter'), T('Repère les moments à risque (après le travail) et prévois un en-cas protéiné à ce moment-là.')],
    [T('Rappelle-toi pourquoi tu as commencé'), T('Relis ton objectif. La motivation baisse, l’habitude prend le relais si tu tiens encore un peu.')],
    [T('L’habitude rend le régime plus facile'), T('Les premières semaines sont les plus dures. Au bout d’un moment, bien manger demande moins d’effort.')],
    [T('Tes vêtements disent la vérité'), T('Le tour de taille et les vêtements montrent la perte de gras mieux qu’un chiffre de balance.')],
    [T('Ne descends pas plus vite pour « finir »'), T('Un rush de fin de régime fait perdre du muscle et rend le maintien plus dur.')],
    [T('Après la perte, stabilise ton poids'), T('Mange à ton nouveau niveau d’entretien pendant au moins les 2/3 de la durée de la perte avant d’en refaire une.')],
    [T('Remonte les calories progressivement'), T('Ajoute 100 à 200 kcal par semaine jusqu’à ce que le poids se stabilise.')],
    [T('Le poids remonte un peu au début du maintien'), T('Plus de glucides = plus d’eau et de glycogène dans les muscles. Ce n’est pas du gras.')],
    [T('Un corps s’habitue lentement à un nouveau poids'), T('Il faut plusieurs mois pour qu’un poids plus bas devienne « normal » pour lui. Tiens le maintien.')],
    [T('Pour perdre plus de 10 %, enchaîne des phases'), T('Perte, maintien, puis perte à nouveau : plus sûr qu’une seule longue phase.')],
    [T('Urine jaune clair = bien hydraté'), T('Si elle est foncée, bois plus, surtout les jours de séance.')],
    [T('Bois pendant la séance'), T('Ne perds pas plus de 2 % de ton poids en eau pendant l’effort : quelques gorgées entre les séries.')],
    [T('Un verre d’alcool = environ 100 à 150 kcal'), T('Bière 33 cl, vin 15 cl ou alcool fort 4 cl. Et l’alcool coupe la volonté au moment de manger.')],
    [T('L’alcool freine la récupération'), T('Il abîme le sommeil profond et, en déficit, augmente la perte de muscle. 1 à 3 verres une fois par semaine au plus.')],
    [T('Pas d’alcool juste après la séance'), T('C’est le moment où le corps répare le muscle : priorité à l’eau, aux protéines et aux glucides.')],
    [T('Les « brûle-graisses » ne font pas maigrir'), T('Seul le déficit de calories fait perdre du gras. Ces produits peuvent être dangereux.')],
    [T('La créatine fait prendre un peu d’eau'), T('+1 à 3 % de poids les premières semaines, dans les muscles. Ce n’est pas du gras.')],
    [T('Un multivitamines peut aider pendant un long déficit'), T('Quand on mange moins, on risque de manquer de certains nutriments. Demande conseil à un professionnel.')],
    [T('Fruits et légumes à chaque repas'), T('Vitamines, minéraux et fibres, pour peu de calories.')],
    [T('Les protéines du soir comptent aussi'), T('Un repas avec des protéines lentes (fromage blanc, œufs, viande) avant de dormir couvre la nuit.')],
    [T('Le cardio aide, la musculation garde le muscle'), T('Le cardio augmente la dépense ; sans musculation, une partie de la perte vient du muscle.')],
    [T('Jamais de perte très rapide'), T('Jeûne, sauna, laxatifs ou diurétiques : on perd de l’eau et du muscle, avec des risques pour la santé.')],
    [T('Un problème de santé ? Vois un professionnel'), T('Maladie, grossesse, médicaments ou rapport difficile à la nourriture : demande l’avis d’un médecin ou d’un diététicien.')],
    [T('Mange avant la séance si elle est longue'), T('Un repas 1 à 3 h avant, avec glucides et protéines, aide à garder la qualité des séries.')],
    [T('Ne compense pas une grosse séance en mangeant tout'), T('Une séance brûle souvent moins que ce qu’on imagine : garde tes repas prévus.')],
  ];
  const NUT_G = {"debut":[1,13],"milieu":[14,30],"fin":[31,40],"allegee":[41,45],"toutes":[46,60]};
  /* ---------- 0.10.0 : programme (cycle, semaine allégée, progression, pastilles) ---------- */
  const progPlan = (pid) => !!(S.prog && S.prog.plans.includes(pid) && S.plans.some((p) => p.id === pid));
  const progDay = (key) => { const d = S.days[key]; return !!(d && (d.src || []).some(progPlan)); };
  const progWeek = (key) => (S.prog ? Math.floor((keyDate(key) - keyDate(S.prog.start)) / (7 * 86400000)) + 1 : 0);
  /* « Semaine 3 sur 5 », 5 traits (le trait en cours cerclé) ; la dernière semaine est allégée. */
  function weekBlock(key) {
    const w = progWeek(key); const n = S.prog.weeks;
    if (w < 1 || w > n) return null;
    return h('div', { class: 'cyc' }, h('div', { class: 'dots', role: 'img', 'aria-label': T('Semaine {0} sur {1}, la dernière est allégée', w, n) },
      Array.from({ length: n }, (_, i) => h('i', { class: i + 1 < w ? 'on' : i + 1 === w ? 'cur' : '' }))),
    h('p', { class: 'cyc-n', text: w === n ? T('Semaine allégée : moins de séries pour récupérer.') : T('Dernière semaine allégée.') }));
  }
  /* Encadré nutrition (variante B validée) : une ligne, « … » déplie le détail. Rotation (skill nutrition) : groupe du moment du cycle
     + conseils de toutes les semaines ; index = (semaine × séances par semaine + rang de la séance dans la semaine) modulo la taille. */
  function nutTip(key) {
    const w = Math.max(1, progWeek(key));
    const g = w === S.prog.weeks ? 'allegee' : w <= 2 ? 'debut' : w <= 4 ? 'milieu' : 'fin';
    const ids = []; for (const [a, b] of [NUT_G[g], NUT_G.toutes]) for (let i = a; i <= b; i++) ids.push(i - 1);
    const mon = dayKey(mondayOf(key));
    const rank = Object.keys(S.days).filter((k) => k >= mon && k < key && progDay(k)).length;
    return NUT[ids[(w * S.prog.days + rank) % ids.length]];
  }
  function nutBox(key) {
    const [t, d] = nutTip(key);
    let open = false;
    const line = h('span', { class: 'l one' });
    const btn = h('button', { type: 'button', class: 'cap' });
    const paint = () => {
      line.className = 'l' + (open ? '' : ' one');
      line.textContent = open ? t + '. ' + d : t;
      btn.setAttribute('aria-expanded', String(open)); btn.setAttribute('aria-label', open ? T('Réduire') : T('Lire la suite'));
      btn.replaceChildren(open ? icon('down', 'up') : h('span', { text: '…' }));
    };
    btn.addEventListener('click', () => { open = !open; paint(); });
    paint();
    return h('div', { class: 'nut' }, h('span', { class: 't' }, h('span', { class: 'kicker', text: T('Conseil nutrition · semaine {0}', Math.max(1, progWeek(key))) }), line), btn);
  }
  /* Progression « 2 pour 2 » (NSCA) : 2 répétitions de plus que prévu à la dernière série, 2 séances de suite → la charge monte
     (2,5 kg ; 5 kg pour les jambes). Rend l'ajout en kg, ou 0. */
  function progUp(id, key) {
    const ex = S.byId.get(id);
    if (!ex || cardioKind(ex)) return 0;
    const days = [...new Set(S.entries.filter((e) => e.exerciseId === id && isLift(e) && dayKey(e.ts) < key).map((e) => dayKey(e.ts)))].sort().slice(-2);
    if (days.length < 2) return 0;
    let w = null;
    for (const k of days) {
      const pl = ((S.days[k] && S.days[k].plan[id]) || []).filter((p) => !p.ty && fin(p.r));
      const es = dayEntries(k).filter((e) => e.exerciseId === id && isLift(e) && !e.ty);
      if (!pl.length || !es.length) return 0;
      const last = es[es.length - 1];
      if (last.r < pl[pl.length - 1].r + 2 || (w !== null && last.w < w)) return 0;
      w = last.w;
    }
    return topOf(ex.leaf) === 'jambes' ? 5 : 2.5;
  }
  /* Séries par semaine et par muscle (catégorie de l'exercice) : cible selon le niveau. */
  const WEEK_TARGET = { debutant: [6, 10], intermediaire: [10, 15], avance: [12, 20] };
  function weekSets(leaf) {
    const mon = mondayOf(todayKey());
    return S.entries.filter((e) => isLift(e) && e.ts >= mon && (S.byId.get(e.exerciseId) || {}).leaf === leaf).length;
  }
  const PILL_T = { g: T('dans la cible'), o: T('un peu bas'), r: T('trop peu') };
  /* Pastille et lien « Explication pastille » sous le nom ; déplié, la carte s'agrandit et montre l'explication et « Replier ». */
  function pillExtra(card, expl) {
    const box = h('div', { class: 'xextra' });
    const paint = (open) => {
      card.classList.toggle('xexp', open);
      box.replaceChildren(open ? h('div', { class: 'expl', role: 'region', 'aria-label': T('Explication de la pastille') }, ...expl(),
        h('button', { type: 'button', class: 'xl', 'aria-expanded': 'true', text: T('Replier'), onclick: () => paint(false) }))
        : h('button', { type: 'button', class: 'xl', 'aria-expanded': 'false', text: T('Explication pastille'), onclick: () => paint(true) }));
    };
    paint(false);
    return box;
  }
  function altsFor(id, ban) {
    const cur = getEx(id); const no = new Set(ban || []); no.add(id);
    return S.exercises.filter((e) => e.leaf === cur.leaf && !e.st && !cardioKind(e) && !S.avis[e.id] && !no.has(e.id))
      .map((e) => [S.favs.has(e.id) ? 0 : 1, eqOf(e) === eqOf(cur) ? 0 : 1, has3d(e) ? 0 : 1, dn(e), e])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3].localeCompare(b[3])).map((x) => x[4]);
  }
  /* 3 propositions à la fois, « Autres propositions », puis « Remplacer ». */
  function replaceSheet(id, ban, onPick) {
    const alts = altsFor(id, ban);
    if (!alts.length) { toast(T('Aucun autre exercice pour ce muscle.'), { flash: true }); return; }
    let page = 0; let pick = 0;
    bottomSheet((box, close) => {
      const list = h('div', { class: 'pq-opts', role: 'radiogroup' });
      const draw = () => {
        list.textContent = '';
        alts.slice(page * 3, page * 3 + 3).forEach((ex, k) => {
          const n = page * 3 + k; const on = n === pick;
          list.append(h('button', { type: 'button', class: 'pq-opt' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on), onclick: () => { pick = n; draw(); } },
            thumb(ex), h('span', { class: 'bd' }, h('b', { text: dn(ex) }), h('small', { text: [GROUPS.has(ex.leaf) ? GROUPS.get(ex.leaf).label : '', eqLabel(eqOf(ex)), S.favs.has(ex.id) ? T('Favori') : ''].filter(Boolean).join(' · ') })),
            h('span', { class: 'rad', 'aria-hidden': 'true' }, on ? icon('check') : null)));
        });
      };
      draw();
      box.append(h('h2', { class: 'bs-title', text: T('Remplacer « {0} »', dn(getEx(id))) }), h('p', { class: 'pq-note', text: T('Même muscle principal. Tes favoris d’abord.') }), list,
        alts.length > 3 ? h('button', { type: 'button', class: 'btn ghost wide', onclick: () => { page = (page + 1) % Math.ceil(alts.length / 3); pick = page * 3; draw(); } }, icon('swap'), T('Autres propositions')) : '',
        h('button', { type: 'button', class: 'btn acc wide', text: T('Remplacer'), onclick: () => close(() => onPick(alts[pick].id)) }));
    });
  }
  /* Remplace un exercice dans toutes les séances (séries prévues gardées), sauf s'il y est déjà. */
  function replaceInPlans(from, to) {
    let n = 0;
    for (const p of S.plans) {
      const it = p.items.find((x) => x.ex === from);
      if (!it || p.items.some((x) => x.ex === to)) continue;
      it.ex = to; n++;
      if (p.links) p.links = p.links.map((l) => l.map((x) => (x === from ? to : x)));
    }
    return n;
  }
  /* 0.10.0 : bilan de fin de cycle (carte sur l'accueil) : propositions validées une à une, puis cycle suivant. */
  const cycleOver = () => !!S.prog && S.prog.plans.some((id) => S.plans.some((p) => p.id === id)) && progWeek(todayKey()) > S.prog.weeks;
  function cycleProps() {
    const out = []; const pr = S.prog;
    const plans = S.plans.filter((p) => pr.plans.includes(p.id));
    const ids = [...new Set(plans.flatMap((p) => p.items.map((it) => it.ex)))];
    for (const id of ids) if (S.avis[id]) { const a = altsFor(id, ids)[0]; if (a) out.push({ text: T('Remplacer « {0} » par « {1} »', dn(getEx(id)), dn(a)), sub: AVIS[S.avis[id]], run: () => replaceInPlans(id, a.id) }); }
    const t0 = keyDate(pr.start).getTime(); const t1 = t0 + pr.weeks * 7 * 86400000; const tg = WEEK_TARGET[pr.level][0];
    const seen = new Set();
    for (const id of ids) {
      const ex = getEx(id); if (cardioKind(ex) || seen.has(ex.leaf)) continue; seen.add(ex.leaf);
      const avg = S.entries.filter((e) => isLift(e) && e.ts >= t0 && e.ts < t1 && (S.byId.get(e.exerciseId) || {}).leaf === ex.leaf).length / pr.weeks;
      const p = plans.find((x) => x.items.some((it) => it.ex === id)); const it = p.items.find((x) => x.ex === id);
      if (avg < tg && it.sets.length && it.sets.length < 6) out.push({ text: T('Ajouter une série à « {0} »', dn(ex)), sub: T('{0} par semaine en moyenne pour ce muscle, cible {1}.', plural(Math.round(avg), 'série', 'séries'), tg),
        run: () => { it.sets.push(Object.assign({}, it.sets[it.sets.length - 1])); } });
    }
    return out;
  }
  function cycleCard(after) {
    const props = cycleProps();
    return h('section', { class: 'card cyc-card' }, h('span', { class: 'kicker acc', text: T('Bilan du cycle') }),
      h('div', { class: 'cyc-sum' }, h('h2', { text: T('Cycle terminé') }), h('p', { text: plural(S.prog.weeks, 'semaine', 'semaines') + ' · ' + plural(props.length, 'changement proposé', 'changements proposés') })),
      h('button', { type: 'button', class: 'btn ghost wide', onclick: () => bilanSheet(props, after) }, T('Voir le bilan'), icon('right')));
  }
  function bilanSheet(props, after) {
    let i = 0;
    bottomSheet((box, close) => {
      const paint = () => {
        box.querySelectorAll('.bl').forEach((x) => x.remove());
        const p = props[i];
        const next = () => { i++; paint(); };
        box.append(p ? h('div', { class: 'bl' }, h('p', { class: 'kicker', text: T('Proposition {0} sur {1}', i + 1, props.length) }), h('h2', { class: 'bs-title', text: p.text }), p.sub ? h('p', { class: 'pq-note', text: p.sub }) : null,
          h('button', { type: 'button', class: 'btn acc wide', text: T('Appliquer'), onclick: () => { p.run(); saveUser(); next(); } }),
          h('button', { type: 'button', class: 'btn ghost wide', text: T('Ignorer'), onclick: next }))
          : h('div', { class: 'bl' }, h('h2', { class: 'bs-title', text: T('Commencer le cycle {0}', S.prog.cycle + 1) }), h('p', { class: 'pq-note', text: T('Les mêmes séances, avec les changements gardés. La dernière semaine sera de nouveau allégée.') }),
            h('button', { type: 'button', class: 'btn acc wide', text: T('Commencer'), onclick: () => close(() => { S.prog.start = todayKey(); S.prog.cycle++; saveUser(); after(); }) }),
            h('button', { type: 'button', class: 'btn ghost wide', text: T('Plus tard'), onclick: () => close() })));
      };
      paint();
    });
  }
  const pill = (c, label) => h('span', { class: 'wpill ' + c, role: 'img', 'aria-label': label });
  const isHold = (id) => cardioKind(S.byId.get(id)) === 'hold';
  const doneSets = (entries, id) => entries.filter((e) => e.exerciseId === id && (e.c !== 1 || isHold(id))).map((e) => (e.c === 1 ? { w: '', r: '', dur: e.dur } : Object.assign(e.bw ? { w: e.x || '', r: e.r, bw: 1 } : { w: e.w, r: e.r }, e.ty ? { ty: e.ty } : {})));   // 0.20.2 : le type (échauffement…) est recopié
  function redoDay(key, select) {
    const tk = todayKey();
    const entries = dayEntries(key);
    const s = S.sessions[key];
    // 0.8.7 (maquette 23) : ajoute à la journée d'aujourd'hui sans la remplacer ; « Annuler » retire l'ajout.
    const had = dayOrder(tk).length > 0;
    const oldD = S.days[tk] ? JSON.parse(JSON.stringify(S.days[tk])) : null;
    const oldS = S.sessions[tk] ? JSON.parse(JSON.stringify(S.sessions[tk])) : null;
    startDay(tk, { name: s ? s.name : '', main: s ? s.main : '', sec: s ? s.sec : [],
      items: dayOrder(key).map((id) => ({ ex: id, sets: doneSets(entries, id) })), links: S.days[key] && S.days[key].links });
    saveUser();
    if (select) select(tk); else go('session', tk);
    toast(had ? T('Ajouté à la journée d’aujourd’hui : ajuste les charges si besoin.') : T('Séance recopiée pour aujourd’hui : ajuste les charges si besoin.'), { ms: 6000, action: () => {
      if (oldD) S.days[tk] = oldD; else delete S.days[tk];
      if (oldS) S.sessions[tk] = oldS; else delete S.sessions[tk];
      saveUser();
      const top = S.stack[S.stack.length - 1];
      if (top) render(top);
    } });
  }
  function dayToPlan(key) {
    const entries = dayEntries(key);
    const s = S.sessions[key];
    const p = { id: uid(), name: s ? sessionTitle(s) : T('Séance du {0}', fDayShort.format(keyDate(key))), folder: '', main: s ? s.main : '', sec: s ? s.sec.slice() : [],
      items: dayOrder(key).map((id) => ({ ex: id, sets: doneSets(entries, id) })), created: Date.now(), last: key };
    const lk = pruneLinks(S.days[key] && S.days[key].links, p.items.map((it) => it.ex));
    if (lk.length) p.links = lk;
    S.planDraft = { p, isNew: true, base: planSig(emptyPlan()) };
    go('plan', p.id);
    toast(T('Vérifie la séance puis touche « Valider »'));
  }
  /* Résumé texte d'une journée, à coller dans la description de l'activité enregistrée par ta montre
     sur Strava : nom de la séance, puis chaque exercice avec ses séries. */
  function summaryText(key) {
    const ents = dayEntries(key);
    const s = S.sessions[key];
    const lines = [(s ? sessionTitle(s) : T('Séance')) + T(' – WorkLog')];
    for (const id of dayOrder(key)) {
      const sets = ents.filter((e) => e.exerciseId === id);
      if (!sets.length) continue;
      const ex = getEx(id, sets[0].name);
      // Séries identiques regroupées : « 3 × 10 à 52 kg » devient « 52 kg × 10 (×3) ».
      const parts = []; let prev = null; let n = 0;
      const flush = () => { if (prev) parts.push(prev + (n > 1 ? T(' (×') + n + ')' : '')); };
      for (const e of sets) { const t = entryText(e); if (t === prev) n++; else { flush(); prev = t; n = 1; } }
      flush();
      lines.push('• ' + dn(ex) + ' : ' + parts.join(', '));
    }
    const st = dayStats(ents);
    lines.push(plural(st.nEx, 'exercice', 'exercices') + ' · ' + plural(st.nSets, 'série', 'séries') + (st.load ? ' · ' + fmtNum(Math.round(st.load)) + ' ' + T('kg au total') : ''));
    if (S.days[key] && S.days[key].note) lines.push('', S.days[key].note);
    return lines.join('\n');
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* on essaie autrement */ }
    const ta = h('textarea', { style: { position: 'fixed', top: '0', left: '0', opacity: '0' } });
    ta.value = text; document.body.append(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  async function copySummary(key) {
    const text = summaryText(key);
    if (await copyText(text)) toast(T('Résumé copié : colle-le dans la description de ton activité sur Strava.'), { ms: 5000 });
    else {
      // Copie impossible : on affiche le texte pour le sélectionner à la main.
      let close = null;
      const ta = h('textarea', { class: 'field left sumtext', rows: '8', readonly: true }); ta.value = text;
      close = openModal(h('div', { class: 'dialog sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
        h('h2', { id: 'dlg-t', text: T('Résumé de la séance') }), h('p', { text: T('Sélectionne le texte puis copie-le.') }), ta,
        h('button', { type: 'button', class: 'btn primary wide', text: T('Fermer'), onclick: () => close() })));
      setTimeout(() => ta.select(), 50);
    }
  }
  /* Fichier d'activité .tcx (format accepté par Strava, Garmin…) pour une journée faite. */
  function exportActivity(key) {
    const ents = dayEntries(key);
    if (!ents.length) return;
    const start = Math.min(...ents.map((e) => e.ts));
    const end = Math.max(...ents.map((e) => e.ts + (e.c === 1 ? e.dur * 1000 : 0))) + 120000;
    const secs = Math.max(60, Math.round((end - start) / 1000));
    const dist = Math.round(ents.reduce((n, e) => n + (e.c === 1 && e.dist > 0 ? e.dist * 1000 : 0), 0));
    const kcal = Math.round(ents.reduce((n, e) => n + (e.c === 1 && e.kcal > 0 ? e.kcal : 0), 0));
    const s = S.sessions[key];
    const lines = [s ? sessionTitle(s) : T('Séance WorkLog')];
    for (const id of dayOrder(key)) {
      const sets = ents.filter((e) => e.exerciseId === id);
      if (sets.length) lines.push(getEx(id, sets[0].name).name + ' : ' + sets.map(entryText).join(', '));
    }
    if (S.days[key] && S.days[key].note) lines.push('', S.days[key].note);
    const iso = (t) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z');
    const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n'
      + '<TrainingCenterDatabase xmlns="http://www.garmin.com/xmlschemas/TrainingCenterDatabase/v2">\n'
      + ' <Activities>\n  <Activity Sport="Other">\n   <Id>' + iso(start) + '</Id>\n'
      + '   <Lap StartTime="' + iso(start) + '">\n'
      + '    <TotalTimeSeconds>' + secs + '</TotalTimeSeconds>\n    <DistanceMeters>' + dist + '</DistanceMeters>\n'
      + '    <Calories>' + kcal + '</Calories>\n    <Intensity>Active</Intensity>\n    <TriggerMethod>Manual</TriggerMethod>\n'
      + '    <Track>\n     <Trackpoint><Time>' + iso(start) + '</Time><DistanceMeters>0</DistanceMeters></Trackpoint>\n'
      + '     <Trackpoint><Time>' + iso(start + secs * 1000) + '</Time><DistanceMeters>' + dist + '</DistanceMeters></Trackpoint>\n    </Track>\n'
      + '   </Lap>\n   <Notes>' + esc(lines.join('\n')) + '</Notes>\n  </Activity>\n </Activities>\n</TrainingCenterDatabase>\n';
    shareFile('worklog-' + key + '.tcx', xml, 'application/vnd.garmin.tcx+xml').then((ok) => {
      if (ok) toast(T('Fichier prêt : importe-le sur strava.com (Téléverser une activité > Fichier).'), { ms: 6000 });
    });
  }

  /* 0.11.0 : fichier .fit (format des montres COROS, Garmin) d'une journée faite : une activité « musculation »
     avec une série FIT par série notée (répétitions, poids, durée pour le cardio et le gainage), durée, distance, calories. */
  function fitBytes(ents) {
    const EPOCH = 631065600;   // 31/12/1989 00:00 UTC, origine du temps FIT
    const ft = (t) => Math.round(t / 1000) - EPOCH;
    const out = [];
    const put = (v, n) => { for (let i = 0; i < n; i++) out.push((v / 2 ** (8 * i)) & 255); };
    // Chaque message est précédé de sa définition (type local 0) : seuls les champs présents sont écrits.
    const msg = (g, fields) => {
      const fl = fields.filter((x) => x[2] != null && Number.isFinite(x[2]));
      out.push(0x40, 0, 0); put(g, 2); out.push(fl.length);
      for (const [num, size] of fl) out.push(num, size, size === 1 ? 0 : size === 2 ? 0x84 : 0x86);
      out.push(0); for (const [, size, v] of fl) put(Math.max(0, Math.round(v)), size);
    };
    const start = Math.min(...ents.map((e) => e.ts));
    const end = Math.max(...ents.map((e) => e.ts + (e.c === 1 && e.dur > 0 ? e.dur * 1000 : 0))) + 120000;
    const secs = Math.max(60, Math.round((end - start) / 1000));
    const dist = ents.reduce((n, e) => n + (e.c === 1 && e.dist > 0 ? e.dist * 1000 : 0), 0);
    const kcal = ents.reduce((n, e) => n + (e.c === 1 && e.kcal > 0 ? e.kcal : 0), 0);
    const lift = ents.some(isLift);
    const sport = 10, sub = lift ? 20 : 26;   // entraînement : musculation, sinon cardio
    msg(0, [[0, 1, 4], [1, 2, 255], [2, 2, 0], [4, 4, ft(start)]]);   // file_id : activité
    msg(21, [[253, 4, ft(start)], [0, 1, 0], [1, 1, 0]]);   // départ du chrono
    [...ents].sort((a, b) => a.ts - b.ts).forEach((e, i) => {
      const dur = e.dur > 0 ? e.dur : null;
      const t0 = dur && e.c === 1 ? e.ts : dur ? e.ts - dur * 1000 : e.ts;
      msg(225, [[254, 4, ft(t0 + (dur || 0) * 1000)], [6, 4, ft(t0)], [0, 4, dur ? dur * 1000 : null],
        [3, 2, isLift(e) ? e.r : null], [4, 2, isLift(e) ? e.w * 16 : null], [5, 1, 1], [10, 2, i]]);
    });
    msg(21, [[253, 4, ft(end)], [0, 1, 0], [1, 1, 4]]);   // arrêt
    const tot = [[7, 4, secs * 1000], [8, 4, secs * 1000], [9, 4, dist > 0 ? dist * 100 : null], [11, 2, kcal > 0 ? kcal : null]];
    msg(19, [[253, 4, ft(end)], [2, 4, ft(start)], ...tot, [0, 1, 9], [1, 1, 1], [25, 1, sport], [39, 1, sub]]);   // tour
    msg(18, [[253, 4, ft(end)], [2, 4, ft(start)], ...tot, [0, 1, 8], [1, 1, 1], [5, 1, sport], [6, 1, sub], [25, 2, 0], [26, 2, 1]]);   // séance
    const off = -new Date(start).getTimezoneOffset() * 60;
    msg(34, [[253, 4, ft(end)], [0, 4, secs * 1000], [1, 2, 1], [2, 1, 0], [3, 1, 26], [4, 1, 1], [5, 4, ft(end) + off]]);   // activité
    const CT = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
    const crc = (bytes) => { let c = 0; for (const b of bytes) { let t = CT[c & 15]; c = (c >> 4) & 0x0FFF; c ^= t ^ CT[b & 15]; t = CT[c & 15]; c = (c >> 4) & 0x0FFF; c ^= t ^ CT[(b >> 4) & 15]; } return c; };
    const head = [14, 0x20, 2132 & 255, 2132 >> 8, out.length & 255, (out.length >> 8) & 255, (out.length >> 16) & 255, out.length >>> 24, 46, 70, 73, 84];
    const hc = crc(head); head.push(hc & 255, hc >> 8);
    const all = head.concat(out); const fc = crc(all); all.push(fc & 255, fc >> 8);
    return new Uint8Array(all);
  }
  function exportFit(key) {
    const ents = dayEntries(key);
    if (!ents.length) return;
    shareFile('worklog-' + key + '.fit', fitBytes(ents), 'application/vnd.ant.fit').then((ok) => {
      if (ok) toast(T('Fichier prêt : importe-le dans l’app de ta montre (COROS, Garmin Connect).'), { ms: 6000 });
    });
  }

  /* Fenêtre « Nommer la séance » : nom libre, groupe principal, groupes secondaires. */
  function sessionDialog(key, entries, onDone) {
    const cur = S.sessions[key];
    // Proposition : le groupe le plus travaillé ce jour-là.
    const counts = new Map();
    for (const e of entries) { const ex = S.byId.get(e.exerciseId); if (ex) counts.set(ex.leaf, (counts.get(ex.leaf) || 0) + 1); }
    const guess = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    let main = cur ? cur.main : (guess ? guess[0] : '');
    const sec = new Set(cur ? cur.sec : []);

    const nameIn = h('input', { class: 'field left', type: 'text', id: 'sess-nm', maxlength: '60', placeholder: T('Ex. Push, Haut du corps, Jambes lourdes'), autocomplete: 'off', enterkeyhint: 'done' });
    nameIn.value = cur ? cur.name : '';
    const sel = h('select', { class: 'field left', id: 'sess-main' },
      h('option', { value: '', text: T('Choisir un groupe') }),
      GROUP_LIST.map((g) => h('option', { value: g.id, text: g.full })));
    sel.value = main;
    const msg = h('p', { class: 'form-msg', role: 'alert' });
    const chipBox = groupsField(() => [...sec], (v) => { sec.clear(); v.forEach((x) => sec.add(x)); }, () => main, 'sess-sec');
    sel.addEventListener('change', () => { main = sel.value; msg.textContent = ''; sec.delete(main); chipBox.repaint(); });

    let close = null;
    async function save() {
      if (!GROUPS.has(main)) { msg.textContent = T('Choisis le groupe musculaire principal.'); sel.focus(); return; }
      S.sessions[key] = { name: nameIn.value.trim().slice(0, 60), main, sec: [...sec] };
      await saveUser();
      close(); onDone(); toast(T('Séance enregistrée'));
    }
    /* « Supprimer la séance » : le nom et les exercices prévus pas encore faits disparaissent,
       les séries déjà faites restent ; retour à la page précédente. */
    async function remove() {
      close();
      const done = new Set(dayEntries(key).map((e) => e.exerciseId));
      const ok = await confirmDialog({ title: T('Supprimer la séance du {0} ?', fDayLong.format(keyDate(key))),
        text: done.size ? T('Les exercices prévus pas encore faits sont retirés. Tes séries déjà faites restent dans le calendrier.') : T('La séance prévue et son nom sont retirés du calendrier.'), yes: T('Supprimer'), no: T('Annuler') });
      if (!ok) return;
      const oldD = S.days[key] ? JSON.parse(JSON.stringify(S.days[key])) : null;
      const oldS = S.sessions[key] ? JSON.parse(JSON.stringify(S.sessions[key])) : null;
      delete S.sessions[key];
      const d = S.days[key];
      if (d) {
        d.order = d.order.filter((id) => done.has(id));
        for (const id of Object.keys(d.plan)) if (!done.has(id)) delete d.plan[id];
        delete d.src;
        if (!d.order.length && !d.note) delete S.days[key];
      }
      await saveUser();
      backNow();
      toast(done.size ? T('Séance supprimée, tes séries déjà faites sont gardées') : T('Séance supprimée'), { ms: 6000, sticky: true, action: () => {
        if (oldD) S.days[key] = oldD; else delete S.days[key];
        if (oldS) S.sessions[key] = oldS;
        saveUser(); go('session', key);
      } });
    }
    const box = h('div', { class: 'dialog sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
      h('h2', { id: 'dlg-t', text: cur ? T('Modifier la séance') : T('Nommer la séance') }),
      h('label', { class: 'lbl', for: 'sess-nm', text: T('Nom de la séance') }), nameIn,
      h('label', { class: 'lbl', for: 'sess-main', text: T('Groupe musculaire principal') }), sel,
      h('label', { class: 'lbl', for: 'sess-sec', text: T('Groupes secondaires') }), chipBox,
      msg,
      h('div', { class: 'acts' },
        h('button', { type: 'button', class: 'btn ghost', text: T('Annuler'), onclick: () => close() }),
        h('button', { type: 'button', class: 'btn primary', text: T('Enregistrer'), onclick: save })),
      cur || (S.days[key] && S.days[key].order.length) ? h('button', { type: 'button', class: 'textbtn danger center', text: T('Supprimer la séance'), onclick: remove }) : null);
    close = openModal(box);
  }

  /* ---------- page Mes séances : séances (en dossiers) et séances réalisées ---------- */
  const emptyPlan = () => ({ id: uid(), name: '', folder: '', main: '', sec: [], items: [], created: Date.now(), last: null });
  const clonePlan = (p) => JSON.parse(JSON.stringify(p));
  // Contrat 5 : links seulement s'il existe (une séance sans liaison garde sa signature 0.8.6).
  const planSig = (p) => JSON.stringify([p.name.trim(), p.folder, p.main, [...p.sec].sort(), p.items.map((it) => [it.ex, it.sets.map((x) => [x.bw ? signedOrBlank(x.w) : numOrBlank(x.w), numOrBlank(x.r), x.dur === undefined ? null : durOrBlank(x.dur), x.bw ? 1 : 0])])]
    .concat(p.links && p.links.length ? [p.links] : []).concat(p.ic ? [['ic', p.ic]] : []).concat(p.timer ? [['timer', p.items.map((it) => it.rest || 0)]] : []));   // 0.10.0 : minuteur seulement s'il est allumé   // 0.9.0 : icône seulement si choisie (signatures d'avant inchangées)
  const planMissing = (p) => [!p.name.trim() ? T('un nom') : null, !p.items.length ? T('au moins un exercice') : null].filter(Boolean);
  const allFolders = () => [...new Set(S.folders.concat(S.plans.map((x) => x.folder)).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  /* « Créer une séance » : un brouillon, enregistré seulement avec « Valider ». */
  function createPlan(folder) {
    const p = emptyPlan();
    S.planDraft = { p, isNew: true, base: planSig(p) };
    if (typeof folder === 'string') p.folder = folder;
    go('plan', p.id);
  }
  function commitPlan(d) {
    const p = d.p;
    p.name = p.name.trim();
    p.items.forEach((it) => { it.sets = it.sets.map(cleanSet).filter(keepSet); });
    if (p.folder && !S.folders.includes(p.folder)) S.folders.push(p.folder);
    const copy = clonePlan(p);
    const i = S.plans.findIndex((x) => x.id === p.id);
    if (i >= 0) S.plans[i] = copy; else S.plans.push(copy);
    d.isNew = false; d.base = planSig(p);
    saveUser();
  }
  const planTitle = (p) => p.name.trim() || T('Séance sans nom');
  /* Séance d'étirements ou de mobilité : la plupart de ses exercices sont des étirements ou des exercices tenus. */
  function planIcId(p) {
    if (p.ic && Object.hasOwn(SESS_IC, p.ic)) return p.ic;
    if (isStretchPlan(p)) return 'etirements';
    const g = GROUPS.get(p.main);
    return g && Object.hasOwn(SESS_IC, g.top) ? g.top : 'mixte';
  }
  const icColor = (id) => SESS_IC_COLOR[id] || (GROUPS.get(id) || {}).color || '#ACA0FF';
  function sessIcon(id, cls) {
    const [vb, body] = SESS_IC[id] || SESS_IC.mixte;
    const svg = sv('svg', { viewBox: '0 0 ' + vb + ' ' + vb, class: 'sic-svg', 'aria-hidden': 'true', 'stroke-width': vb === 48 ? '3' : '1.75' });
    svg.innerHTML = TT ? TT.createHTML(body) : body;
    return h('span', { class: 'sic ' + (cls || ''), style: { '--c': icColor(id) } }, svg);
  }
  const isStretchPlan = (p) => p.items.length > 0 && p.items.filter((it) => { const ex = getEx(it.ex); return ex.st || cardioKind(ex) === 'hold'; }).length * 2 >= p.items.length;
  /* Durée estimée d'une séance d'étirements : temps prévus (30 s par défaut) + 10 s pour changer de position. */
  function planMinutes(p) {
    let sec = 0;
    for (const it of p.items) {
      const sets = (it.sets || []).filter(keepSet);
      if (!sets.length) { sec += 30 + 10; continue; }
      for (const x of sets) sec += (fin(x.dur) && x.dur > 0 ? x.dur : 30) + 10;
    }
    return Math.max(1, Math.round(sec / 60));
  }
  /* « Aujourd'hui » sur une séance. Étirements / mobilité : ajoutés à ce qui est prévu. Musculation
     avec une autre séance déjà prévue : on demande quoi remplacer. Les exercices déjà commencés aujourd'hui
     ne sont jamais retirés. Avec plusieurs séances prévues (Jambes + Étirements, par exemple), on peut
     remplacer seulement la séance de musculation, ou tout ce qui est prévu. */
  function startPlanOn(p, key, after) {
    if (!p.items.length) { toast(T('Ajoute au moins un exercice à cette séance.')); return; }
    const tk = key || todayKey();   // 0.8.7 : n'importe quel jour (« Placer › Sur un jour »)
    materialize(tk);
    const d = S.days[tk];
    const done = new Set(dayEntries(tk).map((e) => e.exerciseId));
    const order = d && !d.hidden ? dayOrder(tk) : [];
    // Ce qui est prévu et pas encore commencé, regroupé par séance d'origine.
    const groups = [];
    const seen = new Set();
    for (const pid of (d && d.src) || []) {
      const sp = S.plans.find((x) => x.id === pid);
      if (!sp || sp.id === p.id) continue;
      const ids = sp.items.map((it) => it.ex).filter((id) => order.includes(id) && !done.has(id) && !seen.has(id));
      ids.forEach((id) => seen.add(id));
      if (ids.length) groups.push({ plan: sp, ids, stretch: isStretchPlan(sp) });
    }
    const loose = order.filter((id) => !done.has(id) && !seen.has(id) && !p.items.some((it) => it.ex === id));
    if (loose.length) groups.push({ plan: null, ids: loose, stretch: false });
    const run = (remove) => {
      let at = -1;
      if (remove && remove.length) {
        const dd = dayMeta(tk, true);
        const ids0 = remove.filter((g) => g.plan).map((g) => g.plan.id);
        at = (dd.src || []).findIndex((id) => ids0.includes(id));
        const drop = new Set(remove.flatMap((g) => g.ids));
        // 0.8.3 : une séance recopiée qui était en haut est remplacée à sa place, en haut.
        const g0 = dayGroups(tk)[0];
        if (g0 && !g0.plan && g0.ids.some((id) => drop.has(id))) at = 0;
        dd.order = dayOrder(tk).filter((id) => !drop.has(id));
        for (const id of drop) delete dd.plan[id];
        const gone = new Set(remove.filter((g) => g.plan).map((g) => g.plan.id));
        dd.src = (dd.src || []).filter((id) => !gone.has(id));
        // Le nom de la journée suit la nouvelle séance de musculation.
        if (remove.some((g) => !g.stretch)) delete S.sessions[tk];
      }
      startDay(tk, p);
      const d2 = S.days[tk];
      if (at >= 0 && d2 && d2.src) { d2.src = d2.src.filter((id) => id !== p.id); d2.src.splice(Math.min(at, d2.src.length), 0, p.id); }
      if (tk === todayKey()) p.last = tk;
      saveUser();
      if (after) after(tk); else go('session', tk);
    };
    if (!groups.length || isStretchPlan(p)) { run(null); return; }
    const copyName = d && d.own === 'copy' && S.sessions[tk] ? sessionTitle(S.sessions[tk]) : null;
    const name = (g) => (g.plan ? planTitle(g.plan) : copyName || T('exercices ajoutés à la main'));
    const list = (gs) => { const a = gs.map((g) => '« ' + name(g) + ' »'); return a.length > 1 ? a.slice(0, -1).join(', ') + T(' et ') + a[a.length - 1] : a[0] || ''; };
    const muscu = groups.filter((g) => !g.stretch);
    const others = groups.filter((g) => g.stretch);
    bottomSheet((box, close) => {
      const opt = (ic, title, sub, remove) => h('button', { type: 'button', class: 'bs-item two', onclick: () => close(() => run(remove)) }, icon(ic),
        h('span', { class: 'bs-tt' }, h('b', { text: title }), sub ? h('small', { text: sub }) : null));
      const today = tk === todayKey();
      box.append(h('h2', { class: 'bs-title', text: groups.length > 1 ? (today ? T('Plusieurs séances sont prévues aujourd’hui') : T('Plusieurs séances sont prévues ce jour-là'))
        : today ? T('Une séance est déjà prévue aujourd’hui') : T('Une séance est déjà prévue ce jour-là') }),
        h('p', { class: 'bs-note', text: T('Prévu : {0}. Les exercices déjà commencés restent.', list(groups)) }));
      if (groups.length === 1) {
        box.append(opt('swap', T('Remplacer « {0} »', name(groups[0])), T('par « {0} »', planTitle(p)), groups));
      } else if (muscu.length && others.length) {
        // Cas Jambes + Étirements : remplacer la musculation en gardant les étirements, ou tout remplacer.
        box.append(opt('swap', T('Remplacer {0}', list(muscu)), T('et garder {0}', list(others)), muscu),
          opt('swap', T('Remplacer {0}', list(groups)), T('tout ce qui est prévu est remplacé par « {0} »', planTitle(p)), groups));
      } else {
        for (const g of groups) box.append(opt('swap', T('Remplacer « {0} »', name(g)), T('et garder le reste'), [g]));
        box.append(opt('swap', T('Tout remplacer'), T('retire {0}', list(groups)), groups));
      }
      box.append(opt('plus', T('Ajouter à ce qui est prévu'), T('« {0} » à la suite', planTitle(p)), null),
        h('button', { type: 'button', class: 'btn ghost wide bs-cancel', text: T('Annuler'), onclick: () => close() }));
    });
  }
  async function newFolder(after) {
    const n = await promptDialog(T('Nouveau dossier'), T('Nom du dossier'), '');
    if (!n) return null;
    if (allFolders().some((f) => f.toLowerCase() === n.toLowerCase())) { toast(T('Ce dossier existe déjà.')); return allFolders().find((f) => f.toLowerCase() === n.toLowerCase()); }
    S.folders.push(n);
    await saveUser();
    if (after) after(n);
    return n;
  }
  /* 0.8.7 (ticket 20, maquette 08) : programme par questionnaire. 5 questions, un aperçu, puis Garder / Refaire / Quitter.
     Rien n'est créé avant « Garder » : séances neuves (cleanPlans) dans un dossier neuf, jamais d'écrasement.
     Générateur : js/programme.js (contrat docs/contrats/programme.md) ; effort et repos affichés, pas stockés. */
  const PQ_GOALS = [['force', 'Force', 'Soulever plus lourd'], ['masse', 'Masse musculaire', 'Prendre du volume'],
    ['endurance', 'Endurance musculaire', 'Tenir plus de répétitions'], ['forme', 'Forme générale', 'Rester actif et équilibré'],
    ['perte', 'Perte de poids', 'Musculation, cardio et conseils nutrition']];
  /* 0.10.0 : programmes connus : objectif, jours et niveau déjà choisis ; il reste le matériel (et le niveau s'il manque). */
  const PQ_KNOWN = [['Full body débutant', '3 jours, corps entier à chaque séance', { goal: 'masse', days: 3, level: 'debutant' }],
    ['Haut / Bas', '4 jours, haut puis bas du corps', { goal: 'masse', days: 4 }], ['Push / Pull / Legs', '6 jours : poussée, tirage, jambes', { goal: 'masse', days: 6 }]];
  const PROG_WEEKS = { debutant: 4, intermediaire: 5, avance: 6 };   // cycle de 4 à 6 semaines, la dernière allégée
  /* Travail lourd (≥ 80 % du maximum, exercice principal) : 2 séries d'échauffement proposées avant. */
  const isHeavy = (it) => it.pct != null && it.pct >= 80 && !String(it.slot || '').endsWith('*');
  const WARM_SETS = () => [{ w: '', r: 8, ty: 'e' }, { w: '', r: 5, ty: 'e' }];
  const PQ_LEVELS = [['debutant', 'Débutant', 'Moins de 6 mois de pratique régulière'], ['intermediaire', 'Intermédiaire', '6 mois à 2 ans'], ['avance', 'Avancé', 'Plus de 2 ans']];
  const PQ_EQUIP = [['pdc', 'Poids du corps'], ['halteres', 'Haltères'], ['barre', 'Barre'], ['machine', 'Machines'], ['poulie', 'Poulie'], ['kettlebell', 'Kettlebell'], ['elastique', 'Élastiques']];
  const PQ_SPLIT = { full: 'corps entier à chaque séance', hautbas: 'haut du corps et bas du corps, deux fois', mixte: 'haut et bas du corps, puis poussée, tirage et jambes', ppl: 'poussée, tirage et jambes, deux fois' };
  const PQ_SESS = { full: 'Corps entier', haut: 'Haut du corps', bas: 'Bas du corps', poussee: 'Poussée', tirage: 'Tirage', jambes: 'Jambes' };
  const pqLabel = (list, k) => T((list.find((x) => x[0] === k) || [k, k])[1]);
  const pqSess = (code) => { const [b, l] = code.split('-'); return T(PQ_SESS[b] || b) + (l ? ' ' + l.toUpperCase() : ''); };
  function viewProg(arg, ui) {
    const A = { goal: '', days: 0, equip: ['pdc'], level: '', minutes: null };
    let step = 0; let prog = null;   // step 0 à 4 : questions ; 5 : aperçu
    const wrap = h('main', { class: 'page prog pq' });
    const body = wrap;
    // Quitter l'aperçu (balayage, onglet) : on demande ; rien n'est créé.
    S.guard = { dirty: () => step === 5, title: T('Quitter sans rien créer ?'), text: T('Le programme n’a pas été gardé. Aucune séance ne sera ajoutée.'),
      yes: T('Garder'), no: T('Quitter'), save: async () => { keep(false); return true; } };
    const quit = async () => {
      if (step === 5 && !(await confirmDialog({ title: T('Quitter sans rien créer ?'), text: T('Le programme n’a pas été gardé. Aucune séance ne sera ajoutée.'), yes: T('Quitter'), no: T('Rester') }))) return;
      S.guard = null; backNow();
    };
    const opt = (on, title, sub, pick) => h('button', { type: 'button', class: 'pq-opt' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on), onclick: pick },
      h('span', { class: 'bd' }, h('b', { text: title }), sub ? h('small', { text: sub }) : null), h('span', { class: 'rad', 'aria-hidden': 'true' }, on ? icon('check') : null));
    const next = (ok, label) => h('button', { type: 'button', class: 'btn primary wide', text: label || T('Suivant'), disabled: !ok, onclick: () => { step++; paint(); } });
    const back = () => h('button', { type: 'button', class: 'linkbtn', text: T('Retour'), onclick: () => { step--; paint(); } });
    function paint() {
      body.textContent = '';
      wrap.classList.remove('pq-res');
      window.scrollTo(0, 0);
      if (step === 5) return preview();
      body.append(h('header', { class: 'bar' }, h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Fermer'), onclick: quit }, icon('close')),
        h('h1', { class: 'grow', text: T('Question {0} sur {1}', step + 1, 5) })),
        h('div', { class: 'pq-prog', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4].map((i) => h('i', { class: i <= step ? 'on' : '' }))));
      const q = (title, sub) => body.append(h('h2', { class: 'pq-t', text: title }), h('p', { class: 'pq-sub', text: sub }));
      const foot = h('div', { class: 'pq-foot' });
      const pick = (k, v) => () => { A[k] = v; paint(); };
      if (step === 0) {
        q(T('Quel est ton objectif ?'), T('Un seul choix.'));
        body.append(h('div', { class: 'pq-list', role: 'radiogroup' }, PQ_GOALS.map(([k, t, s]) => opt(A.goal === k, T(t), T(s), pick('goal', k)))));
        body.append(h('h2', { class: 'pq-t pq-t2', text: T('Ou un programme connu') }),
          h('div', { class: 'pq-list' }, PQ_KNOWN.map(([t, sub, o]) => opt(false, T(t), T(sub), () => { Object.assign(A, { level: '' }, o); step = 2; paint(); }))));
        foot.append(next(!!A.goal));
      } else if (step === 1) {
        q(T('Combien de jours par semaine ?'), T('Tu pourras toujours placer les séances où tu veux.'));
        body.append(h('div', { class: 'pq-nums', role: 'radiogroup' }, [2, 3, 4, 5, 6].map((n) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(A.days === n), class: A.days === n ? 'on' : '', text: String(n), onclick: pick('days', n) }))));
        // La répartition vient du générateur (catalogue vide : seul le code de répartition compte).
        if (A.days) body.append(h('div', { class: 'card pq-split', text: T('{0} : {1}', plural(A.days, 'jour', 'jours'), T(PQ_SPLIT[WLProg.generate({ goal: 'forme', days: A.days, equip: [], level: 'debutant', minutes: null }, []).split] || '')) }));
        foot.append(next(!!A.days), back());
      } else if (step === 2) {
        q(T('Quel matériel as-tu ?'), T('Coche tout ce qui est à ta disposition.'));
        body.append(h('div', { class: 'pq-chips', role: 'group' }, PQ_EQUIP.map(([k, t]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(A.equip.includes(k)), text: T(t),
          onclick: () => { A.equip = A.equip.includes(k) ? A.equip.filter((x) => x !== k) : A.equip.concat(k); paint(); } }))));
        body.append(h('p', { class: 'pq-note' }, T('Rien de coché : le programme utilise le poids du corps seul.')));
        foot.append(A.level && A.days === 3 && A.goal === 'masse' ? h('button', { type: 'button', class: 'btn primary wide', text: T('Suivant'), onclick: () => { step = 4; paint(); } }) : next(true), back());
      } else if (step === 3) {
        q(T('Quel est ton niveau ?'), T('Choisis le plus proche.'));
        body.append(h('div', { class: 'pq-list', role: 'radiogroup' }, PQ_LEVELS.map(([k, t, s]) => opt(A.level === k, T(t), T(s), pick('level', k)))));
        foot.append(next(!!A.level), back());
      } else {
        q(T('Combien de temps par séance ?'), T('Facultatif : on s’adapte au nombre d’exercices.'));
        body.append(h('div', { class: 'pq-nums four', role: 'radiogroup' }, [30, 45, 60, 90].map((n) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(A.minutes === n), class: A.minutes === n ? 'on' : '',
          onclick: () => { A.minutes = A.minutes === n ? null : n; paint(); } }, h('b', { text: String(n) }), h('small', { text: T('min') })))));
        foot.append(h('button', { type: 'button', class: 'linkbtn', text: T('Passer cette question'), onclick: () => { A.minutes = null; build(); } }),
          h('button', { type: 'button', class: 'btn primary wide', text: T('Voir le programme'), onclick: build }), back());
      }
      body.append(foot);
    }
    // Catalogue de l'app, sans étirements ni cardio ; exercices tenus (gainage, chaise) : séries en durée.
    // 0.10.0 : exercices « pas apprécié » ou « douloureux » exclus, favoris privilégiés.
    const catalog = () => S.exercises.filter((e) => !e.st && e.leaf !== 'cardio' && !S.avis[e.id]).map((e) => ({ id: e.id, leaf: e.leaf, eq: eqOf(e), hold: cardioKind(e) === 'hold', fav: S.favs.has(e.id) }));
    const answers = () => ({ goal: A.goal, days: A.days, equip: A.equip, level: A.level, minutes: A.minutes });
    function build() {
      prog = WLProg.generate(answers(), catalog());
      prog.sessions.forEach((x) => { x.name = pqSess(x.code); });
      step = 5; paint();
    }
    /* 0.9.0 (maquette P1, validée) : séances à la suite, une carte par exercice (vignette, séries × reps, repos ; effort en petit),
       Remplacer un exercice (3 propositions : même mouvement, matériel coché, même matériel d'abord), menu ⋯ par séance
       (remplacer la séance, séance B une semaine sur deux, retirer), un seul bouton principal fixe « Garder le programme ». */
    const repaint = () => { const y = window.scrollY; body.textContent = ''; preview(); window.scrollTo(0, y); };
    const setsText = (it) => { const st = it.sets[0]; return it.sets.length + T(' × ') + (st.dur !== undefined ? fmtDur(st.dur) : fmtNum(st.r)); };
    const daysText = (x) => x.freq.days.map((d) => WD('long')[d]).join(', ') + (x.freq.every === 2 ? ' · ' + T('une semaine sur deux') : '');
    function detail(it, x, i) {
      const st = it.sets[0]; const ex = getEx(it.ex);
      const big = (v, l) => h('div', { class: 'pq-big' }, h('b', { text: v }), h('small', { text: l }));
      bottomSheet((box, close) => {
        box.append(h('h2', { class: 'bs-title', text: dn(ex) }),
          h('div', { class: 'pq-bigs' }, big(String(it.sets.length), T('séries')), st.dur !== undefined ? big(fmtDur(st.dur), T('par série')) : big(fmtNum(st.r), T('répétitions')),
            big(fmtDur(it.rest), T('repos')), it.rpe != null ? big(fmtNum(it.rpe) + '/10', T('effort')) : null, it.pct != null ? big('≈ ' + it.pct + ' %', T('du maximum')) : null),
          h('p', { class: 'pq-note' }, T('Effort sur 10 : 10 = plus aucune répétition possible, 8 = il en resterait 2. Aucune charge imposée : choisis la tienne.')),
          h('button', { type: 'button', class: 'btn ghost wide', onclick: () => close(() => swap(x, i)) }, icon('swap'), T('Remplacer')),
          h('button', { type: 'button', class: 'btn acc wide', text: T('Fermer'), onclick: () => close() }));
      });
    }
    function swap(x, i) {
      const it = x.items[i];
      const alts = WLProg.alternatives(answers(), catalog(), it, x.items.map((y) => y.ex));
      if (!alts.length) { toast(T('Aucun autre exercice avec ce matériel.'), { flash: true }); return; }
      let page = 0; let pick = 0;
      bottomSheet((box, close) => {
        const list = h('div', { class: 'pq-opts', role: 'radiogroup' });
        const draw = () => {
          list.textContent = '';
          alts.slice(page * 3, page * 3 + 3).forEach((alt, k) => {
            const n = page * 3 + k; const ex = getEx(alt.ex); const on = n === pick;
            list.append(h('button', { type: 'button', class: 'pq-opt' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on), onclick: () => { pick = n; draw(); } },
              thumb(ex), h('span', { class: 'bd' }, h('b', { text: dn(ex) }), h('small', { text: [GROUPS.has(ex.leaf) ? GROUPS.get(ex.leaf).label : '', (EQUIP.find((q) => q[0] === eqOf(ex)) || [0, ''])[1] ? T((EQUIP.find((q) => q[0] === eqOf(ex)))[1]) : ''].filter(Boolean).join(' · ') })),
              h('span', { class: 'rad', 'aria-hidden': 'true' }, on ? icon('check') : null)));
          });
        };
        draw();
        box.append(h('h2', { class: 'bs-title', text: T('Remplacer « {0} »', dn(getEx(it.ex))) }), h('p', { class: 'pq-note', text: T('Même muscle, même matériel.') }), list,
          alts.length > 3 ? h('button', { type: 'button', class: 'btn ghost wide', onclick: () => { page = (page + 1) % Math.ceil(alts.length / 3); pick = page * 3; draw(); } }, icon('swap'), T('Autres propositions')) : '',
          h('button', { type: 'button', class: 'btn acc wide', text: T('Remplacer'), onclick: () => close(() => { x.items[i] = alts[pick]; repaint(); }) }));
      });
    }
    function newSession(x, code, ban) { return WLProg.session(answers(), catalog(), x.model, code, x.freq.days, ban); }
    function sessMenu(x) {
      const list = prog.sessions; const k = list.indexOf(x); const hasB = list.some((y) => y.of === x);
      actionSheet(x.name, [
        { icon: 'swap', label: T('Remplacer la séance'), run: () => {
          const y = newSession(x, x.code, x.items.map((it) => it.ex));
          if (!y) { toast(T('Pas d’autre séance possible avec ce matériel.')); return; }
          x.items = y.items; x.main = y.main; x.sec = y.sec; x.minutes = y.minutes; repaint();
        } },
        !x.of && !hasB ? { icon: 'plus', label: T('Ajouter une séance B'), run: () => addB(x) } : null,
        x.of ? { icon: 'close', label: T('Retirer la séance B'), danger: true, run: () => { list.splice(k, 1); x.of.freq.every = 1; repaint(); } }
          : list.filter((y) => !y.of).length > 1 ? { icon: 'close', label: T('Retirer du programme'), danger: true, run: () => { prog.sessions = list.filter((y) => y !== x && y.of !== x); repaint(); } } : null,
      ].filter(Boolean));
    }
    function addB(x) {
      const y = newSession(x, x.code, x.items.map((it) => it.ex));
      if (!y) { toast(T('Pas assez d’exercices avec ce matériel pour une séance B.')); return; }
      y.name = T('{0} · B', x.name); y.of = x; x.freq.every = 2; y.freq.every = 2;
      prog.sessions.splice(prog.sessions.indexOf(x) + 1, 0, y); repaint();
    }
    function preview() {
      const n = prog.sessions.length;
      wrap.classList.add('pq-res');
      body.append(h('header', { class: 'bar' }, h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Fermer'), onclick: quit }, icon('close')),
        h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'pill pq-redo', onclick: () => { step = 0; prog = null; paint(); } }, icon('redo'), T('Refaire'))),
      h('div', { class: 'pq-head' }, h('h2', { text: T('Ton programme') }),
        h('p', { text: [pqLabel(PQ_GOALS, A.goal), plural(A.days, 'jour', 'jours'), A.minutes ? A.minutes + ' ' + T('min') : ''].filter(Boolean).join(' · ') })));
      // Matériel insuffisant, séance plus courte que la durée demandée : une ligne grise chacun.
      for (const nt of prog.notes) {
        const g = GROUPS.get(nt.group);
        const sx = nt.session && prog.sessions.find((x) => x.code === nt.session && !x.of);
        const txt = nt.code === 'groupe-remplace' ? T('Matériel insuffisant pour « {0} » : un autre exercice le remplace.', g ? g.label : nt.group)
          : nt.code === 'groupe-omis' ? T('Matériel insuffisant pour « {0} » : groupe omis.', g ? g.label : nt.group)
            : nt.code === 'duree-courte' && sx ? T('{0} : environ {1} min, plus courte que la durée demandée.', sx.name, nt.minutes) : '';
        if (txt) body.append(h('p', { class: 'pq-note pq-warn' }, icon('info'), h('span', { text: txt })));
      }
      if (!n) body.append(h('p', { class: 'empty-note pad', text: T('Aucun exercice ne correspond à ce matériel.') }));
      for (const x of prog.sessions) {
        body.append(h('div', { class: 'pq-sh' }, sessIcon(Object.hasOwn(SESS_IC, x.main) ? x.main : 'mixte', 'in-row'),
          h('span', { class: 'row-t' }, h('b', { text: x.name }),
            h('span', { text: [plural(x.items.length, 'exercice', 'exercices'), T('≈ {0} min', x.minutes), daysText(x)].join(' · ') })),
          h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Plus d’actions : {0}', x.name), onclick: () => sessMenu(x) }, icon('dots', 'fill'))));
        x.items.forEach((it, i) => {
          const ex = getEx(it.ex);
          body.append(h('div', { class: 'pq-xc' }, thumb(ex),
            h('button', { type: 'button', class: 'pq-xb', 'aria-label': T('Voir plus : {0}', dn(ex)), onclick: () => detail(it, x, i) },
              h('b', { text: dn(ex) }),
              h('span', { class: 'pq-m' }, setsText(it), h('i', { class: 'pq-dot', 'aria-hidden': 'true' }), icon('clock'), T('Repos {0}', fmtDur(it.rest))),
              isHeavy(it) ? h('span', { class: 'pq-more', text: T('+ 2 séries d’échauffement') }) : null,
              h('span', { class: 'pq-more' }, it.rpe != null ? T('Effort {0}/10', fmtNum(it.rpe)) + ' · ' : '', h('span', { text: T('Voir plus') }))),
            h('button', { type: 'button', class: 'iconbtn pq-sw', 'aria-label': T('Remplacer « {0} »', dn(ex)), onclick: () => swap(x, i) }, icon('swap'))));
        });
        if (!x.of && !prog.sessions.some((y) => y.of === x)) body.append(h('button', { type: 'button', class: 'pq-add', onclick: () => addB(x) }, icon('plus'), T('Ajouter une séance B')));
      }
      body.append(h('div', { class: 'pq-foot' }, h('button', { type: 'button', class: 'btn acc wide', text: T('Garder le programme'), disabled: !n, onclick: () => keep(true) })));
    }
    /* « Garder » : un dossier neuf au nom du programme, des séances neuves ; rien d'existant n'est touché. */
    function keep(leave) {
      if (!prog || !prog.sessions.length) return;
      const base = (pqLabel(PQ_GOALS, A.goal) + ' ' + plural(A.days, 'jour', 'jours') + ' · ' + fDayShort.format(new Date())).slice(0, 40);   // 40 : longueur max d'un nom de dossier (cleanFolders)
      const taken = (f) => allFolders().some((x) => x.toLowerCase() === f.toLowerCase());
      let folder = base; for (let i = 2; taken(folder); i++) folder = base.slice(0, 35) + ' (' + i + ')';
      const sug = {};
      const made = cleanPlans(prog.sessions.map((s) => { const id = uid(); sug[id] = s.freq;
        return { id, name: s.name || pqSess(s.code), folder, main: s.main, sec: s.sec, items: s.items.map((it) => ({ ex: it.ex, sets: isHeavy(it) ? WARM_SETS().concat(it.sets) : it.sets, rest: it.rest })), created: Date.now(), last: null }; }));
      // 0.10.0 : perte de poids : 2 séances de cardio de 30 min, les jours sans musculation.
      if (A.goal === 'perte') {
        const cx = S.exercises.find((e) => e.ck === 'run') || S.exercises.find((e) => e.leaf === 'cardio' && ['run', 'bike', 'ellip'].includes(cardioKind(e)));
        const free = [0, 1, 2, 3, 4, 5, 6].filter((d) => !prog.sessions.some((x) => x.freq.days.includes(d)));
        if (cx) {
          const id = uid(); sug[id] = { days: free.slice(0, 2), every: 1 };
          made.push(...cleanPlans([{ id, name: T('Cardio'), folder, main: 'cardio', sec: [], items: [{ ex: cx.id, sets: [{ w: '', r: '', dur: 1800 }] }], created: Date.now(), last: null }]));
        }
      }
      S.plans.push(...made); S.folders.push(folder);
      S.prog = { goal: A.goal, level: A.level, days: A.days, equip: A.equip.slice(), minutes: A.minutes, start: todayKey(), weeks: PROG_WEEKS[A.level] || 5, cycle: 1, plans: made.map((x) => x.id) };
      S.suggest = Object.assign(S.suggest || {}, sug);   // fréquence suggérée : affichée dans « Mes séances », jamais placée ni stockée (contrat)
      saveUser();
      prog = null; step = 0; S.guard = null;
      const prev = S.stack[S.stack.length - 2];
      if (prev && prev.view === 'seances') prev.ui = Object.assign({}, prev.ui, { tab: 'plans', openF: ((prev.ui && prev.ui.openF) || []).concat(folder) });
      toast(T('{0} dans « Mes séances »', plural(made.length, 'séance ajoutée', 'séances ajoutées')), { sticky: true, ms: 4000 });
      if (leave) backNow();
    }
    paint();
    return wrap;
  }
  function viewSeances(arg, ui) {
    const solo = !!(arg && arg.solo);   // 0.8.8 : « Séances faites », ouvert depuis Progrès
    const tab = solo ? 'done' : 'plans';
    let filter = GROUPS.has(ui.filter) ? ui.filter : 'all';
    // Dossiers fermés par défaut ; on garde ceux qu'on a ouverts en revenant sur la page.
    const openF = new Set(Array.isArray(ui.openF) ? ui.openF : []);
    S.getUI = () => ({ tab, filter, openF: [...openF] });
    const wrap = h('main', { class: 'page seances' });
    // « … » en haut à droite : exporter (toutes les séances ou certaines) ou importer.
    wrap.append(solo ? h('header', { class: 'bar' }, backBtn(), h('h1', { class: 'grow', text: T('Séances faites') })) : h('header', { class: 'bar' }, h('h1', { class: 'grow big', text: T('Séances') }),
      h('button', { type: 'button', class: 'iconbtn', 'aria-label': T('Plus d’actions'), onclick: () => actionSheet(T('Séances'), [
        { icon: 'folderplus', label: T('Nouveau dossier'), run: () => newFolder(() => render()) },
        S.plans.length ? { icon: 'export', label: T('Exporter des séances'), run: exportPlansSheet } : null,
        { icon: 'import', label: T('Importer des séances'), run: () => { const inp = wrap.querySelector('input[type=file]'); if (inp) inp.click(); } }].filter(Boolean)) }, icon('dots', 'fill'))));
    const body = h('div');
    wrap.append(body);
    const chipsFor = (tops, cur, count, set) => h('div', { class: 'chips scroll', role: 'group', 'aria-label': T('Filtrer par groupe musculaire') },
      [['all', T('Toutes')]].concat(tops.map((t) => [t.id, t.label])).map(([id, label]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(cur === id),
        onclick: () => { set(id); render(); window.scrollTo(0, 0); } }, label, h('span', { class: 'n', text: String(count(id)) }))));


    function movePlan(id, folder) {
      const p = S.plans.find((x) => x.id === id);
      if (!p || p.folder === folder) return;
      p.folder = folder;
      if (folder && !S.folders.includes(folder)) S.folders.push(folder);
      openF.add(folder || '__none');
      saveUser(); render();
      toast(T('« {0} » déplacée dans « {1} »', planTitle(p), folder || T('Sans dossier')));
    }
    function moveMenu(p) {
      const items = allFolders().filter((f) => f !== p.folder).map((f) => ({ label: f, icon: 'folder', run: () => movePlan(p.id, f) }));
      if (p.folder) items.push({ label: T('Sans dossier'), run: () => movePlan(p.id, '') });
      items.push({ label: T('Nouveau dossier…'), icon: 'folderplus', run: () => newFolder((n) => movePlan(p.id, n)) });
      actionSheet(T('Déplacer « {0} » vers', planTitle(p)), items);
    }
    function planMenu(p) {
      actionSheet(planTitle(p), [
        { label: T('Placer…'), icon: 'cal', run: () => placeSheet(p, (k) => (k ? go('session', k) : render())) },
        { label: T('Déplacer vers…'), icon: 'folder', run: () => moveMenu(p) },
        { label: T('Renommer'), icon: 'tag', run: async () => {
          const n = await promptDialog(T('Renommer la séance'), T('Nom de la séance'), p.name, 60);
          if (n) { p.name = n; await saveUser(); render(); toast(T('Séance renommée')); }
        } },
        { label: T('Dupliquer'), icon: 'copy', run: () => {
          const c = clonePlan(p); c.id = uid(); c.name = (p.name + ' (copie)').slice(0, 60); c.created = Date.now(); c.last = null;
          S.plans.push(c); saveUser(); render(); toast(T('Séance dupliquée'));
        } },
        { label: T('Supprimer'), icon: 'trash', danger: true, run: async () => {
          const ok = await confirmDialog({ title: T('Supprimer « {0} » ?', planTitle(p)), text: T('Ses exercices prévus pas encore faits et sa programmation sont retirés du calendrier. Tes séries déjà faites restent.'), yes: T('Supprimer'), no: T('Annuler') });
          if (!ok) return;
          await removePlan(p); render(); toast(T('Séance supprimée'));
        } },
      ]);
    }
    function folderMenu(f) {
      actionSheet(T('Dossier « {0} »', f), [
        { label: T('Renommer le dossier'), icon: 'tag', run: async () => {
          const n = await promptDialog(T('Renommer le dossier'), T('Nom du dossier'), f);
          if (!n || n === f) return;
          if (allFolders().some((x) => x !== f && x.toLowerCase() === n.toLowerCase())) { toast(T('Ce dossier existe déjà.')); return; }
          S.folders = S.folders.map((x) => (x === f ? n : x));
          if (!S.folders.includes(n)) S.folders.push(n);
          S.plans.forEach((x) => { if (x.folder === f) x.folder = n; });
          await saveUser(); render(); toast(T('Dossier renommé'));
        } },
        { label: T('Supprimer le dossier'), icon: 'trash', danger: true, run: async () => {
          const n = S.plans.filter((x) => x.folder === f).length;
          const ok = await confirmDialog({ title: T('Supprimer le dossier « {0} » ?', f), text: n ? T('{0} dans « Sans dossier ». Aucune séance n’est supprimée.', plural(n, 'séance passe', 'séances passent')) : T('Le dossier est vide.'), yes: T('Supprimer'), no: T('Annuler') });
          if (!ok) return;
          S.folders = S.folders.filter((x) => x !== f);
          S.plans.forEach((x) => { if (x.folder === f) x.folder = ''; });
          await saveUser(); render(); toast(T('Dossier supprimé'));
        } },
      ]);
    }

    const plansIn = filePicker(async (f) => { if (await importPart(f, 'plans')) render(); });
    function renderPlans() {
      body.append(h('div', { class: 'plan-btns' },
        h('button', { type: 'button', class: 'btn acc wide', onclick: () => createPlan() }, icon('plus'), T(' Créer une séance')),
        h('button', { type: 'button', class: 'linkbtn', onclick: () => go('prog') }, h('span', { text: T('Créer un programme guidé') }), icon('right'))));
      body.append(plansIn);
      if (!S.plans.length && !allFolders().length) {
        body.append(h('div', { class: 'card empty-card' }, h('strong', { text: T('Aucune séance') }),
          h('p', { text: T('Crée une séance (Push, Jambes…), ajoute ses exercices et, si tu veux, les séries et charges prévues. Range-la dans un dossier, puis place-la sur le jour où tu la fais.') })));
        return;
      }
      const sorted = (ps) => ps.sort((a, b) => planTitle(a).localeCompare(planTitle(b), 'fr'));
      const box = h('div', { class: 'folders' });
      const loose = sorted(S.plans.filter((p) => !p.folder));
      box.append(h('h2', { class: 'sec-h', text: T('Mes séances') }),
        h('div', { class: 'pcards flat', 'data-folder': '' }, loose.length ? loose.map(planCard) : h('p', { class: 'empty-note pad', text: T('Aucune séance hors dossier.') })));
      if (allFolders().length) box.append(h('h2', { class: 'sec-h', text: T('Dossiers') }));
      for (const f of allFolders()) {
        const ps = sorted(S.plans.filter((p) => p.folder === f));
        const d = h('details', { class: 'group folder', 'data-folder': f }, h('summary', {},
          h('span', { class: 'fsum' }, icon('folder'), h('span', { class: 'fname', text: f }), h('span', { class: 'count', text: String(ps.length) })),
          h('button', { type: 'button', class: 'fmore', 'aria-label': T('Options du dossier ') + f, onclick: (e) => { e.preventDefault(); e.stopPropagation(); folderMenu(f); } }, icon('dots', 'fill')),
          icon('down')));
        d.open = openF.has(f);
        d.addEventListener('toggle', () => { if (d.open) openF.add(f); else openF.delete(f); });
        d.append(ps.length ? h('div', { class: 'pcards' }, ps.map(planCard)) : h('p', { class: 'empty-note pad', text: T('Dossier vide : glisse une séance ici avec sa pastille de couleur, ou utilise « … » puis « Déplacer vers ».') }));
        box.append(d);
      }
      body.append(box);
      planDrag(box, movePlan);
    }
    function planCard(p) {
      const g = GROUPS.get(p.main);
      const scs = S.schedules.filter((sc) => sc.plan === p.id);
      const sug = S.suggest && S.suggest[p.id] && !scs.length ? S.suggest[p.id] : null;
      const place = () => placeSheet(p, (k) => (k ? go('session', k) : render()));
      return h('div', { class: 'pcard', 'data-id': p.id, style: g ? { '--c': g.color } : null },
        h('span', { class: 'handle phandle ptile has-ic', role: 'button', 'aria-label': T('Glisser « {0} » vers un autre dossier', planTitle(p)) }, sessIcon(planIcId(p))),
        h('button', { type: 'button', class: 'pmain', onclick: () => go('plan', p.id) },
          h('div', { class: 'nm', text: planTitle(p) }),
          h('div', { class: 'meta', text: plural(p.items.length, isStretchPlan(p) ? 'mouvement' : 'exercice', isStretchPlan(p) ? 'mouvements' : 'exercices') + (isStretchPlan(p) ? ' · ' + T('≈ {0} min', planMinutes(p)) : '') }),
          sug ? h('span', { class: 'fpill sug', text: T('Fréquence suggérée : {0}', schedText(sug, true)) }) : null),
        // 0.8.7 : la fréquence en pastille (la toucher ouvre « Placer », qui la modifie) ; sinon « Placer ».
        scs.length ? h('button', { type: 'button', class: 'fpill', 'aria-label': T('Fréquence de « {0} » : {1}', planTitle(p), scs.map((sc) => schedText(sc, true)).join(', ')), onclick: place }, schedText(scs[0], 'pill') + (scs.length > 1 ? ' +' + (scs.length - 1) : ''))
          : h('button', { type: 'button', class: 'pgo', 'aria-label': T('Placer « {0} »', planTitle(p)), onclick: place }, T('Placer')),
        h('button', { type: 'button', class: 'pmore', 'aria-label': T('Options de « {0} »', planTitle(p)), onclick: () => planMenu(p) }, icon('dots', 'fill')));
    }
    /* Glisser une séance (poignée) et la lâcher sur un autre dossier. */
    function planDrag(box, onDrop) {
      box.querySelectorAll('.phandle').forEach((hd) => {
        const card = hd.closest('.pcard');
        let ghost = null; let target = null; let ox = 0; let oy = 0;
        const place = (x, y) => { ghost.style.transform = 'translate(' + (x - ox) + 'px,' + (y - oy) + 'px)'; };
        dragTrack(hd, {
          start: (x, y) => {
            const r = card.getBoundingClientRect(); ox = x - r.left; oy = y - r.top;
            ghost = card.cloneNode(true); ghost.classList.add('pghost'); ghost.style.width = r.width + 'px';
            document.body.append(ghost); card.classList.add('lifted'); place(x, y);
          },
          move: (x, y) => {
            place(x, y);
            const el = document.elementFromPoint(x, y);
            const f = el && el.closest('[data-folder]');
            if (f !== target) { if (target) target.classList.remove('droptarget'); target = f; if (f) f.classList.add('droptarget'); }
          },
          end: () => {
            if (ghost) ghost.remove();
            card.classList.remove('lifted');
            if (target) { target.classList.remove('droptarget'); onDrop(card.dataset.id, target.dataset.folder || ''); }
            target = null;
          },
        });
      });
    }

    function renderDone() {
      const byDay = daysIndex();
      const all = Object.keys(S.sessions).filter((k) => byDay.has(k)).sort().reverse()
        .map((k) => ({ key: k, s: S.sessions[k], st: dayStats(byDay.get(k)) }));
      if (!all.length) {
        body.append(h('div', { class: 'card empty-card' },
          h('strong', { text: T('Aucune séance nommée') }),
          h('p', { text: T('Ouvre un jour d’entraînement dans le calendrier, puis touche « Nommer la séance ». Elle apparaîtra ici, classée par groupe musculaire.') }),
          h('button', { type: 'button', class: 'btn primary', text: T('Ouvrir le calendrier'), onclick: () => { S.progTab = 'cal'; tabGo('progress'); } })));
        return;
      }
      const works = (x, top) => topOf(x.s.main) === top || x.s.sec.some((id) => topOf(id) === top);
      const tops = TREE.filter((t) => all.some((x) => works(x, t.id)));
      if (filter !== 'all' && !tops.some((t) => t.id === filter)) filter = 'all';
      body.append(chipsFor(tops, filter, (id) => (id === 'all' ? all.length : all.filter((x) => works(x, id)).length), (v) => { filter = v; }));
      const list = filter === 'all' ? all : all.filter((x) => works(x, filter));
      if (filter === 'all') {
        body.append(h('section', { class: 'sec tight' }, h('h2', { text: T('Dernière fois par groupe') }),
          h('div', { class: 'card lastlist' }, tops.map((t) => {
            const last = all.find((x) => works(x, t.id));
            return h('button', { type: 'button', class: 'lastrow', onclick: () => { filter = t.id; render(); window.scrollTo(0, 0); } },
              h('span', { class: 'dot', style: { '--c': t.color } }), h('span', { class: 'g', text: t.label }),
              h('span', { class: 'w', text: ago(last.key) + ' · ' + fDayShort.format(keyDate(last.key)) }));
          }))));
      } else {
        body.append(h('p', { class: 'sum pad', text: plural(list.length, 'séance', 'séances') + ' · ' + T('dernière {0}', ago(list[0].key)) }));
      }
      body.append(h('section', { class: 'sec tight' }, filter === 'all' ? h('h2', { text: T('Toutes les séances') }) : null, h('div', { class: 'scards' }, list.map(card))));
    }
    function card(x) {
      const g = GROUPS.get(x.s.main);
      return h('button', { type: 'button', class: 'scard', style: { '--c': g.color }, onclick: () => go('session', x.key) },
        h('div', { class: 'top' }, h('span', { class: 'date', text: dayLabel(keyDate(x.key)) }), h('span', { class: 'ago', text: ago(x.key) })),
        h('div', { class: 'nm', text: sessionTitle(x.s) }),
        h('div', { class: 'tags' }, tag(x.s.main, true), x.s.sec.map((id) => tag(id))),
        h('div', { class: 'figs' },
          h('div', {}, h('b', { text: String(x.st.nEx) }), h('span', { text: x.st.nEx > 1 ? T('exercices') : T('exercice') })),
          h('div', {}, h('b', { text: String(x.st.nSets) }), h('span', { text: x.st.nSets > 1 ? T('séries') : T('série') })),
          h('div', {}, h('b', { text: fmtNum(Math.round(x.st.load)) }), h('span', { text: T('kg soulevés') }))));
    }
    function render() {
      body.textContent = '';
      if (tab === 'plans') renderPlans(); else renderDone();
    }
    render();
    return wrap;
  }

  /* ---------- une séance ----------
     On travaille sur un brouillon : rien n'est enregistré avant « Valider ». */
  function viewPlan(id, ui) {
    let d = S.planDraft && S.planDraft.p.id === id ? S.planDraft : null;
    if (!d) { const orig = S.plans.find((x) => x.id === id); if (orig) d = S.planDraft = { p: clonePlan(orig), isNew: false, base: planSig(orig) }; }
    const wrap = h('main', { class: 'page plan' });
    const valBtn = h('button', { type: 'button', class: 'btn acc wide fixed' }, T('Enregistrer la séance'));
    wrap.append(h('header', { class: 'bar' }, backBtn(), h('span', { class: 'grow' })),
      h('h1', { class: 'page-t', text: d && d.isNew ? T('Nouvelle séance') : T('Séance') }), d ? valBtn : null);
    if (d && progPlan(id)) wrap.append(h('p', { class: 'sess-cyc', text: T('Semaine {0} sur {1}', progWeek(todayKey()), S.prog.weeks) }), weekBlock(todayKey()) || '');
    if (!d) { wrap.append(h('p', { class: 'empty-note', text: T('Cette séance n’existe plus.') })); return wrap; }
    const p = d.p;
    const open = new Set(Array.isArray(ui.open) ? ui.open : []);
    S.getUI = () => ({ open: [...open] });
    const dirty = () => planSig(p) !== d.base;
    // 0.8.9 : après « Quand ? » (qui enregistre la séance), le bouton reste : fermer la feuille sans date ne le fait plus disparaître.
    let keepBtn = false;
    const changed = () => { valBtn.hidden = !(d.isNew || dirty() || keepBtn); };
    changed();

    async function validate() {
      const miss = planMissing(p);
      if (miss.length) { await missingDialog(miss, false); return false; }
      const isNew = d.isNew;
      commitPlan(d);
      toast(isNew ? T('Séance « {0} » créée', planTitle(p)) : T('Modifications enregistrées'));
      return true;
    }
    valBtn.addEventListener('click', async () => {
      if ((d.isNew || dirty()) && !(await validate())) return;
      S.guard = null; S.planDraft = null;
      if (prevView() === 'seances') backNow(); else replaceNow('seances', { tab: 'plans' }, 'back');
      // 0.8.8 : plus de « Placer » proposé après Valider : la section « Quand ? » est dans la page (DECISIONS 0.8.8).
    });
    S.guard = {
      dirty, save: async () => { commitPlan(d); toast(T('Séance enregistrée')); S.planDraft = null; return true; },
      missing: () => planMissing(p), discard: () => { S.planDraft = null; },
      title: d.isNew ? T('Enregistrer la séance ?') : T('Enregistrer les changements ?'),
      text: d.isNew ? T('Cette séance n’est pas encore créée.') : T('Tu as modifié cette séance sans valider.'),
      no: d.isNew ? T('Ne pas enregistrer') : T('Ne pas enregistrer les changements'),
    };

    const nameIn = h('input', { class: 'field left big', type: 'text', maxlength: '60', placeholder: T('Nom de la séance (ex. Push A)'), 'aria-label': T('Nom de la séance'), autocomplete: 'off', enterkeyhint: 'done' });
    nameIn.value = p.name;
    nameIn.addEventListener('input', () => { p.name = nameIn.value; changed(); });

    const folderSel = h('select', { class: 'field left', id: 'pl-folder' });
    function fillFolders() {
      folderSel.textContent = '';
      folderSel.append(h('option', { value: '', text: T('Sans dossier') }), ...allFolders().concat(p.folder && !allFolders().includes(p.folder) ? [p.folder] : []).map((f) => h('option', { value: f, text: f })), h('option', { value: '__new', text: T('+ Nouveau dossier…') }));
      folderSel.value = p.folder;
    }
    fillFolders();
    folderSel.addEventListener('change', async () => {
      if (folderSel.value === '__new') {
        const n = await newFolder();
        if (n) p.folder = n;
        fillFolders(); changed();
      } else { p.folder = folderSel.value; changed(); }
    });

    const mainSel = h('select', { class: 'field left', id: 'pl-main' }, h('option', { value: '', text: T('Aucun') }), GROUP_LIST.map((g) => h('option', { value: g.id, text: g.full })));
    mainSel.value = p.main;
    const secField = groupsField(() => p.sec, (v) => { p.sec = v; changed(); }, () => p.main, 'pl-sec');
    mainSel.addEventListener('change', () => { p.main = mainSel.value; p.sec = p.sec.filter((x) => x !== p.main); secField.repaint(); changed(); });

    // 0.9.0 : icône de la séance : « Auto » (d'après le muscle principal) ou une des 10 icônes.
    const icPick = h('div', { class: 'icpick', id: 'pl-ic', role: 'group', 'aria-label': T('Icône') });
    function paintIc() {
      icPick.textContent = '';
      const b = (id, lab, kid) => h('button', { type: 'button', class: 'icb', 'aria-label': lab, 'aria-pressed': String((p.ic || '') === id),
        onclick: () => { if (id) p.ic = id; else delete p.ic; paintIc(); changed(); } }, kid);
      icPick.append(b('', T('Icône automatique'), h('span', { class: 'icb-auto' }, sessIcon(planIcId(Object.assign({}, p, { ic: '' }))), h('small', { text: T('Auto') }))));
      for (const id of Object.keys(SESS_IC)) icPick.append(b(id, ({ etirements: T('Étirements'), mixte: T('Mixte') })[id] || (GROUPS.get(id) || {}).label || id, sessIcon(id)));
    }
    paintIc();
    mainSel.addEventListener('change', paintIc);
    const fld = (forId, label, ctl, opt) => h('div', { class: 'fld' }, h('label', { for: forId }, label, opt ? h('span', { class: 'opt', text: ' ' + T('Facultatif') }) : null), ctl);
    nameIn.id = 'pl-name';
    wrap.append(h('div', { class: 'stack pform' },
      fld('pl-name', T('Nom'), nameIn),
      fld('pl-main', T('Muscle principal'), mainSel),
      fld('pl-sec', T('Muscles secondaires'), secField, true),
      fld('pl-folder', T('Dossier'), folderSel, true),
      fld('pl-ic', T('Icône'), icPick, true)));
    // 0.10.0 (maquette v2, panneau 3) : minuteur de repos, puis un temps par exercice (1 min 30 par défaut).
    const tSw = h('button', { type: 'button', class: 'sw', role: 'switch', 'aria-label': T('Minuteur de repos') });
    const paintSw = () => { tSw.setAttribute('aria-checked', String(!!p.timer)); };
    // 0.11.0 : minuteur allumé → ligne « Repos de toute la séance » dessous (change tous les exercices d'un coup).
    const allRow = h('div', { class: 'swrow sub' });
    const paintAll = () => {
      allRow.hidden = !p.timer;
      const vals = [...new Set(p.items.map((it) => it.rest || REST_DEF))];
      const txt = vals.length === 1 ? fmtDur(vals[0]) : T('Différents');
      allRow.replaceChildren(h('span', { class: 't' }, h('b', { text: T('Repos de toute la séance') }), h('span', { text: T('Chaque exercice reste modifiable dans la liste') })),
        h('button', { type: 'button', class: 'restchip', 'aria-label': T('Repos de toute la séance : {0}. Changer', txt), onclick: () => pickRest(vals.length === 1 ? vals[0] : 0,
          (v) => { p.items.forEach((it) => { if (v === REST_DEF) delete it.rest; else it.rest = v; }); }) }, icon('clock'), h('span', { text: txt })));
    };
    tSw.addEventListener('click', () => { if (p.timer) delete p.timer; else p.timer = true; paintSw(); changed(); renderList(); });
    paintSw();
    wrap.append(h('div', { class: 'swrow' }, h('span', { class: 't' }, h('b', { text: T('Minuteur de repos') }), h('span', { text: T('Démarre après chaque série validée') })), tSw), allRow);

    const listBox = h('div');
    wrap.append(h('section', { class: 'sec' }, h('h2', { class: 'sec-h', text: T('Exercices') }), listBox,
      h('button', { type: 'button', class: 'btn ghost wide addex', onclick: () => goNow('library', { pick: 'plan', id: p.id }) }, icon('plus'), T('Ajouter des exercices'))));

    function setRows(it) {
      const box = h('div', { class: 'psets' });
      const hold = isHold(it.ex);
      const blank = () => (hold ? { w: '', r: '', dur: '' } : { w: '', r: '' });
      if (!it.sets.length) {
        box.append(h('p', { class: 'empty-note', text: T('Pas de séries prévues : tu les choisiras le jour même.') }),
          h('button', { type: 'button', class: 'textbtn', onclick: () => { it.sets.push(blank()); changed(); renderList(); } }, T('Prévoir des séries')));
        return box;
      }
      it.sets.forEach((st, j) => {
        if (hold) {   // exercice à la durée : une durée prévue en secondes (vide = libre)
          const dIn = h('input', { class: 'field', type: 'text', inputmode: 'numeric', placeholder: T('secondes'), 'aria-label': T('Durée prévue en secondes, série ') + (j + 1), autocomplete: 'off' });
          dIn.value = fin(st.dur) ? String(st.dur) : '';
          dIn.addEventListener('input', () => { st.dur = durOrBlank(dIn.value); changed(); });
          box.append(h('div', { class: 'srow hold' }, h('span', { class: 'n', text: String(j + 1) }), dIn, h('span', { class: 'times', text: 's' }),
            h('span', { class: 'racts' },
              h('button', { type: 'button', class: 'iconbtn plain mini', 'aria-label': T('Dupliquer la série ') + (j + 1), onclick: () => { it.sets.splice(j + 1, 0, { w: '', r: '', dur: durOrBlank(st.dur) }); changed(); renderList(); } }, icon('copy')),
              h('button', { type: 'button', class: 'iconbtn plain mini', 'aria-label': T('Retirer la série ') + (j + 1), onclick: () => { it.sets.splice(j, 1); changed(); renderList(); } }, icon('close')))));
          return;
        }
        // Série prévue : charge en kg, ou au poids du corps (PDC) avec un lest + / − facultatif.
        const ui = { w: st.bw ? (fin(st.w) && st.w ? fmtIn(Math.abs(st.w)) : (typeof st.w === 'string' ? st.w.replace(/^[-−]/, '') : '')) : fin(st.w) ? fmtIn(st.w) : st.w || '',
          bw: !!st.bw, neg: !!st.bw && ((fin(st.w) && st.w < 0) || !!st.neg) };
        let chk = null;
        const sync = () => {
          if (chk) chk.paint();
          if (ui.bw) { st.bw = 1; const a = String(ui.w).trim() ? calcEval(ui.w) : ''; st.w = a === '' || !Number.isFinite(a) ? '' : (ui.neg ? -1 : 1) * a; st.neg = ui.neg; } else { delete st.bw; delete st.neg; st.w = numOrBlank(ui.w); }
          changed();
        };
        const wBox = weightField(ui, T('Poids prévu, série ') + (j + 1), sync);
        const rIn = h('input', { class: 'field', type: 'text', inputmode: 'numeric', placeholder: T('rép.'), 'aria-label': T('Répétitions prévues, série ') + (j + 1), autocomplete: 'off' });
        rIn.value = fin(st.r) ? String(st.r) : st.r || '';
        rIn.addEventListener('input', () => { const n = parseNum(rIn.value); st.r = Number.isFinite(n) && n > 0 ? Math.round(n) : ''; changed(); });
        chk = bwCheck(Object.assign(ui, { base: 0 }), () => { wBox.paint(); sync(); }, true);
        box.append(h('div', { class: 'srow' }, h('span', { class: 'n', text: String(j + 1) }), wBox, h('span', { class: 'times', text: T('×') }), rIn,
          h('span', { class: 'racts' },
            h('button', { type: 'button', class: 'iconbtn plain mini', 'aria-label': T('Dupliquer la série ') + (j + 1), onclick: () => { it.sets.splice(j + 1, 0, Object.assign({}, st)); changed(); renderList(); } }, icon('copy')),
            h('button', { type: 'button', class: 'iconbtn plain mini', 'aria-label': T('Retirer la série ') + (j + 1), onclick: () => { it.sets.splice(j, 1); changed(); renderList(); } }, icon('close'))),
          h('div', { class: 'dt-line' }, chk)));
      });
      box.append(h('button', { type: 'button', class: 'textbtn', onclick: () => { const l = it.sets[it.sets.length - 1]; it.sets.push(hold ? { w: '', r: '', dur: l ? durOrBlank(l.dur) : '' } : l ? Object.assign({}, l) : { w: '', r: '' }); changed(); renderList(); } }, T('+ Ajouter une série')));
      return box;
    }
    // 0.8.7 (ticket 16) : liaisons de la séance ; jamais de tableau vide écrit.
    const setLinks = (l) => { const v = pruneLinks(l, p.items.map((it) => it.ex)); if (v.length) p.links = v; else delete p.links; changed(); renderList(); };
    function renderList() {
      paintAll();
      listBox.textContent = '';
      if (!p.items.length) { listBox.append(h('p', { class: 'empty-note pad', text: T('Aucun exercice pour l’instant.') })); return; }
      const ids = p.items.map((x) => x.ex);
      // 0.8.8 : exercices liés côte à côte ; glisser à gauche ou à droite d'un autre pour lier (linkGrid).
      // Les séries prévues d'un exercice ouvert s'affichent en pleine largeur sous sa ligne.
      const pcardEl = (id) => {
        const it = p.items.find((x) => x.ex === id);
        const ex = getEx(id);
        const n = it.sets.length;
        const isOpen = open.has(id);
        // 0.10.0 : séance d'un programme : pastille des séries de la semaine pour le muscle de l'exercice (cible selon le niveau).
        const tg = progPlan(p.id) && !cardioKind(ex) && WEEK_TARGET[S.prog.level];
        const nw = tg ? weekSets(ex.leaf) : 0;
        const wk = tg ? (nw >= tg[0] ? 'g' : nw >= tg[0] / 2 ? 'o' : 'r') : '';
        const el = h('article', { class: 'xcard' + (isOpen ? ' open' : '') },
          h('span', { class: 'handle', role: 'button', 'aria-label': T('Déplacer ') + dn(ex), title: T('Maintenir et glisser pour déplacer ou lier') }, icon('grip')),
          h('button', { type: 'button', class: 'xopen', 'aria-expanded': String(isOpen), onclick: () => { if (open.has(id)) open.delete(id); else open.add(id); renderList(); } },
            h('span', { class: 'xvis' }, thumb(ex)),
            h('span', { class: 'row-t' }, h('b', { text: dn(ex) }), h('span', { class: 'xsub' }, h('span', { text: n ? plannedSame(it.sets) || plural(n, 'série prévue', 'séries prévues') : T('Séries libres') }), wk ? pill(wk, T('Séries de la semaine : {0}', PILL_T[wk])) : null))),
          h('button', { type: 'button', class: 'iconbtn pq-sw', 'aria-label': T('Remplacer « {0} »', dn(ex)), onclick: () => replaceSheet(id, p.items.map((x) => x.ex), (to) => {
            it.ex = to; if (p.links) p.links = p.links.map((l) => l.map((x) => (x === id ? to : x)));
            if (open.has(id)) { open.delete(id); open.add(to); }
            changed(); renderList();
          }) }, icon('swap')),
          p.timer ? h('button', { type: 'button', class: 'restchip', 'aria-label': T('Temps de repos de {0} : {1}. Changer', dn(ex), fmtDur(it.rest || REST_DEF)), onclick: () => pickRest(it.rest || REST_DEF, (v) => { if (v === REST_DEF) delete it.rest; else it.rest = v; }) }, icon('clock'), h('span', { text: fmtDur(it.rest || REST_DEF) })) : null);
        if (wk) el.append(pillExtra(el, () => [h('span', {}, h('b', { class: 'c-g', text: T('Vert') }), T(' : dans la cible. '), h('b', { class: 'c-o', text: T('Orange') }), T(' : un peu bas. '), h('b', { class: 'c-r', text: T('Rouge') }), T(' : trop peu.')),
          h('span', { text: T('Cible de séries par muscle et par semaine selon ton niveau : débutant 6 à 10, intermédiaire 10 à 15, avancé 12 à 20.') }),
          h('span', { text: T('Cette semaine : {0} pour ce muscle.', plural(nw, 'série', 'séries')) })]));
        return swipeable(el, () => {
          const i = p.items.indexOf(it); const oldLinks = p.links;
          p.items.splice(i, 1); setLinks(p.links);   // liaison réduite ; moins de 2 : supprimée
          toast(T('Exercice retiré'), { ms: 6000, action: () => { p.items.splice(i, 0, it); setLinks(oldLinks); } });
        }, T('Retirer ') + dn(ex));
      };
      listBox.append(linkGrid(ids, p.links, {
        card: pcardEl,
        below: (id) => (open.has(id) ? h('div', { class: 'xbelow' }, h('p', { class: 'xbelow-t', text: dn(getEx(id)) }), setRows(p.items.find((x) => x.ex === id))) : null),
        between: (a, b) => linkBar(p.links, ids, a, b, setLinks),
        unlink: (l) => setLinks((p.links || []).filter((x) => x !== l)),
        onChange: (o, l) => { p.items = o.map((x) => p.items.find((it) => it.ex === x)).filter(Boolean); setLinks(l); },
      }), h('p', { class: 'hint', text: T('Touche un exercice pour prévoir ses séries. Poignée ═ : glisser pour déplacer ; garder un instant sur un autre exercice pour les lier (3 au plus). Glisser une carte vers la gauche : retirer.') }),
      p.timer ? h('p', { class: 'hint', text: T('Le repos par défaut est 1 min 30. Touche le temps pour le changer.') }) : '');
    }
    renderList();
    /* Temps de repos : valeurs toutes faites, ou « Personnalisé » en secondes (10 à 600, comme cleanPlans). */
    const RESTS = [30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
    function pickRest(cur, apply) {
      bottomSheet((bx, close) => {
        const done = (v) => close(() => { apply(v); changed(); renderList(); });
        const custom = !!cur && !RESTS.includes(cur);
        const sec = h('input', { class: 'field', type: 'number', inputmode: 'numeric', min: '10', max: '600', step: '5', 'aria-label': T('Repos en secondes'), value: custom ? String(cur) : '' });
        const msg = h('p', { class: 'hint err', role: 'alert' });
        const own = h('div', { class: 'rest-own' }, sec, h('span', { class: 'unit', text: 's' }),
          h('button', { type: 'button', class: 'btn primary', text: T('Valider'), onclick: () => {
            const v = Math.round(Number(String(sec.value).replace(',', '.')));
            if (!(v >= 10 && v <= 600)) { msg.textContent = T('Entre 10 et 600 secondes.'); return; }
            done(v);
          } }));
        own.hidden = !custom;
        const ownChip = h('button', { type: 'button', class: 'chip', 'aria-pressed': String(custom), text: T('Personnalisé'), onclick: () => { own.hidden = false; ownChip.setAttribute('aria-pressed', 'true'); sec.focus(); } });
        bx.append(h('h2', { class: 'bs-title', text: T('Temps de repos') }), h('div', { class: 'chips wrap' },
          RESTS.map((v) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(cur === v), text: fmtDur(v), onclick: () => done(v) })), ownChip),
        own, msg,
        h('button', { type: 'button', class: 'btn ghost wide bs-cancel', text: T('Fermer'), onclick: () => close() }));
      });
    }

    /* « Quand ? » (maquette v2) : une ligne qui dit la fréquence ou le jour, et ouvre la feuille « Quand ? ».
       Choisir un jour ou une fréquence enregistre d'abord la séance (la fréquence s'attache à une séance enregistrée). */
    const whenTxt = h('b');
    function renderSched() {
      const list = S.schedules.filter((sc) => sc.plan === p.id);
      whenTxt.textContent = list.length ? cap(list.map((sc) => schedText(sc, true)).join(' · ')) : T('Pas de date');
    }
    // 0.8.9 : même cadre que Nom, Muscle principal, Dossier (même écart).
    wrap.append(h('div', { class: 'stack pform pwhen' }, h('button', { type: 'button', class: 'fld fld-btn', onclick: async () => {
        if ((d.isNew || dirty()) && !(await validate())) return;
        keepBtn = true; changed();
        const saved = S.plans.find((x) => x.id === p.id);
        if (saved) placeSheet(saved, (k) => { if (k) { S.guard = null; S.planDraft = null; go('session', k); } else renderSched(); });
      } }, h('span', { class: 'fld-l' }, T('Quand ?'), h('span', { class: 'opt', text: ' ' + T('Facultatif') })), h('span', { class: 'fld-v' }, icon('cal'), whenTxt, icon('right')))));
    renderSched();
    if (!d.isNew) {
      wrap.append(h('section', { class: 'sec plan-acts' },
        h('button', { type: 'button', class: 'textbtn danger center', text: T('Supprimer cette séance'), onclick: async () => {
          const ok = await confirmDialog({ title: T('Supprimer « {0} » ?', planTitle(p)), text: T('Ses exercices prévus pas encore faits et sa programmation sont retirés du calendrier. Tes séries déjà faites restent.'), yes: T('Supprimer'), no: T('Annuler') });
          if (!ok) return;
          await removePlan(p);
          S.guard = null; S.planDraft = null; backNow(); toast(T('Séance supprimée'));
        } })));
    }
    return wrap;
  }

  /* ---------- synchronisation avec ton NAS (PocketBase) ----------
     Seule l'adresse que tu as saisie dans Réglages est contactée : rien n'est écrit dans le code de
     l'app ni envoyé ailleurs. Le jeton de connexion reste sur ce téléphone (jamais exporté) et le mot
     de passe n'est pas enregistré. Un seul enregistrement par compte, qui contient toutes tes données. */
  function loadNas() {
    try {
      const o = JSON.parse(localStorage.getItem(SYNC_KEY) || 'null');
      if (!o || typeof o !== 'object') return {};
      // Contrat 5 (Q4) : un back corrompu (null, chaîne, nombre, tableau) ferait planter nasPush ; il est écarté.
      if ('back' in o && (!o.back || typeof o.back !== 'object' || Array.isArray(o.back))) delete o.back;
      return o;
    } catch (e) { return {}; }
  }
  let NAS = loadNas();   // { token, uid, at (date du jeton), base (données communes au téléphone et au NAS), auto, last, err }
  function saveNas() { try { localStorage.setItem(SYNC_KEY, JSON.stringify(NAS)); } catch (e) { /* ignoré */ } }
  const nasUrl = () => String(S.settings.nas.url || '').replace(/\/+$/, '');
  const nasOn = () => !!(nasUrl() && NAS.token && NAS.uid);
  async function nasFetch(path, opts) {
    const o = Object.assign({}, opts || {});
    o.headers = Object.assign({ 'Content-Type': 'application/json' }, NAS.token ? { Authorization: NAS.token } : {});
    const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 20000); o.signal = ctrl.signal;
    let r;
    try { r = await fetch(nasUrl() + path, o); } catch (e) { throw Object.assign(new Error('net'), { code: 'net' }); } finally { clearTimeout(tm); }
    let body = null;
    try { body = await r.json(); } catch (e) { body = null; }
    if (!r.ok) throw Object.assign(new Error('http'), { code: r.status, body });
    return body;
  }
  function nasMsg(e) {
    if (e.code === 'url') return T('Adresse invalide : elle doit commencer par https://');
    if (e.code === 'net') return T('Serveur injoignable : vérifie l’adresse et ta connexion.');
    if (e.code === 400 && e.body && /auth/i.test(JSON.stringify(e.body))) return T('E-mail ou mot de passe incorrect.');
    if (e.code === 401 || e.code === 403) return T('Connexion refusée ou expirée : reconnecte-toi.');
    if (e.code === 404) return T('Collection « worklog » introuvable sur le serveur : suis le guide d’installation.');
    if (e.code === 400) return T('Le serveur a refusé les données : vérifie les réglages de la collection « worklog » (voir le guide).');
    return T('Erreur du serveur ({0}).', e.code);
  }
  async function nasLogin(url, email, pw) {
    url = url.trim().replace(/\/+$/, '');
    if (!/^https:\/\/[^\s/]+/i.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(url)) throw Object.assign(new Error('url'), { code: 'url' });
    S.settings.nas = { url, email: email.trim() };
    delete NAS.token;   // la demande de connexion part sans l'ancien jeton ; uid, base et back restent si elle échoue
    const r = await nasFetch('/api/collections/users/auth-with-password', { method: 'POST', body: JSON.stringify({ identity: email.trim(), password: pw }) });
    const token = r && r.token; const uid = r && r.record && r.record.id;
    if (!token || !uid) throw Object.assign(new Error('http'), { code: 401 });
    // Contrat 4 : même compte, on garde l'état commun (base, back) ; un autre compte repart de zéro.
    if (uid !== NAS.uid) NAS = { auto: NAS.auto !== false };
    Object.assign(NAS, { token, uid, at: Date.now() });
    saveNas();
    await saveUser({ quiet: true });
  }
  function nasLogout() { delete NAS.token; NAS.err = ''; saveNas(); }   // contrat 4 : uid, base et back gardés pour une reconnexion au même compte
  /* Le jeton est renouvelé quand l'app s'ouvre (il reste valable tant que tu ouvres l'app régulièrement). */
  async function nasRefresh() {
    if (Date.now() - (NAS.at || 0) < 86400000) return;
    const r = await nasFetch('/api/collections/users/auth-refresh', { method: 'POST' });
    if (r && r.token) { NAS.token = r.token; NAS.at = Date.now(); saveNas(); }
  }
  async function nasGet() {
    const r = await nasFetch('/api/collections/worklog/records?perPage=1&filter=' + encodeURIComponent('user="' + NAS.uid + '"'));
    return r && Array.isArray(r.items) && r.items[0] ? r.items[0] : null;
  }
  async function nasPush(rec) {
    const at = S.savedAt;   // date des données envoyées : une série validée pendant l'envoi partira la fois suivante
    const data = Object.assign({ app: 'WorkLog', version: DATA_V, kind: 'all', savedAt: at }, userData());
    const body = JSON.stringify({ user: NAS.uid, savedAt: at, data });
    const sent = Object.keys(NAS.back || {});   // retours compris dans cet envoi
    if (rec) await nasFetch('/api/collections/worklog/records/' + rec.id, { method: 'PATCH', body });
    else await nasFetch('/api/collections/worklog/records', { method: 'POST', body });
    NAS.base = at;
    if (NAS.fusion) { delete NAS.fusion; lsSet(REPRISE_KEY, ''); }
    if (NAS.back) sent.forEach((k) => { delete NAS.back[k]; });
  }
  function applyRemote(d) {
    S.entries = (Array.isArray(d.entries) ? d.entries : []).filter(validEntry).map(normEntry);
    S.favs = new Set((Array.isArray(d.favs) ? d.favs : Array.isArray(d.favorites) ? d.favorites : []).filter((x) => typeof x === 'string'));
    S.sessions = cleanSessions(d.sessions); S.days = cleanDays(d.days); S.notes = cleanNotes(d.notes); S.avis = cleanAvis(d.avis); S.prog = cleanProg(d.prog);
    S.plans = cleanPlans(d.plans); S.folders = cleanFolders(d.folders); S.schedules = cleanSchedules(d.schedules);
    S.settings.bw = cleanSettings(d.settings).bw;   // l'adresse du NAS reste celle de ce téléphone
    S.gone = cleanGone(d.gone); savedIds = new Set(S.entries.map((e) => e.id)); delete NAS.back;
  }
  const remoteAt = (rec) => (rec && fin(rec.savedAt) && rec.savedAt ? rec.savedAt : rec && rec.data && fin(rec.data.savedAt) ? rec.data.savedAt : 0);
  let nasBusy = null; let nasTimer = null; let nasQuiet = false;
  /* ---------- 0.10.0 : sauvegarde sur Google Drive (script Apps Script de l'utilisateur) ----------
     Choix unique : NAS ou Google Drive. L'adresse du script et le mot de passe restent sur ce téléphone (worklog.drive.v1),
     jamais dans la sauvegarde, l'export ni la synchro. Envoi automatique s'il y a du réseau ; un échec met une pastille sur Réglages. */
  const DRIVE_KEY = 'worklog.drive.v1';
  function loadDrv() { try { const o = JSON.parse(localStorage.getItem(DRIVE_KEY) || 'null'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
  let DRV = loadDrv();   // { mode: 'nas' | 'drive', url, pw, last, err }
  function saveDrv() { try { localStorage.setItem(DRIVE_KEY, JSON.stringify(DRV)); } catch (e) { /* ignoré */ } }
  const DRIVE_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;
  const driveMode = () => DRV.mode === 'drive';
  const driveOn = () => driveMode() && DRIVE_RE.test(DRV.url || '') && !!DRV.pw;
  const driveBad = () => driveOn() && !!DRV.err;
  const paintGear = () => document.querySelectorAll('.gearbtn').forEach((b) => b.classList.toggle('bad', driveBad()));
  async function drivePush() {
    if (!driveOn()) return false;
    const ctrl = new AbortController(); const tm = setTimeout(() => ctrl.abort(), 30000);
    try {
      const data = Object.assign({ app: 'WorkLog', version: DATA_V, kind: 'all', savedAt: S.savedAt }, userData());
      const r = await fetch(DRV.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ pw: DRV.pw, data }), signal: ctrl.signal, redirect: 'follow' });
      let b = null; try { b = await r.json(); } catch (e) { /* réponse illisible */ }
      if (!r.ok || !b || b.ok !== true) throw Object.assign(new Error('drive'), { code: b && b.err === 'pw' ? 'pw' : 'srv' });
      DRV.last = Date.now(); delete DRV.err; delete DRV.pause; saveDrv(); paintGear();
      return true;
    } catch (e) {
      DRV.err = e.code === 'pw' ? 'pw' : e.code === 'srv' ? 'srv' : 'net'; saveDrv(); paintGear();
      return false;
    } finally { clearTimeout(tm); }
  }
  const driveMsg = (c) => (c === 'abime' ? T('Envoi automatique en pause : des données étaient illisibles sur ce téléphone. Importe ta dernière sauvegarde, puis relance.') : c === 'pw' ? T('Mot de passe refusé par le script.') : c === 'srv' ? T('Le script a répondu une erreur : vérifie l’adresse et le déploiement (accès : tout le monde).') : T('Échec de l’envoi : pas de réseau. Tes données restent sur le téléphone.'));
  let drvTimer = null;
  function driveSoon() { if (!driveOn() || DRV.pause) return; clearTimeout(drvTimer); drvTimer = setTimeout(() => { drivePush(); }, 4000); }
  window.addEventListener('online', () => { if (driveBad() && !noAuto()) driveSoon(); });
  const DRIVE_SCRIPT = [
    "const MOT_DE_PASSE = 'à changer';",
    "const FICHIER = 'worklog-sauvegarde.json';",
    'function doPost(e) {',
    '  const o = JSON.parse(e.postData.contents);',
    "  if (o.pw !== MOT_DE_PASSE) return reponse({ ok: false, err: 'pw' });",
    '  const texte = JSON.stringify(o.data);',
    '  const f = DriveApp.getFilesByName(FICHIER);',
    "  if (f.hasNext()) f.next().setContent(texte); else DriveApp.createFile(FICHIER, texte, 'application/json');",
    '  return reponse({ ok: true });',
    '}',
    'function reponse(o) {',
    '  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);',
    '}'].join('\n');
  function driveGuide() {
    bottomSheet((box, close) => {
      box.append(h('h2', { class: 'bs-title', text: T('Sauvegarder sur ton Google Drive') }),
        h('p', { class: 'pq-note', text: T('5 étapes, une seule fois. Tes données vont dans ton compte, pas chez un tiers.') }),
        h('ol', { class: 'steps' }, [T('Ouvre script.google.com et crée un nouveau projet.'), T('Copie le script ci-dessous et colle-le à la place du texte existant.'),
          T('Dans la première ligne, remplace « à changer » par ton mot de passe.'), T('Déployer, Nouveau déploiement, Application Web. Exécuter en tant que : moi. Accès : tout le monde.'),
          T('Copie l’adresse obtenue (elle finit par /exec) et colle-la dans WorkLog, avec ton mot de passe.')].map((t) => h('li', { text: t }))),
        h('pre', { class: 'code', text: DRIVE_SCRIPT }),
        h('button', { type: 'button', class: 'btn acc wide', onclick: async () => { toast(await copyText(DRIVE_SCRIPT) ? T('Script copié') : T('Copie impossible : sélectionne le texte à la main.')); } }, icon('copy'), T('Copier le script')),
        h('button', { type: 'button', class: 'btn ghost wide', text: T('Fermer'), onclick: () => close() }));
    });
  }
  function nasSoon() {
    if (noAuto()) return;
    if (driveMode()) { driveSoon(); return; }   // 0.10.0 : choix unique
    if (!nasOn() || NAS.auto === false || nasQuiet) return;
    clearTimeout(nasTimer);
    nasTimer = setTimeout(() => { nasSync(); }, 4000);
  }
  function rerender() { if (!guarded()) { snapshot(); render(S.stack[S.stack.length - 1]); } }
  /* 0.21.0 : après une sauvegarde abîmée, le téléphone peut avoir chargé de vieilles valeurs. NAS.fusion.vieux garde leur empreinte ;
     à la synchro, celles que personne n'a touchées depuis prennent la valeur du NAS, les autres gagnent (mergeData). */
  function tablesDe(o) {
    const parId = (l) => Object.fromEntries(l.map((x) => [x.id, x])); const st = cleanSettings(o.settings);
    return { entries: parId((Array.isArray(o.entries) ? o.entries : []).filter(validEntry).map(normEntry)), sessions: cleanSessions(o.sessions), days: cleanDays(o.days),
      notes: cleanNotes(o.notes), avis: cleanAvis(o.avis), plans: parId(cleanPlans(o.plans)), schedules: parId(cleanSchedules(o.schedules)),
      prog: { v: cleanProg(o.prog) }, bw: { v: st.bw }, steps: st.steps };
  }
  function empreinte(v) {
    const t = JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((c) => [c, x[c]])) : x)) || '';
    let n = 2166136261; for (let i = 0; i < t.length; i++) n = Math.imul(n ^ t.charCodeAt(i), 16777619);
    return (n >>> 0).toString(36) + '.' + t.length;
  }
  function noteVieux(r) {
    const f = NAS.fusion; f.vieux = f.vieux || {};
    for (const [k, t] of Object.entries(tablesDe(userData()))) {
      const tout = r.tout || r.champs.has(k === 'bw' || k === 'steps' ? 'settings' : k);
      for (const id of Object.keys(t)) if (tout || (k === 'entries' && r.ids.has(id))) (f.vieux[k] = f.vieux[k] || {})[id] = empreinte(t[id]);
    }
  }
  function nasConflits(d, f) {
    const ici = tablesDe(userData()); const la = tablesDe(d);
    for (const [k, vieux] of Object.entries(f.vieux || {})) {
      const pris = {};
      for (const id of Object.keys(vieux)) if (la[k][id] && ici[k][id] && empreinte(ici[k][id]) === vieux[id]) pris[id] = la[k][id];
      if (Array.isArray(S[k])) S[k] = S[k].map((x) => pris[x.id] || x);
      else if (k === 'prog') S.prog = pris.v || S.prog;
      else if (k === 'bw') S.settings.bw = pris.v || S.settings.bw;
      else Object.assign(k === 'steps' ? S.settings.steps : S[k], pris);
    }
    // « Tout supprimer » pendant que des séries étaient illisibles : celles du NAS d'avant l'effacement sont supprimées aussi.
    if (f.vide) for (const e of Object.values(la.entries)) if (((d.savedAt || 0) <= f.vide || e.created <= f.vide) && !ici.entries[e.id]) S.gone.ids[e.id] = f.vide;
  }
  /* Synchronise : envoie les changements faits sur ce téléphone et récupère ceux faits ailleurs.
     Si les deux ont changé depuis la dernière fois, les données sont fusionnées (rien n'est perdu). */
  async function nasSync(opts) {
    if (!nasOn() || driveMode()) return false;
    if (nasBusy) return nasBusy;
    nasBusy = (async () => {
      let pulled = false;
      try {
        await nasRefresh();
        const rec = await nasGet();
        const base = NAS.base || 0;
        const rAt = remoteAt(rec);
        const localChanged = S.savedAt > base || !!NAS.fusion;   // 0.21.0 : fusion = séries illisibles au chargement, jamais de remplacement
        if (!rec) await nasPush(null);
        else if (rAt > base || NAS.fusion) {
          nasQuiet = true;
          try {
            if (localChanged) {   // modifié ici et ailleurs : on fusionne puis on renvoie le tout
              if (NAS.fusion) nasConflits(rec.data || {}, NAS.fusion);
              mergeData(rec.data || {}, null, true);
              await saveUser({ quiet: true });
              await nasPush(rec);
            } else {   // modifié seulement ailleurs : on reprend les données du NAS
              applyRemote(rec.data || {});
              await saveUser({ quiet: true, at: rAt });
              NAS.base = rAt;
            }
          } finally { nasQuiet = false; }
          pulled = true;
        } else if (localChanged) await nasPush(rec);
        NAS.last = Date.now(); NAS.err = '';
        saveNas();
        if (pulled) { rerender(); toast(T('Données mises à jour depuis ton NAS')); } else if (opts && opts.loud) toast(T('Synchronisation terminée'));
        return true;
      } catch (e) {
        NAS.err = nasMsg(e); saveNas();
        if (opts && opts.loud) toast(NAS.err, { ms: 5000 });
        return false;
      } finally { nasBusy = null; if (opts && opts.after) opts.after(); }
    })();
    return nasBusy;
  }
  /* Remplace les données de ce téléphone par celles du NAS. */
  async function nasPullAll() {
    try {
      const rec = await nasGet();
      if (!rec) { toast(T('Aucune donnée sur ton NAS pour l’instant.')); return false; }
      nasQuiet = true;
      try { applyRemote(rec.data || {}); await saveUser({ quiet: true, at: remoteAt(rec) }); } finally { nasQuiet = false; }
      NAS.base = remoteAt(rec); NAS.last = Date.now(); NAS.err = ''; delete NAS.fusion; lsSet(REPRISE_KEY, ''); saveNas();
      toast(T('Données récupérées depuis ton NAS'));
      return true;
    } catch (e) { NAS.err = nasMsg(e); saveNas(); toast(NAS.err, { ms: 5000 }); return false; }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && nasOn() && NAS.auto !== false && !noAuto() && Date.now() - (NAS.last || 0) > 60000) nasSync();
  });

  /* ---------- diagnostic (Réglages › Diagnostic, désactivé par défaut) ----------
     Un petit compteur en direct en bas de l'écran, et un relevé enregistré toutes les 2 secondes.
     Si l'app se fige ou s'arrête sans être fermée normalement, le dernier relevé s'affiche à la
     réouverture, prêt à être copié et envoyé. */
  const DIAG_KEY = 'worklog.diag';     // compteur à l'écran
  const CRASH_KEY = 'worklog.crash';   // rapports de plantage
  const NOAUTO_KEY = 'worklog.noauto'; // 0.11.0 : coupe l'envoi automatique (NAS et Drive) ; les boutons manuels marchent toujours
  const noAuto = () => lsGet(NOAUTO_KEY) === '1';
  const DIAG_LOG = 'worklog.diag.log';
  let diagBox = null; let diagTimer = null; let diagLast = 0; let diagGap = 0;
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignoré */ } };
  const diagOn = () => lsGet(DIAG_KEY) === '1';
  // Rapports de plantage : réglage à part ; s'il n'a jamais été choisi, il suit le compteur (comme en 0.7.1 et 0.7.2).
  const crashOn = () => { const v = lsGet(CRASH_KEY); return v == null ? diagOn() : v === '1'; };
  function diagRead() { try { const a = JSON.parse(localStorage.getItem(DIAG_LOG) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function diagWrite(a) { try { localStorage.setItem(DIAG_LOG, JSON.stringify(a.slice(-40))); } catch (e) { /* ignoré */ } }
  function diagSnap() {
    const imgs = [...document.images];
    const top = S.stack[S.stack.length - 1];
    return { t: Date.now(), v: top ? top.view : '', rows: document.querySelectorAll('.exrow').length, open: document.querySelectorAll('details.group[open]').length,
      img: imgs.filter((i) => i.getAttribute('src')).length, gif: imgs.filter((i) => /\.gif/.test(i.getAttribute('src') || '')).length,
      cv: document.querySelectorAll('canvas').length, an: ANIM.size, px: [...document.querySelectorAll('canvas')].reduce((n, c) => n + c.width * c.height, 0),
      el: document.getElementsByTagName('*').length, y: Math.round(window.scrollY), gap: diagGap };
  }
  function diagTick() {
    const now = Date.now();
    // Retard du relevé : si l'app a été bloquée, ce relevé arrive en retard.
    const late = diagLast ? now - diagLast - 2000 : 0;
    diagLast = now;
    if (late > diagGap) diagGap = late;
    const sn = diagSnap();
    if (diagBox && !diagOn()) { diagBox.remove(); diagBox = null; }
    if (!diagBox && diagOn()) { diagBox = h('div', { class: 'diagbox', 'aria-hidden': 'true' }); document.body.append(diagBox); }
    if (diagBox) diagBox.textContent = T('{0} lignes · {1} animées · {2} cat. ouvertes · {3} éléments', sn.rows, sn.an, sn.open, sn.el) + (late > 400 ? ' · ' + T('bloqué {0} s', (late / 1000).toFixed(1)) : '');
    if (crashOn()) { const log = diagRead(); log.push(sn); diagWrite(log); }
  }
  /* Lance ou arrête le relevé selon les deux réglages (compteur, rapports de plantage). */
  function diagApply() {
    if (diagOn() || crashOn()) {
      if (!diagTimer) { diagLast = 0; diagGap = 0; diagTimer = setInterval(diagTick, 2000); }
      diagTick();
    } else {
      clearInterval(diagTimer); diagTimer = null;
      if (diagBox) { diagBox.remove(); diagBox = null; }
    }
    if (!crashOn()) diagWrite([]);
  }
  // Fermeture normale (changement d'app, fermeture) : le relevé est marqué « propre ».
  const diagClean = () => { if (!diagTimer || !crashOn()) return; const log = diagRead(); log.push({ t: Date.now(), clean: true }); diagWrite(log); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') diagClean(); else if (diagTimer) { diagLast = 0; diagTick(); } });
  window.addEventListener('pagehide', diagClean);
  function diagReport(log) {
    const fmt = (x) => fTime.format(x.t) + ' · ' + x.v + ' · ' + T('{0} lignes · {1} animées · {2} cat. ouvertes · {3} éléments', x.rows, x.an, x.open, x.el) + ' · img ' + x.img + ' · canvas ' + x.cv + ' (' + Math.round((x.px || 0) * 4 / 1048576) + ' Mo) · y ' + x.y + (x.gap > 400 ? ' · ' + T('bloqué {0} s', (x.gap / 1000).toFixed(1)) : '');
    const last = log.filter((x) => !x.clean).slice(-8);
    return [T('WorkLog {0} · rapport de diagnostic', APP_VERSION), navigator.userAgent, ...last.map(fmt)].join('\n');
  }
  /* À l'ouverture : si la dernière session s'est arrêtée sans fermeture normale, on montre son relevé. */
  /* 0.11.0 : app ouverte depuis l'écran d'accueil (plein écran) : iOS annonce parfois une fenêtre plus courte que l'écran
     (au lancement, après un rechargement) et dessine la barre du bas trop haut. On la redescend de l'écart mesuré,
     seulement en plein écran, en portrait et sans clavier ouvert ; l'écart revient à 0 dès qu'iOS corrige. */
  const standalone = () => navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
  function barGap() {
    if (!standalone() || window.innerWidth > window.innerHeight) return 0;
    const ae = document.activeElement; if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return 0;
    const g = Math.round(screen.height - window.innerHeight);
    // 0.11.2 : fenêtre courte mais qui commence déjà sous la barre d'état (marge du haut presque nulle) : la barre est à sa place.
    if (safeTop() < g / 2) return 0;
    return g > 0 && g < 120 ? g : 0;
  }
  const safeTop = () => { const a = document.getElementById('app'); return a ? Math.round(parseFloat(getComputedStyle(a).paddingTop) - 14) : 0; };
  function barFix() { document.documentElement.style.setProperty('--tb-fix', barGap() + 'px'); }
  window.addEventListener('resize', barFix);
  window.addEventListener('pageshow', barFix);
  const barMeasure = () => 'Écran ' + screen.height + ' · fenêtre ' + window.innerHeight + (window.visualViewport ? ' · visible ' + Math.round(visualViewport.height) : '') + ' · plein écran ' + (standalone() ? 'oui' : 'non') + ' · haut ' + safeTop() + ' · correction ' + barGap() + ' px';
  function diagBoot() {
    if (!diagOn() && !crashOn()) return;
    const log = crashOn() ? diagRead() : [];
    const last = log[log.length - 1];
    if (last && !last.clean && Date.now() - last.t < 86400000) {
      const text = diagReport(log);
      let close = null;
      const ta = h('textarea', { class: 'field left sumtext', rows: '8', readonly: true }); ta.value = text;
      close = openModal(h('div', { class: 'dialog sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-t' },
        h('h2', { id: 'dlg-t', text: T('WorkLog s’est arrêté') }),
        h('p', { text: T('La dernière fois, l’app s’est figée ou arrêtée sans être fermée normalement. Voici ce qui se passait juste avant : copie-le et envoie-le.') }), ta,
        h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn ghost', text: T('Fermer'), onclick: () => close() }),
          h('button', { type: 'button', class: 'btn primary', text: T('Copier le rapport'), onclick: async () => { if (await copyText(text)) { toast(T('Rapport copié')); close(); } else ta.select(); } }))));
    }
    diagWrite([]);
    diagApply();
  }

  /* ---------- réglages ---------- */
  function viewSettings() {
    const wrap = h('main', { class: 'page settings' });
    wrap.append(h('header', { class: 'bar' }, backBtn(), h('h1', { class: 'grow', text: T('Réglages') }), h('span')));

    // 0.8.8 : sauvegarde (export et import de toutes les données), aussi dans Progrès › Historique.
    const fileIn = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
    fileIn.addEventListener('change', async () => {
      const f = fileIn.files && fileIn.files[0]; fileIn.value = '';
      if (f) await importFile(f);
    });
    let lastExp = 0;
    try { lastExp = Number(localStorage.getItem(LAST_EXPORT_KEY)) || 0; } catch (e) { /* ignoré */ }
    const lastTxt = h('p', { class: 'hint', text: lastExp ? T('Dernière sauvegarde : {0}', whenText(lastExp)) : T('Aucune sauvegarde faite sur ce téléphone.') });
    wrap.append(h('section', { class: 'sec' }, h('h2', { text: T('Sauvegarde') }),
      h('p', { class: 'hint', text: T('Mets tes données en sécurité : un fichier avec toutes tes séries et tes séances, à garder dans ton dossier.') }),
      h('button', { type: 'button', class: 'btn acc wide', onclick: async () => { if (await exportData()) lastTxt.textContent = T('Dernière sauvegarde : {0}', whenText(Date.now())); } }, icon('export'), T('Sauvegarder mes données')),
      // 0.12.1 : récupérer depuis un fichier ou depuis Google Drive (sélecteur Fichiers de l'iPhone, le script ne change pas).
      h('button', { type: 'button', class: 'btn ghost wide', onclick: () => actionSheet(T('Récupérer une sauvegarde'), [
        { icon: 'import', label: T('Depuis un fichier'), run: () => fileIn.click() },
        { icon: 'import', label: T('Depuis Google Drive'), run: () => bottomSheet((box, close) => {
          box.append(h('h2', { class: 'bs-title', text: T('Récupérer depuis Google Drive') }),
            h('ol', { class: 'steps' }, [T('Touche « Choisir le fichier ».'), T('Dans Fichiers, touche Parcourir puis Google Drive (l’app Google Drive doit être installée et activée dans Fichiers).'),
              T('Choisis worklog-sauvegarde.json.')].map((t) => h('li', { text: t }))),
            h('button', { type: 'button', class: 'btn acc wide', onclick: () => { close(); fileIn.click(); } }, icon('import'), T('Choisir le fichier')),
            h('button', { type: 'button', class: 'btn ghost wide', text: T('Fermer'), onclick: () => close() }));
        }) }]) }, icon('import'), T('Récupérer une sauvegarde')), fileIn, lastTxt));

    // Langue de l'application (les noms d'exercices suivent la langue).
    const setLang = (l) => {
      if (l === LANG) return;
      try { localStorage.setItem(LANG_KEY, l); } catch (e) { /* ignoré */ }
      window.scrollTo(0, 0);   // 0.8.9 : iOS gardait la page décalée après le rechargement : la barre du bas remontait
      location.reload();
    };
    wrap.append(h('section', { class: 'sec' }, h('h2', { text: T('Langue') }),
      h('div', { class: 'tabs two', role: 'tablist', 'aria-label': T('Langue') },
        [['fr', 'Français'], ['en', 'English']].map(([l, label]) => h('button', { type: 'button', role: 'tab', class: 'tab', 'aria-selected': String(LANG === l), text: label, onclick: () => setLang(l) }))),
      h('p', { class: 'hint', text: T('Toute l’application, y compris les noms des exercices.') })));

    // Poids du corps : utilisé pour les séries « PDC ».
    const bwIn = h('input', { class: 'field', type: 'text', inputmode: 'decimal', id: 'st-bw', placeholder: 'kg', autocomplete: 'off', enterkeyhint: 'done' });
    bwIn.value = bwKg() ? fmtIn(bwKg()) : '';
    const bwMsg = h('p', { class: 'form-msg', role: 'alert' });
    const saveBw = async () => {
      const v = bwIn.value.trim();
      if (!v) { if (S.settings.bw !== '') { S.settings.bw = ''; await saveUser(); } return; }
      const n = calcEval(v);
      if (!(n > 0 && n < 400)) { bwMsg.textContent = T('Poids du corps : un nombre en kilos.'); bwIn.classList.add('invalid'); return; }
      bwMsg.textContent = ''; bwIn.classList.remove('invalid');
      const r = Math.round(n * 10) / 10;
      if (r !== S.settings.bw) { S.settings.bw = r; await saveUser(); toast(T('Poids du corps enregistré : {0} kg', fmtNum(r))); }
      bwIn.value = fmtIn(r);
    };
    bwIn.addEventListener('change', saveBw);
    bwIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') bwIn.blur(); });
    wrap.append(h('section', { class: 'sec' }, h('h2', { text: T('Poids du corps') }),
      h('div', { class: 'card' }, h('div', { class: 'bwrow' }, h('label', { for: 'st-bw', text: T('Ton poids') }), bwIn, h('span', { text: 'kg' })), bwMsg,
        h('p', { class: 'hint', text: T('Utilisé pour les séries au poids du corps (case « PDC ») : le poids soulevé = ton poids + le lest, ou − l’assistance. Les séries déjà enregistrées gardent le poids de l’époque.') }))));

    // Synchronisation avec le NAS.
    const nasBox = h('div', { class: 'card nas' });
    const modeBox = h('div');
    wrap.append(h('section', { class: 'sec' }, h('h2', { text: T('Sauvegarde en ligne') }), modeBox, nasBox));
    function renderMode() {
      modeBox.replaceChildren(h('div', { class: 'seg seg-full', role: 'radiogroup', 'aria-label': T('Où sauvegarder') },
        [['nas', T('NAS')], ['drive', T('Google Drive')]].map(([k, t]) => h('button', { type: 'button', class: 'segb', role: 'radio', 'aria-checked': String((DRV.mode || 'nas') === k), 'aria-pressed': String((DRV.mode || 'nas') === k), text: t,
          onclick: () => { DRV.mode = k; saveDrv(); paintGear(); renderMode(); renderNas(); } }))));
    }
    function renderDrive() {
      const url = h('input', { class: 'field left', type: 'url', id: 'drv-url', placeholder: 'https://script.google.com/macros/s/…/exec', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
      const pw = h('input', { class: 'field left', type: 'password', id: 'drv-pw', autocomplete: 'off' });
      url.value = DRV.url || ''; pw.value = DRV.pw || '';
      const msg = h('p', { class: 'form-msg', role: 'alert' });
      const keep = () => {
        const u = url.value.trim();
        if (u && !DRIVE_RE.test(u)) { msg.textContent = T('Adresse invalide : elle commence par https://script.google.com/macros/s/ et finit par /exec.'); return false; }
        msg.textContent = ''; DRV.url = u; DRV.pw = pw.value; if (DRV.pause) DRV.err = 'abime'; else delete DRV.err; saveDrv(); paintGear(); return true;
      };
      url.addEventListener('change', keep); pw.addEventListener('change', keep);
      const status = driveBad() ? h('div', { class: 'st', role: 'alert' }, h('span', { class: 'dot' }), h('span', { text: driveMsg(DRV.err) }))
        : DRV.last ? h('div', { class: 'st', role: 'status' }, icon('check'), h('span', { text: T('Sauvegardé {0}', whenText(DRV.last).toLowerCase()) })) : null;
      const send = h('button', { type: 'button', class: driveBad() ? 'btn acc wide' : 'btn primary wide' }, icon('redo'), h('span', { text: driveBad() ? T('Relancer la sauvegarde') : T('Sauvegarder maintenant') }));
      send.addEventListener('click', async () => {
        if (!keep()) return;
        if (!driveOn()) { msg.textContent = T('Renseigne l’adresse du script et le mot de passe.'); return; }
        send.disabled = true; const ok = await drivePush(); toast(ok ? T('Sauvegarde envoyée sur ton Google Drive') : driveMsg(DRV.err)); renderNas();
      });
      nasBox.append(h('label', { class: 'lbl', for: 'drv-url', text: T('Adresse du script') }), url, h('label', { class: 'lbl', for: 'drv-pw', text: T('Mot de passe') }), pw, msg,
        h('button', { type: 'button', class: 'btn ghost wide', onclick: driveGuide }, icon('info'), T('Comment faire ?')), status, send,
        h('p', { class: 'hint', text: T('L’adresse et le mot de passe restent sur ce téléphone. Ils ne sont jamais dans la sauvegarde.') }));
    }
    renderMode();
    function renderNas() {
      nasBox.textContent = '';
      if (driveMode()) { renderDrive(); return; }
      const guide = h('a', { class: 'textbtn guide', href: 'docs/synchronisation-nas.html', target: '_blank', rel: 'noopener' }, T('Guide d’installation (Synology + PocketBase)'));
      if (!nasOn()) {
        const url = h('input', { class: 'field left', type: 'url', id: 'nas-url', placeholder: 'https://mon-nas.example', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
        const mail = h('input', { class: 'field left', type: 'email', id: 'nas-mail', placeholder: T('e-mail du compte PocketBase'), autocomplete: 'username', autocapitalize: 'none' });
        const pw = h('input', { class: 'field left', type: 'password', id: 'nas-pw', autocomplete: 'current-password' });
        url.value = S.settings.nas.url || ''; mail.value = S.settings.nas.email || '';
        const msg = h('p', { class: 'form-msg', role: 'alert', text: NAS.err || '' });
        const btn = h('button', { type: 'button', class: 'btn primary wide', text: T('Se connecter') });
        btn.addEventListener('click', async () => {
          msg.textContent = '';
          if (!url.value.trim() || !mail.value.trim() || !pw.value) { msg.textContent = T('Remplis l’adresse, l’e-mail et le mot de passe.'); return; }
          btn.disabled = true; btn.textContent = T('Connexion…');
          try {
            await nasLogin(url.value, mail.value, pw.value);
            NAS.err = ''; saveNas();
            await nasSync({ loud: true });
          } catch (e) { msg.textContent = nasMsg(e); }
          btn.disabled = false; btn.textContent = T('Se connecter');
          if (nasOn()) renderNas();
        });
        nasBox.append(h('p', { class: 'intro', text: T('Sauvegarde automatique de toutes tes données sur ton propre serveur PocketBase (par exemple sur ton Synology). Rien ne part ailleurs : l’app ne contacte que l’adresse ci-dessous.') }),
          h('label', { class: 'lbl', for: 'nas-url', text: T('Adresse du serveur') }), url,
          h('label', { class: 'lbl', for: 'nas-mail', text: T('E-mail') }), mail,
          h('label', { class: 'lbl', for: 'nas-pw', text: T('Mot de passe') }), pw, msg, btn,
          h('p', { class: 'hint', text: T('Le mot de passe n’est pas enregistré : seul un jeton de connexion reste sur ce téléphone.') }), guide);
        return;
      }
      const auto = h('input', { type: 'checkbox' });
      auto.checked = NAS.auto !== false;
      auto.addEventListener('change', () => { NAS.auto = auto.checked; saveNas(); if (auto.checked) nasSync(); });
      const status = NAS.err ? h('p', { class: 'nas-err', text: NAS.err })
        : h('p', { class: 'nas-ok', text: NAS.last ? T('Dernière synchronisation : {0}', fDateTime.format(NAS.last)) : T('Pas encore synchronisé') });
      const syncBtn = h('button', { type: 'button', class: 'btn primary wide', text: T('Synchroniser maintenant') });
      syncBtn.addEventListener('click', async () => { syncBtn.disabled = true; syncBtn.textContent = T('Synchronisation…'); await nasSync({ loud: true }); renderNas(); });
      nasBox.append(
        h('p', { class: 'nas-who' }, h('b', { text: S.settings.nas.url }), h('br'), S.settings.nas.email || ''),
        status,
        h('label', { class: 'gs-row' }, auto, h('span', { class: 'gl', text: T('Synchroniser automatiquement') })),
        h('p', { class: 'hint', text: T('À l’ouverture de l’app et quelques secondes après chaque modification. iOS ne laisse pas une app web travailler quand elle est fermée.') }),
        syncBtn,
        h('button', { type: 'button', class: 'btn ghost wide', text: T('Remplacer par les données du NAS'), onclick: async () => {
          const ok = await confirmDialog({ title: T('Remplacer les données de ce téléphone ?'), text: T('Les données de ce téléphone sont remplacées par celles enregistrées sur ton NAS.'), yes: T('Remplacer'), no: T('Annuler') });
          if (ok && await nasPullAll()) renderNas();
        } }),
        h('button', { type: 'button', class: 'textbtn danger center', text: T('Se déconnecter'), onclick: () => { nasLogout(); renderNas(); toast(T('Déconnecté du NAS : tes données restent sur ce téléphone.')); } }),
        guide);
    }
    renderNas();

    // Diagnostic : deux réglages indépendants, le compteur à l'écran et les rapports de plantage.
    const dg = h('input', { type: 'checkbox' });
    dg.checked = diagOn();
    dg.addEventListener('change', () => { lsSet(DIAG_KEY, dg.checked ? '1' : '0'); diagApply(); });
    const cr = h('input', { type: 'checkbox' });
    cr.checked = crashOn();
    cr.addEventListener('change', () => { lsSet(CRASH_KEY, cr.checked ? '1' : '0'); diagWrite([]); diagApply(); });
    const na = h('input', { type: 'checkbox' });
    na.checked = noAuto();
    na.addEventListener('change', () => { lsSet(NOAUTO_KEY, na.checked ? '1' : '0'); if (na.checked) { clearTimeout(nasTimer); clearTimeout(drvTimer); } else nasSoon(); });   // 0.11.2 : coupe aussi un envoi déjà prévu dans les 4 s
    if (S.settings.diag) wrap.append(h('section', { class: 'sec' }, h('h2', { text: T('Diagnostic') }),
      h('div', { class: 'card' },
        h('label', { class: 'gs-row' }, dg, h('span', { class: 'gl', text: T('Afficher le compteur') })),
        h('p', { class: 'hint', text: T('Affiche en bas de l’écran le nombre de lignes, de vignettes animées et de catégories ouvertes.') }),
        h('label', { class: 'gs-row' }, cr, h('span', { class: 'gl', text: T('Rapports de plantage') })),
        h('p', { class: 'hint', text: T('L’app note discrètement son état toutes les 2 secondes, sur ce téléphone uniquement. Si elle se fige ou s’arrête sans être fermée normalement, le relevé de juste avant s’affiche à la réouverture, prêt à être copié.') }),
        h('label', { class: 'gs-row' }, na, h('span', { class: 'gl', text: T('Pas de sauvegarde automatique') })),
        h('p', { class: 'hint', text: T('Pour tes essais : rien n’est envoyé tout seul au NAS ni à Google Drive. Le bouton de sauvegarde marche toujours.') }),
        h('p', { class: 'hint', text: barMeasure() }))));
    // 0.8.9 : effacer toutes les données de l'app (les fichiers de sauvegarde ne sont pas touchés).
    wrap.append(h('section', { class: 'sec' }, h('h2', { text: T('Effacer les données') }),
      h('p', { class: 'hint', text: T('Supprime de ce téléphone toutes tes séries, séances, dossiers et favoris. Tes fichiers de sauvegarde ne sont pas touchés.') }),
      h('button', { type: 'button', class: 'btn danger wide', onclick: async () => {
        if (!hasUserData()) { toast(T('Il n’y a rien à supprimer.')); return; }
        if (!(await confirmDialog({ title: T('Effacer toutes les données ?'), text: T('Cette action ne peut pas être annulée. Pense à sauvegarder tes données avant.'), yes: T('Tout effacer'), no: T('Annuler') }))) return;
        clearUserData(); await saveUser(); toast(T('Données effacées'));
      } }, icon('trash'), T('Effacer toutes les données'))));
    // Diagnostic caché : 7 appuis sur la version le font apparaître (gardé dans l'export complet).
    let taps = 0; let tapT = 0;
    const ver = h('button', { type: 'button', class: 'ver-line', text: T('WorkLog version {0}', APP_VERSION) });
    ver.addEventListener('click', () => {
      if (S.settings.diag) return;
      const now = Date.now(); taps = now - tapT < 1500 ? taps + 1 : 1; tapT = now;
      const left = 7 - taps;
      if (left <= 0) { S.settings.diag = true; saveUser(); snapshot(); render(S.stack[S.stack.length - 1]); return; }
      ver.textContent = left <= 4 ? T('Encore {0} appui(s) pour le diagnostic', left) : T('WorkLog version {0}', APP_VERSION);
    });
    wrap.append(ver);
    return wrap;
  }

  /* ---------- démarrage ---------- */
  async function boot() {
    try { history.scrollRestoration = 'manual'; } catch (e) { /* ignoré */ }
    await Promise.all([loadUser(), loadExercises()]);
    await migrateAliases();
    dropOldCache();
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* ignoré */ }
    S.stack = [{ view: 'home', arg: null, ui: null }];
    history.replaceState({ i: 0, view: 'home', arg: null }, '');
    render(S.stack[0]);
    if (S.damaged) toast(nasOn() && !driveMode() ? T('Des données étaient illisibles sur ce téléphone. Synchronise avec ton NAS pour les retrouver.') : T('Des données étaient illisibles sur ce téléphone. Importe ta dernière sauvegarde pour les retrouver : le reste est gardé.'), { ms: 15000 });
    // 0.9.0 : après un rechargement (changement de langue), iOS dessine la barre du bas trop haut tant qu'on n'a pas touché
    // l'écran ; un petit défilement aller-retour la remet en place (même remède qu'après la fermeture du clavier, 0.8.9).
    const nudge = () => { window.scrollBy(0, 1); window.scrollBy(0, -1); if (navEl) { navEl.style.display = 'none'; void navEl.offsetHeight; navEl.style.display = ''; } barFix(); };   // page courte : pas de défilement possible, on redessine la barre
    [60, 400, 1200].forEach((ms) => setTimeout(nudge, ms));
    if (window.visualViewport) visualViewport.addEventListener('resize', () => setTimeout(nudge, 50));
    if ('serviceWorker' in navigator) navigator.serviceWorker.register(TT ? TT.createScriptURL('sw.js') : 'sw.js').catch(() => {});
    if (nasOn() && NAS.auto !== false && !noAuto()) nasSync();
    diagBoot();
    // 0.8.9 : glisser le doigt sur la page (vers le haut ou le bas, hors du champ) range le clavier, partout dans l'app.
    // 0.8.9 : iOS laisse les éléments fixes (barre du bas) décalés après la fermeture du clavier, jusqu'au prochain défilement : on le force.
    document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement || !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { window.scrollBy(0, 1); window.scrollBy(0, -1); } }, 120));
    let kbY = null;
    document.addEventListener('touchstart', (e) => { const a = document.activeElement; kbY = a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !a.contains(e.target) && !e.target.closest('.calcbar') ? e.touches[0].clientY : null; }, { passive: true });
    document.addEventListener('touchmove', (e) => { if (kbY !== null && Math.abs(e.touches[0].clientY - kbY) > 12) { kbY = null; document.activeElement.blur(); } }, { passive: true });
    // Écran « Tourne ton téléphone », affiché seulement en paysage (l'app est faite pour le portrait).
    document.body.append(h('div', { id: 'rotate', 'aria-hidden': 'true' }, h('div', {}, h('b', { text: T('Tourne ton téléphone') }), h('span', { text: T('WorkLog s’utilise en portrait.') }))));
  }
  boot();
})();
