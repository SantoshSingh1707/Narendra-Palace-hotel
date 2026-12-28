import React, { useCallback, useEffect, useState } from 'react';
import './admin.css';

const STORAGE_KEY = 'narendra-palace-admin-passcode';

function todayInIndia() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = type => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function formatDate(value) {
  if (!value) return '';
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}

function formatShortDate(value) {
  if (!value) return '';
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function BookingCard({ booking, selectedDate }) {
  const isHotel = booking.category === 'hotel';
  const stayLabel = isHotel
    ? `${formatShortDate(booking.booking_date)} → ${formatShortDate(booking.check_out)}`
    : `${formatShortDate(booking.booking_date)} · ${booking.time_slot}`;
  return (
    <article className={`admin-booking ${booking.status}`}>
      <div className="admin-booking-top">
        <div>
          <h2>{booking.venue_name}</h2>
          <p className="admin-meta">{booking.category} · {booking.location}</p>
        </div>
        <div className="admin-badges">
          {isHotel && <span className="admin-badge">{booking.booking_date === selectedDate ? 'Check-in today' : 'Staying'}</span>}
          <span className={`admin-status ${booking.status}`}>{booking.status}</span>
        </div>
      </div>
      <dl className="admin-booking-grid">
        <div><dt>Guest</dt><dd>{booking.customer_name}</dd></div>
        <div><dt>Phone</dt><dd><a href={`tel:${booking.phone}`}>{booking.phone}</a></dd></div>
        <div><dt>{isHotel ? 'Stay' : 'Date & time'}</dt><dd>{stayLabel}</dd></div>
        <div><dt>{isHotel ? 'Rooms' : 'Guests'}</dt><dd>{isHotel ? `${booking.rooms} ${booking.rooms === 1 ? 'room' : 'rooms'}` : `${booking.guests} ${booking.guests === 1 ? 'guest' : 'guests'}`}</dd></div>
        <div><dt>Confirmation</dt><dd className="admin-code">{booking.confirmation_code}</dd></div>
      </dl>
    </article>
  );
}

export default function Admin() {
  const [passcode, setPasscode] = useState(() => sessionStorage.getItem(STORAGE_KEY) || '');
  const [passInput, setPassInput] = useState('');
  const [date, setDate] = useState(todayInIndia);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [authError, setAuthError] = useState('');

  const load = useCallback(async (pass, day) => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/admin/bookings?date=${encodeURIComponent(day)}`, {
        headers: { 'x-admin-passcode': pass },
        cache: 'no-store',
      });
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) {
        sessionStorage.removeItem(STORAGE_KEY);
        setData(null);
        setPasscode('');
        setAuthError(body.error || 'Incorrect passcode.');
        return;
      }
      if (!response.ok) throw new Error(body.error || 'Could not load bookings.');
      setData(body);
      setAuthError('');
    } catch (problem) {
      setError(problem.message || 'Could not load bookings.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (passcode) load(passcode, date);
  }, [passcode, date, load]);

  function signIn(event) {
    event.preventDefault();
    const value = passInput.trim();
    if (!value) return;
    sessionStorage.setItem(STORAGE_KEY, value);
    setPassInput('');
    setAuthError('');
    setError('');
    setPasscode(value);
  }

  function signOut() {
    sessionStorage.removeItem(STORAGE_KEY);
    setPasscode('');
    setData(null);
    setError('');
    setAuthError('');
  }

  if (!passcode) {
    return (
      <main className="admin-auth">
        <form className="admin-auth-card" onSubmit={signIn}>
          <p className="admin-kicker">Narendra Palace</p>
          <h1>Bookings admin</h1>
          <p className="admin-muted">Enter the staff passcode to view the day's bookings.</p>
          <label className="admin-field">
            Passcode
            <input
              type="password"
              value={passInput}
              onChange={event => setPassInput(event.target.value)}
              autoComplete="current-password"
              autoFocus
              required
            />
          </label>
          {authError && <p className="admin-error" role="alert">{authError}</p>}
          <button className="admin-button primary" type="submit">View bookings</button>
          <a className="admin-link" href="/">← Back to site</a>
        </form>
      </main>
    );
  }

  const today = todayInIndia();
  const bookings = data?.bookings ?? [];
  const confirmed = bookings.filter(booking => booking.status === 'confirmed').length;
  const cancelled = bookings.length - confirmed;
  const hotelStays = bookings.filter(booking => booking.category === 'hotel' && booking.status === 'confirmed').length;

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <div className="admin-header-inner">
          <a className="admin-brand" href="/">Narendra Palace <span>Bookings</span></a>
          <div className="admin-header-actions">
            <a className="admin-link" href="/">View site</a>
            <button className="admin-button" type="button" onClick={signOut}>Sign out</button>
          </div>
        </div>
      </header>
      <main className="admin-main">
        <div className="admin-heading">
          <div>
            <p className="admin-kicker">Daily overview</p>
            <h1>{date === today ? "Today's bookings" : 'Bookings'}</h1>
            <p className="admin-muted">{formatDate(date)} · Asia/Kolkata (IST)</p>
          </div>
          <div className="admin-controls">
            <label className="admin-date">
              Date
              <input type="date" value={date} onChange={event => setDate(event.target.value)} />
            </label>
            {date !== today && <button className="admin-button" type="button" onClick={() => setDate(today)}>Today</button>}
            <button className="admin-button" type="button" onClick={() => load(passcode, date)} disabled={busy}>
              {busy ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>

        {error && <p className="admin-error" role="alert">{error}</p>}

        {data && (
          <>
            <section className="admin-stats" aria-label="Booking summary">
              <div className="admin-stat"><span>Total</span><strong>{bookings.length}</strong></div>
              <div className="admin-stat"><span>Confirmed</span><strong>{confirmed}</strong></div>
              <div className="admin-stat"><span>Cancelled</span><strong>{cancelled}</strong></div>
              <div className="admin-stat"><span>Hotel stays</span><strong>{hotelStays}</strong></div>
            </section>

            {bookings.length === 0 ? (
              <section className="admin-empty">
                <h2>No bookings for this day</h2>
                <p>Try another date or check back after a guest makes a reservation.</p>
              </section>
            ) : (
              <section className="admin-list" aria-label="Bookings">
                {bookings.map(booking => (
                  <BookingCard key={booking.confirmation_code} booking={booking} selectedDate={data.date} />
                ))}
              </section>
            )}
          </>
        )}

        {busy && !data && <p className="admin-muted">Loading bookings…</p>}
      </main>
    </div>
  );
}
