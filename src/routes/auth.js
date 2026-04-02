const express  = require('express');
const bcrypt   = require('bcryptjs');
const { body } = require('express-validator');
const db       = require('../models/db');
const { signToken, authenticate } = require('../middleware/auth');
const { validate }                = require('../middleware/validate');

const router = express.Router();

// ─── POST /auth/register ──────────────────────────────────────────────────────
router.post('/register', [
  body('name').trim().notEmpty().withMessage('Name is required'),
  body('email').isEmail().normalizeEmail().withMessage('Valid email required'),
  body('password').isLength({ min: 6 }).withMessage('Password min 6 characters'),
  body('role').optional().isIn(['viewer','analyst','admin']).withMessage('Invalid role'),
  validate
], (req, res) => {
  const { name, email, password, role = 'viewer' } = req.body;

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return res.status(409).json({ error: 'Email already registered' });

  const hashed = bcrypt.hashSync(password, 10);
  const result = db.prepare(
    'INSERT INTO users (name, email, password, role) VALUES (?,?,?,?)'
  ).run(name, email, hashed, role);

  const user  = db.prepare('SELECT id,name,email,role,status,created_at FROM users WHERE id=?').get(result.lastInsertRowid);
  const token = signToken(user);

  res.status(201).json({ message: 'Registration successful', token, user });
});

// ─── POST /auth/login ─────────────────────────────────────────────────────────
router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').notEmpty(),
  validate
], (req, res) => {
  const { email, password } = req.body;

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  if (user.status !== 'active') {
    return res.status(403).json({ error: 'Account is inactive' });
  }

  const { password: _, ...safeUser } = user;
  const token = signToken(user);

  res.json({ message: 'Login successful', token, user: safeUser });
});

// ─── GET /auth/me ─────────────────────────────────────────────────────────────
router.get('/me', authenticate, (req, res) => {
  res.json({ user: req.user });
});

module.exports = router;
