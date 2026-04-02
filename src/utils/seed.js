/**
 * Seed script — creates demo users and sample financial records
 * Run with: npm run seed
 */

const bcrypt = require('bcryptjs');
const db     = require('../models/db');

console.log('🌱 Seeding database...\n');

// ─── Users ────────────────────────────────────────────────────────────────────
const users = [
  { name: 'Alice Admin',   email: 'admin@demo.com',   password: 'admin123',   role: 'admin' },
  { name: 'Ana Analyst',   email: 'analyst@demo.com', password: 'analyst123', role: 'analyst' },
  { name: 'Victor Viewer', email: 'viewer@demo.com',  password: 'viewer123',  role: 'viewer' },
];

const insertUser = db.prepare(
  'INSERT OR IGNORE INTO users (name,email,password,role) VALUES (?,?,?,?)'
);

for (const u of users) {
  insertUser.run(u.name, u.email, bcrypt.hashSync(u.password, 10), u.role);
  console.log(`  ✔ User: ${u.email}  (${u.role})`);
}

// ─── Records ──────────────────────────────────────────────────────────────────
const adminId = db.prepare('SELECT id FROM users WHERE email=?').get('admin@demo.com').id;

const categories = {
  income:  ['salary','freelance','investment','rental'],
  expense: ['food','transport','utilities','entertainment','health','education','shopping','travel']
};

const notes = [
  'Monthly recurring', 'One-time payment', 'Q4 bonus', 'Online purchase',
  'Subscription renewal', 'Emergency expense', 'Annual fee', null
];

const insertRecord = db.prepare(
  'INSERT INTO records (amount,type,category,date,notes,created_by) VALUES (?,?,?,?,?,?)'
);

const insertMany = db.transaction((records) => {
  for (const r of records) insertRecord.run(...r);
});

const records = [];
const now = new Date();

// Generate 6 months of varied data
for (let m = 0; m < 6; m++) {
  const monthDate = new Date(now.getFullYear(), now.getMonth() - m, 1);

  // Monthly salary
  records.push([
    4500 + Math.round(Math.random() * 500), 'income', 'salary',
    fmtDate(new Date(monthDate.getFullYear(), monthDate.getMonth(), 1)),
    'Monthly salary', adminId
  ]);

  // 2-3 extra incomes
  for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
    const cats = categories.income.filter(c => c !== 'salary');
    records.push([
      round2(200 + Math.random() * 1800), 'income',
      cats[Math.floor(Math.random() * cats.length)],
      fmtDate(randomDay(monthDate.getFullYear(), monthDate.getMonth())),
      notes[Math.floor(Math.random() * notes.length)],
      adminId
    ]);
  }

  // 8-12 expenses per month
  for (let i = 0; i < 8 + Math.floor(Math.random() * 5); i++) {
    const expCats = categories.expense;
    records.push([
      round2(20 + Math.random() * 600), 'expense',
      expCats[Math.floor(Math.random() * expCats.length)],
      fmtDate(randomDay(monthDate.getFullYear(), monthDate.getMonth())),
      notes[Math.floor(Math.random() * notes.length)],
      adminId
    ]);
  }
}

insertMany(records);
console.log(`\n  ✔ ${records.length} financial records inserted`);

// ─── Helpers ──────────────────────────────────────────────────────────────────
function fmtDate(d) {
  return d.toISOString().split('T')[0];
}
function randomDay(year, month) {
  const day = Math.floor(Math.random() * 28) + 1;
  return new Date(year, month, day);
}
function round2(n) { return Math.round(n * 100) / 100; }

console.log('\n✅ Seed complete!\n');
console.log('Demo accounts:');
console.log('  admin@demo.com   / admin123   (admin)');
console.log('  analyst@demo.com / analyst123 (analyst)');
console.log('  viewer@demo.com  / viewer123  (viewer)');
