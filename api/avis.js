// Vercel Serverless Function : /api/avis
// Avis clients : laissés APRÈS une recharge livrée (sans connexion), affichés après validation du fondateur.
// GET  /api/avis                 -> avis publiés (public)
// POST {action:'envoyer', order, note, texte}   -> un client envoie son avis (une fois par commande)
// POST {action:'liste'|'moderer', code, ...}    -> admins et fondateur : voir tous les avis, publier ou supprimer
// Demande le stockage Redis (Vercel > Storage > Upstash) et la variable KORA_API_KEY.
const crypto = require('crypto');
const cmd = require('./admin-commandes.js');
const { redis, stockage, administrateurs, empreinte } = cmd;
const KORA = 'https://koratopup.com/api/v1';
const net = (t, n) => String(t || '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const interdit = /(https?:|www\.|\.com|\.net|\.org|\.ci\b|wa\.me|t\.me|\+?\d[\d\s.-]{7,})/i; // liens et numéros de téléphone

const CORB = 'dcs:avis:corb';
async function lireCorbeille() {
  const r = await redis(['HGETALL', CORB]);
  const paires = Array.isArray(r) ? r : Object.entries(r || {}).flat();
  const liste = [];
  for (let i = 1; i < paires.length; i += 2) { try { liste.push(JSON.parse(paires[i])); } catch (e) { /* ignoré */ } }
  return liste.sort((a, b) => String(b.supprimeLe).localeCompare(String(a.supprimeLe)));
}
async function lireAvis() {
  const r = await redis(['HGETALL', 'dcs:avis']);
  const paires = Array.isArray(r) ? r : Object.entries(r || {}).flat();
  const liste = [];
  for (let i = 1; i < paires.length; i += 2) { try { liste.push(JSON.parse(paires[i])); } catch (e) { /* ignoré */ } }
  return liste.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  // Petit message « LONELY vient de recharger 231 💎 » : dernières recharges livrées du site (pseudo de jeu seulement, jamais l'UID)
  if (req.method === 'GET' && new URL(req.url, 'http://x').searchParams.get('recentes')) {
    try {
      const cle = process.env.KORA_API_KEY;
      if (!cle) return res.status(200).json({ recentes: [] });
      const r = await fetch(KORA + '/orders', { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(15000) });
      const d = await r.json();
      const liste = d.orders || d.data || (Array.isArray(d) ? d : []);
      const vues = liste
        .filter((o) => /^DCS-\d+-[a-f0-9]+$/.test(o.reference || '') && o.status === 'delivered')
        .map((o) => ({ ref: o.reference, pseudo: net(o.player_name, 24), pack: Number(/^DCS-(\d+)-/.exec(o.reference)[1]), date: o.delivered_at || o.created_at }))
        .filter((o) => o.pseudo && o.date);
      // Kora ne donne que les 50 dernières commandes (revendeurs et petits packs compris) : on garde en mémoire les vraies recharges vues,
      // pour que « il y a N jours » reste toujours juste et avance normalement.
      let toutes = vues.slice();
      if (stockage()) {
        try {
          for (const v of vues) await redis(['HSET', 'dcs:vues', v.ref, JSON.stringify(v)]);
          const r2 = await redis(['HGETALL', 'dcs:vues']);
          const p = Array.isArray(r2) ? r2 : Object.entries(r2 || {}).flat();
          const gardees = [];
          for (let i = 1; i < p.length; i += 2) { try { gardees.push(JSON.parse(p[i])); } catch (e) { /* ignoré */ } }
          toutes = gardees;
          const vieux = gardees.sort((x, y) => String(y.date).localeCompare(String(x.date))).slice(30);
          for (const v of vieux) await redis(['HDEL', 'dcs:vues', v.ref]);
        } catch (e) { toutes = vues; }
      }
      const limite = Date.now() - 72 * 3600 * 1000; // plus vieux que 3 jours : on n'affiche rien plutôt qu'une date figée
      const recentes = toutes
        .filter((o) => new Date(o.date).getTime() > limite)
        .sort((x, y) => String(y.date).localeCompare(String(x.date))).slice(0, 3)
        .map((o) => ({ pseudo: o.pseudo, pack: o.pack, date: o.date }));
      res.setHeader('Cache-Control', 's-maxage=30, stale-while-revalidate=60');
      return res.status(200).json({ recentes });
    } catch (e) { return res.status(200).json({ recentes: [] }); }
  }
  if (!stockage()) return res.status(200).json({ erreur: 'stockage', avis: [], total: 0, moyenne: 0 });
  try {
    // Avis publiés (public) : seulement pseudo de jeu, note, petit mot, pack, date. Jamais l'UID.
    if (req.method === 'GET') {
      const ok = (await lireAvis()).filter((a) => a.statut === 'ok');
      const moyenne = ok.length ? Math.round(ok.reduce((s, a) => s + a.note, 0) / ok.length * 10) / 10 : 0;
      return res.status(200).json({ total: ok.length, moyenne, avis: ok.slice(0, 12).map((a) => ({ pseudo: a.pseudo, note: a.note, texte: a.texte, pack: a.pack, jeu: a.jeu || 'freefire', date: a.date })) });
    }
    if (req.method !== 'POST') return res.status(405).end();
    const b = req.body || {};

    // Un client laisse son avis : la commande doit être livrée, et on n'accepte qu'un avis par commande
    if (b.action === 'envoyer') {
      const id = String(b.order || '');
      if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return res.status(400).json({ erreur: 'requete' });
      const note = Number(b.note), texte = net(b.texte, 200);
      if (!Number.isInteger(note) || note < 1 || note > 5) return res.status(400).json({ erreur: 'note' });
      if (interdit.test(texte)) return res.status(200).json({ erreur: 'texte' });
      if (await redis(['GET', 'dcs:avisdej:' + id])) return res.status(200).json({ erreur: 'deja' });
      const cle = process.env.KORA_API_KEY;
      if (!cle) return res.status(500).json({ erreur: 'config' });
      const r = await fetch(KORA + '/orders/' + encodeURIComponent(id), { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(15000) });
      if (r.status === 404) return res.status(200).json({ erreur: 'introuvable' });
      const d = await r.json().catch(() => ({}));
      const o = d.order || d;
      const m = /^DCS-([PD]?)(\d+)-/.exec((o && o.reference) || '');
      if (!m) return res.status(200).json({ erreur: 'introuvable' });
      if (o.status !== 'delivered') return res.status(200).json({ erreur: 'pas_livree' });
      const avisId = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
      if (!(await redis(['SET', 'dcs:avisdej:' + id, avisId, 'NX']))) return res.status(200).json({ erreur: 'deja' });
      const avis = { id: avisId, pseudo: net(o.player_name, 24) || 'Joueur', note, texte, pack: Number(m[2]), jeu: m[1] === 'P' ? 'pubg' : m[1] === 'D' ? 'delta' : 'freefire', date: new Date().toISOString(), statut: 'attente' };
      await redis(['HSET', 'dcs:avis', avisId, JSON.stringify(avis)]);
      return res.status(200).json({ ok: true });
    }

    // Modération : réservée aux admins et au fondateur (code personnel)
    if (['liste', 'moderer', 'corbeille', 'restaurer', 'ajouter'].includes(b.action)) {
      const admins = administrateurs();
      const f = empreinte(b.code || '');
      const admin = admins.find((a) => crypto.timingSafeEqual(f, empreinte(a.code)));
      if (!admin) { await new Promise((ok) => setTimeout(ok, 800)); return res.status(401).json({ erreur: 'code' }); }
      if (b.action === 'liste') return res.status(200).json({ avis: (await lireAvis()).slice(0, 100) });
      // 🗑 Corbeille : les avis supprimés restent 30 jours et peuvent être rétablis
      if (b.action === 'corbeille') {
        const l = await lireCorbeille(); const limite = Date.now() - 30 * 86400000, gardes = [];
        for (const a of l) { if (Date.parse(a.supprimeLe) < limite) await redis(['HDEL', CORB, a.id]); else gardes.push(a); }
        return res.status(200).json({ corbeille: gardes });
      }
      if (b.action === 'restaurer') {
        const rid = String(b.id || ''); const brutC = await redis(['HGET', CORB, rid]);
        if (!brutC) return res.status(200).json({ erreur: 'introuvable' });
        const a = JSON.parse(brutC); delete a.supprimeLe;
        await redis(['HSET', 'dcs:avis', rid, JSON.stringify(a)]); await redis(['HDEL', CORB, rid]);
        return res.status(200).json({ ok: true });
      }
      // ✍️ Ajouter à la main un avis réel (ex. rétabli après une suppression par erreur), avec sa date d'origine
      if (b.action === 'ajouter') {
        const note = Number(b.note), texte = net(b.texte, 200), pseudo = net(b.pseudo, 24), pack = Number(b.pack) || 0;
        if (!pseudo) return res.status(400).json({ erreur: 'pseudo' });
        if (!Number.isInteger(note) || note < 1 || note > 5) return res.status(400).json({ erreur: 'note' });
        if (interdit.test(texte)) return res.status(200).json({ erreur: 'texte' });
        let d = new Date(); if (b.date) { const t = Date.parse(String(b.date)); if (Number.isFinite(t) && t <= Date.now() && t > Date.now() - 800 * 86400000) d = new Date(t); }
        const avisId = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
        const avis = { id: avisId, pseudo, note, texte, pack: Number.isInteger(pack) && pack >= 0 && pack < 100000 ? pack : 0, date: d.toISOString(), statut: b.publier === true ? 'ok' : 'attente', ajoutManuel: true };
        await redis(['HSET', 'dcs:avis', avisId, JSON.stringify(avis)]);
        return res.status(200).json({ ok: true, id: avisId });
      }
      const id = String(b.id || '');
      const brut = await redis(['HGET', 'dcs:avis', id]);
      if (!brut) return res.status(200).json({ erreur: 'introuvable' });
      if (b.decision === 'supprimer') { const a = JSON.parse(brut); a.supprimeLe = new Date().toISOString(); await redis(['HSET', CORB, id, JSON.stringify(a)]); await redis(['HDEL', 'dcs:avis', id]); } // corbeille 30 jours
      else if (b.decision === 'ok') { const a = JSON.parse(brut); a.statut = 'ok'; await redis(['HSET', 'dcs:avis', id, JSON.stringify(a)]); }
      else return res.status(400).json({ erreur: 'requete' });
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ erreur: 'action' });
  } catch (e) {
    console.error('AVIS : ' + e.message);
    return res.status(200).json({ erreur: 'indisponible' });
  }
};
