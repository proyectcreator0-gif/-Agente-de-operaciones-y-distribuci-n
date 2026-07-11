const fs = require('fs');
const FormData = require('form-data');

async function publishToGumroad(metadata, filePaths) {
  // Contenido nativo en inglés, escrito a mano — nunca traducción
  // automática del español. Si falta, se avisa fuerte en vez de publicar
  // en inglés con texto en español.
  const title = metadata.title_en;
  const description = metadata.description_en;

  if (!title || !description) {
    console.warn('AVISO: falta title_en/description_en en metadata.json. Se publica igual, pero revisa el listado en Gumroad manualmente.');
  }

  // Precio limpio del mercado EE.UU./internacional: pricing.usd, no una
  // conversión del precio en MXN. Asume que tu cuenta de Gumroad está
  // configurada en USD (Settings → General → Currency).
  const price = Number(
    (metadata.pricing && metadata.pricing.usd) ?? metadata.price
  ) || 0;

  const form = new FormData();
  form.append('name', title || metadata.title);
  form.append('description', description || metadata.description || '');
  form.append('price', Math.round(price * 100)); // Gumroad espera centavos
  form.append('published', 'true');

  const createRes = await fetch(
    `https://api.gumroad.com/v2/products?access_token=${process.env.GUMROAD_ACCESS_TOKEN}`,
    { method: 'POST', body: form }
  );
  const created = await createRes.json();

  if (!created.success) {
    throw new Error(`Gumroad create error: ${JSON.stringify(created)}`);
  }

  const productId = created.product.id;

  for (const filePath of filePaths) {
    const fileForm = new FormData();
    fileForm.append('access_token', process.env.GUMROAD_ACCESS_TOKEN);
    fileForm.append('file', fs.createReadStream(filePath));

    await fetch(`https://api.gumroad.com/v2/products/${productId}/files`, {
      method: 'POST',
      body: fileForm
    });
  }

  return created.product.short_url;
}

module.exports = { publishToGumroad };
