# Release Ops Agent

Agente de operaciones y distribución, costo $0: entregas un producto digital en
una carpeta de Google Drive y el agente lo publica **en paralelo en Mercado
Pago y Gumroad** (modelo híbrido — el comprador elige), lo registra en Notion
con toda la metadata detallada (incluido el mapa exacto de archivos), te deja
listo el paquete de Amazon KDP (subida manual de ~5 min, porque KDP no tiene
API pública), y archiva automáticamente la carpeta fuera de Inbox cuando todo
sale bien.

```
Proyecto local → DPKE (11 scripts .ps1) → metadata.json enriquecido
   → Drive/Inbox (entrega) → Apps Script (detector, dispatch liviano)
   → GitHub Actions (descarga la carpeta completa + orquesta)
   → Mercado Pago + Gumroad (en paralelo) → Landing page (GitHub Pages, ambos botones)
   → Notion (índice detallado) + Amazon KDP (paquete listo)
   → Archivado fuera de Inbox + Telegram (notificación)

   Comprador paga → Webhook → Cloudflare Worker → Google Drive (link) + Resend (email)
```

## Modelo de negocio: cómo se cobra de verdad

Esto es importante y no es un detalle técnico: **publicar y cobrar son capas
distintas**, y la segunda no se automatiza por diseño.

- **Gumroad** es marketplace: ellos le cobran al comprador y te pagan a ti.
  Tienes que vincular un PayPal o banco (vía Stripe) una sola vez en
  *Settings → Payments* de tu cuenta de Gumroad. Sin eso, el agente puede
  seguir creando productos perfectos, pero Gumroad acumula ventas sin poder
  pagarte.
- **Mercado Pago** es procesador de pagos, no marketplace: por eso este
  proyecto tiene que generarte tu propia página de producto (GitHub Pages) —
  MP no aloja nada por sí solo. El dinero cae directo a tu cuenta de MP,
  retirable a tu banco en México en un par de días, normalmente con
  comisiones más bajas en MXN que Gumroad convertido a USD.
- **Amazon KDP** paga regalías a la cuenta bancaria que configures en su
  panel, con entrevista fiscal incluida.

Ninguna plataforma expone por API el vínculo a tu cuenta bancaria — sería un
vector de fraude enorme. Es manual, una sola vez, en el dashboard de cada
plataforma. El agente resuelve "publicar en los dos canales"; tú resuelves
"cobrar" una vez por plataforma.

---

## Paso 0 — DPKE: enriquecer metadata.json antes de entregar

Antes de subir cualquier producto a Drive, corre el toolkit `DPKE/` **desde la
raíz de ese proyecto** (PowerShell, Windows o pwsh en cualquier SO):

```powershell
& "C:\ruta\a\DPKE\Run_All.ps1" -ProjectRoot .
```

Esto ejecuta 11 scripts en orden (00 a 10), todos leyendo y escribiendo el
**mismo** `metadata.json` en la raíz del proyecto, sin pisarse entre sí:

| Script | Qué agrega a metadata.json |
|---|---|
| `00_Initialize` | esqueleto base + `project_id` |
| `01_Identity` | tipo de producto, slug, tags detectados por extensión |
| `02_ProjectStructure` | árbol completo real de archivos (escaneado, no inventado), tamaños, extensiones |
| `03_Documentation` | encabezados y extractos de cada `.md`/`.docx`, detecta si hay README/licencia/guía de instalación |
| `04_TechnicalAnalysis` | stack técnico, líneas de código, dependencias (lee `.gs`, `.py`, `.ps1`, `.js`) |
| `05_MarketingKnowledge` | extractos y fortalezas detectadas de archivos tipo "Copy de Venta", "Posicionamiento", etc. |
| `06_CommercialAnalysis` | rango de precio sugerido **por separado en USD y MXN**, y ajuste de canal según tipo y complejidad |
| `07_EvidenceEngine` | checklist de completitud (README, licencia, capturas, precios de ambos mercados) y % de completitud |
| `08_AISummary` | opcional — si defines `ANTHROPIC_API_KEY` genera resumen ejecutivo, descripción de venta y keywords con IA (consume créditos de tu cuenta, no es gratis; se omite si no hay key) |
| `09_ExecutiveBrain` | consolida reglas para el agente: precio mínimo **en USD y en MXN por separado**, canales prohibidos, tono, contacto de soporte |
| `10_Export` | valida campos obligatorios, marca `ready_for_release`, exporta `metadata_summary.md` legible |

Los scripts escanean el árbol de archivos real cada vez que corren — el JSON
no es una plantilla rígida que llenas a mano, es el resultado cacheado de ese
escaneo. Solo cuando `metadata.json` diga `"ready_for_release": true` subes la
carpeta completa a Inbox en Drive.

### Precio por mercado, no por canal genérico

`metadata.json` guarda dos precios independientes, cada uno un número limpio
en su propia moneda — nunca una conversión automática del otro:

```json
"pricing": {
  "usd": 9.00,
  "mxn": 180
}
```

- `pricing.usd` → lo usa Gumroad (mercado EE.UU./internacional).
- `pricing.mxn` → lo usa Mercado Pago (mercado México).

`06_CommercialAnalysis` sugiere un rango para cada uno con tablas de precio
independientes (no una conversión con tipo de cambio en vivo — el multiplicador
de referencia está fijo en el script para que el precio no cambie solo porque
corriste el pipeline de nuevo). `09_ExecutiveBrain` fija el precio mínimo de
cada mercado por separado. Puedes editar `pricing.usd`/`pricing.mxn` a mano en
cualquier momento antes de subir la carpeta a Inbox — el pipeline nunca lo
sobreescribe si ya tiene un valor mayor a cero.

### Idioma nativo por mercado, no traducción automática

Igual que el precio, el idioma se define **por mercado**, no se traduce solo.
`metadata.json` acepta campos paralelos en inglés:

```json
{
  "title": "Plantilla de planeación semanal",
  "description": "Plantilla editable en Notion y PDF...",
  "title_en": "Weekly Planning Template",
  "description_en": "Editable Notion and PDF template...",
  "keywords_en": ["productivity", "template", "planning"]
}
```

Reglas:

- `title`/`description`/`keywords` (español) van a Mercado Pago y a la
  sección en español de la landing page.
- `title_en`/`description_en`/`keywords_en` (inglés, **escrito a mano por
  ti**, nunca generado con IA) van a Gumroad, al checklist de Amazon KDP, y a
  la sección en inglés de la landing page.
- **`10_Export` bloquea `ready_for_release` si `pricing.usd > 0` y falta
  `title_en`/`description_en`/`keywords_en`** — no te deja publicar en el
  mercado de EE.UU. con contenido en español mal etiquetado como inglés. Si
  ese producto solo se vende en México (`pricing.usd = 0`), esta validación
  se omite.
- Si de todos modos publicas en Gumroad sin contenido en inglés (por ejemplo,
  editando `metadata.json` a mano después de que DPKE ya validó), la landing
  page no inventa una traducción: simplemente no muestra la sección en
  inglés, y `publish.js` te avisa por Telegram para que lo completes.

El catálogo interno de Notion se queda en español — no es contenido que
compre nadie, así que no aplica esta regla.

## 0. Qué vas a necesitar (todo gratis)

- Cuenta de Google (Drive + Apps Script)
- Cuenta de GitHub
- Cuenta de Google Cloud (service account de Drive — gratis dentro de cuota)
- Cuenta de Notion
- Cuenta de Gumroad
- Cuenta de Mercado Pago (desarrollador)
- Cuenta de Cloudflare (Workers + KV, para el webhook de entrega)
- Cuenta de Resend (o Brevo) para el correo de entrega
- Un bot de Telegram

---

## 1. Crear el repositorio en GitHub

1. Crea un repo nuevo (puede ser **público**, así los minutos de Actions son ilimitados).
2. Sube todo el contenido de esta carpeta al repo (`git init`, `git add .`, `git commit`, `git push`).
3. Corre `npm install` localmente una vez para generar el `package-lock.json` y súbelo también.
4. **Settings → Pages** → Source: `Deploy from a branch` → Branch: `main` / carpeta `/docs`. Guarda. Esto activa GitHub Pages para las landing pages (gratis).

## 2. Crear el Service Account de Google

1. Ve a [console.cloud.google.com](https://console.cloud.google.com) → crea un proyecto nuevo.
2. **APIs & Services > Library** → busca "Google Drive API" → actívala.
3. **IAM & Admin > Service Accounts** → **Create Service Account** (ej. `release-ops-bot`).
4. Entra al service account → pestaña **Keys** → **Add Key > Create new key > JSON**. Se descarga un `.json`.
5. Conviértelo a base64:
   ```bash
   base64 -i tu-archivo.json | tr -d '\n' > key-base64.txt
   ```
6. Copia el email del service account (`release-ops-bot@tu-proyecto.iam.gserviceaccount.com`).
7. En Drive, comparte la **carpeta raíz que contiene a Inbox** (no solo Inbox) con ese email, permiso **Editor**. Debe ser la raíz porque el archivado necesita mover carpetas entre Inbox y su hermana, y compartir la raíz hereda el permiso hacia abajo.

## 3. Secrets en GitHub (Settings → Secrets and variables → Actions)

| Secret | Valor |
|---|---|
| `GDRIVE_SA_KEY_BASE64` | contenido de `key-base64.txt` |
| `NOTION_TOKEN` | ver paso 4 |
| `NOTION_DATABASE_ID` | ver paso 4 |
| `GUMROAD_ACCESS_TOKEN` | ver paso 5 |
| `MERCADOPAGO_ACCESS_TOKEN` | ver paso 6 |
| `MP_WEBHOOK_URL` | URL del Worker (paso 8), ej. `https://release-ops-delivery.tu-cuenta.workers.dev` |
| `MP_CURRENCY` | `MXN` (o la que uses) |
| `LANDING_BASE_URL` | `https://tu-usuario.github.io/tu-repo` |
| `TELEGRAM_BOT_TOKEN` | ver paso 7 |
| `TELEGRAM_CHAT_ID` | ver paso 7 |

## 4. Notion — catálogo interno

1. [notion.so/my-integrations](https://www.notion.so/my-integrations) → **New integration** → copia el **Internal Integration Token** (`NOTION_TOKEN`).
2. Crea una base de datos con estas columnas exactas:
   - `Name` (título)
   - `Precio MXN` (número)
   - `Precio USD` (número)
   - `Estado` (selección, con la opción "Publicado")
   - `Mercado Pago` (URL)
   - `Gumroad` (URL)
   - `Landing` (URL)
   - `Amazon (pendiente)` (URL)
3. Abre la base → `...` → **Add connections** → tu integración.
4. `NOTION_DATABASE_ID` es el string de 32 caracteres en la URL: `notion.so/tu-workspace/`**`a1b2c3...`**`?v=...`.

## 5. Gumroad — token de acceso

1. [gumroad.com/settings/advanced](https://gumroad.com/settings/advanced) → **Applications** → crea una app → genera un **access token** con scope `edit_products`.
2. Verifica que tienes un PayPal o banco vinculado en **Settings → Payments** (si no, las ventas se acumulan sin poder pagarte).
3. En **Settings → General**, confirma que la moneda de tu cuenta esté en **USD** — el pipeline envía `pricing.usd` asumiendo que ese es el mercado al que le vendes por este canal.

## 6. Mercado Pago — cuenta de desarrollador

1. [mercadopago.com.mx/developers/panel](https://www.mercadopago.com.mx/developers/panel) → inicia sesión (crea la cuenta si no tienes — gratis, con verificación de identidad).
2. **Tus integraciones → Crear aplicación** → modelo **"Pagos online" / Checkout Pro**.
3. **Credenciales de prueba** primero (para probar sin mover dinero real) → copia el Access Token. Cuando confirmes que todo funciona, repite con **Credenciales de producción**.
4. Ese token es `MERCADOPAGO_ACCESS_TOKEN`.

## 7. Telegram — bot de notificaciones

1. [@BotFather](https://t.me/BotFather) → `/newbot` → copia el token (`TELEGRAM_BOT_TOKEN`).
2. Envíale cualquier mensaje al bot.
3. Visita `https://api.telegram.org/bot<TU_TOKEN>/getUpdates` y busca `"chat":{"id": ...}` → ese número es `TELEGRAM_CHAT_ID`.

## 8. Cloudflare Worker — el que entrega el archivo tras el pago

Este es el componente que Gumroad te resolvía sin que lo notaras: cuando
alguien paga con Mercado Pago, algo tiene que enviarle el archivo. Eso vive
en `worker/`.

1. Crea una cuenta gratis en [dash.cloudflare.com](https://dash.cloudflare.com).
2. Dentro de `worker/`:
   ```bash
   npm install
   npx wrangler login
   npx wrangler kv namespace create DELIVERED_KV
   ```
3. Copia el `id` que te devuelve ese comando y pégalo en `worker/wrangler.toml` reemplazando `REEMPLAZA_CON_TU_ID`.
4. Configura los secretos del Worker (se piden interactivamente, no quedan en el repo):
   ```bash
   npx wrangler secret put MERCADOPAGO_ACCESS_TOKEN
   npx wrangler secret put GDRIVE_SA_KEY_BASE64
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_CHAT_ID
   ```
5. Ajusta `SENDER_EMAIL` en `worker/wrangler.toml` (ver paso 9 para el dominio verificado).
6. Despliega:
   ```bash
   npx wrangler deploy
   ```
7. Copia la URL que te da (`https://release-ops-delivery.tu-cuenta.workers.dev`) y úsala como `MP_WEBHOOK_URL` en los Secrets de GitHub (paso 3).

**No pude probar este Worker en vivo** (este entorno no tiene acceso a Cloudflare ni Mercado Pago) — el JWT de autenticación contra Drive está escrito a mano con Web Crypto porque `googleapis` de Node no corre en Workers. Antes de ir a producción, prueba con credenciales de prueba de Mercado Pago y confirma que el correo llega.

## 9. Resend — envío del correo de entrega

1. Crea cuenta gratis en [resend.com](https://resend.com) (100 correos/día gratis).
2. Verifica un dominio propio (Settings → Domains → agrega los registros DNS que te den) — sin esto, solo puedes enviarte correos a ti mismo en modo prueba.
3. Genera un API key → `RESEND_API_KEY` (secreto del Worker, paso 8).
4. `SENDER_EMAIL` en `wrangler.toml` debe ser una dirección de ese dominio verificado.

## 10. Apps Script — el detector

1. [script.google.com](https://script.google.com) → **Nuevo proyecto** → pega `apps-script/Code.gs`.
2. **Servicios** (ícono +) → agrega **Drive API** (servicio avanzado).
3. **Configuración del proyecto** → **Propiedades del script**:
   - `INBOX_FOLDER_ID` → ID de tu carpeta Inbox
   - `GITHUB_REPO` → `tu-usuario/tu-repo`
   - `GITHUB_TOKEN` → [Personal Access Token (fine-grained)](https://github.com/settings/tokens) con **Contents: Read and write** sobre ese repo
4. Ejecuta `setup` manualmente una vez y autoriza permisos.
5. El trigger de 10 minutos queda activo (ícono de reloj → Disparadores).

## 11. Estructura de cada producto en Drive

```
Inbox/
  mi-producto-nuevo/
    metadata.json      ← generado por DPKE/Run_All.ps1
    archivo1.pdf
    archivo2.zip
```

## 12. Probar de punta a punta

1. Corre `DPKE\Run_All.ps1 -ProjectRoot .` sobre un proyecto de prueba, luego sube la carpeta completa a Inbox.
2. En Apps Script, ejecuta manualmente `checkForNewProducts`.
3. Pestaña **Actions** de GitHub — debe aparecer un run de "Release pipeline".
4. Revisa: llegó el Telegram, el producto aparece en Gumroad Y en Mercado Pago, se creó la fila en Notion, y la landing page carga en GitHub Pages con la sección en español (Mercado Pago) y la sección en inglés (Gumroad) — si falta `title_en`/`description_en` en el `metadata.json` de prueba, la sección en inglés se ve incompleta a propósito; agrégalos y vuelve a correr el DPKE para confirmar que sí aparecen.
5. Con credenciales de **prueba** de Mercado Pago, simula una compra completa y confirma que el correo de entrega llega (esto valida el Worker).
6. Descarga el artefacto `amazon-kdp-package-...` del run y sigue el `CHECKLIST.md` para KDP.

## Archivado automático (Inbox siempre vacío)

Cuando al menos uno de los dos canales (Mercado Pago o Gumroad) se publica
con éxito y Notion se indexa, el pipeline mueve la carpeta del producto un
nivel hacia arriba: la saca de `Inbox` y la deja como hermana de `Inbox`. No
necesitas crear ninguna carpeta de destino — el script deduce la raíz
preguntándole a Drive quién es el padre actual de Inbox.

Si el archivado falla, el pipeline no revierte la publicación — solo avisa
por Telegram para que revises el permiso de Editor del service account.

## Notas de seguridad

- Ningún token queda expuesto en logs: GitHub y Cloudflare enmascaran los secrets automáticamente.
- El `GITHUB_TOKEN` que usa Apps Script solo necesita permiso sobre **ese** repo.
- El Worker solo tiene permiso de lectura/enlace sobre los archivos que él mismo comparte puntualmente, no sobre tu Drive completo más allá de lo que ya compartiste con el service account.
- Si algo falla, revisa los logs del run en Actions (`wrangler tail` para el Worker) y el mensaje de error en Telegram.
