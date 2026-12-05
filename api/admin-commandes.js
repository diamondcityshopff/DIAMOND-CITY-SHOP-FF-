// Vercel Serverless Function : /api/admin-commandes
// Alimente la page privée /admin.html : lit les 50 dernières commandes chez Kora (lecture seule).
// Variables Vercel :
//   KORA_API_KEY  = ta clé Kora
//   ADMIN_CODES   = un code par personne, au format  Nom:code,Nom2:code2   (ex. Aina:mon-code-long-1,Kelly:autre-code-long-2)
//                   (sans virgule ni deux-points dans les codes ; pour retirer quelqu'un : supprime sa partie puis Redeploy)
const crypto = require('crypto');
const KORA = 'https://koratopup.com/api/v1';
const empreinte = (s) => crypto.createHash('sha256').update(String(s)).digest();

// Liste des administrateurs : [{ nom, code }]
function admins() {
  const brut = process.env.ADMIN_CODES || (process.env.ADMIN_CODE ? 'Admin:' + process.env.ADMIN_CODE : '');
  return brut.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const i = x.indexOf(':');
    return i > 0 ? { nom: x.slice(0, i).trim(), code: x.slice(i + 1).trim() } : null;
  }).filter((a) => a && a.code);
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
  try {
    const r = await fetch(KORA + '/orders', { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(20000) });
    const d = await r.json();
    const liste = d.orders || d.data || (Array.isArray(d) ? d : []);
    const commandes = liste.map((o) => ({
      id: String(o.id || '').slice(0, 8), reference: o.reference || '', statut: o.status,
      article: (o.product && o.product.name) || '', uid: o.player_id || '', pseudo: o.player_name || '',
      montant: (o.payment && o.payment.customer_price) || null, gain: o.payment && o.payment.gain != null ? o.payment.gain : null,
      cout: o.price != null ? o.price : null, date: o.created_at || null, livre: o.delivered_at || null,
    }));
    return res.status(200).json({ admin: admin.nom, commandes });
  } catch (e) {
    console.error('ADMIN : ' + e.message);
    return res.status(200).json({ admin: admin.nom, commandes: [], erreur: 'kora' });
  }
};
