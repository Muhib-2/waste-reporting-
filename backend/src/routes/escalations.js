const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { requireAdmin, requireSuperadmin } = require('../middleware/role');
const { logAction } = require('../lib/audit');
const { toInt, optionalText } = require('../lib/validate');

const router = express.Router();
const STATUSES = ['open', 'reviewed', 'closed'];

const ESC_SELECT = `
  SELECT e.id, e.admin_id, a.name AS admin_name, a.area_id, ar.name AS area_name,
         e.report_id, r.title AS report_title, e.subject, e.message, e.status, e.response,
         e.handled_by, h.name AS handled_by_name, e.created_at, e.updated_at
  FROM escalations e
  JOIN users a ON a.id = e.admin_id
  LEFT JOIN areas ar ON ar.id = a.area_id
  LEFT JOIN reports r ON r.id = e.report_id
  LEFT JOIN users h ON h.id = e.handled_by`;

// POST /api/escalations  (area admin -> administrator)
router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    if (req.user.role !== 'admin') return res.status(403).json({ error: 'Only area admins send escalations' });
    const b = req.body || {};
    const subject = typeof b.subject === 'string' ? b.subject.trim() : '';
    const message = typeof b.message === 'string' ? b.message.trim() : '';
    if (subject.length < 3 || subject.length > 120) return res.status(400).json({ error: 'Subject must be 3 to 120 characters' });
    if (!message || message.length > 5000) return res.status(400).json({ error: 'Message is required (max 5000 characters)' });

    let reportId = null;
    if (b.report_id !== undefined && b.report_id !== null && b.report_id !== '') {
      reportId = toInt(b.report_id);
      if (!reportId) return res.status(400).json({ error: 'report_id must be a report id' });
      const r = await pool.query('SELECT area_id FROM reports WHERE id = $1', [reportId]);
      if (r.rowCount === 0) return res.status(400).json({ error: 'Report does not exist' });
      if (req.user.area_id == null || r.rows[0].area_id !== req.user.area_id) {
        return res.status(400).json({ error: 'The report must be in your area' });
      }
    }

    const { rows } = await pool.query(
      'INSERT INTO escalations (admin_id, report_id, subject, message) VALUES ($1, $2, $3, $4) RETURNING id',
      [req.user.id, reportId, subject, message]
    );
    await logAction(req.user.id, 'escalation_created', 'escalation', rows[0].id, { report_id: reportId, subject });
    const created = await pool.query(`${ESC_SELECT} WHERE e.id = $1`, [rows[0].id]);
    res.status(201).json(created.rows[0]);
  } catch (err) {
    next(err);
  }
});

// GET /api/escalations?status=&admin_id=
router.get('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const where = [];
    const params = [];
    const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };

    if (req.query.status !== undefined) {
      if (!STATUSES.includes(req.query.status)) return res.status(400).json({ error: 'Invalid status filter' });
      add('e.status = ?', req.query.status);
    }
    if (req.user.role === 'admin') {
      add('e.admin_id = ?', req.user.id); // an area admin sees only their own
    } else if (req.query.admin_id !== undefined) {
      const adminId = toInt(req.query.admin_id);
      if (!adminId) return res.status(400).json({ error: 'Invalid admin_id filter' });
      add('e.admin_id = ?', adminId);
    }

    const { rows } = await pool.query(
      `${ESC_SELECT}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY e.created_at DESC, e.id DESC`,
      params
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /api/escalations/:id
router.get('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Escalation not found' });
    const { rows } = await pool.query(`${ESC_SELECT} WHERE e.id = $1`, [id]);
    // An area admin gets 404 for someone else's escalation, so ids are not revealed.
    if (!rows[0] || (req.user.role === 'admin' && rows[0].admin_id !== req.user.id)) {
      return res.status(404).json({ error: 'Escalation not found' });
    }
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/escalations/:id  {status, response}  (administrator)
router.patch('/:id', requireAuth, requireSuperadmin, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Escalation not found' });
    const b = req.body || {};
    if (b.status !== undefined && !STATUSES.includes(b.status)) {
      return res.status(400).json({ error: `Status must be one of: ${STATUSES.join(', ')}` });
    }
    const response = optionalText(b.response, 5000);
    if (response.error) return res.status(400).json({ error: 'Response must be text, at most 5000 characters' });
    if (b.status === undefined && response.value === null) return res.status(400).json({ error: 'Send status and/or response' });

    const { rowCount } = await pool.query(
      `UPDATE escalations SET status = COALESCE($1, status), response = COALESCE($2, response),
              handled_by = $3, updated_at = now()
       WHERE id = $4`,
      [b.status ?? null, response.value, req.user.id, id]
    );
    if (!rowCount) return res.status(404).json({ error: 'Escalation not found' });
    await logAction(req.user.id, 'escalation_updated', 'escalation', id, { status: b.status ?? null, responded: response.value !== null });
    const { rows } = await pool.query(`${ESC_SELECT} WHERE e.id = $1`, [id]);
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
