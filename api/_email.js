// Envoi d'emails via Brevo. La clé vient UNIQUEMENT de la variable d'environnement BREVO_API_KEY (jamais dans le code).
// Variables : BREVO_API_KEY (obligatoire), BREVO_SENDER_EMAIL (adresse d'expéditeur validée dans Brevo, obligatoire),
// BREVO_SENDER_NAME (facultatif, défaut « LO SHOP GAMING »). Si l'une des deux obligatoires manque, on n'envoie rien (le paiement n'est jamais bloqué).
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const UNITE = { freefire: 'diamants', pubg: 'UC', delta: 'Delta Coins' };
const NOM_JEU = { freefire: 'Free Fire', pubg: 'PUBG Mobile', delta: 'Delta Force' };
const fcfa = (n) => Number(n || 0).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ') + ' F';

function contenu({ nom, jeu, pack, prix, ref }) {
  const j = NOM_JEU[jeu] || 'ta recharge', u = UNITE[jeu] || '', p = esc(Number(pack) + (u ? ' ' + u : ''));
  const html = '<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;background:#0b0f1a;color:#fff;border-radius:16px;padding:24px">'
    + '<h2 style="margin:0 0 6px;color:#FFC400">LO SHOP GAMING</h2>'
    + '<p style="font-size:16px">Salut ' + esc(nom || 'joueur') + ' 👋</p>'
    + '<p>Nous avons bien reçu ta commande :</p>'
    + '<table style="width:100%;border-collapse:collapse;background:#131a2c;border-radius:12px">'
    + '<tr><td style="padding:10px 14px;color:#9fb0cf">Jeu</td><td style="padding:10px 14px;text-align:right"><b>' + esc(j) + '</b></td></tr>'
    + '<tr><td style="padding:10px 14px;color:#9fb0cf">Pack</td><td style="padding:10px 14px;text-align:right"><b>' + p + '</b></td></tr>'
    + '<tr><td style="padding:10px 14px;color:#9fb0cf">Montant</td><td style="padding:10px 14px;text-align:right"><b>' + esc(fcfa(prix)) + '</b></td></tr>'
    + '<tr><td style="padding:10px 14px;color:#9fb0cf">Référence</td><td style="padding:10px 14px;text-align:right"><b>' + esc(ref) + '</b></td></tr></table>'
    + '<p>Dès que ton paiement Mobile Money est validé, ta recharge est livrée automatiquement en quelques minutes. Rien d\'autre à faire.</p>'
    + '<p style="color:#9fb0cf;font-size:13px">Un souci ? Écris-nous sur WhatsApp : +225 05 44 53 05 96.</p></div>';
  const texte = 'Salut ' + (nom || 'joueur') + ', nous avons bien reçu ta commande : ' + j + ' ' + Number(pack) + (u ? ' ' + u : '') + ', ' + fcfa(prix) + '. Référence : ' + ref + '. Dès que ton paiement est validé, la recharge est livrée en quelques minutes. Support WhatsApp : +225 05 44 53 05 96.';
  return { html, texte, sujet: 'Commande reçue : ' + j + ' ' + Number(pack) + (u ? ' ' + u : '') + ' — LO SHOP GAMING' };
}

// Renvoie true si Brevo a accepté l'email. Ne lève jamais d'erreur.
async function confirmationCommande(cmd) {
  try {
    const cle = process.env.BREVO_API_KEY, exp = process.env.BREVO_SENDER_EMAIL;
    if (!cle || !exp || !cmd || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(String(cmd.to || ''))) return false;
    const c = contenu(cmd);
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', signal: AbortSignal.timeout(5000),
      headers: { 'api-key': cle, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender: { name: process.env.BREVO_SENDER_NAME || 'LO SHOP GAMING', email: exp }, to: [{ email: cmd.to, name: String(cmd.nom || '').slice(0, 60) || undefined }], subject: c.sujet, htmlContent: c.html, textContent: c.texte, tags: ['commande'] }),
    });
    if (!r.ok) { console.error('EMAIL : Brevo a refusé (HTTP ' + r.status + ')'); return false; }
    return true;
  } catch (e) { console.error('EMAIL : ' + e.message); return false; }
}

module.exports = { confirmationCommande, contenu };
