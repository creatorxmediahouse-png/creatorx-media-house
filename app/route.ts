import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const dynamic = 'force-static';

export async function GET() {
  const template = await readFile(path.join(process.cwd(), 'site', 'studio.html'), 'utf8');
  const summary = `<section id="studio-intro" aria-label="Studio overview">
<main><h1>CreatorX Media House</h1><p>Video production and brand strategy in Dubai.</p>
<h2>Studio services</h2><p>Explore brand strategy, video production, photography, editing, social media and performance marketing.</p>
<h2>Selected work</h2><p>Our studio work includes cinematic property tours, brand films, product campaigns and podcasts.</p>
<h2>Contact the studio</h2><p><a href="mailto:hello@creatorxmedia.com">hello@creatorxmedia.com</a></p><a href="/privacy">Privacy policy</a></main></section>`;
  // Ship the template as inert data. This preserves case-sensitive event bindings
  // and prevents the browser from loading media before the runtime mounts.
  const prepared = template.replace(/<x-dc>([\s\S]*?)<\/x-dc>/, (_, markup: string) => {
    const encoded = JSON.stringify(markup).replace(/</g, '\\u003c');
    return `<script type="application/json" id="studio-template">${encoded}</script>`;
  });
  const html = prepared.replace(/<noscript>[\s\S]*?<\/noscript>/, summary);
  return new Response(html, {headers: {'Content-Type':'text/html; charset=utf-8'}});
}
