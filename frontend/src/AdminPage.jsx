import React, { useCallback, useEffect, useRef, useState } from 'react';
import AdminBookingDialog from './AdminBookingDialog.jsx';
import './admin.css';

const STORAGE_KEY = 'narendra-palace-admin-passcode';
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function todayInIndia() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = type => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function toDateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shiftDay(value, days) {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

function shiftMonth(value, delta) {
  const [year, month] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

function formatMonth(value) {
  const [year, month] = value.split('-').map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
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

function buildBookingsByDay(bookings, start, end) {
  const byDay = new Map();
  const add = (day, booking) => {
    if (day < start || day > end) return;
    const list = byDay.get(day) ?? [];
    if (!list.some(item => item.confirmation_code === booking.confirmation_code)) list.push(booking);
    byDay.set(day, list);
  };
  for (const booking of bookings) {
    if (booking.category !== 'hotel') { add(booking.booking_date, booking); continue; }
    const checkOut = booking.check_out && booking.check_out > booking.booking_date
      ? booking.check_out
      : shiftDay(booking.booking_date, 1);
    let day = booking.booking_date < start ? start : booking.booking_date;
    const endExclusive = checkOut > shiftDay(end, 1) ? shiftDay(end, 1) : checkOut;
    for (let guard = 0; day < endExclusive && guard < 400; guard += 1) {
      add(day, booking);
      day = shiftDay(day, 1);
    }
  }
  return byDay;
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
          {isHotel && <span className="admin-badge">{booking.booking_date === selectedDate ? 'Check-in' : 'Staying'}</span>}
          {booking.source === 'offline' && <span className="admin-badge offline">Offline</span>}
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
  const [month, setMonth] = useState(() => todayInIndia().slice(0, 7));
  const [selectedDate, setSelectedDate] = useState(todayInIndia);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [authError, setAuthError] = useState('');
  const [showAddBooking, setShowAddBooking] = useState(false);
  const requestRef = useRef(0);

  const load = useCallback(async (pass, monthValue) => {
    const requestId = ++requestRef.current;
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/admin/bookings?month=${encodeURIComponent(monthValue)}`, {
        headers: { 'x-admin-passcode': pass },
        cache: 'no-store',
      });
      const body = await response.json().catch(() => ({}));
      if (requestId !== requestRef.current) return;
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
      if (requestId !== requestRef.current) return;
      setError(problem.message || 'Could not load bookings.');
    } finally {
      if (requestId === requestRef.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (passcode) load(passcode, month);
  }, [passcode, month, load]);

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
    requestRef.current += 1;
    sessionStorage.removeItem(STORAGE_KEY);
    setPasscode('');
    setData(null);
    setBusy(false);
    setError('');
    setAuthError('');
    setShowAddBooking(false);
  }

  function expireSession() {
    setShowAddBooking(false);
    signOut();
    setAuthError('Incorrect passcode.');
  }

  function handleBookingCreated(booking) {
    const bookedMonth = booking.booking_date.slice(0, 7);
    setSelectedDate(booking.booking_date);
    if (bookedMonth === month) load(passcode, bookedMonth);
    else setMonth(bookedMonth);
  }

  if (!passcode) {
    return (
      <main className="admin-auth">
        <form className="admin-auth-card" onSubmit={signIn}>
          <p className="admin-kicker">Narendra Palace</p>
          <h1>Bookings admin</h1>
          <p className="admin-muted">Enter the staff passcode to view the bookings calendar.</p>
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
  const currentMonth = today.slice(0, 7);
  const loaded = data?.month === month;
  const bookings = loaded ? data.bookings : [];
  const byDay = loaded ? buildBookingsByDay(bookings, data.start, data.end) : new Map();
  const selectedBookings = byDay.get(selectedDate) ?? [];
  const confirmed = selectedBookings.filter(booking => booking.status === 'confirmed').length;
  const cancelled = selectedBookings.length - confirmed;
  const hotelStays = selectedBookings.filter(booking => booking.category === 'hotel' && booking.status === 'confirmed').length;

  const [year, monthNumber] = month.split('-').map(Number);
  const firstWeekday = new Date(year, monthNumber - 1, 1).getDay();
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const cells = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, index) => toDateKey(year, monthNumber, index + 1)),
  ];

  function openMonth(nextMonth) {
    const now = todayInIndia();
    setMonth(nextMonth);
    setSelectedDate(nextMonth === now.slice(0, 7) ? now : `${nextMonth}-01`);
  }

  function goToday() {
    const now = todayInIndia();
    setMonth(now.slice(0, 7));
    setSelectedDate(now);
  }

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
            <p className="admin-kicker">Bookings overview</p>
            <h1>Bookings calendar</h1>
            <p className="admin-muted">Monthly view · select a day for guest details · Asia/Kolkata (IST)</p>
          </div>
          <div className="admin-controls">
            <button className="admin-button primary" type="button" onClick={() => setShowAddBooking(true)}>
              Add booking
            </button>
            <label className="admin-date">
              Month
              <input
                type="month"
                value={month}
                onChange={event => { if (/^\d{4}-\d{2}$/.test(event.target.value)) openMonth(event.target.value); }}
              />
            </label>
            {!(month === currentMonth && selectedDate === today) && (
              <button className="admin-button" type="button" onClick={goToday}>Today</button>
            )}
            <button className="admin-button" type="button" onClick={() => load(passcode, month)} disabled={busy}>
              {busy ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </div>

        {error && <p className="admin-error" role="alert">{error}</p>}

        <section className="cal-card" aria-label={`Bookings calendar for ${formatMonth(month)}`}>
          <div className="cal-toolbar">
            <div className="cal-nav">
              <button className="admin-button cal-nav-button" type="button" onClick={() => openMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</button>
              <h2 className="cal-month">{formatMonth(month)}</h2>
              <button className="admin-button cal-nav-button" type="button" onClick={() => openMonth(shiftMonth(month, 1))} aria-label="Next month">›</button>
            </div>
            <div className="cal-legend" aria-label="Venue categories">
              <span><i className="cal-dot hotel" aria-hidden="true" />Hotel</span>
              <span><i className="cal-dot banquet" aria-hidden="true" />Banquet</span>
              <span><i className="cal-dot restaurant" aria-hidden="true" />Restaurant</span>
            </div>
          </div>
          <div className="cal-grid">
            {WEEKDAYS.map(day => <div className="cal-weekday" key={day}>{day}</div>)}
            {cells.map((dateKey, index) => {
              if (!dateKey) return <div className="cal-cell empty" key={`blank-${index}`} aria-hidden="true" />;
              const dayBookings = byDay.get(dateKey) ?? [];
              const count = dayBookings.length;
              const isToday = dateKey === today;
              const isSelected = dateKey === selectedDate;
              return (
                <button
                  type="button"
                  key={dateKey}
                  className={`cal-cell${isToday ? ' today' : ''}${isSelected ? ' selected' : ''}`}
                  aria-pressed={isSelected}
                  aria-label={`${formatDate(dateKey)}, ${count ? `${count} ${count === 1 ? 'booking' : 'bookings'}` : 'no bookings'}`}
                  onClick={() => setSelectedDate(dateKey)}
                >
                  <span className="cal-daynum">
                    {Number(dateKey.slice(-2))}
                    {isToday && <em>Today</em>}
                  </span>
                  <span className="cal-chips">
                    {dayBookings.slice(0, 2).map(booking => (
                      <span
                        key={booking.confirmation_code}
                        className={`cal-chip ${booking.category} ${booking.status}`}
                        title={`${booking.customer_name} · ${booking.venue_name}`}
                      >
                        <span className="cal-chip-text">{booking.customer_name}</span>
                      </span>
                    ))}
                    {count > 2 && <span className="cal-more">+{count - 2} more</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="admin-day" aria-label="Selected day bookings">
          <div className="admin-day-heading">
            <div>
              <p className="admin-kicker">{selectedDate === today ? 'Today' : 'Selected day'}</p>
              <h2>{formatDate(selectedDate)}</h2>
              <p className="admin-muted">Asia/Kolkata (IST) · {loaded ? `${selectedBookings.length} ${selectedBookings.length === 1 ? 'booking' : 'bookings'}` : 'Loading bookings…'}</p>
            </div>
          </div>

          {loaded && (
            <>
              <div className="admin-stats" aria-label="Booking summary">
                <div className="admin-stat"><span>Total</span><strong>{selectedBookings.length}</strong></div>
                <div className="admin-stat"><span>Confirmed</span><strong>{confirmed}</strong></div>
                <div className="admin-stat"><span>Cancelled</span><strong>{cancelled}</strong></div>
                <div className="admin-stat"><span>Hotel stays</span><strong>{hotelStays}</strong></div>
              </div>

              {selectedBookings.length === 0 ? (
                <div className="admin-empty">
                  <h2>No bookings for this day</h2>
                  <p>Pick another day on the calendar or check back after a guest makes a reservation.</p>
                </div>
              ) : (
                <div className="admin-list" aria-label="Bookings">
                  {selectedBookings.map(booking => (
                    <BookingCard key={booking.confirmation_code} booking={booking} selectedDate={selectedDate} />
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      </main>
      {showAddBooking && (
        <AdminBookingDialog
          passcode={passcode}
          initialDate={selectedDate}
          onClose={() => setShowAddBooking(false)}
          onCreated={handleBookingCreated}
          onUnauthorized={expireSession}
        />
      )}
    </div>
  );
}
