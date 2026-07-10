# Release Ops Agent

Agente de operaciones y distribución, costo $0: entregas un producto digital en una
carpeta de Google Drive y el agente lo publica en Gumroad, lo registra en Notion y
te deja listo el paquete de Amazon KDP (subida manual de ~5 min, porque KDP no
tiene API pública).

```
Drive (entrega) → Apps Script (detector) → GitHub Actions (orquestador + vault)
   → Notion (catálogo) + Gumroad (API) + Amazon KDP (paquete listo)
   → Telegram (notificación)
```

## 0. Qué vas a necesitar (todo gratis)

- Cuenta de Google (Drive + Apps Script)
- Cuenta de GitHub
- Cuenta de Google Cloud (para el service account de Drive — no se cobra nada dentro de la cuota gratuita)
- Cuenta de Notion
- Cuenta de Gumroad
- Un bot de Telegram

---

## 1. Crear el repositorio en GitHub

1. Crea un repo nuevo (puede ser **público**, así los minutos de Actions son ilimitados).
2. Sube todo el contenido de esta carpeta al repo (`git init`, `git add .`, `git commit`, `git push`).
3. Corre `npm install` localmente una vez para generar el `package-lock.json` y súbelo también.

## 2. Crear el Service Account de Google (para que GitHub pueda leer Drive)

Apps Script corre con **tu** cuenta de Google, pero GitHub Actions necesita su
propia identidad para descargar los archivos del producto.

1. Ve a [console.cloud.google.com](https://console.cloud.google.com) → crea un proyecto nuevo.
2. **APIs & Services > Library** → busca "Google Drive API" → actívala.
3. **IAM & Admin > Service Accounts** → **Create Service Account** (nombre libre, ej. `release-ops-bot`).
4. Entra al service account creado → pestaña **Keys** → **Add Key > Create new key > JSON**. Se descarga un archivo `.json`.
5. Conviértelo a base64 en tu terminal:
   ```bash
   base64 -i tu-archivo.json | tr -d '\n' > key-base64.txt
   ```
6. Copia el email del service account (algo como `release-ops-bot@tu-proyecto.iam.gserviceaccount.com`).
7. En Google Drive, comparte la carpeta **Inbox** (donde vas a soltar tus productos) con ese email, permiso **Lector**.

## 3. Configurar los Secrets en GitHub

En tu repo: **Settings > Secrets and variables > Actions > New repository secret**. Crea:

| Secret | Valor |
|---|---|
| `GDRIVE_SA_KEY_BASE64` | contenido de `key-base64.txt` |
| `NOTION_TOKEN` | ver paso 4 |
| `NOTION_DATABASE_ID` | ver paso 4 |
| `GUMROAD_ACCESS_TOKEN` | ver paso 5 |
| `TELEGRAM_BOT_TOKEN` | ver paso 6 |
| `TELEGRAM_CHAT_ID` | ver paso 6 |

## 4. Notion — catálogo interno

1. Ve a [notion.so/my-integrations](https://www.notion.so/my-integrations) → **New integration** → dale un nombre → copia el **Internal Integration Token** (ese es `NOTION_TOKEN`).
2. Crea una base de datos en Notion con estas columnas exactas:
   - `Name` (título)
   - `Precio` (número)
   - `Estado` (selección, con la opción "Publicado")
   - `Gumroad` (URL)
   - `Amazon (pendiente)` (URL)
3. Abre la base de datos → botón `...` arriba a la derecha → **Add connections** → selecciona tu integración.
4. El `NOTION_DATABASE_ID` es el string de 32 caracteres en la URL de la base de datos: `notion.so/tu-workspace/`**`a1b2c3...`**`?v=...`.

## 5. Gumroad — token de acceso

1. Ve a [gumroad.com/settings/advanced](https://gumroad.com/settings/advanced).
2. En la sección **Applications**, crea una aplicación y genera un **access token** con scope `edit_products`.
3. Ese token es `GUMROAD_ACCESS_TOKEN`.

## 6. Telegram — bot de notificaciones

1. Habla con [@BotFather](https://t.me/BotFather) en Telegram → `/newbot` → sigue las instrucciones → copia el token (`TELEGRAM_BOT_TOKEN`).
2. Envíale cualquier mensaje a tu bot recién creado.
3. Visita `https://api.telegram.org/bot<TU_TOKEN>/getUpdates` en el navegador y busca el campo `"chat":{"id": ...}` → ese número es `TELEGRAM_CHAT_ID`.

## 7. Apps Script — el detector

1. Ve a [script.google.com](https://script.google.com) → **Nuevo proyecto**.
2. Borra el contenido por defecto y pega el contenido de `apps-script/Code.gs`.
3. Menú **Servicios** (ícono +) → agrega **Drive API** (servicio avanzado).
4. Menú **Configuración del proyecto** (ícono de engrane) → **Propiedades del script** → agrega:
   - `INBOX_FOLDER_ID` → el ID de tu carpeta Inbox (está en la URL de Drive)
   - `GITHUB_REPO` → `tu-usuario/tu-repo`
   - `GITHUB_TOKEN` → un [Personal Access Token (fine-grained)](https://github.com/settings/tokens) con permiso **Contents: Read and write** sobre ese repo
5. En el editor, selecciona la función `setup` en el desplegable de arriba → botón ▶ **Ejecutar**. La primera vez te pedirá autorizar permisos (Drive) — acéptalos.
6. Listo: el trigger de 10 minutos queda activo. Puedes verlo en el ícono de reloj (Disparadores) a la izquierda.

## 8. Estructura que debe tener cada producto en Drive

Dentro de la carpeta Inbox, una subcarpeta por producto:

```
Inbox/
  mi-producto-nuevo/
    metadata.json      ← copia metadata.example.json y ajústalo
    archivo1.pdf
    archivo2.zip
```

## 9. Probar de punta a punta

1. Sube una carpeta de prueba con su `metadata.json` a Inbox.
2. En Apps Script, ejecuta manualmente `checkForNewProducts` (no esperes los 10 min) para probar rápido.
3. Ve a la pestaña **Actions** de tu repo de GitHub — debería aparecer un run de "Release pipeline".
4. Si todo sale bien: revisa que llegó el mensaje de Telegram, que el producto aparece en Gumroad, y que se creó la fila en Notion.
5. Descarga el artefacto `amazon-kdp-package-...` desde el run de Actions y sigue el `CHECKLIST.md` para subirlo a KDP manualmente.

## Notas de seguridad

- Ningún token queda expuesto en logs: GitHub enmascara automáticamente el valor de los secrets.
- El `GITHUB_TOKEN` que usa Apps Script solo necesita permiso sobre **ese** repo — no generes uno con acceso a toda tu cuenta.
- Si algo fallara a mitad de camino, revisa los logs del run en la pestaña Actions; el mensaje de error también llega por Telegram.
