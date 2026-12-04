export function failure(error: string, status: number) {
  return Response.json({ ok: false, error }, { status });
}

export function validEmail(value: unknown) {
  return typeof value === 'string'
    && value.length <= 254
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function validCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Configured appointment slots are expressed in Dubai local time (UTC+04:00). */
export function slots(): string[] {
  return [...new Set((process.env.BOOKING_SLOTS || '')
    .split(',')
    .map(value => value.trim())
    .filter(value => {
      if (!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return false;
      const date = value.slice(0, 10);
      if (!validCalendarDate(date)) return false;
      return Date.parse(value + ':00+04:00') > Date.now();
    }))];
}

export { validCalendarDate };
