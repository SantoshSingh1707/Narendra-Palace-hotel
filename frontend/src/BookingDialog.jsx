import React, { useEffect, useRef, useState } from 'react';
import { cancelBooking, checkAvailability, createBooking, findBooking } from './api.js';
import { bookingPayload, validateAvailability, validateBooking } from './bookingRules.js';
import BookingAvailability, { formatBookingDate } from './BookingAvailability.jsx';
import Icon from './Icon.jsx';

function dateForInput() {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
}

export default function BookingDialog({ venue, onClose }) {
  const dialog = useRef(null);
  const heading = useRef(null);
  const guestHeading = useRef(null);
  const [booking, setBooking] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [selection, setSelection] = useState(() => ({
    date: dateForInput(),
    checkOut: '',
    rooms: '1',
    guests: String(venue?.category === 'banquet' ? Math.min(100, venue.capacity ?? 100) : 2),
  }));
  const [availability, setAvailability] = useState(null);
  const [time, setTime] = useState('');
  const [detailsStep, setDetailsStep] = useState(false);
  const [guest, setGuest] = useState({ name: '', phone: '' });
  const hasBooking = Boolean(booking);
  const isHotel = venue?.category === 'hotel';
  const isBanquet = venue?.category === 'banquet';
  const chosenSlot = availability?.slots?.find(slot => slot.time === time);
  const canContinue = isHotel
    ? availability !== null && availability.available >= Number(selection.rooms)
    : Boolean(chosenSlot && (isBanquet
      ? chosenSlot.available && Number(selection.guests) <= availability.capacity
      : chosenSlot.available >= Number(selection.guests)));
  const title = hasBooking
    ? venue && booking.status === 'confirmed' ? 'Booking confirmed' : 'Booking details'
    : venue ? 'Book ' + venue.name : 'Manage booking';

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    if (hasBooking) heading.current?.focus();
    else if (detailsStep) guestHeading.current?.focus();
  }, [detailsStep, hasBooking]);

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
      if (!venue) {
        const code = fields.code.trim().toUpperCase();
        if (!code) throw new Error('Enter your confirmation code.');
        setBooking(await findBooking(code));
        return;
      }
      if (!canContinue) throw new Error('Check availability before confirming your booking.');
      const details = { ...selection, ...fields, time, guests: isHotel ? 1 : selection.guests };
      const problem = validateBooking(venue.category, details);
      if (problem) throw new Error(problem);
      const result = await createBooking(bookingPayload(venue, details));
      setBooking({ ...result, venue_name: venue.name });
    } catch (problem) {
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

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      await cancelBooking(booking.confirmation_code);
      setBooking(previous => ({ ...previous, status: 'cancelled' }));
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      className="booking-dialog"
      ref={dialog}
      aria-labelledby="booking-title"
      onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
      onClick={event => { if (event.target === event.currentTarget && !busy) onClose(); }}
    >
      <div className="dialog-content">
        <button type="button" className="icon-button dialog-close" aria-label="Close booking dialog" onClick={onClose} disabled={busy}><Icon name="close" /></button>
        <div className="booking-heading">
          {venue && !booking && <img src={venue.image} alt="" />}
          <div>
            <h2 id="booking-title" ref={heading} tabIndex={-1}>{title}</h2>
            {venue && !booking && <p>{venue.location}</p>}
          </div>
        </div>
        {booking ? (
          <div className="booking-summary" aria-live="polite">
            <h3>{booking.venue_name}</h3>
            <dl>
              <dt>Confirmation code</dt><dd>{booking.confirmation_code}</dd>
              <dt>Name</dt><dd>{booking.customer_name}</dd>
              <dt>{booking.check_out ? 'Check-in' : 'Date'}</dt><dd>{formatBookingDate(booking.booking_date)}</dd>
              {booking.check_out && <><dt>Check-out</dt><dd>{formatBookingDate(booking.check_out)}</dd></>}
              {booking.time_slot && booking.time_slot !== 'Stay' && <><dt>Time</dt><dd>{booking.time_slot}</dd></>}
              {booking.rooms > 0 ? <><dt>Rooms</dt><dd>{booking.rooms}</dd></> : <><dt>Guests</dt><dd>{booking.guests}</dd></>}
              <dt>Status</dt><dd className="booking-status">{booking.status}</dd>
            </dl>
            {booking.status === 'confirmed' && (
              <button type="button" className="button cancel-button" onClick={cancel} disabled={busy}>{busy ? 'Cancelling…' : 'Cancel booking'}</button>
            )}
          </div>
        ) : !venue ? (
          <form className="booking-form" onSubmit={submit}>
            <label className="wide-field">Confirmation code<input name="code" autoCapitalize="characters" required /></label>
            <button className="button primary-button wide-field" type="submit" disabled={busy}>
              {busy ? 'Checking…' : 'Find booking'}
            </button>
          </form>
        ) : detailsStep ? (
          <div>
            <p className="booking-step">Step 2 of 2</p>
            <h3 ref={guestHeading} tabIndex={-1}>Guest details</h3>
            <p className="booking-selection">
              {formatBookingDate(selection.date)}
              {isHotel
                ? ' – ' + formatBookingDate(selection.checkOut) + ' · ' + selection.rooms + (Number(selection.rooms) === 1 ? ' room' : ' rooms')
                : ' · ' + time + ' · ' + selection.guests + (Number(selection.guests) === 1 ? ' guest' : ' guests')}
            </p>
            <form className="booking-form" onSubmit={submit}>
              <label className="wide-field">Name<input name="name" autoComplete="name" value={guest.name} onChange={event => setGuest({ ...guest, name: event.target.value })} required disabled={busy} /></label>
              <label className="wide-field">Phone number<input name="phone" type="tel" autoComplete="tel" value={guest.phone} onChange={event => setGuest({ ...guest, phone: event.target.value })} required disabled={busy} /></label>
              <div className="booking-actions wide-field">
                <button className="button" type="button" disabled={busy} onClick={() => { setError(''); setDetailsStep(false); heading.current?.focus(); }}>Change selection</button>
                <button className="button primary-button" type="submit" disabled={busy}>{busy ? 'Confirming…' : 'Confirm booking'}</button>
              </div>
            </form>
          </div>
        ) : (
          <div>
            <p className="booking-step">Step 1 of 2 · Availability</p>
            <BookingAvailability
              category={venue.category}
              selection={selection}
              availability={availability}
              selectedTime={time}
              minDate={dateForInput()}
              busy={busy}
              onChange={changeSelection}
              onCheck={check}
              onSelect={setTime}
              onContinue={() => { setError(''); setDetailsStep(true); }}
              canContinue={canContinue}
            />
          </div>
        )}
        {error && <p className="booking-error" role="alert">{error}</p>}
      </div>
    </dialog>
  );
}
