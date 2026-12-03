// Vercel Serverless Function : /api/kora-notification
// Kora appelle cette adresse quand une commande devient « delivered » ou « failed ».
// Rôle : pour les packs combinés, commander les petits packs restants (le 1er est déjà livré).
// Variables Vercel : KORA_API_KEY et KORA_WEBHOOK_SECRET (le secret whsec_... de ton espace partenaire Kora).
const crypto = require('crypto');
const KORA = 'https://koratopup.com/api/v1';
const RECETTES = {341:[231,110], 462:[231,231], 693:[231,231,231], 814:[583,231], 1045:[583,231,231], 1771:[1188,583]};

module.exports.config = { api: { bodyParser: false } };

const lire = (req) => new Promise((ok, ko) => { let d = ''; req.setEncoding('utf8'); req.on('data', (c) => (d += c)); req.on('end', () => ok(d)); req.on('error', ko); });

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).end();
  const cle = process.env.KORA_API_KEY, secret = process.env.KORA_WEBHOOK_SECRET;
  if (!cle || !secret) { console.error('CONFIG MANQUANTE : KORA_API_KEY ou KORA_WEBHOOK_SECRET'); return res.status(500).end(); }

  const brut = await lire(req);
  const attendu = Buffer.from('sha256=' + crypto.createHmac('sha256', secret).update(brut).digest('hex'));
  const recu = Buffer.from(String(req.headers['x-kora-signature'] || ''));
  if (attendu.length !== recu.length || !crypto.timingSafeEqual(attendu, recu)) { console.error('SIGNATURE INVALIDE : message ignoré'); return res.status(401).end(); }

  let o; try { o = JSON.parse(brut).data || {}; } catch (e) { return res.status(400).end(); }
  const m = /^DCS-(\d+)-[a-f0-9]+$/.exec(String(o.reference || ''));
  if (!m) return res.status(200).json({ ignore: true });
  if (o.status === 'failed') { console.error('À REMBOURSER : paiement ' + o.reference + ' non livré (UID ' + o.player_id + '), le montant est sur ton solde Kora'); return res.status(200).end(); }
  if (o.status !== 'delivered') return res.status(200).end();

  const reste = (RECETTES[Number(m[1])] || []).slice(1);
  if (!reste.length) return res.status(200).json({ ok: true });
  const headers = { 'X-API-Key': cle, 'Content-Type': 'application/json' };
  try {
    const liste = await (await fetch(KORA + '/products', { headers, signal: AbortSignal.timeout(20000) })).json();
    for (let i = 0; i < reste.length; i++) {
      const produit = (liste.products || []).find((p) => p.game === 'Free Fire' && String(p.name).replace(/\D/g, '') === String(reste[i]));
      if (!produit) { console.error('À TRAITER À LA MAIN : article Kora ' + reste[i] + ' introuvable (' + o.reference + ', UID ' + o.player_id + ')'); continue; }
      const r = await (await fetch(KORA + '/orders', { method: 'POST', headers, signal: AbortSignal.timeout(60000),
        body: JSON.stringify({ product_id: produit.id, player_id: o.player_id, reference: o.reference + '-' + (i + 2) }) })).json();
      if (r.error) {
        console.error('À TRAITER À LA MAIN : ' + reste[i] + ' diamants non livrés (' + r.error.code + ') ' + o.reference + ', UID ' + o.player_id);
        if (r.error.code === 'server_error' || r.error.code === 'rate_limited') return res.status(500).end(); // Kora réessaiera (même référence : sans doublon)
      } else console.log('KORA ' + r.order.status + ' : ' + reste[i] + ' diamants, ' + o.reference + ', UID ' + o.player_id);
    }
    return res.status(200).json({ ok: true });
  } catch (e) { console.error('ERREUR RÉSEAU : ' + e.message); return res.status(500).end(); }
};
