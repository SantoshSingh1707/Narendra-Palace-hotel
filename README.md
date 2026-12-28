# Staywell

The project is split into two workspaces:

- `frontend/` — React + Vite responsive storefront.
- `backend/` — Express API, PostgreSQL schema, and booking rules.

## Run locally

1. Install Node.js 18+ and PostgreSQL.
2. Create a database named `staywell`.
3. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`.
4. Apply the schema: `psql -d staywell -f backend/server/schema.sql`.
5. From the project root, run `npm install` and `npm run dev`.
6. Open the Vite URL shown in the terminal (usually `http://localhost:5173`).

For production, run `npm run build`, then `npm start`. Express serves the built frontend from `frontend/dist`.

Banquet halls support full-day, morning, and evening sessions. Full-day bookings conflict with either half-day session. Hotels reserve a room count across each night between check-in and check-out. Restaurants reserve guest capacity by time slot. The API checks availability in a transaction before confirming.

The React UI, reusable booking rules, and API client live in `frontend/src/`; these can be shared with a future Expo/React Native app.
