const fs = require('fs');
const path = require('path');

function slugify(text) {
  return (text || 'producto')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'producto';
}

function escapeHtml(text) {
  return String(text || '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

/**
 * Modelo híbrido y bilingüe: cada mercado tiene su propia sección con su
 * propio idioma nativo (nunca traducción automática) y su propio precio.
 * Si falta contenido en inglés, esa sección simplemente no se muestra —
 * mejor no mostrar nada en ese idioma que mostrar español mal etiquetado
 * como inglés.
 */
function renderHtml(metadata, checkouts) {
  const priceMxn = (metadata.pricing && metadata.pricing.mxn) ?? metadata.price;
  const priceUsd = (metadata.pricing && metadata.pricing.usd) ?? metadata.price;

  const titleEs = escapeHtml(metadata.title || 'Producto digital');
  const descriptionEs = escapeHtml(metadata.description || '');
  const keywordsEs = escapeHtml((metadata.keywords || []).join(', '));

  const hasEnglishContent = Boolean(metadata.title_en && metadata.description_en);
  const titleEn = escapeHtml(metadata.title_en || '');
  const descriptionEn = escapeHtml(metadata.description_en || '');
  const keywordsEn = escapeHtml((metadata.keywords_en || []).join(', '));

  const sections = [];

  if (checkouts.mercadopago) {
    sections.push(`
  <section lang="es">
    <h1>${titleEs}</h1>
    <p>${descriptionEs}</p>
    <a class="buy mp" href="${checkouts.mercadopago}">Comprar con Mercado Pago — $${priceMxn} MXN</a>
    <p class="keywords">${keywordsEs}</p>
  </section>`);
  }

  if (checkouts.gumroad) {
    if (hasEnglishContent) {
      sections.push(`
  <section lang="en">
    <h1>${titleEn}</h1>
    <p>${descriptionEn}</p>
    <a class="buy gumroad" href="${checkouts.gumroad}">Buy with Gumroad — $${priceUsd} USD</a>
    <p class="keywords">${keywordsEn}</p>
  </section>`);
    } else {
      // No hay contenido nativo en inglés todavía: se publica igual en
      // Gumroad (eso ya pasó en publish.js), pero aquí no se inventa una
      // traducción — solo un botón simple sin copy en inglés.
      sections.push(`
  <section lang="en">
    <a class="buy gumroad" href="${checkouts.gumroad}">Buy with Gumroad — $${priceUsd} USD</a>
  </section>`);
    }
  }

  const pageTitle = hasEnglishContent ? `${titleEs} / ${titleEn}` : titleEs;
  const pageDescription = hasEnglishContent ? `${descriptionEs} ${descriptionEn}` : descriptionEs;

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${pageTitle}</title>
<meta name="description" content="${pageDescription}">
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; max-width: 640px; margin: 60px auto; padding: 0 20px; color: #1a1a1a; line-height: 1.6; }
  h1 { font-size: 26px; margin-bottom: 8px; }
  section { padding: 24px 0; }
  section + section { border-top: 1px solid #e5e5e5; }
  .buy { display: inline-block; text-align: center; color: white; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: bold; margin-top: 16px; }
  .buy.mp { background: #009ee3; }
  .buy.mp:hover { background: #0087c4; }
  .buy.gumroad { background: #ff90e8; color: #1a1a1a; }
  .buy.gumroad:hover { background: #ff6fdc; }
  .keywords { color: #777; font-size: 13px; margin-top: 24px; }
</style>
</head>
<body>${sections.join('\n')}
</body>
</html>
`;
}

/**
 * checkouts = { mercadopago: url|null, gumroad: url|null }
 * Escribe docs/{slug}/index.html dentro del repo checado por el runner.
 */
function generateLandingPage(metadata, checkouts, repoRoot) {
  const slug = (metadata.identity && metadata.identity.slug) || slugify(metadata.title);
  const dir = path.join(repoRoot, 'docs', slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), renderHtml(metadata, checkouts), 'utf-8');

  const repo = process.env.GITHUB_REPOSITORY || 'usuario/repo';
  const [owner, repoName] = repo.split('/');
  const pageUrl = `https://${owner}.github.io/${repoName}/${slug}/`;

  return { slug, pageUrl, filePath: path.join(dir, 'index.html') };
}

module.exports = { generateLandingPage, slugify };
