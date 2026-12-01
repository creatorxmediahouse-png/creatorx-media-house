import {redis,slots,failure} from '../../../../lib/studio';
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const selected = slots().filter(s=>s.slice(0,10)>=(params.get('from') || '') && s.slice(0,10)<=(params.get('to') || '9999'));
  try {
    const taken = selected.length ? await redis(['MGET',...selected.map(s=>'booking:'+s)]) : [];
    const available: Record<string,string[]> = {};
    selected.forEach((s,i)=>{if(!taken[i]) (available[s.slice(0,10)] ||= []).push(s.slice(11));});
    return Response.json({ok:true,slots:available},{headers:{'Cache-Control':'no-store'}});
  } catch {return failure('Availability unavailable.',503);}
}
