// Vercel Serverless Function : /api/statut-commande?order=...
// Lit l'état d'une commande chez Kora (GET /orders/{id}) pour la page de suivi du client.
// Pack combiné : « delivered » n'est renvoyé que quand TOUS les petits packs sont livrés. Si un morceau échoue, le client voit « en cours »
// (jamais « échec ») pendant que le site recommence tout seul le morceau manquant.
const KORA = 'https://koratopup.com/api/v1';
const { statutGlobal, noterLivraison } = require('./_combos.js');
const { libelle } = require('./_jeux.js');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const cle = process.env.KORA_API_KEY, id = String((req.query && req.query.order) || '');
  if (!cle || !/^[A-Za-z0-9-]{8,64}$/.test(id)) return res.status(400).json({ status: 'inconnu' });
  try {
    const o = (await (await fetch(KORA + '/orders/' + id, { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(20000) })).json()).order;
    const g = o && o.reference ? await statutGlobal(o) : null;
    if (!g || g.ref.partie !== 1) return res.status(404).json({ status: 'inconnu' }); // seulement les commandes payées de ce site
    if (g.status === 'delivered') await noterLivraison(g.ref, o.player_name);
    const paye = o.payment && o.payment.customer_price;
    return res.status(200).json({ status: g.status, commande: String(o.id).slice(0, 8), article: libelle(g.ref.jeu, g.ref.pack), jeu: g.ref.jeu, player_id: o.player_id, player_name: o.player_name || null, montant: paye || null });
  } catch (e) {
    console.error('DIAG statut : ' + e.message);
    return res.status(200).json({ status: 'inconnu' });
  }
};
