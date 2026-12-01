import {redis,slots,validEmail,failure} from '../../../lib/studio';
export async function POST(req: Request) {
  const data = await req.json().catch(()=>null);
  if (!data || !validEmail(data.email) || typeof data.name !== 'string' || !data.name.trim() || JSON.stringify(data).length > 5000) return failure('Check your booking details.',400);
  const slot = data.date+'T'+data.time;
  if (!slots().includes(slot)) return failure('Choose another available time.',409);
  try {
    const ref = crypto.randomUUID();
    const saved = await redis(['SET','booking:'+slot,JSON.stringify({ref,name:data.name,email:data.email,note:data.note}),'NX','EXAT',String(Date.parse(slot+':00+04:00')/1000+86400)]);
    return saved ? Response.json({ok:true,ref}) : failure('This time has already been booked.',409);
  } catch {return failure('Booking service unavailable.',503);}
}
