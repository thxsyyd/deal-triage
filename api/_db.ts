import { neon } from '@neondatabase/serverless';
import type { VercelRequest, VercelResponse } from '@vercel/node';

export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not configured');
  return neon(url);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The browser sends a random UUID it keeps in localStorage. Reject anything else. */
export function clientIdFrom(header: string | string[] | undefined): string | null {
  const v = Array.isArray(header) ? header[0] : header;
  return v && UUID.test(v) ? v.toLowerCase() : null;
}

type Handler = (req: VercelRequest, res: VercelResponse) => unknown;

/**
 * Any unexpected error becomes a plain 500. Details go to the server log only:
 * Neon errors can carry host and user names.
 */
export function guarded(fn: Handler): Handler {
  return async (req, res) => {
    try {
      await fn(req, res);
    } catch (err) {
      console.error(`[${req.method} ${req.url}]`, err);
      if (!res.headersSent) res.status(500).json({ error: 'internal error' });
    }
  };
}

export const hasNul = (s: string) => s.includes('\u0000'); // Postgres text rejects it
/** Seed ids look like P001. A cap keeps absurd input from reaching the primary-key index. */
export const validListingId = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 20 && !hasNul(v);
