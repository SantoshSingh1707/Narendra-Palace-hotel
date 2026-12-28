import test from 'node:test';
import assert from 'node:assert/strict';
import { createBooking, toPublicBooking } from './bookings.js';

function makePool(responders = {}) {
  const calls = [];
  let connects = 0;
  let released = false;
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      for (const [needle, respond] of Object.entries(responders)) {
        if (sql.includes(needle)) {
          return typeof respond === 'function' ? respond(sql, params) : respond;
        }
      }
      return { rows: [], rowCount: 0 };
    },
    release() { released = true; },
  };
  return {
    calls,
    get connects() { return connects; },
    get released() { return released; },
    async connect() { connects += 1; return client; },
  };
}

const findCall = (pool, needle) => pool.calls.find(call => call.sql.includes(needle));

const hotelPayload = {
  venueId: 4,
  name: ' Asha ',
  phone: ' 9999900000 ',
  date: '2026-12-28',
  time: 'Stay',
  checkOut: '2026-12-30',
  guests: 1,
  rooms: 2,
};

test('rejects incomplete payloads before connecting', async () => {
  const pool = makePool();
  const result = await createBooking(pool, {}, { source: 'offline' });
  assert.deepEqual(result, { status: 400, error: 'Please complete all booking details.' });
  assert.equal(pool.connects, 0);
  assert.equal(pool.calls.length, 0);
});

test('creates an offline hotel booking with source', async () => {
  const booking = {
    confirmation_code: 'NPABC123', customer_name: 'Asha', booking_date: '2026-12-28',
    check_out: '2026-12-30', time_slot: 'Stay', guests: 1, rooms: 2, status: 'confirmed', source: 'offline',
  };
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [{ category: 'hotel', capacity: 24 }], rowCount: 1 },
    'WITH stays AS': { rows: [{ first_night: '2026-12-28', last_night: '2026-12-29', available: 3 }], rowCount: 1 },
    'INSERT INTO bookings': (sql, params) => ({ rows: [{ ...booking, confirmation_code: params[0] }], rowCount: 1 }),
  });
  const result = await createBooking(pool, hotelPayload, { source: 'offline' });
  assert.equal(result.status, 201);
  assert.equal(result.booking.source, 'offline');
  assert.deepEqual(findCall(pool, 'pg_advisory_xact_lock').params, ['narendra-palace-venue-4']);
  const insert = findCall(pool, 'INSERT INTO bookings');
  assert.match(insert.params[0], /^NP[0-9A-F]{6}$/);
  assert.equal(insert.params[2], 'Asha');
  assert.equal(insert.params[3], '9999900000');
  assert.equal(insert.params[5], '2026-12-30');
  assert.equal(insert.params[8], 2);
  assert.equal(insert.params[9], 'offline');
  assert.match(insert.sql, /booking_date::text AS booking_date/);
  assert.match(insert.sql, /check_out::text AS check_out/);
  assert.equal(pool.calls.at(-1).sql, 'COMMIT');
  assert.equal(pool.released, true);
});

test('defaults source to online for a restaurant booking', async () => {
  const booking = {
    confirmation_code: 'NP123456', customer_name: 'Ravi', booking_date: '2026-12-28',
    check_out: null, time_slot: '8:00 PM', guests: 2, rooms: 0, status: 'confirmed', source: 'online',
  };
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [{ category: 'restaurant', capacity: 90 }], rowCount: 1 },
    'SUM(guests)': { rows: [], rowCount: 0 },
    'INSERT INTO bookings': { rows: [booking], rowCount: 1 },
  });
  const payload = { venueId: 8, name: 'Ravi', phone: '8888800000', date: '2026-12-28', time: '8:00 PM', guests: 2 };
  const result = await createBooking(pool, payload);
  assert.equal(result.status, 201);
  const insert = findCall(pool, 'INSERT INTO bookings');
  assert.equal(insert.params[5], null);
  assert.equal(insert.params[7], 2);
  assert.equal(insert.params[8], 0);
  assert.equal(insert.params[9], 'online');
  assert.equal(pool.released, true);
});

test('returns 404 and rolls back for unknown venue', async () => {
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [], rowCount: 0 },
  });
  const result = await createBooking(pool, hotelPayload, { source: 'offline' });
  assert.deepEqual(result, { status: 404, error: 'Place not found.' });
  assert.ok(findCall(pool, 'ROLLBACK'));
  assert.equal(findCall(pool, 'INSERT INTO bookings'), undefined);
  assert.equal(findCall(pool, 'COMMIT'), undefined);
  assert.equal(pool.released, true);
});

test('rejects hotel check-out not after check-in', async () => {
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [{ category: 'hotel', capacity: 24 }], rowCount: 1 },
  });
  const result = await createBooking(pool, { ...hotelPayload, checkOut: '2026-12-28' }, { source: 'offline' });
  assert.deepEqual(result, { status: 400, error: 'Check-out must be after check-in.' });
  assert.ok(findCall(pool, 'ROLLBACK'));
  assert.equal(findCall(pool, 'INSERT INTO bookings'), undefined);
});

test('rejects out-of-range rooms', async () => {
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [{ category: 'hotel', capacity: 24 }], rowCount: 1 },
  });
  const result = await createBooking(pool, { ...hotelPayload, rooms: 9 }, { source: 'offline' });
  assert.deepEqual(result, { status: 400, error: 'Choose between 1 and 8 rooms.' });
  assert.ok(findCall(pool, 'ROLLBACK'));
});

test('rejects invalid time slot', async () => {
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [{ category: 'restaurant', capacity: 90 }], rowCount: 1 },
  });
  const payload = { venueId: 8, name: 'Ravi', phone: '8888800000', date: '2026-12-28', time: '7:00 PM', guests: 2 };
  const result = await createBooking(pool, payload);
  assert.deepEqual(result, { status: 400, error: 'Choose a time shown in availability.' });
  assert.ok(findCall(pool, 'ROLLBACK'));
});

test('blocks hotel booking when rooms are insufficient', async () => {
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [{ category: 'hotel', capacity: 24 }], rowCount: 1 },
    'WITH stays AS': { rows: [{ first_night: '2026-12-28', last_night: '2026-12-29', available: 0 }], rowCount: 1 },
  });
  const result = await createBooking(pool, { ...hotelPayload, rooms: 1 }, { source: 'offline' });
  assert.deepEqual(result, { status: 409, error: 'Only 0 room(s) remain for the full stay.' });
  assert.ok(findCall(pool, 'ROLLBACK'));
  assert.equal(findCall(pool, 'INSERT INTO bookings'), undefined);
  assert.equal(findCall(pool, 'COMMIT'), undefined);
  assert.equal(pool.released, true);
});

test('blocks banquet session already booked', async () => {
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [{ category: 'banquet', capacity: 250 }], rowCount: 1 },
    'SELECT time_slot FROM bookings WHERE venue_id=$1': { rows: [{ time_slot: 'Evening · 4:00 PM–11:00 PM' }], rowCount: 1 },
  });
  const payload = { venueId: 1, name: 'Meera', phone: '7777700000', date: '2026-12-28', time: 'Evening · 4:00 PM–11:00 PM', guests: 100 };
  const result = await createBooking(pool, payload, { source: 'offline' });
  assert.deepEqual(result, { status: 409, error: 'That banquet session is already booked. Choose another date or session.' });
  assert.ok(findCall(pool, 'ROLLBACK'));
});

test('blocks restaurant booking beyond capacity', async () => {
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [{ category: 'restaurant', capacity: 90 }], rowCount: 1 },
    'SUM(guests)': { rows: [{ time_slot: '8:00 PM', guests: 89 }], rowCount: 1 },
  });
  const payload = { venueId: 8, name: 'Ravi', phone: '8888800000', date: '2026-12-28', time: '8:00 PM', guests: 2 };
  const result = await createBooking(pool, payload, { source: 'offline' });
  assert.deepEqual(result, { status: 409, error: 'Not enough seats remain at that time. Try another time.' });
  assert.ok(findCall(pool, 'ROLLBACK'));
});

test('maps duplicate confirmation codes to 409', async () => {
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [{ category: 'restaurant', capacity: 90 }], rowCount: 1 },
    'SUM(guests)': { rows: [], rowCount: 0 },
    'INSERT INTO bookings': () => { throw Object.assign(new Error('dup'), { code: '23505' }); },
  });
  const payload = { venueId: 8, name: 'Ravi', phone: '8888800000', date: '2026-12-28', time: '8:00 PM', guests: 2 };
  const result = await createBooking(pool, payload, { source: 'offline' });
  assert.deepEqual(result, { status: 409, error: 'That time has just been booked. Please choose another.' });
  assert.ok(findCall(pool, 'ROLLBACK'));
  assert.equal(pool.released, true);
});

test('maps unexpected database errors to 500', async () => {
  const pool = makePool({
    'SELECT category, capacity FROM venues': { rows: [{ category: 'restaurant', capacity: 90 }], rowCount: 1 },
    'SUM(guests)': { rows: [], rowCount: 0 },
    'INSERT INTO bookings': () => { throw new Error('boom'); },
  });
  const payload = { venueId: 8, name: 'Ravi', phone: '8888800000', date: '2026-12-28', time: '8:00 PM', guests: 2 };
  const result = await createBooking(pool, payload, { source: 'offline' });
  assert.deepEqual(result, { status: 500, error: 'Booking could not be completed.' });
  assert.ok(findCall(pool, 'ROLLBACK'));
  assert.equal(pool.released, true);
});

test('toPublicBooking removes only source', () => {
  const booking = {
    confirmation_code: 'NPABC123', customer_name: 'Asha', booking_date: '2026-12-28',
    check_out: null, time_slot: '8:00 PM', guests: 2, rooms: 0, status: 'confirmed', source: 'online',
  };
  const { source: _source, ...expected } = booking;
  assert.deepEqual(toPublicBooking(booking), expected);
  assert.equal('source' in toPublicBooking(booking), false);
});
