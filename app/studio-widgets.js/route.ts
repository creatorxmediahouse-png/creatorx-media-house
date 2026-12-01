import { renderStudio } from '../../lib/render-studio';

export const dynamic = 'force-static';

export async function GET() {
  const { widgets } = await renderStudio();
  return new Response(widgets, { headers: { 'Content-Type': 'application/javascript; charset=utf-8' } });
}
