import crypto from 'node:crypto';
import {
  getBookedBanquetSessions,
  getDailyAvailability,
  getHotelAvailability,
  isBanquetSessionOpen,
  isBookableTime,
  isBookingDate,
} from './availability.js';

export function toPublicBooking(booking) {
  const { source: _source, ...publicBooking } = booking;
  return publicBooking;
}

export async function createBooking(pool, payload, { source = 'online' } = {}) {
  const { name, phone, date, time, checkOut, guests, rooms } = payload || {};
  const venueId = Number(payload?.venueId);
  if (!Number.isSafeInteger(venueId) || venueId < 1 || typeof name !== 'string' || !name.trim() || typeof phone !== 'string' || !phone.trim()
      || !isBookingDate(date) || typeof time !== 'string' || !time || !Number.isInteger(Number(guests)) || Number(guests) < 1) {
    return { status: 400, error: 'Please complete all booking details.' };
  }
  const code = `NP${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`narendra-palace-venue-${venueId}`]);
    const venueResult = await client.query('SELECT category, capacity FROM venues WHERE id=$1', [venueId]);
    if (!venueResult.rowCount) { await client.query('ROLLBACK'); return { status: 404, error: 'Place not found.' }; }
    const venue = venueResult.rows[0];
    const roomCount = Number(rooms || 0);
    if (venue.category !== 'hotel' && !isBookableTime(venue.category, time)) {
      await client.query('ROLLBACK');
      return { status: 400, error: 'Choose a time shown in availability.' };
    }
    if (venue.category === 'hotel') {
      if (!isBookingDate(checkOut) || checkOut <= date) { await client.query('ROLLBACK'); return { status: 400, error: 'Check-out must be after check-in.' }; }
      if (!Number.isInteger(roomCount) || roomCount < 1 || roomCount > 8) { await client.query('ROLLBACK'); return { status: 400, error: 'Choose between 1 and 8 rooms.' }; }
      const { available } = await getHotelAvailability(client, venue, venueId, date, checkOut);
      if (available < roomCount) {
        await client.query('ROLLBACK');
        return { status: 409, error: `Only ${available} room(s) remain for the full stay.` };
      }
    } else if (venue.category === 'banquet') {
      const booked = await getBookedBanquetSessions(client, venueId, date);
      if (!isBanquetSessionOpen(booked, time)) { await client.query('ROLLBACK'); return { status: 409, error: 'That banquet session is already booked. Choose another date or session.' }; }
      if (Number(guests) > venue.capacity) { await client.query('ROLLBACK'); return { status: 400, error: `This venue has a capacity of ${venue.capacity} guests.` }; }
    } else {
      if (Number(guests) > 30) { await client.query('ROLLBACK'); return { status: 400, error: 'Restaurant bookings can have up to 30 guests.' }; }
      const { available } = await getDailyAvailability(client, venue, venueId, date, time);
      if (available < Number(guests)) { await client.query('ROLLBACK'); return { status: 409, error: 'Not enough seats remain at that time. Try another time.' }; }
    }
    const result = await client.query(
      "INSERT INTO bookings (confirmation_code,venue_id,customer_name,phone,booking_date,check_out,time_slot,guests,rooms,source) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING confirmation_code,customer_name,booking_date::text AS booking_date,check_out::text AS check_out,time_slot,guests,rooms,status,source",
      [code, venueId, name.trim(), phone.trim(), date, venue.category === 'hotel' ? checkOut : null, time, Number(guests), venue.category === 'hotel' ? roomCount : 0, source]
    );
    await client.query('COMMIT');
    return { status: 201, booking: result.rows[0] };
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') return { status: 409, error: 'That time has just been booked. Please choose another.' };
    return { status: 500, error: 'Booking could not be completed.' };
  } finally { client?.release(); }
}
