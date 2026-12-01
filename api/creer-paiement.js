const KORA_SECRET = process.env.CLE_API_KORA;

const PACKS = {
  "110":  { amount: 800, diamonds: 110 },
  "231":  { amount: 1700, diamonds: 231 },
  "341":  { amount: 2400, diamonds: 341 },
  "462":  { amount: 3200, diamonds: 462 },
  "583":  { amount: 3700, diamonds: 583 },
  "693":  { amount: 4400, diamonds: 693 },
  "814":  { amount: 5150, diamonds: 814 },
  "1045": { amount: 7100, diamonds: 1045 },
  "1188": { amount: 7650, diamonds: 1188 },
  "1771": { amount: 10500, diamonds: 1771 },
  "2420": { amount: 13650, diamonds: 2420 },
};

exports.handler = async (event) => {
  try {
    if (event.httpMethod !== "POST") {
      return { statusCode: 405, body: JSON.stringify({ error: "Method not allowed" }) };
    }
    const { pack, player_id, phone, currency } = JSON.parse(event.body || "{}");
    const p = PACKS[pack];
    if (!p || !player_id) {
      return { statusCode: 400, body: JSON.stringify({ error: "Pack ou UID manquant" }) };
    }
    const reference = "DC-" + Date.now() + "-" + player_id;
    const r = await fetch("https://api.korapay.com/merchant/api/v1/charges/initialize", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + KORA_SECRET,
      },
      body: JSON.stringify({
        amount: p.amount,
        currency: currency || "XOF",
        reference: reference,
        narration: p.diamonds + " diamants - UID " + player_id,
        customer: { email: "client@diamondcityshop.com", name: "UID " + player_id },
        metadata: { pack: pack, player_id: player_id, phone: phone || "" },
        redirect_url: "https://diamondcityshopff.vercel.app/",
      }),
    });
    const d = await r.json();
    if (d.status && d.data && d.data.checkout_url) {
      return { statusCode: 200, body: JSON.stringify({ payment_url: d.data.checkout_url, reference }) };
    }
    return { statusCode: 400, body: JSON.stringify({ error: d.message || "Kora error", details: d }) };
  } catch (e) {
    return { statusCode: 500, body: JSON.stringify({ error: e.message }) };
  }
};
