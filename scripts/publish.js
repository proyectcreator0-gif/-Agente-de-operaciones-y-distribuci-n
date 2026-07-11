const fs = require('fs');
const path = require('path');
const { downloadFolder, moveFolderOutOfInbox } = require('./lib/drive');
const { createCatalogEntry } = require('./lib/notion');
const { createPreference } = require('./lib/mercadopago');
const { publishToGumroad } = require('./lib/gumroad');
const { generateLandingPage } = require('./lib/landing');
const { prepareAmazonPackage } = require('./lib/amazon-package');
const { notifyTelegram } = require('./lib/telegram');

/**
 * Publica en Mercado Pago y Gumroad en paralelo. Si uno de los dos falla,
 * el otro sigue adelante: es un modelo híbrido, no una cadena que se cae
 * completa por un canal caído. Al final se avisa cuál falló, si aplica.
 */
async function publishToBothChannels(metadata, folderId, productFiles) {
  const results = await Promise.allSettled([
    createPreference(metadata, folderId),
    publishToGumroad(metadata, productFiles)
  ]);

  const [mpResult, gumroadResult] = results;

  const checkoutMercadoPago = mpResult.status === 'fulfilled' ? mpResult.value.checkoutUrl : null;
  const checkoutGumroad = gumroadResult.status === 'fulfilled' ? gumroadResult.value : null;

  const errors = [];
  if (mpResult.status === 'rejected') errors.push(`Mercado Pago: ${mpResult.reason.message}`);
  if (gumroadResult.status === 'rejected') errors.push(`Gumroad: ${gumroadResult.reason.message}`);

  if (!checkoutMercadoPago && !checkoutGumroad) {
    throw new Error('Fallaron ambos canales de venta: ' + errors.join(' | '));
  }

  return { checkoutMercadoPago, checkoutGumroad, errors };
}

async function main() {
  const folderId = process.env.FOLDER_ID;
  const folderName = process.env.FOLDER_NAME || folderId;
  const repoRoot = process.env.GITHUB_WORKSPACE || '.';

  const workDir = path.join(repoRoot, 'release-tmp', folderId);

  console.log(`Descargando archivos de "${folderName}"...`);
  const files = await downloadFolder(folderId, workDir);

  // La metadata completa (incluido el mapa exacto de archivos que genera
  // el DPKE) viaja DENTRO de la carpeta del producto, no en el dispatch de
  // GitHub — así no hay límite de tamaño de payload que la trunque.
  const metadataPath = path.join(workDir, 'metadata.json');
  if (!fs.existsSync(metadataPath)) {
    throw new Error('No se encontró metadata.json en la carpeta descargada. Corre el pipeline DPKE antes de entregar el producto.');
  }
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf-8'));

  const productFiles = files.filter(f => {
    const name = path.basename(f);
    return name !== 'metadata.json' && name !== 'metadata_summary.md';
  });

  console.log('Publicando en Mercado Pago y Gumroad (en paralelo)...');
  const { checkoutMercadoPago, checkoutGumroad, errors } = await publishToBothChannels(metadata, folderId, productFiles);

  console.log('Generando página del producto con ambos botones de compra...');
  const { pageUrl } = generateLandingPage(
    metadata,
    { mercadopago: checkoutMercadoPago, gumroad: checkoutGumroad },
    repoRoot
  );

  console.log('Preparando paquete de Amazon KDP (opcional, subida manual)...');
  const { checklistPath } = prepareAmazonPackage(metadata, productFiles, workDir);

  console.log('Indexando en Notion (metadata detallada, incluye mapa de archivos)...');
  await createCatalogEntry(metadata, {
    mercadopago: checkoutMercadoPago,
    gumroad: checkoutGumroad,
    landing: pageUrl,
    amazonPackage: null
  });

  console.log('Archivando carpeta fuera de Inbox...');
  let archived = null;
  try {
    archived = await moveFolderOutOfInbox(folderId);
  } catch (err) {
    // No hacemos fallar todo el pipeline por esto: el producto ya se
    // publicó. Solo avisamos para que se revise manualmente.
    console.error('No se pudo archivar la carpeta automáticamente:', err.message);
  }

  const sellsInUsd = metadata.pricing && metadata.pricing.usd > 0;
  const missingEnglish = sellsInUsd && (!metadata.title_en || !metadata.description_en);

  const mensaje = [
    `*${metadata.title}* procesado`,
    `Página: ${pageUrl}`,
    checkoutMercadoPago ? `Mercado Pago: ${checkoutMercadoPago}` : `Mercado Pago: no se pudo publicar`,
    checkoutGumroad ? `Gumroad: ${checkoutGumroad}` : `Gumroad: no se pudo publicar`,
    missingEnglish ? `Aviso: se publicó en Gumroad sin title_en/description_en — revisa el listado en inglés a mano` : null,
    errors.length ? `Avisos: ${errors.join(' | ')}` : null,
    `Amazon KDP: paquete listo como artefacto del workflow, pendiente subida manual (~5 min)`,
    archived
      ? `Carpeta archivada fuera de Inbox`
      : `Aviso: no se pudo archivar la carpeta automáticamente, revisa permisos del service account`
  ].filter(Boolean).join('\n');

  await notifyTelegram(mensaje);
  console.log('Pipeline completo. Checklist en: ' + checklistPath);
}

main().catch(async (err) => {
  console.error(err);
  try {
    await notifyTelegram(`Error procesando producto: ${err.message}`);
  } catch (_) {
    // si Telegram también falla, no queremos que tape el error original
  }
  process.exit(1);
});
