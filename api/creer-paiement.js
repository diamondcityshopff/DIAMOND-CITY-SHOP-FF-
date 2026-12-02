// Vercel Serverless Function : /api/creer-paiement
// Crée un lien de paiement Kora (POST /checkout) pour les clients des pays Kora (prix en F).
// Clé Kora : Vercel > Settings > Environment Variables > KORA_API_KEY (jamais dans ce fichier).
const crypto = require('crypto');
const KORA = 'https://koratopup.com/api/v1';

// 'method_2' = frais 4 % (moins cher, couverture moins large) ; 'auto' = le plus fiable (frais 8 %, bascule seul sur l'autre).
const MOYEN = 'method_2';

// Prix de vente en F : c'est le SERVEUR qui décide du prix, jamais le navigateur.
const PRIX = {110:800, 231:1700, 341:2400, 462:3200, 583:3700, 693:4400, 814:5150, 1045:7100, 1188:7650, 1771:10500, 2420:13650};
// Packs combinés : le 1er pack de la liste est payé par le lien Kora, les suivants sont commandés par api/kora-notification.js
const RECETTES = {341:[231,110], 462:[231,231], 693:[231,231,231], 814:[583,231], 1045:[583,231,231], 1771:[1188,583]};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const cle = process.env.KORA_API_KEY;
  const { pack, player_id, phone } = req.body || {};
  const prix = PRIX[pack];
  if (!cle || !prix || !/^[0-9]{9,15}$/.test(String(player_id)) || !/^\+?[0-9]{8,15}$/.test(String(phone))) {
    console.error('DIAG : requête refusée (clé Kora ' + (cle ? 'ok' : 'ABSENTE') + ', pack ' + pack + (prix ? ' ok' : ' inconnu') + ', UID/téléphone mal formé ?)');
    return res.status(400).json({ error: 'invalid_request' });
  }
  const headers = { 'X-API-Key': cle, 'Content-Type': 'application/json' };
  try {
    const premier = (RECETTES[pack] || [pack])[0];
    const liste = await (await fetch(KORA + '/products', { headers, signal: AbortSignal.timeout(20000) })).json();
    const produit = (liste.products || []).find((p) => p.game === 'Free Fire' && String(p.name).replace(/\D/g, '') === String(premier));
    if (!produit) { console.error('DIAG : article Kora introuvable pour ' + premier + ' diamants. Articles reçus : ' + (liste.error ? JSON.stringify(liste.error) : (liste.products || []).map((p) => p.game + ' / ' + p.name).join(' ; '))); return res.status(200).json({ error: 'indisponible' }); }

    const hote = 'https://' + req.headers.host;
    const reference = 'DCS-' + pack + '-' + crypto.randomBytes(4).toString('hex'); // le pack est lu plus tard dans la référence
    const r = await fetch(KORA + '/checkout', {
      method: 'POST', headers, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        product_id: produit.id, player_id: String(player_id), price: prix, reference, payment_method: MOYEN,
        customer: { phone: String(phone).startsWith('+') ? phone : '+' + phone },
        return_url: hote + '/', callback_url: hote + '/api/kora-notification',
      }),
    });
    const d = await r.json();
    if (d.error || !d.payment_url) { console.error('DIAG : /checkout refusé : ' + JSON.stringify(d.error || d)); return res.status(200).json({ error: 'indisponible' }); }
    return res.status(200).json({ payment_url: d.payment_url });
  } catch (e) {
    console.error('DIAG : erreur réseau : ' + e.message);
    return res.status(200).json({ error: 'indisponible' });
  }
};
