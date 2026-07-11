/**
 * Crea una preferencia de cobro en Mercado Pago (Checkout Pro).
 * folderId se guarda como external_reference: es lo que el webhook
 * usa después para saber qué carpeta de Drive entregar al comprador.
 */
async function createPreference(metadata, folderId) {
  // Precio limpio del mercado mexicano: no es una conversión de otro precio,
  // es el valor que tú definiste para Mercado Pago en metadata.json (pricing.mxn).
  const price = Number(
    (metadata.pricing && metadata.pricing.mxn) ?? metadata.price
  ) || 0;
  const currency = process.env.MP_CURRENCY || 'MXN';

  const body = {
    items: [
      {
        title: metadata.title,
        description: (metadata.description || '').slice(0, 250),
        quantity: 1,
        currency_id: currency,
        unit_price: price
      }
    ],
    external_reference: folderId
  };

  if (process.env.LANDING_BASE_URL) {
    body.back_urls = {
      success: `${process.env.LANDING_BASE_URL}/`,
      pending: `${process.env.LANDING_BASE_URL}/`,
      failure: `${process.env.LANDING_BASE_URL}/`
    };
    body.auto_return = 'approved';
  }

  if (process.env.MP_WEBHOOK_URL) {
    body.notification_url = process.env.MP_WEBHOOK_URL;
  }

  const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    throw new Error(`Mercado Pago API error: ${res.status} ${await res.text()}`);
  }

  const data = await res.json();

  // init_point es de producción; sandbox_init_point sirve para probar con
  // credenciales de prueba. Usa el que corresponda a tu access token.
  return { checkoutUrl: data.init_point || data.sandbox_init_point, preferenceId: data.id };
}

module.exports = { createPreference };
