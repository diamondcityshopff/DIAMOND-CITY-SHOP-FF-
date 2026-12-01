const CHARNIOW_API_KEY = process.env.CHARNIOW_API_KEY;

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json'
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Méthode non autorisée' }) };
  }

  try {
    const { amount, playerId, diamonds } = JSON.parse(event.body || '{}');

    if (!amount || !playerId || !diamonds) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: 'amount, playerId, diamonds requis' }) };
    }

    const response = await fetch('https://api.chariow.com/v1/transactions/create-payment', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${CHARNIOW_API_KEY}`
      },
      body: JSON.stringify({
        amount,
        currency: 'MGA',
        description: `Diamond City - ${diamonds} diamants - Joueur ${playerId}`,
        callback: 'https://diamond-city-shop-ff.vercel.app/success.html',
        metadata: { playerId, diamonds }
      })
    });

    const data = await response.json();

    if (!response.ok) {
      return { statusCode: response.status, headers, body: JSON.stringify({ error: data }) };
    }

    return { statusCode: 200, headers, body: JSON.stringify({ success: true, payment_url: data.payment_url }) };

  } catch (error) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: error.message }) };
  }
};
