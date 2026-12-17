// Parses --role admin|superadmin and --area "<name>" from the command line.
function parseRoleArgs(argv) {
  const out = { positional: [], role: null, area: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--role') out.role = argv[++i];
    else if (a.startsWith('--role=')) out.role = a.slice(7);
    else if (a === '--area') out.area = argv[++i];
    else if (a.startsWith('--area=')) out.area = a.slice(7);
    else out.positional.push(a);
  }
  if (out.role == null) out.role = 'admin';
  if (!['admin', 'superadmin'].includes(out.role)) throw new Error('--role must be admin or superadmin');
  if (out.area !== null && (typeof out.area !== 'string' || !out.area.trim())) throw new Error('--area needs an area name');
  if (out.area) out.area = out.area.trim();
  return out;
}

// Returns the area id for a name (case-insensitive), or throws with the list of valid names.
async function findAreaId(client, name) {
  const { rows } = await client.query('SELECT id FROM areas WHERE lower(name) = lower($1)', [name]);
  if (rows[0]) return rows[0].id;
  const all = await client.query('SELECT name FROM areas ORDER BY name');
  throw new Error(`Unknown area "${name}". Valid areas: ${all.rows.map((r) => r.name).join(', ')}`);
}

module.exports = { parseRoleArgs, findAreaId };
