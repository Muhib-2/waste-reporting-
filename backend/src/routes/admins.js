const express = require('express');
const bcrypt = require('bcrypt');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { requireSuperadmin } = require('../middleware/role');
const { logAction } = require('../lib/audit');
const { EMAIL_RE, toInt } = require('../lib/validate');

const router = express.Router();
router.use(requireAuth, requireSuperadmin);

const ADMIN_SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.area_id, a.name AS area_name, u.is_active, u.created_at,
         (SELECT COUNT(DISTINCT ru.report_id)::int FROM report_updates ru WHERE ru.admin_id = u.id) AS reports_handled
  FROM users u LEFT JOIN areas a ON a.id = u.area_id`;

async function areaExists(id) {
  const r = await pool.query('SELECT 1 FROM areas WHERE id = $1', [id]);
  return r.rowCount > 0;
}

// GET /api/admins  (area admins and administrators)
router.get('/', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`${ADMIN_SELECT} WHERE u.role IN ('admin', 'superadmin') ORDER BY u.role DESC, u.name`);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/admins  -> creates an area admin
router.post('/', async (req, res, next) => {
  try {
    const { name, email, password, area_id } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    const areaId = toInt(area_id);

    if (!cleanName || cleanName.length > 100) return res.status(400).json({ error: 'Name is required (max 100 characters)' });
    if (!EMAIL_RE.test(cleanEmail) || cleanEmail.length > 150) return res.status(400).json({ error: 'A valid email is required' });
    if (typeof password !== 'string' || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    if (!areaId || !(await areaExists(areaId))) return res.status(400).json({ error: 'A valid area_id is required' });

    const existing = await pool.query('SELECT 1 FROM users WHERE email = $1', [cleanEmail]);
    if (existing.rowCount > 0) return res.status(400).json({ error: 'Email is already registered' });

    const hash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      "INSERT INTO users (name, email, password_hash, role, area_id) VALUES ($1, $2, $3, 'admin', $4) RETURNING id",
      [cleanName, cleanEmail, hash, areaId]
    );
    await logAction(req.user.id, 'admin_created', 'user', rows[0].id, { email: cleanEmail, area_id: areaId });
    const created = await pool.query(`${ADMIN_SELECT} WHERE u.id = $1`, [rows[0].id]);
    res.status(201).json(created.rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'Email is already registered' });
    next(err);
  }
});

// PATCH /api/admins/:id  {area_id, is_active, name}  (area admins only)
router.patch('/:id', async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Admin not found' });
    const target = await pool.query('SELECT id, role, area_id, is_active, name FROM users WHERE id = $1', [id]);
    if (!target.rows[0] || target.rows[0].role !== 'admin') return res.status(404).json({ error: 'Admin not found' });

    const b = req.body || {};
    const changes = {};
    if (b.name !== undefined) {
      const n = typeof b.name === 'string' ? b.name.trim() : '';
      if (!n || n.length > 100) return res.status(400).json({ error: 'Name must be 1 to 100 characters' });
      changes.name = n;
    }
    if (b.area_id !== undefined) {
      const areaId = toInt(b.area_id);
      if (!areaId || !(await areaExists(areaId))) return res.status(400).json({ error: 'A valid area_id is required' });
      changes.area_id = areaId;
    }
    if (b.is_active !== undefined) {
      if (typeof b.is_active !== 'boolean') return res.status(400).json({ error: 'is_active must be true or false' });
      changes.is_active = b.is_active;
    }
    if (!Object.keys(changes).length) return res.status(400).json({ error: 'Send at least one of name, area_id, is_active' });

    await pool.query(
      `UPDATE users SET name = COALESCE($1, name), area_id = COALESCE($2, area_id), is_active = COALESCE($3, is_active)
       WHERE id = $4`,
      [changes.name ?? null, changes.area_id ?? null, changes.is_active ?? null, id]
    );
    const action = changes.is_active === false && target.rows[0].is_active ? 'admin_deactivated' : 'admin_updated';
    await logAction(req.user.id, action, 'user', id, changes);
    const updated = await pool.query(`${ADMIN_SELECT} WHERE u.id = $1`, [id]);
    res.json(updated.rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
