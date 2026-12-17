// Gives an existing user an admin role.
// Usage: node scripts/make-admin.js <email> [--role admin|superadmin] [--area "<area name>"]
// An area admin (--role admin, the default) needs --area. A superadmin has no area.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { Client } = require('pg');
const { parseRoleArgs, findAreaId } = require('./lib-args');

(async () => {
  const args = parseRoleArgs(process.argv.slice(2));
  const email = (args.positional[0] || '').trim().toLowerCase();
  if (!email) throw new Error('Usage: node scripts/make-admin.js <email> [--role admin|superadmin] [--area "<area name>"]');
  if (args.role === 'admin' && !args.area) throw new Error('An area admin needs --area "<area name>"');

  const client = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const areaId = args.role === 'admin' ? await findAreaId(client, args.area) : null;
    const { rowCount } = await client.query('UPDATE users SET role = $1, area_id = $2 WHERE email = $3', [args.role, areaId, email]);
    if (!rowCount) {
      console.log(`No user found with email ${email}`);
      process.exitCode = 1;
      return;
    }
    console.log(`${email} is now ${args.role === 'superadmin' ? 'a superadmin (administrator)' : `an admin of ${args.area}`}`);
  } finally {
    await client.end();
  }
})().catch((err) => { console.error('Failed:', err.message); process.exit(1); });
