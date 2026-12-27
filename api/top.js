// Vercel Serverless Function : /api/top
// Top clients du mois : classement par argent dépensé (ventes livrées du site), avec le nombre de recharges.
// GET  /api/top          -> les 50 premiers du mois (pseudo de jeu, dépense, nombre de recharges). Jamais l'UID. Les 5 premiers ont l'effet brillant côté site.
// POST {uid}             -> la situation d'un joueur ce mois-ci (dépense, recharges, rang, ce qu'il manque pour le top 5)
// Demande le stockage Redis (Vercel > Storage > Upstash) et KORA_API_KEY.
const cmd = require('./admin-commandes.js');
const { regrouper, synchro, redis, redisLot, stockage } = cmd;
const KORA = 'https://koratopup.com/api/v1';
let dernier = 0;
const NB_MAX = 50; // nombre de joueurs affichés dans le classement
const moisCourant = () => new Date().toISOString().slice(0, 7);

// Enregistre les nouvelles ventes livrées (au plus 1 fois par minute)
async function synchroSiBesoin() {
  if (Date.now() - dernier < 60000) return;
  dernier = Date.now();
  const cle = process.env.KORA_API_KEY;
  if (!cle) return;
  try {
    const r = await fetch(KORA + '/orders', { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(15000) });
    const d = await r.json();
    await synchro(regrouper(d.orders || d.data || (Array.isArray(d) ? d : []), true));
  } catch (e) { console.error('TOP : ' + e.message); }
}

// 👑 Champion du mois : pendant les 7 premiers jours d'un mois, on félicite le(s) meilleur(s) client(s) du mois précédent.
// apercu=1 (pour prévisualiser) : on prend le classement du mois en cours à la place.
async function champion(m, apercu) {
  const j = new Date().getUTCDate();
  if (!apercu && j > 7) return null;
  const [an, mo] = m.split('-').map(Number);
  const mp = apercu ? m : new Date(Date.UTC(an, mo - 2, 1)).toISOString().slice(0, 7);
  const plat = (await redis(['ZREVRANGE', 'dcs:top:' + mp, '0', '2', 'WITHSCORES'])) || [];
  const uids = [], scores = [];
  for (let i = 0; i < plat.length; i += 2) { uids.push(plat[i]); scores.push(Number(plat[i + 1])); }
  if (!uids.length) return null;
  const lot = await redisLot(uids.flatMap((u) => [['HGET', 'dcs:topn:' + mp, u], ['HGET', 'dcs:topp:' + mp, u]]));
  const podium = uids.map((u, i) => ({ pseudo: (lot[i * 2 + 1] && lot[i * 2 + 1].result) || 'Joueur', depense: scores[i], nb: Number((lot[i * 2] && lot[i * 2].result) || 0) }));
  return { mois: mp, pseudo: podium[0].pseudo, depense: podium[0].depense, nb: podium[0].nb, podium: podium.slice(1), jours: apercu ? 7 : 8 - j, apercu: !!apercu };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!stockage()) return res.status(200).json({ erreur: 'stockage', top: [] });
  try {
    await synchroSiBesoin();
    const m = moisCourant();
    if (req.method === 'GET') {
      const plat = (await redis(['ZREVRANGE', 'dcs:top:' + m, '0', String(NB_MAX - 1), 'WITHSCORES'])) || [];
      const uids = [], scores = [];
      for (let i = 0; i < plat.length; i += 2) { uids.push(plat[i]); scores.push(Number(plat[i + 1])); }
      const lot = uids.length ? await redisLot(uids.flatMap((u) => [['HGET', 'dcs:topn:' + m, u], ['HGET', 'dcs:topp:' + m, u]])) : [];
      const top = uids.map((u, i) => ({ rang: i + 1, pseudo: (lot[i * 2 + 1] && lot[i * 2 + 1].result) || 'Joueur', depense: scores[i], nb: Number((lot[i * 2] && lot[i * 2].result) || 0) }));
      return res.status(200).json({ mois: m, top, champion: await champion(m, req.query && req.query.apercu === '1') });
    }
    if (req.method !== 'POST') return res.status(405).end();
    const uid = String((req.body || {}).uid || '');
    if (!/^[0-9]{9,15}$/.test(uid)) return res.status(400).json({ erreur: 'uid' });
    const r = await redisLot([['ZSCORE', 'dcs:top:' + m, uid], ['ZREVRANK', 'dcs:top:' + m, uid], ['HGET', 'dcs:topn:' + m, uid], ['ZREVRANGE', 'dcs:top:' + m, '4', '4', 'WITHSCORES']]);
    const depense = Number((r[0] && r[0].result) || 0);
    const rang = r[1] && r[1].result != null ? Number(r[1].result) + 1 : null;
    const nb = Number((r[2] && r[2].result) || 0);
    const cinquieme = r[3] && r[3].result && r[3].result.length ? Number(r[3].result[1]) : null; // dépense du 5e, s'il y en a 5
    const dansTop = !!rang && rang <= 5;
    const manque = !dansTop && cinquieme != null ? Math.max(1, cinquieme - depense + 1) : 0;
    return res.status(200).json({ mois: m, depense, nb, rang, dansTop, manque, cinquieme });
  } catch (e) {
    console.error('TOP : ' + e.message);
    return res.status(200).json({ erreur: 'indisponible', top: [] });
  }
};
