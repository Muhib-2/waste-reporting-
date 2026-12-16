const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { Client } = require('pg');

(async () => {
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const t = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name");
    console.log('Tables:', t.rows.map((r) => r.table_name).join(', '));
    const c = await client.query('SELECT COUNT(*)::int AS n FROM categories');
    console.log('Categories:', c.rows[0].n);
  } finally {
    await client.end();
  }
})().catch((err) => { console.error('Failed:', err.message); process.exit(1); });
