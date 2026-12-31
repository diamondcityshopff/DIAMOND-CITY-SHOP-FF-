// Vercel Serverless Function : /api/admin-commandes?f=recents
// Dernières recharges (« Lonely vient de recharger »), tous jeux : ajoutées à la main par le fondateur OU automatiquement à chaque livraison.
// Public : ne renvoie que le pseudo, l'heure, le pack et le jeu, sur 24 h.
const { redis, stockage } = require('./admin-commandes.js');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'public, s-maxage=20, stale-while-revalidate=60');
  if (req.method !== 'GET') return res.status(405).end();
  if (!stockage()) return res.status(200).json({ recents: [] });
  try {
    const brut = (await redis(['LRANGE', 'dcs:feed', '0', '9'])) || [];
    const limite = Date.now() - 24 * 3600 * 1000;
    const recents = brut.map((x) => { try { return JSON.parse(x); } catch (e) { return null; } })
      .filter((e) => e && e.id && e.pseudo && e.ts > limite && e.ts <= Date.now() + 60000)
      .slice(0, 5).map((e) => ({ id: String(e.id), pseudo: String(e.pseudo).slice(0, 24), ts: e.ts, pack: Number(e.pack) > 0 ? Number(e.pack) : 0, jeu: e.jeu === 'pubg' || e.jeu === 'delta' ? e.jeu : 'freefire' }));
    return res.status(200).json({ recents });
  } catch (e) { return res.status(200).json({ recents: [] }); }
};
