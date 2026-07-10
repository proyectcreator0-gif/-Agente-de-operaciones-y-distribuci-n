const NOTION_VERSION = '2022-06-28';

async function createCatalogEntry(metadata, links) {
  const properties = {
    Name: { title: [{ text: { content: metadata.title } }] },
    Precio: { number: metadata.price || 0 },
    Estado: { select: { name: 'Publicado' } }
  };

  if (links.gumroad) {
    properties.Gumroad = { url: links.gumroad };
  }
  if (links.amazonPackage) {
    properties['Amazon (pendiente)'] = { url: links.amazonPackage };
  }

  const res = await fetch('https://api.notion.com/v1/pages', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.NOTION_TOKEN}`,
      'Notion-Version': NOTION_VERSION,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      parent: { database_id: process.env.NOTION_DATABASE_ID },
      properties
    })
  });

  if (!res.ok) {
    throw new Error(`Notion API error: ${res.status} ${await res.text()}`);
  }

  return res.json();
}

module.exports = { createCatalogEntry };
