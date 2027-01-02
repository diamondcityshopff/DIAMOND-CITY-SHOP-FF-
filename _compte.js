// /api/admin-commandes?f=compte : comptes clients (connexion Google sans mot de passe), tableau perso et parrainage.
// Facultatif pour commander : le client peut toujours recharger sans compte. Le compte sert à gagner des points, à l'historique et au parrainage (gain du parrain EN ARGENT, retrait dès 1 500 F).
// Variables Vercel : GOOGLE_CLIENT_ID (ID client OAuth Google), KORA_API_KEY, Redis (Upstash). Facultatif : PARRAIN_PCT (défaut 2).
const crypto = require('crypto');
const { redis, stockage, administrateurs, empreinte } = require('./admin-commandes.js');
const KORA = 'https://koratopup.com/api/v1';
const MIN_RETRAIT = 1500;
const PCT = () => { const n = Number(process.env.PARRAIN_PCT); return n > 0 && n <= 20 ? n : 2; }; // % du prix du pack rendu au parrain, EN ARGENT RÉEL (FCFA), sur chaque recharge >= 1 000 F ; retrait dès MIN_RETRAIT
const PTS_PCT = () => { const n = Number(process.env.POINTS_PCT); return n >= 0 && n <= 10 && process.env.POINTS_PCT !== undefined && process.env.POINTS_PCT !== '' ? n : 1; }; // % du prix payé rendu en points (1 point = 1 F)
const PTS_MAX = 20, PTS_MIN_PAYE = 1000; // les points paient au plus 20 % d'une commande ; il reste au moins 1 000 F à payer
const PTS_MIN_ACHAT = 1000; // points gagnés seulement sur les recharges de 1 000 F minimum (client ET parrain)
const fin = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const lire = (r) => { const p = Array.isArray(r) ? r : Object.entries(r || {}).flat(); const o = {}; for (let i = 0; i + 1 < p.length; i += 2) o[p[i]] = p[i + 1]; return o; };
const json = (x) => { try { return JSON.parse(x); } catch (e) { return null; } };
const K = { u: (s) => 'dcs:cpt:u:' + s, code: (c) => 'dcs:cpt:code:' + c, sess: (t) => 'dcs:cpt:s:' + t, cmd: (s) => 'dcs:cpt:cmd:' + s, fil: (s) => 'dcs:cpt:fil:' + s, liv: (r) => 'dcs:cpt:liv:' + r, gain: (s) => 'dcs:cpt:gain:' + s, pg: (s) => 'dcs:cpt:pg:' + s, tels: (s) => 'dcs:cpt:tels:' + s, ips: (s) => 'dcs:cpt:ips:' + s, own: (r) => 'dcs:cpt:own:' + r, refus: (r) => 'dcs:cpt:refus:' + r, pu: (s) => 'dcs:cpt:pu:' + s, ret: (s) => 'dcs:cpt:ret:' + s, retH: 'dcs:cpt:retraits' };
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const nouveauCode = () => Array.from(crypto.randomBytes(6)).map((b) => ALPHA[b % ALPHA.length]).join('');
const empreinteAnti = (v) => crypto.createHash('sha256').update('lo|' + String(v)).digest('hex').slice(0, 16);
const telCle = (t) => { const d = String(t || '').replace(/\D/g, ''); return d.length >= 8 ? empreinteAnti('t' + d.slice(-9)) : ''; };
const ipCle = (i) => { const v = String(i || '').split(',')[0].trim(); return v ? empreinteAnti('i' + v) : ''; };
const ipDe = (req) => String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || '');
const nomCourt = (n) => { const p = fin(n, 40).split(' ').filter(Boolean); return p.length > 1 ? p[0] + ' ' + p[p.length - 1].charAt(0).toUpperCase() + '.' : (p[0] || 'Joueur'); };

async function sessionSub(token) {
  if (!/^[a-f0-9]{48}$/.test(String(token || ''))) return null;
  return (await redis(['GET', K.sess(token)])) || null;
}
async function profil(sub) { const u = await redis(['GET', K.u(sub)]); return u ? json(u) : null; }

// Appelé par creer-paiement : rattache la commande au compte connecté (sans jamais bloquer le paiement)
async function enregistrer(token, ref, pack, prix, eu, pts, extra) {
  try {
    if (!stockage()) return;
    const sub = await sessionSub(token); if (!sub) return;
    await redis(['LPUSH', K.cmd(sub), JSON.stringify({ ref, pack: Number(pack), prix: Number(prix), ts: Date.now(), eu: !!eu, pts: Number(pts) || 0, jeu: (extra && extra.jeu) || 'freefire', pp: Number(extra && extra.pp) || (Number(prix) + (Number(pts) || 0)), tel: telCle(extra && extra.tel), ip: ipCle(extra && extra.ip) })]);
    await redis(['SET', K.own(ref), sub, 'EX', String(90 * 86400)]);
    const t = telCle(extra && extra.tel), i = ipCle(extra && extra.ip);
    if (t) await redis(['SADD', K.tels(sub), t]); if (i) await redis(['SADD', K.ips(sub), i]);
    if (Number(pts) > 0) await redis(['HSET', K.pu(sub), ref, String(Math.floor(Number(pts)))]);
    await redis(['LTRIM', K.cmd(sub), '0', '199']);
    // Email de confirmation (une seule fois par commande ; n'empêche jamais le paiement)
    try {
      const u = await profil(sub);
      if (u && u.email && await redis(['SET', 'dcs:mail:' + ref, '1', 'NX', 'EX', String(7 * 86400)])) await require('./_email.js').confirmationCommande({ to: u.email, nom: nomCourt(u.nom), jeu: (extra && extra.jeu) || 'freefire', pack, prix, ref });
    } catch (e) { console.error('EMAIL : ' + e.message); }
  } catch (e) { console.error('COMPTE : ' + e.message); }
}

async function statutKora(ref) {
  const cle = process.env.KORA_API_KEY; if (!cle) return null;
  const h = { 'X-API-Key': cle };
  for (const u of [KORA + '/orders?reference=' + encodeURIComponent(ref), KORA + '/orders/' + encodeURIComponent(ref)]) {
    try {
      const r = await fetch(u, { headers: h, signal: AbortSignal.timeout(10000) });
      if (r.status === 404) continue;
      const d = await r.json().catch(() => ({}));
      const o = d.order || (Array.isArray(d.orders) ? d.orders[0] : null) || (d.reference ? d : null);
      if (o && o.status) return /^(refunded|cancell?ed|reversed)$/i.test(o.status) ? 'refunded' : o.status;
    } catch (e) { /* essaie l'adresse suivante */ }
  }
  return null;
}

// Met à jour les statuts d'un compte (au plus `max` appels Kora) et crédite le parrain pour chaque recharge livrée
async function synchro(sub, parrain, budget) {
  const brut = (await redis(['LRANGE', K.cmd(sub), '0', '59'])) || [];
  const cmds = brut.map(json).filter((c) => c && c.ref);
  const out = [];
  for (const c of cmds) {
    let st = (await redis(['GET', K.liv(c.ref)])) || null; // 'livre' | 'echec' | 'rembourse'
    if (!st && budget.n > 0 && Date.now() - c.ts < 30 * 86400000) {
      budget.n--;
      const k = await statutKora(c.ref);
      if (k === 'delivered') st = 'livre'; else if (k === 'failed') st = 'echec'; else if (k === 'refunded') st = 'rembourse';
      if (st) await redis(['SET', K.liv(c.ref), st]);
      c.kora = k;
    }
    const pp = Number(c.pp) || (Number(c.prix) + (Number(c.pts) || 0)); // prix du pack (avant points)
    if (st === 'livre' && pp >= PTS_MIN_ACHAT) {
      // points du client : 1 % du prix du pack, une seule fois par commande
      const g = Math.floor(pp * PTS_PCT() / 100);
      if (g > 0) await redis(['HSETNX', K.pg(sub), c.ref, JSON.stringify({ p: g, ts: c.ts, pack: c.pack, jeu: c.jeu || 'freefire' })]);
      // gain du parrain (argent réel) : 2 % sur CHAQUE recharge du filleul (>= 1 000 F), sauf triche (même téléphone ou même IP)
      if (parrain && !(await redis(['HEXISTS', K.gain(parrain), c.ref])) && !(await redis(['EXISTS', K.refus(c.ref)]))) {
        const memeTel = c.tel && (await redis(['SISMEMBER', K.tels(parrain), c.tel])), memeIp = c.ip && (await redis(['SISMEMBER', K.ips(parrain), c.ip]));
        if (memeTel || memeIp) await redis(['SET', K.refus(c.ref), memeTel ? 'tel' : 'ip']);
        else { const gp = Math.floor(pp * PCT() / 100); if (gp > 0) await redis(['HSETNX', K.gain(parrain), c.ref, JSON.stringify({ p: gp, ts: c.ts, pack: c.pack, jeu: c.jeu || 'freefire', fil: sub })]); }
      }
    }
    if (st === 'rembourse') { // achat remboursé : on retire les points du client ET le gain d'argent du parrain gagnés sur cet achat, et les points utilisés reviennent
      await redis(['HDEL', K.pg(sub), c.ref]); if (parrain) await redis(['HDEL', K.gain(parrain), c.ref]); await redis(['HDEL', K.pu(sub), c.ref]);
    }
    if (c.pts && (st === 'echec' || (!st && c.kora === null && Date.now() - c.ts > 3 * 3600000))) await redis(['HDEL', K.pu(sub), c.ref]); // commande ratée ou jamais payée : les points reviennent
    c.statut = st || 'cours';
    // jamais payée : Kora ne connaît pas la commande, on la cache après 3 h
    if (!st && c.kora === undefined && Date.now() - c.ts > 3 * 3600000) c.statut = 'abandon';
    out.push(c);
  }
  return out;
}

async function soldePoints(sub) {
  const g = lire(await redis(['HGETALL', K.pg(sub)])), u = lire(await redis(['HGETALL', K.pu(sub)])), pf = lire(await redis(['HGETALL', K.gain(sub)]));
  const somme = (o) => Object.values(o).reduce((a, v) => a + ((json(v) || {}).p || 0), 0);
  const gagnes = somme(g), parrain = somme(pf), utilises = Object.values(u).reduce((a, v) => a + (Number(v) || 0), 0);
  return { gagnes, achats: gagnes, parrain, utilises, solde: Math.max(0, gagnes - utilises), g, pf }; // parrain = argent (F), jamais en points
}
// remise maximale possible sur une commande de `prix` F
const remiseMax = (solde, prix) => Math.max(0, Math.min(solde, Math.floor(prix * PTS_MAX / 100), prix - PTS_MIN_PAYE));
// Appelé par creer-paiement : combien de points peut-on utiliser maintenant ? (met d'abord les statuts à jour)
async function pointsUtilisables(token, prix) {
  try {
    if (!stockage()) return { sub: null, remise: 0 };
    const sub = await sessionSub(token); if (!sub) return { sub: null, remise: 0 };
    const u = await profil(sub); if (u) await synchro(sub, u.parrain || null, { n: 6 });
    const p = await soldePoints(sub);
    return { sub, remise: remiseMax(p.solde, prix) };
  } catch (e) { console.error('COMPTE : ' + e.message); return { sub: null, remise: 0 }; }
}

async function tableau(sub) {
  const u = await profil(sub); if (!u) return null;
  const budget = { n: 14 };
  const mes = await synchro(sub, u.parrain || null, budget);
  const ok = mes.filter((c) => c.statut === 'livre');
  const subs = (await redis(['SMEMBERS', K.fil(sub)])) || [];
  const liste = [];
  for (const f of subs.slice(0, 60)) {
    const uf = await profil(f); if (!uf) continue;
    if (budget.n > 0) await synchro(f, sub, budget);
    liste.push(uf);
  }
  const pt = await soldePoints(sub);
  // points gagnés grâce à chaque filleul (l'entrée de parrainage porte le sub du filleul)
  const parFil = {}, recFil = {};
  for (const v of Object.values(pt.pf)) { const o = json(v) || {}; if (o.fil) { parFil[o.fil] = (parFil[o.fil] || 0) + (o.p || 0); recFil[o.fil] = (recFil[o.fil] || 0) + 1; } }
  const filleuls = liste.map((uf) => ({ nom: nomCourt(uf.nom), recharges: recFil[uf.sub] || 0, gain: parFil[uf.sub] || 0 }));
  const nomDe = {}; for (const uf of liste) nomDe[uf.sub] = nomCourt(uf.nom);
  const gains_parrain = Object.values(pt.pf).map((v) => json(v) || {}).filter((o) => o.p).sort((x, y) => (y.ts || 0) - (x.ts || 0)).slice(0, 8).map((o) => ({ nom: nomDe[o.fil] || 'Filleul', gain: o.p, ts: o.ts || 0, pack: o.pack || 0, jeu: o.jeu || 'freefire' }));
  const gainTotal = pt.parrain, retire = Number(await redis(['GET', K.ret(sub)])) || 0;
  const attente = Object.values(lire(await redis(['HGETALL', K.retH]))).map(json).some((r) => r && r.sub === sub && r.statut === 'attente');
  const hist = Object.values(pt.g).map((v) => { const o = json(v) || {}; return { type: 'gain', pts: o.p || 0, ts: o.ts || 0, pack: o.pack || 0, jeu: o.jeu || 'freefire' }; })
    .concat(mes.filter((c) => c.pts > 0 && c.statut !== 'abandon' && c.statut !== 'echec' && c.statut !== 'rembourse').map((c) => ({ type: 'util', pts: c.pts, ts: c.ts, pack: c.pack, jeu: c.jeu || 'freefire' })))
    .sort((x, y) => y.ts - x.ts).slice(0, 30);
  return {
    nom: u.nom, email: u.email, photo: u.photo || '', code: u.code,
    total_depense: ok.reduce((s, c) => s + c.prix, 0), nb_recharges: ok.length,
    commandes: mes.filter((c) => c.statut !== 'abandon').slice(0, 30).map((c) => ({ pack: c.pack, jeu: c.jeu || 'freefire', prix: c.prix, ts: c.ts, statut: c.statut })),
    nb_filleuls: subs.length, filleuls, gains_parrain, gain_total: gainTotal, retire, solde: Math.max(0, gainTotal - retire), min_retrait: MIN_RETRAIT, retrait_en_attente: attente, pct: PCT(), parraine: !!u.parrain, peut_parrain: !u.parrain && !(Number(await redis(['LLEN', K.cmd(sub)])) > 0),
    points: { solde: pt.solde, gagnes: pt.gagnes, achats: pt.achats, utilises: pt.utilises, taux: PTS_PCT(), max_pct: PTS_MAX, min_paye: PTS_MIN_PAYE, min_achat: PTS_MIN_ACHAT, historique: hist },
  };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || {};
  if (req.method === 'GET') return res.status(200).json({ gid: process.env.GOOGLE_CLIENT_ID || null, min: MIN_RETRAIT, pct: PCT(), pts: PTS_PCT(), min_achat: PTS_MIN_ACHAT, stockage: stockage() });
  if (req.method !== 'POST') return res.status(405).end();
  const b = req.body || {};
  if (!stockage()) return res.status(200).json({ erreur: 'stockage' });
  try {
    // ---------- Connexion Google ----------
    if (b.action === 'login') {
      const gid = process.env.GOOGLE_CLIENT_ID;
      if (!gid) return res.status(200).json({ erreur: 'google_non_configure' });
      const cred = String(b.credential || '');
      if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(cred)) return res.status(400).json({ erreur: 'requete' });
      const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(cred), { signal: AbortSignal.timeout(10000) });
      const g = await r.json().catch(() => ({}));
      if (!r.ok || g.aud !== gid || !g.sub || String(g.email_verified) !== 'true' || Number(g.exp) * 1000 < Date.now()) return res.status(200).json({ erreur: 'google' });
      const sub = 'g' + String(g.sub).replace(/\D/g, '').slice(0, 30);
      let u = await profil(sub), nouveau = false;
      if (!u) {
        nouveau = true;
        let code; for (let i = 0; i < 6; i++) { code = nouveauCode(); if (await redis(['SET', K.code(code), sub, 'NX'])) break; code = null; }
        if (!code) return res.status(200).json({ erreur: 'indisponible' });
        u = { sub, email: fin(g.email, 80), nom: fin(g.name || g.given_name || 'Joueur', 40), photo: /^https:\/\//.test(g.picture || '') ? fin(g.picture, 300) : '', code, parrain: null, cree: Date.now() };
        // parrainage : seulement à la toute première connexion, jamais son propre code
        const refc = String(b.ref || '').toUpperCase();
        if (/^[A-Z0-9]{6}$/.test(refc)) {
          const p = await redis(['GET', K.code(refc)]);
          const ipl = ipCle(ipDe(req));
          // même adresse IP que le parrain : parrainage refusé
          const memeIp = ipl && (await redis(['SISMEMBER', K.ips(p), ipl]));
          if (p && p !== sub && !memeIp) { u.parrain = p; await redis(['SADD', K.fil(p), sub]); }
        }
        await redis(['SET', K.u(sub), JSON.stringify(u)]);
      }
      { const ipl = ipCle(ipDe(req)); if (ipl) await redis(['SADD', K.ips(sub), ipl]); }
      const token = crypto.randomBytes(24).toString('hex');
      await redis(['SET', K.sess(token), sub, 'EX', String(60 * 86400)]);
      return res.status(200).json({ token, nouveau, tableau: await tableau(sub) });
    }
    const sub = await sessionSub(b.token);
    if (b.action === 'parrain') { // code d'un parrain saisi après coup : seulement si aucun parrain et aucune recharge encore
      if (!sub) return res.status(200).json({ erreur: 'session' });
      const u = await profil(sub); if (!u) return res.status(200).json({ erreur: 'session' });
      if (u.parrain) return res.status(200).json({ erreur: 'deja' });
      if (Number(await redis(['LLEN', K.cmd(sub)])) > 0) return res.status(200).json({ erreur: 'trop_tard' });
      const refc = String(b.code || '').toUpperCase().trim();
      if (!/^[A-Z0-9]{6}$/.test(refc)) return res.status(200).json({ erreur: 'code' });
      const p = await redis(['GET', K.code(refc)]);
      if (!p) return res.status(200).json({ erreur: 'inconnu' });
      if (p === sub) return res.status(200).json({ erreur: 'soi' });
      const ipl = ipCle(ipDe(req));
      if (ipl && (await redis(['SISMEMBER', K.ips(p), ipl]))) return res.status(200).json({ erreur: 'refuse' });
      u.parrain = p; await redis(['SET', K.u(sub), JSON.stringify(u)]); await redis(['SADD', K.fil(p), sub]);
      return res.status(200).json({ ok: true, tableau: await tableau(sub) });
    }
    if (b.action === 'moi') {
      if (!sub) return res.status(200).json({ erreur: 'session' });
      return res.status(200).json({ tableau: await tableau(sub) });
    }
    if (b.action === 'points') { // léger : solde de points + remise possible sur un prix (pour l'en-tête et la fenêtre de paiement)
      if (!sub) return res.status(200).json({ erreur: 'session' });
      const u = await profil(sub); if (u) await synchro(sub, u.parrain || null, { n: 6 });
      const p = await soldePoints(sub), prix = Number(b.prix) || 0;
      return res.status(200).json({ solde: p.solde, remise: prix ? remiseMax(p.solde, prix) : 0, max_pct: PTS_MAX, min_paye: PTS_MIN_PAYE });
    }
    if (b.action === 'deconnexion') { if (/^[a-f0-9]{48}$/.test(String(b.token || ''))) await redis(['DEL', K.sess(b.token)]); return res.status(200).json({ ok: true }); }
    // ---------- Demande de retrait du gain de parrainage (argent réel, minimum MIN_RETRAIT) ----------
    if (b.action === 'retrait') {
      if (!sub) return res.status(200).json({ erreur: 'session' });
      const tel = String(b.tel || '').replace(/[\s.-]/g, ''), oper = fin(b.operateur, 30);
      if (!/^\+?[0-9]{8,15}$/.test(tel) || !oper) return res.status(200).json({ erreur: 'tel' });
      const t = await tableau(sub);
      if (t.retrait_en_attente) return res.status(200).json({ erreur: 'deja' });
      if (t.solde < MIN_RETRAIT) return res.status(200).json({ erreur: 'minimum' });
      const id = Date.now().toString(36) + crypto.randomBytes(2).toString('hex');
      await redis(['INCRBY', K.ret(sub), String(t.solde)]);
      await redis(['HSET', K.retH, id, JSON.stringify({ id, sub, nom: t.nom, email: t.email, montant: t.solde, tel, operateur: oper, date: new Date().toISOString(), statut: 'attente' })]);
      return res.status(200).json({ ok: true, montant: t.solde });
    }
    // ---------- Admin (fondateur) : retraits à payer + achat remboursé (retire points client et gain parrain) ----------
    if (b.action === 'admin') {
      const fourni = empreinte(b.code || '');
      const a = administrateurs().find((x) => crypto.timingSafeEqual(fourni, empreinte(x.code)));
      if (!a || !a.fondateur) { await new Promise((ok) => setTimeout(ok, 800)); return res.status(401).json({ erreur: 'code' }); }
      if (b.op === 'pause_on' || b.op === 'pause_off' || b.op === 'pause_etat') {
        const P = require('./_pause.js');
        if (b.op !== 'pause_etat') await P.reglerManuel(b.op === 'pause_on');
        return res.status(200).json({ ok: true, pause: (await redis(['GET', 'dcs:pause'])) === '1', auto: (await P.etat()).source === 'kora' });
      }
      if (b.op === 'rembourser') {
        const ref = String(b.ref || '').trim().slice(0, 40);
        if (!/^DCS-[PD]?\d+-[a-f0-9]+$/.test(ref)) return res.status(200).json({ erreur: 'reference' });
        const proprio = await redis(['GET', K.own(ref)]);
        if (!proprio) return res.status(200).json({ erreur: 'introuvable' });
        await redis(['SET', K.liv(ref), 'rembourse']);
        const u = await profil(proprio);
        await synchro(proprio, (u && u.parrain) || null, { n: 0 });
        return res.status(200).json({ ok: true });
      }
      if (b.op === 'supprimer' || b.op === 'supprimer_tout') { // vide la liste : seulement les retraits déjà payés ou refusés
        const tous = Object.values(lire(await redis(['HGETALL', K.retH]))).map(json).filter(Boolean);
        for (const r of tous) if (r.statut !== 'attente' && (b.op === 'supprimer_tout' || r.id === String(b.id || '').slice(0, 30))) await redis(['HDEL', K.retH, r.id]);
      }
      if (b.op === 'payer' || b.op === 'refuser') {
        const id = String(b.id || '').slice(0, 30);
        const r = json(await redis(['HGET', K.retH, id]));
        if (!r || r.statut !== 'attente') return res.status(200).json({ erreur: 'introuvable' });
        r.statut = b.op === 'payer' ? 'paye' : 'refuse'; r.fin = new Date().toISOString();
        if (b.op === 'refuser') await redis(['DECRBY', K.ret(r.sub), String(r.montant)]);
        await redis(['HSET', K.retH, id, JSON.stringify(r)]);
      }
      const liste = Object.values(lire(await redis(['HGETALL', K.retH]))).map(json).filter(Boolean).sort((x, y) => String(y.date).localeCompare(String(x.date))).slice(0, 60);
      return res.status(200).json({ ok: true, retraits: liste });
    }
    return res.status(400).json({ erreur: 'requete' });
  } catch (e) { console.error('COMPTE : ' + e.message); return res.status(200).json({ erreur: 'indisponible' }); }
};
module.exports.enregistrer = enregistrer;
module.exports.pointsUtilisables = pointsUtilisables;
