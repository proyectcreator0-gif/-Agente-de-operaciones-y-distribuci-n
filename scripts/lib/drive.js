const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

function getDriveClient() {
  const keyJson = Buffer.from(process.env.GDRIVE_SA_KEY_BASE64, 'base64').toString('utf-8');
  const credentials = JSON.parse(keyJson);

  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/drive.readonly']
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

module.exports = { downloadFolder };
