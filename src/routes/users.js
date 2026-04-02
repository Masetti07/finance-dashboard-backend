const express  = require('express');
const bcrypt   = require('bcryptjs');
const { body, param, query } = require('express-validator');
const db       = require('../models/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { validate }                  = require('../middleware/validate');

const router = express.Router();
router.use(authenticate);

// Helper: strip password from user row
const safe = u => { const { password, ...rest } = u; return rest; };

// ─── GET /users  (admin only) ─────────────────────────────────────────────────
router.get('/', requireRole('admin'), [
  query('role').optional().isIn(['viewer','analyst','admin']),
  query('status').optional().isIn(['active','inactive']),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  validate
], (req, res) => {
  const { role, status, page = 1, limit = 20 } = req.query;
  const offset = (page - 1) * limit;

  let where = [];
  let params = [];
  if (role)   { where.push('role = ?');   params.push(role); }
  if (status) { where.push('status = ?'); params.push(status); }

  const whereStr = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const users = db.prepare(`SELECT * FROM users ${whereStr} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);
  const total = db.prepare(`SELECT COUNT(*) as count FROM users ${whereStr}`).get(...params).count;

  res.json({
    data: users.map(safe),
    pagination: { page: +page, limit: +limit, total, pages: Math.ceil(total / limit) }
  });
});

// ─── GET /users/:id  (admin or self) ─────────────────────────────────────────
router.get('/:id', [param('id').isInt(), validate], (req, res) => {
  const targetId = +req.params.id;
  if (req.user.role !== 'admin' && req.user.id !== targetId) {
    return res.status(403).json({ error: 'You can only view your own profile' });
  }

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  res.json({ data: safe(user) });
});

// ─── POST /users  (admin only) ────────────────────────────────────────────────
router.post('/', requireRole('admin'), [
  body('name').trim().notEmpty(),
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 6 }),
  body('role').isIn(['viewer','analyst','admin']),
  validate
], (req, res) => {
  const { name, email, password, role } = req.body;

  if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) {
    return res.status(409).json({ error: 'Email already in use' });
  }

  const hashed = bcrypt.hashSync(password, 10);
  const result = db.prepare(
    'INSERT INTO users (name,email,password,role) VALUES (?,?,?,?)'
  ).run(name, email, hashed, role);

  const user = db.prepare('SELECT * FROM users WHERE id=?').get(result.lastInsertRowid);
  res.status(201).json({ message: 'User created', data: safe(user) });
});

// ─── PATCH /users/:id  (admin only) ──────────────────────────────────────────
router.patch('/:id', requireRole('admin'), [
  param('id').isInt(),
  body('role').optional().isIn(['viewer','analyst','admin']),
  body('status').optional().isIn(['active','inactive']),
  body('name').optional().trim().notEmpty(),
  validate
], (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id=?').get(+req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found' });

  const { name, role, status } = req.body;
  const updates = [];
  const params  = [];

  if (name)   { updates.push('name=?');   params.push(name); }
  if (role)   { updates.push('role=?');   params.push(role); }
  if (status) { updates.push('status=?'); params.push(status); }

  if (!updates.length) return res.status(400).json({ error: 'No valid fields to update' });

  updates.push("updated_at=datetime('now')");
  db.prepare(`UPDATE users SET ${updates.join(',')} WHERE id=?`).run(...params, user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id=?').get(user.id);
  res.json({ message: 'User updated', data: safe(updated) });
});

// ─── DELETE /users/:id  (admin only, cannot delete self) ─────────────────────
router.delete('/:id', requireRole('admin'), [param('id').isInt(), validate], (req, res) => {
  const targetId = +req.params.id;
  if (targetId === req.user.id) return res.status(400).json({ error: 'Cannot delete yourself' });

  const user = db.prepare('SELECT id FROM users WHERE id=?').get(targetId);
  if (!user) return res.status(404).json({ error: 'User not found' });

  db.prepare('UPDATE users SET status=? WHERE id=?').run('inactive', targetId);
  res.json({ message: 'User deactivated (soft delete)' });
});

module.exports = router;
