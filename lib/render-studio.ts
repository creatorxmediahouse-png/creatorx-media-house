import { readFile } from 'node:fs/promises';
import path from 'node:path';

// Keep the public document and the interactive controls derived from the same source.
export async function renderStudio() {
  const source = await readFile(path.join(process.cwd(), 'site', 'studio.html'), 'utf8');
  const template = source.match(/<x-dc>([\s\S]*?)<\/x-dc>/);
  const logic = source.match(/<script type="text\/x-dc" data-dc-script data-props="([^"]*)">([\s\S]*?)<\/script>/);
  if (!template || !logic) throw new Error('Studio source is missing its template or component');

  const outlets: string[] = [];
  let head = '';
  const staticMarkup = template[1]
    .replace(/<helmet>([\s\S]*?)<\/helmet>/, (_, contents: string) => {
      head = contents;
      return '';
    })
    .replace(/<!--studio:([\w-]+)-->([\s\S]*?)<!--\/studio-->/g, (_, name: string, content: string) => {
      outlets.push(`<studio-outlet target="${name}">${content}</studio-outlet>`);
      return '';
    });
  if (staticMarkup.includes('{{')) throw new Error('Studio binding outside an interactive outlet');

  // Convert the editor's pseudo-state attributes into ordinary CSS for server-rendered nodes.
  const rules: string[] = [];
  const body = staticMarkup.replace(/ style-(hover|active)="([^"]+)"/g, (_, state: string, styles: string) => {
    const id = rules.length;
    const strong = styles.split(';').filter(Boolean).map(v => v + ' !important').join(';');
    rules.push(`[data-cx-${state}="${id}"]:${state}{${strong}}`);
    return ` data-cx-${state}="${id}"`;
  });
  // Identify the official site and its genuine short/spaced brand variants.
  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": "https://www.creatorxmediahouse.com/#website",
    "url": "https://www.creatorxmediahouse.com/",
    "name": "CreatorX Media House",
    "alternateName": [
      "CreatorX",
      "Creator X",
      "Creator X Media House"
    ],
    "publisher": {
      "@id": "https://www.creatorxmediahouse.com/#organization"
    }
  };
  const html = source
    .replace('"@type": "Organization", "name": "CreatorX Media House"', '"@type": "Organization", "name": "CreatorX Media House", "alternateName": ["CreatorX", "Creator X", "Creator X Media House"]')
    .replace('</head>', () => '<script type="application/ld+json">' + JSON.stringify(websiteSchema) + '</script>\n</head>')
    .replace(/<link rel="icon" type="image\/x-icon" href="\/favicon\.ico">\s*<link rel="icon" type="image\/png" sizes="64x64" href="\/assets\/favicon-64\.png">\s*<link rel="icon" type="image\/png" sizes="512x512" href="\/assets\/icon-512\.png">/, '<link rel="icon" type="image/png" sizes="512x512" href="/assets/icon-512.png?v=creatorx2">')
    .replace(logic[0], '')
    .replace(template[0], () => body + '<div id="studio-template" hidden></div>')
    .replace(/<noscript>[\s\S]*?<\/noscript>/, '<noscript><p class="studio-email">Contact the studio at <a href="mailto:hello@creatorxmedia.com">hello@creatorxmedia.com</a>.</p></noscript>')
    .replace('</head>', () => head + '<style>' + rules.join('\n') + '</style></head>');
  const propsMeta = JSON.parse(logic[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  const props = Object.fromEntries(Object.entries(propsMeta).filter(([key]) => !key.startsWith('$')));
  const widgets = 'window.creatorXWidgets=' + JSON.stringify({template: outlets.join('\n'), js: logic[2], props, preview: null}) + ';';
  return { html, widgets };
}
