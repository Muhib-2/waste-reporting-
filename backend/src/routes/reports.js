const express = require('express');
const crypto = require('crypto');
const pool = require('../db');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { requireAdmin } = require('../middleware/role');
const uploadPhoto = require('../middleware/upload');
const { supabase, BUCKET, pathFromPublicUrl } = require('../lib/supabase');

const router = express.Router();
const STATUSES = ['submitted', 'verified', 'in_progress', 'resolved', 'rejected'];

const REPORT_SELECT = `
  SELECT r.id, r.user_id, r.category_id, c.name AS category_name, u.name AS reporter_name,
         r.title, r.description, r.latitude, r.longitude, r.address_text, r.photo_url,
         r.status, r.created_at, r.updated_at
  FROM reports r
  JOIN categories c ON c.id = r.category_id
  JOIN users u ON u.id = r.user_id`;

function toInt(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function toNum(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function optionalText(v, max) {
  if (v === undefined || v === null) return { value: null };
  if (typeof v !== 'string') return { error: true };
  const t = v.trim();
  if (t.length > max) return { error: true };
  return { value: t || null };
}

// POST /api/reports
router.post('/', requireAuth, uploadPhoto, async (req, res, next) => {
  try {
    const b = req.body || {};
    const categoryId = toInt(b.category_id);
    const title = typeof b.title === 'string' ? b.title.trim() : '';
    const lat = toNum(b.latitude);
    const lng = toNum(b.longitude);
    const description = optionalText(b.description, 2000);
    const address = optionalText(b.address_text, 200);

    if (!categoryId) return res.status(400).json({ error: 'category_id is required' });
    if (title.length < 3 || title.length > 120) return res.status(400).json({ error: 'Title must be 3 to 120 characters' });
    if (lat === null || lat < -90 || lat > 90) return res.status(400).json({ error: 'Latitude must be between -90 and 90' });
    if (lng === null || lng < -180 || lng > 180) return res.status(400).json({ error: 'Longitude must be between -180 and 180' });
    if (description.error) return res.status(400).json({ error: 'Description must be at most 2000 characters' });
    if (address.error) return res.status(400).json({ error: 'Address must be at most 200 characters' });

    const cat = await pool.query('SELECT 1 FROM categories WHERE id = $1', [categoryId]);
    if (cat.rowCount === 0) return res.status(400).json({ error: 'Category does not exist' });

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
      `INSERT INTO reports (user_id, category_id, title, description, latitude, longitude, address_text, photo_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [req.user.id, categoryId, title, description.value, lat, lng, address.value, photoUrl]
    );
    const created = await pool.query(`${REPORT_SELECT} WHERE r.id = $1`, [rows[0].id]);
    res.status(201).json(created.rows[0]);
  } catch (err) {
    next(err);
  }
});

// GET /api/reports
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const where = [];
    const params = [];

    if (req.query.status !== undefined) {
      if (!STATUSES.includes(req.query.status)) return res.status(400).json({ error: 'Invalid status filter' });
      params.push(req.query.status);
      where.push(`r.status = $${params.length}`);
    }
    if (req.query.category !== undefined) {
      const categoryId = toInt(req.query.category);
      if (!categoryId) return res.status(400).json({ error: 'Invalid category filter' });
      params.push(categoryId);
      where.push(`r.category_id = $${params.length}`);
    }
    if (req.query.mine === 'true') {
      if (!req.user) return res.status(401).json({ error: 'Log in to see your reports' });
      params.push(req.user.id);
      where.push(`r.user_id = $${params.length}`);
    }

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
    const current = await client.query('SELECT status FROM reports WHERE id = $1 FOR UPDATE', [id]);
    if (current.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Report not found' });
    }
    const oldStatus = current.rows[0].status;
    await client.query('UPDATE reports SET status = $1, updated_at = now() WHERE id = $2', [status, id]);
    await client.query(
      'INSERT INTO report_updates (report_id, admin_id, old_status, new_status, note) VALUES ($1, $2, $3, $4, $5)',
      [id, req.user.id, oldStatus, status, note.value]
    );
    await client.query('COMMIT');
    res.json({ id, old_status: oldStatus, status });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    client.release();
  }
});

// DELETE /api/reports/:id
router.delete('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Report not found' });

    const { rows, rowCount } = await pool.query('DELETE FROM reports WHERE id = $1 RETURNING photo_url', [id]);
    if (rowCount === 0) return res.status(404).json({ error: 'Report not found' });

    let photoDeleted = false;
    const objectPath = pathFromPublicUrl(rows[0].photo_url);
    if (objectPath) {
      const { error } = await supabase.storage.from(BUCKET).remove([objectPath]);
      if (error) console.error(`Photo delete failed for report ${id}: ${error.message}`);
      else photoDeleted = true;
    }
    res.json({ deleted: id, photo_deleted: photoDeleted });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
