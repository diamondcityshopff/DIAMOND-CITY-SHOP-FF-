// Vercel Serverless Function : /api/statut-commande?order=...
// Lit l'état d'une commande chez Kora (GET /orders/{id}) pour la page de suivi du client.
// Pour un pack combiné, « delivered » n'est renvoyé que quand TOUS les petits packs sont livrés.
const KORA = 'https://koratopup.com/api/v1';
const RECETTES = {341:[231,110], 462:[231,231], 693:[231,231,231], 814:[583,231], 1045:[583,231,231], 1771:[1188,583]};

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const cle = process.env.KORA_API_KEY, id = String((req.query && req.query.order) || '');
  if (!cle || !/^[A-Za-z0-9-]{8,64}$/.test(id)) return res.status(400).json({ status: 'inconnu' });
  const lire = async (chemin) => (await fetch(KORA + chemin, { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(20000) })).json();
  try {
    const o = (await lire('/orders/' + id)).order;
    const m = o && /^DCS-(\d+)-[a-f0-9]+$/.exec(o.reference || '');
    if (!m) return res.status(404).json({ status: 'inconnu' }); // seulement les commandes de ce site
    let status = o.status;
    if (status === 'delivered') {
      const suivants = (RECETTES[Number(m[1])] || []).length - 1;
      for (let i = 2; i <= suivants + 1; i++) {
        const r = await lire('/orders?reference=' + encodeURIComponent(o.reference + '-' + i));
        const x = r.order || (r.orders && r.orders[0]);
        if (!x) { status = 'processing'; break; }
        if (x.status === 'failed') { status = 'failed'; break; }
        if (x.status !== 'delivered') status = 'processing';
      }
    }
    const paye = o.payment && o.payment.customer_price;
    return res.status(200).json({ status, commande: String(o.id).slice(0, 8), article: m[1] + ' Diamants', player_id: o.player_id, player_name: o.player_name || null, montant: paye || null });
  } catch (e) {
    console.error('DIAG statut : ' + e.message);
    return res.status(200).json({ status: 'inconnu' });
  }
};
