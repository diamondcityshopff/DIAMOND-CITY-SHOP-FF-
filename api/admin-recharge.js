// Vercel Serverless Function : /api/admin-recharge
// Recharge Free Fire réservée aux administrateurs (page /admin.html), aux prix admin.
// Même principe que le site : lien de paiement Kora (POST /checkout), gain crédité sur le solde partenaire Kora.
// Variables Vercel : KORA_API_KEY et ADMIN_CODES (Nom:code ou Nom:code:fondateur).
const crypto = require('crypto');
const KORA = 'https://koratopup.com/api/v1';
const RECETTES = { 341: [231, 110], 462: [231, 231], 693: [231, 231, 231], 814: [583, 231], 1045: [583, 231, 231], 1771: [1188, 583] };

// Prix admin en F (le serveur décide du prix : le navigateur ne peut pas le changer)
const PRIX_ADMIN = [
  { id: "110",  nom: "110 Diamants",  prix_admin: 800 },
  { id: "231",  nom: "231 Diamants",  prix_admin: 1600 },
  { id: "341",  nom: "341 Diamants",  prix_admin: 2300 },
  { id: "462",  nom: "462 Diamants",  prix_admin: 3200 },
  { id: "583",  nom: "583 Diamants",  prix_admin: 3600 },
  { id: "693",  nom: "693 Diamants",  prix_admin: 4300 },
  { id: "814",  nom: "814 Diamants",  prix_admin: 5100 },
  { id: "1045", nom: "1045 Diamants", prix_admin: 7100 },
  { id: "1188", nom: "1188 Diamants", prix_admin: 7600 },
  { id: "1771", nom: "1771 Diamants", prix_admin: 10300 },
  { id: "2420", nom: "2420 Diamants", prix_admin: 13600 },
];

const empreinte = (s) => crypto.createHash('sha256').update(String(s)).digest();
const h3 = (nom) => crypto.createHash('sha256').update(String(nom)).digest('hex').slice(0, 3);

function admins() {
  const brut = process.env.ADMIN_CODES || (process.env.ADMIN_CODE ? 'Admin:' + process.env.ADMIN_CODE + ':fondateur' : '');
  return brut.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
    const p = x.split(':').map((y) => y.trim());
    return p.length >= 2 && p[0] && p[1] ? { nom: p[0], code: p[1], fondateur: String(p[2] || '').toLowerCase() === 'fondateur' } : null;
  }).filter(Boolean);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const liste = admins(), cle = process.env.KORA_API_KEY;
  if (!liste.length || !cle) return res.status(500).json({ erreur: 'config' });
  if (req.method !== 'POST') return res.status(405).end();

  const b = req.body || {};
  const f = empreinte(b.code || '');
  const admin = liste.find((a) => crypto.timingSafeEqual(f, empreinte(a.code)));
  if (!admin) { await new Promise((ok) => setTimeout(ok, 800)); return res.status(401).json({ erreur: 'code' }); }

  const H = { 'X-API-Key': cle, 'Content-Type': 'application/json' };
  const kora = async (chemin, opt = {}) => {
    const r = await fetch(KORA + chemin, { headers: H, signal: AbortSignal.timeout(30000), ...opt });
    return { status: r.status, d: await r.json().catch(() => ({})) };
  };
  const produits = async () => ((await kora('/products')).d.products || []).filter((p) => p.game === 'Free Fire');
  const parNombre = (liste_p, n) => liste_p.find((p) => String(p.name).replace(/\D/g, '') === String(n));

  try {
    // 1) Vérifier l'UID du joueur
    if (b.action === 'verifier') {
      const uid = String(b.uid || '');
      if (!/^[0-9]{9,15}$/.test(uid)) return res.status(400).json({ erreur: 'uid' });
      const p = (await produits())[0];
      if (!p) return res.status(200).json({ checked: false });
      const r = await kora('/check-player', { method: 'POST', body: JSON.stringify({ product_id: p.id, player_id: uid }) });
      if (r.status === 422 || (r.d.error && r.d.error.code === 'invalid_player')) return res.status(200).json({ checked: true, valid: false });
      if (r.d.error) return res.status(200).json({ checked: false });
      return res.status(200).json({ checked: r.d.checked, valid: r.d.valid, player_name: r.d.player_name || null, packs: PRIX_ADMIN });
    }

    // 2) Créer le lien de paiement Kora au prix admin
    if (b.action === 'payer') {
      const item = PRIX_ADMIN.find((p) => p.id === String(b.pack));
      if (!item || !/^[0-9]{9,15}$/.test(String(b.uid)) || !/^\+?[0-9]{8,15}$/.test(String(b.phone))) return res.status(400).json({ erreur: 'requete' });
      const premier = (RECETTES[item.id] || [Number(item.id)])[0];
      const produit = parNombre(await produits(), premier);
      if (!produit) { console.error('ADMIN-RECHARGE : article Kora introuvable pour ' + premier); return res.status(200).json({ erreur: 'indisponible' }); }
      const hote = 'https://' + req.headers.host;
      const visible = b.visible === true ? '1' : '0'; // 1 = l'admin accepte que sa recharge soit affichée aux autres admins, 0 = anonyme
      const reference = 'ADM-' + item.id + '-' + h3(admin.nom) + visible + crypto.randomBytes(4).toString('hex'); // 3 premiers caractères = quel admin, puis 1 caractère = visibilité
      const r = await kora('/checkout', { method: 'POST', body: JSON.stringify({
        product_id: produit.id, player_id: String(b.uid), price: item.prix_admin, reference, payment_method: 'method_2',
        customer: { phone: String(b.phone).startsWith('+') ? b.phone : '+' + b.phone },
        return_url: hote + '/admin.html', callback_url: hote + '/api/kora-notification',
      }) });
      if (r.d.error || !r.d.payment_url) { console.error('ADMIN-RECHARGE : /checkout refusé : ' + JSON.stringify(r.d.error || r.d)); return res.status(200).json({ erreur: 'indisponible' }); }
      return res.status(200).json({ payment_url: r.d.payment_url });
    }

    // 3) Suivre sa recharge (seul son auteur et le fondateur peuvent la lire)
    if (b.action === 'statut') {
      const id = String(b.order || '');
      if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return res.status(400).json({ status: 'inconnu' });
      const o = (await kora('/orders/' + id)).d.order;
      const m = o && /^ADM-(\d+)-([a-f0-9]+)(?:-(\d+))?$/.exec(o.reference || '');
      if (!m || (!admin.fondateur && m[2].slice(0, 3) !== h3(admin.nom))) return res.status(404).json({ status: 'inconnu' });
      let status = o.status;
      if (status === 'delivered') {
        const suivants = (RECETTES[Number(m[1])] || []).length - 1;
        for (let i = 2; i <= suivants + 1; i++) {
          const r = (await kora('/orders?reference=' + encodeURIComponent(o.reference + '-' + i))).d;
          const x = r.order || (r.orders && r.orders[0]);
          if (!x) { status = 'processing'; break; }
          if (x.status === 'failed') { status = 'failed'; break; }
          if (x.status !== 'delivered') status = 'processing';
        }
      }
      return res.status(200).json({ status, article: m[1] + ' Diamants', player_id: o.player_id, player_name: o.player_name || null });
    }
    return res.status(400).json({ erreur: 'action' });
  } catch (e) {
    console.error('ADMIN-RECHARGE : ' + e.message);
    return res.status(200).json({ erreur: 'indisponible' });
  }
};
