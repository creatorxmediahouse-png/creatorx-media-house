type ZoomMeeting = { id: string; joinUrl: string; startUrl: string };
type GoogleEvent = { id: string };

export function bookingMeetingType(purpose?: string | null): 'phone' | 'zoom' {
  return /^\s*\[Meeting type: phone\](?:\s|$)/i.test(purpose || '') ? 'phone' : 'zoom';
}

export function bookingPurposeText(purpose?: string | null): string {
  return (purpose || '').replace(/^\s*\[Meeting type: (?:phone|zoom)\]\s*/i, '').trim();
}

const zoomConfig = () => Boolean(
  process.env.ZOOM_ACCOUNT_ID && process.env.ZOOM_CLIENT_ID
  && process.env.ZOOM_CLIENT_SECRET,
);

const googleConfig = () => Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  && process.env.GOOGLE_REFRESH_TOKEN && process.env.GOOGLE_CALENDAR_ID,
);

async function zoomAccessToken() {
  if (!zoomConfig()) return null;
  const auth = Buffer.from(process.env.ZOOM_CLIENT_ID + ':' + process.env.ZOOM_CLIENT_SECRET).toString('base64');
  const url = new URL('https://zoom.us/oauth/token');
  url.searchParams.set('grant_type', 'account_credentials');
  url.searchParams.set('account_id', process.env.ZOOM_ACCOUNT_ID!);
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/x-www-form-urlencoded' },
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error('Zoom authentication failed');
  return data.access_token as string;
}

async function zoomHostUserId(token: string) {
  // Resolve the account owner's host ID from the Server-to-Server OAuth token.
  // ZOOM_USER_ID remains an optional override for accounts with a dedicated host.
  if (process.env.ZOOM_USER_ID) return process.env.ZOOM_USER_ID;
  const response = await fetch('https://api.zoom.us/v2/users/me', {
    method: 'GET',
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id) throw new Error('Zoom host account could not be resolved');
  return String(data.id);
}

export async function createZoomMeeting(input: { startAt: string; duration: number; name: string; email: string }): Promise<ZoomMeeting | null> {
  const token = await zoomAccessToken();
  if (!token) return null;
  const userId = await zoomHostUserId(token);
  const response = await fetch('https://api.zoom.us/v2/users/' + encodeURIComponent(userId) + '/meetings', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic: 'CreatorX Media House — Discovery Call',
      type: 2,
      start_time: input.startAt,
      duration: input.duration,
      timezone: 'UTC',
      agenda: 'Discovery call with ' + input.name + ' (' + input.email + ')',
      settings: { waiting_room: true, join_before_host: false, meeting_authentication: false },
    }),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id || !data.join_url || !data.start_url) throw new Error('Zoom could not create the meeting');
  return { id: String(data.id), joinUrl: String(data.join_url), startUrl: String(data.start_url) };
}

export async function updateZoomMeeting(meetingId: string, input: { startAt: string; duration: number }) {
  const token = await zoomAccessToken();
  if (!token) return false;
  const response = await fetch('https://api.zoom.us/v2/meetings/' + encodeURIComponent(meetingId), {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ start_time: input.startAt, duration: input.duration, timezone: 'UTC' }),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Zoom meeting could not be rescheduled');
  return true;
}

export async function deleteZoomMeeting(meetingId: string) {
  const token = await zoomAccessToken();
  if (!token) return false;
  const response = await fetch('https://api.zoom.us/v2/meetings/' + encodeURIComponent(meetingId), {
    method: 'DELETE',
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
  });
  if (!response.ok && response.status !== 404) throw new Error('Zoom meeting could not be cancelled');
  return true;
}

async function googleAccessToken() {
  if (!googleConfig()) return null;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN!,
      grant_type: 'refresh_token',
    }),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) throw new Error('Google Calendar authorization failed');
  return data.access_token as string;
}

export async function getGoogleBusy(startAt: string, endAt: string): Promise<Array<{ start: string; end: string }>> {
  const token = await googleAccessToken();
  if (!token) return [];
  const response = await fetch('https://www.googleapis.com/calendar/v3/freeBusy', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      timeMin: startAt,
      timeMax: endAt,
      timeZone: 'UTC',
      items: [{ id: process.env.GOOGLE_CALENDAR_ID! }],
    }),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error('Google Calendar availability could not be checked');
  return data.calendars?.[process.env.GOOGLE_CALENDAR_ID!]?.busy || [];
}

export async function createGoogleEvent(input: {
  startAt: string; endAt: string; timezone: string; name: string; email: string; phone?: string; company?: string; purpose?: string; meetingType?: 'phone' | 'zoom';
}): Promise<GoogleEvent | null> {
  const token = await googleAccessToken();
  if (!token) return null;
  const calendar = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID!);
  const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/' + calendar + '/events?sendUpdates=all', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      summary: input.meetingType === 'phone'
        ? 'CreatorX Media House — Phone Call'
        : 'CreatorX Media House — Discovery Call',
      description: [
        'Meeting type: ' + (input.meetingType === 'phone' ? 'Phone call' : 'Zoom video meeting'),
        'Customer: ' + input.name,
        'Email: ' + input.email,
        input.phone ? 'Phone: ' + input.phone : '',
        input.company ? 'Company: ' + input.company : '',
        input.purpose ? 'Purpose: ' + bookingPurposeText(input.purpose) : '',
      ].filter(Boolean).join('\n'),
      start: { dateTime: input.startAt, timeZone: input.timezone },
      end: { dateTime: input.endAt, timeZone: input.timezone },
      attendees: [{ email: input.email }],
      guestsCanModify: false,
      guestsCanInviteOthers: false,
    }),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.id) throw new Error('Google Calendar event could not be created');
  return { id: String(data.id) };
}

export async function updateGoogleEvent(eventId: string, input: { startAt: string; endAt: string; timezone: string }) {
  const token = await googleAccessToken();
  if (!token) return false;
  const calendar = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID!);
  const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/' + calendar + '/events/' + encodeURIComponent(eventId) + '?sendUpdates=all', {
    method: 'PATCH',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      start: { dateTime: input.startAt, timeZone: input.timezone },
      end: { dateTime: input.endAt, timeZone: input.timezone },
    }),
    cache: 'no-store',
  });
  if (!response.ok) throw new Error('Google Calendar event could not be updated');
  return true;
}

export async function deleteGoogleEvent(eventId: string) {
  const token = await googleAccessToken();
  if (!token) return false;
  const calendar = encodeURIComponent(process.env.GOOGLE_CALENDAR_ID!);
  const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/' + calendar + '/events/' + encodeURIComponent(eventId) + '?sendUpdates=all', {
    method: 'DELETE',
    headers: { Authorization: 'Bearer ' + token },
    cache: 'no-store',
  });
  if (!response.ok && response.status !== 404) throw new Error('Google Calendar event could not be cancelled');
  return true;
}

export const integrationAvailability = {
  zoom: zoomConfig(),
  googleCalendar: googleConfig(),
};
