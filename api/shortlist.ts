import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db, clientIdFrom } from './_db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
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
    const { propertyId, strategy, note = '' } = (req.body ?? {}) as Record<string, unknown>;
    if (typeof propertyId !== 'string') return res.status(400).json({ error: 'propertyId required' });
    if (strategy !== 'flip' && strategy !== 'rental') return res.status(400).json({ error: 'strategy must be flip or rental' });
    if (typeof note !== 'string' || note.length > 500) return res.status(400).json({ error: 'note must be a string of at most 500 chars' });
    try {
      await sql`
        insert into shortlist (client_id, property_id, strategy, note)
        values (${clientId}, ${propertyId}, ${strategy}, ${note})
        on conflict (client_id, property_id)
        do update set strategy = excluded.strategy, note = excluded.note`;
    } catch (err) {
      // foreign key: unknown property id
      if ((err as { code?: string }).code === '23503') return res.status(404).json({ error: 'no such property' });
      throw err;
    }
    return res.status(201).json({ ok: true });
  }

  if (req.method === 'DELETE') {
    const propertyId = req.query.propertyId;
    if (typeof propertyId !== 'string') return res.status(400).json({ error: 'propertyId required' });
    await sql`delete from shortlist where client_id = ${clientId} and property_id = ${propertyId}`;
    return res.status(204).end();
  }

  res.setHeader('Allow', 'GET, POST, DELETE');
  return res.status(405).json({ error: 'method not allowed' });
}
