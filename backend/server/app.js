import express from 'express';
import pg from 'pg';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { attachDatabasePool } from '@vercel/functions';
import { getBookedBanquetSessions, getDailyAvailability, getHotelAvailability, isBanquetSessionOpen, isBookableTime, isBookingDate } from './availability.js';

const { Pool } = pg;
const app = express();
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(backendRoot, '.env') });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Vercel Functions should hold a single connection per instance; Supabase's
  // transaction pooler handles the rest. Local and long-running servers use a normal pool.
  max: process.env.VERCEL ? 1 : 10,
});
if (process.env.VERCEL) attachDatabasePool(pool);

app.use(express.json());

app.get('/api/health', async (_req, res) => {
  try { await pool.query('SELECT 1'); res.json({ ok: true, database: 'connected' }); }
  catch { res.status(503).json({ ok: false, database: 'unavailable' }); }
});

app.get('/api/venues', async (req, res) => {
  try {
    const { category } = req.query;
    const values = [];
    let where = '';
    if (category) { values.push(category); where = 'WHERE category = $1'; }
    const result = await pool.query(`SELECT * FROM venues ${where} ORDER BY id`, values);
    res.json(result.rows);
  } catch (error) { res.status(500).json({ error: 'Could not load places.' }); }
});

app.get('/api/availability', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const { date, checkOut, time } = req.query;
  const venueId = Number(req.query.venueId);
  if (!Number.isSafeInteger(venueId) || venueId < 1 || !isBookingDate(date)) return res.status(400).json({ error: 'Choose a venue and valid date.' });
  try {
    const venueResult = await pool.query('SELECT category, capacity FROM venues WHERE id=$1', [venueId]);
    if (!venueResult.rowCount) return res.status(404).json({ error: 'Place not found.' });
    const venue = venueResult.rows[0];
    if (venue.category === 'hotel') {
      if (!isBookingDate(checkOut) || checkOut <= date) return res.status(400).json({ error: 'Check-out must be after check-in.' });
      return res.json(await getHotelAvailability(pool, venue, venueId, date, checkOut));
    }
    res.json(await getDailyAvailability(pool, venue, venueId, date, time));
  } catch { res.status(500).json({ error: 'Could not check availability.' }); }
});

app.post('/api/bookings', async (req, res) => {
  const { name, phone, date, time, checkOut, guests, rooms } = req.body || {};
  const venueId = Number(req.body?.venueId);
  if (!Number.isSafeInteger(venueId) || venueId < 1 || typeof name !== 'string' || !name.trim() || typeof phone !== 'string' || !phone.trim()
      || !isBookingDate(date) || typeof time !== 'string' || !time || !Number.isInteger(Number(guests)) || Number(guests) < 1) {
    return res.status(400).json({ error: 'Please complete all booking details.' });
  }
  const code = `NP${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`narendra-palace-venue-${venueId}`]);
    const venueResult = await client.query('SELECT category, capacity FROM venues WHERE id=$1', [venueId]);
    if (!venueResult.rowCount) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Place not found.' }); }
    const venue = venueResult.rows[0];
    const roomCount = Number(rooms || 0);
    if (venue.category !== 'hotel' && !isBookableTime(venue.category, time)) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Choose a time shown in availability.' });
    }
    if (venue.category === 'hotel') {
      if (!isBookingDate(checkOut) || checkOut <= date) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Check-out must be after check-in.' }); }
      if (!Number.isInteger(roomCount) || roomCount < 1 || roomCount > 8) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Choose between 1 and 8 rooms.' }); }
      const { available } = await getHotelAvailability(client, venue, venueId, date, checkOut);
      if (available < roomCount) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: `Only ${available} room(s) remain for the full stay.` });
      }
    } else if (venue.category === 'banquet') {
      const booked = await getBookedBanquetSessions(client, venueId, date);
      if (!isBanquetSessionOpen(booked, time)) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'That banquet session is already booked. Choose another date or session.' }); }
      if (Number(guests) > venue.capacity) { await client.query('ROLLBACK'); return res.status(400).json({ error: `This venue has a capacity of ${venue.capacity} guests.` }); }
    } else {
      if (Number(guests) > 30) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Restaurant bookings can have up to 30 guests.' }); }
      const { available } = await getDailyAvailability(client, venue, venueId, date, time);
      if (available < Number(guests)) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Not enough seats remain at that time. Try another time.' }); }
    }
    const result = await client.query(
      "INSERT INTO bookings (confirmation_code,venue_id,customer_name,phone,booking_date,check_out,time_slot,guests,rooms) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING confirmation_code,customer_name,booking_date,check_out,time_slot,guests,rooms,status",
      [code, venueId, name.trim(), phone.trim(), date, venue.category === 'hotel' ? checkOut : null, time, Number(guests), venue.category === 'hotel' ? roomCount : 0]
    );
    await client.query('COMMIT');
    res.status(201).json(result.rows[0]);
  } catch (error) {
    if (client) await client.query('ROLLBACK').catch(() => {});
    if (error.code === '23505') return res.status(409).json({ error: 'That time has just been booked. Please choose another.' });
    res.status(500).json({ error: 'Booking could not be completed.' });
  } finally { client?.release(); }
});

app.get('/api/bookings/:code', async (req, res) => {
  try {
    const result = await pool.query('SELECT b.*, v.name AS venue_name, v.category FROM bookings b JOIN venues v ON v.id=b.venue_id WHERE confirmation_code=$1', [req.params.code.toUpperCase()]);
    if (!result.rowCount) return res.status(404).json({ error: 'No booking found with that code.' });
    res.json(result.rows[0]);
  } catch { res.status(500).json({ error: 'Could not look up booking.' }); }
});

app.patch('/api/bookings/:code/cancel', async (req, res) => {
  try {
    const result = await pool.query("UPDATE bookings SET status='cancelled' WHERE confirmation_code=$1 AND status='confirmed' RETURNING confirmation_code", [req.params.code.toUpperCase()]);
    if (!result.rowCount) return res.status(404).json({ error: 'Active booking not found. Check the confirmation code.' });
    res.json({ ok: true, message: 'Your booking has been cancelled.' });
  } catch { res.status(500).json({ error: 'Could not cancel booking.' }); }
});

function todayInIndia() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = type => parts.find(item => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function passcodeMatches(supplied) {
  const expected = process.env.ADMIN_PASSCODE;
  if (!expected || typeof supplied !== 'string') return false;
  const digest = value => crypto.createHash('sha256').update(value).digest();
  return crypto.timingSafeEqual(digest(supplied), digest(expected));
}

app.get('/api/admin/bookings', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!process.env.ADMIN_PASSCODE) return res.status(503).json({ error: 'Admin passcode is not configured.' });
  if (!passcodeMatches(req.get('x-admin-passcode'))) return res.status(401).json({ error: 'Incorrect passcode.' });

  if (req.query.month) {
    const month = String(req.query.month);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return res.status(400).json({ error: 'Choose a valid month.' });
    const [year, monthNumber] = month.split('-').map(Number);
    const start = `${month}-01`;
    const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
    const end = `${month}-${String(lastDay).padStart(2, '0')}`;
    try {
      const result = await pool.query(`
        SELECT b.confirmation_code, b.customer_name, b.phone,
               b.booking_date::text AS booking_date,
               b.check_out::text AS check_out,
               b.time_slot, b.guests, b.rooms, b.status, b.created_at,
               v.name AS venue_name, v.category, v.location
        FROM bookings b
        JOIN venues v ON v.id = b.venue_id
        WHERE (v.category = 'hotel' AND b.booking_date <= $2::date AND COALESCE(b.check_out, b.booking_date + 1) > $1::date)
           OR (v.category <> 'hotel' AND b.booking_date BETWEEN $1::date AND $2::date)
        ORDER BY CASE WHEN b.status = 'confirmed' THEN 0 ELSE 1 END, b.booking_date, v.name, b.time_slot
      `, [start, end]);
      return res.json({ month, start, end, count: result.rowCount, bookings: result.rows });
    } catch {
      return res.status(500).json({ error: 'Could not load bookings.' });
    }
  }

  const date = req.query.date ? String(req.query.date) : todayInIndia();
  if (!isBookingDate(date)) return res.status(400).json({ error: 'Choose a valid date.' });
  try {
    const result = await pool.query(`
      SELECT b.confirmation_code, b.customer_name, b.phone,
             b.booking_date::text AS booking_date,
             b.check_out::text AS check_out,
             b.time_slot, b.guests, b.rooms, b.status, b.created_at,
             v.name AS venue_name, v.category, v.location
      FROM bookings b
      JOIN venues v ON v.id = b.venue_id
      WHERE b.booking_date = $1::date
         OR (v.category = 'hotel' AND b.booking_date <= $1::date AND COALESCE(b.check_out, b.booking_date + 1) > $1::date)
      ORDER BY CASE WHEN b.status = 'confirmed' THEN 0 ELSE 1 END, v.name, b.booking_date, b.time_slot
    `, [date]);
    res.json({ date, count: result.rowCount, bookings: result.rows });
  } catch {
    res.status(500).json({ error: 'Could not load bookings.' });
  }
});

export default app;
