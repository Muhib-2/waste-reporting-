const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { isAdminRole } = require('../middleware/role');
const { logAction } = require('../lib/audit');
const { EMAIL_RE } = require('../lib/validate');

const router = express.Router();

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';

    if (!cleanName || cleanName.length > 100) return res.status(400).json({ error: 'Name is required (max 100 characters)' });
    if (!EMAIL_RE.test(cleanEmail) || cleanEmail.length > 150) return res.status(400).json({ error: 'A valid email is required' });
    if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const existing = await pool.query('SELECT 1 FROM users WHERE email = $1', [cleanEmail]);
    if (existing.rowCount > 0) return res.status(400).json({ error: 'Email is already registered' });

    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      "INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'resident') RETURNING id, name, email, role",
      [cleanName, cleanEmail, hash]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Email is already registered' });
    next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!cleanEmail || typeof password !== 'string') return res.status(401).json({ error: 'Wrong email or password' });

    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.area_id, a.name AS area_name, u.is_active, u.password_hash
       FROM users u LEFT JOIN areas a ON a.id = u.area_id WHERE u.email = $1`,
      [cleanEmail]
    );
    const user = rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ error: 'Wrong email or password' });
    }
    if (!user.is_active) return res.status(403).json({ error: 'Account disabled' });

    const token = jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1d' });
    if (isAdminRole(user.role)) await logAction(user.id, 'login', 'user', user.id, { role: user.role });
    res.json({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, area_id: user.area_id, area_name: user.area_name },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.area_id, a.name AS area_name, u.is_active, u.created_at
       FROM users u LEFT JOIN areas a ON a.id = u.area_id WHERE u.id = $1`,
      [req.user.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'User not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
