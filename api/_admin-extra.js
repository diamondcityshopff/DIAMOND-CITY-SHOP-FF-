// /api/admin-extra : (1) demandes d'affiche / vidéo pub des admins, (2) compteur de visites des admins.
// Même authentification que le reste du tableau (ADMIN_CODES). Stockage : Redis Upstash (déjà utilisé par les gains).
const crypto = require('crypto');
const { redis, stockage, administrateurs, empreinte } = require('./admin-commandes.js');

const TYPES = { affiche: 'Affiche (images + texte)', video: 'Vidéo + texte' };
const MAX_IMG = 3, MAX_OCTETS_IMG = 260000, MAX_TOTAL = 720000; // texte base64 ; Upstash REST refuse les requêtes > 1 Mo
const fin = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const lire = (r) => { const p = Array.isArray(r) ? r : Object.entries(r || {}).flat(); const o = {}; for (let i = 0; i + 1 < p.length; i += 2) o[p[i]] = p[i + 1]; return o; };

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).end();
  const liste = administrateurs();
  if (!liste.length) return res.status(500).json({ erreur: 'config' });
  const b = req.body || {};
  const fourni = empreinte(b.code || '');
  const admin = liste.find((a) => crypto.timingSafeEqual(fourni, empreinte(a.code)));
  if (!admin) { await new Promise((ok) => setTimeout(ok, 800)); return res.status(401).json({ erreur: 'code' }); }
  if (!stockage()) return res.status(200).json({ erreur: 'stockage' });
  const fond = !!admin.fondateur, action = b.action;
  try {
    // ---------- Visites ----------
    if (action === 'visite') {
      // une visite par connexion ; jamais plus d'une toutes les 30 minutes par admin
      const k = 'dcs:vis:nx:' + crypto.createHash('sha256').update(admin.nom).digest('hex').slice(0, 16);
      const nx = await redis(['SET', k, '1', 'NX', 'EX', '1800']);
      if (nx) { await redis(['HINCRBY', 'dcs:visites', admin.nom, '1']); await redis(['HSET', 'dcs:visites:der', admin.nom, new Date().toISOString()]); }
      return res.status(200).json({ ok: true, compte: !!nx });
    }
    if (action === 'visites') {
      if (!fond) return res.status(403).json({ erreur: 'fondateur' });
      const n = lire(await redis(['HGETALL', 'dcs:visites'])), d = lire(await redis(['HGETALL', 'dcs:visites:der']));
      return res.status(200).json({ admins: liste.map((a) => ({ nom: a.nom, fondateur: !!a.fondateur, visites: Number(n[a.nom]) || 0, derniere: d[a.nom] || null })) });
    }

    // ---------- Top clients : vente faite hors du site (boutique Kora), ajoutée à la main par le fondateur ----------
    if (action === 'top_ajouter') {
      if (!fond) return res.status(403).json({ erreur: 'fondateur' });
      const uid = String(b.uid || '').trim(), montant = Math.round(Number(b.montant)), date = String(b.date || new Date().toISOString()).slice(0, 10);
      const pseudo = fin(b.pseudo, 24) || 'Joueur';
      if (!/^[0-9]{6,20}$/.test(uid) || !(montant > 0 && montant <= 1000000) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(Date.parse(date))) return res.status(200).json({ erreur: 'donnees' });
      const pack = Number.isInteger(Number(b.pack)) && Number(b.pack) > 0 && Number(b.pack) <= 100000 ? Number(b.pack) : 0;
      const heure = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.heure || '')) ? String(b.heure) : '';
      let ts = Number(b.ts); const maintenant = Date.now();
      if (!Number.isFinite(ts) || ts < maintenant - 90 * 86400000 || ts > maintenant + 10 * 60000) ts = maintenant;
      const m = date.slice(0, 7), base = 'MAN-' + uid + '-' + date + '-' + montant + (heure ? '-' + heure.replace(':', '') : '');
      const LUA_TOP = "if redis.call('SET',KEYS[1],'1','NX') then redis.call('ZINCRBY',KEYS[2],ARGV[1],ARGV[2]) redis.call('HINCRBY',KEYS[3],ARGV[2],1) redis.call('HSET',KEYS[4],ARGV[2],ARGV[3]) redis.call('EXPIRE',KEYS[2],8000000) redis.call('EXPIRE',KEYS[3],8000000) redis.call('EXPIRE',KEYS[4],8000000) end return 1";
      const deja = await redis(['EXISTS', 'dcs:topv:' + base]);
      if (Number(deja)) return res.status(200).json({ erreur: 'deja' });
      await redis(['EVAL', LUA_TOP, '4', 'dcs:topv:' + base, 'dcs:top:' + m, 'dcs:topn:' + m, 'dcs:topp:' + m, String(montant), uid, pseudo]);
      // « Lonely vient de recharger » : alimente la petite notification du site (24 h, une fois par visiteur)
      await redis(['LPUSH', 'dcs:feed', JSON.stringify({ id: crypto.randomBytes(5).toString('hex'), pseudo, ts, pack })]);
      await redis(['LTRIM', 'dcs:feed', '0', '29']);
      return res.status(200).json({ ok: true, mois: m });
    }

    // ---------- Demandes d'affiche ----------
    const tout = async () => Object.values(lire(await redis(['HGETALL', 'dcs:aff']))).map((s) => { try { return JSON.parse(s); } catch (e) { return null; } }).filter(Boolean).sort((a, c) => String(c.date).localeCompare(String(a.date)));

    if (action === 'aff_demander') {
      const type = TYPES[b.type] ? b.type : null;
      if (!type) return res.status(400).json({ erreur: 'type' });
      let wa = '';
      if (type === 'video') {
        wa = String(b.whatsapp || '').replace(/[^\d+]/g, '');
        if (!/^\+?\d{8,16}$/.test(wa)) return res.status(200).json({ erreur: 'whatsapp' });
      }
      const mes = (await tout()).filter((x) => x.admin === admin.nom && x.statut === 'attente');
      if (mes.length >= 3) return res.status(200).json({ erreur: 'trop' });
      const id = Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
      const dem = { id, admin: admin.nom, type, message: fin(b.message, 400), whatsapp: wa, date: new Date().toISOString(), statut: 'attente', texte: '', lien: '', nbImages: 0 };
      await redis(['HSET', 'dcs:aff', id, JSON.stringify(dem)]);
      return res.status(200).json({ ok: true, id });
    }
    if (action === 'aff_mes') {
      const mes = (await tout()).filter((x) => x.admin === admin.nom);
      return res.status(200).json({ demandes: mes });
    }
    if (action === 'aff_liste') {
      if (!fond) return res.status(403).json({ erreur: 'fondateur' });
      const l = await tout();
      return res.status(200).json({ demandes: l, attente: l.filter((x) => x.statut === 'attente').length });
    }
    if (action === 'aff_supprimer') {
      const id = fin(b.id, 40), brut = await redis(['HGET', 'dcs:aff', id]);
      if (!brut) return res.status(200).json({ ok: true });
      const dem = JSON.parse(brut);
      if (!fond && dem.admin !== admin.nom) return res.status(403).json({ erreur: 'acces' });
      await redis(['HDEL', 'dcs:aff', id]); await redis(['DEL', 'dcs:affimg:' + id]);
      return res.status(200).json({ ok: true });
    }
    if (action === 'aff_images') {
      const id = fin(b.id, 40), brut = await redis(['HGET', 'dcs:aff', id]);
      if (!brut) return res.status(404).json({ erreur: 'introuvable' });
      const dem = JSON.parse(brut);
      if (!fond && dem.admin !== admin.nom) return res.status(403).json({ erreur: 'acces' });
      const im = await redis(['GET', 'dcs:affimg:' + id]);
      return res.status(200).json({ images: im ? JSON.parse(im) : [] });
    }
    if (action === 'aff_livrer') {
      if (!fond) return res.status(403).json({ erreur: 'fondateur' });
      const id = fin(b.id, 40), brut = await redis(['HGET', 'dcs:aff', id]);
      if (!brut) return res.status(404).json({ erreur: 'introuvable' });
      const dem = JSON.parse(brut);
      const imgs = (Array.isArray(b.images) ? b.images : []).slice(0, MAX_IMG);
      for (const im of imgs) if (typeof im !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(im) || im.length > MAX_OCTETS_IMG) return res.status(200).json({ erreur: 'image' });
      if (imgs.reduce((t, im) => t + im.length, 0) > MAX_TOTAL) return res.status(200).json({ erreur: 'image' });
      const texte = fin(b.texte, 1500).replace(/ {2,}/g, ' ');
      let lien = fin(b.lien, 300);
      if (lien && !/^https?:\/\//i.test(lien)) lien = '';
      if (!texte && !imgs.length && !lien) return res.status(200).json({ erreur: 'vide' });
      if (imgs.length) await redis(['SET', 'dcs:affimg:' + id, JSON.stringify(imgs)]);
      Object.assign(dem, { statut: 'livree', texte, lien, nbImages: imgs.length, dateLivraison: new Date().toISOString() });
      await redis(['HSET', 'dcs:aff', id, JSON.stringify(dem)]);
      return res.status(200).json({ ok: true });
    }
    return res.status(400).json({ erreur: 'requete' });
  } catch (e) { console.error('EXTRA : ' + e.message); return res.status(200).json({ erreur: 'indisponible' }); }
};
