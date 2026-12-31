// Vercel Serverless Function : /api/admin-commandes
// Alimente la page privée /admin.html : lit les 50 dernières commandes chez Kora (lecture seule).
// Variables Vercel :
// KORA_API_KEY = ta clé Kora
// ADMIN_CODES = un code par personne : Nom:code ou, pour le fondateur, Nom:code:fondateur
// ex. Aina:mon-code-long-1:fondateur,Kelly:autre-code-long-2
// (sans virgule ni deux-points dans les codes ; pour retirer quelqu'un : supprimer sa partie puis Redeploy)
// Seul le fondateur reçoit les montants et les gains. Les recharges faites par un admin (références ADM-...)
// sont vues en détail par leur auteur et par le fondateur ; les autres admins les voient anonymisées.
const crypto = require('crypto');
const KORA = 'https://koratopup.com/api/v1';
const RECETTES = { 341: [231, 110], 462: [231, 231], 693: [231, 231, 231], 814: [583, 231], 1045: [583, 231, 231], 1771: [1188, 583] };
const empreinte = (s) => crypto.createHash('sha256').update(String(s)).digest();
const h3 = (nom) => crypto.createHash('sha256').update(String(nom)).digest('hex').slice(0, 3); // même calcul que admin-recharge.js

// ---- Stockage des gains (Redis Upstash, créé dans Vercel > Storage) : facultatif ----
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const stockage = () => !!(KV_URL && KV_TOKEN);
async function redis(commande) {
  const r = await fetch(KV_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + KV_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(commande), signal: AbortSignal.timeout(8000) });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d.result;
}
async function redisLot(commandes) {
  const r = await fetch(KV_URL + '/pipeline', { method: 'POST', headers: { Authorization: 'Bearer ' + KV_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(commandes), signal: AbortSignal.timeout(8000) });
  return r.json();
}
// Seules les ventes livrées de la boutique et des recharges admin comptent dans les gains. GAIN_DEPUIS (ex. 2026-12-12) ignore les commandes plus anciennes.
function ventesGagnantes(ventes) {
  const depuis = process.env.GAIN_DEPUIS ? new Date(process.env.GAIN_DEPUIS) : null;
  return ventes.filter((v) => v.origine === 'kora' && v.statut === 'delivered' && v.gain != null && !(depuis && v.date && new Date(v.date) < depuis));
}
// Chaque vente n'est comptée qu'une seule fois (SET NX), puis ajoutée au total cumulé des gains
const LUA = "if redis.call('SET',KEYS[1],ARGV[1],'NX') then redis.call('INCRBY',KEYS[2],ARGV[1]) end return 1";
// Top clients du mois : chaque vente livrée du site (DCS-...) ajoute le montant payé et 1 recharge au joueur, pour le mois de la vente
const LUA_TOP = "if redis.call('SET',KEYS[1],'1','NX') then redis.call('ZINCRBY',KEYS[2],ARGV[1],ARGV[2]) redis.call('HINCRBY',KEYS[3],ARGV[2],1) redis.call('HSET',KEYS[4],ARGV[2],ARGV[3]) redis.call('EXPIRE',KEYS[2],8000000) redis.call('EXPIRE',KEYS[3],8000000) redis.call('EXPIRE',KEYS[4],8000000) end return 1";
async function synchro(ventes) {
  if (!stockage()) return;
  const lot = ventesGagnantes(ventes);
  if (lot.length) await redisLot(lot.map((v) => ['EVAL', LUA, '2', 'dcs:v:' + v.base, 'dcs:pool', String(Math.round(v.gain))]));
  const tops = ventes.filter((v) => /^DCS-/.test(v.base) && v.statut === 'delivered' && v.montant > 0 && v.uid && v.date);
  if (tops.length) {
    await redisLot(tops.map((v) => {
      const m = String(v.date).slice(0, 7); // AAAA-MM
      return ['EVAL', LUA_TOP, '4', 'dcs:topv:' + v.base, 'dcs:top:' + m, 'dcs:topn:' + m, 'dcs:topp:' + m, String(Math.round(v.montant)), String(v.uid), String(v.pseudo || 'Joueur').slice(0, 24)];
    }));
  }
}
let dernierSync = 0;

function administrateurs() {
  const brut = process.env.ADMIN_CODES || (process.env.ADMIN_CODE ? 'Admin:' + process.env.ADMIN_CODE + ':fondateur' : '');
  return brut.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const p = x.split(':').map((y) => y.trim());
    return p.length >= 2 && p[0] && p[1] ? { nom: p[0], code: p[1], fondateur: String(p[2] || '').toLowerCase() === 'fondateur' } : null;
  }).filter(Boolean);
}

const nbDiamants = (nom) => { const m = /(\d[\d\s.]*)\s*diam/i.exec(nom || ''); return m ? Number(m[1].replace(/[\s.]/g, '')) : 0; };

// Identifiants des articles « Free Fire Europe » (remplis depuis la liste des articles Kora)
let idsEurope = new Set();
const estCommandeEurope = (e) => /free\s*fire\s*europe/i.test([e.game, e.product && e.product.game, e.product && e.product.name].filter(Boolean).join(' ')) || idsEurope.has(String(e.product_id || (e.product && e.product.id) || ''));

// Regroupe les commandes Kora en « ventes » (un pack combiné = plusieurs commandes Kora = une seule vente)
function regrouper(liste, argent) {
  const groupes = new Map();
  for (const o of liste) {
    const ref = String(o.reference || '');
    const k = /^(DCS|ADM)-(\d+)-([a-f0-9]+)(?:-(\d+))?$/.exec(ref);
    let base, pack = null, idx = null, origine, adm = null, visible = false;
    if (k) {
      base = k[1] + '-' + k[2] + '-' + k[3]; pack = Number(k[2]); idx = k[4] ? Number(k[4]) : null; origine = 'kora';
      if (k[1] === 'ADM') { adm = k[3].slice(0, 3); visible = k[3].charAt(3) === '1'; } // 3 premiers caractères = quel admin, 4e = visible (1) ou anonyme (0)
    }
    else if (ref.startsWith('DIAG-')) { base = ref; origine = 'test'; }
    else { base = ref ? ref.replace(/-\d{1,2}$/, '') : String(o.id); origine = 'madagascar'; }
    if (!groupes.has(base)) groupes.set(base, { base, origine, pack, adm, visible, parent: null, enfants: [] });
    const g = groupes.get(base);
    if (origine === 'kora' && idx === null) g.parent = o; else g.enfants.push(o);
  }
  const ventes = [];
  for (const g of groupes.values()) {
    const tous = (g.parent ? [g.parent] : []).concat(g.enfants);
    const premier = tous[0] || {};
    let statut;
    if (g.origine === 'kora') {
      const attendus = Math.max(0, (RECETTES[g.pack] || []).length - 1);
      if (!g.parent) statut = g.enfants.some((e) => e.status === 'failed') ? 'failed' : 'processing';
      else if (g.parent.status !== 'delivered') statut = g.parent.status;
      else if (g.enfants.some((e) => e.status === 'failed')) statut = 'failed';
      else if (g.enfants.filter((e) => e.status === 'delivered').length < attendus) statut = 'processing';
      else statut = 'delivered';
    } else {
      statut = g.enfants.some((e) => e.status === 'failed') ? 'failed' : g.enfants.every((e) => e.status === 'delivered') ? 'delivered' : 'processing';
    }
    const total = g.origine === 'kora' ? g.pack : g.enfants.reduce((s, e) => s + nbDiamants(e.product && e.product.name), 0);
    const v = {
      base: g.base, origine: g.origine, adm: g.adm, visible: g.visible, statut,
      article: total ? total + ' Diamants' : (premier.product && premier.product.name) || 'Commande',
      europe: tous.some(estCommandeEurope),
      pack: total || null, uid: premier.player_id || '', pseudo: tous.map((e) => e.player_name).find(Boolean) || '',
      date: tous.map((e) => e.created_at).filter(Boolean).sort()[0] || null,
    };
    if (argent) {
      const coutEnfants = g.enfants.filter((e) => e.status !== 'failed').reduce((s, e) => s + (e.price || 0), 0);
      if (g.origine === 'kora' && g.parent) {
        const p = g.parent.payment || {};
        const frais = p.fee != null ? p.fee : (p.fees != null ? p.fees : null);
        v.montant = p.customer_price != null ? p.customer_price : null;
        v.frais = frais;
        v.cout = (g.parent.price || 0) + coutEnfants;
        v.gain = statut === 'delivered' && p.gain != null ? p.gain - coutEnfants : null; // gain net, petits packs déduits
      } else { v.cout = coutEnfants; v.montant = null; v.gain = null; }
    }
    ventes.push(v);
  }
  return ventes.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

// Recharges masquées / supprimées par le fondateur (Redis, clé dcs:masque). Kora garde ses commandes : c'est seulement l'affichage du tableau de bord.
async function lireMasques() {
  const m = {};
  if (!stockage()) return m;
  try {
    const r = await redis(['HGETALL', 'dcs:masque']);
    const paires = Array.isArray(r) ? r : Object.entries(r || {}).flat();
    for (let i = 0; i + 1 < paires.length; i += 2) { try { m[paires[i]] = JSON.parse(paires[i + 1]).mode; } catch (e) { /* ignoré */ } }
  } catch (e) { console.error('MASQUE : ' + e.message); }
  return m;
}

module.exports = async (req, res) => {
  // Vercel (offre gratuite) limite le nombre de fonctions : le vote, les recharges récentes et les outils fondateur passent par cette même fonction (?f=…).
  const f = req.query && req.query.f;
  if (f === 'compte') return require('./_compte.js')(req, res);
  if (f === 'vote') return require('./_vote.js')(req, res);
  if (f === 'pause') return require('./_pause.js')(req, res);
  if (f === 'recents') return require('./_recents.js')(req, res);
  if (f === 'extra') return require('./_admin-extra.js')(req, res);
  if (f === 'v1') return require('./_revendeurs.js').v1(req, res);
  if (f === 'rvadmin') return require('./_revendeurs.js').admin(req, res);
  if (f === 'rvhook') return require('./_revendeurs.js').hook(req, res);
  res.setHeader('Cache-Control', 'no-store');
  const liste_admins = administrateurs(), cle = process.env.KORA_API_KEY;
  if (!liste_admins.length || !cle) return res.status(500).json({ erreur: 'config' });
  if (req.method !== 'POST') return res.status(405).end();

  const fourni = empreinte((req.body && req.body.code) || '');
  const admin = liste_admins.find((a) => crypto.timingSafeEqual(fourni, empreinte(a.code)));
  if (!admin) {
    console.error('ADMIN : code incorrect');
    await new Promise((ok) => setTimeout(ok, 800)); // ralentit les essais au hasard
    return res.status(401).json({ erreur: 'code' });
  }
  const base = { admin: admin.nom, role: admin.fondateur ? 'fondateur' : 'equipe' };

  // ---- Fondateur seulement : masquer / supprimer définitivement / rétablir une recharge ----
  const action = req.body && req.body.action;
  if (action) {
    if (!admin.fondateur) return res.status(403).json({ erreur: 'fondateur' });
    if (!stockage()) return res.status(200).json({ erreur: 'stockage' });
    const cible = String((req.body && req.body.base) || '').slice(0, 120);
    if (!cible) return res.status(400).json({ erreur: 'requete' });
    try {
      if (action === 'masquer' || action === 'supprimer') {
        await redis(['HSET', 'dcs:masque', cible, JSON.stringify({ mode: action === 'masquer' ? 'masque' : 'supprime', date: new Date().toISOString(), par: admin.nom })]);
      } else if (action === 'retablir') {
        const brut = await redis(['HGET', 'dcs:masque', cible]);
        if (brut && JSON.parse(brut).mode === 'masque') await redis(['HDEL', 'dcs:masque', cible]); // une suppression définitive ne se rétablit pas
      } else return res.status(400).json({ erreur: 'requete' });
      return res.status(200).json({ ok: true });
    } catch (e) { console.error('MASQUE : ' + e.message); return res.status(200).json({ erreur: 'indisponible' }); }
  }
  try {
    const r = await fetch(KORA + '/orders', { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(20000) });
    const d = await r.json();
    const liste = d.orders || d.data || (Array.isArray(d) ? d : []);
    try { const pr = await fetch(KORA + '/products', { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(8000) }); idsEurope = new Set(((await pr.json()).products || []).filter((p) => /free\s*fire\s*europe/i.test([p.game, p.name].join(' '))).map((p) => String(p.id))); } catch (e) { /* le badge se base alors sur le nom de l'article */ }
    if (stockage() && Date.now() - dernierSync > 60000) { // enregistre les nouveaux gains (au plus 1 fois par minute)
      dernierSync = Date.now();
      try { await synchro(regrouper(liste, true)); } catch (e) { console.error('GAINS : ' + e.message); }
    }
    const masques = await lireMasques();
    // masquée : seul le fondateur la voit (marquée) ; supprimée : plus personne ne la voit
    const ventes = regrouper(liste, admin.fondateur).filter((v) => { const m = masques[v.base]; return !m || (m === 'masque' && admin.fondateur); }).map((v) => {
      const { adm, visible, ...reste } = v;
      if (masques[v.base]) reste.masque = true;
      if (!adm) return reste;                                   // vente du site : inchangée
      const auteur = liste_admins.find((a) => h3(a.nom) === adm);
      const nom = auteur ? auteur.nom : '?';
      if (admin.fondateur || (auteur && auteur.nom === admin.nom)) {
        return { ...reste, origine: 'admin', auteur: nom, anon: !visible }; // fondateur ou auteur : tout est visible
      }
      const commun = { origine: 'admin', statut: reste.statut, article: reste.article, pack: null, date: reste.date };
      // Recharge d'un autre admin : visible (UID, pseudo, nom) si l'auteur l'a choisi, sinon anonyme. Jamais de montant.
      if (visible) return { ...commun, uid: reste.uid, pseudo: reste.pseudo, auteur: nom };
      return { ...commun, uid: 'anonyme', pseudo: 'anonyme', auteur: 'Équipe' };
    });
    return res.status(200).json({ ...base, ventes });
  } catch (e) {
    console.error('ADMIN : ' + e.message);
    return res.status(200).json({ ...base, ventes: [], erreur: 'kora' });
  }
};

// Partagé avec /api/admin-gains
Object.assign(module.exports, { regrouper, synchro, ventesGagnantes, redis, redisLot, stockage, administrateurs, empreinte });
