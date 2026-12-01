import { renderStudio } from '../lib/render-studio';

export const dynamic = 'force-static';

export async function GET() {
  const { html } = await renderStudio();
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
