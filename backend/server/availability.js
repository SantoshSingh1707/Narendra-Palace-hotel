const banquetSessions = ['Full day', 'Morning · 9:00 AM–2:00 PM', 'Evening · 4:00 PM–11:00 PM'];
const restaurantTimes = ['12:00 PM', '1:30 PM', '6:30 PM', '8:00 PM'];

export function isBookableTime(category, time) {
  return (category === 'banquet' ? banquetSessions : restaurantTimes).includes(time);
}

export function isBookingDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function isBanquetSessionOpen(booked, time) {
  return !booked.some(slot => slot === 'Full day' || time === 'Full day' || slot === time);
}

export async function getBookedBanquetSessions(db, venueId, date) {
  const { rows } = await db.query(
    "SELECT time_slot FROM bookings WHERE venue_id=$1 AND booking_date=$2 AND status='confirmed'",
    [venueId, date],
  );
  return rows.map(row => row.time_slot);
}

export async function getDailyAvailability(db, venue, venueId, date, time) {
  if (venue.category === 'banquet') {
    const booked = await getBookedBanquetSessions(db, venueId, date);
    return {
      available: isBanquetSessionOpen(booked, time),
      booked,
      capacity: venue.capacity,
      slots: banquetSessions.map(session => ({ time: session, available: isBanquetSessionOpen(booked, session) })),
    };
  }

  const { rows } = await db.query(
    "SELECT time_slot, SUM(guests)::int AS guests FROM bookings WHERE venue_id=$1 AND booking_date=$2 AND status='confirmed' GROUP BY time_slot",
    [venueId, date],
  );
  const booked = new Map(rows.map(row => [row.time_slot, row.guests]));
  const remaining = slot => Math.max(0, venue.capacity - (booked.get(slot) ?? 0));
  return {
    available: remaining(time),
    capacity: venue.capacity,
    slots: restaurantTimes.map(slot => ({ time: slot, available: remaining(slot) })),
  };
}

export async function getHotelAvailability(db, venue, venueId, checkIn, checkOut) {
  // Occupancy changes only on an arrival or departure, so return a range for
  // each room count instead of generating a database row for every night.
  const { rows } = await db.query(`
    WITH stays AS (
      SELECT GREATEST(booking_date, $2::date) AS arrival,
             LEAST(COALESCE(check_out, booking_date + 1), $3::date) AS departure,
             GREATEST(rooms, 1) AS rooms
      FROM bookings
      WHERE venue_id = $1 AND status = 'confirmed'
        AND booking_date < $3::date AND COALESCE(check_out, booking_date + 1) > $2::date
    ),
    changes AS (
      SELECT arrival AS night, rooms AS delta FROM stays
      UNION ALL
      SELECT departure, -rooms FROM stays
      UNION ALL
      SELECT $2::date, 0
    ),
    occupancy AS (
      SELECT night, SUM(SUM(delta)) OVER (ORDER BY night) AS used,
             LEAD(night, 1, $3::date) OVER (ORDER BY night) AS next_night
      FROM changes
      GROUP BY night
    )
    SELECT night::text AS first_night, (next_night - 1)::text AS last_night,
           GREATEST(0, $4::int - used)::int AS available
    FROM occupancy
    WHERE night < next_night
    ORDER BY night
  `, [venueId, checkIn, checkOut, venue.capacity]);

  const nights = rows.map(row => ({ from: row.first_night, to: row.last_night, available: row.available }));
  const available = nights.reduce((minimum, range) => Math.min(minimum, range.available), venue.capacity);
  return { available, capacity: venue.capacity, nights };
}
