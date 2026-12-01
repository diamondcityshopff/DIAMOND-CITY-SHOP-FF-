// creer-paiement.js - MADA - Version avec vrais Product ID Chariow
const CHARI0W_API_KEY = process.env.CHARIOW_API_KEY;
const STORE_DOMAIN = "iqprqmfc.mychariow.com";

const PRODUCTS = {
  "110":  "prd_fjg4tvxv",
  "231":  "prd_ufvq57wq",
  "341":  "prd_fo5ys2n1",
  "462":  "prd_rgwg2qf6",
  "583":  "prd_vj42z12q",
  "693":  "prd_4rbtwer4",
  "814":  "prd_483m519x",
  "1045": "prd_68vx0fu7",
  "1188": "prd_wlolohp0",
  "1771": "prd_e8rztupv",
  "2420": "prd_wniygoz1",
};

exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Content-Type": "application/json",
  };
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }
  try {
    const body = JSON.parse(event.body || "{}");
    const { playerId, diamonds, amount } = body;
    const productId = PRODUCTS[String(diamonds)];
    if (!productId) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: "Pack introuvable: " + diamonds }) };
    }
    if (!playerId) {
      return { statusCode: 400, headers, body: JSON.stringify({ error: "ID joueur manquant" }) };
    }
    const res = await fetch("https://api.chariow.com/v1/checkouts", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${CHARI0W_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        product_id: productId,
        metadata: { playerId: String(playerId), diamonds: String(diamonds) },
        success_url: `https://${STORE_DOMAIN}/success`,
        custom_fields: [{ name: "playerId", value: String(playerId) }],
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      console.log("Chariow error:", data);
      return { statusCode: 500, headers, body: JSON.stringify({ error: "Erreur Chariow", details: data }) };
    }
    const checkoutUrl = data.checkout_url || data.url || data.checkout?.url;
    return { statusCode: 200, headers, body: JSON.stringify({ checkoutUrl }) };
  } catch (e) {
    console.log("Erreur:", e);
    return { statusCode: 500, headers, body: JSON.stringify({ error: e.message }) };
  }
};
