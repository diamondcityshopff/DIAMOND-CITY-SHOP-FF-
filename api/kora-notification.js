// Vercel Serverless Function : /api/kora-notification
// Kora appelle cette adresse quand une commande devient « delivered » ou « failed ».
// Rôle : pour les packs combinés (Free Fire, PUBG, Delta Force), commander les petits packs restants un par un, sur le même ID joueur.
//  - un morceau qui échoue est recommandé automatiquement ; un morceau déjà livré n'est JAMAIS renvoyé ;
//  - si une partie est déjà livrée, on ne rembourse pas tout : on continue jusqu'au bout.
// Variables Vercel : KORA_API_KEY et KORA_WEBHOOK_SECRET (le secret whsec_... de ton espace partenaire Kora).
const crypto = require('crypto');
const { lireRef, recettesDe } = require('./_jeux.js');
const { livrerReste, balayage, noterLivraison } = require('./_combos.js');

module.exports.config = { api: { bodyParser: false } };
const lire = (req) => new Promise((ok, ko) => { let d = ''; req.setEncoding('utf8'); req.on('data', (c) => (d += c)); req.on('end', () => ok(d)); req.on('error', ko); });

module.exports = async (req, res) => {
  // Balayage quotidien (tâche planifiée Vercel) : reprend les combinés restés à moitié. Sans danger : ne fait que finir ce qui manque.
  if (req.method === 'GET') {
    if (!process.env.KORA_API_KEY) return res.status(500).end();
    try { return res.status(200).json(await balayage()); } catch (e) { console.error('BALAYAGE : ' + e.message); return res.status(500).end(); }
  }
  if (req.method !== 'POST') return res.status(405).end();
  const cle = process.env.KORA_API_KEY, secret = process.env.KORA_WEBHOOK_SECRET;
  if (!cle || !secret) { console.error('CONFIG MANQUANTE : KORA_API_KEY ou KORA_WEBHOOK_SECRET'); return res.status(500).end(); }

  const brut = await lire(req);
  const attendu = Buffer.from('sha256=' + crypto.createHmac('sha256', secret).update(brut).digest('hex'));
  const recu = Buffer.from(String(req.headers['x-kora-signature'] || ''));
  if (attendu.length !== recu.length || !crypto.timingSafeEqual(attendu, recu)) { console.error('SIGNATURE INVALIDE : message ignoré'); return res.status(401).end(); }

  let o; try { o = JSON.parse(brut).data || {}; } catch (e) { return res.status(400).end(); }
  const ref = lireRef(o.reference);
  if (!ref) return res.status(200).json({ ignore: true });
  const recette = recettesDe(ref.jeu)[ref.pack] || [ref.pack];

  if (ref.partie === 1) { // commande payée par le client
    if (o.status === 'failed') { console.error('À REMBOURSER : paiement ' + o.reference + ' non livré (UID ' + o.player_id + '), le montant est sur ton solde Kora'); return res.status(200).end(); }
    if (o.status === 'delivered' && recette.length < 2) { await noterLivraison(ref, o.player_name); return res.status(200).end(); }
    if (o.status !== 'delivered' || recette.length < 2) return res.status(200).end();
  } else if (o.status !== 'delivered' && o.status !== 'failed') return res.status(200).end(); // morceau suivant : on réagit à sa fin (livré -> suivant, échoué -> nouvel essai)

  try {
    const r = await livrerReste(ref.base, o.player_id);
    if (r.occupe) return res.status(500).end();            // un autre traitement est en cours : Kora réessaiera
    if (!r.fini && !r.abandon) return res.status(500).end(); // erreur passagère : Kora réessaiera aussi
    if (r.fini) await noterLivraison(ref, o.player_name);
    return res.status(200).json({ ok: true, ...r });
  } catch (e) { console.error('ERREUR RÉSEAU : ' + e.message); return res.status(500).end(); }
};
