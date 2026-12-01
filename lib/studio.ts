export function failure(error: string, status: number) {
  return Response.json({ok:false,error}, {status});
}
export function validEmail(value: unknown) {
  return typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
export async function redis(command: string[]) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw Error('Storage unavailable');
  const response = await fetch(url, {method:'POST', headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(command),cache:'no-store'});
  if (!response.ok) throw Error('Storage unavailable');
  const data = await response.json();
  if (data.error) throw Error('Storage unavailable');
  return data.result;
}
export function slots(): string[] {
  return [...new Set((process.env.BOOKING_SLOTS || '').split(',').map(s=>s.trim()).filter(s=>/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(s) && Date.parse(s+':00+04:00') > Date.now()))];
}
