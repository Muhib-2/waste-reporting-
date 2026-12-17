const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { requireSuperadmin } = require('../middleware/role');
const { toInt, parseDate } = require('../lib/validate');

const router = express.Router();

// GET /api/audit?actor_id=&action=&from=&to=&limit=&offset=
router.get('/', requireAuth, requireSuperadmin, async (req, res, next) => {
  try {
    const q = req.query;
    const where = [];
    const params = [];
    const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };

    if (q.actor_id !== undefined) {
      const id = toInt(q.actor_id);
      if (!id) return res.status(400).json({ error: 'Invalid actor_id' });
      add('al.actor_id = ?', id);
    }
    if (q.action !== undefined) {
      if (typeof q.action !== 'string' || !/^[a-z_]{1,60}$/.test(q.action)) return res.status(400).json({ error: 'Invalid action' });
      add('al.action = ?', q.action);
    }
    const from = parseDate(q.from);
    const to = parseDate(q.to);
    if (from.error) return res.status(400).json({ error: 'from must be a date in YYYY-MM-DD format' });
    if (to.error) return res.status(400).json({ error: 'to must be a date in YYYY-MM-DD format' });
    if (from.value) add('al.created_at >= ?::date', from.value);
    if (to.value) add('al.created_at < ?::date', to.value);

    const limit = q.limit === undefined ? 50 : Number(q.limit);
    const offset = q.offset === undefined ? 0 : Number(q.offset);
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) return res.status(400).json({ error: 'limit must be 1 to 200' });
    if (!Number.isInteger(offset) || offset < 0) return res.status(400).json({ error: 'offset must be 0 or more' });

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = await pool.query(`SELECT COUNT(*)::int AS n FROM audit_log al ${whereSql}`, params);
    const { rows } = await pool.query(
      `SELECT al.id, al.actor_id, u.name AS actor_name, u.role AS actor_role, al.action,
              al.target_type, al.target_id, al.details, al.created_at
       FROM audit_log al LEFT JOIN users u ON u.id = al.actor_id
       ${whereSql}
       ORDER BY al.created_at DESC, al.id DESC
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset]
    );
    res.json({ total: total.rows[0].n, limit, offset, rows });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
