'use client';

import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';

type Slot = { time: string; startAt: string };
type Day = { date: string; available: boolean; slots: Slot[] };
type Availability = { days: Day[]; openDays: number; totalDays: number; timezone: string; workingTimezone?: string; meetingDurationMinutes?: number; slotIntervalMinutes?: number };
type BookingResponse = {
  ok: boolean; ref?: string; startAt?: string; durationMinutes?: number;
  zoomStatus?: string; zoomJoinUrl?: string | null; calendarStatus?: string; error?: string;
};
type RequestResponse = { ok: boolean; ref?: string; status?: string; error?: string };

function displayDate(iso: string, _timezone: string, format: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: 'UTC', ...format }).format(new Date(iso + 'T12:00:00Z'));
}
function deadlineAfter(milliseconds: number) { return Date.now() + milliseconds; }

function displayTime(iso: string, timezone: string) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
}

export default function BookingClient({ embedded = false }: { embedded?: boolean }) {
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [availability, setAvailability] = useState<Availability | null>(null);
  const [loadingAvailability, setLoadingAvailability] = useState(true);
  const [availabilityError, setAvailabilityError] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [purpose, setPurpose] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<BookingResponse | null>(null);
  const [error, setError] = useState('');
  const [requestOpen, setRequestOpen] = useState(false);
  const [requestDate, setRequestDate] = useState('');
  const [requestTime, setRequestTime] = useState('');
  const [requestNote, setRequestNote] = useState('');
  const [requestSubmitting, setRequestSubmitting] = useState(false);
  const [requestResult, setRequestResult] = useState<RequestResponse | null>(null);
  const visitorTokenRef = useRef('');
  const [holdId, setHoldId] = useState('');
  const [holdDeadline, setHoldDeadline] = useState(0);
  const [holdRemaining, setHoldRemaining] = useState(0);
  const [holding, setHolding] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata');
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  function getVisitorToken() {
    if (visitorTokenRef.current) return visitorTokenRef.current;
    let token = '';
    try {
      const key = 'creatorx_booking_visitor_v1';
      token = sessionStorage.getItem(key) || '';
      if (!token) { token = crypto.randomUUID(); sessionStorage.setItem(key, token); }
    } catch {
      token = crypto.randomUUID();
    }
    visitorTokenRef.current = token;
    return token;
  }
  useEffect(() => {
    if (!holdDeadline) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((holdDeadline - Date.now()) / 1000));
      setHoldRemaining(seconds);
      if (seconds <= 0) {
        setHoldId('');
        setHoldDeadline(0);
        setSelectedSlot(null);
        setStep(2);
        setError('Your 15-minute slot reservation has expired. Please choose a time again.');
      }
    };
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [holdDeadline]);
  useEffect(() => {
    let active = true;
    fetch('/api/booking/availability?days=15&timezone=' + encodeURIComponent(timezone), { cache: 'no-store' })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (!response.ok || !body.ok) throw new Error(body.error || 'Availability is temporarily unavailable.');
        return body as Availability & { ok: boolean };
      })
      .then(data => {
        if (!active) return;
        setAvailability(data); setAvailabilityError(''); setLoadingAvailability(false);
        setSelectedDate(current => current && data.days.some(day => day.date === current && day.available) ? current : (data.days.find(day => day.available)?.date || ''));
      })
      .catch(cause => {
        if (!active) return;
        setAvailabilityError(cause instanceof Error ? cause.message : 'Availability is temporarily unavailable.');
        setLoadingAvailability(false);
      });
    return () => { active = false; };
  }, [timezone]);

  useEffect(() => {
    let active = true;

    const refreshAvailability = async () => {
      try {
        const response = await fetch('/api/booking/availability?days=15&timezone=' + encodeURIComponent(timezone), { cache: 'no-store' });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || !body.ok || !Array.isArray(body.days) || !active) return;

        const updated = body as Availability & { ok: boolean };
        setAvailability(updated);
        setAvailabilityError('');
        setSelectedDate(current => current && updated.days.some(day => day.date === current && day.available)
          ? current
          : (updated.days.find(day => day.available)?.date || ''));
        setSelectedSlot(current => current && updated.days.some(day =>
          day.slots.some(slot => slot.startAt === current.startAt)
        ) ? current : null);
      } catch {
        // Keep the last good calendar visible during a temporary refresh failure.
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('creatorx-availability');
      channel.onmessage = event => {
        if (event.data?.type === 'settings-updated') void refreshAvailability();
      };
    }

    const onFocus = () => { void refreshAvailability(); };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void refreshAvailability();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      active = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      channel?.close();
    };
  }, [timezone]);

  const selectedDay = useMemo(() => availability?.days.find(day => day.date === selectedDate) || null, [availability, selectedDate]);
  const monthLabel = useMemo(() => {
    const first = availability?.days[0]?.date; const last = availability?.days.at(-1)?.date;
    if (!first || !last) return '';
    const a = displayDate(first, timezone, { month: 'long', year: 'numeric' });
    const b = displayDate(last, timezone, { month: 'long', year: 'numeric' });
    return a === b ? a : a + ' — ' + b;
  }, [availability, timezone]);

  async function reserveSlot(slot: Slot) {
    const visitorToken = getVisitorToken();
    if (!visitorToken) { setError('Preparing your secure booking session. Please try again.'); return; }
    setSelectedSlot(slot); setStep(3); setHolding(true); setError('');
    setHoldId(''); setHoldDeadline(0); setHoldRemaining(0);
    try {
      const response = await fetch('/api/booking/hold', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startAt: slot.startAt, timeZone: timezone, visitorToken, website: '' }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok || !body.holdId) throw new Error(body.error || 'We could not reserve this time. Please choose another slot.');
      const remainingMs = Math.max(0, Date.parse(body.expiresAt) - Date.parse(body.serverNow));
      if (remainingMs <= 0) throw new Error('That reservation has expired. Please choose another slot.');
      setHoldId(body.holdId);
      setHoldDeadline(deadlineAfter(remainingMs));
      setHoldRemaining(Math.ceil(remainingMs / 1000));
    } catch (cause) {
      setSelectedSlot(null); setStep(2);
      setError(cause instanceof Error ? cause.message : 'We could not reserve this time. Please try again.');
    } finally { setHolding(false); }
  }

  async function releaseSelectedHold() {
    const currentHoldId = holdId;
    setHoldId(''); setHoldDeadline(0); setHoldRemaining(0);
    const visitorToken = getVisitorToken();
    if (currentHoldId && visitorToken) {
      await fetch('/api/booking/hold', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorToken, holdId: currentHoldId }),
      }).catch(() => null);
    }
  }

  async function confirmBooking(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const visitorToken = getVisitorToken();
    if (!selectedSlot || !holdId || holdRemaining <= 0 || !visitorToken) {
      setError('Your 15-minute reservation has expired. Please choose a time again.');
      return;
    }
    setSubmitting(true); setError('');
    try {
      const response = await fetch('/api/booking', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          holdId, visitorToken, name, email, phone, company, purpose,
          meetingType: 'zoom', callCategory: 'discovery', briefReference: null, website: '',
        }),
      });
      const body = await response.json().catch(() => ({})) as BookingResponse;
      if (!response.ok || !body.ok) {
        if (response.status === 409) {
          setHoldId(''); setHoldDeadline(0); setHoldRemaining(0); setSelectedSlot(null); setStep(2);
        }
        throw new Error(body.error || 'We could not submit this call request. Please choose another slot.');
      }
      setResult(body); setStep(3); setHoldId(''); setHoldDeadline(0); setHoldRemaining(0);
      const refresh = await fetch('/api/booking/availability?days=15&timezone=' + encodeURIComponent(timezone), { cache: 'no-store' });
      const updated = await refresh.json().catch(() => null);
      if (refresh.ok && updated?.ok) setAvailability(updated);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Something went wrong. Please try again.'); }
    finally { setSubmitting(false); }
  }

  async function submitTimeRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setRequestSubmitting(true); setError('');
    try {
      const response = await fetch('/api/booking/requests', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, phone, company, purpose, preferredDate: requestDate || null, preferredTime: requestTime || null, timeZone: timezone, note: requestNote, website: '' }),
      });
      const body = await response.json().catch(() => ({})) as RequestResponse;
      if (!response.ok || !body.ok) throw new Error(body.error || 'We could not save your request.');
      setRequestResult(body);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Please try again.'); }
    finally { setRequestSubmitting(false); }
  }

  const openDays = availability?.openDays ?? 0;
  const isDone = Boolean(result?.ok);

  return (
    <div className={'cx-book-shell' + (embedded ? ' is-embedded' : '')}>
      {!embedded && <Link className="cx-book-back" href="/">← Back to CreatorX</Link>}
      {!embedded && (
      <header className="cx-book-intro">
        <div className="cx-book-eyebrow"><span className="cx-book-pulse" /> CREATORX MEDIA HOUSE · LET’S TALK</div>
        <h1>Good work starts<br /><em>with a conversation.</em></h1>
        <p>Tell us what you’re building. We’ll bring the right people, ideas and next steps to the table.</p>
      </header>
      )}
      <section className="cx-book-panel" aria-labelledby="cx-book-title">
        <div className="cx-book-panel-head">
          <div><span className="cx-book-kicker">BOOK A DISCOVERY CALL</span><h2>{availability?.meetingDurationMinutes ?? 30} min <i>·</i> Zoom <i>·</i> Free</h2><p>One focused conversation. No pressure, no obligation.</p></div>
          <div className="cx-book-open-count" aria-live="polite"><strong>{loadingAvailability ? '—' : openDays}</strong><span>of 15 days<br />open</span></div>
        </div>
        <div className="cx-book-progress" aria-label={'Step ' + step + ' of 3'}>
          {[['01','DAY'],['02','TIME'],['03','DETAILS']].map(([n,label],index)=><div className={'cx-book-progress-step '+(step>=index+1?'is-active':'')} key={n}><span>{n}</span><b>{label}</b><i/></div>)}
        </div>
        {!isDone && step === 1 && <div className="cx-book-step">
          <div className="cx-book-step-heading"><div><span>STEP 01</span><h3>Choose your day</h3></div><p>{monthLabel}</p></div>
          {loadingAvailability ? <div className="cx-book-state">Finding real-time availability…</div> : availabilityError ? <div className="cx-book-error">{availabilityError}</div> : (
            <div className="cx-book-days">{availability?.days.map(day=>{
              const date=new Date(day.date+'T12:00:00Z');
              const weekday=new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'short'}).format(date);
              const selected=day.date===selectedDate;
              return <button type="button" className={'cx-book-day '+(selected?'is-selected':'')} key={day.date} disabled={!day.available}
                onClick={()=>{void releaseSelectedHold();setSelectedDate(day.date);setSelectedSlot(null);setStep(2);setError('');}}>
                <span>{weekday}</span><strong>{date.getUTCDate()}</strong><small>{day.available?day.slots.length+' times':'Full'}</small>{day.available&&<i/>}
              </button>;
            })}</div>
          )}
          {embedded && !isDone && step === 1 && !requestOpen && <div className="cx-book-embed-request">
            <span>None of these work for you?</span>
            <button type="button" onClick={()=>{setRequestOpen(true);setRequestResult(null);setStep(3);setError('');}}>Request a time <b>→</b></button>
          </div>}
          <div className="cx-book-footnote"><span>Times shown in <b>{timezone.replaceAll('_',' ')}</b></span><span>Live availability · {availability?.meetingDurationMinutes ?? 30}-minute meetings</span></div>
        </div>}
        {!isDone && step===2 && <div className="cx-book-step">
          <div className="cx-book-step-heading"><div><span>STEP 02</span><h3>Pick a time</h3></div><button type="button" className="cx-book-text-button" onClick={()=>{setStep(1);setSelectedSlot(null);}}>← Change day</button></div>
          <div className="cx-book-selected-date">{selectedDate?displayDate(selectedDate,timezone,{weekday:'long',day:'numeric',month:'long'}):''}</div>
          {selectedDay?.slots?.length?<div className="cx-book-times">{selectedDay.slots.map(slot=><button type="button" key={slot.startAt} className={'cx-book-time '+(selectedSlot?.startAt===slot.startAt?'is-selected':'')} onClick={()=>{void reserveSlot(slot);}}>{displayTime(slot.startAt,timezone)}</button>)}</div>:<div className="cx-book-state">No times remain on this day. Choose another date.</div>}
          <div className="cx-book-footnote"><span>Timezone: <b>{timezone}</b></span><span>Duration: <b>{availability?.meetingDurationMinutes ?? 30} minutes</b></span></div>
        </div>}
        {!isDone && step===3 && !requestOpen && <div className="cx-book-step">
          <div className="cx-book-step-heading"><div><span>STEP 03</span><h3>Your details</h3></div><button type="button" className="cx-book-text-button" onClick={()=>setStep(2)}>← Change time</button></div>
          <div className="cx-book-summary"><span>YOUR SELECTED TIME</span><strong>{selectedDate&&selectedSlot?displayDate(selectedDate,timezone,{weekday:'short',day:'numeric',month:'short'})+' · '+displayTime(selectedSlot.startAt,timezone):'Choose a time'}</strong><small>{availability?.meetingDurationMinutes ?? 30} minutes · {timezone}</small></div>
          <div className="cx-book-state" aria-live="polite">{holding?'Securing your time…':holdRemaining>0?'Slot held for '+Math.floor(holdRemaining/60)+':'+String(holdRemaining%60).padStart(2,'0')+'. Submit within 15 minutes.':'Choose a time again to start a 15-minute reservation.'}</div>
          <form className="cx-book-form" onSubmit={confirmBooking}>
            <label>Full name<input required autoComplete="name" maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="Your name"/></label>
            <label>Email address<input required type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com"/></label>
            <div className="cx-book-form-row"><label>Phone <small>Optional</small><input type="tel" autoComplete="tel" maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+91…"/></label><label>Company <small>Optional</small><input autoComplete="organization" maxLength={160} value={company} onChange={e=>setCompany(e.target.value)} placeholder="Company name"/></label></div>
            <label>What would you like to discuss? <small>Optional</small><textarea rows={3} maxLength={2000} value={purpose} onChange={e=>setPurpose(e.target.value)} placeholder="A little context helps us prepare…"/></label>
            {error&&<div className="cx-book-error" role="alert">{error}</div>}
            <button className="cx-book-submit" type="submit" disabled={submitting||holding||!selectedSlot||!holdId||holdRemaining<=0}><span>{submitting?'Submitting call request…':'Submit Call Request'}</span><b>↗</b></button>
            <p className="cx-book-privacy">Your details are used only to arrange this conversation.</p>
          </form>
        </div>}
        {isDone&&<div className="cx-book-success" role="status">
          <div className="cx-book-success-mark">✓</div><span>PENDING CONFIRMATION</span><h3>Your call request is with our team.</h3>
          <p>{result?.startAt?displayDate(result.startAt.slice(0,10),timezone,{weekday:'long',day:'numeric',month:'long'})+' · '+displayTime(result.startAt,timezone):'Your selected time'}.</p>
          <div className="cx-book-success-meta"><b>Reference</b><code>{result?.ref}</code></div>
          {result?.zoomJoinUrl?<a className="cx-book-submit cx-book-zoom-link" href={result.zoomJoinUrl} target="_blank" rel="noreferrer">Join Zoom meeting ↗</a>:<div className="cx-book-pending-note">Your selected slot remains reserved while CreatorX reviews your request. The Zoom meeting link will be sent after your call is confirmed.</div>}
          <button className="cx-book-text-button" type="button" onClick={()=>{setResult(null);setSelectedSlot(null);setStep(1);setName('');setEmail('');setPhone('');setCompany('');setPurpose('');setHoldId('');setHoldDeadline(0);setHoldRemaining(0);}}>Book another call</button>
        </div>}
        {requestOpen&&!requestResult&&<div className="cx-book-step">
          <div className="cx-book-step-heading"><div><span>ALTERNATIVE TIME</span><h3>Request a time</h3></div><button type="button" className="cx-book-text-button" onClick={()=>{setRequestOpen(false);setStep(1);setError('');}}>← Back</button></div>
          <p className="cx-book-request-copy">None of these work for you? Tell us what does. This is a request only — the time is not confirmed until our team replies.</p>
          <form className="cx-book-form" onSubmit={submitTimeRequest}>
            <label>Preferred date <small>Optional</small><input type="date" value={requestDate} onChange={e=>setRequestDate(e.target.value)}/></label>
            <label>Preferred time <small>Optional · {timezone}</small><input type="time" value={requestTime} onChange={e=>setRequestTime(e.target.value)}/></label>
            <label>Your name<input required autoComplete="name" maxLength={120} value={name} onChange={e=>setName(e.target.value)} placeholder="Your name"/></label>
            <label>Email address<input required type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com"/></label>
            <div className="cx-book-form-row"><label>Phone <small>Optional</small><input type="tel" maxLength={40} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+91…"/></label><label>Company <small>Optional</small><input maxLength={160} value={company} onChange={e=>setCompany(e.target.value)} placeholder="Company name"/></label></div>
            <label>What would you like to discuss? <small>Optional</small><textarea rows={2} maxLength={2000} value={purpose} onChange={e=>setPurpose(e.target.value)} placeholder="Your meeting purpose"/></label>
            <label>Extra details <small>Optional</small><textarea rows={2} maxLength={2000} value={requestNote} onChange={e=>setRequestNote(e.target.value)} placeholder="Preferred days, flexibility, etc."/></label>
            {error&&<div className="cx-book-error" role="alert">{error}</div>}
            <button className="cx-book-submit" type="submit" disabled={requestSubmitting}><span>{requestSubmitting?'Sending request…':'Send Time Request'}</span><b>↗</b></button>
          </form>
        </div>}
        {requestResult?.ok&&<div className="cx-book-success" role="status">
          <div className="cx-book-success-mark">✓</div><span>REQUEST RECEIVED · PENDING</span><h3>We’ll find a time.</h3>
          <p>Your preferred time has been saved as a pending request. The CreatorX team will contact you to confirm.</p>
          <div className="cx-book-success-meta"><b>Request reference</b><code>{requestResult.ref}</code></div>
          <button className="cx-book-text-button" type="button" onClick={()=>{setRequestResult(null);setRequestOpen(false);setRequestDate('');setRequestTime('');setRequestNote('');setStep(1);setError('');}}>Back to calendar</button>
        </div>}
      </section>
      {!embedded && (<>
      <div className="cx-book-alternative"><div><span>CAN’T MAKE THESE TIMES?</span><h2>None of these work for you?</h2><p>Send your preferred date and time. We’ll review it and get back to you.</p></div><button type="button" onClick={()=>{setRequestOpen(true);setRequestResult(null);setStep(3);setError('');}}>Request a time <b>→</b></button></div>
      <footer className="cx-book-footer"><span>CREATORX MEDIA HOUSE</span><a href="mailto:hello@creatorxmedia.com">hello@creatorxmedia.com</a></footer>
      </>)}
    </div>
  );
}
