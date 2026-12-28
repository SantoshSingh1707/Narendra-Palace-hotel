# Admin offline bookings — design

Date: 2026-12-28

## Intent and why

Staff take reservations offline (phone, walk-in) that never pass through the public
booking site. Today `/admin` is read-only, so those reservations are missing from the
bookings calendar and checked-in counts are wrong. Staff need to add an offline booking
from `/admin` so the calendar reflects every confirmed reservation, while availability
rules keep the system from overbooking.

## Goals

- A signed-in admin can create a booking from `/admin` for any venue (hotel, banquet,
  restaurant) using the same guest, date, time-slot, room, and guest-count inputs as the
  public flow.
- Admin-created bookings follow the exact same validation and availability/capacity
  rules as public bookings — no overrides, no overbooking — enforced server-side in a
  transaction.
- Admin-created bookings are recorded as `offline`; existing and public bookings remain
  `online`. The admin booking card shows an "Offline" badge.
- The new booking is immediately visible: after creation the admin UI jumps to the
  booking's month/day and reloads the calendar. Staff see the generated confirmation
  code.
- Reuse existing shared booking rules (`frontend/src/bookingRules.js`) and availability
  logic (`backend/server/availability.js`) rather than duplicating them.

## Non-goals

- Editing or cancelling bookings from the admin portal.
- Payments, deposits, notes, ID proof, or finer offline channels (phone vs walk-in).
- Real staff accounts or per-user audit (the shared `ADMIN_PASSCODE` gate stays as-is).
- Notifications/emails to guests or staff.
- Changing the public booking flow, its validation messages, or availability semantics.

## Anti-goals

- A second, divergent copy of booking validation/availability logic that can drift from
  the public flow.
- Any way for admin bookings to bypass capacity, banquet-session, or room-count checks.
- An unauthenticated admin write endpoint.

## Approaches considered

**A — Frontend-only, reuse the public API.** Admin dialog calls `GET /api/venues`,
`GET /api/availability`, and `POST /api/bookings` directly. Smallest change, no backend
or schema work, but admin bookings are indistinguishable from online ones and there is
no admin-specific write path.

**B — Dedicated admin endpoint + offline marker (chosen).** Extract the booking-creation
transaction from `POST /api/bookings` into a shared server helper, add
passcode-protected `POST /api/admin/bookings` using that helper, and record
`source = 'offline'` in a new `bookings.source` column. Requires rerunning the updated
`schema.sql` (idempotent `ADD COLUMN IF NOT EXISTS`). Chosen because the point of the
feature is tracking offline reservations: staff need to tell them apart on the
calendar, and the admin write path stays separate and passcode-gated.

## Design

### Database

- Add `source TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'offline'))`
  to `bookings`.
- Update the `CREATE TABLE IF NOT EXISTS bookings (...)` definition in
  `backend/server/schema.sql` to include `source`.
- Add an idempotent migration line for existing databases, in the existing style of
  `schema.sql`:
  `ALTER TABLE bookings ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'online' CHECK (source IN ('online', 'offline'));`
- Existing rows default to `online`; no backfill or index is needed (the column is only
  displayed, never filtered).

### Backend

- Extract the public `POST /api/bookings` transaction (input validation, per-venue
  `pg_advisory_xact_lock`, venue lookup, category-specific availability checks, insert,
  error mapping) into a shared function used by both routes. The public route must keep
  its current request/response fields, status codes, and error messages. The `RETURNING`
  clause casts `booking_date` and `check_out` to text (`YYYY-MM-DD`) so admin responses
  hand the calendar usable date keys directly; the public UI's `formatBookingDate`
  already handles that format.
- Add `POST /api/admin/bookings`, authenticated with the same `x-admin-passcode` check
  as `GET /api/admin/bookings` (`503` when unconfigured, `401` on wrong/missing
  passcode). It accepts the same JSON payload as the public create endpoint
  (`venueId, name, phone, date, time, checkOut, guests, rooms`), runs the shared
  creation helper with `source: 'offline'`, and returns `201` with the
  created booking including `confirmation_code` and `source`.
- Availability/validation failures return the same `400`/`404`/`409` statuses and
  messages as the public route. Admin bookings have no override path.
- Include `source` in both admin read queries (`?month=` and `?date=`) so cards can show
  the badge. Public `GET /api/bookings/:code` already uses `SELECT b.*`, so it will
  include `source` automatically; no contract change is required.

### Admin UI

- After passcode sign-in, `/admin` shows an **Add booking** button. It opens a modal
  `<dialog>` (new component, e.g. `AdminBookingDialog.jsx`) in the admin visual style.
- Dialog contents and flow mirror the public booking dialog, extended with a venue
  picker since admin is not entering from a venue page:
  1. Choose venue from `GET /api/venues` (show name, category, location).
  2. Choose booking dates/party size — hotel: check-in, check-out, rooms; banquet:
     date, guests; restaurant: date, guests — then "Check availability" via
     `GET /api/availability` and pick an available slot for banquet/restaurant. Hotel
     availability shows rooms by night.
  3. Enter guest name and phone, then "Confirm booking" via
     `POST /api/admin/bookings` with the `x-admin-passcode` header.
  4. Success state shows the confirmation code and booking summary. Closing/success
     triggers the admin calendar to reload and jump to the booking's month and date.
- Confirm is enabled only when availability has been checked and is sufficient
  (same conditions as the public dialog). On a `409` conflict, show the error and
  re-check availability. A `401` signs the admin out via the existing session-reset
  behavior.
- Validation, payload building, and availability threshold logic reuse
  `bookingRules.js`; availability responses reuse the shapes from
  `backend/server/availability.js`.
- Default the dialog date to the currently selected calendar day. Admin may enter past
  dates (back-booking a walk-in after the fact) — omit the `min` attribute that the
  public dialog sets to today. The backend already accepts any valid date.
- Add the "Offline" badge on booking cards when `booking.source === 'offline'`.
- Style constraint: `BookingAvailability.jsx` relies on `storefront.css` classes
  (`booking-form`, `availability-*`, `booking-slot`, `.button`, etc.) and variables
  (e.g. `--secondary`) that are not loaded on `/admin`. Admin styling must be added in
  `admin.css` (scoped to the admin dialog) or the dialog must render equivalent markup
  with admin.css-native classes. Do not import `storefront.css` into the admin bundle.

### Auth and security

- Reuse the existing timing-safe `passcodeMatches` helper and `ADMIN_PASSCODE`
  environment variable. No new credentials.
- The admin write route is protected exactly like the admin read route.
- Keep `schema.sql` idempotent; README should note the new column / rerun step and the
  admin add-booking capability.

## Open decisions left to the builder

- File/module organization for the shared booking-creation helper and the admin dialog
  component.
- Exact visual layout/CSS of the dialog within the existing `admin.css` design tokens,
  and whether to reuse `BookingAvailability.jsx` with admin-scoped CSS or render
  equivalent markup.
- Exact internal error-mapping structure of the extracted helper so public responses
  stay byte-for-byte compatible.
- README wording for the rerun-schema step and feature summary.
