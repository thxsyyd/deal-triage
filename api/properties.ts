import { db, guarded } from './_db.js';

const NUMERIC = ['baths', 'list_price', 'arv_estimate', 'repair_estimate', 'rent_estimate_monthly'];

export default guarded(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).json({ error: 'GET only' });
  }
  const rows = await db()`select * from properties order by id`;
  // Postgres numeric comes back as a string; left alone, price + repair would concatenate.
  for (const r of rows) for (const k of NUMERIC) r[k] = Number(r[k]);
  res.setHeader('Cache-Control', 's-maxage=60');
  res.status(200).json(rows);
});
