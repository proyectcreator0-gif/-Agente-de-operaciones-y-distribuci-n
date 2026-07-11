const fs = require('fs');
const path = require('path');

/**
 * Amazon KDP no expone una API pública de publicación.
 * Automatizarla implicaría simular el navegador, lo cual viola sus
 * términos de servicio y arriesga la cuenta. En su lugar, este módulo
 * arma el paquete completo (archivos + checklist) listo para que la
 * subida manual tome solo un par de minutos.
 */
function prepareAmazonPackage(metadata, filePaths, workDir) {
  const outDir = path.join(workDir, 'amazon-package');
  fs.mkdirSync(outDir, { recursive: true });

  filePaths.forEach(f => {
    fs.copyFileSync(f, path.join(outDir, path.basename(f)));
  });

  const priceUsd = (metadata.pricing && metadata.pricing.usd) ?? metadata.price;

  // KDP es mercado de EE.UU.: usa el contenido nativo en inglés si existe.
  const title = metadata.title_en || metadata.title;
  const description = metadata.description_en
    || metadata.description
    || (metadata.ai_summary && metadata.ai_summary.gumroad_description_suggestion)
    || '(pendiente de redactar)';

  const keywords = (metadata.keywords_en && metadata.keywords_en.length)
    ? metadata.keywords_en
    : ((metadata.keywords && metadata.keywords.length)
      ? metadata.keywords
      : ((metadata.ai_summary && metadata.ai_summary.seo_keywords_suggestion) || []));

  const checklist = `# Checklist de subida manual — Amazon KDP

Producto: ${title}
Precio sugerido: $${priceUsd} USD (KDP fija regalías en USD para el mercado de EE.UU.)

1. Entra a https://kdp.amazon.com y crea un nuevo título.
2. Título: ${title}
3. Descripción: ${description}
4. Palabras clave: ${keywords.join(', ') || '(agregar manualmente)'}
5. Sube los archivos de esta misma carpeta.
6. Fija el precio: $${priceUsd} USD
7. Publica y pega el enlace final en la fila correspondiente de Notion.
`;

  const checklistPath = path.join(outDir, 'CHECKLIST.md');
  fs.writeFileSync(checklistPath, checklist);

  return { outDir, checklistPath };
}

module.exports = { prepareAmazonPackage };
