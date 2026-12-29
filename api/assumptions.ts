import { db, clientIdFrom, guarded } from './_db.js';
import { DEFAULT_ASSUMPTIONS, normalizeAssumptions, salvageAssumptions } from '../src/lib/types.js';

/**
 * GET  -> { assumptions, saved, reset }
 *   saved: a row exists for this browser. reset: stored fields that were
 *   invalid (for example after a limit was tightened) and fell back to default.
 * PUT  -> full replace with the same shape. Invalid input is refused with
 *   per-field messages in `fields`, in the units the UI shows.
 */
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
    if (!row) return res.status(200).json({ assumptions: DEFAULT_ASSUMPTIONS, saved: false, reset: [] });
    const { value, reset } = salvageAssumptions(row.data);
    return res.status(200).json({ assumptions: value, saved: true, reset });
  }

  if (!String(req.headers['content-type'] ?? '').includes('application/json'))
    return res.status(415).json({ error: 'send JSON with Content-Type: application/json' });
  let body: unknown;
  try {
    body = req.body;
  } catch {
    return res.status(400).json({ error: 'body must be valid JSON' });
  }
  const n = normalizeAssumptions(body);
  if (!n.ok) return res.status(400).json({ error: 'invalid assumptions', fields: n.fields });
  await sql`
    insert into assumptions (client_id, data) values (${clientId}, ${JSON.stringify(n.value)}::jsonb)
    on conflict (client_id) do update set data = excluded.data, updated_at = now()`;
  return res.status(200).json({ assumptions: n.value, saved: true, reset: [] });
});
