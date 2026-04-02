require('dotenv').config();

const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const morgan     = require('morgan');
const rateLimit  = require('express-rate-limit');

const authRoutes      = require('./routes/auth');
const userRoutes      = require('./routes/users');
const recordRoutes    = require('./routes/records');
const dashboardRoutes = require('./routes/dashboard');

const app  = express();
const PORT = process.env.PORT || 3000;

// ─── Security & Utilities ─────────────────────────────────────────────────────
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json());
app.use(morgan('dev'));

// Rate limiting — 100 requests / 15 min per IP
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' }
}));

// ─── Routes ───────────────────────────────────────────────────────────────────
app.use('/auth',      authRoutes);
app.use('/users',     userRoutes);
app.use('/records',   recordRoutes);
app.use('/dashboard', dashboardRoutes);

// ─── Health Check ─────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptime_seconds: Math.round(process.uptime())
  });
});

// ─── API Overview ─────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    name: 'Finance Dashboard API',
    version: '1.0.0',
    description: 'Finance data processing and access control backend',
    roles: {
      viewer:  'Read dashboard, read records',
      analyst: 'viewer + create/edit own records, top-categories',
      admin:   'Full access — manage users, delete records'
    },
    endpoints: {
      auth: {
        'POST /auth/register': 'Register a new user',
        'POST /auth/login':    'Login and receive JWT',
        'GET  /auth/me':       'Get current user profile'
      },
      users: {
        'GET    /users':      '[admin] List all users',
        'GET    /users/:id':  '[admin|self] Get user by id',
        'POST   /users':      '[admin] Create user',
        'PATCH  /users/:id':  '[admin] Update role/status/name',
        'DELETE /users/:id':  '[admin] Deactivate user (soft)'
      },
      records: {
        'GET    /records':      '[all]   List records with filters',
        'GET    /records/:id':  '[all]   Get single record',
        'POST   /records':      '[analyst+admin] Create record',
        'PATCH  /records/:id':  '[analyst(own)+admin] Update record',
        'DELETE /records/:id':  '[admin] Soft-delete record'
      },
      dashboard: {
        'GET /dashboard/summary':        '[all]            KPI summary',
        'GET /dashboard/by-category':    '[all]            Category breakdown',
        'GET /dashboard/trends':         '[all]            Monthly trends',
        'GET /dashboard/weekly':         '[all]            Weekly trends',
        'GET /dashboard/recent':         '[all]            Recent transactions',
        'GET /dashboard/top-categories': '[analyst+admin]  Top 5 categories'
      }
    },
    notes: [
      'Send JWT as: Authorization: Bearer <token>',
      'Dates use ISO format: YYYY-MM-DD',
      'All list endpoints support pagination: ?page=1&limit=20',
      'Records support soft-delete (is_deleted flag)'
    ]
  });
});

// ─── Global Error Handler ─────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error', message: err.message });
});

// ─── 404 ──────────────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

// ─── Start ────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🚀 Finance API running on http://localhost:${PORT}`);
  console.log(`   GET http://localhost:${PORT}/  — API overview`);
  console.log(`   GET http://localhost:${PORT}/health — health check\n`);
});

module.exports = app;
