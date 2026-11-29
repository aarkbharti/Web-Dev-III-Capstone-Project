# ParkEasy — Parking Slot Booking (MERN Capstone #35)

A full-stack MERN parking reservation and live availability platform where drivers search parking lots, book time-windowed bays without double-booking, check in/out with duration-based exit fee calculation, and lot managers/admins monitor live occupancy and revenue reports via MongoDB aggregation pipelines and Socket.IO.

## Tech Stack

- **Backend**: Node.js, Express, Mongoose, `dotenv`, `bcrypt`, `jsonwebtoken`, `socket.io`, `cors`
- **Frontend**: React 19, `react-router-dom`, native Fetch API (`client/src/api/client.js`), React Context API (`AuthContext`, `SocketContext`, `ToastContext`), `socket.io-client`
- **Database**: MongoDB (with optional `mongodb-memory-server` fallback in development when `USE_MEMORY_FALLBACK=true`)

## Project Structure (MVC Backend + React Frontend)

```text
├── package.json                  # Root helper scripts
├── scripts/dev.js                # Concurrent dev launcher (server + client)
├── docs/DATABASE_SCHEMA.md       # ER diagram, validation rules, and indexes
├── postman/
│   ├── ParkEasy.postman_collection.json
│   └── ParkEasy.postman_environment.json
├── server/
│   ├── .env.example              # Env template (server/.env is gitignored)
│   ├── app.js                    # Express app & middleware wiring
│   ├── server.js                 # HTTP + Socket.IO entrypoint
│   ├── config/                   # env.js, db.js
│   ├── models/                   # User.js, Lot.js, Slot.js, Reservation.js
│   ├── controllers/              # auth, lot, slot, reservation, report, admin
│   ├── routes/                   # REST route definitions with RBAC
│   ├── middleware/               # authMiddleware.js, errorMiddleware.js, validateMiddleware.js
│   ├── sockets/                  # socketHandler.js (room broadcasts)
│   ├── utils/                    # AppError, asyncHandler, tokenUtils, feeCalculator, slotLock
│   ├── seed/seedData.js          # Sample lots, bays, bookings, and users
│   └── tests/api.test.js         # Integration tests (REST + Auth + RBAC + Socket.IO)
└── client/
    ├── vite.config.js            # Dev proxy for /api and /socket.io
    └── src/
        ├── api/client.js         # Fetch wrapper with automatic JWT refresh rotation
        ├── context/              # AuthContext, SocketContext, ToastContext
        ├── components/           # Navbar, ProtectedRoute, SlotGrid, StatusBadge, ToastContainer
        └── pages/                # Lots, LotDetail, Reservations, ManagerLots, Reports, AdminUsers, Login, Register
```

## Setup & Running Locally

### 1. Install Dependencies

```bash
npm run install:all
```

### 2. Configure Environment Variables

Create `server/.env` from `server/.env.example`:

```bash
cp server/.env.example server/.env
```

| Variable | Default / Example | Description |
| --- | --- | --- |
| `PORT` | `5001` | Backend HTTP + Socket.IO port |
| `NODE_ENV` | `development` | Environment mode (`development`, `test`, `production`) |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/parkeasy` | MongoDB connection string (or `memory` for zero-setup local dev) |
| `USE_MEMORY_FALLBACK` | `true` | Falls back to in-memory MongoDB if local `mongod` is unreachable in dev |
| `AUTO_SEED_DEMO` | `true` | Seeds demo users, lots, bays, and sample bookings when DB is empty |
| `JWT_ACCESS_SECRET` | *(set random string)* | Secret for signing short-lived JWT access tokens |
| `JWT_REFRESH_SECRET` | *(set random string)* | Secret for signing JWT refresh tokens |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Access token TTL |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | Refresh token TTL |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin(s) |

> **Security note**: `server/.env` and `client/.env` are excluded in `.gitignore` and never committed to Git.

### 3. Seed Data (Optional for External MongoDB)

When connected to a persistent MongoDB instance (`mongod` or Atlas), run:

```bash
npm run seed
```

### 4. Start Development Servers

```bash
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API + Socket.IO: `http://localhost:5001`

### 5. Run Tests & Production Build

```bash
npm test
npm run build
```

## Demo Accounts (Password: `password123`)

| Role | Email | Capabilities |
| --- | --- | --- |
| `driver` | `driver@parkeasy.app` | Browse lots, view live bay grid, book/cancel/check-in/exit & pay |
| `lot_manager` | `manager@parkeasy.app` | Create/edit lots, single & bulk bay CRUD, gate check-in/out, occupancy & revenue reports |
| `admin` | `admin@parkeasy.app` | Manage all lots, platform reports, manage user roles & account status |

## Database ER Diagram

Full details and indexes are documented in [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md).

```mermaid
erDiagram
  USER ||--o{ LOT : manages
  LOT ||--o{ SLOT : contains
  USER ||--o{ RESERVATION : books
  LOT ||--o{ RESERVATION : hosts
  SLOT ||--o{ RESERVATION : assigned_to
```

## REST API Documentation

Base URL: `http://localhost:5001/api`

### Authentication (`/api/auth`)
- `POST /auth/register` — Register `driver` or `lot_manager` (bcrypt hash + JWT access/refresh tokens)
- `POST /auth/login` — Authenticate and receive access + refresh tokens
- `POST /auth/refresh` — Rotate refresh token and obtain fresh access token
- `POST /auth/logout` — Revoke refresh token
- `GET /auth/me` *(Protected)* — Get current user profile
- `PATCH /auth/me` *(Protected)* — Update profile / default plate

### Parking Lots & Bays (`/api/lots`, `/api/slots`)
- `GET /lots` — Search active lots with time-window availability counts (`q`, `city`, `vehicleType`, `startTime`, `endTime`, `page`, `limit`)
- `GET /lots/:id` — Lot detail with per-bay live status for requested time window
- `GET /lots/managed` *(Protected: `lot_manager`, `admin`)* — Managed lots summary
- `POST /lots` *(Protected: `lot_manager`, `admin`)* — Create parking lot
- `PATCH /lots/:id` *(Protected: `lot_manager`, `admin`)* — Update lot
- `DELETE /lots/:id` *(Protected: `lot_manager`, `admin`)* — Delete empty lot
- `GET /lots/:lotId/slots` — List bays for a lot
- `POST /lots/:lotId/slots` *(Protected: `lot_manager`, `admin`)* — Create a bay
- `POST /lots/:lotId/slots/bulk` *(Protected: `lot_manager`, `admin`)* — Bulk generate bays
- `PATCH /slots/:id` *(Protected: `lot_manager`, `admin`)* — Update bay or maintenance status
- `DELETE /slots/:id` *(Protected: `lot_manager`, `admin`)* — Delete unused bay

### Reservations & Exit Fee Calculation (`/api/reservations`)
- `POST /reservations` *(Protected)* — Reserve a bay with overlap prevention (`409 Conflict` on overlapping `[startTime, endTime]`)
- `GET /reservations/my` *(Protected)* — Driver booking history & active passes
- `GET /reservations/lot/:lotId` *(Protected: `lot_manager`, `admin`)* — Lot gate operations view
- `GET /reservations/:id` *(Protected)* — Single reservation details
- `PATCH /reservations/:id/check-in` *(Protected)* — Transition `reserved -> active`, mark bay `occupied`
- `PATCH /reservations/:id/check-out` *(Protected)* — Transition `active -> completed`, compute duration-based `finalFee` (15-min increments, 1h minimum), free bay
- `PATCH /reservations/:id/cancel` *(Protected)* — Cancel `reserved` booking

### Reports & Admin (`/api/reports`, `/api/admin`)
- `GET /reports/occupancy` *(Protected: `lot_manager`, `admin`)* — MongoDB aggregation pipeline for live lot occupancy
- `GET /reports/revenue` *(Protected: `lot_manager`, `admin`)* — MongoDB aggregation pipeline for daily, per-lot, and per-vehicle revenue
- `GET /admin/overview` *(Protected: `admin`)* — Platform summary counts & total revenue
- `GET /admin/users` *(Protected: `admin`)* — Search & filter user accounts
- `PATCH /admin/users/:id` *(Protected: `admin`)* — Update user role or active status

## Real-Time Socket.IO Events

- Client emits `lots:subscribe` / `lots:unsubscribe` on the Lots directory
- Client emits `lot:join` (`lotId`) / `lot:leave` (`lotId`) when viewing or managing a lot
- Server broadcasts `lot:availability_changed`, `slot:updated`, and `reservation:updated` to subscribed lot rooms and authenticated user rooms (`user:<id>`)

## Postman Collection

Import `postman/ParkEasy.postman_collection.json` and `postman/ParkEasy.postman_environment.json` into Postman. Login requests include test scripts that automatically populate `accessToken`, `refreshToken`, `lotId`, `slotId`, and `reservationId`.
# Web-Dev-III-Capstone-Project
