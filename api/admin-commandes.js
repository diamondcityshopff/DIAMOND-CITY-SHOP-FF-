// Vercel Serverless Function : /api/admin-commandes
// Alimente la page privée /admin.html : lit les 50 dernières commandes chez Kora (lecture seule).
// Variables Vercel :
//   KORA_API_KEY  = ta clé Kora
//   ADMIN_CODES   = un code par personne : Nom:code   ou, pour le fondateur, Nom:code:fondateur
//                   ex. Aina:mon-code-long-1:fondateur,Kelly:autre-code-long-2
//                   (sans virgule ni deux-points dans les codes ; pour retirer quelqu'un : supprime sa partie puis Redeploy)
// Seul le fondateur reçoit les montants et les gains : les autres ne les reçoivent jamais (ils sont retirés ici, côté serveur).
const crypto = require('crypto');
const KORA = 'https://koratopup.com/api/v1';
const RECETTES = { 341: [231, 110], 462: [231, 231], 693: [231, 231, 231], 814: [583, 231], 1045: [583, 231, 231], 1771: [1188, 583] };
const empreinte = (s) => crypto.createHash('sha256').update(String(s)).digest();

function admins() {
  const brut = process.env.ADMIN_CODES || (process.env.ADMIN_CODE ? 'Admin:' + process.env.ADMIN_CODE + ':fondateur' : '');
  return brut.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const p = x.split(':').map((y) => y.trim());
    return p.length >= 2 && p[0] && p[1] ? { nom: p[0], code: p[1], fondateur: String(p[2] || '').toLowerCase() === 'fondateur' } : null;
  }).filter(Boolean);
}

const nbDiamants = (nom) => { const m = /(\d[\d\s.]*)\s*diam/i.exec(nom || ''); return m ? Number(m[1].replace(/[\s.]/g, '')) : 0; };

// Regroupe les commandes Kora en « ventes » (un pack combiné = plusieurs commandes Kora = une seule vente)
function regrouper(liste, argent) {
  const groupes = new Map();
  for (const o of liste) {
    const ref = String(o.reference || '');
    const k = /^DCS-(\d+)-([a-f0-9]+)(?:-(\d+))?$/.exec(ref);
    let base, pack = null, idx = null, origine;
    if (k) { base = 'DCS-' + k[1] + '-' + k[2]; pack = Number(k[1]); idx = k[3] ? Number(k[3]) : null; origine = 'kora'; }
    else if (ref.startsWith('DIAG-')) { base = ref; origine = 'test'; }
    else { base = ref ? ref.replace(/-\d{1,2}$/, '') : String(o.id); origine = 'madagascar'; }
    if (!groupes.has(base)) groupes.set(base, { base, origine, pack, parent: null, enfants: [] });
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
      base: g.base, origine: g.origine, statut,
      article: total ? total + ' Diamants' : (premier.product && premier.product.name) || 'Commande',
      pack: total || null, uid: premier.player_id || '', pseudo: tous.map((e) => e.player_name).find(Boolean) || '',
      date: tous.map((e) => e.created_at).filter(Boolean).sort()[0] || null,
    };
    if (argent) {
      const coutEnfants = g.enfants.filter((e) => e.status !== 'failed').reduce((s, e) => s + (e.price || 0), 0);
      if (g.origine === 'kora' && g.parent) {
        const p = g.parent.payment || {};
        v.montant = p.customer_price != null ? p.customer_price : null;
        v.frais = p.fee != null ? p.fee : null;
        v.cout = (g.parent.price || 0) + coutEnfants;
        v.gain = statut === 'delivered' && p.gain != null ? p.gain - coutEnfants : null; // gain net, petits packs déduits
      } else { v.cout = coutEnfants; v.montant = null; v.gain = null; }
    }
    ventes.push(v);
  }
  return ventes.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const liste_admins = admins(), cle = process.env.KORA_API_KEY;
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
  try {
    const r = await fetch(KORA + '/orders', { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(20000) });
    const d = await r.json();
    const liste = d.orders || d.data || (Array.isArray(d) ? d : []);
    return res.status(200).json({ ...base, ventes: regrouper(liste, admin.fondateur) });
  } catch (e) {
    console.error('ADMIN : ' + e.message);
    return res.status(200).json({ ...base, ventes: [], erreur: 'kora' });
  }
};
