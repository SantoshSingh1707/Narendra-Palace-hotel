# Narendra Palace

The project is split into two workspaces:

- `frontend/` — React + Vite responsive storefront.
- `backend/` — Express API, PostgreSQL schema, and booking rules.

## Run locally

1. Install Node.js 18+.
2. Create a Supabase project (or use a local PostgreSQL database such as `narendra_palace`).
3. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`.
   - For Supabase, use the **transaction pooler** connection string on port `6543` with `?uselibpqcompat=true&sslmode=require` so `pg` connects through the pooler.
4. Apply the schema: `psql "$DATABASE_URL" -f backend/server/schema.sql` (or paste it into the Supabase SQL editor).
5. From the project root, run `npm install` and `npm run dev`.
6. Open the Vite URL shown in the terminal (usually `http://localhost:5173`).

Local Express serves the built frontend from `frontend/dist` after `npm run build` and `npm start`.

## Deploy on Vercel

The root `vercel.json` uses [Vercel Services](https://vercel.com/docs/services): `frontend/` is built with Vite, `backend/server/app.js` is deployed as an Express function, and top-level rewrites send `/api/*` to the backend and everything else to the frontend.

Set `DATABASE_URL` in the Vercel project's environment variables to the Supabase transaction pooler URL (server-side only, never prefixed with `VITE_`). Do not commit `backend/.env`.

The Express API connects directly to Postgres as the `postgres` role, so the browser never needs Supabase's Data API. Disable the Data API in the Supabase dashboard and keep RLS enabled with `anon`/`authenticated` grants revoked on `public.venues` and `public.bookings`.

Banquet halls support full-day, morning, and evening sessions. Full-day bookings conflict with either half-day session. Hotels reserve a room count across each night between check-in and check-out. Restaurants reserve guest capacity by time slot. The API checks availability in a transaction before confirming.

The React UI, reusable booking rules, and API client live in `frontend/src/`; these can be shared with a future Expo/React Native app.

## Demo admin bookings page

`/admin` shows a monthly calendar of bookings (Asia/Kolkata dates) — hotel stays appear on every night they cover — with guest details for the selected day. It is protected by a shared passcode stored server-side as `ADMIN_PASSCODE` (in Vercel env vars and `backend/.env` locally). The passcode is sent in the `x-admin-passcode` header to `GET /api/admin/bookings?month=YYYY-MM` (or `?date=YYYY-MM-DD` for a single day's list) and `POST /api/admin/bookings`. This is a demo gate — replace it with real staff accounts before using it with live guest data.

Staff can add offline bookings (phone or walk-in) from the **Add booking** button in `/admin`. Offline bookings use the same availability and capacity rules as public bookings, are saved with `source = 'offline'`, and show an **Offline** badge on the admin booking card. Existing databases need the updated `backend/server/schema.sql` re-applied to add the `bookings.source` column (the migration is idempotent) — apply it **before** deploying the updated backend, since the new code reads `source`; the additive, defaulted column is safe to apply while the old backend is still running.
