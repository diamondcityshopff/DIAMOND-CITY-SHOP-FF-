// Vercel Serverless Function : /api/creer-paiement
// Crée un lien de paiement Kora (POST /checkout) pour les clients des pays Kora (prix en F).
// Clé Kora : Vercel > Settings > Environment Variables > KORA_API_KEY (jamais dans ce fichier).
const crypto = require('crypto');
const KORA = 'https://koratopup.com/api/v1';

// 'method_2' = frais 4 % (moins cher, couverture moins large) ; 'auto' = le plus fiable (frais 8 %, bascule seul sur l'autre).
const MOYEN = 'method_2';

// Prix de vente en F : c'est le SERVEUR qui décide du prix, jamais le navigateur.
const PRIX = {110:800, 231:1700, 341:2400, 462:3200, 583:3700, 693:4400, 814:5150, 1045:7100, 1188:7650, 1771:10500, 2420:13650};
// Serveur Europe : prix en F, décidés ici aussi. Pas de packs combinés en Europe.
const PRIX_EUROPE = {110:750, 231:1650, 583:3650, 1188:7450, 2420:14250};
// Garde-fou : le site ouvre l'Europe le 20 décembre 2026 à 00h00 (heure du téléphone du client). Ici on refuse avant le 19/12 à 21h00 UTC (= minuit à Madagascar),
// pour qu'un client qui change la date de son téléphone ne puisse pas commander en avance. Pour décaler : variable Vercel EUROPE_OUVERTURE (ex. 2026-12-27T21:00:00Z).
const EUROPE_OUVERTURE = Date.parse(process.env.EUROPE_OUVERTURE || '2026-12-19T21:00:00Z');
// Article Europe chez Kora : « Free Fire Europe 110 Diamants » (nom exact). On cherche « Free Fire Europe » dans le jeu ou le nom de l'article.
const EUROPE = /free\s*fire\s*europe/i;
const estEurope = (p) => EUROPE.test([p.game, p.name].filter(Boolean).join(' '));
const prixDe = (table, pack) => (Object.prototype.hasOwnProperty.call(table, pack) ? table[pack] : undefined);
// Packs combinés : le 1er pack de la liste est payé par le lien Kora, les suivants sont commandés par api/kora-notification.js
const RECETTES = {341:[231,110], 462:[231,231], 693:[231,231,231], 814:[583,231], 1045:[583,231,231], 1771:[1188,583]};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const cle = process.env.KORA_API_KEY;
  const { pack, player_id, phone, serveur } = req.body || {};
  const europe = serveur === 'europe';
  const prix = prixDe(europe ? PRIX_EUROPE : PRIX, pack);
  if (!cle || !prix || !/^[0-9]{9,15}$/.test(String(player_id)) || !/^\+?[0-9]{8,15}$/.test(String(phone))) {
    console.error('DIAG : requête refusée (clé Kora ' + (cle ? 'ok' : 'ABSENTE') + ', pack ' + pack + (prix ? ' ok' : ' inconnu') + ', UID/téléphone mal formé ?)');
    return res.status(400).json({ error: 'invalid_request' });
  }
  if (europe && Date.now() < EUROPE_OUVERTURE) { console.error('DIAG : serveur Europe pas encore ouvert'); return res.status(200).json({ error: 'indisponible' }); }
  const headers = { 'X-API-Key': cle, 'Content-Type': 'application/json' };
  try {
    const premier = europe ? pack : (RECETTES[pack] || [pack])[0];
    const liste = await (await fetch(KORA + '/products', { headers, signal: AbortSignal.timeout(20000) })).json();
    const produit = (liste.products || []).find((p) => (europe ? estEurope(p) : (p.game === 'Free Fire' && !estEurope(p))) && String(p.name).replace(/\D/g, '') === String(premier));
    if (!produit) { console.error('DIAG : article Kora introuvable pour ' + premier + ' diamants' + (europe ? ' (serveur Europe)' : '') + '. Articles reçus : ' + (liste.error ? JSON.stringify(liste.error) : (liste.products || []).map((p) => p.game + ' / ' + p.name + (p.region ? ' / ' + p.region : '')).join(' ; '))); return res.status(200).json({ error: 'indisponible' }); }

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
