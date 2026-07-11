/**
 * RELEASE OPS AGENT — Detector (Google Apps Script)
 * Vigila una carpeta de Drive (Inbox) y dispara el pipeline de GitHub Actions
 * cuando aparece una carpeta de producto nueva con su metadata.json.
 *
 * REQUISITOS ANTES DE EJECUTAR:
 *  1. Activar el servicio avanzado "Drive API" (menú Servicios > + > Drive API).
 *  2. Definir estas Script Properties (menú Configuración del proyecto > Propiedades del script):
 *       INBOX_FOLDER_ID  -> ID de la carpeta de Drive donde entregas los productos
 *       GITHUB_REPO      -> "usuario/nombre-repo"
 *       GITHUB_TOKEN     -> Personal Access Token con permiso de "Contents: read/write"
 *  3. Ejecutar la función setup() UNA vez manualmente y autorizar los permisos.
 */

const PROPS = PropertiesService.getScriptProperties();

function setup() {
  const startToken = Drive.Changes.getStartPageToken().startPageToken;
  PROPS.setProperty('DRIVE_PAGE_TOKEN', startToken);

  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('checkForNewProducts')
    .timeBased()
    .everyMinutes(10)
    .create();

  Logger.log('Setup completo. Trigger creado cada 10 min. Page token inicial: ' + startToken);
}

function checkForNewProducts() {
  const inboxId = PROPS.getProperty('INBOX_FOLDER_ID');
  const pageToken = PROPS.getProperty('DRIVE_PAGE_TOKEN');

  if (!inboxId || !pageToken) {
    throw new Error('Faltan Script Properties. Ejecuta setup() primero.');
  }

  const changes = Drive.Changes.list(pageToken, { includeRemoved: false });

  (changes.items || []).forEach(change => {
    const file = change.file;
    if (!file) return;

    const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
    const isInsideInbox = (file.parents || []).some(p => p.id === inboxId);

    if (isFolder && isInsideInbox) {
      processNewProductFolder(file.id, file.title);
    }
  });

  if (changes.nextPageToken) {
    PROPS.setProperty('DRIVE_PAGE_TOKEN', changes.nextPageToken);
  }
}

function processNewProductFolder(folderId, folderName) {
  const metadata = readMetadata(folderId);

  if (!metadata) {
    Logger.log('Carpeta "' + folderName + '" sin metadata.json válido, se ignora por ahora.');
    return;
  }

  // Evita re-disparar si ya se procesó (marca la carpeta con una propiedad)
  const alreadyProcessedKey = 'processed_' + folderId;
  if (PROPS.getProperty(alreadyProcessedKey)) {
    Logger.log('Carpeta "' + folderName + '" ya fue procesada, se ignora.');
    return;
  }

  triggerGithubPipeline(folderId, folderName);
  PROPS.setProperty(alreadyProcessedKey, 'true');
}

function readMetadata(folderId) {
  const folder = DriveApp.getFolderById(folderId);
  const files = folder.getFilesByName('metadata.json');

  if (!files.hasNext()) return null;

  try {
    return JSON.parse(files.next().getBlob().getDataAsString());
  } catch (e) {
    Logger.log('Error parseando metadata.json: ' + e);
    return null;
  }
}

function triggerGithubPipeline(folderId, folderName) {
  const repo = PROPS.getProperty('GITHUB_REPO');
  const token = PROPS.getProperty('GITHUB_TOKEN');

  // El payload va liviano a propósito: el límite de client_payload de GitHub
  // es de ~64 KB, y la metadata completa (con el árbol de archivos) puede
  // superarlo fácilmente. GitHub Actions descarga la carpeta completa de
  // Drive de todos modos, así que lee metadata.json directamente de ahí.
  const url = 'https://api.github.com/repos/' + repo + '/dispatches';
  const payload = {
    event_type: 'new-product',
    client_payload: {
      folderId: folderId,
      folderName: folderName
    }
  };

  const response = UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json'
    },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  Logger.log('Dispatch enviado para "' + folderName + '": ' + response.getResponseCode());
}

/**
 * Utilidad opcional: ejecútala manualmente para reprocesar una carpeta
 * (por ejemplo, si falló el pipeline y quieres reintentar).
 */
function reprocessFolder(folderId) {
  PROPS.deleteProperty('processed_' + folderId);
  const folder = DriveApp.getFolderById(folderId);
  processNewProductFolder(folderId, folder.getName());
}
