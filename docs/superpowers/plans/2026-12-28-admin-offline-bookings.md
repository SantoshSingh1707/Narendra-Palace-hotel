# Admin Offline Bookings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a signed-in admin add an offline booking from `/admin`, subject to the same validation and availability rules as public bookings, and mark it `offline`.

**Architecture:** Extract the existing `POST /api/bookings` transaction into a shared `createBooking(pool, payload, { source })` helper in `backend/server/bookings.js`. Both the public route and a new passcode-protected `POST /api/admin/bookings` call it. Add `bookings.source` (`online`/`offline`) and an admin dialog (`AdminBookingDialog`) that checks availability with existing endpoints and submits through the admin endpoint.

**Tech Stack:** Node 18+ (built-in `node:test`), Express 4, `pg`, React 18 + Vite. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-28-admin-offline-bookings-design.md`

## Global Constraints

- `bookings.source` is `TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'offline'))`.
- Admin routes require the `x-admin-passcode` header with the existing timing-safe compare: `503 { error: 'Admin passcode is not configured.' }` when `ADMIN_PASSCODE` is unset, `401 { error: 'Incorrect passcode.' }` when missing/wrong.
- Admin-created bookings use exactly the public validation, transaction, advisory-lock, and availability rules. No override path.
- Public `POST /api/bookings` keeps its current status codes, error messages, and response fields (no `source` in its response body).
- `backend/server/schema.sql` stays idempotent.
- Admin styles live in `frontend/src/admin.css`; do not import `storefront.css` into the admin bundle.
- Dates are `YYYY-MM-DD` strings; no new npm dependencies.

## Review Focus

1. **Malformed booking input to the admin endpoint** (missing name/phone/date/time/guests, check-out not after check-in, rooms outside 1–8, non-bookable time slot): expect the same `400` messages as the public route and no transaction/insert. Tests: Task 2 invalid-input cases; Task 3 admin validation test.
2. **Missing, wrong, or unconfigured admin passcode** when sending a booking body: expect `401`/`503`, and never a validation error or DB access. Test: Task 3 auth tests send an invalid body (`{}`) so a missing auth gate would surface as `400`.
3. **Venue full or slot taken when the request runs** (last hotel room, taken banquet session, restaurant seats below party size): expect `409`, `ROLLBACK`, no `INSERT`/`COMMIT`, and `client.release()`. Tests: Task 2 conflict cases.
4. **Duplicate confirmation code (`23505`) or unexpected DB failure**: expect `409` (`That time has just been booked...`) / `500` (`Booking could not be completed.`), rollback, and release. Tests: Task 2 error-mapping cases.
5. **Source tagging and public response compatibility**: admin bookings store and return `source: 'offline'`; default/public creations store `'online'`; the public create response omits `source`. Tests: Task 2 source tests and `toPublicBooking` test.

## File Map

- Modify `backend/server/schema.sql` — add `source` column to table definition and idempotent `ALTER`.
- Create `backend/server/bookings.js` — `createBooking`, `toPublicBooking`.
- Create `backend/server/bookings.test.js` — helper unit tests.
- Modify `backend/server/app.js` — public POST uses helper; add admin POST; add `source` to admin reads.
- Create `backend/server/app.test.js` — route auth/validation tests.
- Modify `backend/package.json`, `package.json` — test scripts.
- Modify `frontend/src/api.js` — `createAdminBooking`.
- Create `frontend/src/AdminBookingDialog.jsx` — add-booking dialog.
- Modify `frontend/src/AdminPage.jsx` — Add booking button, dialog wiring, Offline badge.
- Modify `frontend/src/admin.css` — dialog/availability/badge styles.
- Modify `README.md` — document offline bookings and schema rerun.

---

### Task 1: Schema — `bookings.source`

**Files:**
- Modify: `backend/server/schema.sql`

**Interfaces:**
- Produces: `bookings.source` column, default `'online'`, values constrained to `online`/`offline`.

- [ ] **Step 1: Update the table definition and idempotent migration**

In the `CREATE TABLE IF NOT EXISTS bookings (...)` block add, after `status`:
`source TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'offline')),`

With the other `ALTER TABLE bookings ADD COLUMN IF NOT EXISTS ...` lines add:
`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'offline'));`

- [ ] **Step 2: Apply the schema to the configured database and verify**

Run from `backend/` (uses `DATABASE_URL` from `backend/.env`):

```powershell
@'
import { readFile } from 'node:fs/promises';
import dotenv from 'dotenv';
import pg from 'pg';
dotenv.config();
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
await pool.query(await readFile('server/schema.sql', 'utf8'));
const { rows } = await pool.query("SELECT column_name, data_type, column_default, is_nullable FROM information_schema.columns WHERE table_name = 'bookings' AND column_name = 'source'");
console.log(rows);
const checks = await pool.query("SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'public.bookings'::regclass AND contype = 'c'");
console.log(checks.rows.map(r => r.def));
await pool.end();
'@ | node --input-type=module -
```

Expected: `source | text | 'online'::text | NO` and a check constraint containing `source = ANY (ARRAY['online'::text, 'offline'::text])`. If the database is managed via the Supabase SQL editor instead, paste the updated `schema.sql` there and run the same verification query.

- [ ] **Step 3: Commit**

```powershell
git add backend/server/schema.sql
git commit -m "feat: add booking source column"
```

---

### Task 2: Shared booking-creation helper

**Files:**
- Create: `backend/server/bookings.js`
- Create: `backend/server/bookings.test.js`
- Modify: `backend/package.json` (scripts: add `"test": "node --test"`)
- Modify: `package.json` (scripts: add `"test": "npm run test --workspace backend"`)

**Interfaces:**
- Produces: `async function createBooking(pool, payload, { source = 'online' } = {})`
  - `payload`: `{ venueId, name, phone, date, time, checkOut, guests, rooms }` (same body as public `POST /api/bookings`).
  - Returns `{ status: 201, booking }` where `booking` is the `RETURNING` row including `source`, or `{ status, error }` for `400`/`404`/`409`/`500`.
- Produces: `function toPublicBooking(booking)` returning a copy of `booking` without its `source` key.

- [ ] **Step 1: Add the test scripts**

`backend/package.json`: add `"test": "node --test"` to `scripts`. Root `package.json`: add `"test": "npm run test --workspace backend"` to `scripts`.

- [ ] **Step 2: Write the failing tests in `backend/server/bookings.test.js`**

Use `node:test`, `node:assert/strict`, and a fake pool whose client records `{ sql, params }` per query and returns canned responses matched by SQL substring (`SELECT category, capacity FROM venues`, `WITH stays AS`, `SELECT time_slot FROM bookings WHERE venue_id=$1`, `SUM(guests)`, `INSERT INTO bookings`; `BEGIN`/`COMMIT`/`ROLLBACK` return empty results). Track `connect` calls and `release`. Tests and key assertions:

- `rejects incomplete payloads before connecting`: `createBooking(pool, {}, { source: 'offline' })` → `{ status: 400, error: 'Please complete all booking details.' }`; zero queries/connect.
- `creates an offline hotel booking with source`: hotel venue capacity 24, CTE availability `available: 3`, payload `{ venueId: 4, name: ' Asha ', phone: ' 9999900000 ', date: '2026-12-28', time: 'Stay', checkOut: '2026-12-30', guests: 1, rooms: 2 }`, `{ source: 'offline' }` → status `201`; insert params: code `/^NP[0-9A-F]{6}$/`, `'Asha'`, `'9999900000'`, check-out `'2026-12-30'`, rooms `2`, source `'offline'` (last param); advisory lock called with `narendra-palace-venue-4`; `COMMIT` last; released.
- `defaults source to online for a restaurant booking`: restaurant capacity 90, no existing guests, time `'8:00 PM'`, guests 2 → status `201`; insert params: check-out `null`, guests `2`, rooms `0`, source `'online'`; released.
- `returns 404 and rolls back for unknown venue`: venue `rowCount: 0` → `{ status: 404, error: 'Place not found.' }`; `ROLLBACK` called; no `INSERT`/`COMMIT`; released.
- `rejects hotel check-out not after check-in`: hotel venue, `checkOut <= date` → `{ status: 400, error: 'Check-out must be after check-in.' }`; `ROLLBACK`; no `INSERT`.
- `rejects out-of-range rooms`: hotel venue, rooms `9` → `{ status: 400, error: 'Choose between 1 and 8 rooms.' }`; `ROLLBACK`.
- `rejects invalid time slot`: restaurant, time `'7:00 PM'` → `{ status: 400, error: 'Choose a time shown in availability.' }`; `ROLLBACK`.
- `blocks hotel booking when rooms are insufficient`: hotel CTE `available: 0`, rooms 1 → `{ status: 409, error: 'Only 0 room(s) remain for the full stay.' }`; `ROLLBACK`; no `INSERT`/`COMMIT`; released.
- `blocks banquet session already booked`: banquet capacity 250, booked sessions include `'Evening · 4:00 PM–11:00 PM'`, request same time → `{ status: 409, error: 'That banquet session is already booked. Choose another date or session.' }`; `ROLLBACK`.
- `blocks restaurant booking beyond capacity`: capacity 90, existing 89 guests at `'8:00 PM'`, request 2 → `{ status: 409, error: 'Not enough seats remain at that time. Try another time.' }`; `ROLLBACK`.
- `maps duplicate confirmation codes to 409`: insert throws `Object.assign(new Error('dup'), { code: '23505' })` → `{ status: 409, error: 'That time has just been booked. Please choose another.' }`; `ROLLBACK`; released.
- `maps unexpected database errors to 500`: insert throws plain `Error` → `{ status: 500, error: 'Booking could not be completed.' }`; `ROLLBACK`; released.
- `toPublicBooking removes only source`: input `{ confirmation_code: 'NPABC123', customer_name: 'Asha', booking_date: '2026-12-28', check_out: null, time_slot: '8:00 PM', guests: 2, rooms: 0, status: 'confirmed', source: 'online' }` → same object without `source`.

- [ ] **Step 3: Run tests to confirm failure**

Run from repo root: `npm test`
Expected: FAIL with `ERR_MODULE_NOT_FOUND` for `./bookings.js`.

- [ ] **Step 4: Implement `backend/server/bookings.js`**

Move the current `POST /api/bookings` validation + transaction body from `backend/server/app.js` (lines ~58–107) into `createBooking`, preserving every status code, message, SQL, advisory lock key, check order, and `23505` mapping. Changes from the original insert:
- INSERT column list adds `source` and a 10th parameter after `rooms`; `RETURNING` adds `source` and casts `booking_date::text AS booking_date, check_out::text AS check_out` so responses carry `YYYY-MM-DD` date keys (the admin calendar uses `booking_date.slice(0, 7)`; `formatBookingDate` on the public side already supports this format).
- `source` defaults to `'online'`; pass it through unchanged (`'online'` or `'offline'`).
- On every early failure return `{ status, error }` after `ROLLBACK`; on success return `{ status: 201, booking: result.rows[0] }`.
- Wrap transaction work in `try/catch/finally` exactly as before (rollback in catch, release in finally).
- Export `createBooking` and `toPublicBooking`.

- [ ] **Step 5: Run tests to confirm they pass**

Run: `npm test` — expected: all `bookings.test.js` tests pass.

- [ ] **Step 6: Commit**

```powershell
git add backend/server/bookings.js backend/server/bookings.test.js backend/package.json package.json
git commit -m "feat: extract shared booking creation helper with source"
```

---

### Task 3: Admin booking endpoint and route wiring

**Files:**
- Modify: `backend/server/app.js` (public POST ~58–107; admin GET ~140–190; imports line 8)
- Create: `backend/server/app.test.js`

**Interfaces:**
- Consumes: `createBooking`, `toPublicBooking` from `./bookings.js`.
- Produces: `POST /api/admin/bookings` — passcode-protected; body identical to public create; `201` with created booking (including `source: 'offline'`); same `400`/`404`/`409` errors; `503`/`401` auth errors.
- Produces: `GET /api/admin/bookings` month/day rows include `source`.

- [ ] **Step 1: Write the failing route tests in `backend/server/app.test.js`**

Use `node:test`, `node:assert/strict`, import `app` from `./app.js`, start `app.listen(0)` + `once(server, 'listening')`, use global `fetch`, close server in `after`, and restore `process.env.ADMIN_PASSCODE` in `afterEach`. Tests:

- `POST /api/admin/bookings returns 503 when ADMIN_PASSCODE is unset`: delete `process.env.ADMIN_PASSCODE`; POST `{}` → `503`, body `{ error: 'Admin passcode is not configured.' }`.
- `POST /api/admin/bookings rejects missing or wrong passcode with 401`: set `ADMIN_PASSCODE='test-passcode'`; POST `{}` with no header and with `x-admin-passcode: wrong` → both `401`, body `{ error: 'Incorrect passcode.' }`.
- `POST /api/admin/bookings validates payload after passcode check`: correct passcode, body `{}` → `400`, body `{ error: 'Please complete all booking details.' }`.
- `POST /api/bookings still rejects incomplete payload with 400`: body `{}` → `400`, body `{ error: 'Please complete all booking details.' }`.

All bodies are invalid on purpose so no database write occurs even if a check regresses.

- [ ] **Step 2: Run tests to confirm failure**

Run: `npm test` — expected: admin route tests fail (first with `404`, not `503`/`401`/`400`); helper tests still pass.

- [ ] **Step 3: Update `backend/server/app.js`**

- Import `createBooking, toPublicBooking` from `./bookings.js`; drop availability imports only used by the old booking body (keep `isBookingDate`, `getDailyAvailability`, `getHotelAvailability` used by `/api/availability`).
- Public `POST /api/bookings`: call `createBooking(pool, req.body || {}, { source: 'online' })`; on `result.error` respond `res.status(result.status).json({ error: result.error })`; else `res.status(201).json(toPublicBooking(result.booking))`.
- Add `function adminAllowed(req, res)`: if `!process.env.ADMIN_PASSCODE` respond `503 { error: 'Admin passcode is not configured.' }` and return false; if `!passcodeMatches(req.get('x-admin-passcode'))` respond `401 { error: 'Incorrect passcode.' }` and return false; else return true. Use it in `GET /api/admin/bookings` (preserving `Cache-Control: no-store`) and in the new route.
- Add `POST /api/admin/bookings`: set `Cache-Control: no-store`; `if (!adminAllowed(req, res)) return;`; call `createBooking(pool, req.body || {}, { source: 'offline' })`; on error respond `res.status(result.status).json({ error: result.error })`; else `res.status(201).json(result.booking)`.
- Add `b.source` to the SELECT lists of both admin GET queries (month and date branches).

- [ ] **Step 4: Run tests to confirm they pass**

Run from repo root: `npm test` — expected: all `bookings.test.js` and `app.test.js` tests pass.

- [ ] **Step 5: Commit**

```powershell
git add backend/server/app.js backend/server/app.test.js
git commit -m "feat: add passcode-protected admin booking endpoint"
```

---

### Task 4: Admin add-booking UI, offline badge, styles, README

**Files:**
- Modify: `frontend/src/api.js`
- Create: `frontend/src/AdminBookingDialog.jsx`
- Modify: `frontend/src/AdminPage.jsx`
- Modify: `frontend/src/admin.css`
- Modify: `README.md`

**Interfaces:**
- Produces: `createAdminBooking(passcode, payload)` in `api.js` — POSTs `/api/admin/bookings` with `Content-Type: application/json` and `x-admin-passcode: passcode`; returns booking or throws `Error` with `.status` (via existing `call`).
- Produces: `AdminBookingDialog({ passcode, initialDate, onCreated, onUnauthorized, onClose })`.
  - `onCreated(booking)` called once after a successful `201`, with the returned booking object.
  - `onUnauthorized()` called when the dialog receives `401`.
  - `onClose()` called to dismiss the dialog.

- [ ] **Step 1: Add `createAdminBooking` to `frontend/src/api.js`**

```js
export const createAdminBooking = (passcode, payload) => call('/api/admin/bookings', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'x-admin-passcode': passcode },
  body: JSON.stringify(payload),
});
```

- [ ] **Step 2: Create `frontend/src/AdminBookingDialog.jsx`**

A `<dialog>` component opened with `showModal()` on mount and closed on unmount (same modal/backdrop/escape pattern as `BookingDialog.jsx`). Behavior:

- On mount fetch venues with `getVenues()`; render venue `<select>` (placeholder `Choose a venue…`; options show name, category, location). While loading show a muted loading line; on failure show the error.
- Selecting/changing a venue resets availability, selected time, error, and `detailsStep`, and initializes selection keeping the current `date`: `{ date, checkOut: '', rooms: '1', guests: venue.category === 'banquet' ? String(Math.min(100, venue.capacity ?? 100)) : '2' }`. Initial date is `initialDate`.
- Step 1 (venue chosen): render `BookingAvailability` with `category={venue.category}`, `selection`, `availability`, `selectedTime={time}`, `minDate={undefined}` (allows past dates), `busy`, `onChange` (update selection; clear availability/time/error), `onCheck` (validate with `validateAvailability`, fetch `checkAvailability` with `{ venueId, date }` plus `checkOut` for hotels, set result), `onSelect={setTime}`, `canContinue` (hotel: `availability && availability.available >= Number(selection.rooms)`; non-hotel: chosen slot exists and, for banquet, `chosenSlot.available && Number(selection.guests) <= availability.capacity`, else `chosenSlot.available >= Number(selection.guests)`), `onContinue` → `detailsStep = true`.
- Step 2: guest name and phone inputs (required, disabled while busy) plus Back and Confirm booking buttons. On submit build `details = { ...selection, ...fields, time, guests: isHotel ? 1 : selection.guests }`, validate with `validateBooking(venue.category, details)`, submit `bookingPayload(venue, details)` via `createAdminBooking(passcode, payload)`. On success set local `booking` state (`{ ...result, venue_name: venue.name, category: venue.category }`) and call `onCreated(result)`.
- On submit error: show `problem.message`; if `problem.status === 409`, return to step 1, clear availability/time, and re-fetch availability like `BookingDialog.submit` does; if `problem.status === 401`, call `onUnauthorized()`.
- Success state: show `Booking added`, confirmation code, venue, guest, date (check-in/date), check-out if present, time slot if present and not `Stay`, rooms or guests, status, and a Done button calling `onClose`. Disable closing while busy.
- Accessible heading with `id="admin-booking-title"` referenced by `aria-labelledby`; buttons are real `<button type="button|submit">`.

- [ ] **Step 3: Wire into `frontend/src/AdminPage.jsx`**

- Add `const [showAddBooking, setShowAddBooking] = useState(false);`.
- Add an `Add booking` primary button (`.admin-button.primary`) in `.admin-controls` that sets `showAddBooking(true)`.
- Add `handleBookingCreated(booking)`: `const bookedMonth = booking.booking_date.slice(0, 7); setSelectedDate(booking.booking_date); if (bookedMonth === month) load(passcode, bookedMonth); else setMonth(bookedMonth);`.
- Add `expireSession()`: close the dialog (`setShowAddBooking(false)`), call `signOut()`, then `setAuthError('Incorrect passcode.')`. Also have `signOut()` set `showAddBooking(false)`.
- Render `{showAddBooking && <AdminBookingDialog passcode={passcode} initialDate={selectedDate} onClose={() => setShowAddBooking(false)} onCreated={handleBookingCreated} onUnauthorized={expireSession} />}`.
- In `BookingCard`, render `<span className="admin-badge offline">Offline</span>` inside `.admin-badges` when `booking.source === 'offline'`.

- [ ] **Step 4: Style in `frontend/src/admin.css`**

Add styles using existing admin tokens for: `.admin-dialog` (native dialog reset, backdrop, max-height/overflow), dialog content/header, venue select and guest inputs, the `BookingAvailability` classes it renders (`.admin-dialog .booking-form`, `.wide-field`, `.availability-step`, `.availability-results`, `.availability-note`, `.booking-slots`, `.booking-slot`, `.availability-check`, `.button`, `.primary-button`) so it matches admin visuals, success summary, and `.admin-badge.offline`. Do not import `storefront.css` in the admin bundle.

- [ ] **Step 5: Update `README.md`**

In the admin section, note that staff can add offline bookings from `/admin` (marked `Offline`), that they follow the same availability rules, and that existing databases need the updated `schema.sql` re-applied for the `source` column.

- [ ] **Step 6: Verify**

- Run from repo root: `npm test` — expected: all backend tests pass.
- Run from repo root: `npm run build` — expected: Vite build succeeds for both `index.html` and `admin.html`.
- Manual end-to-end (with `npm run dev` running, using `backend/.env`): open `/admin`, sign in, click **Add booking**, choose a venue/date/guests, **Check availability**, pick a slot (banquet/restaurant) or rooms (hotel), enter guest name/phone, **Confirm booking** → confirmation code shown; **Done** closes and the calendar jumps to that date with the new booking showing an **Offline** badge. Repeat attempting a taken banquet slot or insufficient rooms → error shown, availability re-checked, no booking created.

- [ ] **Step 7: Commit**

```powershell
git add frontend/src/api.js frontend/src/AdminBookingDialog.jsx frontend/src/AdminPage.jsx frontend/src/admin.css README.md
git commit -m "feat: add offline booking dialog to admin portal"
```
