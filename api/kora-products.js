export default async function handler(req, res) {
  try {
    const r = await fetch('https://koratopup.com/api/v1/products', {
      headers: { 'X-API-Key': process.env.KORA_API_KEY }
    });
    const data = await r.json();
    return res.status(200).json(data);
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
