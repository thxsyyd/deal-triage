import { db, clientIdFrom, guarded } from './_db.js';

const hasNul = (s: string) => s.includes('\u0000'); // Postgres text rejects it

export default guarded(async (req, res) => {
  if (!['GET', 'POST', 'DELETE'].includes(req.method ?? '')) {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'method not allowed' });
  }
  const clientId = clientIdFrom(req.headers['x-client-id']);
  if (!clientId) return res.status(400).json({ error: 'missing or invalid x-client-id' });
  const sql = db();

  if (req.method === 'GET') {
    const rows = await sql`
      select property_id, strategy, note, created_at
      from shortlist where client_id = ${clientId} order by created_at`;
    return res.status(200).json(rows);
  }

  if (req.method === 'POST') {
    let body: unknown;
    try {
      body = req.body; // the getter throws on malformed JSON
    } catch {
      return res.status(400).json({ error: 'body must be valid JSON' });
    }
    const { propertyId, strategy, note = '' } = (body ?? {}) as Record<string, unknown>;
    if (typeof propertyId !== 'string' || !propertyId || hasNul(propertyId))
      return res.status(400).json({ error: 'propertyId required' });
    if (strategy !== 'flip' && strategy !== 'rental')
      return res.status(400).json({ error: 'strategy must be flip or rental' });
    if (typeof note !== 'string' || note.length > 500 || hasNul(note))
      return res.status(400).json({ error: 'note must be text of at most 500 characters' });
    try {
      await sql`
        insert into shortlist (client_id, property_id, strategy, note)
        values (${clientId}, ${propertyId}, ${strategy}, ${note})
        on conflict (client_id, property_id)
        do update set strategy = excluded.strategy, note = excluded.note`;
    } catch (err) {
      if ((err as { code?: string }).code === '23503')
        return res.status(404).json({ error: 'no such property' });
      throw err;
    }
    return res.status(201).json({ ok: true });
  }

  if (req.method === 'DELETE') {
    const propertyId = req.query.propertyId;
    if (typeof propertyId !== 'string' || !propertyId || hasNul(propertyId))
      return res.status(400).json({ error: 'propertyId required' });
    await sql`delete from shortlist where client_id = ${clientId} and property_id = ${propertyId}`;
    return res.status(204).end();
  }
});
