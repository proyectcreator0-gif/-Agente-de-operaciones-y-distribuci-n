const fs = require('fs');
const FormData = require('form-data');

async function publishToGumroad(metadata, filePaths) {
  const form = new FormData();
  form.append('name', metadata.title);
  form.append('description', metadata.description || '');
  form.append('price', Math.round((metadata.price || 0) * 100)); // Gumroad espera centavos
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
