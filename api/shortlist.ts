import { db, clientIdFrom, guarded } from './_db.js';

const hasNul = (s: string) => s.includes('\u0000'); // Postgres text rejects it
// Seed ids look like P001. A cap keeps absurd input from reaching the primary-key index.
const validId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 20 && !hasNul(v);
// Count characters the way Postgres char_length does, not UTF-16 units, so emoji are not over-counted.
const chars = (s: string) => [...s].length;
// A lone UTF-16 surrogate is not valid text and Postgres rejects it with a 500.
const malformed = (s: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);
const MAX_ITEMS = 50; // one investor; keeps a scripted client from filling the table

export default guarded(async (req, res) => {
  if (!['GET', 'POST', 'DELETE'].includes(req.method ?? '')) {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return res.status(405).json({ error: 'method not allowed' });
  }
  const clientId = clientIdFrom(req.headers['x-client-id']);
  if (!clientId) return res.status(400).json({ error: 'missing or invalid x-client-id' });
  const sql = db();
  res.setHeader('Cache-Control', 'private, no-store'); // per-user data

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
    if (!validId(propertyId))
      return res.status(400).json({ error: 'propertyId must be a listing id of at most 20 characters' });
    if (strategy !== 'flip' && strategy !== 'rental')
      return res.status(400).json({ error: 'strategy must be flip or rental' });
    if (typeof note !== 'string' || hasNul(note) || malformed(note))
      return res.status(400).json({ error: 'note must be a string of valid text' });
    if (chars(note) > 500)
      return res.status(400).json({ error: 'note must be at most 500 characters' });
    const [{ n }] = await sql`
      select count(*)::int as n from shortlist
      where client_id = ${clientId} and property_id <> ${propertyId}`;
    if (n >= MAX_ITEMS) return res.status(409).json({ error: `shortlist is limited to ${MAX_ITEMS} listings` });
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
    if (!validId(propertyId))
      return res.status(400).json({ error: 'propertyId must be a listing id of at most 20 characters' });
    await sql`delete from shortlist where client_id = ${clientId} and property_id = ${propertyId}`;
    return res.status(204).end();
  }
});
