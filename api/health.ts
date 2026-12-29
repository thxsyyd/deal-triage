import type { VercelRequest, VercelResponse } from '@vercel/node';
import { db } from './_db.js';

// Deploy smoke test: proves the function runs and the database answers.
export default async function handler(_req: VercelRequest, res: VercelResponse) {
  try {
    const [{ count }] = await db()`select count(*)::int as count from properties`;
    res.status(200).json({ ok: true, properties: count });
  } catch (err) {
    console.error('[health]', err);
    res.status(503).json({ ok: false });
  }
}
