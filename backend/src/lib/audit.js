const pool = require('../db');

// Records an action in audit_log. Pass `client` to write inside an open transaction.
// Without a client, a failure is logged and never breaks the request.
async function logAction(actorId, action, targetType = null, targetId = null, details = null, client = null) {
  const sql = 'INSERT INTO audit_log (actor_id, action, target_type, target_id, details) VALUES ($1, $2, $3, $4, $5)';
  const params = [actorId, action, targetType, targetId, details ? JSON.stringify(details) : null];
  if (client) return client.query(sql, params);
  try {
    await pool.query(sql, params);
  } catch (err) {
    console.error(`audit_log write failed (${action}): ${err.message}`);
  }
}

module.exports = { logAction };
