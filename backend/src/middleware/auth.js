const jwt = require('jsonwebtoken');
const pool = require('../db');

function readToken(req) {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

// Loads the current user from the database so role, area and is_active are always fresh.
async function loadUser(userId) {
  const { rows } = await pool.query('SELECT id, name, role, area_id, is_active FROM users WHERE id = $1', [userId]);
  return rows[0] || null;
}

async function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) return res.status(401).json({ error: 'Not logged in' });
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
  try {
    const user = await loadUser(payload.id);
    if (!user) return res.status(401).json({ error: 'Invalid or expired token' });
    if (!user.is_active) return res.status(403).json({ error: 'Account disabled' });
    req.user = { id: user.id, name: user.name, role: user.role, area_id: user.area_id };
    next();
  } catch (err) {
    next(err);
  }
}

// Sets req.user when a valid token for an active user is sent; never rejects.
async function optionalAuth(req, res, next) {
  const token = readToken(req);
  if (!token) return next();
  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const user = await loadUser(payload.id);
    if (user && user.is_active) req.user = { id: user.id, name: user.name, role: user.role, area_id: user.area_id };
  } catch {
    // invalid token or lookup failure: continue as anonymous
  }
  next();
}

module.exports = { requireAuth, optionalAuth };
