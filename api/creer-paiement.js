const CHARNIOW_API_KEY = process.env.CHARNIOW_API_KEY;

// Prix en MGA + diamants + ID Kora à vérifier dans /api/kora-products
const PACKS = {
  "110":  { amount: 3500,  diamonds: 110 },
  "231":  { amount: 7000,  diamonds: 231 },
  "341":  { amount: 10500, diamonds: 341 },
  "462":  { amount: 14000, diamonds: 462 },
  "583":  { amount: 17500, diamonds: 583 },
  "693":  { amount: 21000, diamonds: 693 },
  "814":  { amount: 24500, diamonds: 814 },
  "1045": { amount: 31500, diamonds: 1045 },
  "1188": { amount: 35000, diamonds: 1188 },
  "1771": { amount: 52500, diamonds: 1771 },
  "2420": { amount: 70000, diamonds: 2420 },
  "3566": { amount: 105000,diamonds: 3566 },
  "7299": { amount: 210000,diamonds: 7299 },
};

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  };
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers, body: JSON.stringify({ error: 'POST only' }) };

  try {
    const { pack, player_id, phone } = JSON.parse(event.body || '{}');
    const p = PACKS[String(pack)];
    if (!p || !player_id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'pack ou player_id manquant' }) };

    const reference = 'CMD-' + Date.now() + '-' + player_id;

    const response = await fetch('https://api.chariow.com/v1/transactions/create-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${CHARNIOW_API_KEY}` },
      body: JSON.stringify({
        amount: p.amount,
        currency: 'MGA',
        description: `Diamond City - ${p.diamonds} diamants - Joueur ${player_id}`,
        callback: 'https://diamond-city-shop-ff.vercel.app/success.html',
        reference: reference,
        metadata: { playerId: player_id, diamonds: p.diamonds, reference, phone }
      })
    });
    const data = await response.json();
    if (!response.ok) return { statusCode: response.status, headers, body: JSON.stringify({ error: data }) };
    return { statusCode: 200, headers, body: JSON.stringify({ success: true, payment_url: data.payment_url, reference }) };
  } catch (e) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: e.message }) };
  }
};
