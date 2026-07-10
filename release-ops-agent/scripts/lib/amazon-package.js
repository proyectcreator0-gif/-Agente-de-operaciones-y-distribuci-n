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

  const checklist = `# Checklist de subida manual — Amazon KDP

Producto: ${metadata.title}
Precio sugerido: ${metadata.price}

1. Entra a https://kdp.amazon.com y crea un nuevo título.
2. Título: ${metadata.title}
3. Descripción: ${metadata.description || '(pendiente de redactar)'}
4. Palabras clave: ${(metadata.keywords || []).join(', ') || '(agregar manualmente)'}
5. Sube los archivos de esta misma carpeta.
6. Fija el precio: ${metadata.price}
7. Publica y pega el enlace final en la fila correspondiente de Notion.
`;

  const checklistPath = path.join(outDir, 'CHECKLIST.md');
  fs.writeFileSync(checklistPath, checklist);

  return { outDir, checklistPath };
}

module.exports = { prepareAmazonPackage };
