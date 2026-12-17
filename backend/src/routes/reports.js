const express = require('express');
const crypto = require('crypto');
const pool = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { requireAdmin, requireSuperadmin, isAdminRole } = require('../middleware/role');
const uploadPhoto = require('../middleware/upload');
const { supabase, BUCKET, pathFromPublicUrl } = require('../lib/supabase');
const { logAction } = require('../lib/audit');
const { detectArea } = require('../lib/districts');
const { toInt, toNum, optionalText, parseDate } = require('../lib/validate');

const router = express.Router();
const STATUSES = ['submitted', 'verified', 'in_progress', 'resolved', 'rejected'];

const REPORT_SELECT = `
  SELECT r.id, r.user_id, r.category_id, c.name AS category_name, u.name AS reporter_name,
         r.area_id, ar.name AS area_name, r.assigned_to, au.name AS assigned_name,
         r.title, r.description, r.latitude, r.longitude, r.address_text, r.photo_url,
         r.status, r.created_at, r.updated_at
  FROM reports r
  JOIN categories c ON c.id = r.category_id
  JOIN users u ON u.id = r.user_id
  LEFT JOIN areas ar ON ar.id = r.area_id
  LEFT JOIN users au ON au.id = r.assigned_to`;

// An area admin may act only on reports in their own area; the administrator on any.
function canManage(user, report) {
  if (user.role === 'superadmin') return true;
  return user.role === 'admin' && user.area_id != null && report.area_id === user.area_id;
}

// POST /api/reports
router.post('/', requireAuth, uploadPhoto, async (req, res, next) => {
  try {
    const b = req.body || {};
    const categoryId = toInt(b.category_id);
    let areaId = b.area_id === undefined || b.area_id === '' ? null : toInt(b.area_id);
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    const lat = toNum(b.latitude);
    const lng = toNum(b.longitude);
    const description = optionalText(b.description, 2000);
    const address = optionalText(b.address_text, 200);

    if (!categoryId) return res.status(400).json({ error: 'category_id is required' });
    if (b.area_id !== undefined && b.area_id !== '' && !areaId) return res.status(400).json({ error: 'area_id must be an area id' });
    if (title.length < 3 || title.length > 120) return res.status(400).json({ error: 'Title must be 3 to 120 characters' });
    if (lat === null || lat < -90 || lat > 90) return res.status(400).json({ error: 'Latitude must be between -90 and 90' });
    if (lng === null || lng < -180 || lng > 180) return res.status(400).json({ error: 'Longitude must be between -180 and 180' });
    // No district chosen: work it out from the map pin, so the report reaches the right admin.
    if (!areaId) {
      const detected = await detectArea(lat, lng);
      if (!detected) return res.status(400).json({ error: 'This location is outside Kedah, so no district can handle it' });
      areaId = detected.id;
    }
    if (description.error) return res.status(400).json({ error: 'Description must be at most 2000 characters' });
    if (address.error) return res.status(400).json({ error: 'Address must be at most 200 characters' });

    const check = await pool.query(
      'SELECT EXISTS (SELECT 1 FROM categories WHERE id = $1) AS cat, EXISTS (SELECT 1 FROM areas WHERE id = $2) AS area',
      [categoryId, areaId]
    );
    if (!check.rows[0].cat) return res.status(400).json({ error: 'Category does not exist' });
    if (!check.rows[0].area) return res.status(400).json({ error: 'Area does not exist' });

    let photoUrl = null;
    if (req.file) {
      const ext = req.file.mimetype === 'image/png' ? 'png' : 'jpg';
      const objectPath = `${req.user.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(objectPath, req.file.buffer, {
        contentType: req.file.mimetype,
        upsert: false,
      });
      if (error) throw new Error(`Photo upload failed: ${error.message}`);
      photoUrl = supabase.storage.from(BUCKET).getPublicUrl(objectPath).data.publicUrl;
    }

    const { rows } = await pool.query(
      `INSERT INTO reports (user_id, category_id, area_id, title, description, latitude, longitude, address_text, photo_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [req.user.id, categoryId, areaId, title, description.value, lat, lng, address.value, photoUrl]
    );
    const created = await pool.query(`${REPORT_SELECT} WHERE r.id = $1`, [rows[0].id]);
    res.status(201).json(created.rows[0]);
  } catch (err) {
    next(err);
  }
});

// GET /api/reports?status=&category=&mine=true&managed=true&area_id=&from=&to=
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const q = req.query;
    const where = [];
    const params = [];
    const add = (sql, value) => { params.push(value); where.push(sql.replace('?', `$${params.length}`)); };

    if (q.status !== undefined) {
      if (!STATUSES.includes(q.status)) return res.status(400).json({ error: 'Invalid status filter' });
      add('r.status = ?', q.status);
    }
    if (q.category !== undefined) {
      const categoryId = toInt(q.category);
      if (!categoryId) return res.status(400).json({ error: 'Invalid category filter' });
      add('r.category_id = ?', categoryId);
    }
    const from = parseDate(q.from);
    const to = parseDate(q.to);
    if (from.error) return res.status(400).json({ error: 'from must be a date in YYYY-MM-DD format' });
    if (to.error) return res.status(400).json({ error: 'to must be a date in YYYY-MM-DD format' });
    if (from.value) add('r.created_at >= ?::date', from.value);
    if (to.value) add('r.created_at < ?::date', to.value);
    if (q.mine === 'true') {
      if (!req.user) return res.status(401).json({ error: 'Log in to see your reports' });
      add('r.user_id = ?', req.user.id);
    }

    let areaFilter = null;
    if (q.area_id !== undefined) {
      areaFilter = toInt(q.area_id);
      if (!areaFilter) return res.status(400).json({ error: 'Invalid area_id filter' });
    }
    if (q.managed === 'true') {
      if (!req.user) return res.status(401).json({ error: 'Not logged in' });
      if (!isAdminRole(req.user.role)) return res.status(403).json({ error: 'Admins only' });
      // An area admin always sees only their own area, whatever area_id says.
      if (req.user.role === 'admin') areaFilter = req.user.area_id ?? -1;
    }
    if (areaFilter !== null) add('r.area_id = ?', areaFilter);

    const sql = `${REPORT_SELECT}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY r.created_at DESC, r.id DESC`;
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/:id
router.get('/:id', async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Report not found' });

    const report = await pool.query(`${REPORT_SELECT} WHERE r.id = $1`, [id]);
    if (report.rowCount === 0) return res.status(404).json({ error: 'Report not found' });

    const history = await pool.query(
      `SELECT ru.id, ru.old_status, ru.new_status, ru.note, ru.created_at, u.name AS admin_name
       FROM report_updates ru JOIN users u ON u.id = ru.admin_id
       WHERE ru.report_id = $1 ORDER BY ru.created_at ASC, ru.id ASC`,
      [id]
    );
    res.json({ ...report.rows[0], history: history.rows });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/reports/:id/status
router.patch('/:id/status', requireAuth, requireAdmin, async (req, res, next) => {
  const id = toInt(req.params.id);
  if (!id) return res.status(404).json({ error: 'Report not found' });
  const { status } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: `Status must be one of: ${STATUSES.join(', ')}` });
  const note = optionalText(req.body.note, 1000);
  if (note.error) return res.status(400).json({ error: 'Note must be text, at most 1000 characters' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT status, area_id FROM reports WHERE id = $1 FOR UPDATE', [id]);
    if (current.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Report not found' });
    }
    if (!canManage(req.user, current.rows[0])) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: 'This report is not in your area' });
    }
    const oldStatus = current.rows[0].status;
    await client.query('UPDATE reports SET status = $1, updated_at = now() WHERE id = $2', [status, id]);
    await client.query(
      'INSERT INTO report_updates (report_id, admin_id, old_status, new_status, note) VALUES ($1, $2, $3, $4, $5)',
      [id, req.user.id, oldStatus, status, note.value]
    );
    await logAction(req.user.id, 'report_status_changed', 'report', id, { old_status: oldStatus, new_status: status }, client);
    await client.query('COMMIT');
    res.json({ id, old_status: oldStatus, status });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// PATCH /api/reports/:id/assign  {area_id, assigned_to}
router.patch('/:id/assign', requireAuth, requireSuperadmin, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Report not found' });
    const b = req.body || {};
    const areaId = toInt(b.area_id);
    if (!areaId) return res.status(400).json({ error: 'area_id is required' });
    let assignedTo = null;
    if (b.assigned_to !== undefined && b.assigned_to !== null) {
      assignedTo = toInt(b.assigned_to);
      if (!assignedTo) return res.status(400).json({ error: 'assigned_to must be a user id or null' });
    }

    const area = await pool.query('SELECT 1 FROM areas WHERE id = $1', [areaId]);
    if (area.rowCount === 0) return res.status(400).json({ error: 'Area does not exist' });
    if (assignedTo) {
      const admin = await pool.query(
        "SELECT 1 FROM users WHERE id = $1 AND role = 'admin' AND is_active = true AND area_id = $2",
        [assignedTo, areaId]
      );
      if (admin.rowCount === 0) return res.status(400).json({ error: 'assigned_to must be an active admin of that area' });
    }

    const updated = await pool.query(
      'UPDATE reports SET area_id = $1, assigned_to = $2, updated_at = now() WHERE id = $3 RETURNING id',
      [areaId, assignedTo, id]
    );
    if (updated.rowCount === 0) return res.status(404).json({ error: 'Report not found' });
    await logAction(req.user.id, 'report_assigned', 'report', id, { area_id: areaId, assigned_to: assignedTo });
    const report = await pool.query(`${REPORT_SELECT} WHERE r.id = $1`, [id]);
    res.json(report.rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/reports/:id
router.delete('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Report not found' });

    const current = await pool.query('SELECT area_id, title FROM reports WHERE id = $1', [id]);
    if (current.rowCount === 0) return res.status(404).json({ error: 'Report not found' });
    if (!canManage(req.user, current.rows[0])) return res.status(403).json({ error: 'This report is not in your area' });

    const { rows } = await pool.query('DELETE FROM reports WHERE id = $1 RETURNING photo_url', [id]);
    if (rows.length === 0) return res.status(404).json({ error: 'Report not found' });

    let photoDeleted = false;
    const objectPath = pathFromPublicUrl(rows[0].photo_url);
    if (objectPath) {
      const { error } = await supabase.storage.from(BUCKET).remove([objectPath]);
      if (error) console.error(`Photo delete failed for report ${id}: ${error.message}`);
      else photoDeleted = true;
    }
    await logAction(req.user.id, 'report_deleted', 'report', id, { title: current.rows[0].title, area_id: current.rows[0].area_id });
    res.json({ deleted: id, photo_deleted: photoDeleted });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
