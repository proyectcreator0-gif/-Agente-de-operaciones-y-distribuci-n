/**
 * Release Ops Agent — Worker de entrega
 *
 * Recibe el webhook de Mercado Pago cuando un pago se aprueba, confirma el
 * estado directamente contra la API de Mercado Pago (nunca confía en el
 * payload del webhook a ciegas), genera un link de descarga temporal desde
 * Google Drive usando el mismo service account del pipeline de publicación,
 * y envía el archivo al comprador por correo vía Resend.
 *
 * Es idempotente: si Mercado Pago reintenta el mismo webhook (lo hace),
 * usa Workers KV para no mandar el correo dos veces.
 */

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') {
      return new Response('ok', { status: 200 });
    }

    let paymentId = new URL(request.url).searchParams.get('data.id')
      || new URL(request.url).searchParams.get('id');

    let body = null;
    try { body = await request.json(); } catch (_) { /* algunos pings no traen body */ }
    if (!paymentId && body && body.data && body.data.id) paymentId = body.data.id;

    if (!paymentId) {
      return new Response('sin id de pago, se ignora', { status: 200 });
    }

    try {
      const payment = await getPayment(paymentId, env.MERCADOPAGO_ACCESS_TOKEN);

      if (payment.status !== 'approved') {
        return new Response(`pago en estado "${payment.status}", aun no se entrega`, { status: 200 });
      }

      const folderId = payment.external_reference;
      const buyerEmail = payment.payer && payment.payer.email;
      if (!folderId || !buyerEmail) {
        return new Response('pago aprobado pero sin folderId o email, revisar manualmente', { status: 200 });
      }

      const alreadyDelivered = await env.DELIVERED_KV.get(String(paymentId));
      if (alreadyDelivered) {
        return new Response('ya entregado antes, se ignora el reintento', { status: 200 });
      }

      const links = await getDownloadLinks(folderId, env);
      if (!links.length) {
        return new Response('no se encontraron archivos para entregar', { status: 200 });
      }

      await sendDeliveryEmail(buyerEmail, links, env);
      await env.DELIVERED_KV.put(String(paymentId), 'true', { expirationTtl: 60 * 60 * 24 * 90 });

      if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
        await notifyTelegram(`Venta entregada: ${buyerEmail} (pago ${paymentId})`, env);
      }

      return new Response('entregado', { status: 200 });
    } catch (err) {
      console.error(err);
      // Responder 200 aunque falle: si devolvemos error, Mercado Pago
      // reintenta indefinidamente el mismo webhook. Preferimos loguear
      // y que quede evidencia en Telegram para revisión manual.
      if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
        await notifyTelegram(`Error entregando pago ${paymentId}: ${err.message}`, env).catch(() => {});
      }
      return new Response('error interno registrado: ' + err.message, { status: 200 });
    }
  }
};

async function getPayment(paymentId, token) {
  const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) throw new Error('No se pudo consultar el pago en Mercado Pago');
  return res.json();
}

function base64UrlEncode(bytesOrString) {
  const bytes = typeof bytesOrString === 'string'
    ? new TextEncoder().encode(bytesOrString)
    : bytesOrString;
  let binary = '';
  bytes.forEach(b => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

/**
 * Autenticación de service account sin librerías de Node (Workers no
 * soporta el paquete googleapis): se firma un JWT a mano con Web Crypto.
 */
async function getDriveAccessToken(env) {
  const key = JSON.parse(atob(env.GDRIVE_SA_KEY_BASE64));
  const now = Math.floor(Date.now() / 1000);

  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: key.client_email,
    scope: 'https://www.googleapis.com/auth/drive',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now
  };

  const unsigned = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(claim))}`;

  const pem = key.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const binaryKey = Uint8Array.from(atob(pem), c => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    binaryKey.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(unsigned)
  );

  const jwt = `${unsigned}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`
  });

  const tokenData = await tokenRes.json();
  if (!tokenData.access_token) throw new Error('No se pudo autenticar con Google: ' + JSON.stringify(tokenData));
  return tokenData.access_token;
}

async function getDownloadLinks(folderId, env) {
  const accessToken = await getDriveAccessToken(env);

  const listRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=%27${folderId}%27+in+parents+and+trashed=false&fields=files(id,name,mimeType)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const listData = await listRes.json();
  const files = (listData.files || []).filter(f =>
    f.mimeType !== 'application/vnd.google-apps.folder' &&
    f.name !== 'metadata.json' &&
    f.name !== 'metadata_summary.md'
  );

  const links = [];
  for (const file of files) {
    // Da permiso de lectura pública SOLO a ese archivo puntual (no a la
    // carpeta completa), para poder generar un link de descarga directa.
    await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}/permissions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'reader', type: 'anyone' })
    });
    links.push({ name: file.name, url: `https://drive.google.com/uc?export=download&id=${file.id}` });
  }
  return links;
}

async function sendDeliveryEmail(toEmail, links, env) {
  const linksHtml = links.map(l => `<li><a href="${l.url}">${l.name}</a></li>`).join('');
  const html = `<h2>Gracias por tu compra</h2>
<p>Aqui tienes tu(s) archivo(s):</p>
<ul>${linksHtml}</ul>
<p>Si tienes problemas para descargar, responde este correo.</p>`;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.SENDER_EMAIL,
      to: toEmail,
      subject: 'Tu compra esta lista para descargar',
      html
    })
  });

  if (!res.ok) throw new Error('No se pudo enviar el correo de entrega: ' + (await res.text()));
}

async function notifyTelegram(text, env) {
  const url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text })
  });
}
