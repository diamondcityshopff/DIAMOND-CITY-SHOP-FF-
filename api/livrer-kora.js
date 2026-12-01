export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST only' });
  }
  try {
    const { product_id, player_id, zone_id } = req.body;

    const r = await fetch('https://koratopup.com/api/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': process.env.KORA_API_KEY
      },
      body: JSON.stringify({
        product_id,
        player_id,
        zone_id: zone_id || null
      })
    });

    const data = await r.json();
    return res.status(r.status).json(data);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
