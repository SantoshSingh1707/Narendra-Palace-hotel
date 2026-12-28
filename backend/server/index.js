import express from 'express';
import pg from 'pg';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { getBookedBanquetSessions, getDailyAvailability, getHotelAvailability, isBanquetSessionOpen, isBookableTime, isBookingDate } from './availability.js';

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 3000);
const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const frontendRoot = path.resolve(backendRoot, '..', 'frontend');
const webRoot = path.join(frontendRoot, 'dist');
dotenv.config({ path: path.join(backendRoot, '.env') });
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
app.use(express.json());
app.use(express.static(webRoot));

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
  const code = `SW${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  let client;
  try {
    client = await pool.connect();
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`staywell-venue-${venueId}`]);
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

app.get('*', (_req, res) => res.sendFile(path.join(webRoot, 'index.html')));
app.listen(port, () => console.log(`Staywell is running at http://localhost:${port}`));