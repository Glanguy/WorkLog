'use strict';
/* =====================================================================
   WorkLog : mannequin 3D des exercices « maison » (étirements, mobilité).
   Le corps est un modèle réaliste articulé (mannequin.bin, mannequin-peau.jpg), dessiné par
   le téléphone (WebGL), sans réseau :
   - les muscles ciblés sont colorés sur le corps ;
   - l'animation tourne en boucle entre les positions de l'exercice ;
   - on fait tourner le mannequin au doigt dans tous les sens, y compris par en dessous, sans zoom.
   Il n'y a ni sol ni ombre à l'écran : un repère de sol invisible sert seulement à poser les
   mains, les genoux et les pieds. Les exercices sont décrits dans exercices-3d.js.
   Modèle 3D : « Male base muscular anatomy » par Harshit Prajapati, licence CC BY 4.0, modifié.
   ===================================================================== */
(function () {
  const PI = Math.PI; const D2R = PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* ---------- vecteurs et quaternions ---------- */
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const norm = (a, fb) => { const l = len(a); return l > 1e-7 ? [a[0] / l, a[1] / l, a[2] / l] : (fb || [0, 1, 0]); };
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const nlerp = (a, b, t) => norm(lerp(a, b, t), a);
  const perp = (v, n) => sub(v, mul(n, dot(v, n)));       // v privé de sa composante sur n (n unitaire)
  const QI = [0, 0, 0, 1];
  const qAxis = (ax, ang) => { const s = Math.sin(ang / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(ang / 2)]; };
  const qX = (d) => qAxis([1, 0, 0], d * D2R); const qY = (d) => qAxis([0, 1, 0], d * D2R); const qZ = (d) => qAxis([0, 0, 1], d * D2R);
  const qConj = (q) => [-q[0], -q[1], -q[2], q[3]];
  const qMul = (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  function qRot(q, v) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
  }
  function qNorm(q) { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
  function qSlerp(a, b, t) {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    let bb = b; if (d < 0) { d = -d; bb = [-b[0], -b[1], -b[2], -b[3]]; }
    let s0 = 1 - t, s1 = t;
    if (d < 0.9995) { const th = Math.acos(d); const s = Math.sin(th); s0 = Math.sin((1 - t) * th) / s; s1 = Math.sin(t * th) / s; }
    return qNorm([a[0] * s0 + bb[0] * s1, a[1] * s0 + bb[1] * s1, a[2] * s0 + bb[2] * s1, a[3] * s0 + bb[3] * s1]);
  }
  /* Quaternion d'un repère orthonormé (trois vecteurs colonnes). */
  function qBasis(x, y, z) {
    const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2];
    const tr = m00 + m11 + m22; let q;
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
    else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
    else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
    else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
    return qNorm(q);
  }
  /* Plus petite rotation qui amène la direction a sur la direction b. */
  function qArc(a, b) {
    const d = dot(a, b);
    if (d > 0.999999) return QI;
    if (d < -0.999999) { const ax = norm(cross(Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], a)); return [ax[0], ax[1], ax[2], 0]; }
    const c = cross(a, b); return qNorm([c[0], c[1], c[2], 1 + d]);
  }

  /* ---------- matrices 4x4 (colonnes) ---------- */
  function mMul(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    return o;
  }
  function mPersp(fovy, asp, n, f) {
    const t = 1 / Math.tan(fovy / 2); const o = new Float32Array(16);
    o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o;
  }
  function mLook(eye, tgt, up) {
    const z = norm(sub(eye, tgt)); const x = norm(cross(up, z)); const y = cross(z, x);
    const o = new Float32Array(16);
    o[0] = x[0]; o[4] = x[1]; o[8] = x[2]; o[12] = -dot(x, eye);
    o[1] = y[0]; o[5] = y[1]; o[9] = y[2]; o[13] = -dot(y, eye);
    o[2] = z[0]; o[6] = z[1]; o[10] = z[2]; o[14] = -dot(z, eye);
    o[15] = 1; return o;
  }
  function mFrame(o, x, y, z, s) {
    const m = new Float32Array(16); const sx = s ? s[0] : 1, sy = s ? s[1] : 1, sz = s ? s[2] : 1;
    m[0] = x[0] * sx; m[1] = x[1] * sx; m[2] = x[2] * sx;
    m[4] = y[0] * sy; m[5] = y[1] * sy; m[6] = y[2] * sy;
    m[8] = z[0] * sz; m[9] = z[1] * sz; m[10] = z[2] * sz;
    m[12] = o[0]; m[13] = o[1]; m[14] = o[2]; m[15] = 1; return m;
  }

  /* ---------- squelette du modèle ---------- */
  const NB = 26;
  const BN = ['Hips', 'Spine1', 'Spine2', 'Spine3', 'Spine4', 'Spine5', 'Neck1', 'Neck2', 'Neck3', 'Head', 'Clavicle_L', 'UpperArm_L', 'LowerArm_L', 'Hand_L',
    'Clavicle_R', 'UpperArm_R', 'LowerArm_R', 'Hand_R', 'UpperLeg_L', 'LowerLeg_L', 'Foot_L', 'Toes_L', 'UpperLeg_R', 'LowerLeg_R', 'Foot_R', 'Toes_R'];
  const X = {}; BN.forEach((n, i) => { X[n] = i; });
  const LIMBS = ['lL', 'lR', 'aL', 'aR'];
  const LB = {   // os de chaque membre : racine, milieu, extrémité (et orteils)
    lL: [X.UpperLeg_L, X.LowerLeg_L, X.Foot_L, X.Toes_L], lR: [X.UpperLeg_R, X.LowerLeg_R, X.Foot_R, X.Toes_R],
    aL: [X.UpperArm_L, X.LowerArm_L, X.Hand_L], aR: [X.UpperArm_R, X.LowerArm_R, X.Hand_R],
  };
  let RIG = null;   // { bones, bw (repos monde), dims, repères de repos des membres, tableaux du maillage }
  const B = { thigh: 0.434, shin: 0.405, ankle: 0.1, upper: 0.3, fore: 0.31 };
  function parseRig(buf) {
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x314d4c57) throw new Error('fichier mannequin inattendu');
    const hl = dv.getUint32(4, true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
    const base = 8 + hl; const view = (k, T, n) => new T(buf, base + head.views[k][0], n);
    const r = { head, nv: head.nv, ni: head.ni, groups: head.groups, zones: head.zones, credit: head.credit };
    r.pos = view('pos', Uint16Array, head.nv * 3); r.nrm = view('nrm', Int8Array, head.nv * 4); r.uv = view('uv', Uint16Array, head.nv * 2);
    r.jnt = view('jnt', Uint8Array, head.nv * 4); r.wgt = view('wgt', Uint8Array, head.nv * 4); r.zone = view('zone', Uint8Array, head.nv * 4); r.idx = view('idx', Uint16Array, head.ni);
    const bones = head.bones; if (bones.length !== NB || bones.some((b, i) => b.n !== BN[i])) throw new Error('squelette inattendu');
    r.bones = bones; r.bw = [];
    for (let i = 0; i < NB; i++) {
      const b = bones[i]; const p = b.p >= 0 ? r.bw[b.p] : { p: [0, 0, 0], q: QI };
      r.bw.push({ p: add(p.p, qRot(p.q, b.t)), q: qNorm(qMul(p.q, b.r)) });
    }
    const bp = (n) => r.bw[X[n]].p; const dirOf = (a, b) => norm(sub(bp(b), bp(a)));
    B.thigh = len(sub(bp('LowerLeg_L'), bp('UpperLeg_L'))); B.shin = len(sub(bp('Foot_L'), bp('LowerLeg_L'))); B.ankle = bp('Foot_L')[1];
    B.upper = len(sub(bp('LowerArm_L'), bp('UpperArm_L'))); B.fore = len(sub(bp('Hand_L'), bp('LowerArm_L')));
    r.hipMid = mul(add(bp('UpperLeg_L'), bp('UpperLeg_R')), 0.5); r.hipOff = sub(r.hipMid, bp('Hips'));
    const shMid = mul(add(bp('UpperArm_L'), bp('UpperArm_R')), 0.5);
    r.cOff = sub(sub(shMid, [0, 0.212, -0.005]), bp('Spine5'));   // origine du repère « thorax » des poses, 21 cm sous les épaules
    // Repère anatomique de chaque segment dans la pose de repos du modèle (jambes écartées, bras en croix, paumes vers le bas).
    r.mb = {};
    const seg = (bone, d, ax) => { const y = mul(d, -1); const x = norm(perp(ax, y)); r.mb[bone] = qBasis(x, y, cross(x, y)); };
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1;
      seg(X['UpperLeg_' + s], dirOf('UpperLeg_' + s, 'LowerLeg_' + s), [1, 0, 0]); seg(X['LowerLeg_' + s], dirOf('LowerLeg_' + s, 'Foot_' + s), [1, 0, 0]);
      seg(X['UpperArm_' + s], dirOf('UpperArm_' + s, 'LowerArm_' + s), [0, sg, 0]); seg(X['LowerArm_' + s], dirOf('LowerArm_' + s, 'Hand_' + s), [0, sg, 0]);
      const toe = norm(perp(dirOf('Foot_' + s, 'Toes_' + s), [0, 1, 0])); r.mb[X['Foot_' + s]] = qBasis(cross([0, 1, 0], toe), [0, 1, 0], toe);
      const fing = qRot(r.bw[X['Hand_' + s]].q, [0, 1, 0]); const hy = mul(fing, -1); const hz = norm(perp([0, -1, 0], hy)); r.mb[X['Hand_' + s]] = qBasis(cross(hy, hz), hy, hz);
    }
    surfaces(r);
    handData(r);
    piedAuSol(r);
    return r;
  }
  /* Pied posé sur le dessus (exercices avec « sol »). Les poids du modèle laissent au tibia jusqu'à 60 % du cou-de-pied,
     8 cm devant la cheville : pied tendu, cette peau reste en avant et fait une bosse. r.wgt2 la rend au pied (une version par côté posé : L, R, LR) ;
     r.wgt ne change pas. Seules les jambes posées sur le dessus du pied (« foot » de 50 ou plus dans une pose) sont concernées.
     r.app : points de peau du pied et des orteils, pour savoir s'ils touchent le sol. */
  const PIVOT = [0, 0.02, 0];   // centre de la cheville du pied posé, par rapport à l'os du modèle
  function piedAuSol(r) {
    r.wgt2 = {}; const w = new Uint8Array(r.wgt), lo = r.head.lo, hi = r.head.hi; r.app = {};
    for (const s of ['L', 'R']) {
      const a = X['LowerLeg_' + s], b = X['Foot_' + s], t = X['Toes_' + s], o = r.bw[b].p, ez = qRot(r.mb[b], [0, 0, 1]); const app = r.app['l' + s] = [];
      for (let i = 0; i < r.nv; i++) {
        let ka = -1, kb = -1, kt = -1;
        for (let k = i * 4; k < i * 4 + 4; k++) if (w[k]) { if (r.jnt[k] === a) ka = k; else if (r.jnt[k] === b) kb = k; else if (r.jnt[k] === t) kt = k; }
        if (ka < 0 && kb < 0 && kt < 0) continue;
        const p = [0, 1, 2].map((k) => lo[k] + r.pos[i * 3 + k] / 65535 * (hi[k] - lo[k])); const d = sub(p, o), y = d[1], z = dot(d, ez); if (y > 0.2) continue;   // z : vers les orteils
        if (ka < 0 !== kb < 0) for (let k = i * 4; k < i * 4 + 4; k++) if (!w[k]) { if (ka < 0) { r.jnt[k] = a; ka = k; } else { r.jnt[k] = b; kb = k; } break; }   // case libre, de poids nul : rien ne change avec r.wgt
        if (ka >= 0 && kb >= 0) {
          const av = 1 - sstep(-0.06, 0.14, y - 0.45 * z), ar = 1 - sstep(-0.12, 0.14, y);   // part du pied : devant la cheville, derrière (talon)
          const n = w[ka] + w[kb]; w[kb] = Math.round((ar + (av - ar) * sstep(-0.06, 0.06, z)) * n); w[ka] = n - w[kb];
        }
        if (i % 4 === 0) app.push(kt >= 0 && w[kt] > 127 ? [1, sub(p, r.bw[t].p), true] : [ka >= 0 ? 1 - w[ka] / 255 : 1, sub(d, PIVOT), false]);
      }
      r.wgt2[s === 'L' ? 'L' : 'LR'] = w.slice();
    }
    r.wgt2.R = w.map((v, i) => (r.wgt2.L[i] === r.wgt[i] ? v : r.wgt[i]));
  }


  /* ---------- doigts : le modèle n'a pas d'os de doigts ; on plie les doigts et le pouce au repos, avant le skinning.
     Repère de chaque main au repos : U vers le bout des doigts, V vers le pouce, N vers la paume.
     Articulations (distance au poignet le long de U) : base des doigts, 2e et 3e phalange. */
  const HC = { mcp: 0.088, pip: 0.128, dip: 0.160, pn: 0.004, a: [58, 80, 50], tu: 0.022, tv: 0.040, tn: 0.006, ta: 62, tb: 18 };
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  function handData(r) {
    r.hf = [];
    for (const sd of ['L', 'R']) {
      const b = X['Hand_' + sd]; const o = r.bw[b].p; const U = norm(perp(qRot(r.bw[b].q, [0, 1, 0]), [0, 1, 0]));
      const N = [0, -1, 0]; const V = norm(perp([0, 0, 1], U));
      r.hf.push({ o, U, V, N, b });
    }
    const lo = r.head.lo, hi = r.head.hi; r.hd = new Uint8Array(r.nv * 4);
    for (let i = 0; i < r.nv; i++) {
      for (let k = 0; k < 2; k++) {
        const f = r.hf[k]; let w = 0; for (let j = 0; j < 4; j++) if (r.jnt[i * 4 + j] === f.b) w += r.wgt[i * 4 + j] / 255;
        if (w < 0.5) continue;
        const p = [0, 1, 2].map((c) => lo[c] + (r.pos[i * 3 + c] / 65535) * (hi[c] - lo[c])); const d = sub(p, f.o);
        const u = dot(d, f.U), v = dot(d, f.V);
        const thr = 0.040 + 0.3 * clamp(u - 0.03, 0, 0.05);
        const tw = sstep(thr - 0.002, thr + 0.003, v) * (1 - sstep(0.100, 0.108, u)) * sstep(0.004, 0.03, u);
        r.hd[i * 4] = k + 1; r.hd[i * 4 + 1] = Math.round((1 - tw) * 255); r.hd[i * 4 + 2] = Math.round(tw * 255);
      }
    }
  }
  /* Même pliage que dans le shader, pour les contrôles (QA) : point et normale au repos -> point et normale pliés. */
  function curlRest(i, p, curl) {
    const R = RIG; const k = R.hd[i * 4]; if (!k || !curl) return p; const c = curl[k - 1]; if (!c) return p;
    const f = R.hf[k - 1]; const d = sub(p, f.o); let u = dot(d, f.U), v = dot(d, f.V), n = dot(d, f.N);
    const fw = R.hd[i * 4 + 1] / 255, tw = R.hd[i * 4 + 2] / 255;
    const w3 = sstep(HC.dip - 0.008, HC.dip + 0.006, u) * fw, w2 = sstep(HC.pip - 0.008, HC.pip + 0.006, u) * fw, w1 = sstep(HC.mcp - 0.010, HC.mcp + 0.006, u) * fw;
    const rot = (pu, pn, a) => { const cs = Math.cos(a), sn = Math.sin(a); const du = u - pu, dn = n - pn; u = pu + du * cs - dn * sn; n = pn + du * sn + dn * cs; };
    rot(HC.dip, HC.pn, HC.a[2] * D2R * c * w3); rot(HC.pip, HC.pn, HC.a[1] * D2R * c * w2); rot(HC.mcp, HC.pn, HC.a[0] * D2R * c * w1);
    if (tw > 0) {   // pouce : passe sous la paume (V -> N) puis se rabat vers les doigts (V -> U)
      let a = HC.ta * D2R * c * tw; let cs = Math.cos(a), sn = Math.sin(a); let dv = v - HC.tv, dn = n - HC.tn; v = HC.tv + dv * cs - dn * sn; n = HC.tn + dv * sn + dn * cs;
      a = HC.tb * D2R * c * tw; cs = Math.cos(a); sn = Math.sin(a); const du = u - HC.tu; dv = v - HC.tv; u = HC.tu + du * cs + dv * sn; v = HC.tv - du * sn + dv * cs;
    }
    return add(f.o, add(add(mul(f.U, u), mul(f.V, v)), mul(f.N, n)));
  }
  /* Main ouverte (0) ou fermée (1) : 'flat' = à plat ; tenue (prise) = fermée ; posée sur un membre = à demi ; sinon détendue. */
  function curlOf(L) {
    if (L.close != null) return L.close;
    if (L.hand === 'flat' || L.hdir) return 0;
    if (L.grip) return 0.8;
    if (L.grab) return 0.1;   // main posée sur le corps : doigts à peine pliés, sans s'enfoncer
    if (L.hand) return 0.1;
    return 0.22;
  }

  /* Surface des membres : pour la cuisse, la jambe, le bras et l'avant-bras, rayon de la peau selon la hauteur
     le long de l'os (0 = articulation du haut, 1 = articulation du bas) et l'angle autour (0° = devant, 90° = dehors). */
  const SH = 12, ST = 24;
  function surfaces(r) {
    r.surf = {};
    const n = r.nv; const lo = r.head.lo, hi = r.head.hi;
    const kids = { UpperLeg: 'LowerLeg', LowerLeg: 'Foot', UpperArm: 'LowerArm', LowerArm: 'Hand' };
    for (const [seg, kid] of Object.entries(kids)) for (const sd of ['L', 'R']) {
      const b = X[seg + '_' + sd]; const o = r.bw[b].p; const L = len(sub(r.bw[X[kid + '_' + sd]].p, o)); const q = qConj(r.mb[b]); const mir = sd === 'L' ? 1 : -1;
      const rm = new Float32Array(SH * ST);
      for (let i = 0; i < n; i++) {
        let w = 0; for (let k = 0; k < 4; k++) if (r.jnt[i * 4 + k] === b) w = r.wgt[i * 4 + k];
        if (w < 140) continue;
        const p = [lo[0] + r.pos[i * 3] / 65535 * (hi[0] - lo[0]), lo[1] + r.pos[i * 3 + 1] / 65535 * (hi[1] - lo[1]), lo[2] + r.pos[i * 3 + 2] / 65535 * (hi[2] - lo[2])];
        const v = qRot(q, sub(p, o)); const h = -v[1] / L; if (h < 0 || h >= 1) continue;
        const rr = Math.hypot(v[0], v[2]); let a = Math.atan2(v[0] * mir, v[2]); if (a < 0) a += 2 * PI;
        const k = Math.floor(h * SH) * ST + Math.floor(a / (2 * PI) * ST) % ST; if (rr > rm[k]) rm[k] = rr;
      }
      for (let pass = 0; pass < 4; pass++) for (let k = 0; k < rm.length; k++) if (!rm[k]) {
        const hb = Math.floor(k / ST), tb = k % ST; const nb = [rm[hb * ST + (tb + 1) % ST], rm[hb * ST + (tb + ST - 1) % ST], hb ? rm[k - ST] : 0, hb < SH - 1 ? rm[k + ST] : 0].filter((x) => x);
        if (nb.length) rm[k] = nb.reduce((x, y) => x + y) / nb.length;
      }
      r.surf[b] = { L, rm, mir };
    }
  }
  function skinRadius(b, h, ang) {   // interpolé
    const S = RIG.surf[b]; const hf = clamp(h, 0, 0.999) * SH - 0.5, af = (((ang % 360) + 360) % 360) / 360 * ST - 0.5;
    const h0 = clamp(Math.floor(hf), 0, SH - 1), h1 = clamp(h0 + 1, 0, SH - 1), th = clamp(hf - h0, 0, 1);
    const a0 = (Math.floor(af) + ST) % ST, a1 = (a0 + 1) % ST, ta = af - Math.floor(af);
    const g = (hb, tb) => S.rm[hb * ST + tb];
    return (g(h0, a0) * (1 - ta) + g(h0, a1) * ta) * (1 - th) + (g(h1, a0) * (1 - ta) + g(h1, a1) * ta) * th;
  }
  /* Main posée sur la peau d'un membre : { bone, h, ang, f } (f : +1 / -1, sens des doigts autour du membre).
     Renvoie la position du poignet, la direction des doigts et le côté vers lequel la paume regarde. */
  function grabPoint(g, W, P) {
    const b = X[g.bone]; const S = RIG.surf[b]; const q = boneQ(g.bone, W);
    const a = g.ang * D2R; const rad = qRot(q, [Math.sin(a) * S.mir, 0, Math.cos(a)]); const axis = qRot(q, [0, -1, 0]);
    const skin = add(P[b], add(mul(axis, g.h * S.L), mul(rad, skinRadius(b, g.h, g.ang))));
    const fing = norm(add(mul(cross(axis, rad), (g.f || 1) * S.mir), mul(axis, g.tilt || 0)));
    return { wrist: add(skin, add(mul(rad, 0.022), mul(fing, -0.082))), fing, palm: mul(rad, -1) };
  }

  /* ---------- pose : de la description aux articulations ----------
     Repère : le personnage debout regarde vers +Z, sa gauche est +X, le haut est +Y.
     Une pose donne le bassin (position, orientation), la colonne, la tête, puis pour chaque
     membre soit une cible (main ou cheville posée quelque part), soit des directions. */
  function jq(e) { e = e || [0, 0, 0]; return qMul(qMul(qY(e[2] || 0), qZ(-(e[1] || 0))), qX(e[0] || 0)); }
  function prep(s) {
    const r = s.rot || [0, 0, 0, 0];
    const half = s.spine ? s.spine.map((v) => v / 2) : null;
    const k = {
      pos: (s.pelvis || [0, 0.94, 0]).slice(),
      pq: qMul(qMul(qMul(qY(r[1] || 0), qX(r[0] || 0)), qZ(-(r[2] || 0))), qY(r[3] || 0)),
      lq: jq(s.lumbar || half), cq: jq(s.chest || half), nq: jq(s.neck), hq: jq(s.head), haus: s.haus || 0, prot: s.prot || 0, limbs: {}, float: !!s.float,
    };
    for (const id of LIMBS) k.limbs[id] = Object.assign({}, s[id] || {});
    return k;
  }
  const toW = (f, v) => add(f.o, qRot(f.q, v));
  const dirW = (f, v) => qRot(f.q, v);
  const part = (q, f) => qSlerp(QI, q, f);
  /* Tronc : la flexion des lombaires est répartie sur 2 vertèbres du modèle, celle du thorax sur 3, celle du cou sur 3. */
  const TWIST = 0.75, TWMAX = 115 * D2R;   // part de la torsion de la main donnée à l'avant-bras, et son maximum
  function torso(pos, pq, lq, cq, nq, hq, W, P, haus, prot) {   // haus : épaules levées vers les oreilles, en degrés de clavicule (haussement d'épaules) ; prot : épaules vers l'avant (+) ou omoplates serrées (-)
    const R = RIG; const D = new Array(10);
    D[0] = pq; D[1] = qMul(pq, part(lq, 0.5)); D[2] = qMul(pq, lq);
    D[3] = qMul(D[2], part(cq, 1 / 3)); D[4] = qMul(D[2], part(cq, 2 / 3)); D[5] = qMul(D[2], cq);
    D[6] = qMul(D[5], part(nq, 1 / 3)); D[7] = qMul(D[5], part(nq, 2 / 3)); D[8] = qMul(D[5], nq); D[9] = qMul(D[8], hq);
    for (let i = 0; i < 10; i++) W[i] = qMul(D[i], R.bw[i].q);
    P[0] = sub(pos, qRot(pq, R.hipOff));
    for (let i = 1; i < 10; i++) P[i] = add(P[i - 1], qRot(W[i - 1], R.bones[i].t));
    for (const c of [X.Clavicle_L, X.Clavicle_R]) { const m = c === X.Clavicle_L ? 1 : -1; W[c] = haus || prot ? qMul(qMul(qMul(D[5], qY(-m * prot)), qZ(m * haus)), R.bw[c].q) : qMul(D[5], R.bw[c].q); P[c] = add(P[5], qRot(W[5], R.bones[c].t)); }
  }
  /* Repères « bassin » et « thorax » des poses, et points utiles, d'après les os. */
  function frames(W, P) {
    const R = RIG;
    const dP = qMul(W[0], qConj(R.bw[0].q)), dC = qMul(W[5], qConj(R.bw[5].q)), dH = qMul(W[9], qConj(R.bw[9].q));
    const Pf = { o: add(P[0], qRot(dP, R.hipOff)), q: dP }; const Cf = { o: add(P[5], qRot(dC, R.cOff)), q: dC };
    return { P: Pf, C: Cf, A: { o: P[2], q: qMul(W[2], qConj(R.bw[2].q)) }, H: { o: P[9], q: dH } };
  }
  function rootOf(id, W, P) { const c = id === 'aL' ? X.Clavicle_L : id === 'aR' ? X.Clavicle_R : 0; return add(P[c], qRot(W[c], RIG.bones[LB[id][0]].t)); }
  function ik(a, c, l1, l2, pole) {
    const d = sub(c, a); let dl = len(d);
    const max = (l1 + l2) * 0.9995, min = Math.abs(l1 - l2) + 0.01;
    const n = norm(d, [0, -1, 0]); dl = clamp(dl, min, max);
    const x = (l1 * l1 - l2 * l2 + dl * dl) / (2 * dl); const hgt = Math.sqrt(Math.max(l1 * l1 - x * x, 0));
    const pp = norm(perp(pole, n), norm(perp([0.3, 0.2, 1], n)));
    const mid = add(a, add(mul(n, x), mul(pp, hgt)));
    const end = add(a, mul(n, dl));
    return { d1: norm(sub(mid, a)), d2: norm(sub(end, mid)), pole: pp };
  }
  /* Cible d'un membre dans une pose : fixe dans l'espace (at), attachée au corps (atb) ou à une articulation (on). */
  /* Repère d'un os : pour un segment de membre, X = axe du pli, Y = vers la racine du membre, Z = devant ; sinon l'orientation du corps. */
  function boneQ(name, W) { const i = X[name]; const d = qMul(W[i], qConj(RIG.bw[i].q)); return RIG.mb[i] ? qMul(d, RIG.mb[i]) : d; }
  function onTarget(on, off, J, W) { return add(J[on[0]], on[2] ? qRot(boneQ(on[2], W), off) : off); }
  function targetOf(id, L, F, J, W, P) {
    const arm = id[0] === 'a'; const base = arm ? F.C : F.P;
    if (L.at) return L.at;
    if (L.atb) return toW(base, L.atb);
    if (L.on) return onTarget(L.on, L.on[1] || [0, 0, 0], J, W);
    if (L.grab && P) return grabPoint(L.grab, W, P).wrist;
    return null;
  }
  function limbOf(id, L, F, J, root, W, P) {
    const arm = id[0] === 'a'; const side = id[1] === 'L' ? 1 : -1;
    const base = arm ? F.C : F.P;
    const l1 = arm ? B.upper : B.thigh, l2 = arm ? B.fore : B.shin;
    let tgt = targetOf(id, L, F, J, W, P);
    if (arm && tgt && typeof L.tendu === 'number') {   // bras tendu à « tendu » degrés près : la main reste dans la même direction, à la bonne distance de l'épaule
      const c = Math.cos(L.tendu * D2R); tgt = add(root, mul(norm(sub(tgt, root)), Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * c)));
    }
    let pole = L.p ? L.p : L.pb ? dirW(base, L.pb) : null;
    if (!pole && !arm) {   // genou dans la direction qu'il prend quand la cuisse pivote depuis la position debout, sans tourner
      const u = LB[id][0]; const guess = tgt ? sub(tgt, root) : (L.d || (L.db ? dirW(base, L.db) : [0, -1, 0]));
      const dl = qRot(qConj(base.q), norm(guess, [0, -1, 0])); const rest = qRot(RIG.mb[u], [0, -1, 0]);
      pole = dirW(base, qRot(qArc(rest, dl), add(qRot(RIG.mb[u], [0, 0, 1]), mul(rest, -0.35))));
    }
    pole = norm(pole || dirW(base, [side * 0.5, -0.6, -0.8]));
    if (tgt) { const r = ik(root, tgt, l1, l2, pole); return { root, ik: true, tgt, pole: r.pole, d1: r.d1, d2: r.d2 }; }
    let d1 = L.d ? L.d : L.db ? dirW(base, L.db) : dirW(base, [0, -1, 0]);
    let d2 = L.e ? L.e : L.eb ? dirW(base, L.eb) : d1;
    d1 = norm(d1); d2 = norm(d2);
    return { root, ik: false, pole, d1, d2 };
  }
  function limbFrames(id, r, l1, l2) {
    const arm = id[0] === 'a';
    // Axe du pli (coude, genou) : perpendiculaire aux deux segments ; membre tendu : donné par le « pôle ».
    const viaPole = norm(arm ? cross(r.d1, r.pole) : cross(r.pole, r.d1), [1, 0, 0]);
    let ax = arm ? cross(r.d2, r.d1) : cross(r.d1, r.d2);
    if (dot(ax, viaPole) < 0 && len(ax) < 0.2) ax = mul(ax, -1);
    ax = norm(add(ax, mul(viaPole, 0.04)), viaPole);
    const y1 = mul(r.d1, -1); const x1 = norm(perp(ax, y1), viaPole); const z1 = cross(x1, y1);
    const y2 = mul(r.d2, -1); const x2 = norm(perp(ax, y2), viaPole); const z2 = cross(x2, y2);
    const mid = add(r.root, mul(r.d1, l1)); const end = add(mid, mul(r.d2, l2));
    return { root: r.root, mid, end, x1, y1, z1, x2, y2, z2 };
  }
  /* Orientation du pied (orteils, dessus) ou de la main (doigts, paume). */
  function endOf(id, L, fr, F, W) {
    const arm = id[0] === 'a'; const side = id[1] === 'L' ? 1 : -1;
    const d2 = mul(fr.y2, -1);
    if (!arm) {
      let mode = L.foot;
      if (mode == null) mode = (fr.end[1] < B.ankle + 0.04 && d2[1] < -0.45) ? 'flat' : 28;
      if (mode === 'flat') {
        let toe = L.toe ? L.toe : perp(fr.z2, [0, 1, 0]);
        if (len(toe) < 0.2) toe = perp(dirW(F.P, [0, 0, 1]), [0, 1, 0]);
        toe = norm(perp(toe, [0, 1, 0]), [0, 0, 1]);
        return { a: toe, b: [0, 1, 0] };
      }
      if (typeof mode === 'object') { const a = norm(mode.toe); return { a, b: norm(perp(mode.up || [0, 1, 0], a)) }; }
      const p = mode * D2R; const a = norm(add(mul(fr.z2, Math.cos(p)), mul(d2, Math.sin(p))));
      return { a, b: norm(cross(a, fr.x2)) };
    }
    let mode = L.hand;
    if (mode == null) mode = (fr.end[1] < 0.055) ? 'flat' : 'line';
    if (mode === 'flat') {
      let dir = L.hdir ? L.hdir : perp(dirW(F.C, [0, 1, 0]), [0, 1, 0]);
      if (len(dir) < 0.3) dir = perp(dirW(F.P, [0, 0, 1]), [0, 1, 0]);
      return { a: norm(perp(dir, [0, 1, 0]), [0, 0, 1]), b: [0, -1, 0] };
    }
    if (typeof mode === 'object') {
      if (mode.bone) { const q = boneQ(mode.bone, W); const a = norm(qRot(q, mode.dl)); return { a, b: norm(perp(qRot(q, mode.nl), a)) }; }
      const a = norm(mode.db ? dirW(F.C, mode.db) : mode.d || d2); return { a, b: norm(perp(mode.nb ? dirW(F.C, mode.nb) : mode.n, a)) };
    }
    const pr = (L.pron == null ? 90 : L.pron) * D2R * -side;   // 0 : paume vers l'avant du bras ; 90 : paume vers le corps
    const n = add(mul(fr.z2, Math.cos(pr)), mul(fr.x2, Math.sin(pr)));
    let a = d2;
    if (L.wrist) a = norm(add(mul(d2, Math.cos(L.wrist * D2R)), mul(n, -Math.sin(L.wrist * D2R))));   // + : poignet en extension
    return { a, b: norm(perp(n, a)) };
  }
  /* Points nommés (pour les accessoires, les mains posées sur un genou, le cadrage). */
  function joints(W, P) {
    const J = { pelvis: P[0], chest: P[5], neck: P[6], head: add(P[9], qRot(W[9], [0, 0.09, 0.02])), top: add(P[9], qRot(W[9], [0, 0.215, 0.02])) };
    for (const s of ['L', 'R']) {
      const h = X['Hand_' + s], f = X['Foot_' + s];
      J['sh' + s] = P[X['UpperArm_' + s]]; J['elbow' + s] = P[X['LowerArm_' + s]]; J['wrist' + s] = P[h];
      const fy = qRot(W[h], [0, 1, 0]); J['hand' + s] = add(P[h], mul(fy, 0.085)); J['tip' + s] = add(P[h], mul(fy, 0.18));
      J['hip' + s] = P[X['UpperLeg_' + s]]; J['knee' + s] = P[X['LowerLeg_' + s]]; J['ankle' + s] = P[f];
      const mb = qMul(qMul(W[f], qConj(RIG.bw[f].q)), RIG.mb[f]);   // repère du pied : Z orteils, Y dessus
      const ez = qRot(mb, [0, 0, 1]), ey = qRot(mb, [0, 1, 0]);
      const tb = X['Toes_' + s]; J['toe' + s] = add(P[tb], add(mul(qRot(W[tb], [0, 1, 0]), 0.07), mul(qRot(W[tb], [0, 0, 1]), 0.005))); J['heel' + s] = add(P[f], add(mul(ez, -0.055), mul(ey, 0.022 - B.ankle))); J['ball' + s] = add(P[f], add(mul(ez, 0.15), mul(ey, 0.016 - B.ankle)));
    }
    return J;
  }
  /* Pose complète : orientation et position de chaque os, le point le plus bas du corps posé sur le sol invisible. */
  function solvePose(K) {
    const R = RIG; const pos = K.pos.slice(); let out = null;
    for (let pass = 0; pass < 3; pass++) {
      const W = new Array(NB), P = new Array(NB);
      torso(pos, K.pq, K.lq, K.cq, K.nq, K.hq, W, P, K.haus, K.prot);
      const F = frames(W, P); const J = {}; const lim = {};
      const put = (i, parent) => { P[i] = add(P[parent], qRot(W[parent], R.bones[i].t)); };
      for (const id of LIMBS) {
        const arm = id[0] === 'a'; const sfx = id[1]; const [u, l, e, toes] = LB[id];
        const L = K.limbs[id]; const root = rootOf(id, W, P);
        const r = limbOf(id, L, F, J, root, W, P);
        const fr = limbFrames(id, r, arm ? B.upper : B.thigh, arm ? B.fore : B.shin);
        let Le = L;
        if (L.grab) { P[u] = root; const gp = grabPoint(L.grab, W, P); Le = Object.assign({}, L, { hand: { d: gp.fing, n: gp.palm } }); }
        const en = endOf(id, Le, fr, F, W); const eb = norm(perp(en.b, en.a));
        const qe = arm ? qBasis(cross(mul(en.a, -1), eb), mul(en.a, -1), eb) : qBasis(cross(eb, en.a), eb, en.a);
        const setB = (i, q) => { W[i] = qNorm(qMul(qMul(q, qConj(R.mb[i])), R.bw[i].q)); };
        P[u] = root; setB(u, qBasis(fr.x1, fr.y1, fr.z1)); put(l, u); setB(l, qBasis(fr.x2, fr.y2, fr.z2)); put(e, l); setB(e, qe);
        if (arm) {   // la rotation de la main (pronation, supination) est portée par l'avant-bras et, bras tendu, par l'épaule ; pas par le poignet
          const wtw = () => { const d = qMul(qConj(R.bones[e].r), qMul(qConj(W[l]), W[e])); let ang = 2 * Math.atan2(d[1], d[3]); if (ang > PI) ang -= 2 * PI; if (ang < -PI) ang += 2 * PI; return ang; };
          const bend = Math.acos(clamp(dot(fr.y1, fr.y2), -1, 1));
          const k = 0.5 * clamp(1 - bend / (35 * D2R), 0, 1);   // bras presque tendu : l'épaule tourne aussi (le coude bouge à peine)
          if (k > 0) {
            const g = wtw() * k; const ax = norm(sub(P[e], P[u])); const qg = qAxis(ax, g);
            W[u] = qNorm(qMul(qg, W[u])); W[l] = qNorm(qMul(qg, W[l])); P[l] = add(P[u], qRot(qg, sub(P[l], P[u])));
          }
          const f = clamp(wtw() * TWIST, -TWMAX, TWMAX);
          if (Math.abs(f) > 1e-4) W[l] = qNorm(qMul(qAxis(norm(sub(P[e], P[l])), f), W[l]));
        }
        if (toes != null) { W[toes] = qMul(qMul(qMul(W[e], qConj(R.bw[e].q)), R.bw[toes].q), qX(L.toes || 0)); put(toes, e); }
        lim[id] = { ik: r.ik, grab: L.grab || null, kind: L.at ? 'at' : L.atb ? 'atb' : L.on ? 'on' : L.grab ? 'grab' : null, tgt: r.tgt || null, atb: L.atb || null, on: L.on || null, pole: r.pole, grip: !!L.grip, free: !arm && !r.ik, pose: !arm && K.sol.includes(sfx) && L.foot >= 50, interp: L.interp || null };
        if (arm) { J['wrist' + sfx] = P[e]; J['elbow' + sfx] = P[l]; J['sh' + sfx] = P[u]; J['hand' + sfx] = add(P[e], mul(en.a, 0.085)); }
        else { J['hip' + sfx] = P[u]; J['knee' + sfx] = P[l]; J['ankle' + sfx] = P[e]; }
      }
      const JJ = joints(W, P);
      out = { hp: P[0], W, P, J: JJ, lim, sol: K.sol, mains: K.mains, curl: [curlOf(K.limbs.aL), curlOf(K.limbs.aR)] };
      if (pass === 2 || K.float) break;   // float : corps suspendu ou porté par une machine, pas posé au sol
      const C = F.C;
      const probes = [
        [JJ.heelL, 0.022], [JJ.heelR, 0.022], [JJ.ballL, 0.016], [JJ.ballR, 0.016], [JJ.toeL, 0.012], [JJ.toeR, 0.012], [JJ.ankleL, 0.04], [JJ.ankleR, 0.04],
        [JJ.kneeL, K.mains && K.sol.includes('L') ? 0.072 : 0.058], [JJ.kneeR, K.mains && K.sol.includes('R') ? 0.072 : 0.058], [toW(F.P, [0.09, -0.02, -0.06]), 0.1], [toW(F.P, [-0.09, -0.02, -0.06]), 0.1], [toW(F.P, [0, 0.01, 0.02]), 0.1], [toW(F.P, [0, -0.07, 0]), 0.075],
        [toW(F.A, [0, 0.03, 0]), 0.105], [toW(C, [0, 0.08, 0.005]), 0.125], [toW(C, [0.1, 0.17, -0.02]), 0.1], [toW(C, [-0.1, 0.17, -0.02]), 0.1],
        [JJ.shL, 0.07], [JJ.shR, 0.07], [JJ.elbowL, 0.045], [JJ.elbowR, 0.045], [JJ.wristL, 0.028], [JJ.wristR, 0.028], [JJ.handL, 0.02], [JJ.handR, 0.02], [JJ.tipL, 0.011], [JJ.tipR, 0.011], [JJ.head, 0.105],
      ];
      // sol invisible : les mains et le pied d'une jambe à genou ne soulèvent pas le corps, auSol() les pose
      const pose = K.sol ? ['L', 'R'].flatMap((s) => (K.mains ? ['wrist', 'hand', 'tip'] : []).concat(K.limbs['l' + s].foot >= 50 && Math.abs(JJ['knee' + s][1] - JJ['ankle' + s][1]) < 0.4 * B.shin ? ['heel', 'ball', 'toe', 'ankle'] : []).map((n) => JJ[n + s])) : [];
      let low = Infinity; for (const [p, rr] of probes) if (!pose.includes(p)) low = Math.min(low, p[1] - rr);
      if (Math.abs(low) < 1e-4) break;
      pos[1] -= low;
    }
    if (K.sol) {   // pose déjà posée sur le sol : le passage d'une pose à l'autre part d'un appui juste, sans retard ni à-coup
      auSol(out.W, out.P, K.sol, K.mains, out.lim, out.lim, 0); out.J = joints(out.W, out.P);
      for (const id of LIMBS) { if (id[0] === 'a' ? !K.mains : !K.sol.includes(id[1])) continue; const [, l, e] = LB[id]; const p = add(out.P[l], qRot(out.W[l], R.bones[e].t)); if (out.lim[id].kind === 'at') out.lim[id].tgt = p; if (id[0] === 'l') out.P[e] = p; }
    }
    // Rotations de chaque os par rapport à son parent : c'est elles qu'on fait varier d'une pose à l'autre.
    for (const id of ['lL', 'lR']) { const m = out.lim[id]; if (m.free && out.P[LB[id][2]][1] < 0.135) { m.ik = true; m.kind = 'at'; m.tgt = out.P[LB[id][2]]; } }
    out.ql = out.W.map((q, i) => (R.bones[i].p >= 0 ? qNorm(qMul(qConj(out.W[R.bones[i].p]), q)) : q));
    return out;
  }
  /* Sol invisible, jamais dessiné. « sol: true » : pieds, genoux et mains ; « sol: 'pieds' » : seulement tibias et pieds posés sur le dessus,
     le reste du corps garde sa hauteur et ses appuis. Règle : le pied, l'orteil ou la main qui passerait sous y = 0 reste dessus.
     Jambe à genou : le tibia pivote sur le genou ; jambe ou bras d'appui : la cheville ou le poignet remonte et le genou ou le coude plie.
     Le seuil est arrondi sur quelques millimètres : l'appui se pose et se lève sans à-coup. */
  function auSol(W, P, sol, mains, A, Bp, t) {
    const part = (id) => (mains ? 1 : (A[id].pose ? 1 - t : 0) + (Bp[id].pose ? t : 0));   // « pieds » : seulement dans les poses où le pied est couché (wl21 passe sur la pointe, puis à plat)
    const R = RIG; const doux = (v) => (v + Math.hypot(v, 0.004)) / 2; const corps = (i) => qMul(W[i], qConj(R.bw[i].q));
    for (const id of LIMBS) {
      const arm = id[0] === 'a'; const [u, l, e, t] = LB[id]; if (arm ? !mains : !sol.includes(id[1])) continue;
      const bas = () => {   // point le plus bas : [profondeur sous le sol, point]
        if (arm) { const f = qRot(W[e], [0, 1, 0]); return [[P[e], 0.028], [add(P[e], mul(f, 0.085)), 0.02], [add(P[e], mul(f, 0.18)), 0.011]].map(([p, r]) => [r - p[1], p]).reduce((a, b) => (b[0] > a[0] ? b : a)); }
        const a = corps(l), b = corps(e), c = add(P[e], qRot(b, PIVOT)), g = corps(t); let m = [-9];
        for (const [w, v, o] of R.app[id]) { if (!mains && w < 0.6) continue; const p = o ? add(P[t], qRot(g, v)) : add(c, qRot(qSlerp(a, b, w), v)); if (-p[1] > m[0]) m = [-p[1], p]; } return m;
      };
      const orteils = () => { if (!arm) P[t] = add(P[e], qRot(W[e], R.bones[t].t)); };
      const f = part(id); if (!f) continue;
      if (!arm) { P[e] = add(P[e], mul(sub(qRot(corps(l), PIVOT), qRot(corps(e), PIVOT)), f)); orteils(); }
      const v = bas()[0]; if (v < -0.1) continue;
      const d = norm(sub(P[e], P[l])); const genou = arm ? 0 : 1 - sstep(0.4, 0.8, Math.abs(d[1])); let reste = doux(v) * f;
      if (genou > 0) {
        const but = v - reste * genou; const ax = norm(cross(d, [0, 1, 0]), [1, 0, 0]);
        for (let k = 0; k < 5; k++) {
          const [h, p] = bas(); const bras = Math.max(0.1, Math.hypot(p[0] - P[l][0], p[2] - P[l][2])); const q = qAxis(ax, (h - but) / bras);
          P[e] = add(P[l], qRot(q, sub(P[e], P[l]))); for (const i of [l, e, t]) W[i] = qNorm(qMul(q, W[i])); orteils();
        }
        reste *= 1 - genou;
      }
      if (reste > 1e-5) {
        const l1 = arm ? B.upper : B.thigh, l2 = len(sub(P[e], P[l])); const k = ik(P[u], add(P[e], [0, reste, 0]), l1, l2, sub(P[l], P[u]));
        const q1 = qArc(norm(sub(P[l], P[u])), k.d1), q2 = qArc(norm(sub(P[e], P[l])), k.d2);
        W[u] = qNorm(qMul(q1, W[u])); W[l] = qNorm(qMul(q2, W[l])); P[l] = add(P[u], mul(k.d1, l1)); P[e] = add(P[l], mul(k.d2, l2)); orteils();
      }
    }
  }
  /* Entre deux poses : chaque articulation tourne en douceur, puis les mains et les pieds posés
     quelque part sont ramenés exactement sur leur appui. Aucun seuil, donc aucun à-coup. */
  function blend(A, Bp, t) {
    const R = RIG; const W = new Array(NB), P = new Array(NB);
    for (let i = 0; i < NB; i++) {
      const p = R.bones[i].p; const ql = A === Bp ? A.ql[i] : qSlerp(A.ql[i], Bp.ql[i], t);
      if (p < 0) { W[i] = ql; P[i] = A === Bp ? A.hp : lerp(A.hp, Bp.hp, t); } else { W[i] = qNorm(qMul(W[p], ql)); P[i] = add(P[p], qRot(W[p], R.bones[i].t)); }
    }
    if (A !== Bp) {
      let F = null; const J = {};
      for (const id of LIMBS) {
        const arm = id[0] === 'a'; const sfx = id[1]; const [u, l, e, toes] = LB[id];
        const a = A.lim[id], b = Bp.lim[id];
        const mode = a.interp && a.interp === b.interp ? a.interp : null;
        if (a.ik && b.ik && mode !== 'fk') {   // 'fk' : passage d'une pose à l'autre par les angles des articulations (curl : le bras reste, l'avant-bras tourne)
          if (!F) F = frames(W, P);
          let tgt;
          let gp = null;
          if (a.kind === 'grab' && b.kind === 'grab' && a.grab.bone === b.grab.bone) {
            gp = grabPoint({ bone: a.grab.bone, h: a.grab.h + (b.grab.h - a.grab.h) * t, ang: a.grab.ang + (b.grab.ang - a.grab.ang) * t, f: a.grab.f, tilt: (a.grab.tilt || 0) + ((b.grab.tilt || 0) - (a.grab.tilt || 0)) * t }, W, P);
            tgt = gp.wrist;
          } else if (a.kind === 'on' && b.kind === 'on' && a.on[0] === b.on[0] && a.on[2] === b.on[2] && J[a.on[0]]) tgt = onTarget(a.on, lerp(a.on[1] || [0, 0, 0], b.on[1] || [0, 0, 0], t), J, W);
          else if (mode === 'arc') {   // 'arc' : la main tourne autour de l'épaule à distance constante (écartés, élévations : le coude ne plie pas en route)
            const dA = sub(a.tgt, A.P[u]), dB = sub(b.tgt, Bp.P[u]); const la = len(dA), lb = len(dB);
            const na = norm(dA), nb = norm(dB); const c = Math.max(-1, Math.min(1, dot(na, nb))); const om = Math.acos(c);
            const dir = om < 1e-4 ? na : add(mul(na, Math.sin((1 - t) * om) / Math.sin(om)), mul(nb, Math.sin(t * om) / Math.sin(om)));
            tgt = add(P[u], mul(dir, la + (lb - la) * t));
          }
          else if (a.kind === 'atb' && b.kind === 'atb') tgt = toW(arm ? F.C : F.P, lerp(a.atb, b.atb, t));
          else tgt = lerp(a.tgt, b.tgt, t);
          const l1 = arm ? B.upper : B.thigh, l2 = arm ? B.fore : B.shin;
          const root = P[u]; const n = norm(sub(tgt, root), [0, -1, 0]);
          let pole = perp(sub(P[l], root), n); if (len(pole) < 0.004) pole = nlerp(a.pole, b.pole, t);
          const k = ik(root, tgt, l1, l2, pole);
          const q1 = qArc(norm(sub(P[l], root)), k.d1); const d2 = qRot(q1, norm(sub(P[e], P[l]))); const q2 = qArc(d2, k.d2); const q21 = qMul(q2, q1);
          const wToes = toes != null ? qMul(qConj(W[e]), W[toes]) : null;
          W[u] = qNorm(qMul(q1, W[u])); W[l] = qNorm(qMul(q21, W[l]));
          // appui qui ne bouge pas : la main ou le pied garde son orientation dans l'espace ; sinon il suit le membre (pas de vrille)
          W[e] = (a.kind === 'at' && b.kind === 'at' && (len(sub(a.tgt, b.tgt)) < 0.03 || (a.pose && b.pose))) ? qSlerp(A.W[e], Bp.W[e], t) : qNorm(qMul(q21, W[e]));
          if (gp) { const hy = mul(gp.fing, -1); const hz = norm(perp(gp.palm, hy)); W[e] = qNorm(qMul(qMul(qBasis(cross(hy, hz), hy, hz), qConj(R.mb[e])), R.bw[e].q)); }
          P[l] = add(root, mul(k.d1, l1)); P[e] = add(P[l], mul(k.d2, l2));
          if (toes != null) { W[toes] = qNorm(qMul(W[e], wToes)); P[toes] = add(P[e], qRot(W[e], R.bones[toes].t)); }
        }
        if (arm) { J['wrist' + sfx] = P[e]; J['elbow' + sfx] = P[l]; J['sh' + sfx] = P[u]; J['hand' + sfx] = add(P[e], mul(qRot(W[e], [0, 1, 0]), 0.085)); }
        else { J['hip' + sfx] = P[u]; J['knee' + sfx] = P[l]; J['ankle' + sfx] = P[e]; }
      }
    }
    if (A.sol) auSol(W, P, A.sol, A.mains, A.lim, Bp.lim, t);
    return { W, P, sol: A.sol, J: joints(W, P), curl: A === Bp ? A.curl : [A.curl[0] + (Bp.curl[0] - A.curl[0]) * t, A.curl[1] + (Bp.curl[1] - A.curl[1]) * t], grip: { L: (t < 0.5 ? A : Bp).lim.aL.grip, R: (t < 0.5 ? A : Bp).lim.aR.grip } };
  }

  /* ---------- exercices ---------- */
  const EX = new Map();
  /* Clés des muscles dans les exercices -> groupe du modèle (g) ou zone peinte (z). */
  const MG = { quad: 'quadriceps', ham: 'ischios', add: 'adducteurs', abd: 'abducteurs', calf: 'mollets', tib: 'jambiers', glute: 'fessiers', obl: 'obliques', low: 'lombaires',
    lat: 'dorsaux', pec: 'pectoraux', trap: 'trapezes', neck: 'cou', cuff: 'coiffe', delt: 'deltoides', biceps: 'biceps', triceps: 'triceps', forearm: 'avant_bras', serr: 'dentele', abs: 'abdominaux' };
  const MZ = { psoas: 'psoas', pir: 'piriforme', tfl: 'tfl', rhomb: 'rhomboides', deltP: 'deltpost',
    // 0.12.0 : portions de muscle (zones calculées d'après Z-Anatomy, outil worklog-tools/tools/muscles-zones)
    deltA: 'deltant', deltM: 'deltmoy', bicLong: 'biclong', bicCourt: 'biccourt', brach: 'brachial', triLong: 'trilong', triLat: 'trilat', triMed: 'trimed',
    brachio: 'brachiorad', flex: 'flechisseurs', ext: 'extenseurs', pecClav: 'pecclav', pecStern: 'pecstern', pecAbd: 'pecabd',
    trapSup: 'trapsup', trapMoy: 'trapmoy', trapInf: 'trapinf', supra: 'supraep', infra: 'infraep', grandRond: 'grandrond',
    droitFem: 'droitfem', vasteLat: 'vastelat', vasteMed: 'vastemed', bicFem: 'bicfem', semi: 'semis', gastroMed: 'gastromed', gastroLat: 'gastrolat', soleus: 'soleaire', fibul: 'fibulaires',
    moyFess: 'moyfess', grandAdd: 'grandadd', longAdd: 'longadd', gracile: 'gracile', pectine: 'pectine' };
  // Portion -> muscle entier, si l'appareil ne peut pas afficher les portions (trop peu de place pour les couleurs).
  const MZP = { deltA: 'delt', deltM: 'delt', deltP: 'delt', bicLong: 'biceps', bicCourt: 'biceps', brach: 'biceps', triLong: 'triceps', triLat: 'triceps', triMed: 'triceps',
    brachio: 'forearm', flex: 'forearm', ext: 'forearm', pecClav: 'pec', pecStern: 'pec', pecAbd: 'pec', trapSup: 'trap', trapMoy: 'trap', trapInf: 'trap',
    supra: 'cuff', infra: 'cuff', grandRond: 'lat', droitFem: 'quad', vasteLat: 'quad', vasteMed: 'quad', bicFem: 'ham', semi: 'ham',
    gastroMed: 'calf', gastroLat: 'calf', soleus: 'calf', fibul: 'calf', moyFess: 'abd', grandAdd: 'add', longAdd: 'add', gracile: 'add', pectine: 'add' };
  // Langue de l'interface (réglée dans WorkLog › Réglages).
  function EN_UI() { try { return localStorage.getItem('worklog.lang') === 'en'; } catch (e) { return false; } }
  function define(list) { for (const e of list) EX.set(e.id, Object.assign({}, e, { K: null, S: null, fit: null, tint: null })); }
  function ready(ex) {
    if (ex.S) return;
    ex.K = {}; ex.S = {};
    const cotes = ['L', 'R'].filter((s) => Object.values(ex.poses).some((p) => p['l' + s] && p['l' + s].foot >= 50)).join('');   // jambes posées sur le dessus du pied (exercices avec « sol »)
    for (const [k, v0] of Object.entries(ex.poses)) {
      let v = v0;
      if (ex.tendu != null) { v = Object.assign({}, v0); for (const id of ['aL', 'aR']) if (v[id] && v[id].tendu === undefined && !v[id].free) v[id] = Object.assign({}, v[id], { tendu: ex.tendu }); }
      ex.K[k] = prep(v); ex.K[k].sol = ex.sol ? cotes : ''; ex.K[k].mains = ex.sol === true; ex.S[k] = solvePose(ex.K[k]);
    }
    if (ex.interp) for (const S of Object.values(ex.S)) for (const id of ['aL', 'aR']) if (!S.lim[id].interp) S.lim[id].interp = ex.interp;   // mode de passage des bras pour tout l'exercice
  }
  function timeline(ex, time) {
    const seq = ex.seq; let total = 0; for (const s of seq) total += s[1] + s[2];
    let t = (time * (ex.speed || 1)) % total;
    for (let i = 0; i < seq.length; i++) {
      const [k, hold, move] = seq[i];
      if (t < hold) return [ex.S[k], ex.S[k], 0];
      t -= hold;
      if (t < move) { const u = t / move; return [ex.S[k], ex.S[seq[(i + 1) % seq.length][0]], u * u * (3 - 2 * u)]; }
      t -= move;
    }
    return [ex.S[seq[0][0]], ex.S[seq[0][0]], 0];
  }
  function fitOf(ex) {
    if (ex.fit) return ex.fit;
    ready(ex); const pts = []; let wait = false;
    for (const s of Object.values(ex.S)) {
      for (const [n, p] of Object.entries(s.J)) pts.push([p, /^(tip|toe|heel|ball|hand|wrist|top)/.test(n) ? 0.035 : 0.1]);
      for (const pr of ex.props || []) {
        if (pr.type === 'box') for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const sy of [0, 1]) pts.push([add(pr.pos, [sx * pr.size[0] / 2, sy * pr.size[1], sz * pr.size[2] / 2]), 0]);
        if (pr.type === 'dumbbell') pts.push([add(pr.pos, [0.17, 0.05, 0]), 0.05], [add(pr.pos, [-0.17, 0.05, 0]), 0.05]);
        if (pr.type === 'post') pts.push([pr.a, 0.03], [pr.b, 0.03]);
        if (pr.type === 'fn' && !pr.nofit) for (const q of primsOf(pr, s)) {
          if (q.fit) for (const f of q.fit) pts.push([f, 0]);   // points à garder dans le cadre (machines en maillage)
          if (q.k === 'cyl') pts.push([q.a, q.r], [q.b, q.r]); else if (q.k === 'sph') pts.push([q.c, q.r]);
          else if (q.k === 'box') { const ax = [q.x || [1, 0, 0], q.y || [0, 1, 0], q.z || [0, 0, 1]]; for (const sx of [-0.5, 0.5]) for (const sy of [-0.5, 0.5]) for (const sz of [-0.5, 0.5]) pts.push([add(q.c, add(mul(ax[0], sx * q.s[0]), add(mul(ax[1], sy * q.s[1]), mul(ax[2], sz * q.s[2])))), 0]); }
          else if (q.k === 'mesh') {   // maillage : 8 coins de la boîte de la pièce, placée comme au rendu (propParts)
            const m = matGet(q.m); if (!m) { wait = true; continue; }
            const b = q.part ? m.box[q.part] : [m.lo, add(m.lo, m.sc)]; if (!b) continue;
            const sc = typeof q.s === 'number' ? [q.s, q.s, q.s] : (q.s || [1, 1, 1]); const ax = [q.x || [1, 0, 0], q.y || [0, 1, 0], q.z || [0, 0, 1]];
            for (const i of [0, 1]) for (const j of [0, 1]) for (const k of [0, 1]) pts.push([add(q.c, add(mul(ax[0], b[i][0] * sc[0]), add(mul(ax[1], b[j][1] * sc[1]), mul(ax[2], b[k][2] * sc[2])))), 0]);
          }
        }
      }
    }
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const [p, r] of pts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k] - r); hi[k] = Math.max(hi[k], p[k] + r); }
    const c = mul(add(lo, hi), 0.5); let rad = 0;
    for (const [p, r] of pts) rad = Math.max(rad, len(sub(p, c)) + r);
    const fit = { c, rad: Math.max(rad, 0.5) };
    if (!wait) ex.fit = fit;   // maillage pas encore arrivé : recalculé à son arrivée (sinon cadrage trop serré)
    return fit;
  }
  const COL = { prim: [0.400, 0.290, 0.760, 0.95], sec: [0.640, 0.540, 0.950, 0.86], ink: [0.22, 0.15, 0.2],
    wood: [0.905, 0.800, 0.640], woodDark: [0.800, 0.660, 0.450], band: [0.250, 0.640, 0.560], steel: [0.420, 0.400, 0.480] };
  /* Couleur c sur la clé de muscle key (sans L/R : les deux côtés), dans les teintes des groupes (g) et des zones (z). */
  function tintKey(key, c, g, z) {
    const R = RIG; const m = /^(.*?)(L|R)?$/.exec(key); let base = m[1]; const sides = m[2] ? [m[2]] : ['L', 'R'];
    if (MZ[base] && !R.zones.includes(MZ[base]) && MZP[base]) base = MZP[base];   // portions indisponibles : muscle entier
    for (const s of sides) {
      if (MG[base]) { const i = R.groups.findIndex((x) => x.n === MG[base] + '_' + s); if (i >= 0 && !(g[i] === COL.prim)) g[i] = c; }
      else if (MZ[base]) { const zi = 1 + (s === 'L' ? 0 : R.zones.length) + R.zones.indexOf(MZ[base]); if (!(z[zi * 4 + 3] > c[3])) z.set(c, zi * 4); }
    }
  }
  /* Teinte de chaque groupe du modèle et de chaque zone peinte pour un exercice. */
  function tintOf(ex, primOnly) {
    if (ex.tint && !primOnly) return ex.tint;
    const R = RIG; const g = R.groups.map(() => null); const z = new Float32Array((1 + 2 * R.zones.length) * 4);
    for (const [key, lvl] of Object.entries(ex.mus || {})) {
      if (primOnly && lvl !== 1) continue;
      tintKey(key, lvl === 1 ? COL.prim : COL.sec, g, z);
    }
    if (primOnly) return { g, z };
    ex.tint = { g, z }; return ex.tint;
  }

  /* ---------- accessoires ---------- */
  const M = {};
  /* Contexte d'un accessoire dynamique : points nommés (J), repère de chaque main (poignet, centre de la paume,
     doigts, paume, travers de la main) et de chaque os, et petits outils de calcul. */
  function propCtx(s) {
    const hand = (sd) => {
      const q = boneQ('Hand_' + sd, s.W); const fing = norm(qRot(q, [0, -1, 0])); const palm = norm(qRot(q, [0, 0, 1])); const across = norm(cross(fing, palm));
      const wrist = s.P[X['Hand_' + sd]]; const c = add(wrist, mul(fing, 0.075));
      return { wrist, c, fing, palm, across, grip: add(c, mul(palm, 0.028)) };
    };
    const bone = (n) => ({ o: s.P[X[n]], q: boneQ(n, s.W), at: (v) => add(s.P[X[n]], qRot(boneQ(n, s.W), v)), dir: (v) => qRot(boneQ(n, s.W), v) });
    return { J: s.J, hand, bone, add, sub, mul, norm, cross, dot, len, lerp, perp, COL };
  }
  function primsOf(p, s) { try { return p.f(propCtx(s)) || []; } catch (e) { if (window.console) console.warn('WL3D accessoire', e); return []; } }
  function buildProps() {
    // cube unité centré
    const pos = [], nrm = [], idx = [];
    const Fc = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]];
    for (const [n, u, v] of Fc) {
      const b = pos.length / 3;
      for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = add(mul(n, 0.5), add(mul(u, a * 0.5), mul(v, c * 0.5))); pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    M.box = { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx) };
    // cylindre unité : rayon 1, de y = 0 à y = 1, fermé
    const cp = [], cn = [], ci = []; const S = 14;
    for (let j = 0; j <= S; j++) { const a = (2 * PI * j) / S; const x = Math.sin(a), z = Math.cos(a); cp.push(x, 0, z, x, 1, z); cn.push(x, 0, z, x, 0, z); }
    for (let j = 0; j < S; j++) { const a = j * 2; ci.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    for (const y of [0, 1]) {
      const c = cp.length / 3; cp.push(0, y, 0); cn.push(0, y ? 1 : -1, 0);
      for (let j = 0; j <= S; j++) { const a = (2 * PI * j) / S; cp.push(Math.sin(a), y, Math.cos(a)); cn.push(0, y ? 1 : -1, 0); }
      for (let j = 0; j < S; j++) { if (y) ci.push(c, c + 1 + j, c + 2 + j); else ci.push(c, c + 2 + j, c + 1 + j); }
    }
    M.cyl = { pos: new Float32Array(cp), nrm: new Float32Array(cn), idx: new Uint16Array(ci) };
    // sphère unité (ballon, boule de kettlebell, poulies)
    const sp = [], sn = [], si = []; const SU = 18, SV = 12;
    for (let i = 0; i <= SV; i++) for (let j = 0; j <= SU; j++) { const th = PI * i / SV, ph = 2 * PI * j / SU; const v = [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)]; sp.push(v[0], v[1], v[2]); sn.push(v[0], v[1], v[2]); }
    for (let i = 0; i < SV; i++) for (let j = 0; j < SU; j++) { const a = i * (SU + 1) + j, b = a + SU + 1; si.push(a, b, a + 1, a + 1, b, b + 1); }
    M.sph = { pos: new Float32Array(sp), nrm: new Float32Array(sn), idx: new Uint16Array(si) };
    for (const m of Object.values(M)) fixWinding(m);
  }
  function fixWinding(m) {   // faces vers l'extérieur
    let vol = 0; const p = m.pos; const ix = m.idx;
    for (let i = 0; i < ix.length; i += 3) {
      const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
      vol += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
    }
    if (vol < 0) for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  }
  function propParts(props, J, s) {
    const out = [];
    const cyl = (a, b, r, col) => {
      const d = sub(b, a); const l = len(d); if (l < 1e-4) return;
      const y = mul(d, 1 / l); const x = norm(perp(Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], y)); const z = cross(x, y);
      out.push({ mesh: M.cyl, model: mFrame(a, x, y, z, [r, l, r]), base: col });
    };
    const pt = (v) => (typeof v === 'string' ? J[v] : v);
    for (const p of props || []) {
      if (p.type === 'box') out.push({ mesh: M.box, model: mFrame(add(p.pos, [0, p.size[1] / 2, 0]), [1, 0, 0], [0, 1, 0], [0, 0, 1], p.size), base: p.col || COL.wood });
      else if (p.type === 'stick') {   // bâton tenu par les deux mains, qui dépasse de chaque côté
        const a = pt(p.a), b = pt(p.b); const d = norm(sub(b, a)); const ext = p.ext || [0.15, 0.15];
        cyl(sub(a, mul(d, ext[0])), add(b, mul(d, ext[1])), p.r || 0.014, p.col || COL.woodDark);
      } else if (p.type === 'band') cyl(pt(p.a), pt(p.b), 0.009, COL.band);   // élastique entre un point fixe et la main
      else if (p.type === 'fn' && s) {   // matériel qui suit le mouvement (barre, haltères, câbles, machines) : décrit par une fonction
        for (const q of primsOf(p, s)) {
          if (q.hide) continue;   // pièce invisible : sert seulement aux contrôles (volume d'un coussin, d'un siège…)
          if (q.k === 'mesh') { const sc = typeof q.s === 'number' ? [q.s, q.s, q.s] : (q.s || [1, 1, 1]); out.push({ mat: q.m, part: q.part || null, tint: q.tint || null, model: mFrame(q.c, q.x || [1, 0, 0], q.y || [0, 1, 0], q.z || [0, 0, 1], sc), flip: sc[0] * sc[1] * sc[2] < 0 }); continue; }
          if (q.k === 'cyl') cyl(q.a, q.b, q.r, q.col || COL.steel);
          else if (q.k === 'sph') out.push({ mesh: M.sph, model: mFrame(q.c, [1, 0, 0], [0, 1, 0], [0, 0, 1], [q.r, q.r, q.r]), base: q.col || COL.steel });
          else if (q.k === 'box') out.push({ mesh: M.box, model: mFrame(q.c, q.x || [1, 0, 0], q.y || [0, 1, 0], q.z || [0, 0, 1], q.s), base: q.col || COL.steel });
        }
      }
      else if (p.type === 'post') cyl(p.a, p.b, p.r || 0.03, COL.steel);
      else if (p.type === 'dumbbell') {   // haltère posé, manche le long de X
        const c = p.pos; const r = p.r || 0.07; const hw = 0.11;
        cyl([c[0] - hw, r, c[2]], [c[0] + hw, r, c[2]], 0.016, COL.steel);
        cyl([c[0] - hw - 0.06, r, c[2]], [c[0] - hw, r, c[2]], r, COL.steel); cyl([c[0] + hw, r, c[2]], [c[0] + hw + 0.06, r, c[2]], r, COL.steel);
      }
    }
    return out;
  }


  /* ---------- matériel en maillage (models/mat/<nom>.bin, voir CREDITS.txt) ----------
     En-tête JSON { nv, ni, lo, hi, parts:{ pièce:[[v0, nv, i0, ni]…] }, views } puis positions u16x3, normales i8x4, couleurs u8x4, indices u16. */
  const MAT = {};
  /* Auteur et licence d'un modèle de machine d'origine extérieure, affichés sous l'animation (titre, auteur, licence).
     0.13.0 : vide, toutes les machines sont dessinées pour WorkLog. */
  const MAT_SRC = {};
  function matCredit(ex) {
    ready(ex); const seen = new Set(), out = []; const s = Object.values(ex.S)[0];
    for (const pr of ex.props || []) if (pr.type === 'fn') for (const q of primsOf(pr, s)) if (q.k === 'mesh' && MAT_SRC[q.m]) {
      const [t, a, l] = MAT_SRC[q.m]; const txt = (EN_UI() ? `“${t}” by ${a}` : `« ${t} » par ${a}`) + (l ? ', ' + l : '');
      if (!seen.has(txt)) { seen.add(txt); out.push(txt); }
    }
    return out.length ? (EN_UI() ? 'Equipment: ' : 'Matériel : ') + out.join(' ; ') + '.' : '';
  }
  function parseMat(buf) {
    const dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x544d4c57) throw new Error('fichier matériel inattendu');
    const hl = dv.getUint32(4, true); const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hl)));
    const base = 8 + hl; const v = (k, T, n) => new T(buf, base + head.views[k][0], n);
    const m = { head, parts: head.parts, lo: head.lo, sc: sub(head.hi, head.lo), pos: v('pos', Uint16Array, head.nv * 3), nrm: v('nrm', Int8Array, head.nv * 4), col: v('col', Uint8Array, head.nv * 4), idx: v('idx', Uint16Array, head.ni) };
    m.box = {};   // boîte de chaque pièce (repère du modèle), pour le cadrage (fitOf)
    for (const [k, ch] of Object.entries(head.parts)) {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (const [v0, nv] of ch) for (let i = v0 * 3; i < (v0 + nv) * 3; i++) { const c = i % 3, x = m.lo[c] + m.pos[i] / 65535 * m.sc[c]; lo[c] = Math.min(lo[c], x); hi[c] = Math.max(hi[c], x); }
      m.box[k] = [lo, hi];
    }
    return m;
  }
  function matGet(name) {
    let m = MAT[name];
    if (!m) {
      m = MAT[name] = { st: 'wait' };
      fetch('models/mat/' + name + '.bin').then((r) => { if (!r.ok) throw new Error(name + ' ' + r.status); return r.arrayBuffer(); })
        .then((buf) => { Object.assign(m, parseMat(buf)); m.st = 'ok'; kick(); })
        .catch((e) => { setTimeout(() => { delete MAT[name]; kick(); }, 3000); if (window.console) console.warn('WL3D matériel', e); });   // réseau coupé un instant : nouvel essai, sinon la machine manquait jusqu'à la fermeture de l'app
    }
    if (m.st !== 'ok') return null;
    if (!m.vb && GL) {
      const gl = GL.gl; const buf = (t, d) => { const b = gl.createBuffer(); gl.bindBuffer(t, b); gl.bufferData(t, d, gl.STATIC_DRAW); return b; };
      m.vb = { pos: buf(gl.ARRAY_BUFFER, m.pos), nrm: buf(gl.ARRAY_BUFFER, m.nrm), col: buf(gl.ARRAY_BUFFER, m.col), idx: buf(gl.ELEMENT_ARRAY_BUFFER, m.idx) };
    }
    return m;
  }

  /* ---------- rendu ---------- */
  const VS_BODY = 'attribute vec3 aP;attribute vec3 aN;attribute vec2 aU;attribute vec4 aJ;attribute vec4 aW;attribute vec4 aZ;attribute vec3 aH;'
    + 'uniform mat4 uVP;uniform vec4 uB[52];uniform vec3 uLo;uniform vec3 uSc;uniform vec4 uZc[NZC];uniform float uOut;uniform mediump vec3 uCam;'
    + 'uniform vec3 uHO[2];uniform vec3 uHU[2];uniform vec3 uHV[2];uniform vec2 uCurl;uniform vec4 uHC[3];'
    + 'void rt(inout float a,inout float b,inout float na,inout float nb,float pa,float pb,float t){float c=cos(t),s=sin(t);float da=a-pa,db=b-pb;a=pa+da*c-db*s;b=pb+da*s+db*c;float x=na*c-nb*s;nb=na*s+nb*c;na=x;}'
    + 'varying vec3 vN;varying vec3 vW;varying vec2 vU;varying vec4 vZ;varying float vH;'
    + 'float hb(float j,float w){return (abs(j-13.0)<0.5||abs(j-17.0)<0.5)?w:0.0;}'
    + 'void main(){vec3 p=aP*uSc+uLo;vec3 nr=aN;vH=hb(aJ.x,aW.x)+hb(aJ.y,aW.y)+hb(aJ.z,aW.z)+hb(aJ.w,aW.w);'
    + 'float sd=aH.x*255.0;if(sd>0.5){bool r=sd>1.5;vec3 o=r?uHO[1]:uHO[0];vec3 U=r?uHU[1]:uHU[0];vec3 V=r?uHV[1]:uHV[0];vec3 N=vec3(0.0,-1.0,0.0);float c=r?uCurl.y:uCurl.x;'
    + 'if(c>0.001){vec3 d=p-o;float u=dot(d,U),v=dot(d,V),n=dot(d,N),nu=dot(nr,U),nv=dot(nr,V),nn=dot(nr,N);float fw=aH.y,tw=aH.z;vec4 J=uHC[0];vec4 A=uHC[1];vec4 T=uHC[2];'
    + 'rt(u,n,nu,nn,J.z,J.w,A.z*c*smoothstep(J.z-0.008,J.z+0.006,u)*fw);rt(u,n,nu,nn,J.y,J.w,A.y*c*smoothstep(J.y-0.008,J.y+0.006,u)*fw);rt(u,n,nu,nn,J.x,J.w,A.x*c*smoothstep(J.x-0.010,J.x+0.006,u)*fw);'
    + 'if(tw>0.0){rt(v,n,nv,nn,T.y,T.z,A.w*c*tw);float a=-T.w*c*tw;rt(u,v,nu,nv,T.x,T.y,a);}'
    + 'p=o+U*u+V*v+N*n;nr=U*nu+V*nv+N*nn;}}'
    + 'int i0=int(aJ.x+0.5)*2;int i1=int(aJ.y+0.5)*2;int i2=int(aJ.z+0.5)*2;int i3=int(aJ.w+0.5)*2;'
    + 'vec4 r0=uB[i0];vec4 r1=uB[i1];vec4 r2=uB[i2];vec4 r3=uB[i3];'
    + 'float s1=dot(r0,r1)<0.0?-1.0:1.0;float s2=dot(r0,r2)<0.0?-1.0:1.0;float s3=dot(r0,r3)<0.0?-1.0:1.0;'
    + 'vec4 r=aW.x*r0+aW.y*s1*r1+aW.z*s2*r2+aW.w*s3*r3;'
    + 'vec4 d=aW.x*uB[i0+1]+aW.y*s1*uB[i1+1]+aW.z*s2*uB[i2+1]+aW.w*s3*uB[i3+1];'
    + 'float l=length(r);r/=l;d/=l;'
    + 'vec3 op=p+2.0*cross(r.xyz,cross(r.xyz,p)+r.w*p)+2.0*(r.w*d.xyz-d.w*r.xyz+cross(r.xyz,d.xyz));'
    + 'vec3 on=nr+2.0*cross(r.xyz,cross(r.xyz,nr)+r.w*nr);'
    + 'vec3 n=normalize(on);op+=n*uOut;if(uOut>0.0){op+=normalize(op-uCam)*uOut*4.0;}'
    + 'vN=n;vW=op;vU=aU;vec4 zc=uZc[int(aZ.x*255.0+0.5)];vec4 zp=uZc[int(aZ.z*255.0+0.5)];float z1=zc.a*aZ.y,z2=zp.a*aZ.w;vZ=z2>z1?vec4(zp.rgb,1.0)*(step(0.01,zp.a)*aZ.w):vec4(zc.rgb,1.0)*(step(0.01,zc.a)*aZ.y);gl_Position=uVP*vec4(op,1.0);}';
  const FS_BODY = 'precision mediump float;varying vec3 vN;varying vec3 vW;varying vec2 vU;varying vec4 vZ;varying float vH;'
    + 'uniform sampler2D uTex;uniform vec4 uTint;uniform vec3 uL;uniform mediump vec3 uCam;uniform float uMode;uniform vec4 uFlat;'
    + 'void main(){if(uMode>2.5){if(uMode>3.5&&vH<0.5)discard;gl_FragColor=vec4(step(0.5,vH),0.0,0.0,1.0);return;}if(uMode>1.5){float m=max(step(0.01,uTint.a),step(0.3,vZ.a));gl_FragColor=vec4(m,0.0,0.0,1.0);return;}if(uMode>0.5){gl_FragColor=uFlat;return;}'
    + 'vec3 tex=texture2D(uTex,vU).rgb;float lum=dot(tex,vec3(0.3,0.5,0.2));float k=0.5+0.8*lum;'
    + 'vec3 col=mix(tex,uTint.rgb*k,uTint.a);col=mix(col,vZ.rgb/max(vZ.a,0.001)*k,smoothstep(0.05,0.6,vZ.a)*0.9);'
    + 'vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;vec3 v=normalize(uCam-vW);float nl=dot(n,uL)*0.5+0.5;float hemi=n.y*0.5+0.5;'
    + 'float rim=pow(1.0-max(dot(n,v),0.0),2.4);'
    + 'vec3 c=col*(0.50+0.50*nl*nl+0.10*hemi);c=mix(c,col*0.50,rim*0.55);'
    + 'c+=vec3(pow(max(dot(n,normalize(uL+v)),0.0),26.0)*0.10);gl_FragColor=vec4(c,1.0);}';
  const VS_PROP = 'attribute vec3 aP;attribute vec3 aN;uniform mat4 uVP;uniform mat4 uM;uniform float uOut;uniform mediump vec3 uCam;varying vec3 vN;varying vec3 vW;'
    + 'void main(){vec3 n=normalize(mat3(uM)*aN);vec4 w=uM*vec4(aP,1.0);w.xyz+=n*uOut;if(uOut>0.0){w.xyz+=normalize(w.xyz-uCam)*uOut*4.0;}vN=n;vW=w.xyz;gl_Position=uVP*w;}';
  const FS_PROP = 'precision mediump float;varying vec3 vN;varying vec3 vW;uniform vec3 uBase;uniform vec3 uL;uniform mediump vec3 uCam;uniform float uMode;uniform vec4 uFlat;'
    + 'void main(){if(uMode>0.5){gl_FragColor=uFlat;return;}vec3 n=normalize(vN);vec3 v=normalize(uCam-vW);float nl=dot(n,uL)*0.5+0.5;'
    + 'vec3 c=uBase*(0.58+0.40*nl*nl+0.08*(n.y*0.5+0.5));c=mix(c,uBase*0.6,pow(1.0-max(dot(n,v),0.0),2.2)*0.45);gl_FragColor=vec4(c,1.0);}';

  const VS_MESH = 'attribute vec3 aP;attribute vec3 aN;attribute vec3 aC;uniform mat4 uVP;uniform mat4 uM;uniform vec3 uLo;uniform vec3 uSc;uniform float uOut;uniform mediump vec3 uCam;varying vec3 vN;varying vec3 vW;varying vec3 vC;'
    + 'void main(){vec3 p=aP*uSc+uLo;vec3 n=normalize(mat3(uM)*aN);vec4 w=uM*vec4(p,1.0);w.xyz+=n*uOut;if(uOut>0.0){w.xyz+=normalize(w.xyz-uCam)*uOut*4.0;}vN=n;vW=w.xyz;vC=aC;gl_Position=uVP*w;}';
  const FS_MESH = 'precision mediump float;varying vec3 vN;varying vec3 vW;varying vec3 vC;uniform vec3 uL;uniform mediump vec3 uCam;uniform float uMode;uniform vec4 uFlat;uniform vec3 uTn;'
    + 'void main(){if(uMode>0.5){gl_FragColor=uFlat;return;}vec3 C=vC*uTn;vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;vec3 v=normalize(uCam-vW);float nl=dot(n,uL)*0.5+0.5;'
    + 'vec3 c=C*(0.55+0.45*nl*nl+0.08*(n.y*0.5+0.5));c=mix(c,C*0.6,pow(1.0-max(dot(n,v),0.0),2.4)*0.35);c+=vec3(pow(max(dot(n,normalize(uL+v)),0.0),30.0)*0.08);gl_FragColor=vec4(c,1.0);}';
  let GL = null;   // { canvas, gl, body, prop, mesh }
  let ASSET = null;   // promesse du chargement ; 'ok' ou 'ko' une fois réglé
  let state = 'wait';
  function program(gl, vs, fs, attrs, unis) {
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const loc = {}; unis.forEach((n) => { loc[n] = gl.getUniformLocation(p, n); });
    return { p, loc };
  }
  function initGL(img) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 2;
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true });
    if (!gl) throw new Error('WebGL indisponible');
    // 0.12.0 : une couleur par zone et par côté. Environ 70 emplacements pris par le reste du shader ;
    // si l'appareil n'en a pas assez, on garde les 5 zones d'origine (les portions colorent le muscle entier).
    const R0 = RIG; const NZ = R0.zones.length;
    if (NZ > 5 && gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS) < 72 + 1 + 2 * NZ) {
      const z = new Uint8Array(R0.zone); for (let i = 0; i < z.length; i += 4) { if (z[i] >= 1 + NZ) z[i] = z[i] - NZ + 5; else if (z[i] > 5) { z[i] = 0; z[i + 1] = 0; } z[i + 2] = 0; z[i + 3] = 0; }
      R0.zone = z; R0.zones = R0.zones.slice(0, 5);
    }
    const body = program(gl, VS_BODY.replace('NZC', String(1 + 2 * R0.zones.length)), FS_BODY, ['aP', 'aN', 'aU', 'aJ', 'aW', 'aZ', 'aH'], ['uHO', 'uHU', 'uHV', 'uCurl', 'uHC', 'uVP', 'uB', 'uLo', 'uSc', 'uZc', 'uOut', 'uCam', 'uTex', 'uTint', 'uL', 'uMode', 'uFlat']);
    const prop = program(gl, VS_PROP, FS_PROP, ['aP', 'aN'], ['uVP', 'uM', 'uOut', 'uCam', 'uBase', 'uL', 'uMode', 'uFlat']);
    const mesh = program(gl, VS_MESH, FS_MESH, ['aP', 'aN', 'aC'], ['uVP', 'uM', 'uLo', 'uSc', 'uOut', 'uCam', 'uL', 'uMode', 'uFlat', 'uTn']);
    const R = RIG; const buf = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; };
    R.vb = { pos: buf(gl.ARRAY_BUFFER, R.pos), nrm: buf(gl.ARRAY_BUFFER, R.nrm), uv: buf(gl.ARRAY_BUFFER, R.uv), jnt: buf(gl.ARRAY_BUFFER, R.jnt), wgt: buf(gl.ARRAY_BUFFER, R.wgt), wgt2: { L: buf(gl.ARRAY_BUFFER, R.wgt2.L), R: buf(gl.ARRAY_BUFFER, R.wgt2.R), LR: buf(gl.ARRAY_BUFFER, R.wgt2.LR) }, zone: buf(gl.ARRAY_BUFFER, R.zone), hand: buf(gl.ARRAY_BUFFER, R.hd), idx: buf(gl.ELEMENT_ARRAY_BUFFER, R.idx) };
    buildProps();
    for (const m of Object.values(M)) { m.vp = buf(gl.ARRAY_BUFFER, m.pos); m.vn = buf(gl.ARRAY_BUFFER, m.nrm); m.vi = buf(gl.ELEMENT_ARRAY_BUFFER, m.idx); }
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); state = 'ko'; });
    GL = { canvas, gl, body, prop, mesh, tex, bones: new Float32Array(52 * 4) };
  }
  function load() {
    if (ASSET) return ASSET;
    ASSET = Promise.all([
      fetch('models/mannequin.bin').then((r) => { if (!r.ok) throw new Error('mannequin.bin ' + r.status); return r.arrayBuffer(); }),
      new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('mannequin-peau.jpg')); im.src = 'models/mannequin-peau.jpg'; }),
    ]).then(([buf, img]) => { RIG = parseRig(buf); initGL(img); state = 'ok'; kick(); return true; })
      .catch((e) => { state = 'ko'; views.forEach((v) => v.canvas.classList.add('ko')); if (window.console) console.warn('WL3D', e); return false; });
    return ASSET;
  }
  function drawScene(ex, time, cam, w, h, thick, mask) {
    const g = GL; const gl = g.gl; const R = RIG;
    ready(ex);
    const [sa, sb, t] = timeline(ex, time);
    const s = blend(sa, sb, t);
    const fit = fitOf(ex);
    const fov = 26 * D2R; const asp = w / h;
    const dist = fit.rad / Math.sin(Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * asp)) / 2);
    const cy = Math.cos(cam.pitch), sy = Math.sin(cam.pitch);
    const eye = add(fit.c, [Math.sin(cam.yaw) * cy * dist, sy * dist, Math.cos(cam.yaw) * cy * dist]);
    const view = mLook(eye, fit.c, [0, 1, 0]);
    const vp = mMul(mPersp(fov, asp, Math.max(0.05, dist - fit.rad * 1.6), dist + fit.rad * 1.6), view);
    const right = [view[0], view[4], view[8]], up = [view[1], view[5], view[9]], back = [view[2], view[6], view[10]];
    const light = norm(add(add(mul(right, -0.5), mul(up, 0.72)), mul(back, 0.62)));
    // os : rotation et translation qui amènent le repos sur la pose, en quaternion dual (partie réelle, partie duale)
    const bm = g.bones;
    for (let i = 0; i < NB; i++) {
      const q = qMul(s.W[i], qConj(R.bw[i].q)); const tr = sub(s.P[i], qRot(q, R.bw[i].p));
      const dq = qMul([tr[0], tr[1], tr[2], 0], q); const o = i * 8;
      bm[o] = q[0]; bm[o + 1] = q[1]; bm[o + 2] = q[2]; bm[o + 3] = q[3];
      bm[o + 4] = dq[0] * 0.5; bm[o + 5] = dq[1] * 0.5; bm[o + 6] = dq[2] * 0.5; bm[o + 7] = dq[3] * 0.5;
    }
    gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.enable(gl.CULL_FACE);
    const tint = mask ? tintOf(ex, true) : tintOf(ex);
    // --- corps
    let L = g.body.loc; gl.useProgram(g.body.p);
    for (let i = 0; i < 7; i++) gl.enableVertexAttribArray(i);
    const vb = R.vb;
    gl.bindBuffer(gl.ARRAY_BUFFER, vb.pos); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb.nrm); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb.uv); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_SHORT, true, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb.jnt); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb.wgt2[s.sol] || vb.wgt); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb.zone); gl.vertexAttribPointer(5, 4, gl.UNSIGNED_BYTE, true, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb.hand); gl.vertexAttribPointer(6, 3, gl.UNSIGNED_BYTE, true, 4, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, vb.idx);
    gl.uniformMatrix4fv(L.uVP, false, vp); gl.uniform4fv(L.uB, bm); gl.uniform3fv(L.uCam, eye); gl.uniform3fv(L.uL, light);
    gl.uniform3fv(L.uHO, [...R.hf[0].o, ...R.hf[1].o]); gl.uniform3fv(L.uHU, [...R.hf[0].U, ...R.hf[1].U]); gl.uniform3fv(L.uHV, [...R.hf[0].V, ...R.hf[1].V]); gl.uniform2f(L.uCurl, s.curl ? s.curl[0] : 0, s.curl ? s.curl[1] : 0);
    gl.uniform4fv(L.uHC, [HC.mcp, HC.pip, HC.dip, HC.pn, HC.a[0] * D2R, HC.a[1] * D2R, HC.a[2] * D2R, HC.ta * D2R, HC.tu, HC.tv, HC.tn, HC.tb * D2R]);
    const hd = R.head; gl.uniform3fv(L.uLo, hd.lo); gl.uniform3f(L.uSc, hd.hi[0] - hd.lo[0], hd.hi[1] - hd.lo[1], hd.hi[2] - hd.lo[2]);
    gl.uniform4fv(L.uZc, tint.z); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, g.tex); gl.uniform1i(L.uTex, 0);
    gl.uniform1f(L.uOut, 0); gl.uniform1f(L.uMode, mask ? (mask === true ? 2 : mask) : 0); gl.cullFace(gl.BACK);
    for (let i = 0; i < R.groups.length; i++) {
      const gr = R.groups[i]; const c = tint.g[i];
      if (c) gl.uniform4fv(L.uTint, c); else gl.uniform4f(L.uTint, 0, 0, 0, 0);
      gl.drawElements(gl.TRIANGLES, gr.ic, gl.UNSIGNED_SHORT, gr.i0 * 2);
    }
    if (thick > 0) {   // fin contour
      gl.cullFace(gl.FRONT); gl.uniform1f(L.uMode, 1); gl.uniform4f(L.uFlat, COL.ink[0], COL.ink[1], COL.ink[2], 1); gl.uniform1f(L.uOut, dist * thick);
      gl.drawElements(gl.TRIANGLES, R.ni, gl.UNSIGNED_SHORT, 0);
    }
    for (let i = 2; i < 7; i++) gl.disableVertexAttribArray(i);
    // --- accessoires
    const all = propParts(ex.props, s.J, s); const parts = all.filter((p) => !p.mat); const mats = all.filter((p) => p.mat);
    if (mats.length) {   // matériel en maillage (couleurs par sommet), sans contour : les arêtes vives suffisent
      L = g.mesh.loc; gl.useProgram(g.mesh.p); gl.enableVertexAttribArray(2);
      gl.uniformMatrix4fv(L.uVP, false, vp); gl.uniform3fv(L.uCam, eye); gl.uniform3fv(L.uL, light); gl.uniform1f(L.uOut, 0); gl.uniform1f(L.uMode, 0);
      gl.disable(gl.CULL_FACE);
      for (const p of mats) {
        const m = matGet(p.mat); if (!m || !m.vb) continue;
        gl.bindBuffer(gl.ARRAY_BUFFER, m.vb.pos); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.vb.nrm); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.vb.col); gl.vertexAttribPointer(2, 3, gl.UNSIGNED_BYTE, true, 4, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.vb.idx);
        gl.uniform3fv(L.uLo, m.lo); gl.uniform3fv(L.uSc, m.sc); gl.uniformMatrix4fv(L.uM, false, p.model); gl.uniform3fv(L.uTn, p.tint || [1, 1, 1]);
        const list = p.part ? (m.parts[p.part] || []) : [].concat(...Object.values(m.parts));
        for (const [v0, , i0, ni] of list) {   // chaque morceau a ses propres sommets (indices < 65536)
          gl.bindBuffer(gl.ARRAY_BUFFER, m.vb.pos); gl.vertexAttribPointer(0, 3, gl.UNSIGNED_SHORT, true, 0, v0 * 6);
          gl.bindBuffer(gl.ARRAY_BUFFER, m.vb.nrm); gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, v0 * 4);
          gl.bindBuffer(gl.ARRAY_BUFFER, m.vb.col); gl.vertexAttribPointer(2, 3, gl.UNSIGNED_BYTE, true, 4, v0 * 4);
          gl.drawElements(gl.TRIANGLES, ni, gl.UNSIGNED_SHORT, i0 * 2);
        }
      }
      gl.disableVertexAttribArray(2); gl.enable(gl.CULL_FACE);
    }
    if (parts.length) {
      L = g.prop.loc; gl.useProgram(g.prop.p);
      gl.uniformMatrix4fv(L.uVP, false, vp); gl.uniform3fv(L.uCam, eye); gl.uniform3fv(L.uL, light);
      for (const pass of [0, 1]) {
        gl.cullFace(pass ? gl.FRONT : gl.BACK); gl.uniform1f(L.uMode, pass); gl.uniform1f(L.uOut, pass ? dist * Math.max(thick, 0.0012) : 0);
        if (pass) gl.uniform4f(L.uFlat, COL.ink[0], COL.ink[1], COL.ink[2], 1);
        for (const p of parts) {
          gl.bindBuffer(gl.ARRAY_BUFFER, p.mesh.vp); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ARRAY_BUFFER, p.mesh.vn); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.mesh.vi);
          gl.uniformMatrix4fv(L.uM, false, p.model); if (!pass) gl.uniform3fv(L.uBase, p.base);
          gl.drawElements(gl.TRIANGLES, p.mesh.idx.length, gl.UNSIGNED_SHORT, 0);
        }
      }
    }
    gl.cullFace(gl.BACK); gl.disable(gl.SCISSOR_TEST);
  }

  /* ---------- vues : chaque vue est un <canvas> 2D qui reçoit l'image du rendu commun ---------- */
  const views = new Set(); let raf = 0; const T0ms = performance.now();
  function ensureSize(px) {
    const g = GL; const need = Math.min(2048, Math.max(px, 64));
    if (g.canvas.width < need) { g.canvas.width = g.canvas.height = Math.min(2048, Math.ceil(need / 256) * 256); }
  }
  function paint(v, now) {
    const c = v.canvas; const dpr = Math.min(window.devicePixelRatio || 1, 3);
    let w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (!w || !h) return;
    const mx = Math.max(w, h); if (mx > 1400) { w = Math.round(w * 1400 / mx); h = Math.round(h * 1400 / mx); }
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    if (v.goal) {   // vue anatomie : rotation douce vers la face demandée
      const dy = v.goal[0] - v.cam.yaw, dp = v.goal[1] - v.cam.pitch;
      if (Math.abs(dy) + Math.abs(dp) < 0.003) { v.cam.yaw = v.goal[0]; v.cam.pitch = v.goal[1]; v.goal = null; } else { v.cam.yaw += dy * 0.16; v.cam.pitch += dp * 0.16; }
    }
    const pk = v.cam.yaw + ',' + v.cam.pitch + ',' + w + ',' + h;
    if (v.still && v.pk === pk) return;   // vue immobile : redessinée seulement si l'angle, la taille ou les couleurs changent
    v.pk = pk;
    ensureSize(Math.max(w, h));
    const time = v.fixed != null ? v.fixed : (now - T0ms) / 1000;
    drawScene(v.ex, time, v.cam, w, h, c.clientWidth < 200 ? 0.0022 : 0.0009);
    const ctx = v.ctx; ctx.clearRect(0, 0, w, h);
    ctx.drawImage(GL.canvas, 0, GL.canvas.height - h, w, h, 0, 0, w, h);
    if (!v.shown) { v.shown = true; c.classList.add('ready'); }
  }
  function loop(now) {
    raf = 0;
    if (state === 'ko') { views.clear(); return; }
    let alive = false;
    for (const v of [...views]) {
      if (!v.canvas.isConnected) { if (v.seen || now - v.born > 4000) { views.delete(v); continue; } alive = true; continue; }
      v.seen = true;
      if (!v.on) continue;
      alive = true;
      if (state !== 'ok') continue;
      if (v.thumb && now - v.last < 45) continue;
      v.last = now;
      try { paint(v, now); } catch (e) { views.delete(v); if (window.console) console.warn('WL3D', e); }
    }
    if (alive && views.size) raf = requestAnimationFrame(loop);
  }
  const kick = () => { if (!raf && views.size) raf = requestAnimationFrame(loop); };
  let io = null;
  /* Crée la vue d'un exercice. opts.thumb : vignette (angle fixe) ; sinon grande vue qu'on fait tourner au doigt. */
  function view(id, opts) {
    const ex = typeof id === 'object' ? id : EX.get(id); if (!ex || state === 'ko') return null;
    try { const t = document.createElement('canvas'); if (!window.WebGLRenderingContext || !t.getContext) return null; } catch (e) { return null; }
    load();
    opts = opts || {};
    const canvas = document.createElement('canvas');
    canvas.className = 'm3d' + (opts.thumb ? ' m3d-thumb' : '') + (opts.cls ? ' ' + opts.cls : '');
    const en = EN_UI();
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', (opts.thumb ? (en ? 'Animation: ' : 'Animation : ') : (en ? '3D animation, turn it with your finger: ' : 'Animation en 3D, à faire tourner au doigt : ')) + (en && ex.en ? ex.en : ex.name));
    const c0 = ex.cam || {};
    const v = { canvas, ctx: canvas.getContext('2d'), ex, thumb: !!opts.thumb, on: !opts.thumb, last: 0, seen: false, shown: false, born: performance.now(), fixed: opts.time,
      cam: { yaw: (c0.yaw == null ? 60 : c0.yaw) * D2R, pitch: (c0.pitch == null ? 14 : c0.pitch) * D2R } };
    // Vignette hors de l'écran : l'image du canvas est libérée (largeur 0) et redessinée en revenant.
    canvas._play = (on) => { v.on = !!on; if (on) kick(); else if (v.thumb) { canvas.width = 0; canvas.height = 0; } };
    canvas._view = v;
    if (!opts.thumb) {
      let drag = null;
      canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; try { canvas.setPointerCapture(e.pointerId); } catch (er) { /* ignoré */ } canvas.classList.add('drag'); });
      canvas.addEventListener('pointermove', (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        // gauche-droite : tour complet ; haut-bas : du dessus jusqu'au dessous du mannequin
        v.cam.yaw -= (e.clientX - drag.x) * 0.011; v.cam.pitch = clamp(v.cam.pitch + (e.clientY - drag.y) * 0.010, -1.5, 1.5);
        drag.x = e.clientX; drag.y = e.clientY; e.preventDefault();
      });
      const end = (e) => { if (drag && e.pointerId === drag.id) { drag = null; canvas.classList.remove('drag'); } };
      canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
      canvas.addEventListener('click', (e) => e.stopPropagation());
      canvas.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });
    } else if ('IntersectionObserver' in window) {
      if (!io) io = new IntersectionObserver((ents) => ents.forEach((en) => en.target._play && en.target._play(en.isIntersecting)), { rootMargin: '40px 0px' });
      io.observe(canvas);
    } else v.on = true;
    views.add(v); kick();
    return canvas;
  }

  /* 0.14.0 : vue « anatomie » (écran Anatomie). Mannequin debout immobile, bras un peu écartés, sans matériel.
     opts.keys : clés de muscle qu'on peut toucher, les portions avant le muscle entier ; opts.onPick(clé ou null).
     canvas._colors({ clé: [r, g, b, a] }) : couleur par clé (sans L/R : les deux côtés) ; canvas._face('front' | 'back'). */
  function anat(opts) {
    opts = opts || {};
    const arm = (s) => ({ db: [s * 0.30, -1, 0.02], eb: [s * 0.24, -1, 0.10], hand: { db: [s * 0.22, -1, 0.10], nb: [0, 0.1, 1] } });
    const ex = { id: '_anat', name: '', mus: {}, props: [], cam: { yaw: 0, pitch: 8 }, seq: [['a', 1, 0]], K: null, S: null, fit: null, tint: null,
      poses: { a: { pelvis: [0, 0.93, 0], lL: { at: [0.11, 0.10, 0.0], foot: 'flat' }, lR: { at: [-0.11, 0.10, 0.0], foot: 'flat' }, aL: arm(1), aR: arm(-1) } } };
    const canvas = view(ex, { cls: 'm3d-anat', time: 0 }); if (!canvas) return null;
    const v = canvas._view; v.still = true;
    canvas.setAttribute('aria-label', EN_UI() ? '3D body, turn it with your finger and touch a muscle' : 'Corps en 3D, à faire tourner au doigt ; touchez un muscle');
    canvas._colors = (cols) => { if (state !== 'ok') { load().then(() => canvas._colors(cols)); return; } const g = RIG.groups.map(() => null); const z = new Float32Array((1 + 2 * RIG.zones.length) * 4); for (const [k, c] of Object.entries(cols || {})) tintKey(k, c, g, z); ex.tint = { g, z }; v.pk = null; kick(); };
    canvas._face = (side) => {
      const y = side === 'back' ? PI : 0; const goal = [v.cam.yaw + Math.atan2(Math.sin(y - v.cam.yaw), Math.cos(y - v.cam.yaw)), 8 * D2R];
      if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { v.cam.yaw = goal[0]; v.cam.pitch = goal[1]; v.goal = null; } else v.goal = goal;
      kick();
    };
    // Toucher : un rendu masque par clé, dans l'ordre de la liste ; pixel sous le doigt d'abord, sinon le plus proche à quelques pixels près.
    const pick = (cx, cy) => {
      const w = canvas.width, h = canvas.height; if (state !== 'ok' || !w || !h) return null;
      const rc = canvas.getBoundingClientRect(); const px = Math.round((cx - rc.left) * w / rc.width), py = Math.round(h - 1 - (cy - rc.top) * h / rc.height);
      const r = Math.round(4 * w / rc.width); const x0 = clamp(px - r, 0, w - 1), y0 = clamp(py - r, 0, h - 1), bw = clamp(px + r, 0, w - 1) - x0 + 1, bh = clamp(py + r, 0, h - 1) - y0 + 1;
      const gl = GL.gl; const buf = new Uint8Array(bw * bh * 4); let best = null, bd = 1e9;
      ensureSize(Math.max(w, h));
      for (const k of opts.keys || []) {
        ex.mus = { [k]: 1 }; drawScene(ex, 0, v.cam, w, h, 0, true); gl.readPixels(x0, y0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
        for (let i = 0; i < bw * bh; i++) if (buf[i * 4] > 128) { const d = (x0 + i % bw - px) ** 2 + (y0 + Math.floor(i / bw) - py) ** 2; if (d < bd) { bd = d; best = k; } }
        if (bd === 0) break;
      }
      ex.mus = {}; v.pk = null; kick();
      return best;
    };
    canvas._pick = pick;   // essai sans écran
    let down = null;
    canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, id: e.pointerId, far: false }; });
    canvas.addEventListener('pointermove', (e) => { if (down && e.pointerId === down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) down.far = true; });
    canvas.addEventListener('pointerup', (e) => { const d = down; down = null; if (d && e.pointerId === d.id && !d.far && opts.onPick) opts.onPick(pick(e.clientX, e.clientY)); });
    canvas.addEventListener('pointercancel', () => { down = null; });
    return canvas;
  }

  window.WL3D = {
    define, view, anat, has: (id) => EX.has(id), lib: (id) => !!(EX.get(id) && EX.get(id).lib),
    mus: (id) => (EX.get(id) && EX.get(id).mus) || null,   // 0.12.0 : muscles précis annoncés sur la fiche
    credit: EN_UI() ? '3D model: “Male base muscular anatomy” by Harshit Prajapati, CC BY 4.0, modified.' : 'Modèle 3D : « Male base muscular anatomy » par Harshit Prajapati, CC BY 4.0, modifié.',
    creditOf: (id) => { const ex = EX.get(id); return ex ? matCredit(ex) : ''; },
    list: () => [...EX.values()].filter((e) => !e.lib).map((e) => ({ id: e.id, name: e.name, en: e.en || '', leaf: e.leaf, p: e.p, s: e.s || [], side: !!e.side, dup: e.dup || [], st: e.st !== false, ck: e.ck || '' })),
    _dbg: { curlRest, HC, parseMat, MAT, snapHands: (id, time, n) => { const ex = EX.get(id); ensureSize(n); const c0 = ex.cam || {}; const cam = { yaw: (c0.yaw ?? 60) * D2R, pitch: (c0.pitch ?? 14) * D2R }; const gl = GL.gl; const px = new Uint8Array(n * n * 4); const cnt = () => { gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px); let c = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 0 && px[i] > 128) c++; return c; }; drawScene(ex, time, cam, n, n, 0, 3); const vis = cnt(); drawScene(ex, time, cam, n, n, 0, 4); return [vis, cnt()]; }, snap: (id, yaw, pitch, time, n) => { const ex = EX.get(id); ensureSize(n); drawScene(ex, time, { yaw: yaw * D2R, pitch: pitch * D2R }, n, n, 0, true); const gl = GL.gl; const px = new Uint8Array(n * n * 4); gl.readPixels(0, 0, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px); let c = 0, b = 0; for (let i = 0; i < px.length; i += 4) { if (px[i + 3] > 0) { b++; if (px[i] > 128) c++; } } return [c, b]; }, load, state: () => state, EX, timeline, fitOf, ready, blend, solvePose, B, X, BN, qRot, primsOf, boneQ, propCtx, loadRig: (buf) => { RIG = parseRig(buf); return RIG; }, rig: () => RIG, state: () => state },
  };
})();
