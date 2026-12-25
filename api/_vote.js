// Vercel Serverless Function : /api/vote
// Sondage « Quel jeu veux-tu qu'on ajoute ? » — 1 vote par téléphone.
// GET  /api/vote?d=<jeton>&s=<sondage>   -> la liste des jeux ; les résultats ne sont renvoyés qu'à ceux qui ont déjà voté
// POST {code}               -> (fondateur) les résultats complets
// POST {d, choix}            -> enregistre le vote (1 seul par jeton) puis renvoie les résultats
// Utilise le même stockage Redis (Upstash) que le reste du site. Aucune variable à ajouter.
// Pour ajouter / retirer un jeu : modifie OPTIONS ci-dessous (garde les identifiants courts, en minuscules).
const { redis, stockage, administrateurs, empreinte } = require('./admin-commandes.js');
const crypto = require('crypto');

// Plusieurs sondages : « jeux1 » (quel jeu ajouter) et « mode » (mode du tournoi DCS Cup). Change le nom d'un sondage pour le recommencer à zéro.
const SONDAGES = {
  jeux1: { question: 'Quel jeu aimeriez-vous qu\'on ajoute en premier ?', options: [
    { id: 'pubg', nom: 'PUBG Mobile' }, { id: 'mlbb', nom: 'Mobile Legends' }, { id: 'delta', nom: 'Delta Force' },
    { id: 'blood', nom: 'Blood Strike' }, { id: 'roblox', nom: 'Roblox' } ] },
  mode: { question: 'DCS Cup : quel mode pour le tournoi ?', options: [
    { id: 'normal', nom: '🎯 Normal : kills + classement' },
    { id: 'headshot', nom: '💀 Headshot only : tirs à la tête' } ] },
};
// Plusieurs clients peuvent partager la même adresse réseau (réseaux mobiles) : on limite seulement les abus, pas un vote par adresse.
const MAX_PAR_ADRESSE = 12;
const jetonOk = (d) => typeof d === 'string' && /^[a-f0-9]{16,64}$/.test(d);

async function resultats(OPTIONS, K) {
  const plat = (await redis(['HGETALL', K.compte])) || [];
  const r = {}; OPTIONS.forEach((o) => { r[o.id] = 0; });
  for (let i = 0; i < plat.length; i += 2) if (r[plat[i]] !== undefined) r[plat[i]] = Number(plat[i + 1]) || 0;
  return r;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const nom = String((req.method === 'GET' ? (req.query || {}).s : (req.body || {}).s) || 'jeux1');
  if (!Object.prototype.hasOwnProperty.call(SONDAGES, nom)) return res.status(400).json({ erreur: 'sondage' });
  const OPTIONS = SONDAGES[nom].options, QUESTION = SONDAGES[nom].question;
  const K = { appareils: 'dcs:vote:' + nom + ':app', compte: 'dcs:vote:' + nom + ':nb', adr: 'dcs:vote:' + nom + ':adr:' };
  if (!stockage()) return res.status(200).json({ erreur: 'stockage' });
  try {
    if (req.method === 'GET') {
      const d = (req.query || {}).d;
      const choix = jetonOk(d) ? await redis(['HGET', K.appareils, d]) : null;
      const rep = { options: OPTIONS, aVote: choix || null };
      if (choix) rep.resultats = await resultats(OPTIONS, K);
      return res.status(200).json(rep);
    }
    if (req.method !== 'POST') return res.status(405).end();
    const { d, choix, code } = req.body || {};
    // Vue du fondateur : { code } -> les résultats complets (réservé au fondateur, mêmes codes que le tableau admin)
    if (code !== undefined) {
      const fourni = empreinte(code);
      const admin = administrateurs().find((a) => crypto.timingSafeEqual(fourni, empreinte(a.code)));
      if (!admin) return res.status(401).json({ erreur: 'code' });
      if (!admin.fondateur) return res.status(403).json({ erreur: 'fondateur' });
      return res.status(200).json({ question: QUESTION, options: OPTIONS, resultats: await resultats(OPTIONS, K) });
    }
    if (!jetonOk(d) || !OPTIONS.some((o) => o.id === choix)) return res.status(400).json({ erreur: 'donnees' });

    const nouveau = await redis(['HSETNX', K.appareils, d, choix]); // 1 seulement la première fois pour ce téléphone
    if (nouveau === 1) {
      const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'inconnue';
      const cleAdr = K.adr + crypto.createHash('sha256').update(ip + '|dcs-vote').digest('hex').slice(0, 24); // on ne garde pas l'adresse elle-même
      const n = await redis(['INCR', cleAdr]);
      if (n === 1) await redis(['EXPIRE', cleAdr, '2592000']);
      if (n > MAX_PAR_ADRESSE) { await redis(['HDEL', K.appareils, d]); return res.status(429).json({ erreur: 'limite' }); }
      await redis(['HINCRBY', K.compte, choix, '1']);
    }
    const dejaVu = nouveau !== 1;
    const monChoix = dejaVu ? await redis(['HGET', K.appareils, d]) : choix;
    return res.status(200).json({ options: OPTIONS, aVote: monChoix, dejaVu, resultats: await resultats(OPTIONS, K) });
  } catch (e) {
    console.error('VOTE : ' + e.message);
    return res.status(200).json({ erreur: 'indisponible' });
  }
};
