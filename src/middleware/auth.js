const jwt = require('jsonwebtoken');
const db  = require('../models/db');

const JWT_SECRET = process.env.JWT_SECRET || 'finance-dashboard-super-secret-2024';

// ─── Verify JWT ───────────────────────────────────────────────────────────────
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, JWT_SECRET);

    // Confirm user still exists and is active
    const user = db.prepare(
      'SELECT id, name, email, role, status FROM users WHERE id = ?'
    ).get(payload.id);

    if (!user)           return res.status(401).json({ error: 'User not found' });
    if (user.status !== 'active') return res.status(403).json({ error: 'Account is inactive' });

    req.user = user;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Token expired or invalid' });
  }
}

// ─── Role Guard (factory) ─────────────────────────────────────────────────────
// Usage: requireRole('admin')  or  requireRole(['admin','analyst'])
function requireRole(...roles) {
  const allowed = roles.flat();
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
    if (!allowed.includes(req.user.role)) {
      return res.status(403).json({
        error: `Access denied. Required role: ${allowed.join(' or ')}`,
        your_role: req.user.role
      });
    }
    next();
  };
}

// ─── Sign Token ───────────────────────────────────────────────────────────────
function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

module.exports = { authenticate, requireRole, signToken };
