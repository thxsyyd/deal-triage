import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db } from './_db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
  const sql = db();
  const rows = await sql`select * from properties order by id`;
  // numeric columns come back as strings from Postgres; the client wants numbers
  const num = ['baths', 'list_price', 'arv_estimate', 'repair_estimate', 'rent_estimate_monthly'];
  for (const r of rows) for (const k of num) r[k] = Number(r[k]);
  res.setHeader('Cache-Control', 's-maxage=60');
  res.status(200).json(rows);
}
