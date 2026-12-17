// Runs one .sql file against DATABASE_URL. Usage: node scripts/run-sql.js <path-to-file.sql>
const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { Client } = require('pg');

(async () => {
  const file = process.argv[2];
  if (!file) throw new Error('Usage: node scripts/run-sql.js <file.sql>');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set in backend/.env');
  const sql = fs.readFileSync(path.resolve(file), 'utf8');
  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('COMMIT');
    console.log(`Ran ${path.basename(file)}`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
})().catch((err) => { console.error('Failed:', err.message); process.exit(1); });
