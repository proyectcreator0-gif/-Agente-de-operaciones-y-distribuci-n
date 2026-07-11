const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

function getDriveClient() {
  const keyJson = Buffer.from(process.env.GDRIVE_SA_KEY_BASE64, 'base64').toString('utf-8');
  const credentials = JSON.parse(keyJson);

  // Scope completo (no solo readonly): el paso de archivado necesita mover
  // la carpeta del producto fuera de Inbox, lo que requiere escritura.
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/drive']
  });

  return google.drive({ version: 'v3', auth });
}

async function downloadFolder(folderId, destDir) {
  const drive = getDriveClient();
  fs.mkdirSync(destDir, { recursive: true });

  const res = await drive.files.list({
    q: `'${folderId}' in parents and trashed = false`,
    fields: 'files(id, name, mimeType)'
  });

  const downloaded = [];

  for (const file of res.data.files || []) {
    if (file.mimeType === 'application/vnd.google-apps.folder') continue;

    const destPath = path.join(destDir, file.name);
    const dest = fs.createWriteStream(destPath);

    const fileRes = await drive.files.get(
      { fileId: file.id, alt: 'media' },
      { responseType: 'stream' }
    );

    await new Promise((resolve, reject) => {
      fileRes.data.pipe(dest).on('finish', resolve).on('error', reject);
    });

    downloaded.push(destPath);
  }

  return downloaded;
}

/**
 * Archivado automático: mueve la carpeta del producto un nivel hacia
 * arriba, sacándola de Inbox y dejándola al lado de Inbox (como hija de
 * la carpeta que contiene a Inbox). Así la cola de entrada queda vacía.
 *
 * No recibe el ID de Inbox como parámetro: lo deduce del propio padre
 * actual de la carpeta (que por definición es Inbox, ya que de ahí vino
 * el disparo del pipeline).
 */
async function moveFolderOutOfInbox(folderId) {
  const drive = getDriveClient();

  const current = await drive.files.get({ fileId: folderId, fields: 'parents' });
  const inboxId = (current.data.parents || [])[0];
  if (!inboxId) {
    throw new Error('No se pudo determinar la carpeta Inbox actual del producto.');
  }

  const inboxFolder = await drive.files.get({ fileId: inboxId, fields: 'parents' });
  const rootId = (inboxFolder.data.parents || [])[0];
  if (!rootId) {
    throw new Error('No se pudo determinar la carpeta raíz (padre de Inbox). ¿Inbox está en "Mi unidad" directamente?');
  }

  await drive.files.update({
    fileId: folderId,
    addParents: rootId,
    removeParents: inboxId,
    fields: 'id, parents'
  });

  return { from: inboxId, to: rootId };
}

module.exports = { downloadFolder, moveFolderOutOfInbox };
