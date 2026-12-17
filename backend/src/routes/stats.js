const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { requireAdmin, requireSuperadmin } = require('../middleware/role');
const { toInt, parseDate } = require('../lib/validate');

const router = express.Router();

// GET /api/stats?from=YYYY-MM-DD&to=YYYY-MM-DD&area_id=
// from is inclusive, to exclusive. An area admin always gets their own area.
// A superadmin gets all areas (or one with area_id) plus by_area.
router.get('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const from = parseDate(req.query.from);
    const to = parseDate(req.query.to);
    if (from.error) return res.status(400).json({ error: 'from must be a date in YYYY-MM-DD format' });
    if (to.error) return res.status(400).json({ error: 'to must be a date in YYYY-MM-DD format' });

    let areaId = null;
    if (req.user.role === 'admin') {
      areaId = req.user.area_id ?? -1; // an admin with no area sees nothing
    } else if (req.query.area_id !== undefined) {
      areaId = toInt(req.query.area_id);
      if (!areaId) return res.status(400).json({ error: 'Invalid area_id filter' });
    }

    const ranged = Boolean(from.value || to.value);
    // $1 = from, $2 = to, $3 = area; NULL means "no limit".
    const params = [from.value, to.value, areaId];
    const scope = '($3::int IS NULL OR r.area_id = $3::int)';
    const range = `($1::date IS NULL OR r.created_at >= $1::date) AND ($2::date IS NULL OR r.created_at < $2::date) AND ${scope}`;
    // Without from/to, per_day covers the last 30 days ($1 and $2 are NULL then).
    const dayRange = ranged ? range : `r.created_at >= now() - interval '30 days' AND $1::date IS NULL AND $2::date IS NULL AND ${scope}`;

    const queries = [
      pool.query(`SELECT r.status, COUNT(*)::int AS count FROM reports r WHERE ${range} GROUP BY r.status ORDER BY r.status`, params),
      pool.query(
        `SELECT c.name AS category, COUNT(r.id)::int AS count
         FROM categories c LEFT JOIN reports r ON r.category_id = c.id AND ${range}
         GROUP BY c.id, c.name ORDER BY c.id`,
        params
      ),
      pool.query(
        `SELECT to_char(date_trunc('day', r.created_at), 'YYYY-MM-DD') AS day, COUNT(*)::int AS count
         FROM reports r WHERE ${dayRange} GROUP BY 1 ORDER BY 1`,
        params
      ),
      pool.query(
        `SELECT to_char(date_trunc('month', r.created_at), 'YYYY-MM') AS month, COUNT(*)::int AS count
         FROM reports r WHERE ${range} GROUP BY 1 ORDER BY 1`,
        params
      ),
    ];
    if (req.user.role === 'superadmin') {
      queries.push(pool.query(
        `SELECT a.id AS area_id, a.name AS area, COUNT(r.id)::int AS count
         FROM areas a LEFT JOIN reports r ON r.area_id = a.id AND ${range}
         GROUP BY a.id, a.name ORDER BY a.name`,
        params
      ));
    }
    const [byStatus, byCategory, perDay, byMonth, byArea] = await Promise.all(queries);
    const body = {
      area_id: areaId === -1 ? null : areaId,
      by_status: byStatus.rows,
      by_category: byCategory.rows,
      per_day: perDay.rows,
      by_month: byMonth.rows,
    };
    if (byArea) body.by_area = byArea.rows;
    res.json(body);
  } catch (err) {
    next(err);
  }
});

// GET /api/stats/admins  (administrator): workload and activity per area admin
router.get('/admins', requireAuth, requireSuperadmin, async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.area_id, a.name AS area_name, u.is_active,
              (SELECT COUNT(*)::int FROM report_updates ru WHERE ru.admin_id = u.id) AS status_changes,
              (SELECT COUNT(DISTINCT ru.report_id)::int FROM report_updates ru
                 WHERE ru.admin_id = u.id AND ru.new_status = 'resolved') AS reports_resolved,
              (SELECT COUNT(*)::int FROM reports r
                 WHERE r.area_id = u.area_id AND r.status IN ('submitted', 'verified', 'in_progress')) AS open_reports_in_area,
              (SELECT MAX(al.created_at) FROM audit_log al WHERE al.actor_id = u.id) AS last_activity
       FROM users u LEFT JOIN areas a ON a.id = u.area_id
       WHERE u.role = 'admin'
       ORDER BY a.name NULLS LAST, u.name`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
