// Vercel Serverless Function : /api/recents
// Dernières recharges confirmées par le fondateur (« Lonely vient de recharger »). Public, mais ne renvoie que le pseudo et l'heure, sur 24 h.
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
      .slice(0, 5).map((e) => ({ id: String(e.id), pseudo: String(e.pseudo).slice(0, 24), ts: e.ts, pack: Number(e.pack) > 0 ? Number(e.pack) : 0 }));
    return res.status(200).json({ recents });
  } catch (e) { return res.status(200).json({ recents: [] }); }
};
