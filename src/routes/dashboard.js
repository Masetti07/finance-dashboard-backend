const express = require('express');
const { query } = require('express-validator');
const db       = require('../models/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { validate }                  = require('../middleware/validate');

const router = express.Router();
router.use(authenticate);
// All roles (viewer, analyst, admin) can see the dashboard
// This route doesn't need requireRole since authenticate is enough

// ─── GET /dashboard/summary ───────────────────────────────────────────────────
// Core KPIs: total income, expenses, net balance, record count
router.get('/summary', [
  query('from').optional().isISO8601(),
  query('to').optional().isISO8601(),
  validate
], (req, res) => {
  const { from, to } = req.query;
  const dateFilter   = buildDateFilter(from, to);

  const row = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN type='income'  THEN amount ELSE 0 END), 0) AS total_income,
      COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END), 0) AS total_expenses,
      COUNT(*) AS total_records,
      COUNT(CASE WHEN type='income'  THEN 1 END) AS income_count,
      COUNT(CASE WHEN type='expense' THEN 1 END) AS expense_count
    FROM records
    WHERE is_deleted = 0 ${dateFilter.sql}
  `).get(...dateFilter.params);

  res.json({
    data: {
      total_income:   round2(row.total_income),
      total_expenses: round2(row.total_expenses),
      net_balance:    round2(row.total_income - row.total_expenses),
      total_records:  row.total_records,
      income_count:   row.income_count,
      expense_count:  row.expense_count,
      period: { from: from || 'all time', to: to || 'all time' }
    }
  });
});

// ─── GET /dashboard/by-category ──────────────────────────────────────────────
router.get('/by-category', [
  query('type').optional().isIn(['income','expense']),
  query('from').optional().isISO8601(),
  query('to').optional().isISO8601(),
  validate
], (req, res) => {
  const { from, to, type } = req.query;
  const dateFilter = buildDateFilter(from, to);
  const typeFilter = type ? ' AND type = ?' : '';
  const typeParams = type ? [type] : [];

  const rows = db.prepare(`
    SELECT
      category,
      type,
      COUNT(*)      AS count,
      SUM(amount)   AS total,
      AVG(amount)   AS average,
      MIN(amount)   AS min,
      MAX(amount)   AS max
    FROM records
    WHERE is_deleted = 0 ${dateFilter.sql} ${typeFilter}
    GROUP BY category, type
    ORDER BY total DESC
  `).all(...dateFilter.params, ...typeParams);

  res.json({ data: rows.map(r => ({ ...r, total: round2(r.total), average: round2(r.average), min: round2(r.min), max: round2(r.max) })) });
});

// ─── GET /dashboard/trends  (monthly) ────────────────────────────────────────
router.get('/trends', [
  query('months').optional().isInt({ min: 1, max: 24 }),
  validate
], (req, res) => {
  const months = +(req.query.months || 12);

  const rows = db.prepare(`
    SELECT
      strftime('%Y-%m', date) AS month,
      COALESCE(SUM(CASE WHEN type='income'  THEN amount ELSE 0 END),0) AS income,
      COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0) AS expenses,
      COUNT(*) AS transactions
    FROM records
    WHERE is_deleted = 0
      AND date >= date('now', '-' || ? || ' months')
    GROUP BY month
    ORDER BY month ASC
  `).all(months);

  const data = rows.map(r => ({
    month: r.month,
    income:       round2(r.income),
    expenses:     round2(r.expenses),
    net:          round2(r.income - r.expenses),
    transactions: r.transactions
  }));

  res.json({ data, period_months: months });
});

// ─── GET /dashboard/recent ────────────────────────────────────────────────────
router.get('/recent', [
  query('limit').optional().isInt({ min: 1, max: 50 }),
  validate
], (req, res) => {
  const limit = +(req.query.limit || 10);

  const records = db.prepare(`
    SELECT r.id, r.amount, r.type, r.category, r.date, r.notes, u.name AS created_by
    FROM records r
    JOIN users u ON u.id = r.created_by
    WHERE r.is_deleted = 0
    ORDER BY r.created_at DESC
    LIMIT ?
  `).all(limit);

  res.json({ data: records });
});

// ─── GET /dashboard/weekly ────────────────────────────────────────────────────
router.get('/weekly', (req, res) => {
  const rows = db.prepare(`
    SELECT
      strftime('%Y-W%W', date) AS week,
      COALESCE(SUM(CASE WHEN type='income'  THEN amount ELSE 0 END),0) AS income,
      COALESCE(SUM(CASE WHEN type='expense' THEN amount ELSE 0 END),0) AS expenses,
      COUNT(*) AS transactions
    FROM records
    WHERE is_deleted = 0
      AND date >= date('now', '-12 weeks')
    GROUP BY week
    ORDER BY week ASC
  `).all();

  res.json({ data: rows.map(r => ({ ...r, income: round2(r.income), expenses: round2(r.expenses), net: round2(r.income - r.expenses) })) });
});

// ─── GET /dashboard/top-categories  (analyst+admin) ──────────────────────────
router.get('/top-categories', requireRole('analyst','admin'), (req, res) => {
  const income = db.prepare(`
    SELECT category, SUM(amount) AS total FROM records
    WHERE is_deleted=0 AND type='income' GROUP BY category ORDER BY total DESC LIMIT 5
  `).all();

  const expense = db.prepare(`
    SELECT category, SUM(amount) AS total FROM records
    WHERE is_deleted=0 AND type='expense' GROUP BY category ORDER BY total DESC LIMIT 5
  `).all();

  res.json({
    data: {
      top_income_categories:  income.map(r => ({ ...r, total: round2(r.total) })),
      top_expense_categories: expense.map(r => ({ ...r, total: round2(r.total) }))
    }
  });
});

// ─── Helpers ──────────────────────────────────────────────────────────────────
function buildDateFilter(from, to) {
  const parts  = [];
  const params = [];
  if (from) { parts.push('AND date >= ?'); params.push(from); }
  if (to)   { parts.push('AND date <= ?'); params.push(to); }
  return { sql: parts.join(' '), params };
}

function round2(n) { return Math.round(n * 100) / 100; }

module.exports = router;
