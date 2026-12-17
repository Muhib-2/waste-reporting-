// Checks that the Phase 2b tables and columns exist and areas is seeded.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { Client } = require('pg');

const expected = {
  areas: ['id', 'name', 'state', 'created_at'],
  users: ['area_id', 'is_active'],
  reports: ['area_id', 'assigned_to'],
  audit_log: ['id', 'actor_id', 'action', 'target_type', 'target_id', 'details', 'created_at'],
  escalations: ['id', 'admin_id', 'report_id', 'subject', 'message', 'status', 'response', 'handled_by', 'created_at', 'updated_at'],
};

(async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  let ok = true;
  try {
    for (const [table, cols] of Object.entries(expected)) {
      const { rows } = await client.query(
        "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1",
        [table]
      );
      const have = rows.map((r) => r.column_name);
      const missing = cols.filter((c) => !have.includes(c));
      console.log(`${table}: ${missing.length ? `MISSING ${missing.join(', ')}` : 'OK'}`);
      if (missing.length) ok = false;
    }
    const role = await client.query(
      "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'users_role_check'"
    );
    const roleOk = role.rows[0] && role.rows[0].def.includes('superadmin');
    console.log(`users_role_check allows superadmin: ${roleOk ? 'OK' : 'NO'}`);
    const areas = await client.query('SELECT COUNT(*)::int AS n FROM areas');
    console.log(`areas rows: ${areas.rows[0].n}`);
    if (!roleOk || areas.rows[0].n !== 12) ok = false;
  } finally {
    await client.end();
  }
  if (!ok) process.exit(1);
})().catch((err) => { console.error('Failed:', err.message); process.exit(1); });
