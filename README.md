# Finance Dashboard Backend

A clean, production-informed backend for a multi-role finance dashboard — built with **Node.js**, **Express**, and **SQLite** (via `better-sqlite3`).

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Seed the database with demo users + 6 months of records
npm run seed

# 3. Start the server
npm start
# → http://localhost:3000
```

> **Instant demo:** `GET http://localhost:3000/` returns a full route overview. No extra tooling needed.

---

## Demo Accounts

| Email | Password | Role |
|---|---|---|
| `admin@demo.com` | `admin123` | admin |
| `analyst@demo.com` | `analyst123` | analyst |
| `viewer@demo.com` | `viewer123` | viewer |

---

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Runtime | Node.js + Express | Minimal friction, wide ecosystem |
| Database | SQLite (`better-sqlite3`) | Zero-setup, synchronous API, perfect for evaluation |
| Auth | JWT (jsonwebtoken) + bcrypt | Stateless, industry-standard |
| Validation | express-validator | Declarative, composable rules |
| Security | helmet + cors + express-rate-limit | Sensible defaults out of the box |

---

## Architecture

```
src/
├── index.js            ← Entry point: Express setup, middleware, error handler
├── models/
│   └── db.js           ← SQLite init, schema, WAL + FK pragmas
├── middleware/
│   ├── auth.js         ← JWT verification, requireRole() factory, signToken()
│   └── validate.js     ← express-validator error formatter
├── routes/
│   ├── auth.js         ← /auth  — register, login, profile
│   ├── users.js        ← /users — CRUD, admin only
│   ├── records.js      ← /records — financial entries with filters
│   └── dashboard.js    ← /dashboard — KPIs, trends, categories
└── utils/
    └── seed.js         ← Demo data generator
```

---

## API Reference

All protected routes require: `Authorization: Bearer <token>`

### Auth

| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/auth/register` | Public | Create account |
| POST | `/auth/login` | Public | Get JWT |
| GET | `/auth/me` | Any authenticated | Current user |

### Users

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/users` | admin | List users (paginated) |
| GET | `/users/:id` | admin or self | Get user |
| POST | `/users` | admin | Create user |
| PATCH | `/users/:id` | admin | Update role/status/name |
| DELETE | `/users/:id` | admin | Deactivate (soft delete) |

### Records

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/records` | all | List with filters + pagination |
| GET | `/records/:id` | all | Single record |
| POST | `/records` | analyst, admin | Create |
| PATCH | `/records/:id` | analyst (own only), admin | Update |
| DELETE | `/records/:id` | admin | Soft delete |

**Record Filters** (query params):

| Param | Example | Notes |
|---|---|---|
| `type` | `type=income` | `income` or `expense` |
| `category` | `category=food` | see valid categories below |
| `from` | `from=2024-01-01` | ISO date |
| `to` | `to=2024-03-31` | ISO date |
| `min_amount` | `min_amount=100` | number |
| `max_amount` | `max_amount=5000` | number |
| `sort` | `sort=amount` | `date`, `amount`, `created_at` |
| `order` | `order=asc` | `asc` or `desc` |
| `page` | `page=2` | default 1 |
| `limit` | `limit=10` | default 20, max 100 |

**Valid Categories:** `salary`, `freelance`, `investment`, `rental`, `food`, `transport`, `utilities`, `entertainment`, `health`, `education`, `shopping`, `travel`, `other`

### Dashboard

| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/dashboard/summary` | all | Total income, expenses, net balance |
| GET | `/dashboard/by-category` | all | Breakdown per category |
| GET | `/dashboard/trends` | all | Monthly income/expense (default 12 months) |
| GET | `/dashboard/weekly` | all | Last 12 weeks |
| GET | `/dashboard/recent` | all | Most recent N transactions |
| GET | `/dashboard/top-categories` | analyst, admin | Top 5 income and expense categories |

---

## Role-Based Access Control

The system uses **three roles** enforced at the middleware level via `requireRole()`:

```
Viewer   → Read dashboard + records
Analyst  → Viewer + create records + edit own records + top-categories
Admin    → Full access (manage users, delete records, all analytics)
```

The `requireRole(...roles)` factory produces middleware that checks `req.user.role` after JWT verification. Access is rejected with `403` if the role doesn't match.

---

## Data Model

### users

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | autoincrement |
| name | TEXT | required |
| email | TEXT | unique |
| password | TEXT | bcrypt hashed |
| role | TEXT | `viewer`, `analyst`, `admin` |
| status | TEXT | `active`, `inactive` |
| created_at | TEXT | ISO datetime |
| updated_at | TEXT | ISO datetime |

### records

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | autoincrement |
| amount | REAL | > 0 enforced |
| type | TEXT | `income` or `expense` |
| category | TEXT | enum |
| date | TEXT | YYYY-MM-DD |
| notes | TEXT | optional, max 500 chars |
| created_by | INTEGER FK | → users.id |
| is_deleted | INTEGER | 0/1, soft delete |
| created_at | TEXT | ISO datetime |
| updated_at | TEXT | ISO datetime |

Indexes on `date`, `type`, `category`, `is_deleted` for fast filtering.

---

## Error Responses

All errors follow a consistent shape:

```json
{ "error": "Human-readable message" }
```

Validation failures (422):
```json
{
  "error": "Validation failed",
  "details": [
    { "field": "amount", "message": "Amount must be a positive number" }
  ]
}
```

| Code | Meaning |
|---|---|
| 400 | Bad request / no fields to update |
| 401 | Missing or invalid JWT |
| 403 | Authenticated but insufficient role |
| 404 | Resource not found |
| 409 | Conflict (email already exists) |
| 422 | Validation error |
| 429 | Rate limit exceeded |
| 500 | Internal server error |

---

## Security Measures

- **Passwords** hashed with bcrypt (cost factor 10)
- **JWT** tokens expire in 24h; each request re-validates user existence + active status
- **Helmet** sets security headers (XSS, CSP, etc.)
- **Rate limiting** — 100 requests / 15 min per IP
- **Soft deletes** preserve audit trail; records are never hard-deleted by default
- **SQL injection** impossible — `better-sqlite3` uses prepared statements exclusively
- **Input validation** on every write endpoint with express-validator

---

## Design Decisions & Assumptions

1. **SQLite over Postgres/MySQL**: Zero-setup makes this immediately runnable. The `better-sqlite3` sync API keeps code straightforward. A real production system would use Postgres — swapping is just a driver change since queries are standard SQL.

2. **Soft deletes on records**: Financial records should never be destroyed — regulatory/audit reasons. The `is_deleted=1` flag hides them from all queries while preserving history.

3. **Analyst ownership rule**: Analysts can edit their own records but not others'. Admins have no such restriction. This mirrors real-world scenarios where data entry staff correct their own mistakes.

4. **Admin cannot delete self**: Prevents accidental lockout of the last admin.

5. **`requireRole()` as a factory**: `requireRole('admin')` or `requireRole('analyst','admin')` — accepts single or multiple roles, keeping route definitions readable.

6. **No hard-coded JWT secret**: Falls back to an env var `JWT_SECRET`. In production, always set this in the environment.

7. **Dashboard endpoints vs. record filters**: Dashboard routes do aggregation (GROUP BY, SUM) in SQL — not in JS — so the database does the heavy lifting efficiently.

---

## Deployment (Railway / Render / Fly.io)

### Railway (recommended — free tier)

```bash
# 1. Install Railway CLI
npm install -g @railway/cli

# 2. Login and deploy
railway login
railway init
railway up

# 3. Set env var
railway variables set JWT_SECRET=your-secret-here
```

### Render

1. Push repo to GitHub
2. New Web Service → connect repo
3. Build command: `npm install`
4. Start command: `npm start`
5. Add env var: `JWT_SECRET`

### Fly.io

```bash
fly launch
fly secrets set JWT_SECRET=your-secret-here
fly deploy
```

> **Note:** SQLite data is ephemeral on most platforms. For persistent storage, either use a volume (Fly.io), or swap the database driver for Postgres using `pg` + the same SQL queries.

---

## Sample Requests (curl)

```bash
# Register
curl -X POST http://localhost:3000/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"Alice","email":"alice@example.com","password":"secret123","role":"admin"}'

# Login
curl -X POST http://localhost:3000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@demo.com","password":"admin123"}'

# Create a record (use token from login)
curl -X POST http://localhost:3000/records \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"amount":1500,"type":"income","category":"freelance","date":"2024-03-15","notes":"Web project"}'

# Dashboard summary
curl http://localhost:3000/dashboard/summary \
  -H "Authorization: Bearer <TOKEN>"

# Filter records
curl "http://localhost:3000/records?type=expense&category=food&from=2024-01-01&sort=amount&order=desc" \
  -H "Authorization: Bearer <TOKEN>"
```
