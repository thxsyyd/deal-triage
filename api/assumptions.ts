import { db, clientIdFrom, guarded } from './_db.js';
import { DEFAULT_ASSUMPTIONS, normalizeAssumptions } from '../src/lib/types.js';

export default guarded(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT');
    return res.status(405).json({ error: 'method not allowed' });
  }
  const clientId = clientIdFrom(req.headers['x-client-id']);
  if (!clientId) return res.status(400).json({ error: 'missing or invalid x-client-id' });
  res.setHeader('Cache-Control', 'private, no-store');
  const sql = db();

  if (req.method === 'GET') {
    const [row] = await sql`select data from assumptions where client_id = ${clientId}`;
    if (!row) return res.status(200).json({ assumptions: DEFAULT_ASSUMPTIONS, saved: false });
    // A stored row from an older version may lack newer keys; normalize fills them.
    const n = normalizeAssumptions(row.data);
    return res.status(200).json({ assumptions: n.ok ? n.value : DEFAULT_ASSUMPTIONS, saved: n.ok });
  }

  let body: unknown;
  try {
    body = req.body;
  } catch {
    return res.status(400).json({ error: 'body must be valid JSON' });
  }
  const n = normalizeAssumptions(body);
  if (!n.ok) return res.status(400).json({ error: 'invalid assumptions', details: n.errors });
  await sql`
    insert into assumptions (client_id, data) values (${clientId}, ${JSON.stringify(n.value)}::jsonb)
    on conflict (client_id) do update set data = excluded.data, updated_at = now()`;
  return res.status(200).json({ assumptions: n.value, saved: true });
});
