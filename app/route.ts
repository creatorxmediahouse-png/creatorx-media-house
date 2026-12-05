import { renderStudio } from '../lib/render-studio';

export const dynamic = 'force-static';

export async function GET() {
  const { html } = await renderStudio();
  const routedHtml = html.replace(
    /(<a\b[^>]*href=["']#contact["'][^>]*>)([\s\S]*?)(<\/a>)/gi,
    (match, opening: string, label: string, closing: string) => {
      if (!/book\s+a\s+discovery\s+call/i.test(label)) return match;
      return opening.replace(/href=["']#contact["']/, 'href="/book"') + label + closing;
    },
  );
  return new Response(routedHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
