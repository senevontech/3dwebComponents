import type { APIRoute } from 'astro';
import { CATEGORIES, catalog } from '../lib/catalog';
import { SITE } from '../config';

// https://llmstxt.org: a summary of the catalog for AI coding tools
export const GET: APIRoute = ({ site }) => {
  const base = site!.toString().replace(/\/$/, '');
  const body = [
    `# ${SITE.name}`,
    '',
    `> ${SITE.description}`,
    '',
    'Items are React components (three.js + @react-three/fiber + @react-three/drei).',
    `Install any item with: \`${SITE.cli} add <slug>\`. Pro items require \`${SITE.cli} login\` or FW3D_TOKEN.`,
    'In Next.js App Router, import items with next/dynamic and { ssr: false }.',
    '',
    '## Docs',
    '',
    `- [Getting started](${base}/docs): CLI, AI prompts, downloads, framework setup`,
    `- [Catalog index (JSON)](${base}/r/index.json)`,
    '',
    '## Items',
    '',
    ...catalog.map((i) => `- [${i.title}](${base}/r/${i.slug}.md): ${i.summary} (${CATEGORIES[i.category]}, ${i.tier})`),
    '',
  ].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
