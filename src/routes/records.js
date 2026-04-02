const express  = require('express');
const { body, param, query } = require('express-validator');
const db       = require('../models/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { validate }                  = require('../middleware/validate');

const router = express.Router();
router.use(authenticate);

const VALID_CATEGORIES = [
  'salary','freelance','investment','rental',     // income
  'food','transport','utilities','entertainment',  // expense
  'health','education','shopping','travel','other'
];

// ─── GET /records ─────────────────────────────────────────────────────────────
// All authenticated users can read
router.get('/', [
  query('type').optional().isIn(['income','expense']),
  query('category').optional().isIn(VALID_CATEGORIES),
  query('from').optional().isISO8601().withMessage('from must be YYYY-MM-DD'),
  query('to').optional().isISO8601().withMessage('to must be YYYY-MM-DD'),
  query('min_amount').optional().isFloat({ min: 0 }),
  query('max_amount').optional().isFloat({ min: 0 }),
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 100 }),
  query('sort').optional().isIn(['date','amount','created_at']),
  query('order').optional().isIn(['asc','desc']),
  validate
], (req, res) => {
  const {
    type, category, from, to,
    min_amount, max_amount,
    page = 1, limit = 20,
    sort = 'date', order = 'desc'
  } = req.query;

  const where  = ['r.is_deleted = 0'];
  const params = [];

  if (type)       { where.push('r.type = ?');             params.push(type); }
  if (category)   { where.push('r.category = ?');         params.push(category); }
  if (from)       { where.push('r.date >= ?');            params.push(from); }
  if (to)         { where.push('r.date <= ?');            params.push(to); }
  if (min_amount) { where.push('r.amount >= ?');          params.push(+min_amount); }
  if (max_amount) { where.push('r.amount <= ?');          params.push(+max_amount); }

  const whereStr = 'WHERE ' + where.join(' AND ');
  const orderStr = `ORDER BY r.${sort} ${order.toUpperCase()}`;
  const offset   = (page - 1) * limit;

  const records = db.prepare(`
    SELECT r.*, u.name AS created_by_name
    FROM records r
    JOIN users u ON u.id = r.created_by
    ${whereStr} ${orderStr} LIMIT ? OFFSET ?
  `).all(...params, +limit, offset);

  const total = db.prepare(`SELECT COUNT(*) as count FROM records r ${whereStr}`).get(...params).count;

  res.json({
    data: records,
    pagination: { page: +page, limit: +limit, total, pages: Math.ceil(total / limit) }
  });
});

// ─── GET /records/:id ─────────────────────────────────────────────────────────
router.get('/:id', [param('id').isInt(), validate], (req, res) => {
  const record = db.prepare(`
    SELECT r.*, u.name AS created_by_name
    FROM records r JOIN users u ON u.id = r.created_by
    WHERE r.id = ? AND r.is_deleted = 0
  `).get(+req.params.id);

  if (!record) return res.status(404).json({ error: 'Record not found' });
  res.json({ data: record });
});

// ─── POST /records  (analyst + admin) ────────────────────────────────────────
router.post('/', requireRole('analyst','admin'), [
  body('amount').isFloat({ gt: 0 }).withMessage('Amount must be a positive number'),
  body('type').isIn(['income','expense']).withMessage('Type must be income or expense'),
  body('category').isIn(VALID_CATEGORIES).withMessage(`Category must be one of: ${VALID_CATEGORIES.join(', ')}`),
  body('date').isISO8601().withMessage('Date must be YYYY-MM-DD'),
  body('notes').optional().isString().isLength({ max: 500 }),
  validate
], (req, res) => {
  const { amount, type, category, date, notes = null } = req.body;

  const result = db.prepare(
    'INSERT INTO records (amount,type,category,date,notes,created_by) VALUES (?,?,?,?,?,?)'
  ).run(amount, type, category, date, notes, req.user.id);

  const record = db.prepare('SELECT * FROM records WHERE id=?').get(result.lastInsertRowid);
  res.status(201).json({ message: 'Record created', data: record });
});

// ─── PATCH /records/:id  (analyst can edit own, admin can edit any) ───────────
router.patch('/:id', requireRole('analyst','admin'), [
  param('id').isInt(),
  body('amount').optional().isFloat({ gt: 0 }),
  body('type').optional().isIn(['income','expense']),
  body('category').optional().isIn(VALID_CATEGORIES),
  body('date').optional().isISO8601(),
  body('notes').optional().isString().isLength({ max: 500 }),
  validate
], (req, res) => {
  const record = db.prepare('SELECT * FROM records WHERE id=? AND is_deleted=0').get(+req.params.id);
  if (!record) return res.status(404).json({ error: 'Record not found' });

  // Analysts can only edit their own records
  if (req.user.role === 'analyst' && record.created_by !== req.user.id) {
    return res.status(403).json({ error: 'Analysts can only edit their own records' });
  }

  const { amount, type, category, date, notes } = req.body;
  const updates = [];
  const params  = [];

  if (amount !== undefined) { updates.push('amount=?');   params.push(amount); }
  if (type)                 { updates.push('type=?');     params.push(type); }
  if (category)             { updates.push('category=?'); params.push(category); }
  if (date)                 { updates.push('date=?');     params.push(date); }
  if (notes !== undefined)  { updates.push('notes=?');    params.push(notes); }

  if (!updates.length) return res.status(400).json({ error: 'No valid fields to update' });

  updates.push("updated_at=datetime('now')");
  db.prepare(`UPDATE records SET ${updates.join(',')} WHERE id=?`).run(...params, record.id);

  const updated = db.prepare('SELECT * FROM records WHERE id=?').get(record.id);
  res.json({ message: 'Record updated', data: updated });
});

// ─── DELETE /records/:id  (admin only — soft delete) ─────────────────────────
router.delete('/:id', requireRole('admin'), [param('id').isInt(), validate], (req, res) => {
  const record = db.prepare('SELECT id FROM records WHERE id=? AND is_deleted=0').get(+req.params.id);
  if (!record) return res.status(404).json({ error: 'Record not found' });

  db.prepare("UPDATE records SET is_deleted=1, updated_at=datetime('now') WHERE id=?").run(record.id);
  res.json({ message: 'Record deleted (soft delete)' });
});

module.exports = router;
