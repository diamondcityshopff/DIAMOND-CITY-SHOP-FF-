// Vercel Serverless Function : /api/creer-paiement
// Crée un lien de paiement Kora (POST /checkout) pour les clients des pays Kora (prix en F).
// Clé Kora : Vercel > Settings > Environment Variables > KORA_API_KEY (jamais dans ce fichier).
const crypto = require('crypto');
const KORA = 'https://koratopup.com/api/v1';
const { JEUX, produit: produitJeu } = require('./_jeux.js');

// 'method_2' = frais 4 % (moins cher, couverture moins large) ; 'auto' = le plus fiable (frais 8 %, bascule seul sur l'autre).
const MOYEN = 'method_2';

// Prix de vente en F : c'est le SERVEUR qui décide du prix, jamais le navigateur.
const PRIX = {9001:1550, 9002:7750, 110:750, 231:1600, 341:2300, 462:3200, 583:3600, 693:4300, 814:5100, 1045:7100, 1188:7600, 1771:10300, 2420:13600};
// Serveur Europe : prix en F, décidés ici aussi. Pas de packs combinés en Europe.
// 9001 / 9002 = abonnements Europe (hebdo / mensuel), ouverts à partir de ABO_OUVERTURE.
const PRIX_EUROPE = {125:800, 263:1600, 663:4050, 1350:7500, 2750:16150, 9001:1550, 9002:7750};
const ABO = { 9001: /hebdo|semaine|week/i, 9002: /mois|month|mensuel/i };
// Les abonnements s'ouvrent le 27/12/2026 à 14h (Abidjan = UTC). Pour décaler : variable Vercel ABO_OUVERTURE (ex. 2026-12-28T14:00:00Z).
const ABO_OUVERTURE = Date.parse(process.env.ABO_OUVERTURE || '2026-12-27T14:00:00Z');
// Garde-fou : le site ouvre l'Europe le 20 décembre 2026 à 00h00 (heure du téléphone du client). Ici on refuse avant le 19/12 à 21h00 UTC (= minuit à Madagascar),
// pour qu'un client qui change la date de son téléphone ne puisse pas commander en avance. Pour décaler : variable Vercel EUROPE_OUVERTURE (ex. 2026-12-27T21:00:00Z).
const EUROPE_OUVERTURE = Date.parse(process.env.EUROPE_OUVERTURE || '2026-12-19T21:00:00Z');
// Article Europe chez Kora : « Free Fire Europe 110 Diamants » (nom exact). On cherche « Free Fire Europe » dans le jeu ou le nom de l'article.
const EUROPE = /free\s*fire\s*europe/i;
const estEurope = (p) => EUROPE.test([p.game, p.name].filter(Boolean).join(' '));
const prixDe = (table, pack) => (Object.prototype.hasOwnProperty.call(table, pack) ? table[pack] : undefined);
// Packs combinés : le 1er pack de la liste est payé par le lien Kora, les suivants sont commandés par api/kora-notification.js
const RECETTES = {341:[231,110], 462:[231,231], 693:[231,231,231], 814:[583,231], 1045:[583,231,231], 1771:[1188,583]};

const ipClient = (req) => String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || '').split(',')[0].trim();

// PUBG Mobile (UC) et Delta Force (Coins) : même principe que Free Fire. Les combinés (ex. 985 UC = 660 + 325) : le lien Kora paie le 1er morceau,
// api/kora-notification.js commande les suivants un par un sur le même ID joueur (voir _combos.js).
async function payerAutreJeu(req, res, cfg) {
  if ((await require('./_pause.js').etat()).pause) return res.status(200).json({ error: 'pause', pause: true });
  const cle = process.env.KORA_API_KEY;
  const { pack, player_id, phone, session, points } = req.body || {};
  const prix = Object.prototype.hasOwnProperty.call(cfg.prix, pack) ? cfg.prix[pack] : undefined;
  if (!cle || !prix || !cfg.idRegex.test(String(player_id)) || !/^\+?[0-9]{8,15}$/.test(String(phone))) { console.error('DIAG : requête ' + cfg.nom + ' refusée (clé ' + (cle ? 'ok' : 'ABSENTE') + ', pack ' + pack + (prix ? ' ok' : ' inconnu') + ')'); return res.status(400).json({ error: 'invalid_request' }); }
  const headers = { 'X-API-Key': cle, 'Content-Type': 'application/json' };
  try {
    const premier = (cfg.recettes[pack] || [pack])[0];
    const liste = (await (await fetch(KORA + '/products', { headers, signal: AbortSignal.timeout(20000) })).json()).products || [];
    const art = produitJeu(liste, cfg, premier);
    if (!art) { console.error('DIAG : article Kora introuvable pour ' + premier + ' ' + cfg.unite + ' (' + cfg.nom + '). Articles reçus : ' + liste.map((p) => p.game + ' / ' + p.name).join(' ; ')); return res.status(200).json({ error: 'indisponible' }); }
    let remise = 0;
    if (points && session) { try { remise = (await require('./_compte.js').pointsUtilisables(session, prix)).remise || 0; } catch (e) { remise = 0; } }
    const aPayer = prix - remise, hote = 'https://' + req.headers.host;
    const reference = 'DCS-' + cfg.pre + pack + '-' + crypto.randomBytes(4).toString('hex');
    const r = await fetch(KORA + '/checkout', { method: 'POST', headers, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ product_id: art.id, player_id: String(player_id), price: aPayer, reference, payment_method: MOYEN,
        customer: { phone: String(phone).startsWith('+') ? phone : '+' + phone }, return_url: hote + '/recharge.html?g=' + cfg.id, callback_url: hote + '/api/kora-notification' }) });
    const d = await r.json();
    if (d.error || !d.payment_url) { console.error('DIAG : /checkout refusé (' + cfg.nom + ') : ' + JSON.stringify(d.error || d)); return res.status(200).json({ error: 'indisponible' }); }
    if (session) { try { await require('./_compte.js').enregistrer(session, reference, pack, aPayer, false, remise, { jeu: cfg.id, pp: prix, tel: phone, ip: ipClient(req) }); } catch (e) { /* le paiement passe quand même */ } }
    return res.status(200).json({ payment_url: d.payment_url });
  } catch (e) { console.error('DIAG : erreur réseau (' + cfg.nom + ') : ' + e.message); return res.status(200).json({ error: 'indisponible' }); }
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  if ((await require('./_pause.js').etat()).pause) return res.status(200).json({ error: 'pause', pause: true });
  const cle = process.env.KORA_API_KEY;
  const { pack, player_id, phone, serveur, session, points, jeu } = req.body || {};
  if (jeu === 'pubg' || jeu === 'delta') return payerAutreJeu(req, res, JEUX[jeu]); // PUBG Mobile / Delta Force
  const europe = serveur === 'europe';
  const prix = prixDe(europe ? PRIX_EUROPE : PRIX, pack);
  if (!cle || !prix || !/^[0-9]{9,15}$/.test(String(player_id)) || !/^\+?[0-9]{8,15}$/.test(String(phone))) {
    console.error('DIAG : requête refusée (clé Kora ' + (cle ? 'ok' : 'ABSENTE') + ', pack ' + pack + (prix ? ' ok' : ' inconnu') + ', UID/téléphone mal formé ?)');
    return res.status(400).json({ error: 'invalid_request' });
  }
  if (ABO[pack] && Date.now() < ABO_OUVERTURE) { console.error('DIAG : abonnement pas encore ouvert'); return res.status(200).json({ error: 'indisponible' }); }
  if (europe && Date.now() < EUROPE_OUVERTURE) { console.error('DIAG : serveur Europe pas encore ouvert'); return res.status(200).json({ error: 'indisponible' }); }
  const headers = { 'X-API-Key': cle, 'Content-Type': 'application/json' };
  try {
    const premier = europe ? pack : (RECETTES[pack] || [pack])[0];
    const liste = await (await fetch(KORA + '/products', { headers, signal: AbortSignal.timeout(20000) })).json();
    const tous = liste.products || [];
    const nomOk = (p) => (ABO[pack] ? ABO[pack].test(String(p.name)) : String(p.name).replace(/\D/g, '') === String(premier));
    const produit = ABO[pack]
      ? (tous.find((p) => /free\s*fire/i.test(p.game || '') && !estEurope(p) && nomOk(p)) || (europe ? tous.find((p) => estEurope(p) && nomOk(p)) : null)) // abonnements : serveur MENA
      : tous.find((p) => (europe ? estEurope(p) : (p.game === 'Free Fire' && !estEurope(p))) && nomOk(p));
    if (!produit) { console.error('DIAG : article Kora introuvable pour ' + premier + ' diamants' + (europe ? ' (serveur Europe)' : '') + '. Articles reçus : ' + (liste.error ? JSON.stringify(liste.error) : (liste.products || []).map((p) => p.game + ' / ' + p.name + (p.region ? ' / ' + p.region : '')).join(' ; '))); return res.status(200).json({ error: 'indisponible' }); }

    // points fidélité : le serveur calcule la remise (jamais le navigateur)
    let remise = 0;
    if (points && session) { try { remise = (await require('./_compte.js').pointsUtilisables(session, prix)).remise || 0; } catch (e) { remise = 0; } }
    const aPayer = prix - remise;
    const hote = 'https://' + req.headers.host;
    const reference = 'DCS-' + pack + '-' + crypto.randomBytes(4).toString('hex'); // le pack est lu plus tard dans la référence
    const r = await fetch(KORA + '/checkout', {
      method: 'POST', headers, signal: AbortSignal.timeout(30000),
      body: JSON.stringify({
        product_id: produit.id, player_id: String(player_id), price: aPayer, reference, payment_method: MOYEN,
        customer: { phone: String(phone).startsWith('+') ? phone : '+' + phone },
        return_url: hote + '/freefire.html', callback_url: hote + '/api/kora-notification',
      }),
    });
    const d = await r.json();
    if (d.error || !d.payment_url) { console.error('DIAG : /checkout refusé : ' + JSON.stringify(d.error || d)); return res.status(200).json({ error: 'indisponible' }); }
    if (session) { try { await require('./_compte.js').enregistrer(session, reference, pack, aPayer, europe, remise, { jeu: 'freefire', pp: prix, tel: phone, ip: ipClient(req) }); } catch (e) { /* le paiement passe quand même */ } }
    return res.status(200).json({ payment_url: d.payment_url });
  } catch (e) {
    console.error('DIAG : erreur réseau : ' + e.message);
    return res.status(200).json({ error: 'indisponible' });
  }
};
