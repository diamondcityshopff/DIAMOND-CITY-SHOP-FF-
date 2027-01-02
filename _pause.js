// /api/admin-commandes?f=pause : le site est-il en pause ? (fournisseur Kora en pause, ou pause manuelle du fondateur)
// Pause manuelle : clé Redis dcs:pause = '1' (admin.html, carte « Pause du site »).
// Pause automatique : on interroge Kora (catalogue), au plus 1 fois par minute ; HTTP 503 ou page/JSON qui parle de pause/maintenance = pause.
const { redis, stockage } = require('./admin-commandes.js');
const KORA = 'https://koratopup.com/api/v1';

async function sondeKora() {
  const cle = process.env.KORA_API_KEY; if (!cle) return false;
  try {
    const r = await fetch(KORA + '/products', { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(7000) });
    const t = (await r.text().catch(() => '')).slice(0, 4000);
    if (r.status === 503) return true;
    if (!r.ok && /pause|maintenance|r[ée]approvisionn/i.test(t)) return true;
    if (r.ok && !/^\s*[\[{]/.test(t) && /pause|maintenance/i.test(t)) return true; // page HTML de pause renvoyée avec un code 200
    return false;
  } catch (e) { return false; } // réseau coupé / délai dépassé : on ne ferme pas le site pour ça
}

async function etat() {
  if (!stockage()) return { pause: false };
  try {
    if ((await redis(['GET', 'dcs:pause'])) === '1') return { pause: true, source: 'manuel' };
    let a = await redis(['GET', 'dcs:pause:auto']);
    if (a !== '1' && a !== '0') { a = (await sondeKora()) ? '1' : '0'; await redis(['SET', 'dcs:pause:auto', a, 'EX', '60']); }
    return a === '1' ? { pause: true, source: 'kora' } : { pause: false };
  } catch (e) { return { pause: false }; }
}
async function reglerManuel(on) { if (on) await redis(['SET', 'dcs:pause', '1']); else { await redis(['DEL', 'dcs:pause']); await redis(['DEL', 'dcs:pause:auto']); } }

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'public, s-maxage=15, stale-while-revalidate=30');
  if (req.method !== 'GET') return res.status(405).end();
  const e = await etat();
  return res.status(200).json({ pause: !!e.pause });
};
module.exports.etat = etat;
module.exports.reglerManuel = reglerManuel;
