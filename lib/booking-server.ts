import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

async function edgeRpc<T = unknown>(operation: string, args: Record<string, unknown> = {}, token?: string, functionName = 'creatorx-booking-api'): Promise<T> {
  const baseUrl = process.env.SUPABASE_URL?.replace(/\/+$/, '');
  const apiKey = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!baseUrl || !apiKey) throw new Error('Booking database is not configured');
  const response = await fetch(baseUrl + '/functions/v1/' + functionName, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: apiKey, ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify({ operation, args }), cache: 'no-store',
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.ok) {
    const message = payload && typeof payload.error === 'string' ? payload.error : 'Booking database request failed';
    const error = new Error(message) as Error & { status?: number; code?: string };
    error.status = response.status; error.code = payload?.code; throw error;
  }
  return payload.data as T;
}

export async function bookingRpc<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const token = process.env.BOOKING_API_TOKEN;
  if (!token) throw new Error('Booking backend is not configured');
  return edgeRpc<T>(name, args, token);
}
export async function publicBookingRpc<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  return edgeRpc<T>(name, args);
}
export async function adminMfaRpc<T = unknown>(name: string, args: Record<string, unknown> = {}): Promise<T> {
  const token = process.env.BOOKING_API_TOKEN;
  if (!token) throw new Error('Booking backend is not configured');
  return edgeRpc<T>(name, args, token, 'creatorx-admin-mfa');
}
export function validTimezone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 80) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date()); return true; }
  catch { return false; }
}
export function localTimeToIso(date: string, time: string, timezone: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) || !validTimezone(timezone)) throw new Error('Choose a valid date, time and timezone');
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute, 0); let guess = target;
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', second:'2-digit', hourCycle:'h23' });
  for (let index=0; index<4; index+=1) {
    const parts=Object.fromEntries(formatter.formatToParts(new Date(guess)).map(part=>[part.type,part.value]));
    const represented=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute),Number(parts.second));
    const delta=target-represented; if(delta===0) break; guess+=delta;
  }
  const result=new Date(guess); if(!Number.isFinite(result.getTime())) throw new Error('Invalid meeting date'); return result.toISOString();
}
export async function checkBookingRateLimit(request: Request, scope: string, limit: number, windowSeconds: number) {
  const address=request.headers.get('x-real-ip')||request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()||'unknown';
  const pepper=process.env.BOOKING_SESSION_SECRET||process.env.BOOKING_API_TOKEN||'creatorx-booking';
  const subject=createHash('sha256').update(pepper+':'+address).digest('hex');
  return bookingRpc<boolean>('consume_booking_rate_limit',{p_scope:scope,p_subject_hash:subject,p_limit:limit,p_window_seconds:windowSeconds});
}
function safeEquals(left:string,right:string){const a=createHash('sha256').update(left).digest();const b=createHash('sha256').update(right).digest();return timingSafeEqual(a,b);}
export function adminSessionValue(expiresAt:number){
 const secret=process.env.BOOKING_SESSION_SECRET;if(!secret)throw new Error('Admin authentication is not configured');
 const payload=String(expiresAt);return payload+'.'+createHmac('sha256',secret).update('admin:'+payload).digest('base64url');
}
function signedCookieValue(request:Request,name:string,purpose:string){
 const secret=process.env.BOOKING_SESSION_SECRET;if(!secret)return false;
 const cookieHeader=request.headers.get('cookie')||'';
 const cookie=cookieHeader.split(';').map(part=>part.trim()).find(part=>part.startsWith(name+'='));
 if(!cookie)return false;
 let value='';try{value=decodeURIComponent(cookie.slice(name.length+1));}catch{return false;}
 const [expires,signature]=value.split('.');
 if(!expires||!signature||!/^\\d+$/.test(expires)||Number(expires)<=Math.floor(Date.now()/1000))return false;
 return safeEquals(signature,createHmac('sha256',secret).update(purpose+':'+expires).digest('base64url'));
}
export function isAdminRequest(request:Request){
 return signedCookieValue(request,'creatorx_booking_admin','admin');
}
export function preAuthSessionValue(expiresAt:number){
 const secret=process.env.BOOKING_SESSION_SECRET;if(!secret)throw new Error('Admin authentication is not configured');
 const payload=String(expiresAt);return payload+'.'+createHmac('sha256',secret).update('preauth:'+payload).digest('base64url');
}
export function isAdminPreAuthRequest(request:Request){
 return signedCookieValue(request,'creatorx_booking_admin_pre_auth','preauth');
}
export function errorMessage(error:unknown){
 if(error instanceof Error){
  if(/23P01|conflict|already been booked/i.test(error.message))return 'That time has just been taken. Please choose another slot.';
  if(/outside working hours|not bookable|blocked|booking window|notice is too short|daily booking limit|invalid slot/i.test(error.message))return error.message;
  return error.message.slice(0,240);
 }
 return 'Something went wrong. Please try again.';
}
