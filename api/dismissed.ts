import { db, clientIdFrom, guarded, validListingId } from './_db.js';

/**
 * Listings this browser ruled out by hand. GET lists ids, POST adds one
 * ({ propertyId }), DELETE ?propertyId= restores one. Adding twice is a no-op.
 */
export default guarded(async (req, res) => {
  if (!['GET', 'POST', 'DELETE'].includes(req.method ?? '')) {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'method not allowed' });
  }
  const clientId = clientIdFrom(req.headers['x-client-id']);
  if (!clientId) return res.status(400).json({ error: 'missing or invalid x-client-id' });
  res.setHeader('Cache-Control', 'private, no-store');
  const sql = db();

  if (req.method === 'GET') {
    const rows = await sql`select property_id from dismissed where client_id = ${clientId} order by created_at`;
    return res.status(200).json(rows.map((r) => r.property_id));
  }

  if (req.method === 'POST') {
    let body: unknown;
    try {
      body = req.body;
    } catch {
      return res.status(400).json({ error: 'body must be valid JSON' });
    }
    const { propertyId } = (body ?? {}) as Record<string, unknown>;
    if (!validListingId(propertyId))
      return res.status(400).json({ error: 'propertyId must be a listing id of at most 20 characters' });
    try {
      await sql`
        insert into dismissed (client_id, property_id) values (${clientId}, ${propertyId})
        on conflict (client_id, property_id) do nothing`;
    } catch (err) {
      if ((err as { code?: string }).code === '23503') return res.status(404).json({ error: 'no such property' });
      throw err;
    }
    return res.status(201).json({ ok: true });
  }

  const propertyId = req.query.propertyId;
  if (!validListingId(propertyId))
    return res.status(400).json({ error: 'propertyId must be a listing id of at most 20 characters' });
  await sql`delete from dismissed where client_id = ${clientId} and property_id = ${propertyId}`;
  return res.status(204).end();
});
