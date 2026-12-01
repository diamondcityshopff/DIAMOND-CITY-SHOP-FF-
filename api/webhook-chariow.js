export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });

  try {
    const body = req.body;
    // Chariow envoie le statut du paiement
    const status = body.status || body.data?.status;
    const playerId = body.metadata?.playerId || body.data?.metadata?.playerId || body.custom_fields?.playerId;
    const diamonds = body.metadata?.diamonds || body.data?.metadata?.diamonds;

    // Si pas payé, on ne livre pas
    if (status !== 'paid' && status !== 'success' && status !== 'completed') {
      return res.status(200).json({ ok: true, msg: 'pas encore payé' });
    }

    // Mapping Diamants -> ID Kora (à vérifier dans /api/kora-products)
    const KORA_PRODUCTS = {
      "110": 1790,
      "231": 1791,
      "341": 1792,
      "462": 1793,
      "583": 1794,
      "693": 1795,
      "814": 1796,
      "1045": 1797,
      "1188": 1798,
      "1771": 1799,
      "2420": 1800,
      "3566": 1801,
      "7299": 1802
    };

    const product_id = KORA_PRODUCTS[String(diamonds)];
    if (!product_id) return res.status(200).json({ ok: false, msg: 'produit Kora introuvable' });

    const r = await fetch('https://koratopup.com/api/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': process.env.KORA_API_KEY
      },
      body: JSON.stringify({ product_id, player_id: String(playerId) })
    });

    const data = await r.json();
    return res.status(200).json({ ok: true, kora: data });
  } catch (e) {
    return res.status(500).json({ ok: false, error: e.message });
  }
}
