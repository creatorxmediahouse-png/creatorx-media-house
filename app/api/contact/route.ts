import {failure,validEmail} from '../../../lib/studio';
export async function POST(req: Request) {
  const data = await req.json().catch(()=>null);
  if (!data || !validEmail(data.email) || typeof data.name !== 'string' || !data.name.trim() || data.website || JSON.stringify(data).length > 12000) return failure('Please check your contact details.',400);
  const id = process.env.FORMSPREE_FORM_ID;
  if (!id) return failure('Email delivery awaits studio setup.',503);
  const ref = crypto.randomUUID();
  try {
    const response = await fetch('https://formspree.io/f/'+encodeURIComponent(id),{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({name:data.name,email:data.email,message:data.brief,services:data.services,budget:data.budget,reference:ref})});
    if(response.ok) return Response.json({ok:true,ref});
  } catch {}
  return failure('Email delivery failed. Please try again.',502);
}
