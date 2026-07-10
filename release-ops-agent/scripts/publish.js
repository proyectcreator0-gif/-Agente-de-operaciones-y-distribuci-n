const path = require('path');
const { downloadFolder } = require('./lib/drive');
const { createCatalogEntry } = require('./lib/notion');
const { publishToGumroad } = require('./lib/gumroad');
const { prepareAmazonPackage } = require('./lib/amazon-package');
const { notifyTelegram } = require('./lib/telegram');

async function main() {
  const folderId = process.env.FOLDER_ID;
  const folderName = process.env.FOLDER_NAME;
  const metadata = JSON.parse(process.env.METADATA_JSON);

  const workspace = process.env.GITHUB_WORKSPACE || '.';
  const workDir = path.join(workspace, 'release-tmp', folderId);

  console.log(`Descargando archivos de "${folderName}"...`);
  const files = await downloadFolder(folderId, workDir);
  const productFiles = files.filter(f => !f.endsWith('metadata.json'));

  console.log('Publicando en Gumroad...');
  const gumroadUrl = await publishToGumroad(metadata, productFiles);

  console.log('Preparando paquete de Amazon KDP...');
  const { checklistPath } = prepareAmazonPackage(metadata, productFiles, workDir);

  console.log('Registrando en Notion...');
  await createCatalogEntry(metadata, { gumroad: gumroadUrl, amazonPackage: null });

  const mensaje = [
    `*${metadata.title}* procesado`,
    `Gumroad: ${gumroadUrl}`,
    `Amazon KDP: paquete listo como artefacto del workflow, pendiente subida manual (~5 min)`
  ].join('\n');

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
