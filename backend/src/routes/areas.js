const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');
const { requireSuperadmin } = require('../middleware/role');
const { logAction } = require('../lib/audit');
const { toInt, toNum } = require('../lib/validate');
const { detectArea } = require('../lib/districts');

const router = express.Router();

function readArea(body, { partial }) {
  const out = {};
  if (!partial || body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 80) return { error: 'Name is required (max 80 characters)' };
    out.name = name;
  }
  if (body.state !== undefined) {
    const state = typeof body.state === 'string' ? body.state.trim() : '';
    if (!state || state.length > 60) return { error: 'State must be 1 to 60 characters' };
    out.state = state;
  }
  return { value: out };
}

router.get('/', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT id, name, state, main_town FROM areas ORDER BY name');
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /api/areas/detect?lat=&lng=&hint=&state=  -> the district for a map pin (public)
// hint and state come from the browser's OpenStreetMap address lookup and are optional.
router.get('/detect', async (req, res, next) => {
  try {
    const lat = toNum(req.query.lat);
    const lng = toNum(req.query.lng);
    if (lat === null || lat < -90 || lat > 90) return res.status(400).json({ error: 'Latitude must be between -90 and 90' });
    if (lng === null || lng < -180 || lng > 180) return res.status(400).json({ error: 'Longitude must be between -180 and 180' });
    const hint = typeof req.query.hint === 'string' ? req.query.hint.slice(0, 100) : '';
    const state = typeof req.query.state === 'string' ? req.query.state.slice(0, 60) : '';
    const area = await detectArea(lat, lng, hint, state);
    if (!area) return res.status(404).json({ error: 'This location is outside Kedah' });
    res.json(area);
  } catch (err) {
    next(err);
  }
});

router.post('/', requireAuth, requireSuperadmin, async (req, res, next) => {
  try {
    const area = readArea(req.body || {}, { partial: false });
    if (area.error) return res.status(400).json({ error: area.error });
    const { rows } = await pool.query(
      "INSERT INTO areas (name, state) VALUES ($1, COALESCE($2, 'Kedah')) RETURNING id, name, state",
      [area.value.name, area.value.state ?? null]
    );
    await logAction(req.user.id, 'area_created', 'area', rows[0].id, rows[0]);
    res.status(201).json(rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'An area with that name already exists' });
    next(err);
  }
});

router.patch('/:id', requireAuth, requireSuperadmin, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Area not found' });
    const area = readArea(req.body || {}, { partial: true });
    if (area.error) return res.status(400).json({ error: area.error });
    if (!Object.keys(area.value).length) return res.status(400).json({ error: 'Send name and/or state' });

    const { rows } = await pool.query(
      'UPDATE areas SET name = COALESCE($1, name), state = COALESCE($2, state) WHERE id = $3 RETURNING id, name, state',
      [area.value.name ?? null, area.value.state ?? null, id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Area not found' });
    await logAction(req.user.id, 'area_updated', 'area', id, area.value);
    res.json(rows[0]);
  } catch (err) {
    if (err.code === '23505') return res.status(400).json({ error: 'An area with that name already exists' });
    next(err);
  }
});

router.delete('/:id', requireAuth, requireSuperadmin, async (req, res, next) => {
  try {
    const id = toInt(req.params.id);
    if (!id) return res.status(404).json({ error: 'Area not found' });
    const usage = await pool.query(
      `SELECT (SELECT COUNT(*)::int FROM reports WHERE area_id = $1) AS reports,
              (SELECT COUNT(*)::int FROM users WHERE area_id = $1) AS users`,
      [id]
    );
    const { reports, users } = usage.rows[0];
    if (reports || users) {
      return res.status(400).json({ error: `Area is in use by ${reports} report(s) and ${users} user(s)` });
    }
    const { rows } = await pool.query('DELETE FROM areas WHERE id = $1 RETURNING id, name', [id]);
    if (!rows[0]) return res.status(404).json({ error: 'Area not found' });
    await logAction(req.user.id, 'area_deleted', 'area', id, { name: rows[0].name });
    res.json({ deleted: id });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
