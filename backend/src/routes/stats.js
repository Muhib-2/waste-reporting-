const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/role');

const router = express.Router();

router.get('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const [byStatus, byCategory, perDay] = await Promise.all([
      pool.query('SELECT status, COUNT(*)::int AS count FROM reports GROUP BY status ORDER BY status'),
      pool.query(
        `SELECT c.name AS category, COUNT(r.id)::int AS count
         FROM categories c LEFT JOIN reports r ON r.category_id = c.id
         GROUP BY c.id, c.name ORDER BY c.id`
      ),
      pool.query(
        `SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
         FROM reports WHERE created_at >= now() - interval '30 days'
         GROUP BY 1 ORDER BY 1`
      ),
    ]);
    res.json({ by_status: byStatus.rows, by_category: byCategory.rows, per_day: perDay.rows });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
