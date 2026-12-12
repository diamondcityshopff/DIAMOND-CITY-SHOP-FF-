// Vercel Serverless Function : /api/admin-commandes
// Alimente la page privée /admin.html : lit les 50 dernières commandes chez Kora (lecture seule).
// Variables Vercel : KORA_API_KEY et ADMIN_CODES (Nom:code ou Nom:code:fondateur)
const crypto = require('crypto');
const KORA = 'https://koratopup.com/api/v1';
const RECETTES = { 341: [231, 110], 462: [231, 231], 693: [231, 231, 231], 814: [583, 231], 1045: [583, 231, 231], 1771: [1188, 583] };
const empreinte = (s) => crypto.createHash('sha256').update(String(s)).digest();
const h3 = (nom) => crypto.createHash('sha256').update(String(nom)).digest('hex').slice(0, 3);

function administrateurs() {
  const brut = process.env.ADMIN_CODES || (process.env.ADMIN_CODE ? 'Admin:' + process.env.ADMIN_CODE + ':fondateur' : '');
  return brut.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const p = x.split(':').map((y) => y.trim());
    return p.length >= 2 && p[0] && p[1] ? { nom: p[0], code: p[1], fondateur: String(p[2] || '').toLowerCase() === 'fondateur' } : null;
  }).filter(Boolean);
}

const nbDiamants = (nom) => { const m = /(\d[\d\s.]*)\s*diam/i.exec(nom || ''); return m ? Number(m[1].replace(/[\s.]/g, '')) : 0; };

function regrouper(liste, argent) {
  const groupes = new Map();
  for (const o of liste) {
    const ref = String(o.reference || '');
    const k = /^(DCS|ADM)-(\d+)-([a-f0-9]+)(?:-(\d+))?$/.exec(ref);
    let base, pack = null, idx = null, origine, adm = null, visible = false;
    if (k) {
      base = k[1] + '-' + k[2] + '-' + k[3]; pack = Number(k[2]); idx = k[4] ? Number(k[4]) : null; origine = 'kora';
      if (k[1] === 'ADM') { adm = k[3].slice(0, 3); visible = k[3].charAt(3) === '1'; }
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
        v.gain = statut === 'delivered' && p.gain != null ? p.gain - coutEnfants : null;
      } else { v.cout = coutEnfants; v.montant = null; v.gain = null; }
    }
    ventes.push(v);
  }
  return ventes.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const liste_admins = administrateurs(), cle = process.env.KORA_API_KEY;
  if (!liste_admins.length || !cle) return res.status(500).json({ erreur: 'config' });
  if (req.method !== 'POST') return res.status(405).end();

  const fourni = empreinte((req.body && req.body.code) || '');
  const admin = liste_admins.find((a) => crypto.timingSafeEqual(fourni, empreinte(a.code)));
  if (!admin) {
    console.error('ADMIN : code incorrect');
    await new Promise((ok) => setTimeout(ok, 800));
    return res.status(401).json({ erreur: 'code' });
  }
  const base = { admin: admin.nom, role: admin.fondateur ? 'fondateur' : 'equipe' };
  try {
    const r = await fetch(KORA + '/orders', { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(20000) });
    const d = await r.json();
    const liste = d.orders || d.data || (Array.isArray(d) ? d : []);
    const ventes = regrouper(liste, admin.fondateur).map((v) => {
      const { adm, visible, ...reste } = v;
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
