export const BANQUET_SESSIONS = ['Full day', 'Morning · 9:00 AM–2:00 PM', 'Evening · 4:00 PM–11:00 PM'];
export const RESTAURANT_TIMES = ['12:00 PM', '1:30 PM', '6:30 PM', '8:00 PM'];

export function validateAvailability(kind, values) {
  if (!values.date) return 'Choose a date.';
  if (kind === 'hotel') {
    if (!values.checkOut) return 'Choose a check-out date.';
    if (values.checkOut <= values.date) return 'Check-out must be after check-in.';
    const rooms = Number(values.rooms);
    if (!Number.isInteger(rooms) || rooms < 1 || rooms > 8) return 'Choose between 1 and 8 rooms.';
  } else {
    const guests = Number(values.guests);
    const limit = kind === 'restaurant' ? 30 : 500;
    if (!Number.isInteger(guests) || guests < 1 || guests > limit) return `Choose between 1 and ${limit} guests.`;
  }
  return null;
}

export function validateBooking(kind, values) {
  if (!values.name?.trim() || !values.phone?.trim()) return 'Add your name and phone number.';
  const error = validateAvailability(kind, values);
  if (error) return error;
  if (kind !== 'hotel' && !values.time) return 'Choose an available time.';
  return null;
}

export function bookingPayload(venue, values) {
  return {
    venueId: venue.id, name: values.name.trim(), phone: values.phone.trim(),
    date: values.date, time: venue.category === 'hotel' ? 'Stay' : values.time,
    checkOut: values.checkOut || null,
    guests: Number(values.guests || 1), rooms: Number(values.rooms || 1),
  };
}

export function slotsConflict(a, b) {
  return a === 'Full day' || b === 'Full day' || a === b;
}
