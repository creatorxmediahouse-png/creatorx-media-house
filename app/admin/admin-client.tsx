'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';

type Booking = {
  id: string; reference: string; start_at: string; end_at: string; status: string;
  created_at?: string;
  full_name: string; email: string; phone?: string | null; company?: string | null;
  purpose?: string | null; timezone: string; zoom_join_url?: string | null;
  zoom_status?: string; calendar_status?: string;
  call_category?: 'discovery' | 'brief_discussion'; brief_reference?: string | null;
  whatsapp_available?: boolean;
};
type TimeRequest = {
  id: string; reference: string; preferred_date?: string | null; preferred_time?: string | null;
  timezone: string; full_name: string; email: string; phone?: string | null; company?: string | null;
  purpose?: string | null; note?: string | null; status: string; created_at: string;
};
type Settings = {
  timezone: string; working_days: number[]; start_time: string; end_time: string;
  slot_interval_minutes: number; meeting_duration_minutes: number; buffer_minutes: number;
  min_advance_minutes: number; max_advance_days: number; daily_limit: number;
};
type BlockedDate = { blocked_date: string; reason: string };
type Data = { bookings: Booking[]; requests: TimeRequest[]; settings: Settings };
type BriefSubmission = {
  id: string; reference: string; name: string; email: string;
  brief: string | null; services: string[]; budget: string | null;
  source: string; created_at: string;
};
type AskSubmission = {
  id: string; reference: string; email: string; message: string;
  source: string; status: string; email_status: string; created_at: string;
};
const WEEKDAYS = [{ value: 1, label: 'Mon' }, { value: 2, label: 'Tue' }, { value: 3, label: 'Wed' }, { value: 4, label: 'Thu' }, { value: 5, label: 'Fri' }, { value: 6, label: 'Sat' }, { value: 7, label: 'Sun' }];
const TZONES = ['Asia/Kolkata', 'Asia/Dubai', 'Europe/London', 'Europe/Paris', 'America/New_York', 'America/Los_Angeles', 'Asia/Singapore', 'Australia/Sydney', 'UTC'];
const dateTime = (value: string, timezone: string) => new Intl.DateTimeFormat('en-IN', { timeZone: timezone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
function dateTimeInput(value: string, timezone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(value)).map(part => [part.type, part.value]));
  return parts.year + '-' + parts.month + '-' + parts.day + 'T' + parts.hour + ':' + parts.minute;
}

export default function AdminClient() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [data, setData] = useState<Data | null>(null);
  const [briefs, setBriefs] = useState<BriefSubmission[]>([]);
  const [briefTotal, setBriefTotal] = useState(0);
  const [asks, setAsks] = useState<AskSubmission[]>([]);
  const [askTotal, setAskTotal] = useState(0);
  const [blocked, setBlocked] = useState<BlockedDate[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'discovery' | 'brief_discussion'>('all');
  const [clockNow, setClockNow] = useState(0);
  const [tab, setTab] = useState<'bookings'|'requests'|'briefs'|'asks'|'availability'>('bookings');
  const [settings, setSettings] = useState<Settings | null>(null);
  const [blockDate, setBlockDate] = useState('');
  const [blockReason, setBlockReason] = useState('Unavailable');
  const [editing, setEditing] = useState<Booking | null>(null);
  const [rescheduleValue, setRescheduleValue] = useState('');

  useEffect(() => {
    const updateClock = () => setClockNow(Date.now());
    updateClock();
    const timer = window.setInterval(updateClock, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [bookingResponse, settingsResponse, briefResponse, askResponse] = await Promise.all([
        fetch('/api/admin/bookings?status=all', { cache: 'no-store' }),
        fetch('/api/admin/settings', { cache: 'no-store' }),
        fetch('/api/admin/briefs', { cache: 'no-store' }),
        fetch('/api/admin/asks', { cache: 'no-store' }),
      ]);
      const [bookingBody, settingsBody, briefBody, askBody] = await Promise.all([
        bookingResponse.json(), settingsResponse.json(), briefResponse.json(), askResponse.json(),
      ]);
      if ([bookingResponse, settingsResponse, briefResponse, askResponse].some(response => response.status === 401)) {
        setAuthenticated(false);
        setData(null);
        setBriefs([]);
        setBriefTotal(0);
        setAsks([]);
        setAskTotal(0);
        return;
      }
      if (!bookingResponse.ok || !bookingBody.ok || !settingsResponse.ok || !settingsBody.ok
        || !briefResponse.ok || !briefBody.ok || !askResponse.ok || !askBody.ok) {
        throw new Error(bookingBody.error || settingsBody.error || briefBody.error || askBody.error || 'Could not load admin data.');
      }
      setData({ bookings: bookingBody.bookings || [], requests: bookingBody.requests || [], settings: bookingBody.settings });
      setBriefs(Array.isArray(briefBody.briefs) ? briefBody.briefs : []);
      setBriefTotal(Number(briefBody.total || 0));
      setAsks(Array.isArray(askBody.asks) ? askBody.asks : []);
      setAskTotal(Number(askBody.total || 0));
      setSettings(settingsBody.settings);
      setBlocked(settingsBody.blockedDates || []);
      setAuthenticated(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load admin data.');
    } finally {
      setLoading(false);
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    fetch('/api/admin/auth', { cache: 'no-store' })
      .then(response => response.json())
      .then(body => {
        if (body.authenticated) { setAuthenticated(true); void load(); }
        else setChecking(false);
      })
      .catch(() => setChecking(false));
  }, [load]);

  const bookings = useMemo(() => {
    const rows = data?.bookings || [];
    const search = query.trim().toLowerCase();
    return rows.filter(booking => {
      const effectiveStatus = booking.status === 'confirmed' && Date.parse(booking.end_at) < clockNow ? 'completed' : booking.status;
      const statusOk = status === 'all' || effectiveStatus === status;
      const categoryOk = categoryFilter === 'all' || (booking.call_category || 'discovery') === categoryFilter;
      const linkedBrief = booking.brief_reference || '';
      const searchOk = !search || [booking.full_name, booking.email, booking.phone, booking.company, booking.reference, linkedBrief, booking.call_category || 'discovery'].join(' ').toLowerCase().includes(search);
      return statusOk && categoryOk && searchOk;
    });
  }, [data, query, status, categoryFilter, clockNow]);

  const filteredBriefs = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return briefs;
    return briefs.filter(brief => [
      brief.name, brief.email, brief.reference, brief.brief || '',
      brief.budget || '', (brief.services || []).join(' '),
    ].join(' ').toLowerCase().includes(search));
  }, [briefs, query]);

  const filteredAsks = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return asks;
    return asks.filter(ask => [
      ask.email, ask.message, ask.reference, ask.source, ask.status, ask.email_status,
    ].join(' ').toLowerCase().includes(search));
  }, [asks, query]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoginError('');
    try {
      const response = await fetch('/api/admin/auth', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error || 'Unable to sign in.');
      setPassword('');
      setAuthenticated(true);
      await load();
    } catch (cause) {
      setLoginError(cause instanceof Error ? cause.message : 'Unable to sign in.');
    }
  }

  async function signOut() {
    await fetch('/api/admin/auth', { method: 'DELETE' });
    setAuthenticated(false);
    setData(null);
    setBriefs([]);
    setBriefTotal(0);
    setAsks([]);
    setAskTotal(0);
    setNotice('You have signed out.');
  }

  async function updateBookingAction(booking: Booking, action: 'confirm' | 'reject') {
    const verb = action === 'confirm' ? 'confirm' : 'reject';
    if (!window.confirm((action === 'confirm' ? 'Confirm' : 'Reject') + ' the call for ' + booking.full_name + '?')) return;
    setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/bookings', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: booking.reference, action, timezone: booking.timezone }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error || ('Could not ' + verb + ' this call.'));
      setNotice(action === 'confirm'
        ? 'Call confirmed. Calendar and meeting integrations were updated where connected.'
        : 'Call rejected. Its reserved slot is now available again.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : ('Could not ' + verb + ' this call.')); }
  }

  async function cancelBooking(booking: Booking) {
    if (!window.confirm('Cancel the meeting for ' + booking.full_name + '?')) return;
    setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/bookings', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: booking.reference, action: 'cancel', timezone: booking.timezone }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error || 'Cancellation failed.');
      setNotice('Meeting cancelled.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Cancellation failed.'); }
  }

  async function rescheduleBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing || !rescheduleValue) return;
    setError(''); setNotice('');
    try {
      const response = await fetch('/api/admin/bookings', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference: editing.reference,
          action: 'reschedule',
          startLocal: rescheduleValue,
        }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error || 'Rescheduling failed.');
      setEditing(null);
      setRescheduleValue('');
      setNotice('Meeting rescheduled. Calendar and reminder jobs were updated where connected.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Rescheduling failed.'); }
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!settings || savingSettings) return;
    setError('');
    setNotice('');
    setSavingSettings(true);
    try {
      const payload: Settings = {
        ...settings,
        working_days: [...new Set(settings.working_days.map(Number))].sort((a, b) => a - b),
        start_time: settings.start_time.slice(0, 5),
        end_time: settings.end_time.slice(0, 5),
      };
      const response = await fetch('/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
        cache: 'no-store',
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) {
        throw new Error(body.error || 'The server rejected the availability settings (HTTP ' + response.status + ').');
      }
      const saved = body.settings as Settings;
      const savedDays = [...(saved?.working_days || [])].map(Number).sort((a, b) => a - b);
      if (savedDays.length !== payload.working_days.length
        || payload.working_days.some((day, index) => day !== savedDays[index])) {
        throw new Error('The server did not return the weekdays you selected. Nothing was marked as saved.');
      }
      setSettings(saved);
      setData(current => current ? { ...current, settings: saved } : current);
      setNotice('Availability settings saved and verified.');
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const channel = new BroadcastChannel('creatorx-availability');
          channel.postMessage({ type: 'settings-updated' });
          channel.close();
        }
      } catch {
        // The public booking page also refreshes when it regains focus.
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Settings could not be saved. Please try again.');
    } finally {
      setSavingSettings(false);
    }
  }

  async function addBlockedDate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!blockDate) return;
    try {
      const response = await fetch('/api/admin/blocked-dates', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: blockDate, reason: blockReason }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error || 'Could not block date.');
      setBlockDate('');
      setNotice('Date blocked.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not block date.'); }
  }

  async function unblockDate(date: string) {
    try {
      const response = await fetch('/api/admin/blocked-dates?date=' + encodeURIComponent(date), { method: 'DELETE' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok) throw new Error(body.error || 'Could not unblock date.');
      setNotice('Date unblocked.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not unblock date.'); }
  }

  if (checking) return <div className="cx-admin-center">Checking admin session…</div>;
  if (!authenticated) return (
    <section className="cx-admin-login">
      <Link href="/" className="cx-admin-back">← CreatorX Media House</Link>
      <div className="cx-admin-brand">CREATORX <span>·</span> OPERATIONS</div>
      <h1>Booking<br /><em>dashboard.</em></h1>
      <p>Private access for managing discovery calls.</p>
      <form onSubmit={signIn}>
        <label>Admin password<input autoFocus type="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
        {loginError && <div className="cx-admin-error">{loginError}</div>}
        <button type="submit">Sign in <b>→</b></button>
      </form>
      <small>Protected CreatorX operations area</small>
    </section>
  );

  const now = clockNow;
  const upcoming = (data?.bookings || []).filter(item => item.status === 'confirmed' && Date.parse(item.start_at) >= now).length;
  const completed = (data?.bookings || []).filter(item => item.status === 'completed' || (item.status === 'confirmed' && Date.parse(item.end_at) < now)).length;
  const cancelled = (data?.bookings || []).filter(item => item.status === 'cancelled').length;
  const pendingConfirmations = (data?.bookings || []).filter(item => item.status === 'pending').length;

  return (
    <div className="cx-admin-shell">
      <header className="cx-admin-header">
        <div><div className="cx-admin-brand">CREATORX <span>·</span> OPERATIONS</div><h1>Booking <em>dashboard</em></h1></div>
        <div className="cx-admin-header-actions"><Link href="/#contact">Open public booking section ↗</Link><button onClick={signOut}>Sign out</button></div>
      </header>

      <div className="cx-admin-stats">
        <div><span>UPCOMING</span><strong>{upcoming}</strong></div>
        <div><span>ALL BOOKINGS</span><strong>{data?.bookings.length || 0}</strong></div>
        <div><span>PENDING CONFIRMATION</span><strong>{pendingConfirmations}</strong></div>
        <div><span>COMPLETED</span><strong>{completed}</strong></div>
        <div><span>CANCELLED</span><strong>{cancelled}</strong></div>
        <div><span>PENDING REQUESTS</span><strong>{(data?.requests || []).filter(r => r.status === 'pending').length}</strong></div>
        <div><span>NEW BRIEFS</span><strong>{briefTotal}</strong></div>
        <div><span>ASK US QUESTIONS</span><strong>{askTotal}</strong></div>
      </div>

      <nav className="cx-admin-tabs">
        <button className={tab === 'bookings' ? 'active' : ''} onClick={() => setTab('bookings')}>Bookings</button>
        <button className={tab === 'requests' ? 'active' : ''} onClick={() => setTab('requests')}>Time requests <i>{(data?.requests || []).filter(r => r.status === 'pending').length}</i></button>
        <button className={tab === 'briefs' ? 'active' : ''} onClick={() => setTab('briefs')}>Brief Management <i>{briefTotal}</i></button>
        <button className={tab === 'asks' ? 'active' : ''} onClick={() => setTab('asks')}>Ask Us <i>{askTotal}</i></button>
        <button className={tab === 'availability' ? 'active' : ''} onClick={() => setTab('availability')}>Availability settings</button>
        <button className="cx-admin-refresh" onClick={() => void load()} disabled={loading}>{loading ? 'Refreshing…' : '↻ Refresh'}</button>
      </nav>

      {error && <div className="cx-admin-alert is-error">{error}</div>}
      {notice && <div className="cx-admin-alert">{notice}</div>}

      {tab === 'bookings' && (
        <section className="cx-admin-section">
          <div className="cx-admin-section-head"><div><span>MEETING PIPELINE</span><h2>{categoryFilter === 'discovery' ? 'Discovery calls' : categoryFilter === 'brief_discussion' ? 'Brief discussion calls' : 'All bookings'}</h2></div><div className="cx-admin-filters">
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name, email, company or brief…" />
            <select value={status} onChange={e => setStatus(e.target.value)}><option value="all">All statuses</option><option value="pending">Pending confirmation</option><option value="confirmed">Confirmed / upcoming</option><option value="completed">Completed</option><option value="rejected">Rejected</option><option value="cancelled">Cancelled</option></select>
          </div></div>
          <div className="cx-admin-category-filters" role="group" aria-label="Booking category">
            <button type="button" className={categoryFilter === 'all' ? 'active' : ''} onClick={() => setCategoryFilter('all')}>All Bookings</button>
            <button type="button" className={categoryFilter === 'discovery' ? 'active' : ''} onClick={() => setCategoryFilter('discovery')}>Discovery Calls</button>
            <button type="button" className={categoryFilter === 'brief_discussion' ? 'active' : ''} onClick={() => setCategoryFilter('brief_discussion')}>Brief Discussion Calls</button>
          </div>
          {!bookings.length ? <div className="cx-admin-empty">{loading ? 'Loading bookings…' : 'No bookings match this view yet.'}</div> : (
            <div className="cx-admin-bookings">
              {bookings.map(booking => (
                <article className="cx-admin-booking" key={booking.id}>
                  <div className="cx-admin-booking-date"><b>{new Intl.DateTimeFormat('en-IN', { timeZone: booking.timezone, day: '2-digit' }).format(new Date(booking.start_at))}</b><span>{new Intl.DateTimeFormat('en-IN', { timeZone: booking.timezone, month: 'short', year: 'numeric' }).format(new Date(booking.start_at))}</span></div>
                  <div className="cx-admin-booking-main">
                    <div className="cx-admin-person"><strong>{booking.full_name}</strong><span className={'cx-admin-status ' + (booking.status === 'confirmed' && Date.parse(booking.end_at) < clockNow ? 'completed' : booking.status)}>{booking.status === 'confirmed' && Date.parse(booking.end_at) < clockNow ? 'Completed' : booking.status === 'pending' ? 'Pending confirmation' : booking.status}</span><span className="cx-admin-call-category">{(booking.call_category || 'discovery') === 'brief_discussion' ? 'Brief discussion call' : 'Discovery call'}</span></div>
                    <a href={'mailto:' + booking.email}>{booking.email}</a>
                    <div className="cx-admin-booking-meta">{dateTime(booking.start_at, booking.timezone)} · {Math.round((Date.parse(booking.end_at) - Date.parse(booking.start_at)) / 60000)} min · {booking.timezone}</div>
                    {booking.created_at && <div className="cx-admin-detail-line">Request received {dateTime(booking.created_at, booking.timezone)}</div>}
                    <div className="cx-admin-detail-line">{[booking.phone, booking.company, (booking.purpose || '').replace(/^\[Meeting type: (?:phone|zoom)\]\s*/i, '')].filter(Boolean).join(' · ') || 'No additional details'}</div>
                    <div className="cx-admin-integration-line">Mode: {/^\[Meeting type: phone\]/i.test(booking.purpose || '') ? 'Phone call' : 'Zoom video meeting'} · Zoom: {booking.zoom_status || 'pending'} · Calendar: {booking.calendar_status || 'pending'}</div>
                    {booking.call_category === 'brief_discussion' && <div className="cx-admin-detail-line">WhatsApp: <strong>{booking.whatsapp_available ? 'Available' : 'Not available'}</strong></div>}
                  </div>
                  {booking.call_category === 'brief_discussion' && (
                    <div className="cx-admin-linked-brief">
                      <b>ORIGINAL PROJECT BRIEF</b>
                      {(() => {
                        const linked = briefs.find(item => item.reference === booking.brief_reference);
                        return linked ? <>
                          <div>{linked.name} · {linked.reference}</div>
                          <div>{linked.services?.join(' · ') || 'Services not specified'} · {linked.budget || 'Budget not specified'}</div>
                          <details><summary>View submitted brief</summary><p>{linked.brief?.trim() || 'No additional project notes.'}</p></details>
                        </> : <div>Brief reference: {booking.brief_reference || 'Not linked in this record'}</div>;
                      })()}
                    </div>
                  )}
                  <div className="cx-admin-booking-actions">
                    {booking.zoom_join_url && <a href={booking.zoom_join_url} target="_blank" rel="noreferrer">Zoom ↗</a>}
                    {booking.status === 'pending' && <>
                      <button onClick={() => void updateBookingAction(booking, 'confirm')}>Confirm</button>
                      <button className="danger" onClick={() => void updateBookingAction(booking, 'reject')}>Reject</button>
                      <button className="danger" onClick={() => void cancelBooking(booking)}>Cancel</button>
                    </>}
                    {booking.status === 'confirmed' && Date.parse(booking.end_at) >= clockNow && <>
                      <button onClick={() => { setEditing(booking); setRescheduleValue(dateTimeInput(booking.start_at, data?.settings?.timezone || 'Asia/Kolkata')); }}>Reschedule</button>
                      <button className="danger" onClick={() => void cancelBooking(booking)}>Cancel</button>
                    </>}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'briefs' && (
        <section className="cx-admin-section">
          <div className="cx-admin-section-head">
            <div><span>DIRECT PROJECT ENQUIRIES</span><h2>Brief Management</h2></div>
            <div className="cx-admin-filters">
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name, email, service, brief…" />
            </div>
          </div>
          {filteredBriefs.length ? (
            <div className="cx-admin-brief-list">
              {filteredBriefs.map(brief => (
                <article className="cx-admin-brief" key={brief.id}>
                  <div className="cx-admin-brief-date">
                    <b>{new Date(brief.created_at).getDate().toString().padStart(2, '0')}</b>
                    <span>{new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' }).format(new Date(brief.created_at))}</span>
                  </div>
                  <div className="cx-admin-brief-main">
                    <div className="cx-admin-person"><strong>{brief.name}</strong><span className="cx-admin-status pending">NEW BRIEF</span></div>
                    <a href={'mailto:' + brief.email}>{brief.email}</a>
                    <div className="cx-admin-booking-meta">{new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(brief.created_at))} · {brief.budget || 'Budget not specified'}</div>
                    <div className="cx-admin-detail-line">{brief.services?.length ? brief.services.join(' · ') : 'Services not specified'}</div>
                    <p className="cx-admin-brief-copy">{brief.brief?.trim() || 'No additional project notes.'}</p>
                    <div className="cx-admin-integration-line">Reference: {brief.reference}</div>
                  </div>
                  <div className="cx-admin-brief-actions">
                    <a href={'mailto:' + brief.email + '?subject=' + encodeURIComponent('Re: your CreatorX project brief')}>Reply ↗</a>
                  </div>
                </article>
              ))}
            </div>
          ) : <div className="cx-admin-empty">{briefs.length ? 'No briefs match this search.' : 'No project briefs have been submitted yet.'}</div>}
          <div className="cx-admin-brief-count">Showing the newest {briefs.length} of {briefTotal} submissions.</div>
        </section>
      )}

      {tab === 'asks' && (
        <section className="cx-admin-section">
          <div className="cx-admin-section-head">
            <div><span>STILL CURIOUS? · WEBSITE QUESTIONS</span><h2>Ask Us</h2></div>
            <div className="cx-admin-filters">
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search email, question, reference…" />
            </div>
          </div>
          {filteredAsks.length ? (
            <div className="cx-admin-ask-list">
              {filteredAsks.map(ask => (
                <article className="cx-admin-ask" key={ask.id}>
                  <div className="cx-admin-ask-date">
                    <b>{new Date(ask.created_at).getDate().toString().padStart(2, '0')}</b>
                    <span>{new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' }).format(new Date(ask.created_at))}</span>
                  </div>
                  <div className="cx-admin-ask-main">
                    <div className="cx-admin-person">
                      <strong>Website question</strong>
                      <span className={'cx-admin-status ' + (ask.status === 'new' ? 'pending' : 'confirmed')}>{ask.status.replace('_', ' ')}</span>
                      <span className={'cx-admin-status ' + (ask.email_status === 'sent' ? 'confirmed' : 'pending')}>
                        Notification: {ask.email_status.replace('_', ' ')}
                      </span>
                    </div>
                    <a href={'mailto:' + ask.email}>{ask.email}</a>
                    <div className="cx-admin-booking-meta">
                      {new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ask.created_at))}
                      {' · '}{ask.source || 'Still Curious'}
                    </div>
                    <p className="cx-admin-ask-copy">{ask.message}</p>
                    <div className="cx-admin-integration-line">Reference: {ask.reference}</div>
                  </div>
                  <div className="cx-admin-ask-actions">
                    <a href={'mailto:' + ask.email + '?subject=' + encodeURIComponent('Re: your CreatorX question')}>Reply ↗</a>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="cx-admin-empty">{asks.length ? 'No questions match this search.' : 'No Ask Us questions have been submitted yet.'}</div>
          )}
          <div className="cx-admin-brief-count">Showing the newest {asks.length} of {askTotal} questions.</div>
        </section>
      )}

      {tab === 'requests' && (
        <section className="cx-admin-section">
          <div className="cx-admin-section-head"><div><span>VISITOR FOLLOW-UPS</span><h2>Requested times</h2></div><p>These are pending requests, not confirmed bookings.</p></div>
          {(data?.requests || []).length ? <div className="cx-admin-bookings">
            {data?.requests.map(request => (
              <article className="cx-admin-booking" key={request.id}>
                <div className="cx-admin-booking-date"><b>?</b><span>Request</span></div>
                <div className="cx-admin-booking-main">
                  <div className="cx-admin-person"><strong>{request.full_name}</strong><span className="cx-admin-status pending">{request.status}</span></div>
                  <a href={'mailto:' + request.email}>{request.email}</a>
                  <div className="cx-admin-booking-meta">{request.preferred_date || 'Flexible date'} {request.preferred_time ? '· ' + request.preferred_time : '· Flexible time'} · {request.timezone}</div>
                  <div className="cx-admin-detail-line">{[request.phone, request.company, request.purpose, request.note].filter(Boolean).join(' · ') || 'No extra details'}</div>
                </div>
              </article>
            ))}
          </div> : <div className="cx-admin-empty">No time requests yet.</div>}
        </section>
      )}

      {tab === 'availability' && settings && (
        <section className="cx-admin-section">
          <div className="cx-admin-section-head"><div><span>BOOKING RULES</span><h2>Availability settings</h2></div><p>Changes apply immediately to newly generated calendar availability.</p></div>
          <form className="cx-admin-settings" onSubmit={saveSettings}>
            <label>Working timezone<select value={settings.timezone} onChange={e => setSettings({...settings, timezone:e.target.value})}>{TZONES.map(zone=><option key={zone}>{zone}</option>)}</select></label>
            <div className="cx-admin-field-group"><span>Working days</span><div className="cx-admin-weekdays">{WEEKDAYS.map(day=><label key={day.value} className={settings.working_days.includes(day.value)?'checked':''}><input type="checkbox" checked={settings.working_days.includes(day.value)} onChange={e=>setSettings(current=>current?{...current,working_days:e.target.checked?[...new Set([...current.working_days,day.value])].sort((a,b)=>a-b):current.working_days.filter(v=>v!==day.value)}:current)}/>{day.label}</label>)}</div></div>
            <div className="cx-admin-settings-grid">
              <label>Start time<input type="time" value={settings.start_time.slice(0,5)} onChange={e=>setSettings({...settings,start_time:e.target.value})}/></label>
              <label>End time<input type="time" value={settings.end_time.slice(0,5)} onChange={e=>setSettings({...settings,end_time:e.target.value})}/></label>
              <label>Meeting duration (minutes)<input type="number" min="5" max="240" step="5" value={settings.meeting_duration_minutes} onChange={e=>setSettings({...settings,meeting_duration_minutes:Number(e.target.value)})}/></label>
              <label>Slot interval (minutes)<input type="number" min="5" max="240" step="5" value={settings.slot_interval_minutes} onChange={e=>setSettings({...settings,slot_interval_minutes:Number(e.target.value)})}/></label>
              <label>Buffer between meetings (minutes)<input type="number" min="0" max="240" step="5" value={settings.buffer_minutes} onChange={e=>setSettings({...settings,buffer_minutes:Number(e.target.value)})}/></label>
              <label>Minimum advance notice (minutes)<input type="number" min="0" max="43200" step="30" value={settings.min_advance_minutes} onChange={e=>setSettings({...settings,min_advance_minutes:Number(e.target.value)})}/></label>
              <label>Advance booking window (days)<input type="number" min="1" max="365" value={settings.max_advance_days} onChange={e=>setSettings({...settings,max_advance_days:Number(e.target.value)})}/></label>
              <label>Daily booking limit<input type="number" min="1" max="100" value={settings.daily_limit} onChange={e=>setSettings({...settings,daily_limit:Number(e.target.value)})}/></label>
            </div>
            <button className="cx-admin-primary" type="submit" disabled={savingSettings}>{savingSettings ? 'Saving and verifying…' : 'Save availability settings ↗'}</button>
          </form>

          <div className="cx-admin-blocked">
            <div><span>HOLIDAYS & EXCEPTIONS</span><h3>Blocked dates</h3></div>
            <form onSubmit={addBlockedDate}>
              <input required type="date" value={blockDate} onChange={e=>setBlockDate(e.target.value)}/>
              <input value={blockReason} onChange={e=>setBlockReason(e.target.value)} maxLength={160} placeholder="Reason (e.g. Holiday)"/>
              <button type="submit">Block date</button>
            </form>
            {blocked.length ? <div className="cx-admin-blocked-list">{blocked.map(item=><div key={item.blocked_date}><span><b>{item.blocked_date}</b> · {item.reason}</span><button onClick={()=>void unblockDate(item.blocked_date)}>Unblock</button></div>)}</div> : <p className="cx-admin-muted">No blocked dates.</p>}
          </div>
        </section>
      )}

      {editing && (
        <div className="cx-admin-modal-backdrop" role="presentation">
          <form className="cx-admin-modal" onSubmit={rescheduleBooking}>
            <button type="button" className="cx-admin-modal-close" onClick={()=>setEditing(null)}>×</button>
            <span>RESCHEDULE MEETING</span><h2>{editing.full_name}</h2>
            <p>Current: {dateTime(editing.start_at, editing.timezone)}</p>
            <label>New date and time ({data?.settings?.timezone || 'Asia/Kolkata'})<input required type="datetime-local" value={rescheduleValue} onChange={e=>setRescheduleValue(e.target.value)}/></label>
            <button className="cx-admin-primary" type="submit">Save new time ↗</button>
          </form>
        </div>
      )}
      <footer className="cx-admin-footer">CREATORX MEDIA HOUSE <span>PRIVATE ADMINISTRATION</span></footer>
    </div>
  );
}
