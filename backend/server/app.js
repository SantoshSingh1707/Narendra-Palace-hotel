import express from 'express';
import pg from 'pg';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { attachDatabasePool } from '@vercel/functions';
import { getDailyAvailability, getHotelAvailability, isBookingDate } from './availability.js';
import { createBooking, toPublicBooking } from './bookings.js';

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
  const result = await createBooking(pool, req.body || {}, { source: 'online' });
  if (result.error) return res.status(result.status).json({ error: result.error });
  res.status(201).json(toPublicBooking(result.booking));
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

function adminAllowed(req, res) {
  if (!process.env.ADMIN_PASSCODE) {
    res.status(503).json({ error: 'Admin passcode is not configured.' });
    return false;
  }
  if (!passcodeMatches(req.get('x-admin-passcode'))) {
    res.status(401).json({ error: 'Incorrect passcode.' });
    return false;
  }
  return true;
}

app.post('/api/admin/bookings', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!adminAllowed(req, res)) return;
  const result = await createBooking(pool, req.body || {}, { source: 'offline' });
  if (result.error) return res.status(result.status).json({ error: result.error });
  res.status(201).json(result.booking);
});

app.get('/api/admin/bookings', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!adminAllowed(req, res)) return;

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
               b.time_slot, b.guests, b.rooms, b.status, b.source, b.created_at,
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
             b.time_slot, b.guests, b.rooms, b.status, b.source, b.created_at,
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
