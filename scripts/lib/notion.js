const NOTION_VERSION = '2022-06-28';
const MAX_RICH_TEXT = 1900; // margen bajo el límite de 2000 caracteres de Notion

function chunkText(text, size = MAX_RICH_TEXT) {
  const safe = text || '';
  const chunks = [];
  for (let i = 0; i < safe.length; i += size) chunks.push(safe.slice(i, i + size));
  return chunks.length ? chunks : [''];
}

function paragraphBlocks(text) {
  return chunkText(text).map(t => ({
    object: 'block',
    type: 'paragraph',
    paragraph: { rich_text: [{ type: 'text', text: { content: t } }] }
  }));
}

function headingBlock(text) {
  return {
    object: 'block',
    type: 'heading_2',
    heading_2: { rich_text: [{ type: 'text', text: { content: text } }] }
  };
}

function codeBlock(text, language = 'plain text') {
  return chunkText(text).map(t => ({
    object: 'block',
    type: 'code',
    code: { rich_text: [{ type: 'text', text: { content: t } }], language }
  }));
}

function bulletedList(items) {
  return (items || []).slice(0, 30).map(item => ({
    object: 'block',
    type: 'bulleted_list_item',
    bulleted_list_item: {
      rich_text: [{ type: 'text', text: { content: String(item).slice(0, MAX_RICH_TEXT) } }]
    }
  }));
}

/**
 * Construye el cuerpo de la página de Notion a partir de la metadata
 * completa generada por el DPKE: mapa exacto de archivos, stack técnico,
 * fortalezas de marketing, completitud y reglas ejecutivas.
 */
function buildPageChildren(metadata) {
  const children = [];

  children.push(headingBlock('Resumen ejecutivo'));
  const summary = (metadata.ai_summary && metadata.ai_summary.executive_summary) || metadata.description || '';
  children.push(...paragraphBlocks(summary));

  if (metadata.structure) {
    children.push(headingBlock('Mapa de archivos'));
    const tree = metadata.structure.tree || [];
    const treeLines = tree.map(f => `${f.path}  (${f.size_kb} KB)`).join('\n');
    const shown = tree.length;
    const note = metadata.structure.file_count > shown
      ? `\n... y ${metadata.structure.file_count - shown} archivo(s) más`
      : '';
    children.push(...codeBlock(treeLines + note));
  }

  if (metadata.technical && metadata.technical.stack && metadata.technical.stack.length) {
    children.push(headingBlock('Stack técnico'));
    children.push(...paragraphBlocks(
      `Tecnologías: ${metadata.technical.stack.join(', ')}. ` +
      `${metadata.technical.total_lines_of_code || 0} líneas de código, ` +
      `${metadata.technical.functions_detected || 0} funciones detectadas.`
    ));
  }

  if (metadata.marketing && metadata.marketing.detected_strengths && metadata.marketing.detected_strengths.length) {
    children.push(headingBlock('Fortalezas detectadas'));
    children.push(...bulletedList(metadata.marketing.detected_strengths));
  }

  if (metadata.evidence) {
    children.push(headingBlock('Completitud del entregable'));
    children.push(...paragraphBlocks(
      `${metadata.evidence.completeness_percent || 0}% completo. ` +
      `Pendientes: ${(metadata.evidence.missing_items || []).join(', ') || 'ninguno'}.`
    ));
  }

  if (metadata.executive_rules) {
    children.push(headingBlock('Reglas para el agente de release'));
    children.push(...paragraphBlocks(
      `Precio mínimo: $${metadata.executive_rules.price_floor_usd ?? 'N/D'} USD / $${metadata.executive_rules.price_floor_mxn ?? 'N/D'} MXN. ` +
      `Canales prohibidos: ${(metadata.executive_rules.forbidden_channels || []).join(', ') || 'ninguno'}. ` +
      `Instrucciones especiales: ${metadata.executive_rules.special_instructions_for_release_agent || 'ninguna'}.`
    ));
  }

  // Notion acepta un máximo de 100 bloques al crear la página de una sola vez.
  return children.slice(0, 100);
}

async function createCatalogEntry(metadata, links) {
  const priceMxn = (metadata.pricing && metadata.pricing.mxn) ?? metadata.price ?? 0;
  const priceUsd = (metadata.pricing && metadata.pricing.usd) ?? metadata.price ?? 0;

  const properties = {
    Name: { title: [{ text: { content: metadata.title } }] },
    'Precio MXN': { number: priceMxn },
    'Precio USD': { number: priceUsd },
    Estado: { select: { name: 'Publicado' } }
  };

  if (links.mercadopago) properties['Mercado Pago'] = { url: links.mercadopago };
  if (links.gumroad) properties.Gumroad = { url: links.gumroad };
  if (links.landing) properties.Landing = { url: links.landing };
  if (links.amazonPackage) properties['Amazon (pendiente)'] = { url: links.amazonPackage };

  const res = await fetch('https://api.notion.com/v1/pages', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.NOTION_TOKEN}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      parent: { database_id: process.env.NOTION_DATABASE_ID },
      properties,
      children: buildPageChildren(metadata)
    })
  });

  if (!res.ok) {
    throw new Error(`Notion API error: ${res.status} ${await res.text()}`);
  }

  return res.json();
}

module.exports = { createCatalogEntry };
