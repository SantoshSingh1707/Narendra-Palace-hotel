import React, { useEffect, useRef, useState } from 'react';
import { checkAvailability, createAdminBooking, getVenues } from './api.js';
import { bookingPayload, validateAvailability, validateBooking } from './bookingRules.js';
import BookingAvailability, { formatBookingDate } from './BookingAvailability.jsx';

export default function AdminBookingDialog({ passcode, initialDate, onCreated, onUnauthorized, onClose }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const guestHeading = useRef(null);
  const [venues, setVenues] = useState(null);
  const [venueId, setVenueId] = useState('');
  const [selection, setSelection] = useState(() => ({ date: initialDate, checkOut: '', rooms: '1', guests: '2' }));
  const [availability, setAvailability] = useState(null);
  const [time, setTime] = useState('');
  const [detailsStep, setDetailsStep] = useState(false);
  const [guest, setGuest] = useState({ name: '', phone: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [booking, setBooking] = useState(null);

  const venue = venues?.find(item => item.id === Number(venueId)) || null;
  const isHotel = venue?.category === 'hotel';
  const isBanquet = venue?.category === 'banquet';
  const chosenSlot = availability?.slots?.find(slot => slot.time === time);
  const canContinue = venue
    ? isHotel
      ? availability !== null && availability.available >= Number(selection.rooms)
      : Boolean(chosenSlot && (isBanquet
        ? chosenSlot.available && Number(selection.guests) <= availability.capacity
        : chosenSlot.available >= Number(selection.guests)))
    : false;

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    let active = true;
    getVenues()
      .then(list => { if (active) setVenues(list); })
      .catch(problem => { if (active) setError(problem.message || 'Could not load venues.'); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (detailsStep) guestHeading.current?.focus();
  }, [detailsStep]);

  function changeVenue(event) {
    const nextId = event.target.value;
    const next = venues?.find(item => item.id === Number(nextId)) || null;
    setVenueId(nextId);
    setSelection(previous => ({
      date: previous.date,
      checkOut: '',
      rooms: '1',
      guests: next?.category === 'banquet' ? String(Math.min(100, next.capacity ?? 100)) : '2',
    }));
    setAvailability(null);
    setTime('');
    setDetailsStep(false);
    setError('');
  }

  function changeSelection(field, value) {
    setSelection(previous => ({ ...previous, [field]: value }));
    setAvailability(null);
    setTime('');
    setError('');
  }

  function requestAvailability() {
    const params = { venueId: venue.id, date: selection.date };
    if (isHotel) params.checkOut = selection.checkOut;
    return checkAvailability(params);
  }

  async function check(event) {
    event.preventDefault();
    const problem = validateAvailability(venue.category, selection);
    setAvailability(null);
    setTime('');
    setError(problem || '');
    if (problem) return;
    setBusy(true);
    try {
      setAvailability(await requestAvailability());
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      if (!venue || !canContinue) throw new Error('Check availability before confirming the booking.');
      const details = { ...selection, ...fields, time, guests: isHotel ? 1 : selection.guests };
      const problem = validateBooking(venue.category, details);
      if (problem) throw new Error(problem);
      const result = await createAdminBooking(passcode, bookingPayload(venue, details));
      setBooking({ ...result, venue_name: venue.name, category: venue.category });
      onCreated?.(result);
    } catch (problem) {
      if (problem.status === 401) {
        onUnauthorized?.();
        return;
      }
      setError(problem.message);
      if (venue && problem.status === 409) {
        setDetailsStep(false);
        setAvailability(null);
        setTime('');
        heading.current?.focus();
        try {
          setAvailability(await requestAvailability());
        } catch {
          setError(problem.message + ' Check availability again.');
        }
      }
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (!busy) onClose();
  }

  return (
    <dialog
      className="admin-dialog"
      ref={dialog}
      aria-labelledby="admin-booking-title"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) close(); }}
    >
      <div className="admin-dialog-content">
        <div className="admin-dialog-header">
          <div>
            <p className="admin-kicker">Admin</p>
            <h2 id="admin-booking-title" ref={heading} tabIndex={-1}>{booking ? 'Booking added' : 'Add offline booking'}</h2>
          </div>
          <button type="button" className="admin-button" onClick={close} disabled={busy}>Close</button>
        </div>

        {booking ? (
          <div className="admin-dialog-success" aria-live="polite">
            <dl className="admin-dialog-summary">
              <div><dt>Confirmation code</dt><dd className="admin-code">{booking.confirmation_code}</dd></div>
              <div><dt>Venue</dt><dd>{booking.venue_name}</dd></div>
              <div><dt>Guest</dt><dd>{booking.customer_name}</dd></div>
              <div><dt>{booking.check_out ? 'Check-in' : 'Date'}</dt><dd>{formatBookingDate(booking.booking_date)}</dd></div>
              {booking.check_out && <div><dt>Check-out</dt><dd>{formatBookingDate(booking.check_out)}</dd></div>}
              {booking.time_slot && booking.time_slot !== 'Stay' && <div><dt>Time</dt><dd>{booking.time_slot}</dd></div>}
              <div>
                <dt>{booking.rooms > 0 ? 'Rooms' : 'Guests'}</dt>
                <dd>{booking.rooms > 0
                  ? `${booking.rooms} ${booking.rooms === 1 ? 'room' : 'rooms'}`
                  : `${booking.guests} ${booking.guests === 1 ? 'guest' : 'guests'}`}</dd>
              </div>
              <div><dt>Status</dt><dd>{booking.status}</dd></div>
            </dl>
            <p className="admin-muted">This booking is marked as offline in the calendar.</p>
            <div className="admin-dialog-actions">
              <button type="button" className="admin-button primary" onClick={close} disabled={busy}>Done</button>
            </div>
          </div>
        ) : detailsStep && venue ? (
          <div>
            <p className="admin-muted">Step 2 of 2 · Guest details</p>
            <h3 ref={guestHeading} tabIndex={-1}>Guest details</h3>
            <p className="admin-dialog-selection">
              {venue.name} · {formatBookingDate(selection.date)}
              {isHotel
                ? ' – ' + formatBookingDate(selection.checkOut) + ' · ' + selection.rooms + (Number(selection.rooms) === 1 ? ' room' : ' rooms')
                : ' · ' + time + ' · ' + selection.guests + (Number(selection.guests) === 1 ? ' guest' : ' guests')}
            </p>
            <form className="booking-form" onSubmit={submit}>
              <label className="wide-field">Name
                <input
                  name="name"
                  autoComplete="name"
                  value={guest.name}
                  onChange={event => setGuest({ ...guest, name: event.target.value })}
                  required
                  disabled={busy}
                />
              </label>
              <label className="wide-field">Phone number
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={guest.phone}
                  onChange={event => setGuest({ ...guest, phone: event.target.value })}
                  required
                  disabled={busy}
                />
              </label>
              <div className="admin-dialog-actions wide-field">
                <button type="button" className="admin-button" disabled={busy} onClick={() => { setError(''); setDetailsStep(false); heading.current?.focus(); }}>Back</button>
                <button type="submit" className="admin-button primary" disabled={busy}>{busy ? 'Confirming…' : 'Confirm booking'}</button>
              </div>
            </form>
          </div>
        ) : (
          <div>
            <label className="admin-field">Venue
              <select value={venueId} onChange={changeVenue} disabled={busy || !venues}>
                <option value="">Choose a venue…</option>
                {venues?.map(item => (
                  <option key={item.id} value={item.id}>{item.name} · {item.category} · {item.location}</option>
                ))}
              </select>
            </label>
            {!venues && !error && <p className="admin-muted">Loading venues…</p>}
            {venue && (
              <div className="admin-dialog-availability">
                <p className="admin-muted">Step 1 of 2 · Availability</p>
                <BookingAvailability
                  category={venue.category}
                  selection={selection}
                  availability={availability}
                  selectedTime={time}
                  minDate={undefined}
                  busy={busy}
                  onChange={changeSelection}
                  onCheck={check}
                  onSelect={setTime}
                  onContinue={() => { setError(''); setDetailsStep(true); }}
                  canContinue={canContinue}
                />
              </div>
            )}
          </div>
        )}

        {error && <p className="admin-error" role="alert">{error}</p>}
      </div>
    </dialog>
  );
}
