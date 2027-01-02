// Vercel Serverless Function : /api/admin-gains
// Gains partagés entre les admins : progression, part de chacun, demandes de retrait envoyées au fondateur.
// Variables Vercel : KORA_API_KEY, ADMIN_CODES, et le stockage Redis (Vercel > Storage > Upstash).
// Facultatif : GAIN_SEUIL (défaut 5000), GAIN_PARTS (défaut = nombre d'admins), GAIN_DEPUIS (ex. 2026-12-12).
const crypto = require('crypto');
const cmd = require('./admin-commandes.js');
const { regrouper, synchro, ventesGagnantes, redis, stockage, administrateurs, empreinte } = cmd;
const KORA = 'https://koratopup.com/api/v1';

const PAYS = {
  ci: { nom: 'Côte d’Ivoire', indicatif: '+225', moyens: ['Orange Money', 'MTN Mobile Money', 'Moov Money', 'Wave'], longueur: [10, 10] },
  ga: { nom: 'Gabon', indicatif: '+241', moyens: ['Airtel Money', 'Moov Money'], longueur: [8, 9] },
};
const texte = (t, n) => String(t || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

async function lireDemandes() {
  if (!stockage()) return [];
  const r = await redis(['HGETALL', 'dcs:dem']);
  const paires = Array.isArray(r) ? r : Object.entries(r || {}).flat();
  const liste = [];
  for (let i = 1; i < paires.length; i += 2) { try { liste.push(JSON.parse(paires[i])); } catch (e) { /* ignorée */ } }
  return liste.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const admins = administrateurs(), cle = process.env.KORA_API_KEY;
  if (!admins.length || !cle) return res.status(500).json({ erreur: 'config' });
  if (req.method !== 'POST') return res.status(405).end();

  const b = req.body || {};
  const f = empreinte(b.code || '');
  const admin = admins.find((a) => crypto.timingSafeEqual(f, empreinte(a.code)));
  if (!admin) { await new Promise((ok) => setTimeout(ok, 800)); return res.status(401).json({ erreur: 'code' }); }

  const parts = Math.max(1, parseInt(process.env.GAIN_PARTS, 10) || admins.length);
  const seuil = parseInt(process.env.GAIN_SEUIL, 10) || 5000;
  const minimum = Math.floor(seuil / parts);

  try {
    // 1) Total cumulé des gains (enregistre d'abord les nouvelles ventes livrées)
    let ventes = null;
    try {
      const r = await fetch(KORA + '/orders', { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(15000) });
      const d = await r.json();
      ventes = regrouper(d.orders || d.data || (Array.isArray(d) ? d : []), true);
    } catch (e) { console.error('GAINS : Kora ' + e.message); }
    let pool = 0, provisoire = false;
    if (stockage()) {
      if (ventes) { try { await synchro(ventes); } catch (e) { console.error('GAINS : ' + e.message); } }
      pool = Number(await redis(['GET', 'dcs:pool'])) || 0;
    } else {
      provisoire = true; // sans stockage : total calculé sur les 50 dernières commandes seulement, aucune demande possible
      pool = ventes ? ventesGagnantes(ventes).reduce((s, v) => s + Math.round(v.gain), 0) : 0;
    }
    const demandes = await lireDemandes();
    const reclame = (nom) => demandes.filter((x) => x.admin === nom && x.statut !== 'refuse').reduce((s, x) => s + x.montant, 0);
    const part = Math.floor(Math.max(0, pool) / parts);
    const dispo = Math.max(0, part - reclame(admin.nom));
    const enAttente = demandes.some((x) => x.admin === admin.nom && x.statut === 'attente');

    // 2) Voir l'état
    if (b.action === 'etat') {
      const out = { stockage: stockage(), provisoire, seuil, parts, minimum, pool, debloque: pool >= seuil, part, reclame: reclame(admin.nom), dispo, enAttente, pays: PAYS, mes: demandes.filter((x) => x.admin === admin.nom && !x.archive).slice(0, 20) };
      if (admin.fondateur) {
        out.demandes = demandes.filter((x) => !x.archive).slice(0, 50);
        out.attente = demandes.filter((x) => x.statut === 'attente').length;
        out.equipe = admins.map((a) => ({ nom: a.nom, part, reclame: reclame(a.nom), reste: Math.max(0, part - reclame(a.nom)) }));
      }
      return res.status(200).json(out);
    }

    // 3) Réclamer sa part (la demande arrive chez le fondateur)
    if (b.action === 'reclamer') {
      if (!stockage()) return res.status(200).json({ erreur: 'stockage' });
      if (pool < seuil) return res.status(200).json({ erreur: 'verrou' });
      if (enAttente) return res.status(200).json({ erreur: 'attente' });
      const montant = Number(b.montant);
      if (!Number.isInteger(montant) || montant < minimum) return res.status(200).json({ erreur: 'montant' });
      if (montant > dispo) return res.status(200).json({ erreur: 'dispo' });
      const p = PAYS[b.pays];
      if (!p) return res.status(200).json({ erreur: 'pays' });
      if (!p.moyens.includes(b.methode)) return res.status(200).json({ erreur: 'moyen' });
      const numero = String(b.numero || '').replace(/\D/g, '');
      if (numero.length < p.longueur[0] || numero.length > p.longueur[1]) return res.status(200).json({ erreur: 'numero' });
      const id = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
      const demande = { id, admin: admin.nom, montant, pays: p.nom, methode: b.methode, indicatif: p.indicatif, numero, message: texte(b.message, 300), statut: 'attente', date: new Date().toISOString(), reponse: '' };
      await redis(['HSET', 'dcs:dem', id, JSON.stringify(demande)]);
      return res.status(200).json({ ok: true });
    }

    // 4) Le fondateur marque payé ou refuse, avec un message
    if (b.action === 'traiter') {
      if (!admin.fondateur) return res.status(403).json({ erreur: 'fondateur' });
      if (!stockage()) return res.status(200).json({ erreur: 'stockage' });
      const brut = await redis(['HGET', 'dcs:dem', String(b.id || '')]);
      if (!brut) return res.status(200).json({ erreur: 'introuvable' });
      const d = JSON.parse(brut);
      if (d.statut !== 'attente') return res.status(200).json({ erreur: 'deja' });
      if (b.decision !== 'paye' && b.decision !== 'refuse') return res.status(400).json({ erreur: 'requete' });
      d.statut = b.decision; d.reponse = texte(b.reponse, 300); d.traite = new Date().toISOString();
      await redis(['HSET', 'dcs:dem', d.id, JSON.stringify(d)]);
      return res.status(200).json({ ok: true });
    }
    // Le fondateur efface une ligne déjà traitée (payée ou refusée) pour vider sa liste.
    // Une demande payée est seulement masquée (archive) : elle reste comptée dans « réclamé », sinon la part de l'admin remonterait.
    if (b.action === 'supprimer' || b.action === 'supprimer_tout') {
      if (!admin.fondateur) return res.status(403).json({ erreur: 'fondateur' });
      if (!stockage()) return res.status(200).json({ erreur: 'stockage' });
      const cibles = b.action === 'supprimer_tout' ? demandes.filter((x) => x.statut !== 'attente' && !x.archive) : demandes.filter((x) => x.id === String(b.id || '') && x.statut !== 'attente');
      if (!cibles.length) return res.status(200).json({ erreur: 'introuvable' });
      for (const d of cibles) {
        if (d.statut === 'refuse') await redis(['HDEL', 'dcs:dem', d.id]);
        else { d.archive = true; await redis(['HSET', 'dcs:dem', d.id, JSON.stringify(d)]); }
      }
      return res.status(200).json({ ok: true, n: cibles.length });
    }
    return res.status(400).json({ erreur: 'action' });
  } catch (e) {
    console.error('GAINS : ' + e.message);
    return res.status(200).json({ erreur: 'indisponible' });
  }
};
