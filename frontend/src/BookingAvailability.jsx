import React from 'react';

export function formatBookingDate(value) {
  if (!value) return '';
  const date = new Date(value.length === 10 ? value + 'T12:00:00' : value);
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

function nextDate(value) {
  const date = new Date(value + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + 1);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
}

function roomCount(count) {
  return count + (count === 1 ? ' room' : ' rooms');
}

function NightlyRooms({ availability, requested }) {
  const enoughRooms = availability.available >= requested;
  return (
    <div className="availability-results">
      <h3>Rooms available by night</h3>
      <p className="availability-note" role="status">
        {enoughRooms
          ? roomCount(availability.available) + ' available for the full stay'
          : 'There aren’t enough rooms for the full stay. Try different dates or fewer rooms.'}
      </p>
      <dl className="nightly-rooms">
        {availability.nights.map(night => (
          <div key={night.from}>
            <dt>{formatBookingDate(night.from)}{night.to !== night.from && ' – ' + formatBookingDate(night.to)}</dt>
            <dd>{night.available > 0 ? roomCount(night.available) : 'Sold out'}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function AvailableTimes({ availability, category, requested, selectedTime, onSelect }) {
  const isBanquet = category === 'banquet';
  const partyTooLarge = isBanquet && requested > availability.capacity;
  const fits = slot => isBanquet ? Boolean(slot.available) && !partyTooLarge : slot.available >= requested;
  const hasOptions = availability.slots.some(fits);
  const note = partyTooLarge
    ? 'This hall holds up to ' + availability.capacity + ' guests. Enter a smaller group.'
    : hasOptions ? 'Select an available option' : 'No times fit this booking. Try a different date or group size.';

  return (
    <fieldset className="availability-results">
      <legend>{isBanquet ? 'Banquet sessions' : 'Restaurant times'}</legend>
      <p className="availability-note" role="status">{note}</p>
      <div className="booking-slots">
        {availability.slots.map(slot => (
          <label className="booking-slot" key={slot.time} data-available={fits(slot)}>
            <input type="radio" name="available-time" value={slot.time} checked={slot.time === selectedTime} onChange={() => onSelect(slot.time)} disabled={!fits(slot)} />
            <span>
              <strong>{slot.time}</strong>
              <small>{isBanquet
                ? !slot.available ? 'Booked' : partyTooLarge ? 'Exceeds hall capacity' : 'Available'
                : slot.available === 0 ? 'Full' : slot.available + (slot.available === 1 ? ' seat available' : ' seats available')}</small>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function BookingAvailability({
  category, selection, availability, selectedTime, minDate, busy,
  onChange, onCheck, onSelect, onContinue, canContinue,
}) {
  const isHotel = category === 'hotel';
  const isBanquet = category === 'banquet';

  function change(event) {
    onChange(event.target.name, event.target.value);
  }

  return (
    <div className="availability-step">
      <form className="booking-form" onSubmit={onCheck}>
        <label>{isHotel ? 'Check-in' : 'Date'}<input name="date" type="date" min={minDate} value={selection.date} onChange={change} required disabled={busy} /></label>
        {isHotel ? (
          <>
            <label>Check-out<input name="checkOut" type="date" min={nextDate(selection.date || minDate)} value={selection.checkOut} onChange={change} required disabled={busy} /></label>
            <label>Rooms<input name="rooms" type="number" min="1" max="8" value={selection.rooms} onChange={change} required disabled={busy} /></label>
          </>
        ) : (
          <label>Guests<input name="guests" type="number" min="1" max={isBanquet ? 500 : 30} value={selection.guests} onChange={change} required disabled={busy} /></label>
        )}
        <button className="button wide-field availability-check" type="submit" disabled={busy}>{busy ? 'Checking availability…' : 'Check availability'}</button>
      </form>

      {availability && (
        <>
          {isHotel
            ? <NightlyRooms availability={availability} requested={Number(selection.rooms)} />
            : <AvailableTimes availability={availability} category={category} requested={Number(selection.guests)} selectedTime={selectedTime} onSelect={onSelect} />}
          <button className="button primary-button" type="button" onClick={onContinue} disabled={busy || !canContinue}>Continue to guest details</button>
        </>
      )}
    </div>
  );
}
